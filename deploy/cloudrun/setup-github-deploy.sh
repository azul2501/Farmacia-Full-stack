#!/usr/bin/env bash
# Da permiso a GitHub Actions para desplegar en Cloud Run, sin guardar claves de Google en GitHub.
# Se corre UNA sola vez, desde la raíz del repo y con gcloud autenticado como dueño del proyecto:
#   ./deploy/cloudrun/setup-github-deploy.sh
# Crea la cuenta de servicio "github-deploy" y una identidad que solo acepta la rama main de este repositorio.
# Se puede volver a correr: lo que ya existe no se toca.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CONFIG="$ROOT/deploy/cloudrun/cloudrun.env"
[ -f "$CONFIG" ] || { echo "Falta $CONFIG (copiar cloudrun.env.example)"; exit 1; }
GCP_PROJECT="$(grep -E '^GCP_PROJECT=' "$CONFIG" | cut -d= -f2- | tr -d '\r"')"
[ -n "$GCP_PROJECT" ] || { echo "Falta GCP_PROJECT en cloudrun.env"; exit 1; }

# owner/repo tal como lo muestra GitHub (sale del remoto origin).
ORIGIN="$(git -C "$ROOT" config --get remote.origin.url)"
GITHUB_REPO="${GITHUB_REPO:-$(echo "$ORIGIN" | sed -E 's#(\.git)?$##; s#^.*github\.com[:/]##')}"
[[ "$GITHUB_REPO" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "No pude leer owner/repo de $ORIGIN; usa GITHUB_REPO=owner/repo"; exit 1; }

GC="gcloud --project=$GCP_PROJECT --quiet"
SA_NAME=github-deploy
SA="$SA_NAME@$GCP_PROJECT.iam.gserviceaccount.com"
POOL=github
PROVIDER=github-repo
PROJECT_NUMBER="$($GC projects describe "$GCP_PROJECT" --format='value(projectNumber)')"

echo "==> Proyecto $GCP_PROJECT ($PROJECT_NUMBER), repositorio $GITHUB_REPO"
$GC services enable iamcredentials.googleapis.com sts.googleapis.com iam.googleapis.com

if ! $GC iam service-accounts describe "$SA" >/dev/null 2>&1; then
  echo "==> Creando la cuenta de servicio $SA"
  $GC iam service-accounts create "$SA_NAME" --display-name="Deploy desde GitHub Actions"
fi

echo "==> Permisos de la cuenta de servicio"
# Cloud Run (servicios y job de migraciones), Cloud Build y su bucket de código, ver los logs del build,
# y actuar como la cuenta con la que corren el build y Cloud Run.
for role in roles/run.admin roles/cloudbuild.builds.editor roles/storage.admin roles/viewer \
  roles/serviceusage.serviceUsageConsumer roles/iam.serviceAccountUser; do
  $GC projects add-iam-policy-binding "$GCP_PROJECT" --member="serviceAccount:$SA" --role="$role" \
    --condition=None >/dev/null
  echo "    $role"
done

if ! $GC iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1; then
  echo "==> Creando el grupo de identidades $POOL"
  $GC iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub Actions"
fi

if ! $GC iam workload-identity-pools providers describe "$PROVIDER" --location=global \
  --workload-identity-pool="$POOL" >/dev/null 2>&1; then
  echo "==> Creando el proveedor $PROVIDER (solo $GITHUB_REPO, rama main)"
  $GC iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global \
    --workload-identity-pool="$POOL" --display-name="GitHub main" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository,attribute.ref=assertion.ref" \
    --attribute-condition="assertion.repository == '$GITHUB_REPO' && assertion.ref == 'refs/heads/main'"
fi

$GC iam service-accounts add-iam-policy-binding "$SA" --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/attribute.repository/$GITHUB_REPO" \
  >/dev/null

cat <<MSG

Listo. En GitHub > $GITHUB_REPO > Settings > Secrets and variables > Actions:

  Pestaña "Variables" (New repository variable):
    GCP_WIF_PROVIDER = projects/$PROJECT_NUMBER/locations/global/workloadIdentityPools/$POOL/providers/$PROVIDER
    GCP_DEPLOY_SA    = $SA

  Pestaña "Secrets" (New repository secret):
    CLOUDRUN_ENV     = todo el contenido de deploy/cloudrun/cloudrun.env

Desde ahí, cada push a main que pase la CI se despliega solo (GitHub > Actions > Deploy).
MSG
