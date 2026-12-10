import express from 'express';
import serverless from 'serverless-http';
import dotenv from 'dotenv';
import { Resend } from 'resend';
import { createHash } from 'node:crypto';
dotenv.config();

const resend = new Resend(process.env.RESEND_API_KEY);

const app = express();
const router = express.Router();

// ===============================================================
// CORS — strict origin allowlist (no *.netlify.app previews)
// ===============================================================
// Requests that carry a disallowed Origin are rejected with 403. Requests with
// no Origin header (server-to-server calls, curl, health checks) are allowed.
const ALLOWED_HOSTNAMES = new Set(['n1code.dev', 'www.n1code.dev', 'localhost', '127.0.0.1']);

function isAllowedOrigin(origin) {
  if (!origin) return true;
  try {
    return ALLOWED_HOSTNAMES.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (!isAllowedOrigin(origin)) {
    return res.status(403).json({ error: 'Origin not allowed' });
  }

  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json());

// ===============================================================
// Contact hardening constants
// ===============================================================
// Turnstile only counts a token as valid when it was solved on the hostname in
// this list AND with action === 'contact' (both are pinned at the client).
const ALLOWED_TURNSTILE_HOSTNAMES = new Set(['n1code.dev', 'www.n1code.dev', 'localhost', '127.0.0.1']);

const LIMITS = { name: 100, email: 200, message: 5000 };
// Reject whitespace, '@', commas and semicolons so a header-injection style
// reply-to such as 'a@b.com,c@d.com' can never validate.
const EMAIL_RE = /^[^\s@;,]+@[^\s@;,]+\.[^\s@;,]+$/;

const contactTo = () => process.env.CONTACT_TO || 'info@n1code.dev';

/** Drop entries older than maxAgeMs from a timestamp-keyed Map. */
function pruneMap(map, maxAgeMs, now = Date.now()) {
  for (const [key, when] of map) {
    if (now - when > maxAgeMs) map.delete(key);
  }
}

/** Evict oldest-inserted keys until the Map is at or below maxKeys. */
function pruneMapToCap(map, maxKeys) {
  let overflow = map.size - maxKeys;
  if (overflow <= 0) return;
  for (const key of map.keys()) {
    map.delete(key);
    if (--overflow <= 0) break;
  }
}

// Advisory, per-instance rate limit. Netlify may run many cold function
// instances, each with its own memory — this is a best-effort speed bump, not a
// hard guarantee. Only a shared store (e.g. Firestore/Redis) could enforce that.
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX = 5;
const RATE_MAX_KEYS = 1000;
const rateBuckets = new Map();

function isRateLimited(ip) {
  const now = Date.now();

  // Prune every bucket first: expired timestamps are dropped and empty buckets
  // removed, so the Map cannot grow without bound.
  for (const [key, hits] of rateBuckets) {
    const fresh = hits.filter((t) => now - t < RATE_WINDOW_MS);
    if (fresh.length === 0) rateBuckets.delete(key);
    else rateBuckets.set(key, fresh);
  }

  const hits = rateBuckets.get(ip) || [];
  if (hits.length >= RATE_MAX) return true;

  hits.push(now);
  rateBuckets.set(ip, hits);

  // Hard size cap: a flood of distinct IPs can still push the Map past the
  // limit, so evict the oldest-inserted keys down to the cap.
  pruneMapToCap(rateBuckets, RATE_MAX_KEYS);

  return false;
}

// Duplicate guard: identical (name|email|message) within the window is dropped
// silently. The early check only PEEKS — the key is recorded after a successful
// send, so a failed attempt (bad token / Resend error) never blocks a retry.
const DEDUPE_WINDOW_MS = 10 * 60 * 1000;
const DEDUPE_MAX_KEYS = 1000;
const seenSubmissions = new Map();

function submissionKey(name, email, message) {
  return createHash('sha256').update(`${name}|${email}|${message}`).digest('hex');
}

function isDuplicate(key) {
  const now = Date.now();
  pruneMap(seenSubmissions, DEDUPE_WINDOW_MS, now);
  const previous = seenSubmissions.get(key);
  return typeof previous === 'number' && now - previous < DEDUPE_WINDOW_MS;
}

function rememberSubmission(key) {
  seenSubmissions.set(key, Date.now());
  pruneMap(seenSubmissions, DEDUPE_WINDOW_MS);
  pruneMapToCap(seenSubmissions, DEDUPE_MAX_KEYS);
}

// Header-safe: strip CR/LF so a crafted value cannot inject extra mail headers.
const stripCrlf = (value) => String(value).replace(/[\r\n]+/g, ' ').trim();
const normalizeNewlines = (value) => String(value).replace(/\r\n?/g, '\n');

// 1. Health-check endpoint
router.get('/health', (req, res) => {
  res.status(200).json({
    status: "online",
    message: "Netlify serverless API is fully active!",
    timestamp: new Date().toISOString()
  });
});

// 2. Contact form endpoint
router.post('/contact', async (req, res) => {
  try {
    const body = req.body || {};
    const { name, email, message, turnstileToken } = body;

    // (f) Honeypot: a hidden field only a bot fills. Drop silently with a 200.
    if (typeof body.website === 'string' && body.website.trim() !== '') {
      return res.status(200).json({ success: true });
    }

    // (d) Presence + type checks
    if (
      typeof name !== 'string' || name.trim() === '' ||
      typeof email !== 'string' || email.trim() === '' ||
      typeof message !== 'string' || message.trim() === '' ||
      typeof turnstileToken !== 'string' || turnstileToken.trim() === ''
    ) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    // (d) Length caps
    if (name.length > LIMITS.name || email.length > LIMITS.email || message.length > LIMITS.message) {
      return res.status(400).json({ error: "Field too long" });
    }

    // (d) Email format
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: "Invalid email address" });
    }

    const ip = String(req.headers['x-nf-client-connection-ip'] || req.ip || 'unknown');

    // (c) Turnstile — fail closed in production, explicitly-bypassed in dev.
    const isProduction = process.env.CONTEXT === 'production' || process.env.NODE_ENV === 'production';
    const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;

    if (!turnstileSecret) {
      if (isProduction) {
        console.error('TURNSTILE_SECRET_KEY is not configured in production — refusing /contact (fail closed).');
        return res.status(500).json({ error: "Contact is temporarily unavailable." });
      }
      console.warn('TURNSTILE_SECRET_KEY not configured — bypassing Turnstile verification in non-production.');
    } else {
      // (a) application/x-www-form-urlencoded body built with URLSearchParams
      const params = new URLSearchParams({ secret: turnstileSecret, response: turnstileToken });
      if (ip !== 'unknown') params.set('remoteip', ip);

      const verifyResponse = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: params.toString(),
      });

      const verifyData = await verifyResponse.json().catch(() => ({}));

      // (b) Require success + allowlisted hostname + the pinned action.
      const hostnameOk = ALLOWED_TURNSTILE_HOSTNAMES.has(verifyData.hostname);
      const actionOk = verifyData.action === 'contact';
      if (!verifyData.success || !hostnameOk || !actionOk) {
        console.warn('Turnstile verification failed:', {
          success: verifyData.success,
          hostname: verifyData.hostname,
          action: verifyData.action,
          errors: verifyData['error-codes'],
        });
        return res.status(400).json({ error: "Failed security check" });
      }
    }

    // (e) Strip CR/LF from headers and normalise the message body lines.
    const safeName = stripCrlf(name);
    const safeEmail = stripCrlf(email);
    const safeMessage = normalizeNewlines(message);

    // (g) Duplicate guard — READ-ONLY peek, run BEFORE the rate limit so an
    // identical resubmit is answered silently WITHOUT consuming quota. The key
    // is recorded only once the send actually succeeds (below), so a failed
    // first attempt never blocks a genuine identical retry.
    const key = submissionKey(safeName, safeEmail, message);
    if (isDuplicate(key)) {
      return res.status(200).json({ success: true });
    }

    // (h) Advisory per-IP rate limit — counted only AFTER Turnstile passes and
    // only for genuine new submissions, so junk tokens and duplicate resubmits
    // never burn a legitimate visitor's quota.
    if (isRateLimited(ip)) {
      return res.status(429).json({ error: "Too many requests" });
    }

    const { data, error: resendError } = await resend.emails.send({
      from: 'Contact Form <info@n1code.dev>',
      to: contactTo(),
      subject: `New Contact Form Submission from ${safeName}`,
      text: `Name: ${safeName}\nEmail: ${safeEmail}\nMessage:\n${safeMessage}`,
      // resend@6 reads `replyTo` (camelCase) in parseEmailToApiOptions and maps
      // it to the API's reply_to — `reply_to` here would be silently dropped.
      replyTo: safeEmail,
    });

    if (resendError) {
      console.error("Resend API error:", resendError);
      // (j) Generic client message; details stay in the server log.
      return res.status(500).json({ error: "Failed to send message." });
    }

    rememberSubmission(key);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    console.error("Contact handler exception:", error);
    // (j) Generic client message; details stay in the server log.
    return res.status(500).json({ error: "Failed to send message." });
  }
});

// 3. Steam API proxy endpoint
router.get('/steam', async (req, res) => {
  try {
    const { steamId } = req.query;
    if (!steamId || !/^\d{17}$/.test(steamId)) {
      return res.status(400).json({ error: "Missing or invalid steamId" });
    }

    const apiKey = process.env.STEAM_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "STEAM_API_KEY not configured" });
    }

    const url = `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${apiKey}&steamid=${steamId}&include_appinfo=1&include_played_free_games=1&format=json`;

    const response = await fetch(url, { signal: AbortSignal.timeout(8000) });

    // Steam answers 401/403 with an HTML error page, so never assume the body
    // is JSON — and check the status before trying to parse it.
    const raw = await response.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = null;
    }

    if (!response.ok) {
      const detail =
        data?.message ||
        (raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || response.statusText);

      const rejected = response.status === 401 || response.status === 403;
      return res.status(502).json({
        error: `Steam API returned ${response.status}`,
        detail,
        ...(rejected
          ? { hint: "The Steam Web API key was rejected. Re-issue it at https://steamcommunity.com/dev/apikey" }
          : {}),
      });
    }

    if (!data || !data.response) {
      return res.status(502).json({ error: "Steam API returned an unexpected body." });
    }

    const games = Array.isArray(data.response.games) ? data.response.games : [];

    // A 200 with an empty list means the profile's game details are private,
    // which is different from the profile owning no games.
    return res.status(200).json({ games, privateProfile: games.length === 0 });
  } catch (error) {
    console.error("Steam API proxy error:", error);
    // Generic client message; details stay in the server log.
    res.status(500).json({ error: "Failed to fetch Steam data" });
  }
});

// Prefix configurations for local dev server redirects and Netlify functions routing
app.use('/.netlify/functions/api', router);
app.use('/api', router);
app.use('/', router);

// Final error handler — never leak a stack trace. Malformed JSON is a client
// error (400); anything else is logged server-side and answered generically.
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') {
    console.error('Malformed JSON body:', err.message);
    return res.status(400).json({ error: 'Malformed request body.' });
  }

  console.error('Unhandled API error:', err);
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: 'Internal server error.' });
});

export const handler = serverless(app);
export { app };

// Test-only hook: drop the in-memory rate/dedupe state between tests.
export const __test__ = {
  resetState() {
    rateBuckets.clear();
    seenSubmissions.clear();
  },
};
