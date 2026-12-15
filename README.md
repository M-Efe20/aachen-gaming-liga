# Aachen Gaming Liga

Kostenloses Liga-Dashboard für League of Legends und Valorant: Tabelle, Spielplan, Statistiken.
Läuft komplett gratis auf **GitHub Pages**, der Riot-Abgleich auf **GitHub Actions**.

## Was automatisch geht und was nicht

| | League of Legends | Valorant |
|---|---|---|
| Liga-Ergebnisse (Sieger) | automatisch aus NeatQueue (alle 15 min) | automatisch aus NeatQueue (alle 15 min) |
| KDA, Schaden, CS, Vision, MVP | automatisch vom Host-PC (Endscreen-Uploader) | vom Screenshot, nur die Liga-Leitung trägt ein |
| Rang, Winrate, KDA, Lieblings-Champs aus normalen Spielen | automatisch alle 6 h (Riot-API) | nicht möglich |

Warum: Riot gibt **Custom Games nicht über die API heraus** (Datenschutz). Die einzige Ausnahme ist die
Tournament-API mit Turniercodes, die braucht aber einen genehmigten Production-Key und mindestens 20 Teilnehmer.
Valorant-Matchdaten gibt es nur mit Production-Key, Personal-Keys werden für Valorant gar nicht vergeben.

## Einrichten (einmalig, ca. 10 Minuten)

1. **Repo öffentlich machen** (GitHub Pages ist nur für öffentliche Repos gratis):
   Settings → General → ganz unten „Change visibility“ → Public.
2. **Pages einschalten:** Settings → Pages → Source „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
   Nach ca. 1 Minute ist die Seite unter `https://<dein-name>.github.io/aachen-gaming-liga/` erreichbar.
3. **Riot-Key holen:** auf https://developer.riotgames.com mit dem Riot-Konto anmelden.
   - Der *Development API Key* ist sofort da, läuft aber alle 24 h ab.
   - Besser: unter „Register Product“ → *Personal API Key* beantragen (gratis, läuft nicht ab, Genehmigung dauert ein paar Tage).
4. **Key hinterlegen:** im Repo Settings → Secrets and variables → Actions → „New repository secret“,
   Name `RIOT_API_KEY`, Wert = der Key. Der Key bleibt geheim und landet nie auf der Webseite.
5. **Teams und Riot-IDs eintragen:** `admin.html` öffnen (oder `data/liga.json` direkt auf GitHub bearbeiten),
   Riot-IDs im Format `Name#TAG`, `"beispieldaten": false` setzen.
6. Unter **Actions → „Riot-Daten abgleichen“ → Run workflow** einmal manuell starten.

## NeatQueue-Ergebnisse automatisch übernehmen

Nach jedem Spiel stimmen die Spieler in Discord über den Sieger ab (NeatQueue). Die Action
„NeatQueue-Ergebnisse übernehmen“ liest alle 15 Minuten die **öffentliche, kostenlose** NeatQueue-API
(`/api/v1/history/<server-id>`, kein Token nötig) und trägt den Sieger ins passende Liga-Spiel ein.

Damit das klappt:
- In `data/liga.json` steht unter `neatqueue.server` die Discord-Server-ID (ist schon eingetragen).
- Jeder Spieler bekommt seine **Discord-ID** (`discordId`). In Discord: Einstellungen → Erweitert → Entwicklermodus an,
  dann Rechtsklick auf den Namen → „Benutzer-ID kopieren“.
- Die NeatQueue-Teams müssen den Liga-Teams entsprechen (mehrheitlich gleiche Spieler). Dann wird das nächste offene Spiel
  dieser zwei Teams gefüllt. Bei Bo3/Bo5 zählt das Ergebnis erst, wenn die Serie entschieden ist.
- Queue-Namen mit „val“ landen in der Valorant-Liga, alle anderen in LoL. Anders zuordnen geht über `neatqueue.zuordnung`,
  z. B. `{ "liga-5v5": "lol" }`.

## LoL-Stats automatisch: Endscreen-Uploader (Host-PC)

Die Riot-API gibt Custom Games nicht heraus, auch nicht mit Match-ID. Deshalb liest ein kleines Programm auf dem PC
dessen, der die Lobby erstellt, nach jedem Spiel den Endscreen direkt aus dem League-Client und lädt ihn hoch.
Niemand tippt Werte ab, Manipulation ist so praktisch ausgeschlossen. Der MVP wird automatisch berechnet
(KDA, Kill-Beteiligung und Schaden im Siegerteam).

1. Node.js (LTS) installieren: https://nodejs.org
2. Den Ordner `tools` auf den PC kopieren, in `endscreen-config.json` den GitHub-Token eintragen
   (gleicher Token wie für `admin.html`) und ggf. den LoL-Pfad anpassen.
3. Vor dem Spieleabend `Endscreen-Uploader-starten.bat` doppelklicken und das Fenster offen lassen.

Die Endscreens landen in `data/endscreens/`, die Action „Liga-Ergebnisse übernehmen“ ordnet sie über die Riot-IDs
dem richtigen Liga-Spiel zu. Die lokale Client-Schnittstelle wird von Riot geduldet, aber nicht offiziell unterstützt;
Riot bittet darum, die Nutzung kurz im Developer-Portal bei der eigenen App zu vermerken.

## Valorant-Stats per Screenshot

1. In Discord einen Kanal **#liga-endscreens** anlegen.
2. Nach jedem Valorant-Liga-Spiel postet ein Spieler pro Team das Scoreboard.
3. Nur die Liga-Leitung (wer den GitHub-Token hat) trägt die Werte in `admin.html` ein, Spieler selbst können nichts ändern. Sinnvoll sind:
   - **LoL:** K/D/A, Champion, Schaden an Champions, CS, Vision Score (optional Gold), MVP
   - **Valorant:** K/D/A, Agent, ACS, Headshot-%, First Bloods, MVP

## Ergebnisse von Hand eintragen

`admin.html` auf der Liga-Seite öffnen. Zum direkten Speichern einen GitHub-Token anlegen:
GitHub → Settings → Developer settings → Fine-grained tokens → nur dieses Repo, Recht „Contents: Read and write“.
Der Token wird nur im eigenen Browser gespeichert. Ohne Token: „liga.json herunterladen“ und im Repo unter
`data/liga.json` hochladen.

## Dateien

- `index.html` – die Liga-Seite
- `admin.html` – Ergebnisse, Spielplan-Generator, Teams bearbeiten
- `data/liga.json` – Teams, Spieler, Spiele, Ergebnisse
- `data/riot.json` – wird automatisch von der Action geschrieben
- `scripts/riot-sync.mjs`, `.github/workflows/riot-sync.yml` – der Riot-Abgleich
- `scripts/neatqueue-sync.mjs`, `scripts/endscreen-merge.mjs`, `.github/workflows/neatqueue-sync.yml` – NeatQueue- und Endscreen-Abgleich
- `tools/` – Endscreen-Uploader für den Host-PC

Punkte: Sieg 3, Unentschieden 1, Niederlage 0 (in `data/liga.json` unter `punkte` änderbar).
Region: EUW (`riot.platform`/`riot.regional` in `data/liga.json`).
