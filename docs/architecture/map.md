# Wordy architecture and ownership

The Mac app uses AppKit and WebKit for its window. The bundled Python worker owns notebook files and Codex jobs. A separate HTTP adapter runs the same interface for browser development. See the [generated direct import graph](dependencies.md), [decisions](decisions.md) and [migration record](progress.md).

## Current runtime

```mermaid
flowchart LR
  launcher[AppKit window] --> webkit[Bundled WebKit page]
  webkit --> shell[app.js]
  launcher -->|Pipes| worker[desktop.py]
  http[Browser development adapter] --> service[WordyService]
  worker --> service
  service --> file[NotebookFile]
  service --> jobs[Codex worker groups]
  http --> assets[BrowserAssets]
  build[Mac builder] --> assets
  build --> webkit
  shell --> ledger[Ledger and entry editor]
  shell --> study[Study screens and sessions]
  shell --> settings[Settings and chat]
  shell --> prefs[Browser preferences]
  shell --> journal[Notebook write journal]
  journal --> adapter[Selected transport]
  shell --> connection[AI connection]
  connection --> adapter
  adapter --> http
  adapter --> launcher
  connection --> provider[Selected hosted or local endpoint]
```

| Change or state | Authority | Integration / verification |
| --- | --- | --- |
| Entry fields, IDs, JSON validation, duplicates, dates | `modules/notebook.mjs` | Ledger/editor, CSV, study and legacy library. `tests/notebook.test.mjs` and `test.cjs` cover old data and outputs. |
| Inflected English phrases, blanking and highlighting | `phrases.mjs` | Quiz, stories and UI highlighting share spans. |
| Scheduling, shuffle, eligibility, retries and reveal state | `study.mjs` and `study-session.mjs` | Selection/count use the same pool. Session transitions run without a browser. Study screen/view handle input and rendering. |
| Model instructions and parsers | `prompts.mjs` | AI requests and the user's prompt editor read the same templates. |
| CSV/Markdown and JSON backup preferences | `exchange.mjs`, `portable-preferences.mjs` | JSON keeps IDs and study history; provider redaction is delegated to provider-config. |
| File bytes and ETag | `wordy/notebook.py` | Both HTTP reads and conditional saves use the same file instance. |
| Tab edits, revision, conflict, recovery | `notebook-store.mjs` | The shell adopts a restore only after disk acknowledgement. Pending writes show their status and retry on reconnect. A conflicting edit can be downloaded before reloading. |
| Local settings, study filters, card history and onboarding markers | `browser-preferences.mjs` | Feature state is in memory; persistence and released browser key encodings are concentrated here. |
| Provider fields, model choice and secrets | `provider-config.mjs`; `runtime-defaults.json` for cross-runtime identifiers | Each provider keeps its own credentials. Portable backups exclude API keys. |
| Provider HTTP and readiness | `ai-connection.mjs`, `wordy/codex.py` | UI and worker status ignore older completions for status updates. User-triggered Codex sign-in, ephemeral invocation, timeouts and shutdown retain their original contracts. |
| Current screen, active entries, file status | `app.js` | Composes owners, first launch, file import/export, quit, poll and save feedback. |
| Browsing / draft editor | `ledger.mjs` / `entry-editor.mjs` | Selection and sorting stay with the ledger. Entry lookups, form drafts and bulk results stay with the editor. |
| Study screen / expression chat / speech | `study-screen.mjs`, `study-view.mjs`, `expression-chat.mjs`, `speech.mjs` | Session state and stale results have feature lifetimes; the shell connects entry selection to chat. |
| Settings / repeated UI conventions | `settings-panel.mjs`, `connection-view.mjs`, `ui.mjs`, `theme.mjs`, `styles.css` | The stylesheet owns palette and static layout. Dynamic thumb/drag positioning belongs to the corresponding interaction. |
| Launch flags, paths, auth checks, static files and packaging | `wordy/launch.py`, `bridge.py`, `wordy/assets.py`, `scripts/package.py` | Config and workers are created at startup, not on import. Each server checks its Host/Origin. The build and HTTP server share their private-data-excluding asset catalogue. |
| Diagnostics and tools | HTTP status, save banner, recovery download, CLI error filtering, automated checks | Synthetic fixtures and provider replies are sufficient for regression tests. The app needs no remote telemetry. |

Parallel change examples: study scheduling can change without changing HTML or the provider adapters. A UI theme change starts in CSS and the theme catalogue. A new prompt edits the prompt definitions. A new provider affects the connection/configuration module and setup UI, not notebook storage. Cross-runtime format/model changes start in the shared catalogue and their contract tests.


## Shipped system at 7456bac

```mermaid
flowchart LR
    Finder --> Launcher[Native launcher]
    Launcher --> Server[Python loopback server]
    Server --> Browser[Default browser]
    Browser --> App[app.js]
    App --> Lib[lib.js domain functions]
    App --> Local[localStorage preferences]
    App --> Session[sessionStorage pending save]
    App --> Server
    Server --> Disk[vocab.json]
    Server --> Codex[Ephemeral Codex process]
    App --> Cloud[OpenAI / Anthropic / custom endpoint]
    Build[package.py] --> Bundle[Wordy.app ZIP]
```

| Area | Existing owner and contract | Governance issue to resolve |
| --- | --- | --- |
| UI, navigation and design | `index.html`, `app.js`, `styles.css`; delegated DOM events, system fonts, light/dark tokens, responsive layout and reduced-motion behavior | Feature state is writable across handlers. Shared segmented controls both manage gestures and dispatch business actions. Repeated style declarations and inline layout rules need caller-based review. |
| Vocabulary model | `lib.js`; positive unique numeric IDs, stable category keys, local calendar dates, editable fields and SRS records | IDs/defaults and duplicate detection spread to entry forms, bulk admission and CSV. |
| Study | `lib.js` selects and grades; `app.js` owns the quiz queue, card history, Learn stages and UI | Selection/count predicates can diverge. UI controls own quiz business transitions. |
| Storage, cache and recovery | Python owns atomic file replacement and quoted SHA-256 ETags. The browser keeps the last revision plus pending content in sessionStorage. Responses use no-store. A 412 permits downloading a recovery copy. | Two write paths and shared flags require callers to know ordering. An absent file differs from a saved empty notebook. |
| Settings and backup | Browser origin owns provider profiles, visual/study preferences, review history and drafts. Version 1 backups carry entries and an allowlisted portable preference subset. | Backup validation and runtime defaults overlap; provider keys and authentication stay out of backups. Preserve old storage keys, older missing fields, and old Lexicon paths. |
| External interfaces | `/vocab.json`, `/status`, `/save`, `/ask`, `/reconnect`, `/quit`, browser assets, bilingual help and exports | Preserve route names, response shapes/status, legacy client behavior, CLI arguments and file formats. |
| AI and permission | Codex CLI runs ephemeral read-only jobs; sign-in is explicit. Direct APIs have separate payloads and credentials. Server binds to loopback and checks Host/Origin. | Connection state and errors are spread across rendering, network adapters and bridge. |
| Configuration | Environment precedence, user launch.json, modern/legacy support directories, adjacent source notebook and port selection live in bridge.py. | Reading configuration on import makes tests and alternate runtimes share state. |
| Errors / observability | User-facing errors, save banner, recovery action, status probe, HTTP status and filtered CLI errors. Polling retries unsaved writes. | Keep these signals directly testable; cloud telemetry and persistent prompt logs have no product requirement. |
| Runtime / release | Python standard library, vanilla browser JavaScript/CSS, Objective-C launcher, PyInstaller, ad hoc signature, MIT and bundled runtime licenses | Public runtime assets must agree between server and builder. No reason to add a production framework or change release signing during this work. |
| Tests / tooling | `node test.cjs` and `python3 -m unittest` use synthetic data. No release is necessary to verify the source. | Add feature-level behavioral contracts, distribution parity and CI. |
