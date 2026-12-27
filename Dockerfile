FROM node:24-alpine AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/index.html ./
COPY frontend/src ./src
RUN npm run build

FROM python:3.12-slim
LABEL org.opencontainers.image.source="https://github.com/ItsNoted/MediaCore" \
      org.opencontainers.image.description="Mobile-first media management dashboard"
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1 \
    MEDIA_CONTROL_CONTAINER=1 MEDIA_CONTROL_STATE_DIR=/data MEDIA_CONTROL_BOOTSTRAP_DEFAULT=1
WORKDIR /app/backend
COPY backend/requirements.txt .
RUN python -m pip install --no-cache-dir --upgrade pip==26.2.0 \
    && python -m pip install --no-cache-dir -r requirements.txt \
    && python -m pip check \
    && python -m pip uninstall --yes pip \
    && groupadd --gid 10001 mediacore \
    && useradd --uid 10001 --gid mediacore --no-create-home --shell /usr/sbin/nologin mediacore \
    && mkdir /data && chown mediacore:mediacore /data
COPY backend/*.py ./
COPY --from=frontend /build/dist ./dist
USER mediacore
VOLUME ["/data"]
EXPOSE 18875
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s CMD ["python","-c","import urllib.request; urllib.request.urlopen('http://127.0.0.1:18875/api/session',timeout=3).read()"]
CMD ["python","server.py"]
