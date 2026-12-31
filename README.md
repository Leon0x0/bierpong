# Bierpong-Turnier

Statische deutsche Turnier-App auf GitHub Pages. Die öffentliche Adresse ist **https://leon0x0.github.io/bierpong/**. QR-Code und Kopierfeld verwenden ausschließlich diese Adresse; nach dem Erstellen eines Turniers hängt die App den Turniercode als Linkparameter an.

## Gemeinsamen Stand einrichten

Die App nutzt das Firebase-Projekt **bierpong-turnier-19dbb** im kostenlosen Spark-Tarif. Firestore liegt in Frankfurt. Anonyme Anmeldung für Gäste, Google-Anmeldung für den Admin, die veröffentlichte Domain und die Regeln aus [firestore.rules](firestore.rules) sind eingerichtet. Die öffentliche Web-App-Konfiguration steht in [config.js](config.js). Diese Kennungen sind keine geheimen Service-Account-Schlüssel. **Niemals** einen privaten Service-Account-Schlüssel ins Repo legen.

Die [GitHub-Pages-Seite](https://leon0x0.github.io/bierpong/) öffnen, als Admin mit Google anmelden, ein Turnier erstellen und den QR-Code oder Link teilen. Gäste geben nur Spitzname und Turniercode ein. Der Admin muss dasselbe Google-Konto verwenden, mit dem er das Turnier erstellt hat.

Für ein späteres eigenes Firebase-Projekt müssen Web-App-Konfiguration, Firestore-Regeln sowie die Anbieter **Anonym** und **Google** in Firebase eingerichtet und die veröffentlichte Domain unter **Authentication → Einstellungen → Autorisierte Domains** ergänzt werden.

Wenn du die Seite später anderswo veröffentlichst, ändere `PUBLIC_URL` in [config.js](config.js) auf die echte HTTPS-Adresse. Bei leerer oder lokaler Adresse zeigt die App ausdrücklich keinen QR-Code an.

## Lokal starten

```powershell
npm.cmd start
```

Danach http://localhost:4173 öffnen. Keine Paketinstallation nötig. Die Firebase-Browsermodule werden erst geladen, wenn `config.js` ausgefüllt ist.

## Ablauf und Wertung

Der Admin wählt 2 bis 10 Teams und teilt den Turniercode. Alle Spieler tragen ihren Namen auf dem eigenen Handy ein. Sobald genügend Anmeldungen da sind, lost der Admin die Namen zufällig und möglichst gleichmäßig auf die Teams aus. Danach zeigt die Startansicht jedem Spieler zuerst das eigene Team und die Teammitglieder. Spielplan, Rangliste und Admin sind getrennte Tabs. Der Spielplan enthält drei Vorrundenblöcke; jedes Team spielt gegen jedes. Pro Partie gibt es 10 Becher je Team. Der Admin startet die Partie und schließt damit die Tipps; es gibt kein Zeitlimit. Ein Team kann vor Spielbeginn genau einen Tipp abgeben; nur dessen Urheber kann ihn noch ändern. Sieg: 3 Spielpunkte, Unentschieden: 1. Exakter Tipp: +2 Bonuspunkte für das tippende Team, um einen Becher daneben: +1. Sortierung: Gesamtpunkte, Spielpunkte, Becherdifferenz, getroffene Becher, Teamname. Die zwei Besten spielen das Finale.

Auf dem Admin-Gerät wird ein altes Turnier aus der früheren lokalen Version zur Übernahme angeboten. Spitznamen und Turniercode sind kein starker Zugriffsschutz; wer den Code kennt, kann den Stand lesen und für ein Team tippen. Admin-Änderungen schützt die Google-Anmeldung zusammen mit den Firestore-Regeln. Browser-Benachrichtigungen funktionieren nur bei geöffneter Seite.

QR-Code-Generator: `vendor/qrcode.min.js` von `qrcode-generator` 1.4.4, MIT-Lizenz in `vendor/qrcode-LICENSE`.
