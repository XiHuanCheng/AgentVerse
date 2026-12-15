# 营销海报 Worker

这个进程领取一条营销任务，从仓库内的 12 张商品图中选择对应的图片，按暖调、自然或极简配色排版，向 Node 返回一份 1080 × 1350 的 JPEG。使用前端传来的本地化文案，支持英语、日语、越南语和泰语。缺少文案时使用英文商品名。渲染器不读取任意路径，不向外部模型发送商品数据，也不执行提示词中的代码。提示词保留在任务草稿中，目前不改变图片场景。

## 启动

在仓库根目录运行以下命令。Worker 使用独立的服务凭证，仅访问 Node 的 `/internal/marketing/` 接口。不要把凭证下发到浏览器。Node 负责数据库、租约、产物和审核，无需给 Worker 配置数据库、Redis 或第三方模型凭证。

```bash
docker compose up -d --build worker
docker compose up -d --scale worker=2 worker
```

本机启动前，使用 Python 3.12，安装 `services/worker-python/requirements.txt`。需要系统字体。镜像已安装 DejaVu、IPA Gothic、Loma。Windows 使用 Arial、Georgia、游ゴシック及 Tahoma。

```bash
python -m pip install -r services/worker-python/requirements.txt
python services/worker-python/worker.py
```

| 环境变量 | 用途 |
| --- | --- |
| `AV_API_URL` | 本机默认 `http://127.0.0.1:8787`，Compose 使用 `http://api:8787` |
| `AV_WORKER_TOKEN` | 与 Node 相同的随机凭证，至少 32 个字符 |
| `AV_WORKER_ID` | 默认每个进程随机生成，扩容时保持不同 |
| `AV_WORKER_POLL_MS` | 空闲或网络异常后的轮询间隔，默认 1000 毫秒 |
| `AV_WORKER_ONCE=1` | 尝试领取一次后退出。无任务正常退出，网络或服务错误以非零状态退出 |
| `AV_WORKER_RENDER_DELAY_MS` | 测试时模拟慢任务，等待期间仍续租 |
| `AV_WORKER_FAULT` | 仅供隔离测试环境使用。`fail` 在首次尝试上报失败，`crash` 在首次尝试以退出码 86 直接退出 |

## 验收与恢复

```bash
python -m unittest discover -s services/worker-python/tests
python services/worker-python/benchmark.py --jobs 12
python services/worker-python/benchmark.py --jobs 12 --fail-at 6
```

基准将同一批任务同时排入本机 HTTP 测试调度器。先逐条启动新进程，再用常驻单进程执行。两种方式都走真实的领取、心跳、渲染和回传流程，比较逐项 JPEG 摘要及失败位置。可用 `--fail-at` 指定一个无效商品。排队时间从批次提交到领取请求首字节，结果首字节从批次提交到成功回传结果的请求体首字节。百分位采用最近秩法。该测试衡量本地进程复用开销，未包含生产网络、数据库、Web 和用户端等待时间。

在独立测试栈验证故障时，先停掉其他消费者，提交一条海报任务。

1. 用 `AV_WORKER_ONCE=1` 和 `AV_WORKER_FAULT=crash` 启动一个消费者。确认任务暂时保持运行，租约过期后用正常消费者接管。检查相同任务 ID、尝试次数增加且只有一份产物。
2. 对另一条任务使用 `AV_WORKER_FAULT=fail`，确认任务标记失败。从营销页面重试，复用原任务 ID 生成海报。
3. 使用 `AV_WORKER_RENDER_DELAY_MS=15000` 模拟慢任务。收到 `claimed` 日志后在页面取消，确认出现 `lease_lost`，不会发布新产物。

任一心跳或提交收到 HTTP 409 时立即丢弃本地结果。网络故障导致提交结果未知时，由 Node 判定任务是否已经落库，不补发失败回执。回退时先停止领取，等待或核对在途尝试和素材审核状态。若需要回到前端演示入口，按部署文档停用服务端营销任务，保留原任务库供核对。
