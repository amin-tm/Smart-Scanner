Run the portable regression suite with `npm run test:print`.

It covers faint strokes of several widths, noisy/uneven paper, colored stamps,
content touching page edges, B&W and Invert, crop resolution, exact rotations,
paper-relative density, memory bounds, one-time settings migration and JPEG
density metadata without recompression.

For real canvas/worker sampling, start the app preview on port 5194, then provide
a host Playwright installation and browser (override the URL with SCANNER_TEST_URL):

```powershell
$env:PLAYWRIGHT_MODULE = 'C:/path/to/node_modules/playwright'
$env:SCANNER_BROWSER = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
node tests/print-quality/worker-browser.cjs
```

The browser check validates a native 1500×2100 crop inside a
48MP original, odd-size rotations, and antialiasing of a 3× checkerboard reduction.

Print quality keeps native detail up to 600 DPI for the selected paper, bounded
to 36MP output/48MP working pixels. Small originals are not artificially enlarged.
JPG density reflects the actual pixels fitted to the paper. PDF embeds those
exact JPG bytes. HEIC and PDF editing sources use lossless PNG internally.
