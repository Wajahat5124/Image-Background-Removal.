# Image Background Removal

A free online background remover that runs **entirely in the visitor's browser** — images are never uploaded to a server.

**Live tool:** https://imagebackgroundremoval.site/

## How it works

The tool is built on the `@imgly/background-removal` library (ISNet ONNX model, WebAssembly in a Web Worker). The model downloads once from CDN and is cached by the browser; after that, every image is processed locally on the visitor's own device in a few seconds.

Because nothing is uploaded:

- **Private by design** — no copy of any image ever reaches a server; results exist only in the browser tab and are wiped when the tab closes
- **Zero running cost** — no per-image API fees, no server processing
- **Full resolution, no watermark, no sign-up** — unlike the big tools' free tiers
- **Extras** — before/after comparison slider, transparent or custom-colour background, works offline after the first model download
- Soft limit of 10 images per visitor per day (local counter), files up to 12 MB, JPG/PNG/WebP in, transparent PNG out

## What's in this repo

- `ibr-tool/` — the WordPress plugin that powers the tool
  - `ibr-tool.php` — plugin bootstrap; registers the `[ibr_home]` shortcode and enqueues assets only on pages that use it
  - `template.html` — the tool's interface markup
  - `assets/ibr.css` / `assets/ibr-133.js` — styles and the in-browser processing integration
- `site/` — the website's page content: the home-page fragment and the About, Contact, FAQ, Privacy and Terms pages

The ONNX model resource files served with the plugin (from the `@imgly/background-removal` npm package) are not stored in this repository.

## Notes

- The background-removal library is AGPL-licensed by IMG.LY; this project's own code is MIT — see [LICENSE](LICENSE).

## Author

**Wajahat Abbas** — [wajahatabbas.site](https://wajahatabbas.site)
