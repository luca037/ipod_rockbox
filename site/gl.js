/* Draws the 3D iPod on one WebGL canvas instead of ~500 HTML layers (much lighter, above all in Safari).
   The page still builds the parts as HTML (index.html): this file reads that once, turns every drawing into a piece of
   one texture per part and every layer into a rectangle, then hides the HTML. layout() only sets targets; the
   animation runs here, and nothing is drawn while nothing changes.
   Without WebGL 2, or with ?dom=1, GLR stays null and the browser draws the HTML layers as before. */
/* global GLR (declared in index.html) */
(() => {
  // the HTML layers stay hidden (see #scene) until it's certain that they are needed: painting them can crash a phone
  const sceneEl = document.getElementById('scene'), useHTML = () => { if (window.PHONE) location.replace('phone.html'); else sceneEl.style.display = 'block'; };
  if (/[?&]dom=1/.test(location.search)) return useHTML();
  const cv = document.createElement('canvas'), stageEl = document.getElementById('stage');
  const KEEP = !!navigator.webdriver || /[?&]keep=1/.test(location.search), copy = KEEP && document.createElement('canvas');   // Firefox's screenshots (video recorder) skip WebGL: show a plain copy
  const gl = cv.getContext('webgl2', { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, powerPreference: 'low-power',
    preserveDrawingBuffer: KEEP });
  if (!gl) return useHTML();
  const D = 2600, OY = .45, ZN = 1300, ZF = -1500, LITE = matchMedia('(hover: none) and (pointer: coarse)').matches || /[?&]lite=1/.test(location.search),      // phones: little memory
    MAXPX = LITE ? 2.5e6 : 5e6, MAXTEX = Math.min(LITE ? 2048 : 4096, gl.getParameter(gl.MAX_TEXTURE_SIZE)), GUT = 8;
  const still = () => document.body.classList.contains('still') || /noanim=1/.test(location.search);

  /* ---------- reading the HTML ---------- */
  const len = (s, full) => !s ? 0 : s.endsWith('%') ? parseFloat(s) * full / 100 : parseFloat(s);
  const cssVar = s => s.replace(/var\((--[\w-]+)\)/g, (m, v) => getComputedStyle(document.body).getPropertyValue(v).trim());
  function rgb(s) {
    let m = /color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)/.exec(s);
    if (m) return [+m[1], +m[2], +m[3]];
    m = /rgba?\((\d+), ?(\d+), ?(\d+)/.exec(s);
    return m ? [m[1] / 255, m[2] / 255, m[3] / 255] : [1, 0, 1];
  }
  const ser = new XMLSerializer();
  // markup of a drawing, with room for what sticks out of its viewBox (cables)
  function art(el, spill) {
    const s = el.querySelector('svg'), [x, y, w, h] = s.getAttribute('viewBox').split(/[ ,]+/).map(Number);
    let pad = [0, 0, 0, 0];
    if (spill) { const b = s.getBBox(), c = v => Math.max(0, Math.min(.15, v)); pad = [c((x - b.x) / w), c((y - b.y) / h), c((b.x + b.width - x - w) / w), c((b.y + b.height - y - h) / h)].map(v => v > .002 ? v + .004 : 0); }
    return { s, pad, vb: [x - pad[0] * w, y - pad[1] * h, w * (1 + pad[0] + pad[2]), h * (1 + pad[1] + pad[3])] };
  }
  const markup = a => cssVar(ser.serializeToString(a.s)).replace(/^<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${a.vb.join(' ')}" width="${Math.ceil(a.w * 4)}" height="${Math.ceil(a.h * 4)}" preserveAspectRatio="none">`);
  const flatSVG = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${Math.ceil(w * 4)}" height="${Math.ceil(h * 4)}" preserveAspectRatio="none">${body}</svg>`;

  function readPart(p, i) {
    const W = px(p.w), H = px(p.h), X = px(p.x - DW / 2), Y = px(p.y - DH / 2), quads = [], items = new Map();
    const item = (key, make) => { if (!items.has(key)) items.set(key, make()); return items.get(key); };
    const add = (M, w, h, o) => { const q = { p: [[0, 0], [w, 0], [w, h], [0, h]].map(([x, y]) => { const v = M.transformPoint(new DOMPoint(x, y)); return [v.x + X, v.y + Y, v.z]; }), off: [0, 0, 0], col: [1, 1, 1], a: 1, cull: 0, g: 'main', co: -1, ...o }; quads.push(q); return q; };
    const size = (M, w, h) => { const o = M.transformPoint(new DOMPoint(0, 0)), l = (x, y) => { const v = M.transformPoint(new DOMPoint(x, y)); return Math.hypot(v.x - o.x, v.y - o.y, v.z - o.z); }; return [l(w, 0), l(0, h)]; };
    const picture = (el, M, w, h, spill, o) => {      // a drawing on a rectangle
      const a = art(el, spill), [L, T, R, B] = a.pad, M2 = M.translate(-L * w, -T * h);
      w *= 1 + L + R; h *= 1 + T + B; [a.w, a.h] = size(M2, w, h);
      const src = markup(a), it = item(src.replace(/g\d+_/g, ''), () => ({ src, a, w: a.w, h: a.h, el, side: o.side }));
      return add(M2, w, h, { ...o, it });
    };
    const mask = (k, w, h, body) => item(k, () => ({ src: flatSVG(w, h, body), w, h }));
    const shade = (el, ring) => { const s = getComputedStyle(el); return rgb(ring ? s.borderTopColor : s.backgroundColor); };
    const paint = q => { q.col = shade(q.el, q.ring); if (q.el2) q.col2 = shade(q.el2, true); };
    const walk = (el, M, pw, ph, c) => {
      const s = el.style, k = el.classList, is = n => k.contains(n);
      if (is('tag') || is('dims') || is('anc')) return;
      const w = s.width ? len(s.width, pw) : pw, h = s.height ? len(s.height, ph) : ph;
      if (is('sub')) {
        const u = SUBS[p.id][+el.dataset.k];
        picture(el, M.translate(0, u.base[0], u.base[1]), W, H, true, { cull: 1, side: 'front', off: [0, u.sep[0] - u.base[0], u.sep[1] - u.base[1]] });
        return;
      }
      M = M.translate(len(s.left, pw), len(s.top, ph)).multiply(new DOMMatrix(s.transform || 'none'));
      if (is('face')) picture(el, M, w, h, true, { cull: s.backfaceVisibility === 'hidden' ? 1 : 0, side: is('back') ? 'back' : 'front' });
      else if (is('edge')) picture(el, M, w, h, false, { cull: 1 });
      else if (is('ring') || is('slab')) {
        const r = Math.min(p.rad || 0, W / 2), ring = is('ring');
        if (ring && el.nextElementSibling?.classList.contains('ring')) return;      // walls() stands in for the stack; the last ring closes it
        const clip = !ring && s.clipPath, poly = clip && /polygon\((.*)\)/.exec(clip), path = clip && /path\((?:(\w+), ?)?["'](.*)["']\)/.exec(clip);
        const body = ring ? `<rect x="1.5" y="1.5" width="${W - 3}" height="${H - 3}" rx="${r - 1.5}" fill="none" stroke="#fff" stroke-width="3"/>`
          : poly ? `<polygon fill="#fff" points="${poly[1].split(',').map(t => { const [x, y] = t.trim().split(/\s+/); return len(x, W).toFixed(3) + ',' + len(y, H).toFixed(3); }).join(' ')}"/>`
          : path ? `<path fill="#fff" fill-rule="evenodd" d="${path[2]}"/>` : `<rect width="${W}" height="${H}" rx="${r}" fill="#fff"/>`;
        const q = add(M, W, H, { it: mask((ring ? 'r' : 's') + (clip || ''), W, H, body), el, ring, repaint: true }); paint(q);
      } else if (is('mount') || is('box')) {
        if (is('mount')) c = { side: is('back') ? 'back' : 'front', d: is('back') ? -1 : 1 };
        else c = { ...c, co: +el.dataset.c, lift: +el.dataset.lift };
        for (const ch of el.children) walk(ch, M, w, h, c);
      } else if (is('stem')) add(M, w, h, { g: 'stem', dash: 3, dashLen: w / BR, a: .6, off: [0, 0, c.d * c.lift] });
      else if (is('bx')) {
        const o = { off: [0, 0, c.d * c.lift], co: c.co, side: c.side, g: is('under') ? 'under' : 'main' };
        if (el.querySelector('svg')) picture(el, M, w, h, false, o);
        else {
          const all = [...s.background.matchAll(/rgba?\([^)]*\)/g)].map(m => m[0]), base = rgb(all[all.length - 1]);
          const dark = +(/rgba\(0, ?0, ?0, ?([\d.]+)\)/.exec(s.background) || [0, 0])[1], col = base.map(v => v * (1 - dark));
          const hex = v => `rgb(${v.map(x => Math.round(x * 255))})`;
          if (/no-repeat/.test(s.background)) { const [sw, sh] = size(M, w, h); o.it = mask('m' + hex(col) + sw.toFixed(1) + sh.toFixed(1), sw, sh, `<rect width="${sw}" height="${sh}" fill="${hex(col)}"/><rect x="${sw * .07}" y="${sh * .24}" width="${sw * .86}" height="${sh * .52}" fill="#1b1b1d"/>`); }
          else { o.col = col; if (s.borderRadius) { const [sw] = size(M, w, h), n = Math.max(12, Math.ceil(sw / 12) * 12); o.it = mask('o' + n, n, n, `<circle cx="${n / 2}" cy="${n / 2}" r="${n / 2}" fill="#fff"/>`); } }
          add(M, w, h, o);
        }
      }
    };
    for (const ch of p.el.children) walk(ch, new DOMMatrix(), W, H, {});
    // walls: real surfaces around the outline, outside and inside, instead of a stack of rings
    if (p.walls) {
      const rs = p.el.querySelectorAll('.ring'), z = p.walls.n * p.walls.step;
      const outline = d => { const r = p.rad - d, o = []; for (const [cx, cy, a] of [[W - p.rad, p.rad, -90], [W - p.rad, H - p.rad, 0], [p.rad, H - p.rad, 90], [p.rad, p.rad, 180]]) for (let i = 0; i <= 12; i++) { const t = (a + i * 7.5) * Math.PI / 180; o.push([X + cx + r * Math.cos(t), Y + cy + r * Math.sin(t)]); } return o; };
      for (const d of [0, 3]) { const o = outline(d); o.forEach(([x, y], n) => { const [x2, y2] = o[(n + 1) % o.length], q = add(new DOMMatrix(), 1, 1, { el: rs[0], el2: rs[rs.length - 1], ring: true, repaint: true }); q.p = [[x, y, 0], [x2, y2, 0], [x2, y2, z], [x, y, z]]; paint(q); }); }
    }
    // the name above the part
    const mono = 'ui-monospace, monospace', ctx = document.createElement('canvas').getContext('2d'), wide = (t, f, sp) => { ctx.font = f; return ctx.measureText(t).width + t.length * sp; };
    const no = String(i + 1).padStart(2, '0'), nw = wide(no, `600 12px ${mono}`, .72) + 6, tw = nw + wide(p.name, `12px ${mono}`, .72) + 4;
    add(new DOMMatrix().translate(0, -30), tw, 16, { g: 'tag', it: mask('tag', tw, 16, cssVar(`<g font-family="${mono}" font-size="12" letter-spacing=".72"><text y="12" font-weight="600" fill="var(--accent)">${no}</text><text x="${nw}" y="12" fill="var(--ink)">${p.name}</text></g>`)) });
    // dimension lines beside it; sizes divided by the zoom of the close view
    const k = focusK(p), [dw, dh] = DIMS[p.id] || ['', ''], ink = [233 / 255, 231 / 255, 227 / 255];
    for (const M of [new DOMMatrix(), new DOMMatrix().translate(W, 0).rotate(0, 180, 0)]) {
      const line = (x, y, w, h) => add(M.translate(x, y), w, h, { g: 'dims', col: ink, a: .55, cull: 1 });
      const text = (t, x, y, turn) => { const w = (wide(t, `17px ${mono}`, 1.36) + 12) / k, h = 22 / k; add(M.translate(x, y, .1).rotate(0, 0, turn ? -90 : 0).translate(-w / 2, -h / 2), w, h, { g: 'dims', cull: 1, it: mask('d' + t, w, h, cssVar(`<rect width="${w}" height="${h}" fill="var(--bg)"/><text x="${6 / k}" y="${16.5 / k}" font-family="${mono}" font-size="${17 / k}" letter-spacing="${1.36 / k}" fill="var(--ink)">${t}</text>`)) }); };
      const u = 1 / k;
      if (dh) { line(-38 * u, 0, u, H); for (const y of [0, H - u]) line(-45 * u, y, 14 * u, u); text(dh, -37.5 * u, H / 2, true); }
      if (dw) { line(0, H + 33 * u, W, u); for (const x of [0, W - u]) line(x, H + 26 * u, u, 14 * u); text(dw, W / 2, H + 33.5 * u, false); }
    }
    return { p, W, H, X, Y, quads, items: [...items.values()], paint, tex: null, hi: null };
  }

  /* ---------- textures: one per part, all its drawings side by side ---------- */
  const frameGap = () => new Promise(r => requestAnimationFrame(r));
  const load = src => new Promise((ok, no) => { const im = new Image(), u = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' })); im.onload = () => { URL.revokeObjectURL(u); ok(im); }; im.onerror = () => no(new Error('drawing failed to load: ' + src.slice(0, 200))); im.src = u; });
  // places the items on shelves; returns the size, or null if it doesn't fit
  function pack(items, scaleOf, side) {
    const at = new Map(), rows = items.map(it => { const s = scaleOf(it); return [it, Math.max(2, Math.ceil(it.w * s)), Math.max(2, Math.ceil(it.h * s))]; }).sort((a, b) => b[2] - a[2]);
    let x = 32, y = 0, row = 32, right = 32;
    for (const [it, w, h] of rows) {
      if (x + w + 2 * GUT > side) { x = 0; y += row; row = 0; }
      if (w + 2 * GUT > side) return null;
      at.set(it, [x + GUT, y + GUT, w, h]); x += w + 2 * GUT; row = Math.max(row, h + 2 * GUT); right = Math.max(right, x);
    }
    return y + row > MAXTEX ? null : { at, w: right, h: y + row };
  }
  function packAt(items, want, low) {       // `low`: items that may stay at a lower scale
    for (let s = want; ; s *= .92) {        // the width that wastes least
      let best = null;
      for (let side = 256; side <= MAXTEX; side += 128) { const r = pack(items, it => low && low(it) ? Math.min(LITE ? 1.5 : 3, s) : s, side); if (r && (!best || r.w * r.h < best.w * best.h)) best = r; }
      if (best) return { ...best, scale: s };
    }
  }
  function paintItem(c, im, [x, y, w, h]) {
    c.clearRect(x - GUT, y - GUT, w + 2 * GUT, h + 2 * GUT);
    c.drawImage(im, x, y, w, h);
    const k = c.canvas;                     // repeat the border outwards, or the edges bleed when the texture is shrunk
    c.drawImage(k, x, y, 1, h, x - GUT, y, GUT, h); c.drawImage(k, x + w - 1, y, 1, h, x + w, y, GUT, h);
    c.drawImage(k, x - GUT, y, w + 2 * GUT, 1, x - GUT, y - GUT, w + 2 * GUT, GUT); c.drawImage(k, x - GUT, y + h - 1, w + 2 * GUT, 1, x - GUT, y + h, w + 2 * GUT, GUT);
  }
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  async function makeTex(R, want, low, stop = () => false) {
    const A = packAt(R.items, want, low), k = document.createElement('canvas'); k.width = A.w; k.height = A.h;
    const c = k.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 32, 32);
    let t = performance.now();
    for (const it of R.items) {
      const im = it.im || await load(it.src); if (!LITE) it.im = im;
      if (performance.now() - t > 7) { await frameGap(); t = performance.now(); }      // in small steps, so nothing freezes
      if (stop()) return null;
      paintItem(c, im, A.at.get(it));
    }
    await frameGap(); if (stop()) return null;
    A.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, A.t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, k); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, w, gl.CLAMP_TO_EDGE);
    if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, LITE ? 4 : 8);
    k.width = k.height = 0;
    A.vb = gl.createBuffer(); fill(R, A);
    A.vao = gl.createVertexArray(); gl.bindVertexArray(A.vao); gl.bindBuffer(gl.ARRAY_BUFFER, A.vb);
    [[3, 0], [3, 3], [2, 6], [4, 8], [3, 12]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 60, o * 4); });
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.ib); gl.bindVertexArray(null);
    return A;
  }
  const drop = A => { if (A) { gl.deleteTexture(A.t); gl.deleteBuffer(A.vb); gl.deleteVertexArray(A.vao); } };
  const GROUPS = ['main', 'under', 'stem', 'dims', 'tag'];
  function fill(R, A) {                     // vertices: position, shift when separated, texture, colour, [back hidden, dash, id]
    const v = [];
    for (const q of R.quads) {
      const [x, y, w, h] = q.it ? A.at.get(q.it) : [16, 16, 0, 0], u = q.dash ? [[0, 0], [q.dashLen, 0], [q.dashLen, 0], [0, 0]] : [[0, 0], [1, 0], [1, 1], [0, 1]];
      q.p.forEach((P, n) => v.push(...P, ...q.off, ...(q.dash ? u[n] : [(x + u[n][0] * w) / A.w, (y + u[n][1] * h) / A.h]), ...(n > 1 && q.col2 || q.col).map(c => c * q.a), q.a, q.cull, q.dash || 0, q.co + 1));
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, A.vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  }

  /* ---------- the program ---------- */
  const VS = `#version 300 es
  layout(location=0) in vec3 pos; layout(location=1) in vec3 off; layout(location=2) in vec2 uv; layout(location=3) in vec4 col; layout(location=4) in vec3 misc;
  uniform mat3 R; uniform vec3 C; uniform vec4 V; uniform vec2 O; uniform vec4 Z; uniform float pz, sep; uniform vec3 shift; uniform vec2 S;
  out vec2 t; out vec4 c; flat out vec3 m;
  void main() {   // like the CSS: turn, scale x and y, then perspective
    vec3 q = R * (pos + off * sep + vec3(0., 0., pz) - C); float w = 1. - q.z / Z.x;
    vec2 p = O * w + S + q.xy * V.x * V.yz + shift.xy * w;
    gl_Position = vec4(p, Z.y * q.z + Z.z + shift.z * w, w);
    t = uv; if (misc.y > 5.) t.x *= sep; c = col; m = misc; }`;
  const FS = `#version 300 es
  precision highp float; in vec2 t; in vec4 c; flat in vec3 m; uniform sampler2D T; uniform float alpha, bright, part; uniform int mode; out vec4 o;
  void main() {
    if (m.x > .5 && !gl_FrontFacing) discard;
    vec4 x = m.y > .5 ? c * step(fract(t.x / m.y), .5) : texture(T, t) * c;
    if (mode == 0) { if (x.a < .985) discard; } else if (mode == 1) { if (x.a >= .985 || x.a < .004) discard; }
    else if (mode == 2) { if (x.a < .004) discard; } else { if (x.a < .5) discard; o = mode == 3 ? vec4(part, m.z / 255., 0., 1.) : vec4(.62, .51, .25, 1.); return; }
    o = vec4(min(x.rgb * bright, vec3(x.a)), x.a) * alpha; }`;
  let prog, U, RS = [], base = 0, rail, dead = false;
  function setup() {
    prog = gl.createProgram();
    for (const [k, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const h = gl.createShader(k); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(prog, h); }
    gl.linkProgram(prog); gl.useProgram(prog);
    U = new Proxy({}, { get: (o, k) => o[k] ??= gl.getUniformLocation(prog, k) });
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.frontFace(gl.CW); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const R of RS) {
      R.ib = gl.createBuffer(); R.range = {}; const ix = [];
      for (const g of GROUPS) { const a = ix.length; R.quads.forEach((q, n) => { if (q.g === g) ix.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3); }); R.range[g] = [ix.length - a, a * 2]; }
      gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, R.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
      R.tex = R.hi = null;
    }
  }
  async function textures() {
    base = LITE ? 2.2 : devicePixelRatio > 1.3 ? 4 : 3;
    for (const R of [...RS].sort((a, b) => 'shell,wheel,lcd,back'.includes(b.p.id) - 'shell,wheel,lcd,back'.includes(a.p.id))) { const old = R.tex; R.tex = await makeTex(R, base); drop(old); redraw(); }
    GLR.ready = true;
  }

  /* ---------- movement ---------- */
  const bez = (() => { const T = [], f = (a, b, s) => 3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3; for (let i = 0, s = 0; i <= 256; i++) { while (f(.2, .2, s) < i / 256 && s < 1) s += .0005; T.push(f(.7, 1, s)); } return u => { const k = u * 256, i = Math.min(255, k | 0); return T[i] + (T[i + 1] - T[i]) * (k - i); }; })();
  const ch = {};                            // animated values: name -> { v, from, to, t0, ms }
  const val = k => ch[k].v;
  function go(k, to, ms) {
    const c = ch[k] ??= { v: to, to };
    if (still() || !ms) { c.v = c.to = to; c.ms = 0; } else if (c.to !== to) { c.from = c.v; c.to = to; c.t0 = performance.now(); c.ms = ms; }
  }
  function step(now) {
    let busy = false;
    for (const k in ch) { const c = ch[k]; if (!c.ms) continue; const u = Math.max(0, (now - c.t0) / c.ms);
      if (u >= 1) { c.v = c.to; c.ms = 0; } else { busy = true; c.v = c.from + (c.to - c.from) * (c.ms > 500 ? bez(u) : u * u * (3 - 2 * u)); } }
    return busy;
  }
  let raf = 0, last = 0, slow = 0, quality = 1, hover = -1, moved = false;
  function redraw() { if (!raf && !dead) raf = requestAnimationFrame(frame); }
  function frame() {
    raf = 0; if (dead) return;
    const now = performance.now(), busy = step(now), dt = now - last; last = now;
    // slow graphics chip: fewer pixels while things move, all of them again at rest (30 fps is normal in Safari's low power mode)
    if (busy && dt < 400) { slow = Math.max(0, slow + (dt > 42 ? 1 : -.5)); if (slow > 5 && quality > .6) { quality *= .75; slow = 0; } } else if (!busy) { quality = 1; slow = 0; }
    resize(); draw();
    if (copy) { copy.width = cv.width; copy.height = cv.height; copy.getContext('2d').drawImage(cv, 0, 0); }
    if (focus >= 0 && (busy || moved)) drawCallouts();
    moved = busy;
    if (busy) redraw(); else sharpen();
  }
  function resize() {
    const d = Math.min(devicePixelRatio || 1, 2.2, Math.sqrt(MAXPX / (innerWidth * innerHeight))) * quality, w = Math.max(1, Math.round(innerWidth * d)), h = Math.max(1, Math.round(innerHeight * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  }
  // close to a part: redraw its texture at the size it is shown, once nothing moves
  let job = 0;
  function sharpen() {
    RS.forEach((R, i) => { if (R.hi && i !== focus) { drop(R.hi); R.hi = null; } });
    if (focus < 0 || !GLR.ready) return;
    const R = RS[focus], want = Math.min(20, val('s') * cv.width / innerWidth), side = coSel >= 0 ? CO[R.p.id][coSel].side.replace('top', 'front') : '';
    if (want < base * 1.1 || (Math.abs(R.want / want - 1) < .05 && R.side === side && (R.hi || R.making))) return;
    const id = ++job; Object.assign(R, { want, side, making: true });
    makeTex(R, want, side && (it => it.side && it.side !== side), () => id !== job || RS[focus] !== R).then(A => {
      if (id === job) R.making = false;
      if (A && RS[focus] === R && !dead) { drop(R.hi); R.hi = A; redraw(); } else drop(A);
    });
  }

  /* ---------- drawing ---------- */
  function rot() {
    const a = val('rx') * Math.PI / 180, b = val('ry') * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
    return [cb, 0, sb, sa * sb, ca, -sa * cb, -ca * sb, sa, ca * cb];        // rows of rotateX * rotateY
  }
  const Zb = (() => { const wn = 1 - ZN / D, wf = 1 - ZF / D, a = (-wn - wf) / (ZN - ZF); return [a, wf - a * ZF]; })();
  function camera() {
    const W = innerWidth, H = innerHeight, r = rot();
    gl.uniformMatrix3fv(U.R, true, r); gl.uniform3f(U.C, val('cx'), val('cy'), val('cz'));
    gl.uniform4f(U.V, val('s'), 2 / W, -2 / H, 0); gl.uniform4f(U.Z, D, Zb[0], Zb[1], 0);
    return r;
  }
  function draw(pick) {
    const W = innerWidth, H = innerHeight;
    gl.useProgram(prog);
    if (!pick) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, cv.width, cv.height); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const r = camera();
    // the scene sits at (left, top) while the eye is at (50%, 45%): the second part doesn't shrink with distance
    const ox = 0, oy = 1 - 2 * OY, sx = val('l') / 50 - 1, sy = 1 - val('top') / 50;
    const mode = m => gl.uniform1i(U.mode, m), shift = (x, y, z) => gl.uniform3f(U.shift, x, y, z), run = (R, g) => { const [n, o] = R.range[g]; if (n) { gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, o); GLR.draws++; } };
    gl.uniform2f(U.O, ox, oy); GLR.draws = 0;
    gl.uniform2f(U.S, sx - ox, sy - oy);
    const use = (R, i) => { const A = R.hi || R.tex; gl.bindTexture(gl.TEXTURE_2D, A.t); gl.bindVertexArray(A.vao); gl.uniform1f(U.pz, val('z' + i)); gl.uniform1f(U.sep, val('sep' + i)); gl.uniform1f(U.part, (i + 1) / 255); gl.uniform1f(U.bright, i === hover && focus < 0 ? 1.08 : 1); };
    const body = (R, i) => { run(R, 'main'); if (val('sep' + i) > .001) run(R, 'under'); };
    const list = RS.map((R, i) => [R, i, r[8] * val('z' + i)]).filter(([R, i]) => R.tex && val('a' + i) > .004).sort((a, b) => a[2] - b[2]);
    shift(0, 0, 0); gl.uniform1f(U.alpha, 1);
    if (pick) { mode(3); for (const [R, i] of list) if (i === focus || focus < 0) { use(R, i); body(R, i); } return; }
    mode(0);
    for (const [R, i] of [...list].reverse()) if (val('a' + i) > .996) { use(R, i); body(R, i); }          // solid pixels, nearest first
    const hot = list.find(e => e[1] === hover);
    if (hot && focus < 0) { use(hot[0], hover); mode(4); for (let k = 0; k < 8; k++) { shift(Math.cos(k * Math.PI / 4) * 4 / W, Math.sin(k * Math.PI / 4) * 4 / H, .004); run(hot[0], 'main'); } shift(0, 0, 0); }
    gl.enable(gl.BLEND);
    if (val('ra') > .01 && rail.tex) {       // guide lines from the back shell to the front
      gl.bindVertexArray(rail.vao); gl.bindTexture(gl.TEXTURE_2D, rail.tex); gl.uniform1f(U.pz, val('r0')); gl.uniform1f(U.sep, val('r1') - val('r0')); gl.uniform1f(U.bright, 1); gl.uniform1f(U.alpha, val('ra')); mode(2); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 24); GLR.draws++;
    }
    for (const [R, i] of list) {             // see-through pixels and fading parts, farthest first
      const a = val('a' + i); use(R, i);
      if (a < .996) { mode(0); gl.uniform1f(U.alpha, 1); gl.colorMask(false, false, false, false); gl.depthMask(true); body(R, i); gl.colorMask(true, true, true, true); }
      gl.depthMask(false); mode(a < .996 ? 2 : 1); gl.uniform1f(U.alpha, a); body(R, i);
      mode(2);
      if (val('sep' + i) > .8) run(R, 'stem');
      if (val('t' + i) > .01) { gl.uniform1f(U.alpha, val('t' + i) * a); run(R, 'tag'); }
      if (val('d' + i) > .01) { gl.uniform1f(U.alpha, val('d' + i) * a); run(R, 'dims'); }
    }
    gl.bindVertexArray(null);
  }
  function makeRails() {                    // four thin strips; sep = their length, so only two numbers change
    const v = [];
    for (const r of rails) { const x = px(r.x - DW / 2), y = px(r.y - DH / 2); for (const [z, h] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) v.push(x, y + h * 1.4, 0, 0, 0, z, z, 0, .55, .55, .55, .55, 0, 6, 0); }
    const vb = gl.createBuffer(), vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
    [[3, 0], [3, 3], [2, 6], [4, 8], [3, 12]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 60, o * 4); }); gl.bindVertexArray(null);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    rail = { vao, tex };
  }

  /* ---------- positions on screen (what getBoundingClientRect gives for the HTML layers) ---------- */
  function project(i, x, y, z) {
    const r = rot(), a = x - val('cx'), b = y - val('cy'), c = z + val('z' + i) - val('cz'), s = val('s'), W = innerWidth, H = innerHeight;
    const X = (r[0] * a + r[1] * b + r[2] * c) * s, Y = (r[3] * a + r[4] * b + r[5] * c) * s, w = 1 - (r[6] * a + r[7] * b + r[8] * c) / D;
    return [W / 2 + (val('l') / 100 * W - W / 2 + X) / w, H * OY + (H * (val('top') / 100 - OY) + Y) / w];
  }
  const around = pts => { const x = pts.map(p => p[0]), y = pts.map(p => p[1]), left = Math.min(...x), top = Math.min(...y), right = Math.max(...x), bottom = Math.max(...y); return { left, top, right, bottom, width: right - left, height: bottom - top }; };

  // what is under the pointer: draws the part numbers into a single pixel and reads it back
  let pf;
  function pick(x, y) {
    if (!pf) { pf = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, pf); for (const [f, at] of [[gl.RGBA8, gl.COLOR_ATTACHMENT0], [gl.DEPTH_COMPONENT16, gl.DEPTH_ATTACHMENT]]) { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorage(gl.RENDERBUFFER, f, 1, 1); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); } }
    gl.bindFramebuffer(gl.FRAMEBUFFER, pf); gl.viewport(-Math.floor(x), Math.floor(y) + 1 - innerHeight, innerWidth, innerHeight);
    draw(true);
    const o = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { part: o[0] - 1, co: o[1] - 1 };
  }
  let ptr = null;
  stageEl.addEventListener('pointermove', e => { const first = !ptr; ptr = [e.clientX, e.clientY, e.buttons]; if (first) requestAnimationFrame(() => { const [x, y, b] = ptr; ptr = null; if (b || moved || dead || !GLR.ready) return setHover(-1); const h = pick(x, y); setHover(focus < 0 ? h.part : -1); stageEl.style.cursor = (focus >= 0 && h.co >= 0) || (h.part === 1 && document.body.classList.contains('closed')) ? 'pointer' : ''; }); });
  stageEl.addEventListener('pointerleave', () => setHover(-1));
  function setHover(i) { if (i !== hover) { hover = i; redraw(); } }

  /* ---------- drawings that change: the iPod's screen, pressed buttons, the colour ---------- */
  const busyItem = new Map();
  async function refresh(R, it) {
    if (busyItem.has(it)) { busyItem.set(it, true); return; }
    busyItem.set(it, false);
    const src = markup(it.a), im = await load(src);
    it.src = src; if (!LITE) it.im = im;
    for (const A of [R.tex, R.hi]) if (A && !dead) {
      const [x, y, w, h] = A.at.get(it), k = document.createElement('canvas'); k.width = w + 2 * GUT; k.height = h + 2 * GUT;
      paintItem(k.getContext('2d'), im, [GUT, GUT, w, h]);
      gl.bindTexture(gl.TEXTURE_2D, A.t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texSubImage2D(gl.TEXTURE_2D, 0, x - GUT, y - GUT, gl.RGBA, gl.UNSIGNED_BYTE, k); gl.generateMipmap(gl.TEXTURE_2D);
    }
    const again = busyItem.get(it); busyItem.delete(it); redraw();
    if (again) refresh(R, it);
  }

  GLR = {
    ready: false, draws: 0, pick, redraw,
    get memory() { let m = 0; for (const R of RS) for (const A of [R.tex, R.hi]) if (A) m += A.w * A.h * 4 * 4 / 3; return (m / 1e6).toFixed(0) + ' MB textures, canvas ' + cv.width + 'x' + cv.height; },
    get moving() { return Object.values(ch).some(c => c.ms); },
    layout(fit, kf, aimed, left, top) {                // called by layout() with the wanted camera
      const anim = device.classList.contains('anim') ? 900 : 0, f = focus >= 0 ? PARTS[focus] : null;
      go('s', fit * kf, 900); go('l', left, 900); go('top', top, 900);
      go('rx', view.rx, anim); go('ry', view.ry + (f && flipped ? 180 : 0), anim);
      go('cx', f ? px(f.x - DW / 2) + aimed.x : 0, anim); go('cy', f ? px(f.y - DH / 2) + aimed.y : 0, anim); go('cz', f ? zOf(f, focus) + aimed.z : 0, anim);
      PARTS.forEach((p, i) => {
        const on = !f || i === focus, sep = separated && i === focus ? 1 : 0;
        go('z' + i, zOf(p, i) + (on ? 0 : i < focus ? 300 : -300), anim); go('a' + i, on ? 1 : 0, anim && 250); go('sep' + i, sep, anim);
        go('t' + i, f ? 0 : Math.max(0, (view.t - .4) / .6), 400); go('d' + i, f && i === focus && !(sep && RS[i].range.stem[0]) ? .8 : 0, 400);
      });
      const n = PARTS.length - 1; go('r0', zOf(PARTS[n], n), anim); go('r1', zOf(PARTS[0], 0), anim); go('ra', view.t > .05 && !f ? 1 : 0, 250);
      if (f) setHover(-1);
      moved = true; redraw();
    },
    rect: i => { const R = RS[i]; return around([[0, 0], [R.W, 0], [R.W, R.H], [0, R.H]].map(([x, y]) => project(i, R.X + x, R.Y + y, 0))); },
    anchor(i, c) {                          // a callout's point on its part
      const R = RS[i], p = R.p, two = p.board || p.twoSided, back = c.side === 'back' && twoSided(p), s = val('sep' + i), z = (two ? p.hz || 1.5 : p.id === 'back' && back ? 0 : .3) + (c.z || 0) + s * (c.lift || 0);
      const [x, y] = project(i, R.X + (back ? 1 - c.x : c.x) * R.W, R.Y + c.y * R.H + s * (c.dy || 0), back ? -z : z); return { left: x, top: y };
    },
    boxRects: (i, k) => RS[i].quads.filter(q => q.co === k).map(q => { const s = val('sep' + i); return around(q.p.map(P => project(i, P[0] + q.off[0] * s, P[1] + q.off[1] * s, P[2] + q.off[2] * s))); }),
    screen() { const R = RS[2]; refresh(R, R.items.find(it => it.el && it.el.classList.contains('face'))); },
    button() { const R = RS[1]; refresh(R, R.items.find(it => it.el)); },
    recolor() { for (const R of RS.slice(0, 2)) { for (const q of R.quads) if (q.repaint) R.paint(q); for (const A of [R.tex, R.hi]) if (A) fill(R, A); for (const it of R.items) if (it.a) refresh(R, it); } },
  };
  try {
    sceneEl.style.display = 'block';        // only while reading (sizes need it); the browser doesn't paint in between
    RS = PARTS.map(readPart); sceneEl.style.display = 'none'; setup(); makeRails();
  } catch (e) { console.error(e); GLR = null; useHTML(); return; }
  // the HTML isn't needed any more, except where drawings change: shell and wheel (colour, buttons) and screen
  RS.slice(3).forEach(R => { R.p.el.innerHTML = ''; for (const it of R.items) it.a = it.el = null; for (const q of R.quads) if (!q.repaint) q.el = null; });
  (copy || cv).id = 'gl'; stageEl.prepend(copy || cv);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); dead = true; GLR.ready = false; });
  cv.addEventListener('webglcontextrestored', () => { dead = false; pf = null; job++; setup(); makeRails(); textures(); });
  textures();
})();
