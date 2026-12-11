# DataLab Windows 工作台

Tauri 2 提供桌面窗口，现有 Next.js 页面和 TypeScript API 在本机运行。桌面版使用独立的工作区数据，支持部署者提供默认模型，也支持用户在工作台配置自己的模型。

## 小红书店铺复盘（演练）

登录并选择可用的模型后，点击「新建数据任务 → 小红书店铺复盘（演练）」。发送问题后，Agent 会按需调用工具，诊断内置模拟店铺的支付订单和访客变化，并生成可编辑的复盘报告。确认当前版本后，点击「执行模拟整改」更新演练的模拟推广计划，再通过「查看整改任务」进入「小红书运营」查看素材变更记录。 [查看桌面操作演示](../../README.md#小红书店铺复盘与模拟整改)

## 运行模拟监控

登录后，从数据任务顶部点「运行模拟监控」。对话会根据内置的模拟店铺数据发出预警并生成 HTML 报告。确认采用报告后，可以审核素材变更、执行模拟投流并回放下一周。整个流程只使用本机服务，执行结果随当前账号的会话保存。

## 开发

准备 Windows x64、Node.js 24 x64、Rust MSVC 工具链、Visual Studio C++ 生成工具和 WebView2。首次在仓库根目录执行 `npm install`。

在仓库根目录运行 Web 和 API：

```powershell
npm run dev
```

另开终端，在 `apps/desktop` 运行：

```powershell
npx --yes @tauri-apps/cli@2.13.0 dev
```

窗口默认连接 `127.0.0.1:3000`。如果仓库的 `WEB_PORT` 使用其他端口，在第二个终端先设置 `$env:DATAFOUNDRY_DESKTOP_WEB_PORT = "<WEB_PORT>"`。

## 构建安装包

在 `apps/desktop` 运行：

```powershell
npx --yes @tauri-apps/cli@2.13.0 build --config src-tauri/tauri.release.conf.json
```

构建命令会准备 Windows Node.js、Next.js 和 API 的运行文件，并生成 MSI 安装包。默认产物目录是 `src-tauri/target/release/bundle/msi`。

安装后直接打开 DataLab。首次启动会用 Windows 自带的 `tar.exe` 解包运行环境。进入工作台后，注册本地账号，把页面提供的验证码粘贴到验证框，再登录并配置模型。应用使用本机回环端口 `48786` 和 `48787`。工作区和启动日志位于 `%LOCALAPPDATA%\io.github.datagallery-lab.datafoundry`。

## 提供默认模型

在启动 DataLab 的环境中设置 `LLM_PROVIDER=openai-compatible`、`LLM_BASE_URL=https://api.deepseek.com/v1` 和 `LLM_MODEL=deepseek-flash`，并通过本机部署环境提供 `LLM_API_KEY`。登录后，每个账号都可使用「DeepSeek V4.1 Flash」，已有可用模型仍可选择。API 密钥由部署环境提供，安装包可独立构建和分发。

若已在 WorkBuddy 配置自己的 DeepSeek Flash API，可以在启动 DataLab 前，将 `WORKBUDDY_MODEL_CONFIG` 设为该自定义 `models.json` 的绝对路径。API 读取其中的模型 ID、HTTPS `/chat/completions` 地址和 `apiKey`。`apiKey` 可以是部署环境中的 `${DEEPSEEK_API_KEY}` 引用。部署环境已有 `LLM_API_KEY` 时优先使用 `LLM_*` 配置。
