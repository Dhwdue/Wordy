# Architecture work

Integration branch: `refactor/architecture`, based on `7456bac` (Wordy 0.1.1). Work uses synthetic notebooks only. Production releases, the installed app, and the user's notebook are outside this migration.

## Baseline and work queue

The baseline passes `node test.cjs` and seven Python tests on Python 3.9 / Node 22. The HTTP test needs permission to bind an ephemeral loopback port. The desktop launcher opens the browser, the Python process owns the notebook file, and the browser owns preferences and an unsaved-write journal. See [ownership and contracts](map.md).

| Priority | Evidence at baseline | Alternatives and selected scope | Verification |
| --- | --- | --- | --- |
| 1 | Normal saves and backup imports each implement POST /save; session journal and base revision are updated in separate UI handlers. | Keep whole-file optimistic concurrency; consolidate journaling, recovery and conditional writes behind one notebook session. A database migration would change the user's file contract. | Atomic save, 412, offline/reload, concurrent edits, import and recovery |
| 1 | Provider selection, credential access, readiness, transport and connection tests touch the same UI state. Python and JS each spell the Codex model policy. | Give connection and provider settings distinct interfaces, use one runtime catalogue, retain the three wire formats. | Synthetic auth/HTTP adapters; credential-free export; stale replies |
| 1 | Routes and the Mac build list the same files separately; import of the server reads configuration and allocates process state. | One asset catalogue; per-server configuration, file and worker ownership. Keep the current loopback HTTP interface. | Route catalogue, launcher and packaged ZIP smoke |
| 1 | Quiz grading spans UI events, scheduling and retry queue; study count and selection duplicate the scope rule. | Keep study transitions in the domain and reuse a single eligibility rule; the UI renders state and dispatches inputs. | Wrong answer / two correct retries, keyboard and mouse, all filter modes |
| 2 | Manual, generated and CSV entries initialize overlapping fields; draft IDs are calculated before and at commit time. | Centralize entry identity, creation and duplicate matching; preserve the different CSV and JSON import semantics. | Existing IDs, concurrent drafts, CSV and JSON round trips |
| 2 | Page scripts implicitly share global state; one click listener handles many unrelated views; pointer and keyboard repeat navigation rules. | Use browser-native modules, assign feature events to owners, isolate reusable UI behavior without a component framework. | Browser workflows, graph and storage/network ownership checks |
| 2 | No persistent integration suite, import graph constraint or CI workflow. | Run existing tests plus focused contracts, isolated browser journeys and bundle checks in CI. | Clean checkout and offline local verification |

Each applied batch gets a commit, independent review, and verification below. Unresolved product decisions are kept separate from implementable work.

## Batch log

- Baseline inventory and isolated worktrees established. No behavior changes in this record.
- The integrated browser journey passed on the baseline with an isolated home, real loopback service and Chrome. It covers first launch, skip setup, manual edits, stale-tab recovery, Learn, Quiz retry/grading, saved prompts, backup import/export and reload. The Python and browser tests require local loopback permission.
- The server and Mac packager now consume one public asset catalogue. Independent review confirmed the HTTP/packaging allowlist, shared help-page treatment and module MIME types.
- Split notebook, language matching, study rules, exchange formats, prompt contracts and backup preferences along actual caller boundaries. Rebuilt the existing script/CommonJS asset from those sources. Independently compared every published function name and all eight rendered default prompts with 7456bac, and reran the original vocabulary suite.
- Integrated revisioned browser persistence, portable preferences, provider configuration/transport, and reusable segmented controls. The pre-refactor browser journey now passes against native module loading. Review caught a stale revision during overlapping import/edit, stale connection responses, and two JavaScript name collisions at integration; focused contract tests cover recovery and the browser suite exercises the real editor. The runtime model catalogue has an automatically checked JS projection so bootstrap and pending-save recovery do not depend on an extra fetch.
- Entry drafts now receive IDs at admission; single lookup, bulk retry, bulk add and story selection use the same constructor and duplicate rules. CSV still reserves IDs before omitting duplicates; JSON still keeps existing IDs. Picker and count now share the same scoped pool. Tests cover two outstanding drafts, CSV admission and the English word “constructor” in phrase matching.
- QuizSession owns retry order, double-answer protection, first-attempt marks and interval updates. LearnSession owns story/card progression, reveal state and per-passage translations. A delayed translation now resolves on its originating passage. Unit scenarios cover both missed-word retry outcomes and navigating while a translation is pending.
- Study setup, learning, quiz and passage actions now share a controller. Key and pointer actions call the same session transitions. A pending generation is retired when its view closes; completion then cannot return a reader to a dismissed quiz or story.
- The dependency guard parses the actual browser import graph, rejects cycles, dead runtime modules, domain-to-UI edges and misplaced storage/HTTP operations. CI checks generated assets, contracts, a real browser journey and a signed Mac bundle. Hosted CI runs when the branch is submitted; this local migration does not publish or install a release.
