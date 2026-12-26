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
 *  - a hard concurrency ceiling (at most `maxConcurrency` helper processes);
 *  - single-flight deduplication keyed by operation + normalized path;
 *  - a hard per-operation deadline (including queue wait and helper startup);
 *  - idle helper reaping and parent-exit cleanup, so no orphans accumulate.
 *
 * `operations` and `workerSource` are dependency-injection seams for tests.
 * Production uses neither override.
 */

export const DEFAULT_FS_PROBE_CONCURRENCY = 4;
export const DEFAULT_FS_PROBE_TIMEOUT_MS = 2_000;
export const DEFAULT_FS_PROBE_IDLE_MS = 5_000;
export const FS_PROBE_TIMEOUT_CODE = "FS_PROBE_TIMEOUT";

export type FsProbeOperation = "stat" | "realpath";

export type ProbeStatInfo = {
  isDirectory(): boolean;
  isFile(): boolean;
};

export type FsProbeOperations = {
  stat?(path: string): Promise<ProbeStatInfo>;
  realpath?(path: string): Promise<string>;
};

export type FsProbeOptions = {
  /** Hard ceiling for simultaneously running probes and helper processes. */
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

type Worker = {
  child: HelperProcess;
  busy: boolean;
  exited: boolean;
  destroyed: boolean;
  task?: Task;
  pendingId?: number;
  idleTimer?: ReturnType<typeof setTimeout>;
  startup?: { resolve(worker: Worker): void; reject(error: unknown): void };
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
    return [...this.workers].filter((worker) => !worker.exited && typeof worker.child.pid === "number").map((worker) => worker.child.pid!);
  }

  /** Kill every helper and reject pending work. Safe to call more than once. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const task of [...this.queue]) {
      if (task.settled) continue;
      task.settled = true;
      this.clearTask(task);
      task.reject(probeError("FS_PROBE_DISPOSED", "文件系统探测服务已关闭。"));
    }
    this.queue.length = 0;
    for (const worker of [...this.workers]) {
      const task = worker.task;
      if (task && !task.settled) {
        task.settled = true;
        task.worker = undefined;
        task.pendingId = undefined;
        this.clearTask(task);
        task.reject(probeError("FS_PROBE_DISPOSED", "文件系统探测服务已关闭。"));
      }
      this.destroyWorker(worker);
    }
  }

  private enqueue(op: FsProbeOperation, path: string): Promise<unknown> {
    if (this.disposed) return Promise.reject(probeError("FS_PROBE_DISPOSED", "文件系统探测服务已关闭。"));
    const key = `${op}\u0000${path}`;
    const existing = this.inflight.get(key);
    if (existing) return existing;
    let resolve!: (value: unknown) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<unknown>((res, rej) => { resolve = res; reject = rej; });
    const task: Task = { key, op, path, promise, resolve, reject, settled: false, started: false };
    this.inflight.set(key, promise);
    // The deadline starts when the caller asks: queueing behind hung probes is bounded too.
    task.timer = setTimeout(() => this.timeoutTask(task), this.timeoutMs);
    this.queue.push(task);
    this.pump();
    return promise;
  }

  private pump(): void {
    if (this.disposed) return;
    while (this.active.size < this.maxConcurrency && this.queue.length > 0) {
      const task = this.queue.shift()!;
      if (task.settled) continue;
      task.started = true;
      this.active.add(task);
      this.startTask(task);
    }
  }

  private startTask(task: Task): void {
    const injected: ((path: string) => Promise<unknown>) | undefined = task.op === "stat"
      ? this.operations?.stat
      : this.operations?.realpath;
    if (injected) {
      Promise.resolve()
        .then(() => injected(task.path))
        .then((value) => this.completeTask(task, value), (error) => this.failTask(task, error));
      return;
    }
    this.acquireWorker().then((worker) => {
      if (task.settled || this.disposed) {
        this.releaseWorker(worker);
        return;
      }
      if (worker.exited || worker.destroyed) {
        this.failTask(task, probeError("FS_PROBE_WORKER_EXITED", "文件系统探测进程已退出。"));
        return;
      }
      const id = ++this.sequence;
      task.worker = worker;
      task.pendingId = id;
      worker.busy = true;
      worker.task = task;
      worker.pendingId = id;
      this.refWorker(worker, true);
      const request: Request = { id, op: task.op, path: task.path };
      try {
        worker.child.send(request, (error) => {
          if (error) this.handleChildError(worker, error);
        });
      } catch (error) {
        this.handleChildError(worker, error);
      }
    }, (error) => this.failTask(task, error));
  }

  private completeTask(task: Task, value: unknown): void {
    if (task.settled) return;
    task.settled = true;
    this.clearTask(task);
    const worker = task.worker;
    task.worker = undefined;
    task.pendingId = undefined;
    if (worker) this.releaseWorker(worker);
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
    if (worker) this.releaseWorker(worker);
    task.reject(error);
    this.pump();
  }

  private timeoutTask(task: Task): void {
    if (task.settled) return;
    task.settled = true;
    this.clearTask(task);
    const worker = task.worker;
    task.worker = undefined;
    task.pendingId = undefined;
    // A hung OS syscall cannot be cancelled in place: kill the whole helper.
    // If the helper was still starting, its acquire continuation sees the
    // settled task and releases/disposes the late process instead.
    if (worker) this.destroyWorker(worker);
    task.reject(new FsProbeTimeoutError(task.op, this.timeoutMs));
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

  private acquireWorker(): Promise<Worker> {
    for (const worker of this.idle) {
      this.idle.delete(worker);
      this.clearIdleTimer(worker);
      if (!worker.exited && !worker.destroyed && worker.child.connected) return Promise.resolve(worker);
      this.destroyWorker(worker);
    }
    return this.spawnWorker();
  }

  private spawnWorker(): Promise<Worker> {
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
    const worker: Worker = { child, busy: false, exited: false, destroyed: false };
    this.workers.add(worker);
    return new Promise<Worker>((resolve, reject) => {
      let settled = false;
      const startupTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        worker.startup = undefined;
        this.destroyWorker(worker);
        reject(probeError("FS_PROBE_WORKER_UNAVAILABLE", "文件系统探测进程启动超时。"));
      }, Math.max(1_000, this.timeoutMs));
      startupTimer.unref?.();
      worker.startup = {
        resolve: (readyWorker) => {
          if (settled) return;
          settled = true;
          clearTimeout(startupTimer);
          resolve(readyWorker);
        },
        reject: (error) => {
          if (settled) return;
          settled = true;
          clearTimeout(startupTimer);
          reject(error);
        },
      };
      child.on("message", (message: unknown) => this.handleMessage(worker, message as Reply));
      child.once("error", (error) => this.handleChildError(worker, error));
      child.once("exit", (code, signal) => this.handleChildExit(worker, code, signal));
    });
  }

  private handleMessage(worker: Worker, message: Reply): void {
    if (!message || typeof message !== "object") return;
    if ("type" in message && message.type === "ready") {
      const startup = worker.startup;
      worker.startup = undefined;
      startup?.resolve(worker);
      return;
    }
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
    if (worker.destroyed) return;
    const code = (cause as NodeJS.ErrnoException | undefined)?.code ?? "FS_PROBE_WORKER_ERROR";
    const message = (cause as Error | undefined)?.message ?? String(cause);
    if (worker.startup) {
      const startup = worker.startup;
      worker.startup = undefined;
      this.destroyWorker(worker);
      startup.reject(probeError("FS_PROBE_WORKER_UNAVAILABLE", `文件系统探测进程不可用（${code}）：${message}`));
      return;
    }
    const task = worker.task;
    if (!task) {
      this.destroyWorker(worker);
      return;
    }
    task.worker = undefined;
    task.pendingId = undefined;
    worker.task = undefined;
    worker.pendingId = undefined;
    this.destroyWorker(worker);
    this.failTask(task, probeError("FS_PROBE_WORKER_ERROR", `文件系统探测进程失败（${code}）：${message}`));
  }

  private handleChildExit(worker: Worker, code: number | null, signal: NodeJS.Signals | null): void {
    worker.exited = true;
    this.clearIdleTimer(worker);
    this.idle.delete(worker);
    this.workers.delete(worker);
    const startup = worker.startup;
    worker.startup = undefined;
    if (startup) startup.reject(probeError("FS_PROBE_WORKER_UNAVAILABLE", `文件系统探测进程启动失败（exit=${code ?? "null"}, signal=${signal ?? "null"}）。`));
    const task = worker.task;
    worker.task = undefined;
    worker.pendingId = undefined;
    if (task) task.worker = undefined;
    if (task && !worker.destroyed) {
      this.failTask(task, probeError("FS_PROBE_WORKER_EXITED", `文件系统探测进程提前退出（exit=${code ?? "null"}, signal=${signal ?? "null"}）。`));
    }
  }

  private releaseWorker(worker: Worker): void {
    worker.busy = false;
    worker.task = undefined;
    worker.pendingId = undefined;
    if (this.disposed || worker.exited || worker.destroyed || !worker.child.connected) {
      this.destroyWorker(worker);
      return;
    }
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
    if (worker.destroyed) return;
    worker.destroyed = true;
    this.clearIdleTimer(worker);
    this.idle.delete(worker);
    this.workers.delete(worker);
    worker.busy = false;
    worker.task = undefined;
    worker.pendingId = undefined;
    const startup = worker.startup;
    worker.startup = undefined;
    if (startup) startup.reject(probeError("FS_PROBE_WORKER_UNAVAILABLE", "文件系统探测进程已销毁。"));
    if (worker.exited) return;
    try {
      worker.child.kill();
    } catch {
      // Already gone; the exit handler is a no-op.
    }
  }
}

let defaultProbe: BoundedFsProbe | undefined;

/** Process-wide production probe. Helpers are reaped on idle and on parent exit. */
export function getDefaultFsProbe(): BoundedFsProbe {
  if (!defaultProbe) {
    const probe = new BoundedFsProbe();
    defaultProbe = probe;
    process.once("exit", () => probe.dispose());
  }
  return defaultProbe;
}
