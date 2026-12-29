"""跨语言一致性测试（第五道防线）
同一订单分别用 Python gearbox_calc 与 JS gearcalc.js 计算，diff 关键值：
d/da/df、中心距 a、箱体 L/W/H、BOM 总质量、规则通过数。
输出 Output_Data/crosslang_report.json。
"""
import json
import subprocess
import sys
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE / "Python_Scripts"))
from gearbox_calc import PRESETS as PY_PRESETS, calc_train as py_calc

NODE_SNIPPET = """
const fs = require('fs');
eval(fs.readFileSync(process.argv[1], 'utf8') + "\\n;globalThis.PRESETS=PRESETS;globalThis.calcTrain=calcTrain;");
const out = {};
for (const k of Object.keys(globalThis.PRESETS)) {
  const t = globalThis.calcTrain(globalThis.PRESETS[k]);
  out[k] = { pinion: t.pinion, wheel: t.wheel, a: t.centerDistance,
    housing: t.housing, bomTotal: t.bom.reduce((s, b) => s + b.totalMass, 0),
    rules: t.rules.filter((r) => r.passed).length };
}
console.log(JSON.stringify(out));
"""


def main():
    js_path = BASE / "js" / "gearcalc.js"
    proc = subprocess.run(["node", "-e", NODE_SNIPPET, str(js_path)],
                          capture_output=True, text=True, cwd=BASE)
    if proc.returncode != 0:
        print("node 执行失败：%s" % proc.stderr[:400])
        sys.exit(1)
    js = json.loads(proc.stdout)
    report = {"allOk": True, "presets": []}
    for key, p in PY_PRESETS.items():
        py = py_calc(dict(p))
        j = js[key]
        diffs = []
        for g in ("pinion", "wheel"):
            for f in ("d", "da", "df"):
                if abs(py[g][f] - j[g][f]) > 1e-6:
                    diffs.append("%s.%s py=%.6f js=%.6f" % (g, f, py[g][f], j[g][f]))
        if abs(py["centerDistance"] - j["a"]) > 1e-6:
            diffs.append("a py=%.6f js=%.6f" % (py["centerDistance"], j["a"]))
        for f in ("L", "W", "H"):
            if py["housing"][f] != j["housing"][f]:
                diffs.append("housing.%s py=%d js=%d" % (f, py["housing"][f], j["housing"][f]))
        py_bom = round(sum(r["totalMass"] for r in py["bom"]), 3)
        if abs(py_bom - j["bomTotal"]) > 0.01:
            diffs.append("bomTotal py=%.3f js=%.3f" % (py_bom, j["bomTotal"]))
        py_rules = sum(1 for r in py["rules"] if r["passed"])
        if py_rules != j["rules"]:
            diffs.append("rules py=%d js=%d" % (py_rules, j["rules"]))
        ok = not diffs
        report["allOk"] = report["allOk"] and ok
        report["presets"].append({"preset": key, "ok": ok, "diffs": diffs})
        print("%s: %s" % (key, "PASS" if ok else "FAIL " + "; ".join(diffs)))
    with open(BASE / "Output_Data" / "crosslang_report.json", "w", encoding="utf-8") as fh:
        json.dump(report, fh, ensure_ascii=False, indent=2)
    print("crosslang allOk=%s" % report["allOk"])
    sys.exit(0 if report["allOk"] else 1)


if __name__ == "__main__":
    main()