import { useEffect, useRef, type CSSProperties } from "react";
import { voiceGroups } from "../data/voices";
import { decorativeWaveHeights } from "../lib/audio";
import { BrandMark, BrandWordmark } from "./Brand";
import {
  ArrowIcon,
  ArrowUpRightIcon,
  CheckIcon,
  FilmIcon,
  LockIcon,
  PlayIcon,
  SparkleIcon,
  UploadIcon,
} from "./Icons";

const WAVE_HEIGHTS = decorativeWaveHeights(46);

const TICKER_ITEMS = [
  "DUB IT IN YOUR BROWSER",
  "28 ENGLISH VOICES",
  "SYNTHETIC VOICES",
  "NO UPLOADS. EVER.",
  "FREE TO USE",
  "OPEN-SOURCE MODEL",
  "MP4 + WEBM",
];

const STEPS = [
  {
    number: "01",
    kicker: "Bring the picture",
    title: "Drop in your video",
    body: "Pick an MP4 or WebM file up to 1 GB and 10 minutes. It stays on this device, so there is no upload bar and no server limit. A preview shows exactly what you are working with.",
    icon: UploadIcon,
  },
  {
    number: "02",
    kicker: "Write the words",
    title: "Paste your script",
    body: "Paste or type the words you want spoken, up to 2,500 characters per dub. Split it into short scenes or tell the whole story in one go.",
    icon: FilmIcon,
  },
  {
    number: "03",
    kicker: "Hear the change",
    title: "Pick a voice. Press generate.",
    body: "Choose from 28 English voices, tune the speed, and let the local model speak. Then record the new audio over your video and download the result.",
    icon: PlayIcon,
  },
];

export function Landing() {
  const groups = voiceGroups();
  const rootRef = useRef<HTMLDivElement>(null);

  // Reveal sections and voice cards as they scroll into view. Content stays
  // visible when motion is reduced or IntersectionObserver is unavailable.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>("[data-reveal]"));
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduceMotion || typeof IntersectionObserver === "undefined") {
      items.forEach((item) => item.classList.add("is-revealed"));
      return;
    }
    root.classList.add("reveal-ready");
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-revealed");
          observer.unobserve(entry.target);
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );
    items.forEach((item) => observer.observe(item));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="landing" id="top" ref={rootRef}>
      <a className="skip-link" href="#main">
        Skip to content
      </a>

      <header className="site-header">
        <div className="container header-inner">
          <a className="brand" href="#top" aria-label="Cometflow home">
            <BrandMark />
            <BrandWordmark />
          </a>
          <nav className="site-nav" aria-label="Main navigation">
            <a href="#how">How it works</a>
            <a href="#voices">Voices</a>
            <a href="#privacy">Privacy</a>
          </nav>
          <a className="btn btn-primary btn-small header-cta" href="#/studio">
            Open studio
            <ArrowUpRightIcon size={16} />
          </a>
        </div>
      </header>

      <main id="main">
        {/* ------------------------------------------------ HERO */}
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-aurora" aria-hidden="true" />
          <div className="container hero-grid">
            <div className="hero-copy">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Free · Private · Runs in your browser
              </p>
              <h1 id="hero-title" className="hero-title">
                Give every video
                <span className="hero-title-em">a new voice.</span>
              </h1>
              <p className="hero-lede">
                Cometflow dubs your video with a studio-style AI voice, right here in your browser. Paste a
                script, pick a voice, and download the finished cut. Your footage never leaves your device.
              </p>
              <div className="hero-actions">
                <a className="btn btn-primary btn-large" href="#/studio">
                  Dub a video — it&apos;s free
                  <ArrowIcon size={19} />
                </a>
                <a className="btn btn-ghost btn-large" href="#how">
                  See how it works
                </a>
              </div>
              <dl className="hero-facts" aria-label="Cometflow at a glance">
                <div>
                  <dt>28</dt>
                  <dd>built-in voices</dd>
                </div>
                <div>
                  <dt>0</dt>
                  <dd>bytes uploaded</dd>
                </div>
                <div>
                  <dt>82M</dt>
                  <dd>open model parameters</dd>
                </div>
                <div>
                  <dt>$0</dt>
                  <dd>to use, forever</dd>
                </div>
              </dl>
              <p className="hero-footnote">
                <CheckIcon size={15} /> No sign-up <span aria-hidden="true">·</span> No API keys{" "}
                <span aria-hidden="true">·</span> Synthetic voices <span aria-hidden="true">·</span> No catch
              </p>
            </div>

            <div className="hero-stage" aria-hidden="true">
              <div className="stage-glow" />
              <div className="orbit orbit-a" />
              <div className="orbit orbit-b" />

              <article className="video-frame">
                <div className="frame-bar">
                  <span className="frame-rec">
                    <i />
                    DAWN PATROL · SHORT FILM
                  </span>
                  <span className="frame-time">00:42</span>
                </div>
                <div className="frame-screen">
                  <svg className="scene-art" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" focusable="false">
                    <defs>
                      <linearGradient id="cf-sky" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#0e0c24" />
                        <stop offset="0.42" stopColor="#3a2049" />
                        <stop offset="0.72" stopColor="#a8494f" />
                        <stop offset="1" stopColor="#f0925f" />
                      </linearGradient>
                      <radialGradient id="cf-sun-glow" cx="0.5" cy="0.5" r="0.5">
                        <stop offset="0" stopColor="#ffe4b0" stopOpacity="0.95" />
                        <stop offset="0.45" stopColor="#ff9f68" stopOpacity="0.55" />
                        <stop offset="1" stopColor="#ff7a59" stopOpacity="0" />
                      </radialGradient>
                      <linearGradient id="cf-trail" x1="52" y1="286" x2="540" y2="60" gradientUnits="userSpaceOnUse">
                        <stop offset="0" stopColor="#7ce8dd" stopOpacity="0" />
                        <stop offset="0.35" stopColor="#7ce8dd" stopOpacity="0.55" />
                        <stop offset="0.7" stopColor="#ffd089" />
                        <stop offset="1" stopColor="#fff6e4" />
                      </linearGradient>
                      <linearGradient id="cf-far" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#37224b" />
                        <stop offset="1" stopColor="#19152f" />
                      </linearGradient>
                      <linearGradient id="cf-mid" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0" stopColor="#191631" />
                        <stop offset="1" stopColor="#0d0d1a" />
                      </linearGradient>
                    </defs>
                    <rect width="640" height="360" fill="url(#cf-sky)" />
                    {[
                      [64, 48, 1.4], [128, 92, 1], [212, 34, 1.2], [298, 74, 0.9], [352, 28, 1.3],
                      [470, 92, 1], [512, 36, 1.5], [592, 110, 1], [256, 122, 0.8], [150, 152, 0.8],
                      [430, 148, 0.8], [604, 58, 1.1],
                    ].map(([cx, cy, r], index) => (
                      <circle key={index} cx={cx} cy={cy} r={r} fill="#fff4df" opacity={0.78 - (index % 3) * 0.2} />
                    ))}
                    <circle cx="428" cy="214" r="150" fill="url(#cf-sun-glow)" />
                    <circle cx="428" cy="214" r="56" fill="#ffd9a0" />
                    <circle cx="428" cy="214" r="56" fill="#ff8c5e" opacity="0.25" />
                    <path d="M0 262 70 238 134 252 210 214 286 246 360 224 438 250 514 222 584 246 640 230V360H0Z" fill="url(#cf-far)" />
                    <path d="M0 290C88 270 132 252 206 272 280 290 332 258 406 272 480 286 542 262 640 282V360H0Z" fill="url(#cf-mid)" />
                    <path d="M0 318C118 304 208 316 300 306 420 294 518 318 640 300V360H0Z" fill="#080911" />
                    <path d="M52 286C152 152 300 98 540 60" stroke="url(#cf-trail)" strokeWidth="4.5" strokeLinecap="round" fill="none" />
                    <path d="M80 306C190 206 330 152 522 112" stroke="#7ce8dd" strokeOpacity="0.22" strokeWidth="2" strokeLinecap="round" fill="none" />
                    <circle cx="540" cy="60" r="18" fill="#ffe3a8" opacity="0.22" />
                    <circle cx="540" cy="60" r="7" fill="#fff6e4" />
                    <circle cx="352" cy="92" r="3" fill="#ffe3a8" />
                    <circle cx="246" cy="126" r="2.2" fill="#ffd089" />
                    <path d="M0 360V330C54 322 96 330 140 326V360Z" fill="#05060c" />
                  </svg>
                  <span className="frame-badge">
                    <span className="frame-badge-dot" />
                    NOW DUBBING
                  </span>
                  <div className="frame-caption">
                    <span>NEW VOICE · HEART</span>
                    <p>“Every ending is just a trail we haven&apos;t followed yet.”</p>
                  </div>
                </div>
                <div className="frame-progress">
                  <span style={{ width: "38%" }} />
                </div>
              </article>

              <aside className="dub-card">
                <div className="dub-card-head">
                  <span className="mono-label">DUB TRACK</span>
                  <span className="live-pill">
                    <i />
                    Ready
                  </span>
                </div>
                <div className="wave-bars">
                  {WAVE_HEIGHTS.map((height, index) => (
                    <span
                      key={index}
                      style={{ "--h": height } as CSSProperties}
                      className={index < 17 ? "is-played" : ""}
                    />
                  ))}
                </div>
                <div className="dub-card-voice">
                  <span className="voice-avatar">H</span>
                  <div>
                    <strong>Heart</strong>
                    <span>English (US) · Female · Warm</span>
                  </div>
                  <span className="badge-soft">Pick from 28</span>
                </div>
              </aside>

              <div className="float-chip chip-upload">
                <LockIcon size={15} />
                0 bytes uploaded
              </div>
              <div className="float-chip chip-model">
                <span className="chip-spark">
                  <SparkleIcon size={14} />
                </span>
                Kokoro-82M · open source
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ TICKER */}
        <div className="ticker" aria-hidden="true">
          <div className="ticker-track">
            {[0, 1].map((copy) => (
              <div className="ticker-group" key={copy}>
                {TICKER_ITEMS.map((item) => (
                  <span className="ticker-item" key={`${copy}-${item}`}>
                    {item}
                    <SparkleIcon size={16} />
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>

        {/* ------------------------------------------------ HOW IT WORKS */}
        <section className="section" id="how" aria-labelledby="how-title">
          <div className="container">
            <div className="section-head split-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <span className="eyebrow-dot" aria-hidden="true" />
                  How it works
                </p>
                <h2 id="how-title">
                  From raw cut to <em>new voice</em> in three steps.
                </h2>
              </div>
              <p className="section-note">
                No timeline to learn. No plugins to install. Cometflow is one focused page that turns a
                video and a script into a finished dub.
              </p>
            </div>

            <ol className="steps-grid">
              {STEPS.map((step, index) => {
                const Icon = step.icon;
                return (
                  <li
                    className="step-card"
                    key={step.number}
                    data-reveal
                    style={{ "--reveal-delay": `${index * 80}ms` } as CSSProperties}
                  >
                    <div className="step-top">
                      <span className="step-number">{step.number}</span>
                      <span className="step-icon">
                        <Icon size={21} />
                      </span>
                    </div>
                    <p className="step-kicker">{step.kicker}</p>
                    <h3>{step.title}</h3>
                    <p>{step.body}</p>
                  </li>
                );
              })}
            </ol>

            <div className="how-note" data-reveal style={{ "--reveal-delay": "160ms" } as CSSProperties}>
              <span className="how-note-icon">
                <SparkleIcon size={18} />
              </span>
              <p>
                <strong>About the first run:</strong> the voice model downloads once, then your browser
                keeps it. Expect roughly 92 MB for the Lite engine or 326 MB for the Fast engine, plus about
                22 MB for the speech runtime. After that, make as many dubs as you like.
              </p>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ VOICES */}
        <section className="section voices-section" id="voices" aria-labelledby="voices-title">
          <div className="container">
            <div className="section-head split-head" data-reveal>
              <div>
                <p className="eyebrow">
                  <span className="eyebrow-dot" aria-hidden="true" />
                  The cast
                </p>
                <h2 id="voices-title">
                  Meet the <em>28 voices</em>.
                </h2>
              </div>
              <p className="section-note">
                Warm, bright, deep, playful, cinematic. Four accents and two genders, each with its own
                character. Every voice is built into one open model and runs on your device.
              </p>
            </div>

            <div className="voice-groups">
              {groups.map((group, index) => (
                <article
                  className="voice-group"
                  key={group.label}
                  data-reveal
                  style={{ "--reveal-delay": `${index * 90}ms` } as CSSProperties}
                >
                  <header>
                    <h3>{group.label}</h3>
                    <span className="mono-label">
                      {group.voices.length} voice{group.voices.length === 1 ? "" : "s"}
                    </span>
                  </header>
                  <ul>
                    {group.voices.map((voice) => (
                      <li key={voice.id}>
                        <span className="voice-chip-name">{voice.name}</span>
                        <span className="voice-chip-style">{voice.style}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>

            <div className="voices-footer" data-reveal>
              <p>
                All 28 voices speak English: 20 American and 8 British. Every voice is synthetic and does not
                depict a real person. Other languages are not part of this build. You can audition every voice
                with a sample line in the studio.
              </p>
              <a className="btn btn-ghost" href="#/studio">
                Pick your voice
                <ArrowUpRightIcon size={17} />
              </a>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ PRIVACY */}
        <section className="section privacy-section" id="privacy" aria-labelledby="privacy-title">
          <div className="container privacy-grid">
            <div className="privacy-copy" data-reveal>
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Private by architecture
              </p>
              <h2 id="privacy-title">
                Your video never <em>leaves your device.</em>
              </h2>
              <p>
                Most dubbing tools upload your footage to a server. Cometflow does not have a server. The
                page, the voice model and the video recorder all run inside your browser tab.
              </p>
              <p>
                The only thing that comes from the internet is the open-source model, once. After that, your
                words and your footage stay with you.
              </p>
              <a className="text-link" href="#/studio">
                Open the studio <ArrowIcon size={17} />
              </a>
            </div>

            <div
              className="ledger"
              role="list"
              aria-label="What leaves your device"
              data-reveal
              style={{ "--reveal-delay": "120ms" } as CSSProperties}
            >
              <div className="ledger-row" role="listitem">
                <span className="ledger-key">Your video</span>
                <span className="ledger-value">
                  <strong>Never uploaded</strong>
                  It stays in this browser tab, even while it is being dubbed.
                </span>
              </div>
              <div className="ledger-row" role="listitem">
                <span className="ledger-key">Your script</span>
                <span className="ledger-value">
                  <strong>Never uploaded</strong>
                  The local voice model reads it directly on your device.
                </span>
              </div>
              <div className="ledger-row" role="listitem">
                <span className="ledger-key">Voice model</span>
                <span className="ledger-value">
                  <strong>Downloaded once</strong>
                  Kokoro-82M comes from Hugging Face and its speech runtime from jsDelivr. Your browser caches both for next time.
                </span>
              </div>
              <div className="ledger-row" role="listitem">
                <span className="ledger-key">Accounts &amp; keys</span>
                <span className="ledger-value">
                  <strong>None</strong>
                  No sign-up, no API key, no analytics script, no tracking pixel.
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------ RESPONSIBLE USE */}
        <section
          className="container responsibility"
          id="responsibility"
          aria-labelledby="responsibility-title"
          data-reveal
        >
          <div className="responsibility-band">
            <div className="responsibility-head">
              <p className="eyebrow">
                <span className="eyebrow-dot" aria-hidden="true" />
                Use responsibly
              </p>
              <h2 id="responsibility-title">
                Synthetic voices. <em>Real responsibility.</em>
              </h2>
              <p>
                Cometflow gives you a new voice for your videos. It is a tool for creative dubbing, not for
                pretending to be someone else.
              </p>
            </div>
            <ul className="responsibility-list">
              <li>
                <strong>Voices are synthetic.</strong>
                <span>Every voice is generated by an AI model. None of them is a recording of a real person.</span>
              </li>
              <li>
                <strong>Use only what you have the right to use.</strong>
                <span>
                  Make sure you have permission to use the video and the script. Do not dub content you do not
                  own or have rights to use.
                </span>
              </li>
              <li>
                <strong>Do not impersonate or mislead.</strong>
                <span>
                  Do not use a dub to pretend to be another person, spread false information, or deceive
                  viewers.
                </span>
              </li>
              <li>
                <strong>Nothing is uploaded.</strong>
                <span>Your video and script stay in your browser. The app has no server to send them to.</span>
              </li>
            </ul>
          </div>
        </section>

        {/* ------------------------------------------------ CTA */}
        <section className="container final-cta" aria-labelledby="cta-title">
          <div className="cta-band" data-reveal>
            <div className="cta-glow" aria-hidden="true" />
            <div className="cta-orbit" aria-hidden="true" />
            <p className="eyebrow">
              <span className="eyebrow-dot" aria-hidden="true" />
              Your turn
            </p>
            <h2 id="cta-title">
              Give your next video <em>a second voice.</em>
            </h2>
            <p>
              Bring a clip and a few lines. In a couple of minutes you will have a dub you can download and
              share.
            </p>
            <a className="btn btn-primary btn-large" href="#/studio">
              Open the dubbing studio
              <ArrowIcon size={19} />
            </a>
            <p className="cta-small">Free to use · No account · Your files stay on your device</p>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <a className="brand" href="#top" aria-label="Cometflow home">
              <BrandMark size={32} />
              <BrandWordmark />
            </a>
            <p className="footer-byline">
              By <strong>Pratyush Ranjan Roul</strong>
            </p>
            <p>
              A free tool from <strong>X Studios Ops</strong>. Designed to run entirely in your browser.
            </p>
          </div>
          <nav className="footer-nav" aria-label="Footer navigation">
            <a href="#how">How it works</a>
            <a href="#voices">Voices</a>
            <a href="#privacy">Privacy</a>
            <a href="#responsibility">Use responsibly</a>
            <a href="#/studio">Open studio</a>
          </nav>
          <p className="footer-credit">
            Voices by Kokoro-82M (Apache-2.0), running locally through kokoro-js and Transformers.js.
            <span>© 2026 X Studios Ops. Cometflow Dubbing Studio.</span>
          </p>
        </div>
      </footer>
    </div>
  );
}

