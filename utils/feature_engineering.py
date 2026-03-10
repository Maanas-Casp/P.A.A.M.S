from math import radians, sin, cos, asin, sqrt
from datetime import datetime
import math


def haversine(lat1, lon1, lat2=0.0, lon2=0.0):
    try:
        lon1, lat1, lon2, lat2 = map(radians, [lon1, lat1, lon2, lat2])
        dlon = lon2 - lon1
        dlat = lat2 - lat1
        a = sin(dlat/2)**2 + cos(lat1) * cos(lat2) * sin(dlon/2)**2
        c = 2 * asin(sqrt(a))
        return round(6371 * c, 2)
    except Exception:
        return None


def build_features(tx: dict) -> dict:
    ts = datetime.fromisoformat(tx["timestamp"].replace("Z", "+00:00"))

    features = {
        "transaction_id": tx["transaction_id"],
        "user_id": tx["user_id"],
        "amount": tx["amount"],
        "amount_log": round(math.log1p(tx["amount"]), 4),
        "currency": tx["currency"],
        "merchant": tx["merchant"],
        "channel": tx["channel"],
        "is_international": tx["is_international"],
        "hour_of_day": ts.hour,
        "day_of_week": ts.weekday(),
        "is_high_value": tx["amount"] > 1000,
        "lat": tx["location"]["lat"],
        "lon": tx["location"]["lon"],
        "distance_from_origin_km": haversine(
            tx["location"]["lat"],
            tx["location"]["lon"]
        )
    }

    return features
