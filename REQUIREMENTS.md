# 点击用默认程序打开 — 原始需求档案

- 插件 ID：`ctrl-click-explorer`
- 最后更新：`2026-12-24`（派单 228-B 阶段二（普通提交并推送 `origin dev`，版本保持 `0.5.4`、SDK `0.22.4`，不改 main/tag/不发版/不重载插件）：仅三仓 `sync-gates --apply` 同步 228-M 定稿母版 `shared/private-text-redaction.ts`（SHA-256 `13a1fb26…`，PEM 私钥整块/未闭合 fail-closed）与 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `a494b1f3…`，487 条 = 475 保留 + 12 条 `d228m-*`）；新增 `tests/fix228b-stage2-redaction.test.mjs` 验证三生产出口对合成假 PEM 整块单占位 `[REDACTED]`/幂等/零残片、截断 fail-closed、公开证书保留；`fix-215b-email-redaction` 旧计数断言更新 487 并追加 `d228m-*` ID、绑定名同步；`doc-structure` 排序期望仅因新增 228-B 阶段二记录调整并保留全部旧顺序断言；本轮按派单只跑定向测试/静态与类型/编译门禁，全量 `npm test` 留待 229 重写后发版前必跑）；前次 派单 228-B 阶段一（仅改工作树，不提交/不推送/不改版本号/main/tag/母版与向量夹具，版本保持 `0.5.4`、SDK `0.22.4`）：CCE-F1 宏 Office 清单补 `.ppsm` 并写清 Visio/Access 明示边界；CCE-F2 确认框与未确认 RPC 错误始终展示字面打开路径并在 `realPath` 规范化后不同时同时展示实际文件；CCE-F3 `sanitizeUiError(reason, maxLength?)` 支持预算上限，打开失败/Ctrl+定位提示先预留标题与 `origin`，长外部原因与极端路径均不挤掉映射指引；CCE-F4 尾分隔符/空白基名可执行判定；CCE-F5 目录不再误弹可执行确认；新增 `tests/fix228b-cce.test.mjs` 旧代码 16 红/4 通过 → 修后全绿并补真实浏览器验证）；前次 派单 224-B 阶段一+阶段二（阶段二仅推 `origin dev`，版本保持 `0.5.4`）：阶段二精准同步 224-M 定稿母版（SHA-256 `615c3d…`）与 475 条共享向量，三出口脱敏回归与 475 夹具完整性测试补充，全套门禁与全量测试通过；阶段一：CCE-01 服务端 `probeLocalPath`/`openLocalPathWithDeps` 用 `realpath.native` 取真实长名，字面或真实路径任一可执行即需确认，真实路径取不到且文件名含 `~数字` 近似 8.3 短名也需确认；实际返回与打开路径保持字面规范化路径；解析输出新增 `executable`/`realPath`，客户端据此弹确认并显示真实文件名，服务端每次独立重算。CCE-02 `sanitizeUiError` 先脱敏后截断上限 1000 带 `…[truncated]`，最终 toast/定位提示经 `boundUiText` 同样有界。脚本与真实浏览器回归先红后绿。前次 派单 220-A 阶段二：经 `sync-gates --apply --repos ctrl-click-explorer` 同步 220-M 共享母版（SHA-256 `f165b1e5…`，444 条向量）；既有脱敏测试 `tests/fix-215b-email-redaction.test.mjs` 补 220-M 回归经 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 覆盖引号内含 @、域字面量、`alice@example.网站优化` 保留“优化”、`alice@example.mov` 整封、`clip@2x.mov` 原样，精确输出与幂等；旧 217-M 副本先红后同步转绿；阶段一 REQ-07/变更记录结构与字节修复保持绿；全套门禁通过并推 `origin dev`；SDK/清单基线保持 `0.22.4` / `>=0.22.4`，版本保持 `0.5.4`。前次 220-A 阶段一：CCE-218B-DOC-01 文档结构修复与 REQ-09；218-B：217-M 续同步）
- 维护规范：遵循 `paseo-island/requirements-spec.md`；凡需求新增、修改、纠偏或退役，须在同一次改动提交中同步更新本文件及对应自动化测试绑定。

## 需求条目

### REQ-01：Windows 桌面端点击本地路径链接用默认程序打开
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— `OVERVIEW.md` 首段、`client/gesture.ts`、`server/open-path.ts`。
- 原始需求：用户在与本机桌面同机的 Windows 宿主上，直接点击回复里的本地路径链接即用系统默认程序打开（等同双击），目录链接打开目录；浏览器/手机端与非 Windows 不接管。
- 验收场景与真实宿主契约：
  1. 真实左键单击带盘符/file:/// 链接经 daemon `explorer.exe`/`rundll32` 打开；右键、合成点击、修饰键不接管。
  2. 一个链接打开中再次点击同链接视为双击忽略，点击其他链接交还 Paseo。
  3. 真实浏览器（playwright-core 无头 Edge）中渲染含 `data-message-id` 消息区与嵌套 Markdown 链接的真实 DOM，挂载真实客户端手势监听：可信左键单击触发 `openLocalPath`，捕获期竞争下宿主处理器收不到被接管的点击。
- 验证级别：`auto`
- 自动化验证：
  - `tests/gesture.test.mjs` :: `a plain click opens the file through its default application`
  - `tests/gesture.test.mjs` :: `a repeat click on the link still opening is swallowed as a double click`
  - `tests/ui-e2e/verify-ui.mjs` :: `真实左键单击消息区本地路径链接`
  - `tests/ui-e2e/verify-ui.mjs` :: `嵌套 Markdown 链接`
  - `tests/ui-e2e/verify-ui.mjs` :: `打开中重复点击同链接被吞`

### REQ-02：Ctrl+点击在文件管理器中定位
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— OVERVIEW、`client/gesture.ts` reveal、桌面桥 editor.listTargets/openTarget。
- 原始需求：用户按住 Ctrl 点击本地路径链接时在文件管理器中定位并选中该文件，而非打开。
- 验收场景与真实宿主契约：
  1. Ctrl+点击经桌面桥 file-manager 目标定位；缺少文件管理器能力时普通打开仍可用并上报一次诊断。
  2. 本机不存在时 Ctrl+点击提示不存在，普通点击交还 Paseo。
  3. 真实浏览器中真实 Ctrl+点击触发 `editor.openTarget` 定位选中（零打开）；缺失文件 Ctrl+点击的中文错误经通知条真实渲染且像素高度 > 0。
- 验证级别：`auto`
- 自动化验证：
  - `tests/gesture.test.mjs` :: `Ctrl+click still reveals the file in the file manager`
  - `tests/gesture.test.mjs` :: `Ctrl+click on a missing local file shows error and does not replay`
  - `tests/ui-e2e/verify-ui.mjs` :: `真实 Ctrl+点击`
  - `tests/ui-e2e/verify-ui.mjs` :: `本机不存在：普通点击回放交还宿主`

### REQ-03：可执行文件打开前防误点确认
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— OVERVIEW「可执行文件确认」、`shared/executable.ts`、`server/open-path.ts` 确认镜像。
- 原始需求：用户点击会执行代码的文件（exe/脚本/宏文档等保守清单）时先弹一次确认，取消绝不启动；服务端镜像强制携带确认契约。
- 验收场景与真实宿主契约：
  1. 清单内扩展名（含无主名 dotfile、尾随点/空格/尾分隔符剥离后得到基名）触发确认；取消不打开；228-B 起 `.ppsm` 入清单、目录名不触发确认（详见 REQ-12）。
  2. 服务端对未携带 confirmed 的可执行打开拒绝；ADS 流后缀/尾随点空格段在解析与服务端双层拒绝。
  3. 真实浏览器中点击 `.exe` 夹具链接弹出真实 DOM 确认框（像素高度 > 0），真实点击「取消」零启动、再点「打开」携带 `confirmed: true`。
  4. **确认清单文档与代码一致（CCE-R46-01，派单 137-D）**：`shared/executable.ts` 的保守清单实为**五组**（Windows 程序/脚本/shell 命令、解释型脚本、安装包、其他 shell 注册格式、宏 Office 文档），OVERVIEW 必须逐项列出代码集合中的**每一个**扩展名并按同样组数分组，措辞统一为「五类 / five groups」。此前 OVERVIEW 称「四类」且全仓 `*.md` 零提及第五组 11 项（`.chm` `.xll` `.inf` `.sct` `.wsc` `.settingcontent-ms` `.diagcab` `.vb` `.ws` `.gadget` `.msu`），代码注释亦低估组数——代码更保守（多确认）无功能/安全缺陷，但会误导按文档做的审计。现由确定性单测锁定「文档↔代码清单一致 + 组数一致 + 第五组确实触发确认（含大小写/尾随点/尾随空格变体）+ 故意不列入的格式仍不确认」。
- 验证级别：`auto`
- 自动化验证：
  - `tests/gesture.test.mjs` :: `executables ask first and a cancel never launches anything`
  - `tests/open.test.mjs` :: `an executable file is opened only with the confirmation flag`
  - `tests/ads-stream.test.mjs` :: `parseLinkTarget rejects every ADS stream suffix after the drive prefix`
  - `tests/ui-e2e/verify-ui.mjs` :: `.exe 夹具：确认框真实像素可见`
  - `tests/executable-docs.test.mjs` :: `CCE-R46-01: OVERVIEW lists every executable extension in the code set`
  - `tests/executable-docs.test.mjs` :: `CCE-R46-01: the fifth group (11 shell-registered formats) is documented explicitly`
  - `tests/executable-docs.test.mjs` :: `CCE-R46-01: the confirmation list is five groups in both OVERVIEW and the code comment`
  - `tests/executable-docs.test.mjs` :: `CCE-R46-01 anchor: the fifth group really triggers confirmation (behaviour, not just docs)`
  - `tests/gesture.test.mjs` :: `help files, Excel add-ins, setup scripts and script components need confirmation too`

### REQ-04：Linux 路径按设置映射且仅作用于消息区
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— OVERVIEW「Linux 路径映射」、`shared/path-mapping.ts`、`shared/local-path.ts`。
- 原始需求：用户查看 Linux 主机会话时，回复里的 Linux 绝对路径按最长前缀映射换算成本机 Windows 路径再打开；站内路由不被误判，未映射路径交还 Paseo。
- 验收场景与真实宿主契约：
  1. 最长前缀匹配且仅在段边界命中；映射仅作用于带 data-message-id 的消息区链接。
  2. 设置无效/未到达时不拦截 Linux 链接；网络共享 file://server 不被误读为 POSIX。
- 验证级别：`auto`
- 自动化验证：
  - `tests/mapping.test.mjs` :: `maps through the longest matching prefix and only on segment boundaries`
  - `tests/gesture.test.mjs` :: `a site-relative link outside the message area is never treated as a mapped Linux path`
  - `tests/path.test.mjs` :: `file://server/x stays null even when a mapping coincides with the authority`
  - `tests/path.test.mjs` :: `G3-CCE-03: rejects URL-encoded %20 trailing spaces after decoding`
  - `tests/ui-e2e/verify-ui.mjs` :: `设置屏真实渲染于 PageLayout 滚动壳体`
  - `tests/ui-e2e/verify-ui.mjs` :: `G3-CCE-01 设置保存失败`
  - `tests/ui-e2e/verify-ui.mjs` :: `非法映射保存被拒`
  - `tests/ui-e2e/verify-ui.mjs` :: `映射生效后消息区 Linux 链接按最长前缀换算打开`
  - `tests/ui-e2e/verify-ui.mjs` :: `非消息区站内路由链接`

### REQ-05：多主机下仅本机守护身份接管并持续重确认
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— OVERVIEW「身份确认/27B」、`client/gesture.ts` confirmLocalIdentity、`client/identity.ts`。
- 原始需求：用户连接多个主机时，只有桌面本机守护的插件实例接管本地链接；远程实例静默不接管；启动窗口 daemon 未就绪不永久放弃，就绪后自动接管。
- 验收场景与真实宿主契约：
  1. 身份经 client.paseo.hosts.list().self 与桌面桥 desktop_daemon_status 双确认；mismatch 完全静默。
  2. daemon-not-ready 仅 debug/info 级并持续重确认；持续桥失败保留设置页并恢复后接管，设置页不重复注册。
  3. **测试时钟确定性（CCE-R47-01，派单 139，仅测试基础设施）**：`tests/host-scope.test.mjs` 的身份重确认用例不再依赖真实时钟固定等待——轮次调度与尝试超时（生产代码无注入点的两处真实 setTimeout）用 Node `mock.timers` 确定性推进（tick+flush）；「不应发生」断言先推进到可证明的足够晚虚拟时间点再判断，不因假时钟变成空断言。保留 G3-CCE-05 显式真实定时器用例原样，并新增 dispose 清理待触发轮次定时器的真实定时器追踪用例（`active` 标志会拦截已触发轮次，唯有直接追踪定时器才能观测清理契约）。生产代码零改动；变异验证（轮次上限常量、上报阈值 `===`→`>=`、dispose 移除 clearTimeout）三处均被对应用例捕获后还原。
  4. **CCE-01 清理/中止边界（派单 207-D）**：`withTimeout` 接受可选 `AbortSignal`（既有三参调用兼容）；`confirmLocalIdentity` 接受可选 `signal`，在每轮开始、查询结算后、重试 `sleep` 返回后均检查取消/中止，`withTimeout` 在 signal 中止时同步 `clearTimeout` 并立即 reject（`settle` 吞掉后由 `isCancelled`/signal 判定返回 `query-failed`），注入 sleep 不响应中止时也通过中止竞速立即结束等待。`installClickExplorer` 卸载时 `disposeAbort.abort()` 同时覆盖身份查询、默认重试 sleep 与点击 RPC 的 `timed` 有界等待。验收：daemon-not-ready 重试 sleep 期间 dispose → 清理后 `desktop_daemon_status` / `hosts.list()` 调用计数不再增加、`runRound` 不等待 10 秒超时而立即结束、无活动定时器（含同步清理与推进 60 秒虚拟时间后仍为 0）；查询在途（两枚 10 秒 `withTimeout` 定时器挂起）时 dispose → 定时器立即清零、无重试/告警/诊断；直接中止 pending `confirmLocalIdentity` 在下一轮事件循环前以 `query-failed` 结算；注入 sleep 忽略 signal 时中止仍在同轮微任务内结算为 `query-failed` 且不发起下一轮。正常超时/重试/取消语义与既有 G3-CCE-05、CCE-R47-01 用例保持。
  5. **CCE-02 远程 mismatch 撤销仅设置页（派单 207-D）**：持久 `desktop-bridge-failed` 达阈值后注册的仅设置页由独立 stop 跟踪；后续桥恢复返回本机桌面 id、而安装宿主 `getDaemonIdentity` 返回不同远程 id → 本轮解析为 `mismatch`，立即调用该 stop、设置页活动贡献归零并从 `stops` 移除（最终 dispose 不再二次调用）；该轮及之后不新增警告、诊断、监听或其他注册，保持完全静默。正常从持久桥失败恢复为 `match` 时仍自动接管，设置页只注册一次（既有 `a persistent desktop-bridge-failed keeps settings...` 用例保持通过）；从未注册仅设置页的普通远程 `mismatch` 仍零注册、零清理调用。
- 验证级别：`auto`
- 自动化验证：
  - `tests/host-scope.test.mjs` :: `remote installation loaded first cannot handle desktop-local links`
  - `tests/host-scope.test.mjs` :: `a responsive bridge with a blank id is daemon-not-ready`
  - `tests/host-scope.test.mjs` :: `G3-CCE-04: transient daemon-not-ready during restart window reports nothing before the grace threshold`
  - `tests/host-scope.test.mjs` :: `G3-CCE-05: dispose cancels an active defaultSleep timer during identity retries`
  - `tests/host-scope.test.mjs` :: `G3-CCE-05: desktopDiagnosticRpc bounds missingFields count and item length`
  - `tests/host-scope.test.mjs` :: `a persistent desktop-bridge-failed keeps settings, reports once with where-context, and still mounts on recovery`
  - `tests/host-scope.test.mjs` :: `CCE-R47-01: dispose clears a pending re-confirmation round timer`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-01: dispose during the daemon-not-ready retry sleep stops later lookups and leaves zero active timers`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-01: dispose aborts in-flight identity attempts at once and clears both bounded timers`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-01: aborting a pending identity lookup settles confirmLocalIdentity promptly with query-failed`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-01: abort ends a retry sleep promptly even when an injected sleep ignores the signal`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-02: a recovered remote mismatch revokes the settings-only registration made during a persistent bridge outage`
  - `tests/ui-e2e/verify-ui.mjs` :: `设置屏真实渲染于 PageLayout 滚动壳体：编辑/保存成功提示像素可见`

### REQ-06：多分屏下提示不失声
- 状态：`active`
- 来源：历史提交与文档还原（待用户核对）—— OVERVIEW v0.4.5、`client/toast.tsx` 活跃实例集合。
- 原始需求：用户在多个 Agent 分屏间打开/关闭时，错误提示经 Paseo 通知条显示，关闭一个分屏不让其余分屏失声。
- 验收场景与真实宿主契约：
  1. 每个挂载的 ToastBridge 按唯一 token 跟踪，关闭仅移除自身实例。
- 验证级别：`auto`
- 自动化验证：
  - `tests/ui-structure/toast-bridge.test.ts` :: `a closed split pane never silences the remaining toast bridge`
  - `tests/ui-e2e/verify-ui.mjs` :: `本机不存在：普通点击回放交还宿主；Ctrl+点击中文错误提示像素可见`

### REQ-07：服务端日志与外部错误原因统一脱敏（可见目标/映射路径原样保留）
- 状态：`active`
- 来源：用户原始指令（2026-12-20 派单 51-D G4-05，依据 r1-audit-G4.md）＋ 2026-12-23 派单 144（CCE-Z2-01 必修：接入共享模块并补齐 UI 出口）＋ 2026-12-23 派单 146-N 返工裁定（提示可用性：用户目标路径与映射前后路径属功能语义，不得遮；仅外部原因与日志脱敏）。
- 原始需求：用户/维护者查看插件日志时，RPC 失败、映射读取告警、桌面桥诊断与 toast 无桥 console 兜底应为单行、长度受限、保留诊断前缀与失败原因，且不含绝对路径（含空格、撇号、括号 `Program Files (x86)`）、邮箱地址、凭据明文（Bearer/Basic、URL userinfo、常见令牌前缀、单双引号/JSON 键值及 `PGPASSWORD` 等无分隔符前缀键名）。用户在本机桌面看到 Ctrl+点击失败提示时，**用户自己点击的目标路径、Linux 路径映射前后的两个路径原样显示**（同屏链接本就可见，用户需据此判断映射哪里错）；**外部错误原因（`error.message`、宿主 `saveError`）**中的其他绝对路径、邮箱与凭据仍不可见。全部路径/凭据/邮箱规则唯一来自 `shared/private-text-redaction.ts`（母版同步副本）；本仓不再自带路径或凭据正则。
- 验收场景与真实宿主契约：
  1. 日志漏斗 `sanitizeLogLine` 先把 `\r\n` 折成 ` ⏎ `，再委托共享 `redactPrivateText`（mode `all`、`redactEmails:true`、上限 800、截断标记 `…[truncated]` 计入上限）：超长中性诊断截到 <=800 且保留 `[rpc] ... fail` 前缀与 marker；超长 `input.path` 由共享路径扫描整段隐藏（保留前缀与失败原因）；零路径残片、零邮箱、零凭据明文。
  2. `traceErrors` 的 resolve/open 两处 RPC 失败告警、`pathMappingsWatch` 的 read/push 失败告警、`desktopDiagnosticRpc` 的结构化诊断日志以及 toast bridge 无桥时的 `console.warn` 兜底全部经同一日志漏斗；诊断前缀 `[rpc] label fail`、`[path-mappings] ... fail`、`[ctrl-click-explorer]` 与失败原因/错误码保留。无桥 fallback 属日志，即使消息含本应可见的目标/映射路径，也整行脱敏并保持单行/800 上限。
  3. 界面出口（146-N 裁定）：`client/gesture.ts` Ctrl+点击不存在分支的提示无外部 `error.message`，其目标路径 `${resolved.path}`、`origin` 中的 `${linuxPath}` 与 `${resolved.path}`、固定标题/错误码原样显示，不整条过 `sanitizeUiError`；打开失败 catch 只对**外部原因** `sanitizeUiError(reason)`（共享 mode `all`、`redactEmails:true`，保留占位 `[路径已隐藏]`/`~`/`[邮箱已隐藏]`/`[REDACTED]`），随后拼接原样 `origin` 的映射前后路径与固定标题。`client/toast.tsx` 的已挂载 host `api.error(message)` 不再二次整体脱敏（否则会再次遮掉可见路径）；已核对 `show` 的全部生产调用者仅 `index.client.ts` 的 `showError: message => toast.show(message)`，其唯一生产调用者是 `gesture.ts` 的上述组装结果；任何未来直接传外部错误文本的调用者必须自行先脱敏。无桥 `console.warn` 仍整行经 `sanitizeUiLogLine`。`client/settings.tsx` 宿主 `saveError` 仍经 `sanitizeUiError`。保留 `标题\ndetail` 换行、固定中文文案与失败原因；设置页/映射的功能性路径值和本地固定校验文案不入脱敏；可执行确认框展示“将用系统默认程序打开可执行文件”的程序路径仍为显式功能例外。
  4. 端到端回归：D144 日志/外部原因用例按新契约更新（缺失文件提示显示原样目标路径；toast host API 原样转发组装文案；无桥日志整行脱敏；设置页 saveError 仍脱敏），新增 D146-CE-01 映射失败用例——真实 `showError` 输出同时包含换算前 Linux 路径与换算后 Windows 路径（打开失败分支与缺失 Ctrl+点击分支），而外部原因里的 `Program Files (x86)`/撇号路径/邮箱/`PGPASSWORD=…` 仍为占位符、零原文残留；真实无头浏览器用例同时验证可见目标、映射前后路径像素可见及外部原因零泄漏。
  5. **生产脱敏漏斗普通邮箱回归（CCE-03/X-01，派单 207-D）**：已核验 `shared/ui-error.ts` 的 `sanitizeUiError`（`mode:"all", redactEmails:true`）与 `sanitizeUiLogLine`（`mode:"all", redactEmails:true, maxLength:800`）及薄委托 `server/log-sanitize.ts` 的 `sanitizeLogLine` 均走共享权威 `redactPrivateText`；新增用例从生产导出直接输入普通邮箱 `alice@example.com`、带 `+tag` 的 `bob.smith+tag@corp.example.org`（含 `: note` 后缀），断言三者输出均为 `[邮箱已隐藏]` 占位且保留 `git config user.email failed for` / `contact` / `plain` 等诊断上下文、无 `@` 与邮箱片段残留；同一外部原因同时含 `first.last@example.com` 与主目录绝对路径时，邮箱占位可读且路径仍被遮。既有 D144-CE-03/D146-CE-01 的真实 `showError` 邮箱断言保持通过。
  6. **句末标点邮箱与资源名/版本回归（派单 215-B，同步 213-M 共享脱敏母版）**：`sync-gates --apply --repos ctrl-click-explorer` 同步 `shared/private-text-redaction.ts` 与 353 条 `tests/fixtures/path-redaction-vectors.json`，本仓 `shared/ui-error.ts` 继续只配置共享权威、无本地正则。`sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 对 `Failed for alice@example.com.`、`SMTP rejected alice@example.com.`、`alice@example.com.`、`**alice@example.com.**`、`mail alice@example.com-` 整封遮为 `[邮箱已隐藏]` 并保留外部句点/连字符/Markdown 包裹；`icon@2x.webp`、`assets/icon@2x.png`、`left-pad@1.3.0-rc` 及二者混排原样保留不误遮；对 `sanitizeUiError` 与 `sanitizeUiLogLine`（严格 ≤800）扫描 0–300 字前缀零 `alice`/`example`/`@example`/`alice@` 明文或片段泄漏；`tests/fix-215b-email-redaction.test.mjs` 三条锁定。
  7. **217-M 续同步与五类边界强回归（派单 218-B）**：`sync-gates --apply --repos ctrl-click-explorer` 将 `shared/private-text-redaction.ts`（SHA-256 `dbf9a776…`）与 353 条 `tests/fixtures/path-redaction-vectors.json` 同步为 217-M 根治版。`sanitizeUiError`、`sanitizeUiLogLine`、`sanitizeLogLine` 三出口精确输出并幂等：`SMTP rejected alice@example.com-please` → `SMTP rejected [邮箱已隐藏]-please`；`alice@example.中国`、`alice&bob@example.com`、`"alice ops"@example.com` → `[邮箱已隐藏]`；`联系 alice@例子.公司失败` → `联系 [邮箱已隐藏]失败`，尾词「失败」保留绝不被吞；`icon@2x.webp`、`left-pad@1.3.0-rc` 及句内形态原样可读，不出现任何误遮占位。`tests/fix-215b-email-redaction.test.mjs` 两条 218-B 强回归绑定如下。
- 验证级别：`auto`
- 自动化验证：
  - `tests/log-sanitize.test.mjs` :: `sanitizeLogLine redacts Bearer`
  - `tests/log-sanitize.test.mjs` :: `traceErrors logs a single bounded redacted line`
  - `tests/log-sanitize.test.mjs` :: `G4-05 sanitizeLogLine truncates a 10000-char value to <=800 with a marker and keeps the prefix`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-01: real RPC failure logs hide spaced/apostrophe paths and prefixed credentials but keep the reason`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-02: Ctrl+click missing-file toast shows the clicked target path with spaces/apostrophe and keeps ENOENT`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-03: open-failure toast hides spaced/apostrophe paths, an email and a PGPASSWORD value in the external reason but keeps the failure reason`
  - `tests/redaction-regression.test.mjs` :: `D146-CE-01: mapped-path failures show both the clicked Linux path and mapped Windows path, while external other paths/email/credentials stay hidden`
  - `tests/redaction-regression.test.mjs` :: `207-D CCE-03: production sanitizeUiError and sanitizeUiLogLine redact ordinary email addresses`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE: sanitizeUiError masks sentence-final alice@example.com. forms and keeps surrounding text/punctuation`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE: sanitizeUiError keeps non-email icon@2x.webp and left-pad@1.3.0-rc readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE: sanitizeUiError and sanitizeUiLogLine leak no plaintext or fragment across a 0–300 prefix scan`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine mask hyphen-suffix, IDN, ampersand and quoted-local emails exactly`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine keep icon@2x.webp and left-pad@1.3.0-rc readable`
  - `tests/ui-structure/toast-bridge.test.ts` :: `D144-CE-04: toast bridge keeps assembled UI paths for the host toast but redacts the whole no-bridge log line`
  - `tests/ui-structure/settings-structure.test.ts` :: `D144-CE-05: a host saveError with private paths and a prefixed credential is funneled, reason kept`
  - `tests/ui-e2e/verify-ui.mjs` :: `D146-N: 真实通知条保留目标与映射路径，仅外部原因中的其他路径/邮箱/凭据脱敏且像素可见`

### REQ-08：文档现时态 SDK 版本与代码一致
- 状态：`active`
- 来源：用户原始指令（2026-12-20 派单 51-D G4-02，依据 r1-audit-G4.md）。
- 原始需求：维护者按 OVERVIEW/INSTALL 同步主机时，现时态 SDK 叙述应与 package.json 实际 pin 一致（0.22.4），清单运行底线与 `paseo-plugin.json` 的 `requirements.paseo` 一致（`>=0.22.4`），历史 changelog 原文保留。
- 验收场景与真实宿主契约：
  1. OVERVIEW 首段/身份确认段与 INSTALL 的 SDK 叙述为 `0.22.4`、Paseo 底线为 `>=0.22.4`，与 `package.json` devDependency 精确 pin `0.22.4`、`package-lock.json`（plugin/client/protocol/relay 均 `0.22.4`）、已安装 `node_modules/@getpaseo/*`（均 `0.22.4`）及 `paseo-plugin.json` 一致；v0.5.0/v0.5.2 等历史条目保留旧版本原文不改。
  2. 当前宿主锚点以 Paseo `0.22.4` 表述（渲染层 `data-message-id`、行内路径/行号规则）；`0.20.3`/`0.21.x` 只作为历史来源或“自…起未变”的沿革说明保留，不再作为现时态宿主版本。
- 验证级别：`manual-only`
- 自动化验证：无（文档一致性核对，无法由运行时单测覆盖；最近实测 2026-12-24 派单 207-D 人工核对 OVERVIEW.md / INSTALL.md 现时态 SDK 叙述为 `0.22.4`、底线 `>=0.22.4`，与 package.json `0.22.4`、package-lock 及已安装 `@getpaseo/plugin`/`client`/`protocol`/`relay` `0.22.4`、清单 `>=0.22.4` 一致，历史条目保留；check-docs 机器门禁同步 PASS，`sync-gates --check --repos ctrl-click-explorer` PASS）。
- 无法自动化的具体原因：文档现时态叙述与历史条目的区分属语义核对，确定性脚本门禁（check-requirements）校验结构而非文档措辞。

### REQ-09：权威需求档案结构与文档字节完整性（派单 220-A）
- 状态：`active`
- 来源：用户原始指令（2026-12-24 派单 220-A，依据 `artifacts/self-check-204/final-zero-219-z2.md` CCE-218B-DOC-01）。**未发版**：仅推 `origin dev`，不改 `main`、不打 tag、不改版本号（保持 `0.5.4`）。
- 原始需求：维护者与发版审计按 REQUIREMENTS.md 权威章节阅读时，REQ-07 的编号验收项 1–7 必须全部位于「验收场景与真实宿主契约」列表内并排在「验证级别」「自动化验证」之前；需求变更记录必须位于「需求变更记录」章节内且最新记录置顶；「最后更新」摘要反映当前状态；本仓全部 Markdown 不含游离 CR 及除 LF/TAB 外的 C0 控制字符。
- 验收场景与真实宿主契约：
  1. REQ-07「验收场景与真实宿主契约」下的编号列表为连续的 1–7，第 7 条为派单 218-B 的 217-M 续同步与五类边界强回归；「验证级别：`auto`」「自动化验证：」位于全部编号验收项之后，验证块中不再残留脱出编号列表的 217-M 段落。
  2. 「需求变更记录」章节内首条为派单 220-A（本项文档结构修复），其下紧邻派单 218-B 记录，再后为 215-B/207-D 等既有历史记录；218-B 记录不再出现在「非目标与显式取舍」章节；「最后更新」摘要同步到 220-A 并保留 218-B/207-D 脉络与 0.22.4 基线。
  3. 本仓全部 Markdown 文件按字节扫描无游离 CR、无除 LF/TAB 外的 C0 控制字符（既有成对 CRLF 属正常换行）；结构断言由新增 `tests/doc-structure.test.mjs` 两条自动化绑定锁定。
- 验证级别：`auto`
- 自动化验证：
  - `tests/doc-structure.test.mjs` :: `220-A CCE-218B-DOC-01: REQ-07 acceptance item 7 and the 218-B change record live in their authoritative sections`
  - `tests/doc-structure.test.mjs` :: `220-A CCE-218B-DOC-01: every repo Markdown is free of stray CR and non-LF/TAB C0 control bytes`

### REQ-10：派单 220-A 阶段二 220-M 共享脱敏母版同步、444 向量与真实出口回归
- 状态：`active`
- 来源：用户原始指令（2026-12-24 派单 220-A 阶段二；母版 `private-text-redaction.ts` SHA-256 `f165b1e5…`、`path-redaction-vectors.json` SHA-256 `a711ddcb…` 共 444 条）。**未发版**：仅推 `origin dev`，不改 main/tag/版本号（保持 `0.5.4`）。
- 原始需求：同步 220-M 共享脱敏母版与 444 条向量；真实生产出口 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 对引号内含 @、域字面量、中文后缀保留“优化”、`.mov` 真 TLD 遮蔽、`clip@2x.mov` 资源名保留给出精确且幂等输出；旧 217-M 副本先红后同步转绿；需求档案结构/字节回归保持绿。
- 验收场景与真实宿主契约：
  1. `shared/private-text-redaction.ts` 与 `tests/fixtures/path-redaction-vectors.json`（444 条）经 `sync-gates --apply --repos ctrl-click-explorer` 同步；历史 218-B/215-B 的 353 向量记录保留。
  2. 既有脱敏测试 `tests/fix-215b-email-redaction.test.mjs` 补 220-M 组：`sanitizeUiError`、`sanitizeUiLogLine`、`sanitizeLogLine` 对 `"alice@example.com"@example.org` → `[邮箱已隐藏]`、`user@[192.168.1.1]` → `[邮箱已隐藏]`、`alice@example.网站优化` → `[邮箱已隐藏]优化`（保留“优化”）、`alice@example.mov` → `[邮箱已隐藏]`、`clip@2x.mov` 原样可读；逐出口精确输出与幂等、无地址片段泄漏。
  3. 旧 217-M 副本上 220-M 新用例红（引号本地部只遮内层 `"[邮箱已隐藏]"@example.org`），同步后绿；`tests/doc-structure.test.mjs` 结构与 Markdown 字节回归随新增 220-A 阶段二变更记录同步保持绿。证据 `artifacts/self-check-204/fix-220a/stage2/`（不入 Git）。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix-215b-email-redaction.test.mjs` :: `220-M CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine handle quoted-@, domain-literal, Chinese suffix and .mov exactly`

### REQ-11：派单 224-B 阶段一+阶段二 8.3 短名可执行真实判定、外部错误/最终提示有界与 224-M 母版同步
- 状态：`active`
- 来源：用户原始指令（2026-12-24 派单 224-B 阶段一/阶段二，依据 `artifacts/self-check-204/final-zero-224-z2.md` CCE-01/CCE-02、224-M 定稿母版与 `fix-224b` 红绿证据）。**未发版**：阶段二仅提交并推送 `origin dev`，不改 main/tag/版本号（保持 `0.5.4`），不安装或重载插件。
- 原始需求：Windows NTFS 8.3 短文件名别名（如 `MACRO~1.DOC` 指向真实 `macro-enabled-document.docm`）不得绕过可执行/宏文档打开前确认；不改变返回与实际打开的路径（避免影响 subst、映射盘、符号链接），由服务端用 `realpath.native` 取真实长文件名并计算“字面路径或真实路径任一为可执行类型”的判断，真实路径取不到且文件名像 8.3 短名（含 `~数字`）时也必须确认；解析结果返回该判断与真实文件名，客户端据此弹确认并显示真实文件名，服务端打开时独立重算、不信客户端字段；UI 外部错误原因先经共享母版脱敏再截断，上限 1000 字并带 `…[truncated]` 截断标记，最终 toast/定位提示文案也有界。
- 验收场景与真实宿主契约：
  1. **CCE-01**：`server/local-path.ts` `probeLocalPath` 新增可选 `realpathNative` 注入（生产默认 Node `fs.realpath.native`），对文件计算 `executable = 字面可执行 || 真实路径可执行 || (真实路径不可得 && 文件名含 ~数字)`，返回 `executable` 与 `realPath`（去掉 `\\?\` 扩展前缀仅供显示/判定），`path` 仍为字面 `win32.normalize` 结果；`shared/resolve-path.ts` 输出契约新增 `executable`（默认 false）与 `realPath`（nullable 默认 null）保持旧响应可解析；`server/open-path.ts` 每次打开独立调用 `probeLocalPath` 并按 `resolved.executable || 字面判定` 验 `confirmed`，未确认抛“需要先在界面中确认”，确认后 `launch` 与返回仍使用字面 `resolved.path`；`client/gesture.ts` `ResolvedPath` 携带可选 `executable/realPath`，`executable = resolved.executable === true || isExecutablePath(resolved.path)`，确认框显示 `resolved.realPath ?? resolved.path`，打开仍传 `resolved.path` 与该判断；真实 NTFS 夹具由 PowerShell `Scripting.FileSystemObject.GetFile(...).ShortPath` 生成短名（本机生成 `MACRO-~1.DOC` 指向 `macro-enabled-document.docm`），`probeLocalPath` 返回字面短路径且 `executable:true`、`realPath` 长名，未确认 `openLocalPathWithDeps` 拒绝且零启动、确认后启动字面短路径；注入 `realpathNative` 失败时短名样式 `MACRO~1.DOC` 仍需确认而普通 `report.txt` 不需；字面 `.exe` 在真实路径非可执行时仍受保护。
  2. **CCE-01 客户端交互**：解析返回 `{path:'C:\\work\\MACRO~1.DOC', executable:true, realPath:'C:\\work\\macro-enabled-document.docm'}` 时点击链接先弹确认并包含真实长文件名，取消零打开，确认后 `openPath` 收到字面短路径与 `confirmed:true`；真实无头浏览器夹具中断言确认框像素可见、取消零启动、确认打开字面短路径。
  3. **CCE-02**：`shared/ui-error.ts` 导出 `MAX_UI_ERROR_CHARS=1000`、`MAX_UI_MESSAGE_CHARS=1000`、`boundUiText`；`sanitizeUiError` 调共享 `redactPrivateText({mode:'all',redactEmails:true,maxLength:1000,truncationMarker:'…[truncated]'})` 先脱敏后截断；55000 字中性外部原因输出 ≤1000 且保留前缀与尾部标记，跨 1000 边界邮箱先整封替换为 `[邮箱已隐藏]` 无 local/domain/@ 残片且幂等；`client/gesture.ts` 两处 `showError`（打开失败、Ctrl+定位缺失）最终拼接文案经 `boundUiText` 有界，`client/toast.tsx` 挂载宿主 `api.error` 前再过 `boundUiText`；`client/settings.tsx` 的 `saveError` 经同一 `sanitizeUiError` 故 saveHint ≤1000；真实浏览器断言超长外部原因通知条文字 ≤1000、保留固定标题与截断标记且像素可见。
  4. **阶段二 224-M 精准同步**：仅经 `node scripts/sync-gates.mjs --apply --repos archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 精准同步 224-M 定稿母版 `shared/private-text-redaction.ts`（SHA-256 `615c3d…`）与 475 条共享向量（`tests/fixtures/path-redaction-vectors.json`，SHA-256 `728c35…`，较 220-M 新增 31 条 `d224-*` 混合文字 IDN/punycode、版本前缀域名、com1 类末标签整封遮蔽与非邮箱预发布版本保留向量）；三出口 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 经同一母版自动获得收紧，生产代码与既有 220-M/218-B/215-B 断言零改动通过；新增 `fix-215b-email-redaction.test.mjs` 224-M 两条回归覆盖混合文字 `vermögensberater`/punycode、`release-1.3.0-rc.example.com`、`example.com1`/`com1-please`/`com1` 后中文、`pkg@1.2.3-rc.dev` 等整封遮蔽并保留句末标点/连字符后缀/中文尾词，同时验证 `pkg@1.2.3-alpha.beta`、`pkg@v2.0.0-rc.canary`、`pkg@1.2.3-rc1.beta`、`pkg@1.2.3-01.beta` 等整个域名成立的预发布版本与既有 `icon@2x.webp`/`left-pad@1.3.0-rc` 正常业务文本保持可读，未发现非预期误伤；夹具完整性断言 475 条与代表性 `d224-*` ID。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: real NTFS 8.3 short name of a macro-enabled document requires confirmation on both resolve and open`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: real path executable also triggers when the literal path is not executable, and the real filename is shown`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: cancelling the short-name confirmation never opens anything`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: when realpath.native cannot resolve the target, a short-name-like basename (contains ~digits) still requires confirmation`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: literal executable remains guarded even if the resolved real path is not executable`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: sanitizeUiError redacts first then truncates neutral external reasons to <= 1000 chars with a truncation marker`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: installClickExplorer final toast message stays bounded and keeps the fixed title + marker for a huge external reason`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: the missing-target Ctrl+click prompt is bounded even for an extreme target path`
  - `tests/ui-e2e/verify-ui.mjs` :: `224-B CCE-01/02：服务端真实路径判定驱动确认并显示真实文件名；超长外部原因 toast 有界且像素可见`
  - `tests/fix-215b-email-redaction.test.mjs` :: `224-M CCE: mixed-script IDN, punycode, version-prefixed domains and com1-like labels mask whole; non-email prerelease versions stay readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `228-B/228-M CCE: the synced shared vector fixture carries all 487 entries including the 224-M and 228-M regressions`

### REQ-12：派单 228-B 阶段一 宏放映 `.ppsm`、字面/实际路径透明告知、有优先级的有界提示、尾分隔符可执行兜底与目录不误确认
- 状态：`active`
- 来源：用户原始指令（2026-12-24 派单 228-B 阶段一，依据 `artifacts/self-check-204/final-zero-227-z2.md` CCE-F1..F5 终审立项）。**阶段一仅改工作树**：不提交、不推送、不改版本号/main/tag、不发版、不安装或重载插件、不改 `scripts/` 与共享脱敏母版/向量夹具（保持 `0.5.4` / `0.22.4`）。
- 原始需求：确认清单补齐启用宏的 PowerPoint 放映 `.ppsm` 并写清 Visio/Access 明示边界；可执行确认框与未确认 RPC 错误始终展示实际打开的字面路径，真实目标与字面路径规范化比较不同时同时展示两者；外部错误提示不再无优先级前缀截断到 1000，而是先为固定标题与映射 `origin` 预留预算，仅剩余预算交给先脱敏后截断的外部原因，极端超长路径单独保底限长仍保留关键路径与指引；`realpath.native` 失败时带尾分隔符/空白的可执行或宏文档名仍需确认；名称为可执行扩展名的目录不再弹可执行确认。
- 验收场景与真实宿主契约：
  1. **CCE-F1 宏启用 Office 矩阵与边界**：`shared/executable.ts` `EXECUTABLE_EXTENSIONS` Office 组加入 `.ppsm`，与 `.docm/.dotm/.xlsm/.xltm/.xlam/.pptm/.potm/.ppam/.sldm/.xlsb` 同组受保护；宏启用格式大小写、尾随点/空格/尾分隔符变体均判可执行，现代无宏 OOXML（`.docx/.xlsx/.pptx`）、无宏放映（`.pps/.ppsx`）及旧式二进制/模板/加载项仍按明示决策不列入；Visio 宏绘图 `.vsdm/.vssm/.vstm` 与 Access `.accdb/.accde` 明确不纳入、不声称覆盖，维护者需单独决策才可纳入并须同步代码注释、OVERVIEW、REQUIREMENTS 与测试矩阵。既有 `executable-docs` 的「OVERVIEW 逐项列出代码集合 + 五组一致」断言保持并覆盖新格式。
  2. **CCE-F2 字面路径优先 + 实际目标透明**：`shared/executable.ts` 提供 `isSameExecutableTargetPath`/`formatExecutableTarget`，按 Windows 规范化（去扩展前缀、统一分隔符、解析 `.`/`..`、忽略尾分隔符与大小写）比较；`client/gesture.ts` 确认框固定为「将用系统默认程序打开可执行文件：\n<字面 resolved.path>」，仅当 `resolved.realPath` 存在且规范化后不同才追加「（实际文件：<realPath>）」；`server/open-path.ts` 未确认拒绝文案「打开可执行文件需要先在界面中确认：<字面路径>[（实际文件：…）]」同口径。真实 NTFS 8.3 短别名 `.DOC→macro-enabled-document.docm`、`.EXE→quarterly-report.execonfig`、真实文件符号链接 `report.exe→really-a-benign-notes.txt` 与普通 `.exe` 四类均验证 `probeLocalPath`、未确认拒绝零 `launch`、确认后 `launch`/返回仍为字面路径；客户端行为测试覆盖双向别名、普通 `.exe` 仅显示字面路径、大小写/分隔符/`..`/尾分隔符等价与旧宿主缺省 `realPath`；真实无头浏览器确认框渲染并断言同时可见字面与实际路径、取消零打开、普通 `.exe` 不重复显示实际文件。
  3. **CCE-F3 有优先级的有界提示**：`shared/ui-error.ts` `sanitizeUiError(message, maxLength = 1000)` 支持自定义上限，始终先脱敏后截断、marker 计入上限、默认仍 1000、非正预算返回空串；`client/gesture.ts` 打开失败提示先预留固定标题「无法用系统默认程序打开\n」与 `origin`（Linux 点击路径、映射后 Windows 路径、调整映射指引原样不二次脱敏），普通 `origin` 完整保留（预算上限 700 字），仅极端超长路径各自按首尾保留 + `…[truncated]` 限长且指引不丢；剩余预算交给 `sanitizeUiError(reason, budget)`，外部原因中的其他路径/邮箱/凭据脱敏占位仍保留，总长严格 ≤1000。Ctrl+点击缺失提示同样先保留固定标题/错误码与 `origin`、目标路径独立首尾限长，极端路径不再挤掉映射指引。脚本覆盖自定义上限、跨边界邮箱先脱敏、超长中性/敏感原因、极端映射路径与直接超长目标路径；真实无头浏览器断言超长外部原因及极端映射路径通知条像素可见、总长 ≤1000、标题/完整或关键 `origin`/指引保留且敏感片段零泄漏。
  4. **CCE-F4 尾分隔符/空白可执行兜底**：`shared/executable.ts` `isExecutablePath` 取 basename 前先剥离尾部 `[\\/]+` 与尾随空白（再做 Win32 尾随点/空格剥离），`server/local-path.ts` `judgeExecutable` 的 `shortNameSuspicious` 对去尾分隔符/空白后的基名判 `~\d`。注入 `realpath.native` 抛 EACCES 时真实 NTFS 文件 `setup.exe\`、`setup.exe/`、`macro-enabled-document.docm\` 与短名样式 `MACRO~1.DOC\` 均判 `executable: true`、`realPath: null`，未确认 `openLocalPathWithDeps` 拒绝且零 `launch`；普通 `report.txt\` 不被过度确认。
  5. **CCE-F5 目录不误弹确认**：`client/gesture.ts` 可执行判定改为 `resolved.kind === "file" && (resolved.executable === true || isExecutablePath(resolved.path))`；目录名 `release.exe`/`build.cmd`/`macro.DOCM` 由服务端返回 `kind:"directory", executable:false` 时客户端不弹确认、`openPath` 收到字面路径且 `confirmed:false`；真实文件 `release.exe` 仍弹确认。真实无头浏览器点击名为 `release.exe` 的目录直接按目录打开且确认真实 DOM 框不存在。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1: .ppsm joins the guarded macro-enabled Office registry with the full macro format matrix`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1 docs: OVERVIEW and REQUIREMENTS document .ppsm and the explicit Visio/Access boundary`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .DOC 8.3 alias to .docm: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .EXE 8.3 alias to .execonfig: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .exe symlink to benign note: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: an ordinary .exe whose real path normalizes to the literal shows only the literal path`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: paths that differ only by Windows case/separator normalization count as the same target`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: realPath null/absent (older host) still names the literal opened path`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .DOC short alias of a macro-enabled document: probe, RPC refusal and confirmation show literal+actual, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .EXE short alias of an execonfig file: probe, RPC refusal and confirmation show literal+actual, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real symlink: report.exe → really-a-benign-notes.txt is shown transparently in the confirmation and RPC refusal, and still opens literally after consent`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS: ordinary setup.exe shows only the literal path in both the confirmation and RPC refusal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 sanitizeUiError: custom maxLength caps after redaction (default stays 1000)`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 installClickExplorer: a very long external reason is sanitized within its own budget and the complete origin survives; total <= 1000`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 installClickExplorer: extreme mapped paths are bounded separately with key path head/tail + guidance kept and reason still has budget`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 Ctrl+click missing target: an extreme mapped path keeps title, both paths head/tail, guidance and stays bounded`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F4 shared isExecutablePath: trailing separators and whitespace are stripped before reading the basename`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F4 real NTFS: injected realpath EACCES still marks trailing-separator setup.exe and macro document names executable and unconfirmed opens launch nothing`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F5 client: directory named release.exe / build.cmd opens without the executable confirmation`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F5 client: a real FILE named release.exe still asks; kind=file is the deciding boundary`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F2：真实浏览器确认框同时展示字面打开路径与实际真实文件，普通 .exe 只展示字面路径`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F3：真实通知条面对超长外部原因与极端映射路径仍保留标题、完整/关键 origin 与指引，总长≤1000 且敏感信息零泄漏`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F5：真实浏览器点击名为 release.exe 的目录不弹可执行确认，直接按目录打开`

- 旧断言/夹具契约更新说明（逐条）：① `tests/gesture.test.mjs` 默认 `resolvePath` 替身原对任意路径返回 `kind:'directory'`，与真实服务端对存在的 `app.exe`/`.bat` 等文件返回 `kind:'file'` 不符，旧断言依赖已废止的“不区分 kind 一律确认”；按 CCE-F5 只把该默认替身改为 `kind:'file'`，全部既有断言（确认次数、取消零启动、超时后确认、`confirmed` 标记、非可执行不确认）原样保留，未删除或削弱任何断言。② `tests/doc-structure.test.mjs` 仅因新增最新 `228-B` 变更记录更新排序期望（`ordered[0]=228-B`，原 `224-B/220-A/218-B` 相对顺序断言整体后移一位并全部保留，另加 228-B 位于 224-B 之前的顺序断言）；`doc-structure` 两条与 `executable-docs` 四条均保持全绿。③ `tests/fix224b-cce.test.mjs` 未改一字全部保持通过；本轮仅在其真实浏览器同名用例追加“同时可见字面路径/实际文件”断言（只加强不削弱）。

### REQ-13：派单 228-B 阶段二 同步 228-M 母版、PEM 私钥整块脱敏三出口回归与 487 向量契约更新
- 状态：`active`
- 来源：用户原始指令（2026-12-24 派单 228-B 阶段二；228-M 定稿母版与 `fix-228m/report-228m.md`，在本仓 228-B 阶段一已审核通过的工作树上普通提交推送 `origin dev`）。**不发版**：不改版本号/main/tag，不安装或重载插件，保持 `0.5.4` / `0.22.4`。
- 原始需求：只对 `archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 执行 `node scripts/sync-gates.mjs --apply --repos ...` 同步 228-M 母版，不改其他仓；更新受影响向量计数与文档；各仓补 PEM 私钥整块遮蔽回归；不削弱旧断言；CCE 本轮按派单只跑 typecheck、build:check、check-requirements、check-docs、check-log-sanitize、sync check 与受影响定向测试，全量 `npm test` 留待派单 229 整体重写后、发版前必跑。
- 验收场景与真实宿主契约：
  1. **母版与夹具精准同步**：`shared/private-text-redaction.ts` 与模板 SHA-256 `13a1fb2628dffe8560e439c0331f41fac309b2d61801c3f612d5d7a80b76587e` 一致；`tests/fixtures/path-redaction-vectors.json` 与模板 SHA-256 `a494b1f3b19b2a2e1f578bc606237b9482c13d98a497c1cb6b6255358661255a` 一致，487 条（既有 475 保留 + 12 条 `d228m-*`）；`sync-gates.mjs --check --repos <三仓>` 全绿。本仓无 `server/local-daemon-connection.ts`，SDK 诊断日志隐藏非主目录路径由 ASC 承载。
  2. **PEM 私钥整块脱敏（三生产出口）**：新增 `tests/fix228b-stage2-redaction.test.mjs`，合成假 RSA 私钥（头、多行 base64 体、仅 12 字符短末行 `YXRlcmlhbC4=`、尾；解码仅为 NOT a real private key）经 `sanitizeUiError`、`sanitizeUiLogLine`、`sanitizeLogLine` 后分别精确为 `before\n[REDACTED]\nafter` / `before ⏎ [REDACTED] ⏎ after` / 同前：整块恰替换为一个 `[REDACTED]`，前后文/换行折叠保持、幂等、头/尾/体行/短末行零残片。未闭合截断 `BEGIN OPENSSH PRIVATE KEY` 头与后续 PEM 形状负载三出口均 fail-closed 为 `before[分隔][REDACTED]` 且无残片；公开 `CERTIFICATE` 材料三层均保留可读、不出现凭据占位。
  3. **向量计数与结构契约更新**：`tests/fix-215b-email-redaction.test.mjs` 原 `224-M ... carries all 475 ...` 旧断言因 228-M 新增 12 条更新为 `228-B/228-M CCE: the synced shared vector fixture carries all 487 entries including the 224-M and 228-M regressions`：断言 487、保留全部 224-M 代表性 ID 并追加 `d228m-pem-private-key-multiline-short-last-line`、`d228m-pem-rsa-private-key-crlf`、`d228m-pem-unclosed-truncated-openssh-payload-tail-fail-closed`、`d228m-pem-certificate-preserved`；本文件原绑定名同步更新，既有 215-B/218-B/220-M/224-M 脱敏输出断言零改动。`tests/doc-structure.test.mjs` 仅因新增最新的 228-B 阶段二变更记录把期望更新为 228-B 阶段二 → 228-B 阶段一 → 224-B 阶段二 → 224-B 阶段一 → 220-A 两条 → 218-B，旧相对顺序断言全部保留并新增“阶段二先于阶段一”断言；REQ-07 acceptance 1..7 等原断言不变。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix228b-stage2-redaction.test.mjs` :: `228-B stage2 CCE: all three redaction exits replace a full PEM private-key block including its short final line with one [REDACTED]`
  - `tests/fix228b-stage2-redaction.test.mjs` :: `228-B stage2 CCE: unclosed/truncated PEM header is fail-closed on every exit; public CERTIFICATE material is not over-redacted`
  - `tests/fix-215b-email-redaction.test.mjs` :: `228-B/228-M CCE: the synced shared vector fixture carries all 487 entries including the 224-M and 228-M regressions`

## 非目标与显式取舍

- 仅 Windows 桌面本机守护接管；浏览器/手机端/非 Windows 不启用（OVERVIEW 明示）。
- 旧式二进制 Office（.doc/.xls/.ppt 等）不入可执行确认清单，宏风险交由 Office 信任中心（用户决策，OVERVIEW v0.4.9）。
- Visio 宏绘图格式（`.vsdm/.vssm/.vstm`）与 Access 数据库（`.accdb/.accde`）当前明确不纳入确认清单，插件不声称覆盖；需维护者单独决策并同步代码/文档/测试矩阵（228-B CCE-F1）。
- `confirmed` 为客户端防误点契约，非服务端鉴权边界（源码与 OVERVIEW 明示）。
- 本次 51-D 仅推 dev，不发版、不改版本号、不动 main、不打 tag、不安装/重载插件或重启 Paseo。

## 需求变更记录

- `2026-12-24`（派单 228-B 阶段二，基线 dev `e82ae41` / v0.5.4，普通提交并推送 `origin dev`，不改版本号/main/tag、不发版/不重载插件）：经 `node scripts/sync-gates.mjs --apply --repos archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 精准同步 228-M 定稿母版 `shared/private-text-redaction.ts`（`13a1fb26…`，PEM 整块/未闭合 fail-closed）与 `tests/fixtures/path-redaction-vectors.json`（`a494b1f3…`，487 条，新增 12 条 `d228m-*`）。新增 `tests/fix228b-stage2-redaction.test.mjs`：合成假 RSA PEM（含 12 字符短末行）经 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 整块单占位、零残片、幂等；未闭合 OPENSSH 截断三出口 fail-closed；公开 CERTIFICATE 保留可读。旧计数断言 `224-M CCE: ...475...` 按新契约更新为 `228-B/228-M CCE: the synced shared vector fixture carries all 487 entries including the 224-M and 228-M regressions`（487 + 原 d224-* + 新 d228m-* 代表性 ID），同步本文件绑定名；`tests/doc-structure.test.mjs` 仅因新增最新 228-B 阶段二记录更新排序期望并保留全部旧相对顺序断言。按派单本轮只跑 typecheck/build:check/check-requirements/check-docs/check-log-sanitize/sync check 与受影响定向测试；全量 `npm test`（含真实浏览器）明确留待派单 229 整体重写后、发版前必跑，本轮未跑。同步 OVERVIEW Unreleased 与本文件 REQ-13/最后更新；证据 `artifacts/self-check-204/fix-228b/stage2/`（不入 Git）。

- `2026-12-24`（派单 228-B 阶段一，基线 dev `e82ae41` / v0.5.4，仅改工作树，不提交/不推送/不发版/不改版本号/main/tag/母版与向量夹具）：**CCE-F1..F5（先红后绿）**新增 `tests/fix228b-cce.test.mjs` 20 条确定性行为/文档回归（旧代码实测 16 失败/4 通过：`.ppsm` 未入清单与文档缺项、确认框/RPC 错误只显示 `realPath` 不显示字面路径、`sanitizeUiError` 忽略自定义上限、超长外部原因把 `origin` 截掉、尾分隔符在 `realpath.native` EACCES 时漏判、目录名 `release.exe` 误弹确认）；修后 `shared/executable.ts` 补 `.ppsm`/Visio-Access 边界注释/尾装饰剥离/`formatExecutableTarget`，`shared/ui-error.ts` 支持自定义上限，`client/gesture.ts` 字面路径+实际文件透明展示、按优先级组装提示与仅文件可弹确认，`server/open-path.ts` 未确认拒绝同口径，`server/local-path.ts` `shortNameSuspicious` 先剥离尾分隔符；同步 OVERVIEW Unreleased 与本档案 REQ-12/REQ-03/非目标/最后更新；`tests/ui-e2e/verify-ui.mjs` 新增真实浏览器 F2/F3/F5 检查并加强既有 224-B 确认框断言。证据 `artifacts/self-check-204/fix-228b/cce/`（不入 Git）。
- `2026-12-24`（派单 224-B 阶段二，基线 dev `50416b0` + 阶段一未提交改动 / v0.5.4，仅推 `origin dev`，不发版、不改版本号/main/tag）：经精准 `sync-gates.mjs --apply --repos archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 同步 224-M 定稿母版 `shared/private-text-redaction.ts`（SHA-256 `615c3d…`）与 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `728c35…`，475 条，新增 31 条 `d224-*`）；生产代码零改动，既有 215-B/218-B/220-M 脱敏测试全绿；`tests/fix-215b-email-redaction.test.mjs` 追加 224-M 两条回归（三出口整封遮蔽混合文字 IDN/punycode/版本前缀/com1 类末标签、非邮箱预发布版本保持可读、475 夹具完整性）；同步更新本文件 REQ-11/变更记录、顶栏摘要与 `OVERVIEW.md` Unreleased；证据 `artifacts/self-check-204/fix-224b/ctrl-click-explorer/stage2-*.log`（不入 Git）。
- `2026-12-24`（派单 224-B 阶段一，基线 dev `50416b0` / v0.5.4，仅改工作树，不提交/不推送/不发版/不改版本号）：**CCE-01（先红后绿）** `server/local-path.ts` 新增 `probeLocalPath` 的 `executable`/`realPath` 判定（`fs.realpath.native` + 字面 OR 真实 OR realpath 失败时 `~数字` 短名启发式），`resolve-path.ts` 输出契约扩展，`server/open-path.ts` 独立重算且实际启动/返回字面路径不变，`client/gesture.ts` 以服务端判断弹确认并显示真实长文件名（旧代码本机真实 NTFS 短名 `MACRO-~1.DOC`→`macro-enabled-document.docm` `executable` undefined、客户端零确认直接打开红）；新增 `tests/fix224b-cce.test.mjs` 5 条含真实 NTFS 短名与注入 realpath 失败，旧代码 5 红 → 修后全绿。**CCE-02（先红后绿）** `shared/ui-error.ts` `sanitizeUiError` 先脱敏后截断 1000 带 `…[truncated]`，`boundUiText` 用于 gesture 两处最终提示与 toast 宿主出口；旧代码 55000 字原样输出 55000/55012/2452 → 修后均 ≤1000 且标记/固定标题保留；`tests/ui-e2e/verify-ui.mjs` 新增真实浏览器 CCE-01/02 检查（16/16 全绿）。既有 CCE node 测试 173 pass/2 平台 skip。证据 `artifacts/self-check-204/fix-224b/ctrl-click-explorer/`（不入 Git）。
- `2026-12-24`（派单 220-A 阶段二，基线 dev `398c733` / v0.5.4，仅推 `origin dev`、不发版、不改版本号）：经 `sync-gates --apply --repos ctrl-click-explorer` 同步 220-M 共享母版 `shared/private-text-redaction.ts`（SHA-256 `f165b1e5…`）与 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `a711ddcb…`，444 条）；`tests/fix-215b-email-redaction.test.mjs` 补 220-M 组经 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 精确断言引号内含 @、域字面量、中文后缀保留“优化”、`.mov` 整封与 `clip@2x.mov` 原样并幂等，旧 217-M 副本先红后同步转绿；阶段一 `tests/doc-structure.test.mjs` 同步 220-A 双阶段记录顺序并保持结构与 Markdown 字节 0 违规。历史 218-B/215-B 的 353 记录保留。新增 REQ-10 与绑定、`OVERVIEW.md` Unreleased 同步；证据 `artifacts/self-check-204/fix-220a/stage2/`（不入 Git）。


- `2026-12-24`（派单 220-A 阶段一，基线 dev v0.5.4 `398c733`，仅推 dev 不发版、不改版本号/母版）：修复 CCE-218B-DOC-01——将 REQ-07 验收第 7 条（217-M 续同步与五类边界强回归，派单 218-B）移回「验收场景与真实宿主契约」编号列表尾、位于「验证级别」「自动化验证」之前；将 218-B 需求变更记录移回「需求变更记录」章节并置顶；「最后更新」摘要同步为当前状态；新增 REQ-09 与 `tests/doc-structure.test.mjs` 结构与字节回归，锁定 218-B 验收项/变更记录归属与全部 Markdown 无游离 CR、无非 LF/TAB 的 C0 控制字符。

- `2026-12-24`（派单 218-B，阶段二终轮收敛 B 批，基线 dev v0.5.4 `9af5bfc`，仅推 `origin dev`、版本保持 `0.5.4`、不改 main/tag/不跑 release/不装机）：经 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer` 续同步 217-M 共享脱敏母版（SHA-256 `dbf9a776…`）与 353 条向量；`tests/fix-215b-email-redaction.test.mjs` 追加两条 218-B 强回归锁定 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 对连字符后缀、IDN TLD、atext 特殊字符、带引号 local-part 的精确遮蔽并幂等、CJK TLD 尾词「失败」保留，以及 `icon@2x.webp`/`left-pad@1.3.0-rc` 不误伤。先红后绿与全套门禁日志见 `artifacts/self-check-204/fix-218b/`（不入 Git）。

- `2026-12-24`（派单 215-B，EMAIL-01 / Z2-211-01/02/06，基线 dev v0.5.4 `9692dab`，仅推 `origin dev`、版本保持 `0.5.4`）：经 `sync-gates --apply --repos ctrl-click-explorer` 同步 213-M 共享脱敏母版与 353 条向量；新增 `tests/fix-215b-email-redaction.test.mjs` 三条强回归（句末 `.`/`-`/Markdown 邮箱精确遮蔽、`icon@2x.webp`/`left-pad@1.3.0-rc` 保留、0–300 前缀/800 日志上限零明文/片段扫描）。旧共享母版上三条全红（句末邮箱原样、资源名/版本被误遮），修后全绿。先红后绿与全套门禁证据见 `artifacts/self-check-204/fix-215b/`（不入 Git）。
- `2026-12-24`（派单 207-D，基线 dev `4a867a75` / v0.5.4，仅推 dev 不发版、不改版本号/不打 tag）：**CCE-01/CCE-02 生命周期收尾 + CCE-03/X-01 宿主基线 0.22.4 对齐（先红后绿）**——
  - `CCE-01`：`client/gesture.ts` 的 `withTimeout` 增加可选 `AbortSignal`（三参兼容），中止时同步 `clearTimeout` 并立即 reject；`confirmLocalIdentity` 增加可选 `signal`，每轮开始、查询结算、重试 sleep 返回后都检查取消/中止，注入 sleep 不响应中止时由中止竞速立即结束；`installClickExplorer` 以 `disposeAbort` 统一中止身份查询、默认 sleep 与点击 RPC 的有界等待，清理后不再查询且无残留定时器。新增 `tests/identity-lifecycle.test.mjs`：旧代码 **0/5 通过（4 条 CCE-01 红）**——dispose 后 `desktopCalls:2, identityCalls:2, activeTimersMs:[10000,10000]`（期望均 1 且空）；在途查询 dispose 后 `timersRightAfterDispose:[10000,10000]`；直接中止 pending `confirmLocalIdentity` 得 `outcome:'still-pending'` 且残留两枚 10s 定时器；注入 sleep 忽略 signal 时继续到第 2 轮 `desktopCalls:2, sleepCalls:2, outcome:'still-pending'`。修后 5/5 全绿；既有 `tests/host-scope.test.mjs` + `tests/gesture.test.mjs` 73/73 通过。
  - `CCE-02`：`settingsOnlyStop` 独立跟踪仅设置页 stop；`mismatch` 分支调用 `revokeSettingsOnly()`，调用清理、从 `stops` 移除并清标志，静默且只执行一次；正常 `match` 恢复仍复用已有设置页注册（既有用例保持通过）。同一新用例在旧代码红：持久桥失败后暂留设置页，桥恢复 + 远程安装 id 判 `mismatch` 后 `registrations:['settings:remote-host'], activeSettings:1`（期望含 `unsettings:remote-host`、`activeSettings:0`）；修后绿且推进 25 tick 与最终 dispose 后仍仅一次 `unsettings:remote-host`，无新增警告/诊断/监听。
  - `CCE-03/X-01`：`@getpaseo/plugin` 精确 `0.22.3`→`0.22.4`，`npm install --no-audit --no-fund` 重生成 `package-lock.json`（plugin/client/protocol/relay 均 `0.22.4`）并更新 `node_modules`（实读均 `0.22.4`）；`paseo-plugin.json` `requirements.paseo` `>=0.22.2`→`>=0.22.4`；`sync-gates.mjs --apply --repos ctrl-click-explorer` 同步 `scripts/check-docs.mjs`、`scripts/check-host-compile.mjs` 母版注释（其余同步文件字节未变）；OVERVIEW/INSTALL/REQ-08 现时态叙述同步 `0.22.4`/`>=0.22.4`，历史条目保留；`client/gesture.ts`、`shared/local-path.ts`、测试替身与真实浏览器 DOM 替身注释、相关测试名/注释的当前宿主锚点更新为 `0.22.4`（历史验证记录保留）。核验 `shared/ui-error.ts` 两出口已 `redactEmails:true`，新增 `tests/redaction-regression.test.mjs` 生产漏斗普通邮箱回归（旧代码即绿，防回归）。证据日志见 `artifacts/self-check-204/fix-207d/ctrl-click-explorer/`（不入 Git）。

- `2026-12-23`（派单 152-A 前置分批对齐，基线 dev `ca33130` / v0.5.3，仅推 dev 不发版）：`package.json` 的 `@getpaseo/plugin` 由精确 `0.22.2` 升 `0.22.3`，`package-lock.json` 同步；`paseo-plugin.json` 的 `requirements.paseo` 保持 `>=0.22.2`；OVERVIEW/INSTALL 现时态 SDK 叙述与 REQ-08 同步到 0.22.3，历史条目保留。未改业务代码/版本号/母版；本阶段只跑 typecheck/build:check(本机 0.22.3)/check-docs/check-requirements，完整套件待主控安排。

- `2026-12-23`（派单 146-N 返工，基线 dev `f8cd081`，仅推 dev 不发版、不改版本号、不打 tag）：**CCE 提示可用性返工（144-N 脱敏遮过头）**——按主控裁定把“用户可见的功能路径”与“外部错误原因”分开：`client/gesture.ts` Ctrl+点击不存在提示恢复原样显示目标路径与映射前后路径（该分支没有外部 `error.message`，不再整条 `sanitizeUiError`）；打开失败 catch 只对外部 `reason`（`error.message`）走 `sanitizeUiError`，再拼接原样 `origin`（Linux 路径 X → 映射 Windows 路径 Y 及调整指引）。`client/toast.tsx` 已挂载 host `api.error(message)` 去掉二次整体脱敏；无桥 `console.warn` 仍整行经 `sanitizeUiLogLine`。核对 `toast.show` 全部生产调用者：仅 `index.client.ts:43` 的 `showError` 转发，`showError` 唯一调用者为 `gesture.ts` 两处组装结果（设置页仍直接 `sanitizeUiError(saveError)`），无其他直接传外部原始错误的调用者；toast/`shared/ui-error.ts` 注释与契约已写明未来直接调用者须自行脱敏外部文本。更新 D144-CE-02（目标路径原样含 `O'Brien`/空格）、D144-CE-03（外部原因路径/邮箱/`PGPASSWORD` 仍遮）、D144-CE-04（host API 原样转发组装文案，无桥日志整行脱敏）与真实浏览器 D146-N（原 D144-N）断言；新增 `D146-CE-01` 映射失败提示同时显示换算前后两个路径，外部原因其他路径/邮箱/凭据仍不可见。先红后绿：旧实现 `redaction-regression` 48/50（D144-CE-02、D146-CE-01 红）、ui-structure 15/16（D144-CE-04 红）、真实浏览器在第 7 项后失败（旧提示把目标路径变成 `~`）→ 修后定向单测 50/50、UI 结构 16/16、真实浏览器 15/15。证据见 `artifacts/self-check-133/fix-146/`。
- `2026-12-23`（派单 144，基线 dev `c27cf11`，仅推 dev 不发版、不改版本号、不打 tag）：**CCE-Z2-01 根治＋接入共享私有文本脱敏**——新增 `shared/private-text-redaction.ts`（sync-gates 母版同步，唯一路径/凭据/邮箱权威）与 `shared/ui-error.ts` 的 `sanitizeUiError`；`server/log-sanitize.ts` 删除本仓 Bearer/Basic/键值/URL 正则，仅保留折行 ` ⏎ `、800 上限与 `…[truncated]` 标记，redact+截断委托共享；`client/gesture.ts` 两处 `showError`、`client/toast.tsx` host toast 与无桥 `console.warn`、`client/settings.tsx` 宿主 `saveError` 全部接入共享漏斗。可执行确认框程序路径保持原样作为显式功能例外。同步门禁脚本/向量夹具；`package.json paseoGates.sanitizers` 仍为 `["sanitizeLogLine"]`（唯一声明项由收紧后的 M03 直接执行哨兵证明 path/email/credential 均不泄漏，无需放宽或新增声明）。新增 D144-CE-01..05 端到端回归（真实日志出口、真实手势 showError、toast bridge、设置屏渲染），先红后绿：旧实现 3 条单元 + 2 条 UI 结构红（含 UI 原样输出 `C:\Users\O'Brien\...` 与 `PGPASSWORD=syntheticPGPASS123`）→ 修后单测/结构全绿，真实无头浏览器 15/15（新增 D144-N 通知条对撇号/空格路径与 PGPASSWORD 凭据的像素与零泄漏断言；宿主编译器拒绝 client 引入 server-only 模块后，日志行实现下沉到 `shared/ui-error.ts` 的 `sanitizeUiLogLine`，`server/log-sanitize.ts` 仅保留薄委托）；既有 G4-05 URL userinfo 断言按共享更严格的整段 userinfo 遮罩更新（不再保留用户名），超长截断用例改用中性重复词以真实触发 800 截断。证据见 `artifacts/self-check-133/fix-144/`。（146-N 返工修正：上述“界面出口全部整条脱敏”被裁定收窄为仅外部原因；用户点击目标/映射路径原样可见，host toast 不再二次脱敏，无桥日志仍整行脱敏，见上条 146-N。）
- `2026-12-22`（派单 139，基线 dev `f8a9cd9` / v0.5.3，仅推 dev 不发版、不改版本号、不打 tag）：**CCE-R47-01 可选优化（仅测试基础设施，生产代码零改动）**——`tests/host-scope.test.mjs` 10 处真实时钟固定等待（80–500ms）改为 Node `mock.timers` 确定性推进（advanceUntil/advanceVirtual 驱动，tick 精确触发到期定时器、flush 排空 promise/immediate 链）；8 个用例的「不应发生」断言改为先推进到足够晚虚拟时间点（如 dispose 后再推进 400ms 虚拟时间、mismatch 后再推进 10 轮）再判断，并把模糊计数强化为精确计数（statusCalls===9/7/12/3、持续失败后追加轮次证明告警/诊断不重复）。保留 G3-CCE-05 真实定时器用例原样；新增 `CCE-R47-01: dispose clears a pending re-confirmation round timer` 真实定时器追踪用例补上轮次定时器清理的可观测契约（原套件对 dispose 移除 clearTimeout 变异不敏感，`active` 标志先行拦截）。变异验证三处全捕获：① IDENTITY_ROUND_DELAY_CAP_MS 60_000→6_000 → 27B 上限锁红；② persistentFailures `===`→`>=` → 持续失败不重复上报告警红；③ dispose 移除 clearTimeout(roundTimer) → 新用例红；验证后 gesture.ts 与基线零差异。耗时：改前单文件 4.72s/3.49s（内部 4174ms）→ 改后 1.24s/0.75s（内部 684/573ms）；人为 CPU 负载（半数核心满载）下连跑 5 次全部 31/31 通过（0.70–1.19s），负载不再放大。REQ-05 新增验收 3 并补绑 1 条。证据见 `artifacts/self-check-133/fix-139/`（不入 Git）。
- `2026-12-22`（派单 137-D，基线 dev `a02be68` / v0.5.3，仅推 dev 不发版、不改版本号、不打 tag）：① **CCE-R46-01 五类扩展名文档对齐（先红后绿）**——OVERVIEW 确认清单补齐第五组 11 个扩展名（`.chm` `.xll` `.inf` `.sct` `.wsc` `.settingcontent-ms` `.diagcab` `.vb` `.ws` `.gadget` `.msu`）并把「四类」改为「五类」，`shared/executable.ts:3` 注释组数措辞同步为 five groups；新增 `tests/executable-docs.test.mjs` 4 条确定性断言把文档↔代码一致性锁死（清单全覆盖、第五组显式列出、组数与措辞一致、第五组行为与故意排除项锚）。旧文档 3 红（缺失项恰为该 11 项、组数 4≠5、措辞陈旧）/1 绿（行为锚，证实纯文档失真）→ 修后 4/4 全绿。**运行时行为零改动**：代码本就对第五组要求确认。② **C1 底线抬升**——`paseo-plugin.json` `requirements.paseo` `>=0.22.0` → `>=0.22.2`（手改，`sync-gates --apply` 不写清单），OVERVIEW:33 与 INSTALL:27 现时态叙述同步，历史条目原文保留。③ **母版对齐**——`sync-gates --apply` 同步 5 个门禁脚本 + release/release-selftest + `package.json paseoGates.sanitizers`。REQ-03 新增验收 4 并补绑 5 条，REQ-08 最近实测更新为 2026-12-22。证据见 `artifacts/self-check-133/fix-137d/`（不入 Git）。
- `2026-12-21`（派单 120-D）：仅推 dev 不发版，根治 `audit-117-g3.md` §2.3 六项并定向同步共享门禁母版（`check-docs.mjs`、`check-log-sanitize.mjs`）。`G3-CCE-01`：先修正 `settings-structure.test.ts` 中失真 `useSettings` 替身（真实先 `null` 后推送非空 `saveError` 快照），再修复 `client/settings.tsx` 陈旧闭包遮蔽，渲染期以最新 `settings.saveError` 优先于冲突提示，补 `verify:ui` 真实浏览器回归。`G3-CCE-02`：SDK 精确对齐 `@getpaseo/plugin` `0.22.2` 并同步 lockfile，`requirements.paseo` 保持 `>=0.22.0`，同步 OVERVIEW/INSTALL/REQ-08 现时态叙述。`G3-CCE-03`：`shared/local-path.ts` 仅在解码前修剪外层空白，确保 `%20` 尾部空格被 `hasTrailingDotOrSpaceSegment` 准确拦截返回 `null`。`G3-CCE-04`：`client/gesture.ts` 为 `daemon-not-ready` 增加独立计数与 `NOT_READY_REPORT_ROUNDS = 3` 短宽限（更新两条相关旧测试断言至新契约）。`G3-CCE-05`：`defaultSleep` 支持 `AbortSignal` 并在 `dispose` 清理定时器，`desktopDiagnosticRpc` 为 `missingFields` 补齐长度与数量上限。`G3-CCE-06`：`index.server.ts` 移除过时 `SDK 0.21.2+` 注释。先红后绿（红基线 `artifacts/self-check-0222/fix-120-d/red-baseline.log`）。

- `2026-12-20`：派单 82-C（R26 共享门禁 U0–U5 升级）：按 U1 为命中 UI 词且仓内已有真实浏览器 E2E 的 active/auto 条目如实补绑 real 绑定——REQ-05（验收含「设置页」保留/不重复注册）补绑 `tests/ui-e2e/verify-ui.mjs` 设置屏 PageLayout 真实渲染用例；REQ-06（原始需求「错误提示经 Paseo 通知条显示」）补绑同文件「本机不存在…Ctrl+点击中文错误提示像素可见」用例（经宿主 data-toast-host 通知条真实像素断言）。多主机身份/多分屏 ToastBridge 逻辑仍由 host-scope/toast-bridge 绑定覆盖。仅补绑既有真实用例，未改生产代码、未新增测试、未弱化规则。依据见 artifacts/goal-zero/r26-fix-82C/report.md。
- `2026-12-20`：派单 82-B2（R26 G5）：新增真实浏览器 UI E2E 门禁 `verify:ui`（`tests/ui-e2e/`，playwright-core + react-dom 仅 devDependencies，PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1，回退系统 Edge 无头）并串入 `npm test`。真实 DOM（data-message-id 消息区 + 嵌套 Markdown 链接 + 非消息区站内路由）挂载真实客户端手势监听与设置屏：可信左键/Ctrl+点击、右键与合成点击不接管、.exe 确认框真实取消/确认、双击吞没与交还、缺失文件回放与中文错误像素可见、设置屏编辑/保存/非法行级错误脱敏可见、映射换算与站内路由保护，13 项检查连跑 5 次 0 失败。REQ-01/02/03/04 补齐真实浏览器绑定。
- `2026-12-20`：派单 76-C（四机升级 Paseo 0.22.1 后 SDK 对齐，仅推 dev 不发版）：devDependency `@getpaseo/plugin` 0.22.0 → 0.22.1，lock 同步（未引入 zod-aot）；OVERVIEW.md:32 与 INSTALL.md:27 现时态 SDK 叙述同步 0.22.1，OVERVIEW Unreleased 追加 76-C 条目；REQ-08 现时态口径同步 0.22.1（历史 changelog 原文保留）。真实 0.22.1 宿主只读核验：21/21 锚点 PASS（含本插件依赖的 data-message-id / paseoDesktop / listTargets / openTarget / explorerTarget / file-manager / paseo:dialog:ask）；SDK client/contracts.d.ts 与 server/lifecycle.d.ts 与 0.22.0 字节级一致。运行时零改动，测试绑定不变。附带修复基线遗留缺陷：tests/release.test.mjs fixture 缺版本历史文件（65-E C1 契约要求），fa06cbe 基线 9/12 红经临时 worktree 复现确认与本轮对齐无关；fixture 补 OVERVIEW.md（Unreleased + v0.2.3）、三连发版用例按真实流程重开 Unreleased，断言未削弱，修复后 12/12 绿。
- `2026-12-20`：派单 51-D 根治 r1-audit-G4 两项 —— REQ-07（G4-05 新增 `server/log-sanitize.ts` 统一单行限长脱敏，应用于 traceErrors/pathMappingsWatch/桌面桥诊断日志，新增 `tests/log-sanitize.test.mjs`）；REQ-08（G4-02 OVERVIEW.md:32 与 INSTALL.md:27 现时态 SDK 叙述对齐 0.22.0，保留 v0.5.0 历史条目）。同步建立本需求档案（Dimension 0）。
- `2026-12-20`：首次建立 REQUIREMENTS.md，依据 OVERVIEW.md 与 r1-audit-G4.md 忠实还原 REQ-01–06 原始需求并绑定既有通过测试（历史还原条目显式标注待用户核对）。
