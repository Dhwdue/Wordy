# <img src="assets/icon.svg" width="40" height="40" alt=""> Wordy

English · [简体中文](README.zh-CN.md)

Ever look up a word, then look it up again a week later? Wordy keeps the word, its Chinese meaning, and the sentence where you found it. Open your notebook and a few old favorites come around for another look.

![The Wordy notebook with two saved phrases and a review card](docs/images/notebook.png)

## Open Wordy

Download **Wordy-macOS-arm64.dmg** from [Releases](https://github.com/Dhwdue/Wordy/releases). Open it, drag **Wordy** onto **Applications**, then open Wordy from Applications. If your release offers a ZIP, unzip it and move Wordy to Applications. Wordy saves your words on your Mac. The download is for Macs with Apple silicon.

If macOS says it couldn’t verify Wordy, select **Done**. If you trust the copy you downloaded from this repository, open **System Settings → Privacy & Security**, scroll to **Security**, and choose **Open Anyway** for Wordy. [Apple’s first-launch instructions](https://support.apple.com/en-us/102445)

Click **Use starter words** to try *finicky* and *wiggle room*, or **Start empty** to add your own. **Choose a backup** brings over your words and study history.

Upgrading from the browser version? Save a copy with **Settings → Backup JSON**, then click **Quit** in the old Wordy before opening the new app. Wordy opens your existing notebook. To bring over settings and saved prompts, use **Settings → Import backup** with the copy you just saved. Enter any API keys again in the new app.

## Keep a word. Try it out.

Type the word or phrase at the top, click **Add**, and enter its meaning. If you remember the sentence where you heard it, save that too.

**Learn** shows you a word and lets you reveal its meaning when you’re ready. **Quiz** tests you on your words. Both work offline. To choose between one and five words per rotation, open **Settings → Words per card set**.

![A flashcard for finicky with its Chinese meaning and example sentence](docs/images/flashcard.png)

## Connect your AI account

After you choose a notebook, Wordy offers to connect AI. If you have ChatGPT, choose **OpenAI → Codex sign-in**, then click **Connect**. Wordy uses 6.1 Terra with medium reasoning by default. If Codex rejects that model, Wordy retries using Automatic. Once you see **Connected**, open your notebook. You can also use an API key or a local model. [AI setup guide](docs/ai-setup.md)

To change how Wordy writes a definition, example, or story, open **Settings → AI prompts**, edit the instructions, and click **Save prompt**.

AI features send the words they need to the provider you choose. When you add a word with AI, Wordy also sends your list of phrases to check for duplicates.

To keep a spare copy or move to another Mac, use **Settings → Backup JSON**. Open Wordy on the other Mac and choose that backup.

[Building Wordy from source](docs/development.md) · [MIT License](LICENSE)
