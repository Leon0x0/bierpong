# Bierpong-Turnier

Statische deutsche Turnier-App auf GitHub Pages. Die öffentliche Adresse ist **https://leon0x0.github.io/bierpong/**. QR-Code und Kopierfeld verwenden ausschließlich diese Adresse; nach dem Erstellen eines Turniers hängt die App den Turniercode als Linkparameter an.

## Gemeinsamen Stand einrichten

Für die Synchronisierung wird ein eigenes [Firebase-Projekt](https://console.firebase.google.com/) im kostenlosen Spark-Tarif benötigt. Es gibt im Repo noch **keine** Projektkonfiguration; bis sie eingetragen ist, zeigt die App den fehlenden Datenspeicher deutlich an.

1. Firebase-Projekt erstellen. Unter **Build → Firestore Database** eine Datenbank anlegen.
2. Unter **Authentication → Sign-in method** die Anbieter **Anonymous** für Gäste und **Google** für den Admin aktivieren. Unter **Authentication → Settings → Authorized domains** `leon0x0.github.io` ergänzen. Für lokale Anmeldung optional auch `localhost` freigeben.
3. Die Regeln aus [firestore.rules](firestore.rules) in **Firestore Database → Rules** einfügen und veröffentlichen. Die Regeln erlauben Gästen nur eigene Tipps vor Spielbeginn; Turnierstand, Zeiten und Ergebnisse darf nur das Google-Konto ändern, das das Turnier erstellt hat.
4. In den Projekteinstellungen eine **Web-App** registrieren. Die dort angezeigten Werte `apiKey`, `authDomain`, `projectId` und `appId` in [config.js](config.js) eintragen, committen und nach `main` pushen. Das sind öffentliche Firebase-Web-App-Kennungen, keine geheimen Service-Account-Schlüssel. **Niemals** einen privaten Service-Account-Schlüssel ins Repo legen.
5. Die GitHub-Pages-Seite öffnen. Als Admin mit Google anmelden, Turnier erstellen und den QR-Code oder Link teilen. Gäste geben nur Spitzname und Turniercode ein.

Wenn du die Seite später anderswo veröffentlichst, ändere `PUBLIC_URL` in [config.js](config.js) auf die echte HTTPS-Adresse. Bei leerer oder lokaler Adresse zeigt die App ausdrücklich keinen QR-Code an.

## Lokal starten

```powershell
npm.cmd start
```

Danach http://localhost:4173 öffnen. Keine Paketinstallation nötig. Die Firebase-Browsermodule werden erst geladen, wenn `config.js` ausgefüllt ist.

## Ablauf und Wertung

Der Admin erstellt 5 oder 6 Teams und lost Spieler zufällig zu. Der Spielplan enthält drei Vorrundenblöcke; jedes Team spielt gegen jedes. Pro Partie gibt es 6 Becher je Team und einen persistenten 10-Minuten-Timer. Ein Team kann vor Timerstart genau einen Tipp abgeben; nur dessen Urheber kann ihn noch ändern. Sieg: 3 Spielpunkte, Unentschieden: 1. Exakter Tipp: +2 Bonuspunkte für das tippende Team, um einen Becher daneben: +1. Sortierung: Gesamtpunkte, Spielpunkte, Becherdifferenz, getroffene Becher, Teamname. Die zwei Besten spielen das Finale.

Auf dem Admin-Gerät wird ein altes Turnier aus der früheren lokalen Version zur Übernahme angeboten. Spitznamen und Turniercode sind kein starker Zugriffsschutz; wer den Code kennt, kann den Stand lesen und für ein Team tippen. Admin-Änderungen schützt die Google-Anmeldung zusammen mit den Firestore-Regeln. Browser-Benachrichtigungen funktionieren nur bei geöffneter Seite.

QR-Code-Generator: `vendor/qrcode.min.js` von `qrcode-generator` 1.4.4, MIT-Lizenz in `vendor/qrcode-LICENSE`.
