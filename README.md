# Bierpong-Turnier

Deutschsprachige Webapp für einen Turnierabend mit 5 oder 6 Teams. Keine Installation von Paketen nötig.

## Starten

```powershell
npm.cmd start
```

Anschließend [http://localhost:4173](http://localhost:4173) öffnen. Unter macOS oder Linux geht auch `npm start`. Voraussetzung ist Node.js.

## Ablauf

1. Namen zeilenweise eingeben, 5 oder 6 Teams benennen und zufällig auslosen.
2. Unter „Verwaltung“ die Startzeiten der drei Vorrundenblöcke setzen.
3. Vor einer Partie tippen; pro Team und Partie zählt ein Tipp. Spielerinnen und Spieler tippen für ihr zugeordnetes Team.
4. Timer starten und Ergebnisse von 0 bis 6 getroffenen Bechern je Team eintragen.
5. Nach allen Vorrundenspielen erscheinen die zwei bestplatzierten Teams im Finale.

Ein Sieg gibt 3 Spielpunkte, ein Unentschieden 1. Ein exakter Tipp gibt dem tippenden Team 2 Bonuspunkte, eine Abweichung um einen Becher 1 Bonuspunkt. Die Rangliste sortiert nach Gesamtpunkten, Spielpunkten, Becherdifferenz, getroffenen Bechern und Teamname.

Turnierdaten werden ausschließlich im lokalen Speicher des verwendeten Browsers abgelegt. Browser-Benachrichtigungen funktionieren nur bei geöffneter Seite und nach Freigabe durch den Browser. Für die Nutzung auf mehreren Geräten wäre ein gemeinsamer Server nötig.
