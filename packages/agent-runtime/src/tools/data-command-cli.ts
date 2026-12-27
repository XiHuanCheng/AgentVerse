/**
 * Private numeric CLI. The caller accepts only the two fixed argument lists below.
 * No application imports, environment, filesystem or database are needed.
 */
const [, , operation, ...args] = process.argv;
const round = (value: number) => Number(value.toFixed(6));

if (operation === "compare" && args.length === 4) {
  const [priorOrders, priorClicks, orders, clicks] = args.map(Number) as [number, number, number, number];
  const priorRate = priorOrders / priorClicks;
  const rate = orders / clicks;
  const expectedOrders = clicks * priorRate;
  process.stdout.write(JSON.stringify({
    previousRatePct: round(100 * priorRate),
    currentRatePct: round(100 * rate),
    rateChangePoints: round(100 * (rate - priorRate)),
    actualOrderChange: orders - priorOrders,
    expectedCurrentOrders: round(expectedOrders),
    trafficEffect: round(expectedOrders - priorOrders),
    conversionEffect: round(orders - expectedOrders)
  }));
} else if (operation === "change" && args.length === 2) {
  const previous = Number(args[0]);
  const current = Number(args[1]);
  process.stdout.write(JSON.stringify({ previous, current, change: round(current - previous) }));
} else {
  process.exitCode = 2;
}
