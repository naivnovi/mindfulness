(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);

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
    }
  };

  function strike(type, when) {
    const c = audio();
    const s = SOUNDS[type] || SOUNDS.gong;
    const nodes = [];
    const out = c.createGain();
    out.gain.value = s.gain;
    out.connect(master);

    for (const [ratio, amp, decay] of s.partials) {
      const osc = c.createOscillator();
      const g = c.createGain();
      osc.type = 'sine';
      osc.frequency.value = s.base * ratio;
      g.gain.setValueAtTime(0.0001, when);
      g.gain.exponentialRampToValueAtTime(amp, when + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, when + decay);
      osc.connect(g).connect(out);
      osc.start(when);
      osc.stop(when + decay + 0.1);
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
    scheduled.push({ when, nodes });
  }

  function strikeTimes(type, count, when) {
    const gap = (SOUNDS[type] || SOUNDS.gong).gap;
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
  const FIELDS = ['duration', 'interval', 'prep', 'sound', 'volume', 'strikes-start', 'strikes-interval', 'strikes-end'];
  const STORE_KEY = 'mindfulness-timer';

  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
    FIELDS.forEach((f) => { if (saved[f] != null) $(f).value = saved[f]; });
  } catch (e) {}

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
      sound: $('sound').value,
      startStrikes: Math.round(num('strikes-start', 0, 5, 1)),
      intervalStrikes: Math.round(num('strikes-interval', 0, 5, 1)),
      endStrikes: Math.round(num('strikes-end', 0, 5, 3))
    };
  }

  // Bell moments within the sit, in seconds from the start of meditation.
  function bellPlan(cfg) {
    const bells = [{ t: 0, kind: 'start', n: cfg.startStrikes }];
    if (cfg.interval > 0) {
      for (let t = cfg.interval; t < cfg.duration - 0.5; t += cfg.interval) {
        bells.push({ t, kind: 'interval', n: cfg.intervalStrikes });
      }
    }
    bells.push({ t: cfg.duration, kind: 'end', n: cfg.endStrikes });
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
      if (at >= -0.05 && b.n > 0) strikeTimes(cfg.sound, b.n, now + Math.max(0.05, at));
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
    state.bells = bellPlan(state.cfg);
    drawMarks(state.cfg, state.bells);
    state.running = true; state.paused = false;
    state.elapsed = 0; state.elapsedAtStart = 0; state.startedAt = performance.now();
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
  $('preview').addEventListener('click', () => {
    audio();
    strike($('sound').value, ctx.currentTime + 0.05);
  });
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
     4. GUIDED MEDITATIONS — listen & download
     ========================================================= */
  const list = window.MEDITATIONS || [];
  const player = $('player');
  const ul = $('tracks');
  let current = null;

  const ICON_PLAY = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5v11l9-5.5z"/></svg>';
  const ICON_PAUSE = '<svg viewBox="0 0 14 14" aria-hidden="true"><path d="M3 1.5h3v11H3zM8 1.5h3v11H8z"/></svg>';
  const esc = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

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
