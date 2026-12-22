const page = document.body.dataset.page;
const byId = (id) => document.getElementById(id);
const escapeText = (element, value) => { if (element) element.textContent = value == null ? "" : String(value); };

async function request(url, options = {}) {
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || `HTTP_${response.status}`);
    Object.assign(error, result);
    throw error;
  }
  return result;
}

function renderRanking(state) {
  for (const list of document.querySelectorAll(".ranking")) {
    const final = list.classList.contains("final-ranking");
    list.replaceChildren(...state.ranking.map((player) => {
      const item = document.createElement("li");
      const name = document.createElement("span");
      const score = document.createElement("strong");
      name.textContent = `${player.rank}. ${player.name}`;
      score.textContent = final ? `${player.score} Punkte` : player.score;
      if (final && player.rank <= 3) item.classList.add("top-rank", `rank-${player.rank}`);
      item.append(name, score);
      return item;
    }));
  }
}

function countdown(state) {
  if (!byId("countdown")) return;
  const remaining = state.phase === "QUESTION" && state.deadline ? Math.max(0, state.deadline - state.serverTime) : state.remainingMs;
  escapeText(byId("countdown"), remaining == null ? "" : (remaining / 1000).toFixed(1));
}

function renderQuestion(state, interactive) {
  const labels = { LOBBY: "Lobby", QUESTION: "Frage", PAUSED: "Pausiert", REVEALED: "Aufgelöst", FINISHED: "Beendet" };
  const label = labels[state.phase] || state.phase;
  const position = state.currentNumber > 0 ? `Frage ${state.currentNumber} von ${state.totalQuestions}` : "";
  escapeText(byId("phase"), page === "tv" && state.phase === "QUESTION" ? position : position ? `${label} · ${position}` : label);
  const questionText = state.question ? state.question.text : state.phase === "LOBBY" ? "Warten auf den Spielstart" : state.phase === "FINISHED" ? "Quiz beendet" : "";
  const questionElement = byId("question");
  escapeText(questionElement, questionText);
  if (questionElement) questionElement.dataset.length = questionText.length > 100 ? "extra-long" : questionText.length > 50 ? "long" : "short";
  escapeText(byId("owner"), state.question ? `Frage von ${state.question.owner}` : "");
  const answers = byId("answers");
  if (answers) {
    const questionOpen = state.phase === "QUESTION" && (!state.deadline || state.deadline > state.serverTime);
    answers.replaceChildren(...(state.question ? state.question.answers.map((answer) => {
      const button = document.createElement("button");
      button.textContent = answer.text;
      button.type = "button";
      if (Number.isInteger(answer.answerCount)) {
        const count = document.createElement("span");
        count.className = "answer-count";
        count.textContent = `${answer.answerCount} von ${state.registeredPlayerCount}`;
        button.classList.add("has-answer-count");
        button.append(count);
      }
      button.disabled = !interactive || !questionOpen || Boolean(state.myAnswer);
      if (state.myAnswer && state.myAnswer.answerId === answer.id) button.classList.add("selected");
      if (state.phase === "REVEALED" && answer.id === state.question.correctAnswerId) button.classList.add("correct");
      if (state.phase === "REVEALED" && state.myAnswer && state.myAnswer.answerId === answer.id && answer.id !== state.question.correctAnswerId) button.classList.add("wrong");
      if (interactive) button.addEventListener("click", () => submitAnswer(answer.id));
      return button;
    }) : []));
  }
  countdown(state);
  renderRanking(state);
}

let playerToken = localStorage.getItem("quizPlayerToken");
let playerPolling = false;
const queryPin = page === "player" ? new URLSearchParams(location.search).get("pin") : null;
const qrPin = /^\d{6}$/.test(queryPin || "") ? queryPin : "";

async function submitAnswer(answerId) {
  try {
    await request("/api/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: playerToken, answerId }) });
    await pollPlayer();
  } catch (error) {
    const messages = { QUESTION_CLOSED: "Die Antwortzeit ist abgelaufen.", INVALID_ANSWER: "Diese Antwort ist ungültig.", UNKNOWN_PLAYER: "Die Teilnahme ist nicht mehr gültig." };
    escapeText(byId("message"), messages[error.message] || "Antwort konnte nicht angenommen werden.");
  }
}

function showPlayerJoinAfterReset() {
  localStorage.removeItem("quizPlayerToken");
  playerToken = null;
  if (!qrPin) history.replaceState(null, "", location.pathname);
  byId("game-panel").classList.add("hidden");
  byId("join-panel").classList.remove("hidden");
  byId("pin-label").classList.toggle("hidden", Boolean(qrPin));
  byId("player-pin").value = qrPin;
  byId("answers").replaceChildren();
  byId("ranking").replaceChildren();
  escapeText(byId("connection"), qrPin ? "Bitte erneut mit deinem Spielnamen beitreten." : "Das Quiz wurde zurückgesetzt. Bitte mit der neuen PIN erneut beitreten.");
  byId(qrPin ? "player-name" : "player-pin").focus();
}

async function pollPlayer() {
  if (!playerToken || playerPolling) return;
  playerPolling = true;
  try {
    const state = await request("/api/player/state", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: playerToken }) });
    byId("join-panel").classList.add("hidden");
    byId("game-panel").classList.remove("hidden");
    escapeText(byId("identity"), state.me.name);
    escapeText(byId("my-score"), `${state.me.score} Punkte`);
    escapeText(byId("message"), state.myAnswer && state.phase === "REVEALED" ? `Diese Runde: ${state.myAnswer.points || 0} Punkte` : "");
    escapeText(byId("connection"), "Synchronisiert");
    renderQuestion(state, true);
  } catch (error) {
    if (error.message === "UNKNOWN_PLAYER") showPlayerJoinAfterReset();
    else escapeText(byId("connection"), "Verbindung unterbrochen – neuer Versuch läuft");
  } finally {
    playerPolling = false;
  }
}

if (page === "player") {
  if (qrPin) {
    byId("player-pin").value = qrPin;
    byId("pin-label").classList.add("hidden");
  }
  byId("join-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const identity = await request("/api/join", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: byId("player-pin").value, name: byId("player-name").value })
      });
      playerToken = identity.token;
      localStorage.setItem("quizPlayerToken", playerToken);
      await pollPlayer();
    } catch (error) {
      if (error.message === "INVALID_PIN") {
        byId("pin-label").classList.remove("hidden");
        byId("player-pin").focus();
      }
      const messages = { INVALID_PIN: "Die PIN ist falsch oder nicht mehr gültig.", NAME_IN_USE: "Dieser Spielname ist bereits vergeben.", JOIN_CLOSED: "Das Quiz hat bereits begonnen.", PLAYER_LIMIT: "Die maximale Spielerzahl ist erreicht.", JOIN_RATE_LIMIT: "Zu viele Versuche. Bitte kurz warten." };
      escapeText(byId("connection"), messages[error.message] || "Beitritt nicht möglich.");
    }
  });
  if (playerToken) {
    byId("join-panel").classList.add("hidden");
    escapeText(byId("connection"), "Verbindung wird wiederhergestellt …");
    pollPlayer();
  }
  setInterval(pollPlayer, 1000);
}

let displayedJoinUrl = "";
function setupJoinInfo(pin) {
  if (!/^\d{6}$/.test(String(pin || ""))) return;
  const playerUrl = new URL("/player", location.origin);
  playerUrl.searchParams.set("pin", pin);
  const target = playerUrl.toString();
  escapeText(byId("join-url"), target);
  if (byId("qr") && displayedJoinUrl !== target) {
    byId("qr").src = `/qr.svg?text=${encodeURIComponent(target)}`;
    displayedJoinUrl = target;
  }
}

async function pollTv() {
  try {
    const state = await request("/api/tv/state");
    renderQuestion(state, false);
    const finished = state.phase === "FINISHED";
    byId("tv-game").classList.toggle("hidden", finished);
    byId("tv-final").classList.toggle("hidden", !finished);
    byId("tv-final").dataset.size = state.registeredPlayerCount <= 5 ? "small" : state.registeredPlayerCount <= 15 ? "medium" : "large";
    if (!finished) setupJoinInfo(state.pin);
    escapeText(byId("pin"), state.pin);
    escapeText(byId("player-count"), `${state.registeredPlayerCount} Spieler registriert`);
    escapeText(byId("connection"), "Synchronisiert");
  } catch {
    escapeText(byId("connection"), "Verbindung unterbrochen – neuer Versuch läuft");
  }
}

if (page === "tv") {
  pollTv();
  setInterval(pollTv, 1000);
}

let hostToken = sessionStorage.getItem("quizHostToken");
function hostHeaders(contentType) {
  const headers = { "X-Host-Token": hostToken };
  if (contentType) headers["Content-Type"] = contentType;
  return headers;
}

function showAction(id, visible) {
  const button = byId(id);
  button.classList.toggle("hidden", !visible);
  button.disabled = !visible;
}

function renderHostActions(state) {
  const lobby = state.phase === "LOBBY";
  const questionExpired = state.phase === "QUESTION" && state.deadline <= state.serverTime;
  const pausedExpired = state.phase === "PAUSED" && (state.remainingMs ?? 0) <= 0;
  const canStart = lobby && state.totalQuestions > 0 && state.registeredPlayerCount > 0;
  byId("lobby-tools").classList.toggle("hidden", !lobby);
  showAction("start", lobby);
  byId("start").disabled = !canStart;
  showAction("pause-resume", state.phase === "QUESTION" && !questionExpired || state.phase === "PAUSED" && !pausedExpired);
  if (state.phase === "PAUSED") {
    byId("pause-resume").textContent = "Fortsetzen";
    byId("pause-resume").dataset.action = "resume";
  } else {
    byId("pause-resume").textContent = "Pausieren";
    byId("pause-resume").dataset.action = "pause";
  }
  showAction("reveal", state.phase === "QUESTION" || pausedExpired);
  showAction("next", state.phase === "REVEALED");
  byId("next").textContent = state.currentNumber >= state.totalQuestions ? "Quiz beenden" : "Nächste Frage";
  let prerequisite = "";
  if (lobby && state.totalQuestions === 0 && state.registeredPlayerCount === 0) prerequisite = "Zuerst Quizfragen laden und mindestens einen Spieler anmelden.";
  else if (lobby && state.totalQuestions === 0) prerequisite = "Zuerst Quizfragen laden.";
  else if (lobby && state.registeredPlayerCount === 0) prerequisite = "Mindestens einen Spieler anmelden.";
  else if (lobby) prerequisite = "Startbereit.";
  else if (state.phase === "FINISHED") prerequisite = "Quiz beendet – die finale Rangliste steht fest.";
  escapeText(byId("start-prerequisites"), prerequisite);
}

async function pollHost() {
  if (!hostToken) return;
  try {
    const state = await request("/api/host/state", { headers: hostHeaders() });
    byId("host-login").classList.add("hidden");
    byId("host-console").classList.remove("hidden");
    renderQuestion(state, false);
    setupJoinInfo(state.pin);
    escapeText(byId("pin"), state.pin);
    escapeText(byId("player-count"), state.registeredPlayerCount);
    escapeText(byId("question-count"), state.totalQuestions);
    escapeText(byId("host-ranking-title"), state.phase === "FINISHED" ? "Finale Rangliste" : "Rangliste");
    byId("host-ranking-panel").classList.toggle("final-ranking-panel", state.phase === "FINISHED");
    renderHostActions(state);
  } catch (error) {
    if (error.message === "HOST_AUTH") {
      sessionStorage.removeItem("quizHostToken");
      hostToken = null;
      byId("host-login").classList.remove("hidden");
      byId("host-console").classList.add("hidden");
    }
    escapeText(byId("host-status"), error.message === "HOST_AUTH" ? "Host-Sitzung abgelaufen." : "Verbindung zur Spielleitung unterbrochen.");
  }
}

async function hostAction(action, body) {
  try {
    await request(`/api/host/${action}`, { method: "POST", headers: hostHeaders("application/json"), body: JSON.stringify(body || {}) });
    escapeText(byId("host-status"), "Aktion ausgeführt");
    await pollHost();
  } catch (error) {
    escapeText(byId("host-status"), "Aktion konnte nicht ausgeführt werden.");
  }
}

const importReasons = {
  DOCX_BATCH: "Dateiangabe ist ungültig",
  DOCX_SIZE: "Datei ist zu groß oder leer",
  DOCX_ZIP: "Datei ist kein gültiges DOCX-Archiv",
  DOCX_ZIP_LIMIT: "Datei überschreitet die Sicherheitsgrenzen",
  DOCX_PATH: "Datei enthält einen unzulässigen Pfad",
  DOCX_DOCUMENT: "DOCX-Hauptdokument fehlt",
  DOCX_PACKAGE_TYPE: "Datei ist keine unterstützte DOCX-Datei",
  DOCX_MACRO: "Datei enthält Makros",
  DOCX_EXTERNAL_RELATIONSHIP: "Datei enthält einen externen Verweis",
  DOCX_TEMPLATE: "Datei entspricht nicht der Quizvorlage",
  DOCX_OWNER: "Name in der Vorlage fehlt",
  DOCX_INCOMPLETE: "Frage oder Antwort ist unvollständig",
  DOCX_DUPLICATE_ANSWERS: "Antwortmöglichkeiten sind nicht eindeutig"
};

if (page === "host") {
  byId("host-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    try {
      const login = await request("/api/host/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: byId("host-password").value }) });
      byId("host-password").value = "";
      hostToken = login.token;
      sessionStorage.setItem("quizHostToken", hostToken);
      await pollHost();
    } catch {
      escapeText(byId("login-status"), "Anmeldung fehlgeschlagen");
    }
  });
  byId("start").addEventListener("click", () => hostAction("start", { durationMs: 30000 }));
  byId("pause-resume").addEventListener("click", () => hostAction(byId("pause-resume").dataset.action));
  byId("reveal").addEventListener("click", () => hostAction("reveal"));
  byId("next").addEventListener("click", () => hostAction("next"));
  byId("reset").addEventListener("click", () => {
    if (window.confirm("Wirklich alles, alles löschen? Quizfragen, Spieler, Antworten und Punkte werden vollständig zurückgesetzt.")) hostAction("reset");
  });
  byId("load-sample").addEventListener("click", async () => {
    try {
      const result = await request("/api/host/sample", { method: "POST", headers: hostHeaders() });
      escapeText(byId("import-status"), `${result.importedQuestions} Testfragen geladen`);
      await pollHost();
    } catch {
      escapeText(byId("import-status"), "Testquiz konnte nicht geladen werden.");
    }
  });
  byId("import-files").addEventListener("click", async () => {
    const files = Array.from(byId("docx-files").files);
    try {
      const encoded = await Promise.all(files.map((file) => new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve({ name: file.name, data: String(reader.result).split(",", 2)[1] });
        reader.onerror = () => reject(new Error("DOCX_READ"));
        reader.readAsDataURL(file);
      })));
      const result = await request("/api/host/import-batch", { method: "POST", headers: hostHeaders("application/json"), body: JSON.stringify({ files: encoded }) });
      escapeText(byId("import-status"), `${result.files} Dateien mit ${result.importedQuestions} Fragen geladen`);
      await pollHost();
    } catch (error) {
      const filename = error.filename ? `„${error.filename}“: ` : "";
      const reason = importReasons[error.reason] || "Datei konnte nicht gelesen werden";
      escapeText(byId("import-status"), `${filename}${reason}. Es wurde nichts importiert.`);
    }
  });
  if (hostToken) pollHost();
  setInterval(pollHost, 1000);
}
