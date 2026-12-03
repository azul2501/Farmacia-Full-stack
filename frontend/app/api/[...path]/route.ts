// Proxy opcional hacia la API de Django. Con API_PROXY_TARGET (variable de entorno en tiempo de
// ejecución, por ejemplo la URL de la API en Cloud Run) el navegador usa /api/v1 en el mismo
// origen de la web, y la cookie de refresco queda en ese origen. Sin la variable responde 404.
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const DROPPED_REQUEST_HEADERS = new Set(["host", "connection", "content-length", "accept-encoding", "keep-alive", "transfer-encoding"]);
const DROPPED_RESPONSE_HEADERS = new Set(["connection", "content-encoding", "content-length", "keep-alive", "transfer-encoding", "set-cookie"]);

async function proxy(request: NextRequest) {
  const target = process.env.API_PROXY_TARGET?.replace(/\/+$/, "");
  if (!target) return Response.json({ detail: "No encontrado." }, { status: 404 });

  const incoming = new URL(request.url);
  const path = incoming.pathname.endsWith("/") ? incoming.pathname : `${incoming.pathname}/`;
  const url = `${target}${path}${incoming.search}`;

  const headers = new Headers();
  request.headers.forEach((value, name) => {
    if (!DROPPED_REQUEST_HEADERS.has(name) && !name.startsWith("x-forwarded-")) headers.set(name, value);
  });
  headers.set("x-forwarded-proto", "https");

  const hasBody = !["GET", "HEAD"].includes(request.method);
  const upstream = await fetch(url, {
    method: request.method,
    headers,
    body: hasBody ? await request.arrayBuffer() : undefined,
    redirect: "manual",
    cache: "no-store",
  });

  const responseHeaders = new Headers();
  upstream.headers.forEach((value, name) => {
    if (!DROPPED_RESPONSE_HEADERS.has(name)) responseHeaders.set(name, value);
  });
  for (const cookie of upstream.headers.getSetCookie()) responseHeaders.append("set-cookie", cookie);

  return new Response(upstream.status === 204 || request.method === "HEAD" ? null : upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export { proxy as GET, proxy as POST, proxy as PUT, proxy as PATCH, proxy as DELETE, proxy as HEAD };
