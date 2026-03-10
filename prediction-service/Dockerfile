FROM frauddetectionsystem-ingestion-service:latest

WORKDIR /app

COPY requirements.txt .
# Install additional dependencies for prediction (scikit-learn, pandas, etc.)
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py .
# Copy the model file. In production, this might come from a model registry.
# For now, we assume the model is mounted or copied in the build context.
# We will handle model loading dynamically or expect it to be mounted.

CMD ["python", "app.py"]
