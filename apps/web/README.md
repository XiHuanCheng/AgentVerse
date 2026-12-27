# AgentVerse Web

The Next.js frontend for the AgentVerse cross-border commerce workspace. The home page opens general chat. DataLab contains data analysis, store operations and data chat history.

## Local development

Follow the [repository setup guide](../../README.md) to install dependencies and configure `.env` and `apps/web/.env.local`. From the repository root, start the web app and API together.

```bash
npm run dev
```

If the API is already running, use `npm run dev:web` to start only the frontend. The development server proxies API requests to `API_PROXY_TARGET`.

Open [AgentVerse](http://127.0.0.1:3000/) or go directly to [DataLab](http://127.0.0.1:3000/data-tasks). Use the same host configured in `AUTH_PUBLIC_BASE_URL`.

[Web 工作台指南](../../docs/zh/guides/web-workbench.md) · [快速开始](../../docs/zh/quick-start.md)

## Module boundaries

Both routes mount `src/workbench/WorkbenchApp.tsx`. The workbench owns identity, locale, navigation, shared chat controls and layout. The DataLab session provider stays mounted across hash changes to preserve open conversations. The TUI also uses `src/app/data-tasks/workspace-layout.ts` via its existing symbolic link.

Each of `src/features/{chat,plane,guide,marketing,bizpilot,datalab}` exposes its public entry in `index.ts`. Import other modules through their public entries. Keep private views and state inside the owning feature. Browser and API code share transport types through [the contracts package](../../packages/contracts).

From the repository root run `npm run check:boundaries` to check imports. To test one module, run `npm run test:web -- src/features/marketing` and substitute the desired directory. Navigation and cross-module history tests live in `src/workbench`.
