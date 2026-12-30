#!/bin/sh
set -eu
umask 077
if [ "${ANALYTICS_DATA_DIR:-}" = /data/analytics ]; then
  if [ -n "${RAILWAY_PROJECT_ID:-}" ] && [ "${RAILWAY_VOLUME_MOUNT_PATH:-}" != /data ]; then
    echo "Analytics volume is not mounted at /data; refusing to store data on ephemeral disk." >&2
    exit 1
  fi
  install -d -m 711 /data
  install -d -o node -g node -m 700 /data/analytics
fi
if [ "${RAILWAY_VOLUME_MOUNT_PATH:-}" = /data ]; then
  install -d -m 711 /data
  install -d -o node -g node -m 700 /data/builds
fi
exec gosu node node server.mjs
