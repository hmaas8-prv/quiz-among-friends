# Betriebsanleitung: Quiz unter Freunden

Stand: 22.12.2026
Vorgesehene Version: `v0.1.0`

## Voraussetzungen

- Windows-PC mit Node.js ab Version 24.
- Privates Veranstaltungsnetz, in dem Quiz-PC, TV und Teilnehmergeräte einander erreichen können.
- Aktuelle Browser auf Spielleitungs-PC, TV und Teilnehmergeräten.
- Ausschließlich freigegebene Word-Vorlagen beziehungsweise synthetische Testdaten für Probeläufe.

Internet, Tunnel, Portweiterleitungen und automatische Router- oder Firewalländerungen sind nicht Bestandteil des Betriebs.

## Installation

```powershell
npm ci
```

Die Anwendung besitzt keine Runtime-Abhängigkeiten außerhalb von Node.js. `npm ci` prüft das Lockfile und legt keine Quizdaten an.

## Sicherer Start

```powershell
powershell -NoProfile -File .\scripts\start.ps1
```

1. Die konkrete IPv4-Adresse des privaten Veranstaltungsnetzes auswählen. Eine leere Eingabe bindet nur an den Quiz-PC.
2. Ein ausschließlich für diese Veranstaltung verwendetes Host-Passwort mit mindestens sieben Zeichen eingeben.
3. Die ausgegebene lokale Adresse auf dem Spielleitungs-PC mit `/host` und auf dem TV mit `/tv` öffnen.
4. Keine neue Firewallfreigabe, Routeränderung oder Portweiterleitung ohne ausdrückliche Freigabe vornehmen.
5. Optional vor dem Start `QUIZ_MAX_PLAYERS` setzen; Standard ist 25.

Der Veranstaltungsbetrieb ist nur über `scripts/start.ps1` mit einer konkreten IPv4-Adresse freigegeben. Der direkte Start mit Wildcard-Bindung ist nicht zulässig.

## Spielleitung

1. Unter `/host` mit dem Veranstaltungs-Passwort anmelden.
2. Mit `Quizfragen laden` kompatible Word-Dateien blind importieren oder für eine Probe `Testquiz laden` wählen.
3. Prüfen, ob mindestens eine Frage und ein Spieler registriert sind.
4. `Spiel starten` wählen.
5. Bei Bedarf pausieren und fortsetzen, anschließend `Auflösen` und `Nächste Frage` wählen.
6. Nach der letzten Frage die finale Rangliste prüfen.
7. Erst nach Abschluss und erforderlicher Anzeige `Alles, alles löschen` verwenden.

Die Spielleitung erhält über die Anwendung keine Vorschau auf kommende Fragen oder richtige Antworten.

## Präsentation

Die Ansicht `/tv` zeigt Lobby, QR/PIN, laufende Frage, nach der Auflösung die aggregierte Antwortverteilung und Rangliste sowie nach Spielende die vollständige finale Rangliste. Sie besitzt keine Steuerrechte. Ein Neuladen oder Schließen der TV-Ansicht verändert den Spielzustand nicht.

## Teilnahme

Teilnehmer scannen den QR-Code oder öffnen `/player`. Beim QR-Beitritt ist die PIN vorbelegt; bei manuellem Aufruf werden PIN und ein freier Spielname eingegeben. Es ist keine App und kein Konto erforderlich. Ein Pseudonym wird empfohlen.

Nach einer Unterbrechung synchronisiert derselbe Browser die Identität, angenommene Antwort und Punkte automatisch. Die erste angenommene Antwort zählt und kann nicht geändert werden.

## Word-Import

Eine kompatible `.docx`-Datei enthält:

1. Eine Tabelle mit `Name / Spielname` und dem Anzeigewert des Autors.
2. Eine Fragentabelle mit den Zeilen `Frage`, `Richtige Antwort`, `Falsche Antwort 1`, `Falsche Antwort 2` und `Falsche Antwort 3`.
3. Eine zweite gleich aufgebaute Fragentabelle, die vollständig leer bleiben darf.

Alle vier Antworten einer ausgefüllten Frage müssen verschieden sein. Makros, externe Beziehungen und abweichende Pakete werden abgelehnt. Reale oder ausgefüllte Word-Dateien dürfen nicht in Git, KI-Dienste oder externe Scanner gelangen.

## Wiederanlauf

- Nach Browser- oder WLAN-Unterbrechung verbindet sich die Ansicht automatisch neu.
- Nach Serverneustart bleibt der persistierte Zustand erhalten; eine laufende Frage wird sicher pausiert beziehungsweise nach abgelaufener Zeit aufgelöst.
- Nach einem Reset werden alte Teilnehmer-Tokens ungültig und beim nächsten Kontakt aus dem Browser entfernt.

## Datenschutz Und Löschung

Spielnamen, Fragen, Antworten, Punkte und technische Sitzungsdaten werden lokal unter `data/` verarbeitet. Es gibt keine Laufzeittelemetrie oder Cloudspeicherung. Original-Word-Dateien werden nicht von der Anwendung gespeichert oder gelöscht.

Nach der Veranstaltung:

1. `Alles, alles löschen` ausführen.
2. Anwendung mit `Ctrl+C` vollständig beenden.
3. Quelldokumente, manuelle Kopien und Backups nach eigener Aufbewahrungsentscheidung prüfen.
4. Nicht mehr benötigte leere Datenbankdateien bei beendetem Prozess entfernen.

Die vollständige Checkliste steht in [DATA_DELETION.md](DATA_DELETION.md).

## Betriebsbedingungen Und Restrisiken

- Nur in einem vertrauenswürdigen privaten, WPA-geschützten Netz betreiben.
- Für jede Veranstaltung ein neues Passwort und eine frische Datenbank verwenden.
- Lokales HTTP schützt nicht gegen einen aktiven Angreifer im selben Netz.
- Die Anwendung garantiert keine forensische Löschung auf SSDs, in Backups oder auf Teilnehmergeräten.
- Smart-TV-Browser können Skalierung und sichtbare Browserleisten unterschiedlich behandeln.
