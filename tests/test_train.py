import json
import subprocess
from concurrent.futures import CancelledError
from pathlib import Path

import numpy as np
import pytest

from engine.mi_lab import data, train

ROOT = Path(__file__).resolve().parents[1]


@pytest.fixture(scope="module")
def cases():
    script = """
    import {register} from './web/src/labs/l_basics.js';
    import {defaults, progress} from './web/src/contract.js';
    const lab = register({progress});
    const out = [];
    for (const patch of [{}, ...lab.presets.map(x => x[1])]) {
      const p = {...defaults(lab), ...patch};
      out.push([await lab.run(p, 7, new AbortController().signal), lab.code(p)]);
    }
    console.log(JSON.stringify(out));
    """
    return json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", script], cwd=ROOT
    ))


def test_synthetic_split_and_initialization(cases):
    training, valid = data.nuisance_candidates(n_train=300, split="wafer")
    small, same_valid = data.nuisance_candidates(n_train=40, split="wafer")
    assert training.shape == (300, 3)
    np.testing.assert_array_equal(training[:40], small)
    np.testing.assert_array_equal(same_valid, valid)
    ref = cases[0][0]
    np.testing.assert_allclose(valid, ref["va"], atol=1e-14, rtol=0)
    w, _ = train.initial_weights(12, 7)
    for samples, curve in [(training, "lt"), (valid, "lv")]:
        loss, _ = train.loss_gradient(w, samples, 0)
        assert loss == pytest.approx(ref[curve][0][1], abs=1e-13)
    with pytest.raises(ValueError):
        data.nuisance_candidates(n_train=40, split="random")


def test_gradient_including_hidden_and_output_biases():
    samples = np.array([[0.2, -0.7, 1], [0.8, 0.1, 0], [-0.35, 0.5, 1]])
    w = (np.arange(13) - 5) / 10
    wd, h = 0.025, 1e-5
    _, grad = train.loss_gradient(w, samples, wd)
    numeric = []
    for delta in np.eye(len(w)) * h:
        plus, _ = train.loss_gradient(w + delta, samples, wd)
        minus, _ = train.loss_gradient(w - delta, samples, wd)
        numeric.append((plus - minus) / (2 * h))
    np.testing.assert_allclose(grad, numeric, atol=1e-6, rtol=0)


def test_sgd_shuffle_and_partial_batch_match_browser(cases):
    ref = cases[2][0]
    p = ref["p"]
    tr, va = data.nuisance_candidates(p["n"])
    w, random = train.initial_weights(p["hid"], 7)
    order = list(range(len(tr)))
    for epoch in range(1, p["ep"] + 1):
        for batch in train.batches(tr, order, random, 2 ** p["bs"]):
            _, gradient = train.loss_gradient(w, batch, p["wd"])
            w -= 10 ** p["lr"] * gradient
        loss, _ = train.loss_gradient(w, va, 0)
        assert loss == pytest.approx(ref["lv"][epoch][1], abs=1e-12)


def test_generated_python_syntax_and_cancel_before_import(cases):
    for ref, code in cases:
        compile(code, "l_basics", "exec")
        with pytest.raises(CancelledError):
            train.run(ref["p"], 7, lambda _: None, lambda: True)
    card = json.loads((ROOT / "models/cards/l_basics.json").read_text(encoding="utf-8"))
    assert card["weights"] is None
    assert card["split"]["validation"] == {"seed": 202, "count": 400}


@pytest.mark.parametrize("index", range(5))
def test_torch_training(cases, index):
    torch = pytest.importorskip("torch")
    ref, _ = cases[index]
    assert train.device() == ("cuda" if torch.cuda.is_available() else "cpu")
    progress = []
    result = train.run(ref["p"], 7, progress.append, lambda: False)
    assert result["p"] == ref["p"]
    assert result["G"] == 72 and len(result["map"]) == 72**2
    assert len(result["lv"]) == len(result["lt"]) == ref["p"]["ep"] + 1
    assert progress == [e / ref["p"]["ep"] for e in range(1, ref["p"]["ep"] + 1)]
    m = result["m"]
    assert (m["vl"] <= 0.30 and m["cap"] >= 0.90) == (index in (2, 4))
    if index != 3:  # 큰 학습률에서 작은 반올림 차이가 매 배치 증폭된다.
        np.testing.assert_allclose(result["lv"], ref["lv"], atol=1e-8, rtol=0)
