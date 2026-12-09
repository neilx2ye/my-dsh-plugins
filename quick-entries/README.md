# 常用内容 · Quick entries

在 DSH Web 左侧导航点击 **常用内容**。弹窗右上角点击 **新建分组**，再添加「键」和「值」。分组显示为标签页；同组内的键不能重复，值可以留空或包含多行文本。每行可以复制原文、编辑或删除。

- **普通分组**保留原有行为，值在 DSH 主机以明文存储。
- **加密分组**需要 HTTPS 和 Web Crypto。创建时在弹窗内输入分组密码；浏览器用 PBKDF2-SHA-256 派生密钥，以 AES-256-GCM 加密值。分组密码、密钥和解密后的值不会因弹窗操作而上传。分组名和键名仍可见；DSH 的常用内容工具不能访问加密分组。忘记密码无法找回，现有普通分组不会自动转换。
- 切换分组或关闭弹窗会锁定；也可手动锁定。复制解密后的内容会将明文写到系统剪贴板。加密存储无法防御恶意浏览器扩展或被篡改的网页登录界面。
- **MFA 验证码**：在加密分组添加键 `MFA`，值填服务提供的 Base32 设置密钥或 `otpauth://totp/…` 链接。解锁后，该行会显示浏览器本地计算的 6 位动态码和倒计时。复制按钮只复制当前验证码；计算依赖设备时间。请勿把设置密钥贴到聊天里。

Open **Quick entries** in the DSH Web sidebar and select **New group** in the dialog header. Ordinary groups store plain text. Encrypted groups encrypt values in the browser before uploading them; group names and keys remain visible. The password cannot be recovered. The group locks when you switch groups or close the dialog. Set the key to `MFA` in an encrypted group and enter a Base32 setup key or six-digit `otpauth://totp/…` link to generate codes locally.
