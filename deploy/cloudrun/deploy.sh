#!/usr/bin/env bash
# Despliega la API y la web en Cloud Run, y aplica las migraciones con un job.
# La web reenvía /api/* a la API, así que todo se usa desde la URL de la web (sin dominio propio).
# Uso (desde la raíz del repo, con gcloud autenticado):  ./deploy/cloudrun/deploy.sh
# Comandos de Django en producción:  ./deploy/cloudrun/deploy.sh manage <comando> [args...]
#   ej.  ./deploy/cloudrun/deploy.sh manage bootstrap_demo
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CONFIG="$ROOT/deploy/cloudrun/cloudrun.env"
[ -f "$CONFIG" ] || { echo "Falta $CONFIG (copiar cloudrun.env.example)"; exit 1; }
set -a; . "$CONFIG"; set +a
for var in GCP_PROJECT GCP_REGION DJANGO_SECRET_KEY DATABASE_URL; do
  [ -n "${!var:-}" ] || { echo "Falta $var en cloudrun.env"; exit 1; }
done

GC="gcloud --project=$GCP_PROJECT --quiet"
# En Git Bash (Windows), gcloud necesita rutas de Windows (C:\...) y no /c/... o /tmp/...
p() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else echo "$1"; fi; }
REPO="$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/farmacia"
JOB=farmacia-manage

APP_VERSION="${APP_VERSION:-1}"
# Secreto entre la web y la API para que la API confíe en la IP del visitante que envía el proxy.
PROXY_SECRET="$(printf '%s' "proxy:$DJANGO_SECRET_KEY" | sha256sum | cut -c1-48)"

ENV_FILE="$(mktemp)"; trap 'rm -f "$ENV_FILE"' EXIT
cat > "$ENV_FILE" <<YAML
DJANGO_SETTINGS_MODULE: config.settings.production
APP_VERSION: "$APP_VERSION"
DJANGO_SECRET_KEY: "$DJANGO_SECRET_KEY"
DJANGO_DEBUG: "false"
DJANGO_HTTPS: "true"
DJANGO_ALLOWED_HOSTS: ".run.app"
CSRF_TRUSTED_ORIGINS: "https://*.run.app"
DATABASE_URL: "$DATABASE_URL"
POSTGRES_SSLMODE: require
REDIS_URL: ""
CORS_ALLOWED_ORIGINS: ""
JWT_COOKIE_SECURE: "true"
JWT_COOKIE_SAMESITE: Lax
JWT_COOKIE_DOMAIN: ""
USE_S3: "false"
DRF_NUM_PROXIES: "1"
TRUSTED_PROXY_SECRET: "$PROXY_SECRET"
YAML

if [ "${1:-}" = "manage" ]; then
  shift
  ARGS="$(IFS=,; echo "manage.py,$*")"
  $GC run jobs execute "$JOB" --region="$GCP_REGION" --args="$ARGS" --wait
  exit 0
fi

# La primera vez habilita las APIs y crea el repositorio de imágenes. GitHub Actions lo salta
# (DEPLOY_SKIP_SETUP=1) porque ya existen y su cuenta de servicio no tiene permiso para crearlos.
if [ -z "${DEPLOY_SKIP_SETUP:-}" ]; then
  echo "==> Habilitando APIs"
  $GC services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

  if ! $GC artifacts repositories describe farmacia --location="$GCP_REGION" >/dev/null 2>&1; then
    echo "==> Creando repositorio de imágenes"
    $GC artifacts repositories create farmacia --repository-format=docker --location="$GCP_REGION"
  fi
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
echo "==> Construyendo imágenes ($TAG) con Cloud Build"
$GC builds submit "$(p "$ROOT")" --config="$(p "$ROOT/deploy/cloudrun/cloudbuild.yaml")" \
  --substitutions="_REPO=$REPO,_TAG=$TAG,_APP_VERSION=$APP_VERSION"

echo "==> Migraciones"
$GC run jobs deploy "$JOB" --region="$GCP_REGION" --image="$REPO/api:$TAG" \
  --env-vars-file="$(p "$ENV_FILE")" --command=python --args=manage.py,migrate,--noinput \
  --max-retries=0 --task-timeout=600s
$GC run jobs execute "$JOB" --region="$GCP_REGION" --wait

echo "==> Catálogo base (solo si está vacío)"
$GC run jobs execute "$JOB" --region="$GCP_REGION" --args=manage.py,load_base_catalog,--if-empty --wait

echo "==> API"
$GC run deploy farmacia-api --region="$GCP_REGION" --image="$REPO/api:$TAG" --port=8000 \
  --env-vars-file="$(p "$ENV_FILE")" --allow-unauthenticated --memory=512Mi --cpu=1 \
  --min-instances=0 --max-instances="${API_MAX_INSTANCES:-2}" \
  --command=gunicorn \
  --args="config.wsgi:application,--bind,0.0.0.0:8000,--workers,${GUNICORN_WORKERS:-2},--timeout,60,--access-logfile,-"

API_URL="$($GC run services describe farmacia-api --region="$GCP_REGION" --format='value(status.url)')"

echo "==> Web (reenvía /api a $API_URL)"
$GC run deploy farmacia-web --region="$GCP_REGION" --image="$REPO/web:$TAG" --port=3000 \
  --set-env-vars="API_PROXY_TARGET=$API_URL,API_PROXY_SECRET=$PROXY_SECRET" --allow-unauthenticated --memory=512Mi --cpu=1 --min-instances=0 --max-instances=2

echo
echo "Listo. Abrir la aplicación en:"
$GC run services describe farmacia-web --region="$GCP_REGION" --format='value(status.url)'

