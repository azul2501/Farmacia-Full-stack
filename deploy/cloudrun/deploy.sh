#!/usr/bin/env bash
# Despliega la API y la web en Cloud Run, y aplica las migraciones con un job.
# Uso (desde la raíz del repo, con gcloud autenticado):  ./deploy/cloudrun/deploy.sh
# Comandos de Django en producción:  ./deploy/cloudrun/deploy.sh manage <comando> [args...]
#   ej.  ./deploy/cloudrun/deploy.sh manage bootstrap_demo
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CONFIG="$ROOT/deploy/cloudrun/cloudrun.env"
[ -f "$CONFIG" ] || { echo "Falta $CONFIG (copiar cloudrun.env.example)"; exit 1; }
set -a; . "$CONFIG"; set +a
for var in GCP_PROJECT GCP_REGION APP_DOMAIN API_DOMAIN JWT_COOKIE_DOMAIN DJANGO_SECRET_KEY DATABASE_URL; do
  [ -n "${!var:-}" ] || { echo "Falta $var en cloudrun.env"; exit 1; }
done

GC="gcloud --project=$GCP_PROJECT --quiet"
REPO="$GCP_REGION-docker.pkg.dev/$GCP_PROJECT/farmacia"
JOB=farmacia-manage

ENV_FILE="$(mktemp)"; trap 'rm -f "$ENV_FILE"' EXIT
cat > "$ENV_FILE" <<YAML
DJANGO_SETTINGS_MODULE: config.settings.production
DJANGO_SECRET_KEY: "$DJANGO_SECRET_KEY"
DJANGO_DEBUG: "false"
DJANGO_HTTPS: "true"
DJANGO_ALLOWED_HOSTS: "$API_DOMAIN,.run.app"
CSRF_TRUSTED_ORIGINS: "https://$API_DOMAIN,https://$APP_DOMAIN"
DATABASE_URL: "$DATABASE_URL"
POSTGRES_SSLMODE: require
REDIS_URL: ""
CORS_ALLOWED_ORIGINS: "https://$APP_DOMAIN"
CORS_ALLOW_CREDENTIALS: "true"
JWT_COOKIE_SECURE: "true"
JWT_COOKIE_SAMESITE: Lax
JWT_COOKIE_DOMAIN: "$JWT_COOKIE_DOMAIN"
USE_S3: "false"
YAML

if [ "${1:-}" = "manage" ]; then
  shift
  ARGS="$(IFS=,; echo "manage.py,$*")"
  $GC run jobs execute "$JOB" --region="$GCP_REGION" --args="$ARGS" --wait
  exit 0
fi

echo "==> Habilitando APIs"
$GC services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

if ! $GC artifacts repositories describe farmacia --location="$GCP_REGION" >/dev/null 2>&1; then
  echo "==> Creando repositorio de imágenes"
  $GC artifacts repositories create farmacia --repository-format=docker --location="$GCP_REGION"
fi

TAG="$(git -C "$ROOT" rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
echo "==> Construyendo imágenes ($TAG) con Cloud Build"
$GC builds submit "$ROOT" --config="$ROOT/deploy/cloudrun/cloudbuild.yaml" \
  --substitutions="_REPO=$REPO,_TAG=$TAG,_API_DOMAIN=$API_DOMAIN"

echo "==> Migraciones"
$GC run jobs deploy "$JOB" --region="$GCP_REGION" --image="$REPO/api:$TAG" \
  --env-vars-file="$ENV_FILE" --command=python --args=manage.py,migrate,--noinput \
  --max-retries=0 --task-timeout=600s
$GC run jobs execute "$JOB" --region="$GCP_REGION" --wait

echo "==> API"
$GC run deploy farmacia-api --region="$GCP_REGION" --image="$REPO/api:$TAG" --port=8000 \
  --env-vars-file="$ENV_FILE" --allow-unauthenticated --memory=512Mi --cpu=1 \
  --min-instances=0 --max-instances="${API_MAX_INSTANCES:-2}" \
  --command=gunicorn \
  --args="config.wsgi:application,--bind,0.0.0.0:8000,--workers,${GUNICORN_WORKERS:-2},--timeout,60,--access-logfile,-"

echo "==> Web"
$GC run deploy farmacia-web --region="$GCP_REGION" --image="$REPO/web:$TAG" --port=3000 \
  --allow-unauthenticated --memory=512Mi --cpu=1 --min-instances=0 --max-instances=2

echo
echo "Listo. URLs internas de Cloud Run:"
$GC run services list --region="$GCP_REGION" --format="table(metadata.name,status.url)"
echo "Si aún no están, mapear $APP_DOMAIN -> farmacia-web y $API_DOMAIN -> farmacia-api (ver docs/despliegue-cloud-run.md)."
