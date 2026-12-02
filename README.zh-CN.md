# <img src="assets/icon.svg" width="40" height="40" alt=""> Wordy

[English](README.md) · 简体中文

一本用来记英语俚语和日常表达的个人生词本。

你可以把词、中文意思和当时听到的那句话记在一起。下次翻开时，顶部的卡片会带你重温以前存过的词。

![Wordy 生词本里保存了两个词，顶部卡片正在轮播例句](docs/images/notebook.png)

## 第一次打开

从 [Releases](https://github.com/Dhwdue/Wordy/releases) 下载 **Wordy-macOS-arm64.dmg**。打开安装映像，把 **Wordy** 拖进“应用程序”，再从“应用程序”打开。如果下载的是 ZIP，解压后也可以把 Wordy 拖进“应用程序”。词条保存在这台 Mac 上。这个版本适用于搭载 Apple 芯片的 Mac。

如果 macOS 提示无法验证 Wordy，先点“完成”。确认安装包来自本仓库并愿意信任它后，打开 **系统设置 → 隐私与安全性**，在“安全性”下为 Wordy 选择“仍要打开”。[Apple 的首次打开说明](https://support.apple.com/zh-cn/102445)

想先试试看，点 **Use starter words**，从 *finicky*（挑剔的）和 *wiggle room*（回旋余地）开始。想自己记，选 **Start empty**。点 **Choose a backup** 可以导入以前的生词和学习记录。

从浏览器版升级的话，先在旧版里点 **Settings → Backup JSON** 保存备份，再点 **Quit**。新版会打开现有的生词本。要带上之前的设置和自定义提示词，可以在新版里用 **Settings → Import backup** 导入刚才的备份。用过 API 密钥的话，需要在新版里重新输入。

## 记下来，再练一遍

在顶部输入单词或短语，点 **Add**，写下中文意思。如果还记得当时听到的那句话，也可以一起存下来。

点 **Learn** 看词卡，先回想一下，再点 **Show meaning** 揭晓释义。想测测自己，点 **Quiz**。这两种练习都能离线使用。每组可以轮播 1 到 5 个词。要调整数量，可以去 **Settings → Words per card set** 改个数字。

![展开后的 finicky 词卡，显示中文释义和英文例句](docs/images/flashcard.png)

## 想让 AI 帮个忙？

选好生词本后，Wordy 会带你连接 AI。如果你有 ChatGPT 账号，选 **OpenAI → Codex sign-in**，然后点 **Connect**，Wordy 默认使用 6.1 Terra（中等推理强度）。如果 Codex 不支持这个模型，Wordy 会自动用 Automatic 重试。看到 **Connected** 就可以打开生词本了。也可以使用 API 密钥或本地模型。[AI 连接指南](docs/ai-setup.zh-CN.md)

想改释义、例句或故事的写法，打开 **Settings → AI prompts**，编辑后点 **Save prompt**。

使用 AI 时，Wordy 会把这次提问需要的文字发给你选的服务商。用 AI 添加新词时，也会附上已保存的词条名称，用来检查重复。

想留个备份或换一台 Mac，点 **Settings → Backup JSON**。在另一台 Mac 上打开 Wordy，选择刚才保存的备份就行。

[从源码构建 Wordy](docs/development.md) · [MIT 许可证](LICENSE)
