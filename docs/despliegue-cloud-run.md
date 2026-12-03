# Despliegue en Google Cloud Run + Supabase

Alternativa al VPS de `docs/despliegue.md`, pensada para una demo de bajo costo. Corren dos servicios de Cloud Run (`farmacia-api` y `farmacia-web`) que escalan a cero cuando nadie los usa. La base de datos es PostgreSQL de Supabase.

No hacen falta Redis ni el worker de Celery: hoy ninguna función los usa. Sin `REDIS_URL` la API usa una caché en memoria.

**No hace falta dominio propio.** La web reenvía `/api/*` a la API (`frontend/app/api/[...path]/route.ts`, activado con `API_PROXY_TARGET`), así que todo se usa desde una sola dirección `https://farmacia-web-....run.app` y la cookie de sesión queda en ese mismo origen.

## Limitaciones de la demo

- **Adjuntos:** el disco de Cloud Run se borra en cada reinicio. Para guardar adjuntos de verdad hay que configurar un bucket (`USE_S3=true`).
- **Arranque en frío:** con 0 instancias mínimas, la primera visita después de un rato tarda unos segundos. Con `--min-instances=1` en la API desaparece, pero se paga todo el mes.
- **Respaldos:** quedan a cargo de Supabase. El plan gratuito no incluye respaldos diarios descargables.

## 1. Lo que hay que preparar una sola vez

1. **Proyecto de Google Cloud** con facturación activa. Conviene que sea uno dedicado a la demo.
2. **Supabase:** crear un proyecto y copiar desde *Project Settings > Database > Connection string* la cadena **Session pooler** (puerto 5432). La conexión directa es solo IPv6 y Cloud Run no la alcanza. Si la contraseña tiene símbolos como `@`, `:` o `/`, escribirlos codificados (`%40`, `%3A`, `%2F`).

## 2. Configurar

```sh
cp deploy/cloudrun/cloudrun.env.example deploy/cloudrun/cloudrun.env
nano deploy/cloudrun/cloudrun.env      # proyecto, región, DJANGO_SECRET_KEY y DATABASE_URL
gcloud auth login && gcloud config set project MI-PROYECTO
```

`cloudrun.env` queda fuera de git. Guardar una copia en un gestor de contraseñas.

## 3. Desplegar

```sh
./deploy/cloudrun/deploy.sh
```

El script habilita las APIs, crea el repositorio de imágenes y construye las imágenes con Cloud Build. Después aplica las migraciones con el job `farmacia-manage`, carga la lista base del catálogo si la base está vacía y despliega la API y la web. La versión publicada sale de `APP_VERSION` en `cloudrun.env` (1 por defecto) y se usa en los dos servicios.

Las migraciones corren **antes** de publicar la nueva versión: si fallan, el deploy se detiene y la versión anterior sigue atendiendo. Por eso cada migración debe solo agregar (tablas o columnas con valor por defecto); borrar o renombrar va en un deploy posterior. Antes de una migración grande, sacar un respaldo de Supabase. Al final muestra la URL de la aplicación. Para actualizar a una nueva versión se vuelve a ejecutar el mismo comando.

En Windows se ejecuta desde **Git Bash**; el script convierte las rutas para el gcloud de Windows.

### Deploy automático desde GitHub

Con esto, cada push (o PR unido) a `main` se despliega solo cuando la CI pasa. Usa el mismo `deploy.sh`, en
GitHub Actions (`.github/workflows/deploy.yml`). Google Cloud confía en GitHub por identidad federada: no se guarda
ninguna clave de Google en GitHub, y solo la rama `main` de este repositorio puede desplegar.

Activarlo una sola vez:

1. En Git Bash, con `cloudrun.env` completo y gcloud con tu cuenta: `./deploy/cloudrun/setup-github-deploy.sh`.
   Crea la cuenta de servicio `github-deploy` con los permisos justos y al final imprime dos valores.
2. En GitHub > Settings > Secrets and variables > Actions:
   - pestaña **Variables**: `GCP_WIF_PROVIDER` y `GCP_DEPLOY_SA`, con los valores que imprimió el script;
   - pestaña **Secrets**: `CLOUDRUN_ENV`, con todo el contenido de `deploy/cloudrun/cloudrun.env`.
3. Probarlo en GitHub > Actions > Deploy > Run workflow (rama `main`).

El avance se ve en GitHub > Actions > Deploy (los mismos pasos `==>` que en la terminal). Si cambias algo de
`cloudrun.env`, actualiza también el secreto `CLOUDRUN_ENV`. Mientras las variables no existan, el job se salta y
se sigue desplegando a mano con `deploy.sh`.

## 4. Dominio propio (opcional, más adelante)

Si luego se compra un dominio, basta con mapearlo al servicio web; la API sigue detrás del proxy:

```sh
gcloud beta run domain-mappings create --service=farmacia-web --domain=app.midominio.com --region=us-east1
```

El dominio debe estar verificado en [Search Console](https://search.google.com/search-console) con la misma cuenta, y el registro DNS que indique `gcloud beta run domain-mappings describe` debe estar creado.

## 5. Datos

Datos de demostración (crea el usuario `owner@botica.demo` con contraseña `Demo12345!`, que es pública: cambiarla desde Usuarios antes de mostrar la demo):

```sh
./deploy/cloudrun/deploy.sh manage bootstrap_demo
```

Empresa real (un job no puede pedir la contraseña por teclado, así que se pasa en la variable `OWNER_PASSWORD`; el dueño puede cambiarla luego):

```sh
gcloud run jobs execute farmacia-manage --region=us-east1 --wait \
  --update-env-vars=OWNER_PASSWORD='una-clave-segura' \
  --args=manage.py,crear_empresa,--ruc=20xxxxxxxxx,--razon-social=Mi Botica SAC,--nombre-comercial=Mi Botica,--email=dueno@mibotica.com,--nombre=Nombre Dueño
```

## Panel de superadmin

El panel está en la URL de la API (`https://farmacia-api-....run.app/admin/`), no detrás de la web. Para crear el primer superusuario:

```sh
gcloud run jobs execute farmacia-manage --region=us-east1 --wait \
  --update-env-vars=DJANGO_SUPERUSER_PASSWORD='una-clave-segura' \
  --args=manage.py,createsuperuser,--noinput,--email=tu-correo@ejemplo.com,--full_name=Tu Nombre
```

## Límite de registros

El registro público (`/signup`) acepta 5 por hora por IP. Como la web reenvía la API, el proxy envía la IP real del visitante en `X-Client-IP` con un secreto que `deploy.sh` deriva de `DJANGO_SECRET_KEY` (`API_PROXY_SECRET` en la web y `TRUSTED_PROXY_SECRET` en la API). Sin ese secreto la API usa la IP que agrega Cloud Run (`DRF_NUM_PROXIES=1`), así que un `X-Client-IP` o `X-Forwarded-For` inventado no salta el límite. El conteo vive en la memoria de cada instancia de la API: con 2 instancias el límite real puede llegar a 10 por hora.

## Diagnóstico

```sh
gcloud run services list --region=us-east1
gcloud run services logs read farmacia-api --region=us-east1 --limit=100
curl "$(gcloud run services describe farmacia-api --region=us-east1 --format='value(status.url)')/health/"   # {"status":"ok","database":"ok"}
```

- **"too many connections" en Supabase:** bajar `GUNICORN_WORKERS` o `API_MAX_INSTANCES` en `cloudrun.env` y volver a desplegar.
- **La web muestra errores al iniciar sesión:** revisar que `farmacia-web` tenga `API_PROXY_TARGET` con la URL de `farmacia-api` (`gcloud run services describe farmacia-web --region=us-east1`).
