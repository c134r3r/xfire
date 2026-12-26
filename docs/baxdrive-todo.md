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
| Halten ohne Lenken tut nichts, sagt aber "Steer!" | Genau hier blieb die Steuerung vorher unklar |
| Gegenlenken wechselt im Drift die Seite, der Druck bleibt (`SLIDE.flip`) | Sonst fliegt jeder Drift in der S-Kurve in den Sand |
| Stufe "rusty" hält den Wagen auf der Straße (`Race.guide` und `hem` in `drive`) | Driften muss sich ab dem ersten Rennen lohnen, nicht erst nach Übung |
| Die Fahrstunde hakt nur ab, was wirklich getan wurde | Eine Anleitung, die von selbst weiterläuft, liest niemand |
| `03-race.js` und alles davor laufen ohne Bild, Ton und DOM. Kein Zufall außerhalb von `Race.rng` | Nur so lässt sich die Balance in Sekunden messen, und Tests bleiben stabil |
| Figuren und Gesichter kommen aus `baxhand/06-mesh.js` und `07-models.js` | Ein Mutant, ein Aussehen. Wer dort etwas ändert, prüft beide Spiele |
| Kein Bauteil aus Bildern oder Aufnahmen: Formen, Muster und Klang werden berechnet | Die Seite bleibt klein und läuft von `file://` |

## Grundlagen

- Kein Build-Schritt, keine neuen Abhängigkeiten. Skripte teilen sich einen Scope, Ladereihenfolge in `baxdrive.html`.
  Texte im Spiel und Kommentare Englisch und knapp.
- Ohne Grafikkarte testen: `baxdrive.html?forge=1&flevel=2&fpx=0.3`. Schleife anhalten und Zeit von Hand schieben, so wie
  `hold()` und `T` in `tools/collection-tests/baxdrive.js`. Alles Nötige liegt in `window.__baxdrive`.
- Nach jedem Punkt grün: `node tools/collection-tests/baxdrive.js`, bei Regeln auch `node tools/collection-tests/baxdrive-balance.js`.
- Bild geändert: Bildschirmfotos in 1280x720, 844x390 und 390x844 ansehen (`node tools/collection-tests/screenshots.js baxdrive`).
- Vor dem Commit `node tools/bump-version.mjs`.

Gemessen am 26.12.2026 (24 Rennen je Stufe, erdachte Spieler je 12): Rennen dauern 89, 82 und 77 s, zwischen Erstem und Letztem
liegen 5,5 bis 8,3 s, niemand gewinnt mehr als 10 von 24. Auf "rusty" ist Driften 6 s schneller als nur Lenken, auf "mean" 1 s.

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

## 4. Zweite Strecke

- [ ] `02-track.js` kennt heute eine `ROUTE`. Daraus eine Liste machen, Auswahl in `pickScreen`. Neue Strecke durch den Canyon, engster
  Radius nicht unter 25 m, Kisten, Sprünge und Schubfelder als Teil der Strecke. Balance je Strecke messen.

## Funde

Noch keine.

## Braucht eine Entscheidung

- Zu zweit an einem Gerät (geteiltes Bild) oder jeder an seinem? Das zweite braucht einen Server, den die Collection bisher nicht hat.
- Eine zweite Kamera von schräg oben wie in den alten Rennspielen dieser Art, umschaltbar im Pausemenü?
- Ein Pokal über mehrere Strecken wie in BAXHAND, sobald es mehr als eine gibt?
