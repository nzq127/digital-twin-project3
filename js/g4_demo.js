/* G4 MQTT 主题监控 3D v2：节点语义造型+方向箭头+自动演示+图例+比例参照+断连视觉
   M1 节点语义 M2 自动演示 M3 方向箭头 M4 大铭牌 M5/M9 图例 M6 预填 M7 阈值反馈
   M8 地面+比例 M10 断连视觉 */
const S = 0.02;
const TOPIC_COLOR = { order: 0xf59e0b, telemetry: 0x5eead4, temp: 0xf87171, cmd: 0xa78bfa };
let L = null, sim = true, fallback = false, mqttClient = null;
let threshold = 80;
const counts = { order: 0, telemetry: 0, temp: 0, cmd: 0 };
const lastPayload = {};
const particles = [];
const nodes = {}, nodeLines = [];
const g4chips = [];
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);

function init3d() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x0a0d14, floor: 0x10141d, grid: 0x24304a, gridOpacity: 0.45,
    sky: 0xb8c0e8, ground: 0x0a0d14, hemi: 0.7, sunIntensity: 0.5 });
  camera.position.set(0, 15, 28);
  controls.target.set(0, 2, 0);
  controls.update();
}

/* M1 节点语义造型 */
function nodeShape(id, color) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 24),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.4 }));
  base.position.y = 0.2;
  g.add(base);
  const M = (c, e) => new THREE.MeshStandardMaterial({ color: c, emissive: e || 0x000000, emissiveIntensity: e ? 0.35 : 0, metalness: 0.4, roughness: 0.5 });
  if (id === "broker") {
    const house = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 1.2), M(color, color));
    house.position.y = 1.1;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.2, 0.7, 4), M(0xb91c1c));
    roof.position.y = 2.0; roof.rotation.y = Math.PI / 4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2, 8), M(0xcbd5e1));
    pole.position.set(0.7, 2.4, 0);
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.35, 0.05), M(0xf87171, 0xf87171));
    flag.position.set(1.0, 2.8, 0);
    g.add(house, roof, pole, flag);
  } else if (id === "dashboard") {
    const stand = new THREE.Mesh(new THREE.BoxGeometry(0.3, 1.0, 0.3), M(0x64748b));
    stand.position.y = 0.9;
    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.1, 0.12), M(color, color));
    screen.position.y = 2.0; screen.rotation.x = -0.25;
    g.add(stand, screen);
  } else if (id === "asm") {
    const top = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.18, 1.1), M(color, color));
    top.position.y = 1.4;
    for (const px of [-0.7, 0.7]) for (const pz of [-0.4, 0.4]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), M(0x64748b));
      leg.position.set(px, 0.8, pz);
      g.add(leg);
    }
    g.add(top);
  } else if (id === "mes") {
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 0.9), M(0xf59e0b, 0xf59e0b));
    box.position.y = 1.1;
    const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.0, 0.06), M(0xfef3c7));
    sheet.position.set(0, 1.2, 0.5);
    g.add(box, sheet);
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.0, 1.1), M(color));
    body.position.y = 0.9;
    const col = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, 0.4), M(0x94a3b8));
    col.position.set(-0.5, 1.6, -0.3);
    const mot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.6, 16), M(0xe07b1f, 0xe07b1f));
    mot.rotation.z = Math.PI / 2;
    mot.position.set(0.2, 1.6, 0);
    g.add(body, col, mot);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

function buildNodes() {
  const R = 14;
  const defs = [
    ["broker", 0, 0x5eead4, "MQTT Broker"],
    ["dashboard", Math.PI * 0.75, 0x22c55e, "仪表板/订阅端"],
    ["mes", Math.PI / 2, 0xf59e0b, "MES 订单源"],
    ["asm", Math.PI, 0xfbbf24, "装配台/订阅端"],
    ["CNC_01", Math.PI * 1.25, 0x8494a8, "CNC_01"],
    ["CNC_02", Math.PI * 1.5, 0x8494a8, "CNC_02"],
    ["CNC_03", Math.PI * 1.75, 0x8494a8, "CNC_03"],
  ];
  const up = new THREE.Vector3(0, 1, 0);
  for (const [id, ang, color, label] of defs) {
    const x = id === "broker" ? 0 : Math.cos(ang) * R;
    const z = id === "broker" ? 0 : Math.sin(ang) * R;
    const g = nodeShape(id, color);
    g.position.set(x, 0, z);
    scene.add(g);
    nodes[id] = g;
    const sp = chipLabel(label, "#e6edf7");
    sp.scale.multiplyScalar(1.5);
    sp.position.set(x, 4.6, z);
    sp.userData.pkg = PKG_STATIONS[label] || PKG_WORKSHOP;
    sp.userData.title = label;
    g4chips.push(sp);
    scene.add(sp);
    if (id !== "broker") {
      const p0 = new THREE.Vector3(x, 2.6, z), p1 = new THREE.Vector3(0, 2.6, 0);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([p0, p1]),
        new THREE.LineBasicMaterial({ color: 0x4c3a86, transparent: true, opacity: 0.8 }));
      scene.add(line);
      nodeLines.push(line);
      // M3 publish 箭头：node → broker
      const dir = p1.clone().sub(p0).normalize();
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 10),
        new THREE.MeshStandardMaterial({ color: 0x8b7bd8, emissive: 0x4c3a86 }));
      cone.quaternion.setFromUnitVectors(up, dir);
      cone.position.copy(p0).lerp(p1, 0.35);
      scene.add(cone);
      if (id === "dashboard") {
        // subscribe 箭头：broker → dashboard
        const cone2 = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.8, 10),
          new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x14532d }));
        cone2.quaternion.setFromUnitVectors(up, dir.clone().negate());
        cone2.position.copy(p0).lerp(p1, 0.65);
        scene.add(cone2);
      }
    }
  }
  // M8 比例参照
  const hum = new THREE.Group();
  const bm = new THREE.MeshStandardMaterial({ color: 0xe2e8f0 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.2, 12), bm);
  body.position.y = 0.6;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 12), bm);
  head.position.y = 1.5;
  hum.add(body, head);
  hum.position.set(-6, 0, 16);
  scene.add(hum);
  const hl = chipLabel("人 1.7m", "#e2e8f0");
  hl.scale.multiplyScalar(1.3);
  hl.position.set(-6, 2.4, 16);
  scene.add(hl);
  const bar = new THREE.Mesh(new THREE.BoxGeometry(5, 0.1, 0.3), new THREE.MeshStandardMaterial({ color: 0xe2e8f0 }));
  bar.position.set(6, 0.05, 16);
  scene.add(bar);
  const bl = chipLabel("5 m", "#e2e8f0");
  bl.scale.multiplyScalar(1.3);
  bl.position.set(6, 1.4, 16);
  scene.add(bl);
}

function spawn(topic, fromId, toId, payload) {
  counts[topic] = (counts[topic] || 0) + 1;
  lastPayload[topic] = payload;
  const color = TOPIC_COLOR[topic] || 0xffffff;
  const p0 = (nodes[fromId] || nodes.broker).position.clone();
  const p1 = nodes.broker.position.clone();
  const p2 = (nodes[toId] || nodes.dashboard).position.clone();
  p0.y += 2.6; p1.y += 2.6; p2.y += 2.6;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.26, 10, 10),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7 }));
  mesh.position.copy(p0);
  scene.add(mesh);
  particles.push({ mesh, pts: [p0, p1, p2], t: 0, topic, payload, toId });
  logLine(topic, payload);
  renderTopics();
  if (topic === "temp" && payload.tempC > threshold) {
    const flash = (c, e) => nodes.dashboard.traverse((o) => {
      if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: c, emissive: e, emissiveIntensity: 0.5 });
    });
    flash(0xf85149, 0x7a1216);
    setTimeout(() => flash(0x22c55e, 0x22c55e), 2500);
    logLine("ALARM", `温度 ${payload.tempC}°C > 阈值 ${threshold}°C → 仪表板变红`);
  }
}

function logLine(topic, payload) {
  const div = document.createElement("div");
  div.innerHTML = `<span style="color:var(--muted)">${topic}</span> ${JSON.stringify(payload)}`;
  $("log").prepend(div);
  while ($("log").children.length > 60) $("log").lastChild.remove();
}

function renderTopics() {
  $("topics").innerHTML = `<table><tr><th>主题</th><th>计数</th><th>最近载荷</th></tr>` +
    Object.keys(counts).map((t) => `<tr><td style="color:#${TOPIC_COLOR[t].toString(16).padStart(6, "0")}">factory/${t === "temp" ? "gearbox/temp" : t === "order" ? "gearbox/order" : "workshop/" + t}</td><td>${counts[t]}</td><td>${JSON.stringify(lastPayload[t] || "-").slice(0, 40)}</td></tr>`).join("") + "</table>";
}

let simStep = 0;
const SEQ = [
  ["order", "mes", "dashboard", { orderId: "GB-2026-001", m: 2, z1: 24, z2: 72 }],
  ["telemetry", "CNC_01", "dashboard", { task: "hob_gear", machine: "滚齿机", start: 0, end: 4 }],
  ["telemetry", "CNC_02", "dashboard", { task: "turn_shaft_in", machine: "CNC", start: 0, end: 3 }],
  ["temp", "CNC_02", "dashboard", { bearing: "front", tempC: +(78 + Math.random() * 8).toFixed(1) }],
  ["telemetry", "asm", "dashboard", { task: "assemble", machine: "装配台", start: 12.5, end: 16.5 }],
  ["cmd", "dashboard", "CNC_01", { cmd: "replan", reason: "bearing_overtemp" }],
  ["telemetry", "mes", "dashboard", { stage: "取料_原料库" }],
];
function simTick() {
  if (!sim || fallback) return;
  const [topic, from, to, payload] = SEQ[simStep % SEQ.length];
  simStep++;
  spawn(topic, from, to, payload);
}

function replayTick(log) {
  if (!fallback || !log.length) return;
  const m = log[replayTick.i % log.length];
  replayTick.i++;
  const topic = m.topic.split("/").pop();
  spawn(topic in TOPIC_COLOR ? topic : "telemetry", topic === "cmd" ? "dashboard" : "mes", "dashboard", m.payload);
}
replayTick.i = 0;

/* M10 断连视觉 */
function setFallbackVisual(on) {
  $("fb-overlay").style.display = on ? "block" : "none";
  nodes.broker.traverse((o) => {
    if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color: on ? 0x4b5563 : 0x5eead4, emissive: on ? 0x000000 : 0x5eead4, emissiveIntensity: on ? 0 : 0.35 });
  });
  for (const ln of nodeLines) ln.material.opacity = on ? 0.25 : 0.8;
}

function animate() {
  requestAnimationFrame(animate);
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.t += 0.02;
    const seg = Math.min(Math.floor(p.t), 1);
    const f = p.t - seg;
    p.mesh.position.lerpVectors(p.pts[seg], p.pts[seg + 1], f);
    if (p.t >= 2) { scene.remove(p.mesh); particles.splice(i, 1); }
  }
  controls.update();
  renderer.render(scene, camera);
}

window.addEventListener("resize", () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
window.addEventListener("DOMContentLoaded", () => {
  init3d();
  $("sim").textContent = "停止发布仿真";
  fetch("Output_Data/layout.json").then((r) => r.json()).then((l) => {
    L = l;
    buildNodes();
    renderTopics();
    // M6 预填三条，避免全零
    spawn(SEQ[0][0], SEQ[0][1], SEQ[0][2], SEQ[0][3]);
    spawn(SEQ[1][0], SEQ[1][1], SEQ[1][2], SEQ[1][3]);
    spawn(SEQ[3][0], SEQ[3][1], SEQ[3][2], SEQ[3][3]);
    if (location.hash.includes("fb")) $("fallback").click();
    createTour([
      { title: "① 拓扑：Broker 是邮局", caption: "所有消息都经中央 Broker 转发；箭头=方向（紫=发布进邮局、绿=订阅送出）。", action: () => {} },
      { title: "② 消息在流", caption: "彩色粒子=主题消息：橙=订单、青=遥测、红=温度、紫=指令（加载即自动演示）。", action: () => { if (!sim) $("sim").click(); } },
      { title: "③ 改阈值看报警", caption: "把温度阈值改到 70°C：温度消息超阈值→仪表板节点闪红并记报警日志。", action: () => { $("th").value = 70; $("th").dispatchEvent(new Event("input")); spawn("temp", "CNC_02", "dashboard", { bearing: "front", tempC: 84 }); } },
      { title: "④ 模拟断连看回退", caption: "点「模拟 broker 断连」：Broker 变灰+连线变暗+顶部回退提示，改按本地日志回放。", action: () => { if (!fallback) $("fallback").click(); } },
    ], { accent: "#c4b5fd", border: "#7c3aed" });
    animate();
    if (typeof mqtt !== "undefined") {
      const URLS = ["wss://broker.emqx.io:8081/mqtt", "wss://broker.hivemq.com:8000/mqtt"];
      function tryBroker(i) {
        if (i >= URLS.length || fallback) {
          $("mqtt-badge").textContent = "MQTT：本地回退";
          $("mqtt-badge").className = "badge err";
          return;
        }
        mqttClient = mqtt.connect(URLS[i], { reconnectPeriod: 3000, connectTimeout: 5000 });
        mqttClient.on("connect", () => {
          $("mqtt-badge").textContent = `MQTT：broker 在线（${URLS[i]}）`;
          $("mqtt-badge").className = "badge ok";
          mqttClient.subscribe("factory/#");
        });
        mqttClient.on("message", (topic, payload) => {
          try {
            const p = JSON.parse(payload);
            const t = topic.split("/").pop();
            spawn(t in TOPIC_COLOR ? t : "telemetry", t === "cmd" ? "dashboard" : "mes", "dashboard", p);
          } catch (e) { /* 坏数据容错 */ }
        });
        mqttClient.on("error", () => {
          try { mqttClient.end(); } catch (e) { /* noop */ }
          tryBroker(i + 1);
        });
      }
      tryBroker(0);
    } else {
      $("mqtt-badge").textContent = "MQTT：本地回退";
      $("mqtt-badge").className = "badge err";
    }
  });
  const ray4 = new THREE.Raycaster(), m4 = new THREE.Vector2();
  renderer.domElement.addEventListener("click", (e) => {
    m4.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
    ray4.setFromCamera(m4, camera);
    const hits = ray4.intersectObjects(g4chips, false);
    if (hits.length) openCadPopup(hits[0].object.userData.title, hits[0].object.userData.pkg);
  });
  $("sim").addEventListener("click", (e) => {
    sim = !sim;
    e.target.textContent = sim ? "停止发布仿真" : "启动发布仿真";
  });
  $("fallback").addEventListener("click", () => {
    fallback = !fallback;
    $("mqtt-badge").textContent = fallback ? "MQTT：本地回退（回放 simulation_log）" : "MQTT：broker 在线";
    $("mqtt-badge").className = fallback ? "badge err" : "badge ok";
    setFallbackVisual(fallback);
    if (fallback && mqttClient) { try { mqttClient.end(); } catch (e) { /* noop */ } }
  });
  $("th").addEventListener("input", (e) => { threshold = +e.target.value; });
  setInterval(simTick, 900);
  setInterval(() => { if (fallback) fetch("Output_Data/simulation_log.json").then((r) => r.json()).then(replayTick); }, 700);
});