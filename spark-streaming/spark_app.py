import os
import json
from pyspark.sql import SparkSession
from pyspark.sql.functions import (
    col, from_json, hour, dayofweek, log1p, when, udf
)
from pyspark.sql.types import (
    StructType, StructField, StringType, IntegerType,
    DoubleType, BooleanType
)
from pymongo import MongoClient
from math import radians, sin, cos, asin, sqrt

KAFKA_BOOTSTRAP = os.getenv("KAFKA_BOOTSTRAP", "kafka:9092")
KAFKA_TOPIC = os.getenv("KAFKA_TOPIC", "transactions")

MONGO_URI = os.getenv("MONGO_URI", "mongodb://mongodb:27017/")
MONGO_DB = os.getenv("MONGO_DB", "fraud_detection")
MONGO_COLLECTION = os.getenv("MONGO_COLLECTION", "features")

CHECKPOINT_DIR = os.getenv("CHECKPOINT_DIR", "/tmp/spark-checkpoint")

spark = (
    SparkSession.builder
    .appName("fraud-feature-stream")
    .config("spark.sql.shuffle.partitions", "2")
    .getOrCreate()
)

spark.sparkContext.setLogLevel("WARN")

location_schema = StructType([
    StructField("lat", DoubleType()),
    StructField("lon", DoubleType())
])

tx_schema = StructType([
    StructField("transaction_id", StringType()),
    StructField("user_id", IntegerType()),
    StructField("amount", DoubleType()),
    StructField("currency", StringType()),
    StructField("merchant", StringType()),
    StructField("timestamp", StringType()),
    StructField("location", location_schema),
    StructField("channel", StringType()),
    StructField("is_international", BooleanType()),
    StructField("rapid_fire", BooleanType()),
    StructField("tx_count_10min", IntegerType()),
    StructField("avg_amount_10min", DoubleType()),
    StructField("unique_merchants_10min", IntegerType())
])

def haversine(lat, lon):
    try:
        lat, lon = radians(lat), radians(lon)
        a = sin(lat/2)**2 + cos(lat) * sin(lon/2)**2
        return round(6371 * 2 * asin(sqrt(a)), 2)
    except Exception:
        return None

haversine_udf = udf(haversine, DoubleType())

kafka_df = (
    spark.readStream
    .format("kafka")
    .option("kafka.bootstrap.servers", KAFKA_BOOTSTRAP)
    .option("subscribe", KAFKA_TOPIC)
    .option("startingOffsets", "latest")
    .load()
)

parsed = (
    kafka_df
    .selectExpr("CAST(value AS STRING) as json")
    .select(from_json(col("json"), tx_schema).alias("tx"))
    .select("tx.*")
)

features = (
    parsed
    .withColumn("hour_of_day", hour(col("timestamp")))
    .withColumn("day_of_week", dayofweek(col("timestamp")))
    .withColumn("amount_log", log1p(col("amount")))
    .withColumn("is_high_value", when(col("amount") > 1000, True).otherwise(False))
    .withColumn("lat", col("location.lat"))
    .withColumn("lon", col("location.lon"))
    .withColumn("distance_from_origin_km", haversine_udf(col("lat"), col("lon")))
)

final_df = features.select(
    "transaction_id",
    "user_id",
    "amount",
    "amount_log",
    "currency",
    "merchant",
    "channel",
    "is_international",
    "is_high_value",
    "hour_of_day",
    "day_of_week",
    "distance_from_origin_km",
    "rapid_fire",
    "tx_count_10min",
    "avg_amount_10min",
    "unique_merchants_10min"
)

def write_to_mongo(batch_df, batch_id):
    if batch_df.rdd.isEmpty():
        return

    client = MongoClient(MONGO_URI)
    coll = client[MONGO_DB][MONGO_COLLECTION]

    for row in batch_df.toJSON().collect():
        doc = json.loads(row)
        coll.replace_one(
            {"transaction_id": doc["transaction_id"]},
            doc,
            upsert=True
        )

    client.close()

    client.close()

# Write to MongoDB
mongo_query = (
    final_df.writeStream
    .foreachBatch(write_to_mongo)
    .outputMode("update")
    .option("checkpointLocation", f"{CHECKPOINT_DIR}/mongo")
    .start()
)

# Write to Kafka
KAFKA_OUTPUT_TOPIC = "fraud_features"

kafka_query = (
    final_df.selectExpr("CAST(transaction_id AS STRING) AS key", "to_json(struct(*)) AS value")
    .writeStream
    .format("kafka")
    .option("kafka.bootstrap.servers", KAFKA_BOOTSTRAP)
    .option("topic", KAFKA_OUTPUT_TOPIC)
    .option("checkpointLocation", f"{CHECKPOINT_DIR}/kafka")
    .start()
)

print("Spark streaming started - Writing to MongoDB and Kafka")
spark.streams.awaitAnyTermination()
