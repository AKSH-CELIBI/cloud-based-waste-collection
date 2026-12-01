import assert from "node:assert/strict";
import test from "node:test";
import { SimulationEngine } from "./engine.js";
import { SEGMENTS_BY_ID } from "./roadNetwork.js";

test("simulates 1000 vehicles along real Mumbai road segments", () => {
  const engine = new SimulationEngine(1000);
  assert.equal(engine.vehicles.length, 1000);

  engine.start();
  for (let i = 0; i < 10; i++) {
    engine.step(0.25);
  }

  const stats = engine.getStats();
  assert.equal(stats.vehicleCount, 1000);
  assert.ok(stats.movingVehicles > 0);
  assert.ok(stats.tickMs < 50, `Expected tickMs < 50ms, got ${stats.tickMs}`);

  // Verify every vehicle sits on valid Mumbai coordinates
  for (const v of engine.vehicles) {
    assert.ok(SEGMENTS_BY_ID[v.segmentId]);
    assert.ok(v.lat >= 19.0 && v.lat <= 19.2);
    assert.ok(v.lng >= 72.8 && v.lng <= 72.9);
  }
});

test("accident and roadblock hazards slow down traffic", () => {
  const engine = new SimulationEngine(100);
  engine.start();
  engine.step(0.5);
  const normalAvg = engine.getStats().avgSpeedKmh;

  engine.rushHour = true;
  engine.densityMode = "high";
  engine.addHazard("accident", "dadar-mahim");
  for (let i = 0; i < 8; i++) engine.step(0.5);
  const rushAvg = engine.getStats().avgSpeedKmh;

  assert.ok(rushAvg < normalAvg, `Expected rushAvg (${rushAvg}) < normalAvg (${normalAvg})`);
});
