/* G4 MQTT 主题监控 3D：消息粒子流 + 主题面板 + 阈值编辑 + 断连回退回放 */
const S = 0.02;
const TOPIC_COLOR = { order: 0xf59e0b, telemetry: 0x5eead4, temp: 0xf87171, cmd: 0xa78bfa };
let L = null, sim = false, fallback = false, mqttClient = null;
let threshold = 80;
const counts = { order: 0, telemetry: 0, temp: 0, cmd: 0 };
const lastPayload = {};
const particles = [];
const nodes = {};
const g4chips = [];
const $ = (id) => document.getElementById(id);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14181e);
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
const controls = new THREE.OrbitControls(camera, renderer.domElement);

function wx(x, y, h) { return new THREE.Vector3((x - L.grid.origin[0]) * S - 12, h, (y - L.grid.origin[1]) * S - 5); }

function labelSprite(text, color) {
  const cv = document.createElement("canvas");
  cv.width = 256; cv.height = 64;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "rgba(14,22,34,0.85)"; ctx.fillRect(0, 0, 256, 64);
  ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.strokeRect(2, 2, 252, 60);
  ctx.fillStyle = color; ctx.font = "bold 26px sans-serif";
  ctx.textAlign = "center"; ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 32);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), transparent: true }));
  sp.scale.set(4.6, 1.15, 1);
  return sp;
}

function init3d() {
  renderer.setSize(innerWidth, innerHeight);
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  $("cv").appendChild(renderer.domElement);
  makeEnvironment(scene, { bg: 0x06080d, floor: null, grid: 0x111827, gridOpacity: 0.3,
    sky: 0xa5b4fc, ground: 0x06080d, hemi: 0.6, sunIntensity: 0.4 });
  camera.position.set(0, 16, 30);
  controls.target.set(0, 2, 0);
  controls.update();
}

function tower(x, z, color) {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 0.4, 24),
    new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.4 }));
  base.position.y = 0.2;
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.5, 3.2, 16),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.4 }));
  shaft.position.y = 1.8;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 16),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7 }));
  bulb.position.y = 3.6;
  const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 8),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }));
  ant.position.y = 4.5;
  g.add(base, shaft, bulb, ant);
  g.position.set(x, 0, z);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  scene.add(g);
  return g;
}

function buildNodes() {
  const R = 14;
  const place = (id, ang, color, label) => {
    const x = id === "broker" ? 0 : Math.cos(ang) * R;
    const z = id === "broker" ? 0 : Math.sin(ang) * R;
    const g = tower(x, z, color);
    nodes[id] = g;
    const sp = chipLabel(label, "#e6edf7");
    sp.position.set(x, 5.4, z);
    sp.userData.pkg = id.startsWith("CNC") ? PKG_STATIONS["CNC"] : (id === "asm" ? PKG_STATIONS["装配台"] : PKG_WORKSHOP);
    sp.userData.title = label;
    g4chips.push(sp);
    scene.add(sp);
    if (id !== "broker") {
      scene.add(new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, 3.6, z), new THREE.Vector3(0, 3.6, 0)]),
        new THREE.LineBasicMaterial({ color: 0x3b2f63 })));
    }
  };
  place("broker", 0, 0x5eead4, "MQTT Broker");
  place("dashboard", 0, 0x22c55e, "仪表板/订阅端");
  place("mes", Math.PI / 2, 0xf59e0b, "MES 订单源");
  place("asm", Math.PI, 0xfbbf24, "装配台/订阅端");
  place("CNC_01", Math.PI * 1.25, 0x8494a8, "CNC_01");
  place("CNC_02", Math.PI * 1.5, 0x8494a8, "CNC_02");
  place("CNC_03", Math.PI * 1.75, 0x8494a8, "CNC_03");
}

function spawn(topic, fromId, toId, payload) {
  counts[topic] = (counts[topic] || 0) + 1;
  lastPayload[topic] = payload;
  const color = TOPIC_COLOR[topic] || 0xffffff;
  const p0 = (nodes[fromId] || nodes.broker).position.clone();
  const p1 = nodes.broker.position.clone();
  const p2 = (nodes[toId] || nodes.dashboard).position.clone();
  p0.y += 2.0; p1.y += 2.0; p2.y += 2.0;
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  mesh.position.copy(p0);
  scene.add(mesh);
  particles.push({ mesh, pts: [p0, p1, p2], t: 0, topic, payload, toId });
  logLine(topic, payload);
  renderTopics();
  if (topic === "temp" && payload.tempC > threshold) {
    const flash = (color, emissive) => nodes.dashboard.traverse((o) => {
      if (o.isMesh) o.material = new THREE.MeshStandardMaterial({ color, emissive, emissiveIntensity: 0.4 });
    });
    flash(0xf85149, 0x7a1216);
    setTimeout(() => flash(0xb9c2cc, 0x000000), 2500);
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
function simTick() {
  if (!sim || fallback) return;
  const seq = [
    ["order", "mes", "dashboard", { orderId: "GB-2026-001", m: 2, z1: 24, z2: 72 }],
    ["telemetry", "CNC_01", "dashboard", { task: "hob_gear", machine: "滚齿机", start: 0, end: 4 }],
    ["telemetry", "CNC_02", "dashboard", { task: "turn_shaft_in", machine: "CNC", start: 0, end: 3 }],
    ["temp", "CNC_02", "dashboard", { bearing: "front", tempC: 78 + Math.random() * 8 }],
    ["telemetry", "asm", "dashboard", { task: "assemble", machine: "装配台", start: 12.5, end: 16.5 }],
    ["cmd", "dashboard", "CNC_01", { cmd: "replan", reason: "bearing_overtemp" }],
    ["telemetry", "mes", "dashboard", { stage: "取料_原料库" }],
  ];
  const [topic, from, to, payload] = seq[simStep % seq.length];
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
  fetch("Output_Data/layout.json").then((r) => r.json()).then((l) => {
    L = l;
    buildNodes();
    renderTopics();
    createTour([
      { title: "① 拓扑：Broker 是邮局", caption: "所有消息都经中央 Broker 转发：MES 订单源、机床、装配台、仪表板都连在它上。", action: () => {} },
      { title: "② 启动发布仿真", caption: "彩色粒子=不同主题的消息：青=遥测、红=温度、紫=指令、橙=订单。", action: () => { if (!sim) $("sim").click(); } },
      { title: "③ 改阈值看报警", caption: "把温度阈值改到 70°C：温度消息超阈值→仪表板节点变红并记报警日志。", action: () => { $("th").value = 70; $("th").dispatchEvent(new Event("input")); spawn("temp", "CNC_02", "dashboard", { bearing: "front", tempC: 84 }); } },
      { title: "④ 模拟断连看回退", caption: "点「模拟 broker 断连」：改按本地日志回放，演示不中断——这就是「回退」。", action: () => { if (!fallback) $("fallback").click(); } },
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
    if (fallback && mqttClient) { try { mqttClient.end(); } catch (e) { /* noop */ } }
  });
  $("th").addEventListener("input", (e) => { threshold = +e.target.value; });
  setInterval(simTick, 900);
  setInterval(() => { if (fallback) fetch("Output_Data/simulation_log.json").then((r) => r.json()).then(replayTick); }, 700);
});