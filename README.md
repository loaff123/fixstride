# FixStride

[Open FixStride](https://loaff123.github.io/fixstride/) · [简体中文](#简体中文)

Every pair of fixes in the example can be joined at 3.2 m/s. One path through all eight needs at least 3.605548 m/s. The two approaches to a bend require different positions inside the same uncertainty circle.

Use FixStride to check a speed threshold before discarding wildlife telemetry fixes. Supply a hard radius around each observation and exact times. The tool bounds the minimum possible peak speed, draws a path that attains the upper bound, and exports enough information to check both bounds independently.

### Try the bend

Run offline with Node 24. No package install required.

```sh
node cli.mjs demo
```

```text
Centres 5 · all pairs 3 · cap 3.2 m/s
Joint 3.605548 to 3.605552 m/s fail
Omit #4 pass
```

For the interactive view, run `python3 -m http.server 8000 --bind 127.0.0.1` here and open [localhost](http://127.0.0.1:8000/). Select fix 4, omit it temporarily, then select fix 5 and omit that one instead. Each change restores feasibility. Selecting a fix brings back the full track. Try raising the full track's cap to 3.7 m/s. Keep the original observations for review.

### Input and output

Paste 2–200 rows in the editor, comma or tab separated, without a header. Each row gives elapsed seconds, east, north and radius. Use a local metric plane. Times strictly increase within 0–86400. Coordinates range from −100000 to 100000 m, radii from 0 to 10000 m. Use integers. A zero radius pins the position. The editor takes m/s with up to three decimal places.

For the CLI use UTF-8 JSON up to 1 MiB with unique keys and plain integers, excluding negative zero and exponents. The cap is in **mm/s** from 0 to 1000000000. This is [the boundary case](examples/edge.json).

```json
{"cap":1000,"fixes":[[0,0,0,1],[10,5,12,2]]}
```

```sh
node cli.mjs plan examples/bend.json > proof.json
python3 -I -B certify.py examples/bend.json proof.json
node cli.mjs csv examples/bend.json > path.csv
node cli.mjs scan examples/bend.json
node cli.mjs plan examples/edge.json
```

- **pass** means the upper bound is at or below the cap. **fail** means the lower bound exceeds it. **open** means the interval leaves the decision unresolved. The boundary example returns open even though the exact optimum equals the cap.
- JSON includes the active input, integer bounds in µm/s, a candidate path in nm and integer weights for the lower bound. Verify against a separately retained input. CSV lists the same path with approximate incoming speeds and the active cap and decision. It lacks the lower-bound proof.
- Scan returns one array per omission with the one-based row, lower, upper and status. Two fixes yield an empty list. Use `node cli.mjs plan examples/bend.json 4` for the reduced proof and verify against an input with row 4 removed.

A radius is a scenario assumption. A confidence radius can be exceeded. Results apply to straight-line travel between timestamps with free turns, no obstacles and no acceleration limit. They cannot identify a faulty fix or establish actual movement. Never paste latitude and longitude directly. Calculations run locally. Exports contain positions and times, so protect sensitive tracks.

### Reproduce the checks

See [methods, comparison and counterexamples](REPORT.md) and [recorded results](evidence/). The runtime versions are in [runtime.lock](runtime.lock). The last group needs Python 3.12, npm, Chromium on PATH and access to the pinned test packages. Use fresh output paths.

```sh
node --test test.mjs
node benchmark.mjs > ../benchmark.json
python3 -I -B certify.py --test
python3 -I -B release.py ../source.zip
python3 -I -B release.py --site ../site.zip

python3 -m venv ../env
../env/bin/python -m pip install -r requirements.txt
OPENBLAS_NUM_THREADS=1 ../env/bin/python -I -B reference.py > ../reference.json
npm ci --prefix qa --ignore-scripts
../env/bin/python -I -B browser.py ../shots
../env/bin/python -I -B a11y.py
```

[MIT](LICENSE). The app runs without third-party scripts or map tiles. All example tracks are synthetic.

## 简体中文

示例中的任意两个定位点都能以 3.2 米/秒以内的速度连接。要用同一条路径经过全部八个定位范围，峰值速度至少需要 3.605548 米/秒。逐对计算时，转弯前后可能各自选中了同一圆内的不同位置。

在筛除动物追踪记录之前，可以用 FixStride 检查限速假设。用 Node 24 执行 `node cli.mjs demo` 即可离线运行。执行 `python3 -m http.server 8000 --bind 127.0.0.1` 后打开 [本机页面](http://127.0.0.1:8000/)，切换到中文。先省略第 4 点，再选第 5 点并省略。两种修改都能恢复可行性，无法据此锁定错误点。选点会恢复全轨迹。也可以把限速改成 3.7 米/秒再观察。

编辑器接受 2 至 200 行无表头数据，以逗号或制表符分隔。每行依次为秒数、向东米数、向北米数和半径米数，全部使用整数。时间在 0 至 86400 内严格递增，坐标绝对值最多 100000，半径为 0 至 10000，零表示固定位置。请先转换到平面坐标。网页限速单位为米/秒，最多三位小数。命令行读取 [JSON 样例](examples/bend.json)，限速单位为毫米/秒。

上界不超过限速为可行，下界超过限速为不可行，其余情况保留为未决。JSON 包含当前输入、以微米/秒计的上下界、以纳米计的候选路径及下界权重。请保留独立输入，用上文的 certify.py 命令复核。CSV 用于逐段检查，不能单独验证下界。scan 会依次尝试省略每个点。上文列出完整的测试和重建命令，详见[技术报告](REPORT.md)。

半径按硬约束处理，时间视为准确。置信圆可能被超出。模型允许瞬间转向，忽略地形、障碍和加速度。所有样例均为合成数据。网页在浏览器内计算，导出文件含位置与时间，请妥善保管。采用 [MIT 许可](LICENSE)。
