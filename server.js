/* ==========================================================================
   Travel Horizon — web server
   Serves the website, reads places from Supabase and receives booking requests
   (saved to Supabase, then sent to Telegram). Visitors can register and sign in
   (Supabase Auth) to see their own requests. Secret keys stay on this server.
   The admin panel talks to Supabase directly and is protected by its RLS rules.
   Run with:  npm start   →   http://localhost:3000   (admin: /admin.html)
   ========================================================================== */

const express = require("express");
const swaggerUi = require("swagger-ui-express");
const { createClient } = require("@supabase/supabase-js");
const openapi = require("./docs/openapi");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID } = process.env;
const PORT = process.env.PORT || 3000;
const ROOT = __dirname;

const supabase = SUPABASE_URL && SUPABASE_SERVICE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

// A fresh client for each sign-up / sign-in, so one visitor's session is never kept for another
const authClient = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
});

const NOT_CONFIGURED = { error: "The database is not configured on the server." };
const clean = (v, max) => String(v ?? "").trim().slice(0, max);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ---------- Simple per-IP rate limit ---------- */
function rateLimiter(max, windowMs) {
  const hits = new Map(); // ip -> { count, until }
  return {
    blocked(ip) {
      const h = hits.get(ip);
      return Boolean(h && h.until > Date.now() && h.count >= max);
    },
    hit(ip) {
      const h = hits.get(ip);
      const active = h && h.until > Date.now();
      if (hits.size > 5000) hits.clear(); // keep memory bounded
      hits.set(ip, { count: active ? h.count + 1 : 1, until: active ? h.until : Date.now() + windowMs });
    },
  };
}

/* ---------- Visitor accounts (Supabase Auth) ---------- */
// Telegram accounts get a made-up address on this domain (Supabase needs one); it is never shown or emailed
const TELEGRAM_EMAIL_DOMAIN = "telegram.travel-horizon.onrender.com";
const isTelegramUser = (u) => Boolean(u.app_metadata?.telegram_id);

const publicUser = (u) => ({
  id: u.id,
  email: isTelegramUser(u) ? null : u.email || null,
  phone: u.phone ? `+${u.phone.replace(/^\+/, "")}` : null,
  name: u.user_metadata?.name || u.user_metadata?.full_name || "",
  provider: isTelegramUser(u) ? "telegram" : u.app_metadata?.provider || "email",
  created_at: u.created_at,
});
const publicSession = (s) => s && {
  access_token: s.access_token,
  refresh_token: s.refresh_token,
  expires_at: s.expires_at,
  token_type: "bearer",
};

// The signed-in user from "Authorization: Bearer <access token>".
// Returns undefined when there is no header, null when the token is invalid or expired.
async function userFromRequest(req) {
  const header = req.get("authorization");
  if (!header) return undefined;
  const token = header.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return null;
  const { data, error } = await supabase.auth.getUser(token);
  if (error) {
    if (error.status && error.status < 500) return null;
    throw error;
  }
  return data.user;
}

async function requireUser(req, res) {
  const user = await userFromRequest(req);
  if (!user) res.status(401).json({ error: "Please sign in." });
  return user;
}

/* ---------- Booking requests ---------- */
function validateBooking(body) {
  const b = {
    name: clean(body.name, 100),
    email: clean(body.email, 150),
    phone: clean(body.phone, 40),
    country: clean(body.country, 80),
    destination: clean(body.destination, 120),
    arrival: clean(body.arrival, 10),
    days: Number(body.days),
    travelers: Number(body.travelers),
    interests: (Array.isArray(body.interests) ? body.interests : []).map((i) => clean(i, 60)).filter(Boolean).slice(0, 10),
    budget: clean(body.budget, 80),
    message: clean(body.message, 1500),
    language: clean(body.language, 5),
  };
  // A day of leeway: the visitor's "today" can be ahead of or behind the server's
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const valid = b.name.length >= 2
    && EMAIL_RE.test(b.email)
    && (!b.phone || /^[+\d@\w][\d\w\s()@._-]{4,39}$/.test(b.phone))
    && b.country
    && /^\d{4}-\d{2}-\d{2}$/.test(b.arrival) && !Number.isNaN(Date.parse(b.arrival)) && b.arrival >= yesterday
    && Number.isInteger(b.days) && b.days >= 1 && b.days <= 60
    && Number.isInteger(b.travelers) && b.travelers >= 1 && b.travelers <= 30;
  return valid ? b : null;
}

const escapeTelegram = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

async function notifyTelegram(b) {
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) return false;
  const rows = [
    ["👤 Name", b.name],
    ["✉️ Email", b.email],
    ["📞 Phone", b.phone],
    ["🌍 Country", b.country],
    ["📍 Destination", b.destination],
    ["🗓 Arrival", b.arrival],
    ["⏳ Days", b.days],
    ["👥 Travellers", b.travelers],
    ["🎯 Interests", b.interests.join(", ")],
    ["💰 Budget", b.budget],
    ["💬 Message", b.message],
  ].filter(([, value]) => value);
  const text = ["<b>🧳 New booking request</b>", ...rows.map(([label, value]) => `<b>${label}:</b> ${escapeTelegram(value)}`)].join("\n");
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: TELEGRAM_CHAT_ID, text, parse_mode: "HTML" }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) console.error("Telegram error:", res.status, await res.text());
    return res.ok;
  } catch (err) {
    console.error("Telegram error:", err.message);
    return false;
  }
}

/* ---------- App ---------- */
const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // hosts like Render put the site behind an HTTPS proxy
app.use(express.json({ limit: "20kb" }));

// Public files only: never serve server.js, package.json or .env
app.use("/css", express.static(path.join(ROOT, "css")));
app.use("/js", express.static(path.join(ROOT, "js")));
app.use("/images", express.static(path.join(ROOT, "images")));
app.get("/vendor/supabase.js", (req, res) => {
  res.sendFile(path.join(ROOT, "node_modules/@supabase/supabase-js/dist/umd/supabase.js"));
});
app.use((req, res, next) => {
  if (req.method !== "GET") return next();
  if (req.path === "/") return res.sendFile(path.join(ROOT, "index.html"));
  const page = req.path.match(/^\/([a-z-]+\.html)$/);
  if (page && fs.existsSync(path.join(ROOT, page[1]))) return res.sendFile(path.join(ROOT, page[1]));
  next();
});

// API documentation: Swagger UI and the raw OpenAPI spec (docs/openapi.js)
app.get("/api-docs.json", (req, res) => res.json(openapi));
app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openapi, {
  customSiteTitle: "Travel Horizon API",
  swaggerOptions: { docExpansion: "list", displayRequestDuration: true, tryItOutEnabled: false, persistAuthorization: true },
}));

// Public Supabase settings for the admin panel and for keeping visitors' sessions in the browser.
// The anon key is safe in a browser: RLS protects the data.
app.get("/api/config", (req, res) => {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  res.json({ url: SUPABASE_URL, anonKey: SUPABASE_ANON_KEY });
});

app.get("/api/places", async (req, res) => {
  if (!supabase) return res.status(503).json(NOT_CONFIGURED);
  const { data, error } = await supabase.from("places").select("*").order("sort").order("id");
  if (error) throw error;
  res.json(data);
});

// Photos that ship with the site, offered in the admin panel's photo list
app.get("/api/images", (req, res) => {
  res.json(fs.readdirSync(path.join(ROOT, "images")).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).map((f) => `images/${f}`));
});

const bookingLimit = rateLimiter(5, 10 * 60 * 1000);

app.post("/api/bookings", async (req, res) => {
  if (!supabase) return res.status(503).json(NOT_CONFIGURED);
  if (req.body?.website) return res.status(201).json({ ok: true }); // hidden field only bots fill in
  if (bookingLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });

  const booking = validateBooking(req.body || {});
  if (!booking) return res.status(400).json({ error: "Please check the form." });

  // Signing in is optional; a signed-in visitor's request appears in their account
  const user = await userFromRequest(req);
  if (user === null) return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  if (user) booking.user_id = user.id;
  bookingLimit.hit(req.ip);

  // Save first: a Telegram outage must not lose the request
  const { data, error } = await supabase.from("bookings").insert(booking).select("id").single();
  if (error) throw error;
  if (await notifyTelegram(booking)) {
    const { error: updateError } = await supabase.from("bookings").update({ telegram_sent: true }).eq("id", data.id);
    if (updateError) console.error("Could not mark booking as sent:", updateError.message);
  }
  res.status(201).json({ ok: true });
});

/* ---------- Accounts ---------- */
const authLimit = rateLimiter(10, 10 * 60 * 1000); // failed sign-ins and all sign-ups, per IP

// Supabase Auth errors that are the visitor's fault, mapped to our answers
function authError(res, error) {
  if (error.code === "user_already_exists" || error.code === "email_exists") {
    return res.status(409).json({ error: "An account with this email already exists." });
  }
  if (error.code === "invalid_credentials") return res.status(401).json({ error: "Wrong email or password." });
  if (error.code === "email_not_confirmed") {
    return res.status(403).json({ error: "Please confirm your email first: open the link we sent you." });
  }
  if (error.code === "weak_password") return res.status(400).json({ error: "The password is too weak." });
  if (error.code === "otp_expired") return res.status(401).json({ error: "The code is wrong or has expired." });
  if (["phone_provider_disabled", "sms_send_failed", "provider_disabled"].includes(error.code)) {
    return res.status(503).json({ error: "Sign-in by phone is not available right now." });
  }
  if (error.status === 429 || /rate limit/i.test(error.code || "")) {
    return res.status(429).json({ error: "Too many requests." });
  }
  if (error.status === 400 || error.status === 422) return res.status(400).json({ error: "Please check the form." });
  throw error;
}

app.post("/api/auth/register", async (req, res) => {
  if (!supabase || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (authLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });
  const name = clean(req.body?.name, 100);
  const email = clean(req.body?.email, 150).toLowerCase();
  const password = String(req.body?.password ?? "");
  if (name.length < 2 || !EMAIL_RE.test(email) || password.length < 8 || password.length > 72
    || email.endsWith(`@${TELEGRAM_EMAIL_DOMAIN}`)) {
    return res.status(400).json({ error: "Please check the form." });
  }
  authLimit.hit(req.ip);

  const { data, error } = await authClient().auth.signUp({
    email,
    password,
    options: { data: { name }, emailRedirectTo: `${req.protocol}://${req.get("host")}/account.html` },
  });
  if (error) return authError(res, error);
  // With email confirmation on, Supabase hides existing accounts by returning a user without identities
  if (!data.user?.identities?.length) return res.status(409).json({ error: "An account with this email already exists." });
  res.status(201).json({
    user: publicUser(data.user),
    session: publicSession(data.session),
    confirmEmail: !data.session,
  });
});

app.post("/api/auth/login", async (req, res) => {
  if (!supabase || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (authLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });
  const email = clean(req.body?.email, 150).toLowerCase();
  const password = String(req.body?.password ?? "");
  if (!EMAIL_RE.test(email) || !password) return res.status(400).json({ error: "Please check the form." });

  const { data, error } = await authClient().auth.signInWithPassword({ email, password });
  if (error) {
    authLimit.hit(req.ip);
    return authError(res, error);
  }
  res.json({ user: publicUser(data.user), session: publicSession(data.session) });
});

/* ----- Which sign-in methods are switched on ----- */
let telegramBot = null; // { name, id } of the bot behind TELEGRAM_BOT_TOKEN, used by the Telegram login button

async function loadTelegramBot() {
  if (!TELEGRAM_BOT_TOKEN) return;
  try {
    const res = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/getMe`, { signal: AbortSignal.timeout(8000) });
    const bot = (await res.json()).result;
    if (bot?.username) telegramBot = { name: bot.username, id: bot.id };
  } catch (err) {
    console.error("Could not read the Telegram bot name:", err.message);
  }
}

let providerCache = { until: 0, value: null };

app.get("/api/auth/providers", async (req, res) => {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (providerCache.until < Date.now()) {
    // Google, Facebook and SMS are switched on in the Supabase dashboard; ask it once a minute
    const settings = await fetch(`${SUPABASE_URL}/auth/v1/settings`, {
      headers: { apikey: SUPABASE_ANON_KEY },
      signal: AbortSignal.timeout(8000),
    }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`Supabase settings: ${r.status}`))));
    const on = settings.external || {};
    providerCache = {
      until: Date.now() + 60 * 1000,
      value: { email: Boolean(on.email), google: Boolean(on.google), facebook: Boolean(on.facebook), phone: Boolean(on.phone) },
    };
  }
  if (!telegramBot) await loadTelegramBot();
  res.json({ ...providerCache.value, telegram: telegramBot?.name || null, telegramBotId: telegramBot?.id || null });
});

/* ----- Phone number: a code by SMS ----- */
const normalizePhone = (v) => {
  const phone = String(v ?? "").replace(/[\s()-]/g, "");
  return /^\+[1-9]\d{7,14}$/.test(phone) ? phone : null;
};

app.post("/api/auth/phone", async (req, res) => {
  if (!supabase || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (authLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });
  const phone = normalizePhone(req.body?.phone);
  if (!phone) return res.status(400).json({ error: "Please check the form." });
  authLimit.hit(req.ip); // every SMS costs money: count them all
  const { error } = await authClient().auth.signInWithOtp({ phone });
  if (error) return authError(res, error);
  res.json({ ok: true });
});

app.post("/api/auth/phone/verify", async (req, res) => {
  if (!supabase || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (authLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });
  const phone = normalizePhone(req.body?.phone);
  const code = String(req.body?.code ?? "").trim();
  if (!phone || !/^\d{6}$/.test(code)) return res.status(400).json({ error: "Please check the form." });
  const { data, error } = await authClient().auth.verifyOtp({ phone, token: code, type: "sms" });
  if (error) {
    authLimit.hit(req.ip);
    return authError(res, error);
  }
  res.json({ user: publicUser(data.user), session: publicSession(data.session) });
});

/* ----- Telegram Login Widget ----- */
// https://core.telegram.org/widgets/login#checking-authorization
const TELEGRAM_FIELDS = ["id", "first_name", "last_name", "username", "photo_url", "auth_date"];

function checkTelegramLogin(body) {
  if (!TELEGRAM_BOT_TOKEN || typeof body?.hash !== "string" || !/^[a-f0-9]{64}$/.test(body.hash)) return null;
  const fields = TELEGRAM_FIELDS.filter((k) => body[k] !== undefined && body[k] !== null && body[k] !== "");
  const dataCheck = fields.sort().map((k) => `${k}=${body[k]}`).join("\n");
  const secret = crypto.createHash("sha256").update(TELEGRAM_BOT_TOKEN).digest();
  const expected = crypto.createHmac("sha256", secret).update(dataCheck).digest();
  if (!crypto.timingSafeEqual(expected, Buffer.from(body.hash, "hex"))) return null;
  const age = Date.now() / 1000 - Number(body.auth_date);
  if (!(age >= -300 && age < 24 * 60 * 60)) return null; // a login is valid for one day
  return Object.fromEntries(fields.map((k) => [k, String(body[k])]));
}

app.post("/api/auth/telegram", async (req, res) => {
  if (!supabase || !SUPABASE_ANON_KEY) return res.status(503).json(NOT_CONFIGURED);
  if (!TELEGRAM_BOT_TOKEN) return res.status(503).json({ error: "Telegram sign-in is not configured." });
  if (authLimit.blocked(req.ip)) return res.status(429).json({ error: "Too many requests." });
  const tg = checkTelegramLogin(req.body);
  if (!tg || !/^\d{1,20}$/.test(tg.id)) {
    authLimit.hit(req.ip);
    return res.status(401).json({ error: "Telegram sign-in could not be verified." });
  }

  const email = `telegram-${tg.id}@${TELEGRAM_EMAIL_DOMAIN}`;
  const metadata = {
    name: clean([tg.first_name, tg.last_name].filter(Boolean).join(" ") || tg.username || "", 100),
    provider: "telegram",
    telegram_id: tg.id,
    telegram_username: tg.username || "",
    avatar_url: tg.photo_url || "",
  };
  // First sign-in creates the account; after that the name and photo are kept up to date.
  // app_metadata can only be set with the secret key, so it proves the account was made here for this Telegram id.
  const { error: createError } = await supabase.auth.admin.createUser({
    email, email_confirm: true, user_metadata: metadata, app_metadata: { telegram_id: tg.id },
  });
  if (createError && createError.code !== "email_exists") throw createError;
  // A one-time sign-in link, used right away on the server instead of being emailed
  const { data: link, error: linkError } = await supabase.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) throw linkError;
  if (String(link.user.app_metadata?.telegram_id) !== tg.id) {
    console.error(`Telegram sign-in refused: ${email} exists but was not created by Telegram sign-in.`);
    return res.status(409).json({ error: "This Telegram account cannot be used to sign in." });
  }
  if (createError) await supabase.auth.admin.updateUserById(link.user.id, { user_metadata: metadata });
  const { data, error } = await authClient().auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (error) throw error;
  res.json({ user: publicUser({ ...data.user, user_metadata: { ...data.user.user_metadata, ...metadata } }), session: publicSession(data.session) });
});

app.get("/api/auth/me", async (req, res) => {
  if (!supabase) return res.status(503).json(NOT_CONFIGURED);
  const user = await requireUser(req, res);
  if (user) res.json(publicUser(user));
});

app.get("/api/my/bookings", async (req, res) => {
  if (!supabase) return res.status(503).json(NOT_CONFIGURED);
  const user = await requireUser(req, res);
  if (!user) return;
  const { data, error } = await supabase.from("bookings")
    .select("id, created_at, destination, arrival, days, travelers, interests, budget, message, status")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  res.json(data);
});

app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));
app.use((err, req, res, next) => {
  if (err.status && err.status < 500) return res.status(err.status).json({ error: "Bad request." });
  console.error(err);
  res.status(500).json({ error: "Server error." });
});

app.listen(PORT, (err) => {
  if (err) {
    console.error(err.code === "EADDRINUSE"
      ? `Port ${PORT} is already in use — the site is probably already running in another terminal.`
      : `Could not start the server: ${err.message}`);
    process.exit(1);
  }
  if (!supabase || !SUPABASE_ANON_KEY) console.warn("Supabase is not configured: set the variables from .env.example.");
  if (!TELEGRAM_BOT_TOKEN || !TELEGRAM_CHAT_ID) console.warn("Telegram is not configured: booking requests will only be saved.");
  loadTelegramBot();
  console.log(`Travel Horizon is running → http://localhost:${PORT}`);
  console.log(`Admin panel              → http://localhost:${PORT}/admin.html`);
});
