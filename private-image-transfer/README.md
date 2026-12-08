# 私人传图 / Private image transfer

- 从 DSH Web 左侧打开 **私人传图**。粘贴、拖入或选择图片，可在输入框内预览、移除或添加说明。按 `Enter` 发送，`Shift+Enter` 换行。不会调用 AI，也不改普通聊天。
- 默认只保存浏览器加密后的图片和元数据；可在对话里下载原图。用配对码在另一台设备登录**同一 DSH 账号**并打开同一对话。不要分享配对码。浏览器按站点挂载路径保存配对；从旧版升级后，非根路径账号可能需要重新输入旧配对码。升级不删除服务器上的历史图片。
- 可单张删除，或输入 `/new` 后确认清空当前对话。保留配对、待发送图片和已下载的副本。每批最多 8 张，每张最多 8 MiB，支持 JPG、PNG、WebP、GIF 和 AVIF。

## 可选：保存到宿主机目录

默认关闭。管理员可仅在需要的 profile 中按 `local-private-image-transfer` 的插件 ID 配置 `desktop.directory`、`desktop.uid` 和 `desktop.gid`。请使用该账号专用的绝对路径和非 root UID/GID，不要把多个账号指向同一个目录。需要支持匿名临时文件的 Linux 文件系统和 Python 3。

开启后，按钮会提示「发送并保存到配置的桌面」。这会额外经 HTTPS 把未加密原图送到宿主机，副本按宿主目录权限保护，文件本身允许本机用户读写。请勿选择不受信任的共享目录。删除、移出或改名由插件保存的文件，可能同步删除对应的对话记录；对话内删除不会反向删除桌面文件。

Open **Private image transfer** in the sidebar. Images are encrypted in the browser by default. Host-folder delivery is an explicit, per-profile administrator setting; without it the browser does not send plaintext originals to the Host.
