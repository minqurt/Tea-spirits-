// Supabase Edge Function: player-sync
// Required secrets: TELEGRAM_BOT_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
// The browser sends raw Telegram.WebApp.initData. Never trust initDataUnsafe.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

async function verifyTelegramInitData(initData: string, botToken: string) {
  const params = new URLSearchParams(initData);
  const receivedHash = params.get("hash");
  const authDate = Number(params.get("auth_date"));
  if (!receivedHash || !Number.isFinite(authDate)) throw new Error("Missing Telegram signature");
  if (Math.abs(Date.now() / 1000 - authDate) > 86400) throw new Error("Telegram session expired");

  params.delete("hash");
  const checkString = [...params.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");

  const encoder = new TextEncoder();
  const secretKey = await crypto.subtle.importKey(
    "raw", encoder.encode("WebAppData"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const secret = await crypto.subtle.sign("HMAC", secretKey, encoder.encode(botToken));
  const signingKey = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, encoder.encode(checkString)));
  const calculatedHash = [...signature].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (calculatedHash.length !== receivedHash.length) throw new Error("Invalid Telegram signature");
  let mismatch = 0;
  for (let i = 0; i < calculatedHash.length; i++) mismatch |= calculatedHash.charCodeAt(i) ^ receivedHash.toLowerCase().charCodeAt(i);
  if (mismatch !== 0) throw new Error("Invalid Telegram signature");

  const userRaw = params.get("user");
  if (!userRaw) throw new Error("Telegram user is missing");
  const user = JSON.parse(userRaw);
  if (!user?.id) throw new Error("Telegram user ID is missing");
  return { id: String(user.id), first_name: String(user.first_name || "Мастер") };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

  try {
    if (req.method !== "POST") return json({ error: "POST required" }, 405);
    const { TELEGRAM_BOT_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = Deno.env.toObject();
    if (!TELEGRAM_BOT_TOKEN || !SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ error: "Server is not configured" }, 503);
    }
    const body = await req.json();
    const identity = await verifyTelegramInitData(String(body.initData || ""), TELEGRAM_BOT_TOKEN);
    const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    if (body.action === "load") {
      const { data, error } = await db.from("player_progress")
        .select("state,revision,updated_at")
        .eq("telegram_user_id", identity.id)
        .maybeSingle();
      if (error) throw error;
      return json({ player: { id: identity.id, firstName: identity.first_name }, exists: !!data,
        state: data?.state ?? null, revision: data?.revision ?? 0, updatedAt: data?.updated_at ?? null });
    }

    if (body.action === "save") {
      if (!body.state || typeof body.state !== "object" || Array.isArray(body.state)) {
        return json({ error: "Invalid state" }, 400);
      }
      const { data, error } = await db.rpc("save_player_progress", {
        p_telegram_user_id: identity.id,
        p_state: body.state,
      }).single();
      if (error) throw error;
      return json({ revision: data.saved_revision, updatedAt: data.saved_at });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    console.error("player-sync:", error);
    return json({ error: error instanceof Error ? error.message : "Unexpected error" }, 401);
  }
});
