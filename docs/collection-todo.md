# XFIRE Collection: offene Fleißarbeiten

Jeder Punkt ist ohne Rückfragen machbar und steht für sich. Reihenfolge einhalten
(Punkt 1 und 2 sichern die späteren ab), pro Punkt ein Commit, hier abhaken.
Spielregeln, Werte und Bildwirkung nicht ändern. Fällt ein Fehler auf, der nicht zum
Punkt gehört, unter "Funde" notieren statt ihn nebenbei zu beheben.

Grundlagen:

- **NEON REGENT (`neonregent.html`, `neonregent/`, `tools/neonregent-test/`) bleibt unangetastet.**
- Kein Build-Schritt, alles muss von `file://` und von GitHub Pages laufen. Keine neuen
  Abhängigkeiten, keine externen Adressen.
- Playwright und Chromium sind installiert (`require('playwright')`), nichts nachinstallieren.
  Der Rechner hat keine GPU: WebGL nur über SwiftShader, mit
  `chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })`
  und `?forge=1&flevel=0&fpx=0.3` an der Adresse. Ohne diese Zusätze läuft jedes Spiel im
  Weg ohne WebGL. **Beide Wege prüfen.** Höchstens drei Browser gleichzeitig.
- Spiele, gemeinsame Teile und Adress-Schalter: README, Abschnitt "Shared by the games".
- Nach jeder Änderung an Skripten oder Styles die `?v=` erhöhen (ab Punkt 1 per Skript).
- Kommentare im Code auf Englisch und knapp, wie im Bestand.

## 1. Version in einem Schritt setzen

- [x] `tools/bump-version.mjs <version>` schreibt dieselbe Version in alle `?v=` lokaler
  Skripte und Styles von `index.html`, `xfire.html`, `ironclad.html`, `underworks.html`,
  `warhead.html`, `dustline.html`, dazu `XFIRE_VERSION` (`xfire.html`) und `VERSION`
  (`shared/forge.js`). Adressen unter `assets/` nicht anfassen.
- [x] Ohne Argument: Datum plus Buchstabe, gegenüber dem Bestand hochgezählt
  (`20261222a` → `20261222b`; neuer Tag beginnt bei `a`).
- [x] README, Abschnitt "Releasing", auf das Skript umstellen.
- Fertig, wenn zwei Läufe hintereinander zwei verschiedene, überall gleiche Versionen ergeben.

## 2. Rauchtests für Launcher, XFIRE, IRONCLAD, UNDERWORKS und WARHEAD

DUSTLINE hat `tools/dustline-tests/`; `lib.js` und `run.mjs` dort sind das Muster.
Startwege in die Spiele stehen in `tools/collection-tests/frame-cost.js` (`PLAY`).

- [x] `tools/collection-tests/lib.js` und je Spiel ein Skript. Jedes läuft mit und ohne WebGL
  und schlägt bei jedem Seitenfehler (`pageerror`) fehl. `run.mjs` startet alle, drei
  gleichzeitig, eine Zeile je Skript, Exit-Code 1 bei Fehlern.
- [x] Launcher: sechs Kacheln, alle Ziele und Bilder vorhanden, Pfeiltasten wechseln Titel
  und Play-Ziel, Enter startet, das zuletzt gestartete Spiel ist nach der Rückkehr gewählt.
  Auf Berührung wählt der erste Tipp, der zweite startet. Über einen kleinen eigenen
  HTTP-Server (Node, ohne Paket) zusätzlich: `launcher.GL.ready` wird wahr.
- [x] XFIRE: starten, Schlacht läuft, Einheit bauen und bewegen, Pause, beenden, ein zweites
  Spiel starten; Karte `small` und `medium`.
- [x] IRONCLAD: starten, fahren, schießen, Pause, verlieren (`game.player.hp = 0`), neu starten.
- [x] UNDERWORKS: alle Abschnitte aller Level einmal mit `beginLevel(l, s)` laden und je 60
  Bilder laufen lassen; Koop starten; Pause, Neustart des Abschnitts.
- [x] WARHEAD: Kugel abschießen, 20 Sekunden mit Flippern im Takt, Pause, Spielende und
  Neustart (Zustand über `window.__warhead`).
- Fertig, wenn `node tools/collection-tests/run.mjs` dreimal nacheinander grün ist.

## 3. Schrift in WARHEAD ohne WebGL

- [x] `warhead/06-art.js`, `07-render.js`, `07b-scene.js`: `Arial Black`, `Arial` und
  `Segoe UI` in Canvas-Schriften durch `"Barlow Condensed"` (Überschriften, Zahlen, Einsätze)
  und `Barlow` (Fließtext) ersetzen; Barlow Condensed ist schmaler, Größen um etwa 15 % anheben.
  Farben und Aufbau an `07f-panels.js` (Weg mit WebGL) angleichen.
- [x] Vor dem ersten Zeichnen des Spielfelds warten, bis die Schriften geladen sind
  (`document.fonts.load`), höchstens 1,5 s.
- Fertig, wenn Bilder mit und ohne WebGL keine fremde Schrift und keinen abgeschnittenen Text zeigen.

## 4. XFIRE: kleine Fehler in der Oberfläche

- [x] Kopfzeile: "Survivors Vs Evolved" → "Survivors vs Evolved" (`.hud-faction` in `styles.css`
  schreibt per `text-transform` groß).
- [x] Baukarten in der Seitenleiste: Name liegt über dem Bild. Bild und Name trennen, auch bei
  zweizeiligen Namen und bei 214 px Leistenbreite.
- [x] Reiter "Base, Infantry, Vehicles, Research" berühren sich bei schmalen Fenstern
  (unter 1200 px). Lesbar halten, nichts abschneiden.
- [x] Texte der Klassen `.hud-chip`, `.panel-selection` und Hinweise unter 12 px anheben.
- Fertig, wenn 1024 x 640, 1280 x 720 und 1920 x 1080 sauber aussehen.

## 5. Schalter für die GPU-Grafik

`Forge.setting('auto' | 'on' | 'off')` speichert die Wahl für alle Spiele, sie gilt ab dem
nächsten Laden. Es fehlt nur die Bedienung.

- [x] Knopf "Effects: auto / on / off" im Pausemenü von IRONCLAD, UNDERWORKS, WARHEAD und
  DUSTLINE, Auswahlfeld in XFIREs "Skirmish setup". Daneben der Hinweis, dass die Wahl beim
  nächsten Start gilt, und, wenn Forge aus ist, der Grund aus `Forge.why`.
- Fertig, wenn die Wahl ein Neuladen übersteht und in allen fünf Spielen wirkt (Test in Punkt 2 ergänzen).

## 6. Bildkontrolle in allen Größen

- [x] Launcher, Menü, laufendes Spiel, Pause und Endbild von XFIRE, IRONCLAD, UNDERWORKS und
  WARHEAD in 1280 x 720, 1366 x 768, 1920 x 1080, 2560 x 1440, dazu Berührungsgeräte
  844 x 390, 390 x 844 und 820 x 1180. Skript nach `tools/collection-tests/screenshots.js`,
  Bilder nach `tools/collection-tests/out/` (in `.gitignore`). Jedes Bild ansehen.
- [x] Prüfen: nichts abgeschnitten, kein Text über Text, Text auf hellem Bild lesbar,
  Knöpfe mindestens 40 px hoch auf Berührungsgeräten.
- [x] Reine CSS-Abstände direkt beheben, alles andere unter "Funde".

## 7. Bedienung per Tastatur

- [x] In allen Menüs und Dialogen von XFIRE, IRONCLAD, UNDERWORKS und WARHEAD: Tab erreicht
  jede Schaltfläche in sinnvoller Folge, der Fokus ist sichtbar, Enter löst genau einmal aus,
  hinter einem offenen Dialog ist nichts erreichbar (`inert`). DUSTLINE zeigt, wie
  (`tools/dustline-tests/keyboard.js`, `dustline/06-main.js`).
- [x] Ein Tastaturtest in `tools/collection-tests/` hält das fest.

## 8. Doppelte Hilfsfunktionen zusammenlegen

`clamp`, `lerp`, `rand`, `mkCanvas`, `rgba`, `shade` und `mulberry` stehen in
`ironclad.html`, `underworks.html`, `warhead/00-core.js` und `dustline/00-core.js`.

- [x] Nur wortgleiche oder nachweislich gleich rechnende Fassungen nach `shared/util.js`
  verschieben, vor den Spielskripten laden, die alten löschen. Abweichende bleiben, wo sie
  sind, mit einem Satz dazu im Commit.
- Fertig, wenn Punkt 2 und die DUSTLINE-Tests grün sind.

## 9. `ctx.filter` ersetzen, wo Safari es nicht kennt

- [x] `dustline/07-minigames.js` (Gegner tot / getroffen), `dustline/03-map.js` (neutrale
  Gebäude) und `dustline/05-battle-view.js` (graue Symbole): getönte Kopien im Voraus zeichnen
  und zwischenspeichern, wie `Sprites` in `dustline/00-core.js` es für Wracks tut. Weichzeichner
  beim einmaligen Vorbereiten von Bildern dürfen bleiben.
- Fertig, wenn Vorher-Nachher-Bilder gleich aussehen und `CanvasRenderingContext2D.prototype.filter`
  im laufenden Bild nicht mehr gesetzt wird (im Test per Setter zählen).

## 10. Listen im laufenden Spiel ohne `splice`

- [x] `ironclad.html` und `game-engine.js`: wo in jedem Schritt aus Listen mit mehr als etwa
  50 Einträgen einzeln entfernt wird, stattdessen in einem Durchgang verdichten (Reihenfolge
  erhalten). Kleine Listen so lassen.
- [x] Vorher und nachher mit `tools/collection-tests/frame-cost.js` messen, Werte in den Commit.
  Wird nichts messbar besser, die Änderung verwerfen und das hier notieren.

Ergebnis: ausprobiert (`game.bullets`, `game.ebullets`, `game.decals`, `game.projectiles` in einem
Durchgang verdichtet) und verworfen, weil nichts messbar besser wird. `frame-cost.js`, ohne
WebGL, je 4 Läufe zu 12 s, Median / p95 in ms:

| Spiel | vorher | nachher |
| --- | --- | --- |
| IRONCLAD | 8,7/29,7 · 5,5/10,3 · 7,9/14,9 · 9,0/18,6 | 7,4/19,2 · 6,4/11,4 · 8,7/18,0 · 7,3/19,2 |
| XFIRE | 4,2/8,6 · 4,5/9,2 · 4,5/9,1 · 4,4/9,4 | 4,2/7,8 · 5,6/13,0 · 4,6/9,4 · 4,7/9,6 |

In 20 s Spiel: höchstens 110 Spuren am Boden (XFIRE, 0,1 fallen je Schritt weg), 28 eigene
Geschosse (IRONCLAD), 11 Projektile (XFIRE). Das Entfernen allein kostet so 0,6 us je Schritt,
selbst bei 500 Einträgen und 25 Abgängen nur 7 us. `parts` und `treads` in IRONCLAD werden
schon in einem Durchgang verdichtet. Die Partikel in `render.js` (XFIRE, rund 130, 4 je Schritt)
standen nicht im Punkt.

## 11. Lint

- [x] ESLint-Regeln aus `tools/dustline-tests/eslint.config.js` auf die Skripte von XFIRE,
  WARHEAD, `shared/`, `battle-fx.js`, `underworks-fx.js` und die Inline-Skripte von
  `ironclad.html` und `underworks.html` anwenden (je Spiel in Ladereihenfolge verkettet, weil
  sich die Dateien einen Scope teilen). Ungenutzte Variablen, leere Blöcke und tote Funktionen
  entfernen. Kein Umformatieren.
- Fertig, wenn 0 Fehler und 0 Warnungen bleiben und alle Tests grün sind.

## 12. Bildgrößen

- [x] `assets/collection/xfire-logo.png` (432 KB) als WebP mit Transparenz (Python PIL ist da),
  `dustline.html` von `assets/collection/dustline.jpg` (312 KB) auf eine WebP-Fassung gleicher
  Größe umstellen. Alte Dateien liegen lassen und unter "Funde" aufführen, gelöscht wird erst
  nach Freigabe.

## Funde

| Fund | Stand |
| --- | --- |
| Nicht mehr verwendet: `assets/mainmenu-bg.png` (2,9 MB), `assets/collection/{bg,xfire,ironclad,underworks,warhead,neonregent}.jpg` (0,6 MB), `assets/archiv.png` und `archiv2.png` (je 2 Byte) | gelöscht |
| UNDERWORKS: Ebenen im Koop-Modus und "Co-op keys" brachen mit `TypeError` ab (`#coopScreen .pre` gibt es seit dem neuen Menü nicht mehr), Koop war damit nicht startbar | in Punkt 2 behoben (die eine Zeile entfernt), sonst wäre der Rauchtest nicht grün |
| Bildkontrolle, mit CSS behoben: UNDERWORKS-Titel bei 1920 und 2560 abgeschnitten; XFIRE-Fraktionszeile abgeschnitten, Menü quer auf dem Handy über dem Logo; Endbilder von XFIRE, IRONCLAD und UNDERWORKS quer auf dem Handy mit Knöpfen unterhalb des Rands; "Turn-based strategy" im Launcher bei 390 px gekürzt; Auswahlfelder, Reiter und Pause-/Vollbildknöpfe unter 40 px; Boss-Balken unter den Pause-Knöpfen | in Punkt 6 behoben |
| WARHEAD auf Berührung: nach einem Highscore lassen sich die Initialen nicht bestätigen (links/rechts ändert nur den Buchstaben, die Launch-Fläche wirkt nur im laufenden Spiel). Die Eingabe endet erst durch Neuladen. Nachgestellt mit Tipps bei 390 x 844 | behoben (Commit "WARHEAD and XFIRE on touch screens") |
| WARHEAD auf Berührung, quer (844 x 390): der runde Pause-Knopf liegt über den letzten Ziffern der Punkteanzeige | behoben (Commit "WARHEAD and XFIRE on touch screens") |
| XFIRE auf Berührung: Meldungen nennen Tasten ("Space: jump there") | behoben (Commit "WARHEAD and XFIRE on touch screens") |
| XFIRE, IRONCLAD und UNDERWORKS zeigen im Hochformat nur den Dreh-Hinweis, auch auf Tablets (820 x 1180) | so gebaut, nichts geändert |
| Bei 2560 x 1440 wachsen Menüs, Launcher und die HUDs von XFIRE und IRONCLAD nicht mit; nichts ist abgeschnitten, die Schrift wirkt aber klein | offen (Gestaltung) |
| DUSTLINE in Safari: die noch erlaubten Weichzeichner beim Vorbereiten fehlen dort (`dustline/03-map.js`): kein Leuchtrand an den Gebietsgrenzen (`buildOwnership`, läuft bei jedem Besitzerwechsel), harter Kartenschatten, unverweichlichtes Höhenfeld. | offen |
| WARHEAD: zwei Töne hießen `lock`; der Piepton des Geschützturms überschrieb den Jingle für "BALL LOCKED", der so nie zu hören war | in Punkt 11 behoben (Turm heißt jetzt `lockOn`); wer den Piepton beim Sperren lieber behält, streicht den Jingle |
| Nach Punkt 12 nicht mehr verwendet: `assets/collection/xfire-logo.png` (432 KB; ersetzt durch `xfire-logo.webp`, 40 KB) und `assets/collection/dustline.jpg` (312 KB; ersetzt durch `dustline-menu.webp`, 192 KB, gleiche Größe 1600 x 1000) | gelöscht |
| Seit den AVIF-Paketen (25.12.2026) nicht mehr verwendet: die 181 losen Blätter `assets/sprites/{survivors,evolved,series9,ironclad}/*.webp` (7,2 MB; im Spiel stecken nur die Bündel) | offen, löschen nach Freigabe |
| `music/background.mp3` (5,1 MB) wurde bei jedem Start von XFIRE geladen, aber nie abgespielt (im Kampf spielt `audio.js`) | wird nicht mehr geladen; Datei löschen nach Freigabe |
| WARHEAD: der Panzer im Konvoi auf der Anzeige sollte ein Bild sein, wurde aber nie geladen; es erscheinen schlichte Blöcke | Verhalten unverändert (Gestaltung) |
