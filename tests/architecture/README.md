Run `node scripts/test-architecture.mjs` for desktop bridge and scanner lifecycle
regressions. The scanner suite bundles the actual hook and controls only React
scheduling, worker completion, image decoding, IndexedDB saving and native I/O.
It deliberately completes tasks in the wrong order to catch document-session
races without requiring a browser or image codecs.

Coverage includes:

- Late preview/detection/decode results after reopening the same history page ID.
- Refusing incomplete PDF output instead of silently omitting unreadable pages.
- Added pages, later edits and replacement documents surviving delayed export.
- Durable history before automatic export clearing, with safe save failures.
- Delayed Home saves preserving new documents and subsequent edits.
- Retaining unfinished original sources and resuming decoding/automatic cropping.
- Reopening normalized HEIC sources without redundant conversion.
- Native folder cancellation, error propagation, Unicode names and binary I/O.

Canvas rendering, actual codecs and native Windows behavior remain integration
checks; these tests focus on application state and asynchronous boundaries.

## Optional workspace browser checks

Build and start the application preview on port 5194, then run:

```powershell
$env:PLAYWRIGHT_MODULE = 'C:/path/to/node_modules/playwright'
$env:SCANNER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/architecture/workspace-browser.cjs
```

If Playwright is installed in the project and its Chromium is available, both
environment variables may be omitted. Set `SCANNER_TEST_URL` to use another
preview URL. The test uses an isolated browser context and synthetic document
images; it does not modify existing browser history or local user documents.
Screenshots are saved under `.test-output/architecture-after*.png`.

Coverage includes zoom/pan reset, keyboard comparison, modal focus containment
and restoration, blocked crop shortcuts behind dialogs, crop draft navigation,
keyboard page selection, cancelling clear-all and history deletion, compact
filter access, and viewport overflow checks at 1227, 988, 800 and 390 pixels.

The toolbar checks also cover visible command labels, the fit-relative zoom
readout, crop confirmation labels and PDF/JPG export menu keyboard behavior.

Window-close integration simulates the native close request and verifies that
the UI acknowledges it only after returning home, then reopens the document to
check that unconfirmed manual crop drafts were saved. Native hide/exit remains
a Windows installer integration check.
