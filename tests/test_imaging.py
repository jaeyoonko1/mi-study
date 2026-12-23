from concurrent.futures import CancelledError

import numpy as np
import pytest

from engine.mi_lab import optics, samples

CNR = dict(mode="BF", wl=436, na=0.6, px=160, expo=6000, gain=1, size=200, k=5)
DIE = dict(dx=0.6, dy=0.2, cd=0, br=4, ns=3, th=24, ar=3)
ALIGNED = dict(DIE, dx=0, dy=0, br=0)


@pytest.mark.parametrize("bits", [8, 12])
def test_adc_rounds_half_up_and_saturates(bits):
    values = np.array([-10, 0.99, 1, 3, 1e5])
    np.testing.assert_array_equal(optics.adc(values, 0.5, bits), [0, 0, 1, 2, 2**bits - 1])


def test_noiseless_cnr_excludes_detectable_tails_and_shares_pod():
    p = dict(CNR, px=40, size=500)
    result = optics.simulate(p, 1, noise=False)
    assert result["m"]["fp"] == 0
    assert abs(result["dif"][30 * 96 + 53]) > p["k"]
    assert result["raw"][0] == 432
    assert [d for d, _ in result["cur"]] == list(range(30, 501, 10))
    assert result["m"]["pod"] == result["cur"][-1][1]
    for seed in [7, 99]:
        assert optics.simulate(p, seed, noise=False, read_noise_e=0) == result


def test_noiseless_pod_grid():
    p = dict(CNR, px=600, expo=1500)
    result = optics.simulate(p, 7, noise=False)
    assert [dict(result["cur"])[d] for d in (130, 150, 200)] == [44 / 400, 200 / 400, 388 / 400]
    for _, rate in result["cur"]:
        assert rate == round(rate * 100) / 100  # each quadrant has identical cell counts


def test_pod_interval_includes_zero_and_perfect_detection():
    image = optics.forward(mode="DF", wavelength_nm=266, na=0.7, pixel_nm=120,
                           exposure_e=6000, digital_gain=1, defect_nm=100, seed=7)
    for size, k, expected in [(100, 5, 1), (30, 50, 0)]:
        rate, (low, high) = optics.pod(image.config, size_nm=size, k=k)
        assert rate == expected
        assert 0 <= low <= rate <= high <= 1


@pytest.mark.parametrize("mu", [2.0, 100.0, 3600.0])
def test_flat_field_shot_and_read_noise(mu):
    raw_e = optics.electrons(np.full(100_000, mu), np.random.default_rng(7))
    variance = mu + 6**2
    assert abs(raw_e.mean() - mu) <= 5 * np.sqrt(variance / len(raw_e))
    assert raw_e.var() == pytest.approx(variance, rel=0.05)


def test_component_ties_connectivity_and_strict_threshold():
    diff = np.zeros((92, 132))
    diff[24, [33, 37]] = -25
    diff[24, 35] = 24
    diff[60, 82] = diff[61, 83] = 25
    diff[33, 117] = 25
    cls, tp, fp = samples.classify(diff, th=24, ar=1)
    assert (tp, fp) == (2, 2)
    assert cls[24, [33, 35, 37]].tolist() == [1, 0, 2]
    assert cls[33, 117] == 2
    assert samples.classify(diff, th=24, ar=2)[1:] == (1, 0)


@pytest.mark.parametrize("mode", ["BF", "DF"])
def test_exposure_increases_cnr_and_gain_only_changes_display(mode):
    p = dict(CNR, mode=mode)
    last = 0
    for exposure in [200, 1500, 6000, 12000]:
        result = optics.simulate(dict(p, expo=exposure), 7)
        assert result["m"]["cnr"] > last
        last = result["m"]["cnr"]
    base = optics.simulate(p, 7)
    for gain in [4, 8]:
        updated = dict(p, gain=gain)
        assert optics.simulate(updated, 7) == dict(base, p=updated)


def test_noiseless_aligned_dies_have_zero_residual_outside_defects():
    p = dict(ALIGNED, ns=0)
    result = samples.simulate(p, 1)
    assert result["m"]["fp"] == 0 and result["m"]["tp"] == 3
    y, x = np.indices((92, 132))
    outside = np.ones(x.shape, dtype=bool)
    for cx, cy, s in [(35, 24, 2.2), (82, 60, 1.7), (112, 33, 1.4)]:
        outside &= np.hypot(x - cx, y - cy) > 4 * s + np.sqrt(2) * 1.875
    assert not np.any(np.reshape(result["D"], x.shape)[outside])
    for seed in [1, 7, 99]:
        assert samples.simulate(p, seed) == result
        assert samples.simulate(ALIGNED, seed, noise=False) == dict(result, p=ALIGNED)


def test_seed_7_presets_match_cnr_and_goals():
    patches = [{}, {}, dict(mode="DF", wl=266, na=0.7, px=120, size=100), dict(expo=1500, gain=4)]
    rates = []
    for i, patch in enumerate(patches):
        p = dict(CNR, **patch)
        r = optics.simulate(p, 7)
        assert r["m"]["cnr"] == pytest.approx([4.80, 4.80, 11.33, 2.36][i], abs=0.015)
        assert r["m"]["pod"] == dict(r["cur"])[p["size"]]
        assert (p["size"] <= 100 and r["m"]["pod"] >= 0.9) == (i == 2)
        assert all(rate == round(rate * 400) / 400 for _, rate in r["cur"])
        assert all(isinstance(v, int) and 0 <= v <= 4095 for v in r["raw"])
        rates.append(r["m"]["pod"])
    assert rates[3] < rates[0] < 0.5


def test_seed_7_die_presets():
    cases = [DIE, DIE, dict(ALIGNED, dx=0.05), dict(ALIGNED, cd=1)]
    rms = []
    for i, p in enumerate(cases):
        r = samples.simulate(p, 7)
        assert (r["m"]["fp"] > 3) == (i != 2)
        if i == 2:
            assert r["m"]["tp"] == 3
        np.testing.assert_array_equal(r["D"], np.subtract(r["A"], r["Bb"]))
        rms.append(r["m"]["rms"])
    assert rms[2] < min(rms[0], rms[3])


@pytest.mark.parametrize("module,params", [(optics, CNR), (samples, DIE)])
def test_server_progress_and_cancel(module, params):
    steps = []
    assert module.run(params, 7, steps.append, lambda: False) == module.simulate(params, 7)
    assert len(steps) > 3 and steps == sorted(steps) and 0 <= steps[0] < steps[-1] <= 1
    steps.clear()
    with pytest.raises(CancelledError):
        module.run(params, 7, steps.append, lambda: len(steps) >= 2)
    assert steps[-1] < 1
