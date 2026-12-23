"""Run unmodified code-tab text in fresh interpreters from the documented directory."""

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
NODE = """
import { defaults } from './web/src/contract.js';
const cases = [];
for (const id of ['o_cnr', 'r_reference', 'l_basics']) {
  const { register } = await import('./web/src/labs/' + id + '.js');
  const lab = register({});
  for (const [label, patch] of [['기본값', {}], ...lab.presets]) {
    const p = { ...defaults(lab), ...patch };
    cases.push({ id, label, p, code: lab.code(p) });
  }
}
console.log(JSON.stringify(cases));
"""

# Keep assertions outside the generated source so even its imports must work unassisted.
CHECK = """
import json, sys
scope = {}
exec(compile(sys.stdin.read(), '<code-tab>', 'exec'), scope)
import numpy as np
from mi_lab import optics, samples, train

lab, p = sys.argv[1], json.loads(sys.argv[2])
if lab == 'o_cnr':
    expected = optics.simulate(p, 7)
    image = scope['img']
    assert image.config.digital_gain == p['gain']
    np.testing.assert_array_equal(image.raw, np.reshape(expected['raw'], (60, 96)))
    mask = np.abs(np.reshape(expected['dif'], (60, 96))) > p['k']
    np.testing.assert_array_equal(scope['detected'], mask)
    rate, ci = scope['rate'], scope['ci']
    assert ci[0] <= rate == expected['m']['pod'] <= ci[1]
    assert (p['size'] <= 100 and rate >= 0.9) == (p['mode'] == 'DF')
elif lab == 'r_reference':
    expected = samples.simulate(p, 7)
    for name, key in [('test','A'), ('ref','Bb'), ('diff','D'), ('cls','cls')]:
        np.testing.assert_array_equal(scope[name], np.reshape(expected[key], (92, 132)))
    tp, fp = scope['tp'], scope['fp']
    assert (tp, fp) == (expected['m']['tp'], expected['m']['fp'])
    assert len(scope['defects']) == tp + fp
    assert (tp == 3 and fp <= 3) == (p['dx'] == 0.05)
else:
    assert scope['device'] == train.device() == scope['valid'].device.type
    assert tuple(scope['valid'].shape) == (400, 3)
    assert tuple(scope['train'].shape) == (p['n'], 3)
    expected = train.run(p, 7, lambda _: None, lambda: False)
    np.testing.assert_array_equal(scope['valid'].cpu().numpy(), expected['va'])
    cap = scope['tp'] / scope['actual'].sum().item()
    assert cap == expected['m']['cap']
    assert (expected['m']['vl'] <= 0.30 and cap >= 0.90) == (sys.argv[3] in ('2', '4'))
"""


@pytest.fixture(scope="module")
def snippets():
    cases = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", NODE], cwd=ROOT, timeout=15
    ))
    grouped = {lab: [case for case in cases if case["id"] == lab]
               for lab in ("o_cnr", "r_reference", "l_basics")}
    assert list(map(len, grouped.values())) == [4, 4, 5]
    return grouped


@pytest.mark.parametrize("lab,index", [(lab, i) for lab, count in
                         (("o_cnr", 4), ("r_reference", 4), ("l_basics", 5)) for i in range(count)])
def test_code_tab(snippets, lab, index):
    case = snippets[lab][index]
    compile(case["code"], "<code-tab>", "exec")
    if lab == "l_basics" and importlib.util.find_spec("torch") is None:
        pytest.skip("PyTorch 미설치")
    run = subprocess.run(
        [sys.executable, "-X", "utf8", "-c", CHECK, lab, json.dumps(case["p"]), str(index)],
        input=case["code"], cwd=ROOT / "engine", capture_output=True, encoding="utf-8", timeout=180
    )
    assert run.returncode == 0, (case["label"], run.stderr)
    for word in {"o_cnr": ("POD", "95% CI"), "r_reference": ("TP", "FP", "RMS"),
                 "l_basics": ("합성 데이터 기준", "Capture", "검출 중 과검 비율")}[lab]:
        assert word in run.stdout
