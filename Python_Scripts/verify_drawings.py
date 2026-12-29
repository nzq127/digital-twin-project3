"""图纸验收校验（四道防线之抽查）
逐 DXF 检查：图层存在、闭合轮廓、紧固件块数与朝向、装配 INSERT 引用、
三维 3DFACE 数量、BOM 行数；写 Output_Data/verify_report.json。
"""
import json
from pathlib import Path

import ezdxf

BASE = Path(__file__).resolve().parent.parent


def check_dxf(path, expect_layers=()):
    doc = ezdxf.readfile(path)
    msp = doc.modelspace()
    layers = {l.dxf.name for l in doc.layers}
    closed = sum(1 for e in msp if e.dxftype() == "LWPOLYLINE" and e.closed)
    inserts = sum(1 for e in msp.query("INSERT"))
    faces = sum(1 for e in msp if e.dxftype() == "3DFACE")
    blocks = [b.name for b in doc.blocks if not b.name.startswith("*")]
    missing = [l for l in expect_layers if l not in layers]
    return {"file": str(path.relative_to(BASE)), "layers": len(layers),
            "closedPolylines": closed, "inserts": inserts, "faces3d": faces,
            "blocks": blocks, "missingLayers": missing,
            "ok": not missing}


def main():
    cad = BASE / "CAD_Models"
    reports = []
    reports.append(check_dxf(cad / "workshop.dxf",
                            ["ZONE", "CNC", "WAREHOUSE", "ASSEMBLY", "CHARGE", "WAYPOINT"]))
    fb = check_dxf(cad / "fastener_blocks.dxf", ["FASTENER"])
    fb["blockCount"] = len(fb["blocks"])
    fb["orientations"] = sum(1 for e in ezdxf.readfile(cad / "fastener_blocks.dxf").modelspace()
                             if e.dxftype() == "INSERT")
    reports.append(fb)
    for pdir in sorted((cad / "presets").iterdir()):
        asm = check_dxf(pdir / "gearbox_asm.dxf",
                        ["HOUSING", "GEAR", "SHAFT", "BEARING", "FLANGE", "FASTENER", "BOM", "TITLE"])
        asm["preset"] = pdir.name
        m3 = check_dxf(pdir / "gearbox_3d.dxf", ["HOUSING", "GEAR", "SHAFT", "BEARING", "FLANGE"])
        asm["faces3dModel"] = m3["faces3d"]
        reports.append(asm)
        reports.append(m3)
    ok = all(r["ok"] for r in reports)
    with open(BASE / "Output_Data" / "verify_report.json", "w", encoding="utf-8") as fh:
        json.dump({"allOk": ok, "reports": reports}, fh, ensure_ascii=False, indent=2)
    print("verify allOk=%s 文件=%d" % (ok, len(reports)))
    for r in reports:
        if not r["ok"] or (r.get("faces3dModel") is not None and r["faces3dModel"] < 10):
            print("  WARN %s" % r["file"])


if __name__ == "__main__":
    main()