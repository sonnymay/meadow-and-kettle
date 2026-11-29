// Meadow & Kettle - Route B 3D test build.
// Three.js r160 (CDN via importmap). Everything else is local to meadow-3d/.

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------- tunables
const CHARACTER_URL = './assets/character-raider.glb';
const CHARACTER_HEIGHT = 1.6;      // world units, model is rescaled to this
const WALK_SPEED = 3.0;            // world units / second
const WALK_ANIM_SPEED = 1.15;      // walk clip timeScale (matches stride to speed)
const TURN_RATE = 12;              // higher = snappier turning
const FADE = 0.2;                  // idle <-> walk crossfade seconds
const CAM_OFFSET = new THREE.Vector3(0, 11, 11); // 45 degrees down, behind (+Z)
const CAM_FOLLOW = 5;              // camera lerp rate
const WORLD_HALF = 45;             // walkable half-extent
const OUTLINE_COLOR = 0x2b1d14;    // warm dark brown, softer than black

const params = new URLSearchParams(location.search);
const CHARACTER_OUTLINE = params.get('outline') !== '0'; // ?outline=0 disables the skinned outline

const hint = document.getElementById('hint');

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping; // keep hand-picked toon colours as-is
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xbfe0c8);
scene.fog = new THREE.Fog(0xbfe0c8, 30, 70);

const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.5, 200);

// ---------------------------------------------------------------- lights
const hemi = new THREE.HemisphereLight(0xdff1ff, 0x6e8f3c, 1.15);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xffe7c2, 2.4);
const SUN_OFFSET = new THREE.Vector3(-9, 16, 7); // late-morning sun from upper left
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -16;
sun.shadow.camera.right = 16;
sun.shadow.camera.top = 16;
sun.shadow.camera.bottom = -16;
sun.shadow.camera.near = 1;
sun.shadow.camera.far = 50;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
sun.shadow.radius = 4;
scene.add(sun, sun.target);

// ---------------------------------------------------------------- toon helpers
// 3-step gradient: shadow / mid / lit.
const gradientMap = (() => {
  const data = new Uint8Array([105, 185, 255]);
  const tex = new THREE.DataTexture(data, data.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
})();

function toon(color, extra = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap, ...extra });
}

// Smoothed normals for the outline hull: averages normals of vertices that share a
// position, so hard-edged (flat shaded / boxy) meshes don't crack open at corners.
function addOutlineNormals(geometry) {
  if (geometry.getAttribute('outlineNormal')) return geometry;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const pos = geometry.getAttribute('position');
  const nor = geometry.getAttribute('normal');
  const sums = new Map();
  const keys = new Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const k = `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
    keys[i] = k;
    let s = sums.get(k);
    if (!s) { s = [0, 0, 0]; sums.set(k, s); }
    s[0] += nor.getX(i); s[1] += nor.getY(i); s[2] += nor.getZ(i);
  }
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const s = sums.get(keys[i]);
    const len = Math.hypot(s[0], s[1], s[2]) || 1;
    out[i * 3] = s[0] / len; out[i * 3 + 1] = s[1] / len; out[i * 3 + 2] = s[2] / len;
  }
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
  return geometry;
}

// Inverted-hull outline material: BackSide, unlit dark colour, vertices pushed out
// along the smoothed normal. The push happens right after <begin_vertex>, i.e. in
// bind space BEFORE <skinning_vertex>, so on a SkinnedMesh the hull is skinned with
// the same bones as the body and follows the animation.
function outlineMaterial(thickness) {
  const mat = new THREE.MeshBasicMaterial({ color: OUTLINE_COLOR, side: THREE.BackSide });
  mat.fog = true;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.outlineThickness = { value: thickness };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 outlineNormal;\nuniform float outlineThickness;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normalize( outlineNormal ) * outlineThickness;');
  };
  mat.customProgramCacheKey = () => `outline-${thickness}`;
  return mat;
}

// thickness is in the mesh's local units.
function addOutline(mesh, thickness) {
  addOutlineNormals(mesh.geometry);
  let hull;
  if (mesh.isSkinnedMesh) {
    hull = new THREE.SkinnedMesh(mesh.geometry, outlineMaterial(thickness));
    hull.bind(mesh.skeleton, mesh.bindMatrix);
    hull.bindMode = mesh.bindMode;
  } else {
    hull = new THREE.Mesh(mesh.geometry, outlineMaterial(thickness));
  }
  hull.name = `${mesh.name || 'mesh'}-outline`;
  hull.position.copy(mesh.position);
  hull.quaternion.copy(mesh.quaternion);
  hull.scale.copy(mesh.scale);
  hull.castShadow = false;
  hull.receiveShadow = false;
  hull.frustumCulled = mesh.frustumCulled;
  hull.raycast = () => {};
  mesh.parent.add(hull);
  return hull;
}

// Deterministic per-position noise so coincident vertices of a non-indexed
// polyhedron move together (no cracks), giving lumpy "blob" canopies.
function lumpy(geometry, amount, seed) {
  const pos = geometry.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const h = Math.sin(v.x * 12.9898 + v.y * 78.233 + v.z * 37.719 + seed * 4.13) * 43758.5453;
    const n = (h - Math.floor(h)) * 2 - 1;
    v.multiplyScalar(1 + n * amount);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- grass texture
// Procedural, seamlessly tiling grass: mottled base + many short blades, each blade
// drawn at all wrap offsets so the tile edges match.
function makeGrassTexture() {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  const r = rng(7);

  g.fillStyle = '#6a9f45';
  g.fillRect(0, 0, S, S);

  const wrapDraw = (fn) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) fn(ox, oy);
  };

  // soft mottling patches
  for (let i = 0; i < 40; i++) {
    const x = r() * S, y = r() * S, rad = 14 + r() * 34;
    const light = r() < 0.5;
    const col = light ? 'rgba(150,190,90,0.18)' : 'rgba(60,105,45,0.16)';
    wrapDraw((ox, oy) => {
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      grd.addColorStop(0, col);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = grd;
      g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    });
  }

  // blades
  const blades = ['#5b9140', '#78ad4f', '#86b958', '#4f8538', '#94c464', '#6aa246'];
  g.lineCap = 'round';
  for (let i = 0; i < 1400; i++) {
    const x = r() * S, y = r() * S;
    const len = 4 + r() * 7;
    const lean = (r() - 0.5) * 5;
    g.strokeStyle = blades[(r() * blades.length) | 0];
    g.lineWidth = 1 + r() * 1.2;
    wrapDraw((ox, oy) => {
      g.beginPath();
      g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + lean * 0.3, y + oy - len * 0.6, x + ox + lean, y + oy - len);
      g.stroke();
    });
  }

  // a few tiny light flecks (sun catching blade tips)
  for (let i = 0; i < 160; i++) {
    const x = r() * S, y = r() * S;
    g.fillStyle = 'rgba(205,230,140,0.55)';
    wrapDraw((ox, oy) => g.fillRect(x + ox, y + oy, 1.4, 1.4));
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

function makeDirtTexture() {
  const W = 128, H = 256;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d');
  const r = rng(21);
  g.fillStyle = '#c8a46c';
  g.fillRect(0, 0, W, H);
  for (let i = 0; i < 500; i++) {
    const x = r() * W, y = r() * H, s = 1 + r() * 3;
    g.fillStyle = r() < 0.5 ? 'rgba(150,115,70,0.35)' : 'rgba(225,195,140,0.35)';
    g.fillRect(x, y, s, s);
    g.fillRect(x, y - H, s, s); g.fillRect(x, y + H, s, s); // tile along length
  }
  // fade both long edges to transparent so the path blends into the grass
  const img = g.getImageData(0, 0, W, H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const u = x / (W - 1);
      const edge = Math.min(u, 1 - u) / 0.22;
      img.data[(y * W + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, edge)));
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// ---------------------------------------------------------------- ground
const GROUND_SIZE = 200;
const grassTex = makeGrassTexture();
grassTex.repeat.set(GROUND_SIZE / 4, GROUND_SIZE / 4); // one tile per 4 world units

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
  toon(0xffffff, { map: grassTex })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// dirt path: a ribbon following a gentle curve
{
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-6, 0, -50),
    new THREE.Vector3(-3, 0, -22),
    new THREE.Vector3(1, 0, -8),
    new THREE.Vector3(0, 0, 4),
    new THREE.Vector3(3, 0, 16),
    new THREE.Vector3(9, 0, 50),
  ]);
  const SEG = 120;
  const positions = [], uvs = [], index = [];
  const up = new THREE.Vector3(0, 1, 0);
  const side = new THREE.Vector3();
  let along = 0;
  let prev = curve.getPoint(0);
  for (let i = 0; i <= SEG; i++) {
    const t = i / SEG;
    const p = curve.getPoint(t);
    along += p.distanceTo(prev);
    prev = p;
    const tan = curve.getTangent(t);
    side.crossVectors(up, tan).normalize();
    const w = 1.5 + Math.sin(t * 23) * 0.18 + Math.sin(t * 57) * 0.1;
    positions.push(p.x - side.x * w, 0.015, p.z - side.z * w, p.x + side.x * w, 0.015, p.z + side.z * w);
    uvs.push(0, along / 6, 1, along / 6);
    if (i < SEG) {
      const a = i * 2;
      index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  // make sure the ribbon faces up regardless of winding
  if (geo.getAttribute('normal').getY(0) < 0) {
    geo.setIndex(index.map((_, k, arr) => arr[k - (k % 3) + (2 - (k % 3))]));
    geo.computeVertexNormals();
  }
  const path = new THREE.Mesh(
    geo,
    toon(0xffffff, { map: makeDirtTexture(), transparent: true, depthWrite: false })
  );
  path.receiveShadow = true;
  path.renderOrder = 1;
  scene.add(path);
}

// ---------------------------------------------------------------- trees
const BARK = 0x7a5333;

function makeTrunk(height, rBottom, rTop, lean, seed) {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, height, 8, 4);
  geo.translate(0, height / 2, 0);
  // gentle twist / lean
  const pos = geo.getAttribute('position');
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = y / height;
    pos.setX(i, pos.getX(i) + Math.sin(t * Math.PI * 0.9 + seed) * lean * t);
    pos.setZ(i, pos.getZ(i) + Math.cos(t * 2.1 + seed) * lean * 0.4 * t);
  }
  geo.computeVertexNormals();
  // root flare: a squat cone at the base
  const flare = new THREE.CylinderGeometry(rBottom * 0.9, rBottom * 1.6, 0.45, 8);
  flare.translate(0, 0.22, 0);
  return mergeGeometries([geo.toNonIndexed(), flare.toNonIndexed()]);
}

function canopyBlobs(blobs, seed) {
  const geos = blobs.map(([x, y, z, rad, sy = 1], k) => {
    const g = lumpy(new THREE.IcosahedronGeometry(rad, 1), 0.09, seed + k);
    g.scale(1, sy, 1);
    g.translate(x, y, z);
    return g;
  });
  const merged = mergeGeometries(geos);
  merged.computeVertexNormals();
  return merged;
}

function finishTree(group, parts) {
  for (const { geo, color, outline } of parts) {
    // geometry is non-indexed with per-face normals, so it already reads faceted
    const m = new THREE.Mesh(geo, toon(color));
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
    addOutline(m, outline);
  }
  scene.add(group);
  return group;
}

function makeRoundTree(x, z, color, seed, rot = 0) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  g.rotation.y = rot;
  const canopy = canopyBlobs([
    [0, 3.5, 0, 1.45],
    [1.05, 3.0, 0.35, 1.05],
    [-1.0, 3.05, -0.25, 1.1],
    [0.15, 2.8, 1.0, 0.95],
    [-0.2, 4.3, -0.3, 0.9],
  ], seed);
  return finishTree(g, [
    { geo: makeTrunk(2.9, 0.32, 0.2, 0.25, seed), color: BARK, outline: 0.045 },
    { geo: canopy, color, outline: 0.06 },
  ]);
}

function makeWillow(x, z, seed) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const dome = canopyBlobs([
    [0, 4.0, 0, 1.5, 0.75],
    [1.0, 3.8, 0.4, 1.0, 0.8],
    [-1.0, 3.85, -0.2, 1.05, 0.8],
    [0.1, 3.7, -1.0, 0.95, 0.8],
    [-0.3, 3.75, 1.0, 0.95, 0.8],
  ], seed);
  // hanging fronds: long tapered cones around the dome rim, merged into one mesh
  const r = rng(seed * 31 + 5);
  const fronds = [];
  const N = 16;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2 + r() * 0.3;
    const rad = 1.35 + r() * 0.45;
    const len = 1.9 + r() * 0.9;
    const f = new THREE.ConeGeometry(0.38 + r() * 0.12, len, 6, 2);
    f.rotateX(Math.PI); // point down
    // slight outward splay
    f.rotateZ(Math.cos(a) * -0.12);
    f.rotateX(Math.sin(a) * 0.12);
    f.translate(Math.cos(a) * rad, 3.7 - len / 2, Math.sin(a) * rad);
    fronds.push(f.toNonIndexed());
  }
  const frondGeo = mergeGeometries(fronds);
  frondGeo.computeVertexNormals();
  return finishTree(g, [
    { geo: makeTrunk(3.3, 0.38, 0.22, 0.45, seed), color: BARK, outline: 0.045 },
    { geo: dome, color: 0xbcc84a, outline: 0.06 },
    { geo: frondGeo, color: 0xa9b93f, outline: 0.04 },
  ]);
}

const trees = [
  makeWillow(-6.5, -4.5, 3),
  makeRoundTree(7, -6, 0xf0a9bf, 11, 0.6),   // blossom pink
  makeRoundTree(-7.5, 6.5, 0x74ad4c, 17, 2.1), // leafy green
];

// peaches on the blossom tree (tiny, no outline, cheap)
{
  const peachGeo = new THREE.SphereGeometry(0.17, 10, 8);
  const peachMat = toon(0xffb48a);
  for (const [px, py, pz] of [[0.9, 3.2, 1.0], [-1.1, 3.4, 0.7], [0.4, 4.4, 0.8], [1.6, 2.9, -0.1]]) {
    const p = new THREE.Mesh(peachGeo, peachMat);
    p.position.set(px, py, pz);
    p.castShadow = true;
    trees[1].add(p);
  }
}

// trees block the walk target a little (simple circle push-out, not full collision)
const TREE_RADIUS = 0.9;

// ---------------------------------------------------------------- flowers (one instanced draw call)
{
  const r = rng(99);
  const geo = new THREE.IcosahedronGeometry(0.07, 0);
  const mat = toon(0xffffff);
  const COUNT = 260;
  const flowers = new THREE.InstancedMesh(geo, mat, COUNT);
  const palette = [0xffffff, 0xf3eefc, 0xb9a4e8, 0x9f8ad6, 0xfff1a8].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  let n = 0;
  while (n < COUNT) {
    // clusters
    const cx = (r() - 0.5) * 60, cz = (r() - 0.5) * 60;
    if (Math.abs(cx) < 2.5 && Math.abs(cz) < 2.5) continue;
    const col = palette[(r() * palette.length) | 0];
    const k = 5 + ((r() * 6) | 0);
    for (let i = 0; i < k && n < COUNT; i++, n++) {
      m.makeTranslation(cx + (r() - 0.5) * 1.1, 0.08 + r() * 0.08, cz + (r() - 0.5) * 1.1);
      flowers.setMatrixAt(n, m);
      flowers.setColorAt(n, col);
    }
  }
  flowers.instanceMatrix.needsUpdate = true;
  scene.add(flowers);
}

// ---------------------------------------------------------------- blueberry blob monster
const blob = (() => {
  const root = new THREE.Group();
  root.position.set(2.6, 0, -1.6);
  scene.add(root);

  const squash = new THREE.Group(); // squash & stretch pivots at the blob's base
  root.add(squash);

  const R = 0.55;
  const bodyGeo = new THREE.SphereGeometry(R, 28, 18);
  bodyGeo.scale(1.08, 0.8, 1.0);
  bodyGeo.translate(0, R * 0.8, 0);
  const body = new THREE.Mesh(bodyGeo, toon(0x5d6fe0));
  body.castShadow = true;
  body.receiveShadow = true;
  squash.add(body);
  addOutline(body, 0.03);

  // face (on +Z side)
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x1d1b38 });
  const eyeGeo = new THREE.SphereGeometry(0.055, 10, 8);
  eyeGeo.scale(1, 0.55, 0.5); // happy squint
  for (const sx of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sx * 0.17, R * 0.86, R * 0.93);
    eye.rotation.z = sx * -0.25;
    squash.add(eye);
    const blush = new THREE.Mesh(
      new THREE.CircleGeometry(0.075, 14),
      new THREE.MeshBasicMaterial({ color: 0xff8fb8, transparent: true, opacity: 0.75 })
    );
    blush.position.set(sx * 0.3, R * 0.7, R * 0.86);
    blush.rotation.y = sx * 0.45;
    squash.add(blush);
  }
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(0.045, 0.012, 6, 12, Math.PI),
    eyeMat
  );
  mouth.position.set(0, R * 0.7, R * 1.0);
  mouth.rotation.z = Math.PI; // smile
  squash.add(mouth);

  // sprout: stem + two leaves
  const sprout = new THREE.Group();
  sprout.position.set(0, R * 1.58, 0);
  squash.add(sprout);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.025, 0.14, 6), toon(0x4d8a34));
  stem.position.y = 0.06;
  sprout.add(stem);
  const leafGeo = new THREE.SphereGeometry(0.09, 10, 6);
  leafGeo.scale(1.3, 0.25, 0.65);
  for (const sx of [-1, 1]) {
    const leaf = new THREE.Mesh(leafGeo, toon(0x6fbf45));
    leaf.position.set(sx * 0.09, 0.13, 0);
    leaf.rotation.z = sx * 0.45;
    leaf.castShadow = true;
    sprout.add(leaf);
    addOutline(leaf, 0.012);
  }

  return { root, squash, sprout };
})();

// ---------------------------------------------------------------- click marker
const marker = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.32, 24),
  new THREE.MeshBasicMaterial({ color: 0xfff6d8, transparent: true, opacity: 0, depthWrite: false })
);
marker.rotation.x = -Math.PI / 2;
marker.position.y = 0.03;
marker.renderOrder = 2;
scene.add(marker);
let markerAge = 1;

// ---------------------------------------------------------------- character
const player = new THREE.Group(); // logical position/heading; the model lives inside
scene.add(player);
let mixer = null;
let actions = { idle: null, walk: null };
let moving = false;
const target = new THREE.Vector3();
let heading = 0; // radians, 0 = facing +Z (towards camera)

function toonifyMaterial(m) {
  const t = new THREE.MeshToonMaterial({
    color: m.color ? m.color.clone() : new THREE.Color(0xffffff),
    map: m.map || null,
    gradientMap,
    transparent: m.transparent,
    opacity: m.opacity,
    alphaTest: m.alphaTest,
    side: m.side,
  });
  t.name = `${m.name || 'mat'}-toon`;
  return t;
}

function setAction(name) {
  const next = actions[name];
  if (!next) return;
  for (const [key, a] of Object.entries(actions)) {
    if (!a || key === name) continue;
    a.fadeOut(FADE);
  }
  next.reset().setEffectiveWeight(1).fadeIn(FADE).play();
}

function placeholderCharacter() {
  // used only if the GLB fails to load, so the slice still plays
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.35, 0.7, 4, 12), toon(0x6c9a4a));
  body.position.y = 0.7;
  body.castShadow = true;
  g.add(body);
  addOutline(body, 0.03);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.38, 16, 12), toon(0xf1c9a0));
  head.position.y = 1.45;
  head.castShadow = true;
  g.add(head);
  addOutline(head, 0.03);
  return g;
}

new GLTFLoader().load(
  CHARACTER_URL,
  (gltf) => {
    const model = gltf.scene;

    // rescale to CHARACTER_HEIGHT, feet on the ground
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const s = CHARACTER_HEIGHT / size.y;
    model.scale.setScalar(s);
    model.position.y = -box.min.y * s;

    const meshes = [];
    model.traverse((o) => {
      if (o.isMesh) meshes.push(o);
    });
    for (const o of meshes) {
      o.material = Array.isArray(o.material) ? o.material.map(toonifyMaterial) : toonifyMaterial(o.material);
      o.castShadow = true;
      o.receiveShadow = true;
      o.frustumCulled = false; // skinned bounds don't track animation
      if (CHARACTER_OUTLINE) addOutline(o, 0.018); // model units (~0.72 tall before scaling)
    }

    player.add(model);

    mixer = new THREE.AnimationMixer(model);
    const clip = (n) => THREE.AnimationClip.findByName(gltf.animations, n);
    const idleClip = clip('idle');
    const walkClip = clip('walk');
    if (idleClip) actions.idle = mixer.clipAction(idleClip);
    if (walkClip) {
      actions.walk = mixer.clipAction(walkClip);
      actions.walk.timeScale = WALK_ANIM_SPEED;
    }
    if (actions.idle) actions.idle.play();
    hint.textContent = 'Click or tap to walk';
  },
  undefined,
  (err) => {
    console.error('Character failed to load', err);
    player.add(placeholderCharacter());
    hint.textContent = 'Click or tap to walk (character model failed to load - placeholder shown)';
    hint.classList.add('error');
  }
);

// ---------------------------------------------------------------- input
const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const ndc = new THREE.Vector2();
const hit = new THREE.Vector3();
let pointerDown = false;
let activePointer = null;

function pickGround(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(ndc, camera);
  return raycaster.ray.intersectPlane(groundPlane, hit);
}

function setTarget(p, showMarker) {
  target.set(
    THREE.MathUtils.clamp(p.x, -WORLD_HALF, WORLD_HALF),
    0,
    THREE.MathUtils.clamp(p.z, -WORLD_HALF, WORLD_HALF)
  );
  // nudge targets out of tree trunks
  for (const t of trees) {
    const dx = target.x - t.position.x, dz = target.z - t.position.z;
    const d = Math.hypot(dx, dz);
    if (d < TREE_RADIUS) {
      const k = d > 1e-4 ? TREE_RADIUS / d : 0;
      target.x = t.position.x + (k ? dx * k : TREE_RADIUS);
      target.z = t.position.z + (k ? dz * k : 0);
    }
  }
  if (showMarker) {
    marker.position.set(target.x, 0.03, target.z);
    markerAge = 0;
  }
  if (!moving && target.distanceTo(player.position) > 0.05) {
    moving = true;
    setAction('walk');
  }
}

renderer.domElement.addEventListener('pointerdown', (ev) => {
  if (activePointer !== null) return;
  activePointer = ev.pointerId;
  pointerDown = true;
  renderer.domElement.setPointerCapture(ev.pointerId);
  if (pickGround(ev)) setTarget(hit, true);
});
renderer.domElement.addEventListener('pointermove', (ev) => {
  // hold-and-drag keeps steering (RO style)
  if (!pointerDown || ev.pointerId !== activePointer) return;
  if (pickGround(ev)) setTarget(hit, false);
});
const release = (ev) => {
  if (ev.pointerId !== activePointer) return;
  pointerDown = false;
  activePointer = null;
};
renderer.domElement.addEventListener('pointerup', release);
renderer.domElement.addEventListener('pointercancel', release);
renderer.domElement.addEventListener('contextmenu', (ev) => ev.preventDefault());

// ---------------------------------------------------------------- resize
function camDistanceScale() {
  const aspect = window.innerWidth / window.innerHeight;
  return aspect < 1 ? THREE.MathUtils.clamp(1 / aspect, 1, 1.6) : 1; // pull back on portrait phones
}
const camOffset = new THREE.Vector3();
function onResize() {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  camOffset.copy(CAM_OFFSET).multiplyScalar(camDistanceScale());
}
window.addEventListener('resize', onResize);
onResize();

// initial camera snap
const camLook = new THREE.Vector3();
camera.position.copy(player.position).add(camOffset);
camera.lookAt(player.position);

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
const tmp = new THREE.Vector3();
const desiredCam = new THREE.Vector3();

function wrapAngle(a) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}

function update(dt, t) {
  // movement
  if (moving) {
    tmp.subVectors(target, player.position);
    tmp.y = 0;
    const dist = tmp.length();
    if (dist < 0.04) {
      player.position.x = target.x;
      player.position.z = target.z;
      moving = false;
      setAction('idle');
    } else {
      const desired = Math.atan2(tmp.x, tmp.z);
      heading += wrapAngle(desired - heading) * (1 - Math.exp(-TURN_RATE * dt));
      // ease off speed while still turning hard so tight clicks don't orbit the target
      const facing = Math.cos(wrapAngle(desired - heading));
      const step = Math.min(dist, WALK_SPEED * dt * THREE.MathUtils.clamp(facing, 0.35, 1));
      player.position.addScaledVector(tmp.normalize(), step);
    }
  }
  player.rotation.y = heading;

  if (mixer) mixer.update(dt);

  // camera follow (frame-rate independent lerp)
  desiredCam.copy(player.position).add(camOffset);
  const k = 1 - Math.exp(-CAM_FOLLOW * dt);
  camera.position.lerp(desiredCam, k);
  camLook.copy(camera.position).sub(camOffset);
  camera.lookAt(camLook);

  // sun + shadow frustum follow the player so the shadow map stays crisp
  sun.target.position.copy(camLook);
  sun.position.copy(camLook).add(SUN_OFFSET);

  // blob: squash & stretch idle bounce, slowly turns to watch the player
  const b = Math.sin(t * 3.4);
  const hop = Math.max(0, Math.sin(t * 3.4 + 0.6));
  blob.squash.scale.set(1 - 0.07 * b, 1 + 0.1 * b, 1 - 0.07 * b);
  blob.squash.position.y = hop * hop * 0.06;
  blob.sprout.rotation.z = Math.sin(t * 3.4 - 0.8) * 0.18;
  const look = Math.atan2(player.position.x - blob.root.position.x, player.position.z - blob.root.position.z);
  blob.root.rotation.y += wrapAngle(look - blob.root.rotation.y) * (1 - Math.exp(-1.5 * dt));

  // click marker fade
  if (markerAge < 1) {
    markerAge = Math.min(1, markerAge + dt * 1.8);
    marker.material.opacity = 0.85 * (1 - markerAge);
    marker.scale.setScalar(0.7 + markerAge * 0.6);
  }
}

// small console handle for poking at the test build (window.m3d in devtools)
window.m3d = { scene, camera, player, actions, target, get moving() { return moving; } };

renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt, clock.elapsedTime);
  renderer.render(scene, camera);
});
