<h1>Connect AI to Wordy</h1>
<p>English &ensp; <a href="ai-setup.zh-CN.md">简体中文</a></p>

<p>For definitions, new examples, and stories, connect an account once. Wordy offers this after you choose your first notebook. To come back later, click the connection line in the sidebar or open <strong>Settings → AI provider</strong>.</p>

<h2>I have a ChatGPT account</h2>
<ol>
<li>Choose <strong>OpenAI → Codex sign-in</strong>. Wordy starts with <strong>6.1 Terra Med</strong> (medium reasoning). If Codex rejects that model, Wordy retries with <strong>Automatic</strong>. You don’t need an API key.</li>
<li>Click <strong>Connect</strong>. Wordy looks for Codex on your Mac. If you already use a signed-in copy, it sends a short test request. Otherwise, finish signing in with ChatGPT in the browser window that opens, then return to Wordy.</li>
<li>When you see <strong>Connected</strong>, click <strong>Open my notebook</strong> on the welcome screen. Try adding a phrase to get a suggested meaning and example.</li>
</ol>

<p><strong>If Wordy can’t find Codex:</strong> Wordy can use a supported <a href="https://chatgpt.com/download/">ChatGPT desktop app</a> with Codex, or the Codex command-line tool. If you already have the tool, click <strong>Connect</strong> again. Otherwise follow <strong>Install Codex</strong> in the <a href="https://developers.openai.com/codex/cli/">official Mac installation guide</a>, then return to Wordy and click <strong>Connect</strong>.</p>
<p><strong>ChatGPT Free:</strong> OpenAI includes local Codex access on Free. Usage limits vary by plan. Wordy uses your existing Codex sign-in, so its account and limits apply. <a href="https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan">Check plan details</a>.</p>

<h2>I have an OpenAI or Anthropic API key</h2>
<ol>
<li>Choose <strong>OpenAI → API key</strong> or <strong>Anthropic</strong>. Use a key from that provider’s developer account. API requests, including the connection test, use its billing and limits.</li>
<li>Paste the key. Wordy fills in a model for you. If your account uses a different model, enter its model ID instead. <a href="https://platform.openai.com/api-keys">OpenAI keys</a> &ensp; <a href="https://platform.claude.com/settings/keys">Anthropic keys</a>.</li>
<li>Click <strong>Connect</strong>. If the test fails, check the key, available credit, and model access for that account. Your key stays in this browser profile and is sent to the selected provider with each request.</li>
</ol>

<h2>I run a model on my Mac</h2>
<p>Start your model server. Choose <strong>Local / other</strong>, enter its OpenAI-compatible base URL and exact installed model name, and add a key if your server requires one. Click <strong>Connect</strong>. If your browser can’t reach the server, check that it allows requests from the address in your Wordy tab.</p>

<h2>If you want to start studying now</h2>
<p>Choose <strong>Set up later</strong>. You can enter meanings yourself, review cards, and take quizzes using your saved examples. When you’re ready, click <strong>Set up AI</strong> in the sidebar.</p>
