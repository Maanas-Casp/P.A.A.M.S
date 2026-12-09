import os
import json
import uuid
import math
import random
import threading
import time
from datetime import datetime
from typing import Optional, Dict

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from kafka import KafkaProducer
from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv()

KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "kafka:9092")
KAFKA_TOPIC     = os.getenv("KAFKA_TOPIC", "transactions")
FRAUD_FEATURES_TOPIC = os.getenv("FRAUD_FEATURES_TOPIC", "fraud_features")
MONGO_URI = os.getenv("MONGO_URI", "mongodb://mongodb:27017/")
APP_ID          = os.getenv("APP_ID", "ingestion-service-1")
# Rate: one transaction every N seconds (float allowed). Default 0.5
TX_INTERVAL_SEC = float(os.getenv("TX_INTERVAL_SEC", "0.5"))

app = FastAPI(
    title="Fraud Ingestion API",
    version="2.0",
    description="Accepts transactions and publishes to Kafka. Also auto-generates synthetic transactions.",
)

MERCHANTS = [
    "Amazon", "Flipkart", "Uber", "Swiggy", "Zomato",
    "Myntra", "BigBasket", "Paytm Mall", "Netflix", "Airtel",
    "HDFC Bank Transfer", "SBI NEFT", "PhonePe", "Google Pay",
    "Unknown Tech Store", "Foreign ATM", "Overseas Merchant",
]

CURRENCIES = ["INR", "INR", "INR", "USD", "EUR"]  # INR bias

# ──────────────────────────────────────────────
# Kafka producer
# ──────────────────────────────────────────────
def create_producer() -> KafkaProducer:
    """Retry until Kafka is ready (important on container startup)."""
    while True:
        try:
            p = KafkaProducer(
                bootstrap_servers=KAFKA_BOOTSTRAP,
                value_serializer=lambda v: json.dumps(v).encode("utf-8"),
                acks="all",
                linger_ms=5,
                retries=5,
            )
            print(f"[ingestion] Kafka producer connected to {KAFKA_BOOTSTRAP}")
            return p
        except Exception as e:
            print(f"[ingestion] Waiting for Kafka ({e}), retrying in 4 s …")
            time.sleep(4)

producer = create_producer()
mongo_client = MongoClient(MONGO_URI)
feature_collection = mongo_client["fraud_detection"]["features"]


def _make_feature_record(tx: dict) -> dict:
    """Build the features needed by the dashboard and existing fraud model."""
    timestamp = datetime.fromisoformat(tx["timestamp"])
    latitude = math.radians(tx["location"]["lat"])
    longitude = math.radians(tx["location"]["lon"])
    distance = 6371 * 2 * math.asin(math.sqrt(
        math.sin(latitude / 2) ** 2
        + math.cos(latitude) * math.sin(longitude / 2) ** 2
    ))
    amount = float(tx["amount"])
    return {
        "transaction_id": tx["transaction_id"],
        "timestamp": tx["timestamp"],
        "user_id": tx["user_id"],
        "amount": amount,
        "amount_log": math.log1p(amount),
        "currency": tx["currency"],
        "merchant": tx["merchant"],
        "channel": tx["channel"],
        "is_international": tx["is_international"],
        "is_high_value": amount > 1000,
        "hour_of_day": timestamp.hour,
        "day_of_week": ((timestamp.weekday() + 1) % 7) + 1,
        "distance_from_origin_km": round(distance, 2),
        "rapid_fire": tx.get("rapid_fire", False),
        "tx_count_10min": tx.get("tx_count_10min", 1),
        "avg_amount_10min": tx.get("avg_amount_10min", amount),
        "unique_merchants_10min": tx.get("unique_merchants_10min", 1),
    }


def _publish_transaction(tx: dict) -> None:
    """Store chart features and feed the existing prediction consumer."""
    key = str(tx["user_id"]).encode("utf-8")
    feature_record = _make_feature_record(tx)
    feature_collection.replace_one(
        {"transaction_id": tx["transaction_id"]}, feature_record, upsert=True
    )
    producer.send(KAFKA_TOPIC, value=tx, key=key)
    producer.send(FRAUD_FEATURES_TOPIC, value=feature_record, key=key)

# ──────────────────────────────────────────────
# Synthetic transaction generator
# ──────────────────────────────────────────────
def _make_transaction(fraud_hint: bool = False) -> dict:
    ts = datetime.utcnow().isoformat()
    is_intl = random.random() < (0.6 if fraud_hint else 0.1)
    amount  = round(random.uniform(2000.0, 8000.0) if fraud_hint else random.uniform(10.0, 3000.0), 2)
    return {
        "transaction_id": str(uuid.uuid4()),
        "user_id":        random.randint(1, 1000),
        "amount":         amount,
        "currency":       random.choice(CURRENCIES),
        "merchant":       random.choice(MERCHANTS[-4:]) if fraud_hint else random.choice(MERCHANTS[:-4]),
        "timestamp":      ts,
        "location": {
            "lat": round(random.uniform(-90,   90),   6),
            "lon": round(random.uniform(-180, 180),   6),
        },
        "channel":        random.choice(["web", "mobile", "pos"]),
        "is_international": is_intl,
        # These activity signals are passed to the model; ordinary transactions
        # start with a single purchase and the burst generator updates them below.
        "rapid_fire": False,
        "tx_count_10min": 1,
        "avg_amount_10min": amount,
        "unique_merchants_10min": 1,
    }


def _auto_generate():
    """Background thread: continuously push synthetic transactions to Kafka."""
    tx_window = []   # rolling list for rapid-fire simulation
    while True:
        try:
            # ~15 % of the time generate a suspicious transaction
            fraud_hint = random.random() < 0.15
            tx = _make_transaction(fraud_hint=fraud_hint)

            # simulate rapid-fire: same user_id, many transactions quickly
            if random.random() < 0.08:
                uid = tx["user_id"]
                burst_size = random.randint(3, 6)
                for _ in range(burst_size):
                    # Mix expensive and ordinary purchases so alert factors and
                    # the recommended actions are not identical on every burst.
                    rapid_tx = _make_transaction(fraud_hint=random.random() < 0.5)
                    rapid_tx["user_id"] = uid
                    rapid_tx["rapid_fire"] = True
                    rapid_tx["tx_count_10min"] = burst_size
                    rapid_tx["avg_amount_10min"] = rapid_tx["amount"]
                    rapid_tx["unique_merchants_10min"] = random.randint(2, burst_size)
                    _publish_transaction(rapid_tx)
                    time.sleep(0.05)

            _publish_transaction(tx)
        except Exception as e:
            print(f"[auto-gen] error: {e}")
        time.sleep(TX_INTERVAL_SEC)


@app.on_event("startup")
def startup_event():
    t = threading.Thread(target=_auto_generate, daemon=True)
    t.start()
    print(f"[ingestion] Auto-generator started (interval={TX_INTERVAL_SEC}s)")

# ──────────────────────────────────────────────
# REST models
# ──────────────────────────────────────────────
class Location(BaseModel):
    lat: float
    lon: float

class Transaction(BaseModel):
    transaction_id: Optional[str] = None
    user_id:        int
    amount:         float
    currency:       str
    merchant:       str
    timestamp:      str
    location:       Location
    channel:        str
    is_international: bool = False

# ──────────────────────────────────────────────
# Endpoints
# ──────────────────────────────────────────────
@app.get("/")
def root():
    return {"status": "ok", "service": APP_ID}


@app.post("/transaction", status_code=202)
def ingest(tx: Transaction):
    payload: Dict = tx.dict()
    if not payload.get("transaction_id"):
        payload["transaction_id"] = str(uuid.uuid4())
    try:
        payload["avg_amount_10min"] = payload.get("avg_amount_10min") or payload["amount"]
        feature_record = _make_feature_record(payload)
        feature_collection.replace_one(
            {"transaction_id": payload["transaction_id"]}, feature_record, upsert=True
        )
        producer.send(KAFKA_TOPIC, value=payload, key=str(payload["user_id"]).encode("utf-8"))
        future = producer.send(
            FRAUD_FEATURES_TOPIC, value=feature_record,
            key=str(payload["user_id"]).encode("utf-8"),
        )
        meta = future.get(timeout=5)
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Kafka error: {e}")
    return {
        "status":         "queued",
        "topic":          meta.topic,
        "partition":      meta.partition,
        "offset":         meta.offset,
        "transaction_id": payload["transaction_id"],
    }


@app.on_event("shutdown")
def shutdown_event():
    try:
        producer.flush()
        producer.close()
    except Exception:
        pass
