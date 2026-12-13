import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { createConsole, dotSvg } from "./console.js";
import { createSound, TRACK } from "./sound.js";

// Same models and colours as Sources/Spuki/UI/SpeakerModels.swift.
const MODELS = [
  { id: "alloy", name: "ALLOY", desc: "Brushed steel, sheet-metal horn" },
  {
    id: "tulip", name: "TULIP", desc: "Painted fibreboard, round horn",
    finishes: [
      ["cream", "CREAM", "#FFF1D6"],
      ["bubblegum", "BUBBLEGUM", "#FF8FC7"],
      ["butter", "BUTTER", "#FFE14D"],
      ["lilac", "LILAC", "#B48CFF"],
      ["tomato", "TOMATO", "#FF4A2E"],
      ["cobalt", "COBALT", "#2E5BFF"],
      ["babyblue", "BABY BLUE", "#7FD3FF"],
      ["tangerine", "TANGERINE", "#FF8A1F"],
      ["pistachio", "PISTACHIO", "#A8E07A"],
      ["chocolate", "CHOCOLATE", "#4A2414"],
      ["black", "BLACK", "#1C1C1E"],
    ],
  },
  {
    id: "hive", name: "SUMMER", desc: "Birch ply, frosted glass, eight-cell horn",
    // Any front goes with any horn; cream and black is the default.
    finishes: [
      ["cream", "CREAM", "#FFF1D6"],
      ["bubblegum", "BUBBLEGUM", "#FF8FC7"],
      ["butter", "BUTTER", "#FFE14D"],
      ["lilac", "LILAC", "#B48CFF"],
      ["tomato", "TOMATO", "#FF4A2E"],
      ["cobalt", "COBALT", "#2E5BFF"],
      ["babyblue", "BABY BLUE", "#7FD3FF"],
      ["tangerine", "TANGERINE", "#FF8A1F"],
      ["pistachio", "PISTACHIO", "#A8E07A"],
      ["chocolate", "CHOCOLATE", "#4A2414"],
      ["black", "BLACK", "#1C1C1E"],
    ],
    horns: [
      ["black", "BLACK", "#111111"],
      ["cherry", "CHERRY", "#E8173A"],
      ["hotpink", "HOT PINK", "#FF3D9A"],
      ["sunflower", "SUNFLOWER", "#FFC300"],
      ["kelly", "KELLY GREEN", "#12B35A"],
      ["cobalt", "COBALT", "#1F4BFF"],
      ["cream", "CREAM", "#F3EBD8"],
    ],
  },
  {
    id: "bell", name: "BELL", desc: "Painted box, round ivory horn",
    finishes: [
      ["powder", "POWDER BLUE", "#8EA8C8"],
      ["blush", "BLUSH", "#E3B5BD"],
      ["butter", "BUTTER", "#EAD7A0"],
      ["mint", "MINT", "#A9CDB9"],
      ["lavender", "LAVENDER", "#B9B0D8"],
      ["black", "BLACK", "#1C1C1E"],
    ],
  },
];
// Earlier ALLOYs, kept for reference: not in the picker; open the page with ?model=<id>.
const LEGACY = [
  { id: "alloy-legacy", name: "ALLOY LEGACY", desc: "Brushed steel, wide sector horn" },
  { id: "alloy-neck", name: "ALLOY NECK", desc: "Brushed steel, cast neck horn" },
];

// --- Wordmark: "spuki" on a pixel grid, like the notes the horn throws out. ---
const GLYPHS = {
  s: ["...", "...", "###", "#..", "###", "..#", "###", "...", "..."],
  p: ["...", "...", "###", "#.#", "#.#", "###", "#..", "#..", "#.."],
  u: ["...", "...", "#.#", "#.#", "#.#", "#.#", "###", "...", "..."],
  k: ["#..", "#..", "#.#", "#.#", "##.", "#.#", "#.#", "...", "..."],
  i: ["#", ".", "#", "#", "#", "#", "#", ".", "."],
};
{
  const svg = document.getElementById("wordmark");
  let x = 0;
  let rects = "";
  for (const ch of "spuki") {
    const g = GLYPHS[ch];
    g.forEach((row, y) => [...row].forEach((c, dx) => {
      if (c === "#") rects += `<rect x="${x + dx}" y="${y}" width="1" height="1"/>`;
    }));
    x += g[0].length + 1;
  }
  // And the horn's eighth note beside it, in the notes' pink (PixelNotes.swift).
  x += 1;
  ["..####", "..#..#", "..#.##", "..#...", "..#...", "..#...", "###...", "###..."].forEach((row, y) =>
    [...row].forEach((c, dx) => {
      if (c === "#") rects += `<rect class="note" x="${x + dx}" y="${y}" width="1" height="1"/>`;
    }));
  x += 7;
  svg.setAttribute("viewBox", `0 0 ${x - 1} 9`);
  svg.innerHTML = rects;
}

// Small labels in the console's dot face, the words kept for screen readers.
document.querySelectorAll("[data-dot]").forEach((el) => {
  el.setAttribute("aria-label", el.textContent);
  el.innerHTML = dotSvg(el.dataset.dot);
});

// --- Scene ---
const stage = document.getElementById("stage");
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
// Neutral keeps the front colours as picked; ACES bleaches the pale ones.
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.toneMappingExposure = 0.95;
stage.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;

const camera = new THREE.PerspectiveCamera(28, 1, 0.01, 50);
// Far enough that the speaker fills about a quarter of the height; scroll or pinch to come closer.
const CAMERA_HOME = new THREE.Vector3(0.94, 0.61, 2.44);
camera.position.copy(CAMERA_HOME);
// A little further back than that on the first screen, so the speakers and colours under it fit.
let zoom = matchMedia("(max-width: 700px)").matches ? 0.62 : 0.92, zoomTarget = zoom;   // distance as a share of CAMERA_HOME's
const ZOOM_MIN = 0.4, ZOOM_MAX = 1.35;

const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(-1.2, 2.2, 1.6);
scene.add(key);
// From behind and to the right, so its edges stand out against the black.
const rim = new THREE.DirectionalLight(0xffffff, 1.3);
rim.position.set(1.8, 1.6, -2.2);
scene.add(rim);

// A glossy black floor, as on the posters: the speaker mirrored below it, fading out within a
// short way of its feet. Only the reflection is drawn; where nothing reflects the page shows through.
const FLOOR_SHADER = {
  name: "FloorReflection",
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, spread: { value: 0 } },
  vertexShader: /* glsl */`
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vPos;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vPos = position.xy;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */`
    uniform vec3 color;
    uniform float spread;   // 1 while the whole row stands out: fade by depth only, so the ends reflect too
    uniform sampler2D tDiffuse;
    varying vec4 vUv;
    varying vec2 vPos;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec4 base = texture2DProj(tDiffuse, vUv);
      // Seen from this low, a point h above the floor reflects about 4h nearer the camera, so the
      // fade runs over most of a metre to cover the lower third or so of the speaker.
      float fade = smoothstep(0.85, 0.0, length(vec2(vPos.x * (1.0 - spread), vPos.y)));
      gl_FragColor = vec4(base.rgb * color, base.a * fade * fade);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};
const floor = new Reflector(new THREE.PlaneGeometry(6, 6), { shader: FLOOR_SHADER, color: 0xb4b4b4, textureWidth: 1024, textureHeight: 1024 });
floor.material.transparent = true;
floor.material.depthWrite = false;
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// --- Turning it: the camera stays put and the speaker itself rolls any way it is dragged,
// upside down included. Let go and it coasts; leave it and it rights itself and spins slowly.
const pivot = new THREE.Group();          // turns about the speaker's middle
const lookAt = new THREE.Vector3();
const spin = new THREE.Vector2();         // angular velocity, rad/s: x about world up, y about screen right
let dragging = null;                      // last pointer position while dragging
let lastTouch = -Infinity;
const IDLE = 6;                           // seconds before it rights itself
const AUTO_SPIN = 0.14;                   // rad/s once upright again
let lift = 0;                             // how far it is raised so a tipped speaker stays above the floor

renderer.domElement.addEventListener("pointerdown", (e) => {
  dragging = { x: e.clientX, y: e.clientY, t: performance.now() };
  renderer.domElement.setPointerCapture(e.pointerId);
  spin.set(0, 0);
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const now = performance.now();
  const dx = e.clientX - dragging.x, dy = e.clientY - dragging.y;
  const dt = Math.max((now - dragging.t) / 1000, 1 / 240);
  const k = 0.008;                        // radians per pixel
  turn(dx * k, dy * k);
  spin.set((dx * k) / dt, (dy * k) / dt).multiplyScalar(0.5).add(spin.clone().multiplyScalar(0.5));
  dragging = { x: e.clientX, y: e.clientY, t: now };
  lastTouch = clock.elapsedTime;
});
const endDrag = () => {
  if (dragging && performance.now() - dragging.t > 80) spin.set(0, 0);   // held still before letting go
  dragging = null;
  lastTouch = clock.elapsedTime;
};
renderer.domElement.addEventListener("pointerup", endDrag);
renderer.domElement.addEventListener("pointercancel", endDrag);

// Two fingers on a phone pinch to zoom; while they are down the speaker doesn't turn.
const touches = new Map();
let pinch = null;                         // { dist, zoom } when the second finger lands
const spread = () => { const [a, b] = [...touches.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
renderer.domElement.addEventListener("pointerdown", (e) => {
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) { pinch = { dist: spread(), zoom: zoomTarget }; dragging = null; spin.set(0, 0); }
});
renderer.domElement.addEventListener("pointermove", (e) => {
  if (!touches.has(e.pointerId)) return;
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && touches.size === 2) {
    zoomTarget = THREE.MathUtils.clamp(pinch.zoom * pinch.dist / Math.max(spread(), 1), ZOOM_MIN, ZOOM_MAX);
    dragging = null;
    lastTouch = clock.elapsedTime;
  }
});
const fingerUp = (e) => { touches.delete(e.pointerId); if (touches.size < 2) pinch = null; };
renderer.domElement.addEventListener("pointerup", fingerUp);
renderer.domElement.addEventListener("pointercancel", fingerUp);

// Pinch on a trackpad (it arrives as a ctrl-wheel) to zoom; a plain wheel scrolls on down into the intro.
renderer.domElement.addEventListener("wheel", (e) => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  zoomTarget = THREE.MathUtils.clamp(zoomTarget * Math.exp(e.deltaY * 0.01), ZOOM_MIN, ZOOM_MAX);
}, { passive: false });

const _q = new THREE.Quaternion();
const _right = new THREE.Vector3();
function turn(yaw, pitch) {
  _q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
  pivot.quaternion.premultiply(_q);
  _right.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
  _q.setFromAxisAngle(_right, pitch);
  pivot.quaternion.premultiply(_q);
}

// Upright again, facing wherever it faces now.
function uprightTarget() {
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(pivot.quaternion);
  if (Math.hypot(f.x, f.z) < 1e-3) f.set(0, 0, 1);   // looking straight up or down: any heading will do
  return new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(f.x, f.z));
}

function resize() {
  const { clientWidth: w, clientHeight: h } = stage;
  renderer.setSize(w, h, false);
  renderer.domElement.style.width = w + "px";
  renderer.domElement.style.height = h + "px";
  camera.aspect = w / h;
  // On a tall, narrow screen hold the width instead of the height, so the speaker still fits.
  const t = Math.tan(THREE.MathUtils.degToRad(14));
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(t * Math.max(1, 1.2 / camera.aspect)));
  camera.updateProjectionMatrix();
  floor.getRenderTarget().setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
}
new ResizeObserver(resize).observe(stage);
resize();

// --- Models ---
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();
const holder = new THREE.Group();
// DESIGN → SIZE. The holder's origin is on the floor, so it grows and shrinks standing where it is.
let size = 1, sizeTarget = 1;
scene.add(holder);
holder.add(pivot);
let current = null;      // { model, root, cone: [{ node, rest }], boards: [materials], horns: [materials] }
let finishFor = {};      // model id -> finish id, like the app remembers per model
let hornFor = {};        // model id -> horn colour id
const finishOf = (m) => m.finishes && (finishFor[m.id] ?? m.finishes[0][0]);
const hornOf = (m) => m.horns && (hornFor[m.id] ?? m.horns[0][0]);

function load(model) {
  if (!cache.has(model.id)) {
    cache.set(model.id, loader.loadAsync(`models/${model.id}.glb`).then((gltf) => prepare(model, gltf.scene)));
  }
  return cache.get(model.id);
}

function prepare(model, root) {
  const boards = [];
  const horns = [];
  const cone = [];
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of mats) {
      if (/^(Fibreboard|Frosted glass|Blue paint)/.test(m.name)) boards.push(m);
      if (model.horns && /^Horn (black|bezel)/.test(m.name)) horns.push(m);
      if (m.transmission > 0) m.thickness = 0.004;
    }
    if (/^(Cone|Dust[ _]cap|Cap[ _]vent)/.test(o.name)) cone.push({ node: o, rest: o.position.clone() });
  });

  // Sit it on the floor, centred, and scale so every model reads the same size.
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const s = 0.42 / Math.max(size.x, size.y, size.z);
  root.scale.setScalar(s);
  box.setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  const height = box.max.y - box.min.y;

  // Notes come out of the middle of the horn's front.
  root.updateMatrixWorld(true);
  const horn = new THREE.Box3();
  root.traverse((o) => o.isMesh && /^Horn/.test(o.name) && horn.expandByObject(o));
  const mouth = horn.isEmpty() ? new THREE.Vector3(0, height, 0)
    : new THREE.Vector3((horn.min.x + horn.max.x) / 2, (horn.min.y + horn.max.y) / 2, horn.max.z);
  // Hang it from its middle so it turns about its centre, not its base.
  root.position.y -= height / 2;
  root.updateMatrixWorld(true);
  const mouthLocal = root.worldToLocal(mouth.clone().setY(mouth.y - height / 2));
  return { model, root, cone, boards, horns, height, mouth: mouthLocal };
}

function applyFinish(entry, defaults = false) {
  const f = entry.model.finishes;
  if (!f) return;
  const id = defaults ? f[0][0] : finishOf(entry.model);
  const hex = f.find((x) => x[0] === id)[2];
  for (const m of entry.boards) m.color.set(hex);
  const h = entry.model.horns;
  if (!h) return;
  // Black is gloss; the colours are a satin moulded plastic (speaker_hive.py, paint_horn).
  const horn = defaults ? h[0][0] : hornOf(entry.model);
  const black = horn === "black";
  for (const m of entry.horns) {
    m.color.set(h.find((x) => x[0] === horn)[2]);
    m.roughness = black ? (m.name.startsWith("Horn bezel") ? 0.32 : 0.12) : 0.42;
    if ("clearcoat" in m) m.clearcoat = black ? (m.name.startsWith("Horn bezel") ? 0.2 : 0.6) : 0.15;
  }
}

// What the page and the console both show: model, front colour, horn colour.
const choice = () => ({
  id: selected.id,
  finish: finishOf(selected) ?? null,
  horn: hornOf(selected) ?? null,
});

const loading = document.getElementById("loading");
let showing = 0;   // guards against a slow load landing after a newer pick

async function show(model) {
  const ticket = ++showing;
  loading.hidden = false;
  const entry = await load(model);
  if (ticket !== showing) return;
  loading.hidden = true;
  pivot.clear();
  pivot.add(entry.root);
  pivot.position.y = entry.height / 2;
  lift = 0;
  current = entry;
  applyFinish(entry);
  lookAt.set(0, entry.height * 0.5 * size, 0);
  popIn = 0;
  renderPicker();
}

// --- The showroom: on the first screen every speaker stands in a row, head on, as on a gallery
// floor. The one picked is the real one (the holder, moved to its place in the row); the others are
// copies in their default colours. Scroll on, or open the console or a document, and the others
// sink away while the camera comes round to the one picked.
const shelf = new THREE.Group();
const pickMark = document.getElementById("pick-mark");
scene.add(shelf);
const shelfItems = new Map();    // model -> the copy's group
let gallery = 1;                  // 1 on the first screen, 0 once the page has moved on
const SLOT = () => (innerWidth <= 700 ? 0.46 : 0.56);
const slotX = (m) => (MODELS.indexOf(m) - (MODELS.length - 1) / 2) * SLOT();
async function stock(model) {
  const entry = await load(model);
  const root = entry.root.clone(true);
  const copy = { model, boards: [], horns: [] };
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (/^(Fibreboard|Frosted glass|Blue paint)/.test(m.name)) copy.boards.push(m);
      if (model.horns && /^Horn (black|bezel)/.test(m.name)) copy.horns.push(m);
    }
  });
  applyFinish(copy, true);
  const g = new THREE.Group();
  g.add(root);
  g.position.y = entry.height / 2;
  g.userData.model = model;
  g.userData.height = entry.height;
  shelf.add(g);
  shelfItems.set(model, g);
}
MODELS.forEach(stock);
const _gPos = new THREE.Vector3(), _gLook = new THREE.Vector3(), _look = new THREE.Vector3(), _seam = new THREE.Vector3();
// Straight on, far enough back for the whole row with a margin either side.
function galleryView() {
  const half = SLOT() * (MODELS.length - 1) / 2 + (innerWidth <= 700 ? 0.24 : 0.34);
  const d = Math.max(2.4, half / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect));
  // Looking above the row, so it stands low in the frame with the wall over it, as in a magazine.
  _gPos.set(0, 0.42, d);
  _gLook.set(0, 0.42, 0);
}
// Each one in the row turned to face the camera, so none shows its side.
const faceCamera = (x) => -Math.atan2(x, _gPos.z);

// --- Click the speaker to push the woofer ---
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let down = null;
let thump = 1;          // 0 → 1 over one push
let thumpAmp = 1;
let popIn = 1;
renderer.domElement.addEventListener("pointerdown", (e) => (down = [e.clientX, e.clientY]));
// Which speaker in the row the raycaster (already aimed) meets, if any.
function speakerAt() {
  const hit = raycaster.intersectObjects([shelf, holder], true)[0];
  if (!hit) return null;
  let o = hit.object;
  while (o && !o.userData.model && o !== holder) o = o.parent;
  return o === holder ? selected : o?.userData.model ?? null;
}
// Over one in the row, the pointer says it can be clicked.
renderer.domElement.addEventListener("pointermove", (e) => {
  if (gallery < 0.5 || e.buttons) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  stage.classList.toggle("over-speaker", !!speakerAt());
});
renderer.domElement.addEventListener("pointerup", (e) => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4 || !current) return;
  const r = renderer.domElement.getBoundingClientRect();
  pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  // In the row, a speaker clicked is picked and the console comes in with it, its woofer going.
  const m = gallery > 0.5 && speakerAt();
  if (m) {
    pick(m);
    setConsole(true);
    load(m).then(() => { thump = 0; thumpAmp = 1; for (let i = 0; i < 4; i++) setTimeout(() => spawnNote(1), i * 70); });
  } else if (raycaster.intersectObject(current.root, true).length) {
    thump = 0;
    thumpAmp = 1;
    for (let i = 0; i < 4; i++) setTimeout(() => spawnNote(1), i * 70);
  } else if (consoleOpen) setConsole(false);   // a click on empty space, as outside the app's window
});

// --- Pixel notes out of the horn, as on the desktop (Sources/Spuki/UI/PixelNotes.swift) ---
const NOTE_GLYPHS = [
  ["..####", "..#..#", "..#.##", "..#...", "..#...", "..#...", "###...", "###..."],   // eighth note
  ["######", "######", "#....#", "#....#", "#....#", "#....#", "##..##", "##..##"],   // two beamed notes
];
const NOTE_COLOURS = ["#ff5ea3", "#ffd93d", "#ff7a1a"];   // pink, yellow, orange
const noteTextures = NOTE_GLYPHS.map((rows) => NOTE_COLOURS.map((colour) => {
  const c = document.createElement("canvas");
  c.width = 6;
  c.height = 8;
  const g = c.getContext("2d");
  g.fillStyle = colour;
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && g.fillRect(x, y, 1, 1)));
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;   // keep the pixels square
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}));

const notes = [];
const NOTE_CELL = 0.0048;   // one pixel of the sprite, in metres of the 0.42 m speaker
const rand = (a, b) => a + Math.random() * (b - a);

function spawnNote(strength = 1) {
  if (!current || notes.length > 24) return;
  const material = new THREE.SpriteMaterial({
    map: noteTextures[Math.floor(Math.random() * 2)][Math.floor(Math.random() * 3)],
    transparent: true,
    depthWrite: false,
    toneMapped: false,     // flat sticker colours, not lit
  });
  const drift = rand(-1, 1);
  material.rotation = THREE.MathUtils.degToRad(-drift * 14);
  const sprite = new THREE.Sprite(material);
  const scale = (0.8 + strength * 0.6) * NOTE_CELL * size;
  sprite.scale.set(6 * scale, 8 * scale, 1);
  sprite.renderOrder = 1;
  scene.add(sprite);
  // Sideways means sideways on screen, whichever way the camera has turned.
  const side = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  notes.push({
    sprite, drift, side,
    from: current.root.localToWorld(current.mouth.clone()),
    rise: rand(0.19, 0.3),
    born: clock.elapsedTime,
    life: rand(1.3, 1.8),
  });
}

function updateNotes(now) {
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    const t = Math.min((now - n.born) / n.life, 1);
    // Quick off the mark, drifting by the end; full strength for the first third, then fade.
    const e = 1 - (1 - t) ** 2;
    n.sprite.position.copy(n.from)
      .addScaledVector(n.side, n.drift * 0.07 * e)
      .add(new THREE.Vector3(0, n.rise * e, 0.03 * e));
    n.sprite.material.opacity = t < 0.3 ? 1 : 1 - (t - 0.3) / 0.7;
    if (t >= 1) {
      scene.remove(n.sprite);
      n.sprite.material.dispose();
      notes.splice(i, 1);
    }
  }
}

// While the sample plays, a note and a push of the woofer on every kick.
let lowsAvg = -60, lastKick = 0;

// --- Picker: the speakers under the one on show; colours are picked on the console's DESIGN page ---
let selected = [...MODELS, ...LEGACY].find((m) => m.id === new URLSearchParams(location.search).get("model")) ?? MODELS[0];
let consoleApi = null;   // made below, once the page's own picker exists

function renderPicker() {
  consoleApi?.setSpeaker(choice());
}

function pick(model) {
  if (model === selected) return;
  selected = model;
  renderPicker();
  show(model);
}

// ←/→ pick the next speaker along the row.
addEventListener("keydown", (e) => {
  if (!["ArrowLeft", "ArrowRight"].includes(e.key) || e.target.closest("input, textarea, [contenteditable]")) return;
  if (consoleOpen || docOpen) return;
  const i = Math.max(0, MODELS.indexOf(selected)) + (e.key === "ArrowRight" ? 1 : -1);
  pick(MODELS[(i + MODELS.length) % MODELS.length]);
});

renderPicker();
show(selected);
MODELS.filter((m) => m !== selected).forEach(load);   // warm the others so switching is instant

// --- Console: a speaker clicked in the row slides the console in beside it ---
const consolePanel = document.getElementById("console");
let consoleOpen = false;
let sound = { playing: false, volume: 0.72 };   // what the console says is playing
const audio = createSound();
const playButton = document.getElementById("play");
playButton.querySelector("[data-track]").textContent = `${TRACK.title} · ${TRACK.artist}`;
playButton.onclick = () => consoleApi.togglePlay();
let viewShift = new THREE.Vector2();   // where the speaker is headed on screen, in px

consoleApi = createConsole(consolePanel, {
  speakers: MODELS,
  speaker: choice,
  // DESIGN → SAVE puts that speaker "on the desktop": here, the one on the page.
  onSpeaker: ({ id, finish, horn }) => {
    const model = MODELS.find((m) => m.id === id);
    if (finish) finishFor[id] = finish;
    if (horn) hornFor[id] = horn;
    if (model === selected) {
      if (current?.model === model) applyFinish(current);
      renderPicker();
    } else pick(model);
  },
  onSize: (scale) => { sizeTarget = scale; },
  onChange: (st) => {
    sound = st;
    audio.set(st);
    playButton.setAttribute("aria-pressed", st.playing);
    playButton.querySelector("[data-label]").textContent = st.playing ? "Pause" : "Play a sample";
  },
  audio,
});
consoleApi.onQuit(() => setConsole(false));

// --- Guide and install: a panel from the right instead of another page ---
const doc = document.getElementById("doc");
// English first; Korean when the reader has picked it before.
let lang = "en";
try { lang = localStorage.getItem("spuki.lang") ?? "en"; } catch {}
function setLang(l) {
  lang = l;
  try { localStorage.setItem("spuki.lang", l); } catch {}
  document.querySelectorAll("[data-lang]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.lang === l));
  if (docOpen) setDoc(docOpen);
}
document.querySelectorAll("[data-lang]").forEach((b) => (b.onclick = () => setLang(b.dataset.lang)));
const docBody = document.getElementById("doc-body");
let docOpen = null;

function setDoc(name) {
  docOpen = name;
  document.body.classList.toggle("doc-open", !!name);
  doc.inert = !name;
  document.querySelectorAll("[data-doc]").forEach((a) => {
    if (a.dataset.doc === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (name) {
    setConsole(false);
    docBody.replaceChildren(document.getElementById(`doc-${name}-${lang}`).content.cloneNode(true));
    docBody.lang = lang;
    if (name === "install") prepareInstall();
    docBody.scrollTop = 0;
  }
  const hash = name ? `#${name}` : location.pathname + location.search;
  if (location.hash !== (name ? `#${name}` : "")) history.replaceState(null, "", hash);
}
document.querySelectorAll("[data-doc]").forEach((a) => a.addEventListener("click", (e) => {
  e.preventDefault();
  setDoc(docOpen === a.dataset.doc && a.closest("header") ? null : a.dataset.doc);
}));
document.getElementById("doc-close").onclick = () => setDoc(null);
setLang(lang);
docBody.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-console]")) { setDoc(null); setConsole(true); }
  // The download itself is the link's default action; this only shows what to do next.
  if (e.target.closest("[data-download]")) {
    docBody.querySelector("[data-after]").hidden = false;
    window.goatcounter?.count?.({ path: `download-${lang}`, title: "Download Spuki", event: true });
  }
  const copy = e.target.closest("[data-copy]");
  if (copy) navigator.clipboard?.writeText(location.origin + location.pathname + "#install").then(() => (copy.textContent = copy.dataset.copied));
});

// --- Install: the button downloads the file itself, no stop at GitHub ---
// iPads also say Macintosh, but have a touch screen.
const isMac = /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints < 2;
function prepareInstall() {
  docBody.querySelector("[data-mac-only]").hidden = !isMac;
  docBody.querySelector("[data-not-mac]").hidden = isMac;
}
addEventListener("hashchange", () => setDoc(["guide", "install"].includes(location.hash.slice(1)) ? location.hash.slice(1) : null));

const ramp = (x, a, b) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const ease = (x) => x * x * (3 - 2 * x);

// The first screen's download: off a Mac, the install page says where to get it instead.
document.getElementById("hero-download").addEventListener("click", (e) => {
  if (!isMac) { e.preventDefault(); setDoc("install"); return; }
  window.goatcounter?.count?.({ path: `download-hero-${lang}`, title: "Download Spuki (first screen)", event: true });
});

function targetShift() {
  // With a document open, the speaker moves into what the panel leaves (unless the panel is the whole screen).
  if (docOpen) return innerWidth - doc.offsetWidth > 240 ? new THREE.Vector2(doc.offsetWidth / 2, 0) : new THREE.Vector2();
  // On its own, it stands in the middle, a little low: the headline over it, the speakers under it.
  if (!consoleOpen) return new THREE.Vector2(0, matchMedia("(max-width: 700px)").matches ? -10 : 20);
  // Side by side: centre the speaker in what the console leaves. Stacked (phone): lift it above.
  // Sizes, not positions: the console is still sliding in while this is read.
  if (matchMedia("(max-width: 700px)").matches) return new THREE.Vector2(0, (consolePanel.offsetHeight + 24) / 2);
  return new THREE.Vector2((consolePanel.offsetWidth + 104) / 2, 0);
}

function setConsole(open) {
  consoleOpen = open;
  if (open && docOpen) setDoc(null);
  document.body.classList.toggle("console-open", open);
  consolePanel.inert = !open;
}
// Anywhere else that is not a control closes it, like clicking outside the app's window.
// The stage is left to its own click above: a drag there turns the speaker.
document.addEventListener("pointerdown", (e) => {
  if (consoleOpen && !e.target.closest("#console, button, a, input, canvas")) setConsole(false);
});
addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (docOpen) setDoc(null);
  else if (consoleOpen) setConsole(false);
});
if (["guide", "install"].includes(location.hash.slice(1))) setDoc(location.hash.slice(1));

// --- Loop ---
const clock = new THREE.Clock();
const _face = new THREE.Quaternion();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  if (gallery > 0.5 && !dragging) {
    // In the row it stands head on like the others; turned by hand, it goes back when let go.
    pivot.quaternion.slerp(_face.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, faceCamera(slotX(selected))), 1 - Math.exp(-dt * 4));
    spin.set(0, 0);
    lastTouch = clock.elapsedTime;
  } else if (!dragging) {
    if (clock.elapsedTime - lastTouch > IDLE) {
      // Right itself, then turn slowly like it sits on a turntable.
      pivot.quaternion.slerp(uprightTarget(), 1 - Math.exp(-dt * 2.5));
      spin.lerp(new THREE.Vector2(AUTO_SPIN, 0), 1 - Math.exp(-dt * 1.5));
    } else {
      spin.multiplyScalar(Math.exp(-dt * 2.2));      // coasting to a stop
    }
    turn(spin.x * dt, spin.y * dt);
  }
  // Tipped over, it would sink through the floor; lift it by however far its lowest corner dips below.
  if (current) {
    pivot.position.y = current.height / 2;
    pivot.updateMatrixWorld(true);
    // Upright it never dips, so skip the per-vertex walk; tilted, a loose box would float it off the floor.
    const tilted = new THREE.Vector3(0, 1, 0).applyQuaternion(pivot.quaternion).y < 0.9995;
    const dip = tilted ? new THREE.Box3().setFromObject(current.root, true).min.y : 0;
    lift += (Math.max(0, -dip) / size - lift) * (1 - Math.exp(-dt * 20));
    pivot.position.y += lift;
  }
  zoom += (zoomTarget - zoom) * (1 - Math.exp(-dt * 10));
  camera.position.copy(CAMERA_HOME).sub(lookAt).multiplyScalar(zoom).add(lookAt);
  _look.copy(lookAt);
  // The showroom: the row out, the picked one in its place, the camera straight on; the console or
  // a document open, the one picked on its own.
  const galleryTarget = consoleOpen || docOpen ? 0 : 1;
  gallery += (galleryTarget - gallery) * (1 - Math.exp(-dt * 5));
  const gk = ease(gallery);
  holder.position.x = slotX(selected) * gk;
  for (const [m, g] of shelfItems) {
    g.position.x = slotX(m);
    g.rotation.y = faceCamera(g.position.x);
    // Gone in the first part of the move, shrinking into the floor where it stands.
    const k = ease(ramp(gk, 0.55, 1));
    g.visible = m !== selected && k > 0.002;
    g.scale.setScalar(Math.max(k, 1e-4));
    g.position.y = g.userData.height / 2 * k;
  }
  floor.material.uniforms.spread.value = gk;
  if (gk > 0) {
    galleryView();
    camera.position.lerp(_gPos, gk);
    _look.lerp(_gLook, gk);
  }
  camera.lookAt(_look);

  if (popIn < 1 || size !== sizeTarget) {
    popIn = Math.min(1, popIn + dt * 3);
    const e = 1 - Math.pow(1 - popIn, 3);
    size += (sizeTarget - size) * (1 - Math.exp(-dt * 12));
    if (Math.abs(sizeTarget - size) < 1e-4) size = sizeTarget;
    holder.scale.setScalar(Math.max((0.94 + 0.06 * e) * size, 1e-4));
    holder.rotation.y = (1 - e) * -0.35;
    if (current) lookAt.set(0, current.height * 0.5 * size, 0);
  }

  if (current && thump < 1) {
    thump = Math.min(1, thump + dt * 2.2);
    // A quick push out, then a damped wobble back to rest.
    const t = thump;
    const push = Math.exp(-6 * t) * Math.sin(t * Math.PI * 5) * 0.01 * thumpAmp / current.root.scale.x;
    for (const { node, rest } of current.cone) node.position.set(rest.x, rest.y, rest.z + push);
  }

  // Ease the speaker toward its side of the screen; the panel's width is read live.
  viewShift.lerp(targetShift(), 1 - Math.exp(-dt * 6));
  const { clientWidth: w, clientHeight: h } = stage;
  if (viewShift.lengthSq() < 0.25) camera.clearViewOffset();
  else camera.setViewOffset(w, h, viewShift.x, viewShift.y, w, h);

  // A kick is the lows jumping well above where they have been: the more bass comes out, the harder it goes.
  const lows = audio.lows();
  if (lows > -100) {
    const now = clock.elapsedTime;
    if (popIn >= 1 && lows > lowsAvg + 5 && lows > -45 && now - lastKick > 0.22) {
      lastKick = now;
      thump = 0;
      thumpAmp = Math.min(1, Math.max(0.2, (lows + 45) / 30));
      if (Math.random() < 0.7) spawnNote(Math.random() * 0.5 + thumpAmp * 0.5);
    }
    lowsAvg += (lows - lowsAvg) * (1 - Math.exp(-dt * 4));
  }
  updateNotes(clock.elapsedTime);

  renderer.render(scene, camera);
  // The picked one's name, on the floor in front of it.
  _seam.set(holder.position.x, 0, 0.62).project(camera);
  pickMark.style.transform = `translate(${((_seam.x + 1) / 2 * stage.clientWidth).toFixed(1)}px, ${((1 - _seam.y) / 2 * stage.clientHeight).toFixed(1)}px) translate(-50%, 0)`;
  if (pickMark.dataset.id !== selected.id) {
    pickMark.dataset.id = selected.id;
    pickMark.innerHTML = `<i></i>${dotSvg(selected.name)}`;
    pickMark.setAttribute("aria-label", `${selected.name}, picked`);
  }
  // Where the wall meets the floor, just behind the row: the page draws the floor from there down.
  _seam.set(0, 0, -0.42).project(camera);
  document.body.style.setProperty("--seam", `${((1 - _seam.y) / 2 * stage.clientHeight).toFixed(1)}px`);
  document.body.style.setProperty("--gallery", gk.toFixed(3));
});
