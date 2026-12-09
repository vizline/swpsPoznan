/* =====================================================================
   BARNUM / ADHD STUDY — study logic
   Flow: instruction → sound check → recording 1 → Q → article → Q
         → recording 2 → Q → ADHD symptoms in general (sliders) → CSS-12 (carousel)
         → suspicion probe → debriefing → thank you
   Responses are collected in the object `D` (not saved anywhere yet).
   Add ?debug=1 to the URL to get skip buttons and to see the data at the end.
   ===================================================================== */
(function () {
  "use strict";

  const S = window.STUDY;
  const app = document.getElementById("app");
  const progressFill = document.getElementById("progressFill");
  const params = new URLSearchParams(location.search);
  const DEBUG = params.has("debug");

  /* ---------- data record ---------- */
  const D = {
    sessionId: makeId(),
    startedAt: new Date().toISOString(),
    urlParams: Object.fromEntries(params.entries()),
    prolificPid: params.get("PROLIFIC_PID") || null,   // added to the link by Prolific
    prolificStudyId: params.get("STUDY_ID") || null,
    prolificSessionId: params.get("SESSION_ID") || null,
    userAgent: navigator.userAgent,
    viewport: { w: window.innerWidth, h: window.innerHeight },
    condition: null,
    conditionAssignment: null,   // "balanced" | "random" | "random-fallback" | "url" | "manual"
    voice: null,                 // "female" | "male"
    voiceAssignment: null,       // "random" | "url"
    consent: "given on Prolific before starting",
    demographics: { age: null, gender: null, genderOther: null, educationYears: null, healthCompared: null },
    status: null,                // "complete" | "excluded"
    excluded: null,              // reason, e.g. "soundCheck"
    soundCheck: null,
    timings: {},                 // ms spent on each page
    media: {},                   // audio playback / reading info
    selfId: {},                  // audio1, article, audio2  (1–5)
    asrs: {}, asrsTotal: null, asrsPositive: null, asrsSymptomCount: null, asrsSymptomPositive: null,
    css12: {}, css12Total: null, css12Order: [],
    suspicion: null,
    finishedAt: null
  };
  // fixed column order in the data sheet (items in their original numbering, whatever order they were shown in)
  S.asrs.items.forEach(it => { D.asrs[it.id] = null; });
  S.css12.items.forEach(it => { D.css12[it.id] = null; });
  ["audio1", "article", "audio2"].forEach(k => { D.selfId[k] = null; });
  window.studyData = D; // handy for piloting from the console
  // start loading the article's typeface now, so it is ready (and measured) before the article appears
  try { if (document.fonts && document.fonts.load) ["400", "600"].forEach(w => document.fonts.load(`${w} 18px "Source Serif 4"`).catch(() => {})); } catch (e) {}

  /* ---------- condition & voice ---------- */

  function setCondition(c, how) {
    D.condition = c;
    D.conditionAssignment = how;
    preloadAudio();
  }
  function setVoice(v, how) {
    D.voice = v;
    D.voiceAssignment = how;
    preloadAudio();
  }
  const audioUrl = which => S.settings.audio[D.condition][which][D.voice];
  function preloadAudio() {
    if (D.condition && D.voice) { preload(audioUrl("a1")); preload(audioUrl("a2")); }
  }

  /* ---------- media preloading (whole file → blob URL) ---------- */
  const cache = {};
  function preload(url) {
    if (cache[url]) return cache[url];
    const rec = { url, progress: 0, ready: false, error: null, blobUrl: null, started: performance.now(), listeners: new Set() };
    const notify = () => rec.listeners.forEach(fn => fn(rec));
    rec.promise = (async () => {
      try {
        const res = await fetch(url, { cache: "force-cache" });
        if (!res.ok) throw new Error("HTTP " + res.status);
        const total = Number(res.headers.get("Content-Length")) || 0;
        let blob;
        if (res.body && res.body.getReader) {
          const reader = res.body.getReader();
          const chunks = []; let got = 0;
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            chunks.push(value); got += value.length;
            rec.progress = total ? got / total : -1;
            notify();
          }
          blob = new Blob(chunks, { type: res.headers.get("Content-Type") || "audio/mp4" });
        } else {
          blob = await res.blob();
        }
        rec.blobUrl = URL.createObjectURL(blob);
        rec.progress = 1; rec.ready = true;
        rec.loadMs = Math.round(performance.now() - rec.started);
      } catch (e) {
        rec.error = e.message || String(e);
      }
      notify();
      return rec;
    })();
    return rec;
  }

  /* one audio element for the whole study: the participant's own click in the sound check starts it once,
     which lets browsers (Safari included) start the recordings later without another click */
  const player = new Audio();
  player.preload = "auto";

  /* ---------- flow ---------- */
  const steps = [
    demographicsPage,
    instructionPage,
    soundCheckPage,
    () => audioIntroPage(1),
    () => audioPage("audio1", "a1", 1),
    () => selfIdPage("audio1", "audio", "After recording 1"),
    articleIntroPage,
    articlePage,
    () => selfIdPage("article", "article", "After the article"),
    () => audioIntroPage(2),
    () => audioPage("audio2", "a2", 2),
    () => selfIdPage("audio2", "audio", "After recording 2"),
    asrsPage,
    cssIntroPage,
    cssCarousel,
    suspicionPage,
    debriefPage,
    thankYouPage
  ];
  let stepIdx = -1;
  let leaveOk = false;          // true once the participant is excluded (no "leave page?" warning)
  let stepStart = 0;
  let cleanup = null;

  function next() {
    if (stepIdx >= 0) {
      D.timings[stepKey(stepIdx)] = Math.round(performance.now() - stepStart);
    }
    if (cleanup) { cleanup(); cleanup = null; }
    stepIdx++;
    stepStart = performance.now();
    progressFill.style.width = Math.round(stepIdx / (steps.length - 1) * 100) + "%";
    app.innerHTML = "";
    window.scrollTo(0, 0);
    steps[stepIdx]();
    app.focus({ preventScroll: true });
  }
  const stepKeys = ["demographics", "instruction", "soundCheck", "audio1Intro", "audio1", "q_audio1", "articleIntro", "article", "q_article", "audio2Intro", "audio2", "q_audio2",
                    "asrs", "cssIntro", "cssItems", "suspicion", "debrief", "thanks"];
  const stepKey = i => stepKeys[i] || "step" + i;

  window.addEventListener("beforeunload", e => {
    if (!leaveOk && stepIdx > 0 && stepIdx < steps.length - 1) { e.preventDefault(); e.returnValue = ""; }
  });

  /* ================= pages ================= */

  function demographicsPage() {
    const Q = S.demographics, A = D.demographics;
    const page = textPage(Q.title, Q.intro);
    const btn = button("Next", async () => {
      A.genderOther = A.gender === "other" ? (otherIn.value.trim() || null) : null;
      if (!D.condition || !D.voice) {            // assignment still on its way (normally done long before)
        btn.disabled = true; btn.textContent = "Please wait…";
        await assignmentReady;
      }
      next();
    });
    btn.disabled = true;
    const update = () => {
      btn.disabled = [A.age, A.gender, A.educationYears, A.healthCompared].some(v => v == null);
    };
    const item = (n, label, ...content) =>
      page.card.append(el("div", { class: "asrs-item demo-item" },
        el("p", { class: "asrs-q" }, el("span", { class: "n", text: n + "." }), document.createTextNode(label)), ...content));

    // whole-number fields: value saved only when valid, message shown on leaving the field
    const numberField = (spec, key) => {
      const input = el("input", { type: "text", inputmode: "numeric", autocomplete: "off", maxlength: "3", class: "num-input", "aria-label": spec.label });
      const err = el("p", { class: "field-error", role: "alert" });
      const check = show => {
        const v = input.value.trim();
        const ok = /^\d{1,3}$/.test(v) && +v >= spec.min && +v <= spec.max;
        A[key] = ok ? +v : null;
        err.textContent = (!ok && v !== "" && show) ? spec.error : "";
        input.classList.toggle("invalid", !ok && v !== "" && show);
        update();
      };
      input.addEventListener("input", () => check(false));
      input.addEventListener("blur", () => check(true));
      return [el("div", { class: "num-row" }, input, el("span", { class: "unit", text: spec.unit })), err];
    };
    const choiceRow = (options, key, onPick) => {
      const row = el("div", { class: "likert", role: "radiogroup", style: `grid-template-columns:repeat(${options.length},1fr)` });
      options.forEach(o => {
        const b = el("button", { type: "button", role: "radio", "aria-checked": "false" }, el("span", { class: "l", text: o.label }));
        b.addEventListener("click", () => {
          row.querySelectorAll("button").forEach(x => { x.classList.remove("selected"); x.setAttribute("aria-checked", "false"); });
          b.classList.add("selected"); b.setAttribute("aria-checked", "true");
          A[key] = o.value; if (onPick) onPick(o.value); update();
        });
        row.append(b);
      });
      return row;
    };

    item(1, Q.age.label, ...numberField(Q.age, "age"));
    const otherIn = el("input", { type: "text", class: "text-input", maxlength: "100", placeholder: Q.gender.otherPlaceholder, "aria-label": Q.gender.otherPlaceholder });
    otherIn.hidden = true;
    item(2, Q.gender.label, choiceRow(Q.gender.options, "gender", v => { otherIn.hidden = v !== "other"; }), otherIn);
    item(3, Q.education.label, el("p", { class: "hint", text: Q.education.hint }), ...numberField(Q.education, "educationYears"));
    item(4, Q.health.label, choiceRow(Q.health.options, "healthCompared"));
    page.card.append(el("div", { class: "actions" }, btn));
  }

  function instructionPage() {
    const page = textPage(S.instruction.title, S.instruction.html);
    const btn = button("Start", () => next());
    if (!D.condition) {
      // pilot: manual choice
      const box = el("div", { class: "pilot-box" });
      box.append(el("div", { class: "tag", text: "Pilot mode – choose the condition" }));
      [["self", "Self-related (version A)"], ["neutral", "Neutral (version B)"]].forEach(([val, txt]) => {
        const lab = el("label");
        const r = el("input", { type: "radio", name: "cond", value: val });
        r.addEventListener("change", () => { setCondition(val, "manual"); btn.disabled = false; });
        lab.append(r, document.createTextNode(txt));
        box.append(lab);
      });
      page.card.append(box);
      btn.disabled = true;
    }
    page.card.append(el("div", { class: "actions" }, btn));
  }

  /* ---------- audio page: podcast player inside the phone frame ---------- */
  function audioPage(key, which, n) {
    const url = audioUrl(which);
    const info = D.media[key] = { file: url, voice: D.voice, interruptions: 0, hiddenCount: 0, hiddenMs: 0 };
    const rec = preload(url);
    const P = S.settings.podcast;

    const stage = el("section", { class: "stage" });
    stage.append(el("div", { class: "stage-label", html: `Recording ${n} of 2 <span class="sound">· sound on 🔊</span>` }));
    const { phone, screen } = phoneShell();
    screen.classList.add("podcast");

    const eq = el("div", { class: "pc-eq", "aria-hidden": "true" }, ...Array.from({ length: 5 }, () => el("span")));
    const fill = el("div", { class: "pc-fill" });
    const tNow = el("span", { text: "0:00" }), tLeft = el("span", { text: "–:––" });
    const status = el("div", { class: "pc-status" });
    const actionSlot = el("div", { class: "pc-action" });
    screen.append(
      el("div", { class: "pc-top", text: "Now playing" }),
      el("div", { class: "pc-cover" }, el("div", { class: "pc-mic", html: '<svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>' }), eq),
      el("div", { class: "pc-show", text: P.show }),
      el("div", { class: "pc-title", text: `${P.episode} · Part ${n}` }),
      el("div", { class: "pc-bar" }, fill),
      el("div", { class: "pc-times" }, tNow, tLeft),
      actionSlot, status
    );
    stage.append(phone);
    const nextBtn = button("Next", () => next());
    nextBtn.classList.add("hidden");
    stage.append(el("div", { class: "actions" }, nextBtn));
    app.append(stage);

    const audio = player;
    const ac = new AbortController(), on = { signal: ac.signal };   // all listeners removed when the page is left
    let started = false, ended = false, hiddenAt = null;
    const fmt = t => { t = Math.max(0, Math.round(t)); return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0"); };

    function setAction(kind, msg, small) {
      actionSlot.innerHTML = "";
      status.innerHTML = "";
      if (kind === "loading") {
        actionSlot.append(el("div", { class: "spinner" }));
        status.append(el("p", { class: "lt", text: msg }), el("div", { class: "loadbar" }, el("div")));
      } else if (kind === "play") {
        const b = el("button", { class: "play", "aria-label": "Play recording", html: '<svg viewBox="0 0 24 24"><path d="M6 4l15 8-15 8z"/></svg>' });
        b.addEventListener("click", () => startPlay(false));
        actionSlot.append(b);
        status.append(el("p", { text: msg }), el("p", { class: "small", text: small || "" }));
        b.focus({ preventScroll: true });
      } else if (kind === "playing") {
        status.append(el("p", { class: "small", text: "Please listen until the end." }));
      } else if (kind === "done") {
        actionSlot.append(el("div", { class: "pc-done", text: "✓" }));
        status.append(el("p", { text: "Recording finished" }), el("p", { class: "small", text: "Please click “Next” to continue." }));
      } else if (kind === "error") {
        status.append(el("p", { text: "The recording could not be loaded." }), el("p", { class: "small", text: "Please check your internet connection and reload the page." }));
      }
    }

    const onProgress = r => {
      const bar = status.querySelector(".loadbar div");
      if (bar && r.progress >= 0) { bar.style.width = Math.round(r.progress * 100) + "%"; status.querySelector(".lt").textContent = `Loading recording… ${Math.round(r.progress * 100)}%`; }
    };
    setAction("loading", "Loading recording…");
    rec.listeners.add(onProgress); onProgress(rec);

    // note when the participant leaves the tab while the recording is playing
    const onVis = () => {
      if (!started || ended) return;
      if (document.hidden) { hiddenAt = performance.now(); info.hiddenCount++; }
      else if (hiddenAt != null) { info.hiddenMs += Math.round(performance.now() - hiddenAt); hiddenAt = null; }
    };
    document.addEventListener("visibilitychange", onVis);
    cleanup = () => { ac.abort(); rec.listeners.delete(onProgress); document.removeEventListener("visibilitychange", onVis); audio.pause(); audio.removeAttribute("src"); audio.load(); };

    function startPlay(auto) {
      audio.play().then(() => {
        if (!started) { started = true; info.startedAt = new Date().toISOString(); info.autoplay = auto === true; }
        screen.classList.add("is-playing");
        setAction("playing");
      }).catch(() => {
        if (auto === true) { info.autoplayBlocked = true; setAction("play", "Click to play the recording", "It will play once, from beginning to end."); return; }
        const sm = status.querySelector(".small"); if (sm) sm.textContent = "Playback was blocked – please click again.";
      });
    }

    rec.promise.then(r => {
      if (!document.body.contains(stage)) return;
      if (r.error) { info.error = r.error; setAction("error"); if (DEBUG) nextBtn.classList.remove("hidden"); return; }
      info.loadMs = r.loadMs;
      audio.src = r.blobUrl;
      audio.addEventListener("loadedmetadata", () => {
        info.duration = Math.round(audio.duration * 10) / 10;
        tLeft.textContent = "–" + fmt(audio.duration);
        startPlay(true);              // start on its own; if the browser blocks it, the play button appears
      }, { once: true, signal: ac.signal });
      audio.addEventListener("error", () => { info.error = "media error"; setAction("error"); }, { once: true, signal: ac.signal });
    });

    let lastTime = 0;
    audio.addEventListener("timeupdate", () => {
      if (!audio.seeking && audio.currentTime > lastTime) lastTime = audio.currentTime;
      if (audio.duration) {
        fill.style.width = (audio.currentTime / audio.duration * 100) + "%";
        tNow.textContent = fmt(audio.currentTime);
        tLeft.textContent = "–" + fmt(audio.duration - audio.currentTime);
      }
    }, on);
    audio.addEventListener("seeking", () => { if (!ended && Math.abs(audio.currentTime - lastTime) > 0.75) audio.currentTime = lastTime; }, on);
    audio.addEventListener("pause", () => {
      if (ended || audio.ended || !started) return;
      info.interruptions++;
      screen.classList.remove("is-playing");
      setAction("play", "The recording was paused", "Click to continue listening.");
    }, on);
    audio.addEventListener("ended", () => {
      ended = true;
      if (hiddenAt != null) { info.hiddenMs += Math.round(performance.now() - hiddenAt); hiddenAt = null; }
      info.endedAt = new Date().toISOString();
      screen.classList.remove("is-playing");
      fill.style.width = "100%";
      setAction("done");
      nextBtn.classList.remove("hidden"); nextBtn.classList.add("reveal");
      nextBtn.focus({ preventScroll: true });
    }, on);

    if (DEBUG) debugSkip(() => { info.skippedInDebug = true; next(); });
  }

  /* screen shown for a fixed time before a material, then moves on by itself */
  function introPage(title, html, seconds, countdown) {
    const page = textPage(title, html);
    const note = el("p", { class: "auto-note" });
    const bar = el("div", { class: "auto-bar" }, el("div"));
    page.card.append(bar, note);
    const t0 = performance.now(), total = seconds * 1000;
    const tick = () => {
      const elapsed = performance.now() - t0;
      bar.firstChild.style.width = Math.min(100, elapsed / total * 100) + "%";
      note.textContent = countdown.replace("{s}", Math.max(0, Math.ceil((total - elapsed) / 1000)));
      if (elapsed >= total) { clearInterval(timer); next(); }
    };
    const timer = setInterval(tick, 200);
    tick();
    cleanup = () => clearInterval(timer);
    if (DEBUG) debugSkip(() => next());
  }
  function articleIntroPage() {
    const I = S.articleIntro;
    introPage(I.title, I.html.replace(/\{seconds\}/g, S.settings.minReadingSeconds), I.seconds, I.countdown);
  }
  function audioIntroPage(n) {
    const I = S.audioIntro, P = I.pages[n];
    introPage(P.title, P.html, I.seconds, I.countdown);
  }

  function articlePage() {
    const A = S.article;
    const paras = A[D.condition];
    const info = D.media.article = { version: D.condition, scrolledToEndMs: null };
    const t0 = performance.now();

    const stage = el("section", { class: "stage article-stage" });
    stage.append(el("div", { class: "stage-label", text: "Short article" }));
    const { phone, screen } = tabletShell();
    screen.classList.add("article");
    const articleBox = texts => {
      const box = el("div", { class: "article-scroll" });
      box.append(el("div", { class: "art-inner" },
        el("div", { class: "art-kicker", text: A.kicker }),
        el("h2", { class: "art-title", text: A.title }),
        el("div", { class: "art-meta", text: "1 min read" }),
        el("div", { class: "art-body" }, ...texts.map(p => el("p", { text: p }))),
        el("div", { class: "art-end", text: "• • •" })
      ));
      return box;
    };
    const scroller = articleBox(paras);
    // invisible copies of BOTH versions, used only to pick one font size that fits both conditions
    const twins = ["self", "neutral"].map(c => { const t = articleBox(A[c]); t.classList.add("measure"); t.setAttribute("aria-hidden", "true"); return t; });
    screen.append(scroller, ...twins);
    stage.append(phone);
    const nextBtn = button("Next", () => { info.readingMs = Math.round(performance.now() - t0); next(); });
    nextBtn.disabled = true;
    const hint = el("div", { class: "hint", text: "Please read the whole article." });
    const rotateTip = el("div", { class: "hint rotate-tip", text: "Tip: turning your phone sideways makes the article easier to read." });
    stage.append(el("div", { class: "actions" }, nextBtn), hint, rotateTip);
    app.append(stage);
    // fit the whole article on the tablet screen: largest font scale between 60 % and 120 % that needs no scrolling.
    // Re-fitted whenever the text or the screen changes size (web font arriving late, window resize, browser zoom).
    let lastK = null, fitQueued = false;
    const fitArticle = () => {
      fitQueued = false;
      if (!document.body.contains(stage)) return;
      // same font scale in both conditions: the largest that lets the longer version fit
      const fits = k => twins.every(t => { t.style.setProperty("--k", k); return t.scrollHeight <= t.clientHeight + 2; });
      const search = () => { let k = 1.2; while (!fits(k) && k > 0.6) k = Math.round((k - 0.025) * 1000) / 1000; return k; };
      const setTight = on => [scroller, ...twins].forEach(t => t.classList.toggle("tight", on));
      setTight(false);
      let k = search();
      const tight = !fits(k);
      if (tight) { setTight(true); k = search(); }      // last resort: tighter line spacing, no "1 min read" line
      info.tightLayout = tight;
      if (k !== lastK) { lastK = k; info.fitCount = (info.fitCount || 0) + 1; }
      scroller.style.setProperty("--k", k);
      info.fontScale = k;
      info.fitsWithoutScrolling = scroller.scrollHeight <= scroller.clientHeight + 2;
      info.viewport = { w: window.innerWidth, h: window.innerHeight };
      if (info.fitsWithoutScrolling) onScroll();
      else if (nextBtn.disabled) hint.textContent = "Please read the whole article (scroll down inside the tablet).";
    };
    const queueFit = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitArticle); } };
    let ro = null;
    if (window.ResizeObserver) {
      ro = new ResizeObserver(queueFit);
      ro.observe(screen);
      twins.forEach(t => ro.observe(t.firstChild));     // text height changes, e.g. when the web font loads
    }
    window.addEventListener("resize", queueFit);
    if (document.fonts) {
      document.fonts.addEventListener && document.fonts.addEventListener("loadingdone", queueFit);
      document.fonts.ready && document.fonts.ready.then(queueFit);
    }
    requestAnimationFrame(() => {
      fitArticle();
      if (scroller.scrollHeight > scroller.clientHeight + 12 && nextBtn.disabled)
        hint.textContent = "Please read the whole article (scroll down inside the tablet).";
    });

    let timeOk = false, scrollOk = false;
    const check = () => {
      if (timeOk && scrollOk && nextBtn.disabled) { nextBtn.disabled = false; nextBtn.classList.add("reveal"); hint.textContent = ""; }
      else if (timeOk && !scrollOk) hint.textContent = "Please scroll down inside the tablet to the end of the article to continue.";
    };
    const atEnd = () => scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 12;
    const onScroll = () => {
      if (!scrollOk && atEnd()) { scrollOk = true; info.scrolledToEndMs = Math.round(performance.now() - t0); check(); }
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    // visible countdown on the Next button
    const total = S.settings.minReadingSeconds * 1000;
    nextBtn.classList.add("counting");
    const tick = () => {
      const elapsed = performance.now() - t0;
      const left = Math.max(0, Math.ceil((total - elapsed) / 1000));
      nextBtn.style.setProperty("--p", Math.min(100, elapsed / total * 100) + "%");
      if (elapsed >= total) {
        clearInterval(timer);
        nextBtn.classList.remove("counting");
        nextBtn.textContent = "Next";
        timeOk = true; check();
      } else nextBtn.textContent = `Next in ${left} s`;
    };
    const timer = setInterval(tick, 200);
    tick();
    cleanup = () => {
      clearInterval(timer);
      window.removeEventListener("resize", queueFit);
      if (ro) ro.disconnect();
      if (document.fonts && document.fonts.removeEventListener) document.fonts.removeEventListener("loadingdone", queueFit);
    };

    if (DEBUG) debugSkip(() => { info.skippedInDebug = true; next(); });
  }

  function selfIdPage(key, kind, kicker) {
    const page = textPage(null, "");
    page.card.append(el("div", { class: "q-kicker", text: kicker }), el("p", { class: "question", text: S.selfId.question[kind] }));
    const btn = button("Next", () => next());
    btn.disabled = true;
    page.card.append(optionList("selfId_" + key, S.selfId.options, v => { D.selfId[key] = v; btn.disabled = false; }));
    page.card.append(el("div", { class: "actions" }, btn));
  }

  /* ---------- ASRS v1.1 screener: all six items on one page, original order, site style ---------- */
  function asrsPage() {
    const Q = S.asrs;
    const page = textPage(Q.title, Q.instructions);
    const btn = button("Next", () => {
      D.asrsTotal = Q.items.reduce((sum, it) => sum + D.asrs[it.id], 0);
      D.asrsPositive = D.asrsTotal >= 14;
      D.asrsSymptomCount = Q.items.filter(it => D.asrs[it.id] >= it.positiveFrom).length;
      D.asrsSymptomPositive = D.asrsSymptomCount >= 4;
      next();
    });
    btn.disabled = true;
    Q.items.forEach((it, i) => {
      const row = el("div", { class: "likert", role: "radiogroup", "aria-label": it.text });
      Q.options.forEach((o, k) => {
        const b = el("button", { type: "button", role: "radio", "aria-checked": "false" }, el("span", { class: "l", text: o }));
        b.addEventListener("click", () => {
          row.querySelectorAll("button").forEach(x => { x.classList.remove("selected"); x.setAttribute("aria-checked", "false"); });
          b.classList.add("selected"); b.setAttribute("aria-checked", "true");
          D.asrs[it.id] = k;
          btn.disabled = Q.items.some(x => D.asrs[x.id] == null);
        });
        row.append(b);
      });
      page.card.append(el("div", { class: "asrs-item" }, el("p", { class: "asrs-q" }, el("span", { class: "n", text: (i + 1) + "." }), document.createTextNode(it.text)), row));
    });
    page.card.append(el("div", { class: "actions" }, btn));
  }

  function cssIntroPage() {
    const page = textPage(S.css12.title, S.css12.intro);
    page.card.append(el("div", { class: "actions" }, button("Start", () => next())));
  }

  function cssCarousel() {
    const items = shuffle(S.css12.items.slice());
    D.css12Order = items.map(i => i.id);
    carousel({
      items,
      answers: D.css12,
      renderAnswer(item, slot, onAnswer) {
        const row = el("div", { class: "likert", role: "radiogroup", "aria-label": item.text });
        S.css12.scale.forEach(o => {
          const b = el("button", { type: "button", role: "radio", "aria-checked": String(D.css12[item.id] === o.value),
                                   class: D.css12[item.id] === o.value ? "selected" : "" },
                       el("span", { class: "l", text: o.label }));
          b.addEventListener("click", () => {
            row.querySelectorAll("button").forEach(x => { x.classList.remove("selected"); x.setAttribute("aria-checked", "false"); });
            b.classList.add("selected"); b.setAttribute("aria-checked", "true");
            onAnswer(o.value, true);
          });
          row.append(b);
        });
        slot.append(row);
      },
      prompt: "",
      onDone: next
    });
  }

  function suspicionPage() {
    const Q = S.suspicion;
    const page = textPage(Q.title, "");
    page.card.append(el("p", { class: "question", text: Q.question }));
    if (Q.note) page.card.append(el("p", { class: "prompt", style: "margin:8px 0 0", text: Q.note }));
    const ta = el("textarea", { placeholder: Q.placeholder, "aria-label": Q.question, maxlength: "2000" });
    const btn = button("Next", () => { D.suspicion = ta.value.trim(); next(); });   // empty answer allowed ("")
    page.card.append(ta, el("div", { class: "actions" }, btn));
  }

  function debriefPage() {
    const B = S.debrief;
    const page = textPage(B.title, B.html);
    const fin = button(B.finishButton, async () => {
      fin.disabled = true; fin.textContent = "Saving…";
      D.finishedAt = new Date().toISOString();
      await saveData("complete");
      next();
    });
    page.card.append(el("div", { class: "actions" }, fin));
  }

  function thankYouPage() {
    leaveOk = true;
    const failed = D.saveStatus === "failed";
    const page = textPage(S.thankYou.title, failed ? "" : S.thankYou.html);
    progressFill.style.width = "100%";
    if (failed) {
      page.card.append(el("p", { class: "lead", text: "Your responses could not be saved because of a connection problem." }));
      const retry = button("Try again", async () => {
        retry.disabled = true; retry.textContent = "Saving…";
        await saveData("complete");
        app.innerHTML = ""; thankYouPage();
      });
      page.card.append(el("p", { text: "Please check your internet connection and click “Try again”. Do not close this page yet." }), el("div", { class: "actions" }, retry));
    } else {
      const code = S.settings.prolificCompletionCode;
      if (code) {
        const url = "https://app.prolific.com/submissions/complete?cc=" + encodeURIComponent(code);
        page.card.append(el("p", { text: "You will now be taken back to Prolific to complete your submission." }),
          el("div", { class: "actions" }, el("a", { class: "btn", href: url, text: "Return to Prolific" })));
        if (!DEBUG) setTimeout(() => { location.href = url; }, 3000);
      }
    }
    console.log("STUDY DATA", D);
    if (DEBUG) page.card.append(el("pre", { class: "debug-json", text: JSON.stringify(D, null, 2) }));
  }

  /* ---------- sound check: hear a spoken letter, press that key ---------- */
  function soundCheckPage() {
    const C = S.soundCheck, cfg = S.settings.soundCheck;
    const R = D.soundCheck = { passed: false, attempts: [], plays: 0 };
    const page = textPage(C.title, C.html);
    const pool = shuffle(cfg.letters.slice());
    let letter = null, played = false, done = false;
    cfg.letters.forEach(l => { const a = new Audio(); a.preload = "auto"; a.src = cfg.file.replace("{L}", l); });   // warm the cache

    const playBtn = button("▶  Play the letter", () => play());
    const keyBox = el("div", { class: "key-box", "aria-live": "polite", text: "?" });
    const feedback = el("p", { class: "sc-feedback", "aria-live": "polite" });
    const attemptsNote = el("p", { class: "prompt", style: "margin:6px 0 0" });
    const nextBtn = button("Continue", () => next());
    nextBtn.classList.add("hidden");
    page.card.append(el("div", { class: "sc-row" }, playBtn, keyBox), feedback, attemptsNote, el("div", { class: "actions" }, nextBtn));

    const newLetter = () => {
      letter = pool[R.attempts.length % pool.length];
      played = false; keyBox.textContent = "?"; keyBox.className = "key-box";
      attemptsNote.textContent = R.attempts.length ? `Attempt ${R.attempts.length + 1} of ${cfg.maxAttempts}` : "";
    };
    function play() {
      if (done) return;
      player.pause();
      player.src = cfg.file.replace("{L}", letter);
      player.play().then(() => { R.plays++; played = true; feedback.textContent = "Now press the letter you heard on your keyboard."; })
        .catch(() => { feedback.textContent = "The sound could not be played – please click the button again."; });
    }
    const onKey = e => {
      if (done || e.ctrlKey || e.metaKey || e.altKey || !/^[a-z]$/i.test(e.key)) return;
      e.preventDefault();
      if (!played) { feedback.textContent = "Please play the sound first."; return; }
      const resp = e.key.toUpperCase(), ok = resp === letter;
      R.attempts.push({ letter, response: resp, correct: ok });
      keyBox.textContent = resp;
      if (ok) {
        done = true; R.passed = true;
        keyBox.classList.add("ok");
        feedback.textContent = "✓ Correct – your sound works. Thank you!";
        playBtn.disabled = true;
        nextBtn.classList.remove("hidden"); nextBtn.classList.add("reveal"); nextBtn.focus({ preventScroll: true });
      } else if (R.attempts.length >= cfg.maxAttempts) {
        done = true;
        excludePage("soundCheck");
      } else {
        keyBox.classList.add("bad");
        feedback.textContent = "That was not the letter we played. Please check that your sound is on and the volume is up, then play the next letter.";
        setTimeout(() => { if (!done) newLetter(); }, 900);
      }
    };
    document.addEventListener("keydown", onKey);
    cleanup = () => { document.removeEventListener("keydown", onKey); player.pause(); };
    newLetter();
    if (DEBUG) debugSkip(() => { R.skippedInDebug = true; next(); });
  }

  /* participant cannot continue (e.g. failed sound check): end the study here */
  function excludePage(reason) {
    if (cleanup) { cleanup(); cleanup = null; }
    D.excluded = reason;
    D.timings[stepKey(stepIdx)] = Math.round(performance.now() - stepStart);
    D.finishedAt = new Date().toISOString();
    leaveOk = true;
    saveData("excluded");
    app.innerHTML = "";
    window.scrollTo(0, 0);
    const X = S.exclusion[reason];
    textPage(X.title, X.html);
    console.log("STUDY DATA (excluded)", D);
    if (DEBUG) app.querySelector(".card").append(el("pre", { class: "debug-json", text: JSON.stringify(D, null, 2) }));
  }

  /* ================= saving data (Google Sheets via Apps Script) ================= */

  // one flat row: nested keys joined with "_", lists as JSON text
  function flatten(obj, prefix = "", out = {}) {
    for (const [k, v] of Object.entries(obj)) {
      const key = prefix ? prefix + "_" + k : k;
      if (v === null || v === undefined) out[key] = "";
      else if (Array.isArray(v)) out[key] = JSON.stringify(v);
      else if (typeof v === "object") flatten(v, key, out);
      else out[key] = v;
    }
    return out;
  }

  async function saveData(status) {
    const url = S.settings.dataEndpoint;
    D.status = status;
    const css = S.css12.items.map(it => D.css12[it.id]);
    D.css12Total = css.every(v => v != null) ? css.reduce((a, b) => a + b, 0) : null;
    if (!url) { D.saveStatus = "not configured"; console.warn("dataEndpoint is empty – data not saved"); return; }
    D.saveAttempts = (D.saveAttempts || 0);
    const payload = () => JSON.stringify({ token: S.settings.dataToken, row: flatten(Object.assign({}, D, { urlParams: JSON.stringify(D.urlParams) })), raw: JSON.stringify(D) });
    for (let i = 0; i < 3; i++) {
      D.saveAttempts++;
      try {
        const res = await fetch(url, { method: "POST", body: payload(), redirect: "follow" });   // text/plain → no CORS preflight
        const j = await res.json();
        if (j.status === "ok") { D.saveStatus = "saved"; return; }
        D.saveError = j.message || "unknown";
      } catch (e) { D.saveError = String(e); }
      await new Promise(r => setTimeout(r, 1500 * (i + 1)));
    }
    // last resort: send without being able to read the reply
    try { await fetch(url, { method: "POST", body: payload(), mode: "no-cors", keepalive: true }); D.saveStatus = "sent (unconfirmed)"; }
    catch (e) { D.saveStatus = "failed"; }
  }

  /* ================= components ================= */

  function textPage(title, html) {
    const section = el("section", { class: "page" });
    const card = el("div", { class: "card" });
    if (title) card.append(el("h1", { text: title }));
    if (html) card.append(el("div", { class: "body", html: markPlaceholders(html) }));
    section.append(card);
    app.append(section);
    return { section, card };
  }

  function tabletShell() {
    const tablet = el("div", { class: "tablet" });
    const screen = el("div", { class: "screen tablet-screen" });
    tablet.append(screen, el("img", { class: "phone-frame", src: "tablet.png", alt: "", draggable: "false" }));
    return { phone: tablet, screen };
  }

  function phoneShell() {
    const phone = el("div", { class: "phone" });
    const screen = el("div", { class: "screen" });
    phone.append(screen, el("img", { class: "phone-frame", src: "phone.png", alt: "", draggable: "false" }));
    return { phone, screen };
  }

  function optionList(name, options, onPick) {
    const list = el("div", { class: "options", role: "radiogroup" });
    options.forEach(o => {
      const lab = el("label", { class: "option" });
      const r = el("input", { type: "radio", name, value: o.value });
      r.addEventListener("change", () => {
        list.querySelectorAll(".option").forEach(x => x.classList.remove("selected"));
        lab.classList.add("selected");
        onPick(o.value);
      });
      lab.append(r, el("span", { class: "dot" }), el("span", { text: o.label }));
      list.append(lab);
    });
    return list;
  }

  function carousel({ items, answers, renderAnswer, prompt, onDone }) {
    const section = el("section", { class: "page" });
    const card = el("div", { class: "card" });
    section.append(card); app.append(section);
    let idx = 0, lock = false, dir = 0;

    const render = () => {
      card.innerHTML = "";
      const item = items[idx];
      const dots = el("div", { class: "dots" }, ...items.map((it, i) =>
        el("span", { class: i === idx ? "current" : (answers[it.id] != null ? "done" : "") })));
      card.append(el("div", { class: "carousel-head" }, el("span", { text: `${idx + 1} of ${items.length}` }), dots));

      const slide = el("div", { class: "slide" + (dir > 0 ? " in-right" : dir < 0 ? " in-left" : "") });
      slide.append(el("p", { class: "statement", text: item.text }));
      if (prompt) slide.append(el("p", { class: "prompt", text: prompt }));
      else slide.append(el("div", { style: "height:18px" }));
      const slot = el("div");
      slide.append(slot);
      card.append(slide);

      const back = button("← Back", () => go(-1));
      back.classList.add("ghost");
      if (idx === 0) back.classList.add("hidden");
      const isLast = idx === items.length - 1;
      const fwd = button(isLast ? "Continue" : "Next", () => go(1));
      fwd.disabled = answers[item.id] == null;
      card.append(el("div", { class: "actions between" }, back, fwd));

      renderAnswer(item, slot, (value, autoAdvance) => {
        answers[item.id] = value;
        fwd.disabled = false;
        dots.children[idx].classList.add("done");
        if (autoAdvance && !isLast && !lock) {
          lock = true;
          setTimeout(() => { lock = false; go(1); }, S.settings.autoAdvanceMs);
        }
      });
    };
    const go = d => {
      if (d > 0 && answers[items[idx].id] == null) return;
      if (d > 0 && idx === items.length - 1) return onDone();
      idx = Math.max(0, Math.min(items.length - 1, idx + d));
      dir = d;
      render();
    };
    render();
  }

  function debugSkip(fn) {
    const b = el("button", { class: "debug-skip", text: "DEBUG: skip ›" });
    b.addEventListener("click", fn);
    app.append(b);
  }

  /* ================= helpers ================= */

  function button(text, onClick) {
    const b = el("button", { class: "btn", type: "button", text });
    b.addEventListener("click", () => { if (!b.disabled) onClick(); });
    return b;
  }

  function el(tag, attrs = {}, ...children) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === "text") n.textContent = v;
      else if (k === "html") n.innerHTML = v;
      else n.setAttribute(k, v);
    }
    children.forEach(c => c != null && n.append(c));
    return n;
  }

  function markPlaceholders(html) {
    return html.replace(/\[([^\]]+)\]/g, '<span class="placeholder-mark">[$1]</span>');
  }

  function randInt(n) {
    if (window.crypto && crypto.getRandomValues) { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] % n; }
    return Math.floor(Math.random() * n);
  }
  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function makeId() {
    return Date.now().toString(36) + "-" + Array.from({ length: 6 }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[randInt(36)]).join("");
  }

  /* ---------- start: assign condition & voice only after everything is defined ----------
     Link parameters (?cond= / ?voice=, pilots) win. Otherwise, in "balanced" mode the data sheet
     returns the least-filled of the four cells; debug runs and failures fall back to a coin flip. */
  const urlVoice = (params.get("voice") || "").toLowerCase();
  const urlCond = (params.get("cond") || "").toLowerCase();
  const coin = (a, b) => randInt(2) === 0 ? a : b;
  let assignmentReady = Promise.resolve();

  async function requestAssignment() {
    const t0 = performance.now();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), S.settings.assignTimeoutMs || 8000);
    try {
      // POST with a text/plain body, exactly like the data save (no CORS preflight; the GET reply was blocked)
      const res = await fetch(S.settings.dataEndpoint, {
        method: "POST", signal: ctrl.signal,
        body: JSON.stringify({ action: "assign", assignToken: S.settings.dataToken || "", sid: D.sessionId, pid: D.prolificPid || "" })
      });
      const j = await res.json();
      if (!["self", "neutral"].includes(j.condition) || !["female", "male"].includes(j.voice)) throw new Error(j.message || "no assignment in reply");
      D.assignmentCounts = JSON.stringify(j.counts || null);
      return j;
    } catch (e) {
      D.assignmentError = ctrl.signal.aborted ? "timeout" : String(e.message || e);
      return null;
    } finally {
      clearTimeout(timer);
      D.assignmentMs = Math.round(performance.now() - t0);
    }
  }

  function assign() {
    const urlSetsSomething = ["self", "neutral"].includes(urlCond) || ["female", "male"].includes(urlVoice);
    const balanced = S.settings.conditionMode === "balanced" && S.settings.dataEndpoint && !DEBUG && !urlSetsSomething && urlCond !== "random";
    if (balanced) {
      return requestAssignment().then(j => {
        if (j) { setVoice(j.voice, "balanced"); setCondition(j.condition, "balanced"); }
        else { setVoice(coin("female", "male"), "random-fallback"); setCondition(coin("self", "neutral"), "random-fallback"); }
      });
    }
    if (urlVoice === "female" || urlVoice === "male") setVoice(urlVoice, "url");
    else setVoice(coin("female", "male"), "random");
    if (urlCond === "self" || urlCond === "neutral") setCondition(urlCond, "url");
    else if (urlCond === "random" || S.settings.conditionMode === "random" || S.settings.conditionMode === "balanced") setCondition(coin("self", "neutral"), "random");
    return Promise.resolve();
  }
  // called once the device check is passed, so blocked visitors take no place in the balance
  function startStudy() { assignmentReady = assign(); next(); }

  /* ---------- device check: desktops/laptops only ---------- */
  function isMobileDevice() {
    if (navigator.userAgentData && navigator.userAgentData.mobile) return true;
    const ua = navigator.userAgent || "";
    if (/Android|iPhone|iPad|iPod|Mobile|Silk|Kindle|BlackBerry|Opera Mini|IEMobile/i.test(ua)) return true;
    if (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) return true;   // iPadOS presents itself as a Mac
    return false;
  }
  const wideEnough = () => window.innerWidth >= (S.settings.minWindowWidth || 0);

  function deviceGate(kind) {
    const G = S.deviceGate[kind];
    app.innerHTML = "";
    const page = textPage(G.title, G.html);
    page.section.classList.add("gate");
    page.card.prepend(el("div", { class: "gate-icon", text: "💻", "aria-hidden": "true" }));
    D.deviceBlocked = kind;
  }

  if (params.get("device") === "any") {
    startStudy();
  } else if (isMobileDevice()) {
    deviceGate("mobile");
  } else if (!wideEnough()) {
    deviceGate("narrow");
    const onResize = () => {
      if (wideEnough()) { window.removeEventListener("resize", onResize); delete D.deviceBlocked; D.viewportAtStart = D.viewport; D.viewport = { w: window.innerWidth, h: window.innerHeight }; startStudy(); }
    };
    window.addEventListener("resize", onResize);
  } else {
    startStudy();
  }
})();
