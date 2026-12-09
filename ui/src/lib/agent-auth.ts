import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GoogleAuth } from "google-auth-library";

const execFileAsync = promisify(execFile);
const tokenLifetimeMs = 10 * 60 * 1000;

const cachedTokens = new Map<string, { token: string; expiresAt: number }>();
const pendingTokens = new Map<string, Promise<string | null>>();

async function tokenFromServiceIdentity(audience: string): Promise<string | null> {
  try {
    const client = await new GoogleAuth().getIdTokenClient(audience);
    const headers = await client.getRequestHeaders();
    const value = headers.get("Authorization") ?? headers.get("authorization");
    return value ? value.replace(/^Bearer\s+/i, "") : null;
  } catch {
    return null;
  }
}

async function tokenFromGcloud(): Promise<string | null> {
  try {
    const { stdout } =
      process.platform === "win32"
        ? await execFileAsync("cmd.exe", ["/d", "/s", "/c", "gcloud auth print-identity-token"], {
            timeout: 15_000,
            windowsHide: true,
          })
        : await execFileAsync("gcloud", ["auth", "print-identity-token"], { timeout: 15_000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

async function fetchToken(audience: string): Promise<string | null> {
  return (await tokenFromServiceIdentity(audience)) ?? (await tokenFromGcloud());
}

/**
 * Headers that let the UI server call the private agent service on Cloud Run.
 *
 * Cloud Run accepts a Google-signed identity token from a caller with the
 * invoker role. On Cloud Run the UI uses its service identity. On a laptop it
 * falls back to the developer's `gcloud` login. With no token, the call goes
 * out without one, which still works when the agent service is public.
 *
 * An `http://` audience is a local agent, so it gets no token. Tokens are
 * cached for each audience, and calls that arrive together share one fetch.
 */
export async function agentAuthHeaders(audience: string): Promise<Record<string, string>> {
  if (!audience.startsWith("https://")) {
    return {};
  }
  const cached = cachedTokens.get(audience);
  if (cached && cached.expiresAt > Date.now()) {
    return { Authorization: `Bearer ${cached.token}` };
  }

  let pending = pendingTokens.get(audience);
  if (!pending) {
    pending = fetchToken(audience).finally(() => pendingTokens.delete(audience));
    pendingTokens.set(audience, pending);
  }

  const token = await pending;
  if (!token) {
    return {};
  }
  cachedTokens.set(audience, { token, expiresAt: Date.now() + tokenLifetimeMs });
  return { Authorization: `Bearer ${token}` };
}
