FROM python:3.12-slim
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PY_API_HOST=0.0.0.0 PY_API_PORT=8790 \
    STORAGE_ROOT_DIR=/var/lib/agentverse-python PY_ANALYTICS_ENABLED=0 \
    PY_METADATA_DB_PATH=/var/lib/agentverse-python/metadata/py-workbench.sqlite
WORKDIR /app/services/api-python
COPY services/api-python/requirements-runtime.txt .
RUN --mount=type=secret,id=pipconf,target=/etc/pip.conf \
    pip install --no-cache-dir --timeout=90 --disable-pip-version-check -r requirements-runtime.txt \
    && install -d -o 10001 -g 10001 /var/lib/agentverse-python
COPY services/api-python/app ./app
USER 10001:10001
EXPOSE 8790
HEALTHCHECK --interval=10s --timeout=4s --retries=5 CMD python -c "import os,urllib.request; urllib.request.urlopen('http://127.0.0.1:'+os.environ['PY_API_PORT']+'/health',timeout=3)"
CMD ["python", "-m", "app.main"]
