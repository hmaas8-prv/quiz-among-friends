# Quiz Among Friends

**Local-first multiplayer party quiz**

Quiz Among Friends is a small self-hosted quiz for private events. A Windows PC runs the server and stores all game data locally. Players join from phone browsers, a shared TV presents the game, and a separate host view controls the flow. The German user interface is branded **Quiz unter Freunden**.

Planned release: `v0.1.0`. Planned repository name: `quiz-among-friends`.

## Features

- Three role-specific browser views: player, presentation, and host.
- QR/PIN join without accounts or an installed app.
- Blind Word import: the host does not preview questions or solutions.
- One answer per player and question, server-authoritative timing and scoring.
- Pause, reconnect, browser reload, and server-restart recovery.
- Live ranking, answer distribution after reveal, and persistent final ranking.
- Local SQLite storage, explicit reset, and no runtime cloud services.
- German interface with UTF-8 support throughout.

## Screenshots

All screenshots use synthetic data and contain no QR code or network address.

| Host login | Player result |
|---|---|
| ![Host login](docs/screenshots/host-desktop.png) | ![Correct player answer](docs/screenshots/player-reveal-correct-mobile.png) |

## Architecture

The application deliberately uses a compact local architecture:

- Node.js HTTP server with no third-party runtime packages.
- Static HTML, CSS, and JavaScript for all browser views.
- SQLite through the Node.js built-in `node:sqlite` API.
- One persisted game state shared by host, TV, and players.
- Same-origin JSON APIs and one-second browser polling.
- Local DOCX parsing with package, size, path, XML, macro, and external-relationship validation.

Runtime data is stored under `data/`, which is excluded from Git. The default database path and all existing API routes remain stable.

## Requirements

- Windows 10 or later.
- Node.js 24 or later.
- A private local network that allows the quiz PC and participant devices to reach each other.
- A current browser on the host PC, TV, and participant devices.
- Microsoft Word or a compatible editor only when preparing the supported DOCX template.

No internet connection is required at runtime. Tunnel, remote-access, firewall automation, and router configuration are outside the project scope.

## Install And Start

```powershell
npm ci
powershell -NoProfile -File .\scripts\start.ps1
```

1. Select the concrete IPv4 address of the private event network. Leaving it blank binds only to the quiz PC.
2. Enter a unique event host password of at least seven characters.
3. Open the displayed address with `/host` on the host PC and `/tv` on the presentation device.
4. Do not approve new firewall or router changes without an explicit local risk decision.

The optional `QUIZ_MAX_PLAYERS` environment variable sets the participant limit; the default is 25. Production operation must use `scripts/start.ps1`, not a direct wildcard bind.

Detailed German operating instructions are available in [docs/BETRIEBSANLEITUNG.md](docs/BETRIEBSANLEITUNG.md).

## Using The Views

### Player

Open `/player` through the QR code or manually. The QR link pre-fills the current PIN; manual entry requires the PIN and a unique display name. Players answer once per question and can reconnect with the same browser identity.

### Presentation

Open `/tv` on the shared display. It shows the current question, public answer state, join details during the game, a limited live ranking, and the complete final ranking. The presentation has no control permissions.

### Host

Open `/host`, sign in with the event password, import questions or load the synthetic test quiz, then start and advance the game. The host can pause, reveal, continue, and reset, but cannot preview future questions or solutions through the application.

## Word Question Import

The importer accepts `.docx` files matching the supported table contract:

1. The first table contains `Name / Spielname` and one author/display value.
2. The next table contains exactly five labeled rows: `Frage`, `Richtige Antwort`, and `Falsche Antwort 1` through `Falsche Antwort 3`.
3. A third table uses the same labels and may be empty; otherwise it supplies a second question.
4. Every populated question requires four distinct answers and exactly one correct answer.

Up to 25 files can be imported as one validated batch. Macro-enabled files, malformed packages, external relationships, unsafe paths, oversized content, and incomplete templates are rejected. Import messages expose filenames and redacted reason codes, not quiz content.

Never add completed question documents or real quiz data to the repository.

## Privacy

- No account, email address, phone number, advertising ID, analytics, or telemetry is required.
- Display names, answers, scores, game state, and token hashes remain in the local SQLite database.
- Players may use pseudonyms.
- Participant tokens are sent in POST bodies, stored only as hashes server-side, and revoked by reset.
- `Alles, alles löschen` removes the controlled game state and rotates the PIN.
- Original DOCX files, browser storage, backups, and filesystem copies remain outside the reset boundary and require the documented manual cleanup.

See [docs/DATA_DELETION.md](docs/DATA_DELETION.md) for the German deletion checklist.

## Security

The server uses role-specific snapshots, same-origin checks, restrictive response headers, payload limits, host and join rate limits, a time-limited host session, strict DOCX validation, and server-authoritative state transitions. Browser assets are local and the runtime performs no outbound calls.

Known residual risks:

- Local HTTP does not prevent an active attacker on the same network from intercepting traffic.
- The operator of the Windows PC can access the local database.
- Physical deletion from SSDs, backups, source documents, and participant devices cannot be guaranteed by the application.
- The supported production path is a concrete private-network interface through `scripts/start.ps1`; direct programmatic server embedding is not approved for event operation.
- Automated checks and synthetic screenshots cannot guarantee behavior in every smart-TV browser.

Private-event approval therefore remains conditional on a trusted WPA-protected network, a fresh database, a unique event password, the documented startup path, and post-event deletion.

## Quality Assurance

```powershell
npm test
npm run test:security
npm run test:load
powershell -NoProfile -ExecutionPolicy Bypass -File .\scripts\security-check.ps1
```

The automated suite covers gameplay, scoring, reconnect and recovery, HTTP roles, DOCX attack cases, deletion, branding, UTF-8 handling, static security contracts, and a 20-player local load scenario. The local security gate combines tests, npm audit, Semgrep, and Gitleaks when the documented local tools are installed. Only synthetic fixtures may be used.

## Known Limitations

- German is the only user-interface language.
- The fixed Word template supports one required and one optional question per file.
- The application has one active game and one multiple-choice question type.
- HTTPS, internet play, tunnels, remote administration, accounts, exports, and cloud backups are not included.
- Detailed post-polish real-device checklist results still require item-level confirmation; broad acceptance statements are not treated as proof for individual checks.

## License Status

No open-source license has been selected yet. The current recommendation is the permissive **MIT License**, subject to explicit approval by the Business Customer and Product Owner. Until a license file is added, no open-source permission is granted by this repository.
