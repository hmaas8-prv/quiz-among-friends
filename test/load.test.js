const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { createQuizServer } = require("../src/server");
const { tempDatabase } = require("../test-support/helpers");

test("20 simulated HTTP players join, answer idempotently and reconnect", async () => {
  const temp = tempDatabase();
  const { server } = createQuizServer({ databasePath: temp.databasePath, hostPassword: "synthetic-password" });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const jsonPost = async (route, body, extraHeaders = {}) => {
    const response = await fetch(`${base}${route}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: base, ...extraHeaders }, body: JSON.stringify(body || {}) });
    assert.equal(response.status, 200);
    return response.json();
  };
  try {
    const login = await jsonPost("/api/host/login", { password: "synthetic-password" });
    const hostHeaders = { "X-Host-Token": login.token };
    await jsonPost("/api/host/sample", {}, hostHeaders);
    const pin = (await fetch(`${base}/api/host/state`, { headers: hostHeaders }).then((response) => response.json())).pin;
    const names = Array.from({ length: 20 }, (_, index) => `Synthetic Player ${index + 1}`);
    const players = await Promise.all(names.map((name) => jsonPost("/api/join", { pin, name })));
    await jsonPost("/api/host/start", { durationMs: 5000 }, hostHeaders);
    const states = await Promise.all(players.map((player) => jsonPost("/api/player/state", { token: player.token })));
    const submissions = await Promise.all(players.map((player, index) => jsonPost("/api/answer", { token: player.token, answerId: states[index].question.answers[0].id })));
    assert.equal(submissions.length, 20);
    const reconnected = await Promise.all(players.map((player) => jsonPost("/api/player/state", { token: player.token })));
    assert.equal(reconnected.length, 20);
    assert.ok(reconnected.every((state) => state.myAnswer && state.me.name));
    const duplicates = await Promise.all(players.map((player, index) => jsonPost("/api/answer", { token: player.token, answerId: states[index].question.answers[0].id })));
    assert.ok(duplicates.every((result) => result.duplicate));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(temp.directory, { recursive: true, force: true });
  }
});
