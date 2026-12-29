# <img src="assets/icon.svg" width="40" height="40" alt=""> Wordy

[English](README.md) · 简体中文

Wordy 是一本 Mac 上的英语生词本。遇到想记的表达，可以把中文意思和当时听到的那句话一起存下来。生词本保存在本机。

[下载 Wordy（Apple 芯片版）](https://github.com/Dhwdue/Wordy/releases/latest/download/Wordy-macOS-arm64.dmg) · [所有版本](https://github.com/Dhwdue/Wordy/releases)

![Wordy 生词本中的五个示例短语、中文释义、用法和例句](docs/images/notebook.png)

## 安装

打开 DMG，把 **Wordy** 拖到“应用程序”。如果已有旧版，先按 **⌘Q** 退出，再选“替换”。词条和设置都会保留。

从 0.4.0 起，macOS 12 及以上版本可以在 **Wordy → Check for Updates…** 里检查更新。点 **Install Update**，再点 **Install and Relaunch**，Wordy 就会替换旧版并重新打开。在 macOS 11 上，这个菜单会打开 GitHub 下载页。

如果 macOS 提示无法验证 Wordy，先点“完成”。确认安装包来自本仓库并愿意信任它后，打开 **系统设置 → 隐私与安全性**，在“安全性”下为 Wordy 选择“仍要打开”。[Apple 的首次打开说明](https://support.apple.com/zh-cn/102445)

点 **Use starter words** 可以试用五个短语：*conk out*、*hash out*、*get wind of*、*a tall order* 和 *peter out*。也可以从空白生词本开始，或导入备份。

## Wordy 菜单

点 **About Wordy** 查看版本号、构建号和 GitHub 链接。按 **⌘,** 可以打开 **Settings…**。

### 菜单栏速记

Wordy 运行时，按 **⌃⇧W** 或点菜单栏的书本图标，输入 `fall through, Our plans fell through.`，按回车就能存进收件箱。也可以只输短语。

<img src="docs/images/quick-add.png" width="345" alt="从菜单栏保存短语和例句">

连上 AI 后，Wordy 会在后台查词。图标旁出现实心圆点时，点 **Review Inbox** 就能查看结果。

点开一行可以修改词条。点 **✓** 收进生词本，点 **×** 删除草稿，误删后可以点 **Undo** 撤销。确认收录后，词条才会出现在 Learn 和 Quiz 里。

![收件箱里的例句、分类、确认和删除按钮](docs/images/inbox.png)

### 用法提示

电脑 *conk out* 是突然罢工，人 *conk out* 则常指累得睡着了。中文释义下方多了一行用法提示，帮你区分这些意思。连上 AI 后，还可以在编辑时点 **Explain** 查看详细解释。

## 离线练习

点 **Learn** 看词卡，先回想一下，再点 **Show meaning** 看答案。**Quiz** 会让你重做答错的题。

![conk out 词卡上的中文释义、用法提示和例句](docs/images/flashcard.png)

## 连接 AI

选 **OpenAI → Codex sign-in**，点 **Connect**。也可以用 API 密钥或本地模型。[连接指南](docs/ai-setup.zh-CN.md)

查词时，Wordy 会将短语和你填写的原句发送给所选的 AI 服务商，同时附上已保存的短语以检查重复。想调整提示词，可以打开 **Settings → AI prompts**。

## 备份

点 **Settings → Backup JSON** 保存生词、学习记录和偏好设置。换 Mac 后，第一次打开 Wordy 时点 **Choose a backup** 导入。API 密钥需要重新输入。

<details>
<summary>从浏览器版迁移</summary>

从浏览器版升级的话，先在旧版里点 **Settings → Backup JSON** 保存备份，再点 **Quit**。新版会打开现有的生词本。要带上之前的设置和自定义提示词，可以在新版里用 **Settings → Import backup** 导入刚才的备份。用过 API 密钥的话，需要在新版里重新输入。

</details>

[从源码构建 Wordy](docs/development.md) · [MIT 许可证](LICENSE)
