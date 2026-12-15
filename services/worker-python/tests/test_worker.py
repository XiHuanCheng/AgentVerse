from __future__ import annotations

import base64
import os
import sys
import unittest
from dataclasses import replace
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import worker
from poster import InvalidDraft, PRODUCTS, render_poster

CONFIG = worker.Config("secret" * 6, "sample", "http://127.0.0.1")
DRAFT = {"productId": "chair", "language": "en", "copyText": "Moss armchair — A low, curved seat",
         "channel": "Amazon", "style": "natural"}
JOB = {"jobId": "demo", "attempt": 1, "leaseToken": "lease", "leaseMs": 30000, "draft": DRAFT}


class Stub:
    def __init__(self, job=JOB, reject="", error=worker.LeaseLost):
        self.job = job
        self.reject = reject
        self.error = error
        self.actions = []
        self.bodies = []

    def post(self, action, body):
        self.actions.append(action)
        self.bodies.append(body)
        if self.reject == action:
            raise self.error("rejected")
        return {"job": self.job} if action == "claim" else {"ok": True}


class PosterTests(unittest.TestCase):
    def test_local_catalog_produces_jpeg_for_all_products(self):
        for product in PRODUCTS:
            with self.subTest(product=product):
                data = render_poster({"productId": product})
                self.assertLess(len(data), 2 * 1024 * 1024)
                with Image.open(BytesIO(data)) as image:
                    self.assertEqual(image.format, "JPEG")
                    self.assertEqual(image.size, (1080, 1350))
                    image.verify()

    def test_localized_output_and_deterministic_retries(self):
        original = render_poster(DRAFT)
        self.assertEqual(original, render_poster(DRAFT))
        for lang, caption in (("ja", "モスグリーンのチェア — 丸い肘掛け"), ("vi", "Ghế xanh rêu — Tay vịn"),
                              ("th", "เก้าอี้สีเขียวมอส — ที่วางแขนโอบรับตัว")):
            with self.subTest(language=lang):
                self.assertNotEqual(original, render_poster({**DRAFT, "language": lang, "copyText": caption}))
        self.assertNotEqual(original, render_poster({**DRAFT, "style": "minimal"}))

    def test_never_open_untrusted_path_or_fetch_remote_image(self):
        for name in ("../outside", "https://example.invalid/image"):
            with self.assertRaises(InvalidDraft):
                render_poster({"productId": name})


@patch("worker.log")
class ConsumerTests(unittest.TestCase):
    def test_no_job_and_no_token(self, _):
        api = Stub(job=None)
        self.assertEqual(worker.run_once(api, CONFIG), "idle")
        self.assertEqual(api.actions, ["claim"])
        with patch.dict(os.environ, {}, clear=True), self.assertRaisesRegex(ValueError, "AV_WORKER_TOKEN"):
            worker.Config.from_env()

    def test_finish_with_same_lease(self, _):
        api = Stub()
        self.assertEqual(worker.run_once(api, CONFIG), "completed")
        self.assertEqual(api.actions, ["claim", "heartbeat", "complete"])
        self.assertEqual(api.bodies[0], {"workerId": "sample"})
        for body in api.bodies[1:]:
            self.assertEqual((body["jobId"], body["workerId"], body["leaseToken"]), ("demo", "sample", "lease"))
        self.assertEqual(base64.b64decode(api.bodies[-1]["imageBase64"]), render_poster(DRAFT))

    def test_cancel_during_slow_render_interrupts_and_drops_result(self, _):
        api = Stub({**JOB, "leaseMs": 60}, reject="heartbeat")
        with patch("worker.render_poster") as generate:
            self.assertEqual(worker.run_once(api, replace(CONFIG, delay_ms=2000)), "lease_lost")
            generate.assert_not_called()
        self.assertEqual(api.actions, ["claim", "heartbeat"])

    def test_failure_injection_once_and_retry_same_job(self, _):
        config = replace(CONFIG, fault="fail")
        api = Stub()
        self.assertEqual(worker.run_once(api, config), "failed")
        self.assertEqual(api.actions, ["claim", "heartbeat", "fail"])
        api.job = {**JOB, "attempt": 2, "leaseToken": "new"}
        self.assertEqual(worker.run_once(api, config), "completed")
        self.assertEqual(api.bodies[-1]["leaseToken"], "new")

    def test_ambiguous_completion_must_not_be_followed_by_failure(self, _):
        api = Stub(reject="complete", error=worker.ApiError)
        with self.assertRaises(worker.ApiError):
            worker.run_once(api, CONFIG)
        self.assertEqual(api.actions, ["claim", "heartbeat", "complete"])

    def test_late_completion_after_cancel_does_not_retry(self, _):
        api = Stub(reject="complete")
        self.assertEqual(worker.run_once(api, CONFIG), "lease_lost")
        self.assertEqual(api.actions.count("complete"), 1)
        self.assertNotIn("fail", api.actions)
