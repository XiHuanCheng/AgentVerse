"""Local P7 comparison. Only worker lifetime differs between the two runs."""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import math
import os
import platform
import secrets
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from PIL import __version__ as pillow_version

from poster import PRODUCTS


def distribution(values: list[float]) -> dict:
    ordered = sorted(values)
    return {f"p{p}": round(ordered[math.ceil(len(ordered) * p / 100) - 1], 2)
            for p in (50, 95)} if ordered else {}


def benchmark(drafts: list[dict], once: bool) -> tuple[dict, list[str]]:
    token = secrets.token_hex(24)
    outputs: list[str] = []
    queue_ms: list[float] = []
    first_ms: list[float] = []

    class Scheduler(BaseHTTPRequestHandler):
        def log_message(self, *args):
            pass

        def do_POST(self):
            if self.headers.get("Authorization") != f"Bearer {token}":
                return self.send_error(401)
            first = self.rfile.read(1)
            elapsed = (time.monotonic() - start) * 1000
            body = json.loads(first + self.rfile.read(int(self.headers["Content-Length"]) - 1))
            index = len(outputs)
            action = self.path.rsplit("/", 1)[-1]
            reply = {"ok": True}
            if action == "claim":
                if len(queue_ms) != index:
                    return self.send_error(409)
                queue_ms.append(elapsed)
                reply = {"job": {"jobId": str(index), "attempt": 1, "leaseMs": 30000,
                                  "leaseToken": token, "draft": drafts[index]}}
            elif body["leaseToken"] != token or body["jobId"] != str(index):
                return self.send_error(409)
            elif action == "complete":
                first_ms.append(elapsed)
                image = base64.b64decode(body["imageBase64"], validate=True)
                outputs.append(hashlib.sha256(image).hexdigest())
            elif action == "fail":
                outputs.append("failed")
            elif action != "heartbeat":
                return self.send_error(404)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(json.dumps(reply).encode())

    with HTTPServer(("127.0.0.1", 0), Scheduler) as server:
        server.timeout = 0.25
        env = {
            **os.environ, "AV_API_URL": f"http://127.0.0.1:{server.server_port}",
            "AV_WORKER_ONCE": "1" if once else "0", "AV_WORKER_TOKEN": token,
            "AV_WORKER_FAULT": "", "AV_WORKER_RENDER_DELAY_MS": "0",
        }
        start = time.monotonic()
        while len(outputs) < len(drafts):
            target = len(outputs) + 1 if once else len(drafts)
            with subprocess.Popen([sys.executable, str(Path(__file__).with_name("worker.py"))],
                                  env=env, stdout=subprocess.DEVNULL) as process:
                try:
                    while len(outputs) < target:
                        server.handle_request()
                        if len(outputs) < target and (process.poll() is not None or time.monotonic() - start > 30 * target):
                            raise RuntimeError("Worker stopped or timed out before the batch completed")
                    if once and process.wait(timeout=10) != 0:
                        raise RuntimeError("Worker failed")
                finally:
                    if process.poll() is None:
                        process.terminate()
        elapsed_ms = round((time.monotonic() - start) * 1000, 2)
    return {
        "queueMs": distribution(queue_ms), "resultFirstByteMs": distribution(first_ms),
        "failed": outputs.count("failed"), "failureRate": round(outputs.count("failed") / len(outputs), 4),
        "batchMs": elapsed_ms,
    }, outputs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--jobs", type=int, default=12)
    parser.add_argument("--fail-at", type=int, help="1-based index of one intentionally invalid item")
    args = parser.parse_args()
    if args.jobs < 1 or (args.fail_at is not None and not 1 <= args.fail_at <= args.jobs):
        parser.error("choose a positive job count and a failure index inside the batch")
    ids = list(PRODUCTS)
    drafts = [{"productId": "invalid" if i + 1 == args.fail_at else ids[i % len(ids)],
               "language": "en", "style": "natural", "channel": "Amazon", "sellingPoint": "Home collection"}
              for i in range(args.jobs)]
    baseline, cold = benchmark(drafts, once=True)
    resident, hot = benchmark(drafts, once=False)
    print(json.dumps({"python": platform.python_version(), "pillow": pillow_version, "jobs": args.jobs,
                      "failAt": args.fail_at, "perJobProcess": baseline, "resident": resident,
                      "sameOutput": cold == hot}, indent=2))
    if cold != hot or cold.count("failed") != int(args.fail_at is not None):
        raise SystemExit("Mismatched outputs or unexpected failures")


if __name__ == "__main__":
    main()
