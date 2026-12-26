# BAXDrive: offene Fleißarbeiten

Das Spiel steht und ist von der Fahrstunde bis zum Endbild spielbar. Jeder Punkt hier ist ohne Rückfragen machbar und
steht für sich. Reihenfolge einhalten, pro Punkt ein Commit, hier abhaken. Fällt ein Fehler auf, der nicht zum
Punkt gehört, unter "Funde" notieren statt ihn nebenbei zu beheben. Was eine Entscheidung braucht, steht ganz unten.

## Was feststeht und nicht geändert wird

| Entscheidung | Warum |
| --- | --- |
| Das Spiel heißt BAXDrive, der Schub aus dem Auspuff heißt "baxfire" | Name vom 26.12.2026. Der Schub ist das Wortspiel mit "backfire" und kein alter Titel |
| Immer vier Wagen, die vier Mutanten aus BAXHAND | Vorgabe. Wer nicht gewählt wird, fährt als Gegner |
| Gas ist immer an, ein Knopf trägt das Spiel: tippen hüpft, halten und lenken driftet, auf Grün loslassen schiebt an | Regel der Edition. Kein eigener Gas- oder Driftknopf |
| Zeiten des Knopfs in `FIRE`: Schub ab 0,42 s, Grün 0,86 bis 1,2 s, Knall ab 1,6 s | Zu früh und zu spät sollen sich verschieden anfühlen und sichtbar sein |
| Wer die Bombe hat, gibt sie durch Berühren weiter (`TATER`, `Race.hand`): Stoßstange an Stoßstange zählt, der Träger ist 22 % schneller, zurück geht sie erst nach 1,6 s | Vorgabe vom 26.12.2026. Vorher wurde ein gezielt fahrender Spieler nur 28 % der Bomben los, jetzt 65 % |
| Geräuschwörter bleiben klein und kurz (`Comic.word`: ein Drittel kleiner, ab 0,5 s wieder weg). Groß (`big`) sind nur Countdown, Runde und Platz | Vorgabe vom 26.12.2026: sie verdeckten die Straße |
| Halten ohne Lenken tut nichts, sagt aber "Steer!" | Genau hier blieb die Steuerung vorher unklar |
| Gegenlenken wechselt im Drift die Seite, der Druck bleibt (`SLIDE.flip`) | Sonst fliegt jeder Drift in der S-Kurve in den Sand |
| Stufe "rusty" hält den Wagen auf der Straße (`Race.guide` und `hem` in `drive`) | Driften muss sich ab dem ersten Rennen lohnen, nicht erst nach Übung |
| Die Fahrstunde hakt nur ab, was wirklich getan wurde | Eine Anleitung, die von selbst weiterläuft, liest niemand |
| `03-race.js` und alles davor laufen ohne Bild, Ton und DOM. Kein Zufall außerhalb von `Race.rng` | Nur so lässt sich die Balance in Sekunden messen, und Tests bleiben stabil |
| Figuren und Gesichter kommen aus `baxhand/06-mesh.js` und `07-models.js` | Ein Mutant, ein Aussehen. Wer dort etwas ändert, prüft beide Spiele |
| Vier Strecken in `TRACKS`: Dünen, Kohlestollen, Neonstadt, trockenes Meer. Auswahl nach dem Mutanten, Bestzeit je Strecke | Vorgabe vom 26.12.2026. Die Bestzeit der Dünen behält ihren alten Schlüssel `best` |
| Low Tide: hinein in den Riesenlooping, danach die große Kurve, dann quer durch den Ring zurück | Vorgabe vom 26.12.2026 |
| Der Looping ist für die Regeln ein gerades Stück 1000 m über der Welt (`Road.UP`), erst `Road.world` und `Road.turn` wickeln ihn auf | So gelten Lenken, Driften, Rempeln und Gegner dort ohne Sonderfall. Wer einen Ort zeichnet, schickt ihn durch `Road.world` |
| Kein Bauteil aus Bildern oder Aufnahmen: Formen, Muster und Klang werden berechnet | Die Seite bleibt klein und läuft von `file://` |

## Grundlagen

- Kein Build-Schritt, keine neuen Abhängigkeiten. Skripte teilen sich einen Scope, Ladereihenfolge in `baxdrive.html`.
  Texte im Spiel und Kommentare Englisch und knapp.
- Ohne Grafikkarte testen: `baxdrive.html?forge=1&flevel=2&fpx=0.3`. Schleife anhalten und Zeit von Hand schieben, so wie
  `hold()` und `T` in `tools/collection-tests/baxdrive.js`. Alles Nötige liegt in `window.__baxdrive`.
- Nach jedem Punkt grün: `node tools/collection-tests/baxdrive.js`, bei Regeln auch `node tools/collection-tests/baxdrive-balance.js`.
- Bild geändert: Bildschirmfotos in 1280x720, 844x390 und 390x844 ansehen (`node tools/collection-tests/screenshots.js baxdrive`).
- Vor dem Commit `node tools/bump-version.mjs`.

Gemessen am 26.12.2026 (24 Rennen je Stufe, erdachte Spieler je 60, Ungenauigkeit beim Driften rund 1 s). Zeiten für rusty, mean, nuclear; Vorteil des Driftens gegen nur Lenken
auf rusty und mean:

| Strecke | Rennen in s | Abstand Erster zu Letztem in s | Driften spart in s |
| --- | --- | --- | --- |
| The Dunes | 89, 82, 77 | 5,5 bis 8,3 | 3,4 und 0,4 |
| Coal Hole | 96, 88, 82 | 6,7 bis 7,7 | 4,2 und 3,6 |
| Neon Nowhere | 82, 75, 72 | 6,6 bis 8,1 | 3,2 und 1,8 |
| Low Tide | 116, 104, 100 | 7,4 bis 10,2 | 6,5 und 4,6 |

Niemand gewinnt mehr als 13 von 24.

Eine neue Strecke: Eintrag in `TRACKS` (die Startgerade bei x = 0 bleibt), eine Funktion gleichen Namens in `Props`, Look in `T.look`, Boden als
`uWorld` in `08-gl.js`, Lied in `Music.TUNES`, Bild `assets/comix/track-<id>.webp` (640 x 360, aus dem Spiel). Engster Radius 25 m.

## 1. Auf echten Geräten nachsehen

- [ ] Bildrate und Wärme auf einem Mittelklasse-Handy (`?perf=1`). Bisher lief alles nur auf einem Rechner ohne Grafikkarte.
- [ ] Lautstärke von Motoren, Effekten und Musik zueinander. Gemessen, aber von niemandem gehört.
- [ ] Liegt der große Knopf auch bei kleinen Händen und im Querformat unter dem Daumen?

## 2. Mehr zu sagen

- [ ] `SHOUTS` in `01-data.js`: je Mutant und Anlass 4 auf 8 Zeilen, `stands` von 8 auf 20. Höchstens 46 Zeichen, Großbuchstaben,
  derb statt grausam, keine echten Namen. Länge und Dopplungen prüfen wie bei BAXHAND.

## 3. Eigener Klang

- [ ] Aufnahmen für Knall, Kiste, Hüpfer und Publikum über den berechneten Klang legen, gepackt wie bei BAXHAND
  (`tools/sound-packer/pack-comix.py`, nur CC0, Public Domain oder selbst aufgenommen).

## 4. Weitere Strecken

- [x] Liste `TRACKS`, Auswahl nach dem Mutanten, drei neue Strecken: Kohlestollen, Neonstadt, trockenes Meer mit Looping.
- [ ] Auf echten Geräten: wird jemandem im Looping schlecht? Wer im System weniger Bewegung einstellt, sieht ihn schon heute von außen.

## Funde

- In den Dünen lohnt Driften auf "mean" kaum (0,4 s je Rennen, war schon vor der Bombenregel so). Auf den anderen Strecken 1,8 bis 4,6 s.

## Braucht eine Entscheidung

- Zu zweit an einem Gerät (geteiltes Bild) oder jeder an seinem? Das zweite braucht einen Server, den die Collection bisher nicht hat.
- Eine zweite Kamera von schräg oben wie in den alten Rennspielen dieser Art, umschaltbar im Pausemenü?
- Ein Pokal über alle vier Strecken wie in BAXHAND?
