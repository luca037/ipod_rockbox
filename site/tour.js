/* The presentation: intro, the 8 parts one by one, then the closed iPod plays a song.
   Made for recording a video: panels and pointer are hidden. Esc or a click stops it.
   Uses the page's own functions (enterFocus, setView, ...) and those of ipod.js. */
let tourStop = null;                    // stops the running presentation
const TOUR_PARTS = [                    // per part: [caption, ms, what to do first]
  [['One piece of clear acrylic covers the whole face.', 3400]],
  [['A touch ring. Its five buttons are on the board behind it.', 3400]],
  [['2.5 inches, 320 × 240. Lit for just 0.1 % of a 51-hour battery run.', 3800]],
  [['Two ARM cores at 30 MHz and 64 MB of memory.', 3000],
    ['Button side: five switches, the audio chip and the boot flash.', 3600, () => document.getElementById('fpSep').click()],
    ['Chip side: processor, memory, video chip and power.', 3800, () => document.getElementById('fpFlip').click()],
    ['The processor. Playing AAC music keeps it awake 97 % of the time.', 3800, () => selectComp(CO.board.findIndex(c => c.label === 'PP5021C'))]],
  [['The metal frame that holds display and board together.', 2600],
    ['From behind: the chips look out through seven windows.', 3400, () => document.getElementById('fpFlip').click()]],
  [['The hard disk is gone. This adapter takes its place…', 2800],
    ['…with a 64 GB SD card.', 3200, () => document.getElementById('fpSep').click()]],
  [['About 3000 mAh: 51.2 hours of music on one charge.', 3800]],
  [['Polished steel. The hold switch broke, so Rockbox locks the keys in software.', 3600],
    ['It says 160 GB. Inside: a 64 GB card and a custom Rockbox build.', 3400, () => document.getElementById('fpFlip').click()]],
];

/* ---------- a short original tune (Web Audio), 8 bars, 16 s ---------- */
const TUNE_LEN = 16;
function tune(ctx, t0) {
  const out = ctx.createGain(), soft = ctx.createBiquadFilter(), beat = .5, hz = n => 440 * 2 ** ((n - 69) / 12);
  soft.type = 'lowpass'; soft.frequency.value = 3800;
  soft.connect(out); out.connect(ctx.destination);
  out.gain.setValueAtTime(.55, t0); out.gain.setValueAtTime(.55, t0 + TUNE_LEN - 2); out.gain.linearRampToValueAtTime(0, t0 + TUNE_LEN);
  const note = (type, n, at, len, vol) => {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + at * beat, e = t + len * beat;
    o.type = type; o.frequency.value = hz(n);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(vol * .35, e - .03); g.gain.linearRampToValueAtTime(0, e);
    o.connect(g); g.connect(soft); o.start(t); o.stop(e + .02);
  };
  const noise = ctx.createBuffer(1, ctx.sampleRate * .05, ctx.sampleRate), d = noise.getChannelData(0), r = rng(7);
  for (let i = 0; i < d.length; i++) d[i] = (r() * 2 - 1) * (1 - i / d.length) ** 3;
  const hat = (at, vol) => { const s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000; s.buffer = noise; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(out); s.start(t0 + at * beat); };
  const kick = at => { const o = ctx.createOscillator(), g = ctx.createGain(), t = t0 + at * beat; o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(45, t + .12); g.gain.setValueAtTime(.5, t); g.gain.linearRampToValueAtTime(0, t + .2); o.connect(g); g.connect(out); o.start(t); o.stop(t + .22); };
  const chords = [[50, 57, 62, 66, 69], [47, 54, 59, 62, 69], [43, 55, 59, 62, 66], [45, 57, 61, 64, 71]];   // Dmaj, Bm7, Gmaj7, Aadd9
  const lead = [[0, 78, 1.5], [1.5, 76, .5], [2, 74, 1], [3, 69, 1], [4, 71, 1.5], [5.5, 74, 2], [8, 78, 1], [9, 79, .5], [9.5, 78, 1.5], [11, 74, 1], [12, 76, 1.5], [13.5, 73, .5], [14, 69, 1.5]];
  for (let bar = 0; bar < 8; bar++) {
    const c = chords[bar % 4], b = bar * 4;
    note('triangle', c[0] - 12, b, 1.4, .34); note('triangle', c[0] - 12, b + 1.5, .5, .24); note('triangle', c[0], b + 2.5, 1.2, .26);
    [1, 2, 3, 4, 3, 2, 4, 3].forEach((k, i) => note('square', c[k] + 12, b + i * .5, .45, .045));
    for (const k of [1, 2, 3]) note('sine', c[k], b, 3.9, .05);
    if (bar >= 1) { kick(b); kick(b + 2); }
    if (bar >= 2) for (let i = 0; i < 8; i++) hat(b + i * .5, i % 2 ? .16 : .07);
  }
  for (const [at, n, len] of lead) { note('triangle', n, at + 8, len, .2); if (at < 14) note('triangle', n, at + 24, len, .2); }
  note('triangle', 74, 38, 2, .2);
  return out;
}

/* ---------- running it ---------- */
// from: 0 = everything, 1-7 = start at that part, 8 = only the ending
function playTour(from = 0) {
  if (tourStop) return;
  const cap = document.getElementById('tourCap'), finger = document.getElementById('finger'), body = document.body;
  // created during the click, or the browser would keep it silent
  let audio = null;
  try { audio = new AudioContext(); } catch { /* no sound then */ }
  let timer = 0, over = false, cancel = null;
  const wait = ms => new Promise((ok, no) => { cancel = no; timer = setTimeout(ok, ms); });
  const caption = async (top, title, text) => {
    cap.classList.remove('on');
    await wait(260);
    cap.innerHTML = `<small>${top}</small><b>${title}</b><p>${text}</p>`;
    cap.classList.add('on');
  };
  const hideCap = () => cap.classList.remove('on');
  // a slow camera move in the overview
  const glideView = (to, ms) => new Promise((ok, no) => {
    cancel = no;
    const from = { ...view }, t0 = performance.now();
    body.classList.add('still'); device.classList.remove('anim');
    const step = now => {
      if (over) return;
      const u = Math.max(0, Math.min(1, (now - t0) / ms)), e = u * u * (3 - 2 * u);
      for (const k in to) view[k] = from[k] + (to[k] - from[k]) * e;
      layout();
      if (u < 1) requestAnimationFrame(step); else { body.classList.remove('still'); ok(); }
    };
    requestAnimationFrame(step);
  });
  // the finger on the wheel: angle in degrees (0 = right), or the centre button
  let at = 45;
  const touch = centre => {
    const r = PARTS[1].el.querySelector('.face').getBoundingClientRect(), R = centre ? 0 : r.width * .36;
    finger.style.left = r.left + r.width / 2 + R * Math.cos(at * Math.PI / 180) + 'px';
    finger.style.top = r.top + r.height / 2 + R * Math.sin(at * Math.PI / 180) + 'px';
  };
  const turn = async n => { for (let i = 0; i < n; i++) { for (let k = 0; k < 6; k++) { at += 7; touch(); await wait(38); } ipodTurn(1); } await wait(420); };
  const press = async b => {
    touch(true); await wait(380);
    finger.classList.add('down'); flash(b, true); await wait(170);
    ipodPress(b);
    finger.classList.remove('down'); flash(b, false); await wait(620);
  };

  const block = e => {                  // the presentation ignores everything but Esc and a click
    if (e.ctrlKey || e.metaKey || e.altKey || /^F\d+$/.test(e.key || '')) return;   // recording shortcuts, full screen
    e.preventDefault(); e.stopImmediatePropagation();
    if (e.type === 'pointerdown' || e.key === 'Escape') tourStop();
  };
  const events = ['pointerdown', 'keydown', 'wheel'];
  events.forEach(t => addEventListener(t, block, { capture: true, passive: false }));

  const finish = () => {
    if (over) return;
    over = true; tourStop = null;
    clearTimeout(timer);
    if (cancel) cancel('stopped');
    events.forEach(t => removeEventListener(t, block, { capture: true }));
    if (introOff) introOff();
    if (audio) audio.close();
    st.playing = false;
    hideCap(); finger.classList.remove('on', 'down');
    body.classList.remove('tour', 'still');
    for (const b of ['select', 'menu', 'prev', 'next', 'play']) flash(b, false);
    exitFocus(); setView('front'); drawScreen();
  };
  tourStop = finish;

  (async () => {
    body.classList.add('tour');
    if (st.locked) ipodLock();
    st.lit = true; st.splash = ''; st.quick = false; st.wps = false; st.stack = []; ROOT.sel = 0; st.playing = false; st.pos = 0;
    drawScreen();
    if (!from) {
      playIntro();
      while (introOff) await wait(50);
      await caption('2006 · rebuilt', 'iPod Video 5.5G', 'New storage, a bigger battery and a custom Rockbox.');
      await wait(3600);
    } else setView('exploded');
    for (const [i, steps] of TOUR_PARTS.entries()) {
      if (i + 1 < from) continue;
      hideCap();
      enterFocus(i);
      await wait(500);
      for (const [text, ms, act] of steps) {
        if (act) act();
        await caption(`Part ${i + 1} / ${PARTS.length}`, PARTS[i].name, text);
        await wait(ms);
      }
    }
    hideCap();
    device.classList.add('anim'); exitFocus();
    await wait(1500);
    await glideView({ rx: 0, ry: 0, t: 0, zoom: 2 }, 2200);
    document.getElementById('explode').value = 0;
    await caption('Back together', 'Press play', 'Rockbox 4.0, custom build.');
    touch(); finger.classList.add('on');
    await wait(900);
    await turn(1); await press('select');                       // Database
    at = 45; touch(); await turn(2); await press('select');     // Track
    touch(true); await wait(300); await press('select');        // the first song
    finger.classList.remove('on');
    if (audio) { audio.resume(); tune(audio, audio.currentTime + .05); }
    await caption('Now playing', TRACKS[st.track].t, TRACKS[st.track].a);
    await wait(TUNE_LEN * 1000 + 400);
    finish();
  })().catch(e => { if (e !== 'stopped') { console.error(e); finish(); } });
}
document.getElementById('tour').onclick = e => { e.currentTarget.blur(); playTour(); };
