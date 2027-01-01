const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { QuizGame } = require("../src/game");
const { tempDatabase, syntheticQuestion } = require("../test-support/helpers");

test("snapshots never expose future or correct answers before reveal", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  game.importQuestions([syntheticQuestion("Owner", 1), syntheticQuestion("Owner", 2)]);
  const player = game.join("Player", game.state.pin);
  game.start(5000);
  const snapshot = game.snapshot("player", player.token);
  const serialized = JSON.stringify(snapshot);
  const future = game.state.questions[1];
  const currentCorrect = game.state.questions[0].answers.find((answer) => answer.correct);
  assert.equal(serialized.includes(future.text), false);
  assert.equal(serialized.includes(`"correct":true`), false);
  assert.equal(snapshot.question.correctAnswerId, undefined);
  assert.ok(snapshot.question.answers.some((answer) => answer.id === currentCorrect.id));
  assert.equal(JSON.stringify(snapshot.ranking).includes('"id"'), false);
  assert.equal(snapshot.me.id, undefined);
  game.close();
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("reset deletes players, questions, answers and scores", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  const uniqueMarker = `PERSONAL_MARKER_${Date.now()}`;
  const question = syntheticQuestion();
  question.text = uniqueMarker;
  game.importQuestions([question]);
  const oldPin = game.state.pin;
  const identity = game.join("Synthetic Delete Player", oldPin);
  game.reset();
  assert.notEqual(game.state.pin, oldPin);
  assert.equal(game.state.questions.length, 0);
  assert.equal(Object.keys(game.state.players).length, 0);
  assert.equal(Object.keys(game.state.answers).length, 0);
  assert.throws(() => game.snapshot("player", identity.token), /UNKNOWN_PLAYER/);
  game.close();
  const databaseBytes = [temp.databasePath, `${temp.databasePath}-wal`, `${temp.databasePath}-shm`]
    .filter((name) => fs.existsSync(name))
    .map((name) => fs.readFileSync(name).toString("utf8"))
    .join("");
  assert.equal(databaseBytes.includes(uniqueMarker), false);
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("browser assets reference only local runtime resources", () => {
  const publicDirectory = path.resolve(__dirname, "..", "public");
  for (const name of fs.readdirSync(publicDirectory)) {
    const content = fs.readFileSync(path.join(publicDirectory, name), "utf8");
    assert.doesNotMatch(content, /(?:src|href)=["']https?:\/\//i, name);
    assert.doesNotMatch(content, /fetch\(["']https?:\/\//i, name);
    assert.doesNotMatch(content, /Ã.|�/, name);
    if (name.endsWith(".html")) assert.match(content, /<meta charset="utf-8">/i, name);
  }
  const fixture = fs.readFileSync(path.resolve(__dirname, "..", "fixtures", "synthetic-quiz.json"), "utf8");
  assert.match(fixture, /wäre für/);
  assert.match(fixture, /rückwärts/);
  assert.match(fixture, /Leuchttürme/);
  assert.doesNotMatch(fixture, /Ã.|�|\bwaere\b|\bfuer\b|rueckwaerts|Leuchttuerme/);
});

test("all browser views use the release brand", () => {
  const root = path.resolve(__dirname, "..");
  const pages = ["index.html", "host.html", "player.html", "tv.html"]
    .map((name) => fs.readFileSync(path.join(root, "public", name), "utf8"));
  for (const page of pages) {
    assert.match(page, /<title>[^<]*Quiz unter Freunden<\/title>/);
    assert.match(page, /Quiz unter Freunden/);
  }
  const metadata = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(metadata.name, "quiz-among-friends");
  assert.equal(metadata.version, "0.1.1");
  assert.equal(metadata.description, "Local-first multiplayer party quiz");
});

test("browser code never stores host passwords or places player tokens in URLs", () => {
  const app = fs.readFileSync(path.resolve(__dirname, "..", "public", "app.js"), "utf8");
  assert.doesNotMatch(app, /quizHostPassword|X-Host-Password/);
  assert.doesNotMatch(app, /[?&]token=/);
  assert.match(app, /\/api\/host\/login/);
  assert.match(app, /quizHostToken/);
});

test("host passwords use bounded native scrypt while random session tokens keep lookup hashes", () => {
  const server = fs.readFileSync(path.resolve(__dirname, "..", "src", "server.js"), "utf8");
  assert.match(server, /N: 2 \*\* 17, r: 8, p: 1/);
  assert.match(server, /hostPasswordSalt = crypto\.randomBytes\(16\)/);
  assert.match(server, /crypto\.scryptSync\(hostPassword, hostPasswordSalt/);
  assert.match(server, /await new Promise[\s\S]*crypto\.scrypt\(/);
  assert.match(server, /activeHostPasswordChecks >= 1/);
  assert.match(server, /crypto\.timingSafeEqual\(expectedPassword, actual\)/);
  assert.match(server, /crypto\.createHash\("sha256"\)\.update\(token\)/);
  assert.doesNotMatch(server, /createHash\("sha256"\)\.update\((?:hostPassword|typeof supplied)/);
});

test("browser uses PIN links, simplified host controls and automatic reset recovery", () => {
  const root = path.resolve(__dirname, "..");
  const app = fs.readFileSync(path.join(root, "public", "app.js"), "utf8");
  const host = fs.readFileSync(path.join(root, "public", "host.html"), "utf8");
  const player = fs.readFileSync(path.join(root, "public", "player.html"), "utf8");
  const tv = fs.readFileSync(path.join(root, "public", "tv.html"), "utf8");
  const styles = fs.readFileSync(path.join(root, "public", "styles.css"), "utf8");
  assert.match(app, /searchParams\.set\("pin", pin\)/);
  assert.match(app, /localStorage\.removeItem\("quizPlayerToken"\)/);
  assert.match(app, /UNKNOWN_PLAYER/);
  assert.match(app, /classList\.toggle\("hidden", Boolean\(qrPin\)\)/);
  assert.match(app, /byId\("player-pin"\)\.value = qrPin/);
  assert.match(app, /player\.rank/);
  assert.doesNotMatch(app + host, /restart-question|ownerAssignments|isOwnQuestion/);
  assert.match(host, /Quizfragen laden/);
  assert.match(host, /Testquiz laden/);
  assert.match(host, /Alles, alles löschen/);
  assert.match(host, /id="pause-resume"/);
  assert.match(host, /id="host-ranking-title"/);
  assert.match(player, /id="player-pin"/);
  assert.match(tv, /id="tv-final"/);
  assert.match(tv, /Finale Rangliste/);
  assert.match(tv, /Danke fürs Mitspielen!/);
  assert.match(app, /state\.phase === "FINISHED"/);
  assert.match(app, /byId\("tv-game"\)\.classList\.toggle\("hidden", finished\)/);
  assert.match(styles, /DEINE ANTWORT · RICHTIG/);
  assert.match(styles, /DEINE ANTWORT · FALSCH/);
  assert.match(styles, /AUSGEWÄHLT/);
  assert.match(styles, /\.tv \.qr \{ width: min\(208px, 100%\)/);
  assert.match(styles, /\.tv #owner/);
  assert.match(styles, /\.tv #connection/);
  assert.match(app, /questionText\.length > 100 \? "extra-long" : questionText\.length > 50 \? "long" : "short"/);
  assert.match(styles, /\.tv \.question\[data-length="long"\]/);
  assert.match(styles, /\.tv \.question\[data-length="extra-long"\]/);
  assert.match(styles, /\.tv #connection \{ margin-top: 1\.25rem/);
  assert.doesNotMatch(styles, /\.tv #connection \{ position: fixed/);
  assert.match(app, /state\.registeredPlayerCount <= 5/);
  assert.match(app, /answer\.answerCount/);
  assert.match(styles, /\.answer-count/);
  assert.match(styles, /\.final-results h1 \{[^}]*padding:[^}]*line-height: 1\.08/);
  assert.match(styles, /max-height: 1000px/);
  assert.match(styles, /@media \(min-width: 2560px\)/);
  assert.match(app, /Frage \$\{state\.currentNumber\} von \$\{state\.totalQuestions\}/);
  assert.match(styles, /button\.correct::after \{ content: "RICHTIG"/);
  assert.doesNotMatch(styles, /text-decoration:\s*line-through/);
});

test("reconnect token is never persisted in plaintext", () => {
  const temp = tempDatabase();
  const game = new QuizGame(temp.databasePath);
  const identity = game.join("Synthetic Token Player", game.state.pin);
  game.close();
  const persisted = [temp.databasePath, `${temp.databasePath}-wal`, `${temp.databasePath}-shm`]
    .filter((name) => fs.existsSync(name))
    .map((name) => fs.readFileSync(name).toString("utf8"))
    .join("");
  assert.equal(persisted.includes(identity.token), false);
  fs.rmSync(temp.directory, { recursive: true, force: true });
});

test("runtime has no third-party packages or outbound client calls", () => {
  const root = path.resolve(__dirname, "..");
  const lock = JSON.parse(fs.readFileSync(path.join(root, "package-lock.json"), "utf8"));
  assert.deepEqual(Object.keys(lock.packages), [""]);
  for (const name of fs.readdirSync(path.join(root, "src"))) {
    const content = fs.readFileSync(path.join(root, "src", name), "utf8");
    assert.doesNotMatch(content, /\b(?:fetch|https\.request|http\.request|net\.connect|dns\.resolve)\s*\(/, name);
  }
});
