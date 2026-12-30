/* 验收自检：g2_demo.js 语法 + id 交叉 + 依赖函数存在 + 伪影扫描 */
const fs = require("fs");
const p = "D:/新建文件夹/数字/project3/";
const js = fs.readFileSync(p + "js/g2_demo.js", "utf8");
const html = fs.readFileSync(p + "g2.html", "utf8");
const ids = [...new Set([...js.matchAll(/\$\("([a-z-]+)"\)/g)].map((m) => m[1]))];
const miss = ids.filter((i) => !html.includes('id="' + i + '"'));
console.log("js ids:", ids.length, "missing in html:", miss.length ? miss.join(",") : "none");
console.log("stray backtick-n in html:", html.includes("`n") ? "YES" : "no");
const ss = fs.readFileSync(p + "js/scene_style.js", "utf8");
const need = ["makeEnvironment", "chipLabel", "makeMachine", "machineTypeFor"];
console.log("scene_style missing:", need.filter((f) => !ss.includes("function " + f)).join(",") || "none");
console.log("createTour:", fs.readFileSync(p + "js/tour.js", "utf8").includes("function createTour"));
console.log("openCadPopup:", fs.readFileSync(p + "js/cadpopup.js", "utf8").includes("function openCadPopup"));
const feats = ["makeMachine(", "AxesHelper", "ConeGeometry", "setDrawRange", "pointermove", "vp-title", "tooltip", "trailLine", "scanLine", "chipBig"];
console.log("F-features present:", feats.filter((f) => js.includes(f)).length + "/" + feats.length);