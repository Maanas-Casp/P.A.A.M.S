import json
import random
import time
import uuid
from datetime import datetime

from kafka import KafkaProducer


KAFKA_BOOTSTRAP_SERVERS = "localhost:9092"  
KAFKA_TOPIC = "transactions"


# creates a fake transition 

def create_fake_transaction():

    transaction = {
        "transaction_id": str(uuid.uuid4()),
        "user_id": random.randint(1, 1000),
        "amount": round(random.uniform(1.0, 5000.0), 2),
        "currency": random.choice(["INR", "USD", "EUR"]),
        "merchant": random.choice(
            ["amazon", "flipkart", "uber", "swiggy", "zomato", "myntra", "local_store"]
        ),
        "timestamp": datetime.utcnow().isoformat(),
        "location": {
            "lat": round(random.uniform(-90, 90), 6),
            "lon": round(random.uniform(-180, 180), 6),
        },
        "channel": random.choice(["web", "mobile", "pos"]),
        "is_international": random.choice([True, False]),
    }
    return transaction



def create_kafka_producer():

    producer = KafkaProducer(
        bootstrap_servers=KAFKA_BOOTSTRAP_SERVERS,
        value_serializer=lambda value: json.dumps(value).encode("utf-8"),
        key_serializer=lambda key: str(key).encode("utf-8") if key is not None else None,
        acks="all",
        linger_ms=10,
        retries=3,
    )
    return producer



def run_producer():
    producer = create_kafka_producer()
    print(f"Connected to Kafka at {KAFKA_BOOTSTRAP_SERVERS}, topic '{KAFKA_TOPIC}'")

    try:
        while True:
            transaction = create_fake_transaction()

            key = transaction["user_id"]

            future = producer.send(KAFKA_TOPIC, key=key, value=transaction)

            record_metadata = future.get(timeout=10)

            print(
                f"Sent transaction_id={transaction['transaction_id']} "
                f"to topic={record_metadata.topic}, "
                f"partition={record_metadata.partition}, "
                f"offset={record_metadata.offset}"
            )

            time.sleep(0.5)

    except KeyboardInterrupt:
        print("\nStopping producer due to keyboard interrupt (Ctrl+C)")

    finally:
        print("Flushing and closing producer...")
        producer.flush()
        producer.close()



if __name__ == "__main__":
    run_producer()
