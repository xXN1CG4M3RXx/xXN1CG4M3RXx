import { describe, it, expect, vi, beforeEach } from 'vitest';
import request from 'supertest';
import { app, __test__ } from '../netlify/functions/api.js';

const { sendMock } = vi.hoisted(() => ({
  sendMock: vi.fn().mockResolvedValue({ data: { id: 'test-email-id' }, error: null }),
}));

vi.mock('resend', () => ({
  Resend: class {
    constructor() {
      this.emails = { send: sendMock };
    }
  },
}));

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  statusText: `status ${status}`,
  text: () => Promise.resolve(JSON.stringify(body)),
  json: () => Promise.resolve(body),
});

// Default: a valid Turnstile verdict solved on an allowlisted host with the
// pinned `contact` action. Individual tests override the next call to inject a
// bad verdict.
global.fetch = vi.fn().mockImplementation((url) => {
  if (String(url).includes('siteverify')) {
    return Promise.resolve(jsonResponse({ success: true, hostname: 'n1code.dev', action: 'contact' }));
  }
  return Promise.resolve(jsonResponse({}));
});

const restoreEnv = (key, value) => {
  if (value === undefined) delete process.env[key];
  else process.env[key] = value;
};

const postContact = (body, ip = '203.0.113.5') =>
  request(app).post('/api/contact').set('x-nf-client-connection-ip', ip).send(body);

describe('Netlify API Serverless Functions', () => {
  beforeEach(() => {
    // Deterministic: clear the module's per-instance rate/dedupe state so no
    // test depends on unique IPs or unique text to avoid cross-talk.
    __test__.resetState();
    sendMock.mockClear();
    global.fetch.mockClear();
    process.env.TURNSTILE_SECRET_KEY = 'test-turnstile-secret';
    delete process.env.CONTEXT;
  });

  it('GET /api/health should return online status', async () => {
    const res = await request(app).get('/api/health');
    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('status', 'online');
  });

  // --- CORS origin allowlist ------------------------------------------------

  it('POST /api/contact rejects a disallowed Origin with 403 (no send)', async () => {
    const res = await request(app)
      .post('/api/contact')
      .set('Origin', 'https://evil.example')
      .send({ name: 'Origin', email: 'o@example.com', message: 'blocked', turnstileToken: 'tok' });

    expect(res.statusCode).toEqual(403);
    expect(res.body.error).toBe('Origin not allowed');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('POST /api/contact accepts an allowlisted Origin and echoes CORS headers', async () => {
    const res = await request(app)
      .post('/api/contact')
      .set('Origin', 'https://n1code.dev')
      .send({ name: 'Cors', email: 'cors@example.com', message: 'allowed origin', turnstileToken: 'tok' });

    expect(res.statusCode).toEqual(200);
    expect(res.headers['access-control-allow-origin']).toBe('https://n1code.dev');
  });

  // --- Field validation -----------------------------------------------------

  it('POST /api/contact should return 400 if fields are missing', async () => {
    const res = await request(app).post('/api/contact').send({ name: 'Test' });
    expect(res.statusCode).toEqual(400);
    expect(res.body).toHaveProperty('error', 'Missing required fields');
  });

  it('POST /api/contact rejects an over-length name', async () => {
    const res = await postContact({ name: 'n'.repeat(101), email: 'x@example.com', message: 'hi', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toBe('Field too long');
  });

  it('POST /api/contact rejects an over-length message', async () => {
    const res = await postContact({ name: 'Long', email: 'long@example.com', message: 'm'.repeat(5001), turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toBe('Field too long');
  });

  it('POST /api/contact rejects a malformed email address', async () => {
    const res = await postContact({ name: 'Bad', email: 'not-an-email', message: 'hi', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toBe('Invalid email address');
  });

  it('POST /api/contact rejects a comma-joined multi-address email', async () => {
    const res = await postContact({ name: 'Multi', email: 'a@b.com,c@d.com', message: 'hi', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toBe('Invalid email address');
  });

  it('POST /api/contact rejects a semicolon-joined multi-address email', async () => {
    const res = await postContact({ name: 'Multi', email: 'a@b.com;c@d.com', message: 'hi', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(res.body.error).toBe('Invalid email address');
  });

  // --- Turnstile ------------------------------------------------------------

  it('POST /api/contact should successfully send an email with the pinned identity', async () => {
    const res = await postContact({ name: 'Ada', email: 'ada@example.com', message: 'First message', turnstileToken: 'mock-token' });

    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('success', true);

    // Every n1code.dev email goes through info@ — notification and sender alike.
    const payload = sendMock.mock.calls.at(-1)[0];
    expect(payload.from).toBe('Contact Form <info@n1code.dev>');
    expect(payload.to).toBe('info@n1code.dev');
    // resend@6 reads `replyTo`, not `reply_to` — this assertion catches a
    // silently-dropped visitor reply address.
    expect(payload.replyTo).toBe('ada@example.com');
  });

  it('POST /api/contact encodes the siteverify body with URLSearchParams', async () => {
    const res = await postContact({ name: 'Grace', email: 'grace@example.com', message: 'Second message', turnstileToken: 'token-123' });
    expect(res.statusCode).toEqual(200);

    const call = global.fetch.mock.calls.find(([url]) => String(url).includes('siteverify'));
    expect(call).toBeTruthy();

    const [, opts] = call;
    expect(opts.headers['Content-Type']).toBe('application/x-www-form-urlencoded');
    const params = new URLSearchParams(opts.body);
    expect(params.get('secret')).toBe('test-turnstile-secret');
    expect(params.get('response')).toBe('token-123');
    expect(params.get('remoteip')).toBeTruthy();
  });

  it('POST /api/contact rejects a token solved on a non-allowlisted hostname', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse({ success: true, hostname: 'evil.example', action: 'contact' }));
    const res = await postContact({ name: 'Mallory', email: 'm@example.com', message: 'hostname mismatch', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('POST /api/contact rejects a token with the wrong action', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse({ success: true, hostname: 'n1code.dev', action: 'reply' }));
    const res = await postContact({ name: 'Eve', email: 'eve@example.com', message: 'action mismatch', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('POST /api/contact rejects a failed Turnstile verdict', async () => {
    global.fetch.mockResolvedValueOnce(jsonResponse({ success: false, hostname: 'n1code.dev', action: 'contact' }));
    const res = await postContact({ name: 'Trudy', email: 'trudy@example.com', message: 'failed verdict', turnstileToken: 'tok' });
    expect(res.statusCode).toEqual(400);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('POST /api/contact fails closed in production when TURNSTILE_SECRET_KEY is unset', async () => {
    const savedContext = process.env.CONTEXT;
    const savedSecret = process.env.TURNSTILE_SECRET_KEY;
    delete process.env.TURNSTILE_SECRET_KEY;
    process.env.CONTEXT = 'production';

    try {
      const res = await postContact({ name: 'Prod', email: 'prod@example.com', message: 'prod fail closed', turnstileToken: 'tok' });
      expect(res.statusCode).toEqual(500);
      expect(sendMock).not.toHaveBeenCalled();
    } finally {
      restoreEnv('CONTEXT', savedContext);
      restoreEnv('TURNSTILE_SECRET_KEY', savedSecret);
    }
  });

  // --- Honeypot / dedupe / rate limit --------------------------------------

  it('POST /api/contact silently succeeds (200) on a filled honeypot without sending', async () => {
    const res = await postContact({
      name: 'Bot',
      email: 'bot@example.com',
      message: 'spam',
      turnstileToken: 'tok',
      website: 'http://spam.example',
    });
    expect(res.statusCode).toEqual(200);
    expect(res.body).toHaveProperty('success', true);
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('POST /api/contact silently 200s an exact duplicate without a second send', async () => {
    const body = { name: 'Dup', email: 'dup@example.com', message: 'same message', turnstileToken: 'tok' };

    const first = await postContact(body, '203.0.113.8');
    const second = await postContact(body, '203.0.113.8');

    expect(first.statusCode).toEqual(200);
    expect(second.statusCode).toEqual(200);
    expect(second.body).toHaveProperty('success', true);
    expect(sendMock).toHaveBeenCalledTimes(1);
  });

  it('a FAILED first attempt does NOT block an identical retry (dedupe records only on success)', async () => {
    sendMock.mockResolvedValueOnce({ data: null, error: { message: 'smtp down' } });
    const body = { name: 'Retry', email: 'retry@example.com', message: 'please retry', turnstileToken: 'tok' };

    const first = await postContact(body, '203.0.113.9');
    expect(first.statusCode).toEqual(500);

    // Identical retry must go through: the failed first attempt was never recorded.
    const second = await postContact(body, '203.0.113.9');
    expect(second.statusCode).toEqual(200);
    expect(second.body).toHaveProperty('success', true);
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it('rate-limits the 6th request from one IP with 429', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await postContact(
        { name: 'Rita', email: 'rita@example.com', message: `message ${i}`, turnstileToken: 'tok' },
        '203.0.113.7'
      );
      expect(res.statusCode).toEqual(200);
    }

    const sixth = await postContact(
      { name: 'Rita', email: 'rita@example.com', message: 'message 5', turnstileToken: 'tok' },
      '203.0.113.7'
    );
    expect(sixth.statusCode).toEqual(429);
    expect(sixth.body.error).toBe('Too many requests');
  });

  it('POST /api/contact strips CR/LF from headers and normalises the message body', async () => {
    const res = await postContact({
      name: 'Jane\r\nBcc: leak@example.com',
      email: 'jane.doe@example.com',
      message: 'line1\r\nline2\r\nline3',
      turnstileToken: 'tok',
    });
    expect(res.statusCode).toEqual(200);

    const payload = sendMock.mock.calls.at(-1)[0];
    expect(payload.subject).toBe('New Contact Form Submission from Jane Bcc: leak@example.com');
    expect(payload.subject).not.toMatch(/[\r\n]/);
    expect(payload.replyTo).toBe('jane.doe@example.com');
    expect(payload.text).toContain('line1\nline2\nline3');
    expect(payload.text).not.toContain('\r');
  });

  // --- Error handling -------------------------------------------------------

  it('returns a generic 400 for a malformed JSON body (no stack trace)', async () => {
    const res = await request(app)
      .post('/api/contact')
      .set('Content-Type', 'application/json')
      .send('{"name": "broken"');

    expect(res.statusCode).toEqual(400);
    expect(res.body).toEqual({ error: 'Malformed request body.' });
  });

  // --- Steam proxy (unchanged) ---------------------------------------------

  it('GET /api/steam should return 400 if steamId is missing', async () => {
    const res = await request(app).get('/api/steam');
    expect(res.statusCode).toEqual(400);
    expect(res.body).toHaveProperty('error', 'Missing or invalid steamId');
  });

  it('GET /api/steam should return 500 when STEAM_API_KEY is not set', async () => {
    const saved = process.env.STEAM_API_KEY;
    delete process.env.STEAM_API_KEY;

    try {
      const res = await request(app).get('/api/steam?steamId=76561199588417853');
      expect(res.statusCode).toEqual(500);
      expect(res.body).toHaveProperty('error', 'STEAM_API_KEY not configured');
    } finally {
      if (saved === undefined) delete process.env.STEAM_API_KEY;
      else process.env.STEAM_API_KEY = saved;
    }
  });

  it('GET /api/steam reports an HTML rejection instead of throwing a SyntaxError', async () => {
    process.env.STEAM_API_KEY = 'test-key';
    const html = '<html><head><title>Unauthorized</title></head><body><h1>Access is denied.</h1></body></html>';
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 401,
      statusText: 'Unauthorized',
      text: () => Promise.resolve(html),
    });

    try {
      const res = await request(app).get('/api/steam?steamId=76561199588417853');
      expect(res.statusCode).toEqual(502);
      expect(res.body.error).toContain('Steam API returned 401');
      expect(res.body.detail).toContain('Access is denied');
      expect(res.body.hint).toContain('steamcommunity.com/dev/apikey');
    } finally {
      delete process.env.STEAM_API_KEY;
    }
  });

  it('GET /api/steam returns games and reports a private profile', async () => {
    process.env.STEAM_API_KEY = 'test-key';
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: () =>
        Promise.resolve(JSON.stringify({
          response: { game_count: 1, games: [{ appid: 730, name: 'Counter-Strike 2', playtime_forever: 600 }] },
        })),
    });

    try {
      const res = await request(app).get('/api/steam?steamId=76561199588417853');
      expect(res.statusCode).toEqual(200);
      expect(res.body.privateProfile).toBe(false);
      expect(res.body.games).toHaveLength(1);
      expect(res.body.games[0]).toHaveProperty('name', 'Counter-Strike 2');
    } finally {
      delete process.env.STEAM_API_KEY;
    }
  });

  it('GET /api/steam flags an empty library as a private profile', async () => {
    process.env.STEAM_API_KEY = 'test-key';
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      statusText: 'OK',
      text: () => Promise.resolve(JSON.stringify({ response: {} })),
    });

    try {
      const res = await request(app).get('/api/steam?steamId=76561199588417853');
      expect(res.statusCode).toEqual(200);
      expect(res.body.games).toEqual([]);
      expect(res.body.privateProfile).toBe(true);
    } finally {
      delete process.env.STEAM_API_KEY;
    }
  });
});
