import http from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { SimulationEngine, type TrafficDensity } from "./engine.js";

const PORT = Number(process.env.SIM_PORT || 8081);
const engine = new SimulationEngine(500);
engine.start();

const server = http.createServer((req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "ok", stats: engine.getStats() }));
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server });

function broadcastFrame() {
  if (wss.clients.size === 0) return;
  const payload = JSON.stringify(engine.toBatchedFrame());
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(payload);
    }
  }
}

wss.on("connection", (ws) => {
  ws.send(JSON.stringify(engine.toBatchedFrame()));

  ws.on("message", (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        action?: string;
        count?: number;
        density?: TrafficDensity;
        rushHour?: boolean;
        speedMultiplier?: number;
        hazardType?: "accident" | "roadblock";
        segmentId?: string;
      };

      switch (msg.action) {
        case "start":
          engine.start();
          break;
        case "pause":
          engine.pause();
          break;
        case "resume":
          engine.resume();
          break;
        case "reset":
          engine.reset(msg.count ?? engine.targetCount);
          break;
        case "configure":
          if (msg.count && msg.count !== engine.targetCount) {
            engine.reset(msg.count);
          }
          if (msg.density) engine.densityMode = msg.density;
          if (typeof msg.rushHour === "boolean") engine.rushHour = msg.rushHour;
          if (typeof msg.speedMultiplier === "number") {
            engine.speedMultiplier = Math.max(0.5, Math.min(5, msg.speedMultiplier));
          }
          break;
        case "add_hazard":
          engine.addHazard(msg.hazardType ?? "accident", msg.segmentId);
          break;
        case "clear_hazards":
          engine.clearHazards();
          break;
      }
      broadcastFrame();
    } catch {
      // ignore malformed messages
    }
  });
});

// Physics tick every 250ms, batched WebSocket broadcast every 500ms
let tickCounter = 0;
setInterval(() => {
  if (engine.running) {
    engine.step(0.25);
  }
  tickCounter++;
  if (tickCounter % 2 === 0) {
    broadcastFrame();
  }
}, 250);

server.listen(PORT, () => {
  console.log(`Mumbai Traffic Simulation Service listening on ws://localhost:${PORT}`);
});
