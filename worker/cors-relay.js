/**
 * Stateless CORS relay Cloudflare Worker for IGCSE Study's web scraper.
 * Forwards GET requests (?url=...) for HTML index pages and PDF past papers
 * without storing any copyrighted files.
 */

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

const MAX_BYTES = 30 * 1024 * 1024; // 30 MB
const ALLOWED_TYPES = [
  "text/html",
  "text/plain",
  "application/pdf",
  "application/octet-stream",
  "application/xml",
  "text/xml",
  "application/json",
];

function isPrivateHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    h === "localhost" ||
    h === "0.0.0.0" ||
    h === "::1" ||
    h.endsWith(".local") ||
    h.endsWith(".internal")
  ) {
    return true;
  }
  if (/^127\./.test(h) || /^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) {
    return true;
  }
  const m172 = h.match(/^172\.(\d+)\./);
  if (m172 && Number(m172[1]) >= 16 && Number(m172[1]) <= 31) {
    return true;
  }
  if (/^fc00:|^fd00:|^fe80:/i.test(h)) {
    return true;
  }
  return false;
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "*";
  const allowed = (env && env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS : "*")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const allowOrigin = allowed.includes("*") ? "*" : allowed.includes(origin) ? origin : allowed[0] || "*";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "Retry-After, Content-Type, Content-Length",
  };
}

export default {
  async fetch(request, env) {
    const headers = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== "GET") {
      return new Response("Method Not Allowed", { status: 405, headers });
    }

    const reqUrl = new URL(request.url);
    const target = reqUrl.searchParams.get("url");
    if (!target) {
      return new Response("Missing ?url= parameter", { status: 400, headers });
    }

    let parsed;
    try {
      parsed = new URL(target);
    } catch {
      return new Response("Invalid URL", { status: 400, headers });
    }

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return new Response("Only http/https URLs are allowed", { status: 400, headers });
    }
    if (isPrivateHost(parsed.hostname)) {
      return new Response("Blocked target host", { status: 403, headers });
    }

    try {
      const upstream = await fetch(parsed.toString(), {
        method: "GET",
        redirect: "follow",
        headers: {
          "User-Agent": USER_AGENT,
          Accept: "text/html,application/pdf,*/*;q=0.8",
        },
      });

      const finalHost = new URL(upstream.url).hostname;
      if (isPrivateHost(finalHost)) {
        return new Response("Blocked redirect target", { status: 403, headers });
      }

      const len = Number(upstream.headers.get("Content-Length") || 0);
      if (len > MAX_BYTES) {
        return new Response("Upstream file too large (> 30 MB)", { status: 413, headers });
      }

      const ctype = (upstream.headers.get("Content-Type") || "").toLowerCase();
      if (upstream.ok && ctype && !ALLOWED_TYPES.some((t) => ctype.startsWith(t))) {
        return new Response("Unsupported upstream content-type", { status: 415, headers });
      }

      const outHeaders = new Headers(headers);
      if (ctype) outHeaders.set("Content-Type", upstream.headers.get("Content-Type"));
      const cl = upstream.headers.get("Content-Length");
      if (cl) outHeaders.set("Content-Length", cl);
      const ra = upstream.headers.get("Retry-After");
      if (ra) outHeaders.set("Retry-After", ra);

      return new Response(upstream.body, {
        status: upstream.status,
        headers: outHeaders,
      });
    } catch (err) {
      return new Response(`Upstream fetch failed: ${err && err.message ? err.message : "error"}`, {
        status: 502,
        headers,
      });
    }
  },
};
