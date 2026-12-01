"""Self-hosted WebSocket GPS hub for Laptop 3 (replaces AWS API Gateway WS + DynamoDB)."""

from __future__ import annotations

import json
import logging
import time
from collections import defaultdict

from fastapi import APIRouter, Query, WebSocket, WebSocketDisconnect

logger = logging.getLogger(__name__)

router = APIRouter(tags=["websocket gps"])


class _GpsConnectionManager:
    def __init__(self) -> None:
        self._channels: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, channel: str, ws: WebSocket) -> None:
        await ws.accept()
        self._channels[channel].add(ws)

    def disconnect(self, channel: str, ws: WebSocket) -> None:
        conns = self._channels.get(channel)
        if not conns:
            return
        conns.discard(ws)
        if not conns:
            self._channels.pop(channel, None)

    async def broadcast(self, channel: str, payload: dict[str, object]) -> None:
        message = json.dumps(payload)
        dead: list[WebSocket] = []
        for ws in list(self._channels.get(channel, set())):
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(channel, ws)


manager = _GpsConnectionManager()


@router.websocket("/ws/gps")
async def gps_websocket(
    websocket: WebSocket,
    channel: str = Query(default="vehicle:all"),
) -> None:
    """Subscribe to live vehicle GPS updates or publish driver GPS pings."""
    await manager.connect(channel, websocket)
    try:
        while True:
            raw = await websocket.receive_text()
            try:
                data = json.loads(raw)
            except json.JSONDecodeError:
                continue
            if data.get("action") == "gps" and data.get("vehicle_id"):
                vehicle_id = str(data["vehicle_id"])
                broadcast_payload: dict[str, object] = {
                    "type": "gps",
                    "vehicle_id": vehicle_id,
                    "lat": data.get("lat"),
                    "lng": data.get("lng"),
                    "speed": data.get("speed"),
                    "heading": data.get("heading"),
                    "ts": int(time.time() * 1000),
                }
                target_channel = f"vehicle:{vehicle_id}"
                await manager.broadcast(target_channel, broadcast_payload)
                if channel != target_channel:
                    await manager.broadcast(channel, broadcast_payload)
    except WebSocketDisconnect:
        manager.disconnect(channel, websocket)
    except Exception as exc:
        logger.warning("WebSocket error on channel %s: %s", channel, exc)
        manager.disconnect(channel, websocket)
