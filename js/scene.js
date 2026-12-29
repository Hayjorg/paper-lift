// 3D drawing for Paper Lift with three.js: sky, ground, scenery, updraft columns, balloons,
// paper planes, trails and little effects, and one chase camera per player (split screen in co-op).
// Everything is built from simple shapes and small canvas textures, so the look is all ours.
import * as THREE from '../vendor/three.module.min.js';
import { PLAYER_COLORS } from './data.js';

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
  const clouds = [];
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

  function setSpot(sp) {
    spot = sp; theme = THEMES[sp.theme] || THEMES.yard;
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
    launch = makeLaunch(sp); scene.add(launch);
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
    const mesh = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    const root = new THREE.Group(); root.add(mesh); root.rotation.order = 'YZX'; scene.add(root);
    const shadow = new THREE.Mesh(geo.disc, new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.25, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; scene.add(shadow);
    const N = 90, tp = new Float32Array(N * 3), tg = new THREE.BufferGeometry(); tg.setAttribute('position', new THREE.BufferAttribute(tp, 3)); tg.setDrawRange(0, 0);
    const trail = new THREE.Points(tg, new THREE.PointsMaterial({ map: dotTex, color: col, size: 0.45, transparent: true, depthWrite: false, opacity: 0.8 })); scene.add(trail);
    const marker = textSprite(String(p.seat + 1), PLAYER_COLORS[p.seat % 4], true); marker.scale.set(1.6, 1.6, 1); scene.add(marker);
    o = { root, mesh, shadow, trail, tp, tg, N, marker, last: null }; planeObjs.set(p, o);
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

  /* ---------- per frame ---------- */
  const cams = [];
  function camFor(i) { if (!cams[i]) { const c = new THREE.PerspectiveCamera(68, 1, 0.3, 1600); c.position.set(-12, 6, 0); cams[i] = { cam: c, look: new THREE.Vector3(), shake: 0, init: false }; } return cams[i]; }
  const v3 = new THREE.Vector3(), v4 = new THREE.Vector3();

  function update(planes, t, dt, best) {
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
    }
    // updraft columns: chevrons and bits rise at the column's own speed; the one you ride glows
    for (const [, o] of objs) {
      const u = o.userData; if (!u) continue;
      if (u.kind === 'draft') {
        const d = u.d; u.tex.offset.y = -(t * d.str * 0.09 + d.phase) % 1;
        const riding = planes.some(p => p.lastDraft === d && p.inLift > 0.6 && p.state === 'fly');
        u.col.material.opacity = Math.min(0.85, 0.3 + d.str * 0.06) * (riding ? 1.35 : 1);
        const near = planes.some(p => Math.abs(p.x - d.x) < 180 && Math.abs(p.z - d.z) < 180);
        u.pts.visible = near;
        if (near) { const a = u.pts.geometry.attributes.position.array; for (let i = 0; i < u.seeds.length; i++) { const [f0, ang, rad] = u.seeds[i], f = (f0 + t * d.str * 0.025) % 1, aa = ang + t * 0.6; a[i * 3] = Math.cos(aa) * rad; a[i * 3 + 1] = f * u.h; a[i * 3 + 2] = Math.sin(aa) * rad; } u.pts.geometry.attributes.position.needsUpdate = true; }
      } else if (u.kind === 'balloon') { const b = u.b; o.position.y = b.y + Math.sin(b.bob + t * 1.6) * 0.3; o.visible = !b.popped; o.rotation.y = t * 0.4 + b.bob; }
    }
    if (best > 5) { bestRing.visible = true; bestRing.scale.set(best, best, 1); bestFlag.visible = true; bestFlag.position.set(best, 0, 0); } else { bestRing.visible = false; bestFlag.visible = false; }
    stepFx(dt);
    // chase cameras
    planes.forEach((p, i) => {
      const c = camFor(i), cam = c.cam;
      const fx2 = Math.cos(p.psi), fz2 = Math.sin(p.psi);
      const back = p.state === 'hold' ? 7 : 8.5, upOff = p.state === 'hold' ? 2.4 : 2.6 + Math.max(0, -p.th) * 3;
      v3.set(p.x - fx2 * back, Math.max(1.2, p.y + upOff), p.z - fz2 * back);
      v4.set(p.x + fx2 * 10, p.y + Math.sin(p.th) * 6 + 0.6, p.z + fz2 * 10);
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
      for (const cl of clouds) { if (cl.position.x < c.position.x - 700) cl.position.x += 1400; if (cl.position.x > c.position.x + 700) cl.position.x -= 1400; if (cl.position.z < c.position.z - 700) cl.position.z += 1400; if (cl.position.z > c.position.z + 700) cl.position.z -= 1400; }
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

  return { renderer, scene, setSpot, sync, update, render, burst, shake, popBalloon, clearPlanes, resetCams, project, layout, camFor, objs };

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
  const N = [1.0, 0.02, 0], TL = [-1.0, 0.12, -0.78], TR = [-1.0, 0.12, 0.78], TC = [-0.95, 0, 0], KB = [-0.95, -0.3, 0], ML = [-0.2, 0.06, -0.34], MR = [-0.2, 0.06, 0.34];
  const tris = [
    [N, ML, TC, 0], [ML, TL, TC, 2], [N, TC, MR, 0], [MR, TC, TR, 2], // wings, tips in the player color
    [N, TC, KB, 1], // keel
  ];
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
    const mt = m.material; if (!mt || mt.userData.shared) return;
    if (mt.map && mt.map.userData.own) mt.map.dispose();
    mt.dispose();
  });
}
