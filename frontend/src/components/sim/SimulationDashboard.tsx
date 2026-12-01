import {
  Activity,
  AlertTriangle,
  Ban,
  Gauge,
  Pause,
  Play,
  RotateCcw,
  Trash2,
  Zap,
} from "lucide-react";
import type { SimStats, TrafficDensity } from "../../hooks/useTrafficSimulation";

interface SimulationDashboardProps {
  connected: boolean;
  stats: SimStats;
  hazardCount: number;
  lastPayloadBytes: number;
  onCommand: (action: string, payload?: Record<string, unknown>) => void;
  onHazardTrigger?: (type: "accident" | "roadblock") => void;
}

export function SimulationDashboard({
  connected,
  stats,
  hazardCount,
  lastPayloadBytes,
  onCommand,
  onHazardTrigger,
}: SimulationDashboardProps) {
  return (
    <div className="rounded-xl bg-white border border-slate-200 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600" />
            Traffic Simulation Engine (Mumbai Road Network)
          </h3>
          <p className="text-[11px] text-slate-500">
            Batched WebSocket stream · {(lastPayloadBytes / 1024).toFixed(1)} KB/frame · Tick{" "}
            {stats.tickMs} ms
          </p>
        </div>
        <span
          className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
            connected ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-800"
          }`}
        >
          {connected ? "Sim WS Connected" : "Start sim-service (:8081)"}
        </span>
      </div>

      {/* Primary Playback Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onCommand("start")}
          className="rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <Play className="h-3.5 w-3.5" /> Start
        </button>
        <button
          type="button"
          onClick={() => onCommand("pause")}
          className="rounded-lg border border-slate-300 hover:bg-slate-50 px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <Pause className="h-3.5 w-3.5" /> Pause
        </button>
        <button
          type="button"
          onClick={() => onCommand("resume")}
          className="rounded-lg border border-slate-300 hover:bg-slate-50 px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <Play className="h-3.5 w-3.5 text-sky-600" /> Resume
        </button>
        <button
          type="button"
          onClick={() => onCommand("reset", { count: stats.vehicleCount })}
          className="rounded-lg border border-slate-300 hover:bg-slate-50 px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Reset
        </button>

        <div className="h-5 w-px bg-slate-200 mx-1" />

        {/* Vehicle Count Selector */}
        <div className="flex items-center gap-1 text-xs">
          <span className="text-slate-500 mr-1">Vehicles:</span>
          {[100, 500, 1000].map((cnt) => (
            <button
              key={cnt}
              type="button"
              onClick={() => onCommand("configure", { count: cnt })}
              className={`px-2.5 py-1 rounded border font-medium ${
                stats.vehicleCount === cnt
                  ? "bg-slate-900 text-white border-slate-900"
                  : "bg-white text-slate-700 border-slate-300"
              }`}
            >
              {cnt}
            </button>
          ))}
        </div>

        {/* Traffic Density */}
        <div className="flex items-center gap-1 text-xs">
          <span className="text-slate-500 ml-2 mr-1">Density:</span>
          {(["low", "medium", "high"] as TrafficDensity[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => onCommand("configure", { density: d })}
              className={`px-2.5 py-1 rounded border capitalize font-medium ${
                stats.densityMode === d
                  ? "bg-blue-700 text-white border-blue-700"
                  : "bg-white text-slate-700 border-slate-300"
              }`}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* Advanced Controls: Rush Hour, Accident, Roadblock, Speed */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onCommand("configure", { rushHour: !stats.rushHour })}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium flex items-center gap-1.5 ${
            stats.rushHour
              ? "bg-orange-100 border-orange-300 text-orange-900"
              : "bg-white border-slate-300 text-slate-700"
          }`}
        >
          <Zap className="h-3.5 w-3.5" />
          Rush Hour {stats.rushHour ? "ON" : "OFF"}
        </button>

        <button
          type="button"
          onClick={() => {
            onCommand("add_hazard", { hazardType: "accident" });
            onHazardTrigger?.("accident");
          }}
          className="rounded-lg bg-amber-50 border border-amber-300 hover:bg-amber-100 text-amber-900 px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <AlertTriangle className="h-3.5 w-3.5" /> Simulate Accident
        </button>

        <button
          type="button"
          onClick={() => {
            onCommand("add_hazard", { hazardType: "roadblock" });
            onHazardTrigger?.("roadblock");
          }}
          className="rounded-lg bg-red-50 border border-red-300 hover:bg-red-100 text-red-900 px-3 py-1.5 text-xs font-medium flex items-center gap-1"
        >
          <Ban className="h-3.5 w-3.5" /> Simulate Road Block
        </button>

        {hazardCount > 0 && (
          <button
            type="button"
            onClick={() => onCommand("clear_hazards")}
            className="rounded-lg border border-slate-300 hover:bg-slate-50 px-2.5 py-1.5 text-xs flex items-center gap-1 text-slate-600"
          >
            <Trash2 className="h-3.5 w-3.5" /> Clear ({hazardCount})
          </button>
        )}

        <div className="flex items-center gap-2 ml-auto text-xs">
          <Gauge className="h-3.5 w-3.5 text-slate-500" />
          <span className="text-slate-600">Speed: {stats.speedMultiplier}x</span>
          <input
            type="range"
            min="0.5"
            max="5"
            step="0.5"
            value={stats.speedMultiplier}
            onChange={(e) =>
              onCommand("configure", { speedMultiplier: Number(e.target.value) })
            }
            className="w-24 accent-emerald-600"
          />
        </div>
      </div>

      {/* Live Telemetry Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
          <p className="text-[10px] uppercase text-slate-500">Total Vehicles</p>
          <p className="text-base font-bold text-slate-900">{stats.vehicleCount}</p>
        </div>
        <div className="rounded-lg bg-emerald-50/70 border border-emerald-200 p-2.5">
          <p className="text-[10px] uppercase text-emerald-700">Moving</p>
          <p className="text-base font-bold text-emerald-800">{stats.movingVehicles}</p>
        </div>
        <div className="rounded-lg bg-red-50/70 border border-red-200 p-2.5">
          <p className="text-[10px] uppercase text-red-700">Stationary</p>
          <p className="text-base font-bold text-red-800">{stats.stationaryVehicles}</p>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
          <p className="text-[10px] uppercase text-slate-500">Avg Speed</p>
          <p className="text-base font-bold text-slate-900">{stats.avgSpeedKmh} km/h</p>
        </div>
        <div className="rounded-lg bg-amber-50/70 border border-amber-200 p-2.5">
          <p className="text-[10px] uppercase text-amber-700">Congested Roads</p>
          <p className="text-base font-bold text-amber-900">{stats.congestedRoads}</p>
        </div>
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2.5">
          <p className="text-[10px] uppercase text-slate-500">Avg Density</p>
          <p className="text-base font-bold text-slate-900">{stats.avgTrafficDensity}%</p>
        </div>
      </div>
    </div>
  );
}
