# 点击用默认程序打开 — 原始需求档案

- 插件 ID：`ctrl-click-explorer`
- 最后更新：`2026-12-26`（现行状态：版本仍 `0.5.7`、SDK 基线仍 `0.22.4`；功能分支 `feat/r139-242-audit-fixes` 已按 R139 / 242 轮全量深审完成五项根治：C1 直链打开失败提示拆分固定标题、独立有界字面 `targetPath` 与脱敏后的外部 `reason`；C2 服务端 `stat`/`realpath` 采用有界并发（默认 4）、同路径 singleflight、2000ms 硬超时与独立可终止子进程隔离；C3 `verify:ui` 诚实标注宿主 DOM 为本地替身并补 390px/coarse pointer 真实浏览器触摸烟测；C4 `package.json` 仅增 `engines.node: ">=22.15.0"` 并同步 `RELEASING.md`；C5 新增 `.gitattributes` 固定 LF、脱敏母版哈希按 LF 归一。未修改 `version`、`package-lock.json`、`paseo-plugin.json`、共享母版或向量夹具，未安装/重载线上插件。现行契约与新增测试绑定见 REQ-18。历史摘要保留：`shared/private-text-redaction.ts` 已同步为经 R90 原子晋升的 R98 权威共享脱敏母版，190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，取代 v0.5.6 时点的 R76 母版（`8d87cd82…`、140098 字节，历史见 REQ-16）；`tests/fixtures/path-redaction-vectors.json` 维持 `revision:"229-1"`、189542 字节、SHA-256 `dcb110af…`、560 条向量不变。R98 按隐私优先允许分号续接的空格路径，夹在两条路径之间的诊断片段随跨度遮为 `[路径已隐藏]`；`tests/fix229-1-redaction.test.mjs:16` 母版哈希锁更新为 R98 完整哈希，`tests/redaction-regression.test.mjs:123`（D144-CE-03）保留全部隐私/邮箱/凭据零泄露与首尾诊断断言，仅适配夹心 `custom failure at` 字面期望并新增独立非邻近诊断正控。**240-F1 文档债已按源码核实收口**：`OVERVIEW.md:43` 现时态精确区分 `desktop-bridge-failed`（3 轮后警告/上报一次、保留仅设置页并继续后台重试，恢复 match 自动接管不重复注册设置页，恢复 mismatch 静默撤销设置页）与 `daemon-identity-failed`（3 轮后警告/上报一次、继续后台重试，但不保留/不注册任何设置页、监听或本地 UI，恢复 match 后才首次注册，最终 mismatch 保持零注册）。现行母版、测试绑定与身份失败契约见 REQ-17；REQ-16 及以前母版哈希与 v0.5.6/v0.5.5 版本表述均为历史时点记录。以下保留 `2026-12-24` v0.5.5 发布时点的原「最后更新」摘要原文，仅作历史溯源——v0.5.5 发布内容：可执行文件确认重设计 + 229-1 最终脱敏母版同步 + 审查 234-R83 修复：服务端唯一解析与单一分类函数，用户已决定 allowlist（已知安全类型直接打开、其余一律先确认）；无状态确认所见目标 `confirmedTarget`，仅按 ASCII `A-Z` 折叠大小写、不把 Kelvin `K`/Angstrom `Å` 等 Unicode 字符与 ASCII 或其他字母混同；`.pps` 是旧式二进制放映，已从直开表移除并一律确认，`.ppsx` 仍直开；`.sh`、启用宏 Office、Visio 宏绘图与 Access 先确认，旧式二进制 Office 八项显式豁免不变。`shared/private-text-redaction.ts` 已精准重同步为 229-1 最终母版（76101 字节、SHA-256 `70c3f6ab…`，含 `backOffCutInsidePlaceholder` 整 token 回退加固）与 `tests/fixtures/path-redaction-vectors.json`（SHA-256 `dcb110af…`，560 条）；邮箱遮蔽恒开、闭集 `@` 整段遮蔽，脱敏回归及隐私零泄漏断言未削弱。已同步 REQ-03、REQ-07、REQ-10–REQ-15、非目标、测试绑定与变更记录。发布前版本清单保持 `0.5.4` / SDK `0.22.4`，由原版 `scripts/release.mjs 0.5.5` 零绕过原子升级并发布 `v0.5.5`。）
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

### REQ-03：可执行文件打开前防误点确认（服务端唯一解析与确认所见目标）
- 状态：`active`
- 用户决定：用户已于 2026-12-24 明确选择 allowlist 直开策略（已知安全类型直接打开，其余一律先确认）；该决定已生效并落实到当前实现。
- 来源：历史防误点需求与 2026-12-24 可执行文件确认重设计评审结论——`OVERVIEW.md` 的打开与确认规则、`server/local-path.ts`、`server/target-policy.ts`、`shared/target-display.ts`、`server/open-path.ts`、`client/gesture.ts`。旧的危险扩展名清单、客户端镜像判定、`confirmed` 布尔授权与 `executable` 输出已删除。
- 原始需求：用户点击会执行代码或类型未知的文件时先明确确认，取消绝不启动；按用户 2026-12-24 的决定采用 allowlist，已知安全类型直接打开、其余一律先确认，不得无谓打断已知安全类型；正在写入的常见文件不得误拒；服务端只解析一次并集中分类，判断、展示、确认、打开使用同一目标，确认绑定确认框展示的实际目标；确认是防误点契约，不是服务端鉴权。
- 验收场景与真实宿主契约：
  1. **唯一解析**：`server/local-path.ts` 的 `captureTarget` 是唯一解析入口：沿用盘符绝对路径、控制字符、NTFS 备用流（盘符后冒号）、尾随点/空格段校验；规范化字面 `path` 去尾分隔符；单次 `stat` 判定文件/目录，文件再调用一次可选 `realpath.native` 得 `realPath`（失败为 `null`，无重试、无两次 `stat` 夹心、无 BigInt、无指纹）。返回且仅返回 `path`、`directory`、`kind`、`realPath`、`decision`、`reason`；目录 `realPath:null` 且直接打开。
  2. **唯一分类函数与直开白名单**：`server/target-policy.ts` 的 `classifyTarget` 是唯一读取策略的地方；用户已于 2026-12-24 决定采用 allowlist（已知安全类型直接打开，其余一律先确认），当前生效的 `ACTIVE_DIRECT_STRATEGY` 就是该决定的实现。目录直开；`realPath===null` 的文件一律确认；文件只有字面名与规范名的有效扩展名都通过才直开：两者均无扩展名（`LICENSE`、`Makefile` 等，一侧有扩展名则确认）→ `extensionless`；两者都在 `DIRECT_TYPES` → `known-inert`；两者都在 `LEGACY_OFFICE_EXEMPT` → `legacy-office-exempt`；否则确认。`DIRECT_TYPES` 含惰性文本/源码/数据/配置/日志/常见工程文件（含 `.npmrc` `.nvmrc` `.prettierrc` `.eslintrc` `.dockerignore` `.gitkeep` `.map` `.snap` `.astro` `.ipynb` `.csproj` `.sln` `.gradle` `.tf` `.hcl` `.tex` `.bib` `.srt` `.vtt` 等，逐项确认无系统默认执行行为，拿不准的不加）、位图/字体/音视频/归档、浏览器或阅读器渲染的 `.pdf`/`.html`/`.htm`/`.xhtml`/`.svg` 等、无宏现代 OOXML（含放映 `.pptx`/`.ppsx`）等；`.mjs`/`.cjs` 保持直开。`.sh`、`.ppsm` 等启用宏 Office、Visio 宏绘图 `.vsdm`/`.vssm`/`.vstm`、Access `.accdb`/`.accde`、`.js`/`.jse`、旧式二进制 PowerPoint 97-2003 放映 `.pps`（**不是无宏 OOXML，也不在八项旧式豁免内**）及未知扩展名均确认。策略集中在该函数中，便于集中维护与审计，不改变解析、确认目标、协议或客户端。
  3. **确认框统一文案**：`shared/target-display.ts` 的 `formatConsentPrompt` 供客户端确认框使用：第一行“将用系统默认程序打开此文件：”，随后字面 `path`；仅当 `realPath` 存在且按 Windows 路径规范化后与 `path` 不同才追加“（实际文件：<realPath>）”；最后一行“该类型可能会执行代码”。客户端不导入任何类型表/判定函数，只依服务端 `decision`：`direct` 不弹确认并仅传 `path`；`confirm` 经真实确认后取消零打开 RPC，接受只回传 `path` 与 `confirmedTarget = realPath ?? path`。缺 `decision/reason/realPath` 等不完整响应用户看到有界协议错误提示，不弹确认不打开。
  4. **无状态打开复核**：`openLocalPathWithDeps({path,confirmedTarget?},deps)` 每次重新调用 `captureTarget` 并重新分类：fresh 为 `direct` 直接 `launch(fresh.path,fresh.kind)`，不要求也不比较其他字段（原确认类 `report.txt` 链接指向非白名单 `.exe` 时为确认，改指普通 `.txt` 后双名字都直开，fresh 无需见证）；fresh 为 `confirm` 时必须提供 `confirmedTarget` 且与本次实际目标 `fresh.realPath ?? fresh.path` 经 `sameWindowsTargetPath` 比对等价才启动字面 `fresh.path`。归一化只把 ASCII `A-Z` 折叠为小写（逐字符映射，**禁止整串 Unicode `.toLowerCase()`**）：正反斜杠、尾分隔符、`\\?\` 扩展前缀、`.`/`..` 内部点段及 ASCII 大小写差异可等价；`K`（U+212A）与 ASCII `k`、`Å`（U+212B）与 `å`、`Å` 与 `å` 不折叠，K/k 或 Å/å 文件名必须显示“（实际文件：…）”，确认 `k.exe` 后同一符号链接改指不同 NTFS 名 `K.exe`（或 `å.txt`→`Å.txt`）必须拒绝且零启动；尾随点/空格不静默接受。UNC 的服务器/共享名只折叠 ASCII 大小写，`\\?\UNC\`/`\\?\unc\` 与普通 UNC 等价，不同服务器或共享不等价。缺少 `confirmedTarget` 要求确认零启动；不等价（如确认后符号链接改指另一文件、短别名指向另一真实文件）提示“目标已变化，请重新点击”且零启动。没有票据、指纹、LRU、耗票或重启失效逻辑；重复请求按 fresh 结果独立判断。
  5. **写入期不误拒与已接受边界**：不比较文件大小、mtime、ctime、inode 或内容；正在追加写入的日志、正在修改的源码等直开文件在解析与打开之间持续变化仍能正常打开，确认类文件写入同一路径也不因大小/时间变化被拒。确认之后同一路径文件内容被替换或原地改写不拦截（用户同意的是打开这个路径，防误点不是防恶意替换）；`explorer.exe <path>` 最终路径解析窗口、直接 RPC 可自行解析并填写 `confirmedTarget`、客户端超时或断开后服务端可能仍完成一次启动，均列为已知边界。
  6. **旧客户端兼容与异常**：新客户端只传 `{path,confirmedTarget?}`，不发送 `confirmed` 布尔；服务端 schema 接受可选旧 `confirmed` 仅用于识别旧客户端。旧客户端只发 `{path,confirmed:true}` 而无 `confirmedTarget` 时，若 fresh 需确认则固定提示“插件已更新，请刷新界面后重试（未打开文件）。”且零启动；fresh 为直开类型时旧客户端照常只传 `path` 也能打开。缺失、不可访问、非普通文件/目录沿用既有中文错误；fresh 变目录按目录直开。ADS 流后缀、尾随点/空格段继续在解析与服务端双层拒绝。
  7. **文档、策略与真实浏览器**：`OVERVIEW.md` 现时态用普通中文逐项列出全部 `DIRECT_TYPES`、`LEGACY_OFFICE_EXEMPT`、无扩展名规则与默认确认边界，不得再宣称旧危险清单/客户端判定/`confirmed` 布尔授权为现状；确定性单测锁定代码集合与文档一致并验证直开/确认行为。真实无头浏览器点击 `.exe` 夹具出现真实像素确认框，取消零打开请求，接受只发送 `path` 与 `confirmedTarget`；短别名与符号链接同时显示字面路径和实际文件，普通 `.exe` 只显示一行；目录 `release.exe` 无确认框且只传 `path`。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：原 57 项可执行/宏扩展名仍全部确认，不因白名单而放宽`
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：Visio 宏绘图、Access、shell 脚本与未知类型默认确认`
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：.pps 是旧式二进制放映，不在直开或旧式豁免表，一律确认；.ppsx 仍直开`
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：常见开发与工程文件全部直开，PDF/HTML/SVG 与 .mjs/.cjs 保持直开`
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：无扩展名仅当字面名与规范名都无扩展名才直开；.env 属 dotfile 扩展`
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：字面名与规范名双命中；旧式 Office 豁免显式保留；目录不确认；realpath 失败一律确认`
  - `tests/fix229-4-cce.test.mjs` :: `捕获：resolve 契约只含无指纹快照字段，不返回 executable/fingerprint`
  - `tests/fix229-4-cce.test.mjs` :: `捕获：真实 NTFS 8.3 短名指向宏文档仍确认；目录名 release.exe 直开；尾分隔符清理后仍判可执行`
  - `tests/fix229-4-cce.test.mjs` :: `捕获：realpath EACCES 时单次失败降级 canonical-unresolved，不重试；正常 .txt 直开`
  - `tests/fix229-4-cce.test.mjs` :: `捕获：文件尾分隔符清理为无装饰字面路径；ADS（含真实 named stream）、尾随点与尾随空格仍被拒绝`
  - `tests/fix229-4-cce.test.mjs` :: `打开：confirm 目标缺 confirmedTarget 要求确认且零启动；带与真实目标一致的 confirmedTarget 才启动字面路径`
  - `tests/fix229-4-cce.test.mjs` :: `打开：直开文件不需要 confirmedTarget；解析与打开之间持续写入的 .log 仍能打开`
  - `tests/fix229-4-cce.test.mjs` :: `打开：确认后符号链接改指另一文件则拒绝零启动；改为指向新目标后才允许打开字面链接`
  - `tests/fix229-4-cce.test.mjs` :: `打开：确认后符号链接改指到仅在 Unicode 折叠下相同的 k/K 或 å/Å 目标仍拒绝零启动`
  - `tests/fix229-4-cce.test.mjs` :: `目标比较：只折叠 ASCII A-Z，K/k 与 Å/å 不等并展示实际文件；分隔符、点段与扩展前缀仍等价`
  - `tests/fix229-4-cce.test.mjs` :: `打开：confirmedTarget 的大小写、分隔符、尾分隔符或扩展前缀不同但 Windows 等价时可打开；不同目标拒绝`
  - `tests/fix229-4-cce.test.mjs` :: `打开：同一路径内容被替换不拦截（已知边界），不比较大小/修改时间`
  - `tests/fix229-4-cce.test.mjs` :: `打开：旧客户端只发 confirmed:true 且无 confirmedTarget 时提示刷新界面零启动；直开类型不受影响；缺目标无旧布尔要求确认`
  - `tests/fix229-4-cce.test.mjs` :: `打开：fresh 判定为直开（含原本确认类型换成目录/白名单）直接打开；缺失路径沿用既有错误`
  - `tests/fix229-4-cce.test.mjs` :: `打开：注入 realpath EACCES 时普通 report.txt 由直开改确认；确认目标为清洁 path 后仍可打开清洁字面路径`
  - `tests/fix229-4-cce.test.mjs` :: `RPC 契约：resolve 输出无 executable/指纹；open 接受 confirmedTarget 并保留旧 confirmed 仅作识别`
  - `tests/fix229-4-cce.test.mjs` :: `客户端：confirm 展示新文案（literal+actual+末行），取消零打开，接受只回传 path 与 confirmedTarget=realPath`
  - `tests/fix229-4-cce.test.mjs` :: `客户端：普通 .exe 规范名与字面名相同只展示一行；confirmedTarget 为 realPath`
  - `tests/fix229-4-cce.test.mjs` :: `客户端：直开不弹确认且只发 path；完全听服务端 decision，不做本地扩展名推断`
  - `tests/fix229-4-cce.test.mjs` :: `客户端：缺 decision/realPath/reason 等不完整响应走协议错误提示，不弹确认不打开`
  - `tests/gesture.test.mjs` :: `executables ask first and a cancel never launches anything`
  - `tests/gesture.test.mjs` :: `a stemless executable dotfile asks before opening and carries confirmedTarget`
  - `tests/gesture.test.mjs` :: `only a confirm target sends confirmedTarget; direct targets send the path alone`
  - `tests/open.test.mjs` :: `a confirm target opens only when confirmedTarget matches the freshly resolved actual target`
  - `tests/open.test.mjs` :: `a stemless executable dotfile is opened only with its confirmed target`
  - `tests/ads-stream.test.mjs` :: `A3-4.1: the executable-confirmation bypass is broken at the parse root`
  - `tests/ads-stream.test.mjs` :: `A3-4.1: openLocalPathWithDeps refuses ADS paths before launching anything`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy docs: OVERVIEW lists every known-safe direct type and every legacy Office exemption`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy docs: known-safe default, extensionless rule, explicit legacy exemption and macros/Visio/Access confirmation are described in plain Chinese`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy anchor: every documented direct type and legacy exemption is really direct; unlisted/unknown types confirm`
  - `tests/ui-e2e/verify-ui.mjs` :: `.exe 夹具：确认框真实像素可见 → 点「取消」零启动 → 再点「打开」回传 confirmedTarget`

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
  6. **句末/连字符/资源倍率等 `@` 片段的现行契约（原 215-B，按 229-1 母版更新）**：`shared/ui-error.ts` 继续只配置共享权威、无本地正则，三出口 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 均经 229-1 母版。`Failed for alice@example.com.` → `Failed for [邮箱已隐藏]`、`SMTP rejected alice@example.com.` → `SMTP rejected [邮箱已隐藏]`、`alice@example.com.` 与 `**alice@example.com.**` → `[邮箱已隐藏]`、`mail alice@example.com-` → `mail [邮箱已隐藏]`：句点、连字符、星号不在固定闭集分隔符内，随整段遮蔽；`icon@2x.webp`、`assets/icon@2x.png` 与 `clip@2x.mov` 等资源倍率写法整段遮为 `[邮箱已隐藏]`，合法 P2 包坐标 `left-pad@1.3.0-rc` 保持可读。旧“保留外部标点、资源名不误遮”期望由 229-1 隐私默认取代，详见 REQ-14。`tests/fix-215b-email-redaction.test.mjs` 保留对 `sanitizeUiError` 与 `sanitizeUiLogLine`（严格 ≤800）0–300 字前缀扫描，三出口零 `alice`/`example`/`@example`/`alice@` 明文或片段泄漏及敏感资源片段零泄漏断言。
  7. **连字符/IDN/引号 local-part/紧邻中文的现行闭集边界（原 218-B，按 229-1 母版更新）**：`sanitizeUiError`、`sanitizeUiLogLine`、`sanitizeLogLine` 三出口精确输出并幂等：`SMTP rejected alice@example.com-please` → `SMTP rejected [邮箱已隐藏]`；`alice@example.中国`、`alice&bob@example.com`、`"alice ops"@example.com` → `[邮箱已隐藏]`；`联系 alice@例子.公司失败` → `联系 [邮箱已隐藏]`，紧邻中文无分隔符属同一 `@` 片段并一并遮蔽；`icon@2x.webp`、`Cannot decode icon@2x.webp` → `[邮箱已隐藏]`/`Cannot decode [邮箱已隐藏]`，而 `left-pad@1.3.0-rc` 及合法 P2 句内坐标保持可读。旧“`-please`/尾词失败保留、icon 不误遮”期望由 229-1 取代；`tests/fix-215b-email-redaction.test.mjs` 更新后的 215-B/218-B 回归绑定如下。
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
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE under 229-1: sanitizeUiError masks sentence-final and punctuation-glued @ spans as one whole closed-set span`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE under 229-1: asset-like @ spans mask whole while valid P2 package coordinates remain readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE: sanitizeUiError and sanitizeUiLogLine leak no plaintext or fragment across a 0–300 prefix scan`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE under 229-1: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine mask hyphen-suffix, IDN, ampersand, quoted-local and glued Chinese text whole`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE under 229-1: icon asset-like @ spans mask whole; valid left-pad P2 coordinate stays readable`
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
- 后续母版说明：本条记录 220-M 当时的同步与验收；其中“中文后缀保留字面、资源名可读”等旧期望已被 229-1 共享母版取代；母版其后历经 229-1（`70c3f6ab…`，REQ-14 历史记录），并在 v0.5.6 时点为 R76 终审版（`8d87cd82…`，140098 字节，历史记录见 REQ-16）；现行为 R98 权威共享脱敏母版（`28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，190,312 字节），现行脱敏契约、560 条向量（`dcb110af…`）与回归见 REQ-17，历史记录原文保留。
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
- 后续母版说明：本条记录 224-B 当时的同步与验收；其中 prerelease/资源字面可读等旧脱敏期望已由 229-1 母版取代，母版在 v0.5.6 时点为 R76 终审版（`8d87cd82…`，140098 字节，历史记录见 REQ-16），现行为 R98 权威共享脱敏母版（`28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，190,312 字节），现行脱敏契约见 REQ-17；8.3 短名、确认目标与有界提示的现行要求见 REQ-03、REQ-12。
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
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: real path executable also triggers when the literal path is not executable, and both names are shown`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: cancelling the short-name confirmation never opens anything`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: when realpath.native fails, short-name-like names and ordinary text both fail closed to confirmation`
  - `tests/fix224b-cce.test.mjs` :: `CCE-01 224-B: literal executable remains guarded even if the resolved real path is not executable`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: sanitizeUiError redacts first then truncates neutral external reasons to <= 1000 chars with a truncation marker`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: installClickExplorer final toast message stays bounded and keeps the fixed title + marker for a huge external reason`
  - `tests/fix224b-cce.test.mjs` :: `CCE-02 224-B: the missing-target Ctrl+click prompt is bounded even for an extreme target path`
  - `tests/ui-e2e/verify-ui.mjs` :: `224-B CCE-01/02：服务端真实路径判定驱动确认并显示真实文件名；超长外部原因 toast 有界且像素可见`
  - `tests/fix-215b-email-redaction.test.mjs` :: `224-M CCE under 229-1: mixed-script IDN, punycode, version-prefixed domains and com1-like labels mask whole; only valid P2 package coordinates stay readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `229-1 CCE: the synced shared vector fixture carries all 560 entries including the 224-M, 228-M and 229-1 regressions`

### REQ-12：确认提示的路径透明、有界提示、宏格式与目录不误确认
- 状态：`active`
- 来源：2026-12-24 评审确认保留的确认体验要求；原实现中的危险扩展名清单、`executable` 字段与 `confirmed` 布尔已被 REQ-03 的无状态确认协议取代，以下行为在最终协议下继续成立。
- 原始需求：启用宏的 Office 格式必须要求确认，Visio 宏绘图与 Access 也不再排除；确认框始终先展示实际交给默认程序的字面路径，规范名不同时同时展示真实文件；外部错误提示先脱敏、为固定标题和映射说明预留预算、总长有界且不挤掉用户映射信息；无法取得规范路径或带尾分隔符时仍保守确认；目录不误弹确认。
- 验收场景与真实宿主契约：
  1. **宏格式与边界**：按用户 2026-12-24 决定的 allowlist 策略（已知安全类型直接打开，其余一律先确认），`.ppsm` 与 `.docm/.dotm/.xlsm/.xltm/.xlam/.pptm/.potm/.ppam/.sldm/.xlsb` 均不在 `DIRECT_TYPES`，一律确认；`.vsdm/.vssm/.vstm` 与 `.accdb/.accde` 也不再排除，一律确认。现代无宏 OOXML（`.docx/.xlsx/.pptx`、无宏放映 `.ppsx`）直接打开；**旧式二进制 PowerPoint 97-2003 放映 `.pps`（可携带 VBA，不是 OOXML）既不在 `DIRECT_TYPES` 也不在八项旧式豁免内，大小写任意写法与字面/规范双名均一律确认**；旧式二进制 `.doc/.xls/.ppt/.dot/.xlt/.pot/.xla/.ppa` 仅作为显式豁免：字面名与规范名都在豁免集时直接打开，`.doc` 别名指向 `.docm` 仍确认。OpenDocument `.odt/.ods/.odp` 容器技术上允许内嵌 Basic 宏，列入直开依赖默认处理器不自动执行未信任宏的安全策略假设，不称其为“宏无关”；若该假设变化应重新评估。OVERVIEW 与 REQUIREMENTS 说明这些边界。
  2. **字面路径与真实文件透明告知**：`shared/target-display.ts` 按 Windows 路径规范化比较字面路径与 `realPath`；确认框第一行“将用系统默认程序打开此文件：”，接着字面 `path`，仅当 `realPath` 不同才追加“（实际文件：<realPath>）”，末行“该类型可能会执行代码”。服务端未确认拒绝（`OPEN_NEEDS_CONFIRM`）复用同一 `formatTargetLines`：短别名/符号链接的拒绝错误必须以“打开此文件需要先在界面中确认：\n”开头，同时包含字面 `path` 与“（实际文件：真实路径）”；普通同名 `.exe` 只含字面路径、不出现实际文件行。真实 NTFS 8.3 `.DOC→macro-enabled-document.docm`、`.EXE→quarterly-report.execonfig`、真实文件符号链接 `report.exe→really-a-benign-notes.txt` 与普通 `.exe` 均经 `captureTarget`、未确认拒绝零启动、确认后以字面 `path` 启动验证；客户端确认后取消零打开 RPC，接受回传 `path` 与展示的实际目标 `confirmedTarget`；普通 `.exe` 只显示一行。
  3. **有优先级的有界提示**：`shared/ui-error.ts` 的 `sanitizeUiError(message,maxLength=1000)` 始终先脱敏后截断，标记计入上限，默认 1000，非正预算返回空串；打开失败提示先为固定标题、独立字面 `targetPath` 行（R139 / C1，260 字符保头尾预算，原样不二次脱敏）与映射 `origin`（Linux 点击路径、换算 Windows 路径、调整指引原样不二次脱敏，打开失败上限 560 字符）预留预算，普通 `origin` 完整保留，极端超长路径各自首尾限长仍保留关键路径与指引，剩余预算只交给脱敏后的外部原因，总长不超过 1000；Ctrl+点击缺失提示同样保留标题/错误码/关键路径与指引。
  4. **规范路径失败与尾装饰保守确认**：`realpath.native` 失败时文件 `realPath:null`、`reason:"canonical-unresolved"`，无论字面扩展名是 `.exe`、`.doc`、`.txt` 还是 `MACRO~1.DOC` 均先确认；`setup.exe\`、`setup.exe/`、`macro-enabled-document.docm\` 等尾分隔符输入清理为无尾分隔符字面 `path` 后仍按扩展名确认，确认后启动清洁字面路径而非真实长名。正常取得规范名的普通 `.txt` 直接打开。
  5. **目录不误确认**：名称以可执行扩展名结尾的目录（`release.exe`、`build.cmd`、`macro.DOCM`）由服务端返回 `kind:"directory"`、`decision:"direct"`、`reason:"directory"`、`realPath:null`，客户端不弹确认且只传 `path`，服务端 fresh 仍为目录时按目录启动；同名真实文件仍确认。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1: .ppsm, legacy binary .pps and the full macro-enabled Office matrix require confirmation; none are in the direct table`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1 docs: OVERVIEW and REQUIREMENTS describe macro formats, direct types, The legacy exemption and Visio/Access confirmation`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .DOC 8.3 alias to .docm: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .EXE 8.3 alias to .execonfig: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client .exe symlink to benign note: literal path first and the real file too`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: an ordinary .exe whose real path normalizes to the literal shows only the literal path`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: paths that differ only by Windows case/separator normalization count as the same display target`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 client: realPath null still names the literal path and sends it as confirmedTarget; incomplete old-host data fails closed`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .DOC short alias of a macro-enabled document: both names shown, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .EXE short alias of an execonfig file: both names shown, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real symlink: report.exe → really-a-benign-notes.txt is shown transparently and still opens literally after consent`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS: ordinary setup.exe shows only the literal path and still launches the literal fresh path`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 sanitizeUiError: custom maxLength caps after redaction (default stays 1000)`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 installClickExplorer: a very long external reason is sanitized within its own budget and the complete origin survives; total <= 1000`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 installClickExplorer: extreme mapped paths are bounded separately with key path head/tail + guidance kept and reason still has budget`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F3 Ctrl+click missing target: an extreme mapped path keeps title, both paths head/tail, guidance and stays bounded`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F4: trailing separator is cleaned before policy and still requires confirmation when realpath fails`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F5 client: directory named release.exe / build.cmd opens without confirmation; a real file still asks`
  - `tests/ui-e2e/verify-ui.mjs` :: `224-B CCE-01/02：服务端真实路径判定驱动确认并显示真实文件名；超长外部原因 toast 有界且像素可见`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F2：真实浏览器确认框同时展示字面打开路径与实际真实文件，普通 .exe 只展示字面路径`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F3：真实通知条面对超长外部原因与极端映射路径仍保留标题、完整/关键 origin 与指引，总长≤1000 且敏感信息零泄漏`
  - `tests/ui-e2e/verify-ui.mjs` :: `228-B CCE-F5：真实浏览器点击名为 release.exe 的目录不弹可执行确认，直接按目录打开`

- 旧断言与测试替身更新说明：旧 `isExecutablePath` 纯布尔测试迁入 `server/target-policy.ts` 的 `classifyTarget` 行为矩阵；`gesture.test.mjs` 的 resolve 替身改为返回服务端新快照字段，`openPath` 第二参数由布尔 `confirmed` 改为 `confirmedTarget`；`open.test.mjs`、`ads-stream.test.mjs`、`fix224b-cce.test.mjs` 的打开调用由 `{path,confirmed:true}` 改为带真实或注入目标 `{path,confirmedTarget}`；注入 `realpath.native` EACCES 时普通 `report.txt` 的旧期望“直开”改为 fail-closed 确认，确认后仍启动清洁字面路径；`fix228b-cce.test.mjs` 保留宏矩阵、字面+实际透明、有界提示、尾分隔符保守确认与目录不误确认行为，但按新统一文案、新确认目标回传和一次性 `stat` 降级重写断言；`ui-e2e/fixture.tsx` 与 `verify-ui.mjs` 记录 `{path,confirmedTarget}` 并断言新文案，旧 `.exe` 夹具仍验证真实像素确认框、取消零启动、接受回传实际目标。

### REQ-13：派单 228-B 阶段二 同步 228-M 母版、PEM 私钥整块脱敏三出口回归与 487 向量契约更新
- 状态：`active`
- 后续母版说明：本条记录 228-M 当时的同步与 487 向量契约；228-M PEM 三出口回归仍由下方测试锁定并在后续母版上继续通过。向量其后扩为 229-1 的 560 条并沿用至今；母版其后历经 229-1（`70c3f6ab…`），并在 v0.5.6 时点为 R76 终审版（`8d87cd82…`，140098 字节，历史记录见 REQ-16）；现行为 R98 权威共享脱敏母版（`28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，190,312 字节），现行契约见 REQ-17，REQ-14 保留 229-1 时点原文，历史计数原文保留。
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
  - `tests/fix-215b-email-redaction.test.mjs` :: `229-1 CCE: the synced shared vector fixture carries all 560 entries including the 224-M, 228-M and 229-1 regressions`

### REQ-14：同步 229-1 共享私有文本脱敏母版、闭集 `@` 整段遮蔽与 560 条向量契约
- 状态：`active`
- 后续母版说明：本条是 `2026-12-24` v0.5.5 发布时点同步 229-1 母版的历史记录，其中“最终母版 76101 字节、SHA-256 `70c3f6ab…`”只描述该时点，已不是现状。R76 终审母版曾随 v0.5.6（`2026-12-25`）发布（140098 字节、SHA-256 `8d87cd82…`，该时点历史见 REQ-16）；现行母版已被 R98 权威共享脱敏母版取代（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，见 REQ-17）。本条所述闭集 `@` 整段遮蔽、邮箱遮蔽恒开等隐私契约与 560 条向量（`dcb110af…`、189542 字节、`revision:"229-1"`）继续有效。本条验收与历史哈希原文保留。
- 来源：用户 2026-12-24 放行“同步新脱敏母版 + 最终全量门禁 + 推送 `origin/dev`”——在 `paseo-plugins-repos` 仅对 `ctrl-click-explorer` 执行 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer`；新母版与向量取自 `scripts/templates/private-text-redaction.ts`、`scripts/templates/path-redaction-vectors.json`，未修改 `scripts/` 或其他仓库。**不发版**：仅普通提交推 `origin/dev`，不改 `main`/tag、不改版本号（保持 `0.5.4` / SDK `0.22.4`）、不安装或重载插件。
- 原始需求：精准同步 229-1 共享脱敏母版与共享向量；CCE 三个生产出口（`sanitizeUiError`、`sanitizeUiLogLine`、`sanitizeLogLine`）经新母版给出更强隐私默认行为；若旧测试期望与新母版契约冲突，按新契约更新期望，但严禁删减或弱化任何隐私 `mustNotContain`/片段零泄漏断言；同步需求档案，随后在最终内容上跑全套门禁与全量 `npm test`，正常提交并推送 `origin/dev`。
- 验收场景与真实宿主契约：
  1. **精准同步最终母版与哈希一致**：仅对 `ctrl-click-explorer` 重新执行 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer`，`shared/private-text-redaction.ts` 以权威模板为准同步至 229-1 最终版（不手改副本）：76101 字节、SHA-256 `70c3f6abe7fc12ebbf4ea32269afcc7ed1c73404fdad4809de2a7cce48f0ba8f`，与模板逐字节一致；`tests/fixtures/path-redaction-vectors.json` 保持模板一致的 189542 字节、SHA-256 `dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d`、560 条，`revision:"229-1"`。最终母版相对初版加固 `backOffCutInsidePlaceholder`：有界截断点落在包含占位符的非空白 token 内、占位符之前或占位符末尾（包括截在原始键语法/前缀如 `PGPASSWORD=` 上）时，都回退丢弃整个 token 到其起点，再追加截断标记，绝不留 `PGPAS…`/`PGPASSWORD=…` 半截语法；`redactPrivateText('x PGPASSWORD=supersecret tail',{maxLength:8..14})` 必为 `x …` 且幂等。同步未改 `scripts/` 或其他仓库，门禁脚本仅字节相同重写零 diff。
  2. **229-1 隐私契约**：邮箱/`@` 遮蔽恒开，`redactEmails:false` 仅为源码兼容被忽略，不再关闭邮箱脱敏；任何两侧有非分隔内容的 `@` 片段按固定闭集整段遮为一个 `[邮箱已隐藏]`。ASCII 分隔符为 `, ; : < > ( ) [ ] "` 及右侧反引号，中文分隔符为 `，。；：、！？（）【】「」『』《》“”‘’…`；句点、连字符、星号、斜杠、与号、反引号（左侧）、撇号、竖线、花括号、反斜杠和中国/外文紧邻文字不在分隔符内，随整段一并遮蔽。`(@Override)`、`@scope/pkg` 两侧不齐不遮。仅整个片段为合法小写 ASCII npm 风格 P2 包坐标 `[@scope/]name@v?MAJOR.MINOR.PATCH[-prerelease][+build]` 且带 `+build` 或末标签按语法不可能是委派 TLD（全数字或含 ASCII 数字且不以 `xn--` 开头）时保留字面。`NON_EMAIL_ASSET_TLDS`/`PRERELEASE_VERSION_WORDS` 仅为空的兼容导出，不再参与分类；固定字符串占位符被尊重，旧回调不执行并回退默认占位。
  3. **CCE 出口实测定界**：新母版下 `sanitizeUiError`/`sanitizeUiLogLine`/`sanitizeLogLine` 对 `Failed for alice@example.com.` → `Failed for [邮箱已隐藏]`、`**alice@example.com.**` → `[邮箱已隐藏]`、`SMTP rejected alice@example.com-please` → `SMTP rejected [邮箱已隐藏]`、`联系 alice@例子.公司失败` → `联系 [邮箱已隐藏]`、`icon@2x.webp`/`clip@2x.mov` → `[邮箱已隐藏]`、`SMTP rejected alice@example.vermögensberater.` → `SMTP rejected [邮箱已隐藏]`、`alice@example.xn--vermgensberater-ctb` → `[邮箱已隐藏]`；合法 P2 坐标 `left-pad@1.3.0-rc`、`pkg@1.2.3-rc`、`tool@v2.0.0-alpha.rc2`、`pkg@1.2.3-alpha` 保留，非法/真实域形状如 `pkg@1.2.3-alpha.beta`、`pkg@release-1.3.0-rc.example.com`、`pkg@1.2.3-rc.dev` 整段遮蔽。三出口结果一致、幂等且无地址/资源/IDN 片段泄漏。
  4. **向量与回归更新不弱化隐私**：共享向量由 487 条扩为 560 条（`revision:"229-1"`，`originalVectorCount:487`、`appendedVectorCount:73` 条 `d229-*`、`supersededPlaceholderNegativeCount:32`）；旧隐私 `mustNotContain` 全部保留，仅 32 条与真实遮蔽冲突的旧占位符反断言移入 `supersededMustNotContain` 并反转期望。`tests/fix-215b-email-redaction.test.mjs` 保留 `assertNoEmailFragment` 的 `alice/example/@example/alice@` 令牌、0–300 前缀扫描的三出口无明文/片段断言和全部敏感片段零泄漏检查；仅把已失效的“资源名/预发布/中文后缀保持可读或部分吞并”旧期望改为更强的新实际输出，并将合法 P2 正例与真实域负例分开锁定。新增 `tests/fix229-1-redaction.test.mjs` 锁定最终母版 SHA-256 `70c3f6ab…`/向量 SHA-256 `dcb110af…`、`redactEmails:false` 被忽略、闭集整段遮蔽、P2 边界及最终模板 `backOffCutInsidePlaceholder` 在原始键语法上整 token 回退回归；`redaction-regression.test.mjs`、`fix228b-stage2-redaction.test.mjs`、`log-sanitize.test.mjs` 与全量套件在原断言下通过。
  5. **文档与最终交付**：`REQUIREMENTS.md` 新增本条、更新最后更新、REQ-10/REQ-11/REQ-13 后续母版说明与测试绑定、非目标与变更记录；`OVERVIEW.md` 的 Unreleased 记录同步实际母版行为与提交状态，保持版本 `0.5.4`。最终提交上运行 `npm run typecheck`、`npm run build:check`、`node scripts/check-host-compile.mjs --managed-install`、直跑 `npm test`（全量单测含真实浏览器）、`npm run check:requirements`、`npm run check:docs`、`npm run check:log-sanitize`、`node scripts/sync-gates.mjs --check --repos ctrl-click-explorer`（0 violations），所有日志存仓库外 `artifacts/self-check-204/fix-229-4/cce/`；正常提交（无绕过参数）并推送 `origin/dev`，以 `git ls-remote origin refs/heads/dev` 回读一致且工作树干净。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: redactEmails:false no longer disables e-mail masking; @ spans mask whole under the closed delimiter set`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: only valid P2 package coordinates survive an @ span; real domains and pseudo-TLDs still mask whole`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 final CCE: capped redaction drops the whole credential token when the cut lands on raw key syntax before its placeholder`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE under 229-1: sanitizeUiError masks sentence-final and punctuation-glued @ spans as one whole closed-set span`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE under 229-1: asset-like @ spans mask whole while valid P2 package coordinates remain readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `215-B CCE: sanitizeUiError and sanitizeUiLogLine leak no plaintext or fragment across a 0–300 prefix scan`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE under 229-1: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine mask hyphen-suffix, IDN, ampersand, quoted-local and glued Chinese text whole`
  - `tests/fix-215b-email-redaction.test.mjs` :: `218-B CCE under 229-1: icon asset-like @ spans mask whole; valid left-pad P2 coordinate stays readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `220-M CCE: sanitizeUiError, sanitizeUiLogLine and sanitizeLogLine handle quoted-@, domain-literal, Chinese suffix and .mov exactly`
  - `tests/fix-215b-email-redaction.test.mjs` :: `224-M CCE under 229-1: mixed-script IDN, punycode, version-prefixed domains and com1-like labels mask whole; only valid P2 package coordinates stay readable`
  - `tests/fix-215b-email-redaction.test.mjs` :: `229-1 CCE: the synced shared vector fixture carries all 560 entries including the 224-M, 228-M and 229-1 regressions`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-03: open-failure toast hides spaced/apostrophe paths, an email and a PGPASSWORD value in the external reason but keeps the failure reason`
  - `tests/fix228b-stage2-redaction.test.mjs` :: `228-B stage2 CCE: all three redaction exits replace a full PEM private-key block including its short final line with one [REDACTED]`

### REQ-15：独立审查 234-R83 的五项修复与边界加固（`.pps`、ASCII-only 见证、最终母版、拒绝文案回归、策略文档切片）
- 状态：`active`
- 后续母版说明：本条是 `2026-12-24` 审查 234-R83 修复并随 v0.5.5 发布的历史记录，其中 M3 与交付记录所写“最终母版 76101 字节、SHA-256 `70c3f6ab…`”仅为当时时点；R76 终审曾随 v0.5.6 发布（140098 字节、SHA-256 `8d87cd82…`，历史见 REQ-16），现行母版为 R98 权威共享脱敏母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，见 REQ-17）。其余现行行为（`.pps` 默认确认、ASCII-only 见证、拒绝文案透明、策略文档切片等）不变，原文保留。
- 来源：用户 2026-12-24 放行按 `artifacts/self-check-204/fix-229-4/review-r83-diff.md` 一轮集中先红后绿修复全部必修 4 项、修复引入 1 项，并补齐建议 S1/S2/S3；基线 `dev` `59fcda8`，版本保持 `0.5.4` / SDK `0.22.4`，不发版、不改 `main`/tag/版本号、不安装或重载插件，全部证据写仓库外 `artifacts/self-check-204/fix-229-4/cce-r2/`。
- 原始需求：allowlist 只直开真正已知安全类型，旧式二进制/宏风险类型宁可确认；确认见证比较遵守 Windows ASCII 大小写约定，不能因 Unicode 兼容字符折叠把不同 NTFS 文件当作已确认目标或隐藏实际文件；共享脱敏母版必须与当前权威模板逐字节一致且包含最终截断加固；有效回归断言不得被削弱，文档测试必须只锁定现行策略段。
- 验收场景与真实宿主契约：
  1. **M1 `.pps` 回落确认**：`.pps` 是 PowerPoint 97-2003 二进制放映，可含 VBA，既非现代无宏 OOXML 也不在用户批准的八项旧式豁免 `.doc/.xls/.ppt/.dot/.xlt/.pot/.xla/.ppa`。`server/target-policy.ts` 的 `DIRECT_TYPES` 移除 `.pps`、`LEGACY_OFFICE_EXEMPT` 不加入它，`classifyTarget` 对 `.pps/.PPS/.PpS` 及双名字组合均返回 `{decision:"confirm",reason:"not-known-inert"}`，`openLocalPathWithDeps` 未确认零启动；`.ppsx`/`.pptx`/`.docx`/`.xlsx` 仍直开。`OVERVIEW.md` 现行直开清单不得含 `.pps`，确认段明确其旧式二进制性质与默认确认；`REQUIREMENTS.md` REQ-03/REQ-12/非目标同步；`tests/fix228b-cce.test.mjs`、`tests/executable-docs.test.mjs`、`tests/fix229-4-cce.test.mjs` 增断言锁定。
  2. **M2 ASCII-only 目标比较与 Unicode 反例**：`shared/target-display.ts` 仅通过 `/[A-Z]/g` 逐字符映射折叠 ASCII 大写，不对整串调用 Unicode `toLowerCase()`。`sameWindowsTargetPath('C:\\work\\k.exe','C:\\work\\K.exe') === false`、`('...\\å.txt','...\\Å.txt') === false`、`('...\\å.txt','...\\Å.txt') === false`（非 ASCII 不折叠）；ASCII `K/k`、分隔符、尾分隔符、`\\?\`、内部 `.`/`..` 仍等价，越界 `..`、不同目录、尾随点/空格拒绝。`formatTargetLines('C:\\work\\K.exe','C:\\work\\k.exe')` 与 `('C:\\work\\å.txt','C:\\work\\Å.txt')` 必须追加“（实际文件：…）”。真实 NTFS 符号链接 `report-0.exe→k.exe`、`report-1.exe→å.txt` 经用户确认后改指 `K.exe`/`Å.txt`，`openLocalPathWithDeps` 必须报“目标已变化，请重新点击”且零启动，只有重新确认新实际目标才启动字面链接。UNC 服务器/共享名仅折叠 ASCII 大小写，`\\?\UNC\`/`\\?\unc\` 与普通 UNC 等价，不同服务器/共享或 UNC 与盘符路径不等价。
  3. **M3 最终母版同步**：重新执行 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer` 后，`shared/private-text-redaction.ts` 为模板最终版 76101 字节/SHA-256 `70c3f6abe7fc12ebbf4ea32269afcc7ed1c73404fdad4809de2a7cce48f0ba8f`，含 `backOffCutInsidePlaceholder` 整 token 回退；向量保持 `dcb110af…`/560 条。`tests/fix229-1-redaction.test.mjs` 更新硬编码哈希并新增有界截断 `x PGPASSWORD=supersecret tail` 在 `maxLength` 8–15 时整 token 回退为 `x …`、不漏半截键语法且幂等；`OVERVIEW.md`、REQUIREMENTS 的当前哈希/字节数/说明同步为最终版，旧提交记录保留为历史；`sync-gates --check --repos ctrl-click-explorer` 0 violations。
  4. **M4 恢复未确认拒绝透明文案回归**：`tests/fix228b-cce.test.mjs` 的真实 NTFS 8.3 短别名（`.DOC→.docm`、`.EXE→.execonfig`）与真实符号链接 `report.exe→…txt` 未确认调用 `openLocalPathWithDeps` 的拒绝回调显式断言：消息以 `${OPEN_NEEDS_CONFIRM}：\n` 开头、包含 `snap.path` 字面路径、同时包含 `（实际文件：${snap.realPath}）`；普通同名 `setup.exe` 仍只含字面路径、不含“实际文件”。产品实现 `server/open-path.ts` 的 `formatTargetLines(fresh.path,fresh.realPath)` 不得退化为仅字面路径。
  5. **R1 文档测试精准边界**：新增 `tests/target-policy-doc-section.mjs` 唯一提取器，以 `OVERVIEW.md` 当前策略起始行“打开动作由 daemon 侧直接调用”为起点、到“只对真正的链接生效”为止，并断言切片不含 `Unreleased`/需求变更记录。`tests/executable-docs.test.mjs` 与 `tests/fix228b-cce.test.mjs` 的 `CCE-F1 docs` 共用该提取器；后者不再使用“从含‘需要确认’起固定 +60 行”的越界切片。现行策略段必须含 allowlist、`.ppsm`、`.pps` 确认与 Visio/Access，历史 changelog 不能替现行段落背书。
  6. **S1/S2/S3 加固**：`tests/fix228b-cce.test.mjs` 的 `withTempDir` 恢复 `realpathSync.native(mkdtempSync(...))` 防 8.3 临时目录环境假失败；`tests/fix229-4-cce.test.mjs` 的捕获用例补齐真实 named stream（`:r6stream`/`::`）、尾随空格、嵌套目录尾点、单/多及正斜杠尾分隔符清理；等价见证用例补内部 `sub\\..\\`、多层 `..` 绕回、越界 `..` 拒绝、纯比较补 UNC/`\\?\UNC\\`/大小写 `unc`、不同服务器/共享拒绝与尾随点/空格拒绝；fresh 直开用例新增确认类 `.txt` 链接改指非白名单 `.exe` 后为确认、再改指普通 `.txt` 后两名字均白名单，`openLocalPathWithDeps` 无见证直接打开。`OVERVIEW.md` 不再称 OpenDocument/RTF/EPUB 为绝对“宏无关”，明示 `.odt/.ods/.odp` 容器可嵌 Basic 宏，直开依赖默认处理器不自动执行未信任宏的已声明威胁模型假设。真实浏览器新增 R83 用例：`.pps` 由服务端 `confirm` 驱动真实像素确认框、取消零 RPC、接受仅回传 `{path, confirmedTarget}`；字面 `K.exe` 指向 `k.exe` 时确认框同时可见字面路径与“（实际文件：`k.exe`）”。
  7. **验证与交付**：先红测试在旧实现上有 10 条目标断言失败（M1/M2/M3/R1；M4 恢复的断言在当前正确实现上直接通过），修复后定向转绿；末次改动后在最终内容直跑 `npm run typecheck`、`npm run build:check`、`node scripts/check-host-compile.mjs --managed-install`、`npm test`（全量单测、UI 结构、真实浏览器）、`node scripts/check-requirements.mjs`、`node scripts/check-docs.mjs`、`node scripts/check-log-sanitize.mjs`（本仓 `package.json` 无 `check:*` npm alias，直接运行对应门禁脚本）、`node scripts/sync-gates.mjs --check --repos ctrl-click-explorer`，全绿后正常提交并推送 `origin/dev`，回读远端与本地一致且工作树干净。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix229-4-cce.test.mjs` :: `唯一分类函数：.pps 是旧式二进制放映，不在直开或旧式豁免表，一律确认；.ppsx 仍直开`
  - `tests/fix229-4-cce.test.mjs` :: `目标比较：只折叠 ASCII A-Z，K/k 与 Å/å 不等并展示实际文件；分隔符、点段与扩展前缀仍等价`
  - `tests/fix229-4-cce.test.mjs` :: `打开：确认后符号链接改指到仅在 Unicode 折叠下相同的 k/K 或 å/Å 目标仍拒绝零启动`
  - `tests/fix229-4-cce.test.mjs` :: `捕获：文件尾分隔符清理为无装饰字面路径；ADS（含真实 named stream）、尾随点与尾随空格仍被拒绝`
  - `tests/fix229-4-cce.test.mjs` :: `打开：fresh 判定为直开（含原本确认类型换成目录/白名单）直接打开；缺失路径沿用既有错误`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 final CCE: capped redaction drops the whole credential token when the cut lands on raw key syntax before its placeholder`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1: .ppsm, legacy binary .pps and the full macro-enabled Office matrix require confirmation; none are in the direct table`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F1 docs: OVERVIEW and REQUIREMENTS describe macro formats, direct types, The legacy exemption and Visio/Access confirmation`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .DOC short alias of a macro-enabled document: both names shown, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS .EXE short alias of an execonfig file: both names shown, confirmed launch stays literal`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real symlink: report.exe → really-a-benign-notes.txt is shown transparently and still opens literally after consent`
  - `tests/fix228b-cce.test.mjs` :: `CCE-F2 real NTFS: ordinary setup.exe shows only the literal path and still launches the literal fresh path`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy docs: OVERVIEW lists every known-safe direct type and every legacy Office exemption`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy docs: known-safe default, extensionless rule, explicit legacy exemption and macros/Visio/Access confirmation are described in plain Chinese`
  - `tests/executable-docs.test.mjs` :: `REQ-03 policy anchor: every documented direct type and legacy exemption is really direct; unlisted/unknown types confirm`
  - `tests/ui-e2e/verify-ui.mjs` :: `R83 真实浏览器：.pps 确认框像素可见且取消零启动、接受只回传见证；字面 K.exe 指向 k.exe 时同时展示实际文件`
  - `tests/doc-structure.test.mjs` :: `220-A CCE-218B-DOC-01: REQ-07 acceptance item 7 and the 218-B change record live in their authoritative sections`

### REQ-16：R76 终审共享脱敏母版同步与 v0.5.6 历史时点母版现状（已被 R98 / REQ-17 取代；历史原文保留）

- 状态：`active`
- 历史时点说明（2026-12-25 补注）：本条固化的是 v0.5.6 发布时点的 R76 母版现状；该现状已被随后的 R98 权威共享脱敏母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，见 REQ-17）取代。下文“现行/现状/0.5.6”均仅指该历史时点，不再代表仓库现时态。
- 来源：v0.5.6 发布内容与 `dev` 历史提交 `0056cbf`（同步 R76 终审母版 `8d87cd82…`）、`31ee73c`（v0.5.6 发布说明）、`aaa1ca8`（Release v0.5.6），并对照 `OVERVIEW.md` 的 `v0.5.6（2026-12-25）` 条目与仓库当前文件字节实测（`shared/private-text-redaction.ts` 与权威模板 `scripts/templates/private-text-redaction.ts` 逐字节一致，`package.json` 为 `0.5.6`）。
- 原始需求：（v0.5.6 历史时点）当时须使档案中的版本与共享脱敏母版现状同仓库实际字节及已发布 v0.5.6 一致，并将更早 229-1 时点原文保留为历史；该历史档案要求已由本条与 REQ-17 的分层表述延续：REQ-14/REQ-15/本条保留历史原文，当前仓内字节与 R98 现状以 REQ-17 为准。
- 验收场景与真实宿主契约：
  1. **v0.5.6 时点版本与母版（历史记录）**：当时清单 `package.json` 为 `0.5.6`（SDK 精确 `0.22.4`、Paseo 底线 `>=0.22.4`），`shared/private-text-redaction.ts` 为 R76 终审母版 140098 字节、SHA-256 `8d87cd8229261e8ac6f418ca1302c677956d0cc1e108b0af4896ad2806face6a`；当时 `tests/fix229-1-redaction.test.mjs` 的母版哈希锁由 `70c3f6ab…` 更新为 `8d87cd82…`。R98 同步时该哈希锁已进一步更新为 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`（见 REQ-17），未删改或弱化任何隐私断言。
  2. **向量夹具不变（延续至 R98）**：`tests/fixtures/path-redaction-vectors.json` 与模板逐字节一致，保持 `revision:"229-1"`、189542 字节、SHA-256 `dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d`、560 条向量；其中 `baseline.masterSha256`/`vectorCount` 仍记录历史基线 `13a1fb26…`/487 条，不代表现行母版。
  3. **历史时点标注**：REQ-14、REQ-15 所载 229-1 最终母版 `70c3f6ab…`/76101 字节是 2026-12-24 v0.5.5 时点的历史事实，原文保留；本条及 REQ-14/15 中 `8d87cd82…`/140098 字节为 R76 在 v0.5.6 时点的历史事实。现行母版为 R98 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`/190,312 字节，由 REQ-17 及顶栏「最后更新」表述；REQ-10、REQ-11、REQ-13 的后续母版说明与顶栏均指向 REQ-17。本仓版本历史唯一来源为 `OVERVIEW.md`（无 `CHANGELOG.md`，不新建）。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte`
  - `tests/fix-215b-email-redaction.test.mjs` :: `229-1 CCE: the synced shared vector fixture carries all 560 entries including the 224-M, 228-M and 229-1 regressions`
  - `tests/doc-structure.test.mjs` :: `220-A CCE-218B-DOC-01: REQ-07 acceptance item 7 and the 218-B change record live in their authoritative sections`

### REQ-17：派单 240-H / R98 共享脱敏母版同步、真实出口契约适配与 240-F1 身份失败现时态校正

- 状态：`active`
- 来源：派单 240-H / R98（2026-12-25；`dev` 基线 `5997ad7`，保留既有文档提交，目标版本 v0.5.7）。R98 共享脱敏母版经 R90 原子晋升，240-H 将其同步到本仓；同时收口 240-F1 指出的 `OVERVIEW.md:43` 身份确认失败现时态文档债。
- 原始需求：① 同步 R98 权威共享脱敏母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`），向量夹具保持 `revision:"229-1"`、189542 字节、`dcb110af…`、560 条不变；更新母版哈希锁并按 R98 新契约适配真实出口测试，严禁删减或弱化任何隐私零泄露、幂等、限长断言。② 核对 `client/gesture.ts` 真实分支，使 OVERVIEW 对 `desktop-bridge-failed` 与 `daemon-identity-failed` 的设置页、上报与重试行为描述与源码及回归测试完全一致。
- 验收场景与真实宿主契约：
  1. **母版与哈希锁**：`shared/private-text-redaction.ts` 逐字节等于 R98 母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`）；`tests/fix229-1-redaction.test.mjs:16` 旧 R76 哈希锁更新为 R98 完整哈希，向量夹具哈希 `dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d` 与 560 条/基线元数据断言全部保持。
  2. **D144-CE-03 open-failure toast**：`tests/redaction-regression.test.mjs:123` 原样例经真实 `uiHarness` open 出口显示：标题 `无法用系统默认程序打开`、`failed to launch`、`rejected`、`PGPASSWORD=[REDACTED]`、`contact`、`[邮箱已隐藏]`、首段 `[路径已隐藏]` 与主目录 `'~'` 均保留；全部禁用路径/邮箱/凭据片段零出现。R98 将夹在两条空格路径之间的 `custom failure at` 随分号续接跨度吸收，不再要求该夹心短语字面出现并新增反向断言；同一真实出口另加独立非邻近诊断 `custom failure at step 4; rejected` 正控，锁定其字面保留与首尾。
  3. **真实浏览器外部原因脱敏回归**：`tests/ui-e2e/verify-ui.mjs` 的 D146-N 在真实通知条中保留用户目标/映射路径与外部原因正文，其他路径、邮箱与凭据保持脱敏且像素可见，在 R98 母版下继续通过（业务源码零改动）。
  4. **240-F1 `desktop-bridge-failed` 实际行为**：`client/gesture.ts` 的 `runRound`/`onQueryFailed` 将非 `daemon-not-ready` 失败计入 `persistentFailures`：前 `persistentReportRounds-1`（默认前 2）轮仅渲染进程 debug；第 3 轮（`persistentFailures === persistentReportRounds`）输出一条警告并经 `desktop.diagnostic` 按实例上报一次 `desktop-bridge-failed`（服务端非 `daemon-not-ready` 走 `console.warn`）。仅该分支调用 `registerSettingsOnly()` 保留「Linux 路径映射」设置页，不注册监听/本地 UI；随后仍 `scheduleRound` 按默认 5s/15s/30s、重复最后一档（更长注入延迟封顶 60s）后台重试。恢复 `match` 调用 `mount()` 自动接管，因 `settingsOnlyRegistered` 为真不重复注册设置页；恢复 `mismatch` 调用 `revokeSettingsOnly()` 静默撤销仅设置页并从 `stops` 移除，之后终止重试。
  5. **240-F1 `daemon-identity-failed` 实际行为与差异**：当桥应答并已知桌面守护标识、但安装宿主 `getDaemonIdentity()` 持续失败/超时而无法得到可用标识时分类为该原因；它共享同一失败计数、前 2 轮 debug、第 3 轮一条警告与一次 `daemon-identity-failed` 上报（附带已获知桌面标识/主机名/状态及可得安装宿主/应用实例上下文）以及后台继续重试，但 `onQueryFailed` 的该分支不调用 `registerSettingsOnly()`：不保留、不注册任何设置页，不挂载监听或本地 UI。因此恢复 `match` 时由 `mount()` 首次注册监听/本地 UI/设置页；恢复 `mismatch` 时 `revokeSettingsOnly()` 因从未注册而为空操作，最终零注册、零重试、无新警告/诊断。`OVERVIEW.md:43` 的现时态描述必须同时准确反映上述相同点与关键差异。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-03: open-failure toast hides spaced/apostrophe paths, an email and a PGPASSWORD value in the external reason but keeps the failure reason`
  - `tests/ui-e2e/verify-ui.mjs` :: `D146-N: 真实通知条保留目标与映射路径，仅外部原因中的其他路径/邮箱/凭据脱敏且像素可见`
  - `tests/host-scope.test.mjs` :: `a persistent desktop-bridge-failed keeps settings, reports once with where-context, and still mounts on recovery`
  - `tests/host-scope.test.mjs` :: `a persistent daemon-identity-failed warns and reports with desktop context, without settings or listener`
  - `tests/identity-lifecycle.test.mjs` :: `CCE-02: a recovered remote mismatch revokes the settings-only registration made during a persistent bridge outage`
  - `tests/doc-structure.test.mjs` :: `220-A CCE-218B-DOC-01: REQ-07 acceptance item 7 and the 218-B change record live in their authoritative sections`

### REQ-18：R139 / 242 轮全量深审五项根治（直链失败提示、服务端探测有界隔离、verify:ui 边界与窄屏触控、Node 下限、LF 与哈希稳健性）

- 状态：`active`
- 来源：242 轮全量深审 R139 派单（2026-12-26；家-pc，`dsh-managed/["tokenplan","deepseek-v4.1-flash-1214"]` / high；功能分支 `feat/r139-242-audit-fixes`，基线 `main`/`dev`/`v0.5.7` 均为 `36dce5a093910a3806adf57f39f69219746f5e8c`；0 必修 / 1 建议 / 1 高价值优化 / 1 可选 / 2 兼容精简）。仅提交并推送功能分支；禁用修改 `main`/`dev`/tag、`package.json.version`、`package-lock.json`、`paseo-plugin.json`、`shared/private-text-redaction.ts`、`tests/fixtures/path-redaction-vectors.json`；不安装、不更新、不重载线上插件，不重启 Paseo；任何报告/日志/临时文件不入 Git。
- 原始需求：在家-pc 上一次性从架构根因根治 R139 检出五项并完成先红后绿：C1 直链 open 失败 toast 必须稳定保留用户点击的字面 `targetPath`，只脱敏外部 `reason`，敏感凭据/邮箱/其他路径零泄漏且总长与布局有界；C2 服务端 `stat`/`realpath` 必须有界并发、同路径在途去重、硬超时快失败且不占死 daemon 的 libuv 线程池，其他本地盘路径仍可响应；C3 必须诚实说明 `verify:ui` 的宿主 DOM 为本地替身而非真实 Paseo 安装，并新增窄屏/触控真实浏览器烟测；C4 在 `package.json` 仅声明 `engines.node >=22.15.0`（不改 `version`、依赖或 lock）并同步发布文档；C5 新增 `.gitattributes` 固定 LF 且脱敏母版/向量哈希按 LF 归一，消除 Windows `core.autocrlf=true` 误红；同步权威需求/概述并留全套门禁、真实浏览器、红绿基线与推送回读证据。
- 验收场景与真实宿主契约：
  1. **C1 直链失败提示（建议交互）**：`client/gesture.ts` 的 `buildOpenFailureNotice` 将提示拆为四段：固定标题 `无法用系统默认程序打开\n`；独立的字面 `targetPath` 行（前缀 `目标路径：`，显式预算 260 字符，仅做保头尾的展示性限长 `…[truncated]`，绝不送入 `sanitizeUiError`/共享脱敏）；仅对外部 `reason` 调用 `sanitizeUiError(reason, remainingBudget)`（先脱敏后截断）；映射链接的 `origin`（Linux 路径、映射 Windows 路径、调整指引）保留在外部原因之后。直链 `linuxPath === null` 也必须有目标路径行，含 `O'Brien`、空格、`@` 的本地路径原样完整显示；映射链接的 `origin` 上限 560 字符，极端映射/直链路径保头尾，外部原因仍有独立剩余预算，最终严格 ≤1000。真实 `showError` 混合场景：目标 `C:\Users\O'Brien\Private Docs\release@v2 年度报告.pdf` 完整可见；外部 reason 中 `C:\Program Files (x86)\Vendor Secret\bin\runner.exe`、`leaked.r139@example.invalid`、`PGPASSWORD=syntheticR139PASS789`、Bearer 令牌均被共享母版脱敏/不回显，`启动失败`/`[路径已隐藏]`/`[邮箱已隐藏]`/`PGPASSWORD=[REDACTED]`/尾部原因保留；超长路径+冗长 external reason 各自有界、保头尾与截断标记；映射失败保留完整 `origin` 且同样脱敏。既有 D144-CE-03/D146-CE-01/CCE-F3 与真实浏览器 D146-N/CCE-F3 在新增目标行后继续通过。
  2. **C2 探测有界、去重与隔离（高价值优化）**：新增 `server/fs-probe.ts`，生产单例 `getDefaultFsProbe()` 提供 `stat(path)` 与 `realpath(path)`：默认并发上限 `DEFAULT_FS_PROBE_CONCURRENCY=4`、硬截止 `DEFAULT_FS_PROBE_TIMEOUT_MS=2000`、空闲回收 `DEFAULT_FS_PROBE_IDLE_MS=5000`；每次操作从入队起计时，超时抛 `FsProbeTimeoutError`（`code:"FS_PROBE_TIMEOUT"`，消息含操作名/毫秒数/超时）；singleflight 按 `operation + 规范化 path` 去重，只共享在途 Promise，结算后后续点击重新探测；超时立即从在途表移除、释放并发槽并继续调度队列。生产探测在独立子进程 helper（`process.execPath` + `electron` 时 `ELECTRON_RUN_AS_NODE=1`，固定内联脚本仅执行 `stat`/`fs.realpath.native`）中运行，每 helper 同时仅一请求；超时/子进程错误/退出时 `TerminateProcess`/SIGKILL 终结挂起 helper，下一次请求启动新 helper；空闲 helper unref + 定时回收，父进程 exit 全部清理，因此断网 SMB/挂起映射盘既不占用 daemon 主线程池也不留下永久孤儿。`server/local-path.ts` 的 `captureTarget` 单次 stat + 文件可选 realpath 语义不变，但默认走该池；stat 超时直接传播受控错误，realpath 超时也传播而非静默降级为 `realPath:null`；非超时的 realpath EACCES 等仍降级 null 并 `confirm/canonical-unresolved`。`server/open-path.ts` 的 `openLocalPathWithDeps` 透传同一有界探测，超时零 `launch`。注入式 `CaptureDeps.stat/realpathNative/probe/timeoutMs/maxConcurrency` 仅测试用；同 deps 对象共享调度器以验证并发/去重/超时。
  3. **C3 `verify:ui` 诚实边界与窄屏/触控烟测（可选测试）**：`tests/ui-e2e/verify-ui.mjs` 顶部与成功摘要明确：真实的是生产客户端入口/手势/提示桥经 esbuild 打包后在真实无头 Chromium/Edge 中渲染、真实像素布局与可信鼠标/触摸事件；Paseo 宿主 DOM（`PageLayout`/`SettingsCard`/toast/dialog 壳）、`@getpaseo/plugin` SDK 导出、`window.paseoDesktop` 桥、RPC 与 daemon 均为 `tests/ui-e2e/host-dom.tsx` + `fixture.tsx` 本地替身，没有真实 Paseo Electron/daemon、插件安装重载、真实宿主 CSS/slot 或真实 `explorer.exe`/`rundll32` 启动；coarse pointer 是浏览器仿真而非物理触屏。新增独立 390×844、`isMobile/hasTouch`、`(pointer: coarse)`、`maxTouchPoints>0` 上下文，先在真实通知条替身上验证可信触摸 `tap()` 触发一次 `openLocalPath` 且宿主处理器零收到；再断言标题+`目标路径：`字面本地路径完整可见、外部路径/邮箱/凭据脱敏、文本 ≤1000，通知条真实像素位于 390px 视口内、无横向裁剪/溢出（`getBoundingClientRect` + `scrollWidth<=clientWidth+1`）。`tests/ui-e2e/host-dom.tsx` 通知条替身仅按窄屏可达调整盒模型/换行；REQUIREMENTS 本条与 OVERVIEW 现时态如实声明边界，不把本地替身门禁冒充真实 Paseo 宿主覆盖。
  4. **C4 Node 版本声明与发布同步（兼容精简）**：`package.json` 仅新增 `"engines": { "node": ">=22.15.0" }`；`version` 保持 `0.5.7`，`devDependencies` 与 `package-lock.json` 零改动；`paseo-plugin.json` 零改动。`RELEASING.md` 明确开发/构建/门禁需 Node.js `>=22.15.0`（以 `engines.node` 为准，`module.registerHooks` 与 `--experimental-strip-types`，本机 v24.18.0 实测），发布前先核对 `node --version`。`check-docs` 唯一版本历史仍为 OVERVIEW，版本仍满足 v0.5.7。
  5. **C5 固定 LF 与哈希稳健性（兼容精简）**：仓库根新增 `.gitattributes`：`* text=auto eol=lf`（注释说明 text=auto 不触碰 Git 识别的二进制）；`tests/fix229-1-redaction.test.mjs` 的哈希函数改为将读取内容按 `\r\n? → \n` 归一后以 UTF-8 计算 SHA-256，共享母版锁 `28e5cc78…` 与向量夹具锁 `dcb110af…` 的期望值不变，既保留内容篡改检测又消除 Windows `core.autocrlf=true` checkout 的 CRLF 误红。新增 C5 回归同时验证 `.gitattributes` 规则、实际字节/模拟 CRLF 的母版与向量均归一到期望 LF 哈希。
  6. **先红后绿证据**：未改生产代码的基线 `36dce5a` 上先新增 C1/C2/C4/C5 回归与 C3 窄屏烟测，目标定向 `node --test` 实测 17 tests / 3 pass / 14 fail（13 条新回归全红 + 既有 fix229-1 CRLF 哈希锁红；C2 含挂起 stat 超时、singleflight、并发上限、饱和饥饿恢复、挂起 realpath 超时、open 零启动与 helper 终止），基线 `verify:ui` 既有 19 项全过、第 20 项 C3 窄屏烟测因旧提示缺 `目标路径：` 失败；完整红日志 `artifacts/work-242-cce-r139/logs/red-baseline.log`（不入 Git）。修复后同组 17/17 绿，真实无头浏览器 `verify:ui` 21/21 绿。另：该主机 `TEMP` 为 8.3 短路径（`ADMINI~1`），基线 `fix229-4-cce` 已有 2 条临时目录字面/realpath 比较假失败（detached baseline worktree 23/25），按既有 S1 做法仅把其 `withTempDir` 规范化 `realpathSync.native(mkdtempSync(...))`，不涉及生产行为；`redaction-regression` D144-CE-03 仅因 C1 新增的合法目标行更新为断言目标原样可见、外部 `C:\Program Files`/`C:\Users\` 等仍零泄漏，未放宽任何外部隐私断言。
  7. **全套门禁与交付**：最终内容依次运行 `npm run typecheck`、`npm run build:check`（真实宿主编译 `check-host-compile` + `check-ui-contract`）、`npm test`（Node 单测含新增回归、`test:ui-structure`、真实无头浏览器 `verify:ui`）、`scripts/` 下全部 `check-*.mjs`（`check-docs`、`check-host-compile`、`check-log-sanitize`、`check-requirements`）并留存仓库外日志；`git status --porcelain` 干净后仅推送 `feat/r139-242-audit-fixes`，以 `git ls-remote` 回读功能分支 SHA 与本地 HEAD 一致并确认 `main`/`dev`/tag 未动；详版报告写 `artifacts/work-242-cce-r139/report-242-CCE-r139.md`（不入 Git）。
- 验证级别：`auto`
- 自动化验证：
  - `tests/fix242-r139-c1-open-failure.test.mjs` :: `R139 C1: direct open failure keeps the user's literal target path while redacting credentials and external paths in the reason`
  - `tests/fix242-r139-c1-open-failure.test.mjs` :: `R139 C1: extreme direct target and verbose credentialed reason are each bounded inside 1000 chars without losing path head/tail or redaction`
  - `tests/fix242-r139-c1-open-failure.test.mjs` :: `R139 C1: mapped failure keeps title, literal target, sanitized reason and complete mapping origin in the bounded notice`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: hanging stat fails fast with a controlled timeout error instead of waiting forever`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: concurrent captureTarget calls for the same normalized path share one in-flight stat (singleflight)`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: stat concurrency never exceeds the configured bound under a burst of unique paths`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: saturated hanging stat calls time out, free their slots, and do not starve a healthy local path`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: a hanging realpath times out with a controlled error instead of silently degrading to null`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: ordinary non-timeout realpath failures still fail closed to confirmation`
  - `tests/fix242-r139-c2-fs-bounds.test.mjs` :: `R139 C2: openLocalPathWithDeps propagates the stat timeout and never launches`
  - `tests/fix242-r139-c2-fs-probe.test.mjs` :: `R139 C2 fs-probe: a hung helper process is terminated at timeout and the next request gets a fresh worker`
  - `tests/ui-e2e/verify-ui.mjs` :: `R139 C3 窄屏触控边界：390px coarse pointer 下触摸点按打开，失败通知条保留字面目标并限制在视口内`
  - `tests/fix242-r139-c4-engines.test.mjs` :: `R139 C4: package.json declares Node >=22.15.0, keeps version 0.5.7 and RELEASING documents the prerequisite`
  - `tests/fix242-r139-c5-lf.test.mjs` :: `R139 C5: .gitattributes fixes text files to LF and redaction hashes are stable across CRLF checkouts`
  - `tests/fix229-1-redaction.test.mjs` :: `229-1 CCE: synced private-text master and vector fixture match the 229-1 templates byte-for-byte`
  - `tests/redaction-regression.test.mjs` :: `D144-CE-03: open-failure toast hides spaced/apostrophe paths, an email and a PGPASSWORD value in the external reason but keeps the failure reason`

## 非目标与显式取舍

- 仅 Windows 桌面本机守护接管；浏览器/手机端/非 Windows 不启用（OVERVIEW 明示）。
- 旧式二进制 Office 仅八项（`.doc` `.xls` `.ppt` `.dot` `.xlt` `.pot` `.xla` `.ppa`）保留显式豁免：字面名与规范名都属于豁免集时直接打开，宏风险交由 Office 信任中心；它们是用户既有决定下的显式豁免，不是“已知安全类型”。旧式二进制 PowerPoint 97-2003 放映 `.pps` 不在批准豁免集，也不属于现代无宏 OOXML，一律先确认；`.ppsx` 仍是直开。
- Visio 宏绘图（`.vsdm` `.vssm` `.vstm`）、Access（`.accdb` `.accde`）与旧式二进制 `.pps` 不在直开表，一律先确认；启用宏的 Office 文档（含 `.ppsm`）同样默认确认。
- 目标见证比较只折叠 ASCII `A-Z` 大小写；不将 Kelvin `K`/ASCII `k`、Angstrom `Å`/`å` 等不同 Unicode NTFS 名称视为同一目标，也不以 Unicode 兼容字符隐藏实际文件。OpenDocument `.odt/.ods/.odp` 并非绝对“宏无关”，其直开依赖默认办公处理器不自动执行不可信宏的安全策略假设。
- `confirmedTarget` 是确认框所见实际目标的防误点见证，不是服务端鉴权边界；服务端只做防误点复核，直接 RPC 调用方可自行解析并填写。
- 确认之后同一路径的文件内容被替换或原地改写不拦截；直开文件不比较大小、修改时间、inode 或内容，正在写入的日志、源码等正常打开。`explorer.exe <path>` 最终解析的短暂窗口与客户端超时后服务端可能完成一次启动属已接受边界。
- 用户已于 2026-12-24 决定直开策略为 allowlist：已知安全类型直接打开，其余一律先确认。该决定已生效并由 `ACTIVE_DIRECT_STRATEGY` 实现；策略集中在单一分类函数中，便于维护与审计，不改变解析、确认目标、协议或客户端。
- 私有文本脱敏现行采用经 R90 原子晋升的 R98 权威共享脱敏母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`，见 REQ-17）的隐私默认（沿承 229-1；v0.5.6 时点 R76 `8d87cd82…`/140098 字节为历史）：邮箱/`@` 遮蔽恒开，`redactEmails:false` 不再关闭；闭集 `@` 整段遮蔽优先于旧的“资源名、预发布版本或紧邻中文保持字面”取舍，合法 P2 包坐标是唯一按语法保留的例外。
- R139 / C1 的直链目标路径是用户刚点击、同屏链接已可见的本机功能上下文，按 D146-N 原意原样保留并在 260 字符内保头尾；只对外部 `reason` 脱敏。不会把整条最终 toast 再次送入脱敏器，也不把目标行当作敏感日志输出（无桥 `console.warn` 兜底仍整行脱敏）。
- R139 / C2 不承诺取消 Windows 内核里已阻塞的 SMB syscall 本身，而是把它隔离在独立 helper 进程并在硬截止时终止该进程，确保 daemon 主进程的 libuv 线程池/事件循环不被占死；也不对真实企业 SMB 断网环境做自动化保证，确定性压力测试用挂起 `stat`/`realpath` 注入验证调度语义，另用真实挂起 helper 子进程验证超时强杀与后续新 helper 正常服务。默认上限/超时（4/2000ms）为设计常量，本轮未修改线上插件或 Paseo 配置。
- R139 / C3 的 `verify:ui` 是“真实无头浏览器 + 生产客户端代码 + 本地宿主 DOM/SDK/桥/RPC 替身”的门禁：它不证明真实 Paseo Electron 宿主的最终 CSS/槽位、真实桌面桥或 explorer.exe 启动，也不能用 390px/coarse pointer 仿真替代物理触屏真机；这些仍属安装后的真实宿主验收边界。本次不安装、不重载、不重启线上 Paseo。
- R139 / C4 只声明仓库开发/门禁的 Node 下限 `>=22.15.0`，不升插件版本、不改 SDK/Paseo 运行底线、不改依赖或 lock；R139 / C5 只新增行尾属性与测试哈希归一，不修改 `shared/private-text-redaction.ts` 或 `tests/fixtures/path-redaction-vectors.json` 一个字节。

## 需求变更记录

- `2026-12-26`（R139 / 242 轮全量深审五项根治，功能分支 `feat/r139-242-audit-fixes`，基线 `36dce5a093910a3806adf57f39f69219746f5e8c` / v0.5.7，仅推功能分支不发版；不改 `version`/lock/`paseo-plugin.json`/共享母版/向量，不安装或重载线上插件、不重启 Paseo，报告与日志均在仓库外 `artifacts/work-242-cce-r139/`）：**C1（建议交互）** `client/gesture.ts` `buildOpenFailureNotice` 改为固定标题 + 独立字面目标行（`目标路径：`，260 字符保头尾预算，仅展示性限长、绝不经外部脱敏器）+ 仅脱敏外部 `reason`（剩余预算内先脱敏后截断）+ 映射 `origin`（上限 560 字符），直链/映射/极端路径总长 ≤1000；真实/混合用例验证 `O'Brien`/空格/`@` 目标原样保留，外部 `Program Files` 路径、邮箱、`PGPASSWORD`、Bearer 令牌零泄漏。**C2（高价值优化）** 新增 `server/fs-probe.ts`（默认并发 4、硬超时 2000ms、空闲回收 5000ms、operation+normalized-path singleflight、`FS_PROBE_TIMEOUT` 受控错误；生产以独立可终止子进程 helper 运行 `stat`/`fs.realpath.native`，超时即杀 helper 并换新，空闲 unref/reap、父 exit 清理），`server/local-path.ts`/`server/open-path.ts` 接入，realpath 超时不再静默降级 null，非超时失败仍降级确认，open 超时零 launch。**C3（可选测试）** `tests/ui-e2e/verify-ui.mjs` 头部/摘要诚实声明真实浏览器+本地宿主 DOM/SDK/桥/RPC 替身边界，新增 390×844/isMobile/hasTouch/coarse pointer 可信触摸烟测（打开一次、失败通知条含字面目标/脱敏外部原因/≤1000/像素在视口内且无横向裁剪）；`host-dom.tsx` toast 替身仅补窄屏盒模型/换行；`REQUIREMENTS.md` REQ-18 与非目标同步边界，OVERVIEW 同步现时态与未发布记录。**C4（兼容精简）** `package.json` 仅加 `engines.node: ">=22.15.0"`，`RELEASING.md` 同步 `module.registerHooks`/`--experimental-strip-types` 下限与本机 v24.18.0 实测。**C5（兼容精简）** 新增 `.gitattributes` `* text=auto eol=lf`；`tests/fix229-1-redaction.test.mjs` 母版/向量哈希改按 LF 归一，期望值不变。先红后绿：生产代码未改的基线定向 17 tests / 3 pass / 14 fail（新增 C1 3、C2 8、C4 1、C5 1 共 13 条全红，既有 fix229-1 在 core.autocrlf=true 下 CRLF 哈希锁红），基线 `verify:ui` 既有 19 项通过、C3 第 20 项因缺目标行失败；修复后同组 17/17、verify:ui 21/21。另修复该主机基线既有环境假红：`fix229-4-cce` `withTempDir` 规范化 `realpathSync.native(mkdtempSync(...))`（基线 detached worktree 23/25 已复现 2 条 ADMINI~1 短路径比较失败），`D144-CE-03` 仅适配 C1 目标行可见并保持外部路径/邮箱/凭据零泄漏。新增 `tests/fix242-r139-c1-open-failure.test.mjs`、`tests/fix242-r139-c2-fs-bounds.test.mjs`、`tests/fix242-r139-c2-fs-probe.test.mjs`、`tests/fix242-r139-c4-engines.test.mjs`、`tests/fix242-r139-c5-lf.test.mjs`；红日志 `artifacts/work-242-cce-r139/logs/red-baseline.log`，详版报告 `artifacts/work-242-cce-r139/report-242-CCE-r139.md`（均不入 Git）。
- `2026-12-25`（派单 240-H / R98 共享脱敏母版同步与 240-F1 文档债收口，基线 `5997ad7` / v0.5.6，目标版本 v0.5.7，开发提交后由零绕过 `release.mjs 0.5.7` 发版）：`shared/private-text-redaction.ts` 同步为 R98 权威共享脱敏母版（190,312 字节、SHA-256 `28e5cc78f501d966bc3b5d29b51a0e6f54c498c1de214569d187a5075fa91c0f`），向量夹具 `tests/fixtures/path-redaction-vectors.json` 保持189542字节/`dcb110af…`/560条。先红基线：`tests/fix229-1-redaction.test.mjs:16` 旧 R76 哈希锁失败（实际 R98 哈希）；`tests/redaction-regression.test.mjs:123` D144-CE-03 仅因旧断言要求被分号跨度吸收的 `custom failure at` 字面保留而失败，实际输出已为 `failed to launch [路径已隐藏] '~'; contact [邮箱已隐藏]; PGPASSWORD=[REDACTED] rejected`。适配：哈希锁更新为 R98 完整哈希；D144-CE-03 保留全部隐私/邮箱/凭据零泄露、标题、`failed to launch`、`rejected`、`PGPASSWORD=[REDACTED]`、`contact`、`[邮箱已隐藏]` 与首尾断言，新增 `[路径已隐藏]`/`'~'` 占位正向断言及夹心短语不字面出现断言，并用同一真实出口另加独立非邻近诊断正控，无任何断言删减或放宽。240-F1：逐行核对 `client/gesture.ts` 的 `confirmLocalIdentity`/`runRound`/`onQueryFailed`/`mount`/`registerSettingsOnly`/`revokeSettingsOnly` 与 `index.server.ts` 日志级别，修正 `OVERVIEW.md:43`：两类持久失败同有3轮阈值、一次警告/诊断与持续后台重试；仅 `desktop-bridge-failed` 保留仅设置页并在恢复 match/mismatch 时分别去重接管/静默撤销；`daemon-identity-failed` 零设置页、零监听/本地UI，恢复 match 才首次注册。业务源码零改动，REQ-16 及以前相关表述标注历史时点，现行口径见 REQ-17。
- `2026-12-24`（审查 234-R83 修复，基线 `dev` `59fcda8` / 版本保持 `0.5.4`、SDK `0.22.4`，普通提交推送 `origin/dev`；不发版、不改 `main`/tag、不安装或重载插件）：按独立审查报告一轮先红后绿修复 **必修 4 项 + 修复引入 1 项**并补齐建议。① **`.pps` 移出直开表**：`server/target-policy.ts` 不再把旧式二进制 PowerPoint 97-2003 放映 `.pps` 列为 `known-inert`，不加入八项旧式豁免；大小写与字面/规范双名一律 `confirm/not-known-inert`，`.ppsx` 仍直开；OVERVIEW/REQUIREMENTS/`fix228b`/`executable-docs`/`fix229-4` 同步并新增断言。② **ASCII-only 目标比较**：`shared/target-display.ts` 改为 `/[A-Z]/g` 逐字符折叠，撤销整串 Unicode `toLowerCase()`；`K/k`、`Å/å`、`Å/å` 不再混同，字面/真实仅差兼容字符时强制显示实际文件，真实 NTFS 符号链接确认后从 `k.exe` 改指 `K.exe` 或从 `å.txt` 改指 `Å.txt` 均按目标已变化拒绝零启动；`\\?\unc\` 前缀按 ASCII 大小写不敏感与普通 UNC 归一。③ **最终脱敏母版**：按当前模板重新精准同步 `shared/private-text-redaction.ts` 至 76101 字节、SHA-256 `70c3f6abe7fc12ebbf4ea32269afcc7ed1c73404fdad4809de2a7cce48f0ba8f`（`backOffCutInsidePlaceholder` 在截断落在占位符前原始键语法/前缀时也整 token 回退）；向量保持 `dcb110af…`/189542 字节/560 条；`fix229-1-redaction` 更新哈希并新增 `maxLength` 8–15 下 `x PGPASSWORD=supersecret tail` → `x …` 不漏半截语法的回归；文档当前哈希与说明同步，历史旧哈希记录保留。④ **恢复有效拒绝文案回归**：`fix228b` 真实 NTFS 短别名/符号链接未确认服务端拒绝重新显式断言共享前缀、字面 `snap.path` 与“（实际文件：${snap.realPath}）”，普通 `.exe` 仍仅字面。⑤ **修正文档测试越界**：新增 `tests/target-policy-doc-section.mjs` 共用边界提取器，`executable-docs` 与 `fix228b CCE-F1 docs` 只锁现行策略段并显式排除 `Unreleased`/变更记录，不再固定 +60 行。建议加固：`fix228b` 临时目录恢复 `realpathSync.native`；`fix229-4` 新增 named stream/尾随空格/多尾分隔符清理断言、`..` 穿越/越界、UNC/`\\?\UNC\\`/小写 `unc`/不同服务器共享/尾随点空格比较矩阵、确认类 `.txt→.exe` 改指 `.txt` 后 fresh 直开无需见证；OVERVIEW 避免称 OpenDocument 绝对“宏无关”并记录默认处理器不自动执行未信任宏的威胁模型假设。同步 REQ-03/REQ-07/REQ-12/REQ-14/新增 REQ-15/非目标/绑定；证据（含红测 10 失败、绿测与最终全套门禁）存仓库外 `artifacts/self-check-204/fix-229-4/cce-r2/`。

- `2026-12-24`（同步 229-1 共享脱敏母版，基线 `dev` `3242812` / 版本保持 `0.5.4`、SDK `0.22.4`，与可执行文件确认重设计随同一次普通提交推送 `origin/dev`；不发版、不改 main/tag、不安装或重载插件）：在 `paseo-plugins-repos` 仅执行 `node scripts/sync-gates.mjs --apply --repos ctrl-click-explorer`，将 `shared/private-text-redaction.ts` 精准同步为模板 SHA-256 `9d6bbbd5908d114576a0000bad11bc152cc5340b36534bab1ad11eb31aa84fd12`（76039 字节），将 `tests/fixtures/path-redaction-vectors.json` 同步为模板 SHA-256 `dcb110af748cc42c63794c2e4fc6e9cf71c2c0580aa26a21a2a2e4971685524d`（189542 字节）：`revision:"229-1"`、560 条（原 487 + 新 `d229-*` 73 条；32 条过时占位符反断言保存在 `supersededMustNotContain` 并翻转遮蔽期望），全部旧隐私 `mustNotContain` 保留。新母版隐私默认：任何两侧有非分隔内容的 `@` 片段按固定闭集整段遮为 `[邮箱已隐藏]`，`redactEmails:false` 仅兼容被忽略、邮箱遮蔽恒开；回调占位符不执行；仅合法 P2 包坐标保留字面。`tests/fix-215b-email-redaction.test.mjs` 按新母版更新失效的字面可读/标点保留期望——句点/连字符/星号/斜杠/紧邻中文不再部分外露，`icon@2x.webp`、`clip@2x.mov`、真实域形状的伪结尾与预发布样式整段遮蔽，合法 `left-pad@1.3.0-rc`/`pkg@1.2.3-rc`/`tool@v2.0.0-alpha.rc2` 保持可读；原 `assertNoEmailFragment` 令牌与 0–300 前缀扫描、全部隐私片段反断言零删减，旧计数/224-M 测试名同步更新，新增 `tests/fix229-1-redaction.test.mjs` 3 条锁定母版/向量哈希、恒开邮箱遮蔽、P2 边界。`REQUIREMENTS.md` 增 REQ-14、更新最后更新与 REQ-10/REQ-11/REQ-13 后续说明、绑定、非目标及本记录；`OVERVIEW.md` 更新 Unreleased。最终内容全套门禁与直跑 `npm test` 日志存 `artifacts/self-check-204/fix-229-4/cce/`（不入 Git）。

- `2026-12-24`（可执行文件确认重设计，基线 `dev` `3242812` / 版本保持 `0.5.4`、SDK `0.22.4`，随本次普通提交推送 `origin/dev`；不发版、不改 main/tag、不重载插件；229-1 脱敏母版与向量同步见上条）：**用户于 2026-12-24 确认直开策略采用 allowlist（已知安全类型直接打开，其余一律先确认）；服务端唯一解析、单一分类函数、无状态确认所见目标**。删除 `shared/executable.ts` 的危险扩展名清单与客户端镜像；新增 `server/target-policy.ts`（`classifyTarget` 与当前生效的 `ACTIVE_DIRECT_STRATEGY`：实现用户确认的 allowlist；常见开发与工程文件、PDF/HTML/SVG、`.mjs`/`.cjs`、双名字均无扩展名文件直开；`.sh`、启用宏 Office、Visio 宏绘图、Access 一律确认；旧式 Office 显式豁免保留）与 `shared/target-display.ts`（Windows 路径比较、统一确认文案、固定拒绝消息）。`server/local-path.ts` 改为单次 `stat` + 文件可选一次 `realpath.native` 的 `captureTarget`，输出 `path/directory/kind/realPath/decision/reason`，删 `executable` 与 `inspectLocalPath`；`server/open-path.ts` 每次重新解析并分类：直开仅需 `path` 直接启动、不比较大小或修改时间，确认目标必须提供与 fresh 实际目标 Windows 等价的 `confirmedTarget` 才启动字面 `path`，缺目标要求确认、不等价提示目标已变化零启动，旧客户端仅 `confirmed:true` 提示刷新界面而直开类型不受影响；`client/gesture.ts` 只读服务端 `decision/reason/realPath`，确认框文案统一为“将用系统默认程序打开此文件”加目标路径、规范名不同时的实际文件与末行“该类型可能会执行代码”，取消零打开 RPC。新增 `tests/fix229-4-cce.test.mjs` 22 条（旧代码红基线 21 失败/1 通过→实现后全绿），迁移 `gesture/open/filesystem/ads-stream/fix224b-cce/fix228b-cce/executable-docs` 与真实浏览器替身及断言，保留 228-B 的宏格式、路径透明、有界提示、尾分隔符保守确认与目录不误确认回归。同步 OVERVIEW、REQ-03、REQ-12、非目标与本变更记录；证据见 `artifacts/self-check-204/fix-229-4/cce/`（不入 Git）。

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
