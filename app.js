(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* =========================================================
     1. BELL SOUNDS — made in the browser, no audio files needed
     ========================================================= */
  let ctx = null;
  let master = null;
  const scheduled = []; // { when, nodes[] } so we can cancel future strikes on pause/stop

  function audio() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const comp = ctx.createDynamicsCompressor();
      master = ctx.createGain();
      master.gain.value = +$('volume').value;
      master.connect(comp).connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  // Each sound = base pitch + partials (ratio, loudness, decay seconds).
  const SOUNDS = {
    gong: {
      base: 98, gap: 4.5, gain: 0.55, thump: true,
      partials: [[1, 1, 14], [1.007, .6, 14], [1.52, .5, 9], [2.03, .45, 8], [2.74, .3, 6], [3.42, .22, 4.5], [4.17, .15, 3.5], [5.4, .08, 2.5]]
    },
    bowl: {
      base: 220, gap: 4, gain: 0.45,
      partials: [[1, 1, 12], [1.004, .8, 12], [2.71, .45, 8], [2.716, .35, 8], [5.15, .18, 5], [8.5, .06, 3]]
    },
    bell: {
      base: 784, gap: 2.4, gain: 0.32,
      partials: [[1, 1, 5], [2.0, .5, 3.5], [2.42, .35, 3], [3.0, .25, 2.2], [4.17, .15, 1.6], [5.43, .08, 1.2]]
    },
    tingsha: { // Tibetan bell: two small cymbals, bright and long, with a slow shimmer
      base: 1318, gap: 5, gain: 0.2, click: true,
      partials: [[1, 1, 9], [1.0035, .9, 9], [2.41, .45, 5.5], [2.418, .4, 5.5], [4.02, .2, 3.2], [5.96, .1, 1.8]]
    },
    chime: { // soft tone for breathing cues
      base: 396, gap: 1, gain: 0.16,
      partials: [[1, 1, 2.6], [2.0, .25, 1.6], [3.0, .08, 1]]
    }
  };

  function strike(type, when, opts = {}) {
    const c = audio();
    if (type.startsWith('custom:')) return strikeCustom(type, when, opts);
    const s = SOUNDS[type] || SOUNDS.gong;
    const pitch = opts.pitch || 1;
    const nodes = [];
    const out = c.createGain();
    out.gain.value = s.gain * (opts.gain || 1);
    out.connect(master);

    for (const [ratio, amp, decay] of s.partials) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = s.base * pitch * ratio;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(amp, when + 0.012);
      const d = decay * (opts.decay || 1);
      g.gain.exponentialRampToValueAtTime(0.0001, when + d);
      osc.connect(g).connect(out);
      osc.start(when);
      osc.stop(when + d + 0.1);
      nodes.push(osc);
    }

    if (s.thump) { // soft mallet hit for the gong
      const len = Math.floor(c.sampleRate * 0.25);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
      const src = c.createBufferSource();
      const lp = c.createBiquadFilter();
      const g = c.createGain();
      lp.type = 'lowpass'; lp.frequency.value = 400;
      g.gain.value = 0.5;
      src.buffer = buf;
      src.connect(lp).connect(g).connect(out);
      src.start(when);
      nodes.push(src);
    }
    if (s.click) { // bright metal touch of the two cymbals meeting
      const len = Math.floor(c.sampleRate * 0.03);
      const buf = c.createBuffer(1, len, c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
      const src = c.createBufferSource();
      const hp = c.createBiquadFilter();
      const g = c.createGain();
      hp.type = 'highpass'; hp.frequency.value = 3000;
      g.gain.value = 0.35;
      src.buffer = buf;
      src.connect(hp).connect(g).connect(out);
      src.start(when);
      nodes.push(src);
    }
    scheduled.push({ when, nodes });
  }

  /* Your own recorded bells (listed in bells.js) */
  const customBells = (window.CUSTOM_BELLS || []).map((b) => ({ ...b, buffer: null, loading: null }));

  function loadCustom(b) {
    if (!b.loading) {
      b.loading = fetch(b.file)
        .then((r) => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
        .then((data) => new Promise((ok, fail) => audio().decodeAudioData(data, ok, fail)))
        .then((buf) => { b.buffer = buf; return buf; })
        .catch(() => { b.loading = null; return null; });
    }
    return b.loading;
  }

  function strikeCustom(type, when, opts) {
    const b = customBells[+type.split(':')[1]];
    if (!b) return;
    const c = audio();
    const play = (buf) => {
      if (!buf) return;
      const src = c.createBufferSource();
      const g = c.createGain();
      g.gain.value = 0.9 * (opts.gain || 1);
      src.buffer = buf;
      src.connect(g).connect(master);
      src.start(Math.max(when, c.currentTime + 0.02));
      scheduled.push({ when, nodes: [src] });
    };
    if (b.buffer) play(b.buffer); else loadCustom(b).then(play);
  }

  function gapFor(type) {
    if (type.startsWith('custom:')) {
      const b = customBells[+type.split(':')[1]];
      return b && b.buffer ? Math.min(6, Math.max(2, b.buffer.duration * 0.6)) : 4;
    }
    return (SOUNDS[type] || SOUNDS.gong).gap;
  }

  // add Tibetan bell + your own bells to every sound menu
  ['sound-start', 'sound-interval', 'sound-end'].forEach((id) => {
    const sel = $(id);
    const opt = new Option('Tibetan bell', 'tingsha');
    sel.insertBefore(opt, sel.firstChild);
    customBells.forEach((b, i) => sel.add(new Option(b.name, 'custom:' + i)));
  });

  function strikeTimes(type, count, when) {
    const gap = gapFor(type);
    for (let i = 0; i < count; i++) strike(type, when + i * gap);
  }

  function cancelFutureStrikes() {
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = scheduled.length - 1; i >= 0; i--) {
      if (scheduled[i].when > now + 0.05) {
        scheduled[i].nodes.forEach((n) => { try { n.stop(); } catch (e) {} });
        scheduled.splice(i, 1);
      } else if (scheduled[i].when < now - 20) {
        scheduled.splice(i, 1);
      }
    }
  }

  /* =========================================================
     2. SETTINGS (remembered on this device)
     ========================================================= */
  const FIELDS = ['duration', 'interval', 'prep', 'sound-start', 'sound-interval', 'sound-end', 'volume', 'strikes-start', 'strikes-interval', 'strikes-end'];
  const STORE_KEY = 'mindfulness-timer';

  $('sound-start').value = 'tingsha';
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    FIELDS.forEach((f) => { if (saved[f] != null) $(f).value = saved[f]; });
  } catch (e) {}
  // a saved sound that no longer exists falls back to the first in the list
  ['sound-start', 'sound-interval', 'sound-end'].forEach((id) => { if (!$(id).value) $(id).selectedIndex = 0; });

  function saveSettings() {
    try {
      const o = {};
      FIELDS.forEach((f) => { o[f] = $(f).value; });
      localStorage.setItem(STORE_KEY, JSON.stringify(o));
    } catch (e) {}
  }

  const num = (id, min, max, def) => {
    const v = parseFloat($(id).value);
    return isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
  };

  function readSettings() {
    return {
      duration: num('duration', 1, 240, 20) * 60,
      interval: num('interval', 0, 120, 0) * 60,
      prep: num('prep', 0, 300, 0),
      sounds: { start: $('sound-start').value, interval: $('sound-interval').value, end: $('sound-end').value },
      startStrikes: Math.round(num('strikes-start', 0, 5, 1)),
      intervalStrikes: Math.round(num('strikes-interval', 0, 5, 1)),
      endStrikes: Math.round(num('strikes-end', 0, 5, 3))
    };
  }

  // Bell moments within the sit, in seconds from the start of meditation.
  function bellPlan(cfg) {
    const bells = [{ t: 0, kind: 'start', n: cfg.startStrikes, sound: cfg.sounds.start }];
    if (cfg.interval > 0) {
      for (let t = cfg.interval; t < cfg.duration - 0.5; t += cfg.interval) {
        bells.push({ t, kind: 'interval', n: cfg.intervalStrikes, sound: cfg.sounds.interval });
      }
    }
    bells.push({ t: cfg.duration, kind: 'end', n: cfg.endStrikes, sound: cfg.sounds.end });
    return bells;
  }

  /* =========================================================
     3. TIMER
     ========================================================= */
  const state = {
    running: false, paused: false,
    cfg: null, bells: [],
    elapsed: 0,        // seconds into the whole session (prep + sit)
    startedAt: 0,      // performance.now() when last (re)started
    elapsedAtStart: 0,
    tick: null, wakeLock: null
  };

  const fmt = (sec) => {
    sec = Math.max(0, Math.ceil(sec));
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    const mm = String(m).padStart(h ? 2 : 1, '0'), ss = String(s).padStart(2, '0');
    return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
  };
  const fmtMin = (sec) => {
    const m = sec / 60;
    return Number.isInteger(m) ? m + "'" : fmt(sec);
  };

  function drawMarks(cfg, bells) {
    const wrap = $('timeline-marks');
    wrap.innerHTML = '';
    const showLabels = bells.length <= 13;
    bells.forEach((b, i) => {
      const el = document.createElement('div');
      el.className = 'mark';
      el.style.left = (b.t / cfg.duration * 100) + '%';
      const label = document.createElement('span');
      label.textContent = showLabels || i === 0 || i === bells.length - 1 ? fmtMin(b.t) : '';
      el.appendChild(label);
      wrap.appendChild(el);
    });
  }

  function preview() {
    const cfg = readSettings();
    const bells = bellPlan(cfg);
    drawMarks(cfg, bells);
    $('time-left').textContent = fmt(cfg.duration);
    $('timeline-fill').style.width = '0%';
    const n = bells.filter((b) => b.kind === 'interval').length;
    $('next-bell').textContent = n
      ? `${n} interval bell${n > 1 ? 's' : ''}, every ${Number.isInteger(cfg.interval / 60) ? cfg.interval / 60 + ' min' : fmt(cfg.interval)}`
      : 'Bells at start and end';
  }

  function render() {
    const { cfg, bells } = state;
    const sitElapsed = state.elapsed - cfg.prep;
    const inPrep = sitElapsed < 0;

    if (inPrep) {
      $('phase').textContent = 'Settling in';
      $('time-left').textContent = fmt(-sitElapsed);
      $('next-bell').textContent = 'The sit begins with the first bell';
    } else {
      $('phase').textContent = state.paused ? 'Paused' : 'Meditating';
      $('time-left').textContent = fmt(cfg.duration - sitElapsed);
      const next = bells.find((b) => b.t > sitElapsed + 0.2);
      if (next) {
        const idx = bells.indexOf(next);
        $('next-bell').textContent = next.kind === 'end'
          ? `Final bell in ${fmt(next.t - sitElapsed)}`
          : `Bell ${idx} of ${bells.length - 2} in ${fmt(next.t - sitElapsed)}`;
      }
    }
    const pct = Math.min(100, Math.max(0, sitElapsed / cfg.duration * 100));
    $('timeline-fill').style.width = pct + '%';
    document.querySelectorAll('.mark').forEach((m, i) => {
      m.classList.toggle('done', !inPrep && bells[i] && bells[i].t <= sitElapsed + 0.2);
    });
    document.title = inPrep ? 'Mindfulness' : `${fmt(cfg.duration - sitElapsed)} · Mindfulness`;
  }

  // Put every remaining bell on the audio clock so it rings on time even
  // if the browser slows down this tab in the background.
  function scheduleBells() {
    const c = audio();
    const now = c.currentTime;
    const { cfg, bells } = state;
    for (const b of bells) {
      const at = cfg.prep + b.t - state.elapsed; // seconds from now
      if (at >= -0.05 && b.n > 0) strikeTimes(b.sound, b.n, now + Math.max(0.05, at));
    }
  }

  function loop() {
    state.elapsed = state.elapsedAtStart + (performance.now() - state.startedAt) / 1000;
    render();
    if (state.elapsed >= state.cfg.prep + state.cfg.duration) finish();
  }

  async function keepAwake(on) {
    try {
      if (on && 'wakeLock' in navigator) state.wakeLock = await navigator.wakeLock.request('screen');
      else if (!on && state.wakeLock) { await state.wakeLock.release(); state.wakeLock = null; }
    } catch (e) {}
  }

  function setButtons() {
    $('start').hidden = state.running;
    $('pause').hidden = !state.running;
    $('reset').hidden = !state.running;
    $('pause').textContent = state.paused ? 'Resume' : 'Pause';
    $('settings').classList.toggle('locked', state.running);
  }

  function start() {
    saveSettings();
    state.cfg = readSettings();
    Object.values(state.cfg.sounds).forEach((v) => { if (v.startsWith('custom:')) { const b = customBells[+v.split(':')[1]]; if (b) loadCustom(b); } });
    state.bells = bellPlan(state.cfg);
    drawMarks(state.cfg, state.bells);
    state.running = true; state.paused = false;
    state.elapsed = 0; state.elapsedAtStart = 0; state.startedAt = performance.now();
    // With settling-in time, a soft bell rings right away so you know the timer has begun.
    if (state.cfg.prep >= 3) strike('bell', audio().currentTime + 0.05, { gain: 0.5 });
    scheduleBells();
    state.tick = setInterval(loop, 200);
    keepAwake(true);
    setButtons(); render();
  }

  function pauseResume() {
    if (!state.running) return;
    if (state.paused) {
      state.paused = false;
      state.elapsedAtStart = state.elapsed;
      state.startedAt = performance.now();
      scheduleBells();
      state.tick = setInterval(loop, 200);
      keepAwake(true);
    } else {
      loop();
      state.paused = true;
      clearInterval(state.tick);
      cancelFutureStrikes();
      keepAwake(false);
    }
    setButtons(); render();
  }

  function stop() {
    clearInterval(state.tick);
    cancelFutureStrikes();
    state.running = false; state.paused = false;
    keepAwake(false);
    setButtons();
    $('phase').textContent = 'Ready';
    document.title = 'Mindfulness';
    preview();
  }

  function finish() {
    clearInterval(state.tick);
    state.running = false;
    keepAwake(false);
    setButtons();
    $('phase').textContent = 'Complete';
    $('time-left').textContent = '0:00';
    $('next-bell').textContent = 'Take a moment before you move on';
    $('timeline-fill').style.width = '100%';
    document.querySelectorAll('.mark').forEach((m) => m.classList.add('done'));
    document.title = 'Mindfulness';
  }

  $('start').addEventListener('click', start);
  $('pause').addEventListener('click', pauseResume);
  $('reset').addEventListener('click', stop);
  document.querySelectorAll('.listen').forEach((btn) => btn.addEventListener('click', () => {
    const moment = btn.dataset.for;
    const n = Math.max(1, Math.min(3, Math.round(num('strikes-' + moment, 0, 5, 1))));
    cancelFutureStrikes();
    strikeTimes($('sound-' + moment).value, n, audio().currentTime + 0.05);
  }));
  $('volume').addEventListener('input', () => {
    if (master) master.gain.value = +$('volume').value;
    saveSettings();
  });
  FIELDS.forEach((f) => $(f).addEventListener('change', () => { saveSettings(); if (!state.running) preview(); }));
  $('settings').addEventListener('submit', (e) => e.preventDefault());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.running && !state.paused) keepAwake(true);
  });
  preview();

  /* =========================================================
     4. BREATHING PRACTICES
     ========================================================= */
  const practices = window.PRACTICES || [];
  const breath = { run: null };
  const CUE = { in: 'Breathe in', out: 'Breathe out', hold: 'Hold' };
  const orb = $('breath-orb');
  const MIN_SCALE = 0.38;

  // Where the circle should be at the end of each step (0 = small, 1 = full).
  // Several "in" steps in a row share the way up, e.g. the double in-breath of a sigh.
  function levels(pattern) {
    const out = [];
    let level = 0;
    for (let i = 0; i < pattern.length; i++) {
      const [kind] = pattern[i];
      if (kind === 'in') {
        let runStart = i;
        while (runStart > 0 && pattern[runStart - 1][0] === 'in') runStart--;
        let runEnd = i;
        while (runEnd < pattern.length - 1 && pattern[runEnd + 1][0] === 'in') runEnd++;
        level = (i - runStart + 1) / (runEnd - runStart + 1);
      } else if (kind === 'out') {
        level = 0;
      }
      out.push(level);
    }
    return out;
  }

  const patternLabel = (p) => p.pattern.map(([k, s]) => s).join(' · ');
  // Practice length in minutes: 3, 5 or 10 (remembered on this device).
  let breathMinutes = 5;
  try { const m = +localStorage.getItem('mindfulness-breath-min'); if ([3, 5, 10].includes(m)) breathMinutes = m; } catch (e) {}
  const cycleLength = (p) => p.pattern.reduce((a, [, s]) => a + s, 0);
  const roundsFor = (p) => Math.max(1, Math.round(breathMinutes * 60 / cycleLength(p)));

  function showLength() {
    document.querySelectorAll('.len-btn').forEach((b) => {
      const on = +b.dataset.min === breathMinutes;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on);
    });
  }
  document.querySelectorAll('.len-btn').forEach((b) => b.addEventListener('click', () => {
    breathMinutes = +b.dataset.min;
    try { localStorage.setItem('mindfulness-breath-min', breathMinutes); } catch (e) {}
    showLength();
  }));
  showLength();

  function setOrb(level, seconds) {
    orb.style.transitionDuration = seconds + 's';
    orb.style.transform = `scale(${MIN_SCALE + (1 - MIN_SCALE) * level})`;
    orb.style.opacity = String(0.55 + 0.45 * level);
  }

  function stopBreath(done) {
    const run = breath.run;
    if (!run) return;
    clearTimeout(run.timer);
    clearInterval(run.counter);
    breath.run = null;
    cancelFutureStrikes();
    if (!state.running) keepAwake(false);
    setOrb(0, 1.5);
    $('breath-stage').classList.remove('active');
    $('breath-cue').textContent = done ? 'Well done' : 'Choose a practice';
    $('breath-count').innerHTML = done ? 'Notice how you feel' : '&nbsp;';
    $('breath-progress').innerHTML = '&nbsp;';
    $('breath-stop').hidden = true;
    document.querySelectorAll('.practice').forEach((el) => el.classList.remove('active'));
  }

  function startBreath(index) {
    stopBreath();
    const p = practices[index];
    const lv = levels(p.pattern);
    const run = { p, lv, rounds: roundsFor(p), round: 0, step: -1, timer: null, counter: null };
    breath.run = run;
    audio();
    keepAwake(true);
    $('breath-stage').classList.add('active');
    $('breath-stop').hidden = false;
    document.querySelectorAll('.practice').forEach((el, i) => el.classList.toggle('active', i === index));
    $('breath-stage').scrollIntoView({ behavior: 'smooth', block: 'center' });

    // a short moment to get ready
    $('breath-cue').textContent = 'Get comfortable';
    $('breath-count').textContent = p.title;
    setOrb(0, 1);
    run.timer = setTimeout(() => nextStep(run), 2500);
  }

  // Cue sounds: breathing in sounds a little higher, breathing out a little lower.
  const CUE_SOUNDS = {
    bowl:    { gain: 0.6, decay: 0.55, pitch: { in: 1.26, hold: 1.12, out: 1 } },
    tingsha: { gain: 0.5, decay: 0.45, pitch: { in: 1.12, hold: 1.06, out: 0.89 } },
    bell:    { gain: 0.55, decay: 0.7, pitch: { in: 1.26, hold: 1.12, out: 1 } },
    chime:   { gain: 1, decay: 1, pitch: { in: 1.5, hold: 1.25, out: 1 } }
  };
  function playCue(kind) {
    const type = $('breath-sound').value;
    const cue = CUE_SOUNDS[type];
    if (!cue) return;
    strike(type, audio().currentTime + 0.02, { gain: cue.gain, decay: cue.decay, pitch: cue.pitch[kind] || 1 });
  }
  try { const c = localStorage.getItem('mindfulness-cue'); if (c && CUE_SOUNDS[c] || c === 'off') $('breath-sound').value = c; } catch (e) {}
  $('breath-sound').addEventListener('change', () => {
    try { localStorage.setItem('mindfulness-cue', $('breath-sound').value); } catch (e) {}
    if (!breath.run) playCue('in'); // let you hear it
  });

  function nextStep(run) {
    if (breath.run !== run) return;
    run.step++;
    if (run.step >= run.p.pattern.length) { run.step = 0; run.round++; }
    if (run.round >= run.rounds) {
      if ($('breath-sound').value !== 'off') strike('bowl', audio().currentTime + 0.05, { gain: 0.7 });
      stopBreath(true);
      return;
    }
    const [kind, secs] = run.p.pattern[run.step];
    setOrb(run.lv[run.step], secs);
    $('breath-cue').textContent = CUE[kind] || kind;
    const remaining = Math.max(0, (run.rounds - run.round) * cycleLength(run.p) - run.p.pattern.slice(0, run.step).reduce((a, [, s]) => a + s, 0));
    $('breath-progress').textContent = `${run.p.title} · ${fmt(remaining)} left`;

    playCue(kind);

    let left = Math.ceil(secs);
    $('breath-count').textContent = left;
    clearInterval(run.counter);
    run.counter = setInterval(() => {
      left--;
      if (left > 0) $('breath-count').textContent = left;
    }, 1000);
    run.timer = setTimeout(() => nextStep(run), secs * 1000);
  }

  const plist = $('practices');
  practices.forEach((p, i) => {
    const li = document.createElement('li');
    li.className = 'practice';
    li.innerHTML = `
      <button class="practice-btn">
        <span class="label muted track-num">${String(i + 1).padStart(2, '0')}</span>
        <span class="practice-main">
          <span class="practice-title">${esc(p.title)}</span>
          <span class="practice-desc">${esc(p.description)}</span>
        </span>
        <span class="label muted practice-meta">${esc(patternLabel(p))}</span>
      </button>`;
    li.querySelector('button').addEventListener('click', () => startBreath(i));
    plist.appendChild(li);
  });
  $('breath-stop').addEventListener('click', () => stopBreath(false));
  setOrb(0, 0);

  /* =========================================================
     5. GUIDED MEDITATIONS — listen & download
     ========================================================= */
  const list = window.MEDITATIONS || [];
  const player = $('player');
  const ul = $('tracks');
  let current = null;

  const ICON_PLAY = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z"/></svg>';

  if (!list.length) $('tracks-empty').hidden = false;

  list.forEach((t, i) => {
    const li = document.createElement('li');
    li.className = 'track';
    const filename = t.file.split('/').pop();
    li.innerHTML = `
      <div class="track-row">
        <span class="label muted track-num">${String(i + 1).padStart(2, '0')}</span>
        <div>
          <h3>${esc(t.title)}</h3>
          ${t.description ? `<p>${esc(t.description)}</p>` : ''}
        </div>
        <span class="label muted track-dur">${esc(t.duration)}</span>
      </div>
      <div class="track-controls">
        <button class="play" aria-label="Play ${esc(t.title)}">${ICON_PLAY}</button>
        <div class="seek" role="slider" aria-label="Position" tabindex="0"><div class="seek-bar"><div class="seek-fill"></div></div></div>
        <span class="label muted track-time">0:00</span>
        <a class="label download" href="${esc(t.file)}" download="${esc(filename)}">Download →</a>
      </div>`;
    const ui = {
      li, track: t,
      btn: li.querySelector('.play'),
      fill: li.querySelector('.seek-fill'),
      time: li.querySelector('.track-time')
    };
    ui.btn.addEventListener('click', () => toggle(ui));
    const seek = li.querySelector('.seek');
    seek.addEventListener('click', (e) => {
      if (current !== ui) { toggle(ui); return; }
      const r = seek.getBoundingClientRect();
      if (player.duration) player.currentTime = ((e.clientX - r.left) / r.width) * player.duration;
    });
    seek.addEventListener('keydown', (e) => {
      if (current !== ui || !player.duration) return;
      if (e.key === 'ArrowRight') player.currentTime += 15;
      if (e.key === 'ArrowLeft') player.currentTime -= 15;
    });
    ul.appendChild(li);
  });

  function toggle(ui) {
    if (current === ui) {
      player.paused ? player.play() : player.pause();
      return;
    }
    if (current) reset(current);
    current = ui;
    player.src = ui.track.file;
    player.play().catch(() => {});
    if ('mediaSession' in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: ui.track.title, artist: 'Mindfulness' });
    }
  }

  function reset(ui) {
    ui.li.classList.remove('playing');
    ui.btn.innerHTML = ICON_PLAY;
    ui.fill.style.width = '0%';
    ui.time.textContent = '0:00';
  }

  player.addEventListener('play', () => { if (current) { current.li.classList.add('playing'); current.btn.innerHTML = ICON_PAUSE; } });
  player.addEventListener('pause', () => { if (current) { current.li.classList.remove('playing'); current.btn.innerHTML = ICON_PLAY; } });
  player.addEventListener('timeupdate', () => {
    if (!current) return;
    const d = player.duration || 0;
    current.fill.style.width = d ? (player.currentTime / d * 100) + '%' : '0%';
    current.time.textContent = d ? `${fmt(player.currentTime)} / ${fmt(d)}` : fmt(player.currentTime);
  });
  player.addEventListener('ended', () => { if (current) { reset(current); current = null; } });
  player.addEventListener('error', () => { if (current) current.time.textContent = 'File not found'; });
})();
