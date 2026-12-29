"""紧固件块库生成（项目一核心）
输出 CAD_Models/fastener_blocks.dxf：3 种国标紧固件 × 五朝向块 + INSERT 布置
输出 Output_Data/fasteners.json：规格表（GB 号/尺寸/朝向/块名）
"""
import json
from datetime import date
from pathlib import Path

import ezdxf

from fastener_geo import SPECS, SIDE_ORIENTS, build_blocks

BASE = Path(__file__).resolve().parent.parent
L_FAST = "FASTENER"
L_CL = "CENTERLINE"
L_AN = "ANNOT"


def new_doc():
    doc = ezdxf.new("R2010", setup=True)
    doc.layers.add(L_FAST, color=30)
    doc.layers.add(L_CL, color=1, linetype="CENTER")
    doc.layers.add(L_AN, color=7)
    return doc


def main():
    doc = new_doc()
    blocks = build_blocks(doc)
    msp = doc.modelspace()
    rows = ["BOLT_M8x30", "NUT_M8", "WASHER_8"]
    orientations = list(SIDE_ORIENTS.keys()) + ["front"]
    xs = [0, 60, 120, 180, 240]
    for ri, kind in enumerate(rows):
        y = -ri * 70
        spec = SPECS[kind]
        msp.add_text("%s  %s  d=%s" % (kind, spec["gb"], spec.get("d")),
                     dxfattribs={"layer": L_AN, "height": 5}).set_placement((0, y + 30))
        for oi, orient in enumerate(orientations):
            x, yy = xs[oi], y
            msp.add_line((x - 25, yy), (x + 25, yy), dxfattribs={"layer": L_CL})
            msp.add_line((x, yy - 25), (x, yy + 25), dxfattribs={"layer": L_CL})
            if orient == "front":
                msp.add_blockref(blocks[kind]["end"], (x, yy),
                                 dxfattribs={"layer": L_FAST})
            else:
                msp.add_blockref(blocks[kind]["side"], (x, yy),
                                 dxfattribs={"layer": L_FAST, "rotation": SIDE_ORIENTS[orient]})
            msp.add_text(orient, dxfattribs={"layer": L_AN, "height": 4}).set_placement((x - 8, yy - 32))
    msp.add_text("紧固件块库 · 五朝向（上/下/左/右/朝图纸）· INSERT 块引用",
                 dxfattribs={"layer": L_AN, "height": 6}).set_placement((0, 40))

    cad = BASE / "CAD_Models"
    cad.mkdir(parents=True, exist_ok=True)
    dxf_path = cad / "fastener_blocks.dxf"
    doc.saveas(dxf_path)

    out = BASE / "Output_Data"
    out.mkdir(parents=True, exist_ok=True)
    spec_sheet = {
        "generatedAt": date.today().isoformat(),
        "source": "fastener_blocks.dxf",
        "kinds": [{"kind": k, "gb": s["gb"], "dims": {kk: vv for kk, vv in s.items() if kk != "gb"},
                  "orientations": orientations, "blocks": blocks[k]} for k, s in SPECS.items()],
    }
    with open(out / "fasteners.json", "w", encoding="utf-8") as fh:
        json.dump(spec_sheet, fh, ensure_ascii=False, indent=2)
    print("fastener_blocks.dxf + fasteners.json 已生成，块=%d" % len(blocks))


if __name__ == "__main__":
    main()