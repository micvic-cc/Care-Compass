import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { GoogleAuth } from "google-auth-library";

const execFileAsync = promisify(execFile);
const tokenLifetimeMs = 10 * 60 * 1000;

let cached: { token: string; expiresAt: number } | null = null;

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
    const { stdout } = await execFileAsync("gcloud", ["auth", "print-identity-token"], { timeout: 15_000 });
    return stdout.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Headers that let the UI server call the private agent service on Cloud Run.
 *
 * Cloud Run accepts a Google-signed identity token from a caller with the
 * invoker role. On Cloud Run the UI uses its service identity. On a laptop it
 * falls back to the developer's `gcloud` login. With no token, the call goes
 * out without one, which still works when the agent service is public.
 */
export async function agentAuthHeaders(baseUrl: string): Promise<Record<string, string>> {
  const now = Date.now();
  if (!cached || cached.expiresAt <= now) {
    const token = (await tokenFromServiceIdentity(baseUrl)) ?? (await tokenFromGcloud());
    cached = token ? { token, expiresAt: now + tokenLifetimeMs } : null;
  }
  return cached ? { Authorization: `Bearer ${cached.token}` } : {};
}
