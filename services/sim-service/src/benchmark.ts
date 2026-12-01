import { SimulationEngine } from "./engine.js";

for (const count of [100, 500, 1000]) {
  const engine = new SimulationEngine(count);
  engine.start();
  const times: number[] = [];
  for (let i = 0; i < 50; i++) {
    engine.step(0.25);
    times.push(engine.lastTickMs);
  }
  const avgMs = times.reduce((a, b) => a + b, 0) / times.length;
  const maxMs = Math.max(...times);
  const frameBytes = Buffer.byteLength(JSON.stringify(engine.toBatchedFrame()), "utf8");
  const stats = engine.getStats();

  console.log(
    JSON.stringify({
      vehicles: count,
      avgTickMs: Number(avgMs.toFixed(2)),
      maxTickMs: Number(maxMs.toFixed(2)),
      batchedFrameKB: Number((frameBytes / 1024).toFixed(2)),
      moving: stats.movingVehicles,
      stationary: stats.stationaryVehicles,
      avgSpeedKmh: stats.avgSpeedKmh,
    })
  );
}
