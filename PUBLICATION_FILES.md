# Publication Allowlist

Scope: public `quiz-among-friends` repository, covering the v0.1.x release line and its documentation.

Only the paths listed below are in scope. This allowlist identifies paths for review; adding a path does not authorize publication of arbitrary future contents.

```text
.gitignore
README.md
PUBLICATION_FILES.md
package.json
package-lock.json
docs/BETRIEBSANLEITUNG.md
docs/DATA_DELETION.md
docs/LESSONS_LEARNED.md
docs/LOCAL_OPERATION.md
docs/PROJECT_STANDARD.md
docs/RELEASE_NOTES_0.1.1.md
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

Excluded: private development history, internal reports and raw test evidence, unapproved screenshots, completed question forms, real quiz data, databases, backups, logs, scanner binaries and outputs, temporary files, editor configuration, and runtime data.

Review future public changes against this list from a checkout based on public `main`. Confirm the exact diff, destination visibility, publication identity, and Product Owner approval before publishing. This allowlist does not grant a license or authorize a release or tag.
