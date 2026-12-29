"""Verify a FixStride speed interval with integer arithmetic and no optimiser.

Compare the report against a separately trusted job. The supplied path proves
an upper bound. The edge weights prove a lower bound for every possible path.
A valid interval need not be narrow and does not authenticate the observations.
"""
import argparse
from copy import deepcopy
import json
from math import isqrt
from pathlib import Path


def require(condition, message):
    if not condition:
        raise ValueError(message)


def integer(x, lo, hi):
    return type(x) is int and lo <= x <= hi


def fields(data, keys):
    require(type(data) is dict and data.keys() == set(keys.split()), 'wrong fields')


def validate(job):
    fields(job, 'fixes cap')
    fixes = job['fixes']
    require(type(fixes) is list and 2 <= len(fixes) <= 200, 'number of fixes')
    require(integer(job['cap'], 0, 10**9), 'speed cap')
    last = -1
    for i, row in enumerate(fixes):
        require(type(row) is list and len(row) == 4, f'fix {i}')
        t, x, y, radius = row
        require(integer(t, last + 1, 86400), f'time at fix {i}')
        require(integer(x, -100000, 100000) and integer(y, -100000, 100000),
                f'coordinates at fix {i}')
        require(integer(radius, 0, 10000), f'radius at fix {i}')
        last = t
    return fixes


def vectors(items, size, limit, name):
    require(type(items) is list and len(items) == size, name)
    for i, pair in enumerate(items):
        require(type(pair) is list and len(pair) == 2 and
                all(integer(x, -limit, limit) for x in pair), f'{name} {i}')


def ceil_norm(x, y):
    squared = x*x + y*y
    return 1 + isqrt(squared - 1) if squared else 0


def check(job, result):
    """Raise ValueError for invalid input or proof. Return the verified status."""
    fixes = validate(job)
    n = len(fixes)
    fields(result, 'lower upper points weights status')
    points, weights = result['points'], result['weights']
    vectors(points, n, 110000 * 10**9, 'point')
    vectors(weights, n - 1, 10**12, 'weight')
    lo, hi = result['lower'], result['upper']
    require(type(lo) is int and type(hi) is int and 0 <= lo <= hi, 'bounds')

    # Exact containment. One micro-metre per second is 1000 nm/s. Test the
    # claimed integer ceiling and check that one less would actually fail.
    tight = hi == 0
    for i, (t, x, y, radius) in enumerate(fixes):
        px, py = points[i]
        require((px - x*10**9)**2 + (py - y*10**9)**2 <= (radius*10**9)**2,
                f'point outside disc {i}')
        if i:
            ax, ay = points[i-1]
            squared = (px - ax)**2 + (py - ay)**2
            step = 1000 * (t - fixes[i-1][0])
            require(squared <= (hi * step)**2, f'upper bound too low at leg {i}')
            tight |= squared > ((hi - 1) * step)**2
    require(tight, 'upper bound too high')

    # Regroup the weighted leg displacements by fix. Each point in its
    # disc can reduce the projection by at most radius times gradient norm.
    # Rounding the penalty and time-weighted norms upwards is conservative.
    padded = [[0, 0], *weights, [0, 0]]
    projection = 0
    for i, (_, x, y, radius) in enumerate(fixes):
        dx = padded[i][0] - padded[i+1][0]
        dy = padded[i][1] - padded[i+1][1]
        projection += dx*x + dy*y - radius*ceil_norm(dx, dy)
    scale = sum((fixes[i+1][0] - fixes[i][0]) * ceil_norm(wx, wy)
                for i, (wx, wy) in enumerate(weights))
    lower = max(0, projection * 10**6 // scale) if scale else 0
    require(lo == lower, 'lower bound')
    cap = job['cap'] * 1000
    status = 'pass' if hi <= cap else 'fail' if lo > cap else 'open'
    require(result['status'] == status, 'status')
    return status


def unique(items):
    data = dict(items)
    require(len(data) == len(items), 'duplicate key')
    return data


def reject(_):
    raise ValueError('expected integer JSON numbers')


def read(path):
    with Path(path).open('rb') as f:
        raw = f.read(1048577)
    require(len(raw) <= 1048576, 'file exceeds 1 MiB')
    return json.loads(raw.decode('utf-8'), object_pairs_hook=unique,
                      parse_float=reject, parse_constant=reject)


def verify(job, report):
    fields(report, 'job result')
    validate(report['job'])
    validate(job)
    require(job == report['job'], 'job mismatch')
    return check(job, report['result'])


def selftest():
    report = read(Path(__file__).parent / 'evidence' / 'plan.json')
    job = report['job']
    verify(job, report)
    rejected = []
    for name in ('lower', 'upper', 'status', 'point', 'weight', 'time', 'job', 'type'):
        copy = deepcopy(report)
        r = copy['result']
        if name in ('lower', 'upper'):
            r[name] += 1
        elif name == 'status':
            r['status'] = 'pass' if r['status'] != 'pass' else 'fail'
        elif name == 'point':
            _, x, y, radius = job['fixes'][0]
            r['points'][0] = [(x + radius)*10**9 + 1, y*10**9]
        elif name == 'weight':
            r['weights'][0][0] = 10**12 + 1
        elif name == 'time':
            copy['job']['fixes'][1][0] = job['fixes'][0][0]
        elif name == 'job':
            copy['job']['cap'] ^= 1
        else:
            r['lower'] = False
        try:
            verify(job, copy)
        except ValueError:
            rejected.append(name)
        else:
            raise RuntimeError('accepted corrupted ' + name)
    print('Rejected changes to', ', '.join(rejected))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--test', action='store_true')
    parser.add_argument('files', nargs='*')
    args = parser.parse_args()
    try:
        if args.test and not args.files:
            selftest()
        elif len(args.files) == 2 and not args.test:
            print('Verified', verify(*map(read, args.files)))
        else:
            parser.error('supply job.json report.json or --test')
    except (ValueError, OSError, RecursionError) as exc:
        parser.exit(1, 'Cannot verify: ' + str(exc) + '\n')
