import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

const LM = {
  NOSE: 0,
  EAR_L: 7,
  EAR_R: 8,
  SHOULDER_L: 11,
  SHOULDER_R: 12,
  HIP_L: 23,
  HIP_R: 24,
  KNEE_L: 25,
  KNEE_R: 26,
  ANKLE_L: 27,
  ANKLE_R: 28,
};

const PANEL_CFG = {
  front: { axis: "z", sign: 1, rotY: 0 },
  back: { axis: "z", sign: -1, rotY: Math.PI },
  left: { axis: "x", sign: -1, rotY: -Math.PI / 2 },
  right: { axis: "x", sign: 1, rotY: Math.PI / 2 },
};

const SKELETON_EDGES = [
  [LM.NOSE, LM.EAR_L],
  [LM.NOSE, LM.EAR_R],
  [LM.EAR_L, LM.EAR_R],
  [LM.SHOULDER_L, LM.SHOULDER_R],
  [LM.SHOULDER_L, LM.HIP_L],
  [LM.SHOULDER_R, LM.HIP_R],
  [LM.HIP_L, LM.HIP_R],
  [LM.HIP_L, LM.KNEE_L],
  [LM.HIP_R, LM.KNEE_R],
  [LM.KNEE_L, LM.ANKLE_L],
  [LM.KNEE_R, LM.ANKLE_R],
];

const COLORS = {
  before: 0xe05a6d,
  after: 0x17a86f,
  floor: 0xdce3ef,
  grid: 0xb8c4d8,
};

let scene, camera, renderer, controls, rootGroup;
let panelMeshes = {};
let skeletonLines, skeletonJoints;
let containerEl;
let currentPhase = "after";
let resizeObserver;

export function initScene3D(container) {
  containerEl = container;
  const w = container.clientWidth || 640;
  const h = container.clientHeight || 420;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef2f8);

  camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 100);
  camera.position.set(2.8, 1.5, 3.2);

  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(w, h);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.target.set(0, 1, 0);
  controls.maxPolarAngle = Math.PI * 0.92;
  controls.minDistance = 2;
  controls.maxDistance = 8;

  const ambient = new THREE.AmbientLight(0xffffff, 0.85);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xffffff, 0.55);
  key.position.set(3, 5, 4);
  scene.add(key);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(2.4, 64),
    new THREE.MeshStandardMaterial({ color: COLORS.floor, roughness: 0.9 })
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  const grid = new THREE.GridHelper(4.8, 16, COLORS.grid, COLORS.grid);
  grid.position.y = 0.001;
  scene.add(grid);

  rootGroup = new THREE.Group();
  scene.add(rootGroup);

  panelMeshes = {};
  for (const id of Object.keys(PANEL_CFG)) {
    const geo = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.visible = false;
    rootGroup.add(mesh);
    panelMeshes[id] = mesh;
  }

  const lineMat = new THREE.LineBasicMaterial({ color: COLORS.after, linewidth: 2 });
  skeletonLines = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    lineMat
  );
  rootGroup.add(skeletonLines);

  skeletonJoints = new THREE.Points(
    new THREE.BufferGeometry(),
    new THREE.PointsMaterial({ color: COLORS.after, size: 0.06, sizeAttenuation: true })
  );
  rootGroup.add(skeletonJoints);

  resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(container);

  animate();
}

function resize() {
  if (!containerEl || !renderer) return;
  const w = containerEl.clientWidth;
  const h = containerEl.clientHeight;
  if (w === 0 || h === 0) return;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
}

function animate() {
  requestAnimationFrame(animate);
  controls?.update();
  renderer?.render(scene, camera);
}

function textureFromCanvas(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function placePanel(viewId, canvas) {
  const mesh = panelMeshes[viewId];
  const cfg = PANEL_CFG[viewId];
  if (!mesh || !cfg || !canvas) return;

  const aspect = canvas.width / canvas.height;
  const height = 2.2;
  const width = height * aspect;
  mesh.geometry.dispose();
  mesh.geometry = new THREE.PlaneGeometry(width, height);

  if (mesh.material.map) mesh.material.map.dispose();
  mesh.material.map = textureFromCanvas(canvas);
  mesh.material.opacity = 0.92;
  mesh.material.needsUpdate = true;
  mesh.visible = true;

  const offset = 1.15;
  mesh.rotation.set(0, cfg.rotY, 0);
  if (cfg.axis === "z") {
    mesh.position.set(0, height / 2, cfg.sign * offset);
  } else {
    mesh.position.set(cfg.sign * offset, height / 2, 0);
  }
}

function hidePanel(viewId) {
  const mesh = panelMeshes[viewId];
  if (!mesh) return;
  mesh.visible = false;
  if (mesh.material.map) {
    mesh.material.map.dispose();
    mesh.material.map = null;
  }
  mesh.material.opacity = 0;
}

function worldPointsFromLandmarks(worldLms) {
  if (!worldLms) return null;
  const ys = worldLms.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const span = Math.max(maxY - minY, 0.001);
  const scale = 2.0 / span;

  return worldLms.map((p) => ({
    x: p.x * scale,
    y: (p.y - minY) * scale,
    z: -p.z * scale,
  }));
}

function updateSkeleton(worldLms, phase) {
  const pts = worldPointsFromLandmarks(worldLms);
  const color = phase === "before" ? COLORS.before : COLORS.after;

  if (!pts) {
    skeletonLines.geometry.dispose();
    skeletonLines.geometry = new THREE.BufferGeometry();
    skeletonJoints.geometry.dispose();
    skeletonJoints.geometry = new THREE.BufferGeometry();
    return;
  }

  const lineVerts = [];
  for (const [a, b] of SKELETON_EDGES) {
    lineVerts.push(pts[a].x, pts[a].y, pts[a].z, pts[b].x, pts[b].y, pts[b].z);
  }
  skeletonLines.geometry.dispose();
  skeletonLines.geometry = new THREE.BufferGeometry();
  skeletonLines.geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(lineVerts, 3)
  );
  skeletonLines.material.color.setHex(color);

  const jointIdx = [
    LM.NOSE,
    LM.EAR_L,
    LM.EAR_R,
    LM.SHOULDER_L,
    LM.SHOULDER_R,
    LM.HIP_L,
    LM.HIP_R,
    LM.KNEE_L,
    LM.KNEE_R,
    LM.ANKLE_L,
    LM.ANKLE_R,
  ];
  const jointVerts = [];
  for (const i of jointIdx) {
    jointVerts.push(pts[i].x, pts[i].y, pts[i].z);
  }
  skeletonJoints.geometry.dispose();
  skeletonJoints.geometry = new THREE.BufferGeometry();
  skeletonJoints.geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(jointVerts, 3)
  );
  skeletonJoints.material.color.setHex(color);
}

export function updateScene3D(viewsData, phase) {
  currentPhase = phase;
  let skeletonSource = null;

  for (const viewId of Object.keys(PANEL_CFG)) {
    const entry = viewsData[viewId]?.[phase];
    const canvas = document.getElementById(`canvas-${viewId}-${phase}`);
    if (entry?.landmarks && canvas && !canvas.hidden) {
      placePanel(viewId, canvas);
      if (!skeletonSource && entry.worldLandmarks) {
        skeletonSource = entry.worldLandmarks;
      }
    } else {
      hidePanel(viewId);
    }
  }

  if (!skeletonSource) {
    for (const viewId of ["front", "left", "back", "right"]) {
      const entry = viewsData[viewId]?.[phase];
      if (entry?.worldLandmarks) {
        skeletonSource = entry.worldLandmarks;
        break;
      }
    }
  }

  updateSkeleton(skeletonSource, phase);
}

export function setScene3DPhase(phase) {
  currentPhase = phase;
}

export function resetScene3DView() {
  camera.position.set(2.8, 1.5, 3.2);
  controls.target.set(0, 1, 0);
  controls.update();
}

export function getScene3DPhase() {
  return currentPhase;
}
