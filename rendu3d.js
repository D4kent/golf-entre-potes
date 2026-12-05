'use strict';
/* ================= Rendu 3D (Three.js) ================= */
// 1 unité du terrain 2D (600 x 1000) = U mètre en 3D
const U = 0.05;
const BR3 = BALL_R * U;                       // rayon de la balle en 3D
function THEME() { return THEMES[(G.hole && G.hole.theme) || 'prairie']; }
function myColorHex() { return (S && S.players[myId] && S.players[myId].color) || '#ffd23f'; }

const cv = $('#cv');
let renderer = null, scene, camera, hemi, sun, course = null, ballMesh = null, aimGroup, powerRing, flag = null;
let particles, ringPool = [], ambient = null, dyn = {};
const ghostMeshes = {};
const V = THREE.Vector3;
const tmpV = new V();


/* ---- textures dessinées à la volée (canvas) ---- */
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 4;
  return t;
}
function grassTexture(T) {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = T.f1; c.fillRect(0, 0, w, h);
    c.fillStyle = T.f2; c.fillRect(0, 0, w, h / 2);
    for (let i = 0; i < 1400; i++) {
      c.fillStyle = Math.random() < .5 ? 'rgba(0,50,0,.10)' : 'rgba(255,255,255,.06)';
      c.fillRect(Math.random() * w, Math.random() * h, 1.5, 4);
    }
  }, true);
}
function groundTexture(T, theme) {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = T.ground; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = Math.random() < .5 ? T.ground2 : 'rgba(255,255,255,.12)';
      const r = theme === 'glacier' ? 3 + Math.random() * 6 : 1 + Math.random() * 3;
      c.beginPath(); c.arc(Math.random() * w, Math.random() * h, r, 0, 7); c.fill();
    }
  }, true);
}
let _texCache = {};
function texSand() {
  return _texCache.sand || (_texCache.sand = canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#ecd8a0'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { c.fillStyle = Math.random() < .6 ? 'rgba(150,115,50,.35)' : 'rgba(255,255,255,.4)'; c.fillRect(Math.random() * w, Math.random() * h, 1.6, 1.6); }
    c.strokeStyle = 'rgba(180,140,70,.3)'; c.lineWidth = 2;
    for (let y = 10; y < h; y += 22) { c.beginPath(); c.moveTo(0, y); c.quadraticCurveTo(w / 2, y + 8, w, y); c.stroke(); }
  }, true));
}
function texIce() {
  return _texCache.ice || (_texCache.ice = canvasTex(256, 256, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#f2fbff'); g.addColorStop(.5, '#cdeefc'); g.addColorStop(1, '#b0e0f5');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 6;
    for (let x = -h; x < w; x += 90) { c.beginPath(); c.moveTo(x, h); c.lineTo(x + h * .6, 0); c.stroke(); }
    c.strokeStyle = 'rgba(110,170,205,.45)'; c.lineWidth = 1.5;
    for (let i = 0; i < 14; i++) { let x = Math.random() * w, y = Math.random() * h; c.beginPath(); c.moveTo(x, y); for (let k = 0; k < 3; k++) { x += (Math.random() - .5) * 40; y += (Math.random() - .5) * 40; c.lineTo(x, y); } c.stroke(); }
  }, true));
}
function texWaves() {
  return canvasTex(256, 256, (c, w, h) => {
    c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(0,40,80,.22)'; c.lineWidth = 5;
    for (let y = 16; y < h; y += 42) { c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, y + Math.sin(x / w * Math.PI * 4) * 6); c.stroke(); }
    c.strokeStyle = 'rgba(255,255,255,.9)'; c.lineWidth = 3;
    for (let y = 36; y < h; y += 42) { c.beginPath(); for (let x = 0; x <= w; x += 8) c.lineTo(x, y + Math.sin(x / w * Math.PI * 4 + 1) * 5); c.stroke(); }
  }, true);
}
function texArrows(boost) {
  return canvasTex(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.strokeStyle = boost ? 'rgba(255,190,40,.95)' : 'rgba(255,255,255,.45)'; c.lineWidth = boost ? 14 : 10; c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath(); c.moveTo(44, 30); c.lineTo(84, 64); c.lineTo(44, 98); c.stroke();
  }, true);
}
function texSwirl(col) {
  return canvasTex(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#ffffff'); g.addColorStop(.25, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(255,255,255,.85)'; c.lineWidth = 6; c.lineCap = 'round';
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      for (let i = 0; i < 60; i++) { const a = k * Math.PI / 2 + i * .09, r = 10 + i * 1.8; c.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r); }
      c.stroke();
    }
  });
}

/* ---- géométries utilitaires (coordonnées du terrain -> 3D) ---- */
// un point (x, y) du terrain devient (x*U, hauteur, y*U)
function shapeFromPts(pts) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => i ? s.lineTo(p[0] * U, -p[1] * U) : s.moveTo(p[0] * U, -p[1] * U));
  return s;
}
function roundRectPts(x, y, w, h, r, seg = 6) {
  r = Math.min(r, w / 2, h / 2);
  const pts = [], cs = [[x + w - r, y + r, -Math.PI / 2], [x + w - r, y + h - r, 0], [x + r, y + h - r, Math.PI / 2], [x + r, y + r, Math.PI]];
  for (const [cx, cy, a0] of cs) for (let i = 0; i <= seg; i++) { const a = a0 + i / seg * Math.PI / 2; pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return pts;
}
function flatMesh(pts, y, mat, uvScale) {
  const g = new THREE.ShapeGeometry(shapeFromPts(pts));
  g.rotateX(-Math.PI / 2);
  if (uvScale) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * uvScale, uv.getY(i) * uvScale); }
  const m = new THREE.Mesh(g, mat); m.position.y = y; m.receiveShadow = true;
  return m;
}
// rectangle plat dont les UV suivent une direction (pour les flèches des pentes)
function dirRect(r, ang, y, mat, tile) {
  const [x, yy, w, h] = r, g = new THREE.BufferGeometry();
  const P = [[x, yy], [x + w, yy], [x + w, yy + h], [x, yy + h]];
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const pos = [], uv = [];
  for (const [px, py] of P) { pos.push(px * U, 0, py * U); uv.push((px * ca + py * sa) / tile, -(-px * sa + py * ca) / tile); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mat); m.position.y = y; return m;
}
function box(w, h, d, mat, x, y, z) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
}

function disposeGroup(g) {
  g.traverse(o => {
    if (o.geometry) o.geometry.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map && !Object.values(_texCache).includes(m.map)) m.map.dispose(); m.dispose(); });
  });
}

/* ---- construction du parcours en 3D ---- */
function shade3(hex, f) { const c = new THREE.Color(hex); c.multiplyScalar(f); return c; }

/* ---- décor autour du parcours ---- */

const THEMES = {
  prairie: { skyTop: '#2f86dc', skyBot: '#d4efff', fog: '#d4efff', ground: '#4a9a3f', ground2: '#3d8a35', f1: '#5bbd5a', f2: '#52b151', grass: '#3f9a3f',
    wall: '#a8703c', wallTop: '#d9a066', blk: '#8c5a2e', dust: '#e8dcb0', water: '#2b86cf', hemiG: '#4a7a3a', far: '#5aa84c', wood: 'wood' },
  plage: { skyTop: '#1f8fe0', skyBot: '#e2f6ff', fog: '#e2f6ff', ground: '#ecd59c', ground2: '#e0c787', f1: '#62c46a', f2: '#59ba62', grass: '#47a650',
    wall: '#d1ab7c', wallTop: '#f0d3a6', blk: '#b58a5a', dust: '#f4e3b8', water: '#1fb0cf', hemiG: '#b89a60', far: '#1aa7c9', wood: 'wood' },
  glacier: { skyTop: '#5f97d6', skyBot: '#f0f7fc', fog: '#eef6fb', ground: '#f2f8fc', ground2: '#dde9f3', f1: '#79c9a7', f2: '#70c09e', grass: '#5aa889',
    wall: '#95a2b1', wallTop: '#dde5ec', blk: '#7c8896', dust: '#ffffff', water: '#3a8fd0', hemiG: '#9fb6c8', far: '#8ea4ba', wood: 'stone' }
};

/* ---- Qualité graphique : 'auto' (par défaut), 'haut' ou 'eco' ---- */
let qualityPref = store.get('gep_q', 'auto');
let Q = qualityPref === 'eco' ? 'eco' : 'haut';
const fpsMon = { t: 0, n: 0, done: qualityPref !== 'auto' };
function setQuality(pref) {
  qualityPref = pref; store.set('gep_q', pref);
  Q = pref === 'eco' ? 'eco' : 'haut';
  fpsMon.done = pref !== 'auto'; fpsMon.t = 0; fpsMon.n = 0;
  applyQuality();
}
function applyQuality() {
  if (!renderer) return;
  const sz = Q === 'eco' ? 1024 : 2048;
  if (sun.shadow.mapSize.x !== sz) { sun.shadow.mapSize.set(sz, sz); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  renderer.shadowMap.type = Q === 'eco' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  resize();
  if (G.hole) buildStatic();
}
// mode auto : si le téléphone n'arrive pas à suivre (moins de ~45 images/s), on passe en économie
function watchFps(dt) {
  if (fpsMon.done || !G.hole || performance.now() < cam.introUntil) return;
  fpsMon.t += dt; fpsMon.n++;
  if (fpsMon.t > 4) {
    fpsMon.done = true;
    if (fpsMon.t / fpsMon.n > 0.022 && Q !== 'eco') { Q = 'eco'; applyQuality(); toast('Graphismes allégés pour plus de fluidité'); }
  }
}

let sky = null, clouds = [], creatures = [];
function initGL() {
  if (renderer) return true;
  try {
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' });
  } catch (e) {
    toast('La 3D ne fonctionne pas sur cet appareil', 4000); return false;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = Q === 'eco' ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(52, 1, 0.1, 700);
  hemi = new THREE.HemisphereLight(0xffffff, 0x4a7a3a, 1.15);
  scene.add(hemi);
  sun = new THREE.DirectionalLight(0xfff1d6, 2.5);
  sun.castShadow = true;
  const sz = Q === 'eco' ? 1024 : 2048;
  sun.shadow.mapSize.set(sz, sz);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun); scene.add(sun.target);
  // ciel : une grande sphère vue de l'intérieur, colorée par un « shader » (petit programme pour la carte graphique)
  sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), new THREE.ShaderMaterial({
    uniforms: { top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunDir: { value: new V(-.4, .55, -.6).normalize() } },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bot; uniform vec3 sunDir; varying vec3 vD;
      void main(){ float h = clamp(vD.y * 1.5 + 0.05, 0.0, 1.0); vec3 c = mix(bot, top, pow(h, 0.7));
        float s = max(dot(vD, sunDir), 0.0); c += vec3(1.0, 0.92, 0.75) * (pow(s, 400.0) * 2.0 + pow(s, 14.0) * 0.22);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false
  }));
  sky.renderOrder = -1;
  scene.add(sky);
  // balle du joueur
  ballMesh = new THREE.Mesh(new THREE.SphereGeometry(BR3, 32, 20), skinMaterial('classique', '#ff5a5f'));
  ballMesh.castShadow = true;
  scene.add(ballMesh);
  // visée : pointillés + flèche + anneau de puissance
  aimGroup = new THREE.Group();
  const dotGeo = new THREE.CircleGeometry(0.13, 16); dotGeo.rotateX(-Math.PI / 2);
  for (let i = 0; i < 18; i++) {
    const m = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false }));
    aimGroup.add(m);
  }
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.7, 16), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
  head.rotation.z = -Math.PI / 2;
  const headG = new THREE.Group(); headG.add(head); aimGroup.add(headG); aimGroup.userData.head = headG;
  aimGroup.visible = false; scene.add(aimGroup);
  powerRing = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.3, 48, 1, 0, Math.PI * 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  powerRing.rotation.x = -Math.PI / 2; powerRing.visible = false; scene.add(powerRing);
  particles = makeParticles(900);
  scene.add(particles.points);
  const rg = new THREE.RingGeometry(0.86, 1, 48); rg.rotateX(-Math.PI / 2);
  for (let i = 0; i < 16; i++) {
    const m = new THREE.Mesh(rg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.visible = false; m.userData.life = 0; scene.add(m); ringPool.push(m);
  }
  return true;
}

/* ---- matériau d'une balle selon son « skin » ---- */
function skinMaterial(id, color) {
  const cnv = skinCanvas(id, color), t = new THREE.CanvasTexture(cnv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const o = SKIN_MAT[id] || {};
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: o.rough ?? .35, metalness: o.metal ?? 0 });
  if (o.emissive) { m.emissive = new THREE.Color('#ffffff'); m.emissiveMap = t; m.emissiveIntensity = .9; }
  if (o.metal) { m.envMap = skyEnv(); m.envMapIntensity = 1.2; }
  return m;
}
// reflet du ciel pour les balles métalliques (or, disco) : on « photographie » le ciel une fois
let _env = null, _envKey = '';
function skyEnv() {
  const key = sky ? sky.material.uniforms.top.value.getHexString() : '';
  if (_env && _envKey === key) return _env;
  if (!renderer || !sky) return null;
  const sc = new THREE.Scene(), sm = sky.clone(); sm.position.set(0, 0, 0); sc.add(sm);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(300, 24), new THREE.MeshBasicMaterial({ color: '#4a7a3a' })); ground.rotation.x = -Math.PI / 2; ground.position.y = -5; sc.add(ground);
  const pm = new THREE.PMREMGenerator(renderer);
  if (_env) _env.dispose();
  _env = pm.fromScene(sc, 0, 0.1, 500).texture; _envKey = key;
  pm.dispose(); ground.geometry.dispose(); ground.material.dispose();
  return _env;
}
function setBallSkin(mesh, id, color) {
  const old = mesh.material;
  mesh.material = skinMaterial(id, color);
  if (old) { if (old.map) old.map.dispose(); old.dispose(); }
}

/* ---- autres textures ---- */
function texWood(stone) {
  const k = stone ? 'stone' : 'wood';
  return _texCache[k] || (_texCache[k] = canvasTex(256, 64, (c, w, h) => {
    if (stone) {
      c.fillStyle = '#9aa7b5'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) for (let x = (y / 16 % 2) * 20; x < w; x += 40) {
        const v = 150 + Math.random() * 50 | 0; c.fillStyle = `rgb(${v - 10},${v},${v + 12})`; c.fillRect(x + 1, y + 1, 38, 14);
      }
    } else {
      c.fillStyle = '#c08850'; c.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 16) {
        c.fillStyle = `rgba(90,50,20,${.15 + Math.random() * .15})`; c.fillRect(0, y, w, 16);
        c.fillStyle = 'rgba(60,30,10,.5)'; c.fillRect(0, y + 15, w, 1.5);
        c.strokeStyle = 'rgba(80,40,15,.25)'; c.lineWidth = 1;
        for (let i = 0; i < 4; i++) { c.beginPath(); const yy = y + 3 + Math.random() * 10; c.moveTo(0, yy); for (let x = 0; x <= w; x += 16) c.lineTo(x, yy + Math.sin(x / 30 + i) * 2); c.stroke(); }
      }
      for (let x = 60; x < w; x += 120) { c.fillStyle = 'rgba(40,20,5,.6)'; c.fillRect(x, 0, 2, h); }
    }
  }, true));
}
function texAO() {
  return _texCache.ao || (_texCache.ao = canvasTex(4, 64, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,.42)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }));
}
function texBeam(col) {
  return canvasTex(8, 128, (c, w, h) => {
    const g = c.createLinearGradient(0, h, 0, 0); g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}
function texCloud() {
  return _texCache.cloud || (_texCache.cloud = canvasTex(256, 128, (c, w, h) => {
    for (let i = 0; i < 14; i++) {
      const x = 40 + Math.random() * 176, y = 50 + Math.random() * 40, r = 22 + Math.random() * 30;
      const g = c.createRadialGradient(x, y, 2, x, y, r); g.addColorStop(0, 'rgba(255,255,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r, 0, 7); c.fill();
    }
  }));
}
function texTuft(theme) {
  const k = 'tuft' + theme;
  return _texCache[k] || (_texCache[k] = canvasTex(64, 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      const x = 8 + Math.random() * 48, hh = 26 + Math.random() * 34;
      c.strokeStyle = theme === 'plage' ? `hsl(${70 + Math.random() * 20},45%,${45 + Math.random() * 15}%)` : `hsl(${100 + Math.random() * 25},55%,${30 + Math.random() * 15}%)`;
      c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x, h); c.quadraticCurveTo(x + (Math.random() - .5) * 10, h - hh / 2, x + (Math.random() - .5) * 20, h - hh); c.stroke();
    }
  }));
}
function signTexture(title, sub, par) {
  return canvasTex(512, 256, (c, w, h) => {
    c.fillStyle = '#7a4a24'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#f3ead2'; c.fillRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#1b4a2a'; c.textAlign = 'center';
    c.font = '900 84px Trebuchet MS, sans-serif'; c.fillText(title, w / 2, 102);
    c.font = '700 40px Trebuchet MS, sans-serif'; c.fillText(sub, w / 2, 158);
    c.fillStyle = '#e8424a'; c.font = '900 46px Trebuchet MS, sans-serif'; c.fillText('PAR ' + par, w / 2, 218);
  });
}
function flagTexture(num) {
  return canvasTex(128, 80, (c, w, h) => {
    c.fillStyle = '#ff4d55'; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(0,0,0,.12)'; c.fillRect(0, h - 12, w, 12);
    c.fillStyle = '#ffffff'; c.beginPath(); c.arc(w / 2, h / 2, 26, 0, 7); c.fill();
    c.fillStyle = '#e8424a'; c.font = '900 34px Trebuchet MS, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(num, w / 2, h / 2 + 2);
  });
}

/* ---- eau animée : shader avec vagues et écume sur les bords ---- */
function waterMaterial(r, col) {
  return new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, rect: { value: new THREE.Vector4(r[0] * U, r[1] * U, r[2] * U, r[3] * U) }, deep: { value: new THREE.Color(col).multiplyScalar(.55) }, shallow: { value: new THREE.Color(col).lerp(new THREE.Color('#9ff0ff'), .22) } },
    vertexShader: `varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position,1.0); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform float time; uniform vec4 rect; uniform vec3 deep; uniform vec3 shallow; varying vec3 vP;
      void main(){
        vec2 p = vP.xz;
        float e = min(min(p.x - rect.x, rect.x + rect.z - p.x), min(p.y - rect.y, rect.y + rect.w - p.y));
        vec3 c = mix(shallow, deep, smoothstep(0.0, 1.6, e));
        float w1 = sin(p.x * 2.6 + time * 1.6) * sin(p.y * 2.1 - time * 1.2);
        float w2 = sin((p.x + p.y) * 4.3 - time * 2.3) * sin((p.x - p.y) * 3.1 + time * 1.7);
        c += vec3(0.9, 0.97, 1.0) * (pow(max(w1, 0.0), 6.0) * 0.35 + pow(max(w2, 0.0), 10.0) * 0.45);
        float foam = smoothstep(0.32, 0.0, e) * (0.7 + 0.3 * sin(time * 3.0 + p.x * 7.0 + p.y * 5.0));
        c = mix(c, vec3(1.0), foam * 0.85);
        gl_FragColor = vec4(c, 0.94);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    transparent: true
  });
}

/* ---- construction du parcours en 3D ---- */
function buildStatic() {
  if (!G.hole || !initGL()) return;
  if (course) { scene.remove(course); disposeGroup(course); }
  creatures = []; clouds = [];
  course = new THREE.Group(); scene.add(course);
  dyn = { water: [], slopes: [], portals: [], movers: [], bumpers: [] };
  const h = G.hole, T = THEME(), hq = Q !== 'eco';
  sky.material.uniforms.top.value.set(T.skyTop); sky.material.uniforms.bot.value.set(T.skyBot);
  scene.background = new THREE.Color(T.skyBot);
  scene.fog = new THREE.Fog(T.fog, 60, 260);
  hemi.color.set('#ffffff'); hemi.groundColor.set(T.hemiG);

  const xs = h.poly.map(p => p[0]), ys = h.poly.map(p => p[1]);
  const bb = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const cx = (bb.x0 + bb.x1) / 2 * U, cz = (bb.y0 + bb.y1) / 2 * U;
  dyn.center = new V(cx, 0, cz); dyn.size = Math.max(bb.x1 - bb.x0, bb.y1 - bb.y0) * U;
  sun.position.set(cx - 16, 30, cz - 22); sun.target.position.set(cx, 0, cz);
  const sc = sun.shadow.camera, R = dyn.size * .72 + 5;
  sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 1; sc.far = 90; sc.updateProjectionMatrix();

  // sol + paysage lointain
  const gt = groundTexture(T, h.theme); gt.repeat.set(80, 80);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(700, 700), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.6, cz); ground.receiveShadow = true; ground.matrixAutoUpdate = false; ground.updateMatrix();
  course.add(ground);
  scenery(h.theme, cx, cz);
  decorate(h.theme, bb);

  // green
  const shape = shapeFromPts(h.poly);
  const hole = new THREE.Path(); hole.absarc(h.cup[0] * U, -h.cup[1] * U, CUP_R * U, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const eg = new THREE.ExtrudeGeometry(shape, { depth: 0.6, bevelEnabled: false, curveSegments: 24 });
  eg.rotateX(-Math.PI / 2); eg.translate(0, -0.6, 0);
  const gtex = grassTexture(T); gtex.repeat.set(1 / 3.2, 1 / 3.2);
  const green = new THREE.Mesh(eg, [new THREE.MeshStandardMaterial({ map: gtex, roughness: .92 }), new THREE.MeshStandardMaterial({ color: shade3(T.f2, .55), roughness: 1 })]);
  green.receiveShadow = true; course.add(green);
  // ombre douce au pied des murs (fausse « occlusion ambiante »)
  const area = h.poly.reduce((a, p, i) => { const q = h.poly[(i + 1) % h.poly.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0);
  const inward = area > 0 ? 1 : -1;
  const aoMat = new THREE.MeshBasicMaterial({ map: texAO(), transparent: true, depthWrite: false });
  for (let i = 0; i < h.poly.length; i++) {
    const a = h.poly[i], b = h.poly[(i + 1) % h.poly.length];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L * inward, ny = (b[0] - a[0]) / L * inward;
    const wd = 26, o = WALL_HALF;
    const P = [[a[0] + nx * o, a[1] + ny * o], [b[0] + nx * o, b[1] + ny * o], [b[0] + nx * (o + wd), b[1] + ny * (o + wd)], [a[0] + nx * (o + wd), a[1] + ny * (o + wd)]];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P.flatMap(p => [p[0] * U, 0.003, p[1] * U]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    g.setIndex([0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]);
    course.add(new THREE.Mesh(g, aoMat));
  }
  // coupe
  const cupIn = new THREE.Mesh(new THREE.CylinderGeometry(CUP_R * U, CUP_R * U, 0.9, 24, 1, true), new THREE.MeshStandardMaterial({ color: '#1a2a1c', side: THREE.BackSide, roughness: 1 }));
  cupIn.position.set(h.cup[0] * U, -0.45, h.cup[1] * U); course.add(cupIn);
  const cupBot = new THREE.Mesh(new THREE.CircleGeometry(CUP_R * U, 24), new THREE.MeshBasicMaterial({ color: '#050a06' }));
  cupBot.rotation.x = -Math.PI / 2; cupBot.position.set(h.cup[0] * U, -0.88, h.cup[1] * U); course.add(cupBot);
  const rim = new THREE.Mesh(new THREE.RingGeometry(CUP_R * U, (CUP_R + 4) * U, 32), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.set(h.cup[0] * U, 0.006, h.cup[1] * U); course.add(rim);
  // départ : tapis + deux plots
  course.add(flatMesh(roundRectPts(h.start[0] - 28, h.start[1] - 16, 56, 32, 8), 0.004, new THREE.MeshStandardMaterial({ color: '#2f7d3a', roughness: 1 })));
  const ang0 = Math.atan2(h.cup[1] - h.start[1], h.cup[0] - h.start[0]), px = -Math.sin(ang0), py = Math.cos(ang0);
  for (const sgn of [-1, 1]) {
    const tm = new THREE.Mesh(new THREE.SphereGeometry(.16, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: .4 }));
    tm.position.set((h.start[0] + px * 34 * sgn) * U, .12, (h.start[1] + py * 34 * sgn) * U); tm.castShadow = true; course.add(tm);
  }
  // panneau du trou, planté dehors à côté du départ
  {
    const lbl = campaign != null ? `NIVEAU ${campaign + 1}` : `TROU ${G.cur + 1}`;
    const sg = new THREE.Group();
    const side = (h.start[0] - bb.x0) < (bb.x1 - h.start[0]) ? -1 : 1;
    const sx = (side < 0 ? bb.x0 - 40 : bb.x1 + 40), sy = Math.min(bb.y1 - 30, h.start[1]);
    sg.position.set(sx * U, -0.6, sy * U);
    const postMat = new THREE.MeshStandardMaterial({ color: '#7a4a24', roughness: .9 });
    for (const dx of [-.75, .75]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(.07, .08, 2.6, 8), postMat); p.position.set(dx, 1.3, 0); p.castShadow = true; sg.add(p); }
    const board = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.05, .1), [postMat, postMat, postMat, postMat, new THREE.MeshStandardMaterial({ map: signTexture(lbl, h.name, h.par), roughness: .8 }), postMat]);
    board.position.y = 2.15; board.castShadow = true; sg.add(board);
    const yaw = ang0; sg.rotation.y = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));
    course.add(sg);
  }
  // sable
  for (const s of h.sand) {
    const t = texSand();
    course.add(flatMesh(roundRectPts(s[0] - 3, s[1] - 3, s[2] + 6, s[3] + 6, 26), 0.006, new THREE.MeshStandardMaterial({ color: '#b8984f', roughness: 1 })));
    course.add(flatMesh(roundRectPts(s[0], s[1], s[2], s[3], 24), 0.01, new THREE.MeshStandardMaterial({ map: t, roughness: 1 }), 1 / 6));
  }
  // glace
  for (const s of h.ice) course.add(flatMesh(roundRectPts(s[0], s[1], s[2], s[3], 18), 0.012, new THREE.MeshStandardMaterial({ map: texIce(), roughness: .06, metalness: .15 }), 1 / 12));
  // eau
  for (const w of h.water) {
    course.add(flatMesh(roundRectPts(w[0] - 4, w[1] - 4, w[2] + 8, w[3] + 8, 24), 0.008, new THREE.MeshStandardMaterial({ color: '#d9c48f', roughness: 1 })));
    const wm = waterMaterial(w, T.water);
    const m = flatMesh(roundRectPts(w[0], w[1], w[2], w[3], 20), 0.014, wm);
    m.receiveShadow = false; course.add(m); dyn.water.push(wm);
  }
  // pentes / accélérateurs
  for (const s of h.slopes) {
    const ang = Math.atan2(s.f[1], s.f[0]), tex = texArrows(s.boost);
    course.add(dirRect(s.r, ang, 0.016, new THREE.MeshBasicMaterial({ color: s.boost ? '#ffb627' : '#003300', transparent: true, opacity: s.boost ? .2 : .09, depthWrite: false }), 60));
    course.add(dirRect(s.r, ang, 0.018, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: !s.boost }), s.boost ? 50 : 70));
    dyn.slopes.push({ tex, boost: s.boost });
  }
  // murs (bois ou pierre) avec lisse et poteaux
  const WH = 0.85, WT = WALL_HALF * 2 * U;
  const topMat = new THREE.MeshStandardMaterial({ color: T.wallTop, roughness: .55 });
  for (let i = 0; i < h.poly.length; i++) {
    const a = h.poly[i], b = h.poly[(i + 1) % h.poly.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) * U, ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const mx = (a[0] + b[0]) / 2 * U, mz = (a[1] + b[1]) / 2 * U;
    const wt = texWood(T.wood === 'stone').clone(); wt.needsUpdate = true; wt.repeat.set(len / 3.5, 1);
    const wm = new THREE.MeshStandardMaterial({ map: wt, color: T.wall, roughness: .8 });
    const w = box(len + WT, WH + 0.6, WT, wm, mx, (WH - 0.6) / 2, mz); w.rotation.y = -ang; course.add(w);
    const tp = new THREE.Mesh(new THREE.CylinderGeometry(WT * .62, WT * .62, len + WT, 10), topMat);
    tp.rotation.z = Math.PI / 2; const tg = new THREE.Group(); tg.add(tp); tg.position.set(mx, WH + .02, mz); tg.rotation.y = -ang; course.add(tg);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(WT * .75, WT * .8, WH + .25, 12), topMat);
    post.position.set(a[0] * U, WH / 2 + .07, a[1] * U); post.castShadow = true; course.add(post);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(WT * .8, 12, 8), topMat); knob.position.set(a[0] * U, WH + .22, a[1] * U); course.add(knob);
  }
  // blocs
  const blkTex = texWood(T.wood === 'stone');
  const blkMat = new THREE.MeshStandardMaterial({ map: blkTex, color: T.blk, roughness: .8 });
  for (const r of h.blocks) {
    course.add(box(r[2] * U, 0.8, r[3] * U, blkMat, (r[0] + r[2] / 2) * U, 0.4, (r[1] + r[3] / 2) * U));
    course.add(box(r[2] * U + .06, 0.08, r[3] * U + .06, topMat, (r[0] + r[2] / 2) * U, 0.83, (r[1] + r[3] / 2) * U));
  }
  // bumpers + halo au sol
  for (const bp of h.bumpers) {
    const g = new THREE.Group(); g.position.set(bp[0] * U, 0, bp[1] * U);
    const red = new THREE.MeshStandardMaterial({ color: '#e8424a', roughness: .3, emissive: '#ff9900', emissiveIntensity: 0 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(bp[2] * U, bp[2] * U * 1.08, 0.7, 28), red); body.position.y = .35; body.castShadow = true;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(bp[2] * U * 1.01, bp[2] * U * 1.01, 0.12, 28), new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: .3, metalness: .3 })); band.position.y = .3;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(bp[2] * U * .66, bp[2] * U * .66, 0.08, 28), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .3 })); top.position.y = .72;
    const cap = new THREE.Mesh(new THREE.SphereGeometry(bp[2] * U * .36, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), red); cap.position.y = .74;
    const halo = new THREE.Mesh(new THREE.RingGeometry(bp[2] * U * 1.1, bp[2] * U * 1.9, 32), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    halo.rotation.x = -Math.PI / 2; halo.position.y = .02;
    g.add(body, band, top, cap, halo); course.add(g); dyn.bumpers.push({ g, mat: red, bp, halo });
  }
  // obstacles mobiles
  for (const m of h.movers) {
    if (m.type === 'slide') {
      const b = box(m.w * U, 0.8, m.h * U, blkMat, 0, .4, 0);
      const tp = box(m.w * U + .06, .08, m.h * U + .06, topMat, 0, .83, 0);
      const stripe = box(m.w * U * .9, .02, m.h * U * .4, new THREE.MeshStandardMaterial({ color: '#ffd23f' }), 0, .88, 0);
      const g = new THREE.Group(); g.add(b, tp, stripe); course.add(g); dyn.movers.push({ m, g });
    } else {
      const g = new THREE.Group(); g.position.set(m.cx * U, 0, m.cy * U);
      const wallM = new THREE.MeshStandardMaterial({ color: '#f3ead2', roughness: .7 });
      const tower = new THREE.Mesh(new THREE.CylinderGeometry(12 * U, 17 * U, 1.9, 16), wallM); tower.position.y = .95; tower.castShadow = true;
      const door = new THREE.Mesh(new THREE.BoxGeometry(8 * U, .5, .05), new THREE.MeshStandardMaterial({ color: '#5a3417' })); door.position.set(0, .25, 16.5 * U);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(19 * U, .8, 16), new THREE.MeshStandardMaterial({ color: '#e8424a', roughness: .6 })); roof.position.y = 2.25; roof.castShadow = true;
      const rot = new THREE.Group(); rot.position.y = .4;
      const bm1 = new THREE.MeshStandardMaterial({ color: '#f3ead2', roughness: .6 }), bm2 = new THREE.MeshStandardMaterial({ color: '#e8424a', roughness: .6 });
      rot.add(box(m.len * 2 * U, .32, 10 * U, bm1, 0, 0, 0), box(10 * U, .32, m.len * 2 * U, bm2, 0, 0, 0));
      g.add(tower, door, roof, rot); course.add(g); dyn.movers.push({ m, g, rot });
    }
  }
  // portails + colonne de lumière
  for (const p of h.portals) {
    for (const [pt, col] of [[p.a, '#b06cff'], [p.b, '#24b8ff']]) {
      const g = new THREE.Group(); g.position.set(pt[0] * U, 0.02, pt[1] * U);
      const disc = new THREE.Mesh(new THREE.CircleGeometry(30 * U, 32), new THREE.MeshBasicMaterial({ map: texSwirl(col), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
      disc.rotation.x = -Math.PI / 2;
      const torus = new THREE.Mesh(new THREE.TorusGeometry(20 * U, 3 * U, 10, 40), new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.3, roughness: .3 }));
      torus.rotation.x = -Math.PI / 2; torus.position.y = .06;
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(19 * U, 21 * U, 3, 24, 1, true), new THREE.MeshBasicMaterial({ map: texBeam(col), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, opacity: .55 }));
      beam.position.y = 1.5;
      g.add(disc, torus, beam); course.add(g); dyn.portals.push({ g, disc, torus, beam, dir: pt === p.a ? 1 : -1 });
    }
  }
  // drapeau avec le numéro
  flag = new THREE.Group(); flag.position.set(h.cup[0] * U, 0, h.cup[1] * U);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(.045, .045, 3.8, 10), new THREE.MeshStandardMaterial({ color: '#f3ead2', roughness: .4 }));
  pole.position.y = 1.4; pole.castShadow = true;
  const clothGeo = new THREE.PlaneGeometry(1.5, .95, 12, 4); clothGeo.translate(.75, 0, 0);
  const cloth = new THREE.Mesh(clothGeo, new THREE.MeshStandardMaterial({ map: flagTexture(String(campaign != null ? campaign + 1 : G.cur + 1)), side: THREE.DoubleSide, roughness: .7 }));
  cloth.position.y = 2.75; cloth.castShadow = true;
  cloth.userData.base = clothGeo.attributes.position.array.slice();
  const knob = new THREE.Mesh(new THREE.SphereGeometry(.09, 10, 8), new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: .5, roughness: .3 })); knob.position.y = 3.3;
  flag.add(pole, cloth, knob); flag.userData.cloth = cloth;
  course.add(flag);

  setBallSkin(ballMesh, (typeof P !== 'undefined' && P.skin) || 'classique', myColorHex());
  buildAmbient();
}

/* ---- paysage au loin : collines, mer ou montagnes ---- */
function scenery(theme, cx, cz) {
  const R = rng(77);
  if (theme === 'prairie' || theme === 'plage') {
    // nuages
    const n = Q === 'eco' ? 6 : 12;
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: texCloud(), transparent: true, depthWrite: false, fog: false, opacity: .9 }));
      const a = R() * Math.PI * 2, d = 120 + R() * 160;
      s.position.set(cx + Math.cos(a) * d, 45 + R() * 40, cz + Math.sin(a) * d); s.scale.set(60 + R() * 50, 25 + R() * 15, 1);
      s.userData = { a, d, sp: .004 + R() * .006 }; course.add(s); clouds.push(s);
    }
  }
  if (theme === 'prairie') {
    const geo = new THREE.IcosahedronGeometry(1, 2), mat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: true });
    const n = 22, im = new THREE.InstancedMesh(geo, mat, n), m4 = new THREE.Matrix4(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + R() * .2, d = 150 + R() * 70, r = 40 + R() * 40;
      m4.compose(new V(cx + Math.cos(a) * d, -r * .55, cz + Math.sin(a) * d), new THREE.Quaternion(), new V(r, r * (.45 + R() * .25), r));
      im.setMatrixAt(i, m4); im.setColorAt(i, col.set(i % 2 ? '#5aa84c' : '#6cb85a'));
    }
    course.add(im);
  } else if (theme === 'plage') {
    const sea = new THREE.Mesh(new THREE.RingGeometry(70, 600, 64, 1), new THREE.MeshStandardMaterial({ color: '#19a3c6', roughness: .15, metalness: .2 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(cx, -0.55, cz); course.add(sea);
    const foam = new THREE.Mesh(new THREE.RingGeometry(68.5, 71, 96, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: .8 }));
    foam.rotation.x = -Math.PI / 2; foam.position.set(cx, -0.54, cz); course.add(foam); dyn.foam = foam;
    const isl = new THREE.MeshStandardMaterial({ color: '#e8cf93', roughness: 1, flatShading: true });
    for (let i = 0; i < 4; i++) {
      const a = R() * Math.PI * 2, d = 160 + R() * 120, r = 10 + R() * 14;
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), isl); m.scale.y = .25; m.position.set(cx + Math.cos(a) * d, -0.6, cz + Math.sin(a) * d); course.add(m);
      const tree = new THREE.Mesh(new THREE.ConeGeometry(r * .3, r * .7, 8), new THREE.MeshStandardMaterial({ color: '#3f9a3f', flatShading: true })); tree.position.set(m.position.x, r * .4, m.position.z); course.add(tree);
    }
  } else {
    const n = 18, cone = new THREE.ConeGeometry(1, 1, 7), rock = new THREE.MeshStandardMaterial({ color: '#8ea4ba', roughness: 1, flatShading: true }), snow = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: .7, flatShading: true });
    const im = new THREE.InstancedMesh(cone, rock, n), im2 = new THREE.InstancedMesh(cone, snow, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2 + R() * .25, d = 170 + R() * 90, r = 30 + R() * 30, hgt = 50 + R() * 60;
      q.setFromAxisAngle(new V(0, 1, 0), R() * 6);
      m4.compose(new V(cx + Math.cos(a) * d, hgt / 2 - 2, cz + Math.sin(a) * d), q, new V(r, hgt, r)); im.setMatrixAt(i, m4);
      m4.compose(new V(cx + Math.cos(a) * d, hgt - hgt * .19 - 2, cz + Math.sin(a) * d), q, new V(r * .39, hgt * .39, r * .39)); im2.setMatrixAt(i, m4);
    }
    course.add(im, im2);
  }
}

/* ---- décor autour du parcours : objets « instanciés » (une seule forme dessinée plein de fois = très rapide) ---- */
function decorate(theme, bb) {
  const R = rng(1234 + (S ? S.order[G.cur] : 0) * 77);
  const parts = {};
  const M = (k, geo, mat, shadow = true) => parts[k] || (parts[k] = { geo, mat, list: [], shadow });
  const add = (k, x, y, z, sx, sy, sz, ry = 0, col) => parts[k].list.push({ x, y, z, sx, sy, sz, ry, col });
  const std = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: .85 }, o));
  M('trunk', new THREE.CylinderGeometry(.14, .22, 1, 7), std('#7a4a24'));
  M('blob', new THREE.IcosahedronGeometry(1, 1), std('#ffffff', { flatShading: true }));
  M('flower', new THREE.SphereGeometry(1, 6, 4), std('#ffffff'), false);
  M('rock', new THREE.DodecahedronGeometry(1, 0), std(theme === 'glacier' ? '#9aa8b5' : '#a59a88', { flatShading: true, roughness: 1 }));
  M('cone', new THREE.ConeGeometry(1, 1, 9), std('#ffffff', { flatShading: true }));
  M('leaf', (() => { const g = new THREE.PlaneGeometry(2, .5, 4, 1); const pa = g.attributes.position; for (let k = 0; k < pa.count; k++) pa.setY(k, pa.getY(k) - Math.pow(pa.getX(k), 2) * .22); g.translate(1, 0, 0); g.rotateX(-Math.PI / 2); return g; })(), std('#3fa34d', { side: THREE.DoubleSide }));
  M('pole', new THREE.CylinderGeometry(.04, .04, 1, 6), std('#eeeeee'), false);
  M('ball', new THREE.SphereGeometry(1, 14, 10), std('#ffffff', { roughness: .4 }));
  M('post', new THREE.CylinderGeometry(.07, .08, 1, 6), std(theme === 'glacier' ? '#6b7a8a' : '#8a5a2e'));
  M('rail', new THREE.BoxGeometry(1, .07, .05), std(theme === 'glacier' ? '#6b7a8a' : '#a8703c'), false);
  M('crystal', new THREE.OctahedronGeometry(1, 0), std('#bfe9ff', { emissive: '#5fc8ff', emissiveIntensity: .35, roughness: .15, metalness: .1, flatShading: true }));

  const x0 = bb.x0 * U - 2.2, x1 = bb.x1 * U + 2.2, z0 = bb.y0 * U - 2.2, z1 = bb.y1 * U + 2.2;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, Y = -0.6;
  // clôture autour du parcours (prairie / plage)
  if (theme !== 'glacier') {
    const fx0 = x0 - .8, fx1 = x1 + .8, fz0 = z0 - .8, fz1 = z1 + .8, step = 2;
    const edges = [[fx0, fz0, fx1, fz0], [fx1, fz0, fx1, fz1], [fx1, fz1, fx0, fz1], [fx0, fz1, fx0, fz0]];
    for (const [ax, az, bx, bz] of edges) {
      const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / step), ang = Math.atan2(bz - az, bx - ax);
      for (let i = 0; i < n; i++) {
        const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        add('post', x, Y + .45, z, 1, .9, 1);
        add('rail', x + (bx - ax) / n / 2, Y + .7, z + (bz - az) / n / 2, L / n, 1, 1, -ang);
        add('rail', x + (bx - ax) / n / 2, Y + .38, z + (bz - az) / n / 2, L / n, 1, 1, -ang);
      }
    }
  }
  const total = Q === 'eco' ? 60 : 150;
  let placed = 0, tries = 0;
  while (placed < total && tries < total * 12) {
    tries++;
    const a = R() * Math.PI * 2, d = 2.5 + Math.pow(R(), 1.4) * 55;
    const x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d);
    if (x > x0 - 1.5 && x < x1 + 1.5 && z > z0 - 1.5 && z < z1 + 1.5) continue;
    const s = .8 + R() * .7, k = R(), ry = R() * 6;
    if (theme === 'prairie') {
      if (k < .4) {
        add('trunk', x, Y + .9 * s, z, s, 1.8 * s, s);
        const c = ['#3d9a3c', '#58b346', '#4aa63f', '#6fbf4a'][Math.floor(R() * 4)];
        add('blob', x, Y + 2.4 * s, z, 1.25 * s, 1.1 * s, 1.25 * s, ry, c);
        add('blob', x + .6 * s, Y + 2.9 * s, z + .2 * s, .8 * s, .75 * s, .8 * s, ry, c);
        add('blob', x - .5 * s, Y + 2.7 * s, z - .3 * s, .7 * s, .65 * s, .7 * s, ry, c);
      } else if (k < .62) add('blob', x, Y + .3 * s, z, .8 * s, .55 * s, .8 * s, ry, R() < .5 ? '#3d8f37' : '#4fa645');
      else if (k < .9) { const c = ['#ff8fb5', '#fff27a', '#ffffff', '#b58cff', '#ff9f43'][Math.floor(R() * 5)]; for (let i = 0; i < 6; i++) add('flower', x + (R() - .5) * 1.4, Y + .12, z + (R() - .5) * 1.4, .12, .1, .12, 0, c); }
      else add('rock', x, Y + .15, z, .5 * s, .35 * s, .5 * s, ry);
    } else if (theme === 'plage') {
      if (k < .32) {
        let px = x, py = Y, lean = (R() - .5) * .5, dir = R() * 6;
        for (let i = 0; i < 8; i++) { px += Math.cos(dir) * lean * .12; py += .5 * s; add('trunk', px, py, z + Math.sin(dir) * lean * .12 * i, .9 * s, .55 * s, .9 * s, 0); }
        for (let i = 0; i < 7; i++) add('leaf', px, py + .25 * s, z + Math.sin(dir) * lean * .12 * 8, 1.1 * s, 1, 1.1 * s, i * .9 + R() * .3);
        add('ball', px + .1, py, z + .1, .16 * s, .16 * s, .16 * s, 0, '#6b4a25');
      } else if (k < .48) {
        const c = ['#ff5a5f', '#3fa7ff', '#ffd23f', '#2ee6a6'][Math.floor(R() * 4)];
        add('pole', x, Y + 1.1, z, 1, 2.2, 1);
        add('cone', x, Y + 2.15, z, 1.2, .45, 1.2, ry, c);
      } else if (k < .58) add('ball', x, Y + .3, z, .3, .3, .3, ry, ['#ff5a5f', '#ffd23f', '#3fa7ff'][Math.floor(R() * 3)]);
      else if (k < .8) add('rock', x, Y + .15, z, .6 * s, .35 * s, .6 * s, ry);
      else add('blob', x, Y + .2, z, .5 * s, .3 * s, .5 * s, ry, '#7cab4a');
    } else {
      if (k < .5) {
        add('trunk', x, Y + .4 * s, z, s, .8 * s, s);
        for (let i = 0; i < 3; i++) {
          add('cone', x, Y + (1.1 + i * .7) * s, z, (1.1 - i * .3) * s, 1.2 * s, (1.1 - i * .3) * s, ry, '#2f6b4f');
          add('cone', x, Y + (1.45 + i * .7) * s, z, (1.1 - i * .3) * .55 * s, .5 * s, (1.1 - i * .3) * .55 * s, ry, '#ffffff');
        }
      } else if (k < .62) {
        // bonhomme de neige
        add('ball', x, Y + .45, z, .5, .5, .5, 0, '#ffffff'); add('ball', x, Y + 1.15, z, .35, .35, .35, 0, '#ffffff'); add('ball', x, Y + 1.65, z, .24, .24, .24, 0, '#ffffff');
        add('cone', x + Math.cos(ry) * .28, Y + 1.65, z + Math.sin(ry) * .28, .05, .3, .05, 0, '#ff8a1c');
      } else if (k < .8) add('crystal', x, Y + .5 * s, z, .35 * s, .8 * s, .35 * s, ry);
      else add('rock', x, Y + .2, z, .7 * s, .45 * s, .7 * s, ry);
    }
    placed++;
  }
  // herbes hautes (deux plans croisés avec une texture transparente)
  if (Q !== 'eco' && theme !== 'glacier') {
    const tg = new THREE.PlaneGeometry(.9, .7); tg.translate(0, .35, 0);
    const g2 = tg.clone(); g2.rotateY(Math.PI / 2);
    const merged = mergeTwo(tg, g2);
    const tm = new THREE.MeshStandardMaterial({ map: texTuft(theme), alphaTest: .5, side: THREE.DoubleSide, roughness: 1 });
    const n = 420, im = new THREE.InstancedMesh(merged, tm, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    let i = 0;
    while (i < n) {
      const a = R() * Math.PI * 2, d = 1.2 + Math.pow(R(), 1.6) * 30;
      const x = cx + Math.cos(a) * ((x1 - x0) / 2 + d), z = cz + Math.sin(a) * ((z1 - z0) / 2 + d);
      if (x > x0 - .6 && x < x1 + .6 && z > z0 - .6 && z < z1 + .6) continue;
      q.setFromAxisAngle(new V(0, 1, 0), R() * 6); const s = .7 + R() * .8;
      m4.compose(new V(x, Y, z), q, new V(s, s, s)); im.setMatrixAt(i++, m4);
    }
    course.add(im);
  }
  // création des InstancedMesh
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color(), up = new V(0, 1, 0);
  for (const k in parts) {
    const p = parts[k]; if (!p.list.length) { p.geo.dispose(); p.mat.dispose(); continue; }
    const im = new THREE.InstancedMesh(p.geo, p.mat, p.list.length);
    p.list.forEach((o, i) => {
      q.setFromAxisAngle(up, o.ry); m4.compose(new V(o.x, o.y, o.z), q, new V(o.sx, o.sy, o.sz)); im.setMatrixAt(i, m4);
      if (o.col || p.list.some(x => x.col)) im.setColorAt(i, col.set(o.col || '#ffffff'));
    });
    im.castShadow = p.shadow; im.receiveShadow = true;
    course.add(im);
  }
}
function mergeTwo(a, b) {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv']) {
    const A = a.attributes[name].array, B = b.attributes[name].array, out = new Float32Array(A.length + B.length);
    out.set(A); out.set(B, A.length); g.setAttribute(name, new THREE.BufferAttribute(out, a.attributes[name].itemSize));
  }
  const n = a.attributes.position.count, ia = a.index.array, ib = b.index.array;
  g.setIndex([...ia, ...Array.from(ib, v => v + n)]);
  return g;
}

/* ---- ambiance : neige / pétales / sable + petites bêtes ---- */
function buildAmbient() {
  if (!scene) return;
  if (ambient) { scene.remove(ambient.points); ambient.points.geometry.dispose(); ambient.points.material.dispose(); ambient = null; }
  if (!G.hole) return;
  const th = G.hole.theme, eco = Q === 'eco';
  const n = th === 'glacier' ? (eco ? 140 : 320) : th === 'prairie' ? (eco ? 40 : 90) : (eco ? 50 : 110);
  const geo = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), data = [];
  const c = dyn.center, R = dyn.size * .8 + 12;
  for (let i = 0; i < n; i++) data.push({ x: c.x + (Math.random() - .5) * R * 2, y: Math.random() * 12, z: c.z + (Math.random() - .5) * R * 2, ph: Math.random() * 6, s: Math.random() });
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const col = th === 'glacier' ? '#ffffff' : th === 'prairie' ? '#ffd1e3' : '#fff3d0';
  const mat = new THREE.PointsMaterial({ color: col, size: th === 'glacier' ? .13 : th === 'prairie' ? .16 : .07, transparent: true, opacity: .9, depthWrite: false, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false;
  scene.add(points);
  ambient = { points, data, th, R };
  // papillons (prairie) ou mouettes (plage)
  if (th === 'prairie' || th === 'plage') {
    const nb = th === 'prairie' ? (eco ? 4 : 8) : (eco ? 3 : 6);
    for (let i = 0; i < nb; i++) {
      const g = new THREE.Group();
      const wingGeo = th === 'prairie' ? new THREE.CircleGeometry(.18, 8) : new THREE.PlaneGeometry(.9, .18);
      const wm = new THREE.MeshStandardMaterial({ color: th === 'prairie' ? ['#ffd23f', '#ff8fb5', '#7fd6ff', '#ffffff'][i % 4] : '#ffffff', side: THREE.DoubleSide, roughness: .8 });
      const l = new THREE.Group(), r = new THREE.Group();
      const lw = new THREE.Mesh(wingGeo, wm), rw = new THREE.Mesh(wingGeo, wm);
      lw.rotation.x = rw.rotation.x = -Math.PI / 2;
      const off = th === 'prairie' ? .18 : .45;
      lw.position.x = -off; rw.position.x = off; l.add(lw); r.add(rw);
      const body = new THREE.Mesh(new THREE.CapsuleGeometry(th === 'prairie' ? .03 : .07, th === 'prairie' ? .2 : .35, 3, 6), new THREE.MeshStandardMaterial({ color: th === 'prairie' ? '#333' : '#dddddd' }));
      body.rotation.x = Math.PI / 2;
      g.add(l, r, body);
      g.userData = { l, r, a: Math.random() * 6, rad: th === 'prairie' ? 3 + Math.random() * dyn.size * .6 : 14 + Math.random() * 20, h: th === 'prairie' ? .6 + Math.random() * 1.5 : 9 + Math.random() * 7, sp: th === 'prairie' ? .25 + Math.random() * .3 : .15 + Math.random() * .1, fl: th === 'prairie' ? 18 : 5, bird: th === 'plage' };
      if (th === 'plage') g.scale.setScalar(1.3);
      course.add(g); creatures.push(g);
    }
  }
}
function updateAmbient(dt, t) {
  if (!ambient) return;
  const pos = ambient.points.geometry.attributes.position.array, c = dyn.center, R = ambient.R;
  ambient.data.forEach((p, i) => {
    if (ambient.th === 'glacier') { p.y -= (.8 + p.s * 1.2) * dt; p.x += Math.sin(t * 1.2 + p.ph) * .4 * dt; }
    else if (ambient.th === 'prairie') { p.x += (.6 + p.s * .6) * dt; p.y += Math.sin(t + p.ph) * .3 * dt - .15 * dt; p.z += Math.cos(t * .7 + p.ph) * .3 * dt; }
    else { p.x += (2.5 + p.s * 2) * dt; p.y = .2 + Math.abs(Math.sin(t * 2 + p.ph)) * .6; }
    if (p.y < -0.6) p.y = 12;
    if (p.y > 12) p.y = 0;
    if (p.x > c.x + R) p.x -= 2 * R;
    pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z;
  });
  ambient.points.geometry.attributes.position.needsUpdate = true;
  for (const g of creatures) {
    const u = g.userData; u.a += u.sp * dt;
    const wob = u.bird ? 0 : Math.sin(t * 2.3 + u.rad) * .8;
    const x = c.x + Math.cos(u.a) * (u.rad + wob), z = c.z + Math.sin(u.a) * (u.rad + wob);
    g.position.set(x, u.h + Math.sin(t * (u.bird ? .8 : 3) + u.rad) * (u.bird ? .8 : .3), z);
    g.rotation.y = -u.a;
    const f = Math.sin(t * u.fl + u.rad) * (u.bird ? .45 : .9);
    u.l.rotation.z = f; u.r.rotation.z = -f;
  }
  for (const s of clouds) { s.userData.a += s.userData.sp * dt; s.position.x = c.x + Math.cos(s.userData.a) * s.userData.d; s.position.z = c.z + Math.sin(s.userData.a) * s.userData.d; }
}

/* ---- balles des autres joueurs (avec leur skin) ---- */
function ghostMesh(id, color, name, skin) {
  let g = ghostMeshes[id];
  const sk = skin || 'classique';
  if (!g) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(BR3, 24, 16), skinMaterial(sk, color));
    m.castShadow = true; scene.add(m);
    const el = document.createElement('div'); el.className = 'ghost-label'; labelsBox.appendChild(el);
    g = ghostMeshes[id] = { m, el, q: new THREE.Quaternion(), lx: null, ly: null, sk };
  } else if (g.sk !== sk) { setBallSkin(g.m, sk, color); g.sk = sk; }
  g.el.textContent = name; g.el.style.borderColor = color;
  return g;
}

/* ---- traînée de la balle, selon celle choisie dans la collection ---- */
function emitTrail(x, y, t) {
  const tr = (typeof P !== 'undefined' && P.trail) || 'classique';
  switch (tr) {
    case 'etoiles': emit(x, y, 4, (Math.random() - .5) * 30, (Math.random() - .5) * 30, 20, 0, .5, Math.random() < .5 ? '#ffe27a' : '#ffffff', 3.4, .9); break;
    case 'bulles': emit(x, y, 4, (Math.random() - .5) * 20, (Math.random() - .5) * 20, 50, -40, .7, '#bff0ff', 2 + Math.random() * 3, .55); break;
    case 'neige': emit(x, y, 6, (Math.random() - .5) * 40, (Math.random() - .5) * 40, 30, 60, .8, '#ffffff', 2.4, .9); break;
    case 'flammes': emit(x, y, 3, (Math.random() - .5) * 20, (Math.random() - .5) * 20, 60 + Math.random() * 60, -80, .35, Math.random() < .5 ? '#ff6a00' : '#ffc400', 3.4, .9); break;
    case 'arcenciel': emit(x, y, 3, 0, 0, 0, 0, .5, `hsl(${(t * 400) % 360},95%,60%)`, 3, .85); break;
    default: emit(x, y, 3, 0, 0, 0, 0, .32, myColorHex(), 2.6, .55);
  }
}

/* ---- particules (un seul nuage de points, rapide sur téléphone) ---- */
function makeParticles(n) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying vec3 vC; varying float vA;
      uniform float scale;
      void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA;
      void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
        gl_FragColor = vec4(vC * (1.15 - r*0.6), vA * smoothstep(0.5, 0.35, r)); }`,
    transparent: true, depthWrite: false
  });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false;
  return { points, geo, n, list: [] };
}
const _col = new THREE.Color();
// x,y = terrain ; h = hauteur (en unités terrain) ; vx,vy,vh = vitesses ; g = gravité
function emit(x, y, h, vx, vy, vh, g, life, color, r, a0 = 1) {
  if (!particles) return;
  if (particles.list.length >= particles.n) particles.list.shift();
  _col.set(color);
  particles.list.push({ x, y, h, vx, vy, vh, g, life, max: life, r: r || 2.5, c: [_col.r, _col.g, _col.b], a0 });
}
function burst(x, y, n, c, spd, life, g = 600, r = 2.5, up) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = spd * (.3 + Math.random() * .8);
    emit(x, y, 6, Math.cos(a) * s, Math.sin(a) * s, (up != null ? up : spd * .5) * (.4 + Math.random() * .9), g, life * (.6 + Math.random() * .6), c, r * (.6 + Math.random() * .8));
  }
}
function ring(x, y, c, r1, life, w) {
  const m = ringPool.find(o => !o.visible) || ringPool[0];
  if (!m) return;
  m.visible = true; m.userData = { life, max: life, r1: r1 * U, x: x * U, z: y * U };
  m.material.color.set(c); m.position.set(x * U, .05, y * U);
}
function shake(m) { G.shakeMag = Math.max(G.shakeMag || 0, m); }
function splash(x, y) {
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, s = 30 + Math.random() * 120;
    emit(x, y, 4, Math.cos(a) * s, Math.sin(a) * s, 200 + Math.random() * 260, 900, .7 + Math.random() * .5, i % 2 ? '#e6f6ff' : '#7cc4f5', 2.5 + Math.random() * 2.5);
  }
  ring(x, y, '#ffffff', 34, .6, 3); ring(x, y, '#cfefff', 60, .9, 2);
}
function confetti() {
  const [cx, cy] = G.hole.cup;
  for (let i = 0; i < 160; i++) {
    const a = Math.random() * Math.PI * 2, s = 40 + Math.random() * 260;
    emit(cx, cy, 10, Math.cos(a) * s, Math.sin(a) * s, 350 + Math.random() * 450, 650, 1.5 + Math.random(), COLORS[i % COLORS.length], 3 + Math.random() * 2.5);
  }
  shake(6);
}
function updateParticles(dt) {
  const L = particles.list, pos = particles.geo.attributes.position.array, col = particles.geo.attributes.color.array,
    size = particles.geo.attributes.size.array, alpha = particles.geo.attributes.alpha.array;
  let j = 0;
  for (let i = 0; i < L.length; i++) {
    const p = L[i]; p.life -= dt;
    if (p.life <= 0) continue;
    p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 2.5 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.vh -= p.g * dt; p.h += p.vh * dt;
    if (p.h < 1 && p.g > 0) { p.h = 1; p.vh *= -.3; p.vx *= .6; p.vy *= .6; }
    L[j++] = p;
  }
  L.length = j;
  for (let i = 0; i < particles.n; i++) {
    if (i < L.length) {
      const p = L[i];
      pos[i * 3] = p.x * U; pos[i * 3 + 1] = p.h * U; pos[i * 3 + 2] = p.y * U;
      col[i * 3] = p.c[0]; col[i * 3 + 1] = p.c[1]; col[i * 3 + 2] = p.c[2];
      size[i] = p.r * 2 * U; alpha[i] = Math.min(1, p.life / Math.min(.35, p.max)) * p.a0;
    } else alpha[i] = 0;
  }
  const a = particles.geo.attributes;
  a.position.needsUpdate = a.color.needsUpdate = a.size.needsUpdate = a.alpha.needsUpdate = true;
  for (const m of ringPool) {
    if (!m.visible) continue;
    const u = m.userData; u.life -= dt;
    if (u.life <= 0) { m.visible = false; continue; }
    const p = 1 - u.life / u.max, r = .2 + (u.r1 - .2) * (1 - Math.pow(1 - p, 3));
    m.scale.setScalar(r); m.material.opacity = (1 - p) * .9;
  }
}

/* ---- ambiance (neige, pétales, sable) ---- */

/* ---- textes flottants et étiquettes des potes (HTML au-dessus de la 3D) ---- */
const labelsBox = $('#labels');
const floats = [];
function floatText(x, y, txt, c) {
  const el = document.createElement('div'); el.className = 'float-txt'; el.textContent = txt; el.style.color = c;
  labelsBox.appendChild(el);
  floats.push({ x, y, el, born: performance.now() });
}
function screenOf(x3, y3, z3) {
  tmpV.set(x3, y3, z3).project(camera);
  const r = cv.getBoundingClientRect();
  return { x: (tmpV.x * .5 + .5) * r.width, y: (-tmpV.y * .5 + .5) * r.height, vis: tmpV.z < 1 };
}
function updateLabels() {
  const now = performance.now();
  for (let i = floats.length - 1; i >= 0; i--) {
    const f = floats[i], age = (now - f.born) / 1000;
    if (age > 1.4) { f.el.remove(); floats.splice(i, 1); continue; }
    const s = screenOf(f.x * U, 1 + age * 1.6, f.y * U);
    f.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-50%) scale(${age < .18 ? .5 + age / .18 * .7 : 1.2 - Math.min(.2, age - .18)})`;
    f.el.style.opacity = Math.min(1, 1.4 - age);
  }
}

/* ---- balles des autres joueurs ---- */
function clearGhostMeshes() {
  for (const id in ghostMeshes) { const g = ghostMeshes[id]; scene.remove(g.m); g.m.geometry.dispose(); g.m.material.map.dispose(); g.m.material.dispose(); g.el.remove(); delete ghostMeshes[id]; }
}

/* ---- caméra ---- */
const cam = { yaw: -Math.PI / 2, pitch: .5, dist: 9, target: new V(), tYaw: -Math.PI / 2, tPitch: .5, tDist: 9, tTarget: new V(), overview: false, introUntil: 0 };
function angTo(a, b) { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; }
function faceCup() {
  if (!G.ball || !G.hole) return;
  cam.tYaw = Math.atan2(G.hole.cup[1] - G.ball.y, G.hole.cup[0] - G.ball.x);
}
function cameraIntro() {
  const c = dyn.center;
  cam.overview = false;
  // départ : haut au-dessus du trou, puis plongée derrière la balle
  cam.target.set(G.hole.cup[0] * U, 0, G.hole.cup[1] * U);
  cam.dist = dyn.size * 1.25 + 6; cam.pitch = 1.25;
  cam.yaw = Math.atan2(G.hole.cup[1] - G.hole.start[1], G.hole.cup[0] - G.hole.start[0]);
  faceCup(); cam.tPitch = .76; cam.tDist = 16;
  cam.introUntil = performance.now() + 1800;
  $('#btnView').classList.remove('on');
}
function onBallStopped() { if (!cam.overview) faceCup(); }
function toggleOverview() {
  cam.overview = !cam.overview;
  $('#btnView').classList.toggle('on', cam.overview);
  if (!cam.overview) { cam.tPitch = .76; cam.tDist = 16; }
}
function updateCamera(dt) {
  if (!G.ball) return;
  const now = performance.now(), intro = now < cam.introUntil;
  const b = G.ball;
  if (cam.overview) {
    cam.tTarget.copy(dyn.center); cam.tPitch = 1.18; cam.tDist = dyn.size * 1.05 + 5;
  } else {
    const fwd = G.moving ? 1 : 3.2;
    cam.tTarget.set(b.x * U + Math.cos(cam.tYaw) * fwd, 0, b.y * U + Math.sin(cam.tYaw) * fwd);
  }
  const k = 1 - Math.exp(-dt * (intro ? 1.9 : 5));
  cam.target.lerp(cam.tTarget, k);
  cam.yaw += angTo(cam.yaw, cam.tYaw) * k;
  cam.pitch += (cam.tPitch - cam.pitch) * k;
  cam.dist += (cam.tDist - cam.dist) * k;
  const cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch);
  const sm = (G.shakeMag || 0) * U * .6;
  camera.position.set(
    cam.target.x - Math.cos(cam.yaw) * cam.dist * cp + (Math.random() - .5) * sm,
    cam.target.y + cam.dist * sp + (Math.random() - .5) * sm,
    cam.target.z - Math.sin(cam.yaw) * cam.dist * cp + (Math.random() - .5) * sm);
  camera.lookAt(cam.target.x, cam.target.y + .3, cam.target.z);
}

function fit() {}
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }
function resize() {
  if (!initGL()) return;
  const r = cv.getBoundingClientRect();
  if (!r.width) return;
  renderer.setPixelRatio(Q === 'eco' ? Math.min(window.devicePixelRatio || 1, 1.25) : Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / r.height; camera.updateProjectionMatrix();
  particles.points.material.uniforms.scale.value = r.height * renderer.getPixelRatio() / (2 * Math.tan(camera.fov * Math.PI / 360));
}
window.addEventListener('resize', resize);

/* ---- image par image ---- */
const ballQ = new THREE.Quaternion(), _q = new THREE.Quaternion(), _axis = new V();
let lastBX = null, lastBY = null;
function rollQuat(q, dx, dy) {
  const d = Math.hypot(dx, dy);
  if (d < 1e-4) return;
  _axis.set(dy / d, 0, -dx / d);
  _q.setFromAxisAngle(_axis, d / BALL_R);
  q.premultiply(_q);
}
function render(dt) {
  if (!renderer || !G.hole || !course) return;
  const t = simTime(), now = performance.now(), h = G.hole, b = G.ball;
  updateCamera(dt);
  // eau, pentes, portails, obstacles
  for (const wm of dyn.water) wm.uniforms.time.value = t;
  sky.position.copy(camera.position);
  if (dyn.foam) dyn.foam.material.opacity = .55 + Math.sin(t * 1.3) * .3;
  watchFps(dt);
  for (const s of dyn.slopes) s.tex.offset.x = -t * (s.boost ? 2.2 : .6);
  for (const p of dyn.portals) { p.disc.rotation.z = t * 2.5 * p.dir; p.torus.position.y = .06 + Math.sin(t * 3) * .05; p.beam.material.opacity = .4 + Math.sin(t * 4 + p.dir) * .15; p.beam.rotation.y = t * p.dir; }
  for (const d of dyn.movers) {
    const st = moverState(d.m, t);
    if (d.m.type === 'slide') d.g.position.set((st.x + d.m.w / 2) * U, 0, (st.y + d.m.h / 2) * U);
    else d.rot.rotation.y = -st.ang;
  }
  for (const d of dyn.bumpers) {
    const f = d.bp.flash || 0;
    d.mat.emissiveIntensity = f * 1.5; d.g.scale.set(1 + f * .15, 1 - f * .1, 1 + f * .15);
    d.halo.material.opacity = f * .9; d.halo.scale.setScalar(1 + (1 - f) * .4);
  }
  // drapeau qui flotte (+ saut quand la balle tombe)
  if (flag) {
    const cl = flag.userData.cloth, base = cl.userData.base, pa = cl.geometry.attributes.position;
    for (let i = 0; i < pa.count; i++) {
      const x = base[i * 3];
      pa.setZ(i, Math.sin(t * 6 - x * 3.2) * .16 * (x / 1.5));
    }
    pa.needsUpdate = true; cl.geometry.computeVertexNormals();
    const pop = G.flagPop ? Math.max(0, Math.sin(Math.min(1, (now - G.flagPop) / 650) * Math.PI)) * 1.2 : 0;
    flag.position.y = pop;
    const near = b && !G.sunk && Math.hypot(b.x - h.cup[0], b.y - h.cup[1]) < 60;
    cl.material.opacity = near ? .45 : 1; cl.material.transparent = near;
  }
  // ma balle
  if (b) {
    if (G.teleported) { lastBX = b.x; lastBY = b.y; G.teleported = false; }
    if (lastBX != null) rollQuat(ballQ, b.x - lastBX, b.y - lastBY);
    lastBX = b.x; lastBY = b.y;
    ballMesh.quaternion.copy(ballQ);
    if (G.sunk) {
      const kk = Math.min(1, (now - G.sunk) / 450);
      const [fx0, fy0] = G.sinkFrom, [hx, hy] = h.cup;
      const d0 = Math.hypot(fx0 - hx, fy0 - hy), a0 = Math.atan2(fy0 - hy, fx0 - hx), a = a0 + kk * Math.PI * 2.2, rad = d0 * (1 - kk);
      ballMesh.position.set((hx + Math.cos(a) * rad) * U, BR3 - kk * kk * 1.3, (hy + Math.sin(a) * rad) * U);
      ballMesh.visible = kk < 1;
    } else {
      ballMesh.visible = !G.done;
      ballMesh.position.set(b.x * U, BR3, b.y * U);
    }
  }
  // visée
  const canShoot = b && !G.moving && !G.done && !G.sunk && S && S.phase === 'play';
  if (G.aim && G.aim.power > .03 && canShoot) {
    const { dx, dy, power } = G.aim, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
    const len = (40 + power * 280) * U, col = new THREE.Color().setHSL((120 - 120 * power) / 360, .9, .58);
    aimGroup.visible = true;
    const march = (t * 3.5) % .8;
    aimGroup.children.forEach((m, i) => {
      if (m === aimGroup.userData.head) return;
      const s = 1.1 + march + i * .8;
      m.visible = s < len;
      m.position.set(b.x * U + ux * s, .04, b.y * U + uy * s);
      m.material.color.copy(col); m.material.opacity = 1 - s / len * .5;
      m.scale.setScalar(1 - s / len * .5);
    });
    const hd = aimGroup.userData.head;
    hd.position.set(b.x * U + ux * (len + .4), .25, b.y * U + uy * (len + .4));
    hd.rotation.set(0, -Math.atan2(uy, ux), 0);
    hd.children[0].material.color.copy(col);
    hd.scale.setScalar(1 + Math.sin(t * 14) * .1 * power);
    powerRing.visible = true;
    powerRing.geometry.dispose();
    powerRing.geometry = new THREE.RingGeometry(1.05, 1.3, 48, 1, Math.PI / 2, Math.PI * 2 * power);
    powerRing.position.set(b.x * U, .05, b.y * U);
    powerRing.material.color.copy(col);
  } else { aimGroup.visible = false; powerRing.visible = false; }
  $('#aimHint').classList.toggle('show', !!(canShoot && !G.aim && !cam.overview && !hintDone && now > cam.introUntil));
  // potes
  const seen = {};
  if (S) for (const id in ghosts) {
    const g = ghosts[id], p = S.players[id];
    if (!p || p.gone || g.c !== G.cur || g.k || p.scores[G.cur] != null) continue;
    const gm = ghostMesh(id, p.color, p.name, p.skin);
    if (gm.lx != null) rollQuat(gm.q, g.x - gm.lx, g.y - gm.ly);
    gm.lx = g.x; gm.ly = g.y;
    gm.m.quaternion.copy(gm.q); gm.m.position.set(g.x * U, BR3, g.y * U); gm.m.visible = true;
    const s = screenOf(g.x * U, BR3 * 2 + .5, g.y * U);
    gm.el.style.display = s.vis ? 'block' : 'none';
    gm.el.style.transform = `translate(${s.x}px,${s.y}px) translate(-50%,-100%)`;
    seen[id] = 1;
  }
  for (const id in ghostMeshes) if (!seen[id]) { ghostMeshes[id].m.visible = false; ghostMeshes[id].el.style.display = 'none'; }
  updateParticles(dt);
  updateAmbient(dt, t);
  updateLabels();
  renderer.render(scene, camera);
  // fondu d'entrée
  const e = clamp((now - G.introAt) / 600, 0, 1);
  $('#fade').style.opacity = 1 - e;
  $('#waitMsg').classList.toggle('show', !!(G.done && S && S.phase === 'play'));
}

let lastFrame = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000); lastFrame = now;
  if ($('#game').classList.contains('active')) { tickKeys(dt); update(dt); render(dt); }
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

/* ---------------- Contrôles ----------------
   Tactile :
   - doigt posé près de la balle : on tire en arrière pour viser (comme un lance-pierre)
   - doigt posé ailleurs : on fait tourner la caméra ; deux doigts : zoom
   Souris :
   - clic gauche n'importe où + tirer vers l'arrière : viser et doser, relâcher : frapper
   - clic droit (ou clic molette) + glisser : tourner la caméra ; molette : zoom
   - clic droit ou Échap pendant la visée : annuler
   Clavier :
   - ← → (ou Q D) : tourner la caméra ; ↑ ↓ (ou Z S) : incliner
   - Espace maintenu : la jauge de puissance monte et descend, relâcher pour frapper
   - V : vue d'ensemble ; Échap : menu */
const pointers = new Map();
let drag = null, pinch = null;
const ray = new THREE.Raycaster(), groundPlane = new THREE.Plane(new V(0, 1, 0), 0), _hit = new V(), _ndc = new THREE.Vector2();
const finePointer = window.matchMedia && window.matchMedia('(pointer: fine)').matches;
const MOUSE_DRAG = 220;   // distance (en pixels) pour une frappe à pleine puissance à la souris
function groundPoint(e) {
  const r = cv.getBoundingClientRect();
  _ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(_ndc, camera);
  return ray.ray.intersectPlane(groundPlane, _hit) ? [_hit.x / U, _hit.z / U] : null;
}
function canAim() { return G.ball && !G.moving && !G.done && !G.sunk && S && S.phase === 'play'; }
function setCursor(c) { cv.style.cursor = c; }
// glissé de la souris (en pixels écran) -> direction de tir sur le terrain, selon l'angle de la caméra
function mouseAim(dxs, dys) {
  const fx = Math.cos(cam.yaw), fy = Math.sin(cam.yaw);     // « devant » vu par la caméra
  const rx = -fy, ry = fx;                                  // « à droite » à l'écran
  // on tire à l'opposé du glissé : tirer vers le bas = frapper vers l'avant
  return { dx: -rx * dxs + fx * dys, dy: -ry * dxs + fy * dys };
}
function cancelAim() { if (drag && drag.mode === 'aim') { drag = null; G.aim = null; setCursor('grab'); } kb.charging = false; hideDragLine(); }
// trait affiché à l'écran entre le point de clic et la souris (repère visuel du « lance-pierre »)
const dragLine = $('#dragLine');
function showDragLine(x0, y0, x1, y1, power) {
  const r = cv.getBoundingClientRect(), L = Math.hypot(x1 - x0, y1 - y0);
  dragLine.style.display = 'block';
  dragLine.style.left = (x0 - r.left) + 'px'; dragLine.style.top = (y0 - r.top) + 'px';
  dragLine.style.width = L + 'px';
  dragLine.style.transform = `rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`;
  dragLine.style.setProperty('--c', `hsl(${120 - 120 * power},90%,58%)`);
  dragLine.dataset.p = Math.round(power * 100) + ' %';
  const lab = dragLine.querySelector('span'); lab.textContent = dragLine.dataset.p;
  lab.style.transform = `rotate(${-Math.atan2(y1 - y0, x1 - x0)}rad)`;
}
function hideDragLine() { if (dragLine) dragLine.style.display = 'none'; }

cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  audio();
  if (!camera) return;
  // souris : clic droit pendant la visée = annuler
  if (e.pointerType === 'mouse' && e.button === 2 && drag && drag.mode === 'aim') { cancelAim(); return; }
  if (drag && e.pointerType === 'mouse') return;
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    drag = null; G.aim = null;
    const [a, b] = [...pointers.values()];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), dist: cam.tDist };
    return;
  }
  if (e.pointerType === 'mouse') {
    if (e.button === 0 && canAim() && !cam.overview) {
      drag = { id: e.pointerId, mode: 'aim', mouse: true, sx: e.clientX, sy: e.clientY };
      G.aim = { dx: Math.cos(cam.yaw), dy: Math.sin(cam.yaw), power: 0 };
      setCursor('grabbing');
    } else {
      drag = { id: e.pointerId, mode: 'orbit', lx: e.clientX, ly: e.clientY };
      setCursor('move');
    }
    return;
  }
  const r = cv.getBoundingClientRect();
  const bs = G.ball ? screenOf(G.ball.x * U, BR3, G.ball.y * U) : null;
  const near = bs && Math.hypot(e.clientX - r.left - bs.x, e.clientY - r.top - bs.y) < Math.max(70, r.width * .2);
  if (near && canAim() && !cam.overview) {
    drag = { id: e.pointerId, mode: 'aim', sx: e.clientX, sy: e.clientY };
    G.aim = { dx: Math.cos(cam.yaw), dy: Math.sin(cam.yaw), power: 0 };
  } else {
    drag = { id: e.pointerId, mode: 'orbit', lx: e.clientX, ly: e.clientY };
  }
});
cv.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) {
    if (e.pointerType === 'mouse' && !drag) setCursor(canAim() && !cam.overview ? 'grab' : 'default');
    return;
  }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pointers.size >= 2) {
    const [a, b] = [...pointers.values()], d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.tDist = clamp(pinch.dist * pinch.d / Math.max(20, d), 4, 45);
    return;
  }
  if (!drag || e.pointerId !== drag.id) return;
  if (drag.mode === 'orbit') {
    const dx = e.clientX - drag.lx, dy = e.clientY - drag.ly;
    drag.lx = e.clientX; drag.ly = e.clientY;
    cam.tYaw += dx * .009; cam.yaw += dx * .009;
    cam.tPitch = clamp(cam.tPitch + dy * .005, .18, 1.4);
    return;
  }
  const dxs = e.clientX - drag.sx, dys = e.clientY - drag.sy, L = Math.hypot(dxs, dys);
  if (drag.mouse) {
    if (L < 4) return;
    const d = mouseAim(dxs, dys), pw = Math.min(1, L / MOUSE_DRAG);
    G.aim = { dx: d.dx, dy: d.dy, power: pw };
    showDragLine(drag.sx, drag.sy, e.clientX, e.clientY, pw);
    return;
  }
  const gp = groundPoint(e);
  if (gp && G.ball) {
    const dx = G.ball.x - gp[0], dy = G.ball.y - gp[1];
    if (Math.hypot(dx, dy) > 2) G.aim = { dx, dy, power: Math.min(1, L / MAX_DRAG) };
  } else if (G.aim) G.aim.power = Math.min(1, L / MAX_DRAG);
});
function endPointer(e, cancel) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (e.pointerType === 'mouse') setCursor(canAim() ? 'grab' : 'default');
  hideDragLine();
  if (d.mode !== 'aim') return;
  const a = G.aim; G.aim = null;
  if (!cancel && a && a.power > 0.04 && canAim()) shoot(a.dx, a.dy, a.power);
}
cv.addEventListener('pointerup', e => endPointer(e, false));
cv.addEventListener('pointercancel', e => endPointer(e, true));
cv.addEventListener('wheel', e => { cam.tDist = clamp(cam.tDist * (1 + Math.sign(e.deltaY) * .1), 4, 45); e.preventDefault(); }, { passive: false });
$('#btnView').onclick = toggleOverview;

/* ---- clavier ---- */
const kb = { keys: new Set(), charging: false, t: 0 };
const KEY_MAP = { ArrowLeft: 'l', KeyA: 'l', KeyQ: 'l', ArrowRight: 'r', KeyD: 'r', ArrowUp: 'u', KeyW: 'u', KeyZ: 'u', ArrowDown: 'd', KeyS: 'd' };
function gameActive() { return $('#game').classList.contains('active') && !$('#modal').classList.contains('show'); }
window.addEventListener('keydown', e => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'Escape') {
    if (drag || kb.charging) { cancelAim(); G.aim = null; return; }
    if (window.handleBack) window.handleBack();
    return;
  }
  if (!gameActive()) return;
  if (KEY_MAP[e.code]) { kb.keys.add(KEY_MAP[e.code]); e.preventDefault(); }
  if (e.code === 'KeyV') toggleOverview();
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat && !kb.charging && canAim() && !cam.overview && !drag) { audio(); kb.charging = true; kb.t = 0; }
  }
});
window.addEventListener('keyup', e => {
  if (KEY_MAP[e.code]) kb.keys.delete(KEY_MAP[e.code]);
  if (e.code === 'Space' && kb.charging) {
    kb.charging = false;
    const a = G.aim; G.aim = null;
    if (a && a.power > 0.04 && canAim()) shoot(a.dx, a.dy, a.power);
  }
});
window.addEventListener('blur', () => { kb.keys.clear(); if (kb.charging) { kb.charging = false; G.aim = null; } });
// appelé à chaque image
function tickKeys(dt) {
  if (!camera || !gameActive()) return;
  const k = kb.keys;
  if (k.has('l')) { cam.tYaw -= 1.8 * dt; cam.yaw -= 1.8 * dt; }
  if (k.has('r')) { cam.tYaw += 1.8 * dt; cam.yaw += 1.8 * dt; }
  if (k.has('u')) cam.tPitch = clamp(cam.tPitch - 1.1 * dt, .18, 1.4);
  if (k.has('d')) cam.tPitch = clamp(cam.tPitch + 1.1 * dt, .18, 1.4);
  if (kb.charging) {
    if (!canAim()) { kb.charging = false; G.aim = null; return; }
    kb.t += dt;
    const ph = (kb.t / 1.6) % 2, power = ph < 1 ? ph : 2 - ph;   // la jauge monte puis redescend
    G.aim = { dx: Math.cos(cam.yaw), dy: Math.sin(cam.yaw), power: Math.max(.02, power) };
  }
}
// texte d'aide adapté à l'appareil
if (finePointer) $('#aimHint').innerHTML = 'Clic gauche et tire vers l’arrière, puis relâche pour frapper<br><small>Clic droit + glisser : caméra · Molette : zoom · Espace : jauge · ← → : tourner · V : vue d’ensemble</small>';
