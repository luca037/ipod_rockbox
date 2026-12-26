/* The iPod's screen: a small Rockbox-like interface (320 x 240), drawn as SVG.
   The page calls ipodPress(button), ipodHold(button) and ipodTurn(steps); drawScreen() redraws.
   Menu names follow Rockbox 4.0's real menus; the songs are made up. */
const TRACKS = [
  { t: '24 Megahertz', a: 'The Boosters', al: 'Custom Build', len: 218, c: ['#ff8a3d', '#c2347a', '#3b2a8f'] },
  { t: 'Race to Idle (Rejected)', a: 'The Boosters', al: 'Custom Build', len: 184, c: ['#ff8a3d', '#c2347a', '#3b2a8f'] },
  { t: 'Wait State', a: 'The Boosters', al: 'Custom Build', len: 203, c: ['#ff8a3d', '#c2347a', '#3b2a8f'] },
  { t: 'Fifty-Six Hours', a: 'Low Battery Blues', al: 'PCF50605', len: 251, c: ['#7ee2a8', '#1f8a7a', '#12324a'] },
  { t: 'Trickle Charge', a: 'Low Battery Blues', al: 'PCF50605', len: 229, c: ['#7ee2a8', '#1f8a7a', '#12324a'] },
  { t: 'Reseat the Cable', a: 'DD10 & DD11', al: 'Bit Flips', len: 196, c: ['#9fd0ff', '#3a66d6', '#241a52'] },
  { t: 'Zero Differences', a: 'DD10 & DD11', al: 'Bit Flips', len: 242, c: ['#9fd0ff', '#3a66d6', '#241a52'] },
  { t: 'Hold Switch Lament', a: 'Software Lock', al: 'Always Unlocked', len: 175, c: ['#ffe28a', '#d0603a', '#5a1f2e'] },
];
// battery voltage of the real 56.3 h run of 2026-12-21: [hours, mV]
const BATTERY_RUN = [[0.0,4131],[0.9,4107],[1.9,4094],[2.8,4080],[3.8,4071],[4.7,4056],[5.6,4046],[6.6,4034],[7.5,4024],[8.5,4010],[9.4,4000],[10.3,3985],[11.3,3973],[12.2,3952],[13.1,3931],[14.1,3918],[15.0,3908],[16.0,3896],[16.9,3890],[17.8,3881],[18.8,3872],[19.7,3866],[20.7,3859],[21.6,3849],[22.5,3843],[23.5,3837],[24.4,3833],[25.4,3826],[26.3,3820],[27.2,3814],[28.2,3809],[29.1,3800],[30.0,3797],[31.0,3791],[31.9,3790],[32.9,3786],[33.8,3780],[34.7,3774],[35.7,3767],[36.6,3764],[37.6,3755],[38.5,3752],[39.4,3744],[40.4,3741],[41.3,3737],[42.3,3729],[43.2,3726],[44.1,3718],[45.1,3707],[46.0,3703],[46.9,3695],[47.9,3681],[48.8,3673],[49.8,3672],[50.7,3670],[51.6,3668],[52.6,3658],[53.5,3642],[54.5,3584],[55.4,3490],[56.3,3343]];
const THEMES = {
  Amber: { bg: '#0b0d12', bar: '#1a1e27', ink: '#f2f4f8', mid: '#c9cfdb', dim: '#8d95a5', line: '#2a2f3a', sel: '#ffcf5c', on: '#111' },
  Paper: { bg: '#f3f1ea', bar: '#dcd8cc', ink: '#1c1d20', mid: '#44464c', dim: '#74767d', line: '#cfcabd', sel: '#2f5fc4', on: '#fff' },
  Terminal: { bg: '#020a04', bar: '#062010', ink: '#8dffb0', mid: '#5fd98a', dim: '#3b9a5e', line: '#0e3a1e', sel: '#5fd98a', on: '#02140a' },
};
const set = { Theme: 'Amber', Volume: -11, Bass: 0, Treble: 0, Shuffle: 'Yes', Repeat: 'All', Brightness: 32, 'Backlight Timeout': 'On',
  'Accessory Power Supply': 'No', 'Line Out': 'No', 'Battery Capacity': 2900 };
const DEFAULTS = { ...set };
const st = { track: 0, pos: 83, playing: true, stack: [], wps: true, splash: '', locked: false, lit: true, volUntil: 0, watch: { on: false, ms: 0, at: 0 } };
const fmt = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const range = (a, b, d = 1) => Array.from({ length: Math.floor((b - a) / d) + 1 }, (_, i) => a + i * d);

/* ---------- menus: { l: label, v: value shown right, go: what select does } ---------- */
const open_ = (title, items, extra) => () => { st.stack.push({ title, items, sel: 0, top: 0, ...extra }); };
const sub = (l, items) => ({ l, more: true, go: open_(l, items) });
const say = (l, text) => ({ l, go: () => splash(text) });
const page = (l, lines, draw) => ({ l, more: true, go: open_(l, () => [], { lines, draw }) });
function option(key, values, unit = '', label = key) {
  const show = v => `${v}${unit}`;
  return { l: label, v: () => show(set[key]), go: () => {
    const before = set[key];
    st.stack.push({ title: label, items: () => values.map(v => ({ l: show(v), go: () => { st.stack.pop(); } })), sel: Math.max(0, values.indexOf(before)), top: 0,
      pick: i => { set[key] = values[i]; }, cancel: () => { set[key] = before; } });
  } };
}
const yesNo = key => option(key, ['Yes', 'No']);
const song = i => ({ l: TRACKS[i].t, icon: '♪', go: () => play(i) });
const songs = f => () => TRACKS.map((t, i) => i).filter(i => f(TRACKS[i])).map(song);
const uniq = k => [...new Set(TRACKS.map(t => t[k]))];
const albums = f => () => uniq('al').filter(al => TRACKS.some(t => t.al === al && f(t))).map(al => sub(al, songs(t => t.al === al)));
const soundMenu = () => [option('Volume', range(-90, 6), ' dB'), option('Bass', range(-12, 12), ' dB'), option('Treble', range(-12, 12), ' dB')];
const playbackMenu = () => [yesNo('Shuffle'), option('Repeat', ['Off', 'All', 'One'])];
const benchPage = page('Battery Bench', [], drawBench);
const powerPage = page('Power stats', ['Full battery run, 56.3 h', '', 'CPU boosted    0.3 %', 'CPU asleep    25.6 %', 'Storage on     0.36 %', 'Backlight on   0.52 %', '', 'Storage starts  2 per hour', 'Boosts         64 per hour']);
const files = () => [
  { l: '.rockbox', icon: '▸', more: true, go: open_('.rockbox', () => [{ l: 'config.cfg', icon: '≡', go: open_('config.cfg', () => [], { lines: ['volume: ' + set.Volume, 'shuffle: ' + (set.Shuffle === 'Yes' ? 'on' : 'off'), 'brightness: ' + set.Brightness, 'battery capacity: ' + set['Battery Capacity']] }) },
    { ...say('rockbox.ipod', 'This is what you are running'), icon: '≡' }]) },
  { l: 'Music', icon: '▸', more: true, go: open_('Music', () => uniq('a').map(a => ({ ...sub(a, albums(t => t.a === a)), icon: '▸' }))) },
  { l: 'codec_test', icon: '▸', more: true, go: open_('codec_test', () => [{ ...page('song.m4a', ['test_codec, AAC-LC 128k', '', 'MHz needed for realtime:', 'one core    28.7', 'two cores   16.7', '', 'The CPU runs at 24 MHz']), icon: '♪' }]) },
  { ...benchPage, l: 'battery_bench.txt', icon: '≡' },
];
const ROOT = { title: 'Rockbox', sel: 0, top: 0, items: () => [
  sub('Files', files),
  sub('Database', () => [sub('Artist', () => uniq('a').map(a => sub(a, albums(t => t.a === a)))), sub('Album', albums(() => true)), sub('Track', songs(() => true)), { l: 'Shuffle Songs', go: () => { set.Shuffle = 'Yes'; play(Math.floor(Math.random() * TRACKS.length)); } }]),
  { l: st.playing || st.pos ? 'Now Playing' : 'Resume Playback', go: () => { st.wps = true; } },
  sub('Settings', () => [
    sub('Sound Settings', soundMenu), sub('Playback Settings', playbackMenu),
    sub('General Settings', () => [
      sub('Display', () => [option('Brightness', range(1, 32)), option('Backlight Timeout', ['On', '5 s', '15 s', '30 s'])]),
      sub('System', () => [option('Battery Capacity', range(400, 3200, 100), ' mAh'), yesNo('Accessory Power Supply'), yesNo('Line Out')])]),
    sub('Theme Settings', () => [option('Theme', Object.keys(THEMES))]),
    sub('Manage Settings', () => [{ l: 'Reset Settings', go: () => { Object.assign(set, DEFAULTS); splash('Settings reset'); } }])]),
  say('Recording', 'Nothing to record on a web page'),
  sub('Playlists', () => [sub('View Current Playlist', songs(() => true))]),
  sub('Plugins', () => [say('Games', 'No games on this web page'), sub('Applications', () => [benchPage, page('Stopwatch', [], drawWatch)])]),
  sub('System', () => [
    page('Rockbox Info', () => ['Version: f2998852a9-261224', 'Rockbox 4.0 + 14 patches', '', 'Buffer: 64 MB RAM', 'Battery: 3.7 V, ' + set['Battery Capacity'] + ' mAh', 'Disk: 60350 MB (iFlash)']),
    page('Running Time', ['Best run:  56.3 h', 'Baseline:  49.1 h', '', 'Race to idle: 25 % less']),
    sub('Debug', () => [powerPage, page('View disk info', ['iFlash-Platform iPod Adapters', 'Firmware: iFlash85', 'Size: 60350 MB', 'SSD detected: yes', 'DMA mode: UDMA 2', 'Power mgmt: unsupported'])])]),
  sub('Shortcuts', () => [powerPage, benchPage, sub('Sound Settings', soundMenu)]),
] };
const top_ = () => st.stack[st.stack.length - 1] || ROOT;

/* ---------- actions ---------- */
let splashT = 0, idleT = 0;
function splash(text, ms = 1300) { st.splash = text; clearTimeout(splashT); splashT = setTimeout(() => { st.splash = ''; drawScreen(); }, ms); }
function play(i) { st.track = i; st.pos = 0; st.playing = true; st.wps = true; }
function skip(d) {
  const n = TRACKS.length;
  if (set.Shuffle === 'Yes' && d > 0) st.track = (st.track + 1 + Math.floor(Math.random() * (n - 1))) % n;
  else st.track = (st.track + d + n) % n;
  st.pos = 0;
}
// any button lights the screen; while locked that is all it does
function wake() {
  const wasLit = st.lit;
  st.lit = true;
  clearTimeout(idleT);
  const s = parseInt(set['Backlight Timeout']);
  if (st.locked || s) idleT = setTimeout(() => { st.lit = false; drawScreen(); }, st.locked ? 2500 : s * 1000);
  if (st.locked) { splash('Keylock is on'); drawScreen(); return false; }
  return wasLit;
}
function ipodLock() {
  st.locked = !st.locked;
  clearTimeout(idleT);
  st.lit = true;
  splash(st.locked ? 'Buttons locked' : 'Buttons unlocked', 700);
  if (st.locked) idleT = setTimeout(() => { st.lit = false; drawScreen(); }, 700); else wake();
  drawScreen();
}
function ipodPress(b) {
  if (!wake()) return drawScreen();
  st.splash = '';
  if (st.quick) {
    if (b === 'prev') set.Shuffle = set.Shuffle === 'Yes' ? 'No' : 'Yes';
    else if (b === 'next') set.Repeat = { Off: 'All', All: 'One', One: 'Off' }[set.Repeat];
    else if (b === 'play') { const k = Object.keys(THEMES); set.Theme = k[(k.indexOf(set.Theme) + 1) % k.length]; }
    else st.quick = false;
  } else if (b === 'play') st.playing = !st.playing;
  else if (st.wps) {
    if (b === 'menu') st.wps = false;
    else if (b === 'next') skip(1);
    else if (b === 'prev') { if (st.pos > 3) st.pos = 0; else skip(-1); }
    else { st.wps = false; st.stack = []; ROOT.sel = 0; files_(); }
  } else {
    const m = top_(), items = m.items();
    if (b === 'menu' || b === 'prev') { if (m.cancel) m.cancel(); if (st.stack.length) st.stack.pop(); else if (b === 'menu') st.wps = true; }
    else if (m.draw === drawWatch) { const w = st.watch; if (w.on) w.ms += Date.now() - w.at; w.on = !w.on; w.at = Date.now(); }
    else if (items[m.sel]) items[m.sel].go();
  }
  wake();
  drawScreen();
}
const files_ = () => ROOT.items()[0].go();
function ipodHold(b) {
  if (!wake()) return drawScreen();
  if (b === 'menu') st.quick = !st.quick;
  else if (b === 'play') { st.playing = false; st.pos = 0; st.wps = false; splash('Playback stopped'); }
  else if (b === 'select' && st.wps) { st.wps = false; st.stack = []; open_('Context Menu', () => [sub('Sound Settings', soundMenu), sub('Playback Settings', playbackMenu),
    page('Show Track Info', () => { const t = TRACKS[st.track]; return ['Title:  ' + t.t, 'Artist: ' + t.a, 'Album:  ' + t.al, 'Length: ' + fmt(t.len), '', 'AAC-LC, 128 kbps']; })])(); }
  else if (b === 'select' && top_().draw === drawWatch) st.watch = { on: false, ms: 0, at: 0 };
  drawScreen();
}
// seeking: called repeatedly while previous / next is held
function ipodSeek(d) {
  if (!st.wps || st.quick || !wake()) return;
  st.pos = Math.max(0, Math.min(TRACKS[st.track].len - 1, st.pos + d));
  drawScreen();
}
function ipodTurn(n) {
  if (!wake()) return drawScreen();
  if (st.quick) return;
  if (st.wps) { set.Volume = Math.max(-90, Math.min(6, set.Volume + n)); st.volUntil = Date.now() + 1500; setTimeout(drawScreen, 1550); }
  else { const m = top_(), len = m.items().length; if (len) { m.sel = Math.max(0, Math.min(len - 1, m.sel + n)); if (m.pick) m.pick(m.sel); } }
  drawScreen();
}

/* ---------- drawing ---------- */
const ROWS = 8, ROW = 27, BAR = 20;
const T = (x, y, t, size, fill, o = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-family="${/mono/.test(o) ? 'ui-monospace,monospace' : 'sans-serif'}" ${o.replace('mono', '')}>${t}</text>`;
const END = 'text-anchor="end" ', MID = 'text-anchor="middle" ';
const cut_ = (t, n) => t.length > n ? t.slice(0, n - 1) + '…' : t;
const now_ = () => new Date().toTimeString().slice(0, 5);
function screenBody() {
  const c = THEMES[set.Theme];
  if (!st.lit) return `<rect width="320" height="240" fill="#020203"/>`;
  let s = `<rect width="320" height="240" fill="${c.bg}"/>`;
  s += st.quick ? quickBody(c) : st.wps ? wpsBody(c) : listBody(c);
  // status bar
  const title = st.quick ? 'Quick Screen' : st.wps ? 'Now Playing' : top_().title;
  s += `<rect width="320" height="${BAR}" fill="${c.bar}"/>`;
  s += st.playing ? `<path d="M8,5.5 v9 l7,-4.5 Z" fill="${c.sel}"/>` : `<path d="M8,5.5 h2.5 v9 h-2.5 Z M12.5,5.5 h2.5 v9 h-2.5 Z" fill="${c.dim}"/>`;
  s += T(22, 14.5, cut_(title, 28), 12, c.ink, 'font-weight="600"') + T(274, 14.5, now_(), 11, c.mid, END);
  s += `<rect x="282" y="5.5" width="26" height="9" rx="1.5" fill="none" stroke="${c.mid}"/><rect x="308.5" y="8" width="2" height="4" fill="${c.mid}"/><rect x="284" y="7.5" width="18" height="5" fill="#4fc988"/>`;
  if (st.splash) {
    const w = Math.min(300, 40 + st.splash.length * 8);
    s += `<rect x="${160 - w / 2}" y="100" width="${w}" height="40" rx="3" fill="${c.bar}" stroke="${c.sel}" stroke-width="1.5"/>` + T(160, 125, st.splash, 14, c.ink, MID);
  }
  const dark = (32 - set.Brightness) / 32 * .75;
  return dark ? s + `<rect width="320" height="240" fill="#000" opacity="${dark.toFixed(2)}"/>` : s;
}
function wpsBody(c) {
  const tr = TRACKS[st.track], p = st.pos / tr.len;
  let s = `<defs><linearGradient id="cover" x1="0" y1="0" x2="1" y2="1">${tr.c.map((x, i) => `<stop offset="${i * .5}" stop-color="${x}"/>`).join('')}</linearGradient></defs>`;
  s += `<rect x="14" y="36" width="112" height="112" rx="3" fill="url(#cover)"/>`;
  for (let i = 0; i < 18; i++) { const h = 10 + 30 * Math.abs(Math.sin(i * 1.7 + TRACKS.findIndex(t => t.al === tr.al))); s += `<rect x="${22 + i * 5.5}" y="${120 - h}" width="3" height="${h}" fill="rgba(255,255,255,.55)"/>`; }
  s += T(138, 58, cut_(tr.t, 20), 16, c.ink, 'font-weight="700"') + T(138, 80, tr.a, 13, c.mid) + T(138, 99, tr.al, 12, c.dim);
  s += T(138, 132, 'AAC-LC · 128 kbps', 10, c.dim, 'mono');
  s += T(138, 147, `${st.track + 1} / ${TRACKS.length}${set.Shuffle === 'Yes' ? ' · shuffle' : ''}${set.Repeat !== 'Off' ? ' · repeat ' + set.Repeat.toLowerCase() : ''}`, 10, c.dim, 'mono');
  if (Date.now() < st.volUntil) {         // volume bar takes the place of the progress bar
    const v = (set.Volume + 90) / 96;
    s += T(14, 184, 'Volume', 12, c.mid) + T(306, 184, set.Volume + ' dB', 12, c.ink, END + 'mono');
    return s + `<rect x="14" y="194" width="292" height="10" rx="2" fill="${c.line}"/><rect x="14" y="194" width="${(292 * v).toFixed(1)}" height="10" rx="2" fill="${c.sel}"/>`;
  }
  s += `<rect x="14" y="178" width="292" height="6" rx="3" fill="${c.line}"/><rect x="14" y="178" width="${(292 * p).toFixed(1)}" height="6" rx="3" fill="${c.sel}"/><circle cx="${(14 + 292 * p).toFixed(1)}" cy="181" r="5" fill="${c.ink}"/>`;
  s += T(14, 204, fmt(st.pos), 11, c.mid, 'mono') + T(306, 204, '-' + fmt(tr.len - st.pos), 11, c.mid, END + 'mono');
  return s + T(160, 229, `vol ${set.Volume} dB · 24 MHz`, 9, c.dim, MID + 'mono');
}
function listBody(c) {
  const m = top_();
  if (m.draw) return m.draw(c);
  if (m.lines) return (typeof m.lines === 'function' ? m.lines() : m.lines).map((t, i) => T(14, 46 + i * 21, t.replace(/ /g, '\u00a0'), 13, i ? c.mid : c.ink, 'mono')).join('');
  const items = m.items(), n = items.length;
  m.sel = Math.min(m.sel, n - 1);
  m.top = Math.max(Math.min(m.top, m.sel), m.sel - ROWS + 1, 0);
  const wide = n > ROWS ? 312 : 320;
  let s = '';
  items.slice(m.top, m.top + ROWS).forEach((it, k) => {
    const i = m.top + k, y = BAR + 2 + k * ROW, on = i === m.sel, v = it.v ? it.v() : '';
    if (on) s += `<rect x="0" y="${y}" width="${wide}" height="${ROW}" fill="${c.sel}"/>`;
    if (it.icon) s += T(12, y + 18.5, it.icon, 13, on ? c.on : c.dim);
    s += T(it.icon ? 32 : 12, y + 18.5, cut_(it.l, v ? 24 : 32), 15, on ? c.on : c.ink);
    if (v) s += T(wide - 10, y + 18.5, v, 13, on ? c.on : c.dim, END);
    else if (it.more) s += `<path d="M${wide - 16},${y + 9} l5,4.5 l-5,4.5" fill="none" stroke="${on ? c.on : c.dim}" stroke-width="1.8"/>`;
  });
  if (n > ROWS) { const H = 240 - BAR; s += `<rect x="314" y="${BAR}" width="6" height="${H}" fill="${c.line}"/><rect x="314" y="${(BAR + H * m.top / n).toFixed(1)}" width="6" height="${(H * ROWS / n).toFixed(1)}" fill="${c.dim}"/>`; }
  return s;
}
function quickBody(c) {
  const cell = (x, y, l, v) => T(x, y, l, 12, c.dim, MID) + T(x, y + 19, v, 16, c.ink, MID + 'font-weight="600"');
  return cell(72, 118, 'Shuffle', set.Shuffle) + cell(248, 118, 'Repeat', set.Repeat) + cell(160, 188, 'Theme', set.Theme) +
    `<path d="M128,121 l-8,6 l8,6 Z M192,121 l8,6 l-8,6 Z M154,163 l6,8 l6,-8 Z" fill="${c.sel}"/>` + T(160, 60, 'MENU to leave', 11, c.dim, MID);
}
function drawBench(c) {
  const X = h => 44 + h / 58 * 262, Y = v => 196 - (v - 3300) / 900 * 150;
  let s = T(14, 38, '56.3 h, 24 MHz build', 12, c.ink, 'font-weight="600"') + T(306, 38, `${BATTERY_RUN[0][1]} → ${BATTERY_RUN[BATTERY_RUN.length - 1][1]} mV`, 11, c.dim, END + 'mono');
  for (const v of [3400, 3600, 3800, 4000, 4200]) s += `<path d="M44,${Y(v)} H306" stroke="${c.line}"/>` + T(38, Y(v) + 3.5, (v / 1000).toFixed(1), 10, c.dim, END + 'mono');
  for (const h of [0, 10, 20, 30, 40, 50]) s += T(X(h), 212, h, 10, c.dim, MID + 'mono');
  return s + `<path d="M${BATTERY_RUN.map(([h, v]) => `${X(h).toFixed(1)},${Y(v).toFixed(1)}`).join(' L')}" fill="none" stroke="${c.sel}" stroke-width="2.2" stroke-linejoin="round"/>` + T(175, 230, 'hours of playback · volts', 10, c.dim, MID);
}
function drawWatch(c) {
  const w = st.watch, ms = w.ms + (w.on ? Date.now() - w.at : 0);
  return T(160, 130, `${String(Math.floor(ms / 60000)).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}.${Math.floor(ms / 100) % 10}`, 44, c.ink, MID + 'mono') +
    T(160, 170, 'Select: ' + (w.on ? 'stop' : 'start') + ' · hold Select: reset', 11, c.dim, MID);
}
function drawScreen() {
  const el = document.querySelector('.lcdScreen');
  if (el) el.innerHTML = screenBody().replace(/(id="|url\(#)/g, `$1${el.dataset.p}`);
  if (GLR) GLR.screen();
}
setInterval(() => {
  if (st.playing && ++st.pos >= TRACKS[st.track].len) { if (set.Repeat === 'One') st.pos = 0; else skip(1); }
  if (st.lit) drawScreen();
}, 1000);
setInterval(() => { if (st.lit && st.watch.on && !st.wps && top_().draw === drawWatch) drawScreen(); }, 100);
