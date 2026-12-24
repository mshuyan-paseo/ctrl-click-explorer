# 同步到另一台 Windows 主机

当前安装位置（用户目录，不是 Paseo 程序目录）：

- 插件目录：`%USERPROFILE%\.paseo\plugins\ctrl-click-explorer`
- 注册位置：`%USERPROFILE%\.paseo\config.json` 的 `plugins.ctrl-click-explorer`

## 同步步骤

1. 把 `ctrl-click-explorer` 整个目录（含 `node_modules`，约 56MB，压缩包约 9MB）复制到目标主机的 `%USERPROFILE%\.paseo\plugins\` 下。
2. 在目标主机注册，二选一：
   - 用 Paseo 自带 CLI：
     `"<Paseo 安装目录>\resources\bin\paseo.cmd" plugin install "%USERPROFILE%\.paseo\plugins\ctrl-click-explorer"`
   - 或手动编辑 `%USERPROFILE%\.paseo\config.json`，在 `plugins` 里加入：
     ```json
     "ctrl-click-explorer": {
       "source": "directory",
       "path": "C:\\Users\\<用户名>\\.paseo\\plugins\\ctrl-click-explorer",
       "enabled": true
     }
     ```
3. 重载插件：`paseo.cmd plugin reload ctrl-click-explorer`；然后在 Paseo 窗口里按一次 `Ctrl+R`，让渲染进程重新拉取客户端代码。
4. 验收：聊天里的本地文件链接 → 系统默认程序打开；目录链接 → 资源管理器；没有关联程序的文件 → 弹出"选择打开方式"；`Ctrl+点击` → 在资源管理器中定位。

## 前提与限制

- 仅 Windows，Paseo `>=0.22.4`（见 `paseo-plugin.json`；SDK 对齐 `0.22.4`）。
- 打开动作在 daemon 所在机器执行，适用于"桌面客户端与 daemon 同机"的用法。
- 浏览器端和手机端不生效（没有 desktop bridge）。
- 依赖已随包携带，目标主机无需联网，也无需 `npm install`。
- 目标主机上的默认程序由该机的 `HKCU\...\FileExts\<扩展名>\UserChoice` 决定；文件走 `explorer.exe` 以尊重该设置，目录走更快的 `rundll32 url.dll,FileProtocolHandler`。
