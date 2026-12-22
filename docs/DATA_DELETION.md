# Datenloeschung

Diese Checkliste trennt den normalen Quiz-Reset von Dateien und Speichern, die ausserhalb der Anwendung liegen.

## Regulärer Quiz-Neustart

1. In der Host-Konsole `Alles, alles löschen` wählen und die eindeutige Rückfrage bestätigen.
2. Die Anwendung entfernt Fragen, Spieler, Antworten, Punkte, Timer, Recovery-Zustand und Teilnehmer-Token aus ihrem SQLite-Spielzustand.
3. Eine neue PIN und ein neuer QR-Code werden erzeugt. Alte PIN und alte Teilnehmer-Token sind ungültig.
4. Online- und zuvor offline befindliche Teilnehmergeräte entfernen ihren alten lokalen Token beim nächsten Serverkontakt automatisch und zeigen wieder die Anmeldung.
5. Die Host-Konsole bleibt angemeldet. Ein neues Quiz kann ohne Serverneustart geladen und mit neuen Spielnamen gestartet werden.

Für diesen regulären Neustart sind weder manuelles Löschen von Browserdaten noch ein privates Browserfenster oder Prozessneustart erforderlich.

## Nach der Veranstaltung

1. `Alles, alles löschen` ausführen und anschließend die Anwendung mit `Ctrl+C` vollständig beenden.
2. Original-DOCX-Dateien werden von der Anwendung weder gespeichert noch gelöscht. Der Business Customer entscheidet außerhalb der Anwendung über deren Aufbewahrung.
3. Falls die nun leeren Dateien `data/quiz.db`, `data/quiz.db-wal` oder `data/quiz.db-shm` nicht mehr benötigt werden, können sie bei beendetem Prozess gelöscht werden.
4. Manuell angelegte Kopien, Exporte oder Backups separat prüfen und gemäß der eigenen Aufbewahrungsentscheidung behandeln.
5. Eine zusätzliche Löschung von Browser-Website-Daten ist optional, nicht Voraussetzung für einen neuen Quizlauf.

`#TrueMode` SSD-Wear-Leveling, automatische Betriebssystembackups und fremde Teilnehmergeräte verhindern ein allgemeines Versprechen forensischer Datenvernichtung. Garantiert wird der logische und getestete Reset des kontrollierten SQLite-Spielzustands. Die Host-Sitzung bleibt beim Reset absichtlich bestehen und endet spätestens mit dem vollständigen Prozessende beziehungsweise ihrem Ablauf.
