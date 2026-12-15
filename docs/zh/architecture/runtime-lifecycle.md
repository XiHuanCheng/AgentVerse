# 运行状态与恢复

工作台用 `threadId` 查找会话，用 `runId` 标识一次运行。判断任务是否结束时，以当前用户的 `runs.status` 和 `runs.version` 为准。协议的 `phase` 表示下一步可做什么，`interactions` 保存待用户确认的操作，`run_events` 按 `seq` 支持回放。

例如，Agent 询问用户选择哪个数据源时，界面收到一条 `RUN_FINISHED`，当前流随之关闭。数据库中该运行仍为 `suspended`。重新打开会话时，界面应恢复提问并等待原用户回答。

## 谁可以改变状态（RT-001）

Node API 通过 `apps/api/src/run-lifecycle.ts` 发布状态变更。`packages/metadata/src/index.ts` 校验用户、运行 ID、旧状态、版本和租约。表中简写的「状态」指包含 `/runStatus` 的 AG-UI `STATE_DELTA`。入口文件均位于 `apps/api/src/`。

| 操作及入口 | 状态变化 | 提交的事件 | 竞争或失败时 |
| --- | --- | --- | --- |
| 新请求 · `run-identity-orchestrator.ts` | 新建 → `running` | `RUN_STARTED`、状态 | 同一用户、同一会话只允许一个活跃运行。相同请求已完成时回放结果，指纹不同则拒绝 |
| 配置失败 · `server.ts` | 新建 → `running` → `failed` | 启动、运行状态、失败状态、`RUN_ERROR` | 仅新认领的请求能写失败。重复 ID 不覆盖旧历史 |
| 等待用户 · `server.ts`、`run-finalizer.ts` | `running` → `suspended` | 工具边界、`interaction.requested`、`on_interrupt`、状态 | 同一事务保存交互。关闭流的 `RUN_FINISHED` 不写入历史 |
| 恢复或拒绝 · `interaction-runtime-adapter.ts` | `suspended` → `running` 或 `canceled` | `RUN_STARTED`、`interaction.resolved`、状态。拒绝时追加 `RUN_FINISHED` | 检查原会话、运行、工具调用及中断内容。确认只消费一次，拒绝直接取消 |
| 成功或失败 · `run-finalizer.ts` | `running` → `completed` 或 `failed` | 状态、`RUN_FINISHED` 或 `RUN_ERROR` | 超时记录 `RUN_TIMEOUT` 及毫秒数。迟到的回调不能更改终态 |
| 用户取消 · `config-api.ts` | `queued`、`running`、`suspended` → `canceled` | 关闭待处理交互、状态、`RUN_FINISHED` | 先提交取消，再通知执行器。重复取消不增加事件 |
| 订阅提前关闭 · `server.ts` | `running` → `canceled` | 状态、`RUN_FINISHED` | 仅仍持有执行权且尚未开始收尾的订阅可取消 |
| 启动及定时回收 · `stale-active-runs.ts` | 无租约或已过期的 `queued`、`running` → `canceled` | 状态、`RUN_FINISHED`，记录 `STALE_ACTIVE_RUN_RECLAIMED` | 写入时再次检查租约。有效租约和挂起审批保留 |

普通对话直接进入 `running`。存储层也支持 `queued` → `running`。营销作业有独立的调度和重试记录。运行进入 `completed`、`failed` 或 `canceled` 后，重新执行需要新 ID。

## 并发、断流与重启

- **查询。** 会话列表、详情和活跃检查只读取运行记录。进程内的取消句柄用于加快中断，无法代表其他实例是否在执行。
- **写入。** 每次认领或恢复都授予新的执行凭证。租期为 30 秒，执行器每 2 秒续租，回收任务每 15 秒检查一次。续租失败后停止执行。旧凭证不能续租或追加运行事件。
- **投递。** 每次状态变化和相应事件在同一事务提交。`run-event-pipeline.ts` 在提交后投递。追加失败会整体回滚，提交后断流可从历史恢复。重复请求只回放最近一次执行的流，避免在同一流中重复发送启动事件。
- **恢复。** 恢复审批时沿用原 `runId`、上下文包 ID 和版本。创建会话分支时生成新的上下文包 ID。未完成的普通运行在租约过期后取消，系统不会自动重放可能产生副作用的工具调用。

## 验证记录

在 Node.js 24 的 Windows 测试工作区，使用独立 SQLite 文件、PostgreSQL 临时模式、Mastra 本地存储和回环模拟模型完成以下检查。先安装依赖并执行 `npm run build`。

| 命令 | 验证结果 |
| --- | --- |
| `npm run test:packages -- --maxWorkers=4 --minWorkers=1` | 通过。含查询无副作用、注册前取消、双连接竞争、过期写入、故障回滚和断流回放 |
| `node scripts/smoke-run-identity.mjs`、`node scripts/smoke-run-finalizer.mjs` | 通过。校验请求指纹、回放、取消时的草稿和终态 |
| `node scripts/smoke-protocol-recovery.mjs`、`npm run smoke:collaboration` | 通过。校验协议版本、事件日志、交互幂等和拒绝 |
| `npm run smoke:copilotkit-run` | SQLite 和 PostgreSQL 均通过。注册、登录、执行、挂起后重建 API，使用原数据库和不同的客户端运行 ID 恢复审批。重复提交不增加历史事件 |
| `node --test apps/desktop/window-controls.test.mjs` | 3 项通过，覆盖窗口控制命令、托盘不可用时的回退和页面来源限制 |

**数据库选择。** 默认使用 SQLite。将 `AV_TEST_POSTGRES_URL` 设置为允许创建模式的测试库连接地址后，`npm run smoke:copilotkit-run` 改用 PostgreSQL 存储元数据，Mastra 继续使用本地文件。运行 `npx vitest run apps/api/src/run-multi-instance.test.mjs` 可对两种数据库执行相同的多实例测试。两项测试分别使用名称以 `av_test_` 开头的随机模式，结束后自动删除各自的模式。

**多实例验证。** SQLite 和 PostgreSQL 均已通过。测试在同一进程内启动两个 HTTP 服务，分别使用独立的数据库连接和取消注册表。第二个服务启动时保留第一个服务的运行，随后通过 REST 取消它。模拟模型仍在等待时，第一个服务已关闭事件流。此测试未覆盖跨主机部署。

**Windows 原生托盘验证已通过。** 使用独立应用标识、数据目录和端口编译 Tauri 测试程序，通过 Win32 窗口和托盘消息操作原生应用。关闭到托盘、再次启动和托盘恢复均保留同一窗口、运行 ID 及 Web/API 进程。另一个任务挂起后从托盘退出，两个子进程停止且端口释放。重新启动后仅消费一次原审批。复验使用 `apps/desktop/verify-tray.ps1`，步骤见桌面端 README。

参见[平台演进路线图](roadmap.md)及 [Agent Runtime 协议](../reference/agent-runtime.md)。
