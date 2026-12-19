# Cometflow Dubbing Studio

A free, local-first video dubbing studio that runs completely in the browser. Add a video, paste a script, choose one of 28 English voices, and download the video with a new voice track.

**No server. No backend. No database. No API keys. No uploads.** The voice model and the video recorder both run inside the browser tab.

A free tool by **X Studios Ops**. Built by **Pratyush Ranjan Roul**.

- **Repository:** [github.com/X-Studios-ops/Cometflow-Dubbing-Studio](https://github.com/X-Studios-ops/Cometflow-Dubbing-Studio)
- **Version:** 0.2.0
- **Stack:** Vite 8, React 19, TypeScript, kokoro-js 1.2.1 (Kokoro-82M v1.0 ONNX), Transformers.js 3.8.1, Web Audio, Canvas, MediaRecorder
- **Output:** static files in `dist/`, ready for Cloudflare Pages

---

## What it does

1. **Landing page** — dark cinematic introduction, how it works, the full voice cast, privacy details, a plain "Use responsibly" section, and a call to action.
2. **Studio** (`/#/studio`)
   - Upload an **MP4 or WebM** video by click, keyboard or drag and drop. The file extension and browser-reported MIME type must match, and the file must be readable. See [Limits and validation](#limits-and-validation).
   - See a preview, file name, size, duration and resolution. Unreadable or out-of-range files are rejected with a clear message.
   - Paste or type a script (up to 2,500 characters), or load a plain **TXT** file (up to 64 KB). A live counter, word count, rough speech length and too-long error are shown.
   - Pick from **28 voices** built into Kokoro-82M v1.0, with filters for accent and gender, search, style labels and the Kokoro quality grade. Labels are generic, for example **Bella (US, female)**. Every voice can play a short sample line.
   - Adjust **speaking speed** (0.70×–1.40×) and **pitch** (−3 to +3 semitones). Pitch is produced by Cometflow after synthesis (Kokoro has no native pitch setting) and the model speed is adjusted so the chosen timing stays the same.
   - Choose a voice engine: **Lite** (WebAssembly, 8-bit weights, about 92 MB) or **Fast** (WebGPU, full weights, about 326 MB, experimental, runs in a worker).
   - Press **Generate dub** and watch real progress: model download, sentence-by-sentence speech, then real-time video recording.
   - Preview the finished video in the page and **download** it as WebM (VP9/VP8 + Opus) or MP4 when the browser reports MP4 recording support.
3. **Clear, honest states** — unsupported browser, no WebAssembly, no MediaRecorder, empty or wrong file types, files over the limits, unreadable video, empty script, script too long, network/model failures, no audio produced, and cancelled jobs all show a plain message. Nothing pretends to have worked.

**Not included in v1:** automatic transcription ("auto script"). Browsers still do not offer a reliable, free, on-device way to transcribe arbitrary video audio, and a full Whisper model is too heavy for this version. The script panel says this clearly. Manual scripts keep the app dependable.

### New in 0.2.0

- Credit line "By Pratyush Ranjan Roul" on the landing footer and in the studio.
- Premium motion: hero reveal, staggered scroll reveals, button press feedback, landing ↔ studio crossfade, gentle progress and result transitions, and one light background drift. All of it respects `prefers-reduced-motion`; background drift is off on phones.
- Plain "Use responsibly" guidance and synthetic-voice labels on the landing page and in the studio.
- Strict file validation for video and TXT script files, hard size and duration limits, and safe download file names.
- Security headers for Cloudflare Pages, including a tested Content-Security-Policy.
- **Fast fallback fixed:** if the WebGPU Fast engine fails, its worker is stopped and Lite finishes the same job in the same session, with a one-line notice. No page reload is needed.

---

## How it runs

Everything happens on the user's device:

| Step | What happens | Browser APIs |
| --- | --- | --- |
| Load voice engine | `kokoro-js` lazy-loads when speech is first needed, then fetches Kokoro-82M from Hugging Face. Lite runs on the main thread. Fast runs in a dedicated Web Worker. | dynamic `import()`, Web Worker, Cache Storage, WebAssembly or WebGPU |
| Text to speech | The script is split into sentence-sized chunks (220 character target), each synthesized by Kokoro at 24 kHz, then joined with short pauses | ONNX Runtime Web |
| Pitch + levels | Pitch is shifted by resampling; samples are checked for silence and clamped | typed arrays |
| Preview sample | Mono 16-bit WAV is built in memory and played in an `<audio>` element | Blob URL, Web Audio |
| Video export | A hidden `<video>` plays the source file; frames are drawn to a canvas at up to 1920 px on the long edge while the generated speech plays into the same stream. `MediaRecorder` records picture and new audio together. No original audio is mixed in. | Canvas `captureStream`, Web Audio `MediaStreamDestination`, `MediaRecorder` |
| WebM duration fix | MediaRecorder omits duration from the WebM header, so `fix-webm-duration` adds it back. The result is seekable and shows the correct length. | `fix-webm-duration` |
| Offline shell | A small service worker caches the app shell and hashed assets in production builds | Service Worker, Cache Storage |

There is **no ffmpeg.wasm** and no server-side step. The trade-off is that export happens in **real time**: a one-minute video takes about one minute to record, and the tab must stay in the foreground.

The app uses hash routing (`#/studio`), so it works on any static host without rewrite rules. `public/_redirects` is included as well.

---

## Quick start

Requirements: **Node.js 22.12 or newer** (see `.nvmrc`) and npm.

```bash
npm install
npm run dev        # local dev server, http://localhost:5173
npm run typecheck  # TypeScript checks
npm test           # 92 unit tests (Vitest)
npm run build      # type check + production build into dist/
npm run preview    # serve the production build locally
```

Model files are **not** in this repository. The first time speech is generated, the browser downloads the model from Hugging Face and the ONNX runtime from jsDelivr. Both are cached after that.

### Build output (measured for 0.2.0)

| File | Size | Compressed for transfer |
| --- | --- | --- |
| `index.html` | 1.7 KB | 0.8 KB |
| Main JS (`assets/index-*.js`) | 318 KB | 98.3 KB |
| CSS (`assets/index-*.css`) | 62 KB | 15.2 KB |
| Fonts needed on first visit (Latin WOFF2) | ~155 KB | already compressed |
| **First visit total** | — | **about 270 KB** |
| Lazy speech chunk (`assets/kokoro-*.js`), loaded on first Lite sample or dub | 2.17 MB | 903 KB |
| Fast worker chunk (`assets/fastTts.worker-*.js`), loaded only when Fast is chosen | 2.22 MB | — |

The build output folder is about **4.9 MB**. The 21.6 MB ONNX runtime is deliberately **not** copied into the build (see `vite.config.ts`); it is loaded lazily from jsDelivr when speech starts. The Fast worker chunk is also loaded only when the user selects Fast.

---

## Voice model, voices and real download sizes

**Model:** [Kokoro-82M v1.0 ONNX](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (`onnx-community/Kokoro-82M-v1.0-ONNX`), an 82-million-parameter open TTS model by hexgrad, run through `kokoro-js` 1.2.1 and Transformers.js 3.8.1.

**Voices:** all **28 English voices** included in kokoro-js 1.2.1 — 20 American (11 female, 9 male) and 8 British (4 female, 4 male). All voices are synthetic and do not depict a real person. Names are generic voice labels (for example "Bella (US, female)"), not real people, brands or companies. No other languages are available in this build. Each voice's `.bin` file is about 0.5 MB and is downloaded and cached separately (Cache Storage `kokoro-voices`) the first time that voice is used.

| Engine | Backend | Weights | Model file | Other first-run downloads | Approx. network on first speech |
| --- | --- | --- | --- | --- | --- |
| **Lite** (default) | WebAssembly (SIMD) | 8-bit (`q8`) | `model_quantized.onnx`: **92,361,116 bytes (92.36 MB)**, no compression | voice 0.52 MB + tokenizer ~4 KB + lazy JS chunk 0.90 MB gzip + ONNX runtime | **about 97 MB** |
| **Fast** (experimental) | WebGPU | 32-bit (`fp32`) | `model.onnx`: **325,532,232 bytes (325.5 MB)** | same runtime, voice and tokenizer (worker JS is loaded first) | **about 330 MB** |

The ONNX runtime file is `ort-wasm-simd-threaded.jsep.wasm`: **21,596,019 bytes uncompressed**, served Brotli-compressed from jsDelivr at **2,988,171 bytes (~3.0 MB)** on the wire, plus a 44 KB `.mjs` loader (about 14 KB compressed). The UI quotes the uncompressed asset size (~22 MB).

Where things come from:

- `https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/...` — model weights, tokenizer, config, voice `.bin` files (redirects may go to `*.hf.co` or `*.xethub.hf.co`).
- `https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.8.1/dist/...` — ONNX runtime WASM and its JS loader.
- Your own static host — HTML, CSS, JS, fonts, favicon, worker.

### Fast engine and fallback

The Fast engine loads 8-bit-free `fp32` weights on WebGPU. On the cloud Chromium test machine (Linux, WebGPU adapter available), Fast **downloaded and loaded** the 325.5 MB model, but inference failed inside the WebGPU backend with engine error `438079896`. The failure also damaged speech generation for later calls in the same main-thread JavaScript context, so a plain in-tab retry was not enough.

The fix: Fast now runs in its own Web Worker.

- If the Fast worker fails to **start**, Cometflow stops it and loads Lite through the normal load fallback.
- If Fast loads but fails to **speak**, `generateSpeechWithFallback` stops the Fast worker (releasing its model and WebGPU state), then loads and runs Lite on the main thread for the same script. The radio switches to Lite and a one-line notice appears: **"Fast could not generate speech here, so Cometflow switched to Lite for this session."**
- The same script is retried automatically. No page reload is needed.
- Cancellation and ordinary silence errors are not retried on Lite.

On the cloud Chromium machine the same-session fallback was verified with the real models for both a voice sample and a full dubbed video. Fast itself still fails on that machine's WebGPU adapter, so **Lite is the tested, recommended path**.

### Offline behaviour

- The app shell, hashed JS/CSS/fonts are cached by `public/sw.js` after the first production visit.
- Model, tokenizer and config files are cached by Transformers.js in Cache Storage (`transformers-cache`).
- Voice files are cached by `kokoro-js` in Cache Storage (`kokoro-voices`).
- The ONNX runtime comes from jsDelivr and relies on the browser's normal HTTP cache.

So after one successful online run, reloading and generating speech again **may work offline**, but this depends on the browser keeping those caches and is not guaranteed. Private/incognito windows and storage pressure can clear them. Offline reload has not been verified on a real device; see the testing section.

---

## Limits and validation

| Input | Limit | What is checked |
| --- | --- | --- |
| Video format | MP4 (`.mp4`, `video/mp4`) or WebM (`.webm`, `video/webm`) only | Extension **and** MIME type must both be allowed and must match each other |
| Video size | Minimum 1 byte; hard maximum **1 GB** | Empty files rejected; over 1 GB rejected with the file size; files over **300 MB** show a warning |
| Video duration | **1 second to 10 minutes** | Checked from the loaded metadata; unreadable/NaN lengths and out-of-range clips are rejected and removed |
| Video readability | Must load metadata in the browser | A decode error rejects the file with a plain message |
| Script text | **2,500 characters** (about 350–420 words) | Live counter, error with exact overage, at least one speakable word |
| Script TXT file | Plain `.txt` (`text/plain`), non-empty, maximum **64 KB** and **2,500 characters** | Extension and MIME type, size, readable UTF-8 text, no binary control characters, word check, character limit |
| Download name | Safe by construction | Folder paths, control characters, `\ / : * ? " < > \|`, leading/trailing dots, Windows reserved device names and overlong names are removed or replaced; falls back to `cometflow` |

Rejected video files are not kept in the preview. A rejected script TXT file leaves the existing text in the box unchanged. Nothing is sent to a server during validation.

---

## Security, privacy and responsible use

### Voices are synthetic

Every voice is generated by an AI model. None is a recording of a real person. The app does not use real brand logos, celebrity names, politician names or company names as voices. Voice labels stay generic and descriptive.

### Use responsibly

The landing page has a **Use responsibly** section, and the studio shows a short note above the workspace. In plain words:

- Voices are synthetic. Do not use a dub to impersonate or mislead anyone.
- Use only videos and scripts you have the right to use. You are responsible for having permission for the footage and the words.
- Nothing is uploaded. Your video and script stay in the browser tab.

### Privacy

- Your video is read with a Blob URL inside the tab and never sent anywhere. There is no upload endpoint in this code.
- Your script is processed only by the model running in your browser.
- No accounts, no API keys, no analytics library and no tracking script were added by this project. The app's CSP also blocks third-party scripts by default.
- The model is fetched from Hugging Face and the speech runtime from jsDelivr. Those are the only third-party requests the app makes. (Hosting providers and CDNs may keep their own standard request logs.)

### Security headers (`public/_headers`)

Cloudflare Pages reads `public/_headers` (copied to `dist/_headers`) and applies these headers to every response:

| Header | Value / purpose |
| --- | --- |
| `Content-Security-Policy` | `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval' https://cdn.jsdelivr.net`; `style-src 'self' 'unsafe-inline'`; `font-src 'self' data:`; `img-src 'self' data:`; `media-src 'self' blob:`; `connect-src 'self' https://huggingface.co https://*.hf.co https://*.xethub.hf.co https://cdn.jsdelivr.net`; `worker-src 'self'`; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'none'`; `upgrade-insecure-requests` |
| `X-Content-Type-Options` | `nosniff` |
| `X-Frame-Options` | `DENY` (frame protection; also `frame-ancestors 'none'`) |
| `Referrer-Policy` | `strict-origin-when-cross-origin` |
| `Permissions-Policy` | Blocks accelerometer, camera, display capture, geolocation, gyroscope, magnetometer, microphone, payment and USB |
| `Cross-Origin-Opener-Policy` | `same-origin` |
| `Strict-Transport-Security` | `max-age=31536000; includeSubDomains` |

Notes on the policy:

- `'wasm-unsafe-eval'` is required to compile WebAssembly. The policy does **not** allow `'unsafe-eval'` and does **not** allow `'unsafe-inline'` scripts.
- `'unsafe-inline'` is allowed for **styles only**, because progress-bar widths and React use inline style attributes.
- `data:` fonts are allowed because one bundled font source uses a data URI.
- `blob:` is allowed for media (video preview, result and speech WAV) and not for scripts. Workers must be same-origin files.
- Only Hugging Face model hosts and jsDelivr are allowed for `connect-src`, plus same-origin. No analytics or tracker host is allowed.
- If you later turn on a separate analytics product, the CSP will block it until you deliberately change the policy.

The existing cache rules stay below the security block: `/sw.js` is `no-cache`, `/assets/*` is immutable for one year, and `/favicon.svg` is cached for one day.

---

## Browser support

| Capability | Needed for | Status |
| --- | --- | --- |
| JavaScript, ES2022 modules | Whole app | Required |
| WebAssembly (SIMD recommended) | All speech generation | Required. Missing → clear error, controls disabled |
| Web Workers | Fast engine (Lite fallback is automatic if the worker cannot start) | Required for Fast only |
| WebGPU | Fast engine only | Optional. Missing → Fast card disabled, Lite runs on WASM |
| `MediaRecorder` + `HTMLCanvasElement.captureStream` + a supported recording MIME type | Video export | Required for Generate dub. Missing → warning banner, export button off; voice samples still work |
| `MediaRecorder` codec support | Output format | Prefers WebM (VP9 + Opus, then VP8 + Opus, then plain WebM); falls back to MP4 (H.264 + AAC) only if the browser reports support |
| AudioContext, Blob URLs, `URL.createObjectURL` | Audio preview and downloads | Required |
| View Transitions API | Smooth landing ↔ studio crossfade | Optional. A CSS route entrance is used when it is missing |
| Service Worker | Offline app shell | Optional, production only |

The studio checks capabilities at runtime and never offers a button that cannot work. It was built and tested in desktop Chromium. Firefox, Safari, iOS and Android still need real-device testing.

---

## Deploy to Cloudflare Pages

The site is plain static files. No Functions, no `_worker.js`, no server runtime.

### Option A — connect the Git repository (recommended, no secrets in GitHub)

In the Cloudflare dashboard: **Workers & Pages → Create → Pages → Connect to Git**, pick `X-Studios-ops/Cometflow-Dubbing-Studio`, then use:

| Setting | Value |
| --- | --- |
| Framework preset | Vite (or None) |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | leave empty (repository root) |
| Environment variable | `NODE_VERSION` = `22.12.0` (or newer 22.x) |

Every push to the production branch builds and deploys. `dist/` already contains `_headers`, `_redirects`, `sw.js`, `favicon.svg` and `robots.txt` from `public/`.

### Option B — deploy from your computer with Wrangler

```bash
npm run build
npx wrangler pages deploy dist --project-name=cometflow-dubbing-studio
```

Wrangler asks you to log in to Cloudflare the first time. You can create the Pages project in the dashboard first, or let Wrangler create it. Cloudflare Pages applies `dist/_headers` after deploy.

### Option C — GitHub Actions workflow (included)

The workflow is [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml).

- On every push and pull request it runs `npm ci`, `npm run typecheck`, `npm test` and `npm run build`, then uploads `dist` as a workflow artifact.
- On a push to `main` (or a manual run on `main`), it also deploys `dist/` with `wrangler pages deploy` **only if both secrets exist**:
  - `CLOUDFLARE_API_TOKEN` — a Cloudflare API token with **Cloudflare Pages: Edit** permission
  - `CLOUDFLARE_ACCOUNT_ID` — your Cloudflare account ID
- Optional repository **variable** (not a secret): `CLOUDFLARE_PAGES_PROJECT`. If it is not set, the workflow uses `cometflow-dubbing-studio`.

Add the secrets under **GitHub → Settings → Secrets and variables → Actions**. No keys or account IDs are stored in this repository. If the secrets are missing, the build still passes and the deploy job is skipped with a notice.

**Deploy status at publish time:** Cloudflare credentials were not available in this workspace, so the deploy job is gated and was not run. Create the Pages project in the Cloudflare dashboard, add the two secrets, and push to `main` (or run the workflow manually) to publish.

Create the Pages project once in the Cloudflare dashboard before the first Action deploy, unless your token allows Wrangler to create it. Use either Git integration **or** the Action deploy, not both on the same project.

---

## Honest limits

- **English only.** 28 voices across US and UK English. Other languages are not supported by this build of kokoro-js.
- **No automatic transcription.** You need the script. Limit: 2,500 characters per dub (about 350–420 words). A 2,500-character script can take many minutes on Lite; the limit protects users from starting a job that never seems to end.
- **Real videos are capped at 1 GB and 10 minutes.** These are hard limits. Export is real-time recording and a Blob URL holds the whole file in memory, so large clips can still run out of memory on phones.
- **Lite is slow.** Plan for roughly 2–4× the speech length on a typical laptop and longer on phones.
- **Fast is experimental.** It needs WebGPU and a Web Worker, downloads about 326 MB, and failed inference on the cloud Chromium test machine. The same-session Lite fallback works and is verified, but if Fast fails, that dub runs on Lite and may add a 97 MB Lite download if Lite is not cached yet.
- **Export is real-time recording.** A 1-minute video takes about 1 minute. Keep the tab visible; switching tabs or locking a phone can pause or interrupt canvas capture. There is no background export.
- **Output is re-encoded, not remuxed.** Picture quality is capped at 1920 px on the long edge and 30 fps capture, with a lower bitrate than the source. The original audio track is replaced, not mixed or lowered.
- **WebM first.** On Chromium and Firefox the output is WebM (VP9/VP8 + Opus). MP4 export only exists for browsers that report MP4 recording support. Playback support for the output follows the browser and device.
- **Speech starts at 0:00 and replaces the original audio for the whole video.** There is no timeline, no per-line timing and no lip-sync. If the speech is longer than the video, it is cut at the end; if it is shorter, the rest of the video is silent. Both cases are flagged in the interface.
- **Pitch is post-processing.** ±3 semitones changes formants and can sound cartoonish at the extremes. It is not native voice pitch control.
- **No noise removal, voice cloning, subtitles or multi-speaker turns.** One voice per dub.
- **Offline is best-effort.** The service worker caches the shell; the model and runtime rely on browser caches. Not guaranteed after storage eviction.
- **Validation is client-side only.** It stops mistakes and obvious abuse in the interface, but a static app cannot enforce anything on a user's own copy of the files. Do not use it to break the law or others' rights.
- **Keyboard paths and focus handling were checked, but a full screen-reader pass was not done.**

---

## Testing and verification

What was actually run for version 0.2.0 (December 2026, cloud Linux workspace):

### Automated checks — all passed

```text
npm run typecheck   → exit 0
npm test            → 8 test files, 92 tests passed
npm run build       → exit 0, dist/ about 4.9 MB
```

The unit tests cover:

- File validation: video extension + MIME matching, empty files, unsupported types, the 1 GB limit, the 300 MB warning threshold, the 1 second–10 minute duration range, TXT script type/size checks, UTF-8 text normalisation, binary junk, wordless text and the 2,500-character limit.
- Safe download names: path traversal, Windows paths, unsafe punctuation, control characters, reserved device names, long names and empty inputs.
- Fast fallback logic: a real engine error from Fast stops Fast and finishes the same speech job on Lite; Fast success does not touch Lite; silence and other non-engine errors are not retried; cancellation is passed through and never triggers a retry on Lite; Lite load failure and Lite speak failure produce clear combined errors; cancellation during Lite is preserved.
- Existing logic: sentence splitting (abbreviations, decimals, quotes, long-sentence wrapping), script validation and estimates, audio joining, pitch shifting and speed compensation, sample sanitising, WAV header/sample encoding, download-progress aggregation, output format selection, export-size fitting, formatting helpers, the 28-voice catalogue and generic voice labels.

### Real browser checks — headless Chromium via Playwright (cloud browser)

Production files served locally with `_headers` applied, tested at 1440×1000 and 390×844, plus reduced-motion emulation.

- **Landing page:** "By Pratyush Ranjan Roul" is in the footer; "Use responsibly", synthetic voices, rights and no-upload notes are present; no age wording appears near the credit. No horizontal overflow at 390 px (scroll width 375 px).
- **Motion:** hero elements animate with `hero-rise`; at desktop width the aurora drift and ticker run; below-the-fold voice cards start hidden and reveal with `reveal-up` after scrolling into view. With `prefers-reduced-motion: reduce`, hero, aurora, ticker, reveal and voice-card animations compute to `none`, and content is visible (opacity 1, no transform). Screenshots of desktop landing, mobile landing, the mobile responsibility section, the mobile footer, studio mobile and the studio result were reviewed.
- **Studio:** credit line, responsible-use note, "Load TXT" control and "Heart (US, female)" style labels are shown. The video preview and all controls render without overflow on mobile.
- **Lite engine (WASM, q8), real models:** samples and a full dub work (see 0.1.0 results below); a fresh Fast-failure run in 0.2.0 finished on Lite through the worker fallback.
- **Fast fallback (the required fix):** with fresh caches, Fast was selected and **Play sample** was pressed. The Fast worker loaded the 325.5 MB fp32 model, failed during speech generation, was terminated, and Lite loaded and produced audio in the **same session** (21 s total, including both fresh downloads). The engine radio changed to Lite, the sample status read "Sample ready for Heart at 1.00×.", the audio was playable (4.32 s), and the notice read **"Fast could not generate speech here, so Cometflow switched to Lite for this session."** The CSP was active during this run.
- **Full dub after fallback:** the same page then ran a full dub on Lite without reload. Speech generated, the 4 s 640×360 MP4 was recorded, the result panel showed 810.82 KB, 640×360, 4 s, WebM VP9 + Opus; the result video had a finite 4 s duration; clicking download fired a browser download event with the file name **`sample-dub-heart.webm`** and no failure.
- **File validation in the real UI:**
  - TXT: valid file loaded with normalised line endings and a success note; PDF file rejected; `.txt` with `application/octet-stream` rejected; empty TXT rejected; 2,501-character TXT rejected with "2,501 characters. The limit is 2,500 characters."; the box kept its previous text after a rejected file.
  - Video: `.exe` rejected with "not supported"; `.mp4` reporting `video/webm` rejected with a name/type mismatch; empty `.mp4` rejected; a real 10:01 MP4 was rejected with the duration and limit, and the preview was removed; a real 0.5 s MP4 was rejected as shorter than 1 second; random bytes named `.mp4` were rejected with the "could not open this video" error and removed.
- **CSP and security headers:**
  - `curl -I` against a local static server that reads `dist/_headers` confirmed the full CSP, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and `Strict-Transport-Security` on the HTML, and `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`.
  - The Freebuff preview proxy replaces document security headers (it needs the page in an iframe) and injects its own Cloudflare Insights beacon, so browser tests could not observe the document headers directly. The identical CSP was therefore injected into the test document as a `<meta http-equiv="Content-Security-Policy">` (a meta policy ignores only `frame-ancestors`, which remains a header on Pages). With that policy active:
    - an inline `<script>` was blocked (`script-src-elem`, "inline");
    - `fetch('https://example.com/')` was blocked (`connect-src`);
    - landing, fonts, the Fast worker, Hugging Face model downloads, the jsDelivr runtime, Lite WASM, speech synthesis, blob video preview, export and download all worked;
    - the only blocked request during those flows was the preview proxy's own `static.cloudflareinsights.com` beacon. No app script, model host or worker was blocked. `font-src` was widened to include `data:` after the test found one bundled font source using a data URI.
  - **Limit of this test:** `frame-ancestors 'none'` and `X-Frame-Options: DENY` were confirmed in the header output but were not exercised in a deployed browser, because the preview proxy strips them. They will apply on Cloudflare Pages or any host that serves `_headers` without rewriting it.

### 0.1.0 browser results still valid

- Landing and studio at 1440×1000 and 390×844 had no horizontal overflow.
- Lite sample for Bella generated and played (4.79 s, 24 kHz WAV). A full Heart dub of the 4 s 640×360 MP4 produced a WebM of 830,529 bytes that decoded as 4.0 s with 640×360 video and 4.02 s of Opus audio, peak 0.46, not silent; the WebM duration was finite (4.0 s), and the file played in the result player.
- WebM upload preview worked (3.008 s, 640×360). No-video and 2,501-character text errors showed and moved focus. Voice filter "UK male" returned 4 voices; empty search showed a clear button and restored all 28.

### Not tested yet

- **Real phones and tablets:** iOS Safari, Android Chrome, iPadOS, low-memory phones. The 390 px checks used desktop Chromium, not a phone. Mobile browsers may pause audio or canvas capture when the screen locks or the tab is hidden. Real-device tests should cover: upload from the photo library/files app, a 30–60 s portrait clip, screen lock during export, download saving to Files/Photos, and the ~97 MB first Lite run on mobile data.
- **Firefox and Safari** on desktop or mobile, including their MediaRecorder codecs and the MP4 export path.
- **Fast engine succeeding on physical WebGPU hardware.** Only its failure and the Lite fallback were observed on the cloud Linux Chromium adapter.
- **The worker-start failure path in a browser.** It is handled by the same load fallback code, but only the generation-failure path was exercised in a real browser.
- **Cloudflare Pages deployment and the GitHub Actions run.** Cloudflare secrets are not set here; the workflow is gated. The CSP was not observed from a real Cloudflare Pages response.
- **Offline reload** after one successful online run.
- **Real large files** above 300 MB or near 1 GB, 4K and portrait videos, and real disk use of the downloaded file.
- **Cancel** during a long speech or export, and leaving the page mid-job.
- **The downloaded file in an external player or ffprobe** — files were inspected inside the browser (Web Audio decode, playback, byte and download-event checks), not with a desktop player.
- **A screen-reader pass** and a full keyboard-only run through every control.
- **Real phone network conditions** and the actual battery cost of animations on low-end phones.

---

## Project structure

```text
.
├─ .github/workflows/deploy.yml   Build + gated Cloudflare Pages deploy
├─ index.html
├─ public/
│  ├─ _headers                   CSP, security headers and cache rules (Cloudflare Pages format)
│  ├─ _redirects                 SPA fallback (hash routing works without it)
│  ├─ favicon.svg
│  ├─ robots.txt
│  └─ sw.js                      App-shell service worker
├─ src/
│  ├─ App.tsx                    Hash route: landing or studio, with route transition frame
│  ├─ main.tsx                   Fonts, CSS, React mount, service worker registration
│  ├─ components/
│  │  ├─ Brand.tsx, Icons.tsx
│  │  ├─ Landing.tsx             Landing page, scroll-reveal observer, responsible-use section
│  │  ├─ Studio.tsx              Studio state, validation UI and workflow
│  │  └─ VoicePicker.tsx         28-voice filter, search and radio grid with generic labels
│  ├─ data/voices.ts             Voice catalogue, labels and synthetic sample lines
│  ├─ hooks/useHashRoute.ts      Hash routing + optional View Transitions crossfade
│  ├─ lib/
│  │  ├─ audio.ts                Chunk joining, pitch resampling, WAV encoding, level checks
│  │  ├─ capabilities.ts         Browser checks and export MIME selection
│  │  ├─ files.ts                Video/TXT validation, size and duration limits
│  │  ├─ format.ts               Size, time and safe file-name helpers
│  │  ├─ script.ts               Script validation, sentence splitting, estimates
│  │  ├─ tts.ts                  Engine loading, download tracker, speech generation, worker client, fallback
│  │  └─ video.ts                Real-time canvas + audio recording, WebM duration fix
│  ├─ workers/
│  │  └─ fastTts.worker.ts       Isolated WebGPU Fast engine; terminated on failure
│  └─ styles/                    base.css, landing.css, studio.css
├─ tests/                        Vitest unit tests (8 files, 92 tests)
├─ vite.config.ts
├─ package.json / package-lock.json
├─ tsconfig.json
└─ README.md
```

`test-assets/` (generated sample videos, long/short test clips and screenshots), `preview.log` and `preview.pid` are local test files and are git-ignored. No models, keys or generated builds are committed.

---

## Credits and licenses

- **Cometflow Dubbing Studio** by **X Studios Ops**. Built by **Pratyush Ranjan Roul**.
- **Kokoro-82M** by hexgrad — model weights and voice files, Apache-2.0. Voices and grades follow the [Kokoro model card](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX).
- **kokoro-js** 1.2.1 by hexgrad / Xenova — Apache-2.0.
- **Transformers.js** (`@huggingface/transformers`) 3.8.1 and **ONNX Runtime Web** — Apache-2.0 / MIT.
- **fix-webm-duration** 1.0.6 — MIT.
- **Fonts** via Fontsource: Bricolage Grotesque, Instrument Sans, Instrument Serif, JetBrains Mono — SIL Open Font License 1.1.
- © 2026 X Studios Ops. Cometflow Dubbing Studio.
