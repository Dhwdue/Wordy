# Architecture work

Wordy 0.1.1 at `7456bac` is the comparison point. The work lives on `refactor/architecture`. The [ownership map](map.md) identifies where to make a change. The [import graph](dependencies.md) shows the actual module dependencies. The [decisions](decisions.md) explain the compatibility constraints and alternatives.

## Work queue

| Completed migration | What changed | Commits |
| --- | --- | --- |
| Notebook saves and restores | One browser store owns the pending edit, its revision, retries, recovery and replacement. One file owner performs the conditional write for all tabs. Old pending journals can still be recovered. | `b129745`, `80d982e`, `6843714`, `6c90330`, `40f6390` |
| Provider setup and requests | One configuration module owns model choices and credential scope. One connection module serves both first run and Settings. Python owns Codex process groups. The two runtimes read the same model policy. | `02e69cc`, `e2786ce`, `317d5cc`, `0598595` |
| HTTP, launch and packaging | Each server owns its notebook, launch configuration and workers. The builder and the server read the same catalogue of public assets. The Mac launcher, environment overrides and previous Lexicon paths still work. | `2aa8ee2`, `80d982e`, `6cd0152`, `4b204c3` |
| Learning and quizzes | Study count and selection share eligibility rules. Sessions own answer retries, grading, reveals and passage translations. The study screen owns input and the lifetime of pending requests. | `a55ea73`, `c344e69`, `534fb5a`, `ce415f2`, `8a46d8e` |
| Entries and exchange formats | Manual and AI drafts get their ID when added. CSV retains its separate duplicate and ID rules. JSON restores preserve existing IDs, study history and extra entry fields. | `000a22f`, `a55ea73`, `3904938`, `40679db`, `18e4f02` |
| UI state, design and interaction | Browsing, editing, study, chat and settings each own their events and state. The shell connects them. CSS owns the palette and static layout. A shared control handles pointer, keyboard and focus behavior. | `1004967`, `3c7dd3e`, `26f2567`, `d5fb481`, `4f167c3`, `dfb4c0d`, `0cdbd66` |
| Development and release checks | The repository tests storage and network ownership, dependency direction, cycles, generated files, the released library interface and the native package. CI has separate source and Mac jobs. | `bbf9d3d`, `3781332`, `db1ad2e`, `b382669`, `f0d0593`, `911b3bb` |

## Findings from independent review

- When browser storage filled up, an old edit could be paired with a newer file revision after reload. The journal now stores the edit and revision together. Tests exercise both the released journal format and the current one. A restore that has reached disk also completes when the browser cannot persist all preferences.
- A slow AI response could overwrite a newer entry form, replace a typed meaning, or apply an earlier bulk action to a different notebook. Five browser scenarios reproduce these cases. Study passages and expression chat also have tests for results arriving after navigation.
- A cold browser tab requests several native modules at once. With the inherited connection backlog, only 17 of 20 cold tabs started in a local comparison. With the larger queue, all 20 started. The HTTP suite also checks the first-visit request burst.
- Advancing a review card used to remove keyboard focus and restart rotation. The browser suite checks arrow focus, pause and resume. It also exercises narrow windows, both color schemes and canceled pointer gestures.
- Compatibility checks compared the 30 public library exports and all eight rendered prompt defaults to the release. Additional comparisons used synthetic vocabulary inputs, ledger filters and quiz sequences. A byte-for-byte CSV comparison caught a field-order change that a value comparison missed.

## Checks by area

| Area | Where the behavior is checked |
| --- | --- |
| UI, design and shared controls | [Appearance and keyboard workflows](../../tests/browser-appearance.cjs), [theme catalogue](../../tests/theme.test.mjs) |
| Vocabulary rules and exchange | [Released library suite](../../test.cjs), [notebook contracts](../../tests/notebook.test.mjs), [study sessions](../../tests/study-session.test.mjs) |
| HTTP, data access and cache behavior | [File revisions, conflicting saves and request validation](../../tests/test_bridge.py), [public asset catalogue](../../tests/test_assets.py) |
| State ownership, failures and retries | [Pending edits and recovery](../../tests/notebook-store.test.mjs), [browser settings and import](../../tests/browser-preferences.test.mjs), [overlapping edits](../../tests/browser-entry-concurrency.cjs) |
| Configuration, credentials and diagnostics | [Launch precedence](../../tests/test_launch.py), [connection state and backup redaction](../../tests/providers.test.mjs), [Codex sign-in, error reporting and shutdown](../../tests/test_codex.py) |
| Directory boundaries, shared tools and build | [JavaScript import and I/O rules](../../tests/architecture.test.mjs), [Python import rules](../../tests/test_architecture.py), [generated graph](dependencies.md), [CI jobs](../../.github/workflows/checks.yml) |

## Acceptance and remaining scope

The baseline passed the original library suite, seven Python tests and a browser journey. At runtime commit `18e4f02`, an independent reviewer built the app from a fresh Git archive and repeated these checks on an Apple silicon Mac.

| Check | Local result |
| --- | --- |
| Locked dependency install and `npm run check` | Generated files matched, the released library suite passed, and all 37 Node tests passed. |
| `python3 -m unittest` | All 21 tests passed, including real loopback HTTP requests. |
| Chromium workflows | Passed against both the source server and the executable extracted from the ZIP. All notebooks were synthetic and external AI replies were simulated. |
| Mac package | Verified the ad hoc signature, all browser resources and the MIT license, then used the native launcher to start, save a notebook and quit. |

The [developer guide](../development.md) lists the commands. Hosted CI and live provider accounts were outside this local run.

The migration queue is closed. The comparison-and-save contract covers one server per notebook and multiple tabs. Entry editing, batch import and quiz completion keep their own save timing. A universal autosave layer would change when a quiz writes grades. Cross-process synchronization and changes to release signing would need a separate product decision.
