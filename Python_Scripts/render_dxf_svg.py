"""DXF→SVG 渲染（G5 仪表板预览用）
ezdxf 官方 drawing add-on（RenderContext/Frontend + SVGBackend）：
渲染 workshop/fastener_blocks/各预设齿轮箱装配与零件图为 SVG，供网页内联预览。
"""
from pathlib import Path
from xml.etree import ElementTree as ET

import ezdxf
from ezdxf import bbox as ezbbox
from ezdxf.addons.drawing import Frontend, RenderContext
from ezdxf.addons.drawing.layout import Page
from ezdxf.addons.drawing.svg import SVGBackend

BASE = Path(__file__).resolve().parent.parent


def render(dxf_path, svg_path, white_bg=True):
    doc = ezdxf.readfile(dxf_path)
    backend = SVGBackend()
    frontend = Frontend(RenderContext(doc), backend)
    frontend.draw_layout(doc.modelspace())
    bb = ezbbox.extents(doc.modelspace())
    w = max(bb.extmax.x - bb.extmin.x, 100) * 1.15
    h = max(bb.extmax.y - bb.extmin.y, 100) * 1.15
    root = backend.get_xml_root_element(Page(w, h))
    svg_path.parent.mkdir(parents=True, exist_ok=True)
    with open(svg_path, "w", encoding="utf-8") as fh:
        fh.write(ET.tostring(root, encoding="unicode"))
    return svg_path.stat().st_size


def main():
    cad = BASE / "CAD_Models"
    rend = cad / "render"
    targets = [cad / "workshop.dxf", cad / "workshop_3d.dxf", cad / "fastener_blocks.dxf"]
    for pdir in sorted((cad / "presets").iterdir()) if (cad / "presets").exists() else []:
        targets += [pdir / "gearbox_asm.dxf", pdir / "gearbox_3d.dxf",
                    pdir / "part_gear.dxf", pdir / "part_shaft.dxf",
                    pdir / "part_bearing.dxf", pdir / "part_flange.dxf",
                    pdir / "part_housing.dxf"]
    for dxf in targets:
        if not dxf.exists():
            continue
        rel = dxf.relative_to(cad)
        svg = rend / rel.with_suffix(".svg")
        size = render(dxf, svg)
        print("render %s -> %s (%d B)" % (rel, svg.relative_to(BASE), size))


if __name__ == "__main__":
    main()