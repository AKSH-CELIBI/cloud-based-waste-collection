"""API Gateway WebSocket Lambda: handles $connect, $disconnect, subscribe, and gps."""
from __future__ import annotations

import json
import os
import time
from typing import Any

import boto3

POSITIONS_TABLE = os.environ.get("DYNAMODB_POSITIONS_TABLE", "vehicle_positions")
CONNECTIONS_TABLE = os.environ.get("DYNAMODB_WS_TABLE", "ws_connections")


def lambda_handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    rc = event["requestContext"]
    route_key = rc["routeKey"]
    conn_id = rc["connectionId"]
    domain = rc.get("domainName", "")
    stage = rc.get("stage", "prod")

    ddb = boto3.resource("dynamodb")
    conn_table = ddb.Table(CONNECTIONS_TABLE)

    if route_key == "$connect":
        qs = event.get("queryStringParameters") or {}
        channel = qs.get("channel", "global")
        conn_table.put_item(
            Item={
                "connection_id": conn_id,
                "channel": channel,
                "ttl": int(time.time()) + 7200,
            }
        )
        return {"statusCode": 200, "body": "connected"}

    if route_key == "$disconnect":
        conn_table.delete_item(Key={"connection_id": conn_id})
        return {"statusCode": 200, "body": "disconnected"}

    body = json.loads(event.get("body") or "{}")
    action = body.get("action")

    if action == "sim_batch":
        # Batched civilian vehicle frame from Node.js sim-service (isolated from Postgres)
        stats = body.get("stats", {})
        print(
            json.dumps(
                {
                    "_aws": {
                        "Timestamp": int(time.time() * 1000),
                        "CloudWatchMetrics": [
                            {
                                "Namespace": "WasteCloud/Simulation",
                                "Dimensions": [["Environment"]],
                                "Metrics": [
                                    {"Name": "ActiveVehicles", "Unit": "Count"},
                                    {"Name": "SimTickMs", "Unit": "Milliseconds"},
                                ],
                            }
                        ],
                    },
                    "Environment": os.environ.get("APP_ENV", "prod"),
                    "ActiveVehicles": stats.get("vehicleCount", 0),
                    "SimTickMs": stats.get("tickMs", 0),
                }
            )
        )
        if domain:
            apigw = boto3.client(
                "apigatewaymanagementapi",
                endpoint_url=f"https://{domain}/{stage}",
            )
            subs = conn_table.query(
                IndexName="channel-index",
                KeyConditionExpression="channel = :ch",
                ExpressionAttributeValues={":ch": "sim:global"},
            ).get("Items", [])
            payload = json.dumps(body).encode()
            for sub in subs:
                try:
                    apigw.post_to_connection(ConnectionId=sub["connection_id"], Data=payload)
                except Exception:
                    conn_table.delete_item(Key={"connection_id": sub["connection_id"]})
        return {"statusCode": 200, "body": "sim_batch_broadcast"}

    if action == "gps":
        vehicle_id = str(body["vehicle_id"])
        ts = int(time.time() * 1000)
        pos_table = ddb.Table(POSITIONS_TABLE)
        pos_table.put_item(
            Item={
                "vehicle_id": vehicle_id,
                "ts": ts,
                "lat": str(body["lat"]),
                "lng": str(body["lng"]),
                "speed": str(body.get("speed", 0)),
                "heading": str(body.get("heading", 0)),
                "ttl": int(time.time()) + 7 * 86400,
            }
        )

        # Fan-out to subscribers of vehicle:<vehicle_id>
        if domain:
            apigw = boto3.client(
                "apigatewaymanagementapi",
                endpoint_url=f"https://{domain}/{stage}",
            )
            subs = conn_table.query(
                IndexName="channel-index",
                KeyConditionExpression="channel = :ch",
                ExpressionAttributeValues={":ch": f"vehicle:{vehicle_id}"},
            ).get("Items", [])
            payload = json.dumps(
                {
                    "type": "gps",
                    "vehicle_id": vehicle_id,
                    "lat": body["lat"],
                    "lng": body["lng"],
                    "ts": ts,
                }
            ).encode()
            for sub in subs:
                try:
                    apigw.post_to_connection(ConnectionId=sub["connection_id"], Data=payload)
                except Exception:
                    conn_table.delete_item(Key={"connection_id": sub["connection_id"]})

    return {"statusCode": 200, "body": "ok"}
