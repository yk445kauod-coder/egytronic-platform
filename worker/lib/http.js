// Request and response shapes shared by every handler.

export const json = (body, status = 200, extra = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "content-type, authorization, x-admin-token",
      "access-control-allow-methods": "GET, POST, PATCH, DELETE, OPTIONS",
      ...extra,
    },
  });

export async function body(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export function bearer(request, url) {
  const header = request.headers.get("authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return (match?.[1] || request.headers.get("x-admin-token") || url.searchParams.get("token") || "").trim();
}
