"""A single-consumer marketing worker. Node owns leases, storage and publication."""
from __future__ import annotations

import base64
import http.client
import json
import os
import signal
import time
import uuid
from concurrent.futures import ThreadPoolExecutor, wait
from dataclasses import dataclass, field
from threading import Event
from urllib.parse import urlsplit

from poster import InvalidDraft, render_poster


@dataclass(frozen=True)
class Config:
    token: str = field(repr=False)
    worker_id: str
    api_url: str
    poll_ms: int = 1000
    once: bool = False
    fault: str = ""
    delay_ms: int = 0

    @classmethod
    def from_env(cls) -> Config:
        token = os.getenv("AV_WORKER_TOKEN", "").strip()
        if len(token) < 32:
            raise ValueError("AV_WORKER_TOKEN must contain at least 32 characters")
        fault = os.getenv("AV_WORKER_FAULT", "")
        if fault not in {"", "fail", "crash"}:
            raise ValueError("AV_WORKER_FAULT must be empty, fail or crash")
        return cls(
            token=token,
            worker_id=os.getenv("AV_WORKER_ID") or f"poster-{uuid.uuid4().hex[:16]}",
            api_url=os.getenv("AV_API_URL", "http://127.0.0.1:8787"),
            poll_ms=max(50, int(os.getenv("AV_WORKER_POLL_MS", "1000"))),
            once=os.getenv("AV_WORKER_ONCE") == "1",
            fault=fault,
            delay_ms=max(0, int(os.getenv("AV_WORKER_RENDER_DELAY_MS", "0"))),
        )


class LeaseLost(Exception):
    pass


class ApiError(Exception):
    pass


class Api:
    def __init__(self, config: Config):
        self.url = urlsplit(config.api_url)
        if self.url.scheme not in {"http", "https"} or not self.url.hostname or self.url.username:
            raise ValueError("AV_API_URL must be an HTTP(S) origin")
        self.token = config.token

    def post(self, action: str, body: dict) -> dict:
        # Do not forward credentials on redirects or log response bodies.
        origin = http.client.HTTPSConnection if self.url.scheme == "https" else http.client.HTTPConnection
        conn = origin(self.url.hostname, self.url.port, timeout=5)
        try:
            path = f"{self.url.path.rstrip('/')}/internal/marketing/{action}"
            conn.request("POST", path, json.dumps(body).encode(), {
                "Authorization": f"Bearer {self.token}", "Content-Type": "application/json",
            })
            response = conn.getresponse()
            if response.status == 409:
                raise LeaseLost
            if not 200 <= response.status < 300:
                raise ApiError(f"{action} HTTP {response.status}")
            data = json.loads(response.read(1_048_576))
            if not isinstance(data, dict) or (action != "claim" and data.get("ok") is not True):
                raise ApiError(f"{action} rejected")
            return data
        except (OSError, http.client.HTTPException, ValueError) as exc:
            raise ApiError(f"{action} {type(exc).__name__}") from exc
        finally:
            conn.close()


def log(event: str, **fields) -> None:
    print(json.dumps({"event": event, **fields}), flush=True)


def compute(job: dict, config: Config, canceled: Event) -> bytes:
    # Faults are controlled only by the operator, never by the draft.
    if config.delay_ms and canceled.wait(config.delay_ms / 1000):
        return b""
    if job["attempt"] == 1:
        if config.fault == "crash":
            os._exit(86)  # exercise lease expiry without a failure receipt
        if config.fault == "fail":
            raise InvalidDraft("Injected render failure")
    return render_poster(job["draft"])


def process_job(api: Api, config: Config, job: dict) -> str:
    identity = {"jobId": job["jobId"], "leaseToken": job["leaseToken"], "workerId": config.worker_id}
    fields = {"jobId": job["jobId"], "attempt": job["attempt"], "workerId": config.worker_id}
    started = time.monotonic()
    canceled = Event()
    log("claimed", **fields)
    try:
        with ThreadPoolExecutor(max_workers=1) as pool:
            future = pool.submit(compute, job, config, canceled)
            try:
                interval = max(0.01, job["leaseMs"] / 3000)
                while not wait([future], timeout=interval).done:
                    api.post("heartbeat", identity)
                # Check for cancellation even when rendering took less than a
                # heartbeat. Node also checks ownership atomically on commit.
                api.post("heartbeat", identity)
            finally:
                canceled.set()
            try:
                image = future.result()
            except Exception as exc:
                message = str(exc) if isinstance(exc, InvalidDraft) else f"Render failed ({type(exc).__name__})"
                api.post("fail", {**identity, "error": message})
                log("failed", **fields, error=message)
                return "failed"
        render_ms = round((time.monotonic() - started) * 1000, 2)
        api.post("complete", {**identity, "imageBase64": base64.b64encode(image).decode("ascii")})
        log("completed", **fields, bytes=len(image), renderMs=render_ms,
            elapsedMs=round((time.monotonic() - started) * 1000, 2))
        return "completed"
    except LeaseLost:
        log("lease_lost", **fields)
        return "lease_lost"


def run_once(api: Api, config: Config) -> str:
    job = api.post("claim", {"workerId": config.worker_id})["job"]
    return "idle" if job is None else process_job(api, config, job)


def main() -> int:
    config = Config.from_env()
    api = Api(config)
    stop = Event()
    for signum in (signal.SIGINT, signal.SIGTERM):
        signal.signal(signum, lambda *_: stop.set())
    while not stop.is_set():
        try:
            outcome = run_once(api, config)
        except ApiError as exc:
            # A timed-out completion may already be committed. Never follow it
            # with fail. Let Node reclaim the lease if the work was not saved.
            log("api_error", workerId=config.worker_id, error=str(exc))
            outcome = "api_error"
        if config.once:
            return 1 if outcome == "api_error" else 0
        if outcome in {"idle", "api_error", "lease_lost"}:
            stop.wait(config.poll_ms / 1000)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
