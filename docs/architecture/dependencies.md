# Browser import graph

Generated from the runtime imports by `npm run architecture:map`. Feature relationships supplied by the application are described in the [ownership map](map.md).

| Module | Direct imports |
| --- | --- |
| [app.js](../../app.js) | [ai-connection.mjs](../../modules/ai-connection.mjs), [browser-preferences.mjs](../../modules/browser-preferences.mjs), [connection-view.mjs](../../modules/connection-view.mjs), [desktop-transport.mjs](../../modules/desktop-transport.mjs), [entry-editor.mjs](../../modules/entry-editor.mjs), [exchange.mjs](../../modules/exchange.mjs), [expression-chat.mjs](../../modules/expression-chat.mjs), [inbox.mjs](../../modules/inbox.mjs), [ledger.mjs](../../modules/ledger.mjs), [notebook-store.mjs](../../modules/notebook-store.mjs), [notebook.mjs](../../modules/notebook.mjs), [portable-preferences.mjs](../../modules/portable-preferences.mjs), [prompts.mjs](../../modules/prompts.mjs), [provider-config.mjs](../../modules/provider-config.mjs), [runtime-defaults.mjs](../../modules/runtime-defaults.mjs), [settings-panel.mjs](../../modules/settings-panel.mjs), [speech.mjs](../../modules/speech.mjs), [study-screen.mjs](../../modules/study-screen.mjs), [study.mjs](../../modules/study.mjs), [ui.mjs](../../modules/ui.mjs) |
| [ai-connection.mjs](../../modules/ai-connection.mjs) | — |
| [browser-preferences.mjs](../../modules/browser-preferences.mjs) | [study.mjs](../../modules/study.mjs), [theme.mjs](../../modules/theme.mjs) |
| [connection-view.mjs](../../modules/connection-view.mjs) | [ui.mjs](../../modules/ui.mjs) |
| [desktop-transport.mjs](../../modules/desktop-transport.mjs) | — |
| [entry-editor.mjs](../../modules/entry-editor.mjs) | [exchange.mjs](../../modules/exchange.mjs), [notebook.mjs](../../modules/notebook.mjs), [prompts.mjs](../../modules/prompts.mjs), [ui.mjs](../../modules/ui.mjs), [usage.mjs](../../modules/usage.mjs) |
| [exchange.mjs](../../modules/exchange.mjs) | [notebook.mjs](../../modules/notebook.mjs) |
| [expression-chat.mjs](../../modules/expression-chat.mjs) | [ui.mjs](../../modules/ui.mjs) |
| [inbox.mjs](../../modules/inbox.mjs) | [notebook.mjs](../../modules/notebook.mjs), [ui.mjs](../../modules/ui.mjs) |
| [ledger.mjs](../../modules/ledger.mjs) | [notebook.mjs](../../modules/notebook.mjs), [speech.mjs](../../modules/speech.mjs), [study.mjs](../../modules/study.mjs), [ui.mjs](../../modules/ui.mjs) |
| [notebook-store.mjs](../../modules/notebook-store.mjs) | [notebook.mjs](../../modules/notebook.mjs) |
| [notebook.mjs](../../modules/notebook.mjs) | [runtime-defaults.mjs](../../modules/runtime-defaults.mjs) |
| [phrases.mjs](../../modules/phrases.mjs) | — |
| [portable-preferences.mjs](../../modules/portable-preferences.mjs) | [notebook.mjs](../../modules/notebook.mjs), [prompts.mjs](../../modules/prompts.mjs), [study.mjs](../../modules/study.mjs), [theme.mjs](../../modules/theme.mjs) |
| [prompts.mjs](../../modules/prompts.mjs) | [notebook.mjs](../../modules/notebook.mjs), [phrases.mjs](../../modules/phrases.mjs) |
| [provider-config.mjs](../../modules/provider-config.mjs) | — |
| [runtime-defaults.mjs](../../modules/runtime-defaults.mjs) | — |
| [settings-panel.mjs](../../modules/settings-panel.mjs) | [prompts.mjs](../../modules/prompts.mjs), [study.mjs](../../modules/study.mjs), [theme.mjs](../../modules/theme.mjs), [ui.mjs](../../modules/ui.mjs) |
| [speech.mjs](../../modules/speech.mjs) | [ui.mjs](../../modules/ui.mjs) |
| [study-screen.mjs](../../modules/study-screen.mjs) | [notebook.mjs](../../modules/notebook.mjs), [prompts.mjs](../../modules/prompts.mjs), [speech.mjs](../../modules/speech.mjs), [study-session.mjs](../../modules/study-session.mjs), [study-view.mjs](../../modules/study-view.mjs), [study.mjs](../../modules/study.mjs), [ui.mjs](../../modules/ui.mjs), [usage.mjs](../../modules/usage.mjs) |
| [study-session.mjs](../../modules/study-session.mjs) | [phrases.mjs](../../modules/phrases.mjs), [prompts.mjs](../../modules/prompts.mjs), [study.mjs](../../modules/study.mjs) |
| [study-view.mjs](../../modules/study-view.mjs) | [notebook.mjs](../../modules/notebook.mjs), [speech.mjs](../../modules/speech.mjs), [study.mjs](../../modules/study.mjs), [ui.mjs](../../modules/ui.mjs), [usage.mjs](../../modules/usage.mjs) |
| [study.mjs](../../modules/study.mjs) | [notebook.mjs](../../modules/notebook.mjs), [phrases.mjs](../../modules/phrases.mjs) |
| [theme.mjs](../../modules/theme.mjs) | — |
| [ui.mjs](../../modules/ui.mjs) | [phrases.mjs](../../modules/phrases.mjs) |
| [usage.mjs](../../modules/usage.mjs) | [notebook.mjs](../../modules/notebook.mjs), [prompts.mjs](../../modules/prompts.mjs), [ui.mjs](../../modules/ui.mjs) |
