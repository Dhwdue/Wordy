<h1>给 Wordy 连接 AI</h1>
<p><a href="ai-setup.md">English</a> &ensp; 简体中文</p>

<p>想让 Wordy 帮你查释义、写例句或编小故事，先连接一个账户。第一次选好生词本，Wordy 就会带你设置。以后也可以点侧栏里的连接状态，或打开 <strong>Settings → AI provider</strong>。</p>

<h2>我有 ChatGPT 账号</h2>
<ol>
<li>选 <strong>OpenAI → Codex sign-in</strong>。Wordy 默认使用 <strong>6.1 Terra Med</strong>（中等推理强度），无需填写 API 密钥。如果 Codex 不支持这个模型，Wordy 会自动用 <strong>Automatic</strong> 重试。</li>
<li>点 <strong>Connect</strong>。Wordy 会在 Mac 上查找 Codex。如果 Codex 已登录，Wordy 会发一条简短的测试请求。如果弹出登录页面，用 ChatGPT 账号登录，然后回到 Wordy。</li>
<li>看到 <strong>Connected</strong> 就连好了。在首次设置页面，点 <strong>Open my notebook</strong>，输入一个短语，试试看它给出的释义和例句。</li>
</ol>

<p><strong>找不到 Codex？</strong> Wordy 可以使用带有 Codex 的受支持版本的 <a href="https://chatgpt.com/download/">ChatGPT 桌面应用</a>，也可以使用 Codex 命令行工具。如果还没有这个工具，按照 <a href="https://developers.openai.com/codex/cli/">OpenAI 官方 Mac 安装指南</a>中的 <strong>Install Codex</strong> 安装，然后回到 Wordy，再点一次 <strong>Connect</strong>。</p>
<p><strong>免费账号也可以吗？</strong> OpenAI 的 ChatGPT Free 包含本地 Codex 访问权限，用量限制因套餐而异。Wordy 会使用 Codex 当前登录的账号及其额度。<a href="https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan">查看套餐说明</a>。</p>

<h2>我有 OpenAI 或 Anthropic 的 API 密钥</h2>
<ol>
<li>选 <strong>OpenAI → API key</strong> 或 <strong>Anthropic</strong>。需要填写对应服务商开发者账户的密钥。包括连接测试在内的请求都使用该账户的额度和计费方式。</li>
<li>粘贴密钥。Wordy 已经填好了一个模型。如果你的账户使用其他模型，可以改填相应的模型 ID。<a href="https://platform.openai.com/api-keys">获取 OpenAI 密钥</a> &ensp; <a href="https://platform.claude.com/settings/keys">获取 Anthropic 密钥</a>。</li>
<li>点 <strong>Connect</strong>。如果测试失败，检查密钥、账户额度和模型访问权限。密钥保存在当前浏览器的用户配置中，发起请求时会发送给所选服务商。</li>
</ol>

<h2>我在 Mac 上运行自己的模型</h2>
<p>先启动模型服务，再选 <strong>Local / other</strong>。填入兼容 OpenAI 格式的服务地址和已安装模型的完整名称。如果服务要求密钥，也一起填上，然后点 <strong>Connect</strong>。如果浏览器连不上，检查服务是否允许来自 Wordy 标签页地址的请求。</p>

<h2>我想先背单词</h2>
<p>点 <strong>Set up later</strong>，就可以自己填释义、翻词卡，也可以用已保存的例句做测验。以后想连接 AI，点侧栏里的 <strong>Set up AI</strong> 即可。</p>
