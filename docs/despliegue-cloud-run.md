# Despliegue en Google Cloud Run + Supabase

Alternativa al VPS de `docs/despliegue.md`, pensada para una demo de bajo costo. Corren dos servicios de Cloud Run (`farmacia-api` y `farmacia-web`) que escalan a cero cuando nadie los usa. La base de datos es PostgreSQL de Supabase.

No hacen falta Redis ni el worker de Celery: hoy ninguna función los usa. Sin `REDIS_URL` la API usa una caché en memoria.

## Limitaciones de la demo

- **Adjuntos:** el disco de Cloud Run se borra en cada reinicio. Para guardar adjuntos de verdad hay que configurar un bucket (`USE_S3=true`).
- **Arranque en frío:** con 0 instancias mínimas, la primera visita después de un rato tarda unos segundos. Con `--min-instances=1` en la API desaparece, pero se paga todo el mes.
- **Respaldos:** quedan a cargo de Supabase. El plan gratuito no incluye respaldos diarios descargables.

## 1. Lo que hay que preparar una sola vez

1. **Proyecto de Google Cloud** con facturación activa. Conviene que sea uno dedicado a la demo.
2. **Supabase:** crear un proyecto y copiar desde *Project Settings > Database > Connection string* la cadena **Session pooler** (puerto 5432). La conexión directa es solo IPv6 y Cloud Run no la alcanza. Si la contraseña tiene símbolos como `@`, `:` o `/`, escribirlos codificados (`%40`, `%3A`, `%2F`).
3. **Dominio propio:** es obligatorio. La web y la API deben compartir el dominio padre para que la sesión se mantenga al recargar, y las direcciones `*.run.app` no lo permiten.
4. **Verificar el dominio en Google:** en [Search Console](https://search.google.com/search-console), con la misma cuenta de Google del proyecto.

## 2. Configurar

```sh
cp deploy/cloudrun/cloudrun.env.example deploy/cloudrun/cloudrun.env
nano deploy/cloudrun/cloudrun.env      # proyecto, región, dominios, DJANGO_SECRET_KEY y DATABASE_URL
gcloud auth login && gcloud config set project MI-PROYECTO
```

`cloudrun.env` queda fuera de git. Guardar una copia en un gestor de contraseñas.

## 3. Desplegar

```sh
./deploy/cloudrun/deploy.sh
```

El script habilita las APIs, crea el repositorio de imágenes y construye las imágenes con Cloud Build. Después aplica las migraciones con el job `farmacia-manage` y despliega la API y la web. Para actualizar a una nueva versión se vuelve a ejecutar el mismo comando.

## 4. Dominios

Mapear una sola vez, en la región elegida:

```sh
gcloud beta run domain-mappings create --service=farmacia-web --domain=app.midominio.com --region=us-east1
gcloud beta run domain-mappings create --service=farmacia-api --domain=api.midominio.com --region=us-east1
gcloud beta run domain-mappings describe --domain=app.midominio.com --region=us-east1   # registros DNS a crear
```

Crear en el DNS los registros que indica `describe` (normalmente un CNAME a `ghs.googlehosted.com`). El certificado HTTPS se emite solo, y puede tardar entre 15 minutos y algunas horas.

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

## Diagnóstico

```sh
gcloud run services list --region=us-east1
gcloud run services logs read farmacia-api --region=us-east1 --limit=100
curl https://api.midominio.com/health/      # {"status":"ok","database":"ok"}
```

- **"too many connections" en Supabase:** bajar `GUNICORN_WORKERS` o `API_MAX_INSTANCES` en `cloudrun.env` y volver a desplegar.
- **Se inicia sesión pero al recargar pide login otra vez:** revisar que los dominios estén mapeados y que `JWT_COOKIE_DOMAIN` sea `.midominio.com`.
