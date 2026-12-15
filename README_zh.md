# AgentVerse · 跨境电商一站式工作台

在 AgentVerse 里，你可以用「新对话」起草海外询盘回复、翻译商品文案，也可以在 DataLab 里查询订单、分析退款、复盘店铺表现。完整的功能导览、演示视频、技术栈和启动命令见 [AgentVerse 项目首页](README.md)。

## 开始使用

```bash
git clone https://github.com/XiHuanCheng/AgentVerse.git
cd AgentVerse
```

按[快速开始](README.md#快速开始)安装依赖和配置工作区。Windows 用户可参考[桌面端指南](apps/desktop/README.md)，从旧版 DataLab 升级时保留本机数据与凭据。

![AgentVerse 首页](docs/assets/readme/agentverse-home.png)

| 任务 | 在工作台中操作 |
| --- | --- |
| 写一封海外询盘回复 | 打开「新对话」，选择模板，补充商品规格和交付要求后发送。 |
| 找出广告成本上升的原因 | 进入「DataLab → 跨境平台运营 → 亚马逊 Amazon」，查看日本站地毯预警和搜索词明细。 |
| 查阅经营周报 | 进入「DataLab → 知识库 → 火山引擎知识库」，查阅八家店铺的周报或将文档引用到新对话。 |
| 分析自己的数据 | 在「DataLab → 数据源」添加连接，再通过「新建数据任务」选择可用资源并提问。 |

跨境平台和知识库演练使用本地模拟资料。浏览演练数据无需模型，AI 诊断和报告生成需要已配置的工作区模型。模拟整改只更新本地计划。

## 文档与反馈

- [中文文档](docs/zh/index.md) · [English documentation](docs/en/index.md)
- [Docker 部署与数据库迁移](docs/zh/architecture/platform.md) · [运行状态与审批恢复](docs/zh/architecture/runtime-lifecycle.md) · [分阶段验收](docs/zh/architecture/roadmap.md)
- [数据源支持](docs/zh/reference/supported-datasources.md) · [系统架构](docs/zh/architecture/overview.md) · [安全说明](docs/zh/security.md)
- [贡献指南](CONTRIBUTING.md) · [问题反馈](https://github.com/XiHuanCheng/AgentVerse/issues)

AgentVerse 在 DataLab 基础上演进，源自 [DataFoundry](https://github.com/datagallery-lab/datafoundry)，保留上游署名并采用 [Apache License 2.0](LICENSE)。

感谢 [LINUX DO](https://linux.do/) 社区和 [Mastra](https://github.com/mastra-ai/mastra)、[AG-UI](https://github.com/ag-ui-protocol/ag-ui)、[CopilotKit](https://github.com/CopilotKit/CopilotKit)、[Ink](https://github.com/vadimdemedes/ink)、[MCP](https://modelcontextprotocol.io) 等开源项目。
