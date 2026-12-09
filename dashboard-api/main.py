import os
import json
from typing import List
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pymongo import MongoClient, DESCENDING
import asyncio

app = FastAPI(title="P.A.A.M.S Dashboard API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

MONGO_URI = os.getenv("MONGO_URI", "mongodb://mongodb:27017/")
DB_NAME   = "fraud_detection"

client = MongoClient(MONGO_URI)
db     = client[DB_NAME]

# ── Stats ──────────────────────────────────────────────────────────────────────
@app.get("/stats")
def get_stats():
    total       = db.transactions.estimated_document_count()
    fraud_count = db.fraud_alerts.count_documents({})
    safe        = max(0, total - fraud_count)

    # simple system load indicator based on recent transaction rate
    recent = db.transactions.count_documents({})
    if recent == 0:
        load = "Idle"
    elif fraud_count / max(total, 1) > 0.3:
        load = "High ⚠️"
    else:
        load = "Normal ✅"

    return {
        "total_transactions": total,
        "safe_transactions":  safe,
        "fraud_alerts":       fraud_count,
        "system_load":        load,
    }

# ── Metrics (real data, bucketed by hour_of_day) ───────────────────────────────
@app.get("/metrics")
def get_metrics():
    """
    Returns 24 hourly buckets using features collection (hour_of_day field).
    Falls back to fraud_alerts for fraud count if features are sparse.
    """
    pipeline = [
        {"$group": {
            "_id":    "$hour_of_day",
            "normal": {"$sum": 1},
        }},
        {"$sort": {"_id": 1}},
    ]
    rows = list(db.features.aggregate(pipeline))

    # Build a 24-slot array
    buckets = {r["_id"]: r["normal"] for r in rows if r["_id"] is not None}

    # Fraud per hour
    fraud_pipeline = [
        {"$group": {
            "_id":   {"$hour": {"$toDate": "$created_at"}},
            "fraud": {"$sum": 1},
        }},
    ]
    fraud_rows = list(db.fraud_alerts.aggregate(fraud_pipeline))
    fraud_buckets = {r["_id"]: r["fraud"] for r in fraud_rows if r["_id"] is not None}

    data = []
    for h in range(24):
        fraud_count = fraud_buckets.get(h, 0)
        total_count = max(buckets.get(h, 0), fraud_count)
        safe_count = max(0, total_count - fraud_count)
        data.append({
            "time": f"{h:02d}:00",
            "normal": safe_count,
            "fraud": fraud_count,
            "total": total_count,
            "fraud_rate_pct": round(100 * fraud_count / total_count, 1) if total_count else 0,
        })

    # If no real data yet, return empty (do NOT fake it)
    return data

# ── Alerts (enriched with merchant, amount, suggestion) ───────────────────────
@app.get("/alerts")
def get_alerts():
    alerts = list(
        db.fraud_alerts.find({}, {"_id": 0}).sort("created_at", DESCENDING).limit(50)
    )
    return alerts

# ── Model metrics ──────────────────────────────────────────────────────────────
MODEL_METRICS_PATHS = [
    "/app/model_metrics.json",
    "model_metrics.json",
    str(Path(__file__).parent.parent / "model_metrics.json"),
]

@app.get("/model-metrics")
def get_model_metrics():
    for p in MODEL_METRICS_PATHS:
        if Path(p).exists():
            with open(p) as f:
                metrics = json.load(f)
                quantum = db.model_runs.find_one({"model": "quantum-fraud-demo"}, {"_id": 0, "model": 0})
                if quantum:
                    metrics["Quantum fidelity-kernel classifier"] = {
                        "kind": "quantum",
                        "accuracy": quantum.get("accuracy", 0),
                        "precision": quantum.get("precision", 0),
                        "recall": quantum.get("recall", 0),
                        "f1": quantum.get("f1", 0),
                        "support": quantum.get("test_rows", 0),
                        "qubits": quantum.get("qubits", 4),
                        "encoded_features": quantum.get("encoded_features", []),
                        "label_source": quantum.get("label_source", "synthetic demo"),
                        "inference": quantum.get("inference", "local simulator"),
                    }
                return metrics
    return {}

# ── WebSocket: push new alerts to connected clients ───────────────────────────
class ConnectionManager:
    def __init__(self):
        self.active: List[WebSocket] = []

    async def connect(self, ws: WebSocket):
        await ws.accept()
        self.active.append(ws)

    def disconnect(self, ws: WebSocket):
        self.active.remove(ws)

    async def broadcast(self, data):
        dead = []
        for ws in self.active:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.active.remove(ws)

manager = ConnectionManager()

@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await manager.connect(ws)
    last_seen_id = None
    try:
        while True:
            # Push newest alert if it's new
            latest = db.fraud_alerts.find_one(
                {}, {"_id": 0}, sort=[("created_at", DESCENDING)]
            )
            if latest:
                key = latest.get("transaction_id")
                if key != last_seen_id:
                    last_seen_id = key
                    await manager.broadcast({"type": "new_alert", "alert": latest})

            # Also push updated stats
            total       = db.transactions.estimated_document_count()
            fraud_count = db.fraud_alerts.count_documents({})
            await ws.send_json({
                "type": "stats",
                "total_transactions": total,
                "safe_transactions":  max(0, total - fraud_count),
                "fraud_alerts":       fraud_count,
            })
            await asyncio.sleep(2)
    except WebSocketDisconnect:
        manager.disconnect(ws)
    except Exception:
        manager.disconnect(ws)
