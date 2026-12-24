# BAXHAND: offene Fleißarbeiten

Das Spiel steht und ist von Anfang bis Ende spielbar. Jeder Punkt hier ist ohne Rückfragen machbar und
steht für sich. Reihenfolge einhalten, pro Punkt ein Commit, hier abhaken. Fällt ein Fehler auf, der
nicht zum Punkt gehört, unter "Funde" notieren statt ihn nebenbei zu beheben. Was Geschmack oder eine
Entscheidung braucht, steht ganz unten und wird nicht einfach angefangen.

## Was feststeht und nicht geändert wird

| Entscheidung | Warum |
| --- | --- |
| Ein Knopf: halten lädt, loslassen schlägt. Wer hält, läuft nur mit 38 % Tempo | Das ist die ganze Abwägung des Spiels: hart schlagen oder rechtzeitig dort sein. Kein zweiter Schlagknopf |
| Perfekt ist nur, wer in den letzten 0,1 s (`PERFECT`) loslässt; perfekt und voll geladen ist ein Turboball | Der stärkste Schlag verlangt beides: Mut und Gefühl |
| Wer nie loslässt, schlägt von selbst, aber nie perfekt | Anfänger treffen den Ball trotzdem |
| Schläge werden rückwärts gelöst (`Flight.aim`): Ziel und Tempo stehen fest, die Schwerkraft folgt | Der Spieler bestimmt wohin und wie hart, nicht ob die Physik es erlaubt |
| Es bleibt beim Einzel: vier wählbare Mutanten, zwei davon auf dem Platz, kein Doppel | Entschieden am 23.12.2026. Feld, Kamera, Gegner und Balance sind darauf gebaut |
| Jeder Ball ist ein Punkt, zwei Bälle sind zwei Punkte. Vier Punkte sind ein Spiel, kein Vorteil bei 40:40 | Doppelbälle brauchen so keine Sonderregel, Matches bleiben bei 3 bis 4 Minuten |
| Eine brennende Bombe wird durch keine Kiste etwas anderes | Sonst ist die Lunte kein Druck |
| Jeder Mutant hat zwei Specials im Wechsel (`specials` in `MUTANTS`): erst das eigene, dann einen Streich. Gertie Biomüll, Hank Frost, Spitney Eis, die Zwillinge ziehen einen davon | Abwechslung ohne zweiten Knopf. Der Gegner sieht an der Anzeige, was als Nächstes kommt |
| Frost dauert 1,1 s und lässt sich durch Hämmern auf die Schlagtaste verkürzen; Müll 5 s, jeder Schlag schüttelt 1 s ab; Eis 7 s mit 9 Ticks Verzögerung (`CHILL`, `MUCK`, `ICE`, `LAG` in `03-match.js`) | Jeder Streich lässt dem Opfer etwas zu tun. Die Zahlen sind auf die Balance eingestellt |
| Der Zaun tut weh und kostet Zeit, aber nie direkt den Punkt | Angriff am Netz soll riskant sein, nicht verboten |
| `03-match.js` und alles davor laufen ohne Bild, Ton und DOM; Bild und Ton hören auf `Game.on(...)` | Nur so lässt sich die Balance in Sekunden messen |
| Kein Zufall außerhalb von `Game.rng` in den Regeln | Gleicher Startwert, gleiches Match: Tests bleiben stabil |
| Bewegung entsteht aus Zielhaltungen in `q` und Federn (`SPRING`), Schritte aus `walk()`: Ein stehender Fuß bleibt in Weltkoordinaten stehen, der Schläger geht durch den Ball | Das macht die Figuren glaubwürdig. Nie Gelenke direkt drehen, nie Füße mitschieben |
| Klang: Aufnahmen aus `assets/comix/sound/` über berechnetem Bass, alles über `Snd.play/loop/react`. Nur CC0, Public Domain oder eigene Aufnahme | `pack-comix.py` packt ohne Herkunftszeile nichts. `react` sorgt dafür, dass das Publikum nur eine Sache zugleich tut |
| Aussehen: Farbflächen, Tusche, Rasterpunkte aus dem Shader. Keine Fototexturen | Sonst zerfällt der Stil der Edition (`docs/comix-edition.md`) |

## Grundlagen

- Kein Build-Schritt, muss von `file://` laufen, keine neuen Abhängigkeiten. Skripte teilen sich einen
  Scope, Ladereihenfolge in `baxhand.html`. Texte im Spiel und Kommentare Englisch und knapp.
- Ohne Grafikkarte testen: `baxhand.html?forge=1&flevel=2&fpx=0.3`, Bilder zum Ansehen mit `flevel=1&fpx=1.2`.
  Der Software-Renderer ist zu langsam zum Spielen: Schleife anhalten und Zeit von Hand schieben, so wie
  `hold()` und `T` in `tools/collection-tests/baxhand.js`. Alles Nötige liegt in `window.__baxhand`.
- Nach jedem Punkt grün: `node tools/collection-tests/baxhand.js`, bei Regeln auch
  `node tools/collection-tests/baxhand-balance.js` (oder einzeln mit `40 0`, `40 1`, `40 2`, `40 levels`).
  Sollwerte: jeder Mutant gewinnt je Stufe 35 bis 65 %, die nächste Stufe schlägt die vorige in 65 bis 97 %.
  Gemessen (40 Matches je Paarung): 38 bis 65 %; "mean" schlägt "rusty" zu 90 %, "nuclear" schlägt "mean" zu 96 %.
  **Beides liegt am Rand:** Spitney steht auf "nuclear" genau auf 65 %. Kippt die Prüfung nach einer Regeländerung, zuerst seinen
  `reach` (1,7) in Schritten von 0,05 senken, nicht den Sollwert ändern.
- Klang geändert: `python3 tools/sound-packer/pack-comix.py`, dann `baxhand.js` (prüft, dass jede Gruppe dekodiert und benutzt wird).
  Hören kann das kein Test. Was neu ist, im Commit nennen, damit ein Mensch es in `tools/sound-packer/hoeren-comix.html` anhört.
- Bild geändert: Bildschirmfotos in 1280x720, 844x390 und 390x844 ansehen, nicht nur aufnehmen.
- Vor dem Commit `node tools/bump-version.mjs`.

## 1. In die gemeinsamen Prüfungen aufnehmen

- [x] `tools/collection-tests/keyboard.js`: `comix.html` sowie Menü, Auswahl, Pause und Endbild von BAXHAND wie bei
  LONGSHOT (Tab-Folge, sichtbarer Fokus, Enter genau einmal, dahinter `inert`).
- [x] `effects.js`: "Effects: off" übersteht das Neuladen und ergibt `View.level === 2`.
- [x] `screenshots.js`: Startseite, Menü, Auswahl, VS-Bild, Aufschlag, Ballwechsel, die drei Streiche (Frost, Müll, Eis), Pause, Endbild. `baxhand` in `NEEDS_GL`.
- [x] `frame-cost.js`: Eintrag für `baxhand.html`, Ballwechsel mit Bombe und zwei Kisten.
- Fertig, wenn `node tools/collection-tests/run.mjs` zweimal nacheinander grün ist.

## 2. Mehr zu pöbeln

- [x] `HECKLES` in `01-data.js`: jede Gruppe auf mindestens 10 Zeilen, `idle` auf 25. Heute stehen dort 3 bis 4, auch bei den neuen
  `cold`, `dump` und `ice`. Neue Gruppen `perfect` und `matchpoint`, ausgelöst in `Comic.listen()`.
- [x] `TAUNTS`: je Mutant 6 Zeilen nach gewonnenem und 6 nach verlorenem Punkt (heute 2 bis 3), im Ton der Figur (`line` in `MUTANTS`).
- [x] Keine Zeile zweimal, bevor die Gruppe durch ist (`heckle` zieht heute mit `pick` jedes Mal neu).
- [x] Regeln: höchstens 46 Zeichen, Großbuchstaben, derb statt grausam, keine echten Namen.
- Fertig, wenn `baxhand.js` Länge, Dopplungen und die Reihenfolge ohne Wiederholung prüft.

## 3. Eigener Jubel, eigener Ärger

Jubel und Ärger bewegen sich flüssig, sind aber für alle vier dieselben (`mood === 'cheer'` und `'sulk'` in `Actor.feel`, `08-pose.js`).

- [x] Jubel: Gertie Bauchtanz mit Schild über dem Kopf; Hank küsst den Spiegel (Arm `ARM3`) und spielt Banjo; Lefty & Wright
  schlagen die Pfannen zusammen und streiten; Spitney hüpft im Kreis und spuckt einen Bogen (`View.spawn`).
- [x] Ärger: Gertie stampft, dass Staub fliegt; Hank wendet sich beleidigt ab; die Zwillinge zeigen aufeinander; Spitney lässt die Ohren hängen.
- [x] Nur Zielhaltungen in `q` setzen, die Federn machen den Übergang. Keine neuen Knochen. Schwung heißt: erst ausholen, dann hoch, Arme
  etwas vor den Beinen, wie es der heutige Jubel vormacht. Reine Sinuswackler sehen sofort wieder nach Puppe aus.
- Fertig, wenn je Mutant und Haltung eine Bildreihe aus acht Bildern über einen Durchgang angesehen ist, kein Arm im Körper steckt und die
  Prüfung "standing feet stay where they are" grün bleibt.

## 4. Neuer Ball: Riese

- [ ] `KINDS.giant = { name: 'Giant', weight: 2 }`. In `Game.change`: `Flight.aim` auf dieselbe Landestelle mit 13 m/s und 0,9 m
  über dem Draht, `hop` 1,6. Der Ball bleibt drei Schläge ein Riese (Zähler wie `sips` bei Moonshine).
- [ ] Wer ihn mit weniger als halber Ladung und nicht perfekt schlägt, taumelt zurück: dieselbe Regel wie `shaken` in `strike`.
  Hanks lange Arme schützen auch hier.
- [ ] Bild: `BALLS.giant` (Strandball in Rot und Weiß), Symbol über `icon('giant', 4, ...)` in `atlas()`, in `View.ballMat` 3,2-fache
  Größe. Schatten und Markierung wachsen mit (`View.floor`). Ton: in `Snd.handle('bounce')` dieselbe Gruppe mit `rate` 0,5 und ein tiefer `tone`. Staubring beim Aufkommen.
- Fertig, wenn ein Test Taumeln und Nichttaumeln prüft und die Balance im Sollbereich bleibt.

## 5. Neuer Ball: Kaktus

- [ ] `KINDS.cactus = { name: 'Cactus', weight: 2 }`. Er fliegt normal. Wer ihn nicht perfekt trifft, hat die Stacheln in der Hand:
  Der Schlag gelingt, danach Zustand `ouch` für 0,55 s über `Game.fall`. Perfekt getroffen bleibt er für den Gegner ein Kaktus,
  sonst wird er wieder normal.
- [ ] `ouch` hat heute nur einen Auslöser, den Draht. Dort hängt ein Wort in `Comic.listen()` daran: für den Kaktus ein eigenes ("PRICKLY!").
- [ ] Bild `BALLS.cactus` (grün, 14 Stacheln, rosa Blüte), Symbol `icon('cactus', 5, ...)`.
- Fertig wie bei Punkt 4.

## 6. Spuren im Sand

- [ ] Fußspuren (jeder Auftritt meldet sich in `walk()` bei `down()`, dort hängt schon der Schrittklang), Rutschstreifen (`slip`, `dive`) und Ballabdrücke. Eine Zeichenfläche 512 x 1024 für das Feld samt Auslauf, einmal als Textur
  im Bodenshader gelesen (`floor()` in `09-gl.js`), höchstens zehnmal je Sekunde neu hochgeladen und nur bei Änderung.
- [ ] Nach jedem Spiel zieht der Hausmeister ab: Spuren blenden aus wie heute die Krater.
- [ ] Nicht über `uMark` lösen: Die Liste im Shader ist auf wenige Einträge begrenzt.
- Fertig, wenn Linien, Schatten und Zielmarke auch nach einem ganzen Match klar lesbar sind (Bild ansehen).

## 7. Das Publikum wirft

- [ ] Zwischen den Punkten (`Game.phase === 'point'`) fliegen nach `net`, `out` und `miss` ein bis drei Dinge auf den Platz: Dose, Rübe,
  Stiefel. Klang mit `can`, `splat` und `fall`. Nur Bild und Ton, keine Regel, kein Zufall aus `Game.rng`. Zum nächsten Aufschlag sind sie weg.
- [ ] Trifft etwas den Verlierer, zuckt er kurz und eine Beule erscheint. Bodenwelle und Bombe lassen Hüte in den Rängen hochfliegen.
- Fertig, wenn `baxhand-balance.js` vor und nach der Änderung Zeile für Zeile dasselbe ausgibt.

## 8. Leben am Rand

- [ ] Ein Geier auf dem Pfosten, der bei jeder Bombe wegfliegt und wiederkommt. Ein Steppenläufer, der hinter dem Feld durchrollt.
- [ ] Der Schiedsrichter (`umpire()`): Kopf folgt dem Ball, bei Doppelball werden es zwei Köpfe, nach einer Bombe ist er rußig.
- [ ] Alles in vorhandene Zeichenaufrufe (`props` in `View.render`), höchstens 6000 Dreiecke zusätzlich.

## 9. Musik und Stimmen

Musik ist eine Surfband mit einem Stück (`TUNE` in `05-audio.js`), gerechnet beim Spielen.

- [ ] Zwei weitere Stücke im selben Format (16 Takte), Wechsel nach jedem Spiel. Eine kurze Fanfare für Spiel und Match.
- [ ] Bei Matchball spielt nur noch das Schlagzeug, nach dem Punkt setzt die Band wieder ein.
- [ ] Noten in `TUNE.lead` sind Ziffern zur Basis 36 (`a` = 10 Halbtöne über c, `g` = 16). Nur `0-9a-z` und `.` verwenden, `baxhand.js` prüft jede.
- [ ] Neue Prüfung `tools/collection-tests/baxhand-levels.js`: jedes Ereignis aus `Snd.handle` einzeln abspielen und hinter `Snd.out` messen
  (`ScriptProcessor`, lauteste 50 ms). Bombe und Bodenwelle sind mit Abstand am lautesten, harte Schläge etwa 6 bis 8 dB darunter, weiche Schläge und
  Aufsprünge 11 bis 15 dB. Keine ungültigen Werte (NaN) im Signal, sonst schweigt danach alles.

## 10. Mehr Takes, wo es heute nur einen gibt

Diese Gruppen haben eine einzige Aufnahme und nutzen sich am schnellsten ab: `effort` (Zwillinge, bei jedem harten Schlag), `smash`, `fire`,
`boom`, `shatter`, `spit`, `freeze`, `teeth`.

- [ ] Je Gruppe zwei weitere Takes von Freesound, Filter CC0, Lizenz auf der Seite **jedes einzelnen** Sounds nachlesen. Steht dort etwas anderes: weglassen.
- [ ] Als FLAC (44,1 kHz, mono; `boom` stereo) nach `assets/comix/sound/raw/<gruppe>_<nr>.flac`, Anfang bis auf 5 ms an den Einsatz schneiden, Zeile in `QUELLEN.md`, packen.
- [ ] Das Bundle bleibt unter 2,2 MB (heute 1,7).
- Fertig, wenn `baxhand.js` grün ist und der Commit alle neuen Takes zum Anhören aufzählt.

## 11. Bedienung

- [ ] Gamepad: kurzes Rütteln bei Turboball, Bombe und Draht (`vibrationActuator`, wo es ihn gibt), Schalter im Pausemenü.
- [ ] Touch: "Pads: right / left hand" im Pausemenü, spiegelt Stick und Knöpfe. Kurzes `navigator.vibrate` wie beim Gamepad.
- [ ] Zwei Spieler: vor dem ersten Aufschlag zeigt jede Hälfte ihre eigenen Tasten, bis beide einmal gedrückt haben.
- [ ] Hinweise für die, die es brauchen: nach drei zu frühen Schlägen in Folge einmal "Too early: wait for the ring" (`h.early` im Ereignis `hit`).

## 12. Vitrine

- [ ] Neue Seite aus dem Menü ("Trophies"): Radkappen je Mutant, schnellster Schlag, längster Ballwechsel, meiste Bomben in einem Match.
  Werte aus `Game.stats` beim Ereignis `match` in `store` sichern, nur aus echten Spielen (`!Game.demo`, kein Match gegen sich selbst).
- [ ] Neuer Bestwert: Stempel "NEW RECORD!" im Endbild.

## 13. Zwei weitere Stimmungen

- [ ] Abend (tiefe Sonne, lila Schatten) und Flutlicht (dunkler Himmel, vier Scheinwerfer aus Autowracks) neben dem heutigen Mittag.
  Farben und Sonnenrichtung aus dem Shader in Uniforms ziehen (`light(cam)` in `09-gl.js`). Rein optisch.
- [ ] Pokal: Runde 1 Mittag, Runde 2 Abend, Finale Flutlicht. Im schnellen Match zufällig.
- [ ] Ball und Zielmarke müssen sich in jeder Stimmung gleich gut abheben: Bilder nebeneinander ansehen.

## 14. Publikum billiger zeichnen

Die 170 Zuschauer sind mit 244 000 von rund 330 000 Dreiecken der größte Posten.

- [ ] Zweites, gröberes Netz je Körper aus `folk()` (gröberes `cell`, höchstens 450 Dreiecke) für alles, was im Bild unter 60 Pixel hoch ist.
  In Schatten- und Spielkamera immer das grobe, bei Nahaufnahmen das feine.
- Fertig, wenn das Spielbild im direkten Vergleich nicht zu unterscheiden ist und unter 170 000 Dreiecke braucht.

## 15. Titelbilder

- [ ] Nach den Punkten 3 bis 14 `assets/comix/baxhand.webp` (1600 x 900) und `baxhand-crowd.webp` (960 x 540) neu aus dem Spiel aufnehmen, ohne Oberfläche.

## Nicht für diese Liste: erst entscheiden

| Frage | Woran sie hängt |
| --- | --- |
| Klang nach Gehör | Alle Aufnahmen sind nach Bewertung, Beschreibung, Wellenform und Spektrum gewählt, keine wurde gehört. Erst muss jemand `hoeren-comix.html` durchgehen und Takes streichen, dann lohnt Punkt 10 |
| Fester oder gewürfelter Streich bei den Zwillingen | Heute würfeln sie. Das passt zur Figur, der Gegner kann sich aber nicht darauf einstellen |
| Gleicher Mutant auf beiden Seiten | Heute gesperrt, weil beide dann gleich aussehen. Braucht zweite Farben |
| Weitere Mutanten | Körper, Schläger und Spezialschlag wollen entworfen sein; danach ist der Einbau Fleißarbeit |
| Online oder an zwei Geräten | Die Regeln sind bei gleichem Startwert wiederholbar, das wäre die Grundlage. Trotzdem ein eigenes Projekt |
| Zweites Spiel der Edition | Erst wenn BAXHAND mit Menschen gespielt wurde |

## Funde

| Fund | Stand |
| --- | --- |
| Noch nie auf einer echten Grafikkarte oder mit Menschen gespielt und nie gehört. Das Zeitfenster von 0,1 s, 38 % Lauftempo beim Laden, die Eisverzögerung und die Stufe "rusty" sind nur gerechnet | offen, vor den Punkten 4 und 5 klären |
| Einzelne Paarungen sind schief: Auf "nuclear" gewinnt Spitney 70 % gegen Gertie und gegen die Zwillinge, auf "rusty" Hank 78 % gegen Spitney. Alle Mutanten insgesamt liegen im Soll | offen, erst mit Menschen prüfen |
| Der Überkopfschlag aus dem Lauf ist nur in Aufschlägen geprüft: In 40 Testmatches kam kein Ball über 2,2 m zurück | offen, mit einem Menschen Lobs spielen |
| "Rusty" macht 79 % der Punkte durch Verfehlen, Asse und Netzbälle sind selten (je 2 bis 5 %) | beobachten |
| Auf 844x390 (Touch) sind die Knöpfe im Pausemenü 38 px hoch, `screenshots.js` verlangt 40 (`#pauseScreen .btn { min-height: 38px }` in `baxhand.html`) | behoben |
| Ein Resize, bevor die Schriften da sind (Handy drehen beim Laden), warf einen Seitenfehler in `Comic.size()`; `baxhand.js` fiel dadurch mal durch | behoben (Punkt 1 verlangt grüne Läufe) |
| Nach jeder Pause waren die Körper beider Spieler weg (nur Füße): `picture(0)` teilte in `08-pose.js` durch null | behoben |
| Am Handy lag der Hinweis über dem Gegner und blieb stehen, bis man es richtig gemacht hatte | behoben: höchstens 7 s je Match, unter bzw. neben dem Feld |
