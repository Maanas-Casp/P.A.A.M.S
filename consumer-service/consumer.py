from kafka import KafkaConsumer
from pymongo import MongoClient
import json


KAFKA_BOOTSTRAP_SERVERS = "kafka:9092"
KAFKA_TOPIC = "transactions"
GROUP_ID = "fraud-consumer-group"

MONGO_URI = "mongodb://mongodb:27017/"
MONGO_DB = "fraud_detection"
MONGO_COLLECTION = "transactions"



mongo_client = MongoClient(MONGO_URI)
db = mongo_client[MONGO_DB]
collection = db[MONGO_COLLECTION]



import time
consumer = None
while not consumer:
    try:
        consumer = KafkaConsumer(
            KAFKA_TOPIC,
            bootstrap_servers=KAFKA_BOOTSTRAP_SERVERS,
            auto_offset_reset="earliest",
            enable_auto_commit=True,
            group_id=GROUP_ID,
            value_deserializer=lambda value: json.loads(value.decode("utf-8")),
        )
        print("Successfully connected to Kafka!")
    except Exception as e:
        print(f"Waiting for Kafka ({e})... retrying in 5 seconds.")
        time.sleep(5)


print(f"Listening to Kafka topic '{KAFKA_TOPIC}'...")

try:
    for message in consumer:
        transaction = message.value

        collection.insert_one(transaction)

        print(f"Stored transaction in MongoDB: {transaction}")

except KeyboardInterrupt:
    print("\nStopping consumer...")

finally:
    consumer.close()
    mongo_client.close()
