FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app/services/worker-python
COPY services/worker-python/requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
RUN apt-get update \
    && apt-get install -y --no-install-recommends fonts-dejavu-core fonts-ipafont-gothic fonts-tlwg-loma-ttf libfribidi0 \
    && rm -rf /var/lib/apt/lists/*
COPY apps/web/public/marketing/*.webp /app/apps/web/public/marketing/
COPY services/worker-python/*.py ./
USER 10001:10001
CMD ["python", "worker.py"]
