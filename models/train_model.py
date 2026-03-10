import pandas as pd
import joblib
import json
import os
from pymongo import MongoClient
from sklearn.model_selection import train_test_split
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.metrics import accuracy_score, classification_report, confusion_matrix
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.impute import SimpleImputer

# Configurations
MONGO_URI = os.getenv("MONGO_URI", "mongodb://localhost:27017/")
DB_NAME = "fraud_detection"
COLLECTION_NAME = "features"
MODEL_PATH = "fraud_model.pkl" # Renamed to generic name
METRICS_PATH = "model_metrics.json"

def get_data_from_mongo():
    try:
        client = MongoClient(MONGO_URI)
        collection = client[DB_NAME][COLLECTION_NAME]
        records = list(collection.find({}, {"_id": 0}))
        client.close()
        return pd.DataFrame(records)
    except Exception as e:
        print(f"Error connecting to MongoDB: {e}")
        return pd.DataFrame()

def train():
    df = get_data_from_mongo()
    
    if df.empty:
        print("No data found in MongoDB. Generating dummy data for demonstration...")
        # Dictionary for dummy data
        data = {
            "amount_log": [2.5, 3.0, 4.5, 1.2, 5.0] * 20,
            "hour_of_day": [10, 15, 23, 2, 14] * 20,
            "day_of_week": [1, 3, 6, 7, 2] * 20,
            "distance_from_origin_km": [5, 10, 500, 2000, 2] * 20,
            "is_international": [False, False, False, True, False] * 20,
            "tx_count_10min": [1, 2, 5, 10, 1] * 20,
            "avg_amount_10min": [50, 100, 1000, 500, 60] * 20,
            "unique_merchants_10min": [1, 1, 3, 5, 1] * 20,
            "rapid_fire": [False, False, True, True, False] * 20
        }
        df = pd.DataFrame(data)
        
    print(f"Loaded {len(df)} records")

    # Feature Engineering (Simulating the logic if not present)
    if "fraud" not in df.columns:
        print("Labeling data based on rules...")
        df["fraud"] = (
            (df.get("is_high_value", False) == True) |
            (df["distance_from_origin_km"] > 500) |
            (df["rapid_fire"] == True)
        ).astype(int)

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
    
    # Ensure all features exist
    for feature in FEATURES:
        if feature not in df.columns:
            df[feature] = 0

    X = df[FEATURES]
    y = df["fraud"]

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )

    # Dictionary of classifiers
    classifiers = {
        "GradientBoosting": GradientBoostingClassifier(
            n_estimators=200, learning_rate=0.05, max_depth=4, random_state=42
        ),
        "RandomForest": RandomForestClassifier(
            n_estimators=100, max_depth=10, random_state=42
        )
    }
    
    best_model = None
    best_accuracy = 0
    metrics = {}

    for name, clf in classifiers.items():
        print(f"\nTraining {name}...")
        pipeline = Pipeline([
            ("imputer", SimpleImputer(strategy="mean")), # Handle missing values
            ("scaler", StandardScaler()),
            ("classifier", clf)
        ])
        
        pipeline.fit(X_train, y_train)
        y_pred = pipeline.predict(X_test)
        
        accuracy = accuracy_score(y_test, y_pred)
        print(f"{name} Accuracy: {accuracy * 100:.2f}%")
        
        metrics[name] = {
            "accuracy": round(accuracy, 4),
            "report": classification_report(y_test, y_pred, output_dict=True)
        }
        
        if accuracy >= best_accuracy:
            best_accuracy = accuracy
            best_model = pipeline

    joblib.dump(best_model, MODEL_PATH)
    print(f"\n✅ Best model saved as: {MODEL_PATH}")
    
    with open(METRICS_PATH, "w") as f:
        json.dump(metrics, f, indent=4)
    print(f"✅ Metrics saved to: {METRICS_PATH}")

if __name__ == "__main__":
    train()
