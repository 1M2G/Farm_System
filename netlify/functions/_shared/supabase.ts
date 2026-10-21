import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export type UserClient = {
  client: SupabaseClient;
  userId: string;
};

export function isSupabasePublicKey(key: string | undefined): boolean {
  const value = key?.trim();
  return Boolean(
    value &&
      (value.startsWith("sb_publishable_") ||
        (value.startsWith("eyJ") && value.split(".").length === 3)),
  );
}

export function getSupabasePublicKey(): string | undefined {
  const key =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();
  return isSupabasePublicKey(key) ? key : undefined;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL?.trim() && getSupabasePublicKey());
}

export function createUserClient(accessToken: string): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const anonKey = getSupabasePublicKey();
  if (!url || !anonKey) throw new Error("Supabase is not configured.");

  return createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export async function authenticateRequest(
  authorization: string | undefined,
): Promise<UserClient | null> {
  const match = authorization?.match(/^Bearer\s+([^\s]+)$/i);
  if (!match || !isSupabaseConfigured()) return null;

  const client = createUserClient(match[1]);
  const { data, error } = await client.auth.getUser(match[1]);
  if (error || !data.user) return null;
  return { client, userId: data.user.id };
}
