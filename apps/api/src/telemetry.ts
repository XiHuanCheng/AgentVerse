import { trace } from "@opentelemetry/api";

// Do not export prompts, headers, tool payloads, or credentials.
export async function startTracing(endpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT) {
  if (!endpoint) return;
  const { BasicTracerProvider, BatchSpanProcessor } = await import("@opentelemetry/sdk-trace-base");
  const { OTLPTraceExporter } = await import("@opentelemetry/exporter-trace-otlp-http");
  const provider = new BasicTracerProvider({
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter({ url: endpoint }))]
  });
  if (!trace.setGlobalTracerProvider(provider)) {
    await provider.shutdown();
    throw new Error("Tracer provider already registered");
  }
  return provider;
}
