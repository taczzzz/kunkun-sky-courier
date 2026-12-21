// Kunkun Sky Courier — an original, offline, dependency-free browser flight game.
//
// You are Kunkun, a cheerful yellow kangaroo courier flying a little red-and-cream
// propeller plane over a bright archipelago. Thread the glowing delivery rings, collect
// fuel stars, drop parcels onto island pads, dodge storm clouds and birds, then bring
// the plane home to the runway before time or fuel runs out.
//
// Controls: Arrow keys / WASD steer and climb, Shift boosts, Space (or click) drops a
// parcel, mouse movement also steers, P pauses, M mutes, R restarts, Enter starts.
// Screenshot staging: ?shot=start|play|landing|end&seed=1 renders a deterministic scene
// and sets window.__shotReady. No network requests are made.

const canvas = document.getElementById('game');
const statusEl = document.getElementById('status');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;

let W = 1280, H = 720, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
addEventListener('resize', resize); resize();

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(seed);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

const ROUTES = [
  { name: 'Sunrise Post', rings: 8, time: 105, sky: ['#7ed3f7', '#dff6ff', '#fff3c4'], sea: '#1597b8' },
  { name: 'Coral Express', rings: 10, time: 120, sky: ['#69b7ff', '#c9f0ff', '#ffe3ec'], sea: '#0e7fa8' },
  { name: 'Lantern Return', rings: 12, time: 135, sky: ['#355c9a', '#7fb2e5', '#ffd9a0'], sea: '#14557f' },
];

const S = {
  screen: 'title', route: 0, time: 0, left: ROUTES[0].time, score: 0, best: 0,
  ringsHit: 0, parcels: 0, combo: 0, hull: 100, fuel: 100, distance: 0,
  x: 0, y: 0, vx: 0, vy: 0, bank: 0, pitch: 0, speed: 148, heading: 42,
  shake: 0, flash: 0, message: '', messageT: 0, muted: false, finished: false,
  rings: [], clouds: [], islands: [], birds: [], stars: [], drops: [], particles: [], popups: [], wind: 0, gustT: 6, nearMiss: 0,
};
try { S.best = Number(localStorage.getItem('kunkun-sky-courier-best') || 0) || 0; } catch {}

function makeWorld() {
  const r = mulberry32(seed + S.route * 101);
  S.rings = []; S.clouds = []; S.islands = []; S.birds = []; S.stars = []; S.drops = []; S.particles = []; S.popups = []; S.wind = 0; S.gustT = 6; S.nearMiss = 0;
  for (let i = 0; i < 16; i++) {
    S.rings.push({ z: 650 + i * 620, x: (r() * 2 - 1) * 0.62, y: (r() * 2 - 1) * 0.42, r: 0.34, hit: false, passed: false, hue: i % 3 });
    S.clouds.push({ z: 900 + i * 560 + r() * 220, x: (r() * 2 - 1) * 0.95, y: (r() * 2 - 1) * 0.55, s: 0.7 + r() * 0.8, storm: i % 3 === 0, hit: false });
    S.islands.push({ z: 500 + i * 760, x: (r() * 2 - 1) * 1.25, s: 0.75 + r() * 0.9, palm: 2 + Math.floor(r() * 4), pad: i % 4 === 1, hue: r() });
    if (i % 2 === 0) S.stars.push({ z: 800 + i * 610, x: (r() * 2 - 1) * 0.7, y: (r() * 2 - 1) * 0.45, got: false });
    if (i % 3 === 0) S.birds.push({ z: 1100 + i * 720, x: (r() * 2 - 1) * 0.8, y: (r() * 2 - 1) * 0.4, phase: r() * TAU });
  }
}
function reset(route = 0) {
  S.route = route; S.screen = 'play'; S.time = 0; S.left = ROUTES[route].time;
  S.score = route === 0 ? 0 : S.score; S.ringsHit = 0; S.parcels = 0; S.combo = 0;
  S.hull = 100; S.fuel = 100; S.distance = 0; S.x = 0; S.y = 0; S.vx = 0; S.vy = 0;
  S.speed = 148; S.heading = 42 + route * 18; S.finished = false;
  S.message = ROUTES[route].name + ' — thread the rings!'; S.messageT = 3;
  makeWorld(); announce(S.message);
}
function announce(t) { statusEl.textContent = t; }

// --- tiny generated audio (starts only after a user gesture) ---
let audio = null;
function beep(freq, dur = 0.12, type = 'sine', gain = 0.05) {
  if (S.muted) return;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(gain, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch {}
}
const chime = () => { beep(880, .12); setTimeout(() => beep(1318, .16), 70); };
const thud = () => beep(110, .22, 'triangle', .09);

// --- input ---
const keys = new Set(); let mouse = null;
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' '].includes(k)) e.preventDefault();
  if (e.repeat) return; keys.add(k);
  if (k === 'enter' && S.screen !== 'play') reset(S.screen === 'end' ? 0 : S.route);
  if (k === 'r') reset(0);
  if (k === 'm') { S.muted = !S.muted; S.message = S.muted ? 'Sound off' : 'Sound on'; S.messageT = 1.4; }
  if (k === 'p' || k === 'escape') {
    if (S.screen === 'play') { S.screen = 'pause'; announce('Paused'); }
    else if (S.screen === 'pause') { S.screen = 'play'; announce('Flying'); }
  }
  if (k === ' ' && S.screen === 'play') dropParcel();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove', e => { mouse = { x: (e.clientX / W) * 2 - 1, y: (e.clientY / H) * 2 - 1 }; });
canvas.addEventListener('pointerdown', e => {
  mouse = { x: (e.clientX / W) * 2 - 1, y: (e.clientY / H) * 2 - 1 };
  if (S.screen === 'title' || S.screen === 'end') reset(0);
  else if (S.screen === 'pause') S.screen = 'play';
  else dropParcel();
});

function dropParcel() {
  if (S.drops.some(d => d.t < 0.5)) return;
  S.drops.push({ x: S.x, y: S.y, z: 60, t: 0, vy: 0 });
  beep(520, .1, 'triangle', .04);
}
function burst(x, y, color, n = 22) {
  for (let i = 0; i < n; i++) S.particles.push({ x, y, vx: (rand() - .5) * 260, vy: (rand() - .5) * 260, t: 0, life: .55 + rand() * .5, color, s: 2 + rand() * 4 });
}
function popup(text, color = '#ffd84d') {
  S.popups.push({ text, color, x: W / 2 + S.x * W * .27, y: H * .42 + S.y * H * .2, t: 0 });
}
function finish(win, why) {
  S.screen = 'end'; S.finished = win; S.message = why;
  if (S.score > S.best) { S.best = S.score; try { localStorage.setItem('kunkun-sky-courier-best', String(S.best)); } catch {} }
  announce(why + ' Score ' + S.score);
  if (win) { chime(); setTimeout(chime, 180); } else thud();
}

function update(dt) {
  if (S.screen === 'title') { S.time += dt; S.bank = Math.sin(S.time * .7) * .08; S.y = Math.sin(S.time * .9) * .05; moveWorld(dt * .45); return; }
  if (S.screen !== 'play') return;
  S.time += dt; S.left -= dt; S.messageT = Math.max(0, S.messageT - dt);
  const left = keys.has('arrowleft') || keys.has('a'), right = keys.has('arrowright') || keys.has('d');
  const up = keys.has('arrowup') || keys.has('w'), down = keys.has('arrowdown') || keys.has('s');
  let ax = (right ? 1 : 0) - (left ? 1 : 0), ay = (down ? 1 : 0) - (up ? 1 : 0);
  if (mouse && !left && !right && !up && !down) { ax = clamp((mouse.x * .78 - S.x) * 2.2, -1, 1); ay = clamp((mouse.y * .55 - S.y) * 2.2, -1, 1); }
  S.vx = lerp(S.vx, ax * 1.15, 1 - Math.pow(.0015, dt));
  S.vy = lerp(S.vy, ay * .82, 1 - Math.pow(.0015, dt));
  S.x = clamp(S.x + S.vx * dt, -.92, .92); S.y = clamp(S.y + S.vy * dt, -.62, .68);
  S.bank = lerp(S.bank, -S.vx * .55, .12); S.pitch = lerp(S.pitch, S.vy * .28, .12);
  const boost = keys.has('shift');
  S.speed = lerp(S.speed, boost ? 228 : 148, .035);
  S.heading = (S.heading + S.vx * dt * 9 + 360) % 360;
  // Crosswind gusts arrive with a warning, then push the plane sideways for a few seconds.
  S.gustT -= dt;
  if (S.gustT < 1.2 && S.gustT > 0 && S.messageT <= 0) { S.message = 'Crosswind coming…'; S.messageT = 1.1; }
  if (S.gustT <= 0) { S.wind = (rand() < .5 ? -1 : 1) * (.16 + rand() * .14); S.gustT = 9 + rand() * 7; }
  S.wind = lerp(S.wind, 0, dt * .22); S.x = clamp(S.x + S.wind * dt, -.92, .92);
  S.fuel -= dt * (boost ? 1.55 : .82); S.distance += S.speed * dt / 100;
  moveWorld(dt);

  for (const ring of S.rings) {
    if (!ring.passed && ring.z < 90) {
      ring.passed = true;
      const d = Math.hypot(S.x - ring.x, (S.y - ring.y) * 1.25);
      if (d < ring.r) {
        ring.hit = true; S.ringsHit++; S.combo++; const pts = 250 + S.combo * 50;
        S.score += pts; S.message = 'Ring threaded! +' + pts; S.messageT = 1.6; chime();
        burst(W / 2 + S.x * W * .28, H * .58 + S.y * H * .24, '#ffd84d', 28); popup('+' + pts);
        if (S.ringsHit >= ROUTES[S.route].rings) {
          if (S.route < ROUTES.length - 1) { S.score += Math.round(S.left) * 10; reset(S.route + 1); return; }
          finish(true, 'All routes delivered — smooth landing, Kunkun!'); return;
        }
      } else { S.combo = 0; S.message = 'Missed a ring — next one ahead'; S.messageT = 1.4; }
    }
  }
  for (const c of S.clouds) {
    if (!c.hit && c.z < 120 && Math.hypot(S.x - c.x, S.y - c.y) < .34 * c.s) {
      c.hit = true;
      if (c.storm) { S.hull -= 16; S.shake = 14; S.flash = .25; S.combo = 0; S.message = 'Storm cloud! Hull -16'; S.messageT = 1.8; thud(); }
      else { S.speed = 105; S.message = 'Through the clouds…'; S.messageT = 1.2; }
    }
  }
  for (const c of S.clouds) {
    if (c.storm && !c.near && c.z < 90 && c.z > -60) {
      const d = Math.hypot(S.x - c.x, S.y - c.y);
      if (d >= .34 * c.s && d < .52 * c.s) { c.near = true; S.nearMiss++; S.score += 75; popup('Near miss +75', '#7ee7ff'); }
    }
  }
  for (const st of S.stars) if (!st.got && st.z < 110 && Math.hypot(S.x - st.x, S.y - st.y) < .3) {
    st.got = true; S.fuel = clamp(S.fuel + 18, 0, 100); S.score += 100; S.message = 'Fuel star +18'; S.messageT = 1.4; beep(1174, .14);
  }
  for (const d of S.drops) {
    d.t += dt; d.z += S.speed * dt * 1.7; d.vy += dt; d.y += d.vy * dt * .55;
    const pad = S.islands.find(i => i.pad && Math.abs(i.z - d.z) < 90 && Math.abs(i.x - d.x) < .45);
    if (pad && !d.done) { d.done = true; S.parcels++; S.score += 400; popup('Parcel +400', '#7ee787'); S.message = 'Parcel delivered! +400'; S.messageT = 1.8; chime(); }
  }
  S.drops = S.drops.filter(d => d.t < 2.4 && !d.done);
  S.particles = S.particles.filter(p => (p.t += dt) < p.life);
  S.popups = S.popups.filter(p => (p.t += dt) < 1.25);
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt + 90 * dt; }
  S.shake = Math.max(0, S.shake - dt * 34); S.flash = Math.max(0, S.flash - dt);
  if (S.hull <= 0) finish(false, 'Too many storm bumps — the courier needs repairs.');
  else if (S.fuel <= 0) finish(false, 'Out of fuel over the archipelago.');
  else if (S.left <= 0) finish(false, 'The post office closed before the route was done.');
}
function moveWorld(dt) {
  const dz = S.speed * dt * 2.15;
  for (const arr of [S.rings, S.clouds, S.islands, S.birds, S.stars]) for (const o of arr) o.z -= dz;
  const recycle = (arr, make) => { for (const o of arr) if (o.z < -180) Object.assign(o, make()); };
  recycle(S.clouds, () => ({ z: 9800 + rand() * 800, x: (rand() * 2 - 1) * .95, y: (rand() * 2 - 1) * .55, s: .7 + rand() * .8, storm: rand() < .34, hit: false }));
  recycle(S.islands, () => ({ z: 10800 + rand() * 900, x: (rand() * 2 - 1) * 1.25, s: .75 + rand() * .9, palm: 2 + Math.floor(rand() * 4), pad: rand() < .3, hue: rand() }));
  recycle(S.birds, () => ({ z: 10200 + rand() * 800, x: (rand() * 2 - 1) * .8, y: (rand() * 2 - 1) * .4, phase: rand() * TAU }));
  // Rings and stars are finite route objectives; once passed they simply leave the scene.
}

// --- drawing helpers ---
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function project(x, y, z) {
  const p = 620 / Math.max(90, z + 620);
  return { x: W / 2 + (x - S.x * .22) * W * .62 * p, y: H * .52 + (y - S.y * .18) * H * .62 * p, p };
}
function drawSky() {
  const route = ROUTES[S.route], g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, route.sky[0]); g.addColorStop(.55, route.sky[1]); g.addColorStop(1, route.sky[2]);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // sun with a soft halo
  const sx = W * .82, sy = H * .16;
  const halo = ctx.createRadialGradient(sx, sy, 8, sx, sy, 150);
  halo.addColorStop(0, 'rgba(255,244,180,.95)'); halo.addColorStop(.35, 'rgba(255,220,120,.45)'); halo.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = halo; ctx.fillRect(sx - 160, sy - 160, 320, 320);
  ctx.fillStyle = '#fff2a8'; ctx.beginPath(); ctx.arc(sx, sy, 42, 0, TAU); ctx.fill();
  // distant mountain silhouettes
  ctx.fillStyle = 'rgba(72,116,160,.35)';
  ctx.beginPath(); ctx.moveTo(0, H * .55);
  for (let i = 0; i <= 10; i++) ctx.lineTo(W * i / 10, H * (.55 - .06 - .1 * Math.abs(Math.sin(i * 1.7 + S.route))));
  ctx.lineTo(W, H * .55); ctx.closePath(); ctx.fill();
  // hot-air balloons drifting over the archipelago
  for (let i = 0; i < 3; i++) {
    const bx = ((i * 431 + S.time * (6 + i * 3)) % (W + 240)) - 120, by = H * (.2 + i * .09) + Math.sin(S.time * .6 + i * 2) * 12;
    const cols = [['#e4573d', '#ffd84d'], ['#1597b8', '#fff'], ['#ff6b9a', '#7ee7ff']][i];
    for (let k = -2; k <= 2; k++) { ctx.fillStyle = cols[Math.abs(k) % 2]; ctx.beginPath(); ctx.ellipse(bx + k * 13, by, 15, 30, 0, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(60,40,20,.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(bx - 18, by + 24); ctx.lineTo(bx - 8, by + 46); ctx.moveTo(bx + 18, by + 24); ctx.lineTo(bx + 8, by + 46); ctx.stroke();
    ctx.fillStyle = '#8a5a2b'; ctx.fillRect(bx - 11, by + 46, 22, 15);
  }
  // sea
  const sea = ctx.createLinearGradient(0, H * .54, 0, H);
  sea.addColorStop(0, route.sea); sea.addColorStop(1, '#0a5f83');
  ctx.fillStyle = sea; ctx.fillRect(0, H * .54, W, H * .46);
  ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    const yy = H * .57 + ((i * 67 + S.distance * 90) % (H * .4));
    const xx = (i * 173) % W, len = 26 + (i % 5) * 14;
    ctx.beginPath(); ctx.moveTo(xx, yy); ctx.quadraticCurveTo(xx + len / 2, yy - 4, xx + len, yy); ctx.stroke();
  }
}
function drawIsland(i) {
  const p = project(i.x, .62, i.z), s = i.s * p.p;
  if (p.x < -420 * s || p.x > W + 420 * s) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
  ctx.fillStyle = 'rgba(0,70,90,.22)'; ctx.beginPath(); ctx.ellipse(0, 34, 250, 42, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.16)'; ctx.beginPath(); ctx.ellipse(0, 58, 190, 20, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#f4d58a'; ctx.beginPath(); ctx.ellipse(0, 18, 240, 58, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = i.hue > .5 ? '#37b06f' : '#25a05e';
  ctx.beginPath(); ctx.ellipse(0, -8, 205, 72, 0, Math.PI, TAU); ctx.quadraticCurveTo(120, 38, 0, 34); ctx.quadraticCurveTo(-130, 38, -205, -8); ctx.fill();
  // little houses
  for (const hx of [-95, 55, 125]) {
    ctx.fillStyle = '#fff7e6'; ctx.fillRect(hx, -48, 42, 34);
    ctx.fillStyle = '#e4573d'; ctx.beginPath(); ctx.moveTo(hx - 5, -48); ctx.lineTo(hx + 21, -72); ctx.lineTo(hx + 47, -48); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5b3a29'; ctx.fillRect(hx + 15, -34, 12, 20);
  }
  // palms
  ctx.strokeStyle = '#7a4b2a'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  for (let k = 0; k < i.palm; k++) {
    const px = -150 + k * 72, lean = Math.sin(k * 2.1) * 18;
    ctx.beginPath(); ctx.moveTo(px, -18); ctx.quadraticCurveTo(px + lean * .4, -72, px + lean, -104); ctx.stroke();
    ctx.strokeStyle = '#1d8a4c'; ctx.lineWidth = 6;
    for (let f = -2; f <= 2; f++) { ctx.beginPath(); ctx.moveTo(px + lean, -104); ctx.quadraticCurveTo(px + lean + f * 24, -126, px + lean + f * 42, -104 + Math.abs(f) * 9); ctx.stroke(); }
    ctx.strokeStyle = '#7a4b2a'; ctx.lineWidth = 7;
  }
  // lighthouse with a sweeping beam on some islands
  if (i.hue > .62) {
    ctx.fillStyle = '#fff'; ctx.fillRect(158, -118, 30, 96);
    ctx.fillStyle = '#e4573d'; ctx.fillRect(158, -96, 30, 18); ctx.fillRect(158, -62, 30, 18);
    ctx.fillStyle = '#334155'; ctx.fillRect(152, -132, 42, 16);
    ctx.fillStyle = '#ffe66d'; ctx.beginPath(); ctx.arc(173, -124, 8, 0, TAU); ctx.fill();
    const beam = ctx.createLinearGradient(173, -124, 420, -160);
    beam.addColorStop(0, 'rgba(255,230,109,.5)'); beam.addColorStop(1, 'rgba(255,230,109,0)');
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(173, -124); ctx.lineTo(430, -190); ctx.lineTo(430, -96); ctx.closePath(); ctx.fill();
  }
  if (i.pad) {
    ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.ellipse(0, 28, 92, 22, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#ffd84d'; ctx.lineWidth = 5; ctx.beginPath(); ctx.ellipse(0, 28, 70, 15, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = '900 22px system-ui'; ctx.textAlign = 'center'; ctx.fillText('POST', 0, 36);
  }
  ctx.restore();
}
function drawCloud(c) {
  const p = project(c.x, c.y - .18, c.z), s = c.s * p.p;
  if (p.x < -360 * s || p.x > W + 360 * s) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
  ctx.fillStyle = c.storm ? 'rgba(71,85,105,.94)' : 'rgba(255,255,255,.94)';
  for (const [x, y, r] of [[-95, 18, 62], [-35, -18, 82], [42, -28, 92], [112, 14, 66], [0, 28, 88]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  }
  ctx.fillRect(-150, 8, 300, 58);
  if (c.storm) {
    ctx.fillStyle = '#ffd84d'; ctx.beginPath();
    ctx.moveTo(8, 52); ctx.lineTo(-24, 118); ctx.lineTo(4, 118); ctx.lineTo(-18, 176); ctx.lineTo(48, 96); ctx.lineTo(18, 96); ctx.lineTo(44, 52); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawRing(ring) {
  if (ring.z < 40) return;
  const p = project(ring.x, ring.y - .1, ring.z), rad = 190 * ring.r * p.p * 2.1;
  const colors = ['#ffcf3f', '#ff6b9a', '#38e1c6'];
  ctx.save(); ctx.translate(p.x, p.y);
  ctx.shadowColor = colors[ring.hue]; ctx.shadowBlur = 24 * p.p + 6;
  ctx.strokeStyle = colors[ring.hue]; ctx.lineWidth = Math.max(4, 17 * p.p);
  ctx.beginPath(); ctx.arc(0, 0, rad, 0, TAU); ctx.stroke();
  ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = Math.max(2, 5 * p.p);
  ctx.beginPath(); ctx.arc(0, 0, rad, -2.4, -1.5); ctx.stroke();
  // pennants around the ring
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * TAU + S.time * .5, x = Math.cos(a) * rad, y = Math.sin(a) * rad;
    ctx.fillStyle = i % 2 ? '#fff' : '#e4573d';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a + .5) * 24 * p.p, y + Math.sin(a + .5) * 24 * p.p);
    ctx.lineTo(x + Math.cos(a - .2) * 8 * p.p, y + Math.sin(a - .2) * 8 * p.p); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}
function drawBird(b) {
  const p = project(b.x, b.y - .15, b.z), s = p.p, flap = Math.sin(S.time * 10 + b.phase) * 16 * s;
  ctx.strokeStyle = '#23405c'; ctx.lineWidth = Math.max(2, 5 * s); ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(p.x - 34 * s, p.y + flap); ctx.quadraticCurveTo(p.x - 12 * s, p.y - 12 * s, p.x, p.y);
  ctx.quadraticCurveTo(p.x + 12 * s, p.y - 12 * s, p.x + 34 * s, p.y + flap); ctx.stroke();
}
function drawStar(st) {
  if (st.got || st.z < 40) return;
  const p = project(st.x, st.y - .1, st.z), r = 34 * p.p + 5;
  ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(S.time * 2);
  ctx.shadowColor = '#ffe66d'; ctx.shadowBlur = 18; ctx.fillStyle = '#ffe66d';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5 - Math.PI / 2, rad = i % 2 ? r * .45 : r; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad); }
  ctx.closePath(); ctx.fill(); ctx.restore();
}
function drawRunway() {
  // A home runway far ahead, growing as the route nears completion.
  const done = S.ringsHit / ROUTES[S.route].rings;
  const p = project(.42, .68, 4600 - done * 3900), s = p.p * 1.25;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(s, s);
  ctx.fillStyle = '#f4d58a'; ctx.beginPath(); ctx.ellipse(0, 30, 330, 70, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#334155'; ctx.beginPath(); ctx.moveTo(-58, 58); ctx.lineTo(-24, -54); ctx.lineTo(24, -54); ctx.lineTo(58, 58); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.setLineDash([18, 16]);
  ctx.beginPath(); ctx.moveTo(0, 52); ctx.lineTo(0, -48); ctx.stroke(); ctx.setLineDash([]);
  ctx.fillStyle = '#e4573d'; ctx.fillRect(88, -72, 54, 42);
  ctx.fillStyle = '#fff'; ctx.font = '900 17px system-ui'; ctx.textAlign = 'center'; ctx.fillText('POST', 115, -45);
  ctx.restore();
}
function drawPlane() {
  // Chase view from behind and slightly above: broad wings, tail toward the viewer,
  // Kunkun's ears and head in the cockpit, propeller arc ahead over the islands.
  const cx = W / 2 + S.x * W * .27, cy = H * .66 + S.y * H * .22 + Math.sin(S.time * 3) * 4;
  const s = clamp(Math.min(W, H) / 700, .66, 1.18);
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(S.bank); ctx.scale(s, s);
  // speed lines
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (const [x, y, len] of [[-300, -70, 82], [-318, 24, 104], [232, -82, 76], [248, 18, 96]]) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (x < 0 ? -len : len), y); ctx.stroke();
  }
  // wingtip contrails curling behind the plane
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 7;
  for (const dir of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(dir * 292, 52);
    ctx.quadraticCurveTo(dir * 330, 120, dir * (300 + Math.sin(S.time * 4 + dir) * 22), 205); ctx.stroke();
  }
  // main wings, swept slightly back, with roundels and navigation lights
  for (const dir of [-1, 1]) {
    const grad = ctx.createLinearGradient(0, -30, dir * 300, 70);
    grad.addColorStop(0, '#f2604d'); grad.addColorStop(1, '#c93327');
    ctx.fillStyle = grad; ctx.beginPath();
    ctx.moveTo(dir * 28, -18); ctx.lineTo(dir * 292, 34); ctx.quadraticCurveTo(dir * 318, 42, dir * 306, 66);
    ctx.lineTo(dir * 54, 58); ctx.quadraticCurveTo(dir * 18, 28, dir * 28, -18); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.beginPath();
    ctx.moveTo(dir * 238, 24); ctx.lineTo(dir * 292, 34); ctx.quadraticCurveTo(dir * 318, 42, dir * 306, 66); ctx.lineTo(dir * 246, 54); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(dir * 196, 34, 24, 0, TAU); ctx.fill();
    ctx.fillStyle = '#1597b8'; ctx.font = '900 30px system-ui'; ctx.textAlign = 'center'; ctx.fillText('★', dir * 196, 45);
    ctx.fillStyle = dir < 0 ? '#ff3b30' : '#34e07a';
    ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(dir * 304, 52, 8, 0, TAU); ctx.fill(); ctx.shadowBlur = 0;
  }
  // tailplane and fin, nearest the viewer
  ctx.fillStyle = '#d63c2f'; ctx.beginPath();
  ctx.moveTo(-24, 92); ctx.lineTo(-150, 142); ctx.lineTo(-132, 164); ctx.lineTo(-18, 132); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(24, 92); ctx.lineTo(150, 142); ctx.lineTo(132, 164); ctx.lineTo(18, 132); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e4573d'; ctx.beginPath();
  ctx.moveTo(-14, 128); ctx.quadraticCurveTo(0, 38, 14, 128); ctx.quadraticCurveTo(0, 142, -14, 128); ctx.fill();
  ctx.fillStyle = '#fff3d6'; ctx.font = '900 24px system-ui'; ctx.textAlign = 'center'; ctx.fillText('✉', 0, 112);
  // fuselage tapering toward the nose
  const body = ctx.createLinearGradient(-58, 0, 58, 0);
  body.addColorStop(0, '#f39c2c'); body.addColorStop(.5, '#ffe08a'); body.addColorStop(1, '#f39c2c');
  ctx.fillStyle = body; ctx.beginPath();
  ctx.moveTo(-34, -118); ctx.quadraticCurveTo(0, -142, 34, -118);
  ctx.quadraticCurveTo(58, -20, 46, 82); ctx.quadraticCurveTo(34, 142, 0, 150);
  ctx.quadraticCurveTo(-34, 142, -46, 82); ctx.quadraticCurveTo(-58, -20, -34, -118); ctx.fill();
  ctx.fillStyle = '#e4573d'; ctx.beginPath();
  ctx.moveTo(-46, 62); ctx.quadraticCurveTo(0, 84, 46, 62); ctx.lineTo(42, 96); ctx.quadraticCurveTo(0, 116, -42, 96); ctx.closePath(); ctx.fill();
  // parcel panniers either side of the cockpit
  for (const dir of [-1, 1]) {
    ctx.fillStyle = '#b9793f'; rr(dir * 62 - 24, 18, 48, 42, 6); ctx.fill();
    ctx.strokeStyle = '#7c4a21'; ctx.lineWidth = 4; ctx.strokeRect(dir * 62 - 24, 18, 48, 42);
    ctx.beginPath(); ctx.moveTo(dir * 62, 18); ctx.lineTo(dir * 62, 60); ctx.stroke();
  }
  // cockpit rim and glass
  ctx.fillStyle = '#7c4a21'; ctx.beginPath(); ctx.ellipse(0, -28, 52, 58, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(103,203,242,.55)'; ctx.beginPath(); ctx.ellipse(0, -34, 45, 50, 0, 0, TAU); ctx.fill();
  // Kunkun from behind: long ears, round yellow head, blue scarf streaming sideways
  ctx.fillStyle = '#1597b8'; ctx.beginPath();
  ctx.moveTo(-18, 8); ctx.quadraticCurveTo(-96, -2 + Math.sin(S.time * 9) * 9, -148, 22 + Math.sin(S.time * 9 + 1) * 13);
  ctx.quadraticCurveTo(-88, 34, -16, 28); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd21f';
  for (const [ex, rot] of [[-24, -.24], [24, .24]]) {
    ctx.save(); ctx.translate(ex, -66); ctx.rotate(rot);
    ctx.beginPath(); ctx.ellipse(0, -46, 17, 56, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffdf6b'; ctx.beginPath(); ctx.ellipse(0, -44, 8, 39, 0, 0, TAU); ctx.fill(); ctx.restore(); ctx.fillStyle = '#ffd21f';
  }
  ctx.beginPath(); ctx.ellipse(0, -34, 43, 42, 0, 0, TAU); ctx.fill();
  // goggle strap across the back of the head and little paws at the cockpit edge
  ctx.strokeStyle = '#6b3410'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(-42, -48); ctx.quadraticCurveTo(0, -34, 42, -48); ctx.stroke();
  ctx.fillStyle = '#ffd21f';
  ctx.beginPath(); ctx.ellipse(-48, 22, 15, 11, -.5, 0, TAU); ctx.ellipse(48, 22, 15, 11, .5, 0, TAU); ctx.fill();
  // landing gear drops on final approach
  if (S.ringsHit >= ROUTES[S.route].rings - 2 && S.screen === 'play') {
    ctx.strokeStyle = '#334155'; ctx.lineWidth = 7; ctx.lineCap = 'round';
    for (const dir of [-1, 1]) {
      ctx.beginPath(); ctx.moveTo(dir * 34, 92); ctx.lineTo(dir * 52, 138); ctx.stroke();
      ctx.fillStyle = '#1f2937'; ctx.beginPath(); ctx.ellipse(dir * 54, 146, 13, 17, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e5e7eb'; ctx.beginPath(); ctx.arc(dir * 54, 146, 5, 0, TAU); ctx.fill();
    }
  }
  // nose cone and propeller arc ahead of the plane
  ctx.fillStyle = '#d63c2f'; ctx.beginPath(); ctx.ellipse(0, -132, 22, 18, 0, 0, TAU); ctx.fill();
  ctx.save(); ctx.translate(0, -140); ctx.rotate(S.time * 30);
  ctx.fillStyle = 'rgba(70,45,25,.75)';
  ctx.beginPath(); ctx.ellipse(-72, 0, 76, 10, 0, 0, TAU); ctx.ellipse(72, 0, 76, 10, 0, 0, TAU); ctx.fill(); ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.38)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, -140, 148, 26, 0, 0, TAU); ctx.stroke();
  ctx.restore();
  return { cx, cy };
}
function gauge(x, y, r, label, value, unit, frac, color) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(8,32,52,.72)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = 6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, r - 8, Math.PI * .75, Math.PI * .75 + clamp(frac, 0, 1) * Math.PI * 1.5); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = '900 ' + Math.round(r * .52) + 'px system-ui'; ctx.fillText(String(value), 0, 4);
  ctx.font = '700 ' + Math.round(r * .27) + 'px system-ui'; ctx.fillStyle = '#cfefff';
  ctx.fillText(unit, 0, r * .42); ctx.fillText(label, 0, -r * .48);
  ctx.restore();
}
function drawHUD() {
  const alt = Math.round(420 + (0.68 - S.y) * 620);
  gauge(76, H - 76, 54, 'ALT', alt, 'm', alt / 1250, '#38e1c6');
  gauge(196, H - 76, 54, 'SPEED', Math.round(S.speed), 'km/h', S.speed / 260, '#ffd84d');
  gauge(W - 76, H - 76, 54, 'FUEL', Math.max(0, Math.round(S.fuel)), '%', S.fuel / 100, S.fuel < 25 ? '#ff5a5a' : '#7ee787');
  // top bar
  ctx.fillStyle = 'rgba(8,32,52,.68)'; rr(18, 16, Math.min(405, W - 36), 76, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'; ctx.font = '900 25px system-ui';
  ctx.fillText('✉ ' + ROUTES[S.route].name, 38, 49);
  ctx.font = '700 18px system-ui'; ctx.fillStyle = '#cfefff';
  ctx.fillText('Rings ' + S.ringsHit + '/' + ROUTES[S.route].rings + '   Parcels ' + S.parcels + '   Hull ' + Math.max(0, Math.round(S.hull)) + '%', 38, 77);
  ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(8,32,52,.68)'; rr(W - 238, 16, 220, 76, 18); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 30px system-ui';
  ctx.fillText(S.score.toLocaleString(), W - 38, 50);
  ctx.font = '700 17px system-ui'; ctx.fillStyle = S.left < 20 ? '#ffb3b3' : '#cfefff';
  ctx.fillText('⏱ ' + Math.max(0, Math.ceil(S.left)) + 's   HDG ' + String(Math.round(S.heading)).padStart(3, '0') + '°', W - 38, 78);
  if (S.combo > 1) { ctx.textAlign = 'center'; ctx.font = '900 26px system-ui'; ctx.fillStyle = '#ffd84d'; ctx.fillText('COMBO ×' + S.combo, W / 2, 52); }
  if (S.messageT > 0 && S.message) {
    ctx.textAlign = 'center'; ctx.font = '900 30px system-ui';
    ctx.fillStyle = 'rgba(8,32,52,.72)'; const w = ctx.measureText(S.message).width + 44;
    rr(W / 2 - w / 2, 104, w, 52, 26); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(S.message, W / 2, 139);
  }
  // compass tape across the top centre
  ctx.fillStyle = 'rgba(8,32,52,.68)'; rr(W / 2 - 160, 16, 320, 44, 14); ctx.fill();
  ctx.textAlign = 'center'; ctx.font = '800 16px system-ui';
  for (let d = -50; d <= 50; d += 10) {
    const hdg = ((Math.round(S.heading) + d) % 360 + 360) % 360;
    const label = hdg === 0 ? 'N' : hdg === 90 ? 'E' : hdg === 180 ? 'S' : hdg === 270 ? 'W' : String(Math.round(hdg / 10)).padStart(2, '0');
    ctx.fillStyle = d === 0 ? '#ffd84d' : '#cfefff';
    ctx.fillText(label, W / 2 + d * 3, 44);
    ctx.fillRect(W / 2 + d * 3 - 1, 48, 2, d === 0 ? 9 : 5);
  }
  ctx.fillStyle = '#ffd84d'; ctx.beginPath(); ctx.moveTo(W / 2 - 7, 16); ctx.lineTo(W / 2 + 7, 16); ctx.lineTo(W / 2, 26); ctx.closePath(); ctx.fill();
  // route progress bar with ring pips
  const total = ROUTES[S.route].rings, bw = Math.min(520, W - 80), bx = W / 2 - bw / 2, by = H - 34;
  ctx.fillStyle = 'rgba(8,32,52,.68)'; rr(bx - 14, by - 16, bw + 28, 38, 16); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(bx, by + 3); ctx.lineTo(bx + bw, by + 3); ctx.stroke();
  ctx.strokeStyle = '#ffd84d'; ctx.beginPath(); ctx.moveTo(bx, by + 3); ctx.lineTo(bx + bw * S.ringsHit / total, by + 3); ctx.stroke();
  for (let i = 0; i <= total; i++) {
    ctx.fillStyle = i <= S.ringsHit ? '#ffd84d' : '#8fb8cc';
    ctx.beginPath(); ctx.arc(bx + bw * i / total, by + 3, i === total ? 7 : 5, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#fff'; ctx.font = '800 15px system-ui'; ctx.fillText('✈', bx + bw * S.ringsHit / total, by - 6);
  // guide arrow toward the next ring, with distance
  const next = S.rings.find(r => !r.passed && r.z > 60);
  if (next && S.screen === 'play') {
    const dx = next.x - S.x, dy = next.y - S.y, ang = Math.atan2(dy, dx);
    const gx = W / 2 + S.x * W * .27, gy = H * .66 + S.y * H * .22 - 190;
    ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang);
    ctx.fillStyle = '#ffd84d'; ctx.shadowColor = '#ffd84d'; ctx.shadowBlur = 12;
    ctx.beginPath(); ctx.moveTo(26, 0); ctx.lineTo(-14, -13); ctx.lineTo(-6, 0); ctx.lineTo(-14, 13); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(8,32,52,.72)'; const label = 'NEXT RING ' + Math.max(0, Math.round(next.z / 10)) + ' m';
    ctx.font = '800 15px system-ui'; const tw = ctx.measureText(label).width + 24;
    rr(gx - tw / 2, gy - 48, tw, 28, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(label, gx, gy - 29);
  }
  if (Math.abs(S.wind) > .05) {
    ctx.fillStyle = 'rgba(8,32,52,.72)'; rr(W / 2 - 92, 66, 184, 32, 16); ctx.fill();
    ctx.fillStyle = '#7ee7ff'; ctx.font = '900 17px system-ui';
    ctx.fillText((S.wind > 0 ? 'WIND →→ ' : '←← WIND ') + Math.round(Math.abs(S.wind) * 90) + ' kt', W / 2, 88);
  }
}
function panel(title, lines, button) {
  const w = Math.min(680, W - 40), h = 330, x = W / 2 - w / 2, y = Math.max(28, H / 2 - h / 2 - 118);
  ctx.fillStyle = 'rgba(7,34,56,.82)'; rr(x, y, w, h, 30); ctx.fill();
  ctx.strokeStyle = 'rgba(255,216,77,.9)'; ctx.lineWidth = 3; rr(x, y, w, h, 30); ctx.stroke();
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffd84d'; ctx.font = '900 52px system-ui';
  ctx.fillText(title, W / 2, y + 76);
  ctx.fillStyle = '#fff'; ctx.font = '600 21px system-ui';
  lines.forEach((line, i) => ctx.fillText(line, W / 2, y + 122 + i * 32));
  ctx.fillStyle = '#e4573d'; rr(W / 2 - 150, y + h - 72, 300, 50, 25); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '900 22px system-ui'; ctx.fillText(button, W / 2, y + h - 39);
}
function draw() {
  ctx.save();
  if (S.shake) ctx.translate((rand() - .5) * S.shake, (rand() - .5) * S.shake);
  drawSky();
  const far = (a, b) => b.z - a.z;
  [...S.islands].sort(far).forEach(drawIsland);
  drawRunway();
  [...S.rings].sort(far).forEach(drawRing);
  [...S.stars].sort(far).forEach(drawStar);
  [...S.birds].sort(far).forEach(drawBird);
  [...S.clouds].sort(far).forEach(drawCloud);
  for (const d of S.drops) {
    const p = project(d.x, d.y + d.t * .35, d.z);
    ctx.fillStyle = '#ff6b9a'; ctx.beginPath(); ctx.arc(p.x, p.y - 26 * p.p, 30 * p.p, Math.PI, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(p.x - 28 * p.p, p.y - 26 * p.p); ctx.lineTo(p.x, p.y - 10 * p.p);
    ctx.moveTo(p.x + 28 * p.p, p.y - 26 * p.p); ctx.lineTo(p.x, p.y - 10 * p.p); ctx.stroke();
    ctx.fillStyle = '#b9793f'; rr(p.x - 16 * p.p, p.y - 12 * p.p, 32 * p.p, 24 * p.p, 4); ctx.fill();
    ctx.strokeStyle = '#7c4a21'; ctx.strokeRect(p.x - 16 * p.p, p.y - 12 * p.p, 32 * p.p, 24 * p.p);
  }
  drawPlane();
  for (const p of S.particles) { ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (const p of S.popups) {
    ctx.globalAlpha = 1 - p.t / 1.25; ctx.textAlign = 'center';
    ctx.font = '900 34px system-ui'; ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(8,32,52,.75)';
    const yy = p.y - p.t * 64; ctx.strokeText(p.text, p.x, yy); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, yy);
  }
  ctx.globalAlpha = 1;
  if (S.flash) { ctx.fillStyle = 'rgba(255,70,50,' + S.flash + ')'; ctx.fillRect(0, 0, W, H); }
  ctx.restore();
  if (S.screen === 'play' || S.screen === 'pause') drawHUD();
  if (S.screen === 'title') panel('KUNKUN SKY COURIER', [
    'Thread the glowing rings over the archipelago,',
    'drop parcels on POST pads, dodge storm clouds,',
    'and bring every letter home before dark.',
    'Arrows / WASD steer · Shift boost · Space drop parcel',
  ], '▶  START DELIVERY');
  if (S.screen === 'pause') panel('PAUSED', ['The mail can wait a moment.', 'Press P or click to keep flying.'], '▶  RESUME');
  if (S.screen === 'end') panel(S.finished ? 'DELIVERY COMPLETE!' : 'ROUTE INTERRUPTED', [
    S.message,
    'Score ' + S.score.toLocaleString() + '   ·   Best ' + S.best.toLocaleString(),
    'Rings ' + S.ringsHit + '   ·   Parcels ' + S.parcels + '   ·   Distance ' + S.distance.toFixed(1) + ' km',
  ], '↻  FLY AGAIN');
}

// --- boot / screenshot staging ---
makeWorld();
if (shot) {
  if (shot === 'start') { S.screen = 'title'; S.time = 2.2; }
  else if (shot === 'landing') {
    reset(2); S.ringsHit = 11; S.score = 6850; S.parcels = 3; S.left = 48; S.fuel = 63; S.speed = 122;
    S.x = .1; S.y = .3; S.bank = -.14; S.message = 'Final approach — runway ahead!'; S.messageT = 9;
    for (let i = 0; i < 55; i++) update(1 / 60); S.speed = 122;
    S.message = 'Final approach — runway ahead!'; S.messageT = 9;
  } else if (shot === 'end') {
    reset(2); S.score = 9250; S.ringsHit = 12; S.parcels = 4; S.distance = 38.6;
    finish(true, 'All routes delivered — smooth landing, Kunkun!');
  } else {
    reset(0); S.score = 1750; S.ringsHit = 3; S.parcels = 1; S.combo = 3; S.left = 82; S.fuel = 76;
    S.x = -.16; S.y = -.08; S.bank = .22;
    for (let i = 0; i < 150; i++) update(1 / 60);
    S.message = 'Ring threaded! +400'; S.messageT = 9;
  }
  let painted = 0;
  const paint = () => { draw(); if (++painted < 2) requestAnimationFrame(paint); else window.__shotReady = true; };
  requestAnimationFrame(paint);
} else {
  let last = performance.now(), acc = 0;
  const frame = now => {
    requestAnimationFrame(frame);
    acc += Math.min((now - last) / 1000, .25); last = now;
    while (acc >= 1 / 60) { update(1 / 60); acc -= 1 / 60; }
    draw();
  };
  announce('Kunkun Sky Courier. Press Enter or click to start.');
  requestAnimationFrame(frame);
}
