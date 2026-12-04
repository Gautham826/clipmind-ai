# ClipMind AI backend: FastAPI + Whisper + ffmpeg
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1 \
    FFMPEG_PATH=ffmpeg

# ffmpeg: audio extraction for Whisper and YouTube downloads
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# CPU-only PyTorch first: the default package bundles ~2 GB of GPU libraries
# a normal server can't use.
ENV PIP_DEFAULT_TIMEOUT=120 \
    PIP_RETRIES=10
RUN pip install torch --index-url https://download.pytorch.org/whl/cpu

COPY requirements.txt .
# Whisper normally also pulls in "triton" (~290 MB), which only works with
# NVIDIA GPUs. Install Whisper without it, then add its other dependencies.
RUN grep -v -i '^openai-whisper' requirements.txt > /tmp/requirements-nowhisper.txt \
    && pip install -r /tmp/requirements-nowhisper.txt \
    && pip install --no-deps "openai-whisper>=20240930" \
    && pip install more-itertools numba numpy tiktoken tqdm \
    && python -c "import whisper; print('whisper ok')"

COPY . .
# Windows editors can save the script with CRLF line endings, which breaks it on Linux.
RUN sed -i 's/\r$//' docker-entrypoint.sh && chmod +x docker-entrypoint.sh \
    && mkdir -p uploads storage/audio

EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=5s --start-period=60s --retries=5 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health', timeout=4)"

ENTRYPOINT ["./docker-entrypoint.sh"]
