// Cloudflare Pages Function: Cached TomTom Traffic Flow Tile Proxy (Finland-only)
// Keeps TOMTOM_API_KEY strictly server-side as a Cloudflare Pages secret and
// caches tiles at Cloudflare's edge (6 min TTL) so all visitors share the same tiles.

const ALLOWED_STYLES = new Set(["relative-delay", "relative0"]);
const CACHE_TTL_SEC = 360; // 6 minutes

// 1x1 transparent PNG fallback (prevents broken tile icons on upstream timeout/429)
const TRANSPARENT_PNG = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82,
  0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0,
  0, 0, 10, 73, 68, 65, 84, 120, 156, 99, 0, 1, 0, 0, 5, 0, 1,
  13, 10, 45, 180, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
]);

function tile2lon(x, z) {
  return (x / Math.pow(2, z)) * 360 - 180;
}

function tile2lat(y, z) {
  const n = Math.PI - (2 * Math.PI * y) / Math.pow(2, z);
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)));
}

function overlapsFinland(z, x, y) {
  const lonW = tile2lon(x, z);
  const lonE = tile2lon(x + 1, z);
  const latN = tile2lat(y, z);
  const latS = tile2lat(y + 1, z);
  // Generous Finland bounding box (Åland to Utsjoki)
  return lonE >= 19.0 && lonW <= 32.0 && latN >= 59.3 && latS <= 70.3;
}

function isAllowedReferer(req) {
  const ref = req.headers.get("Referer");
  if (!ref) return true;
  try {
    const host = new URL(ref).hostname.toLowerCase();
    return (
      host === "kulkeekosuomi.fi" ||
      host === "www.kulkeekosuomi.fi" ||
      host === "kulkeeko-suomi.pages.dev" ||
      host.endsWith(".kulkeeko-suomi.pages.dev") ||
      host === "localhost" ||
      host === "127.0.0.1"
    );
  } catch {
    return false;
  }
}

export async function onRequestGet(context) {
  const { request, env, params } = context;

  if (!isAllowedReferer(request)) {
    return new Response("Forbidden", { status: 403 });
  }

  const style = String(params.style || "");
  if (!ALLOWED_STYLES.has(style)) {
    return new Response("Invalid style", { status: 400 });
  }

  const z = Number.parseInt(String(params.z || ""), 10);
  const x = Number.parseInt(String(params.x || ""), 10);
  const rawY = String(params.y || "").replace(/\.png$/i, "");
  const y = Number.parseInt(rawY, 10);

  if (!Number.isInteger(z) || !Number.isInteger(x) || !Number.isInteger(y) || z < 6 || z > 16) {
    return new Response(TRANSPARENT_PNG, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600",
      },
    });
  }

  const maxCoord = Math.pow(2, z) - 1;
  if (x < 0 || y < 0 || x > maxCoord || y > maxCoord || !overlapsFinland(z, x, y)) {
    return new Response(TRANSPARENT_PNG, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=86400",
      },
    });
  }

  const apiKey = (env.TOMTOM_API_KEY || "").trim();
  if (!apiKey) {
    return new Response(TRANSPARENT_PNG, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=60",
        "X-Traffic-Tile": "unconfigured",
      },
    });
  }

  // Canonical edge cache key (no .png suffix so CF static-file 4h TTL never overrides 6m freshness)
  const cache = caches.default;
  const cacheKey = new Request(
    `https://kulkeekosuomi.fi/api/traffic-tile/${style}/${z}/${x}/${y}`,
    { method: "GET" }
  );

  const cached = await cache.match(cacheKey);
  if (cached) {
    return cached;
  }

  const upstreamUrl =
    `https://api.tomtom.com/traffic/map/4/tile/flow/${style}/${z}/${x}/${y}.png` +
    `?key=${encodeURIComponent(apiKey)}&tileSize=256`;

  try {
    const upstream = await fetch(upstreamUrl, {
      headers: { "User-Agent": "KulkeekoSuomi/1.0" },
    });

    if (!upstream.ok) {
      return new Response(TRANSPARENT_PNG, {
        status: 200,
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=60",
          "X-Traffic-Tile": `upstream-${upstream.status}`,
        },
      });
    }

    const body = await upstream.arrayBuffer();
    const response = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": `public, max-age=${CACHE_TTL_SEC}, s-maxage=${CACHE_TTL_SEC}`,
        "X-Traffic-Tile": "live",
      },
    });

    context.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  } catch {
    return new Response(TRANSPARENT_PNG, {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=60",
        "X-Traffic-Tile": "error",
      },
    });
  }
}
