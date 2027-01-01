const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const net = require("node:net");
const { QuizGame } = require("./game");
const { parseDocx } = require("./docx");
const { qrSvg } = require("./qr");

const ROOT = path.resolve(__dirname, "..");
const PUBLIC = path.join(ROOT, "public");
const HOST_PASSWORD_SCRYPT = Object.freeze({ N: 2 ** 17, r: 8, p: 1, maxmem: 256 * 1024 * 1024 });
const HOST_PASSWORD_KEY_LENGTH = 64;
const STATIC = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/player", ["player.html", "text/html; charset=utf-8"]],
  ["/tv", ["tv.html", "text/html; charset=utf-8"]],
  ["/host", ["host.html", "text/html; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]]
]);

function securityHeaders(response, contentType = "application/json; charset=utf-8") {
  response.setHeader("Content-Type", contentType);
  response.setHeader("Cache-Control", "no-store");
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}

function json(response, status, value) {
  securityHeaders(response);
  response.statusCode = status;
  response.end(JSON.stringify(value));
}

function readBody(request, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error("BODY_TOO_LARGE"));
        request.destroy();
      } else chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks)));
    request.on("error", reject);
  });
}

function validateBindAddress(value) {
  if (net.isIP(value) !== 4 || value === "0.0.0.0") throw new Error("HOST must be a concrete local IPv4 address");
  return value;
}

function createQuizServer(options = {}) {
  const databasePath = options.databasePath || path.join(ROOT, "data", "quiz.db");
  fs.mkdirSync(path.dirname(databasePath), { recursive: true });
  const maxPlayers = Number(options.maxPlayers ?? process.env.QUIZ_MAX_PLAYERS ?? 25);
  if (!Number.isInteger(maxPlayers) || maxPlayers < 1 || maxPlayers > 1000) throw new Error("QUIZ_MAX_PLAYERS must be an integer between 1 and 1000");
  let hostPassword = options.hostPassword || process.env.QUIZ_HOST_PASSWORD;
  if (!hostPassword || hostPassword.length < 7) throw new Error("QUIZ_HOST_PASSWORD must contain at least 7 characters");
  const game = new QuizGame(databasePath, { maxPlayers });
  const hostPasswordSalt = crypto.randomBytes(16);
  const expectedPassword = crypto.scryptSync(hostPassword, hostPasswordSalt, HOST_PASSWORD_KEY_LENGTH, HOST_PASSWORD_SCRYPT);
  hostPassword = null;
  const hostSessionTtlMs = Number(options.hostSessionTtlMs || 8 * 60 * 60 * 1000);
  if (!Number.isFinite(hostSessionTtlMs) || hostSessionTtlMs < 100 || hostSessionTtlMs > 24 * 60 * 60 * 1000) throw new Error("Invalid host session TTL");
  const failedHostLogins = new Map();
  const hostSessions = new Map();
  const joinAttempts = new Map();
  let activeHostPasswordChecks = 0;
  const rateLimited = (attempts, key, limit, windowMs) => {
    const now = Date.now();
    const current = attempts.get(key);
    const entry = !current || current.resetAt <= now ? { count: 0, resetAt: now + windowMs } : current;
    entry.count += 1;
    attempts.set(key, entry);
    return entry.count > limit;
  };
  const authenticateHostPassword = async (request, supplied) => {
    const key = request.socket.remoteAddress || "unknown";
    const failure = failedHostLogins.get(key);
    if (failure && failure.blockedUntil > Date.now()) return { ok: false, status: 429, error: "HOST_RATE_LIMIT" };
    if (activeHostPasswordChecks >= 1) return { ok: false, status: 429, error: "HOST_RATE_LIMIT" };
    activeHostPasswordChecks += 1;
    try {
      const actual = await new Promise((resolve, reject) => {
        crypto.scrypt(typeof supplied === "string" ? supplied : "", hostPasswordSalt, HOST_PASSWORD_KEY_LENGTH, HOST_PASSWORD_SCRYPT, (error, derivedKey) => {
          if (error) reject(error);
          else resolve(derivedKey);
        });
      });
      if (crypto.timingSafeEqual(expectedPassword, actual)) {
        failedHostLogins.delete(key);
        return { ok: true };
      }
      const attempts = (failure && failure.attempts || 0) + 1;
      failedHostLogins.set(key, { attempts, blockedUntil: attempts >= 5 ? Date.now() + 30000 : 0 });
      return { ok: false, status: attempts >= 5 ? 429 : 401, error: attempts >= 5 ? "HOST_RATE_LIMIT" : "HOST_AUTH" };
    } finally {
      activeHostPasswordChecks -= 1;
    }
  };
  const authenticateHostSession = (request) => {
    const supplied = request.headers["x-host-token"];
    if (typeof supplied !== "string") return false;
    const key = crypto.createHash("sha256").update(supplied).digest("hex");
    const expiresAt = hostSessions.get(key);
    if (!expiresAt || expiresAt <= Date.now()) {
      hostSessions.delete(key);
      return false;
    }
    return true;
  };
  const sameOrigin = (request) => {
    if (!request.headers.origin) return true;
    try { return new URL(request.headers.origin).host === request.headers.host; } catch { return false; }
  };

  const server = http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
      if (request.method === "GET" && STATIC.has(url.pathname)) {
        const [file, type] = STATIC.get(url.pathname);
        securityHeaders(response, type);
        response.end(fs.readFileSync(path.join(PUBLIC, file)));
        return;
      }
      if (request.method === "GET" && url.pathname === "/qr.svg") {
        const target = url.searchParams.get("text") || "";
        if (target.length > 106) return json(response, 400, { error: "QR_TEXT_TOO_LONG" });
        securityHeaders(response, "image/svg+xml; charset=utf-8");
        response.end(qrSvg(target));
        return;
      }
      if (request.method === "GET" && url.pathname === "/api/tv/state") {
        return json(response, 200, game.snapshot("tv"));
      }
      if (request.method === "GET" && url.pathname === "/api/host/state") {
        if (!authenticateHostSession(request)) return json(response, 401, { error: "HOST_AUTH" });
        return json(response, 200, game.snapshot("host"));
      }
      if (request.method !== "GET" && !sameOrigin(request)) return json(response, 403, { error: "ORIGIN" });
      if (request.method === "POST" && url.pathname === "/api/host/login") {
        const body = JSON.parse((await readBody(request, 4096)).toString("utf8"));
        const auth = await authenticateHostPassword(request, body.password);
        if (!auth.ok) return json(response, auth.status, { error: auth.error });
        const token = crypto.randomBytes(32).toString("base64url");
        const expiresAt = Date.now() + hostSessionTtlMs;
        hostSessions.set(crypto.createHash("sha256").update(token).digest("hex"), expiresAt);
        return json(response, 200, { token, expiresAt });
      }
      if (request.method === "POST" && url.pathname === "/api/player/state") {
        const body = JSON.parse((await readBody(request, 4096)).toString("utf8"));
        return json(response, 200, game.snapshot("player", body.token));
      }
      if (request.method === "POST" && url.pathname === "/api/join") {
        const body = JSON.parse((await readBody(request, 4096)).toString("utf8"));
        const key = request.socket.remoteAddress || "unknown";
        if (!game.hasPlayerToken(body.token) && rateLimited(joinAttempts, key, 30, 60000)) return json(response, 429, { error: "JOIN_RATE_LIMIT" });
        return json(response, 200, game.join(body.name, body.pin, body.token));
      }
      if (request.method === "POST" && url.pathname === "/api/answer") {
        const body = JSON.parse((await readBody(request, 4096)).toString("utf8"));
        return json(response, 200, game.submit(body.token, body.answerId));
      }
      if (request.method === "POST" && url.pathname === "/api/host/import-batch") {
        if (!authenticateHostSession(request)) return json(response, 401, { error: "HOST_AUTH" });
        if (request.headers["content-type"] !== "application/json") return json(response, 415, { error: "DOCX_CONTENT_TYPE" });
        const body = JSON.parse((await readBody(request, 12 * 1024 * 1024)).toString("utf8"));
        if (!Array.isArray(body.files) || body.files.length < 1 || body.files.length > 25) throw new Error("DOCX_BATCH");
        const allQuestions = [];
        for (const file of body.files) {
          const filename = typeof file?.name === "string" && file.name.trim() ? path.basename(file.name.trim()).slice(0, 120) : "Unbekannte Datei";
          if (!file || typeof file.name !== "string" || file.name.length > 255 || typeof file.data !== "string" || file.data.length > 3 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(file.data)) {
            return json(response, 400, { error: "DOCX_IMPORT_FAILED", filename, reason: "DOCX_BATCH" });
          }
          try {
            allQuestions.push(...parseDocx(Buffer.from(file.data, "base64")));
          } catch (error) {
            const reason = /^DOCX_/.test(error.message) ? error.message : "DOCX_IMPORT_FAILED";
            return json(response, 400, { error: "DOCX_IMPORT_FAILED", filename, reason });
          }
        }
        return json(response, 200, { ok: true, files: body.files.length, ...game.importQuestions(allQuestions) });
      }
      if (request.method === "POST" && url.pathname === "/api/host/sample") {
        if (!authenticateHostSession(request)) return json(response, 401, { error: "HOST_AUTH" });
        const sample = JSON.parse(fs.readFileSync(path.join(ROOT, "fixtures", "synthetic-quiz.json"), "utf8"));
        return json(response, 200, { ok: true, ...game.importQuestions(sample) });
      }
      if (request.method === "POST" && url.pathname.startsWith("/api/host/")) {
        if (!authenticateHostSession(request)) return json(response, 401, { error: "HOST_AUTH" });
        const action = url.pathname.slice("/api/host/".length);
        let body = {};
        if (Number(request.headers["content-length"] || 0) > 0) body = JSON.parse((await readBody(request, 4096)).toString("utf8"));
        if (action === "start") game.start(body.durationMs);
        else if (action === "reveal") game.reveal();
        else if (action === "next") game.next();
        else if (action === "pause") game.pause();
        else if (action === "resume") game.resume();
        else if (action === "reset") game.reset();
        else return json(response, 404, { error: "NOT_FOUND" });
        return json(response, 200, { ok: true, state: game.snapshot("host") });
      }
      json(response, 404, { error: "NOT_FOUND" });
    } catch (error) {
      const known = /^(INVALID_|UNKNOWN_|NAME_|NOT_|NO_|QUESTION_|DOCX_|BODY_|QR_|JOIN_|PLAYER_)/.test(error.message);
      json(response, known ? 400 : 500, { error: known ? error.message : "INTERNAL_ERROR" });
    }
  });
  server.on("close", () => game.close());
  return { server, game };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = validateBindAddress(process.env.HOST || "127.0.0.1");
  const { server } = createQuizServer();
  server.listen(port, host, () => {
    const address = server.address();
    console.log(`Quiz Among Friends: http://${address.address}:${address.port}`);
  });
}

module.exports = { createQuizServer, validateBindAddress };
