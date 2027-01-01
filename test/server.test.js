const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createQuizServer, validateBindAddress } = require("../src/server");
const { QuizGame } = require("../src/game");
const { tempDatabase, docx } = require("../test-support/helpers");

const syntheticDocxQuestion = { text: "Synthetische Batchfrage?", correct: "Ja", false1: "Nein", false2: "Vielleicht", false3: "Unbekannt" };

async function runningServer(options = {}) {
  const temp = tempDatabase();
  const created = createQuizServer({ databasePath: temp.databasePath, hostPassword: "synthetic-password", ...options });
  await new Promise((resolve) => created.server.listen(0, "127.0.0.1", resolve));
  return { ...created, temp, base: `http://127.0.0.1:${created.server.address().port}` };
}

async function closeServer(context) {
  await new Promise((resolve) => context.server.close(resolve));
  fs.rmSync(context.temp.directory, { recursive: true, force: true });
}

test("HTTP API protects joins, sessions, answers and atomic imports", async () => {
  const context = await runningServer();
  const { base } = context;
  const post = async (route, body, headers = {}) => {
    const response = await fetch(`${base}${route}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, ...headers }, body: JSON.stringify(body || {}) });
    return { response, body: await response.json() };
  };
  const hostState = (headers) => fetch(`${base}/api/host/state`, { headers }).then((response) => response.json());
  try {
    const home = await fetch(base);
    assert.equal(home.status, 200);
    assert.match(home.headers.get("content-security-policy"), /default-src 'self'/);
    assert.equal((await fetch(`${base}/api/host/state`, { headers: { "X-Host-Password": "synthetic-password" } })).status, 401);
    const login = await post("/api/host/login", { password: "synthetic-password" });
    assert.equal(login.response.status, 200);
    assert.ok(login.body.token.length >= 40);
    const hostHeaders = { "X-Host-Token": login.body.token };
    assert.equal((await fetch(`${base}/api/host/state`, { headers: hostHeaders })).status, 200);
    const crossOrigin = await fetch(`${base}/api/host/sample`, { method: "POST", headers: { ...hostHeaders, Origin: "http://attacker.invalid" } });
    assert.equal(crossOrigin.status, 403);
    const wrongImportType = await fetch(`${base}/api/host/import-batch`, { method: "POST", headers: { ...hostHeaders, Origin: base, "Content-Type": "application/octet-stream" }, body: "x" });
    assert.equal(wrongImportType.status, 415);

    const validData = docx("Atomic Author", syntheticDocxQuestion, {}).toString("base64");
    const invalidData = Buffer.from("invalid").toString("base64");
    const failedBatch = await post("/api/host/import-batch", { files: [{ name: "valid.docx", data: validData }, { name: "invalid.docx", data: invalidData }] }, hostHeaders);
    assert.equal(failedBatch.response.status, 400);
    assert.deepEqual(failedBatch.body, { error: "DOCX_IMPORT_FAILED", filename: "invalid.docx", reason: "DOCX_SIZE" });
    assert.equal(JSON.stringify(failedBatch.body).includes("Atomic Author"), false);
    assert.equal(JSON.stringify(failedBatch.body).includes(invalidData), false);
    assert.equal((await hostState(hostHeaders)).totalQuestions, 0);

    const secondValidData = docx("Second Author", { ...syntheticDocxQuestion, text: "Zweite synthetische Batchfrage?" }, {}).toString("base64");
    const successfulBatch = await post("/api/host/import-batch", { files: [{ name: "first.docx", data: validData }, { name: "second.docx", data: secondValidData }] }, hostHeaders);
    assert.equal(successfulBatch.response.status, 200);
    assert.equal(successfulBatch.body.importedQuestions, 2);
    assert.equal((await hostState(hostHeaders)).totalQuestions, 2);
    await post("/api/host/reset", {}, hostHeaders);
    await post("/api/host/sample", {}, hostHeaders);
    const pin = (await hostState(hostHeaders)).pin;
    assert.equal((await post("/api/join", { name: "Missing PIN" })).body.error, "INVALID_PIN");
    assert.equal((await post("/api/join", { pin: "000000", name: "Wrong PIN" })).body.error, "INVALID_PIN");
    const joined = await post("/api/join", { pin, name: "Any Free Name" });
    assert.equal(joined.response.status, 200);
    assert.equal((await post("/api/host/start", { durationMs: 5000 }, hostHeaders)).response.status, 200);

    assert.equal((await fetch(`${base}/api/state?role=player&token=${joined.body.token}`)).status, 404);
    const state = (await post("/api/player/state", { token: joined.body.token })).body;
    assert.equal(state.phase, "QUESTION");
    assert.equal(state.question.correctAnswerId, undefined);
    assert.equal(JSON.stringify(state).includes('"correct":true'), false);
    assert.deepEqual(Object.keys(state.ranking[0]).sort(), ["name", "rank", "score"]);
    assert.equal(state.me.id, undefined);
    const tvState = await fetch(`${base}/api/tv/state`).then((response) => response.json());
    assert.deepEqual(Object.keys(tvState.ranking[0]).sort(), ["name", "rank", "score"]);
    assert.equal(tvState.me, undefined);
    assert.ok(tvState.question.answers.every((answer) => answer.answerCount === undefined));
    assert.equal((await post("/api/join", { pin, name: "Late Player" })).body.error, "JOIN_CLOSED");
    assert.equal((await post("/api/join", { token: joined.body.token })).response.status, 200);
    assert.equal((await post("/api/player/state", { token: joined.body.token })).response.status, 200);
    assert.equal((await post("/api/host/restart-question", {}, hostHeaders)).response.status, 404);

    assert.equal((await post("/api/answer", { token: "invalid-token", answerId: state.question.answers[0].id })).response.status, 400);
    const answered = await post("/api/answer", { token: joined.body.token, answerId: state.question.answers[0].id, score: 999999 });
    assert.equal(answered.response.status, 200);
    assert.equal((await post("/api/player/state", { token: joined.body.token })).body.me.score, 0);
    assert.equal((await post("/api/host/reveal", {}, hostHeaders)).response.status, 200);
    const revealedPlayer = (await post("/api/player/state", { token: joined.body.token })).body;
    assert.ok(revealedPlayer.question.correctAnswerId);
    assert.ok(revealedPlayer.question.answers.every((answer) => answer.answerCount === undefined));
    const revealedTv = await fetch(`${base}/api/tv/state`).then((response) => response.json());
    assert.equal(revealedTv.question.answers.reduce((sum, answer) => sum + answer.answerCount, 0), 1);
  } finally {
    await closeServer(context);
  }
});

test("UTF-8 survives DOCX import, HTTP, SQLite and recovery unchanged", async () => {
  const context = await runningServer();
  const utf8Question = {
    text: "Welches Frühstück wäre für Jörg, Müller und Groß am schönsten?",
    correct: "Äpfel, Öl und süßes Müsli",
    false1: "Brötchen für Bärbel",
    false2: "Grüne Soße",
    false3: "Überraschung ohne Maß"
  };
  const post = async (route, body, headers = {}) => {
    const response = await fetch(`${context.base}${route}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: context.base, ...headers }, body: JSON.stringify(body || {}) });
    return { response, body: await response.json() };
  };
  let playerToken;
  let recovered;
  try {
    const home = await fetch(context.base);
    assert.match(home.headers.get("content-type"), /text\/html; charset=utf-8/i);
    assert.match(await home.text(), /Wähle deine Ansicht/);
    const login = await post("/api/host/login", { password: "synthetic-password" });
    const hostHeaders = { "X-Host-Token": login.body.token };
    const data = docx("Jörg Müller Groß", utf8Question, {}).toString("base64");
    assert.equal((await post("/api/host/import-batch", { files: [{ name: "Frühstück-Überraschung.docx", data }] }, hostHeaders)).response.status, 200);
    const pin = (await fetch(`${context.base}/api/host/state`, { headers: hostHeaders }).then((response) => response.json())).pin;
    const joined = await post("/api/join", { pin, name: "Käthe Weiß" });
    playerToken = joined.body.token;
    await post("/api/host/start", { durationMs: 5000 }, hostHeaders);
    const stateResponse = await post("/api/player/state", { token: playerToken });
    assert.match(stateResponse.response.headers.get("content-type"), /application\/json; charset=utf-8/i);
    assert.equal(stateResponse.body.question.text, utf8Question.text);
    assert.equal(stateResponse.body.question.owner, "Jörg Müller Groß");
    assert.deepEqual(stateResponse.body.question.answers.map((answer) => answer.text).sort(), [utf8Question.correct, utf8Question.false1, utf8Question.false2, utf8Question.false3].sort());
    assert.equal(stateResponse.body.me.name, "Käthe Weiß");
    assert.equal(stateResponse.body.ranking[0].name, "Käthe Weiß");
    await new Promise((resolve) => context.server.close(resolve));

    recovered = new QuizGame(context.temp.databasePath);
    const recoveredState = recovered.snapshot("player", playerToken);
    assert.equal(recoveredState.phase, "PAUSED");
    assert.equal(recoveredState.question.text, utf8Question.text);
    assert.equal(recoveredState.question.owner, "Jörg Müller Groß");
    assert.equal(recoveredState.me.name, "Käthe Weiß");
  } finally {
    if (recovered) recovered.close();
    if (context.server.listening) await new Promise((resolve) => context.server.close(resolve));
    fs.rmSync(context.temp.directory, { recursive: true, force: true });
  }
});

test("reset rotates PIN, revokes players, retains host session and allows immediate new games", async () => {
  const context = await runningServer();
  const post = async (route, body, headers = {}) => {
    const response = await fetch(`${context.base}${route}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: context.base, ...headers }, body: JSON.stringify(body || {}) });
    return { response, body: await response.json() };
  };
  try {
    const login = await post("/api/host/login", { password: "synthetic-password" });
    const hostHeaders = { "X-Host-Token": login.body.token };
    await post("/api/host/sample", {}, hostHeaders);
    const firstState = await fetch(`${context.base}/api/host/state`, { headers: hostHeaders }).then((response) => response.json());
    const oldPlayer = await post("/api/join", { pin: firstState.pin, name: "Old Player" });
    await post("/api/host/start", {}, hostHeaders);
    const resetDuringGame = await post("/api/host/reset", {}, hostHeaders);
    assert.equal(resetDuringGame.response.status, 200);
    assert.notEqual(resetDuringGame.body.state.pin, firstState.pin);
    assert.equal((await fetch(`${context.base}/api/host/state`, { headers: hostHeaders })).status, 200);
    assert.equal((await post("/api/player/state", { token: oldPlayer.body.token })).body.error, "UNKNOWN_PLAYER");
    assert.equal((await post("/api/join", { pin: firstState.pin, name: "Old PIN" })).body.error, "INVALID_PIN");

    await post("/api/host/sample", {}, hostHeaders);
    const newPin = resetDuringGame.body.state.pin;
    const newPlayer = await post("/api/join", { pin: newPin, name: "Different Name" });
    assert.equal(newPlayer.response.status, 200);
    assert.equal((await post("/api/host/start", {}, hostHeaders)).response.status, 200);
    for (let index = 0; index < 3; index += 1) {
      await post("/api/host/reveal", {}, hostHeaders);
      await post("/api/host/next", {}, hostHeaders);
    }
    const resetAfterGame = await post("/api/host/reset", {}, hostHeaders);
    assert.notEqual(resetAfterGame.body.state.pin, newPin);
    assert.equal(resetAfterGame.body.state.phase, "LOBBY");
    assert.equal(resetAfterGame.body.state.registeredPlayerCount, 0);
    assert.equal(resetAfterGame.body.state.totalQuestions, 0);
  } finally {
    await closeServer(context);
  }
});

test("host sessions expire and password login is rate limited", async () => {
  const context = await runningServer({ hostSessionTtlMs: 100 });
  const postLogin = (password) => fetch(`${context.base}/api/host/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: context.base }, body: JSON.stringify({ password }) });
  try {
    const loginResponse = await postLogin("synthetic-password");
    const login = await loginResponse.json();
    await new Promise((resolve) => setTimeout(resolve, 130));
    assert.equal((await fetch(`${context.base}/api/host/state`, { headers: { "X-Host-Token": login.token } })).status, 401);
    let response;
    for (let attempt = 0; attempt < 5; attempt += 1) response = await postLogin("wrong-password");
    assert.equal(response.status, 429);
  } finally {
    await closeServer(context);
  }
});

test("parallel host logins run only one password derivation at a time", async () => {
  const context = await runningServer();
  const postLogin = (password) => fetch(`${context.base}/api/host/login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: context.base }, body: JSON.stringify({ password }) });
  try {
    const responses = await Promise.all(Array.from({ length: 8 }, (_, index) => postLogin(index === 0 ? "synthetic-password" : `synthetic-wrong-${index}`)));
    const statuses = responses.map((response) => response.status);
    assert.equal(statuses.filter((status) => status !== 429).length, 1);
    assert.equal(statuses.filter((status) => status === 429).length, 7);
    assert.ok(statuses.some((status) => status === 200 || status === 401));

    const login = await postLogin("synthetic-password");
    assert.equal(login.status, 200);
    const identity = await login.json();
    assert.ok(identity.token.length >= 40);
  } finally {
    await closeServer(context);
  }
});

test("wildcard and hostname bindings are rejected", () => {
  assert.throws(() => createQuizServer({ databasePath: ":memory:", hostPassword: "123456" }), /at least 7 characters/);
  const minimumPasswordServer = createQuizServer({ databasePath: ":memory:", hostPassword: "1234567" });
  minimumPasswordServer.game.close();
  assert.equal(validateBindAddress("127.0.0.1"), "127.0.0.1");
  assert.equal(validateBindAddress("192.0.2.25"), "192.0.2.25");
  assert.throws(() => validateBindAddress("0.0.0.0"), /concrete local IPv4/);
  assert.throws(() => validateBindAddress("::"), /concrete local IPv4/);
  assert.throws(() => validateBindAddress("localhost"), /concrete local IPv4/);
});

test("new participant joins are rate limited without blocking valid reconnects", async () => {
  const context = await runningServer({ maxPlayers: 100 });
  const joinRequest = (body) => fetch(`${context.base}/api/join`, { method: "POST", headers: { "Content-Type": "application/json", Origin: context.base }, body: JSON.stringify(body) });
  try {
    const pin = context.game.state.pin;
    const existing = context.game.join("Existing Reconnect Player", pin);
    for (let index = 1; index <= 30; index += 1) assert.equal((await joinRequest({ pin, name: `Rate Player ${index}` })).status, 200);
    assert.equal((await joinRequest({ pin, name: "Rate Player 31" })).status, 429);
    const reconnect = await joinRequest({ token: existing.token });
    assert.equal(reconnect.status, 200);
    assert.equal((await reconnect.json()).token, existing.token);
  } finally {
    await closeServer(context);
  }
});
