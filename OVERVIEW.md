# 点击打开文件管理器

在 Windows 版 Paseo 中，直接点击回复里的本地路径链接，就用系统默认程序打开它，效果等同于在资源管理器中双击该文件；目录链接则打开该目录。按住 Ctrl 点击仍然只是在文件管理器中定位并选中。

适用于与本机桌面客户端运行在同一台 Windows 电脑上的插件宿主。识别带盘符的绝对路径以及 Paseo 渲染出的 file:/// 本地链接，支持空格、中文和源代码行号。不处理网页链接、相对路径、UNC 路径或远程电脑的文件系统。

> **安装建议：只安装在本机 Windows 桌面端的 Paseo daemon 上。** 插件通过 daemon 侧调用 `explorer.exe` 打开/定位路径；装到 Linux 或远程主机上既不匹配其文件系统，也可能把远程路径误当成本机路径。远程主机的 Linux 路径请只在本机桌面端配置“Linux 路径映射”。

## Linux 路径映射

查看 Linux 主机上的会话时，回复里的链接常是 Linux 绝对路径（如 `/e/work/a.md` 或 `file:///e/work/a.md`）。如果这些文件在本机 Windows 上也能访问，可在设置 › Linux 路径映射中填写对应关系，例如 `/e/` → `E:\`。点击时按最长匹配的前缀换算成本机路径，再按上面的方式打开或定位。默认为空（不再预置 `/e/` → `E:\`），仅需要路径映射的 Windows 主机（如挂载了 Linux 共享目录的主机）在设置中添加。

路径映射只作用于聊天消息区域内的链接，唯一的依赖是 Paseo 为每条聊天行容器渲染的 `data-message-id` 属性（当前 Paseo 0.22.4 渲染层的三种行渲染路径都设置它，该属性自 0.20.3 起即存在；宿主代码从未给 `data-message-text` 赋值，本插件不依赖该标记）。应用自身以 `/` 开头的站内链接（例如恰好以 `/e/` 开头的路由）不会被误当作本地文件：普通点击不再多一次无谓的探测，Ctrl+点击也不会提示“文件不存在”。带盘符的路径和 `file:///` 链接不受此限制，在任何位置都生效。升级核对清单：Paseo 升级后确认任意一条聊天行的容器仍带 `data-message-id`（这是唯一需要核对的标记）；标记缺失时的表现是保守的——映射链接交还给 Paseo 处理，而不会误拦截。

没有匹配任何映射的 Linux 路径不会被拦截，仍由 Paseo 自己处理。换算后的文件在本机不存在时，普通点击会自动交还给 Paseo 处理远程预览与下载；只有按住 Ctrl 点击且本机不存在时才会提示不存在。设置只保存在本机 Windows 宿主上，也只有本机宿主的插件实例显示该设置页。

在 Paseo 0.22.4（以及自 0.20 起的版本）中无论是 Markdown 链接还是被识别的行内代码文件路径，若本机存在即用系统默认程序打开（Ctrl+点击定位），若本机不存在则普通点击自动交还给 Paseo 处理远程预览与下载。

打开动作由 daemon 侧直接调用 `explorer.exe <路径>`，等同于在资源管理器里双击：已关联类型用默认程序打开，未关联类型由 Windows 弹出"选择打开方式"对话框。可执行文件在打开前会先弹出一次确认，避免误点执行代码。该确认是客户端防误点标记：只有用户在界面中显式确认后，客户端才在 RPC 中携带 `confirmed: true`；它不是能独立对抗直接 RPC 调用方的服务端鉴权防线——服务端校验只强制请求携带这一确认契约，直接调用方仍可自行设置该标记。需要确认的类型是一份保守清单，按“用默认程序打开就会执行代码”的语义分为五类，新增类型时按同样标准补充：

- Windows 程序、脚本与 shell 命令：`.exe` `.bat` `.cmd` `.com` `.cpl` `.hta` `.js` `.jse` `.lnk` `.msc` `.msi` `.msp` `.pif` `.ps1` `.psm1` `.reg` `.scr` `.scf` `.url` `.vbe` `.vbs` `.wsb` `.wsf` `.wsh`。其中 `.scf` 是可以在资源管理器中执行命令的 Shell Command File，`.wsb` 是 Windows Script Host 的批处理脚本。
- 安装了对应运行时后双击即运行的解释型脚本：`.jar` `.py` `.pyw` `.pyz`。Python 安装程序通常把 `.py` 等关联到启动器，双击即执行。
- 打开即运行安装程序的安装包：`.appinstaller` `.appref-ms` `.application` `.appx` `.appxbundle` `.msix` `.msixbundle`。`.appinstaller` 由“应用安装程序”直接安装，`.appref-ms` / `.application` 是 ClickOnce 应用的入口，`.msix` / `.appx` 系列由 Windows 的应用包安装器处理。
- 其他由 shell 注册、打开即执行代码或运行安装程序的格式：`.chm` `.xll` `.inf` `.sct` `.wsc` `.settingcontent-ms` `.diagcab` `.vb` `.ws` `.gadget` `.msu`。`.chm` 是编译型 HTML 帮助（内部可运行脚本），`.xll` 是 Excel 加载项 DLL，`.inf` 是安装信息文件，`.sct` / `.wsc` 是脚本组件，`.settingcontent-ms` 是设置内容入口，`.diagcab` 是疑难解答包，`.vb` / `.ws` 由脚本宿主执行，`.gadget` 是桌面小工具，`.msu` 是 Windows 更新包。
- 可能携带 VBA 宏、打开时即执行宏的 Office 文档：`.docm` `.dotm` `.xlsm` `.xltm` `.xlam` `.pptm` `.potm` `.ppam` `.sldm` `.ppsm` `.xlsb`。其中 `.ppsm` 是启用宏的 PowerPoint 放映（与 `.pptm` 同属 `*m` 宏格式）；现代无宏 OOXML 的 `.docx` / `.xlsx` / `.pptx` 以及无宏放映 `.pps` / `.ppsx` 不能携带 VBA 宏，故意不列入。旧式二进制 `.doc` / `.xls` / `.ppt`（及 `.dot` / `.xlt` / `.pot` 模板与 `.xla` / `.ppa` 加载项）技术上可承载 VBA，但按用户决定同样不列入：日常旧式文档频繁二次确认会打断工作流，其宏风险有意交由 Office 信任中心策略保护，插件不做二次确认。**Visio 宏绘图格式 `.vsdm` / `.vssm` / `.vstm` 与 Access 数据库 `.accdb` / `.accde` 当前明确不纳入本清单**：插件不声称覆盖它们，其打开风险由 Office 信任中心/用户自行评估；如需纳入须维护者单独决策并同步代码清单、注释、文档与测试矩阵。

清单只决定是否需要确认，不影响普通文件（文档、图片、压缩包等）的直接打开。

只对真正的链接生效（带 href 的 Markdown 链接，包括 Paseo 解析出的 file:///E:/... 形式，以及 Paseo 0.22.4（自 0.20 起）中同样渲染为链接的行内代码文件路径）。行内代码里未被识别为链接的文件名不是链接，属于 Paseo 自己的引用解析，本插件不接管。路径识别与 Paseo 0.22.4 原生规则一致（该规则自 0.20.3 起未变）：识别带盘符的绝对路径、file:/// 链接和 Linux 绝对路径（经映射），并去掉 `:12`、`:12:3`、`:12-20`、`#L12-L20`、`(12)`、`line 12` 等行号写法；行号不合法（如 `:0`）或 `#` 后面不是行号时，按 Paseo 的做法不当作文件链接处理。路径首尾的引号只在两者是同一种引号时成对去除——本插件有意比宿主更保守：宿主是开头、结尾各自独立去掉一个引号（不要求同一种），本插件则把不成对的引号视为文件名的一部分，交还宿主按它自己的规则处理，因此 `E:/dir/O'Brien` 这类带撇号的文件名不会被截断。升级核对时也应留意这一差异。

插件只接管左键单击。右键菜单（在 Paseo 中打开、复制链接等）是独立的事件，完全由 Paseo 原生处理，不受影响。一个链接正在打开时，再次点击同一个链接视为双击被忽略；点击其他链接则交还给 Paseo 原生处理，不会被静默丢弃。单次操作超过 10 秒未响应会提示超时并恢复可点击状态；超时只结束等待，后台的路径探测或打开并不会被取消，因此超时之后才返回的结果一律忽略——不会再打开文件、定位、回放点击或在事后弹出可执行文件的确认框（断开的网络映射盘上的路径容易出现这种情况）。无法打开或定位时的提示通过 Paseo 的通知条（toast）显示，不再弹出阻塞式对话框。服务端日志与**外部错误原因**统一经共享私有文本脱敏模块 `shared/private-text-redaction.ts` 处理：日志与外部原因中的其他绝对路径（含空格、撇号、`Program Files (x86)` 等）、邮箱与凭据（含 `PGPASSWORD=…` 等前缀键名与引号/JSON 值）被替换为占位符，失败原因与错误码保留。派单 146-N 起，用户在桌面提示里**自己点击的目标路径、Linux 路径映射前后的两个路径原样显示**（功能语义，同屏链接本就可见，便于判断映射哪里错）；host toast 不再二次整体脱敏，只有无桥 `console.warn` 日志兜底仍整行脱敏。派单 228-B 起，打开失败与 Ctrl+定位提示按优先级组装：固定标题/错误码与映射 `origin`（两条映射路径及调整指引）先预留，只有剩余预算交给外部原因（仍先脱敏后截断），普通路径完整保留、极端超长路径各自首尾限长并保留指引，总长严格 ≤1000，长外部原因不会挤掉映射信息。可执行文件确认框与未确认 RPC 拒绝文案始终先展示**实际交给默认处理程序打开的字面路径**；仅当 `realpath.native` 的真实路径规范化后与字面路径不同（如 `.DOC` 8.3 短别名指向 `.docm`、`.EXE` 短别名指向 `.execonfig`，或 `.exe` 符号链接指向无害长名文件），才追加一行「（实际文件：真实路径）」同时告知两者。可执行判定只针对普通文件：名称以可执行扩展名结尾的目录不再弹确认；服务端 `realpath.native` 失败时，带尾分隔符/空白的可执行或宏文档名仍按字面基名要求确认。

需要 Paseo 0.22.4 或更高版本的 Windows 桌面端（清单要求 `>=0.22.4`，派单 207-D 随 SDK 对齐把舰队统一底线由 `>=0.22.2` 抬升；SDK 对齐 `0.22.4`，派单 207-D 精确升级并同步锁文件，运行底线 `>=0.22.4`）。插件使用桌面桥接接口（`window.paseoDesktop`）确认本机宿主身份并调用文件管理器，通过 Paseo 的公开接口 `client.paseo.hosts.list()` 判断插件实例所属的宿主，Paseo 大版本升级后应重新核对。身份确认在 daemon 启动初期可能拿不到完整的标识：每次尝试最多等待 10 秒，一轮内按 1 秒、2 秒、5 秒的间隔重试；两端标识都拿到后结论即为最终——相同才接管，不同说明本实例属于远程主机，这是多主机下的正常情况，不再重试、不输出警告、不注册设置页、不上报诊断，完全静默。插件卸载时立即中止正在等待的重试间隔与每次有界查询的超时计时器：清理后不再发起任何 `desktop_daemon_status` / `hosts.list()` 查询，也不会让已卸载的轮次拖到 10 秒超时才结束，不残留定时器；即使自定义注入的 sleep 不响应中止，循环也在中止边界立即返回 `query-failed`。失败的一轮不是永久放弃：插件区分三种情况——① 桌面桥有应答但本机 daemon 尚无可用的标识（`daemon-not-ready`，典型于应用先于受管 daemon 就绪的启动窗口）：前 2 轮仅在渲染进程控制台写 debug（不发跨机日志，消除桌面重启窗口噪声），连续 3 轮仍未就绪才经 `desktop.diagnostic` 向主机插件日志（`paseo plugin logs ctrl-click-explorer`）上报一次信息级诊断（服务端写 stdout，不计为错误），不注册设置页、不停用接管，等 daemon 就绪后自动重新确认并接管；② 桌面桥始终无应答（查询失败/超时，`desktop-bridge-failed`）或 ③ 桥有标识但安装宿主身份查询始终不成功（`daemon-identity-failed`）：按 5 秒、15 秒、30 秒的递增间隔（封顶 60 秒）持续重新确认，连续 3 轮失败才输出一条警告并按实例上报一次带发生地的结构化诊断（安装宿主、桌面主机名/桌面守护标识/状态、应用实例标识；仅结构标识，不含任何路径或凭据），为可能属于本机的桥故障保留「Linux 路径映射」设置页，并继续后台重试——桥恢复后若身份匹配则自动接管，设置页不会重复注册；若桥恢复后本机桌面标识与安装宿主标识不同而确认为远程 `mismatch`，立即撤销此前暂留的仅设置页注册（并从清理列表移除，最终卸载不再重复停止），不输出警告、不上报诊断、不注册其他界面，完全静默。桌面桥缺少 `invoke` 能力（`bridge-invoke-missing`）时保留设置页并上报一次，与之前一致。确认成功但桌面桥缺少文件管理器能力（`editor.listTargets` / `editor.openTarget`）时，普通左键打开不受影响，Ctrl+点击定位不可用，插件上报一次 `bridge-editor-missing` 诊断。浏览器和手机端不启用此手势。在设置中禁用此插件即可撤销。

### Unreleased

- 派单 228-B 阶段二（普通提交并推 `origin dev`，保持版本 `0.5.4`、SDK `0.22.4`，不改 main/tag/不发版/不重载插件）：按派单仅对三仓执行 `node scripts/sync-gates.mjs --apply --repos archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 精准同步 228-M 定稿母版 `shared/private-text-redaction.ts`（SHA-256 `13a1fb26…`，新增长度线性的 PEM 私钥整块脱敏与未闭合截断 fail-closed）与 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `a494b1f3…`，487 条 = 原有 475 保留 + 12 条 `d228m-*`）。三生产出口 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 自动继承整块遮蔽（头/体/短末行/尾整体替换为单个 `[REDACTED]`）；新增 `tests/fix228b-stage2-redaction.test.mjs` 锁定合成假 RSA PEM 经三出口的精确输出、单占位、幂等、零残片，未闭合截断 OPENSSH 头 fail-closed，公开 CERTIFICATE 不误遮。旧向量计数断言按新契约更新为 487 并追加 `d228m-*` 代表性 ID，相关档案绑定名同步；`tests/doc-structure.test.mjs` 仅因新增最新 228-B 阶段二变更记录更新排序期望（228-B 阶段二 → 228-B 阶段一 → 224-B…原相对顺序断言全部保留）。本轮按派单只跑 typecheck/build:check/三项静态门禁/sync check 与受影响定向测试，全量 `npm test` 留待派单 229 重写后、发版前必跑；证据 `artifacts/self-check-204/fix-228b/stage2/`（不入 Git）。

- 派单 228-B 阶段一（仅改工作树，不提交/不推送/不改版本号/main/tag/母版与向量夹具，保持版本 `0.5.4`、SDK `0.22.4`）：**CCE-F1** `shared/executable.ts` Office 宏组补入 `.ppsm`（启用宏的 PowerPoint 放映），注释与 OVERVIEW/REQUIREMENTS 明示 `.pps`/`.ppsx` 及旧式二进制/现代无宏 OOXML 不列入，并写清 Visio `.vsdm/.vssm/.vstm`、Access `.accdb/.accde` 当前明确不纳入的边界；新增宏启用 Office 格式矩阵（含大小写/尾随点/空格/尾分隔符与故意排除项）。**CCE-F2** `shared/executable.ts` 新增 `formatExecutableTarget`/规范比较；`client/gesture.ts` 确认框与 `server/open-path.ts` 未确认 RPC 错误始终显示实际打开的字面 `resolved.path`，仅当 `realPath` 规范化后不同时追加「（实际文件：…）」；真实 NTFS 8.3 短名 `.DOC→.docm`、`.EXE→.execonfig`、真实文件符号链接 `.exe→really-a-benign-notes.txt` 与普通 `.exe` 四类均经 `probeLocalPath`、未确认拒绝零启动、确认后启动字面路径验证，并有真实浏览器确认框像素/文案断言。**CCE-F3** `shared/ui-error.ts` `sanitizeUiError(reason, maxLength?)` 支持自定义上限（默认仍 1000、先脱敏后截断）；`client/gesture.ts` 打开失败提示先预留固定标题与 `origin`，剩余预算交给外部原因，极端超长映射路径各自首尾限长保留关键路径与指引，Ctrl+定位缺失同样按优先级组装，总长严格 ≤1000；真实浏览器验证超长外部原因与极端路径通知条均保留标题/关键路径/指引且敏感信息零泄漏。**CCE-F4** `shared/executable.ts` `isExecutablePath` 取基名前剥离尾部分隔符与尾随空白，`server/local-path.ts` `shortNameSuspicious` 同样先剥离；真实 NTFS `setup.exe\`、`macro-enabled-document.docm\` 在注入 `realpath.native` EACCES 时仍判 `executable:true` 且未确认零 `launch`。**CCE-F5** `client/gesture.ts` 可执行确认仅对 `kind==="file"` 生效，文件名 `release.exe`/`build.cmd` 的目录不再弹确认并以目录打开。脚本回归旧代码红基线 16 失败/4 通过 → 修后全绿；证据 `artifacts/self-check-204/fix-228b/cce/`（不入 Git）。
- 派单 224-B 阶段二（仅推 `origin dev`，保持版本 `0.5.4`、不改版本号/母版模板）：精准执行 `sync-gates.mjs --apply --repos archived-session-cleanup,ctrl-click-explorer,paseo-mobile-file-open` 同步 224-M 定稿母版 `shared/private-text-redaction.ts`（SHA-256 `615c3d…`）与 475 条共享向量 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `728c35…`，新增 31 条 `d224-*` 混合文字 IDN/punycode、版本前缀域名、com1 类末标签整封遮蔽与非邮箱预发布版本保留）；三出口 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 经同一母版自动收紧，既有 220-M/218-B/215-B 断言零改动全绿；`tests/fix-215b-email-redaction.test.mjs` 新增 224-M 两条回归覆盖新契约正反例与 475 条夹具完整性，确认正常预发布版本/资源文本未被误伤。证据 `artifacts/self-check-204/fix-224b/ctrl-click-explorer/stage2-*.log`（不入 Git）。
- 派单 224-B 阶段一（仅改工作树，不提交/不推送，保持版本 `0.5.4`、不改版本号/母版）：**CCE-01** `server/local-path.ts` 用 `fs.realpath.native` 取真实长文件名，`probeLocalPath` 返回 `executable`（字面路径或真实路径任一可执行，或真实路径取不到且文件名含 `~数字` 近似 8.3 短名时要求确认）与仅用于展示的 `realPath`，实际返回/打开路径保持字面规范化短名不变；`shared/resolve-path.ts` 输出契约新增字段，`server/open-path.ts` 每次打开独立重算不信客户端并校验 `confirmed`，`client/gesture.ts` 据此弹确认并显示真实文件名。本机真实 NTFS 短名 `MACRO-~1.DOC` 指向 `macro-enabled-document.docm` 的夹具验证未确认零启动、确认后启动字面短路径。**CCE-02** `shared/ui-error.ts` 的 `sanitizeUiError` 先脱敏后严格截断到 1000 字并带 `…[truncated]` 标记，新增 `boundUiText` 对 gesture 两处最终提示与 toast 宿主转发的完整文案做展示性有界截断（不二次脱敏用户目标/映射路径），设置页 `saveError` 同漏斗有界；真实浏览器验证超长外部原因通知条 ≤1000 且像素可见。证据 `artifacts/self-check-204/fix-224b/ctrl-click-explorer/`（不入 Git）。
- 派单 220-A 阶段二（仅 dev，保持版本 `0.5.4`、不改版本号/母版）：经 `sync-gates --apply --repos ctrl-click-explorer` 同步 220-M 共享脱敏母版（SHA-256 `f165b1e5…`）与 444 条向量；`tests/fix-215b-email-redaction.test.mjs` 补 220-M 回归经 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 对引号内含 @、域字面量 `user@[192.168.1.1]`、中文后缀 `alice@example.网站优化` 保留“优化”、真后缀 `alice@example.mov` 整封与资源名 `clip@2x.mov` 原样断言精确输出与幂等；旧 217-M 副本先红后同步转绿；`tests/doc-structure.test.mjs` 随双阶段变更记录同步保持绿。历史 218-B/215-B 的 353 记录保留；证据 `artifacts/self-check-204/fix-220a/stage2/`（不入 Git）。
- 派单 220-A（阶段一，仅 dev，保持版本 `0.5.4`、不改版本号/母版）：修复 CCE-218B-DOC-01——将错位的 REQ-07 验收第 7 条（217-M 续同步与五类边界强回归，派单 218-B）移回「验收场景与真实宿主契约」编号列表尾、位于「验证级别」「自动化验证」之前；将 218-B 变更记录移回「需求变更记录」章节并置顶；刷新「最后更新」摘要；新增 REQ-09 与 `tests/doc-structure.test.mjs` 两条结构与 Markdown 字节回归（旧档案先红：REQ-07 编号列表仅 1–6、第 7 条漂在验证级别后；修后全绿）。本仓全部 Markdown 扫描无游离 CR、无除 LF/TAB 外 C0 控制字符。证据见 `artifacts/self-check-204/fix-220a/ctrl-click-explorer/`（不入 Git）。
- 派单 218-B（阶段二终轮收敛 B 批，续同步 217-M 共享脱敏母版；保持版本 `0.5.4`、仅推 `origin dev` 不发版）：经 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer` 将 `shared/private-text-redaction.ts`（SHA-256 `dbf9a776…`）与 `tests/fixtures/path-redaction-vectors.json`（353 条向量）同步为 217-M 根治版；`shared/ui-error.ts` 的 `sanitizeUiError`/`sanitizeUiLogLine` 与委托它的 `server/log-sanitize.ts` `sanitizeLogLine` 继续只经唯一共享母版，无本地正则。`tests/fix-215b-email-redaction.test.mjs` 追加两条 218-B 强回归：三出口对 `SMTP rejected alice@example.com-please` → `SMTP rejected [邮箱已隐藏]-please`、`alice@example.中国`/`alice&bob@example.com`/`"alice ops"@example.com` → `[邮箱已隐藏]`、`联系 alice@例子.公司失败` → `联系 [邮箱已隐藏]失败`（尾词「失败」保留不被吞）精确遮蔽并幂等；`icon@2x.webp`、`left-pad@1.3.0-rc` 及句内形态原样保留不误伤。先红后绿证据与全套门禁日志见 `artifacts/self-check-204/fix-218b/`（不入 Git）。
- 派单 215-B（EMAIL-01 / Z2-211-01/02/06，同步 213-M 共享脱敏母版；保持版本 `0.5.4`、仅推 `dev` 不发版）：经 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer` 将 `shared/private-text-redaction.ts` 与 `tests/fixtures/path-redaction-vectors.json`（353 条向量）同步为 213-M 根治版；`shared/ui-error.ts` 的 `sanitizeUiError` / `sanitizeUiLogLine` 与委托它的 `server/log-sanitize.ts` 继续只经唯一共享母版，不新增本地正则。新增 `tests/fix-215b-email-redaction.test.mjs`：`sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 将 `Failed for alice@example.com.`、`SMTP rejected alice@example.com.`、`alice@example.com.`、`**alice@example.com.**`、`mail alice@example.com-` 整封遮为 `[邮箱已隐藏]` 并保留外部标点/Markdown；`icon@2x.webp`、`assets/icon@2x.png`、`left-pad@1.3.0-rc` 等资源名/版本原样保留；对 `sanitizeUiError` 与 `sanitizeUiLogLine`（≤800）扫描 0–300 字前缀零明文/片段泄漏。先红后绿证据与全套门禁日志见 `artifacts/self-check-204/fix-215b/`（不入 Git）。
- 派单 207-D（CCE-01/CCE-02/CCE-03-X-01 收口，保持版本 0.5.4、仅推 dev 不发版、不改 tag）：
  - `CCE-01`：`client/gesture.ts` 的身份确认生命周期补全取消边界——`withTimeout` 新增可选 `AbortSignal`（三参签名保持兼容），中止时同步 `clearTimeout` 并立即结束等待；`confirmLocalIdentity` 支持可选 `signal`，在每轮开始、查询结算后与重试 sleep 返回后检查取消/中止，注入的 sleep 不响应中止时也立即返回 `query-failed`；`installClickExplorer` 卸载时以同一生命周期信号中止身份查询、重试 sleep 与在途点击 RPC 的有界等待，清理后不再发起 `desktop_daemon_status` / `hosts.list()`，不残留 10 秒超时定时器。新增 `tests/identity-lifecycle.test.mjs` 四条确定性用例（Node mock timers 记账活动定时器）：旧实现 4 红（清理后额外 2 次查询、遗留 `[10000, 10000]` 活动定时器、`confirmLocalIdentity` 仍 pending、注入 sleep 后继续重试并再次 sleep）→ 修后全绿。
  - `CCE-02`：持久 `desktop-bridge-failed` 暂留的仅设置页由独立 stop 跟踪；后续桥恢复但解析为远程 `mismatch` 时静默调用其清理并移出活跃 `stops`，设置页贡献归零且最终卸载不重复清理；正常 `match` 恢复仍自动接管且设置页不重复注册。`tests/identity-lifecycle.test.mjs` 新增最坏时序回归：旧实现红（mismatch 后 `registrations` 仅 `settings:remote-host`、活动设置页贡献 1）→ 修后绿（`unsettings:remote-host` 恰调用一次、无新增警告/诊断/监听）。
  - `CCE-03/X-01`：`@getpaseo/plugin` 精确 `0.22.3` → `0.22.4` 并 `npm install` 同步 `package-lock.json`（plugin/client/protocol/relay 均 0.22.4）与 `node_modules`；`paseo-plugin.json` 的 `requirements.paseo` `>=0.22.2` → `>=0.22.4`；OVERVIEW/INSTALL/REQUIREMENTS 现时态 SDK 与底线同步 `0.22.4` / `>=0.22.4`，历史条目保留；源码与测试替身注释的当前宿主锚点更新为 0.22.4（保留 0.20.3/0.21.x 历史验证记录）；`sync-gates --apply --repos ctrl-click-explorer` 同步 `check-docs.mjs`、`check-host-compile.mjs` 母版。核验 `shared/ui-error.ts` 的 `sanitizeUiError` / `sanitizeUiLogLine` 已启用 `redactEmails:true`，新增 `tests/redaction-regression.test.mjs` 普通邮箱生产漏斗回归。证据见 `artifacts/self-check-204/fix-207d/ctrl-click-explorer/`（不入 Git）。

## v0.5.4（2026-12-23）

- 派单 152-A（SDK 精确对齐 Paseo 0.22.3，仅推 dev 不发版、不改版本号/tag）：`@getpaseo/plugin` 由精确 `0.22.2` 升精确 `0.22.3` 并同步 `package-lock.json`；`requirements.paseo` 保持 `>=0.22.2`（无新接口依赖，0.22.2→0.22.3 的 plugin/client/protocol/relay 包除各自 package.json 外逐字节相同）。OVERVIEW/INSTALL 现时态 SDK 叙述同步 0.22.3，历史条目保留；未改业务代码/版本号/母版。

- 派单 149（共享脱敏母版定稿同步，仅推 dev 不发版）：经 `sync-gates --apply --repos ctrl-click-explorer` 同步 `shared/private-text-redaction.ts`，定稿母版 SHA-256 `58e29410020bb707c3520ad3de4133b705f53e6b9eb8b01a5d458bf0d485d653`；新增导出 `isSensitiveKeyName`、中文凭据标签（密码/口令/密钥/令牌）与 `credential`/`credentials` 敏感词尾规则；只同步共享产物，无本仓业务代码改动。 提示文案/功能路径策略不变，全量门禁通过（typecheck/build:check/npm test/check-requirements/check-docs/check-log-sanitize/sync-gates --check）。
- 派单 146-N 返工（CCE 提示可用性，仅推 dev 不发版、不改版本号、不打 tag）：修正 144-N 把用户可见功能路径一并遮掉的问题——`gesture.ts` 缺失文件提示恢复原样显示目标路径与映射前后路径；打开失败 catch 只对外部 `error.message` 走 `sanitizeUiError`，`origin` 的 Linux→Windows 映射说明原样拼接；`toast.tsx` host `api.error` 原样转发组装文案（唯一生产调用链 `gesture.ts → index.client.showError → toast.show`，未来直接传外部错误的调用者须自行脱敏），无桥 `console.warn` 日志仍整行脱敏；设置页 `saveError` 仍脱敏。新增 D146-CE-01 映射双路径可见＋外部路径/邮箱/凭据不可见用例，真实无头浏览器 D146-N（15/15）验证像素可见；证据见 `artifacts/self-check-133/fix-146/`。
- 派单 144（CCE-Z2-01 根治＋接入共享私有文本脱敏，仅推 dev 不发版、不改版本号、不打 tag）：
  - 新增 `shared/private-text-redaction.ts`（sync-gates 母版同步）：路径、凭据、邮箱的唯一规则来源；修复撇号/空格/括号路径残片、邮箱明文与 `PGPASSWORD` 等前缀键名凭据泄漏。`server/log-sanitize.ts` 只保留折行 ` ⏎ `、800 上限与 `…[truncated]` 标记，脱敏与截断委托共享模块（先脱敏后截断，marker 计入上限）。
  - 新增 `shared/ui-error.ts` 的 `sanitizeUiError`：`gesture.ts` 的 Ctrl+点击不存在/打开失败两处 `showError`、`toast.tsx` 的 host toast 与无桥 `console.warn` 兜底、`settings.tsx` 的宿主 `saveError` 提示统一接入外部原因脱敏，保留原有换行、中文固定提示、错误码与失败原因；可执行文件确认框程序路径保持原样。（146-N 返工修正：用户目标/映射路径不再被遮，host toast 不再二次整体脱敏，见上条。）
  - 同步门禁脚本与 237 条统一向量夹具；`paseoGates.sanitizers` 仍为 `["sanitizeLogLine"]`，收紧后的 M03 真实执行哨兵直接通过。新增 `tests/redaction-regression.test.mjs`（D144-CE-01..03）、UI 结构回归 D144-CE-04/05 与真实无头浏览器 D144-N 通知条像素/零泄漏用例（15/15）；先红后绿，证据见 `artifacts/self-check-133/fix-144/`。
- 派单 139（R46 终审立项根治，仅推 dev 不发版、不改版本号、不打 tag）：
  - `CCE-R47-01`（可选优化，仅测试基础设施，生产代码零改动）：`tests/host-scope.test.mjs` 的 10 处真实时钟固定等待改为 Node `mock.timers` 确定性推进，消除同机高并发负载下被放大到分钟级的门禁尾延；「不应发生」断言先推进到足够晚的虚拟时间点再判断，模糊计数强化为精确计数。保留 G3-CCE-05 显式真实定时器用例原样，新增 dispose 清理待触发轮次定时器的真实定时器追踪用例（共 31 用例）。变异验证：轮次上限、上报阈值、停止后清理三处临时破坏均被对应用例捕获后还原。改前单文件 4.72s/3.49s → 改后 1.24s/0.75s；人为 CPU 负载下连跑 5 次全部 31/31（0.70–1.19s）。
- 派单 137-D（R46 集中根治，仅推 dev 不发版、不改版本号、不打 tag）：
  - `CCE-R46-01`（文档对齐，先红后绿）：确认清单实为**五组**，补齐此前全仓 `*.md` 零提及的第五组 11 个扩展名（`.chm` `.xll` `.inf` `.sct` `.wsc` `.settingcontent-ms` `.diagcab` `.vb` `.ws` `.gadget` `.msu`），并把 OVERVIEW 的「四类」与 `shared/executable.ts` 注释的组数措辞统一为「五类 / five groups」。代码本就对第五组要求确认（更保守），本次为纯文档失真纠偏，运行时行为零改动。新增 `tests/executable-docs.test.mjs` 把「文档↔代码清单一致 + 组数一致 + 第五组行为」锁成可执行断言：旧文档 3 红（恰缺该 11 项、组数 4≠5）→ 修后 4/4 全绿。
  - `C1`：清单底线 `>=0.22.0` → `>=0.22.2`（OVERVIEW 与 INSTALL 现时态叙述同步，历史条目原文保留）。
  - 母版对齐：`sync-gates --apply` 同步门禁脚本与 `package.json paseoGates.sanitizers`，运行时无其他业务改动。

## v0.5.3（2026-12-21）

- 派单 120-D（0.22.2 先红后绿根治，仅推 dev 不发版）：
  - `G3-CCE-01`（必修）：先修正 `tests/ui-structure/settings-structure.test.ts` 中失真的 `useSettings` 时序替身（点击前 `saveError: null`，`save()` 返回 `false` 后触发新快照携带真实错误），再在 `client/settings.tsx` 移除陈旧闭包判定，改为渲染期基于最新 `settings.saveError` 计算提示，确保真实写入错误不被「设置已在别处修改」文案遮蔽，同时保留纯冲突提示；补 `verify:ui` 真实浏览器回归。
  - `G3-CCE-02`（必修）：`package.json` 的 `@getpaseo/plugin` 精确升至 `0.22.2` 并同步 `package-lock.json`；`requirements.paseo` 保持 `>=0.22.0`；同步更新 `OVERVIEW.md`、`INSTALL.md` 与 `REQUIREMENTS.md`（`REQ-08`）现时态 SDK 说明及共享门禁母版（`check-docs.mjs`、`check-log-sanitize.mjs`）；同步 `ui-doubles.tsx` 补齐 SDK `0.22.2` 新增 `SidebarFooterIcon` 导出。
  - `G3-CCE-03`（建议）：`shared/local-path.ts` 仅在 URL 解码之前修剪外层空白，不再抹掉 `%20` 解码出的真实尾部空格，确保 `hasTrailingDotOrSpaceSegment` 准确拦截 `file:///...%20` 返回 `null` 交还 Paseo。
  - `G3-CCE-04`（高价值）：`client/gesture.ts` 为 `daemon-not-ready` 维护独立计数，新增 `NOT_READY_REPORT_ROUNDS = 3` 短宽限，消除常规桌面重启窗口的跨机日志噪声。
  - `G3-CCE-05`（可选）：`defaultSleep` 支持 `AbortSignal` 并在 `dispose` 时 `clearTimeout`；`shared/diagnostic.ts` 为 `missingFields` 补齐 `z.array(z.string().max(80)).max(16).optional()` 上限。
  - `G3-CCE-06`（旧宿主兼容精简）：`index.server.ts` 移除过时 `SDK 0.21.2+` 版本锚点注释。

## v0.5.2（2026-12-20）

- 派单 99-Master（R31）：宿主底线 `>=0.21.5` → `>=0.22.0`（paseo-plugin.json 与 OVERVIEW/INSTALL 现时态同步，历史条目原文保留）；同步共享母版门禁 G1-11（release.mjs 在 build:check 后强制 check-host-compile.mjs --managed-install，非零退出阻断发版）与 G1-12（check-log-sanitize.mjs 扫描扩展至 process.stdout/stderr.write）。仅推 dev 不发版，插件运行时零改动。
- 派单 82-B2（R26 G5）：新增真实浏览器 UI 交互 E2E 门禁 `verify:ui` 并串入 `npm test`（`tests/ui-e2e/`）。仅 devDependencies 添加 `playwright-core` + `react-dom`（安装跳过浏览器下载，回退系统 Microsoft Edge 无头，`CA_BROWSER_CHANNEL` 可覆盖），运行时零依赖污染。真实 DOM 渲染含 `data-message-id` 消息区（嵌套 Markdown 链接）与非消息区站内路由链接，挂载真实客户端手势监听与 Linux 路径映射设置屏：可信左键单击打开、Ctrl+点击定位、`.exe` 确认框真实取消/确认、右键与合成点击不接管、双击吞没与异链接交还、缺失文件回放与中文错误像素可见、设置屏编辑/保存/非法行级错误脱敏可见、映射换算与站内路由保护，13 项真实点击与像素断言检查。REQUIREMENTS.md REQ-01/02/03/04 同步补齐真实浏览器绑定。
- Dispatch 65-E (C1/C2/C6): synced check-docs / check-log-sanitize gates and the precise check-requirements skip-detection; configured paseoGates.sanitizers; added the missing v0.5.1 version note below (C1 drift fix).
- 派单 76-C：SDK 对齐 Paseo `0.22.1`（devDependency `@getpaseo/plugin` 对齐 `0.22.1`，由 0.22.0 升级，lock 同步，未引入 `zod-aot`），运行时零改动；清单要求保持 `>=0.21.5`。真实 `0.22.1` 宿主只读核验：21/21 锚点 PASS（含 `data-message-id`、`paseoDesktop`、`listTargets`/`openTarget`/`explorerTarget`/`file-manager`、`paseo:dialog:ask`）；SDK `client/contracts.d.ts` 与 `server/lifecycle.d.ts` 与 0.22.0 字节级一致。OVERVIEW/INSTALL 现时态 SDK 叙述同步 `0.22.1`（REQ-08）。
- 派单 76-C 附带修复基线遗留缺陷：`tests/release.test.mjs` fixture 未创建版本历史文件，与 65-E C1 发版契约（release.mjs 要求 CHANGELOG.md 或 OVERVIEW.md 承载 Unreleased/目标版本条目）脱节，fa06cbe 基线即 9/12 红（临时 worktree 复现在案）。fixture 补齐 OVERVIEW.md（Unreleased + v0.2.3 条目），三连发版用例按真实流程在每次发版后重开 Unreleased；全部断言原样保留，修复后 12/12 绿。

## v0.5.1 变化

- 派单 51-D：G4-02 现时态 SDK 叙述对齐 `0.22.0`；G4-05 服务端日志限长脱敏（`sanitizeLogLine`）。
- 派单 53 门禁同步：check-requirements 门禁、精确 ASAR pickle 读取、脱敏 local-daemon-connection。

## v0.5.0 变化

- 启动窗口不再永久停用点击接管（26B 第 2 项）：身份确认区分「守护进程尚未就绪」（桌面桥有应答但无标识）与「桌面桥真失败」（桥始终无应答）；前者仅 debug/info 级，等就绪后自动重新确认并接管。失败轮按 5/15/30 秒递增间隔（封顶 60 秒）持续重确认，不再 4 次尝试后永久放弃。
- 连续 3 轮桥/身份失败才判为持续失败：一条警告 + 一次带发生地（安装宿主、桌面主机名/守护标识/状态、应用实例标识）的结构化诊断，保留设置页并继续后台重试，恢复后自动接管，设置页不重复注册。
- 远程安装的启动窗口失败降级为调试级别，不再向远端主机日志写错误；daemon 就绪后解析为 mismatch 即完全静默。
- 诊断契约扩展：`desktop.diagnostic` 新增 `daemon-not-ready` 原因与发生地字段（installationHostId / desktopServerId / desktopHostname / desktopStatus / appInstanceId）；服务端对 `daemon-not-ready` 写 stdout（info），其余原因写 stderr（warn），单行。
- SDK pin 对齐 0.21.6（devDependency，运行时零改动；上游 packages/plugin/src 0.21.5→0.21.6 零变更），清单要求保持 `>=0.21.5`。
- 测试：按新契约改写旧「一次性放弃」断言，新增未就绪分类与恢复接管、远程启动窗口降级、持续失败阈值与发生地、恢复后设置页不重复注册、分类/上下文直测、服务端 info 级别日志等回归。

## v0.4.9 变化

- 按用户「保留」决策明确旧式二进制 Office 文档口径：`.doc` / `.xls` / `.ppt` / `.dot` / `.xlt` / `.pot` / `.xla` / `.ppa` 不加入可执行确认名单，日常直接打开、不弹插件二次确认。修正源码注释与测试断言中「不能携带宏」的错误前提：现代 OOXML `.docx` / `.xlsx` / `.pptx` 不能携带宏；旧式二进制格式技术上可承载 VBA，有意交由 Office 信任中心策略保护。行为断言不变，仅口径与说明修正，并补齐旧式模板/加载项扩展名的直接打开断言。
- 文档对齐：`INSTALL.md` 的版本前提由矛盾的 `>=0.20.3` 修正为与清单一致的 `>=0.21.2`；SDK 叙述对齐 `0.21.4`。清单要求保持 `>=0.21.2`。

## v0.4.5 变化

- 升级 `@getpaseo/plugin` 到 `0.21.3`、`zod` 到 `^4.6.7`，`react` / `react-test-renderer` 对齐同批仓库的 `19.1.0`，清单要求升为 `>=0.21.2`。
- 修复多分屏下 Toast 失声：`ToastBridge` 由单个 `api` 变量改为活跃实例集合，关闭一个 Agent 分屏只移除自身实例，其余分屏仍能正常弹出提示；补回归测试。
- 服务端路径映射订阅改用 0.21.2+ 的 cleanup 语义（handler 直接返回 `stop`），不再手动监听 `signal`；设置页加载态改用官方 `<Loading />`。
- 文档明确建议仅安装在本机 Windows 桌面端 daemon。
