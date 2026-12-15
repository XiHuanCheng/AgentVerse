# AgentVerse Documentation

AgentVerse is a workspace for cross-border ecommerce teams. Start a general conversation on the home screen or open DataLab for analytics, simulated store operations and Xiaohongshu workflows. These guides cover setup, data connections and how to check the results of an analysis.

These docs are for product trials, customer demos, open-source visitors, and integration developers. Public documentation is available in English and Chinese.

## Start here

| Goal | Recommended reading |
| --- | --- |
| Understand product positioning and use cases | [Product overview](overview.md) |
| Run a local demo end to end | [Quick start](quick-start.md) |
| See what Web, TUI, and API support | [Capabilities](capabilities.md) |
| Use the graphical workbench | [Web workbench guide](guides/web-workbench.md) |
| Use the terminal interface | [TUI guide](guides/tui.md) |
| Connect your own data sources | [Data sources guide](guides/data-sources.md) |
| Browse supported data sources | [Supported data sources](reference/supported-datasources.md) |
| Learn about APIs and integration | [REST API reference](reference/rest-api.md), [Configuration API reference](reference/configuration-api.md), and [Agent Runtime reference](reference/agent-runtime.md) |
| Understand system structure | [Architecture overview](architecture/overview.md) |
| Review milestones and acceptance criteria | [Platform roadmap](architecture/roadmap.md) |
| Review security boundaries | [Security](security.md) |

## Recommended path

For a first trial, read in this order:

1. Read [Product overview](overview.md) to confirm the problem space and capability boundaries.
2. Follow [Quick start](quick-start.md) to configure a model API key and run your first question against the built-in DTC Growth Review data source.
3. Read [Capabilities](capabilities.md) to see coverage across Web, TUI, and backend API.
4. Choose [Web workbench guide](guides/web-workbench.md) or [TUI guide](guides/tui.md) based on your entry point.
5. When you need your own data, read [Data sources guide](guides/data-sources.md).

## Documentation scope

The user guides cover features available in the current release. The platform roadmap labels proposals and acceptance criteria for contributors separately. Keep internal schedules, private implementation plans, collaboration records and historical refactor logs outside the public documentation.

If you are extending or integrating the product, start with `reference/` and `architecture/`. If you are just trying the product, `overview.md`, `quick-start.md`, `capabilities.md`, and `guides/` cover the main paths.
