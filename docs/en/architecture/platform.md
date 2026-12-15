# Server deployment and migration

Compose runs Web, the Node API and the Python poster worker separately. PostgreSQL owns job state and results. Redis wakes idle consumers. Database polling continues during Redis outages. No message broker is needed. Desktop and native Node installs without `AV_POSTGRES_URL` use SQLite.

## Start a local stack

Use Node 24 and Docker Compose v2 with Linux containers. Allow space for dependency downloads, images and fonts. From a clean checkout run the following commands.

```bash
npm run platform:init
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl http://127.0.0.1:8787/healthz
curl http://127.0.0.1:8787/ready
```

Open the [local workbench](http://127.0.0.1:3000), register, verify with the displayed test token and sign in. Configure a model before chatting. Poster rendering can run separately using built-in products and layout templates. Published ports bind to loopback by default.

| Service | Host port | State |
| --- | --- | --- |
| Next.js Web | 3000 | Streams API responses from `http://api:8787` without buffering |
| Node API | 8787 | The `workspace` volume at `/data` holds Mastra, files and workspaces |
| PostgreSQL 15 | 55437 | Volume `pg-data`, database `agentverse`, schema `av_core` |
| Redis 8 | 56387 | Ephemeral notifications |
| Poster worker | None | Only needs an internal API credential. The job row stores image bytes and review status |
| Optional FastAPI | 8790 | Separate `python-data` volume. Run `docker compose --profile python up -d --build python` |

`platform:init` preserves an existing root `.env`. Supply separate random 32-byte hex values for missing `AV_PG_PASSWORD`, `AV_REDIS_PASSWORD`, `AV_WORKER_TOKEN`, `SECRET_MASTER_KEY` and `AUTH_SESSION_SECRET`. Keep existing encryption and authentication keys. Database password changes also require updating the database on existing volumes. Match `AUTH_PUBLIC_BASE_URL` to `WEB_PORT`. External deployments need HTTPS, SMTP, an appropriate registration policy and private key storage. Keep `/internal/marketing/*` on the worker network.

Run just the stores with `docker compose up -d --wait postgres redis`. Native Node processes can set `AV_POSTGRES_URL` and `AV_REDIS_URL` as shown in the root `.env.example`. Keep application database URLs out of test environments. The optional FastAPI process defaults to `PY_METADATA_DB_PATH=storage/metadata/py-workbench.sqlite` and rejects sharing a metadata file with Node. Its container disables custom pandas execution. Rendering runs in a separate Python worker.

## Offline migration

1. Drain jobs, stop writers and retain the application version and keys. Freeze one complete storage tree including `metadata/workbench.sqlite`, `mastra/agent-state.sqlite`, `files/`, `workspaces/` and optional `metadata/posters.sqlite`. Taking only the main file of a live SQLite database can lose data.
2. Set `AV_POSTGRES_URL` for the migration process and choose an unused `av_*` schema. Install dependencies and build with `npm ci` and `npm run build`. Use a new target directory with a writable parent. The example uses the container path `/data`. Omit `--mount` to serve from the target on the same host.

```bash
npm run platform:migrate -- --source ./frozen --target ./shared --schema av_import --mount /data
npm run platform:migrate -- --source ./frozen --target ./shared --schema av_import --mount /data --verify
```

3. Migration checks copied files, upgrades only the copy, validates foreign keys and checks row hashes, event sequence numbers and protocol ordering inside a PostgreSQL transaction. It rejects active runs, path-only legacy artifacts, corrupt files and existing destination schemas. A failed copy remains available for inspection. The verification pass reads the staged database and PostgreSQL in read-only mode. Check counts and the Mastra flag before directing traffic to the new storage.
4. Test a pending approval, file downloads and external data sources. Map host-specific SQLite and DuckDB source paths separately. Mastra still uses local libSQL. Set `AV_PG_SCHEMA` to the verified schema and `AV_STORAGE_PATH` to the absolute path of the staged storage tree, writable by the container user. If no writes occurred after cutover, restore the previous version, keys and frozen storage to revert. Reconcile any new writes before reverting.
5. For regular backups, freeze writes, save a `pg_dump -Fc` archive, and retain the matching workspace volume and keys. Rehearse `pg_restore` into an empty database. Verify login, approvals and file downloads. Stop services with `docker compose down` to preserve volumes.

## Operations and scaling

- See [run lifecycle](runtime-lifecycle.md) for cancellation, recovery and event replay. Compose runs one API by default. Session pagination and poster jobs support asynchronous queries. Legacy repositories use a dedicated I/O thread with a synchronous bridge that still blocks the API event loop. Existing write transactions serialize per schema. Restart the API after recovering a lost database connection. The multiple-instance tests cover state consistency. They do not measure throughput or establish multi-host Mastra support.
- POST `/api/v1/marketing/jobs` with `idempotencyKey` and `draft`. Keys are scoped to a user and workspace. GET the collection for 50 recent jobs, `/:id` for attempt history and `/:id/artifact` for image bytes. POST `/:id/cancel`, `/:id/retry` or `/:id/review` with the matching `artifactId` for review. Writes require an authenticated session and CSRF token.
- Scale rendering independently with `docker compose up -d --scale worker=2 worker`. PostgreSQL row locking protects claims. Expired leases permit takeover and reject stale publications. Use `docker compose stop worker` to pause claims. Check outstanding work, set `AV_POSTER_ENABLED=0` and recreate the API to return to the local preview. Re-enable it before resuming consumers. Set the complete HTTP collector URL in `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` and search by `run.id` or `job.id`.
- On the same 12 SKUs, `python services/worker-python/benchmark.py --jobs 12` measured median queue time of 4266 ms for a process per job and 1328 ms for a resident worker. Median time to the first byte of the result callback fell from 4578 to 1406 ms. Both groups completed all 12. With `--fail-at 6` both lost one job and the other image hashes matched. This local HTTP harness excludes production network and database latency. Only rendering is deployed independently. Analytics and indexing remain in the API.

## Verification

On the Windows test host, disk pressure and a dependency download interruption required mounting compiled Web and API files into Node 24 Linux containers. The worker used its own image. Login, uploaded files, image bytes and reviews survived recreation of all three application containers. A separate `pg_dump` and `pg_restore` rehearsal verified image hashes and row counts in an empty database. A clean build of the standard Dockerfile remains unverified. The image skips npm lifecycle scripts. DuckDB and ODBC connectors requiring native drivers need separate installation and verification.

Only in a disposable Compose environment, set `AV_TEST_COMPOSE=1` and run `node --test scripts/platform-compose.test.mjs`. It registers an account, uploads a file, renders a poster and forcibly recreates the three application containers.

Run `npm run build`, `npm run build:web` and `npm run check:boundaries`. Install the worker's `requirements.txt`. Set `AV_TEST_POSTGRES_URL`, `AV_TEST_REDIS_URL` and `AV_TEST_WEB=1` for the test processes. Run `npm run test:platform`, `npm run test:packages`, `npm run test:web` and `npm run smoke:copilotkit-run`. Tests create and remove isolated schemas. External integrations are skipped when their prerequisites are absent.
