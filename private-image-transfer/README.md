# 私人传图 / Private image transfer

1. 在 DSH Web 左栏打开 **私人传图**，创建私人对话，选择、拖入或粘贴图片。这里不会调用 AI，也不会写到普通聊天。每次最多 8 张、每张最多 8 MiB，共最多 100 张或约 64 MiB。
2. 如果要跨设备，在原设备点 **配对其他设备**，复制配对码；在另一台登录同一 DSH 的设备用该码打开对话。配对码可读和删除整个私人对话，不要发在聊天中，也不要在清除浏览器数据前弄丢它。
3. 在需要接收图片的电脑上用支持目录授权的 Chrome 或 Edge 点 **选择桌面文件夹…**，选择一个专用文件夹。插件会把对话里尚未同步的图片保存到授权目录。它不会扫描其他目录，也不会删除本地文件。
4. 删除、改名或移出插件保存的图片，会从私人传图对话删除该张图，不会删除其他设备已保存的副本。网页关闭或隐藏时不检查；恢复可见和授权后自动补查。无法读目录、同步标记丢失或权限被撤回时，插件不会把缺失当作删除。

配对码和目录授权保存在浏览器里。服务器接收由浏览器加密的图片及元数据，并按配对派生的凭据隔离；普通 DSH 用户角色不会因安装本插件而拥有另一空间的访问权限。应信任提供 DSH 网页的服务器及同源插件，且同一个浏览器资料中的人仍可能访问其中保存的配对。桌面文件按目标目录的系统权限保存：如果选择系统共享文件夹，本机有权限的人也可以查看、修改或删除这些本地副本。

Open **Private image transfer** in the DSH Web sidebar. Create a private conversation, pair other signed-in browsers with its code, and authorize a dedicated desktop folder to sync. Authorization and the pairing code stay in the browser. The DSH Host stores encrypted records. No AI requests are made and ordinary DSH chat history is never changed.
