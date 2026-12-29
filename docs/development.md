# Run and build Wordy

Run `python3 bridge.py` with Python 3.9 or newer to open a local development copy. Add `--no-open` to run it without opening a tab. The source app uses the Python standard library and browser-native modules.

The Mac app opens a native window and reads its interface from the bundle. It talks to its bundled Python worker over private pipes. To build it on macOS, install the Xcode command-line tools, run `npm ci`, and install `scripts/requirements-build.txt` in a Python virtual environment. Run `python scripts/package.py` to create the DMG installer and ZIP in `dist/`. Use `--preview` for a separate app ZIP and notebook under `~/Library/Application Support/Wordy Preview`.

## Existing notebooks

The default Mac notebook is `~/Library/Application Support/Wordy/vocab.json`. Wordy also recognizes the older Lexicon support folder and honors the `notebookDirectory` setting in `launch.json`. The `WORDY_DATA_DIR` environment variable overrides both. The browser development adapter also honors `WORDY_PORT` and can use a notebook beside the script. To bring browser preferences and prompts to the app, use **Backup JSON** in the old version and **Import backup** in the app. API keys stay in the browser and can be entered in the app if needed.

## AI requests

Codex starts a fresh `codex exec --ephemeral` process for each request. The Anthropic provider uses Messages, and the OpenAI provider uses Chat Completions with `store: false`. Wordy sends the current in-memory chat transcript when the user asks a follow-up. Local and custom providers use the endpoint configured in Settings. Provider-side retention depends on the endpoint, account, and model.

The first-run connection form shares its controls with Settings. An explicit Codex connection checks the existing login, opens Codex sign-in if needed, and verifies the selected model with a short request. Wordy defaults to 6.1 Terra with medium reasoning. Automatic leaves the model and reasoning effort to Codex. Wordy retries with Automatic when Codex rejects Terra, and **Test again** checks the preferred model again. The bundled setup guides use GitHub-compatible HTML in Markdown files so the same content also opens locally from Wordy.

## Working on the code

Start with the [ownership map](architecture/map.md) to find the feature or policy you are changing. The [dependency graph](architecture/dependencies.md) lists its imports. The [decisions](architecture/decisions.md) and [work queue](architecture/progress.md) record the compatibility constraints and independent reviews.

Use Node 22 for development. Run `npm ci`, `npm run check` and `python3 -m unittest`. The original `node test.cjs` command still checks the shipped standalone library. If you change its domain sources or the shared catalogue, run `npm run build:lib`. Refresh the dependency map with `npm run architecture:map` when imports change. Both generated outputs are checked in and verified by CI.

Run `npx playwright install chromium` followed by `npm run test:browser` to exercise the shared UI using disposable data and simulated AI responses. Set `WORDY_CHROME` to use an existing Chromium executable. Run `python scripts/check_package.py dist/Wordy-macOS-*.dmg dist/Wordy-macOS-*.zip` to verify both packages and exercise their workers over private pipes.

## Shipping a Mac update

The build downloads Sparkle 2.11.1 and checks the archive against the SHA-256 in `scripts/package.py`. The app checks for updates on request. It validates the feed and ZIP with the public key in its Info.plist. Preview builds open Releases instead.

Keep the Wordy Ed25519 key in the release Mac’s Keychain under the account `app.wordy.notebook.updates`. Keep an encrypted backup when moving to another Mac. Keep private keys out of Git and release assets. The Sparkle signature is independent of Apple’s Developer ID and notarization.

1. Increase the version and build number in `scripts/package.py`. Sparkle compares the numeric build.
2. Run `python scripts/package.py` and `python scripts/check_package.py dist/Wordy-macOS-arm64.{dmg,zip}`.
3. Copy the finished ZIP to a fresh directory. Add short release notes alongside it with the same stem and an HTML extension.
4. Set `version` to the tag without its v prefix. Set `folder` to the directory from step 3. Run this from the repository root.

```sh
build/sparkle-2.11.1/bin/generate_appcast \
  --account app.wordy.notebook.updates \
  --download-url-prefix "https://github.com/Dhwdue/Wordy/releases/download/v${version}/" \
  --embed-release-notes --maximum-deltas 0 "$folder"
```

5. Upload the original ZIP, DMG and signed `appcast.xml` together to the new stable GitHub release. Publish it as Latest. Wordy checks the latest release for that XML file. Changing the ZIP or XML after signing invalidates the update.
