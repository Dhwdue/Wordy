# <img src="assets/icon.svg" width="40" height="40" alt=""> Wordy

English · [简体中文](README.zh-CN.md)

Wordy is a Mac notebook for English phrases. Save a phrase with its Chinese meaning and the sentence you heard it in. Your notebook lives on your Mac.

[Download Wordy for Apple silicon](https://github.com/Dhwdue/Wordy/releases/latest/download/Wordy-macOS-arm64.dmg) · [All releases](https://github.com/Dhwdue/Wordy/releases)

![Wordy showing five starter phrases with Chinese meanings, usage notes and examples](docs/images/notebook.png)

## Install

Open the DMG and drag **Wordy** to **Applications**. If you have an older copy, quit it with **⌘Q** first and choose **Replace**. Your words and settings stay in place.

From 0.4.0 onward, choose **Wordy → Check for Updates…**, then **Install Update** and **Install and Relaunch**. On macOS 11 the menu opens GitHub Releases.

If macOS says it couldn’t verify Wordy, select **Done**. If you trust the copy you downloaded from this repository, open **System Settings → Privacy & Security**, scroll to **Security**, and choose **Open Anyway** for Wordy. [Apple’s first-launch instructions](https://support.apple.com/en-us/102445)

Choose **Use starter words** to try *conk out*, *hash out*, *get wind of*, *a tall order*, and *peter out*. You can also start empty or open a backup.

## Wordy menu

**About Wordy** shows the version and build number and links to GitHub. Press **⌘,** for Settings.

### Quick Add

While Wordy is running, press **⌃⇧W** or click the book in the menu bar. Type `fall through, Our plans fell through.` and press Return. The sentence is optional.

<img src="docs/images/quick-add.png" width="345" alt="Wordy’s Save for later popover with a phrase and sentence">

Wordy saves the draft right away. If you’ve connected AI, it looks up the phrase in the background. A solid dot means you have a draft to review. Choose **Review Inbox** to see the results.

Click a row to edit it. **✓** adds it to your notebook. **×** rejects it, with **Undo** if you change your mind. Only approved words appear in Learn and Quiz.

![Inbox with examples, categories, and approve and reject buttons](docs/images/inbox.png)

### Usage notes

*Conk out* can mean a machine stopped working or someone fell asleep. The short line below the Chinese meaning helps you tell which sense fits. With AI connected, click **Explain** in the editor for more detail.

## Study offline

In **Learn**, try to recall the meaning before you click **Show meaning**. **Quiz** brings back words you miss.

![The conk out flashcard with its meaning, usage note and example](docs/images/flashcard.png)

## AI setup

Choose **OpenAI → Codex sign-in** and click **Connect**, or use an API key or a local model. [Setup guide](docs/ai-setup.md)

AI lookups send the phrase and any sentence you include to your chosen provider. Wordy includes your saved phrases to check for duplicates. You can edit the prompts in **Settings → AI prompts**.

## Backups

Use **Settings → Backup JSON** to save your words, study history and preferences. To move to another Mac, choose **Choose a backup** on first launch. Enter your API keys again on the new Mac.

<details>
<summary>Moving from the browser version</summary>

Save a copy with **Settings → Backup JSON**, then click **Quit** in the old Wordy before opening the new app. Wordy opens your existing notebook. To bring over settings and saved prompts, use **Settings → Import backup** with the copy you just saved. Enter any API keys again in the new app.

</details>

[Building Wordy from source](docs/development.md) · [MIT License](LICENSE)
