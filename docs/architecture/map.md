# Wordy architecture inventory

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

## Decisions

1. Retain whole-file storage and optimistic concurrency. Both the public backup file and the local notebook are human-readable JSON; replacing them with a database or separate writer changes established workflows.
2. Prefer native browser modules and dependency-free runtime adapters. Split a module when a state transition, external protocol or reusable interaction has its own owner and callers. Keep page-specific DOM layout with its feature.
3. Preserve the provider privacy boundary. A portable model choice is data; a provider key or Codex login is a machine/browser credential. Verification uses fake services and disposable browser profiles.

4. Native ES modules are the authoring format. The existing standalone `/lib.js` script and synchronous CommonJS export are generated from the same functions with a pinned development-only esbuild. Generating one checked-in compatibility asset preserves direct library users and keeps a clean source checkout runnable with Python alone. A second hand-maintained implementation, browser globals between feature modules, or a production JavaScript toolchain would each cost more to maintain.
