"""Run pytest with generated Python caches collected under .artifacts/."""

import os
from pathlib import Path
import sys


def main() -> int:
    service_dir = Path(__file__).resolve().parents[1]
    os.chdir(service_dir)
    sys.path.insert(0, str(service_dir))
    # Set before importing pytest so its imports and rewritten tests use this cache.
    sys.pycache_prefix = str(service_dir / ".artifacts" / "python-cache")

    import pytest

    return pytest.main(sys.argv[1:])


if __name__ == "__main__":
    raise SystemExit(main())
