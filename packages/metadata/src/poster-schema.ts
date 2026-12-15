export const posterSchema = `
      CREATE TABLE IF NOT EXISTS av_poster_jobs (
        id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL, user_id TEXT NOT NULL,
        request_key TEXT NOT NULL, draft TEXT NOT NULL, created_at TEXT NOT NULL,
        status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed','canceled')),
        history TEXT NOT NULL DEFAULT '', attempt INTEGER NOT NULL DEFAULT 0, reviewed INTEGER NOT NULL DEFAULT 0,
        worker TEXT, claim_token TEXT, lease_until BIGINT, failure TEXT, artifact_id TEXT, image BYTEA,
        UNIQUE(workspace_id,user_id,request_key)
      );
      CREATE INDEX IF NOT EXISTS av_poster_claim ON av_poster_jobs(status,lease_until,created_at);
      CREATE INDEX IF NOT EXISTS av_poster_owner ON av_poster_jobs(workspace_id,user_id,created_at);
    `;
