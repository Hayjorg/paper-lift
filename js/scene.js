// 3D drawing for Paper Lift with three.js: sky, ground, scenery, updraft columns, balloons,
// paper planes, trails and little effects, and one chase camera per player (split screen in co-op).
// Everything is built from simple shapes and small canvas textures, so the look is all ours.
import * as THREE from '../vendor/three.module.min.js?v=1798518886';
import { PLAYER_COLORS } from './data.js?v=1798518886';
import { inPoly, hitBuilding } from './town.js?v=1798518886';

export const THEMES = {
  yard: { top: '#5fb4f2', horizon: '#dff4ff', fog: '#cfeafc', ground: '#78c25d', ground2: '#69b04f', sun: '#fff4c2', hemi: ['#ffffff', '#7fb36a'], prop: 'yard' },
  barn: { top: '#f0a45c', horizon: '#ffeccc', fog: '#f9dcb0', ground: '#d6ad55', ground2: '#c79d47', sun: '#fff1b8', hemi: ['#fff2dc', '#b38a45'], prop: 'barn' },
  town: { top: '#7da6ec', horizon: '#f2eeff', fog: '#dfe2f6', ground: '#94a66c', ground2: '#84965d', sun: '#fffbe6', hemi: ['#ffffff', '#8b9a6a'], prop: 'town' },
  city: { top: '#2f3b85', horizon: '#ffad84', fog: '#c98c8a', ground: '#4f5468', ground2: '#5b6177', sun: '#ffd7a8', hemi: ['#ffd9c0', '#3b3f55'], prop: 'city' },
  sea:  { top: '#4fb2f0', horizon: '#e3f7ff', fog: '#cdeeff', ground: '#2f86c8', ground2: '#3d95d6', sun: '#fffbe0', hemi: ['#ffffff', '#2f6f9e'], prop: 'sea', water: true },
};
const BITS = { grill: '#9a9a9a', patio: '#ffe7a3', dryer: '#ffffff', field: '#e0b65c', hay: '#f1d36a', silo: '#f6efd8', lot: '#ffd98a', chimney: '#a0a0a0', vent: '#ffffff', grate: '#e6ecff', stack: '#ffffff', ridge: '#ffffff', spout: '#dff6ff', rocks: '#ffffff' };

function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const softDot = () => canvasTex(64, 64, (g, w) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, w, w); });

export function createScene(canvas, { renderer: makeRenderer } = {}) {
  const renderer = makeRenderer ? makeRenderer(canvas) : new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  if (renderer.setPixelRatio) renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight('#ffffff', '#88aa77', 1.6); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(-0.6, 1, -0.4); scene.add(sun);
  scene.fog = new THREE.Fog('#cfeafc', 160, 700);

  // sky dome with a soft gradient; it follows whichever camera is drawing
  const skyGeo = new THREE.SphereGeometry(900, 24, 12), skyCol = new Float32Array(skyGeo.attributes.position.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCol, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10; scene.add(sky);
  const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#fff4c2', fog: false, depthWrite: false, transparent: true })); sunSprite.scale.set(160, 160, 1); scene.add(sunSprite);

  // clouds: soft sprites scattered high up, moved along as you fly
  const cloudTex = canvasTex(256, 128, (g) => { g.fillStyle = '#fff'; for (const [x, y, r] of [[70, 80, 40], [120, 60, 52], [175, 78, 42], [130, 90, 40]]) { const rg = g.createRadialGradient(x, y, r * 0.4, x, y, r); rg.addColorStop(0, 'rgba(255,255,255,1)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  const clouds = []; let cloudR = 700;
  for (let i = 0; i < 46; i++) { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloudTex, transparent: true, depthWrite: false, opacity: 0.9 })); const s = 60 + Math.random() * 80; m.scale.set(s, s * 0.5, 1); m.position.set((Math.random() - 0.3) * 1400, 70 + Math.random() * 120, (Math.random() - 0.5) * 1400); scene.add(m); clouds.push(m); }

  // ground: one big tiled plane that follows the cameras; its texture offset keeps it fixed in the world
  let groundTex = null;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), new THREE.MeshLambertMaterial({ color: '#ffffff' }));
  ground.rotation.x = -Math.PI / 2; scene.add(ground);
  const TILE = 24;

  // distance rings around the launch spot, and the best distance in gold
  const rings = new THREE.Group(); scene.add(rings);
  const ringMat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
  const bestMat = new THREE.MeshBasicMaterial({ color: '#ffcc33', transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false });
  for (let r = 50; r <= 1500; r += 50) { const m = new THREE.Mesh(new THREE.RingGeometry(r - 0.25 - (r % 100 ? 0 : 0.25), r + 0.25 + (r % 100 ? 0 : 0.25), 160), ringMat); m.rotation.x = -Math.PI / 2; m.position.y = 0.06; rings.add(m);
    if (r % 100 === 0) { const s = textSprite(r + ' m', '#ffffff'); s.position.set(r, 1.6, 0); s.scale.set(6, 3, 1); rings.add(s); } }
  const bestRing = new THREE.Mesh(new THREE.RingGeometry(0.999, 1, 200), bestMat); bestRing.rotation.x = -Math.PI / 2; bestRing.position.y = 0.08; bestRing.visible = false; scene.add(bestRing);
  const bestFlag = makeFlag(); bestFlag.visible = false; scene.add(bestFlag);

  // shared shapes and paint
  const geo = {
    box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 14), cone: new THREE.ConeGeometry(0.5, 1, 10), roof: prism(),
    ball: new THREE.SphereGeometry(1, 16, 12), col: new THREE.CylinderGeometry(1, 1, 1, 28, 1, true), disc: new THREE.CircleGeometry(1, 24), ico: new THREE.IcosahedronGeometry(1, 0),
  };
  const mats = new Map();
  const mat = (c, extra) => { const k = c + (extra ? JSON.stringify(extra) : ''); if (!mats.has(k)) { const m = new THREE.MeshLambertMaterial(Object.assign({ color: c }, extra)); m.userData.shared = true; mats.set(k, m); } return mats.get(k); };
  const windowTex = canvasTex(64, 128, (g, w, h) => { g.fillStyle = '#2c335c'; g.fillRect(0, 0, w, h); for (let y = 6; y < h; y += 14) for (let x = 6; x < w; x += 14) { g.fillStyle = Math.random() < 0.55 ? '#ffd68c' : '#41497a'; g.fillRect(x, y, 7, 8); } }, true);

  // updraft column texture: rising chevrons
  const chevTex = canvasTex(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 9; g.lineCap = 'round';
    for (let y = 40; y < h; y += 90) { g.beginPath(); g.moveTo(24, y + 26); g.lineTo(64, y); g.lineTo(104, y + 26); g.stroke(); }
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,.0)'); gr.addColorStop(0.5, 'rgba(255,255,255,.18)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }, true);
  const dotTex = softDot();

  const objs = new Map(); // world item id -> Object3D
  let theme = THEMES.yard, spot = null, launch = null;

  function setSpot(sp, town = null) {
    spot = sp; theme = THEMES[sp.theme] || THEMES.yard;
    // over a real town the ground is land, whatever the launch spot's own look
    if (town) theme = Object.assign({}, theme, { ground: '#86b465', ground2: '#79a85a', water: false, prop: theme.prop === 'city' ? 'town' : theme.prop });
    for (const [id, o] of objs) { scene.remove(o); disposeGroup(o); } objs.clear();
    const top = new THREE.Color(theme.top), hor = new THREE.Color(theme.horizon), pos = skyGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const f = Math.max(0, pos.getY(i) / 900); const c = hor.clone().lerp(top, Math.pow(f, 0.6)); skyCol.set([c.r, c.g, c.b], i * 3); }
    skyGeo.attributes.color.needsUpdate = true;
    scene.fog.color.set(theme.fog);
    hemi.color.set(theme.hemi[0]); hemi.groundColor.set(theme.hemi[1]);
    sunSprite.material.color.set(theme.sun);
    for (const c of clouds) c.material.color.set(theme.prop === 'city' ? '#ffd2c4' : '#ffffff');
    if (groundTex) groundTex.dispose();
    groundTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = theme.ground; g.fillRect(0, 0, w, h);
      if (theme.water) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 4; for (let y = 20; y < h; y += 64) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x / w * Math.PI * 4) * 8); g.stroke(); } }
      else if (theme.prop === 'city') { g.fillStyle = theme.ground2; g.fillRect(0, 0, w, 40); g.fillStyle = 'rgba(255,230,150,.7)'; for (let x = 10; x < w; x += 64) g.fillRect(x, 18, 32, 5); }
      else { for (let i = 0; i < 900; i++) { g.fillStyle = Math.random() < 0.5 ? theme.ground2 : 'rgba(255,255,255,.08)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 5); } g.fillStyle = 'rgba(0,0,0,.05)'; g.fillRect(0, 0, w, 128); }
    }, true);
    groundTex.repeat.set(2400 / TILE, 2400 / TILE);
    ground.material.map = groundTex; ground.material.needsUpdate = true;
    if (launch) { scene.remove(launch); disposeGroup(launch); }
    launch = sp.onRoof ? makeRoofDeck(sp) : makeLaunch(sp); scene.add(launch);
    if (townGroup) { scene.remove(townGroup); disposeGroup(townGroup, true); townGroup = null; labels.length = 0; }
    if (town) { townGroup = buildTown(town); scene.add(townGroup); }
  }

  /* ---------- a real town ---------- */
  let townGroup = null;
  // one window bay, 4 m wide and 3.2 m tall; the wall's own color tints it
  const facadeTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.06)'; for (let y = 0; y < h; y += 8) g.fillRect(0, y, w, 1);
    g.fillStyle = '#5d7590'; g.fillRect(30, 30, 68, 60);
    g.fillStyle = '#8fb0cc'; g.fillRect(34, 34, 28, 52); g.fillStyle = '#7d9dba'; g.fillRect(66, 34, 28, 52);
    g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(36, 36, 8, 30);
    g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(26, 92, 76, 5);
  }, true);
  // houses: siding, one smaller window per bay, a darker band at the foot
  const houseTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.09)'; for (let y = 4; y < h; y += 10) g.fillRect(0, y, w, 2);
    g.fillStyle = '#ffffff'; g.fillRect(40, 34, 48, 48); g.fillStyle = '#6f8aa6'; g.fillRect(44, 38, 40, 40);
    g.fillStyle = '#ffffff'; g.fillRect(62, 38, 4, 40); g.fillRect(44, 56, 40, 4);
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(46, 40, 6, 14);
  }, true);
  // brick: courses of brick with a tall window per bay (apartments, schools, churches)
  const brickTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let y = 0, r = 0; y < h; y += 6, r++) for (let x = (r % 2) * 8 - 8; x < w; x += 16) { g.fillStyle = `rgba(0,0,0,${0.04 + ((x * 7 + y * 3) % 5) * 0.015})`; g.fillRect(x + 1, y + 1, 14, 4); }
    g.fillStyle = 'rgba(0,0,0,.18)'; for (let y = 0; y < h; y += 6) g.fillRect(0, y, w, 1);
    g.fillStyle = '#e8e2d6'; g.fillRect(38, 26, 52, 70); g.fillStyle = '#58708a'; g.fillRect(42, 30, 44, 62);
    g.fillStyle = '#e8e2d6'; g.fillRect(62, 30, 4, 62); g.fillStyle = 'rgba(255,255,255,.45)'; g.fillRect(44, 32, 8, 26);
  }, true);
  // shop: a storefront window with an awning band, plain wall above
  const shopTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.05)'; for (let y = 0; y < h; y += 12) g.fillRect(0, y, w, 1);
    g.fillStyle = '#3e5267'; g.fillRect(6, 40, 116, 82); g.fillStyle = '#6d8aa6'; g.fillRect(10, 44, 50, 74); g.fillRect(66, 44, 52, 74);
    g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(12, 46, 10, 40); g.fillRect(68, 46, 10, 40);
    g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 30, w, 10);
  }, true);
  // big box store: long plain panels with a dark band near the top
  const bigboxTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(0,0,0,.07)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h);
    g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(0, 8, w, 10);
  }, true);
  // industrial: corrugated metal ribs and a strip of high windows
  const metalTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) { g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x, 0, 3, h); g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(x + 4, 0, 1, h); }
    g.fillStyle = '#6a7f94'; g.fillRect(0, 14, w, 12);
  }, true);
  // glass towers: a tight grid of tinted panes
  const glassTex = canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) for (let y = 0; y < h; y += 64) { g.fillStyle = '#6f8ba5'; g.fillRect(x + 3, y + 6, 26, 52); g.fillStyle = 'rgba(255,255,255,.25)'; g.fillRect(x + 5, y + 8, 6, 30); }
  }, true);
  const WALL_TEX = { block: facadeTex, house: houseTex, brick: brickTex, shop: shopTex, bigbox: bigboxTex, industrial: metalTex, glass: glassTex };
  const roofTex = canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, true);
  // a line moved sideways by d meters (for the two rails of a track)
  function offset(pts, d) {
    return pts.map((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d]; });
  }
  // a name tag that always faces the camera: dark for streets, light for places
  function labelSprite(text, kind) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), fs = 44;
    g.font = `600 ${fs}px system-ui, sans-serif`; const tw = Math.ceil(g.measureText(text).width);
    c.width = tw + 56; c.height = fs + 30;
    const street = kind === 'street', rail = kind === 'rail';
    g.fillStyle = street ? 'rgba(38,44,54,.86)' : rail ? 'rgba(90,74,60,.88)' : 'rgba(255,255,255,.92)';
    const r = c.height / 2; g.beginPath(); g.moveTo(r, 0); g.lineTo(c.width - r, 0); g.arc(c.width - r, r, r, -Math.PI / 2, Math.PI / 2); g.lineTo(r, c.height); g.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); g.fill();
    if (!street && !rail) { g.fillStyle = { park: '#4f9a45', water: '#3d8fd6', school: '#c0603f', church: '#7a5ea8', shop: '#e0893a', campus: '#c0603f', place: '#ff6b5e' }[kind] || '#5b6b7d'; g.beginPath(); g.arc(28, r, 9, 0, 7); g.fill(); }
    g.font = `600 ${fs}px system-ui, sans-serif`; g.textBaseline = 'middle'; g.fillStyle = street || rail ? '#ffffff' : '#25303b';
    g.fillText(text, street || rail ? 28 : 44, r + 2);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    // a steady size on screen, so a name far down the street is as easy to read as one close by
    const m = new THREE.SpriteMaterial({ map: t, depthWrite: false, transparent: true, sizeAttenuation: false });
    const sp = new THREE.Sprite(m), hgt = street ? 0.04 : 0.045; sp.scale.set(hgt * c.width / c.height, hgt, 1); sp.renderOrder = 2;
    labels.push(sp); sp.userData.label = true;
    return sp;
  }
  const labels = []; let V_labT = -1;
  function addLabels(T, piece, grp) {
    const placed = T.labelsAt || (T.labelsAt = new Map());
    const room = (name, x, z, gap) => { const list = placed.get(name) || []; if (list.some(([a, b]) => Math.hypot(a - x, b - z) < gap)) return false; list.push([x, z]); placed.set(name, list); return true; };
    const put = (text, kind, x, y, z) => { const sp = labelSprite(text, kind); sp.position.set(x, y, z); grp.add(sp); };
    // streets: at the middle of long stretches, again every 260 m along the same name
    for (const r of [...piece.roads, ...(piece.rails || []), ...(piece.rivers || [])]) {
      if (!r.name) continue;
      const kind = piece.rails && piece.rails.includes(r) ? 'rail' : piece.rivers && piece.rivers.includes(r) ? 'water' : 'street';
      let run = 0;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0);
        if (L > 30 || run > 60) { const x = (x0 + x1) / 2, z = (z0 + z1) / 2; if (Math.hypot(x, z) > 15 && room(r.name, x, z, 260)) put(r.name, kind, x, kind === 'street' ? 13 : 14, z); run = 0; }
        run += L;
      }
    }
    // landmarks: named schools, churches, stores and big buildings, and named parks, campuses and ponds
    for (const b of piece.buildings) {
      if (!b.name || b.launch) continue;
      if (!(b.area > 600 || /school|church|shop|bigbox|civic|tower/.test(b.look))) continue;
      if (room(b.name, b.cx, b.cz, 150)) put(b.name, b.look === 'bigbox' ? 'shop' : b.look, b.cx, b.h + (b.pitched ? 7 : 4), b.cz);
    }
    for (const a of piece.areas) {
      if (!a.name || a.area < 2500 || a.kind === 'parking') continue;
      let x = 0, z = 0; for (const p of a.pts) { x += p[0]; z += p[1]; } x /= a.pts.length; z /= a.pts.length;
      if (room(a.name, x, z, 200)) put(a.name, a.kind === 'campus' ? 'school' : a.kind === 'water' ? 'water' : 'park', x, 8, z);
    }
  }
  // piece: the buildings, streets and areas to draw now (the whole town at first, then each newly loaded stretch)
  function buildTown(T, piece = T) {
    const grp = new THREE.Group(), col = new THREE.Color();
    // walls
    let P = [], N = [], U = [], C = [];
    const quad = (a, b, c, d, n, uv, color) => { for (const v of [a, b, c, a, c, d]) P.push(...v); for (let i = 0; i < 6; i++) { N.push(...n); C.push(color.r, color.g, color.b); } U.push(...uv[0], ...uv[1], ...uv[2], ...uv[0], ...uv[2], ...uv[3]); };
    const buckets = {};
    for (const b of piece.buildings) {
      const key = WALL_TEX[b.tex] ? b.tex : b.style === 'house' ? 'house' : 'block';
      if (!buckets[key]) buckets[key] = [[], [], [], []];
      [P, N, U, C] = buckets[key];
      col.set(b.wall); const c2 = col.clone(); let run = 0;
      for (let i = 0; i < b.pts.length; i++) {
        const [x0, z0] = b.pts[i], [x1, z1] = b.pts[(i + 1) % b.pts.length], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) continue;
        const nx = (z1 - z0) / L, nz = -(x1 - x0) / L; // outward for counter-clockwise rings in x/z as stored
        const u0 = run / 4, u1 = (run + L) / 4, v0 = b.minH / 3.2, v1 = b.h / 3.2; run += L;
        quad([x0, b.minH, z0], [x1, b.minH, z1], [x1, b.h, z1], [x0, b.h, z0], [nx, 0, nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], c2);
      }
    }
    for (const [key, [pp, nn, uu, cc]] of Object.entries(buckets)) { const tex = WALL_TEX[key];
      if (!pp.length) continue;
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pp, 3)); wg.setAttribute('normal', new THREE.Float32BufferAttribute(nn, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uu, 2)); wg.setAttribute('color', new THREE.Float32BufferAttribute(cc, 3)); wg.userData.own = true;
      grp.add(new THREE.Mesh(wg, new THREE.MeshLambertMaterial({ map: tex, vertexColors: true, side: THREE.DoubleSide })));
    }
    // roofs and open areas, all flat polygons
    const flat = (list) => {
      const p = [], c = [], uv = [];
      for (const { pts, y, color } of list) {
        let tris; try { tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, z]) => new THREE.Vector2(x, z)), []); } catch (e) { continue; }
        col.set(color);
        for (const t of tris) for (const k of t) { const [x, z] = pts[k]; p.push(x, y, z); c.push(col.r, col.g, col.b); uv.push(x / 6, z / 6); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.computeVertexNormals(); g.userData.own = true; return g;
    };
    // houses get a pitched roof over their footprint's long side; everything else stays flat-topped
    const pitched = b => (b.pitched ?? b.style === 'house') && b.pts.length <= 12 && b.area < 1600 && !b.launch;
    grp.add(new THREE.Mesh(flat(piece.buildings.filter(b => !pitched(b)).map(b => ({ pts: b.pts, y: b.h, color: b.roof }))), new THREE.MeshLambertMaterial({ map: roofTex, vertexColors: true, side: THREE.DoubleSide })));
    const gp = [], gc = [];
    for (const b of piece.buildings) {
      if (!pitched(b)) continue;
      // the footprint's longest edge sets the ridge direction; fit a box around the footprint in that direction
      let best = 0, ang = 0;
      for (let i = 0; i < b.pts.length; i++) { const [x0, z0] = b.pts[i], [x1, z1] = b.pts[(i + 1) % b.pts.length], L = Math.hypot(x1 - x0, z1 - z0); if (L > best) { best = L; ang = Math.atan2(z1 - z0, x1 - x0); } }
      const ux = Math.cos(ang), uz = Math.sin(ang), vx = -uz, vz = ux;
      let a0 = 1e9, a1 = -1e9, c0 = 1e9, c1 = -1e9;
      for (const [x, z] of b.pts) { const dx = x - b.cx, dz = z - b.cz, a = dx * ux + dz * uz, c = dx * vx + dz * vz; a0 = Math.min(a0, a); a1 = Math.max(a1, a); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
      const P = (a, c, y) => [b.cx + ux * a + vx * c, y, b.cz + uz * a + vz * c];
      const cm = (c0 + c1) / 2, rise = Math.min(b.look === 'church' ? 9 : 4, (c1 - c0) * (b.look === 'church' ? 0.6 : 0.38)), y0 = b.h, y1 = b.h + rise, o = 0.35;
      const A = P(a0 - o, c0 - o, y0), B = P(a1 + o, c0 - o, y0), C = P(a1 + o, c1 + o, y0), D = P(a0 - o, c1 + o, y0), R0 = P(a0 - o, cm, y1), R1 = P(a1 + o, cm, y1);
      const rc = new THREE.Color(b.roof), wc = new THREE.Color(b.wall);
      const tri = (p1, p2, p3, c) => { gp.push(...p1, ...p2, ...p3); for (let i = 0; i < 3; i++) gc.push(c.r, c.g, c.b); };
      tri(A, B, R1, rc); tri(A, R1, R0, rc); tri(D, R0, R1, rc); tri(D, R1, C, rc); // the two slopes
      tri(A, R0, D, wc); tri(B, C, R1, wc); // gable ends in the wall color
    }
    if (gp.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(gp, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(gc, 3)); g.computeVertexNormals(); g.userData.own = true; grp.add(new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }))); }
    const AREA = { park: '#79c25e', wood: '#4f8f45', water: '#3d8fd6', parking: '#8d9099', campus: '#c9c1a4', golf: '#8fd06a', pitch: '#5fb05a' };
    grp.add(new THREE.Mesh(flat(piece.areas.slice().sort((a, b) => b.area - a.area).map((a, i) => ({ pts: a.pts, y: 0.02 + (a.kind === 'parking' ? 0.012 : a.kind === 'water' ? 0.008 : a.kind === 'pitch' ? 0.01 : 0) + i * 0.00001, color: AREA[a.kind] }))), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 })));
    // streets as flat ribbons, with a pale line down the middle of the wide ones
    const rp = [], rc = [], dark = new THREE.Color('#4a4e57'), lane = new THREE.Color('#e9e2c8');
    const ribbon = (pts, w, y, c) => {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.05) continue;
        const nx = -(z1 - z0) / L * w / 2, nz = (x1 - x0) / L * w / 2;
        for (const v of [[x0 - nx, z0 - nz], [x1 - nx, z1 - nz], [x1 + nx, z1 + nz], [x0 - nx, z0 - nz], [x1 + nx, z1 + nz], [x0 + nx, z0 + nz]]) { rp.push(v[0], y, v[1]); rc.push(c.r, c.g, c.b); }
      }
    };
    const major = new THREE.Color('#5b5f68'), edge = new THREE.Color('#d9d6cc'), water = new THREE.Color('#3d8fd6'), ballast = new THREE.Color('#8a8178'), steel = new THREE.Color('#4d4844');
    for (const r of piece.rivers || []) ribbon(r.pts, r.w, 0.035, water);
    for (const r of piece.roads) ribbon(r.pts, r.w, 0.05, r.w >= 8 ? major : dark);
    for (const r of piece.roads) if (r.w >= 8) { ribbon(r.pts, 0.35, 0.06, lane); }
    for (const r of piece.rails || []) { ribbon(r.pts, 3.4, 0.055, ballast); ribbon(offset(r.pts, 0.72), 0.16, 0.075, steel); ribbon(offset(r.pts, -0.72), 0.16, 0.075, steel); }
    // street, rail and landmark names, so you can tell where you are
    addLabels(T, piece, grp);
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(rp, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(rc, 3)); rg.computeVertexNormals(); rg.userData.own = true;
    grp.add(new THREE.Mesh(rg, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })));
    // trees: along homey streets, and scattered in parks and woods
    const trees = [];
    let k = 0;
    for (const r of piece.roads) {
      if (!['residential', 'living_street', 'tertiary', 'unclassified'].includes(r.kind)) continue;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const [x0, z0] = r.pts[i], [x1, z1] = r.pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0);
        for (let s = 6; s < L; s += 16) { const f = s / L, nx = -(z1 - z0) / L, nz = (x1 - x0) / L, side = (k++ % 2 ? 1 : -1) * (r.w / 2 + 2.2); trees.push([x0 + (x1 - x0) * f + nx * side, z0 + (z1 - z0) * f + nz * side]); }
      }
    }
    for (const a of piece.areas) {
      if (a.kind !== 'park' && a.kind !== 'wood') continue;
      const n = Math.min(80, Math.floor(a.area / (a.kind === 'wood' ? 90 : 350)));
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9; for (const [x, z] of a.pts) { mnx = Math.min(mnx, x); mxx = Math.max(mxx, x); mnz = Math.min(mnz, z); mxz = Math.max(mxz, z); }
      for (let i = 0, tries = 0; i < n && tries < n * 6; tries++) { const x = mnx + Math.random() * (mxx - mnx), z = mnz + Math.random() * (mxz - mnz); if (inPoly(x, z, a.pts)) { trees.push([x, z]); i++; } }
    }
    // keep trees out of buildings and off the launch spot
    const ok = trees.filter(([x, z]) => Math.hypot(x, z) > 12 && !hitBuilding(T, x, 1, z) && !hitBuilding(T, x + 1, 1, z) && !hitBuilding(T, x - 1, 1, z)).slice(0, 2500);
    if (ok.length) {
      const trunk = new THREE.InstancedMesh(geo.cyl, mat('#7a5a3a'), ok.length), crown = new THREE.InstancedMesh(geo.ball, new THREE.MeshLambertMaterial({ color: '#ffffff' }), ok.length);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), tc = new THREE.Color();
      ok.forEach(([x, z], i) => {
        const s = 0.8 + Math.random() * 0.7;
        m4.compose(pv.set(x, 1.4 * s, z), q, sv.set(0.35 * s, 2.8 * s, 0.35 * s)); trunk.setMatrixAt(i, m4);
        m4.compose(pv.set(x, 3.9 * s, z), q, sv.set(2.1 * s, 2.3 * s, 2.1 * s)); crown.setMatrixAt(i, m4);
        crown.setColorAt(i, tc.set(['#5fa356', '#4e9448', '#6cad5a', '#3f7d3c'][i % 4]));
      });
      grp.add(trunk, crown);
    }
    return grp;
  }

  /* ---------- world items ---------- */
  function sync(world) {
    for (const it of world.removed) { const o = objs.get(it.id); if (o) { scene.remove(o); disposeGroup(o); objs.delete(it.id); } }
    for (const it of world.added) {
      if (objs.has(it.id)) continue;
      let o;
      if ('str' in it) o = makeDraft(it);
      else if ('color' in it) o = makeBalloon(it);
      else o = makeProp(it);
      if (o) { scene.add(o); objs.set(it.id, o); }
    }
    world.added.length = 0; world.removed.length = 0;
  }
  function makeDraft(d) {
    const g = new THREE.Group(); g.position.set(d.x, 0, d.z);
    const h = d.top + 8;
    const t = chevTex.clone(); t.needsUpdate = true; t.userData.own = true; t.repeat.set(Math.max(3, Math.round(d.r / 2.2)), h / 14);
    const m = new THREE.Mesh(geo.col, new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: Math.min(0.75, 0.3 + d.str * 0.06), depthWrite: false, side: THREE.DoubleSide, color: '#ffffff' }));
    m.scale.set(d.r * 0.82, h, d.r * 0.82); m.position.y = h / 2; g.add(m);
    const haze = new THREE.Mesh(geo.col, new THREE.MeshBasicMaterial({ color: '#fff8e8', transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
    haze.scale.set(d.r, h, d.r); haze.position.y = h / 2; g.add(haze);
    const cap = new THREE.Mesh(geo.disc, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide }));
    cap.rotation.x = -Math.PI / 2; cap.scale.set(d.r, d.r, 1); cap.position.y = d.top + 2; g.add(cap);
    // bits carried up
    const n = 26, pos = new Float32Array(n * 3), seeds = [];
    for (let i = 0; i < n; i++) seeds.push([Math.random(), Math.random() * 6.28, Math.sqrt(Math.random()) * d.r * 0.8]);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const big = ['grill', 'chimney', 'vent', 'stack', 'spout'].includes(d.kind);
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: dotTex, color: BITS[d.kind] || '#fff', size: big ? 2.2 : 0.7, transparent: true, depthWrite: false, opacity: 0.85 }));
    g.add(pts);
    const src = makeSource(d); if (src) g.add(src);
    g.userData = { kind: 'draft', d, tex: t, col: m, pts, seeds, h };
    return g;
  }
  function makeSource(d) {
    const g = new THREE.Group(), M = mat;
    const add = (geom, color, sx, sy, sz, x = 0, y = 0, z = 0, ry = 0) => { const m = new THREE.Mesh(geom, typeof color === 'string' ? M(color) : color); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.y = ry; g.add(m); return m; };
    switch (d.kind) {
      case 'grill': add(geo.ball, '#2d2d2d', 0.7, 0.45, 0.7, 0, 1.1); add(geo.cyl, '#2d2d2d', 0.08, 1, 0.08, 0, 0.5); add(geo.disc, M('#ff7b39'), 0.6, 0.6, 1, 0, 1.15).rotation.x = -Math.PI / 2; break;
      case 'patio': add(geo.box, '#e8d6b5', d.r * 1.2, 0.12, d.r * 1.2, 0, 0.06); break;
      case 'dryer': house(add, 5, 3.5, '#f0e6d8', '#6aa0c8'); add(geo.box, '#9aa0a8', 0.5, 0.5, 0.8, 2.7, 1.2, 0); break;
      case 'field': add(geo.box, '#7a5532', d.r * 1.5, 0.08, d.r * 1.5, 0, 0.04); break;
      case 'hay': for (const [x, y, z] of [[-0.8, 0.5, 0], [0.8, 0.5, 0], [0, 1.5, 0], [0, 0.5, 1.3]]) add(geo.cyl, '#e6c35c', 1.0, 1.2, 1.0, x, y, z).rotation.z = Math.PI / 2; break;
      case 'silo': add(geo.cyl, '#d6cfbd', 3, 9, 3, 0, 4.5); add(geo.ball, '#bfb7a3', 1.5, 1.2, 1.5, 0, 9); break;
      case 'lot': add(geo.box, '#4e5263', d.r * 1.6, 0.06, d.r * 1.4, 0, 0.03); for (let i = 0; i < 4; i++) { add(geo.box, ['#e85d4a', '#3ea6ff', '#ffd23f', '#f2f2f2'][i], 1.8, 0.9, 3.6, -4 + i * 2.6, 0.5, 0); } break;
      case 'chimney': add(geo.cyl, '#8c5a4a', 1.8, 14, 1.8, 0, 7); add(geo.cyl, '#6a3f33', 2.2, 0.8, 2.2, 0, 14); add(geo.box, '#9b8f84', 10, 5, 8, 6, 2.5, 0); break;
      case 'vent': add(geo.box, '#aab2c4', 3, 2, 3, 0, 1); add(geo.cyl, '#5d6577', 2.2, 0.2, 2.2, 0, 2.1); break;
      case 'grate': add(geo.box, '#23262f', 3.2, 0.06, 2, 0, 0.03); break;
      case 'stack': add(geo.cyl, '#ff8a3d', 0.8, 3, 0.8, 0, 1.5); add(geo.cyl, '#ffffff', 0.85, 0.3, 0.85, 0, 2.2); break;
      case 'ridge': add(geo.cone, '#9b8b74', d.r * 1.4, 7, d.r * 1.4, 0, 3.5); break;
      case 'spout': add(geo.ball, '#35597a', 3.2, 1.0, 1.4, 0, 0.1); add(geo.cone, '#35597a', 1.2, 1.6, 0.3, -3.4, 0.6).rotation.z = Math.PI / 2; break;
      case 'rocks': add(geo.ico, '#7d6f5e', 1.6, 1.2, 1.6, -1, 0.6); add(geo.ico, '#8a7b68', 1.1, 0.9, 1.1, 1.2, 0.4, 0.6); break;
    }
    return g;
  }
  function house(add, w, h, wall, roof) { add(geo.box, wall, w, h, w * 0.8, 0, h / 2); const r = add(geo.roof, roof, w * 1.1, w * 0.45, w * 0.85, 0, h); return r; }
  function makeProp(p) {
    const g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.rot;
    const add = (geom, color, sx, sy, sz, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, typeof color === 'string' ? mat(color) : color); m.scale.set(sx, sy, sz); m.position.set(x, y, z); g.add(m); return m; };
    const h = p.h, t = theme.prop;
    if (t === 'yard' || t === 'town') {
      if (h < 0.45) { add(geo.cyl, '#7a5a3a', 0.4, 3, 0.4, 0, 1.5); add(geo.ball, t === 'yard' ? '#5fa356' : '#6c9a5a', 2.4, 2.6, 2.4, 0, 4.2); }
      else if (h < 0.8) house(add, 7 + h * 3, 4 + h * 3, ['#efe3d2', '#dfe5ef', '#f3dccf'][(h * 30 | 0) % 3], ['#c8695a', '#6c7fa8', '#7d6a8f'][(h * 70 | 0) % 3]);
      else { for (let i = 0; i < 5; i++) add(geo.box, '#c98f55', 0.25, 1.2, 0.25, 0, 0.6, i * 1.6 - 3); add(geo.box, '#a8713f', 0.12, 0.2, 7, 0, 0.9, 0); }
    } else if (t === 'barn') {
      if (h < 0.25) { add(geo.box, '#b8452f', 12, 7, 9, 0, 3.5); add(geo.roof, '#7c2c1f', 13, 4, 9.6, 0, 7); }
      else if (h < 0.55) { add(geo.cyl, '#7a5a3a', 0.5, 3, 0.5, 0, 1.5); add(geo.ball, '#9b9a4a', 2.6, 2.8, 2.6, 0, 4.4); }
      else if (h < 0.75) for (let i = 0; i < 3; i++) add(geo.cyl, '#e6c35c', 1.0, 1.2, 1.0, i * 2.4, 0.5, 0).rotation.z = Math.PI / 2;
      else add(geo.box, '#c4a14c', 30, 0.06, 18, 0, 0.03, 0);
    } else if (t === 'city') {
      const bh = 12 + h * 50, bw = 10 + (h * 13 % 1) * 10;
      const wm = new THREE.MeshLambertMaterial({ map: windowTex.clone(), color: '#ffffff' }); wm.map.needsUpdate = true; wm.map.userData.own = true; wm.map.repeat.set(bw / 8, bh / 10);
      add(geo.box, wm, bw, bh, bw * 0.8, 0, bh / 2); add(geo.box, '#c9ced9', bw + 0.4, 0.4, bw * 0.8 + 0.4, 0, bh + 0.2);
    } else if (t === 'sea') {
      if (h < 0.3) { add(geo.ico, '#8b7d6b', 3 + h * 6, 2 + h * 4, 3 + h * 5, 0, 0.5); }
      else if (h > 0.85) { add(geo.box, '#e85d4a', 4, 1, 1.6, 0, 0.5); add(geo.cone, '#ffffff', 1.4, 4, 0.1, 0.4, 3); }
      else return null;
    }
    return g;
  }
  function makeBalloon(b) {
    const g = new THREE.Group(); g.position.set(b.x, b.y, b.z);
    const m = new THREE.Mesh(geo.ball, new THREE.MeshLambertMaterial({ color: b.color, emissive: b.color, emissiveIntensity: 0.25 })); m.scale.set(b.r * 0.9, b.r * 1.1, b.r * 0.9); g.add(m);
    const shine = new THREE.Mesh(geo.ball, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5 })); shine.scale.set(0.25, 0.35, 0.25); shine.position.set(-0.45, 0.5, -0.45); g.add(shine);
    const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -b.r * 1.1, 0), new THREE.Vector3(0.3, -b.r * 2.2, 0), new THREE.Vector3(0, -b.r * 3.4, 0)]);
    g.add(new THREE.Line(sg, new THREE.LineBasicMaterial({ color: '#555555' })));
    g.userData = { kind: 'balloon', b };
    return g;
  }
  // over a real town the throw is from a rooftop: a little deck with a railing and a windsock
  function makeRoofDeck(sp) {
    const g = new THREE.Group(), H = sp.h;
    const add = (geom, color, sx, sy, sz, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, mat(color)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); g.add(m); return m; };
    add(geo.box, '#c9a47a', 5, 0.25, 9, -2.5, H + 0.12, 0);
    for (const z of [-4.4, 4.4]) add(geo.box, '#e9eef6', 5, 0.12, 0.12, -2.5, H + 1.1, z);
    add(geo.cyl, '#d9d9d9', 0.08, 3, 0.08, -6, H + 1.5, 6); add(geo.cone, '#ff6b5e', 0.5, 1.4, 0.5, -6, H + 2.7, 6.6).rotation.x = Math.PI / 2;
    return g;
  }
  function makeLaunch(sp) {
    const g = new THREE.Group(), H = sp.h;
    const add = (geom, color, sx, sy, sz, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geom, typeof color === 'string' ? mat(color) : color); m.scale.set(sx, sy, sz); m.position.set(x, y, z); g.add(m); return m; };
    // a deck under the throwers
    if (sp.theme === 'yard') { for (let i = -6; i <= 6; i++) add(geo.box, '#c98f55', 0.9, H, 0.25, -0.6, H / 2, i * 1.1); add(geo.box, '#a8713f', 1.2, 0.3, 14, -0.6, H, 0); add(geo.box, '#c9a47a', 6, 0.2, 9, -3.6, H - 0.2, 0); }
    else if (sp.theme === 'barn') { add(geo.box, '#b8452f', 16, H, 14, -8, H / 2, 0); add(geo.roof, '#7c2c1f', 17, 6, 14.6, -8, H, 0); add(geo.box, '#3d1e14', 0.4, 3, 4, 0.05, H - 2, 0); add(geo.box, '#e8c35a', 3, 0.4, 6, -1, H - 0.2, 0); }
    else if (sp.theme === 'town') { for (const [x, z] of [[-6, -4], [-6, 4], [0, -4], [0, 4]]) add(geo.cyl, '#8a8fa6', 0.6, H, 0.6, x, H / 2, z); add(geo.cyl, '#b9c2dd', 9, 5, 9, -3, H + 1.5, 0); add(geo.box, '#e9eefc', 10, 0.3, 12, -3, H - 1.1, 0); add(geo.cone, '#9aa3c4', 9.4, 2.5, 9.4, -3, H + 5.2, 0); }
    else if (sp.theme === 'city') { const wm = new THREE.MeshLambertMaterial({ map: windowTex.clone() }); wm.map.needsUpdate = true; wm.map.repeat.set(3, H / 10); add(geo.box, wm, 22, H, 22, -11, H / 2, 0); add(geo.box, '#c9ced9', 22.4, 0.6, 22.4, -11, H, 0); add(geo.cyl, '#ff5d5d', 0.3, 8, 0.3, -18, H + 4, -6); }
    else if (sp.theme === 'sea') { add(geo.box, '#8b7d6b', 70, H, 60, -35, H / 2, 0); add(geo.box, '#7bc26a', 70, 0.6, 60, -35, H, 0); for (let i = 0; i < 3; i++) add(geo.cyl, i % 2 ? '#ffffff' : '#e2453c', 3.4 - i * 0.4, 4, 3.4 - i * 0.4, -10, H + 2 + i * 4, -12); add(geo.cyl, '#ffe27a', 2.4, 2, 2.4, -10, H + 13, -12); }
    return g;
  }

  /* ---------- planes ---------- */
  const planeGeo = paperPlaneGeometry();
  const planeObjs = new Map();
  function planeObj(p) {
    let o = planeObjs.get(p);
    if (o) return o;
    const col = new THREE.Color(PLAYER_COLORS[p.seat % 4]), paper = new THREE.Color(p.st.color), fold = new THREE.Color(p.st.fold);
    const g = planeGeo.clone(); g.userData.own = true; const cols = new Float32Array(g.attributes.position.count * 3);
    const tags = g.userData.tags; for (let i = 0; i < tags.length; i++) { const c = tags[i] === 2 ? col : tags[i] === 1 ? fold : paper; cols.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, flatShading: true, roughness: 0.88, metalness: 0 }));
    // the folds drawn as fine creases
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 1), new THREE.LineBasicMaterial({ color: fold.clone().multiplyScalar(0.72), transparent: true, opacity: 0.8 })));
    mesh.scale.setScalar(1.35); const root = new THREE.Group(); root.add(mesh); root.rotation.order = 'YZX'; scene.add(root);
    const shadow = new THREE.Mesh(geo.disc, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    const N = 90, tp = new Float32Array(N * 3), tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setDrawRange(0, 0);
    const trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: dotTex, color: col, size: 0.45, transparent: true, depthWrite: false, opacity: 0.8 })); scene.add(trail);
    const marker = textSprite(String(p.seat + 1), PLAYER_COLORS[p.seat % 4], true); marker.scale.set(1.6, 1.6, 1); scene.add(marker);
    // the rubber band propeller: a balsa stick under the plane, a twisted band, a hub and two blades on the nose
    const prop = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: '#c9a273' });
    const stick = new THREE.Mesh(geo.box, wood); stick.scale.set(2.5, 0.07, 0.07); stick.position.set(0.05, -0.42, 0); prop.add(stick);
    const band = new THREE.Mesh(geo.box, new THREE.MeshLambertMaterial({ color: '#7a4a2a' })); band.scale.set(2.2, 0.05, 0.05); band.position.set(0.1, -0.52, 0); prop.add(band);
    const hub = new THREE.Mesh(geo.box, new THREE.MeshLambertMaterial({ color: '#555b63' })); hub.scale.set(0.16, 0.14, 0.14); hub.position.set(1.42, -0.42, 0); prop.add(hub);
    const blades = new THREE.Group(); blades.position.set(1.5, -0.42, 0);
    for (const s of [1, -1]) { const bl = new THREE.Mesh(geo.box, wood); bl.scale.set(0.04, 0.62, 0.13); bl.position.set(0, s * 0.31, 0); bl.rotation.y = s * 0.35; blades.add(bl); }
    const blur = new THREE.Mesh(geo.disc, new THREE.MeshBasicMaterial({ color: '#e8d6b8', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })); blur.rotation.y = Math.PI / 2; blur.scale.set(0.62, 0.62, 1); blades.add(blur);
    prop.add(blades); prop.visible = false; root.add(prop);
    o = { root, mesh, shadow, trail, tp, tg, N, marker, last: null, prop, blades, blur }; planeObjs.set(p, o);
    return o;
  }
  function clearPlanes() { for (const [, o] of planeObjs) { for (const m of [o.root, o.shadow, o.trail, o.marker]) { scene.remove(m); disposeGroup(m); } } planeObjs.clear(); }

  /* ---------- effects ---------- */
  const FX_N = 900, fxPos = new Float32Array(FX_N * 3), fxCol = new Float32Array(FX_N * 3), fx = [];
  const fxGeo = new THREE.BufferGeometry(); fxGeo.setAttribute('position', new THREE.BufferAttribute(fxPos, 3)); fxGeo.setAttribute('color', new THREE.BufferAttribute(fxCol, 3));
  const fxPts = new THREE.Points(fxGeo, new THREE.PointsMaterial({ map: dotTex, size: 0.6, vertexColors: true, transparent: true, depthWrite: false })); fxPts.frustumCulled = false; scene.add(fxPts);
  function burst(kind, x, y, z, color, n = 20) {
    const c = new THREE.Color(color);
    for (let i = 0; i < n; i++) {
      if (fx.length >= FX_N) fx.shift();
      const a = Math.random() * 6.28, b = (Math.random() - 0.5) * 3, s = kind === 'pop' ? 5 + Math.random() * 7 : kind === 'puff' ? 2 + Math.random() * 2 : 2 + Math.random() * 3;
      const cc = kind === 'pop' && i % 3 ? new THREE.Color(i % 3 === 1 ? '#ffffff' : '#ffe066') : c;
      fx.push({ x, y, z, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s + (kind === 'dust' ? 2 : 0), vz: Math.sin(a) * Math.cos(b) * s, life: kind === 'pop' ? 1.1 : 0.8, t: 0, c: cc, g: kind === 'pop' ? 6 : 0 });
    }
  }
  function stepFx(dt) {
    for (const p of fx) { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; p.vy -= p.g * dt; p.vx *= 0.98; p.vz *= 0.98; }
    for (let i = fx.length - 1; i >= 0; i--) if (fx[i].t > fx[i].life) fx.splice(i, 1);
    for (let i = 0; i < FX_N; i++) {
      const p = fx[i];
      if (p) { const f = 1 - p.t / p.life; fxPos.set([p.x, p.y, p.z], i * 3); fxCol.set([p.c.r * f, p.c.g * f, p.c.b * f], i * 3); }
      else fxPos.set([0, -999, 0], i * 3);
    }
    fxGeo.attributes.position.needsUpdate = true; fxGeo.attributes.color.needsUpdate = true;
  }
  function popBalloon(id) { const o = objs.get(id); if (o) o.visible = false; }
  // a balloon bursting: a quick flash, torn rubber flung out that slows in the air and flutters down, and the string dropping
  const shreds = [];
  function popFx(x, y, z, color) {
    const col = new THREE.Color(color);
    const flash = new THREE.Mesh(geo.ball, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.7, depthWrite: false }));
    flash.position.set(x, y, z); flash.scale.setScalar(1.3); scene.add(flash); shreds.push({ o: flash, flash: true, t: 0, life: 0.12 });
    for (let i = 0; i < 16; i++) {
      // each piece is a ragged little scrap of the balloon's skin
      const n = 4 + (Math.random() * 3 | 0), pts = [];
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, r = 0.18 + Math.random() * 0.32; pts.push(new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r * (0.4 + Math.random() * 0.8))); }
      const m = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(pts)), new THREE.MeshLambertMaterial({ color: col.clone().multiplyScalar(0.8 + Math.random() * 0.35), emissive: col, emissiveIntensity: 0.15, side: THREE.DoubleSide, transparent: true }));
      const a = Math.random() * Math.PI * 2, b = Math.asin(Math.random() * 2 - 1), s = 7 + Math.random() * 7;
      m.position.set(x + Math.cos(a) * Math.cos(b) * 1.1, y + Math.sin(b) * 1.3, z + Math.sin(a) * Math.cos(b) * 1.1);
      m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); scene.add(m);
      shreds.push({ o: m, vx: Math.cos(a) * Math.cos(b) * s, vy: Math.sin(b) * s + 1.5, vz: Math.sin(a) * Math.cos(b) * s, spin: [(Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16, (Math.random() - 0.5) * 16], ph: Math.random() * 6, t: 0, life: 2.4 + Math.random() * 0.8 });
    }
    const sg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.3, -1.4, 0), new THREE.Vector3(0, -2.6, 0)]);
    const str = new THREE.Line(sg, new THREE.LineBasicMaterial({ color: '#555555', transparent: true })); str.position.set(x, y - 1.4, z); scene.add(str);
    shreds.push({ o: str, vx: 0, vy: 0, vz: 0, spin: [0, 0, 0.6], ph: 0, t: 0, life: 2.2, string: true });
  }
  function stepShreds(dt) {
    for (let i = shreds.length - 1; i >= 0; i--) {
      const s = shreds[i]; s.t += dt; const o = s.o;
      if (s.flash) { o.scale.setScalar(1.3 + s.t / s.life * 2.6); o.material.opacity = 0.7 * (1 - s.t / s.life); }
      else {
        // light rubber: air drag slows it fast, then it drifts down with a flutter
        const drag = Math.exp(-(s.string ? 1.2 : 3.6) * dt);
        s.vx *= drag; s.vz *= drag; s.vy = s.vy * drag - (s.string ? 9 : 5.5) * dt;
        if (!s.string) { s.vy = Math.max(s.vy, -2.6); s.vx += Math.sin(s.t * 7 + s.ph) * 2.2 * dt; s.vz += Math.cos(s.t * 6 + s.ph) * 2.2 * dt; }
        o.position.x += s.vx * dt; o.position.y = Math.max(0.1, o.position.y + s.vy * dt); o.position.z += s.vz * dt;
        o.rotation.x += s.spin[0] * dt; o.rotation.y += s.spin[1] * dt; o.rotation.z += s.spin[2] * dt;
        const fade = s.life - s.t; o.material.opacity = Math.min(1, fade / 0.5);
      }
      if (s.t >= s.life) { scene.remove(o); o.geometry !== geo.ball && o.geometry.dispose(); o.material.dispose(); shreds.splice(i, 1); }
    }
  }

  /* ---------- per frame ---------- */
  const cams = [];
  function camFor(i) { if (!cams[i]) { const c = new THREE.PerspectiveCamera(68, 1, 0.3, 1600); c.position.set(-12, 6, 0); cams[i] = { cam: c, look: new THREE.Vector3(), shake: 0, init: false }; } return cams[i]; }
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3();

  function update(planes, t, dt, best) {
    // names show within a few blocks of a plane, so the screen doesn't fill with them
    if (labels.length && ((t * 4) | 0) !== V_labT) { V_labT = (t * 4) | 0; for (const sp of labels) { if (!sp.parent || !sp.parent.parent) continue; let near = 1e9; for (const p of planes) near = Math.min(near, Math.hypot(sp.position.x - p.x, sp.position.z - p.z)); sp.visible = near < 380; } }
    // planes, shadows, trails, markers
    for (const p of planes) {
      const o = planeObj(p);
      o.root.position.set(p.x, p.y, p.z);
      o.root.rotation.set(p.state === 'done' || p.state === 'skid' ? 0 : p.bank, -p.psi, p.state === 'skid' || p.state === 'done' ? 0.05 : p.th + p.c * 0.12);
      const s = 0.8 + Math.min(1.6, p.y * 0.02);
      o.shadow.position.set(p.x, 0.07, p.z); o.shadow.scale.set(s, s, 1); o.shadow.material.opacity = Math.max(0.06, 0.32 - p.y * 0.004);
      if (p.state === 'fly' && (!o.last || Math.hypot(p.x - o.last[0], p.y - o.last[1], p.z - o.last[2]) > 0.8)) {
        o.last = [p.x, p.y, p.z]; o.tp.copyWithin(3, 0, (o.N - 1) * 3); o.tp.set(o.last, 0);
        o.tg.setDrawRange(0, Math.min(o.N, (o.tg.drawRange.count | 0) + 1)); o.tg.attributes.position.needsUpdate = true;
      }
      o.marker.position.set(p.x, p.y + 2.2, p.z); o.marker.visible = planes.length > 1;
      if (p.big && !o.big) { o.big = makeAirliner(PLAYER_COLORS[p.seat % 4]); o.root.add(o.big); }
      o.mesh.visible = !p.big; if (o.big) { o.big.visible = !!p.big; if (p.big) { for (const f of o.big.userData.fans) f.rotation.x += dt * 30; o.big.userData.strobe.visible = (t % 1.4) < 0.08; o.big.userData.beacon.visible = (t % 1.1) < 0.5; } }
      o.prop.visible = !!p.hasProp && !p.big; if (p.hasProp) { o.blades.rotation.x = p.propSpin || 0; o.blur.material.opacity = p.propOn ? 0.35 : 0; }
    }
    // updraft columns: chevrons and bits rise at the column's own speed; the one you ride glows
    for (const [, o] of objs) {
      const u = o.userData; if (!u) continue;
      if (u.kind === 'draft') {
        const d = u.d; u.tex.offset.y = -(t * d.str * 0.09 + d.phase) % 1;
        const riding = planes.some(p => p.lastDraft === d && p.inLift > 0.6 && p.state === 'fly');
        u.col.material.opacity = Math.min(0.85, 0.3 + d.str * 0.06) * (riding ? 0.45 : 1); // fade the column you're inside, so you can see
        const near = planes.some(p => Math.abs(p.x - d.x) < 180 && Math.abs(p.z - d.z) < 180);
        u.pts.visible = near;
        if (near) { const a = u.pts.geometry.attributes.position.array; for (let i = 0; i < u.seeds.length; i++) { const [f0, ang, rad] = u.seeds[i], f = (f0 + t * d.str * 0.025) % 1, aa = ang + t * 0.6; a[i * 3] = Math.cos(aa) * rad; a[i * 3 + 1] = f * u.h; a[i * 3 + 2] = Math.sin(aa) * rad; } u.pts.geometry.attributes.position.needsUpdate = true; }
      } else if (u.kind === 'balloon') { const b = u.b; o.position.y = b.y + Math.sin(b.bob + t * 1.6) * 0.3; o.visible = !b.popped; o.rotation.y = t * 0.4 + b.bob; }
    }
    if (best > 5) { bestRing.visible = true; bestRing.scale.set(best, best, 1); bestFlag.visible = true; bestFlag.position.set(best, 0, 0); } else { bestRing.visible = false; bestFlag.visible = false; }
    stepFx(dt); stepShreds(dt);
    // chase cameras
    planes.forEach((p, i) => {
      const c = camFor(i), cam = c.cam;
      const fx2 = Math.cos(p.psi), fz2 = Math.sin(p.psi);
      if (jOn && p.state === 'fly') {
        // a calm travelling camera: no lag behind a fast plane, a slowly smoothed heading, and a gentle swing around to the sides
        if (c.jpsi == null || !c.init) c.jpsi = p.psi;
        c.jpsi += Math.atan2(Math.sin(p.psi - c.jpsi), Math.cos(p.psi - c.jpsi)) * Math.min(1, dt * 0.6);
        const sc = p.big ? 2.8 : 1, fx = Math.cos(c.jpsi), fz = Math.sin(c.jpsi);
        if (jCam === 4) { // from the nose, looking ahead
          cam.position.set(p.x + Math.cos(p.psi) * 1.6 * sc, p.y + 0.35 * sc, p.z + Math.sin(p.psi) * 1.6 * sc); c.look.set(p.x + Math.cos(p.psi) * 60, p.y - 6 + Math.sin(p.th) * 60, p.z + Math.sin(p.psi) * 60);
        } else if (jCam === 3) { // high above, looking down along the way
          cam.position.set(p.x - fx * 30 * sc, p.y + 55 * sc, p.z - fz * 30 * sc); c.look.set(p.x + fx * 25, p.y - 10, p.z + fz * 25);
        } else {
          const swing = jCam === 0 ? Math.sin(t * 0.035 + i) * 0.75 : jCam === 2 ? Math.PI / 2 : 0, a = c.jpsi + swing, bk = (jCam === 2 ? 11 : 9) * (p.big ? 2.9 : 1), upj = p.big ? 7 : 2.6;
          cam.position.set(p.x - Math.cos(a) * bk, p.y + upj, p.z - Math.sin(a) * bk);
          c.look.set(p.x + fx * 12, p.y - (p.big ? 1 : 0.4), p.z + fz * 12);
        }
        cam.lookAt(c.look); if (jCam === 4) cam.rotateZ(-p.bank * 0.8); c.init = true; return;
      }
      const back = p.state === 'hold' ? 5.5 : 6.4, upOff = p.state === 'hold' ? 1.9 : 2.5 + Math.max(0, -p.th) * 2.5;
      v3.set(p.x - fx2 * back, Math.max(1.2, p.y + upOff), p.z - fz2 * back);
      v4.set(p.x + fx2 * 9, p.y + Math.sin(p.th) * 5 - 0.2, p.z + fz2 * 9);
      if (!c.init) { cam.position.copy(v3); c.look.copy(v4); c.init = true; }
      const k = Math.min(1, dt * (p.state === 'fly' ? 5 : 3));
      cam.position.lerp(v3, k); c.look.lerp(v4, Math.min(1, dt * 7));
      cam.lookAt(c.look);
      cam.rotateZ(-p.bank * 0.22);
      if (c.shake > 0) { cam.position.x += (Math.random() - 0.5) * c.shake; cam.position.y += (Math.random() - 0.5) * c.shake; c.shake = Math.max(0, c.shake - dt * 2.5); }
    });
  }
  function shake(i, amt) { const c = camFor(i); c.shake = Math.max(c.shake, amt); }
  function resetCams() { for (const c of cams) if (c) c.init = false; }

  // views: one full screen, two side by side, or four corners
  function layout(n, W, H) {
    if (n <= 1) return [[0, 0, W, H]];
    if (n === 2) return [[0, 0, W / 2, H], [W / 2, 0, W / 2, H]];
    return [[0, H / 2, W / 2, H / 2], [W / 2, H / 2, W / 2, H / 2], [0, 0, W / 2, H / 2], [W / 2, 0, W / 2, H / 2]].slice(0, n);
  }
  function render(planes, W, H) {
    renderer.setSize(W, H, false);
    const views = layout(planes.length, W, H);
    if (renderer.setScissorTest) renderer.setScissorTest(views.length > 1);
    views.forEach(([x, y, w, h], i) => {
      const c = camFor(i).cam; c.aspect = w / h; c.fov = h > w * 1.1 ? 80 : 68; c.updateProjectionMatrix();
      sky.position.copy(c.position); sunSprite.position.set(c.position.x - 400, c.position.y + 380, c.position.z - 300);
      const gp = planes[i] || planes[0];
      if (gp) ground.position.set(Math.round(gp.x / TILE) * TILE, 0, Math.round(gp.z / TILE) * TILE); // whole tiles, so the pattern stays put
      for (const cl of clouds) { if (cl.position.x < c.position.x - cloudR) cl.position.x += cloudR * 2; if (cl.position.x > c.position.x + cloudR) cl.position.x -= cloudR * 2; if (cl.position.z < c.position.z - cloudR) cl.position.z += cloudR * 2; if (cl.position.z > c.position.z + cloudR) cl.position.z -= cloudR * 2; }
      if (stars.visible) stars.position.copy(c.position);
      renderer.setViewport(x, y, w, h); if (renderer.setScissor) renderer.setScissor(x, y, w, h);
      renderer.render(scene, c);
    });
    return views;
  }
  // where a world point lands on screen for view i (for floating text)
  // view is [x, y from the bottom, w, h] in CSS pixels; returns [left, top] in CSS pixels, or null behind the camera
  function project(i, x, y, z, view, H) {
    const c = camFor(i).cam; v3.set(x, y, z).project(c);
    if (v3.z > 1) return null;
    const [vx, vy, vw, vh] = view; return [vx + (v3.x + 1) / 2 * vw, H - (vy + (v3.y + 1) / 2 * vh)];
  }

  /* ---------- road trips: map tiles for ground, day and night, birds ---------- */
  let jOn = false; const jTiles = new Map(), loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  const tileMat = new Map(); let night = 0;
  const starGeo = new THREE.BufferGeometry(), sp3 = [];
  for (let i = 0; i < 900; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.283, r = 850, y = Math.abs(u); sp3.push(Math.sqrt(1 - y * y) * Math.cos(a) * r, y * r, Math.sqrt(1 - y * y) * Math.sin(a) * r); }
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp3, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: '#ffffff', size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false })); stars.visible = false; stars.renderOrder = -9; scene.add(stars);
  // where a tile's top-left corner sits around the current anchor
  function placeTile(o, an) {
    const b = o.b, kx = Math.cos(an.lat * Math.PI / 180) * 111320, kz = 110574;
    o.g.position.set((b.w - an.lon) * kx, o.near ? 0 : -1.5, -(b.n - an.lat) * kz);
  }
  const winMat = new THREE.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }), treeTrunk = new THREE.MeshLambertMaterial({ color: '#6f5236' }), treeCrown = new THREE.MeshLambertMaterial({ color: '#ffffff' }), TREE_COLS = ['#5d9a52', '#4c8a45', '#6aa657', '#3f7a3c'];
  const groundMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 2 });
  const roadMat = new THREE.MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  const bldMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  for (const m of [groundMat, roadMat, bldMat, winMat, treeTrunk, treeCrown]) m.userData.shared = true;
  const up = n => { const a = new Float32Array(n * 3); for (let i = 1; i < a.length; i += 3) a[i] = 1; return a; };
  function journeyStart() {
    jOn = true; ground.visible = false; rings.visible = false; bestRing.visible = false; bestFlag.visible = false;
    scene.fog.near = 3000; scene.fog.far = 17000; cloudR = 5000;
    for (const cl of clouds) { const s = 260 + Math.random() * 420; cl.scale.set(s, s * 0.45, 1); cl.position.set((Math.random() - 0.5) * 10000, 350 + Math.random() * 1300, (Math.random() - 0.5) * 10000); }
    for (const c of cams) if (c) { c.cam.far = 26000; c.cam.near = 1.5; c.cam.updateProjectionMatrix(); }
    skyGeo.scale(20, 20, 20); stars.scale.setScalar(20);
  }
  function journeyStop() {
    if (!jOn) return; jOn = false; ground.visible = true; rings.visible = true; cloudR = 700;
    for (const [k] of jTiles) dropTile(k); jTiles.clear();
    for (const cl of clouds) { const s = 60 + Math.random() * 80; cl.scale.set(s, s * 0.5, 1); cl.position.set((Math.random() - 0.3) * 1400, 70 + Math.random() * 120, (Math.random() - 0.5) * 1400); }
    for (const c of cams) if (c) { c.cam.far = 1600; c.cam.near = 0.3; c.cam.updateProjectionMatrix(); c.jpsi = null; }
    skyGeo.scale(0.05, 0.05, 0.05); stars.scale.setScalar(1); stars.visible = false; setWeather(0, 0, 0); rain.visible = false; setDaylight(1); for (const b of birds) scene.remove(b.g); birds.length = 0; for (const h of hots) scene.remove(h.g); hots.length = 0;
  }
  // a vector map tile: flat land and water, road ribbons, and buildings at their real heights
  function journeyVTile(t, an, d, near) {
    if (jTiles.has(t.key)) return;
    const g = new THREE.Group();
    const mk = (pos, col, nor, mat, ro) => { if (!pos.length) return; const geom = new THREE.BufferGeometry(); geom.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geom.setAttribute('color', new THREE.BufferAttribute(col, 3)); geom.setAttribute('normal', new THREE.BufferAttribute(nor || up(pos.length / 3), 3)); geom.userData.own = true; const m = new THREE.Mesh(geom, mat); m.renderOrder = ro; g.add(m); };
    mk(d.g, d.gc, null, groundMat, 0); mk(d.r, d.rc, null, roadMat, 1); mk(d.b, d.bn ? d.bc : null, d.bn, bldMat, 2);
    if (d.w && d.w.length) { const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(d.w, 3)); wg.userData.own = true; const wm = new THREE.Mesh(wg, winMat); wm.renderOrder = 3; g.add(wm); }
    if (d.t && d.t.length) {
      const n = d.t.length / 3, trunk = new THREE.InstancedMesh(geo.cyl, treeTrunk, n), crown = new THREE.InstancedMesh(geo.ball, treeCrown, n), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sv = new THREE.Vector3(), pv = new THREE.Vector3(), tc = new THREE.Color();
      for (let i = 0; i < n; i++) { const x = d.t[i * 3], z = d.t[i * 3 + 1], s = d.t[i * 3 + 2] * 1.4; m4.compose(pv.set(x, 1.6 * s, z), q, sv.set(0.4 * s, 3.2 * s, 0.4 * s)); trunk.setMatrixAt(i, m4); m4.compose(pv.set(x, 4.6 * s, z), q, sv.set(2.4 * s, 2.7 * s, 2.4 * s)); crown.setMatrixAt(i, m4); crown.setColorAt(i, tc.set(TREE_COLS[i % 4])); }
      g.add(trunk, crown);
    }
    for (const L of d.labels || []) { const sp = labelSprite(L.name, 'place'); const k = labels.indexOf(sp); if (k >= 0) labels.splice(k, 1); sp.position.set(L.x, L.cls === 'city' ? 260 : 170, L.z); sp.userData.place = L.name; sp.scale.multiplyScalar(L.cls === 'city' ? 1.3 : 1); g.add(sp); }
    const o = { g, b: t.b, near }; placeTile(o, an); jTiles.set(t.key, o); scene.add(g);
  }
  function dropTile(k) { const o = jTiles.get(k); if (!o) return; scene.remove(o.g); o.g.traverse(m => { if (m.geometry && m.geometry.userData.own) m.geometry.dispose(); if (m.isSprite) { m.material.map && m.material.map.dispose(); m.material.dispose(); } }); jTiles.delete(k); }
  // let go of tiles far behind; near ones (with buildings) go sooner
  function journeyDropFar(an, x, z, reach, nearReach) {
    for (const [k, o] of jTiles) { const p = o.g.position, kx = Math.cos(an.lat * Math.PI / 180) * 111320, w = (o.b.e - o.b.w) * kx, h = (o.b.n - o.b.s) * 110574; if (Math.hypot(p.x + w / 2 - x, p.z + h / 2 - z) - Math.max(w, h) / 2 > (o.near ? nearReach : reach)) dropTile(k); }
  }
  function journeyAnchor(an, dx, dz) {
    for (const [, o] of jTiles) placeTile(o, an);
    for (const c of cams) if (c) { c.cam.position.x -= dx; c.cam.position.z -= dz; c.look.x -= dx; c.look.z -= dz; }
    for (const cl of clouds) { cl.position.x -= dx; cl.position.z -= dz; }
    for (const b of birds) { b.g.position.x -= dx; b.g.position.z -= dz; }
    for (const h of hots) { h.g.position.x -= dx; h.g.position.z -= dz; }
    for (const [, o] of planeObjs) { o.tg.setDrawRange(0, 0); o.last = null; }
  }
  function dropTown() {
    if (townGroup) { scene.remove(townGroup); disposeGroup(townGroup, true); townGroup = null; labels.length = 0; }
    if (launch) { scene.remove(launch); disposeGroup(launch); launch = null; }
  }
  function addTown(T) { dropTown(); townGroup = buildTown(T); scene.add(townGroup); }
  // 1 is full day, 0 deep night; the sky, the light, the fog and the map all follow
  const DAY = { top: new THREE.Color('#5fb4f2'), hor: new THREE.Color('#dff4ff'), fog: new THREE.Color('#cfeafc') };
  const DUSK = { top: new THREE.Color('#3a4f9a'), hor: new THREE.Color('#ffb98a'), fog: new THREE.Color('#e9b9a0') };
  const NIGHT = { top: new THREE.Color('#060b24'), hor: new THREE.Color('#1c2850'), fog: new THREE.Color('#141c3a') };
  let wxCloud = 0, wxRain = 0, wxStorm = 0, flashT = 0, baseHemi = 1.6, baseSun = 1.6;
  const GREY = new THREE.Color('#9aa3ad');
  function setDaylight(f, dusk = 0) {
    night = 1 - f;
    const mix = (k) => { const c = NIGHT[k].clone().lerp(DAY[k], f); c.lerp(DUSK[k], dusk * 0.8 * (1 - wxCloud)); return c.lerp(GREY.clone().multiplyScalar(0.25 + 0.75 * f), wxCloud * 0.65); };
    const top = mix('top'), hor = mix('hor'), pos = skyGeo.attributes.position, R = skyGeo.boundingSphere ? skyGeo.boundingSphere.radius : 900;
    for (let i = 0; i < pos.count; i++) { const k = Math.max(0, pos.getY(i) / (jOn ? 18000 : 900)); const c = hor.clone().lerp(top, Math.pow(Math.min(1, k), 0.6)); skyCol.set([c.r, c.g, c.b], i * 3); }
    skyGeo.attributes.color.needsUpdate = true;
    scene.fog.color.copy(mix('fog')); baseHemi = (0.35 + 1.25 * f) * (1 - 0.3 * wxCloud); baseSun = (0.15 + 1.45 * f) * (1 - 0.75 * wxCloud); hemi.intensity = baseHemi; sun.intensity = baseSun;
    if (jOn) { scene.fog.near = 3000 - 2000 * wxCloud; scene.fog.far = 17000 - 10000 * wxCloud; }
    sunSprite.material.opacity = f * (1 - wxCloud); winMat.opacity = Math.max(0, Math.min(0.95, (0.7 - f) * 1.6)); winMat.visible = winMat.opacity > 0.02; stars.visible = jOn && f < 0.6; stars.material.opacity = Math.max(0, 0.9 - f * 1.5);
    for (const cl of clouds) { cl.material.color.setRGB(0.25 + 0.75 * f, 0.27 + 0.73 * f, 0.35 + 0.65 * f).lerp(new THREE.Color('#ffc6a8'), dusk * 0.5 * (1 - wxCloud)).multiplyScalar(1 - 0.45 * wxCloud); cl.material.opacity = 0.9 + 0.1 * wxCloud; }
  }
  // weather: grey skies, rain streaks around the camera, lightning
  const RAIN_N = 1500, rainOff = new Float32Array(RAIN_N * 3), rainPos = new Float32Array(RAIN_N * 6);
  for (let i = 0; i < RAIN_N; i++) { rainOff[i * 3] = (Math.random() - 0.5) * 90; rainOff[i * 3 + 1] = (Math.random() - 0.5) * 60; rainOff[i * 3 + 2] = (Math.random() - 0.5) * 90; }
  const rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: '#c3cfdc', transparent: true, opacity: 0, depthWrite: false })); rain.frustumCulled = false; rain.visible = false; scene.add(rain);
  function setWeather(cloud, rn, storm) { wxCloud = cloud; wxRain = rn; wxStorm = storm; }
  function lightning() { flashT = 0.35; }
  function weatherFrame(dt) {
    const c = cams[0]; if (!c) return;
    rain.visible = wxRain > 0.02; rain.material.opacity = Math.min(0.6, wxRain * 0.6);
    if (rain.visible) {
      const cp = c.cam.position, fall = (40 + 25 * wxStorm) * dt, slant = 6 * wxStorm;
      for (let i = 0; i < RAIN_N; i++) {
        let y = rainOff[i * 3 + 1] - fall; if (y < -30) y += 60; rainOff[i * 3 + 1] = y;
        const x = cp.x + rainOff[i * 3], yy = cp.y + y, z = cp.z + rainOff[i * 3 + 2];
        rainPos.set([x, yy, z, x + slant * 0.1, yy + 1.8, z], i * 6);
      }
      rainGeo.attributes.position.needsUpdate = true;
    }
    if (flashT > 0) { flashT -= dt; const k = flashT > 0.25 ? 1 : flashT > 0.18 ? 0.2 : flashT > 0.1 ? 0.8 : 0; hemi.intensity = baseHemi + k * 2.4; sun.intensity = baseSun + k; }
    else { hemi.intensity = baseHemi; sun.intensity = baseSun; }
  }
  // birds: a little flock crossing ahead of you now and then
  const birds = [];
  function addFlock(p) {
    const g = new THREE.Group(), n = 4 + (Math.random() * 6 | 0), m = new THREE.MeshBasicMaterial({ color: night > 0.6 ? '#1a1d26' : '#2b2f38', side: THREE.DoubleSide });
    const wing = new THREE.BufferGeometry(); wing.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, -0.5, 0, 1.4, 0.35, 0, 0.2], 3));
    for (let i = 0; i < n; i++) { const b = new THREE.Group(), L = new THREE.Mesh(wing, m), Rw = new THREE.Mesh(wing, m); Rw.scale.z = -1; b.add(L, Rw); b.position.set(-i * 2.4, (Math.random() - 0.5) * 1.5, (i % 2 ? 1 : -1) * i * 1.6); b.userData = { L, Rw, ph: Math.random() * 6 }; g.add(b); }
    const ahead = 180 + Math.random() * 260, side = (Math.random() - 0.5) * 120, a = p.psi;
    g.position.set(p.x + Math.cos(a) * ahead - Math.sin(a) * side, p.y + (Math.random() - 0.3) * 25, p.z + Math.sin(a) * ahead + Math.cos(a) * side);
    const dir = a + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1) + (Math.random() - 0.5) * 0.8; g.rotation.y = -dir; g.scale.setScalar(p.big ? 2.2 : 1.2);
    scene.add(g); birds.push({ g, dir, t: 0, sp: 9 + Math.random() * 5 });
  }
  // hot air balloons drifting along now and then, each in its own stripes
  const hots = [];
  function addHotAir(p) {
    const g = new THREE.Group(), pal = [['#ff6b5e', '#ffd166'], ['#2f6fb5', '#ffffff'], ['#7ee081', '#2a9d8f'], ['#b388ff', '#ffe14d'], ['#ff9f43', '#ff6b9d']][Math.random() * 5 | 0];
    const eg = new THREE.SphereGeometry(9, 24, 16), pa = eg.attributes.position, cols = new Float32Array(pa.count * 3), c0 = new THREE.Color(pal[0]), c1 = new THREE.Color(pal[1]);
    for (let i = 0; i < pa.count; i++) { const a = Math.atan2(pa.getZ(i), pa.getX(i)), c = Math.floor((a + Math.PI) / (Math.PI / 6)) % 2 ? c0 : c1; cols.set([c.r, c.g, c.b], i * 3); const y = pa.getY(i); if (y < 0) { const k = 1 + y / 14; pa.setX(i, pa.getX(i) * k); pa.setZ(i, pa.getZ(i) * k); } }
    eg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); eg.computeVertexNormals();
    g.add(new THREE.Mesh(eg, new THREE.MeshLambertMaterial({ vertexColors: true })));
    const basket = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 2), new THREE.MeshLambertMaterial({ color: '#8a6238' })); basket.position.y = -13; g.add(basket);
    const lp = []; for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) lp.push(x * 0.9, -12.2, z * 0.9, x * 3.2, -6.5, z * 3.2);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)); g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: '#5a4630' })));
    const ahead = 900 + Math.random() * 900, side = (Math.random() < 0.5 ? -1 : 1) * (120 + Math.random() * 380), a = p.psi;
    g.position.set(p.x + Math.cos(a) * ahead - Math.sin(a) * side, Math.max(60, p.y + 20 + Math.random() * 120), p.z + Math.sin(a) * ahead + Math.cos(a) * side);
    scene.add(g); hots.push({ g, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, ph: Math.random() * 6 });
  }
  function journeyFrame(planes, dt, t) {
    const lead = planes[0]; if (!lead) return;
    if (Math.random() < dt / 150 && hots.length < 2 && wxRain < 0.3 && night < 0.5) addHotAir(lead);
    for (let i = hots.length - 1; i >= 0; i--) { const h = hots[i]; h.g.position.x += h.vx * dt; h.g.position.z += h.vz * dt; h.g.position.y += Math.sin(t * 0.3 + h.ph) * 0.4 * dt; if (Math.hypot(h.g.position.x - lead.x, h.g.position.z - lead.z) > 5000) { scene.remove(h.g); h.g.traverse(m => { if (m.geometry) m.geometry.dispose(); if (m.material) m.material.dispose(); }); hots.splice(i, 1); } }
    weatherFrame(dt);
    if (Math.random() < dt / 35 && birds.length < 3 && wxRain < 0.3) addFlock(lead);
    for (let i = birds.length - 1; i >= 0; i--) {
      const b = birds[i]; b.t += dt; b.g.position.x += Math.cos(b.dir) * b.sp * dt; b.g.position.z += Math.sin(b.dir) * b.sp * dt;
      for (const c of b.g.children) { const f = Math.sin(t * 9 + c.userData.ph) * 0.7; c.userData.L.rotation.x = f; c.userData.Rw.rotation.x = -f; }
      if (b.t > 40 || Math.hypot(b.g.position.x - lead.x, b.g.position.z - lead.z) > 3000) { scene.remove(b.g); birds.splice(i, 1); }
    }
  }
  let jCam = 0;
  function tripCam(m) { jCam = m | 0; }
  // the name of the nearest town label on the map within reach, for 'over Hoffman Estates'
  function nearestPlace(x, z, reach) {
    let best = reach, name = null;
    for (const [, o] of jTiles) { if (o.near) continue; for (const c of o.g.children) if (c.isSprite && c.userData.place) { const d = Math.hypot(o.g.position.x + c.position.x - x, o.g.position.z + c.position.z - z); if (d < best) { best = d; name = c.userData.place; } } }
    return name;
  }
  return { tripCam, nearestPlace, setWeather, lightning, journeyStart, journeyStop, journeyVTile, journeyDropFar, journeyAnchor, journeyHas: k => jTiles.has(k), journeyFrame, setDaylight, dropTown, addTown,
    renderer, scene, setSpot, townHas: () => !!townGroup, addTownPiece: (T, piece) => { if (townGroup) townGroup.add(buildTown(T, piece)); }, sync, update, render, burst, shake, popBalloon, popFx, clearPlanes, resetCams, project, layout, camFor, objs };

  /* ---------- helpers ---------- */
  function textSprite(text, color, round) {
    const t = canvasTex(128, 64, (g, w, h) => {
      g.font = '800 40px "Baloo 2", system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      if (round) { g.fillStyle = color; g.beginPath(); g.arc(64, 32, 28, 0, 7); g.fill(); g.lineWidth = 5; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = '#fff'; g.fillText(text, 64, 34); }
      else { g.lineWidth = 8; g.strokeStyle = 'rgba(0,0,0,.35)'; g.strokeText(text, 64, 34); g.fillStyle = color; g.fillText(text, 64, 34); }
    });
    return new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  }
  function makeFlag() {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 6, 6), new THREE.MeshLambertMaterial({ color: '#ffffff' })); pole.position.y = 3; g.add(pole);
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.4), new THREE.MeshLambertMaterial({ color: '#ffcc33', side: THREE.DoubleSide })); fl.position.set(0, 5.2, 1.2); fl.rotation.y = Math.PI / 2; g.add(fl);
    const s = textSprite('Best', '#ffcc33'); s.position.y = 7.4; s.scale.set(4, 2, 1); g.add(s);
    return g;
  }
}

function prism() {
  const g = new THREE.BufferGeometry();
  const p = [-0.5, 0, -0.5, 0.5, 0, -0.5, 0, 1, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, 0, 1, 0.5];
  const idx = [0, 2, 1, 3, 4, 5, 0, 3, 5, 0, 5, 2, 1, 2, 5, 1, 5, 4, 0, 1, 4, 0, 4, 3];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx);
  const n = g.toNonIndexed(); n.computeVertexNormals(); return n;
}
// A folded paper plane, nose along +x, about 2 m long and 1.5 m across. tags: 0 paper, 1 fold, 2 player color.
function paperPlaneGeometry() {
  // a folded dart: a center keel, two flat inner folds and two wings with a little dihedral,
  // the back of each wing tip in the player's color
  const N = [1.05, 0.0, 0], S = [-0.95, 0.0, 0];
  const tris = [];
  for (const sd of [-1, 1]) {
    const C = [-0.95, 0.035, 0.26 * sd], TL = [-1.0, 0.19, 0.84 * sd], K = [-0.95, -0.34, 0.03 * sd], K2 = [0.45, -0.07, 0.012 * sd];
    const lerp = (a, b, f) => a.map((v, k) => v + (b[k] - v) * f), E = lerp(N, TL, 0.62), F = lerp(C, TL, 0.5);
    tris.push([N, C, S, 0], [N, F, C, 0], [N, E, F, 0], [E, TL, F, 2], [N, S, K, 1], [N, K, K2, 1]);
  }
  const pos = [], tags = [];
  for (const [a, b, c, tg] of tris) { pos.push(...a, ...b, ...c); tags.push(tg, tg, tg); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
  g.userData.tags = tags;
  return g;
}
// Free what a removed object owned. Shared shapes and the cached paint live for the whole game.
function disposeGroup(o) {
  if (!o.traverse) return;
  o.traverse(m => {
    if (m.isPoints || m.isLine || (m.geometry && m.geometry.userData.own)) m.geometry.dispose();
    if (m.isInstancedMesh) m.dispose();
    const mt = m.material; if (!mt || mt.userData.shared) return;
    if (mt.map && mt.map.userData.own) mt.map.dispose();
    mt.dispose();
  });
}
// A big plane for long trips: a smooth white airliner with swept wings, engines, a row of windows,
// a stripe and tail in the player's color, and navigation lights that blink.
function makeAirliner(color) {
  const g = new THREE.Group(), tint = new THREE.Color(color), white = new THREE.Color('#f5f6f8'), belly = new THREE.Color('#c4c9d0');
  const body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.12 });
  const paint = new THREE.MeshStandardMaterial({ color: '#eef0f3', roughness: 0.45, metalness: 0.12 }), tailM = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 });
  const grey = new THREE.MeshStandardMaterial({ color: '#9aa1a9', roughness: 0.35, metalness: 0.5 }), dark = new THREE.MeshStandardMaterial({ color: '#23272e', roughness: 0.3, metalness: 0.4 });
  // body: a lathe from tail to nose, turned to lie along x, painted white with a grey belly and a colored stripe
  const prof = [[0.05, -5.9], [0.22, -5.6], [0.45, -4.6], [0.62, -3.6], [0.68, -2.6], [0.7, 0], [0.7, 3.2], [0.66, 4.2], [0.56, 4.9], [0.38, 5.4], [0.16, 5.75], [0.0, 5.85]];
  const lg = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 40); lg.rotateZ(-Math.PI / 2);
  const pa = lg.attributes.position, cols = new Float32Array(pa.count * 3);
  for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), y = pa.getY(i), r = Math.hypot(y, pa.getZ(i)) || 1, k = y / r; const c = k < -0.45 ? belly : k > -0.12 && k < 0.04 && x < 4.6 ? tint : white; cols.set([c.r, c.g, c.b], i * 3); }
  lg.setAttribute('color', new THREE.BufferAttribute(cols, 3)); lg.computeVertexNormals(); g.add(new THREE.Mesh(lg, body));
  // a swept, tapered flat surface: root chord at the body, tip chord out at span
  const surface = (rootX0, rootX1, tipX0, tipX1, span, th, m) => {
    const sh = new THREE.Shape(); sh.moveTo(rootX0, 0); sh.lineTo(tipX0, span); sh.lineTo(tipX1, span); sh.lineTo(rootX1, 0); sh.closePath();
    const eg = new THREE.ExtrudeGeometry(sh, { depth: th, bevelEnabled: true, bevelThickness: th * 0.4, bevelSize: th * 0.4, bevelSegments: 1 }); eg.translate(0, 0, -th / 2); return new THREE.Mesh(eg, m);
  };
  for (const sd of [1, -1]) {
    const w = surface(1.1, -1.5, -1.9, -2.8, 5.6, 0.12, paint); w.rotation.x = sd * Math.PI / 2 + sd * -0.07; w.position.set(0, -0.32, 0.25 * sd); g.add(w);
    const wl = surface(0.1, -0.5, -0.5, -0.8, 0.7, 0.05, tailM); wl.position.set(-2.5, -0.1, 5.75 * sd); g.add(wl); // winglets
    const hs = surface(-3.9, -5.2, -5.3, -5.8, 2.3, 0.06, paint); hs.rotation.x = sd * Math.PI / 2 - sd * 0.05; hs.position.set(0, 0.15, 0.1 * sd); g.add(hs);
    // engine under each wing: nacelle, intake ring, fan, pylon
    const ez = 2.15 * sd, nac = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.28, 1.9, 24), grey); nac.rotation.z = Math.PI / 2; nac.position.set(0.35, -0.82, ez); g.add(nac);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.05, 8, 24), paint); ring.rotation.y = Math.PI / 2; ring.position.set(1.3, -0.82, ez); g.add(ring);
    const fan = new THREE.Mesh(new THREE.CircleGeometry(0.3, 20), dark); fan.rotation.y = Math.PI / 2; fan.position.set(1.22, -0.82, ez); g.add(fan); (g.userData.fans = g.userData.fans || []).push(fan);
    const py = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.36, 0.08), paint); py.position.set(0.2, -0.55, ez); g.add(py);
    // navigation light on the wing tip: red on the left, green on the right
    const nl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: sd < 0 ? '#ff3b30' : '#34e36b' })); nl.position.set(-2.55, -0.08, 5.65 * sd); g.add(nl);
  }
  const fin = surface(-3.3, -5.0, -5.4, -6.1, 2.4, 0.08, tailM); fin.position.set(0, 0.45, 0); g.add(fin);
  // windows down each side, and the cockpit
  const wg = new THREE.BoxGeometry(0.16, 0.13, 0.04), win = new THREE.InstancedMesh(wg, dark, 44), m4 = new THREE.Matrix4(); let n = 0;
  for (let k = 0; k < 22; k++) for (const sd of [1, -1]) { m4.makeTranslation(3.0 - k * 0.3, 0.2, sd * 0.685); win.setMatrixAt(n++, m4); }
  g.add(win);
  for (const sd of [1, -1]) { const cw = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.16, 0.05), dark); cw.position.set(4.95, 0.28, sd * 0.33); cw.rotation.y = -sd * 0.6; g.add(cw); }
  const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' })); strobe.position.set(-5.95, 0.15, 0); g.add(strobe); g.userData.strobe = strobe;
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: '#ff4436' })); beacon.position.set(0, -0.72, 0); g.add(beacon); g.userData.beacon = beacon;
  g.scale.setScalar(1.1);
  return g;
}
