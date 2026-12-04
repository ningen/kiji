export interface AuthContext {
  email: string;
  isDevAuth: boolean;
}

export interface AuthEnvConfig {
  teamDomain?: string;
  aud?: string;
  allowDevAuth?: boolean;
}

const ALLOWED_EMAILS = new Set(["ningen361@gmail.com"]);
const JWKS_CACHE_TTL_MS = 10 * 60 * 1000;

interface JwkWithKid extends JsonWebKey {
  kid?: string;
}

interface JwksCacheEntry {
  keys: JwkWithKid[];
  fetchedAt: number;
}

const jwksCache = new Map<string, JwksCacheEntry>();

export function clearJwksCache(): void {
  jwksCache.clear();
}

function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const result: Record<string, string> = {};
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const rawValue = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      result[key] = decodeURIComponent(rawValue);
    } catch {
      result[key] = rawValue;
    }
  }
  return result;
}

function base64UrlToUint8Array(input: string): Uint8Array<ArrayBuffer> {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  const binary = atob(padded);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function decodeBase64UrlJson<T>(input: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(input);
    const text = new TextDecoder().decode(bytes);
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function normalizeTeamDomain(raw: string): string {
  return raw
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/\/+$/, "");
}

async function fetchJwks(
  teamDomain: string,
  fetcher: typeof fetch,
  forceRefresh: boolean,
): Promise<JwkWithKid[]> {
  const now = Date.now();
  const cached = jwksCache.get(teamDomain);
  if (!forceRefresh && cached && now - cached.fetchedAt < JWKS_CACHE_TTL_MS) {
    return cached.keys;
  }

  const res = await fetcher(`https://${teamDomain}/cdn-cgi/access/certs`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch Cloudflare Access JWKS: ${res.status}`);
  }
  const data = (await res.json()) as { keys?: JwkWithKid[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  jwksCache.set(teamDomain, { keys, fetchedAt: now });
  return keys;
}

async function verifyAccessJwt(
  token: string,
  teamDomainRaw: string | undefined,
  expectedAud: string | undefined,
  fetcher: typeof fetch,
): Promise<string | null> {
  if (!teamDomainRaw || !expectedAud) {
    return null;
  }
  const teamDomain = normalizeTeamDomain(teamDomainRaw);
  if (!teamDomain) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: unknown; kid?: unknown }>(
    headerB64,
  );
  const payload = decodeBase64UrlJson<{
    aud?: unknown;
    exp?: unknown;
    nbf?: unknown;
    iss?: unknown;
    email?: unknown;
  }>(payloadB64);

  if (!header || !payload) return null;
  if (
    header.alg !== "RS256" ||
    typeof header.kid !== "string" ||
    !header.kid
  ) {
    return null;
  }

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (typeof payload.exp !== "number" || payload.exp <= nowSeconds) {
    return null;
  }
  if (typeof payload.nbf === "number" && payload.nbf > nowSeconds + 30) {
    return null;
  }

  if (typeof payload.iss === "string") {
    const normalizedIss = payload.iss.replace(/\/+$/, "");
    if (normalizedIss !== `https://${teamDomain}`) {
      return null;
    }
  }

  const audList = Array.isArray(payload.aud)
    ? payload.aud.filter((v): v is string => typeof v === "string")
    : typeof payload.aud === "string"
      ? [payload.aud]
      : [];
  if (!audList.includes(expectedAud)) {
    return null;
  }

  if (typeof payload.email !== "string") {
    return null;
  }
  const normalizedEmail = payload.email.trim().toLowerCase();
  if (!ALLOWED_EMAILS.has(normalizedEmail)) {
    return null;
  }

  let keys = await fetchJwks(teamDomain, fetcher, false);
  let matchingJwk = keys.find((k) => k.kid === header.kid);
  if (!matchingJwk) {
    keys = await fetchJwks(teamDomain, fetcher, true);
    matchingJwk = keys.find((k) => k.kid === header.kid);
  }
  if (!matchingJwk) {
    return null;
  }

  try {
    const cryptoKey = await crypto.subtle.importKey(
      "jwk",
      matchingJwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    const signature = base64UrlToUint8Array(signatureB64);
    const signedData = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      cryptoKey,
      signature,
      signedData,
    );
    if (!valid) return null;
  } catch {
    return null;
  }

  return normalizedEmail;
}

export async function authenticateRequest(
  request: Request,
  config: AuthEnvConfig,
  fetcher: typeof fetch = fetch,
): Promise<AuthContext | null> {
  const cookies = parseCookies(request.headers.get("Cookie"));
  const accessJwt =
    request.headers.get("Cf-Access-Jwt-Assertion")?.trim() ||
    cookies["CF_Authorization"]?.trim();

  if (accessJwt) {
    try {
      const email = await verifyAccessJwt(
        accessJwt,
        config.teamDomain,
        config.aud,
        fetcher,
      );
      if (!email) return null;
      return { email, isDevAuth: false };
    } catch {
      return null;
    }
  }

  if (config.allowDevAuth === true) {
    return {
      email: "ningen361@gmail.com",
      isDevAuth: true,
    };
  }

  return null;
}
