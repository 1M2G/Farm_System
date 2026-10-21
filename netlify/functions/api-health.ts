import type { Handler } from "@netlify/functions";
import { createClient } from "@supabase/supabase-js";
import { badOrigin, jsonResponse, methodNotAllowed, optionsResponse, originAllowed } from "./_shared/http";
import { getSupabasePublicKey } from "./_shared/supabase";

export const handler: Handler = async (event) => {
  if (!originAllowed(event)) return badOrigin(event);
  if (event.httpMethod === "OPTIONS") return optionsResponse(event);
  if (event.httpMethod !== "GET") return methodNotAllowed(event, ["GET", "OPTIONS"]);

  const url = process.env.SUPABASE_URL;
  const keyCandidate =
    process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.SUPABASE_ANON_KEY?.trim();
  const anonKey = getSupabasePublicKey();
  if (!url?.trim() || !keyCandidate) {
    return jsonResponse(event, 503, {
      status: "not_configured",
      services: { database: "not_configured" },
      message: "Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in the backend environment.",
    });
  }
  if (!anonKey) {
    return jsonResponse(event, 503, {
      status: "not_configured",
      services: { database: "not_configured" },
      message: "SUPABASE_PUBLISHABLE_KEY must be a Supabase publishable key or legacy anon JWT. Do not use a secret key.",
    });
  }

  try {
    const supabase = createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.rpc("api_health_check");
    if (error || data !== true) {
      if (error) console.error("Supabase health RPC failed", { code: error.code });
      if (error?.code === "PGRST202") {
        return jsonResponse(event, 503, {
          status: "degraded",
          services: { database: "unavailable" },
          message: "The Supabase health RPC is missing. Apply the database migration and retry.",
        });
      }
      return jsonResponse(event, 503, {
        status: "degraded",
        services: { database: "unavailable" },
        message: "The backend is running, but its database check did not succeed.",
      });
    }

    return jsonResponse(event, 200, {
      status: "ok",
      services: { database: "connected" },
    });
  } catch (error) {
    console.error("Supabase health check failed", { name: error instanceof Error ? error.name : "UnknownError" });
    return jsonResponse(event, 503, {
      status: "degraded",
      services: { database: "unavailable" },
      message: "The backend is running, but its database could not be reached.",
    });
  }
};
