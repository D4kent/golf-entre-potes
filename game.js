'use strict';
/* ================= Golf entre potes ================= */
const W = 600, H = 1000;
const BALL_R = 10, CUP_R = 15, WALL_HALF = 6, MAX_STROKES = 10;
const MAX_DRAG = 160, MAX_SPEED = 1450;
const COLORS = ['#ff5a5f','#3fa7ff','#ffd23f','#b06cff','#2ee6a6','#ff9f1c','#ff6fd8','#9be15d'];
const LETTERS = 'ABCDEFHJKLMNPRSTUVWXYZ';
const params = new URLSearchParams(location.search);
const BROKERS = params.get('broker') ? [params.get('broker')] : [
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://broker.emqx.io:8084/mqtt',
  'wss://test.mosquitto.org:8081/mqtt'
];
const PREFIX = 'golfpotes1/';

const $ = s => document.querySelector(s);
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
};
let myId = store.get('gep_id', null);
if (!myId) { myId = Math.random().toString(36).slice(2, 10); store.set('gep_id', myId); }

/* ---------------- UI helpers ---------------- */
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('active', s.id === id));
  if (id === 'game') requestAnimationFrame(resize);
}
let toastT;
function toast(msg, ms = 2400) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), ms);
}
function modal(title, html, buttons) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = html || '';
  const b = $('#modalBtns'); b.innerHTML = '';
  (buttons || []).forEach(bt => {
    const el = document.createElement('button');
    el.className = 'btn ' + (bt.cls || '');
    el.textContent = bt.label;
    el.onclick = () => { if (!bt.keep) closeModal(); bt.fn && bt.fn(); };
    if (bt.id) el.id = bt.id;
    b.appendChild(el);
  });
  $('#modal').classList.add('show');
}
function closeModal() { $('#modal').classList.remove('show'); modalKind = null; }
let modalKind = null;
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function vibrate(ms) {
  try { if (window.Android && Android.vibrate) Android.vibrate(ms); else if (navigator.vibrate) navigator.vibrate(ms); } catch (e) {}
}

/* ---------------- Sons ---------------- */
let AC = null;
function audio() {
  if (!AC) { try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  if (AC && AC.state === 'suspended') AC.resume();
  return AC;
}
function tone(f, d, type = 'sine', vol = .2, f2) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain(), t = a.currentTime;
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d);
  o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + d + .02);
}
function noise(d, vol = .3, freq = 1200) {
  const a = audio(); if (!a) return;
  const n = a.sampleRate * d, buf = a.createBuffer(1, n, a.sampleRate), ch = buf.getChannelData(0);
  for (let i = 0; i < n; i++) ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = a.createBufferSource(), f = a.createBiquadFilter(), g = a.createGain();
  f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.buffer = buf; s.connect(f); f.connect(g); g.connect(a.destination); s.start();
}
const SFX = {
  hit(p) { noise(.06, .25 + p * .4, 2500); tone(420, .07, 'triangle', .15 * (0.4 + p)); },
  wall(v) { if (v < 60) return; tone(160, .06, 'square', Math.min(.08, v / 9000)); },
  bump() { tone(520, .12, 'square', .07, 880); },
  cup() { tone(660, .12, 'sine', .25); setTimeout(() => tone(990, .25, 'sine', .22), 110); },
  splash() { noise(.5, .35, 700); },
  portal() { tone(300, .35, 'sine', .18, 1200); tone(900, .3, 'triangle', .06, 300); },
  star(i) { tone(700 + i * 180, .18, 'triangle', .18); },
  win() { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, .25, 'triangle', .2), i * 120)); }
};

/* ---------------- Maths / collisions ---------------- */
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function inRect(x, y, r, pad = 0) { return x >= r[0] + pad && x <= r[0] + r[2] - pad && y >= r[1] + pad && y <= r[1] + r[3] - pad; }
function pointInPoly(x, y, poly) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) ins = !ins;
  }
  return ins;
}
// résout contact balle / point le plus proche (px,py) ; rad = distance mini ; wv = vitesse du mur
function resolve(b, px, py, rad, e, wvx = 0, wvy = 0) {
  let dx = b.x - px, dy = b.y - py, d = Math.hypot(dx, dy);
  if (d >= rad) return 0;
  if (d < 1e-6) { dx = 0; dy = -1; d = 1e-6; }
  const nx = dx / d, ny = dy / d;
  b.x = px + nx * rad; b.y = py + ny * rad;
  const rvx = b.vx - wvx, rvy = b.vy - wvy, vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
    return -vn;
  }
  return 0.0001;
}
function closestOnSeg(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay, L = vx * vx + vy * vy;
  let t = L ? ((x - ax) * vx + (y - ay) * vy) / L : 0; t = clamp(t, 0, 1);
  return [ax + vx * t, ay + vy * t];
}
function rectClosest(x, y, r) { return [clamp(x, r[0], r[0] + r[2]), clamp(y, r[1], r[1] + r[3])]; }
function pushOutRect(b, r) {
  // balle au centre dans le rectangle : on la sort par le côté le plus proche
  const l = b.x - r[0], rr = r[0] + r[2] - b.x, t = b.y - r[1], bo = r[1] + r[3] - b.y;
  const m = Math.min(l, rr, t, bo);
  if (m === l) { b.x = r[0] - BALL_R; b.vx = -Math.abs(b.vx); }
  else if (m === rr) { b.x = r[0] + r[2] + BALL_R; b.vx = Math.abs(b.vx); }
  else if (m === t) { b.y = r[1] - BALL_R; b.vy = -Math.abs(b.vy); }
  else { b.y = r[1] + r[3] + BALL_R; b.vy = Math.abs(b.vy); }
}

function moverState(m, t) {
  if (m.type === 'mill') return { ang: t * m.speed };
  const ph = Math.sin(t * Math.PI * 2 / m.period);
  const vx = Math.cos(t * Math.PI * 2 / m.period) * Math.PI * 2 / m.period;
  return { x: m.x + m.ax * ph, y: m.y + m.ay * ph, vx: m.ax * vx, vy: m.ay * vx };
}

/* ---------------- État ---------------- */
let isHost = false, solo = false, code = null, net = null;
let S = null;              // état partagé (fait foi chez l'hôte)
let lastStateAt = 0;
let holesChoice = 'prairie';
const ghosts = {};         // balles des autres joueurs
const G = {                // partie locale
  cur: -1, hole: null, ball: null, strokes: 0, done: false, sunk: 0,
  lastPos: null, still: 0, moving: false, moveT: 0, aim: null,
  t0: performance.now(), lastSend: 0, finSentAt: 0,
  trail: [], spin: 0, dirA: -Math.PI / 2, shakeMag: 0, introAt: 0, flagPop: 0, portalLock: null
};
let campaign = null;       // index du niveau en mode solo

function myName() { return ($('#nameInput').value.trim() || 'Joueur').slice(0, 14); }

/* ---------------- Réseau (MQTT public) ---------------- */
function topic(k) { return PREFIX + code + '/' + k; }
function send(kind, obj, qos = 0, retain = false) {
  if (!net) return;
  try { net.publish(topic(kind), JSON.stringify(obj), { qos, retain }); } catch (e) {}
}
function connectBroker(url, will) {
  return new Promise((res, rej) => {
    let done = false;
    const c = mqtt.connect(url, {
      clientId: 'gp_' + myId + '_' + Math.random().toString(36).slice(2, 6),
      keepalive: 20, reconnectPeriod: 2500, connectTimeout: 6000, clean: true, will
    });
    c.on('connect', () => { if (!done) { done = true; res(c); } });
    c.on('error', () => {});
    setTimeout(() => { if (!done) { done = true; try { c.end(true); } catch (e) {} rej(new Error('timeout')); } }, 7000);
  });
}
function wireNet(c) {
  net = c;
  c.on('message', onMessage);
  c.on('offline', () => netWarn('Connexion perdue… reconnexion'));
  c.on('reconnect', () => netWarn('Connexion perdue… reconnexion'));
  c.on('connect', () => { if (!hostLostAt) netWarn(null); if (isHost) broadcastState(); else sendJoin(); });
}
function closeNet() {
  if (net) { const n = net; net = null; try { n.end(true); } catch (e) {} }
  $('#netWarn').classList.remove('show');
}

function waiting(title, msg) {
  modal(title, `<div class="spinner"></div><p class="big-msg">${msg}</p>`, [{ label: 'Annuler', cls: 'ghost', fn: () => { cancelConnect = true; closeNet(); } }]);
}
let cancelConnect = false;

async function createGame() {
  audio();
  store.set('gep_name', myName());
  cancelConnect = false;
  code = Array.from({ length: 4 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');
  waiting('Création…', 'Connexion au serveur de jeu');
  const will = { topic: PREFIX + code + '/state', payload: JSON.stringify({ phase: 'closed' }), qos: 1, retain: true };
  for (const url of BROKERS) {
    if (cancelConnect) return;
    try {
      const c = await connectBroker(url, will);
      if (cancelConnect) { c.end(true); return; }
      isHost = true; solo = false;
      wireNet(c);
      c.subscribe(PREFIX + code + '/+', { qos: 1 });
      S = newState();
      addPlayer(myId, myName(), P.skin);
      closeModal();
      broadcastState();
      return;
    } catch (e) {}
  }
  closeModal();
  modal('Pas de connexion', '<p class="big-msg">Impossible de joindre le serveur de jeu. Vérifie ta connexion internet et réessaie.</p>', [{ label: 'OK' }]);
}

async function joinGame() {
  audio();
  const c0 = $('#codeInput').value.trim().toUpperCase();
  if (c0.length !== 4) { toast('Entre le code à 4 lettres'); return; }
  store.set('gep_name', myName());
  cancelConnect = false;
  code = c0;
  waiting('Connexion…', 'Recherche de la partie ' + esc(code));
  const will = { topic: PREFIX + code + '/leave', payload: JSON.stringify({ id: myId }), qos: 1, retain: false };
  for (const url of BROKERS) {
    if (cancelConnect) return;
    let c;
    try { c = await connectBroker(url, will); } catch (e) { continue; }
    if (cancelConnect) { c.end(true); return; }
    const found = await new Promise(res => {
      const h = (t, p) => {
        if (t !== PREFIX + code + '/state') return;
        let s = null; try { s = p.length ? JSON.parse(p.toString()) : null; } catch (e) {}
        if (s && s.phase && s.phase !== 'closed') { c.removeListener('message', h); res(s); }
      };
      c.on('message', h);
      c.subscribe(PREFIX + code + '/+', { qos: 1 });
      setTimeout(() => { c.removeListener('message', h); res(null); }, 3500);
    });
    if (found) {
      isHost = false; solo = false;
      wireNet(c);
      closeModal();
      applyState(found);
      sendJoin();
      return;
    }
    try { c.end(true); } catch (e) {}
  }
  closeModal();
  if (!cancelConnect) modal('Partie introuvable', `<p class="big-msg">Aucune partie avec le code <b>${esc(code)}</b>. Vérifie le code ou demande à ton pote de recréer la partie.</p>`, [{ label: 'OK' }]);
}

function startLevel(i) {
  audio();
  store.set('gep_name', myName());
  closeModal();
  isHost = true; solo = true; code = null; net = null; campaign = i;
  applied = { phase: null, cur: -1 }; G.cur = -1;
  S = newState();
  addPlayer(myId, myName(), P.skin);
  S.order = [i];
  hostStartGame();
}

/* ---------------- Mode solo : niveaux ---------------- */
function progress() { try { return JSON.parse(store.get('gep_prog', '{}')) || {}; } catch (e) { return {}; } }
function starsFor(i, s) { const par = HOLES[i].par; return s == null ? 0 : s <= par ? 3 : s === par + 1 ? 2 : 1; }
function unlocked(i, pr) { return i === 0 || pr[i - 1] != null || pr[i] != null; }
function renderLevels() {
  const pr = progress(), box = $('#worlds'); box.innerHTML = '';
  let total = 0;
  WORLDS.forEach((w, wi) => {
    let ws = 0; w.levels.forEach(i => ws += starsFor(i, pr[i]));
    total += ws;
    const sec = document.createElement('div');
    sec.className = 'world w-' + w.theme;
    sec.style.animationDelay = (wi * 90) + 'ms';
    const locked = !unlocked(w.levels[0], pr);
    sec.innerHTML = `<div class="world-head"><span class="world-ic">${w.icon}</span><span class="world-name">${esc(w.name)}</span><span class="world-stars">★ ${ws}/${w.levels.length * 3}</span></div><div class="lvl-grid"></div>`;
    if (locked) sec.classList.add('locked');
    const grid = sec.querySelector('.lvl-grid');
    w.levels.forEach((i, k) => {
      const b = document.createElement('button');
      const ok = unlocked(i, pr), st = starsFor(i, pr[i]);
      b.className = 'lvl' + (ok ? '' : ' lock') + (pr[i] != null ? ' done' : '') + (ok && pr[i] == null ? ' next' : '');
      b.style.animationDelay = (wi * 90 + k * 40 + 80) + 'ms';
      b.innerHTML = ok
        ? `<b>${i + 1}</b><small>${esc(HOLES[i].name)}</small><span class="st">${'<i class="on">★</i>'.repeat(st)}${'<i>★</i>'.repeat(3 - st)}</span>`
        : `<b>🔒</b><small>${esc(HOLES[i].name)}</small><span class="st"></span>`;
      b.onclick = () => { if (ok) startLevel(i); else { toast('Termine le niveau ' + i + ' pour débloquer celui-ci'); b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); } };
      grid.appendChild(b);
    });
    box.appendChild(sec);
  });
  $('#totalStars').textContent = `★ ${total}/${HOLES.length * 3}`;
}
function openLevels() { audio(); store.set('gep_name', myName()); renderLevels(); show('levels'); }
function showLevelResult() {
  const i = campaign, s = Math.min(G.strokes, MAX_STROKES), par = HOLES[i].par;
  const pr = progress(), best = pr[i], rec = best == null || s < best;
  if (rec) { pr[i] = s; store.set('gep_prog', JSON.stringify(pr)); }
  const st = starsFor(i, s), oldSt = starsFor(i, best);
  if (st > oldSt) onNewStars(st - oldSt);
  else checkAchievements();
  const next = i + 1 < HOLES.length ? i + 1 : null;
  const worldEnd = WORLDS.find(w => w.levels[w.levels.length - 1] === i);
  const d = s - par;
  const label = s === 1 ? 'Trou en un !' : d <= -2 ? 'Eagle !' : d === -1 ? 'Birdie !' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : `+${d}`;
  let html = `<div class="res-stars">${[0, 1, 2].map(k => `<span class="rs ${k < st ? 'on' : ''}" style="animation-delay:${200 + k * 260}ms">★</span>`).join('')}</div>
    <p class="res-label">${label}</p>
    <p class="big-msg">${s} coup${s > 1 ? 's' : ''} · par ${par}${rec && best != null ? ' · <b style="color:var(--accent)">Nouveau record !</b>' : best != null ? ' · record : ' + best : ''}</p>`;
  if (worldEnd && next != null && best == null) html += `<p class="big-msg unlock">🔓 Nouveau monde débloqué : ${esc(WORLDS.find(w => w.levels[0] === next).name)}</p>`;
  if (next == null) html += `<p class="big-msg unlock">🏆 Tu as terminé tous les niveaux !</p>`;
  const btns = [];
  if (next != null) btns.push({ label: 'Niveau suivant', cls: 'primary', fn: () => startLevel(next) });
  btns.push({ label: 'Rejouer', cls: next == null ? 'primary' : '', fn: () => startLevel(i) });
  btns.push({ label: 'Choisir un niveau', cls: 'ghost', fn: leaveToLevels });
  modal(`Niveau ${i + 1} réussi`, html, btns);
  modalKind = 'result';
  for (let k = 0; k < st; k++) setTimeout(() => SFX.star(k), 260 + k * 260);
}
function leaveToLevels() {
  S = null; code = null; isHost = false; solo = false; campaign = null; applied = { phase: null, cur: -1 };
  G.cur = -1; G.hole = null; G.ball = null;
  clearGhostMeshes();
  closeModal(); renderLevels(); show('levels');
}

function sendJoin() { if (!isHost) send('join', { id: myId, name: myName(), sk: P.skin }, 1); }

function onMessage(t, payload) {
  const kind = t.slice(t.lastIndexOf('/') + 1);
  let m = null;
  try { m = payload.length ? JSON.parse(payload.toString()) : null; } catch (e) { return; }
  if (kind === 'state') {
    if (isHost) return;
    if (!m) m = { phase: 'closed' };
    applyState(m);
    return;
  }
  if (!m || !m.id || m.id === myId) return;
  if (kind === 'p') updateGhost(m);
  if (isHost) hostHandle(kind, m);
}

/* ---------------- Logique de l'hôte ---------------- */
function newState() { return { v: 1, phase: 'lobby', cur: 0, set: holesChoice, order: HOLE_SETS[holesChoice], players: {}, host: myId, ts: 0, seq: 0 }; }
function addPlayer(id, name, skin) {
  const used = Object.values(S.players).map(p => p.color);
  const color = COLORS.find(c => !used.includes(c)) || COLORS[Object.keys(S.players).length % COLORS.length];
  const scores = [];
  if (S.phase !== 'lobby') {
    for (let i = 0; i < S.cur; i++) scores[i] = HOLES[S.order[i]].par + 3;
  }
  S.players[id] = { name: String(name || 'Joueur').slice(0, 14), color, skin: SKINS.some(k => k.id === skin) ? skin : 'classique', scores, gone: false, seen: Date.now(), join: Date.now() };
}
function broadcastState() {
  if (!S) return;
  S.ts = Date.now(); S.seq++;
  if (net) send('state', S, 1, true);
  applyState(JSON.parse(JSON.stringify(S)));
}
function hostHandle(kind, m) {
  const p = S.players[m.id];
  if (p) { p.seen = Date.now(); if (p.gone && kind !== 'leave') { p.gone = false; broadcastState(); } }
  if (kind === 'join') {
    if (!p) {
      if (Object.keys(S.players).length >= 8) return;
      addPlayer(m.id, m.name, m.sk);
      if (S.phase !== 'lobby') S.players[m.id].scores[S.cur] = undefined;
      toast(S.players[m.id].name + ' a rejoint la partie');
    } else { if (m.name) p.name = String(m.name).slice(0, 14); if (m.sk && SKINS.some(k => k.id === m.sk)) p.skin = m.sk; }
    broadcastState();
  } else if (kind === 'fin') {
    if (p && S.phase === 'play' && m.c === S.cur && p.scores[S.cur] == null) {
      p.scores[S.cur] = clamp(m.s | 0, 1, MAX_STROKES);
      checkHoleDone();
      broadcastState();
    } else if (p) broadcastState();
  } else if (kind === 'leave') {
    if (p) {
      if (S.phase === 'lobby') delete S.players[m.id]; else p.gone = true;
      checkHoleDone();
      broadcastState();
    }
  }
}
function activePlayers() { return Object.entries(S.players).filter(([, p]) => !p.gone); }
function checkHoleDone() {
  if (S.phase !== 'play') return;
  const act = activePlayers();
  if (act.length && act.every(([, p]) => p.scores[S.cur] != null)) {
    // les absents prennent la pénalité max
    Object.values(S.players).forEach(p => { if (p.scores[S.cur] == null) p.scores[S.cur] = MAX_STROKES; });
    if (campaign != null) { S.phase = 'result'; return; }
    S.phase = 'between';
    S.nextAt = Date.now() + (solo ? 4500 : 9000);
  }
}
function hostStartGame() {
  S.order = S.order || HOLE_SETS[holesChoice];
  Object.values(S.players).forEach(p => { p.scores = []; });
  S.cur = 0; S.phase = 'play'; S.nextAt = 0;
  S.gid = Math.random().toString(36).slice(2, 10);   // identifiant de la partie (pour ne donner les récompenses qu'une fois)
  broadcastState();
}
function hostNext() {
  if (!S || S.phase !== 'between') return;
  if (S.cur + 1 >= S.order.length) { S.phase = 'end'; }
  else { S.cur++; S.phase = 'play'; }
  broadcastState();
}
setInterval(() => {
  if (!isHost || !S) return;
  const now = Date.now();
  let changed = false;
  if (!solo) {
    for (const [id, p] of Object.entries(S.players)) {
      if (id === myId) { p.seen = now; continue; }
      if (!p.gone && now - p.seen > 25000) { p.gone = true; changed = true; toast(p.name + ' a quitté la partie'); }
    }
    if (changed) checkHoleDone();
  }
  if (S.phase === 'between' && S.nextAt && now >= S.nextAt) { hostNext(); return; }
  if (changed || (!solo && now - S.ts > 5000)) broadcastState();
}, 500);

/* ---------------- Application de l'état (tout le monde) ---------------- */
let applied = { phase: null, cur: -1 };   // dernière phase affichée
let hostLostAt = 0;
function applyState(s) {
  if (!s) return;
  if (s.phase === 'closed') {
    if (isHost || !code) return;
    if (s.bye) { leaveToHome(); modal('Partie terminée', "<p class='big-msg'>L'hôte a fermé la partie.</p>", [{ label: 'OK' }]); }
    else if (!hostLostAt) { hostLostAt = Date.now(); netWarn("L'hôte s'est déconnecté… attente de son retour"); }
    return;
  }
  if (!isHost && S && s.seq < S.seq && s.host === S.host && Date.now() - lastStateAt < 15000) return;
  if (hostLostAt) { hostLostAt = 0; netWarn(null); }
  S = s; lastStateAt = Date.now();
  const changed = applied.phase !== s.phase || applied.cur !== s.cur;
  applied = { phase: s.phase, cur: s.cur };
  if (s.phase === 'lobby') {
    renderLobby();
    if (!$('#lobby').classList.contains('active')) { closeModal(); show('lobby'); }
    return;
  }
  if (!$('#game').classList.contains('active')) { closeModal(); show('game'); }
  const me = s.players[myId];
  if (s.phase === 'play') {
    if (changed || G.cur !== s.cur || !G.hole) { closeModalIf('between'); closeModalIf('end'); startHole(s.cur); }
    if (me && me.scores[s.cur] != null && !G.done) { G.done = true; }
    renderChips();
  } else if (s.phase === 'between') {
    if (!G.hole || G.cur !== s.cur) startHole(s.cur);
    renderChips();
    if (changed || (modalKind !== 'between' && modalKind !== 'menu' && modalKind !== 'confirm')) showBetween();
  } else if (s.phase === 'end') {
    if (!G.hole) startHole(s.cur);
    if (changed || (modalKind !== 'end' && modalKind !== 'menu' && modalKind !== 'confirm')) showEnd();
  } else if (s.phase === 'result') {
    const lv = campaign;
    if (changed) setTimeout(() => { if (campaign === lv && S && S.phase === 'result' && modalKind !== 'menu') showLevelResult(); }, 1300);
  }
}
function netWarn(msg) {
  const el = $('#netWarn');
  if (msg) { el.textContent = msg; el.classList.add('show'); } else el.classList.remove('show');
}
function closeModalIf(kind) { if (modalKind === kind) closeModal(); }

/* ---------------- Salon ---------------- */
function renderLobby() {
  $('#lobbyCode').textContent = code;
  const ul = $('#lobbyPlayers'); ul.innerHTML = '';
  Object.entries(S.players).sort((a, b) => a[1].join - b[1].join).forEach(([id, p]) => {
    const li = document.createElement('li');
    li.innerHTML = `<span class="dot" style="background:${p.color}"></span><span></span><span class="tag">${id === S.host ? 'Hôte' : ''}${id === myId ? (id === S.host ? ' · ' : '') + 'Toi' : ''}</span>`;
    li.children[1].textContent = p.name;
    ul.appendChild(li);
  });
  $('#hostOptions').style.display = isHost ? 'flex' : 'none';
  $('#waitHost').style.display = isHost ? 'none' : 'block';
  document.querySelectorAll('#holesSeg button').forEach(b => b.classList.toggle('on', b.dataset.set === (S.set || holesChoice)));
}

/* ---------------- Trou ---------------- */
function startHole(cur) {
  G.cur = cur;
  G.hole = HOLES[S.order[cur]];
  const [sx, sy] = G.hole.start;
  G.ball = { x: sx, y: sy, vx: 0, vy: 0 };
  G.lastPos = [sx, sy]; G.strokes = 0; G.done = false; G.sunk = 0; G.moving = false; G.aim = null; G.finSentAt = 0;
  G.trail.length = 0; G.introAt = performance.now(); G.flagPop = 0; G.portalLock = null; G.shakeMag = 0; G.spin = 0;
  if (particles) particles.list.length = 0; ringPool.forEach(m => m.visible = false);
  floats.forEach(f => f.el.remove()); floats.length = 0;
  for (const k in ghosts) delete ghosts[k];
  const title = campaign != null ? `Niveau ${campaign + 1}` : `Trou ${cur + 1}/${S.order.length}`;
  $('#hudHole').textContent = title;
  $('#hudPar').textContent = `Par ${G.hole.par} · ${G.hole.name}`;
  $('#hudStrokes').textContent = '0';
  $('#game').dataset.theme = G.hole.theme;
  fit(); buildStatic();
  lastBX = null; ballQ.identity();
  if (renderer) cameraIntro();
  banner(campaign != null ? title : `Trou ${cur + 1}`, `${G.hole.name} · Par ${G.hole.par}`, 1900);
  sendPos(true);
}
let bannerT;
function banner(a, b, ms) {
  const el = $('#banner'); el.innerHTML = `<div class="b1">${esc(a)}</div>${b ? `<div class="b2">${esc(b)}</div>` : ''}`;
  el.classList.add('show'); clearTimeout(bannerT); bannerT = setTimeout(() => el.classList.remove('show'), ms);
}
function renderChips() {
  if (!S) return;
  const box = $('#hudChips'); box.innerHTML = '';
  const list = Object.entries(S.players);
  if (list.length < 2) return;
  list.sort((a, b) => a[1].join - b[1].join).forEach(([id, p]) => {
    const d = document.createElement('div');
    const sc = p.scores[S.cur];
    const g = ghosts[id];
    d.className = 'chip' + (sc != null ? ' done' : '') + (p.gone ? ' gone' : '');
    const val = sc != null ? '✓' + sc : (id === myId ? G.strokes : (g && g.c === S.cur ? g.s : 0));
    d.innerHTML = `<i style="background:${p.color}"></i><span></span>`;
    d.children[1].textContent = (id === myId ? 'Moi' : p.name.slice(0, 7)) + ' ' + val;
    box.appendChild(d);
  });
}

function sendPos(force) {
  if (!net || !G.ball) return;
  const now = performance.now();
  if (!force && now - G.lastSend < (G.moving ? 110 : 2000)) return;
  G.lastSend = now;
  send('p', { id: myId, c: G.cur, x: Math.round(G.ball.x), y: Math.round(G.ball.y), s: G.strokes, d: G.done ? 1 : 0, k: G.sunk ? 1 : 0 });
}
function updateGhost(m) {
  let g = ghosts[m.id];
  if (!g) g = ghosts[m.id] = { x: m.x, y: m.y };
  g.tx = m.x; g.ty = m.y; g.c = m.c; g.s = m.s; g.d = m.d; g.k = m.k; g.seen = performance.now();
  if (S && S.players[m.id]) {
    if (isHost) S.players[m.id].seen = Date.now();
  }
  renderChipsThrottled();
}
let chipsT = 0;
function renderChipsThrottled() { const n = performance.now(); if (n - chipsT > 300) { chipsT = n; renderChips(); } }

function finishHole(reason) {
  if (G.done) return;
  G.done = true;
  const s = Math.min(G.strokes, MAX_STROKES);
  const par = G.hole.par;
  let label;
  if (reason === 'max') label = 'Limite de coups';
  else if (s === 1) label = 'TROU EN UN !';
  else {
    const d = s - par;
    label = d <= -3 ? 'Albatros !' : d === -2 ? 'Eagle !' : d === -1 ? 'Birdie !' : d === 0 ? 'Par' : d === 1 ? 'Bogey' : d === 2 ? 'Double bogey' : `+${d}`;
  }
  banner(label, `${s} coup${s > 1 ? 's' : ''}`, 2200);
  if (s === 1 || s < par) { confetti(); SFX.win(); vibrate(120); }
  renderChips();
  sendFin();
  sendPos(true);
  onHoleDone(s, par, reason);   // XP et pièces (progression.js)
}
function sendFin() {
  G.finSentAt = performance.now();
  const msg = { id: myId, c: G.cur, s: Math.min(G.strokes, MAX_STROKES) };
  if (isHost) hostHandle('fin', msg); else send('fin', msg, 1);
}
setInterval(() => {
  // renvoi de sécurité (messages perdus)
  if (!S || isHost) return;
  const me = S.players[myId];
  if (!me) { sendJoin(); return; }
  if (S.phase === 'play' && G.done && me.scores[S.cur] == null && performance.now() - G.finSentAt > 3000) sendFin();
  if (hostLostAt && Date.now() - hostLostAt > 45000) {
    leaveToHome(); modal('Partie terminée', "<p class='big-msg'>L'hôte ne s'est pas reconnecté.</p>", [{ label: 'OK' }]); return;
  }
  if (hostLostAt) return;
  if (code && Date.now() - lastStateAt > 22000) netWarn("Plus de nouvelles de l'hôte…");
  else if (net && net.connected) netWarn(null);
}, 1000);

/* ---------------- Physique (identique au jeu 2D : le terrain reste un plan) ---------------- */
function simTime() { return (performance.now() - G.t0) / 1000; }
function physStep(dt, t) {
  const b = G.ball, h = G.hole;
  if (!b || G.sunk) return;
  let onSlope = false, onBoost = false;
  for (const s of h.slopes) if (inRect(b.x, b.y, s.r)) { b.vx += s.f[0] * dt; b.vy += s.f[1] * dt; onSlope = true; if (s.boost) onBoost = true; }
  let onSand = false, onIce = false;
  for (const r of h.sand) if (inRect(b.x, b.y, r, 2)) onSand = true;
  for (const r of h.ice) if (inRect(b.x, b.y, r)) onIce = true;
  let sp = Math.hypot(b.vx, b.vy);
  if (sp > 0) {
    const k1 = onSand ? 1500 : onIce ? 30 : 230, k2 = onSand ? 2.2 : onIce ? .05 : .32;
    const ns = Math.max(0, sp - k1 * dt - sp * k2 * dt);
    b.vx *= ns / sp; b.vy *= ns / sp; sp = ns;
  }
  b.x += b.vx * dt; b.y += b.vy * dt;

  let hitV = 0;
  const P = h.poly;
  for (let i = 0; i < P.length; i++) {
    const a = P[i], c = P[(i + 1) % P.length];
    const [px, py] = closestOnSeg(b.x, b.y, a[0], a[1], c[0], c[1]);
    hitV = Math.max(hitV, resolve(b, px, py, BALL_R + WALL_HALF, .72));
  }
  for (const r of h.blocks) {
    if (inRect(b.x, b.y, r)) pushOutRect(b, r);
    const [px, py] = rectClosest(b.x, b.y, r);
    hitV = Math.max(hitV, resolve(b, px, py, BALL_R, .72));
  }
  for (const m of h.movers) {
    const st = moverState(m, t);
    if (m.type === 'slide') {
      const r = [st.x, st.y, m.w, m.h];
      if (inRect(b.x, b.y, r)) pushOutRect(b, r);
      const [px, py] = rectClosest(b.x, b.y, r);
      hitV = Math.max(hitV, resolve(b, px, py, BALL_R, .75, st.vx, st.vy));
    } else {
      for (let k = 0; k < 2; k++) {
        const an = st.ang + k * Math.PI / 2, cx = Math.cos(an) * m.len, cy = Math.sin(an) * m.len;
        const [px, py] = closestOnSeg(b.x, b.y, m.cx - cx, m.cy - cy, m.cx + cx, m.cy + cy);
        const wvx = -m.speed * (py - m.cy), wvy = m.speed * (px - m.cx);
        hitV = Math.max(hitV, resolve(b, px, py, BALL_R + 5, .7, wvx, wvy));
      }
      hitV = Math.max(hitV, resolve(b, m.cx, m.cy, BALL_R + 14, .7));
    }
  }
  if (hitV > 0.001) {
    SFX.wall(hitV);
    if (hitV > 180 && t - (G.fxWall || 0) > .07) {
      G.fxWall = t;
      burst(b.x, b.y, 4 + Math.min(8, hitV / 120), THEME().dust, 60 + hitV * .12, .45, 300, 2.2);
      ring(b.x, b.y, '#ffffff', 22, .3, 2.5);
      if (hitV > 700) shake(3);
    }
  }
  for (const bp of h.bumpers) {
    const v = resolve(b, bp[0], bp[1], BALL_R + bp[2], 1.0);
    if (v > 0.001) {
      const s2 = Math.hypot(b.vx, b.vy);
      const boost = Math.min(s2 * 1.18 + 60, MAX_SPEED);
      if (s2 > 1) { b.vx *= boost / s2; b.vy *= boost / s2; }
      SFX.bump(); bp.flash = 1; stat('bumpers');
      ring(bp[0], bp[1], '#ffe36b', bp[2] + 26, .35, 4);
      burst(b.x, b.y, 10, '#ffd23f', 180, .5, 500, 2.8);
      shake(4); vibrate(20);
    }
  }
  if (!pointInPoly(b.x, b.y, P)) { b.x = G.lastPos[0]; b.y = G.lastPos[1]; b.vx = b.vy = 0; }

  if (G.portalLock) {
    if (Math.hypot(b.x - G.portalLock[0], b.y - G.portalLock[1]) > 34) G.portalLock = null;
  } else for (const p of h.portals) {
    if (Math.hypot(b.x - p.a[0], b.y - p.a[1]) < 17) {
      burst(p.a[0], p.a[1], 18, '#c99bff', 160, .6, -200, 3);
      ring(p.a[0], p.a[1], '#c99bff', 46, .45, 4);
      b.x = p.b[0]; b.y = p.b[1]; G.portalLock = p.b;
      ring(p.b[0], p.b[1], '#7fe3ff', 50, .5, 5);
      burst(p.b[0], p.b[1], 18, '#7fe3ff', 170, .6, -200, 3);
      SFX.portal(); vibrate(25); G.teleported = true; stat('portals');
      break;
    }
  }
  for (const w of h.water) {
    if (inRect(b.x, b.y, w, 4)) {
      splash(b.x, b.y); SFX.splash(); vibrate(60); shake(5); stat('splashes');
      floatText(b.x, b.y, '+1 Plouf !', '#bfe6ff');
      b.x = G.lastPos[0]; b.y = G.lastPos[1]; b.vx = b.vy = 0;
      G.portalLock = null; G.teleported = true;
      ring(b.x, b.y, '#ffffff', 30, .5, 3);
      G.strokes++;
      $('#hudStrokes').textContent = G.strokes;
      bumpHud();
      return;
    }
  }
  if (onSand && sp > 110 && t - (G.fxSand || 0) > .035) { G.fxSand = t; burst(b.x, b.y, 2, '#e3c98a', 70, .5, 500, 2.6); }
  if (onSand && !G.wasSand && sp > 80) burst(b.x, b.y, 14, '#e3c98a', 140, .6, 600, 3);
  G.wasSand = onSand;
  if (onIce && sp > 140 && t - (G.fxIce || 0) > .05) { G.fxIce = t; burst(b.x, b.y, 1, '#ffffff', 30, .7, -30, 2.2); }
  if (onBoost && t - (G.fxBoost || 0) > .04) { G.fxBoost = t; burst(b.x, b.y, 3, '#ffb627', 90, .4, -100, 2.4); }
  const dx = h.cup[0] - b.x, dy = h.cup[1] - b.y, d = Math.hypot(dx, dy);
  sp = Math.hypot(b.vx, b.vy);
  if (d < CUP_R) {
    if (sp < 560 || d < CUP_R * 0.45) {
      G.sunk = performance.now(); G.sinkFrom = [b.x, b.y]; G.sinkFx = false; b.vx = b.vy = 0;
      SFX.cup(); vibrate(40);
      return;
    }
    b.vx += dx / d * 2600 * dt; b.vy += dy / d * 2600 * dt;
    b.vx *= .985; b.vy *= .985;
  }
  if (!onSlope && sp < (onIce ? 3 : 5)) { b.vx = b.vy = 0; }
}

function update(dt) {
  if (!G.ball || !G.hole) return;
  const t = simTime();
  const N = Math.max(1, Math.ceil(dt * 240));
  const h = dt / N;
  for (let i = 0; i < N; i++) physStep(h, t - dt + h * (i + 1));
  const b = G.ball;
  const sp = Math.hypot(b.vx, b.vy);
  if (G.moving && !G.sunk && sp > 60) {
    const px = G.trailX ?? b.x, py = G.trailY ?? b.y, dd = Math.hypot(b.x - px, b.y - py), n = Math.min(12, Math.floor(dd / 7));
    for (let i = 1; i <= n; i++) emitTrail(px + (b.x - px) * i / n, py + (b.y - py) * i / n, t);
    if (n) { G.trailX = b.x; G.trailY = b.y; }
  } else { G.trailX = b.x; G.trailY = b.y; }
  if (G.sunk) {
    if (!G.sinkFx && performance.now() - G.sunk > 450) {
      G.sinkFx = true; G.flagPop = performance.now();
      const [cx, cy] = G.hole.cup;
      ring(cx, cy, '#ffd23f', 60, .6, 5); ring(cx, cy, '#ffffff', 36, .45, 3);
      burst(cx, cy, 18, '#ffd23f', 200, .9, 700, 3.5, 40);
    }
    if (!G.done && performance.now() - G.sunk > 520) finishHole('cup');
    G.moving = false;
  } else if (G.moving) {
    G.moveT += dt;
    if (sp < 8) G.still += dt; else G.still = 0;
    if (G.still > 0.35 || G.moveT > 25) {
      b.vx = b.vy = 0; G.moving = false; G.still = 0;
      G.lastPos = [b.x, b.y];
      if (!G.done && G.strokes >= MAX_STROKES) finishHole('max');
      onBallStopped();
      sendPos(true);
    }
  } else if (sp > 30) { G.moving = true; G.moveT = 0; }
  if (!G.sunk && !G.done && G.strokes >= MAX_STROKES && !G.moving) finishHole('max');
  sendPos(false);
  const k = Math.min(1, dt * 12);
  for (const id in ghosts) { const g = ghosts[id]; g.x += (g.tx - g.x) * k; g.y += (g.ty - g.y) * k; }
  for (const bp of G.hole.bumpers) if (bp.flash) bp.flash = Math.max(0, bp.flash - dt * 4);
  G.shakeMag = Math.max(0, (G.shakeMag || 0) - dt * 30);
}

let hintDone = !!store.get('gep_hint3', null);
function shoot(dx, dy, power) {
  if (!hintDone) { hintDone = true; store.set('gep_hint3', '1'); }
  stat('shots');
  const b = G.ball;
  const spd = 70 + Math.pow(power, 1.15) * (MAX_SPEED - 70);
  const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
  b.vx = ux * spd; b.vy = uy * spd;
  G.lastPos = [b.x, b.y];
  G.strokes++; G.moving = true; G.moveT = 0; G.still = 0;
  $('#hudStrokes').textContent = G.strokes;
  bumpHud();
  SFX.hit(power); vibrate(15 + power * 25);
  ring(b.x, b.y, '#ffffff', 26 + power * 26, .35, 3);
  for (let i = 0; i < 8 + power * 12; i++) {
    const a = Math.atan2(-uy, -ux) + (Math.random() - .5) * 1.4, s = 60 + Math.random() * 160 * (0.5 + power);
    emit(b.x, b.y, 2, Math.cos(a) * s, Math.sin(a) * s, 80 + Math.random() * 160, 700, .4 + Math.random() * .3, THEME().grass, 2.4, 1);
  }
  if (power > .85) shake(3);
  renderChips();
  sendPos(true);
}
function bumpHud() {
  const el = $('#hudStrokes'); el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}

/* ---------------- Tableaux de scores ---------------- */
function totals() {
  return Object.entries(S.players).map(([id, p]) => {
    let tot = 0, par = 0;
    S.order.forEach((hi, i) => { if (p.scores[i] != null) { tot += p.scores[i]; par += HOLES[hi].par; } });
    return { id, p, tot, diff: tot - par };
  }).sort((a, b) => a.tot - b.tot || a.p.join - b.p.join);
}
function scoreTable(upto) {
  const rows = totals();
  let h = '<div class="wrap-x"><table class="score-table"><tr><th></th>';
  for (let i = 0; i <= upto; i++) h += `<th>${i + 1}</th>`;
  h += '<th>Tot.</th></tr><tr><td class="n" style="color:var(--muted)">Par</td>';
  for (let i = 0; i <= upto; i++) h += `<td style="color:var(--muted)">${HOLES[S.order[i]].par}</td>`;
  h += '<td></td></tr>';
  rows.forEach(({ id, p, tot, diff }) => {
    h += `<tr><td class="n"><i style="background:${p.color}"></i>${esc(id === myId ? p.name + ' (toi)' : p.name)}</td>`;
    for (let i = 0; i <= upto; i++) {
      const s = p.scores[i], par = HOLES[S.order[i]].par;
      h += `<td class="${s == null ? '' : s < par ? 's-under' : s === par ? 's-par' : 's-over'}">${s == null ? '–' : s}</td>`;
    }
    h += `<td class="tot">${tot}<br><small style="font-size:11px;color:var(--muted)">${diff > 0 ? '+' + diff : diff === 0 ? 'par' : diff}</small></td></tr>`;
  });
  return h + '</table></div>';
}
let betweenTimer = null;
function showBetween() {
  const body = scoreTable(S.cur) + `<div class="countdown" id="cdown"></div>`;
  const last = S.cur + 1 >= S.order.length;
  const btns = isHost ? [{ label: last ? 'Voir le classement' : 'Trou suivant', cls: 'primary', fn: hostNext }] : [];
  btns.push({ label: 'Menu', cls: 'ghost', keep: true, fn: openMenu });
  modal(`Trou ${S.cur + 1} terminé`, body, btns);
  modalKind = 'between';
  const until = Date.now() + Math.max(0, (S.nextAt || 0) - (S.ts || Date.now()));
  clearInterval(betweenTimer);
  const tick = () => {
    const el = $('#cdown'); if (!el || modalKind !== 'between') { clearInterval(betweenTimer); return; }
    const s = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    el.textContent = last ? `Classement final dans ${s} s` : `Trou suivant dans ${s} s`;
  };
  tick(); betweenTimer = setInterval(tick, 300);
}
function showEnd() {
  closeModal();
  const rows = totals();
  const pod = [rows[1], rows[0], rows[2]].map((r, i) => r ? `<div class="${['p2', 'p1', 'p3'][i]}"><span class="ball" style="background:${r.p.color}"></span><span>${esc(r.p.name)}</span><div class="ped">${['2', '1', '3'][i]}</div></div>` : '').join('');
  const winner = rows[0];
  const body = (rows.length > 1 ? `<div class="podium">${pod}</div>` : '') +
    `<p class="big-msg">${rows.length > 1 ? (winner.id === myId ? '🏆 Tu remportes la partie !' : '🏆 ' + esc(winner.p.name) + ' remporte la partie') : 'Score final : ' + winner.tot + ' coups (' + (winner.diff > 0 ? '+' + winner.diff : winner.diff === 0 ? 'par' : winner.diff) + ')'}</p>` +
    scoreTable(S.order.length - 1);
  const rank = rows.findIndex(r => r.id === myId) + 1;
  const gain = onGameEnd(S.gid, rank, rows.length);
  const body2 = body + (gain ? `<p class="gain">+${gain.xp} XP · +${gain.coins} 🪙</p>` : '');
  const btns = [];
  if (isHost) btns.push({ label: 'Rejouer', cls: 'primary', fn: hostRestart });
  else btns.push({ label: 'Attendre une revanche', cls: '', fn: () => toast("L'hôte peut relancer une partie") , keep: true });
  btns.push({ label: 'Retour au menu', cls: 'ghost', fn: leaveToHome });
  modal('Fin de la partie', body2, btns);
  modalKind = 'end';
  if (winner && winner.id === myId && rows.length > 1) { SFX.win(); }
}
function hostRestart() {
  if (campaign != null) { startLevel(campaign); return; }
  Object.values(S.players).forEach(p => { p.scores = []; });
  for (const [id, p] of Object.entries(S.players)) if (p.gone) delete S.players[id];
  S.phase = 'lobby'; S.cur = 0; G.cur = -1;
  broadcastState();
}

/* ---------------- Menu / navigation ---------------- */
function openMenu() {
  const btns = [];
  if (campaign != null) {
    modal(`Niveau ${campaign + 1} · Pause`, `<p class="big-msg">${esc(G.hole ? G.hole.name : '')} · par ${G.hole ? G.hole.par : ''}</p>`, [
      { label: 'Recommencer le niveau', fn: () => startLevel(campaign) },
      { label: 'Choisir un niveau', cls: 'ghost', fn: leaveToLevels },
      { label: '⚙️ Graphismes', cls: 'ghost', fn: () => openSettings(reopenPhaseModal) },
      { label: 'Reprendre', cls: 'primary', fn: reopenPhaseModal }]);
    modalKind = 'menu';
    return;
  }
  if (S && S.phase !== 'lobby') btns.push({ label: 'Classement', fn: () => { modal('Classement', scoreTable(Math.max(0, S.phase === 'play' ? S.cur - 1 : S.cur)), [{ label: 'Fermer', fn: reopenPhaseModal }]); modalKind = 'menu'; } });
  if (!solo && code) btns.push({ label: 'Code de la partie : ' + code, cls: 'ghost', fn: () => { shareCode(); reopenPhaseModal(); } });
  btns.push({ label: '⚙️ Graphismes', cls: 'ghost', fn: () => openSettings(reopenPhaseModal) });
  btns.push({ label: isHost && !solo ? 'Fermer la partie' : 'Quitter la partie', cls: '', fn: () => confirmQuit() });
  btns.push({ label: 'Reprendre', cls: 'primary', fn: reopenPhaseModal });
  modal('Pause', isHost && !solo ? '<p class="big-msg">Tu es l’hôte : si tu quittes, la partie s’arrête pour tout le monde.</p>' : '', btns);
  modalKind = 'menu';
}
function reopenPhaseModal() {
  if (!S) return;
  if (S.phase === 'between') showBetween();
  else if (S.phase === 'end') showEnd();
  else if (S.phase === 'result') showLevelResult();
}
function confirmQuit() {
  modal('Quitter ?', '<p class="big-msg">Tu vas quitter la partie en cours.</p>', [
    { label: 'Oui, quitter', cls: 'primary', fn: leaveToHome },
    { label: 'Annuler', cls: 'ghost', fn: reopenPhaseModal }
  ]);
  modalKind = 'confirm';
}
function leaveToHome() {
  if (net && code) {
    if (isHost) { try { net.publish(topic('state'), JSON.stringify({ phase: 'closed', bye: 1 }), { qos: 1 }); net.publish(topic('state'), '', { qos: 1, retain: true }); } catch (e) {} }
    else send('leave', { id: myId }, 1);
  }
  const n = net; net = null;
  setTimeout(() => { if (n) try { n.end(); } catch (e) {} }, 400);
  $('#netWarn').classList.remove('show');
  S = null; code = null; isHost = false; solo = false; campaign = null; hostLostAt = 0; applied = { phase: null, cur: -1 };
  G.cur = -1; G.hole = null; G.ball = null;
  for (const k in ghosts) delete ghosts[k];
  clearGhostMeshes();
  closeModal();
  show('home');
}
window.handleBack = function () {
  if ($('#modal').classList.contains('show')) {
    if (modalKind === 'result') { leaveToLevels(); return true; }
    if (modalKind === 'between' || modalKind === 'end') { openMenu(); return true; }
    if (modalKind === 'menu' || modalKind === 'confirm') { closeModal(); reopenPhaseModal(); return true; }
    return true;
  }
  if ($('#game').classList.contains('active')) { openMenu(); return true; }
  if ($('#lobby').classList.contains('active')) { confirmQuit(); return true; }
  if ($('#levels').classList.contains('active')) { show('home'); return true; }
  if ($('#shop').classList.contains('active')) { renderProfileBar(); show('home'); return true; }
  return false;
};
function shareCode() {
  const txt = `Viens jouer au golf avec moi ! Ouvre « Golf entre potes » et entre le code : ${code}`;
  try { if (window.Android && Android.share) { Android.share(txt); return; } } catch (e) {}
  if (navigator.share) { navigator.share({ title: 'Golf entre potes', text: txt, url: location.protocol.startsWith('http') ? location.href.split('#')[0] : undefined }).catch(() => {}); return; }
  copyCode();
}
function copyCode() {
  try { if (window.Android && Android.copy) { Android.copy(code); toast('Code copié'); return; } } catch (e) {}
  try { navigator.clipboard.writeText(code).then(() => toast('Code copié')); } catch (e) { toast('Code : ' + code); }
}

/* ---------------- Boutons ---------------- */
$('#nameInput').value = store.get('gep_name', '');
$('#btnCreate').onclick = createGame;
$('#btnJoin').onclick = joinGame;
$('#btnSolo').onclick = openLevels;
$('#btnLevelsBack').onclick = () => show('home');
$('#codeInput').addEventListener('keydown', e => { if (e.key === 'Enter') joinGame(); });
$('#codeInput').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ''); });
$('#btnShare').onclick = shareCode;
$('#btnCopy').onclick = copyCode;
$('#btnLeaveLobby').onclick = confirmQuit;
$('#btnMenu').onclick = openMenu;
$('#btnStart').onclick = () => {
  if (!isHost) return;
  S.order = HOLE_SETS[holesChoice]; S.set = holesChoice;
  if (Object.keys(S.players).length < 2) {
    modal('Seul pour l’instant', '<p class="big-msg">Personne n’a encore rejoint. Lancer quand même ?</p>', [
      { label: 'Lancer', cls: 'primary', fn: hostStartGame }, { label: 'Attendre', cls: 'ghost' }]);
    return;
  }
  hostStartGame();
};
document.querySelectorAll('#holesSeg button').forEach(b => b.onclick = () => {
  if (!isHost) return;
  holesChoice = b.dataset.set; S.set = holesChoice; S.order = HOLE_SETS[holesChoice];
  broadcastState();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && isHost && S) broadcastState(); });
