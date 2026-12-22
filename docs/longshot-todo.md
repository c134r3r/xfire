# LONGSHOT: offene Fleißarbeiten

Die Mechanik steht (Commit "LONGSHOT"). Jeder Punkt hier ist ohne Rückfragen machbar und
steht für sich. Reihenfolge einhalten, pro Punkt ein Commit, hier abhaken. Fällt ein Fehler
auf, der nicht zum Punkt gehört, unter "Funde" notieren statt ihn nebenbei zu beheben.

## Was feststeht und nicht geändert wird

Diese Entscheidungen tragen das Spiel. Wer sie anfasst, muss danach alles neu abstimmen.

| Entscheidung | Warum |
| --- | --- |
| Zwei Ansichten, zwei Werkzeuge: draußen alles sehen, aber nicht schießen; im Zielfernrohr schießen, aber nur eine Straße sehen | Das ist die Spannung des Spiels. Kein Schuss ohne Zielfernrohr, keine Minikarte |
| Das Zielfernrohr öffnet genau auf dem Punkt unter dem Zielpunkt (`Game.setScope`) | Sonst sucht man jedes Ziel zweimal: die Augen stehen 4 m auseinander |
| Echtes Geschoss mit Flugzeit, Fall und Wind; die Marken im Fadenkreuz kommen aus derselben Formel (`Bal.hold`) | Eine Marke, die nicht stimmt, macht Können wertlos. Marken nie von Hand zeichnen |
| Getroffen wird, was gezeichnet ist: Mutanten sind die `Lumps`, Mauern die `City.boxes` | Neue sichtbare Körper immer über `putLump` / `City.box`, nie nur im Shader |
| Der Entfernungsmesser zeigt nur die Entfernung, nicht den Haltepunkt für Wind und Vorhalt | Das ist die Fähigkeit, die man lernt |
| Mutanten stehen erst herum und ziehen nacheinander los; ein Einschlag in der Nähe weckt sie | Gibt dem ersten Schuss eine Wahl: Einzelgänger zuerst |
| Spucker verlassen ihr Dach nie und stehen immer voll sichtbar (`City.roofs`) | Sonst ist eine Welle nicht zu beenden (war ein Fehler, `longshot-balance` prüft es) |
| Die Stadt ist für alle gleich (fester Startwert 41207 in `02-city.js`) | Sichtlinien sind geprüft. Der Startwert bleibt |

## Grundlagen

- Kein Build-Schritt, muss von `file://` laufen, keine neuen Abhängigkeiten. Skripte teilen
  sich einen Scope, Ladereihenfolge in `longshot.html`. `04-game.js` und alles davor laufen
  ohne Bild und ohne DOM: das bleibt so.
- Ton und Bild hängen nur über `Game.on(name, ...)` / `Game.listeners` an den Regeln.
- Ohne GPU testen: `longshot.html?forge=1&flevel=2&fpx=0.3`; Bilder zum Ansehen mit `flevel=1&fpx=1.2`.
  `requestAnimationFrame` anhalten und von Hand ticken wie in `tools/collection-tests/longshot.js`,
  sonst läuft das Spiel in Zeitlupe.
- Nach jedem Punkt grün: `node tools/collection-tests/longshot.js` und
  `node tools/collection-tests/longshot-balance.js`. Sollwerte der Balance (Welle beim Ende, Median):
  schwach 4 bis 8, mittel 7 bis 10, gut 12 bis 15 (bei 5 Läufen gemessen: 6, 8, 13).
- Vor dem Commit `node tools/bump-version.mjs`. Texte im Spiel auf Englisch, Kommentare auf
  Englisch und knapp.

## 1. In die gemeinsamen Prüfungen aufnehmen

- [x] `tools/collection-tests/keyboard.js`: Menü, Pause und Endbild von LONGSHOT wie bei WARHEAD
  (Tab-Folge, sichtbarer Fokus, Enter genau einmal, dahinter `inert`).
- [x] `effects.js`: "Effects: off" übersteht das Neuladen und ergibt `View.level === 2`.
- [x] `screenshots.js`: Menü, Übersicht, Zielfernrohr, Pause, Endbild in allen Größen; jedes Bild
  ansehen. Prüfen: nichts abgeschnitten, kein Text über Text, Knöpfe auf Touch frei.
- [x] `frame-cost.js`: Eintrag für `longshot.html`, Welle 8 mit `Game.populate(8)`.
- Fertig, wenn `node tools/collection-tests/run.mjs` dreimal nacheinander grün ist.

## 2. Einführung in Welle 1

- [x] Vier Hinweise nacheinander, jeder verschwindet erst, wenn man es getan hat: umsehen, Zielfernrohr
  auf einen Mutanten, Atem anhalten, Entfernung ablesen und die Marke auflegen. Der erste Schuss,
  der wegen des Falls zu kurz geht, zeigt einmal "Too low: use mark N" (N aus `Game.range`).
- [x] Nur beim allerersten Spiel (`store`), im Pausemenü "Show hints again".
- Fertig, wenn ein Test die Folge mit echten Eingaben durchspielt und ein zweites Spiel keine Hinweise zeigt.

## 3. Explosive Fässer

- [ ] Rote Fässer aus `City.box` (mit eigener Kennung) an 20 bis 25 sichtbaren Straßenstellen, höchstens
  6 m neben der Mitte. Treffer ruft `Game.blast(p, 9)`, Fässer im Umkreis gehen 0,25 s später hoch.
- [ ] Zerstörte Fässer fehlen in Bild, Strahltest und Schatten; zur nächsten Welle stehen sie wieder.
- [ ] Punkte: je Mutant der normale Wert, ab drei auf einmal "Chain" mit +50 %.
- Fertig, wenn ein Test ein Fass zwischen drei Mutanten trifft und die Balance im Sollbereich bleibt.

## 4. Mutanten: Aussehen

- [ ] Je Art eine klare Silhouette aus zusätzlichen Lumps: Husk mit Knochenstacheln am Rücken und
  ungleichen Armen, Runner mit langen Unterarmen und fast auf allen vieren, Brute mit Helmrand über den
  Augen (Kopf bleibt treffbar), Spucker mit Schlauch vom Sack zum Mund. Höchstens 30 Lumps je Mutant.
- [ ] Gelenke wirken noch wie aufgereihte Kugeln: Übergänge an Schulter, Hüfte und Hals mit
  Zwischenstücken schließen.
- [ ] Zonen (`head`, `body`, `limb`, `plate`, `sac`) für jedes neue Stück richtig setzen.
- Fertig, wenn man die vier Arten bei 400 m und Zoom 10 im Bild unterscheiden kann.

## 5. Scharfschütze und Gewehr

- [ ] Figur: Hände, Kapuze, Rucksack und Stiefel ausarbeiten; geduckt kniet sie, statt nur
  gestaucht zu werden. Der Kammergriff folgt `Game.bolt`, die Hand geht mit; Nachladen mit sichtbarem Magazin.
- [ ] Gewehr: Schaft, Zweibein auf den Sandsäcken, Stoffband am Lauf. Höchstens 16 Kästen (Puffer `gun`).

## 6. Einschläge und Spuren

- [ ] Einschusslöcher und Blutflecken als flache Aufkleber (Ringpuffer mit 96 Stück, ein Draw-Call), auf
  der Fläche aus `City.cast().n`.
- [ ] Verwirbelte Luft hinter dem Geschoss im Zielfernrohr, sichtbar etwa 0,4 s: so sieht man, wohin
  ein Fehlschuss ging.
- [ ] Funken und Staub je nach Untergrund (Beton, Ziegel, Erde, Blech der Autos).

## 7. Stadt mit Merkpunkten

- [ ] Sechs unverwechselbare Bauten, damit man Orte wiederfindet: Kirchenruine mit halbem Turm,
  Wasserturm, eingestürzte Hochstraße, Tankstelle, Kran, Reklametafel. Nur aus `City.box`, auf
  freien Grundstücken (`open`), Straßen bleiben frei.
- [ ] `City.spots.length` bleibt über 500 (heute 549), `City.roofs.length` über 300 (heute 446).
- [ ] Hängende Kabel, Türrahmen, Betonstahl an Bruchkanten; zusammen höchstens 28000 Kästen (heute 19100).

## 8. Tageszeiten

- [ ] Alle vier Wellen wechselt die Stimmung: Abendrot (heute), Aschesturm (Sicht auf 400 m,
  stärkerer Wind), Nacht (Augen und Feuer leuchten, Mündungsblitz erhellt den Hügel). Farben aus
  `GLSL` in Uniforms ziehen, zwischen den Wellen 3 s überblenden.
- [ ] Im Aschesturm und nachts müssen alle Ziele durch Augen oder Bewegung zu finden sein: Bilder prüfen.

## 9. Musik und Ton

- [ ] Leise Fläche, die mit der Zahl der Kletterer dichter wird, Schalter "Music" im Pausemenü. Muster:
  `Music` in `warhead/02-audio.js`.
- [ ] Eigene Laute je Art (Weckruf, Tod), Schritte und Geröll der Kletterer von der richtigen Seite.
- [ ] Bei angehaltenem Atem wird alles außer dem Herzschlag dumpf (Tiefpass auf `Snd.out`).

## 10. Bedienung

- [ ] Pausemenü: "Invert aim up/down" und "Scope: toggle / hold".
- [ ] Gamepad: linker Trigger Zielfernrohr, rechter Trigger schießen, rechter Stick zielen (mit
  Totzone und Kurve), Schultertaste Atem, Kreis ducken, Quadrat nachladen, Steuerkreuz Zoom.
- [ ] Touch: Zwei-Finger-Zoom im Zielfernrohr.

## 11. Bestenliste

- [ ] Fünf beste Läufe (Punkte, Welle, weitester Treffer, Datum) in `store`, im Menü und im Endbild.
  Der bisherige Wert `best` wird übernommen.

## 12. Bilder für den Launcher

- [ ] Zum Schluss `assets/collection/longshot.webp` (1600 x 900) und `-s.webp` (480 x 270) neu aus dem Spiel
  aufnehmen: Menükamera, `flevel=0`, ohne Oberfläche.

## Erst nach Entscheidung (nicht einfach anfangen)

- Aufträge statt oder neben Endloswellen (Ziel schützen, einzelnes Ziel in der Menge, begrenzte Munition).
- Kugelkamera bei weiten Kopfschüssen: sieht gut aus, nimmt aber die Übersicht, während andere klettern.
- Verbesserungen zwischen den Wellen (Magazin, Atem, zweites Gewehr).
- Stellungswechsel auf dem Kamm: neue Sichtlinien, dann müssen `City.spots` und `City.roofs` je Stellung geprüft werden.

## Funde

| Fund | Stand |
| --- | --- |
| Auf einer echten Grafikkarte wurde noch nicht gemessen (hier nur Software-Renderer) | offen |
| `longshot.js`, 600-m-Marke, schlug unter Last in etwa jedem fünften Lauf fehl: der Testplatz war nur entlang der Sichtlinie frei, der Kugelbogen streifte je nach Mutantengröße eine Deckenkante. Test behoben (Spielverhalten ist richtig) | behoben |
| `warhead.js` "the table keeps running" schlug in einem von fünf Gesamtläufen fehl (290 statt über 300 Ticks, Software-Renderer unter Last) | offen |
