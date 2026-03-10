import joblib
import pandas as pd

MODEL_PATH = "fraud_gbt_model.pkl"

# Load trained model
model = joblib.load(MODEL_PATH)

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

def predict_fraud(transaction_features: dict):
    """
    Input: dict with feature values
    Output: fraud prediction + probability
    """

    df = pd.DataFrame([transaction_features])[FEATURES]

    prediction = model.predict(df)[0]
    probability = model.predict_proba(df)[0][1]

    return {
        "fraud_prediction": int(prediction),
        "fraud_probability": round(float(probability), 4)
    }


if __name__ == "__main__":
    sample_transaction = {
        "amount_log": 7.1,
        "hour_of_day": 2,
        "day_of_week": 6,
        "distance_from_origin_km": 1200,
        "is_international": True,
        "tx_count_10min": 5,
        "avg_amount_10min": 1800,
        "unique_merchants_10min": 4,
        "rapid_fire": True
    }

    result = predict_fraud(sample_transaction)
    print("\nPrediction Result:\n", result)
