# When every pair fits but the track fails

At seconds 24 and 44 in [the bend](examples/bend.json), two fixed positions sit at (−30, 0) and (30, 0) metres. Halfway in time the path must touch the closed disc of radius 20 centred at (0, 40). Any point there has height at least 20. At least one leg spans 30 or more horizontally. The peak speed is therefore at least √13 m/s. Visiting (0, 20) and using the centres elsewhere attains it. Even checking all pairs separately gives only 3 m/s. The [computed interval](evidence/plan.json) is 3.605548–3.605552 m/s.

The [Movebank filter documentation](https://www.movebank.org/cms/movebank-content/general-data-filters) describes speed checks on consecutive fixes with an optional buffer. [Douglas et al. (2012)](https://doi.org/10.1111/j.2041-210X.2012.00245.x) examine location errors in wildlife tracking. These motivate a separate question. Can one trajectory meet a specified speed cap and every assumed error bound? The tests below compare mathematical checks implemented here. They do not measure another product or establish how often this problem occurs in field data.

## Method and verification

Choose a position pᵢ in each disc (cᵢ,rᵢ) to minimise the maximum of ‖pᵢ₊₁−pᵢ‖/Δtᵢ. Straight segments suffice by the triangle inequality. A centre path is an upper bound. The maximum positive excess of centre distance over the two radii divided by elapsed time gives a lower bound across pairs. Restricting this calculation to neighbours is cheaper but weaker. The displayed floating-point diagnostics never decide the outcome.

In core.mjs the search minimises a growing price times speed v plus negative logs of each positive squared slack, r²−‖p−c‖² and v²−‖Δp/Δt‖². Fixed observations stay pinned. A banded spatial Cholesky factor and scalar Schur complement handle the shared speed variable in linear time and storage per direction. There are at most 23 price stages of 42 Newton steps with backtracking. All pairs and the fallback search for a common stationary point take quadratic time. A full omission scan repeats the solve once per fix.

Search quality affects interval width. Two independently checkable witnesses control the verdict.

1. Round candidate points inward to integer nanometres and check squared containment. For each leg round the length divided by (1000 × seconds) upward to whole µm/s. The maximum gives a safe upper bound. A failing track still has a path for that upper bound, which can exceed the cap.
2. Take integer vectors wᵢ for the legs, with zero vectors outside the track. Put aᵢ = wᵢ₋₁ − wᵢ and let L(x) be the ceiling of Euclidean length. Compute N = Σ(aᵢ·cᵢ − rᵢL(aᵢ)) in metre units and D = Σ Δtᵢ L(wᵢ). For any feasible path of peak speed v, N ≤ Σ aᵢ·pᵢ = Σ wᵢ·Δpᵢ ≤ vD. Thus max(0, floor(10⁶ N/D)) is a safe lower bound in µm/s. Use zero when D is zero. The search tries pair directions and scaled barrier gradients, keeping the strongest bound.

The integer checks use BigInt with corrected square roots in JavaScript and math.isqrt in [certify.py](certify.py). The verifier binds the report to a separate input. It rejects eight mutations including an anchor moved by one nanometre in [damaged.json](evidence/damaged.json). The independent numerical reference in reference.py builds a sparse second-order cone problem for Clarabel 0.11.1. Its output is approximate.

## Measured results

[Paired run](evidence/benchmark.json) on an AMD EPYC 9V74, Node 24.22.3, seed 701239. Each method saw the same 600 synthetic tracks with 3–30 fixes, 15 warmups, one timed invocation per track in alternating order, one JS thread and no retries. The joint run includes its diagnostics. Each row records centre, adjacent, all pairs and cap in m/s, integer bounds in µm/s and status. The file retains the first centre alarm on a feasible track and the missed pairwise case.

| Check | Findings |
| --- | --- |
| Centres | 552 exceed the cap, including 182 feasible under the discs |
| Adjacent discs | 361 exclusions, 9 missed |
| All pairs | 369 exclusions, 1 missed |
| Joint | 370 impossible, 230 feasible, 0 unresolved |

The three diagnostics together took 3.839 ms total. The joint solver took 695.942 ms. Pairwise screening is much faster and sufficient for many exclusions. At 200 fixes the random, overlapping and mixed-anchor runs took 9.693, 7.923 and 11.839 ms. Peak process RSS was 58,252 KiB. Gates were 5 s per stress solve and 384 MiB for the process. These are single runs, with no worst-case latency claim.

[Independent checks](evidence/reference.json) used seed 128471, 64 tracks in each of eight families, 2–30 fixes. Caps were deliberately placed near the rounded reference speed with offsets of −50, 0, 50 or 1 mm/s and a floor at zero. Any interval disagreement or decision on the wrong side beyond 0.001 m/s + 0.00001 × reference speed fails the test. At least 99% of intervals must also be that narrow. All 512 met both conditions, with 345 passes and 167 exclusions. Six additional analytic cases brought independent integer checks to 518.

The stationary fallback checks a shared point directly since a numerical path can keep moving slightly. A radial candidate also resolves some two-disc ties. [One remaining tie](examples/edge.json) spans 13 m between centres in 10 s with radii 1 and 2 m. Exact radial endpoints need fractions with denominator 13. The nanometre grid leaves 0.999999–1.000001 m/s unresolved at a cap of 1. More irregular instances can also leave gaps. Omission is only a sensitivity test. Omitting either fix 4 or 5 from the bend restores feasibility.

## Product checks and scope

[Chromium tests](evidence/browser.txt) cover four viewports on a project subpath, keyboard and touch interaction, English and Chinese, invalid edits, changed caps, omission, downloads, reload and the 200-row limit. [Twelve axe scans](evidence/axe.txt) reported no violations. Supplemental computed contrast checks on incomplete nodes reached a minimum of 6.57. Physical devices, screen readers, field tracks, geographic projection errors and realistic animal dynamics were not tested.

The app and synthetic fixtures are MIT licensed. No external data or map assets are shipped. Test dependencies are separate. Clarabel and Playwright use Apache-2.0, NumPy, SciPy and pycparser use BSD licences, cffi and pyee use MIT, greenlet uses MIT and PSF terms, typing_extensions uses PSF terms and axe-core uses MPL-2.0. The static archive includes only the app, sample, licence and Pages marker.
