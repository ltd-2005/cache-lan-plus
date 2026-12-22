"""Sizes, ranks and how often you are swallowed, from simulated games.   python3 sim/report.py sim/runs.json"""
import json, statistics as st, sys
RANK_A, RANK_S = 25, 35
runs = json.load(open(sys.argv[1]))
for s in ('novice', 'average', 'skilled'):
    v = [r for r in runs if r['skill'] == s]; alive = [r['m'] for r in v if not r['dead']]
    print(f"{s:8} {len(v):3} games · median {st.median(r['m'] for r in v):.1f} m · swallowed {100 * sum(r['dead'] for r in v) / len(v):.0f}% · "
          f"≥{RANK_A} m {100 * sum(m >= RANK_A for m in alive) / len(v):.0f}% · ≥{RANK_S} m {100 * sum(m >= RANK_S for m in alive) / len(v):.0f}%")
