const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

function normalizedName(value) {
  return String(value || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("de-DE");
}

function tokenKey(token) {
  return crypto.createHash("sha256").update(String(token || "")).digest("hex");
}

function shuffle(items, randomInt = crypto.randomInt) {
  const result = items.slice();
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = randomInt(index + 1);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function initialState(previousPin) {
  let pin;
  do pin = String(crypto.randomInt(100000, 1000000)); while (pin === previousPin);
  return {
    pin,
    phase: "LOBBY",
    questions: [],
    currentIndex: -1,
    deadline: null,
    remainingMs: null,
    durationMs: 30000,
    players: {},
    answers: {},
    scoredQuestions: {},
    updatedAt: Date.now()
  };
}

class QuizGame {
  constructor(databasePath = "data/quiz.db", options = {}) {
    this.maxPlayers = Number.isInteger(options.maxPlayers) && options.maxPlayers > 0 ? options.maxPlayers : 25;
    this.db = new DatabaseSync(databasePath);
    this.db.exec("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA secure_delete=ON; CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), json TEXT NOT NULL)");
    const row = this.db.prepare("SELECT json FROM state WHERE id=1").get();
    this.state = row ? JSON.parse(row.json) : initialState();
    if (!row) this.save();
    if (this.state.phase === "QUESTION") {
      this.state.remainingMs = Math.max(0, this.state.deadline - Date.now());
      this.state.deadline = null;
      this.state.phase = "PAUSED";
      this.save();
    }
  }

  close() {
    this.db.close();
  }

  save() {
    this.state.updatedAt = Date.now();
    this.db.prepare("INSERT INTO state(id,json) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET json=excluded.json").run(JSON.stringify(this.state));
  }

  importQuestions(questions) {
    if (this.state.phase !== "LOBBY") throw new Error("NOT_IN_LOBBY");
    const prepared = questions.map((question) => {
      if (!question.owner || !question.text || !Array.isArray(question.answers) || question.answers.length !== 4 || question.answers.filter((answer) => answer.correct).length !== 1) {
        throw new Error("INVALID_QUESTION");
      }
      return {
        id: crypto.randomUUID(),
        owner: String(question.owner).trim(),
        text: String(question.text).trim(),
        answers: question.answers.map((answer) => ({ id: crypto.randomUUID(), text: String(answer.text).trim(), correct: Boolean(answer.correct) }))
      };
    });
    const previousState = this.state;
    this.state = structuredClone(previousState);
    this.state.questions = this.state.questions.concat(prepared);
    try {
      this.save();
    } catch (error) {
      this.state = previousState;
      throw error;
    }
    return { importedQuestions: questions.length, totalQuestions: this.state.questions.length };
  }

  hasPlayerToken(token) {
    return Boolean(token && this.state.players[tokenKey(token)]);
  }

  join(name, pin, existingToken) {
    if (existingToken && this.state.players[tokenKey(existingToken)]) return this.identity(existingToken);
    if (String(pin || "") !== this.state.pin) throw new Error("INVALID_PIN");
    if (this.state.phase !== "LOBBY") throw new Error("JOIN_CLOSED");
    const cleanName = String(name || "").trim().replace(/\s+/g, " ");
    if (cleanName.length < 1 || cleanName.length > 40) throw new Error("INVALID_NAME");
    if (Object.keys(this.state.players).length >= this.maxPlayers) throw new Error("PLAYER_LIMIT");
    const key = normalizedName(cleanName);
    if (Object.values(this.state.players).some((player) => normalizedName(player.name) === key)) throw new Error("NAME_IN_USE");
    const token = crypto.randomBytes(24).toString("base64url");
    this.state.players[tokenKey(token)] = { id: crypto.randomUUID(), name: cleanName, score: 0, joinedAt: Date.now() };
    this.save();
    return this.identity(token);
  }

  identity(token) {
    const player = this.state.players[tokenKey(token)];
    if (!player) throw new Error("UNKNOWN_PLAYER");
    return { token, name: player.name };
  }

  start(durationMs = 30000) {
    if (this.state.phase !== "LOBBY") throw new Error("INVALID_PHASE");
    if (this.state.questions.length === 0) throw new Error("NO_QUESTIONS");
    if (Object.keys(this.state.players).length === 0) throw new Error("NO_PLAYERS");
    this.state.questions = shuffle(this.state.questions).map((question) => ({ ...question, answers: shuffle(question.answers) }));
    this.state.durationMs = Math.min(120000, Math.max(5000, Number(durationMs) || 30000));
    this.state.currentIndex = 0;
    this.openCurrentQuestion(this.state.durationMs);
  }

  openCurrentQuestion(durationMs) {
    this.state.phase = "QUESTION";
    this.state.remainingMs = null;
    this.state.deadline = Date.now() + Math.max(0, durationMs);
    this.save();
  }

  submit(token, answerId, now = Date.now()) {
    const player = this.state.players[tokenKey(token)];
    if (!player) throw new Error("UNKNOWN_PLAYER");
    if (this.state.phase !== "QUESTION") throw new Error("QUESTION_CLOSED");
    if (now >= this.state.deadline) throw new Error("QUESTION_CLOSED");
    const question = this.state.questions[this.state.currentIndex];
    if (!question.answers.some((answer) => answer.id === answerId)) throw new Error("INVALID_ANSWER");
    this.state.answers[question.id] ||= {};
    const existing = this.state.answers[question.id][player.id];
    if (existing) return { accepted: true, answerId: existing.answerId, duplicate: true };
    this.state.answers[question.id][player.id] = { answerId, answeredAt: now, remainingMsAtSubmit: Math.max(0, this.state.deadline - now) };
    this.save();
    return { accepted: true, answerId, duplicate: false };
  }

  reveal() {
    const expiredPause = this.state.phase === "PAUSED" && (this.state.remainingMs ?? 0) <= 0;
    if (this.state.phase !== "QUESTION" && !expiredPause) throw new Error("INVALID_PHASE");
    const question = this.state.questions[this.state.currentIndex];
    if (!this.state.scoredQuestions[question.id]) {
      const correct = question.answers.find((answer) => answer.correct);
      const questionAnswers = this.state.answers[question.id] || {};
      for (const player of Object.values(this.state.players)) {
        const submitted = questionAnswers[player.id];
        let points = 0;
        if (submitted && submitted.answerId === correct.id) {
          const remainingAtSubmit = Number.isFinite(submitted.remainingMsAtSubmit) ? submitted.remainingMsAtSubmit : 0;
          const timeRatio = Math.max(0, Math.min(1, remainingAtSubmit / this.state.durationMs));
          points = 1000 + Math.floor(500 * timeRatio);
          player.score += points;
        }
        if (submitted) submitted.points = points;
      }
      this.state.scoredQuestions[question.id] = true;
    }
    this.state.phase = "REVEALED";
    this.state.deadline = null;
    this.save();
  }

  next() {
    if (this.state.phase !== "REVEALED") throw new Error("INVALID_PHASE");
    if (this.state.currentIndex + 1 >= this.state.questions.length) {
      this.state.phase = "FINISHED";
      this.save();
      return;
    }
    this.state.currentIndex += 1;
    this.openCurrentQuestion(this.state.durationMs);
  }

  pause() {
    if (this.state.phase !== "QUESTION") throw new Error("INVALID_PHASE");
    this.state.remainingMs = Math.max(0, this.state.deadline - Date.now());
    this.state.deadline = null;
    this.state.phase = "PAUSED";
    this.save();
  }

  resume() {
    if (this.state.phase !== "PAUSED") throw new Error("INVALID_PHASE");
    this.openCurrentQuestion(this.state.remainingMs ?? 0);
  }

  reset() {
    this.state = initialState(this.state.pin);
    this.save();
    this.db.exec("PRAGMA wal_checkpoint(TRUNCATE); VACUUM; PRAGMA wal_checkpoint(TRUNCATE)");
  }

  snapshot(role, token) {
    const state = this.state;
    const current = state.currentIndex >= 0 ? state.questions[state.currentIndex] : null;
    const player = token ? state.players[tokenKey(token)] : null;
    if (token && !player) throw new Error("UNKNOWN_PLAYER");
    const ranking = Object.values(state.players)
      .map(({ name, score }) => ({ name, score }))
      .sort((left, right) => right.score - left.score || left.name.localeCompare(right.name));
    ranking.forEach((rankedPlayer, index) => {
      rankedPlayer.rank = index > 0 && rankedPlayer.score === ranking[index - 1].score ? ranking[index - 1].rank : index + 1;
    });
    const result = {
      pin: state.pin,
      phase: state.phase,
      currentNumber: current ? state.currentIndex + 1 : 0,
      totalQuestions: state.questions.length,
      deadline: state.deadline,
      remainingMs: state.remainingMs,
      registeredPlayerCount: ranking.length,
      ranking: role === "tv" && state.phase !== "FINISHED" ? ranking.slice(0, 5) : ranking,
      serverTime: Date.now()
    };
    if (current && state.phase !== "LOBBY" && state.phase !== "FINISHED") {
      const answerCounts = role === "tv" && state.phase === "REVEALED"
        ? Object.values(state.answers[current.id] || {}).reduce((counts, answer) => counts.set(answer.answerId, (counts.get(answer.answerId) || 0) + 1), new Map())
        : null;
      result.question = {
        text: current.text,
        owner: current.owner,
        answers: current.answers.map(({ id, text }) => answerCounts ? { id, text, answerCount: answerCounts.get(id) || 0 } : { id, text })
      };
      if (state.phase === "REVEALED") {
        result.question.correctAnswerId = current.answers.find((answer) => answer.correct).id;
      }
      if (player) {
        const submitted = (state.answers[current.id] || {})[player.id];
        result.myAnswer = submitted ? { answerId: submitted.answerId, points: state.phase === "REVEALED" ? submitted.points : undefined } : null;
      }
    }
    if (player) result.me = { name: player.name, score: player.score };
    if (role === "host") {
      result.importedQuestionCount = state.questions.length;
      result.maxPlayers = this.maxPlayers;
    }
    return result;
  }
}

module.exports = { QuizGame };
