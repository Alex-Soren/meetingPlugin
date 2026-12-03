FROM python:3.13-slim

ENV PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

RUN pip install --no-cache-dir poetry

# 依赖层（poetry.lock 存在时优先用锁文件）
COPY pyproject.toml poetry.lock* ./
RUN poetry config virtualenvs.create false \
    && poetry install --no-interaction --no-root --without dev

COPY meeting ./meeting

EXPOSE 8000
CMD ["uvicorn", "meeting.main:app", "--host", "0.0.0.0", "--port", "8000"]
