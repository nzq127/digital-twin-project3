"""A* 排产决策搜索（项目三 G3）
节点 = 排产状态（已完成工序集 + 各机床空闲时刻）；转移 = 下一个可执行工序分配；
g = 当前 makespan；h = 机床负载下界与装配/入库/充电链下界取大（可采纳）；
对照基线 = 固定工序序串行执行。输出 schedule_result.json（含甘特）。
"""
import heapq
import json
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent

# 工序任务：(id, 名称, 机床, 工时h, 前置)
TASKS = [
    ("hob_gear", "齿轮滚齿", "滚齿机", 4.0, []),
    ("turn_shaft_in", "输入轴车削铣键槽", "CNC", 3.0, []),
    ("turn_shaft_out", "输出轴车削铣键槽", "CNC", 3.0, []),
    ("mill_housing", "箱体铣削镗孔", "CNC", 5.0, []),
    ("qc_gear", "齿轮质检", "质检台", 1.0, ["hob_gear"]),
    ("qc_shaft", "轴质检", "质检台", 1.5, ["turn_shaft_in", "turn_shaft_out"]),
    ("qc_housing", "箱体质检", "质检台", 1.5, ["mill_housing"]),
    ("receive", "紧固件标准件领料", "领料台", 0.5, []),
    ("assemble", "合装含紧固件", "装配台", 4.0,
     ["qc_gear", "qc_shaft", "qc_housing", "receive"]),
    ("store", "成品入库", "成品库", 1.0, ["assemble"]),
    ("charge", "AGV充电", "充电桩", 0.5, ["store"]),
]
MACHINES = sorted({t[2] for t in TASKS})
TASK_INDEX = {t[0]: i for i, t in enumerate(TASKS)}
CHAIN = ["assemble", "store", "charge"]
TASK_BY_ID = {t[0]: t for t in TASKS}


def _h(done, free):
    """可采纳启发：机床负载下界 与 装配链下界 取大"""
    lb = 0.0
    for mi, m in enumerate(MACHINES):
        load = free[mi]
        for t in TASKS:
            if t[0] not in done and t[2] == m:
                load += t[3]
        lb = max(lb, load)
    chain = sum(TASK_BY_ID[c][3] for c in CHAIN if c not in done)
    return max(lb, chain)


def astar_schedule():
    """A* 状态搜索：返回 (步骤列表, makespan, 展开状态数)
    状态 = (已完成集, 各机床空闲时刻, 各工序结束时刻)；转移起点 = max(机床空闲, 前置结束)"""
    goal = frozenset(t[0] for t in TASKS)
    n = len(TASKS)
    start = (frozenset(), tuple(0.0 for _ in MACHINES), tuple(0.0 for _ in range(n)))
    heap = [(_h(start[0], start[1]), 0.0, start, [])]
    best = {start: 0.0}
    expanded = 0
    while heap:
        f, g, state, path = heapq.heappop(heap)
        if state[0] == goal:
            return path, g, expanded
        if best.get(state, 1e18) < g - 1e-9:
            continue
        expanded += 1
        done, free, ends = state
        for ti, (tid, name, machine, dur, prec) in enumerate(TASKS):
            if tid in done:
                continue
            if not all(p in done for p in prec):
                continue
            mi = MACHINES.index(machine)
            start_t = max(free[mi], max((ends[TASK_INDEX[p]] for p in prec), default=0.0))
            end_t = start_t + dur
            nfree = list(free)
            nfree[mi] = end_t
            nends = list(ends)
            nends[ti] = end_t
            nstate = (done | {tid}, tuple(nfree), tuple(nends))
            ng = max(nfree)
            if best.get(nstate, 1e18) <= ng + 1e-9:
                continue
            best[nstate] = ng
            heapq.heappush(heap, (ng + _h(nstate[0], nfree), ng, nstate,
                                  path + [{"id": tid, "name": name, "machine": machine,
                                           "dur": dur, "start": round(start_t, 2),
                                           "end": round(end_t, 2)}]))
    raise RuntimeError("A* 未找到解")


def baseline_schedule():
    """基线：固定工序序（BOM 顺序）串行执行，makespan = 工时之和"""
    total = sum(t[3] for t in TASKS)
    steps = []
    acc = 0.0
    for tid, name, machine, dur, prec in TASKS:
        steps.append({"id": tid, "name": name, "machine": machine,
                      "dur": dur, "start": round(acc, 2), "end": round(acc + dur, 2)})
        acc += dur
    return steps, total


def main():
    steps, makespan, expanded = astar_schedule()
    bsteps, bmakespan = baseline_schedule()
    result = {
        "makespan": round(makespan, 2),
        "baselineMakespan": round(bmakespan, 2),
        "improvementPct": round((bmakespan - makespan) / bmakespan * 100, 1),
        "expandedStates": expanded,
        "steps": steps,
        "baseline": bsteps,
        "gantt": [{"machine": m, "bars": [
            {"task": s["id"], "start": s["start"], "end": s["end"]}
            for s in steps if s["machine"] == m]} for m in MACHINES],
    }
    out = BASE / "Output_Data"
    out.mkdir(parents=True, exist_ok=True)
    with open(out / "schedule_result.json", "w", encoding="utf-8") as fh:
        json.dump(result, fh, ensure_ascii=False, indent=2)
    print("A* makespan=%.2f 基线=%.2f 优化=%.1f%% 展开=%d 工序=%d"
          % (makespan, bmakespan, result["improvementPct"], expanded, len(steps)))
    for s in steps:
        print("  %s %s %s %.1fh->%.1fh" % (s["start"], s["end"], s["id"], s["start"], s["end"]))


if __name__ == "__main__":
    main()