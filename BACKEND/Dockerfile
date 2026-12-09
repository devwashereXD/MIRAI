FROM python:3.12-slim

WORKDIR /app
COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt

COPY server.py mirai_intelligence.py mirai_nim.py mirai_memory.py mirai_token_optimizer.py mirai_tts.py ./
COPY prompts/ ./prompts/

RUN useradd --system --uid 10001 --create-home mirai \
    && chown -R mirai:mirai /app
USER mirai

EXPOSE 8000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen('http://127.0.0.1:' + os.getenv('PORT', '8000') + '/health', timeout=2)"

CMD ["sh", "-c", "uvicorn server:app --host 0.0.0.0 --port ${PORT:-8000}"]
