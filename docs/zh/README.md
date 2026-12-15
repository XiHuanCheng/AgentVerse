# AgentVerse 中文文档

AgentVerse 是跨境电商一站式工作台。首页用于通用对话，DataLab 负责数据分析、跨境平台运营演练和小红书运营。以下指南介绍如何部署工作台、接入数据源并核对分析结果。

这套文档面向产品试用、客户演示、开源访客和集成开发者。公开文档提供中文与英文两个版本。

- English: [English documentation](../en/README.md)
- 中文：当前页面

## 从这里开始

| 你想做什么 | 推荐阅读 |
| --- | --- |
| 了解产品定位和适用场景 | [产品概览](overview.md) |
| 本地跑通一次演示 | [快速开始](quick-start.md) |
| 查看 Web、TUI、API 分别支持什么 | [能力全览](capabilities.md) |
| 使用图形化工作台 | [Web 工作台指南](guides/web-workbench.md) |
| 使用终端界面 | [TUI 指南](guides/tui.md) |
| 连接自己的数据源 | [数据源指南](guides/data-sources.md) |
| 查看支持的数据源 | [支持的数据源](reference/supported-datasources.md) |
| 了解 API 和集成方式 | [REST API 参考](reference/rest-api.md)、[配置 API 参考](reference/configuration-api.md) 与 [Agent Runtime 参考](reference/agent-runtime.md) |
| 了解系统结构 | [架构概览](architecture/overview.md) |
| 查看开发里程碑和验收条件 | [平台演进路线图](architecture/roadmap.md) |
| 检查安全边界 | [安全说明](security.md) |

## 推荐体验路径

第一次试用建议按下面的顺序阅读：

1. 阅读 [产品概览](overview.md)，确认它解决的问题和能力边界。
2. 按 [快速开始](quick-start.md) 配置模型 API Key，并使用内置 DTC Growth Review 数据源跑通第一个问题。
3. 查看 [能力全览](capabilities.md)，了解 Web 工作台、TUI 和后端 API 的能力覆盖。
4. 根据使用入口选择 [Web 工作台指南](guides/web-workbench.md) 或 [TUI 指南](guides/tui.md)。
5. 需要接入自有数据时，再阅读 [数据源指南](guides/data-sources.md)。

## 文档边界

使用指南介绍当前版本可用的能力。平台演进路线图单独标注面向贡献者的提案和验收条件。内部排期、私有实施计划、协作记录和历史重构日志保留在公开文档之外。

如果你是二次开发或集成方，请优先阅读 `reference/` 和 `architecture/`；如果你只是试用产品，`overview.md`、`quick-start.md`、`capabilities.md` 和 `guides/` 已覆盖主要路径。
