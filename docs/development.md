# Run and build Wordy

Run `python3 bridge.py` with Python 3.9 or newer to open a local development copy. Add `--no-open` to run it without opening a tab. Run `node test.cjs` and `python3 -m unittest` to check the notebook and server.

The Mac app bundles its Python runtime and serves the interface on loopback. To build it, install the Xcode command-line tools and PyInstaller 6 in a Python virtual environment on macOS, then run `python scripts/package.py`. The ZIP in `dist/` uses the build machine’s architecture and an ad hoc signature.

## Existing notebooks

The default Mac notebook is `~/Library/Application Support/Wordy/vocab.json`. Wordy also recognizes the older Lexicon support folder and, for source runs, a notebook beside the script. `WORDY_DATA_DIR` and `WORDY_PORT` override the defaults. To keep an existing notebook path and browser settings across Finder launches, place an optional `launch.json` in the Wordy support folder with `notebookDirectory` and `port`. Keep the same port and hostname to retain browser preferences.

## AI requests

Codex starts a fresh `codex exec --ephemeral` process for each request. The Anthropic provider uses Messages, and the OpenAI provider uses Chat Completions with `store: false`. Wordy sends the current in-memory chat transcript when the user asks a follow-up. Local and custom providers use the endpoint configured in Settings. Provider-side retention depends on the endpoint, account, and model.

The first-run connection form shares its controls with Settings. An explicit Codex connection checks the existing login, opens Codex sign-in if needed, and verifies the selected model with a short request. Wordy defaults to 6.1 Terra with medium reasoning. Selecting Automatic leaves the model and reasoning effort to Codex. The bundled setup guides use GitHub-compatible HTML in Markdown files so the same content also opens locally from Wordy.
