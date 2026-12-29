/* G4 MQTT 主题监控 3D：消息粒子流 + 主题面板 + 阈值编辑 + 断连回退回放 */
const S = 0.02;
const TOPIC_COLOR = { order: 0xf59e0b, telemetry: 0x5eead4, temp: 0xf87171, cmd: 0xa78bfa };
let L = null, sim = false, fallback = false, mqttClient = null;
let threshold = 80;
const counts = { order: 0, telemetry: 0, temp: 0, cmd: 0 };
const lastPayload = {};
const particles = [];
const nodes = {};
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
  $("cv").appendChild(renderer.domElement);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const d = new THREE.DirectionalLight(0xffffff, 0.8);
  d.position.set(30, 60, 40);
  scene.add(d);
  scene.add(new THREE.GridHelper(200, 100, 0x2a3648, 0x1c2634));
  camera.position.set(18, 16, 28);
  controls.target.set(0, 2, 0);
  controls.update();
}

function buildNodes() {
  const zone = (n) => (L.zones.find((z) => z.name === n) || {}).rect;
  const c = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];
  const defs = [
    ["broker", c(zone("CNC加工")), 0x5eead4, "MQTT Broker", 0.9],
    ["dashboard", c(zone("充电桩")), 0xa78bfa, "仪表板/订阅端", 0.8],
    ["mes", c(zone("原料库")), 0xf59e0b, "MES 订单源", 0.7],
    ["asm", c(zone("装配区")), 0xfbbf24, "装配台/订阅端", 0.6],
  ];
  for (const [id, [x, y], color, label, r] of defs) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 24, 24),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
    mesh.position.copy(wx(x, y, 2.5));
    scene.add(mesh);
    nodes[id] = mesh;
    const sp = labelSprite(label, "#" + color.toString(16).padStart(6, "0"));
    sp.position.copy(wx(x, y, 4.4));
    scene.add(sp);
  }
  for (const o of L.obstacles) {
    if (!o.label || !o.label.startsWith("CNC")) continue;
    const [x, y] = [(o.bbox[0] + o.bbox[2]) / 2, (o.bbox[1] + o.bbox[3]) / 2];
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.4),
      new THREE.MeshStandardMaterial({ color: 0x8494a8, metalness: 0.4 }));
    mesh.position.copy(wx(x, y, 1.4));
    scene.add(mesh);
    nodes[o.label] = mesh;
    const sp = labelSprite(o.label, "#8fa3b8");
    sp.position.copy(wx(x, y, 3.0));
    scene.add(sp);
  }
}

function spawn(topic, fromId, toId, payload) {
  counts[topic] = (counts[topic] || 0) + 1;
  lastPayload[topic] = payload;
  const color = TOPIC_COLOR[topic] || 0xffffff;
  const p0 = (nodes[fromId] || nodes.broker).position.clone();
  const p1 = nodes.broker.position.clone();
  const p2 = (nodes[toId] || nodes.dashboard).position.clone();
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10),
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.6 }));
  mesh.position.copy(p0);
  scene.add(mesh);
  particles.push({ mesh, pts: [p0, p1, p2], t: 0, topic, payload, toId });
  logLine(topic, payload);
  renderTopics();
  if (topic === "temp" && payload.tempC > threshold) {
    nodes.dashboard.material = new THREE.MeshStandardMaterial({ color: 0xf85149, emissive: 0x7a1216, emissiveIntensity: 0.6 });
    setTimeout(() => { nodes.dashboard.material = new THREE.MeshStandardMaterial({ color: 0xa78bfa, emissive: 0xa78bfa, emissiveIntensity: 0.25 }); }, 2500);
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