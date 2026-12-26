import { spawn, type ChildProcess } from "node:child_process";
import { basename } from "node:path";

/**
 * R139 / C2: bounded, single-flight, terminable filesystem probes.
 *
 * `stat` and `realpath.native` are blocking OS calls on a disconnected SMB
 * share or a hung mapped drive. Running them directly in the daemon's libuv
 * thread pool can pin every worker thread forever: JavaScript timers still fire,
 * but later local-disk requests queue behind the stuck syscalls and the whole
 * plugin server becomes unresponsive. `worker.terminate()` cannot reliably
 * cancel a native syscall either.
 *
 * Production therefore runs every probe in a dedicated child process. Children
 * have their own OS process and libuv pool, and a timed-out child is killed
 * (`TerminateProcess` on Windows), so a hung share can never leak a thread from
 * the daemon. This module also enforces:
 *  - a hard concurrency ceiling across ALL helper states:
 *      startingWorkers + busyWorkers + idleWorkers <= maxConcurrency;
 *  - single-flight deduplication keyed by operation + normalized path;
 *  - a hard per-operation deadline (including queue wait and helper startup);
 *  - idle helper reaping, parent-exit cleanup, and explicit unload disposal.
 *
 * R139 r2 / Y-01 pool state machine:
 *  - A helper is created with phase "starting" and is bound to its Task BEFORE
 *    it emits `ready`. It therefore counts against the ceiling from spawn time.
 *  - A task timeout (or deadline observed by pump) destroys its starting/busy
 *    helper immediately. A late `ready` for a settled/expired task destroys
 *    the helper instead of releasing a never-used process into the idle pool.
 *  - `pump()` purges settled/expired queue entries BEFORE dispatching anything,
 *    and never spawns for a queued helper task that no longer has enough of its
 *    own deadline left to cover a cold start. Timeout cascades therefore cannot
 *    spawn a replacement wave for work that already expired.
 *  - Only a helper that actually completed a request is released to `idle`.
 *
 * `operations` and `workerSource` are dependency-injection seams for tests.
 * Production uses neither override.
 */

export const DEFAULT_FS_PROBE_CONCURRENCY = 4;
export const DEFAULT_FS_PROBE_TIMEOUT_MS = 2_000;
export const DEFAULT_FS_PROBE_IDLE_MS = 5_000;
export const FS_PROBE_TIMEOUT_CODE = "FS_PROBE_TIMEOUT";
/** Keep enough of a queued task's own deadline to make a cold helper start worthwhile. */
const MAX_COLD_START_RESERVE_MS = 250;

export type FsProbeOperation = "stat" | "realpath";

export type ProbeStatInfo = {
  isDirectory(): boolean;
  isFile(): boolean;
};

export type FsProbeOperations = {
  stat?(path: string): Promise<ProbeStatInfo>;
  realpath?(path: string): Promise<string>;
};

export type FsProbePoolSnapshot = {
  maxConcurrency: number;
  activeTasks: number;
  queuedTasks: number;
  startingWorkers: number;
  busyWorkers: number;
  idleWorkers: number;
  totalWorkers: number;
  /** High-water mark of tracked starting+busy+idle helpers; must never exceed maxConcurrency. */
  peakWorkers: number;
  /** Cumulative successful spawn attempts on this pool instance (diagnostics/test observability). */
  totalSpawnedHelpers: number;
  /** Child-process exit events observed by the parent, including killed/timed-out helpers. */
  exitedHelpers: number;
  workerPids: number[];
  disposed: boolean;
};

export type FsProbeOptions = {
  /** Hard ceiling for starting + busy + idle helper processes and running probes. */
  maxConcurrency?: number;
  /** Hard deadline for queue wait + helper startup + the probe itself. */
  timeoutMs?: number;
  /** How long an idle helper may stay warm before it is reaped. */
  idleTimeoutMs?: number;
  /** Test seam: execute operations in-process instead of child helpers. */
  operations?: Partial<FsProbeOperations>;
  /** Test seam: replace the helper source; production uses the fixed script below. */
  workerSource?: string;
};

export class FsProbeTimeoutError extends Error {
  readonly code = FS_PROBE_TIMEOUT_CODE;
  readonly operation: FsProbeOperation;
  readonly timeoutMs: number;
  constructor(operation: FsProbeOperation, timeoutMs: number) {
    super(`文件系统探测超时（${operation} 超过 ${timeoutMs} 毫秒未响应）`);
    this.name = "FsProbeTimeoutError";
    this.operation = operation;
    this.timeoutMs = timeoutMs;
  }
}

export function isFsProbeTimeoutError(error: unknown): error is FsProbeTimeoutError | (Error & { code: typeof FS_PROBE_TIMEOUT_CODE }) {
  return error instanceof FsProbeTimeoutError
    || (typeof error === "object" && error !== null && (error as { code?: unknown }).code === FS_PROBE_TIMEOUT_CODE);
}

function probeError(code: string, message: string): Error {
  const error = new Error(message);
  (error as NodeJS.ErrnoException).code = code;
  return error;
}

function clampInteger(value: number | undefined, fallback: number, minimum: number): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
  return Math.max(minimum, Math.floor(value));
}

/** Fixed helper program: one request per child at a time, one reply per request. */
const DEFAULT_WORKER_SOURCE = [
  "const fs = require('node:fs');",
  "const { stat } = require('node:fs/promises');",
  "function nativeRealpath(path) {",
  "  return new Promise((resolve, reject) => fs.realpath.native(path, (error, resolved) => error ? reject(error) : resolve(resolved)));",
  "}",
  "process.on('message', async (message) => {",
  "  if (!message || typeof message !== 'object' || process.send === undefined) return;",
  "  try {",
  "    if (message.op === 'stat') {",
  "      const info = await stat(message.path);",
  "      process.send({ id: message.id, ok: true, result: { isDirectory: info.isDirectory(), isFile: info.isFile() } });",
  "    } else if (message.op === 'realpath') {",
  "      process.send({ id: message.id, ok: true, result: await nativeRealpath(message.path) });",
  "    } else {",
  "      process.send({ id: message.id, ok: false, error: { code: 'FS_PROBE_BAD_OPERATION', message: '不支持的文件系统探测操作' } });",
  "    }",
  "  } catch (error) {",
  "    process.send({ id: message.id, ok: false, error: { code: error && error.code, message: error && error.message ? error.message : String(error) } });",
  "  }",
  "});",
  "process.on('disconnect', () => process.exit(0));",
  "if (process.send) process.send({ type: 'ready' });",
].join("\n");

type Request = { id: number; op: FsProbeOperation; path: string };
type Reply =
  | { type: "ready" }
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error?: { code?: string; message?: string } };

type ChildChannel = { ref?(): void; unref?(): void };
type HelperProcess = ChildProcess & { channel?: ChildChannel };

type WorkerPhase = "starting" | "busy" | "idle" | "exited" | "destroyed";

type Worker = {
  child: HelperProcess;
  phase: WorkerPhase;
  /** The task this helper is reserved for while starting, or serving while busy. */
  task?: Task;
  pendingId?: number;
  idleTimer?: ReturnType<typeof setTimeout>;
};

type Task = {
  key: string;
  op: FsProbeOperation;
  path: string;
  promise: Promise<unknown>;
  resolve(value: unknown): void;
  reject(error: unknown): void;
  settled: boolean;
  started: boolean;
  /** Deadline is fixed at enqueue time and covers queue wait + cold start + operation. */
  deadline: number;
  timer?: ReturnType<typeof setTimeout>;
  worker?: Worker;
  pendingId?: number;
};

export class BoundedFsProbe {
  private readonly maxConcurrency: number;
  private readonly timeoutMs: number;
  private readonly idleTimeoutMs: number;
  private readonly operations?: Partial<FsProbeOperations>;
  private readonly workerSource: string;
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly queue: Task[] = [];
  private readonly active = new Set<Task>();
  private readonly workers = new Set<Worker>();
  private readonly idle = new Set<Worker>();
  private disposed = false;
  private sequence = 0;
  private pumping = false;
  private peakWorkers = 0;
  private totalSpawnedHelpers = 0;
  private exitedHelpers = 0;

  constructor(options: FsProbeOptions = {}) {
    this.maxConcurrency = clampInteger(options.maxConcurrency, DEFAULT_FS_PROBE_CONCURRENCY, 1);
    this.timeoutMs = clampInteger(options.timeoutMs, DEFAULT_FS_PROBE_TIMEOUT_MS, 1);
    this.idleTimeoutMs = clampInteger(options.idleTimeoutMs, DEFAULT_FS_PROBE_IDLE_MS, 0);
    this.operations = options.operations;
    this.workerSource = options.workerSource ?? DEFAULT_WORKER_SOURCE;
  }

  /** Bounded, single-flight `stat`. The result exposes only the two predicates CCE needs. */
  stat(path: string): Promise<ProbeStatInfo> {
    return this.enqueue("stat", path) as Promise<ProbeStatInfo>;
  }

  /** Bounded, single-flight `realpath.native`. */
  realpath(path: string): Promise<string> {
    return this.enqueue("realpath", path) as Promise<string>;
  }

  /** Diagnostics/test hook: pids of helper processes currently owned by this probe. */
  getWorkerPids(): number[] {
    return [...this.workers]
      .filter((worker) => (worker.phase === "starting" || worker.phase === "busy" || worker.phase === "idle") && typeof worker.child.pid === "number")
      .map((worker) => worker.child.pid!);
  }

  /** Diagnostics/test hook: exact pool state used to assert the concurrency invariant. */
  getPoolSnapshot(): FsProbePoolSnapshot {
    let startingWorkers = 0;
    let busyWorkers = 0;
    let idleWorkers = 0;
    for (const worker of this.workers) {
      if (worker.phase === "starting") startingWorkers += 1;
      else if (worker.phase === "busy") busyWorkers += 1;
      else if (worker.phase === "idle") idleWorkers += 1;
    }
    return {
      maxConcurrency: this.maxConcurrency,
      activeTasks: this.active.size,
      queuedTasks: this.queue.filter((task) => !task.settled).length,
      startingWorkers,
      busyWorkers,
      idleWorkers,
      totalWorkers: this.workers.size,
      peakWorkers: this.peakWorkers,
      totalSpawnedHelpers: this.totalSpawnedHelpers,
      exitedHelpers: this.exitedHelpers,
      workerPids: this.getWorkerPids(),
      disposed: this.disposed,
    };
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  /** Kill every helper and reject pending work. Safe to call more than once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    const disposedError = () => probeError("FS_PROBE_DISPOSED", "文件系统探测服务已关闭。");
    for (const task of [...this.queue]) {
      if (task.settled) continue;
      task.settled = true;
      this.clearTask(task);
      task.reject(disposedError());
    }
    this.queue.length = 0;
    for (const task of [...this.active]) {
      if (task.settled) continue;
      task.settled = true;
      const worker = task.worker;
      task.worker = undefined;
      task.pendingId = undefined;
      if (worker) {
        worker.task = undefined;
        worker.pendingId = undefined;
      }
      this.clearTask(task);
      task.reject(disposedError());
    }
    for (const worker of [...this.workers]) this.destroyWorker(worker);
  }

  private enqueue(op: FsProbeOperation, path: string): Promise<unknown> {
    if (this.disposed) return Promise.reject(probeError("FS_PROBE_DISPOSED", "文件系统探测服务已关闭。"));
    const key = `${op}\u0000${path}`;
    const existing = this.inflight.get(key);
    if (existing) return existing;
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => { resolve = res; reject = rej; });
    const task: Task = {
      key, op, path, promise, resolve, reject,
      settled: false,
      started: false,
      deadline: Date.now() + this.timeoutMs,
    };
    this.inflight.set(key, promise);
    // The deadline starts when the caller asks: queueing behind hung probes is bounded too.
    task.timer = setTimeout(() => this.timeoutTask(task), this.timeoutMs);
    this.queue.push(task);
    this.pump();
    return promise;
  }

  private injectedOperation(op: FsProbeOperation): ((path: string) => Promise<unknown>) | undefined {
    return op === "stat" ? this.operations?.stat : this.operations?.realpath;
  }

  /**
   * Dispatch live queued work. Expired tasks are settled BEFORE looking at
   * helper capacity, so a timeout cascade cannot spawn workers for work that
   * has already reached its own deadline.
   *
   * S-03 note: deadlines are stamped when each task is actually enqueued. A
   * slow synchronous spawn can therefore make later caller invocations receive
   * later deadlines; when an earlier slot frees, a queued task that still owns
   * enough of its own budget (>= the cold-start reserve) may legitimately use
   * it as a bounded second wave. That keeps usable concurrency <= the ceiling
   * without treating a task that had not been enqueued yet as already expired.
   */
  private pump(): void {
    if (this.disposed || this.pumping) return;
    this.pumping = true;
    try {
      this.pruneQueue(Date.now());
      while (this.active.size < this.maxConcurrency && this.queue.length > 0) {
        const now = Date.now();
        const task = this.queue[0]!;
        if (task.settled) {
          this.queue.shift();
          continue;
        }
        if (task.deadline <= now) {
          this.queue.shift();
          this.expireTask(task);
          continue;
        }
        const injected = this.injectedOperation(task.op);
        if (!injected && this.idle.size === 0) {
          if (this.workers.size >= this.maxConcurrency) break;
          // A queued cold start must have enough of its OWN remaining budget
          // to cover process startup; otherwise leave it queued to fail at its
          // deadline instead of spawning a doomed helper.
          const reserve = Math.min(MAX_COLD_START_RESERVE_MS, Math.max(0, Math.floor(this.timeoutMs / 2)));
          if (task.deadline - now < reserve) break;
        }
        this.queue.shift();
        task.started = true;
        this.active.add(task);
        this.startTask(task, injected);
      }
    } finally {
      this.pumping = false;
    }
  }

  /** Remove settled entries and settle every queued task whose own deadline has passed. */
  private pruneQueue(now: number): void {
    if (this.queue.length === 0) return;
    const live: Task[] = [];
    for (const task of this.queue) {
      if (task.settled) continue;
      if (task.deadline <= now) {
        this.expireTask(task);
        continue;
      }
      live.push(task);
    }
    this.queue.length = 0;
    this.queue.push(...live);
  }

  private startTask(task: Task, injected: ((path: string) => Promise<unknown>) | undefined): void {
    if (injected) {
      Promise.resolve()
        .then(() => injected(task.path))
        .then((value) => this.completeTask(task, value), (error) => this.failTask(task, error));
      return;
    }
    const idleWorker = this.takeIdleWorker();
    if (idleWorker) {
      this.attachBusyWorker(task, idleWorker);
      this.dispatchRequest(task, idleWorker);
      return;
    }
    if (this.workers.size >= this.maxConcurrency) {
      // Defensive: pump reserves capacity. Never exceed the hard pool ceiling.
      this.failTask(task, probeError("FS_PROBE_POOL_EXHAUSTED", "文件系统探测进程池已达到并发上限。"));
      return;
    }
    try {
      this.spawnWorkerFor(task);
    } catch (error) {
      this.failTask(task, probeError("FS_PROBE_WORKER_UNAVAILABLE", `无法启动文件系统探测进程：${(error as Error).message}`));
    }
  }

  private takeIdleWorker(): Worker | undefined {
    for (const worker of [...this.idle]) {
      this.idle.delete(worker);
      this.clearIdleTimer(worker);
      if (worker.phase === "idle" && worker.child.connected) return worker;
      this.destroyWorker(worker);
    }
    return undefined;
  }

  private attachBusyWorker(task: Task, worker: Worker): void {
    worker.phase = "busy";
    worker.task = task;
    task.worker = worker;
    this.refWorker(worker, true);
  }

  private dispatchRequest(task: Task, worker: Worker): void {
    const id = ++this.sequence;
    task.pendingId = id;
    worker.pendingId = id;
    const request: Request = { id, op: task.op, path: task.path };
    try {
      worker.child.send(request, (error) => {
        if (error) this.handleChildError(worker, error);
      });
    } catch (error) {
      this.handleChildError(worker, error);
    }
  }

  /**
   * Spawn a helper and immediately reserve it for `task` in phase "starting".
   * It is in `this.workers` and counts against maxConcurrency before `ready`.
   */
  private spawnWorkerFor(task: Task): void {
    const env = { ...process.env };
    // Paseo may run the daemon under its Electron executable; force Node mode
    // unless process.execPath is already a plain node binary.
    if (process.versions.electron || !/^node(?:\.exe)?$/i.test(basename(process.execPath))) {
      env.ELECTRON_RUN_AS_NODE = "1";
    }
    const child = spawn(process.execPath, ["-e", this.workerSource], {
      stdio: ["ignore", "ignore", "ignore", "ipc"],
      windowsHide: true,
      env,
    }) as HelperProcess;
    const worker: Worker = { child, phase: "starting", task };
    task.worker = worker;
    this.workers.add(worker);
    this.totalSpawnedHelpers += 1;
    this.peakWorkers = Math.max(this.peakWorkers, this.workers.size);
    this.refWorker(worker, true);
    child.on("message", (message: unknown) => this.handleMessage(worker, message as Reply));
    child.once("error", (error) => this.handleChildError(worker, error));
    child.once("exit", (code, signal) => this.handleChildExit(worker, code, signal));
  }

  private completeTask(task: Task, value: unknown): void {
    if (task.settled) return;
    task.settled = true;
    this.clearTask(task);
    const worker = task.worker;
    task.worker = undefined;
    task.pendingId = undefined;
    if (worker) {
      worker.task = undefined;
      worker.pendingId = undefined;
      this.releaseWorker(worker);
    }
    task.resolve(value);
    this.pump();
  }

  private failTask(task: Task, error: unknown): void {
    if (task.settled) return;
    task.settled = true;
    this.clearTask(task);
    const worker = task.worker;
    task.worker = undefined;
    task.pendingId = undefined;
    if (worker) {
      worker.task = undefined;
      worker.pendingId = undefined;
      if (worker.phase === "busy") this.releaseWorker(worker);
      else this.destroyWorker(worker);
    }
    task.reject(error);
    this.pump();
  }

  /**
   * Settle one timed-out task. A starting/busy helper is destroyed here, never
   * detached into idle; queued tasks have no helper and simply fail fast.
   */
  private expireTask(task: Task): void {
    if (task.settled) return;
    task.settled = true;
    this.clearTask(task);
    const worker = task.worker;
    task.worker = undefined;
    task.pendingId = undefined;
    if (worker) {
      worker.task = undefined;
      worker.pendingId = undefined;
      this.destroyWorker(worker);
    }
    task.reject(new FsProbeTimeoutError(task.op, this.timeoutMs));
  }

  private timeoutTask(task: Task): void {
    this.expireTask(task);
    this.pump();
  }

  private clearTask(task: Task): void {
    if (task.timer !== undefined) {
      clearTimeout(task.timer);
      task.timer = undefined;
    }
    this.active.delete(task);
    if (this.inflight.get(task.key) === task.promise) this.inflight.delete(task.key);
  }

  private handleMessage(worker: Worker, message: Reply): void {
    if (!message || typeof message !== "object") return;
    if (worker.phase === "destroyed" || worker.phase === "exited") return;
    if ("type" in message && message.type === "ready") {
      if (worker.phase !== "starting") return;
      const task = worker.task;
      if (!task || task.settled || this.disposed) {
        // Late or unneeded ready: this helper never served a request. Kill it
        // rather than parking an orphan in the idle set; freeing the slot may
        // allow genuinely live queued work to start.
        if (task) task.worker = undefined;
        worker.task = undefined;
        this.destroyWorker(worker);
        this.pump();
        return;
      }
      if (task.deadline <= Date.now()) {
        this.expireTask(task);
        this.pump();
        return;
      }
      this.attachBusyWorker(task, worker);
      this.dispatchRequest(task, worker);
      return;
    }
    if (worker.phase !== "busy") return;
    if (!("id" in message) || typeof message.id !== "number") return;
    const task = worker.task;
    if (!task || task.pendingId !== message.id) return;
    if (message.ok) {
      let result: unknown = message.result;
      if (task.op === "stat") {
        const raw = message.result as { isDirectory?: unknown; isFile?: unknown } | null;
        const isDirectory = raw?.isDirectory === true;
        const isFile = raw?.isFile === true;
        result = { isDirectory: () => isDirectory, isFile: () => isFile } satisfies ProbeStatInfo;
      }
      this.completeTask(task, result);
      return;
    }
    const details = message.error;
    const error = probeError(details?.code ?? "FS_PROBE_ERROR", details?.message ?? "文件系统探测失败。");
    this.failTask(task, error);
  }

  private handleChildError(worker: Worker, cause: unknown): void {
    if (worker.phase === "destroyed" || worker.phase === "exited") return;
    const code = (cause as NodeJS.ErrnoException | undefined)?.code ?? "FS_PROBE_WORKER_ERROR";
    const message = (cause as Error | undefined)?.message ?? String(cause);
    const task = worker.task;
    worker.task = undefined;
    worker.pendingId = undefined;
    if (task) {
      task.worker = undefined;
      task.pendingId = undefined;
    }
    this.destroyWorker(worker);
    if (task && !task.settled) {
      this.failTask(task, probeError("FS_PROBE_WORKER_ERROR", `文件系统探测进程失败（${code}）：${message}`));
    } else {
      this.pump();
    }
  }

  private handleChildExit(worker: Worker, code: number | null, signal: NodeJS.Signals | null): void {
    // Record every actual OS exit event, including helpers we killed on timeout.
    this.exitedHelpers += 1;
    if (worker.phase === "destroyed" || worker.phase === "exited") return;
    worker.phase = "exited";
    this.clearIdleTimer(worker);
    this.idle.delete(worker);
    this.workers.delete(worker);
    const task = worker.task;
    worker.task = undefined;
    worker.pendingId = undefined;
    if (task) {
      task.worker = undefined;
      task.pendingId = undefined;
    }
    if (task && !task.settled) {
      this.failTask(task, probeError("FS_PROBE_WORKER_EXITED", `文件系统探测进程提前退出（exit=${code ?? "null"}, signal=${signal ?? "null"}）。`));
    } else {
      this.pump();
    }
  }

  /** Only a helper that actually completed work may enter the idle pool. */
  private releaseWorker(worker: Worker): void {
    worker.task = undefined;
    worker.pendingId = undefined;
    if (this.disposed || worker.phase !== "busy" || !worker.child.connected) {
      this.destroyWorker(worker);
      return;
    }
    worker.phase = "idle";
    this.idle.add(worker);
    this.refWorker(worker, false);
    worker.idleTimer = setTimeout(() => {
      worker.idleTimer = undefined;
      this.idle.delete(worker);
      this.destroyWorker(worker);
    }, this.idleTimeoutMs);
    worker.idleTimer.unref?.();
  }

  private clearIdleTimer(worker: Worker): void {
    if (worker.idleTimer === undefined) return;
    clearTimeout(worker.idleTimer);
    worker.idleTimer = undefined;
  }

  private refWorker(worker: Worker, referenced: boolean): void {
    const channel = worker.child.channel;
    try {
      if (referenced) {
        worker.child.ref();
        channel?.ref?.();
      } else {
        channel?.unref?.();
        worker.child.unref();
      }
    } catch {
      // A helper may exit between checks; its exit handler cleans the pool.
    }
  }

  private destroyWorker(worker: Worker): void {
    if (worker.phase === "destroyed") return;
    const wasExited = worker.phase === "exited";
    this.clearIdleTimer(worker);
    this.idle.delete(worker);
    this.workers.delete(worker);
    const task = worker.task;
    worker.task = undefined;
    worker.pendingId = undefined;
    if (task) {
      task.worker = undefined;
      task.pendingId = undefined;
    }
    worker.phase = "destroyed";
    if (wasExited) return;
    try {
      worker.child.kill();
    } catch {
      // Already gone; the exit handler is a no-op.
    }
  }
}

let defaultProbe: BoundedFsProbe | undefined;
let exitHookInstalled = false;

/** Process-wide production probe. Helpers are reaped on idle, unload cleanup, and parent exit. */
export function getDefaultFsProbe(): BoundedFsProbe {
  if (!defaultProbe || defaultProbe.isDisposed()) {
    defaultProbe = new BoundedFsProbe();
    if (!exitHookInstalled) {
      exitHookInstalled = true;
      process.once("exit", () => defaultProbe?.dispose());
    }
  }
  return defaultProbe;
}

/** R139 r2 / S-02: plugin unload calls this explicitly instead of waiting for process exit. */
export function disposeDefaultFsProbe(): void {
  const probe = defaultProbe;
  defaultProbe = undefined;
  probe?.dispose();
}
