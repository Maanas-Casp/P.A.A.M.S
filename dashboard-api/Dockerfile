FROM frauddetectionsystem-ingestion-service:latest

WORKDIR /app

COPY requirements.txt .
# ingestion-service already has fastapi and uvicorn. 
# We just need to ensure pymongo and pydantic are present (they might be, but let's be safe)
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py .

CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8001"]
