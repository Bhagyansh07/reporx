// Browser tokens are forwarded only to the origin configured by the operator.
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const fail = (status, message) => Response.json(
    { error: { message } }, { status, headers: { "Cache-Control": "no-store" } }
  );
  const path = url.pathname;
  if (!/^\/api\/[a-zA-Z0-9_/-]+$/.test(path) ||
      !/^\/api\/(?:health$|meta\/config$|auth\/me$|tenants\/current$|projects(?:\/|$)|imports\/|runs(?:\/|$)|spec\/|security\/(?:findings|policy|scan-jobs|isolation-check|rls-test)(?:\/|$)|providers(?:\/|$)|apis(?:\/|$)|bundles\/verify$|integrations\/github\/)/.test(path) ||
      /\/(?:tamper|guided-fix)(?:\/|$)/.test(path)) {
    return fail(404, "Not available on this deployment.");
  }
  if (!["GET", "POST", "PATCH", "DELETE"].includes(request.method)) return fail(405, "Method unavailable.");
  const publicRead = request.method === "GET" &&
    ["/api/health", "/api/meta/config", "/api/integrations/github/status"].includes(path);
  const auth = request.headers.get("Authorization");
  if (!publicRead && !/^Bearer \S+$/i.test(auth || "")) return fail(401, "Sign in to continue.");
  if (!env.API_ORIGIN || !env.ORIGIN_SHARED_SECRET) return fail(503, "Backend is not connected.");
  try {
    const target = new URL(env.API_ORIGIN);
    if (target.protocol !== "https:" || target.username || target.password) return fail(503, "Invalid backend configuration.");
    target.pathname = path;
    target.search = url.search;
    const headers = new Headers({ "X-Origin-Secret": env.ORIGIN_SHARED_SECRET });
    for (const key of ["Authorization", "Content-Type", "Accept", "X-Turnstile-Token"]) {
      if (request.headers.has(key)) headers.set(key, request.headers.get(key));
    }
    const response = await fetch(target, {
      method: request.method,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
      headers,
      redirect: "manual",
    });
    if (response.status >= 300 && response.status < 400) return fail(502, "Unexpected backend redirect.");
    const result = new Response(response.body, response);
    result.headers.set("Cache-Control", "private, no-store");
    return result;
  } catch {
    return fail(503, "Backend is unavailable.");
  }
}
