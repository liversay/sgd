#!/bin/bash
# Roles de docs/06-seguridad-rbac.md §8.7. La imagen de PostgreSQL lo ejecuta una sola vez,
# al inicializar un volumen vacío (/docker-entrypoint-initdb.d).
set -euo pipefail

: "${SGD_OWNER_PASSWORD:?Falta SGD_OWNER_PASSWORD}"
: "${SGD_APP_PASSWORD:?Falta SGD_APP_PASSWORD}"

psql --username "${POSTGRES_USER:-postgres}" --dbname postgres --set ON_ERROR_STOP=1 \
  --set owner_password="$SGD_OWNER_PASSWORD" \
  --set app_password="$SGD_APP_PASSWORD" <<'SQL'
CREATE ROLE sgd_owner LOGIN PASSWORD :'owner_password';
CREATE ROLE sgd_app LOGIN PASSWORD :'app_password';
SELECT 'CREATE DATABASE sgd' WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = 'sgd')\gexec
ALTER DATABASE sgd OWNER TO sgd_owner;
SQL
