# Local Operation

This guide covers local operation in the v0.1.x release line. See [GitHub Releases](https://github.com/hmaas8-prv/quiz-among-friends/releases) for available downloads. The application runs on a Windows PC with Node.js 24 or later. It does not need internet access while the quiz is running.

## Prepare and rehearse

1. Use a trusted, password-protected local network. Connect the quiz PC, the presentation device, and a test phone to the intended network. Some guest networks allow internet access but isolate clients from one another. A successful QR join from the test phone is the practical check that matters.
2. Stop any previous quiz server, then extract the release into a new directory without copying over the previous `data/` folder. Leave the old directory intact if you still need that game. The server uses `data/quiz.db` inside its own release directory and creates it on first start. Confirm the new lobby is empty before loading questions. Use a strong, unique host password for the event. Run `npm ci` from the new directory, then start the server:

   ```powershell
   powershell -NoProfile -File .\scripts\start.ps1
   ```

3. Enter the quiz PC's IPv4 address on the event network when prompted. Leaving it blank limits access to the quiz PC. The default limit is 25 players; the optional `QUIZ_MAX_PLAYERS` environment variable changes it. Use the supplied starter with a specific address. Avoid port forwarding and internet exposure: the release serves local HTTP, which does not encrypt traffic on the network.
4. Open `/host` at the local address shown by the starter and sign in. Open `/tv` on the shared display. Scan its QR code from the test phone. The QR fills in the game PIN; the player enters a display name. Run one question with the built-in synthetic quiz (`Testquiz laden`), confirm the display and phone stay in sync, then reset before the event import.

## Run the quiz

- Ask participants to join the same network, scan the current TV QR, and choose a display name. Use pseudonyms where practical. In the host view, import only the organizer's approved DOCX files (`Quizfragen laden`). Compare the reported question count with the expected number of questions, which can differ from the number of files.
- Check the lobby roster before starting. The host can pause, resume, reveal the answers, and advance. After the last reveal, end the quiz to display the final ranking.
- Ask players to keep the quiz tab open during a question. After a short interruption, return to the same tab, browser, and address so the browser can restore its existing session. An interruption can still cause a player to miss the answer deadline.
- After a server restart, use the same event database and address, sign in again as host, and inspect the recovered state before resuming. An active question is recovered in a paused state; if time has expired, reveal it rather than promising a fresh answer window. A different browser or address should not be assumed to recognize the same player.

## Finish and clean up

Show the final ranking, then use **Alles, alles löschen** to clear the game and revoke player tokens. Check that the lobby is empty, stop the server with `Ctrl+C`, and remove unneeded local database files once the process has stopped. Original question files, browser data, and backups are separate from the app reset. See the [German operating guide](BETRIEBSANLEITUNG.md) for the DOCX format and the [deletion checklist](DATA_DELETION.md) for cleanup boundaries.

If client isolation or other network security settings were temporarily adjusted for the event, restore the original settings after the quiz. Any such adjustment should be explicitly approved by the network owner.
