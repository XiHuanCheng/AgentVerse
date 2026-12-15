import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createAuthenticatedTestClient } from "./lib/authenticated-test-client.mjs";

// Only enable on an isolated, disposable Compose project. Creates a test account
// and recreates its app containers, without modifying database containers.
test(
  "Compose login, render, and app recreation preserve the session, file and review",
  {
    skip: process.env.AV_TEST_COMPOSE !== "1",
    timeout: 420000
  },
  async () => {
    const baseUrl = "http://127.0.0.1:" + (process.env.AV_TEST_WEB_PORT || "3000");
    const client = createAuthenticatedTestClient({ baseUrl });
    const identity = await client.registerAndLogin();
    const form = new FormData();
    const content = randomUUID();
    form.set("files", new Blob([content], { type: "text/plain" }), "compose.txt");
    const upload = await client.fetchJson("/api/v1/files", {
      method: "POST",
      body: form,
      headers: { "X-Session-Id": "smoke" }
    });
    const file = upload.body.data.files[0];
    const post = (body) => ({
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const jobs = "/api/v1/marketing/jobs";
    const pending = await client.fetchJson(
      jobs,
      post({
        idempotencyKey: randomUUID(),
        draft: {
          kind: "image",
          variant: "poster",
          style: "natural",
          productId: "chair",
          language: "en",
          channel: "Amazon"
        }
      })
    );
    const path = jobs + "/" + pending.body.data.jobId;
    let job = pending.body.data;
    for (let i = 0; i < 60 && ["queued", "running"].includes(job.status); i++) {
      await delay(500);
      job = (await client.fetchJson(path)).body.data;
    }
    assert.equal(job.status, "completed");
    await client.fetchJson(path + "/review", post({ artifactId: job.artifactId }));
    const before = Buffer.from(await (await client.fetch(job.artifactUrl, { expectOk: true })).arrayBuffer());
    assert.ok(before.length > 10000);
    // Let the HTTP client process socket closure while Docker replaces the proxy.
    await promisify(execFile)(
      "docker",
      [
        "compose",
        "up",
        "--no-deps",
        "--no-build",
        "--force-recreate",
        "--wait",
        "-d",
        "api",
        "web",
        "worker"
      ],
      { timeout: 340000, windowsHide: true }
    );
    const me = await client.fetchJson("/api/v1/me");
    assert.equal(me.body.data.user.id, identity.userId);
    assert.equal(await (await client.fetch("/api/v1/files/" + file.id + "/download")).text(), content);
    assert.equal((await client.fetchJson(path)).body.data.reviewed, true);
    const after = Buffer.from(await (await client.fetch(job.artifactUrl, { expectOk: true })).arrayBuffer());
    assert.deepEqual(after, before);
  }
);
