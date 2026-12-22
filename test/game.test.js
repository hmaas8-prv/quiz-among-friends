const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { QuizGame } = require("../src/game");
const { tempDatabase, syntheticQuestion } = require("../test-support/helpers");

const join = (game, name) => game.join(name, game.state.pin);

test("full game flow scores every correct answer exactly once", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Alex")]);
  const alex = join(game, "Alex");
  const bea = join(game, "Bea");
  game.start(5000);
  const state = game.snapshot("player", bea.token);
  assert.equal(state.phase, "QUESTION");
  assert.equal(state.question.correctAnswerId, undefined);
  const internal = game.state.questions[0];
  const correct = internal.answers.find((answer) => answer.correct);
  const first = game.submit(bea.token, correct.id);
  const duplicate = game.submit(bea.token, internal.answers.find((answer) => !answer.correct).id);
  assert.equal(first.duplicate, false);
  assert.deepEqual(duplicate, { accepted: true, answerId: correct.id, duplicate: true });
  game.submit(alex.token, correct.id);
  game.reveal();
  assert.ok(Object.values(game.state.players).every((player) => !("lastSeen" in player)));
  assert.ok(game.snapshot("player", bea.token).me.score >= 1000);
  assert.ok(game.snapshot("player", alex.token).me.score >= 1000);
  assert.throws(() => game.reveal(), /INVALID_PHASE/);
  game.next();
  assert.equal(game.snapshot("tv").phase, "FINISHED");
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("server restart pauses active question and preserves identity, answer and scoring", () => {
  const temp = tempDatabase();
  let game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Author")]);
  const identity = join(game, "Free Player Name");
  game.start(5000);
  const correct = game.state.questions[0].answers.find((answer) => answer.correct);
  game.submit(identity.token, correct.id);
  game.close();
  game = new QuizGame(temp.databasePath);
  const recovered = game.snapshot("player", identity.token);
  assert.equal(recovered.phase, "PAUSED");
  assert.equal(recovered.me.name, "Free Player Name");
  assert.equal(recovered.myAnswer.answerId, correct.id);
  game.resume();
  game.reveal();
  assert.ok(game.snapshot("player", identity.token).me.score >= 1000);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("PIN, single-player start, capacity and reconnect rules are enforced", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath, { maxPlayers: 2 });
  game.importQuestions([syntheticQuestion("Absent Author")]);
  assert.throws(() => game.start(5000), /NO_PLAYERS/);
  assert.throws(() => game.join("Missing PIN"), /INVALID_PIN/);
  assert.throws(() => game.join("Wrong PIN", "000000"), /INVALID_PIN/);
  const first = join(game, "First");
  assert.equal("lastSeen" in Object.values(game.state.players)[0], false);
  assert.throws(() => join(game, " first "), /NAME_IN_USE/);
  const second = join(game, "Second");
  assert.throws(() => join(game, "Third"), /PLAYER_LIMIT/);
  game.start(5000);
  assert.equal(game.join("", undefined, first.token).token, first.token);
  assert.equal(game.snapshot("player", second.token).me.name, "Second");
  assert.throws(() => game.join("Late", game.state.pin), /JOIN_CLOSED/);
  const oldPin = game.state.pin;
  game.reset();
  assert.notEqual(game.state.pin, oldPin);
  assert.throws(() => game.snapshot("player", first.token), /UNKNOWN_PLAYER/);
  assert.throws(() => game.join("Old PIN", oldPin), /INVALID_PIN/);
  assert.equal(join(game, "New Game").name, "New Game");
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("default capacity accepts 25 players and rejects the 26th", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  for (let index = 1; index <= 25; index += 1) join(game, `Capacity Player ${index}`);
  assert.equal(Object.keys(game.state.players).length, 25);
  assert.throws(() => join(game, "Capacity Player 26"), /PLAYER_LIMIT/);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("equal scores share competition ranks with alphabetical display order", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  for (const name of ["Zulu", "Delta", "Alpha", "Bravo"]) join(game, name);
  const scores = { Alpha: 100, Zulu: 100, Bravo: 50, Delta: 0 };
  for (const player of Object.values(game.state.players)) player.score = scores[player.name];
  assert.deepEqual(game.snapshot("tv").ranking, [
    { name: "Alpha", score: 100, rank: 1 },
    { name: "Zulu", score: 100, rank: 1 },
    { name: "Bravo", score: 50, rank: 3 },
    { name: "Delta", score: 0, rank: 4 }
  ]);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("TV shows at most five live ranks and every final rank", () => {
  for (const playerCount of [1, 4, 5, 6, 15, 20, 25]) {
    const temp = tempDatabase();
    const game = new QuizGame(temp.databasePath);
    game.importQuestions([syntheticQuestion("Author")]);
    for (let index = 1; index <= playerCount; index += 1) join(game, `Top Player ${String(index).padStart(2, "0")}`);
    Object.values(game.state.players).forEach((player, index) => { player.score = index < 2 ? 100 : 50; });
    game.start(5000);
    const liveTv = game.snapshot("tv");
    assert.equal(liveTv.ranking.length, Math.min(5, playerCount));
    assert.equal(liveTv.registeredPlayerCount, playerCount);
    assert.equal(game.snapshot("host").ranking.length, playerCount);
    if (playerCount >= 6) assert.deepEqual(liveTv.ranking.map((player) => player.rank), [1, 1, 3, 3, 3]);
    game.reveal();
    game.next();
    assert.equal(game.snapshot("tv").ranking.length, playerCount);
    game.close();
    fs.rmSync(temp.directory, { recursive: true, force: true });
  }
});

test("revealed TV answer distribution is derived, private and recovery-safe", () => {
  const temp = tempDatabase();
  let game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Jörg Müller-Groß")]);
  const players = ["Käthe Weiß", "Bärbel", "Sören", "Özcan", "Jürgen"].map((name) => join(game, name));
  game.start(5000);
  const answers = game.state.questions[0].answers;
  game.submit(players[0].token, answers[0].id);
  assert.equal(game.join("", undefined, players[0].token).token, players[0].token);
  assert.deepEqual(game.submit(players[0].token, answers[2].id), { accepted: true, answerId: answers[0].id, duplicate: true });
  game.submit(players[1].token, answers[1].id);
  game.submit(players[2].token, answers[1].id);
  game.submit(players[3].token, answers[3].id);
  assert.ok(game.snapshot("tv").question.answers.every((answer) => !("answerCount" in answer)));
  assert.ok(game.snapshot("host").question.answers.every((answer) => !("answerCount" in answer)));
  assert.ok(game.snapshot("player", players[0].token).question.answers.every((answer) => !("answerCount" in answer)));

  game.reveal();
  const revealed = game.snapshot("tv");
  const expected = new Map([[answers[0].id, 1], [answers[1].id, 2], [answers[2].id, 0], [answers[3].id, 1]]);
  assert.deepEqual(new Map(revealed.question.answers.map((answer) => [answer.id, answer.answerCount])), expected);
  assert.equal(revealed.registeredPlayerCount, 5);
  assert.ok(game.snapshot("host").question.answers.every((answer) => !("answerCount" in answer)));
  assert.ok(game.snapshot("player", players[0].token).question.answers.every((answer) => !("answerCount" in answer)));
  const scores = revealed.ranking.map(({ name, score }) => ({ name, score }));
  game.close();

  game = new QuizGame(temp.databasePath);
  assert.deepEqual(new Map(game.snapshot("tv").question.answers.map((answer) => [answer.id, answer.answerCount])), expected);
  assert.deepEqual(game.snapshot("tv").ranking.map(({ name, score }) => ({ name, score })), scores);
  assert.throws(() => game.reveal(), /INVALID_PHASE/);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("finished rankings for 1, 3 and 25 players survive server restarts", () => {
  for (const playerCount of [1, 3, 25]) {
    const temp = tempDatabase();
    let game = new QuizGame(temp.databasePath);
    game.importQuestions([syntheticQuestion("Author")]);
    for (let index = 1; index <= playerCount; index += 1) join(game, `Final Player ${index}`);
    const players = Object.values(game.state.players);
    players.forEach((player, index) => { player.score = index < 2 ? 100 : playerCount - index; });
    game.start(5000);
    game.reveal();
    game.next();
    const expectedRanking = game.snapshot("tv").ranking;
    assert.equal(game.state.phase, "FINISHED");
    assert.equal(expectedRanking.length, playerCount);
    if (playerCount >= 3) assert.deepEqual(expectedRanking.slice(0, 3).map((player) => player.rank), [1, 1, 3]);
    game.close();

    game = new QuizGame(temp.databasePath);
    assert.equal(game.snapshot("tv").phase, "FINISHED");
    assert.deepEqual(game.snapshot("host").ranking, expectedRanking);
    game.close();
    fs.rmSync(temp.directory, { recursive: true, force: true });
  }
});

test("authors remain informational and imports accept repeated author names", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Same", 1), syntheticQuestion("Same", 2), syntheticQuestion("Same", 3)]);
  const player = join(game, "Completely Different Name");
  assert.equal(game.state.questions.length, 3);
  assert.equal(game.state.questions[0].owner, "Same");
  assert.equal(game.state.questions[0].ownerPlayerId, undefined);
  assert.equal(game.snapshot("host").ownerAssignments, undefined);
  game.start(5000);
  assert.equal(game.snapshot("player", player.token).isOwnQuestion, undefined);
  assert.equal(game.restartQuestion, undefined);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("failed SQLite import restores the complete in-memory state", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Existing Author")]);
  const before = structuredClone(game.state);
  game.db.exec("CREATE TRIGGER fail_state_update BEFORE UPDATE ON state BEGIN SELECT RAISE(FAIL, 'SYNTHETIC_SQLITE_FAILURE'); END");
  assert.throws(() => game.importQuestions([syntheticQuestion("New Author")]), /SYNTHETIC_SQLITE_FAILURE/);
  assert.deepEqual(game.state, before);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("pause and deadline changes cannot alter earned points", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Author")]);
  const player = join(game, "Player");
  game.start(5000);
  const correct = game.state.questions[0].answers.find((answer) => answer.correct);
  const submittedAt = Date.now();
  game.state.deadline = submittedAt + 4000;
  game.submit(player.token, correct.id, submittedAt);
  game.pause();
  assert.throws(() => game.reveal(), /INVALID_PHASE/);
  game.resume();
  game.state.deadline = Date.now() + 1;
  game.reveal();
  assert.equal(game.snapshot("player", player.token).me.score, 1400);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("answers at the exact deadline are rejected", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Author")]);
  const early = join(game, "Early");
  const boundary = join(game, "Boundary");
  game.start(5000);
  const answer = game.state.questions[0].answers[0];
  game.state.deadline = 10000;
  assert.equal(game.submit(early.token, answer.id, 9999).accepted, true);
  assert.throws(() => game.submit(boundary.token, answer.id, 10000), /QUESTION_CLOSED/);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("expired recovery can be revealed without restoring response time", () => {
  const temp = tempDatabase();
  let game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Author")]);
  const player = join(game, "Player");
  game.start(5000);
  const answer = game.state.questions[0].answers[0];
  game.state.deadline = Date.now() - 10;
  game.save();
  game.close();
  game = new QuizGame(temp.databasePath);
  assert.equal(game.state.phase, "PAUSED");
  assert.equal(game.state.remainingMs, 0);
  assert.equal(game.restartQuestion, undefined);
  assert.throws(() => game.submit(player.token, answer.id), /QUESTION_CLOSED/);
  game.reveal();
  assert.equal(game.state.phase, "REVEALED");
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});
