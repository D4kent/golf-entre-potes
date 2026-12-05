'use strict';
/* =========================================================
   Progression du joueur : XP, niveaux, pièces, collection,
   succès et récompense du jour. Tout est sauvegardé dans
   le localStorage (la mémoire du navigateur / de l'appli).
   ========================================================= */

/* ---- Catalogue : balles (skins) et traînées ---- */
const SKINS = [
  { id: 'classique', name: 'Classique', price: 0, lvl: 1 },
  { id: 'damier', name: 'Damier', price: 80, lvl: 2 },
  { id: 'pasteque', name: 'Pastèque', price: 120, lvl: 3 },
  { id: 'foot', name: 'Ballon de foot', price: 150, lvl: 4 },
  { id: 'bonbon', name: 'Bonbon', price: 180, lvl: 5 },
  { id: 'planete', name: 'Planète', price: 250, lvl: 7 },
  { id: 'lune', name: 'Lune', price: 300, lvl: 8 },
  { id: 'disco', name: 'Boule disco', price: 400, lvl: 10 },
  { id: 'lave', name: 'Lave', price: 500, lvl: 12 },
  { id: 'or', name: 'Or massif', price: 800, lvl: 15 },
  { id: 'arcenciel', name: 'Arc-en-ciel', price: 0, lvl: 20, gift: true }
];
const TRAILS = [
  { id: 'classique', name: 'Ma couleur', price: 0, lvl: 1 },
  { id: 'etoiles', name: 'Étoiles', price: 100, lvl: 3 },
  { id: 'bulles', name: 'Bulles', price: 150, lvl: 5 },
  { id: 'neige', name: 'Flocons', price: 200, lvl: 6 },
  { id: 'flammes', name: 'Flammes', price: 250, lvl: 8 },
  { id: 'arcenciel', name: 'Arc-en-ciel', price: 400, lvl: 12 }
];
// réglages du « matériau » 3D de chaque balle (métal, rugosité, lumière propre)
const SKIN_MAT = {
  or: { metal: .95, rough: .22 }, disco: { metal: .9, rough: .15 }, lave: { emissive: true, rough: .6 },
  lune: { rough: .9 }, planete: { rough: .5 }
};

/* ---- Succès ---- */
const ACHIEVEMENTS = [
  { id: 'premier', name: 'Premier trou', desc: 'Termine ton premier trou', coins: 20, test: s => s.holes >= 1 },
  { id: 'hio', name: 'Trou en un !', desc: 'Réussis un trou en un', coins: 100, test: s => s.hio >= 1 },
  { id: 'birdie5', name: 'Oiseau rare', desc: 'Fais 5 birdies (ou mieux)', coins: 60, test: s => s.birdies >= 5 },
  { id: 'trous50', name: 'Habitué du green', desc: 'Termine 50 trous', coins: 80, test: s => s.holes >= 50 },
  { id: 'plouf', name: 'Plouf plouf', desc: 'Tombe 10 fois à l’eau', coins: 30, test: s => s.splashes >= 10 },
  { id: 'flipper', name: 'Roi du flipper', desc: 'Touche 50 bumpers', coins: 40, test: s => s.bumpers >= 50 },
  { id: 'portail', name: 'Téléportation', desc: 'Passe dans un portail', coins: 20, test: s => s.portals >= 1 },
  { id: 'prairie', name: 'Maître de la Prairie', desc: '18 étoiles dans la Prairie', coins: 100, test: () => worldStars(0) >= 18 },
  { id: 'plage', name: 'Maître de la Plage', desc: '18 étoiles sur la Plage', coins: 150, test: () => worldStars(1) >= 18 },
  { id: 'glacier', name: 'Maître du Glacier', desc: '18 étoiles sur le Glacier', coins: 200, test: () => worldStars(2) >= 18 },
  { id: 'tous', name: 'Tour complet', desc: 'Termine les 18 niveaux', coins: 150, test: () => Object.keys(progress()).length >= 18 },
  { id: 'enligne', name: 'Entre potes', desc: 'Termine une partie en ligne', coins: 50, test: s => s.games >= 1 },
  { id: 'victoire', name: 'Champion', desc: 'Gagne une partie en ligne', coins: 100, test: s => s.wins >= 1 },
  { id: 'niv10', name: 'Pro du putt', desc: 'Atteins le niveau 10', coins: 200, test: () => P.lvl >= 10 },
  { id: 'collection', name: 'Collectionneur', desc: 'Possède 5 balles', coins: 100, test: () => P.skins.length >= 5 }
];
function worldStars(w) { const pr = progress(); return WORLDS[w].levels.reduce((a, i) => a + starsFor(i, pr[i]), 0); }

/* ---- Profil sauvegardé ---- */
const P = loadProfile();
function loadProfile() {
  let p = null;
  try { p = JSON.parse(store.get('gep_profil', 'null')); } catch (e) {}
  p = Object.assign({ xp: 0, lvl: 1, coins: 50, skins: ['classique'], trails: ['classique'], skin: 'classique', trail: 'classique', stats: {}, ach: {}, daily: { last: '', streak: 0 }, games: {} }, p || {});
  return p;
}
function saveProfile() { store.set('gep_profil', JSON.stringify(P)); renderProfileBar(); }
function xpNeeded(lvl) { return 80 + lvl * 40; }    // XP pour passer du niveau lvl au suivant

/* ---- Gains ---- */
const rewardQueue = [];
function addXP(n) {
  P.xp += n;
  while (P.xp >= xpNeeded(P.lvl) && P.lvl < 50) {
    P.xp -= xpNeeded(P.lvl); P.lvl++;
    const gift = 30 + P.lvl * 10; P.coins += gift;
    const unlocked = [...SKINS, ...TRAILS].filter(it => it.lvl === P.lvl).map(it => it.name);
    if (P.lvl === 20 && !P.skins.includes('arcenciel')) P.skins.push('arcenciel');
    queueReward({ kind: 'lvl', title: `Niveau ${P.lvl} !`, text: `+${gift} 🪙` + (unlocked.length ? `<br>Débloqué : ${unlocked.map(esc).join(', ')}` : '') });
  }
  saveProfile();
}
function addCoins(n) { P.coins += n; saveProfile(); }
function stat(key, inc = 1) { P.stats[key] = (P.stats[key] || 0) + inc; checkAchievements(); }
function checkAchievements() {
  for (const a of ACHIEVEMENTS) {
    if (P.ach[a.id]) continue;
    let ok = false; try { ok = a.test(P.stats); } catch (e) {}
    if (ok) {
      P.ach[a.id] = Date.now(); P.coins += a.coins;
      queueReward({ kind: 'ach', title: '🏅 ' + a.name, text: `${esc(a.desc)}<br>+${a.coins} 🪙` });
    }
  }
  saveProfile();
}

// fin d'un trou (solo ou en ligne)
function onHoleDone(strokes, par, reason) {
  const d = strokes - par;
  let xp = 10, coins = 3;
  if (reason !== 'max') {
    if (strokes === 1) { xp += 80; coins += 40; stat('hio'); }
    if (d <= -1) { xp += 15 * (-d) + 15; coins += 10 * (-d); stat('birdies'); }
    else if (d === 0) { xp += 15; coins += 5; }
    else if (d === 1) xp += 5;
  }
  stat('holes');
  addXP(xp); addCoins(coins);
  if (G.hole) floatText(G.hole.cup[0], G.hole.cup[1], `+${xp} XP  +${coins} 🪙`, '#ffd23f');
}
// nouvelles étoiles gagnées en mode solo
function onNewStars(n) { if (n > 0) { addXP(n * 10); addCoins(n * 5); checkAchievements(); } }
// fin d'une partie en ligne (une seule fois par partie)
function onGameEnd(gid, rank, nPlayers) {
  if (!gid || P.games[gid]) return null;
  P.games[gid] = 1;
  const keys = Object.keys(P.games); if (keys.length > 40) delete P.games[keys[0]];
  const win = nPlayers > 1 && rank === 1;
  const xp = 40 + (win ? 60 : 0) + Math.max(0, nPlayers - rank) * 10, coins = 20 + (win ? 40 : 0);
  stat('games'); if (win) stat('wins');
  addXP(xp); addCoins(coins);
  return { xp, coins, win };
}

/* ---- Récompense du jour ---- */
function dailyReward() {
  const today = new Date().toISOString().slice(0, 10);
  if (P.daily.last === today) return;
  const y = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  P.daily.streak = P.daily.last === y ? Math.min(7, P.daily.streak + 1) : 1;
  P.daily.last = today;
  const gift = 15 + P.daily.streak * 10;
  P.coins += gift; saveProfile();
  const days = Array.from({ length: 7 }, (_, i) => `<span class="day ${i < P.daily.streak ? 'on' : ''}">${i + 1}</span>`).join('');
  setTimeout(() => modal('Récompense du jour', `<div class="daily">${days}</div><p class="big-msg">Jour ${P.daily.streak} d’affilée : <b style="color:var(--accent)">+${gift} 🪙</b><br><small>Reviens demain pour gagner plus !</small></p>`, [{ label: 'Merci !', cls: 'primary' }]), 700);
}

/* ---- Fenêtre de récompense (niveau, succès) ---- */
let rewardBusy = false;
function queueReward(r) { rewardQueue.push(r); if (!rewardBusy) nextReward(); }
function nextReward() {
  const r = rewardQueue.shift();
  const el = $('#reward');
  if (!r) { rewardBusy = false; el.classList.remove('show'); return; }
  rewardBusy = true;
  el.className = 'reward rw-' + r.kind;
  el.innerHTML = `<div class="rw-title">${r.title}</div><div class="rw-text">${r.text}</div>`;
  void el.offsetWidth; el.classList.add('show');
  if (r.kind === 'lvl') { SFX.win(); vibrate(80); } else SFX.star(2);
  setTimeout(() => { el.classList.remove('show'); setTimeout(nextReward, 350); }, 3000);
}

/* ---- Dessin des balles (servi au menu ET à la 3D) ---- */
const _skinCache = {};
function skinCanvas(id, color) {
  const key = id + color;
  if (_skinCache[key]) return _skinCache[key];
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const x = c.getContext('2d'), w = 256, h = 128;
  const R = rng(id.length * 97 + 13);
  const dimples = (a = .1) => { x.fillStyle = `rgba(0,0,0,${a})`; for (let y = 8; y < h; y += 12) for (let i = (y / 12 % 2) * 6; i < w; i += 12) { x.beginPath(); x.arc(i, y, 2.6, 0, 7); x.fill(); } };
  switch (id) {
    case 'damier':
      for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) { x.fillStyle = (i + j) % 2 ? '#ffffff' : color; x.fillRect(i * 16, j * 16, 16, 16); }
      break;
    case 'pasteque':
      x.fillStyle = '#2f8f3a'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#1b5e24'; x.lineWidth = 9;
      for (let i = 0; i < w; i += 24) { x.beginPath(); for (let y = 0; y <= h; y += 8) x.lineTo(i + Math.sin(y / 9 + i) * 4, y); x.stroke(); }
      x.strokeStyle = '#a5e06a'; x.lineWidth = 2;
      for (let i = 12; i < w; i += 24) { x.beginPath(); for (let y = 0; y <= h; y += 8) x.lineTo(i + Math.sin(y / 7 + i) * 3, y); x.stroke(); }
      break;
    case 'foot':
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#151515';
      for (const [px, py] of [[32, 30], [96, 64], [160, 30], [224, 64], [32, 98], [160, 98], [96, 10], [224, 10], [96, 118], [224, 118]]) {
        x.beginPath(); for (let k = 0; k < 5; k++) { const a = k * 1.2566 - 1.57; x.lineTo(px + Math.cos(a) * 13, py + Math.sin(a) * 11); } x.fill();
      }
      break;
    case 'bonbon':
      x.fillStyle = '#ff7ab8'; x.fillRect(0, 0, w, h);
      x.fillStyle = '#ffffff';
      for (let i = -h; i < w + h; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + 14, 0); x.lineTo(i + 14 + h, h); x.lineTo(i + h, h); x.fill(); }
      break;
    case 'planete':
      x.fillStyle = '#1f6fd1'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { x.fillStyle = i % 3 ? '#3fa34d' : '#b9934f'; const cx = R() * w, cy = 20 + R() * 88; for (let k = 0; k < 6; k++) { x.beginPath(); x.arc(cx + (R() - .5) * 30, cy + (R() - .5) * 18, 6 + R() * 10, 0, 7); x.fill(); } }
      x.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 10; i++) { x.fillRect(R() * w, R() * h, 20 + R() * 40, 3); }
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, 8); x.fillRect(0, h - 8, w, 8);
      break;
    case 'lune':
      x.fillStyle = '#b8bcc4'; x.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { const cx = R() * w, cy = R() * h, r = 2 + R() * 9; x.fillStyle = 'rgba(80,85,95,.45)'; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.arc(cx - r * .25, cy - r * .25, r * .6, 0, 7); x.fill(); }
      break;
    case 'disco':
      for (let i = 0; i < 32; i++) for (let j = 0; j < 16; j++) { const v = 150 + R() * 105 | 0; x.fillStyle = `rgb(${v},${v},${v + 10})`; x.fillRect(i * 8, j * 8, 7, 7); }
      x.fillStyle = 'rgba(255,0,200,.25)'; x.fillRect(0, 0, 64, h); x.fillStyle = 'rgba(0,200,255,.25)'; x.fillRect(128, 0, 64, h);
      break;
    case 'lave':
      x.fillStyle = '#2a0d08'; x.fillRect(0, 0, w, h);
      x.strokeStyle = '#ff7a1a'; x.lineWidth = 3; x.shadowColor = '#ffb000'; x.shadowBlur = 8;
      for (let i = 0; i < 18; i++) { let px = R() * w, py = R() * h; x.beginPath(); x.moveTo(px, py); for (let k = 0; k < 5; k++) { px += (R() - .5) * 40; py += (R() - .5) * 30; x.lineTo(px, py); } x.stroke(); }
      x.shadowBlur = 0;
      break;
    case 'or': {
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#fff1a8'); g.addColorStop(.5, '#e0a823'); g.addColorStop(1, '#a86d08');
      x.fillStyle = g; x.fillRect(0, 0, w, h); dimples(.12);
      break;
    }
    case 'arcenciel':
      for (let i = 0; i < 8; i++) { x.fillStyle = `hsl(${i * 45},90%,60%)`; x.fillRect(0, i * 16, w, 16); }
      dimples(.08);
      break;
    default:
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
      x.fillStyle = color; x.fillRect(0, h / 2 - 9, w, 18);
      dimples(.10);
  }
  _skinCache[key] = c;
  return c;
}
function skinPreview(id, color) {
  return `<span class="ball-prev" style="background-image:url(${skinCanvas(id, color).toDataURL()})"></span>`;
}
const TRAIL_CSS = {
  classique: c => `linear-gradient(90deg,transparent,${c})`, etoiles: () => 'linear-gradient(90deg,transparent,#ffe27a,#fff)',
  bulles: () => 'linear-gradient(90deg,transparent,#bff0ff,#7fd6ff)', neige: () => 'linear-gradient(90deg,transparent,#ffffff,#dff3ff)',
  flammes: () => 'linear-gradient(90deg,transparent,#ff3b00,#ffb000)', arcenciel: () => 'linear-gradient(90deg,#f33,#fb0,#3d3,#39f,#a3f)'
};

/* ---- Barre de profil (accueil) ---- */
function renderProfileBar() {
  const el = $('#profileBar'); if (!el) return;
  const need = xpNeeded(P.lvl);
  el.innerHTML = `${skinPreview(P.skin, myColorPref())}
    <div class="pb-mid"><div class="pb-lvl">Niveau ${P.lvl}</div><div class="xpbar"><i style="width:${Math.min(100, P.xp / need * 100)}%"></i></div><div class="pb-xp">${P.xp} / ${need} XP</div></div>
    <div class="pb-coins">🪙 ${P.coins}</div>`;
}
function myColorPref() { return (S && S.players && S.players[myId] && S.players[myId].color) || '#ff5a5f'; }

/* ---- Écran Collection ---- */
let shopTab = 'balles';
function openShop(tab) { if (tab) shopTab = tab; renderShop(); show('shop'); }
function renderShop() {
  document.querySelectorAll('#shopTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === shopTab));
  $('#shopCoins').textContent = '🪙 ' + P.coins;
  const box = $('#shopBody'); box.innerHTML = '';
  if (shopTab === 'balles' || shopTab === 'trainees') {
    const list = shopTab === 'balles' ? SKINS : TRAILS, owned = shopTab === 'balles' ? P.skins : P.trails, cur = shopTab === 'balles' ? P.skin : P.trail;
    const grid = document.createElement('div'); grid.className = 'shop-grid';
    list.forEach((it, i) => {
      const has = owned.includes(it.id), locked = P.lvl < it.lvl;
      const card = document.createElement('button');
      card.className = 'shop-item' + (cur === it.id ? ' equipped' : '') + (locked ? ' locked' : '');
      card.style.animationDelay = i * 35 + 'ms';
      const prev = shopTab === 'balles' ? skinPreview(it.id, myColorPref()) : `<span class="trail-prev" style="background:${TRAIL_CSS[it.id](myColorPref())}"></span>`;
      const state = cur === it.id ? 'Équipée' : has ? 'Équiper' : locked ? `🔒 Niv. ${it.lvl}` : it.gift ? 'Cadeau' : `🪙 ${it.price}`;
      card.innerHTML = `${prev}<b>${esc(it.name)}</b><span class="st">${state}</span>`;
      card.onclick = () => {
        if (has) { if (shopTab === 'balles') P.skin = it.id; else P.trail = it.id; saveProfile(); SFX.star(0); renderShop(); return; }
        if (locked) { toast(`Débloqué au niveau ${it.lvl}`); return; }
        if (it.gift) { toast('Offert au niveau ' + it.lvl); return; }
        if (P.coins < it.price) { toast(`Il te manque ${it.price - P.coins} 🪙`); card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); return; }
        modal('Acheter ?', `<div class="center">${prev}</div><p class="big-msg"><b>${esc(it.name)}</b> pour 🪙 ${it.price}</p>`, [
          { label: 'Acheter', cls: 'primary', fn: () => { P.coins -= it.price; owned.push(it.id); if (shopTab === 'balles') P.skin = it.id; else P.trail = it.id; saveProfile(); checkAchievements(); SFX.win(); renderShop(); } },
          { label: 'Annuler', cls: 'ghost' }]);
      };
      grid.appendChild(card);
    });
    box.appendChild(grid);
  } else if (shopTab === 'succes') {
    ACHIEVEMENTS.forEach((a, i) => {
      const d = document.createElement('div'); d.className = 'ach' + (P.ach[a.id] ? ' done' : ''); d.style.animationDelay = i * 30 + 'ms';
      d.innerHTML = `<span class="ach-ic">${P.ach[a.id] ? '🏅' : '🔒'}</span><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div><span class="ach-c">+${a.coins} 🪙</span>`;
      box.appendChild(d);
    });
  } else {
    const s = P.stats, pr = progress();
    const totalStars = Object.keys(pr).reduce((a, i) => a + starsFor(+i, pr[i]), 0);
    const rows = [['Niveau', P.lvl], ['Trous joués', s.holes || 0], ['Trous en un', s.hio || 0], ['Birdies (ou mieux)', s.birdies || 0], ['Coups tapés', s.shots || 0],
      ['Plongeons dans l’eau', s.splashes || 0], ['Bumpers touchés', s.bumpers || 0], ['Portails pris', s.portals || 0], ['Parties en ligne', s.games || 0], ['Victoires', s.wins || 0],
      ['Étoiles (solo)', `${totalStars} / 54`], ['Succès', `${Object.keys(P.ach).length} / ${ACHIEVEMENTS.length}`]];
    box.innerHTML = `<table class="stats">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
  }
}

/* ---- Réglages ---- */
function openSettings(after) {
  const opts = [['auto', 'Automatique', 'S’adapte à ton appareil'], ['haut', 'Élevé', 'Ombres douces, décor complet'], ['eco', 'Économie', 'Plus fluide, moins de batterie']];
  const html = `<p class="small-title" style="margin-bottom:8px">Graphismes</p><div class="seg" id="qSeg">${opts.map(([k, l, d]) => `<button data-q="${k}" class="${qualityPref === k ? 'on' : ''}">${l}<br><small style="font-weight:600;opacity:.75">${d}</small></button>`).join('')}</div>`;
  modal('Réglages', html, [{ label: 'Fermer', cls: 'primary', fn: () => after && after() }]);
  modalKind = 'menu';
  document.querySelectorAll('#qSeg button').forEach(b => b.onclick = () => {
    setQuality(b.dataset.q);
    document.querySelectorAll('#qSeg button').forEach(x => x.classList.toggle('on', x === b));
  });
}

/* ---- Branchement des boutons ---- */
$('#btnSettings').onclick = () => openSettings();
$('#btnShop').onclick = () => openShop();
$('#btnShopBack').onclick = () => { renderProfileBar(); show('home'); };
document.querySelectorAll('#shopTabs button').forEach(b => b.onclick = () => { shopTab = b.dataset.tab; renderShop(); });
// lien vers l'autre version (appli Android <-> navigateur)
(function () {
  const el = $('#otherVersion'); if (!el) return;
  if (window.Android) el.innerHTML = 'Sur ordinateur : <b>d4kent.github.io/golf-entre-potes</b>';
  else el.innerHTML = '<a href="golf-entre-potes.apk" download>📱 Télécharger l’appli Android</a>';
})();
renderProfileBar();
dailyReward();
