(() => {
'use strict';

/* ---------- Setup ---------- */
const $ = id => document.getElementById(id);
const cv = $('canvas'), ctx = cv.getContext('2d');
const W = 400, H = 700, RX = 40, RW = 320, LANES = 4, LW = RW / LANES;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

const CARS = [
  { name: 'Rookie',   color: '#e63946', accent: '#ffd6d9', handle: 1,    magnet: 0,  desc: 'Balanced and easy to drive' },
  { name: 'Drifter',  color: '#2d8cff', accent: '#cfe5ff', handle: 1.3,  magnet: 0,  desc: 'Sharp steering for tight gaps' },
  { name: 'Goldrush', color: '#f4c20d', accent: '#fff3b0', handle: 1,    magnet: 80, desc: 'Strong coin magnet' },
  { name: 'Phantom',  color: '#8a5cf6', accent: '#e3d6ff', handle: 1.15, magnet: 40, desc: 'Good steering, small magnet' }
];
const TRAFFIC_COLORS = ['#3ddc97', '#ff7a45', '#e8e8f0', '#4cc9f0', '#f72585', '#9aa5b1', '#ffd166'];

/* ---------- Safe storage ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, String(v)); } catch (e) { /* ignore */ } }
};
let best = +store.get('hr_best', 0) || 0;
let bestDist = +store.get('hr_bestDist', 0) || 0;
let totalCoins = +store.get('hr_coins', 0) || 0;
let carIdx = clamp(+store.get('hr_car', 0) || 0, 0, CARS.length - 1);

/* ---------- Audio (WebAudio, no files) ---------- */
let AC = null, muted = store.get('hr_muted', '0') === '1', eng = null;
function audio() {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === 'suspended') AC.resume();
  } catch (e) { AC = null; }
}
function tone(f, d, type, v, to) {
  if (muted || !AC) return;
  try {
    const t = AC.currentTime, o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + d);
    g.gain.setValueAtTime(v || 0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(AC.destination);
    o.start(t); o.stop(t + d);
  } catch (e) { /* ignore */ }
}
function noise(d, v) {
  if (muted || !AC) return;
  try {
    const n = Math.floor(AC.sampleRate * d), buf = AC.createBuffer(1, n, AC.sampleRate), data = buf.getChannelData(0);
    for (let i = 0; i < n; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / n);
    const s = AC.createBufferSource(), g = AC.createGain();
    g.gain.value = v; s.buffer = buf; s.connect(g); g.connect(AC.destination); s.start();
  } catch (e) { /* ignore */ }
}
function engineOn() {
  if (!AC || muted || eng) return;
  try {
    const o = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
    o.type = 'sawtooth'; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.03;
    o.connect(f); f.connect(g); g.connect(AC.destination); o.start();
    eng = { o, g };
  } catch (e) { eng = null; }
}
function engineOff() { if (eng) { try { eng.o.stop(); } catch (e) { /* ignore */ } eng = null; } }
const sfx = {
  click() { tone(520, 0.07, 'triangle', 0.08); },
  coin() { tone(880, 0.08, 'square', 0.05); setTimeout(() => tone(1320, 0.12, 'square', 0.05), 70); },
  level() { [440, 554, 660].forEach((f, i) => setTimeout(() => tone(f, 0.15, 'triangle', 0.09), i * 90)); },
  crash() { noise(0.7, 0.3); tone(140, 0.6, 'sawtooth', 0.15, 30); }
};

/* ---------- Drawing helpers ---------- */
function rr(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
// Car is drawn facing up, centred on (0,0) of the translated context.
function drawCar(c, cx, cy, w, h, color, accent, truck) {
  c.save(); c.translate(cx, cy);
  c.fillStyle = 'rgba(0,0,0,.35)'; rr(c, -w / 2 + 3, -h / 2 + 6, w, h, 9); c.fill();
  c.fillStyle = '#0a0a0a';
  const wy = truck ? [-h * 0.36, h * 0.2, h * 0.36] : [-h * 0.3, h * 0.18];
  wy.forEach(y => { c.fillRect(-w / 2 - 3, y - 8, 7, 17); c.fillRect(w / 2 - 4, y - 8, 7, 17); });
  if (truck) {
    c.fillStyle = color; rr(c, -w / 2, -h / 2, w, h * 0.3, 8); c.fill();
    c.fillStyle = '#b9c0cc'; rr(c, -w / 2 + 1, -h / 2 + h * 0.32, w - 2, h * 0.68, 4); c.fill();
    c.fillStyle = 'rgba(0,0,0,.18)'; c.fillRect(-1, -h / 2 + h * 0.34, 2, h * 0.64);
    c.fillStyle = '#1b2a41'; rr(c, -w / 2 + 6, -h / 2 + 8, w - 12, h * 0.1, 3); c.fill();
  } else {
    const g = c.createLinearGradient(-w / 2, 0, w / 2, 0);
    g.addColorStop(0, color); g.addColorStop(0.5, accent); g.addColorStop(1, color);
    c.fillStyle = color; rr(c, -w / 2, -h / 2, w, h, 11); c.fill();
    c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(-4, -h / 2 + 3, 8, h - 6);
    c.fillStyle = '#16213a'; rr(c, -w / 2 + 6, -h * 0.2, w - 12, h * 0.2, 5); c.fill();
    c.fillStyle = '#1d2b4a'; rr(c, -w / 2 + 7, h * 0.12, w - 14, h * 0.14, 4); c.fill();
  }
  c.fillStyle = '#fff3a3'; c.fillRect(-w / 2 + 4, -h / 2, 9, 3); c.fillRect(w / 2 - 13, -h / 2, 9, 3);
  c.fillStyle = '#ff2d3d'; c.fillRect(-w / 2 + 4, h / 2 - 3, 9, 3); c.fillRect(w / 2 - 13, h / 2 - 3, 9, 3);
  c.restore();
}

/* ---------- Game state ---------- */
let state = 'menu';       // menu | play | pause | crash | over
let G = null, player = null, traffic = [], coinList = [], parts = [], trees = [], laneSpeed = [];
let last = performance.now(), scale = 1, lastLevel = 1;
const keys = {}, btn = { left: false, right: false };
let dragX = null;
const isTouch = ('ontouchstart' in window) || (window.matchMedia && matchMedia('(pointer:coarse)').matches);

function reset() {
  player = { x: RX + RW / 2, y: H - 140, vx: 0, w: 44, h: 80 };
  traffic = []; coinList = []; parts = [];
  laneSpeed = Array.from({ length: LANES }, () => rand(60, 130));
  G = { dist: 0, coins: 0, speed: 200, mult: 1, scroll: 0, spawnT: 0.6, coinT: 1, time: 0, shake: 0, flash: 0, crashT: 0, puff: 0 };
  trees = [];
  for (let i = 0; i < 14; i++) {
    const side = i % 2;
    trees.push({ x: side ? W - 18 + rand(-4, 4) : 18 + rand(-4, 4), y: (i >> 1) * (H / 7) + rand(0, 30), r: rand(9, 14) });
  }
  lastLevel = 1;
}

/* ---------- Particles ---------- */
function burst(x, y, n, colors, spd, life, size) {
  for (let i = 0; i < n && parts.length < 350; i++) {
    const a = Math.random() * Math.PI * 2, s = rand(0.2, 1) * spd;
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: rand(0.5, 1) * life, max: life, c: colors[Math.random() * colors.length | 0], s: rand(0.6, 1) * size });
  }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i]; p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
    if (p.life <= 0) parts.splice(i, 1);
  }
}

/* ---------- Update ---------- */
function updateScenery(dt) {
  G.scroll += G.speed * dt;
  trees.forEach(t => { t.y += G.speed * dt; if (t.y > H + 30) { t.y = -30; t.r = rand(9, 14); } });
}

function spawnTraffic() {
  const busy = new Set();
  traffic.forEach(c => { if (c.y < 300) busy.add(c.lane); });
  coinList.forEach(c => { if (c.y < 220) busy.add(c.lane); });
  const free = [];
  for (let l = 0; l < LANES; l++) if (!busy.has(l)) free.push(l);
  if (free.length < 2) return;                       // always keep an open lane
  const lane = free[Math.random() * free.length | 0], truck = Math.random() < 0.18;
  traffic.push({ lane, x: RX + LW * lane + LW / 2, y: -130, w: truck ? 50 : 44, h: truck ? 120 : 80, v: laneSpeed[lane], color: TRAFFIC_COLORS[Math.random() * TRAFFIC_COLORS.length | 0], truck });
}
function spawnCoins() {
  const lane = Math.random() * LANES | 0;
  if (traffic.some(c => c.lane === lane && c.y < 260)) return;
  const n = 3 + (Math.random() * 3 | 0);
  for (let i = 0; i < n; i++) coinList.push({ lane, x: RX + LW * lane + LW / 2, y: -30 - i * 48, ph: Math.random() * 6 });
}

function pop(el) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); }

function update(dt) {
  const car = CARS[carIdx];
  G.time += dt;
  // difficulty
  const base = 200 + Math.min(G.dist * 0.2, 320);
  const wantMult = keys.up ? 1.22 : keys.down ? 0.78 : 1;
  G.mult += (wantMult - G.mult) * Math.min(1, dt * 4);
  G.speed += (base * G.mult - G.speed) * Math.min(1, dt * 3);
  G.dist += G.speed * dt / 12;
  const level = 1 + Math.floor(G.dist / 400);
  if (level > lastLevel) { lastLevel = level; toast('Level ' + level); sfx.level(); }

  // steering
  let dir = (keys.right || btn.right ? 1 : 0) - (keys.left || btn.left ? 1 : 0);
  if (dragX !== null && !dir) dir = clamp((dragX - player.x) / 22, -1, 1);
  const maxV = 300 * car.handle;
  player.vx += (dir * maxV - player.vx) * Math.min(1, dt * (dir ? 9 : 12));
  player.x += player.vx * dt;
  const lo = RX + player.w / 2 + 6, hi = RX + RW - player.w / 2 - 6;
  if (player.x < lo) { player.x = lo; player.vx = 0; }
  if (player.x > hi) { player.x = hi; player.vx = 0; }

  updateScenery(dt);

  // spawning
  G.spawnT -= dt;
  if (G.spawnT <= 0) { G.spawnT = Math.max(0.42, 1.0 - G.dist / 5000) * rand(0.8, 1.3); spawnTraffic(); }
  G.coinT -= dt;
  if (G.coinT <= 0) { G.coinT = rand(1.6, 3); spawnCoins(); }

  // traffic
  for (let i = traffic.length - 1; i >= 0; i--) {
    const c = traffic[i]; c.y += (G.speed - c.v) * dt;
    if (c.y > H + 160) { traffic.splice(i, 1); continue; }
    if (Math.abs(c.x - player.x) < (c.w + player.w) / 2 - 8 && Math.abs(c.y - player.y) < (c.h + player.h) / 2 - 8) { crash(); return; }
  }

  // coins
  for (let i = coinList.length - 1; i >= 0; i--) {
    const c = coinList[i]; c.y += G.speed * dt;
    const dx = player.x - c.x, dy = player.y - c.y, d = Math.hypot(dx, dy);
    if (car.magnet && d < car.magnet + 30 && d > 1) { c.x += dx / d * 420 * dt; c.y += dy / d * 420 * dt; }
    if (d < 32) {
      coinList.splice(i, 1); G.coins++; sfx.coin();
      burst(c.x, c.y, 8, ['#ffd23f', '#fff6b0', '#ffb627'], 140, 0.5, 3);
      pop($('coins').parentNode); continue;
    }
    if (c.y > H + 30) coinList.splice(i, 1);
  }

  // exhaust / boost particles
  G.puff -= dt;
  if (G.puff <= 0) {
    G.puff = 0.035;
    const boost = G.mult > 1.05;
    parts.push({ x: player.x + rand(-8, 8), y: player.y + player.h / 2, vx: rand(-12, 12), vy: G.speed * 0.5, life: 0.4, max: 0.4, c: boost ? '#ff9a2e' : 'rgba(200,200,210,.6)', s: boost ? 5 : 3.5 });
  }
  updateParts(dt);
  G.shake = Math.max(0, G.shake - dt * 2.5);
  if (eng) eng.o.frequency.value = 55 + G.speed * 0.22;
  updateHud();
}

function crash() {
  state = 'crash'; G.crashT = 1.0; G.shake = 1; G.flash = 1;
  engineOff(); sfx.crash();
  burst(player.x, player.y, 60, ['#ff7a18', '#ffd23f', '#ff4f5e', '#555', '#ddd'], 320, 0.9, 6);
  $('touch').classList.add('hidden');
}
function updateCrash(dt) {
  G.speed = Math.max(0, G.speed - 500 * dt);
  updateScenery(dt); updateParts(dt);
  G.shake = Math.max(0, G.shake - dt * 1.5); G.flash = Math.max(0, G.flash - dt * 2.5);
  G.crashT -= dt;
  if (G.crashT <= 0) showOver();
}

/* ---------- HUD / screens ---------- */
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
const score = () => Math.floor(G.dist) + G.coins * 50;
function updateHud() {
  setText('score', score()); setText('dist', Math.floor(G.dist) + ' m');
  setText('coins', G.coins); setText('speed', Math.round(G.speed * 0.45) + ' km/h');
}
const show = el => el.classList.remove('hidden'), hide = el => el.classList.add('hidden');

function refreshMenu() {
  $('menuBest').textContent = best; $('totalCoins').textContent = totalCoins;
  $('carInfo').textContent = CARS[carIdx].name + ': ' + CARS[carIdx].desc;
  document.querySelectorAll('.car').forEach((b, i) => b.classList.toggle('sel', i === carIdx));
}
function showMenu() {
  reset(); G.speed = 140; state = 'menu'; engineOff();
  hide($('hud')); hide($('touch')); hide($('pauseScreen')); hide($('overScreen')); show($('menu'));
  refreshMenu();
}
function start() {
  audio(); reset(); state = 'play';
  hide($('menu')); hide($('overScreen')); hide($('pauseScreen')); show($('hud'));
  if (isTouch) show($('touch'));
  Object.keys(hudCache).forEach(k => delete hudCache[k]);
  updateHud(); engineOn(); last = performance.now();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}
function showOver() {
  state = 'over';
  const s = score(), isBest = s > best;
  if (isBest) best = s;
  if (G.dist > bestDist) bestDist = Math.floor(G.dist);
  totalCoins += G.coins;
  store.set('hr_best', best); store.set('hr_bestDist', bestDist); store.set('hr_coins', totalCoins);
  $('finalScore').textContent = s; $('finalDist').textContent = Math.floor(G.dist) + ' m';
  $('finalCoins').textContent = G.coins; $('finalBest').textContent = best;
  $('newBest').classList.toggle('hidden', !isBest);
  hide($('hud')); show($('overScreen'));
}
function pause() { if (state !== 'play') return; state = 'pause'; engineOff(); hide($('touch')); show($('pauseScreen')); }
function resume() {
  if (state !== 'pause') return;
  state = 'play'; hide($('pauseScreen')); if (isTouch) show($('touch')); engineOn(); last = performance.now();
}
function togglePause() { state === 'play' ? pause() : resume(); }

function buildCars() {
  const box = $('carList'); box.innerHTML = '';
  CARS.forEach((c, i) => {
    const b = document.createElement('button');
    b.className = 'car'; b.type = 'button'; b.setAttribute('aria-label', 'Select ' + c.name);
    const cn = document.createElement('canvas'); cn.width = 112; cn.height = 180;
    const cc = cn.getContext('2d'); cc.scale(2, 2); drawCar(cc, 28, 45, 40, 72, c.color, c.accent, false);
    const l = document.createElement('span'); l.textContent = c.name;
    b.appendChild(cn); b.appendChild(l);
    b.addEventListener('click', () => { carIdx = i; store.set('hr_car', i); audio(); sfx.click(); refreshMenu(); });
    box.appendChild(b);
  });
}
function setMuteUI() { $('muteBtn').textContent = muted ? 'Sound off' : 'Sound on'; }

/* ---------- Render ---------- */
function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.save();
  if (G.shake > 0) ctx.translate(rand(-1, 1) * 10 * G.shake, rand(-1, 1) * 10 * G.shake);
  // grass
  ctx.fillStyle = '#1f6b4a'; ctx.fillRect(-20, -20, W + 40, H + 40);
  const so = G.scroll % 160;
  ctx.fillStyle = 'rgba(0,0,0,.08)';
  for (let y = -160 + so; y < H; y += 160) { ctx.fillRect(0, y, RX, 80); ctx.fillRect(RX + RW, y, W, 80); }
  // trees
  trees.forEach(t => {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(t.x + 3, t.y + 4, t.r, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#0f4a30'; ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#2f9467'; ctx.beginPath(); ctx.arc(t.x - 2, t.y - 2, t.r * 0.6, 0, 6.3); ctx.fill();
  });
  // road
  ctx.fillStyle = '#2a2d3a'; ctx.fillRect(RX, 0, RW, H);
  const ro = G.scroll % 40;
  for (let y = -40 + ro, k = 0; y < H; y += 20, k++) {
    ctx.fillStyle = k % 2 ? '#e8e8f0' : '#ff4f5e';
    ctx.fillRect(RX - 6, y, 6, 20); ctx.fillRect(RX + RW, y, 6, 20);
  }
  ctx.fillStyle = 'rgba(255,255,255,.7)';
  const off = G.scroll % 80;
  for (let l = 1; l < LANES; l++) for (let y = -80 + off; y < H; y += 80) ctx.fillRect(RX + l * LW - 2, y, 4, 40);

  // coins
  coinList.forEach(c => {
    const w = Math.abs(Math.cos(G.time * 5 + c.ph)) * 9 + 2;
    ctx.fillStyle = 'rgba(255,210,63,.25)'; ctx.beginPath(); ctx.ellipse(c.x, c.y, w + 4, 15, 0, 0, 6.3); ctx.fill();
    ctx.fillStyle = '#ffc61a'; ctx.strokeStyle = '#a86a00'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(c.x, c.y, w, 11, 0, 0, 6.3); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff1a0'; ctx.beginPath(); ctx.ellipse(c.x, c.y, w * 0.45, 6, 0, 0, 6.3); ctx.fill();
  });
  // traffic
  traffic.forEach(c => drawCar(ctx, c.x, c.y, c.w, c.h, c.color, '#fff', c.truck));
  // player
  if (state === 'play' || state === 'pause') {
    const car = CARS[carIdx];
    ctx.save(); ctx.translate(player.x, player.y); ctx.rotate(player.vx / (300 * car.handle) * 0.16);
    drawCar(ctx, 0, 0, player.w, player.h, car.color, car.accent, false); ctx.restore();
  }
  // particles
  parts.forEach(p => {
    ctx.globalAlpha = clamp(p.life / p.max, 0, 1); ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.s * (0.5 + p.life / p.max * 0.5), 0, 6.3); ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.restore();
  if (G.flash > 0) { ctx.fillStyle = 'rgba(255,255,255,' + G.flash * 0.6 + ')'; ctx.fillRect(0, 0, W, H); }
  // speed vignette
  if (state === 'play' && G.mult > 1.05) {
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,150,40,.18)'); g.addColorStop(0.4, 'rgba(255,150,40,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
}

function resize() {
  const r = cv.getBoundingClientRect();
  scale = r.width ? Math.min(2, window.devicePixelRatio || 1) * r.width / W : 1;
  cv.width = Math.round(W * scale); cv.height = Math.round(H * scale);
}

function loop(now) {
  const dt = Math.min((now - last) / 1000, 0.05); last = now;
  if (state === 'play') update(dt);
  else if (state === 'crash') updateCrash(dt);
  else if (state === 'menu' || state === 'over') { G.speed = 140; updateScenery(dt); }
  draw();
  requestAnimationFrame(loop);
}

/* ---------- Input ---------- */
const KEYMAP = { ArrowLeft: 'left', a: 'left', A: 'left', ArrowRight: 'right', d: 'right', D: 'right', ArrowUp: 'up', w: 'up', W: 'up', ArrowDown: 'down', s: 'down', S: 'down' };
window.addEventListener('keydown', e => {
  const k = KEYMAP[e.key];
  if (k) { keys[k] = true; if (state === 'play') e.preventDefault(); return; }
  if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') { if (state === 'play' || state === 'pause') togglePause(); return; }
  if ((e.key === 'Enter' || e.key === ' ') && !(e.target && e.target.tagName === 'BUTTON')) {
    e.preventDefault();
    if (state === 'menu' || state === 'over') start(); else if (state === 'pause') resume();
  }
});
window.addEventListener('keyup', e => { const k = KEYMAP[e.key]; if (k) keys[k] = false; });
window.addEventListener('blur', () => { Object.keys(keys).forEach(k => keys[k] = false); btn.left = btn.right = false; pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
window.addEventListener('resize', resize);

function canvasX(e) { const r = cv.getBoundingClientRect(); return (e.clientX - r.left) * W / r.width; }
cv.addEventListener('pointerdown', e => {
  if (state !== 'play') return;
  dragX = canvasX(e); try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
});
cv.addEventListener('pointermove', e => { if (dragX !== null && state === 'play') dragX = canvasX(e); });
['pointerup', 'pointercancel'].forEach(ev => cv.addEventListener(ev, () => { dragX = null; }));

function hold(el, key) {
  const on = e => { e.preventDefault(); btn[key] = true; el.classList.add('down'); };
  const off = () => { btn[key] = false; el.classList.remove('down'); };
  el.addEventListener('pointerdown', on);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => el.addEventListener(ev, off));
  el.addEventListener('contextmenu', e => e.preventDefault());
}
hold($('leftBtn'), 'left'); hold($('rightBtn'), 'right');

$('playBtn').addEventListener('click', () => { audio(); sfx.click(); start(); });
$('retryBtn').addEventListener('click', () => { audio(); sfx.click(); start(); });
$('menuBtn').addEventListener('click', () => { sfx.click(); showMenu(); });
$('pauseBtn').addEventListener('click', () => { sfx.click(); pause(); });
$('resumeBtn').addEventListener('click', () => { sfx.click(); resume(); });
$('quitBtn').addEventListener('click', () => { sfx.click(); showMenu(); });
$('muteBtn').addEventListener('click', () => {
  audio(); muted = !muted; store.set('hr_muted', muted ? '1' : '0'); setMuteUI();
  if (muted) engineOff(); else { sfx.click(); if (state === 'play') engineOn(); }
});

/* ---------- Init ---------- */
buildCars(); setMuteUI(); reset(); G.speed = 140; refreshMenu(); resize();
requestAnimationFrame(t => { last = t; loop(t); });
})();
