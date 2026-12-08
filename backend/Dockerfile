FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

WORKDIR /app

# curl is only for the container healthcheck.
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
# Upgrade packaging tools and remove vulnerable preinstalled setuptools artifacts.
RUN python -m pip install --no-cache-dir --upgrade 'pip>=25.0' 'wheel>=0.46.2' \
    && python -m pip install --no-cache-dir --upgrade -r requirements.txt \
    && python -m pip install --no-cache-dir --upgrade 'urllib3>=2.8.0' 'msgpack>=1.1.2' \
    && python -m pip uninstall -y setuptools || true \
    && python -m pip install --no-cache-dir --force-reinstall --no-deps 'setuptools>=78.1.1' \
    && rm -rf /usr/local/lib/python*/ensurepip/_bundled/setuptools-70.3.0* \
    && find /usr/local /usr/lib /usr/share -name '*setuptools-70.3.0*' -exec rm -rf {} + 2>/dev/null || true \
    && ! find /usr/local /usr/lib /usr/share -name '*setuptools-70.3.0*' | grep . \
    && python -c "import setuptools; print('setuptools', setuptools.__version__)"

COPY . .
RUN chmod +x docker-entrypoint.sh \
    && useradd --create-home --shell /bin/false appuser \
    && chown -R appuser:appuser /app

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD curl -fsS "http://127.0.0.1:${PORT:-8000}/api/health" || exit 1

ENTRYPOINT ["./docker-entrypoint.sh"]
