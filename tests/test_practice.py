"""Run the exact practice files shown in the offline page."""

import importlib.util
import subprocess
import sys
from pathlib import Path

import pytest

PRACTICE = Path(__file__).resolve().parents[1] / "web/src/practice"


@pytest.mark.parametrize("path", sorted(PRACTICE.glob("*.py")), ids=lambda path: path.stem)
def test_practice(path: Path) -> None:
    code = path.read_text(encoding="utf-8")
    compile(code, str(path), "exec")
    torch = code.startswith("# requires: torch\n")
    if torch and importlib.util.find_spec("torch") is None:
        pytest.skip("PyTorch 미설치")
    result = subprocess.run(
        [sys.executable, "-X", "utf8", str(path)], timeout=30,
        capture_output=True, encoding="utf-8", check=True,
    )
    expected = path.with_suffix(".txt")
    if not torch or expected.exists():
        assert result.stdout == expected.read_text(encoding="utf-8")
