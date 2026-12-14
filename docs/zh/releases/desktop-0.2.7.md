# DataLab Windows 桌面版 v0.2.7

这是 AgentVerse 更名前的桌面版发布记录。当前版本的安装和升级步骤见 [AgentVerse Windows 桌面端指南](https://github.com/XiHuanCheng/AgentVerse/blob/main/apps/desktop/README.md)。

## 桌面基础

- 使用 Tauri 2、Rust 和 WebView2 提供 DataLab 窗口。安装包携带 Node.js、网页工作台和 TypeScript API，在 Windows 本机运行。
- 更新应用名称、图标和登录页。默认窗口适配可用工作区，登录后的会话和工作区数据保存在本机，按账号读取。
- 工作台可配置兼容 OpenAI 接口的模型。此批次补充了 DeepSeek 工具调用兼容性和模型服务错误提示，模型凭据由用户在应用内配置。

## 小红书工作台批次

| 批次 | 变更 |
| --- | --- |
| 0.2.2–0.2.4 | 小红书运营入口接入 DataLab 工作区，逐步加入产品档案、找爆款、拆解、改写生成、定稿与发布、回填与评级、诊断与决策，修正生产构建中的工作台样式。 |
| 0.2.5 | 补齐工作流页面之间的操作衔接，并修复拆解标题字段的标签关联。 |
| 0.2.6 | 在本地演示中导入 60,000 条 [ZOZO Open Bandit Dataset](https://research.zozo.com/data.html#open-bandit-dataset) 历史曝光记录，核算点击率并回放投放调整前后的对照。该数据提供曝光与点击，用于历史回放。 |
| 0.2.7 | 「找爆款」接入 Qovia 关键词搜索，读取笔记赞、藏、评，补充作者粉丝数并筛选低粉高赞候选。凭据通过工作区的密钥存储保存，缺失的粉丝数会保留为未知。 |

## 使用和验证

- v0.2.7 在 Windows x64 上构建。源码中的标准 Tauri 打包配置使用独立的 MSI 升级标识。先前本地测试的逐用户升级包由独立的 WiX 构建生成。
- 小红书工作台可用内置演练数据。关键词搜索需配置有效的 Qovia API Key。本地桌面测试使用模拟 API 响应覆盖搜索、筛选和导入，正式接口调用待有效密钥验证。
