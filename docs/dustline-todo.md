# DUSTLINE: offene Fleißarbeiten

Jeder Punkt ist ohne Rückfragen machbar und steht für sich. Reihenfolge einhalten,
pro Punkt ein Commit, hier abhaken. Spielregeln, Werte und Optik nicht ändern;
fällt ein Fehler auf, der nicht zum Punkt gehört, unter "Funde" notieren statt
ihn nebenbei zu beheben.

Grundlagen:

- Kein Build-Schritt. `dustline.html` lädt die Skripte in fester Reihenfolge in
  einen gemeinsamen Scope. Nach jeder Änderung an `dustline/*.js` das `?v=` in
  `dustline.html` erhöhen.
- Lint nur über die Verkettung in Ladereihenfolge: `00-core, 00-art, 01-audio,
  02-campaign, 03-map, 04-battle, 05-battle-view, 07-minigames, 06-main`.
  Einzeln gelintet meldet jede Datei falsche `no-undef`.
- Tests laufen ohne GPU langsam: höchstens drei Skripte gleichzeitig.

## 1. Testskripte vereinheitlichen

- [x] Dateien: `tools/dustline-tests/*.js` (ohne `eslint.config.js`).
  `hud-and-music.js` ist das Muster: es prüft selbst und schreibt `ok` / `FAIL`.
  Die übrigen Prüfskripte (`convoy-gantry`, `camera-speed`, `turn-interrupts`,
  `map-seeds`, `battle-timers`, `minigames-full`, `campaign-fuzz`,
  `campaign-long`) geben nur Rohwerte aus. Sollwerte als Prüfungen einbauen,
  bei Fehlern mit Exit-Code 1 enden, Browser immer schließen.
  `turn-interrupts`: der Sollwert steht im Kommentar neben jedem Fall; fehlt
  er, aus dem heutigen Ergebnis ableiten und das im Commit sagen.
- [x] Feste Wartezeiten (`waitForTimeout`), auf die eine Prüfung folgt, durch
  `waitForFunction` auf den Zustand ersetzen.
- [x] `run.mjs` ergänzen: startet alle Prüfskripte, drei gleichzeitig, und gibt
  eine Zeile je Skript aus.
- Fertig, wenn `node tools/dustline-tests/run.mjs` dreimal nacheinander grün ist.

## 2. Lint-Warnungen abbauen

- [x] Verkettung wie oben mit `tools/dustline-tests/eslint.config.js` prüfen und
  die ungenutzten `catch (e)`-Variablen sowie den leeren Block beseitigen
  (`catch { /* storage blocked */ }`).
- Fertig, wenn 0 Fehler und 0 Warnungen bleiben und Punkt 1 weiter grün ist.

## 3. Bildkontrolle in allen Größen und für beide Seiten

Bisher wurden 1440 x 900 und 1280 x 720 angesehen, immer als Survivors.

- [x] `screenshots.js` um einen Parameter für die Seite erweitern (Evolved im
  Menü anklicken).
- [x] Aufnehmen: 1280 x 720, 1366 x 768, 1920 x 1080, 2560 x 1440, je einmal pro
  Seite. Jedes Bild ansehen.
- [x] Prüfen: nichts abgeschnitten, kein Text über Text, Zahlen auf der
  Schriftlinie, Karte und Seitenleiste überlappen nicht, Hinweise verdecken
  keine Armee der eigenen Seite.
- [x] Reine CSS-Abstände direkt beheben, alles andere unter "Funde".

## 4. Statistik für die Balance

- [x] Je 10 Kampagnen für beide Seiten und beide Schwierigkeitsgrade mit dem
  Zufallsspieler aus `campaign-fuzz.js` laufen lassen (in Blöcken unter einer
  Minute).
- [ ] Tabelle in `docs/dustline-balance.md`: Siege, Niederlagen, Runden bis zum
  Ende (Median, kleinster, größter Wert), Regelverstöße.
- Nur messen, keine Werte ändern. Dazuschreiben, dass ein Zufallsspieler kein
  Maß für einen Menschen ist.

## 5. Bedienung per Tastatur

- [x] In Menü, Gefechtsdialog, Einsatzdialog, Pause und Endbild prüfen: Tab
  erreicht jede Schaltfläche in sinnvoller Folge, der Fokus ist sichtbar,
  Enter löst aus, der Dialog hinter einem Dialog ist nicht erreichbar.
- [x] Abweichungen unter "Funde" mit Screen und Element notieren.

## Funde

Alle am 21.12.2026 gefunden. „Behoben“ heißt: korrigiert und, wo angegeben, durch
eine Prüfung abgesichert.

| Fund | Stand |
| --- | --- |
| Enter beendete den Zug, auch mit Fokus auf einem Knopf | behoben (`keyboard`) |
| Hinter Pause und Dialogen waren Knöpfe per Tab erreichbar | behoben (`keyboard`) |
| Gewählte Schwierigkeit zeigte keinen Tastaturfokus | behoben (`keyboard`) |
| Evolved starteten mit 160 Öl pro Zug, Survivors mit 125 | behoben (`map-seeds`), siehe `dustline-balance.md` |
| Ölfass im Bunker steckte in einem Block, nicht einsammelbar | behoben (`minigame-shooting`) |
| Gefecht bei 1280 px: Tastenlegende als hohe Spalte über dem Feld | behoben |
| Bei 2560 px (ohne Betriebssystem-Skalierung) ist die Oberfläche klein | offen: Ziel ist Laptop |
