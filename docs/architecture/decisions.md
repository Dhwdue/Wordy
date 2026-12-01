# Architecture decisions

## Keep the notebook a versioned file

Wordy serves one local notebook to one or more tabs. A database, background synchronization service, or row-level merge would change the file and recovery contracts. `NotebookFile` therefore owns exact-byte revisions, a lock around compare-and-replace, and atomic replacement. The browser notebook store owns the last observed revision, pending edits, serialized writes, retry and conflict recovery. Deleting either owner would spread file or tab ordering rules across HTTP handlers, UI commands and imports. JSON restores retain unknown entry fields. CSV is deliberately a different interchange format.

The tab writes a pending notebook and its base revision in one session-storage record. It can still read the two keys written by earlier versions. It retires those keys once their replacement is durable or the file save is acknowledged. A storage quota failure can leave only the earlier checkpoint on reload, so that checkpoint must keep its original revision.

Feature code decides when an edit is ready to save. A manual edit saves when the user confirms, a CSV batch saves once, and a quiz saves the accumulated grades on completion or exit. The notebook store handles every write after that decision.

## Author domain rules once

Notebook creation/admission, usage rank, English phrase matching, session eligibility, grading, review rotation, prompt templates and exchange formats live in native modules with no DOM or network dependencies. A draft gets its new ID on admission. An imported JSON entry retains its ID. CSV preserves the released rule of allocating IDs before duplicate filtering. Ledger filters are a single chosen scope; study filters combine selected scopes and prioritize due words. These rules have different end-user meanings.

The browser uses these modules directly. The public `lib.js` script still supplies the original 30 exports to a classic script and CommonJS. Its checked-in bundle is generated, as is the small browser projection of `runtime-defaults.json`. The alternatives were an incompatible synchronous API change or two handwritten implementations. Building the compatibility files requires development tools; running or downloading Wordy does not.

## Separate credentials, portable preferences and AI requests

Python's Codex adapter owns executable discovery, explicit sign-in, sanitized worker environment, process groups and status. In the browser, the provider-config module owns supported model settings, old provider migration, credential scoping and portable redaction. The AI adapter owns the three request formats, readiness and in-flight request state. The version and Codex policy come from one JSON catalogue. A prompt draft takes effect only after Save. Current chat turns live in memory and the selected provider receives its own request shape. The setup screen and Settings use the same connection view.

## Give transient workflows an owner

The ledger owns browsing, the entry editor owns manual and bulk drafts, the study screen owns active sessions, and expression chat owns its panel and transcript. The shell supplies a live notebook, typed-by-convention callbacks and navigation. It does not give each feature direct access to other features' mutable session objects. A learning translation belongs to the original passage. A late lookup cannot apply an earlier batch or draft to a newer notebook or form. Moving all state into a single universal reducer would increase the amount of code each independent change needs to understand.

CSS owns light/dark values and static layout, and the theme catalogue exposes persisted names. JavaScript computes only interaction-dependent geometry such as dragging, the segmented thumb and selection popups. Shared controls own their pointer, focus and speech behavior.

## Keep build, serving and checks aligned

The Python server and Mac builder iterate the same allowlisted asset catalogue. The launcher still opens the browser through the local server. The static module graph is derived from parsed imports. CI checks graph direction and cycles, generated-file freshness, storage and HTTP ownership, exported interfaces, source/browser behavior, and the actual Mac ZIP. The build job has read-only repository permissions; publishing remains a separate release action.
