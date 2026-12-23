"""Compare the o_storage luminance table with the one a real JPEG encoder writes."""
import re
from pathlib import Path

import pytest

np = pytest.importorskip("numpy")
cv2 = pytest.importorskip("cv2")


def test_luminance_table_matches_encoder():
    source = (Path(__file__).resolve().parents[1] / "web/src/labs/o_storage.js").read_text(encoding="utf-8")
    table = [int(n) for n in re.findall(r"\d+", re.search(r"luma = \[(.*?)\]", source, re.S)[1])]
    # Quality 50 leaves the base table unscaled. DQT stores it in zigzag order.
    data = cv2.imencode(".jpg", np.zeros((8, 8), np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 50])[1].tobytes()
    start = data.index(b"\xff\xdb") + 5
    order = sorted(range(64), key=lambda i: (i//8 + i % 8, i if (i//8 + i % 8) % 2 else -i))
    assert [table[i] for i in order] == list(data[start:start+64])
