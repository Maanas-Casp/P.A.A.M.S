FROM apache/spark:3.5.1

USER root
WORKDIR /app

# Convert CRLF → LF to avoid bash errors
RUN apt-get update && apt-get install -y dos2unix python3 python3-pip && \
    pip3 install pymongo

# Copy & fix Windows line endings
COPY spark_app.py /app/spark_app.py
RUN dos2unix /app/spark_app.py

# Kafka + Mongo packages
ENV SPARK_EXTRA_PACKAGES="\
org.apache.spark:spark-sql-kafka-0-10_2.12:3.5.1,\
org.mongodb.spark:mongo-spark-connector_2.12:10.3.0\
"

# Correct spark-submit path for apache/spark
CMD /opt/spark/bin/spark-submit \
    --master spark://spark-master:7077 \
    --packages ${SPARK_EXTRA_PACKAGES} \
    /app/spark_app.py
