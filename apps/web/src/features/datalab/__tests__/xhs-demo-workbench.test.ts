import { expect, it } from "vitest";
import {
  createDemoXhsWorkbench,
  isDemoXhsMetricSource,
  XHS_DEMO_RECTIFICATION_PRODUCT_ID,
} from "../components/xhs-demo-workbench";
import { hasXhsBreakdown, hasXhsDraft } from "../components/xhs-workflow";

const now = new Date("2026-12-09T16:30:00Z");

it("provides linked records for every stage for all demo products", () => {
  const { state } = createDemoXhsWorkbench(now);
  expect(state.activeProductId).toBe("demo-commuter-bottle");
  expect(new Set(state.runs.map((run) => run.id)).size).toBe(state.runs.length);

  for (const product of state.products) {
    const samples = state.samples.filter((sample) => sample.productId === product.id);
    const runs = state.runs.filter((run) => samples.some((sample) => sample.id === run.sampleId));
    const historical = runs.filter((run) => isDemoXhsMetricSource(run.metricSource));
    const operational = runs.filter((run) => !run.metricSource);
    const awaitingBackfill = operational.filter((run) => run.publication.state === "published" && !run.metrics);

    expect(samples.some((sample) => sample.status === "candidate")).toBe(true);
    expect(samples.some((sample) => sample.status === "selected"
      && !historical.some((run) => run.sampleId === sample.id)
      && !hasXhsBreakdown(operational.find((run) => run.id === sample.id)))).toBe(true);
    expect(operational.some((run) => hasXhsBreakdown(run))).toBe(true);
    expect(operational.some((run) => hasXhsDraft(run) && run.publication.state !== "published")).toBe(true);
    expect(historical).toHaveLength(5);
    expect(historical.some((run) => run.metrics && run.decision === "pending")).toBe(true);
    expect(awaitingBackfill).toHaveLength(1);
    expect(operational.find((run) => run.id === awaitingBackfill[0]?.sampleId)?.publication.state).toBe("finalized");
    expect(awaitingBackfill[0]?.publication).toMatchObject({
      publishedOn: "2026-12-03",
      url: "",
      checks: { experience: true, claims: true, originality: true },
    });
  }
});

it("links the rectification example to the same simulated shop, product and creative", () => {
  const { state } = createDemoXhsWorkbench(now);
  const product = state.products.find(({ id }) => id === XHS_DEMO_RECTIFICATION_PRODUCT_ID);
  const run = state.runs.find(({ id }) => id === `${XHS_DEMO_RECTIFICATION_PRODUCT_ID}-sample-6-awaiting-backfill`);
  const sample = state.samples.find(({ id }) => id === run?.sampleId);

  expect(product).toMatchObject({ name: "轻量通勤包（演示）", evidence: expect.stringContaining("山径日用店的模拟产品") });
  expect(sample).toMatchObject({ productId: product?.id, status: "selected", coverText: "通勤装载实测" });
  expect(run).toMatchObject({ draft: { title: "通勤装载实测" }, publication: { state: "published" }, metrics: null });
  expect(run?.metricSource).toBeUndefined();
});
