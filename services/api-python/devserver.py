"""Local dev launcher: binds the Python backend to a dedicated port and database."""

from __future__ import annotations

import os
import sys

if __name__ == "__main__":
    os.environ["PY_API_PORT"] = sys.argv[1] if len(sys.argv) > 1 else os.environ.get("PY_API_PORT", "8791")
    from app.main import main

    main()
