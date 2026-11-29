# Evaluation

**Status: not implemented.** This directory is reserved for Phase 7.

No numbers are reported here. When Phase 7 lands, `eval/run.py` will reproduce:

1. BKT recovery error on simulated learners across parameter regimes.
2. Graph edge precision on a hand-labeled sample from 2–3 syllabi.
3. Question-quality review export, accept rate, reasons, validator rejection rate.
4. Manim render success, attempts, time, fallback rate.
5. Grounding rate for tutor answers with valid citations.
6. Latency and cost per operation.

`eval/REPORT.md` will include negative results and operations that could not be
run. `make eval` currently exits with a clear "not implemented" message rather
than printing placeholders.
