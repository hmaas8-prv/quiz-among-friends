# Publication Allowlist

Stand: 22.12.2026
Ziel: separates Repository `quiz-among-friends`, vorgesehene Version `v0.1.0`

Nur die folgenden Pfade duerfen in den vorbereiteten Veroeffentlichungskandidaten uebernommen werden. Nicht aufgefuehrte Dateien sind ausgeschlossen.

```text
.gitignore
README.md
PUBLICATION_FILES.md
package.json
package-lock.json
docs/BETRIEBSANLEITUNG.md
docs/DATA_DELETION.md
docs/screenshots/host-desktop.png
docs/screenshots/player-reveal-correct-mobile.png
fixtures/synthetic-quiz.json
public/app.js
public/host.html
public/index.html
public/player.html
public/styles.css
public/tv.html
scripts/security-check.ps1
scripts/start.ps1
src/docx.js
src/game.js
src/qr.js
src/server.js
test-support/helpers.js
test/docx.test.js
test/game.test.js
test/load.test.js
test/security.test.js
test/server.test.js
```

Explizit ausgeschlossen sind das bisherige `.git`-Verzeichnis, Entwicklungs- und Change-Berichte, interne Abnahmeprotokolle, der lokale Datenschutzbericht, nicht freigegebene Screenshots, ausgefuellte Word-Dateien, Datenbanken, Backups, Logs, Scanner-Binaries, Scanner-Ergebnisse, temporaere Dateien, Editor-Konfiguration und Runtime-Daten.

Der Kandidat enthaelt noch keine Lizenzdatei und keinen Release-Tag. Vor einer spaeteren Veroeffentlichung sind Positivliste, Commit-Autorenidentitaet und Ziel-Sichtbarkeit erneut durch Business Customer und Product Owner freizugeben.
