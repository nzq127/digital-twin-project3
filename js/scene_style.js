/* 共用 3D 场景风格（R1-R5）：工业地坪 + 复合设备 + 贴附标签 + 安全栏杆 + 间距 */
const STYLE = {
  bg: 0x2b3038, floor: 0x3a3f47, grid: 0x4a5158, lane: 0xd9a521,
  metal: 0xb9c2cc, metalDark: 0x6b7480, paint: 0x8494a8,
  rail: 0xf2b418, motor: 0xe07b1f, cabinet: 0xd8dde3, panel: 0x2f81f7,
};

function styleMats() {
  return {
    metal: new THREE.MeshStandardMaterial({ color: STYLE.metal, metalness: 0.55, roughness: 0.4 }),
    dark: new THREE.MeshStandardMaterial({ color: STYLE.metalDark, metalness: 0.6, roughness: 0.45 }),
    paint: new THREE.MeshStandardMaterial({ color: STYLE.paint, metalness: 0.3, roughness: 0.6 }),
    rail: new THREE.MeshStandardMaterial({ color: STYLE.rail, metalness: 0.4, roughness: 0.5 }),
    motor: new THREE.MeshStandardMaterial({ color: STYLE.motor, metalness: 0.5, roughness: 0.4 }),
    cabinet: new THREE.MeshStandardMaterial({ color: STYLE.cabinet, metalness: 0.2, roughness: 0.7 }),
    panel: new THREE.MeshStandardMaterial({ color: STYLE.panel, metalness: 0.2, roughness: 0.5, emissive: STYLE.panel, emissiveIntensity: 0.15 }),
  };
}

function makeEnvironment(scene, opts) {
  const o = opts || {};
  scene.background = new THREE.Color(o.bg !== undefined ? o.bg : STYLE.bg);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 300),
    new THREE.MeshStandardMaterial({ color: o.floor !== undefined ? o.floor : STYLE.floor, roughness: 0.95 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  if (o.floor !== null) scene.add(floor);
  const grid = new THREE.GridHelper(400, 200, o.grid || STYLE.grid, o.grid || STYLE.grid);
  grid.material.transparent = true;
  grid.material.opacity = o.gridOpacity !== undefined ? o.gridOpacity : 0.35;
  grid.position.y = 0.02;
  scene.add(grid);
  scene.add(new THREE.HemisphereLight(o.sky || 0xdfe8f0, o.ground || 0x30363d, o.hemi !== undefined ? o.hemi : 0.75));
  const dir = new THREE.DirectionalLight(o.sun || 0xffffff, o.sunIntensity !== undefined ? o.sunIntensity : 0.95);
  dir.position.set(60, 90, 40);
  dir.castShadow = true;
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.left = -140; dir.shadow.camera.right = 140;
  dir.shadow.camera.top = 140; dir.shadow.camera.bottom = -140;
  scene.add(dir);
  return { floor, dir };
}

function laneLines(scene, pts) {
  const M = styleMats();
  const mat = new THREE.MeshStandardMaterial({ color: STYLE.lane, roughness: 0.6 });
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const box = new THREE.Mesh(new THREE.BoxGeometry(len, 0.02, 0.18), mat);
    box.position.set((a.x + b.x) / 2, 0.03, (a.z + b.z) / 2);
    box.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
    scene.add(box);
  }
}

function chipLabel(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 48;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(20,26,34,0.9)";
  ctx.fillRect(0, 0, 256, 48);
  ctx.strokeStyle = color || "#e6edf7"; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 254, 46);
  ctx.fillStyle = color || "#e6edf7"; ctx.font = "bold 24px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 24);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(2.6, 0.5, 1);
  return sp;
}

function makeMachine(scene, x, z, type, scale) {
  const s = scale || 0.7;
  const M = styleMats();
  const g = new THREE.Group();
  const add = (mesh) => { g.add(mesh); return mesh; };
  if (type === "cnc") {
    add(new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.6, 2.0), M.dark)).position.set(0, 0.3, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.8), M.metal)).position.set(-1.0, 1.7, -0.5);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.0), M.metal)).position.set(0.2, 1.5, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.6), M.cabinet)).position.set(1.2, 0.7, 0.6);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.5, 0.05), M.panel)).position.set(1.2, 1.1, 0.92);
    const mot = add(new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.9, 20), M.motor));
    mot.rotation.z = Math.PI / 2;
    mot.position.set(0.2, 2.2, 0);
  } else if (type === "rack") {
    for (const px of [-1.4, 1.4]) for (const pz of [-0.7, 0.7])
      add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 2.4, 0.15), M.dark)).position.set(px, 1.2, pz);
    for (const py of [0.8, 1.6, 2.3])
      add(new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.1, 1.6), M.metal)).position.set(0, py, 0);
    for (const px of [-0.8, 0.6])
      add(new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 1.2), M.paint)).position.set(px, 1.1, 0);
  } else if (type === "charge") {
    add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.8, 0.5), M.cabinet)).position.set(0, 0.9, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.05), M.panel)).position.set(0, 1.4, 0.27);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.15), M.dark)).position.set(0.45, 0.45, 0);
  } else if (type === "table") {
    add(new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.2, 1.6), M.metal)).position.set(0, 0.9, 0);
    for (const px of [-1.3, 1.3]) for (const pz of [-0.6, 0.6])
      add(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.9, 0.15), M.dark)).position.set(px, 0.45, pz);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.5), M.motor)).position.set(0.6, 1.2, 0);
  } else {
    add(new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), M.paint)).position.set(0, 0.7, 0);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.5), M.cabinet)).position.set(0.8, 0.6, 0.9);
    add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.4, 0.05), M.panel)).position.set(0.8, 0.9, 1.17);
  }
  g.position.set(x, 0, z);
  g.scale.setScalar(s);
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  scene.add(g);
  return g;
}

function rails(scene, x0, z0, x1, z1) {
  const M = styleMats();
  const g = new THREE.Group();
  const step = 4;
  const put = (x, z) => {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.1), M.rail);
    p.position.set(x, 0.55, z);
    p.castShadow = true;
    g.add(p);
  };
  const rail = (ax, az, bx, bz, y) => {
    const len = Math.hypot(bx - ax, bz - az);
    const r = new THREE.Mesh(new THREE.BoxGeometry(len, 0.08, 0.08), M.rail);
    r.position.set((ax + bx) / 2, y, (az + bz) / 2);
    r.rotation.y = -Math.atan2(bz - az, bx - ax);
    g.add(r);
  };
  for (let x = x0; x <= x1; x += step) { put(x, z0); put(x, z1); }
  for (let z = z0 + step; z <= z1 - step; z += step) { put(x0, z); put(x1, z); }
  for (const y of [0.6, 1.05]) {
    rail(x0, z0, x1, z0, y); rail(x0, z1, x1, z1, y);
    rail(x0, z0, x0, z1, y); rail(x1, z0, x1, z1, y);
  }
  scene.add(g);
  return g;
}

function machineTypeFor(label) {
  if (/^CNC/.test(label || "")) return "cnc";
  if (label === "装配台" || label === "CMM_01") return "table";
  if (/货架|成品架|RAW_BUFFER/.test(label || "")) return "rack";
  if (label === "CHARGE_01" || label === "充电桩") return "charge";
  return "station";
}