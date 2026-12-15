# 服务端部署和数据迁移

本机使用一套 Compose 项目。Web、Node API、海报 Worker 各有独立进程，PostgreSQL 是业务库，Redis 只负责唤醒等待的消费者。无需 MQ。桌面版和未设置 `AV_POSTGRES_URL` 的原生 API 继续使用 SQLite。

## 启动与检查

在仓库根目录使用 Node 24、Docker Desktop 的 Linux 容器或 Linux 上的 Compose v2。首次构建需要下载 npm 依赖和字体，请预留镜像构建空间。

```bash
npm run platform:init
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
curl http://127.0.0.1:8787/healthz
curl http://127.0.0.1:8787/ready
```

打开 [工作台](http://127.0.0.1:3000)，注册后按页面提示验证邮箱并登录。本机配置使用回环地址和测试验证码。先配置模型，再发起对话。海报使用内置商品图片和排版模板，可独立验证。所有映射端口默认只绑定 127.0.0.1。

| 服务 | 本机端口 | 需要保留的内容 |
| --- | --- | --- |
| Web | 3000 | 服务端反向代理使用 `API_PROXY_TARGET=http://api:8787`，SSE 不缓冲 |
| Node API | 8787 | `workspace` 卷挂载到 `/data`，保存 Mastra、文件和工作目录 |
| PostgreSQL 15 | 55437 | `pg-data` 卷，默认数据库 `agentverse`，模式 `av_core` |
| Redis 8 | 56387 | 仅发布唤醒通知，重连后重新查询数据库 |
| Python Worker | 无 | 仅持有内部服务凭证，图像及审核结果随任务写入业务库 |
| 可选 FastAPI | 8790 | `python-data` 独立卷，启动命令为 `docker compose --profile python up -d --build python` |

`platform:init` 独占创建根目录的 `.env`，已有文件会原样保留。已有配置请补齐 `AV_PG_PASSWORD`、`AV_REDIS_PASSWORD`、`AV_WORKER_TOKEN`、`SECRET_MASTER_KEY` 和 `AUTH_SESSION_SECRET`，每个值使用独立的 32 字节随机十六进制串。保留原来的主密钥和认证密钥。已有数据卷的密码需在数据库中同步更换。更改 `WEB_PORT` 时一并调整 `AUTH_PUBLIC_BASE_URL`。外部部署需要 HTTPS、SMTP、注册策略和独立密钥管理。内部接口 `/internal/marketing/*` 仅允许 Worker 网络访问，禁止转发至公网。

只启动数据库可执行 `docker compose up -d --wait postgres redis`。原生 API 可在进程环境设置 `AV_POSTGRES_URL` 和 `AV_REDIS_URL`，连接示例见仓库根目录 `.env.example`。避免让开发测试继承业务数据库地址。FastAPI 通过 `PY_METADATA_DB_PATH` 选择独立 SQLite，默认 `storage/metadata/py-workbench.sqlite`。容器禁用自定义 pandas 执行。FastAPI 和海报 Worker 是两套不同的 Python 进程。

## 冻结、迁移与回退

1. 停止接收新运行，等运行中任务结束，停止所有写入进程。备份密钥与应用版本。把 `metadata/workbench.sqlite`、`mastra/agent-state.sqlite`、`files/` 和 `workspaces/` 作为同一时间点的完整目录快照。已有 `metadata/posters.sqlite` 时也一并保留。不要只复制仍在写入的 SQLite 主文件。
2. 在没有业务流量的 PostgreSQL 实例上选择全新的 `av_*` 模式，给迁移进程设置 `AV_POSTGRES_URL`。执行 `npm ci` 和 `npm run build` 后运行下方两条命令。目标目录必须尚不存在，父目录需可写。下例的 `/data` 指容器内部路径。若在原生 API 使用新目录，可省略 `--mount`。
3. 首次迁移复制并校验文件，在副本升级 SQLite，校验外键、逐行内容、运行事件序号和协议顺序。在一个 PostgreSQL 事务中写入并校验。失败会保留供检查的副本，原目录保持不变。再次执行 `--verify` 时使用只读事务。检查输出的表计数及 Mastra 标识。脚本拒绝未转换的纯路径产物、活跃运行、损坏的文件和已存在的目标模式。
4. 核对迁移前后真实的挂起审批、文件下载和数据源连接。外接 SQLite、DuckDB 等数据源的宿主机绝对路径需另行挂载或更新。Mastra 仍使用本地 libSQL。将 `AV_PG_SCHEMA` 指向新模式，`AV_STORAGE_PATH` 设为副本绝对路径，并确保容器用户可读写，然后启动 API。保留旧快照。切换后无新增写入时可恢复旧版本、旧密钥和原目录。已有新写入时先暂停并核对增量。
5. 日常备份冻结写入后用 `pg_dump -Fc` 保存数据库，同步备份工作卷和密钥。定期用 `pg_restore` 恢复到空数据库并验证登录、审批和文件。停止服务使用 `docker compose down`，保留卷。

```bash
npm run platform:migrate -- --source ./frozen --target ./shared --schema av_import --mount /data
npm run platform:migrate -- --source ./frozen --target ./shared --schema av_import --mount /data --verify
```

## 运行与扩容

- [运行生命周期](runtime-lifecycle.md)说明重启、取消和事件回放。API 默认一个实例。元数据、认证、文件引用、知识、运行记录和营销仓储均使用异步接口。PostgreSQL 使用连接池，单个元数据事务固定使用同一连接，按模式串行执行显式写事务。SQLite 通过独立线程执行查询和等待锁。数据库断开时 `/ready` 返回 503，连接恢复后可重新检查。Mastra 仍需本地存储。多实例测试覆盖状态一致性，未测跨主机吞吐量。
- POST `/api/v1/marketing/jobs` 提交 `idempotencyKey` 与 `draft`，按用户和工作区去重。GET 同地址列出最近 50 个作业。GET `/:id` 查看状态、尝试历史和产物版本。GET `/:id/artifact` 下载图像。POST `/:id/cancel`、`/:id/retry`、`/:id/review` 分别用于取消、失败重试和按 `artifactId` 审核。写请求需登录并带 CSRF 令牌。
- `docker compose up -d --scale worker=2 worker` 只扩海报计算。数据库领取使用行锁，租约过期可重领，旧执行者无法发布。暂停领取用 `docker compose stop worker`。核对在途任务后设置 `AV_POSTER_ENABLED=0` 并重建 API，Web 将使用本地演示。重启消费者前恢复该配置。需要追踪时设置 `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` 为收集器的完整 HTTP 路径，通过 `run.id`、`job.id` 查询。
- `python services/worker-python/benchmark.py --jobs 12` 在本机用相同 12 个 SKU 对比逐任务启动与常驻进程。排队时间中位数从 4266 降到 1328 毫秒，结果回调首字节中位数从 4578 降到 1406 毫秒，均无失败。加 `--fail-at 6` 时两组各失败 1 项，其余产物摘要相同。该基准使用本机 HTTP 调度器，未包含生产网络和数据库延迟。目前只独立部署媒体计算。分析和索引继续在 API 内运行。

## 修改仓储时

调用方要等待仓储初始化、读写和关闭。需要原子提交的多次读写放进同一段 `store.db.transaction(async () => { ... })`。嵌套调用复用当前连接，内部事务失败会让外层事务回滚。事务内完成所有写入再返回，迟到的异步任务不能继续使用该事务。模型请求、邮件和耗时计算放在事务外。运行状态和事件统一通过 `RunLifecycle` 提交。

## 复验

使用本地依赖源和缓存，在 A 盘独立 Linux Docker 引擎中构建了 Web、API 和可选 FastAPI 镜像。Python Worker 复用此前构建的镜像，已逐个核对 88 个输入文件的 SHA-256。用独立 Compose 项目及空卷启动这四项服务、PostgreSQL 和 Redis。容器内直接使用镜像中的应用代码。测试注册、登录、文件上传、海报渲染和审核，重建 Web、API 和 Worker 后再次核对登录会话、文件和审核结果。另用 `pg_dump` 和 `pg_restore` 在空库核对了图像摘要及记录数。镜像默认跳过 npm 安装脚本，外部 DuckDB、ODBC 连接需单独安装并验证原生驱动。

仅在可丢弃的独立 Compose 环境中，把 `AV_TEST_COMPOSE` 设为 `1` 后执行 `node --test scripts/platform-compose.test.mjs`。使用非默认端口时，将 `AV_TEST_WEB_PORT` 设置为该环境映射的 Web 端口。此测试会注册账号并强制重建三个应用容器。

运行 `node --test scripts/platform-async.test.mjs` 检查事务回滚、跨请求隔离以及事务结束后拒绝迟到写入。测试持有独立的数据库写锁，在释放锁前检查 `/healthz`，PostgreSQL 还会检查另一条连接能否完成 `/ready`。

执行 `npm run build`、`npm run build:web` 和 `npm run check:boundaries`。安装 Worker 的 `requirements.txt`，测试进程设置 `AV_TEST_POSTGRES_URL`、`AV_TEST_REDIS_URL`、`AV_TEST_WEB=1`。执行 `npm run test:platform`、`npm run test:packages`、`npm run test:web` 和 `npm run smoke:copilotkit-run`。测试数据库需要建模式权限，使用随机测试模式并在结束时清理。未配置依赖时外部集成用例会跳过。
