"""Independent SOCP reference and seeded comparison. All tracks are synthetic."""
from collections import Counter
import json
from math import ceil, hypot, sqrt
from pathlib import Path
from random import Random
import subprocess
import sys

import clarabel as cl
import numpy as np
from scipy.sparse import csc_matrix

ROOT = Path(__file__).resolve().parent
SEED = 128471
FAMILIES = ('commute', 'rest', 'anchors', 'drift', 'excursion', 'alternating',
            'close_pass', 'irregular')
TRIALS = 64
BATCH = """
import {solve} from './core.mjs'
import {readFileSync} from 'node:fs'
const jobs=JSON.parse(readFileSync(0,'utf8'))
process.stdout.write(JSON.stringify(jobs.map(j=>solve(j))))
"""


def conic(fixes):
    """Minimise v subject to Euclidean discs and one speed cone per step.

    Variables are v plus one x,y displacement per uncertain fix. Fixed
    positions have no variables. Clarabel represents slacks as b - A*x.
    """
    cols = {}
    n = 1
    for i, (_, _, _, radius) in enumerate(fixes):
        if radius:
            cols[i] = n
            n += 2
    cones, rhs = [], []
    a, rows, columns = [], [], []

    def coeff(row, col, value):
        rows.append(row)
        columns.append(col)
        a.append(value)

    for i, (t, x, y, r) in enumerate(fixes):
        if r:
            cones.append(cl.SecondOrderConeT(3))
            for k in range(2):
                coeff(len(rhs) + k + 1, cols[i] + k, -1)
            rhs.extend([r, 0, 0])
        if i:
            prev_t, prev_x, prev_y, _ = fixes[i-1]
            dt = t - prev_t
            cones.append(cl.SecondOrderConeT(3))
            coeff(len(rhs), 0, -dt)
            for k in range(2):
                if i in cols:
                    coeff(len(rhs) + k + 1, cols[i] + k, -1)
                if i-1 in cols:
                    coeff(len(rhs) + k + 1, cols[i-1] + k, 1)
            rhs.extend([0, x - prev_x, y - prev_y])
    matrix = csc_matrix((a, (rows, columns)), shape=(len(rhs), n), dtype=float)
    settings = cl.DefaultSettings()
    settings.verbose = False
    settings.max_threads = 1
    objective = np.zeros(n)
    objective[0] = 1
    solution = cl.DefaultSolver(csc_matrix((n, n)), objective, matrix,
                                np.array(rhs, float), cones, settings).solve()
    if solution.status not in (cl.SolverStatus.Solved, cl.SolverStatus.AlmostSolved):
        raise ValueError(str(solution.status))
    if not np.isfinite(solution.obj_val):
        raise ValueError('non-finite objective')
    return max(0., solution.obj_val), str(solution.status)


def tracks():
    rng = Random(SEED)
    ri = rng.randint
    for family in FAMILIES:
        for trial in range(TRIALS):
            n = ri(2, 30)
            x, y = ri(-50000, 50000), ri(-50000, 50000)
            t = ri(0, 2000)
            fixes = []
            for i in range(n):
                dt = ri(2, 40)
                if family == 'irregular':
                    dt = rng.choice((1, 2, 3, 20, 60, 120, 600))
                t += dt
                r = ri(3, 40)
                x += ri(-dt, 2*dt)
                y += ri(-dt, dt)
                if family == 'rest':
                    x, y = 0, 0
                elif family == 'anchors' and i % 3 == 0:
                    r = 0
                elif family == 'drift':
                    x += dt*3
                    y -= dt
                elif family == 'alternating':
                    r = (2, 80)[i % 2]
                elif family == 'close_pass':
                    r = 30
                    x, y = (30 if i % 2 else -30), ri(-4, 4)
                jitter = 0 if family == 'close_pass' else r//2
                dx = 140 if family == 'excursion' and i == n//2 else 0
                fixes.append([t, x + dx + ri(-jitter, jitter), y + ri(-jitter, jitter), r])
            yield family, trial, fixes


def pairwise(fixes):
    return max(max(0, hypot(x-a, y-b) - r - c) / (t-s)
               for i, (t, x, y, r) in enumerate(fixes)
               for s, a, b, c in fixes[:i])


def cases():
    # Expected optima follow from distance, a shared point, or reflection symmetry.
    yield 'offset', [[0, 2, -2, 1], [2, 5, 2, 2]], 1000, 1.
    yield 'grid_limit', [[0, 0, 0, 1], [10, 5, 12, 2]], 1000, 1.
    yield 'tangent', [[0, -3, 0, 3], [1, 3, 0, 3], [2, 0, 0, 0]], 0, 0.
    yield 'all_pairs_fail', [[0, -3, 0, 0], [1, 0, 4, 2], [2, 3, 0, 0]], 3200, sqrt(13)
    yield 'far_anchor', [[0, 100000, -100000, 0], [1, -100000, 100000, 0]], 1000, sqrt(8)*100000
    yield 'one_day', [[0, 0, 0, 0], [86400, 43200, 0, 0]], 499, .5


def compare(job, result, ref):
    lo, hi = result['lower']/1e6, result['upper']/1e6
    cap = job['cap']/1000
    tol = .001 + .00001*ref
    status = 'pass' if hi <= cap else 'fail' if lo > cap else 'open'
    if not 0 <= lo <= hi or lo > ref + tol or hi < ref - tol:
        raise ValueError('interval disagrees with independent optimum')
    if (status == 'pass' and cap < ref - tol) or (status == 'fail' and cap > ref + tol):
        raise ValueError('wrong side of cap')
    return status, hi - lo, tol


def main():
    sys.path.insert(0, str(ROOT))
    from certify import check
    jobs, refs, labels = [], [], []
    solvers = Counter()
    for family, trial, fixes in tracks():
        ref, solver = conic(fixes)
        solvers[solver] += 1
        cap = max(0, round(ref*1000) + [-50, 0, 50, 1][trial % 4])
        jobs.append(dict(fixes=fixes, cap=cap))
        refs.append(ref)
        labels.append(family)
    standard = len(jobs)
    for name, fixes, cap, ref in cases():
        value, _ = conic(fixes)
        if abs(value - ref) > .001 + .00001*ref:
            raise ValueError(name)
        jobs.append(dict(fixes=fixes, cap=cap))
        labels.append(name)
        refs.append(ref)
    output = subprocess.run(['node', '--input-type=module', '-e', BATCH], cwd=ROOT,
                            input=json.dumps(jobs), text=True, check=True,
                            stdout=subprocess.PIPE, timeout=180)
    results = json.loads(output.stdout)
    tight, worst = 0, None
    loose, analytic, samples = [], [], []
    worst_open = None
    decisions, family_pass = Counter(), Counter()
    for i, (job, result, ref, label) in enumerate(zip(jobs, results, refs, labels, strict=True)):
        try:
            check(job, result)
            status, gap, tol = compare(job, result, ref)
        except Exception as exc:
            raise ValueError(json.dumps(dict(index=i, job=job, reference=ref,
                                             result=result))) from exc
        row = dict(index=i, family=label, reference=round(ref, 8),
                   lower=result['lower'], upper=result['upper'], cap=job['cap'],
                   decision=status)
        if i < standard:
            samples.append([round(ref * 1e6), result['lower'], result['upper'], job['cap']])
            if status == 'open' and (worst_open is None or gap > worst_open[0]):
                worst_open = (gap, dict(row, job=job))
            decisions[status] += 1
            if gap <= tol:
                tight += 1
                family_pass[label] += 1
            else:
                loose.append(row)
            if worst is None or gap/tol > worst[0]:
                worst = (gap/tol, dict(row, job=job))
        else:
            row['allPairs'] = round(pairwise(job['fixes']), 8)
            analytic.append(row)
    summary = dict(seed=SEED, jobs=standard, tight=tight, perFamily=TRIALS,
                   tightByFamily=family_pass, decisions=decisions, loose=loose,
                   worstNormalizedGap=worst[1], analytic=analytic,
                   worstOpen=worst_open[1] if worst_open else None,
                   sampleColumns=['reference_um_s', 'lower_um_s', 'upper_um_s', 'cap_mm_s'],
                   familyOrder=FAMILIES, samples=samples,
                   certificates=len(jobs), clarabel=cl.__version__, solverStatus=solvers)
    print(json.dumps(summary, sort_keys=True))
    if tight < ceil(.99*standard):
        raise SystemExit('tight interval rate below 99%')


if __name__ == '__main__':
    main()
