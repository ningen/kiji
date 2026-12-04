import { beforeEach, describe, expect, it } from "vitest";
import {
  authenticateRequest,
  clearJwksCache,
} from "../src/features/auth/access";

function toBase64Url(input: ArrayBuffer | Uint8Array | string): string {
  const bytes =
    typeof input === "string"
      ? new TextEncoder().encode(input)
      : input instanceof Uint8Array
        ? input
        : new Uint8Array(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]!);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function createSignedAccessJwt(payload: Record<string, unknown>) {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: "RSASSA-PKCS1-v1_5",
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: "SHA-256",
    },
    true,
    ["sign", "verify"],
  );
  const publicJwk = (await crypto.subtle.exportKey(
    "jwk",
    keyPair.publicKey,
  )) as JsonWebKey & { kid?: string };
  publicJwk.kid = "test-kid-1";

  const header = { alg: "RS256", kid: "test-kid-1" };
  const headerB64 = toBase64Url(JSON.stringify(header));
  const payloadB64 = toBase64Url(JSON.stringify(payload));
  const data = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    keyPair.privateKey,
    data,
  );
  const token = `${headerB64}.${payloadB64}.${toBase64Url(signature)}`;
  return { token, publicJwk };
}

describe("Cloudflare Access authentication", () => {
  beforeEach(() => {
    clearJwksCache();
  });

  it("authenticates valid RS256 Access JWT for allowed owner email", async () => {
    const now = Math.floor(Date.now() / 1000);
    const { token, publicJwk } = await createSignedAccessJwt({
      aud: ["aud-kiji-123"],
      iss: "https://nngn.cloudflareaccess.com",
      email: "ningen361@gmail.com",
      exp: now + 3600,
    });

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ keys: [publicJwk] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    const req = new Request("https://kiji.nngn.dev/api/feed", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });

    const auth = await authenticateRequest(
      req,
      {
        teamDomain: "nngn.cloudflareaccess.com",
        aud: "aud-kiji-123",
        allowDevAuth: false,
      },
      mockFetch,
    );

    expect(auth).toEqual({
      email: "ningen361@gmail.com",
      isDevAuth: false,
    });
  });

  it("rejects unauthorized email even with valid signature", async () => {
    const now = Math.floor(Date.now() / 1000);
    const { token, publicJwk } = await createSignedAccessJwt({
      aud: ["aud-kiji-123"],
      iss: "https://nngn.cloudflareaccess.com",
      email: "stranger@example.com",
      exp: now + 3600,
    });

    const mockFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ keys: [publicJwk] }), { status: 200 });

    const req = new Request("https://kiji.nngn.dev/api/feed", {
      headers: { "Cf-Access-Jwt-Assertion": token },
    });

    const auth = await authenticateRequest(
      req,
      {
        teamDomain: "nngn.cloudflareaccess.com",
        aud: "aud-kiji-123",
        allowDevAuth: false,
      },
      mockFetch,
    );

    expect(auth).toBeNull();
  });

  it("rejects unauthenticated requests when allowDevAuth is false", async () => {
    const req = new Request("https://kiji.nngn.dev/api/feed");
    const auth = await authenticateRequest(req, {
      teamDomain: "nngn.cloudflareaccess.com",
      aud: "aud-kiji-123",
      allowDevAuth: false,
    });
    expect(auth).toBeNull();
  });

  it("allows dev auth only when allowDevAuth is explicitly true", async () => {
    const req = new Request("http://localhost:5173/api/feed");
    const auth = await authenticateRequest(req, { allowDevAuth: true });
    expect(auth).toEqual({
      email: "ningen361@gmail.com",
      isDevAuth: true,
    });
  });
});
