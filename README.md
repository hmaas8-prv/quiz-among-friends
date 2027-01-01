# Quiz Among Friends

**Local-first multiplayer party quiz**

Quiz Among Friends is a small self-hosted quiz for private events. A Windows PC runs the server and stores all game data locally. Players join from phone browsers, a shared TV presents the game, and a separate host view controls the flow. The German user interface is branded **Quiz unter Freunden**.

See [GitHub Releases](https://github.com/hmaas8-prv/quiz-among-friends/releases) for currently available downloads. The operating instructions and feature list below describe the local-only v0.1.x release line. A separate development build was validated in local event use and is not included in this release line.

## Real-World Validation

Quiz Among Friends was successfully validated at a private event using its local-first architecture. Fewer than twenty participants completed a quiz of approximately thirty questions, using their smartphones alongside a synchronized shared presentation and host interface.

No application failures were reported during the event. Local game data was reset and removed upon completion. The experience reinforced the importance of simplicity, practical acceptance testing, and a reliable fallback.

## Product Direction

Local-first operation remains the product direction. Remote participation was feasible in controlled tests, but reliability was not confirmed in the intended environment. Internet participation is therefore outside the current roadmap. Reliability, privacy, security, and usability take precedence over additional features. See the [roadmap discussion](https://github.com/hmaas8-prv/quiz-among-friends/issues/1) and [lessons learned](docs/LESSONS_LEARNED.md).

## AI-Assisted Development

This project was developed through a structured collaboration between a human Product Owner and AI-assisted product management and engineering roles.

Requirements, priorities, risk acceptance and release decisions remain under human ownership. AI agents support planning, implementation, testing, critical review and documentation.

The development approach follows KISS, Privacy by Design, Security by Design and evidence-based decision-making.

**Train hard, perform with confidence.**

See our [Project Standard](docs/PROJECT_STANDARD.md) for further details.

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

## Install and Start

Follow the [local operation guide](docs/LOCAL_OPERATION.md) for setup, a short rehearsal, and cleanup. The detailed [German operating guide](docs/BETRIEBSANLEITUNG.md) remains available.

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
- The application stores display names, answers, scores, game state, and token hashes in SQLite on the quiz PC. The browser views exchange the game data they need over the local event network.
- Players may use pseudonyms.
- Participant tokens are sent in POST bodies, stored only as hashes server-side, and revoked by reset.
- `Alles, alles löschen` removes the controlled game state and rotates the PIN.
- Original DOCX files, browser storage, backups, and filesystem copies remain outside the reset boundary and require the documented manual cleanup.

See [docs/DATA_DELETION.md](docs/DATA_DELETION.md) for the German deletion checklist.

## Security

The server uses role-specific snapshots, same-origin checks, restrictive response headers, payload limits, host and join rate limits, a time-limited host session, strict DOCX validation, and server-authoritative state transitions. Browser assets are local and the runtime performs no outbound calls.

The host-password handling changes are described in the [v0.1.1 release notes](docs/RELEASE_NOTES_0.1.1.md). Check GitHub Releases before assuming that a change in this repository is included in a published download. Passing security checks does not guarantee that all security issues have been resolved.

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

No open-source license has been granted. Public access to the repository does not grant open-source permissions.
