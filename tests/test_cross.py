"""Check the two independent sensor implementations on the same UI inputs."""

import json
import subprocess
from pathlib import Path

import numpy as np
import pytest

from engine.mi_lab import optics, samples

ROOT = Path(__file__).resolve().parents[1]
NODE = """
import { defaults } from './web/src/contract.js';
import * as optics from './web/src/labs/o_cnr.js';
import * as samples from './web/src/labs/r_reference.js';

const output = {};
for (const [module, simulate] of [[optics, optics.forward], [samples, samples.diePair]]) {
  const lab = module.register({});
  const sample = module.sensor(7);
  const n = 100000, mu = 3600;
  let sum = 0, ss = 0;
  for (let i = 0; i < n; i++) {
    const diff = sample(mu) - mu;
    sum += diff;
    ss += diff * diff;
  }
  const cases = lab.presets.map(([, patch]) => {
    const p = { ...defaults(lab), ...patch };
    const quiet = simulate(p, 7, { noise: false });
    const noisy = Array.from({ length: 20 }, (_, seed) => simulate(p, seed).m);
    return { quiet, noisy };
  });
  output[lab.id] = { mean: mu + sum / n, variance: ss / n - (sum / n) ** 2, cases };
}
console.log(JSON.stringify(output));
"""


@pytest.fixture(scope="module")
def browser():
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", NODE], cwd=ROOT, timeout=60
    ))


@pytest.mark.parametrize("lab,engine", [("o_cnr", optics), ("r_reference", samples)])
def test_noiseless_pixels_curves_and_metrics(browser, lab, engine):
    for case in browser[lab]["cases"]:
        actual = case["quiet"]
        expected = engine.simulate(actual["p"], 7, noise=False)
        assert actual.keys() == expected.keys()
        for key, values in expected.items():
            if key in ("dif", "cur"):
                np.testing.assert_allclose(actual[key], values, rtol=0, atol=1e-8)
            elif key == "m":
                assert actual[key] == pytest.approx(values, rel=0, abs=1e-8)
                for count in values.keys() & {"tp", "fp"}:
                    assert actual[key][count] == values[count]
            else:
                np.testing.assert_equal(actual[key], values)


def test_flat_field_before_adc(browser):
    n, mu = 100_000, 3600
    variance = mu + 6**2
    flat = optics.electrons(np.full(n, mu), np.random.default_rng(7))
    for values in [*browser.values(), {"mean": flat.mean(), "variance": flat.var()}]:
        assert abs(values["mean"] - mu) <= 5 * np.sqrt(variance / n)
        assert abs(values["variance"] - variance) <= 0.05 * variance


def test_mean_pod_over_twenty_seeds(browser):
    for case in browser["o_cnr"]["cases"]:
        p = case["quiet"]["p"]
        js = [m["pod"] for m in case["noisy"]]
        py = [optics.simulate(p, seed)["m"]["pod"] for seed in range(20)]
        assert abs(np.mean(js) - np.mean(py)) <= 0.05


def test_alignment_minimizes_median_false_calls_and_rms(browser):
    cases = browser["r_reference"]["cases"]
    js = [case["noisy"] for case in cases]
    py = [[samples.simulate(case["quiet"]["p"], seed)["m"] for seed in range(20)]
          for case in cases]
    for metrics in (js, py):
        for key in ("fp", "rms"):
            offset, corrected, changed = [np.median([m[key] for m in group]) for group in metrics]
            assert corrected < min(offset, changed)
