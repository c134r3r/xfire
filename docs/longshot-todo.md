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
| Getroffen wird, was gezeichnet ist: Mutanten sind die Körper aus `BODY`, Fahrzeuge und Dinge die Kästen und Zylinder aus `RIGS` (`02b-bodies.js`), Mauern die `City.boxes` | Bild (`06a-mesh.js`) und Treffer lesen dieselbe Liste. Neue Körper nur dort eintragen, nie nur im Shader |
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
  schwach 4 bis 8, mittel 7 bis 10, gut 10 bis 13 (bei 9 Läufen gemessen: 5, 7, 11). Mit `rifle`, `bare`
  und `max` spielt sie nur mit dem Gewehr, ohne Kisten oder mit allen Verbesserungen: der Unterschied
  soll bei höchstens zwei Wellen bleiben (gemessen: höchstens eine).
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

## 3. Explosive Fässer in der Stadt

Die Fässer aus den Kisten gibt es (`04b-gear.js`: Explosion, Kette, Beschuss). Offen sind feste in der Stadt.

- [x] Rote Fässer aus `City.box` (mit eigener Kennung) an 20 bis 25 sichtbaren Straßenstellen, höchstens
  6 m neben der Mitte. Treffer ruft `Game.explode(p, BARREL)`; alle Fässer im Umkreis, auch gerollte, gehen 0,25 s später hoch.
- [x] Zerstörte Fässer fehlen in Bild, Strahltest und Schatten; zur nächsten Welle stehen sie wieder.
- [x] Punkte: je Mutant der normale Wert, ab drei auf einmal "Chain" mit +50 %.
- Fertig, wenn ein Test ein Fass zwischen drei Mutanten trifft und die Balance im Sollbereich bleibt.

## 4. Mutanten: Aussehen

- [x] Je Art eine klare Silhouette, geschlossene Haut statt aufgereihter Kugeln, Zonen für jedes Stück:
  Husk mit Stacheln und ungleichen Armen, Runner auf allen vieren, Brute mit Helmrand, Spucker mit Schlauch.
- [ ] Bewegung von Hand prüfen, wenn das Spiel auf einer echten Grafikkarte läuft.

## 5. Scharfschütze und Gewehr

- [x] Figur mit Kapuze, Rucksack, Händen und Stiefeln; Gewehr, Raketenwerfer und MG als eigene Modelle.
- [x] Geduckt kniet sie, das Gewehr mit Zweibein auf den Sandsäcken. Der Kammergriff folgt `Game.bolt`, die
  Hand geht mit; beim Nachladen fällt das leere Magazin, die Hand holt ein volles vom Gürtel.

## 6. Einschläge und Spuren

- [x] Einschusslöcher und Blutflecken als flache Aufkleber (Ringpuffer mit 160 Stück, ein Draw-Call), auf
  der Fläche aus `City.cast().n`.
- [x] Verwirbelte Luft hinter dem Geschoss im Zielfernrohr, sichtbar etwa 0,4 s: so sieht man, wohin
  ein Fehlschuss ging.
- [x] Funken und Staub je nach Untergrund (Beton, Ziegel, Erde, Blech der Autos).

- [x] Blut: Wunden sitzen am Körper (Ruhelage des getroffenen Knochens, höchstens drei je Figur, Texel 45 bis 47 der
  Knochentextur), Spritzer in Schussrichtung, Tropfspur, Lache unter Toten. Alles in `View.bleed` und `View.gore`.
- [x] Material im Shader `fig`: Haut, Stoff, Metall mit blanken Kanten; Relief aus `dFdx`/`dFdy` statt weiterer Texturzugriffe.
- [x] Ausgleich für die Kosten: im Zielfernrohr wird nur das Quadrat um die Linse gezeichnet (Scissor), die eigene Waffe vor der Stadt.

## 7. Stadt mit Merkpunkten

- [x] Sechs unverwechselbare Bauten, damit man Orte wiederfindet: Kirchenruine mit halbem Turm,
  Wasserturm, eingestürzte Hochstraße, Tankstelle, Kran, Reklametafel. Nur aus `City.box`, auf
  freien Grundstücken (`open`), Straßen bleiben frei.
- [x] `City.spots.length` bleibt über 500 (heute 549), `City.roofs.length` über 300 (heute 446).
- [x] Hängende Kabel, Türrahmen, Betonstahl an Bruchkanten; zusammen höchstens 28000 Kästen (heute 19100).

## 8. Tageszeiten

- [x] Alle vier Wellen wechselt die Stimmung: Abendrot (heute), Aschesturm (Sicht auf 400 m,
  stärkerer Wind), Nacht (Augen und Feuer leuchten, Mündungsblitz erhellt den Hügel). Farben aus
  `GLSL` in Uniforms ziehen, zwischen den Wellen 3 s überblenden.
- [x] Im Aschesturm und nachts müssen alle Ziele durch Augen oder Bewegung zu finden sein: Bilder prüfen.

## 9. Musik und Ton

- [x] Leise Fläche, die mit der Zahl der Kletterer dichter wird, Schalter "Music" im Pausemenü. Muster:
  `Music` in `warhead/02-audio.js`.
- [x] Statt der Fläche drei Chiptune-Stücke (`05b-music.js`), je Welle eines oder fest gewählt ("Song").
- [x] Eigene Laute je Art (Weckruf, Tod), Schritte und Geröll der Kletterer von der richtigen Seite.
- [x] Bei angehaltenem Atem wird alles außer dem Herzschlag dumpf (Tiefpass auf `Snd.out`).

## 10. Bedienung

- [ ] Pausemenü: "Invert aim up/down" und "Scope: toggle / hold".
- [ ] Gamepad: linker Trigger Zielfernrohr, rechter Trigger schießen, rechter Stick zielen (mit
  Totzone und Kurve), Schultertaste Atem, Kreis ducken, Quadrat nachladen, Steuerkreuz Zoom.
- [ ] Touch: Zwei-Finger-Zoom im Zielfernrohr.

## 11. Bestenliste

- [ ] Fünf beste Läufe (Punkte, Welle, weitester Treffer, Datum) in `store`, im Menü und im Endbild.
  Der bisherige Wert `best` wird übernommen.

## 12. Bilder für den Launcher

- [x] `assets/collection/longshot.webp` (1600 x 900) und `-s.webp` (480 x 270) neu aus dem Spiel
  aufgenommen: nahe der Menükamera, `flevel=0`, ohne Oberfläche. Nach größeren Änderungen am Bild wiederholen.

## Erst nach Entscheidung (nicht einfach anfangen)

- Aufträge statt oder neben Endloswellen (Ziel schützen, einzelnes Ziel in der Menge, begrenzte Munition).
- Kugelkamera bei weiten Kopfschüssen: sieht gut aus, nimmt aber die Übersicht, während andere klettern.
- Stellungswechsel auf dem Kamm: neue Sichtlinien, dann müssen `City.spots` und `City.roofs` je Stellung geprüft werden.

## Funde

| Fund | Stand |
| --- | --- |
| Auf einer echten Grafikkarte wurde noch nicht gemessen (hier nur Software-Renderer) | offen |
| `longshot.js`, 600-m-Marke, schlug unter Last in etwa jedem fünften Lauf fehl: der Testplatz war nur entlang der Sichtlinie frei, der Kugelbogen streifte je nach Mutantengröße eine Deckenkante. Test behoben (Spielverhalten ist richtig) | behoben |
| `warhead.js` "the table keeps running" schlug in einem von fünf Gesamtläufen fehl (290 statt über 300 Ticks, Software-Renderer unter Last) | offen |
| Jedes gesprengte rote Fass und jeder Wellenbeginn legte die Schattentextur der ganzen Stadt neu an (möglicher Ruckler im Gefecht). Jetzt wird in dieselbe Textur gezeichnet, und nur wenn wirklich ein Fass fehlte | behoben |
| Hochformat am Telefon: Munition und Waffen lagen über der Gesundheit | behoben |
