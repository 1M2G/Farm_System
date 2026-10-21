import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabasePublicKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

const isSupportedPublicKey = (key: string) =>
  key.startsWith("sb_publishable_") ||
  (key.startsWith("eyJ") && key.split(".").length === 3);

export const supabaseConfigurationError =
  !supabaseUrl || !supabasePublicKey
    ? "Authentication is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to .env, then restart the backend dev server."
    : !isSupportedPublicKey(supabasePublicKey)
      ? "VITE_SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key or legacy anon JWT. Never use a secret key."
      : null;

export const supabase =
  supabaseUrl && supabasePublicKey && !supabaseConfigurationError
    ? createClient(supabaseUrl, supabasePublicKey)
    : null;
