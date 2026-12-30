"""DXF→CSV→layout.json 提取（项目三 G2）
读 workshop.dxf：闭合轮廓→CSV；分区/障碍/waypoints→layout.json 契约；
闭合率质检→quality_report.json（CAD 质量 = CAM 质量）。
"""
import csv
import json
from pathlib import Path

import ezdxf

BASE = Path(__file__).resolve().parent.parent
CELL = 20.0

JOURNEY = ["取料_原料库", "上料_CNC", "加工_CNC", "合装_装配区", "入库_成品库", "充电_充电桩"]


def bbox_of(entity):
    xs, ys = [], []
    for pt in entity.get_points("xy"):
        xs.append(pt[0])
        ys.append(pt[1])
    return min(xs), min(ys), max(xs), max(ys)


def main():
    doc = ezdxf.readfile(BASE / "CAD_Models" / "workshop.dxf")
    msp = doc.modelspace()
    out = BASE / "Output_Data"
    out.mkdir(parents=True, exist_ok=True)

    rects, texts = [], []
    closed = open_ = 0
    for e in msp:
        et = e.dxftype()
        if et == "LWPOLYLINE":
            bb = bbox_of(e)
            if e.closed:
                closed += 1
                rects.append({"layer": e.dxf.layer, "bbox": bb})
            else:
                open_ += 1
                rects.append({"layer": e.dxf.layer, "bbox": bb, "open": True})
        elif et == "CIRCLE":
            texts.append({"layer": e.dxf.layer, "c": (e.dxf.center.x, e.dxf.center.y)})
        elif et == "TEXT":
            texts.append({"layer": e.dxf.layer, "t": e.dxf.text,
                          "p": (e.dxf.insert.x, e.dxf.insert.y)})

    with open(out / "workshop.csv", "w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["layer", "x0", "y0", "x1", "y1", "open"])
        for r in rects:
            x0, y0, x1, y1 = r["bbox"]
            w.writerow([r["layer"], x0, y0, x1, y1, r.get("open", False)])

    # 分区/障碍分类：ZONE 图层=可通行区；CNC/ASSEMBLY/OBSTACLE=障碍；
    # WAREHOUSE 面积>20000=库区（可通行），否则=货架障碍
    zones, blocked = [], []
    obstacles = []
    for r in rects:
        if r.get("open"):
            continue
        x0, y0, x1, y1 = r["bbox"]
        layer = r["layer"]
        label = None
        for t in texts:
            if t["layer"] == "ANNOT" and x0 <= t["p"][0] <= x1 and y0 <= t["p"][1] <= y1:
                label = t["t"]
                break
        if layer == "ZONE":
            zones.append({"name": label or layer, "rect": [x0, y0, x1, y1]})
        elif layer in ("CNC", "ASSEMBLY", "OBSTACLE"):
            blocked.append({"layer": layer, "bbox": [x0, y0, x1, y1], "label": label})
            obstacles.append({"label": label or layer, "bbox": [x0, y0, x1, y1]})
        elif layer == "WAREHOUSE":
            if (x1 - x0) * (y1 - y0) > 20000:
                zones.append({"name": label or layer, "rect": [x0, y0, x1, y1]})
            else:
                blocked.append({"layer": layer, "bbox": [x0, y0, x1, y1], "label": label})
                obstacles.append({"label": label or layer, "bbox": [x0, y0, x1, y1]})

    waypoints = {}
    for t in texts:
        if t["layer"] == "ANNOT" and any(t["t"].startswith(k) for k in JOURNEY):
            for c in texts:
                if c["layer"] == "WAYPOINT" and abs(c["c"][0] - t["p"][0] + 16) < 20 \
                        and abs(c["c"][1] - t["p"][1] + 10) < 20:
                    waypoints[t["t"]] = list(c["c"])
    if not waypoints:
        for c in texts:
            if c["layer"] == "WAYPOINT":
                waypoints["wp%d" % len(waypoints)] = list(c["c"])

    xs0 = min([r[0] for r in [z["rect"] for z in zones] + [b["bbox"] for b in blocked]] + [-420])
    ys0 = min([r[1] for r in [z["rect"] for z in zones] + [b["bbox"] for b in blocked]] + [-170])
    xs1 = max([r[2] for r in [z["rect"] for z in zones] + [b["bbox"] for b in blocked]] + [880])
    ys1 = max([r[3] for r in [z["rect"] for z in zones] + [b["bbox"] for b in blocked]] + [220])
    cols = int((xs1 - xs0) / CELL)
    rows = int((ys1 - ys0) / CELL)

    blocked_cells = []
    for b in blocked:
        x0, y0, x1, y1 = b["bbox"]
        c0 = int((x0 - xs0) / CELL)
        c1 = int((x1 - xs0) / CELL)
        r0 = int((y0 - ys0) / CELL)
        r1 = int((y1 - ys0) / CELL)
        for cc in range(max(c0, 0), min(c1, cols - 1) + 1):
            for rr in range(max(r0, 0), min(r1, rows - 1) + 1):
                blocked_cells.append([cc, rr])

    # waypoint 若落在障碍格上，吸附到最近 free 格（保证 bfs 可达）
    bset = set(map(tuple, blocked_cells))
    for name, p in list(waypoints.items()):
        c = int((p[0] - xs0) / CELL)
        r = int((p[1] - ys0) / CELL)
        if (c, r) not in bset:
            continue
        for rad in range(1, 9):
            found = None
            for dc in range(-rad, rad + 1):
                for dr in range(-rad, rad + 1):
                    if max(abs(dc), abs(dr)) != rad:
                        continue
                    nc, nr = c + dc, r + dr
                    if 0 <= nc < cols and 0 <= nr < rows and (nc, nr) not in bset:
                        found = (nc, nr)
                        break
                if found:
                    break
            if found:
                c, r = found
                waypoints[name] = [xs0 + (c + 0.5) * CELL, ys0 + (r + 0.5) * CELL]
                break

    layout = {
        "grid": {"cols": cols, "rows": rows, "cell": CELL, "origin": [xs0, ys0]},
        "blocked": blocked_cells,
        "obstacles": obstacles,
        "zones": zones,
        "waypoints": waypoints,
        "journey": [k for k in JOURNEY if k in waypoints],
    }
    with open(out / "layout.json", "w", encoding="utf-8") as fh:
        json.dump(layout, fh, ensure_ascii=False, indent=2)

    quality = {
        "closedPolylines": closed, "openPolylines": open_,
        "closedRatio": round(closed / max(closed + open_, 1), 4),
        "rects": len(rects), "zones": len(zones), "blocked": len(blocked),
        "blockedCells": len(blocked_cells), "waypoints": len(waypoints),
        "layers": sorted({r["layer"] for r in rects}),
    }
    with open(out / "quality_report.json", "w", encoding="utf-8") as fh:
        json.dump(quality, fh, ensure_ascii=False, indent=2)
    print("layout.json: grid=%dx%d blocked=%d waypoints=%d journey=%d"
          % (cols, rows, len(blocked_cells), len(waypoints), len(layout["journey"])))
    print("quality: closed=%d open=%d ratio=%s" % (closed, open_, quality["closedRatio"]))


if __name__ == "__main__":
    main()