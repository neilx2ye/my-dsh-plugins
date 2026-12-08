# 保存聊天图片 / Save chat images

在 DSH Web 的对话图片或大图预览上右键，选择 **保存图片到桌面…**。也可以聚焦图片后按 `Shift+F10`。在系统保存窗口确认位置；浏览器若没有打开桌面，可手动选择桌面。

需要 HTTPS 和支持 `showSaveFilePicker()` 的电脑浏览器（如 Chrome、Edge）。Safari、Firefox 和大多数移动浏览器请用菜单原有的 **下载**；文件保存位置由浏览器决定。在支持的浏览器中如果另存失败，也可用 **下载**。插件保存 DSH 中能读取的图片字节，不再压缩；如果上传时 DSH 已处理图片，保存结果不一定和上传前的文件完全相同。仅在主动点击并确认时保存，不读写服务器目录、不发起模型请求。

Right-click a loaded chat image or its full-size preview in DSH Web, then choose **Save image to desktop…** and confirm the location. In browsers without a local save picker, use the built-in **Download** action. The plugin saves the bytes available in DSH; it does not re-encode images or write to the DSH server.
