import os
import json
import joblib
import pandas as pd
from kafka import KafkaConsumer
from pymongo import MongoClient
from quantum_classifier import QuantumKernelFraudModel

# Configuration
KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "kafka:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "fraud_features")
GROUP_ID = os.getenv("GROUP_ID", "prediction-group")

MONGO_URI = os.getenv("MONGO_URI", "mongodb://mongodb:27017/")
DB_NAME = "fraud_detection"
COLLECTION_NAME = "fraud_alerts"

MODEL_PATH = os.getenv("MODEL_PATH", "/app/models/fraud_model.pkl")

# Load Model
print(f"Loading model from {MODEL_PATH}...")
try:
    model = joblib.load(MODEL_PATH)
    print("Model loaded successfully.")
except Exception as e:
    print(f"CRITICAL: Failed to load model: {e}")
    model = None

# MongoDB Connection
client = MongoClient(MONGO_URI)
collection = client[DB_NAME][COLLECTION_NAME]
model_runs = client[DB_NAME]["model_runs"]

# The quantum score is a real inference input to the demo's blended decision,
# but its training labels are synthetic. Keep this caveat visible in the UI.
quantum_model = QuantumKernelFraudModel()
quantum_metrics = {key: value for key, value in quantum_model.metrics.items() if key != "model"}
model_runs.delete_many({"model": quantum_model.metrics["model"]})
model_runs.replace_one(
    {"model": "quantum-fraud-demo"},
    {"model": "quantum-fraud-demo", **quantum_metrics},
    upsert=True,
)
print(f"Quantum classifier ready: {quantum_model.metrics}")

# Kafka Consumer - with retry loop
import time
consumer = None
while not consumer:
    try:
        consumer = KafkaConsumer(
            KAFKA_TOPIC,
            bootstrap_servers=KAFKA_BOOTSTRAP,
            auto_offset_reset="latest",
            enable_auto_commit=True,
            group_id=GROUP_ID,
            value_deserializer=lambda x: json.loads(x.decode("utf-8"))
        )
        print("Successfully connected to Kafka!")
    except Exception as e:
        print(f"Waiting for Kafka ({e})... retrying in 5 seconds.")
        time.sleep(5)

print(f"Listening for features on '{KAFKA_TOPIC}'...")

FEATURES = [
    "amount_log",
    "hour_of_day",
    "day_of_week",
    "distance_from_origin_km",
    "is_international",
    "tx_count_10min",
    "avg_amount_10min",
    "unique_merchants_10min",
    "rapid_fire"
]

for message in consumer:
    try:
        data = message.value
        transaction_id = data.get("transaction_id")
        
        if not model:
            print("Model not available, skipping prediction.")
            continue

        # Prepare features for prediction
        # Ensure we have all features in the correct order
        features_dict = {k: data.get(k, 0) for k in FEATURES}
        df = pd.DataFrame([features_dict])
        
        # Predict
        classical_probability = float(model.predict_proba(df)[0][1])
        quantum_probability = quantum_model.predict_probability(features_dict)
        # Equal-weight blend for a transparent demo. This is not a calibrated
        # production threshold; the dashboard exposes both component scores.
        probability = (classical_probability + quantum_probability) / 2
        prediction = int(probability >= 0.5)
        
        # Log if fraud
        if prediction == 1:
            print(f"🚨 FRAUD DETECTED! ID: {transaction_id}, Prob: {probability:.4f}")
            
            # Identify Risk Factors & Suggestions
            risk_factors = []
            suggestions = []
            
            if data.get("is_high_value") or data.get("amount", 0) > 1000:
                risk_factors.append("High Value Transaction")
                suggestions.append("Verify customer identity via 2FA or call.")
                
            if data.get("rapid_fire"):
                risk_factors.append("Rapid Fire Transactions")
                suggestions.append("Temporarily block card and request user confirmation.")
                
            if data.get("distance_from_origin_km", 0) > 500:
                risk_factors.append("Distant Location")
                suggestions.append("Check if user has travel notice or login from new device.")
                
            if data.get("is_international"):
                risk_factors.append("International Transaction")
                suggestions.append("Flag for manual review if user history is domestic.")

            if not risk_factors:
                risk_factors.append("General Suspicion")
                suggestions.append("Standard manual review recommended.")

            alert = {
                "transaction_id": transaction_id,
                "user_id": data.get("user_id"),
                "amount": data.get("amount"),
                "merchant": data.get("merchant"),
                "timestamp": data.get("timestamp"), # Original timestamp
                "fraud_probability": probability,
                "classical_fraud_probability": classical_probability,
                "quantum_fraud_probability": quantum_probability,
                "decision_method": "50/50 classical + quantum-kernel demo blend",
                "risk_factors": risk_factors,
                "suggestion": " ".join(suggestions),
                "created_at": pd.Timestamp.now().isoformat()
            }
            
            collection.replace_one(
                {"transaction_id": transaction_id},
                alert,
                upsert=True
            )
        else:
            # Optional: Log safe transactions too or just ignore
            pass
            
    except Exception as e:
        print(f"Error processing message: {e}")
