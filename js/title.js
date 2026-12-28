// The title screen. A plain script, so it is on screen and answers keys while the game itself is still loading.
window.Title = (() => {
  const $ = (q) => document.querySelector(q), root = $('#title'), items = [...document.querySelectorAll('#tmenu button')], calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const CARS = ['Kestrel 440', 'Toge 16', 'Comet Six', 'Rackham Wayfarer', 'Vanta V12', 'Halcyon', 'Rook 6R', 'Boulder', 'Takin 4x4', 'Teen Pahiya']; // manifest.json & main.js append custom cars
  const T = { at: 0, want: null, live: false, act: null, sound: null }, saved = () => { try { return JSON.parse(localStorage.getItem('floorboards') || '{}'); } catch { return {}; } };
  const shown = () => document.body.dataset.state === 'title' || document.body.dataset.state === 'load';

  // the picture shows the car that was driven last, in a wide or a tall version
  const pic = $('#tpic'), tall = matchMedia('(max-aspect-ratio:9/10)'); let car = Math.min(CARS.length - 1, Math.max(0, saved().car | 0));
  const draw = () => { const f = `assets/title/${tall.matches ? 'p' : 'w'}${car}.webp`; if (pic.getAttribute('src') !== f) pic.src = f; };
  pic.onload = () => root.classList.add('seen'); tall.addEventListener('change', draw); draw(); $('#tcar').textContent = CARS[car];
  fetch('assets/cars/x/manifest.json').then(r => r.ok ? r.json() : []).then(list => { for (const c of list) CARS.push(c.name || c.id); const sc = saved().car | 0; if (sc >= 0 && sc < CARS.length) { car = sc; draw(); $('#tcar').textContent = CARS[car]; } }).catch(() => {});
  T.car = (i, name) => { car = i; draw(); $('#tcar').textContent = name; };

  // choosing
  const mark = (i, focus) => { T.at = (i + items.length) % items.length; items.forEach((b, k) => b.classList.toggle('on', k === T.at)); if (focus) items[T.at].focus({ preventScroll: true }); };
  const take = (i) => { mark(i); const id = items[i].dataset.go; if (T.live) { T.want = null; T.act(id); return; } T.want = T.want === id ? null : id; items.forEach((b, k) => b.classList.toggle('next', k === i && !!T.want)); say(); };
  items.forEach((b, i) => { b.onclick = () => take(i); b.onpointerenter = (e) => { if (e.pointerType === 'mouse' && T.at !== i) { mark(i); T.sound?.(); } }; b.onfocus = () => mark(i); });
  T.key = (c) => { const d = c === 'ArrowDown' || c === 'KeyS' ? 1 : c === 'ArrowUp' || c === 'KeyW' ? -1 : 0; if (d) { mark(T.at + d, true); T.sound?.(); } else if (c === 'Enter') take(T.at); };
  addEventListener('keydown', (e) => { if (!shown() || document.querySelector('dialog[open]') || e.metaKey || e.ctrlKey || e.altKey || e.target.closest?.('#tsound,#tfull')) return; if (/^Arrow(Up|Down)$|^Key[WS]$|^Enter$/.test(e.code)) { e.preventDefault(); if (e.code !== 'Enter' || !e.repeat) T.key(e.code); } });
  mark(0);

  // the strip of tape that fills while the game loads
  let msg = 'Opening the garage', p0 = 0; const say = () => { if (T.live) return; const w = T.want && items.find(b => b.dataset.go === T.want)?.dataset.name; $('#loadmsg').textContent = w ? `${w} starts next` : msg; };
  T.progress = (p, m) => { p0 = Math.max(p0, p); $('#bar').style.width = p0 * 100 + '%'; $('#tpct').textContent = Math.round(p0 * 100) + '%'; if (m) msg = m; say(); };
  T.fail = (m) => { T.live = false; T.want = null; msg = m; root.classList.add('failed'); say(); };
  T.ready = (act, sound) => { T.act = act; T.sound = sound; T.live = true; root.classList.add('live'); items.forEach(b => b.classList.remove('next')); const w = T.want; T.want = null; return w; };

  // dust in the window light, and a picture that leans a little with the mouse
  const cv = $('#tdust'), g = cv.getContext('2d'); let D = [], mx = 0, my = 0, x = 0, y = 0, last = 0, run = false;
  const size = () => { cv.width = innerWidth; cv.height = innerHeight; D = Array.from({ length: Math.round(innerWidth * innerHeight / 21000) }, () => ({ x: Math.random(), y: Math.random(), z: .25 + Math.random() ** 2, a: Math.random() * 6.3, s: .3 + Math.random() })); };
  const step = (t) => {
    if (!shown() || document.hidden) { run = false; return; } requestAnimationFrame(step); const dt = Math.min(.05, (t - last) / 1000); last = t; const w = cv.width, h = cv.height; g.clearRect(0, 0, w, h); x += (mx - x) * dt * 2.5; y += (my - y) * dt * 2.5; pic.style.transform = `scale(1.045) translate(${(-x * .9).toFixed(3)}%,${(-y * .7).toFixed(3)}%)`;
    for (const d of D) { d.a += dt * d.s; d.x += dt * (.004 + .007 * Math.sin(d.a * .7)) * d.z * 1.6; d.y += dt * (.0045 * Math.cos(d.a * .5) - .0035) * d.z * 1.6; if (d.x > 1.02) d.x = -.02; if (d.y < -.02) d.y = 1.02; if (d.y > 1.02) d.y = -.02; const lit = Math.max(0, 1 - Math.abs(d.y - .42) * 1.7) * (.45 + .55 * d.x) * (.55 + .45 * Math.sin(d.a * 1.7)); if (lit < .03) continue; g.globalAlpha = lit * .62; g.fillStyle = '#ffe9bd'; g.beginPath(); g.arc((d.x - x * .012 * d.z) * w, (d.y - y * .012 * d.z) * h, .5 + d.z * 1.5, 0, 6.3); g.fill(); }
  };
  T.start = () => { if (calm || run) return; run = true; last = performance.now(); requestAnimationFrame(step); };
  addEventListener('resize', size); addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return; mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1; }); document.addEventListener('visibilitychange', T.start); size(); T.start();
  T.show = () => { root.classList.remove('leave'); mark(T.at, true); T.start(); };
  return T;
})();
