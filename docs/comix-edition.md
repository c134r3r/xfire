# XFIRE Collection: COMIX Edition

Ableger der Collection: dieselbe Wüste, dieselben Mutanten, aber bunt, laut und albern.
Startseite `comix.html`, erreichbar über "Comix Edition" oben rechts im Launcher. Spiele: BAXHAND (Tennis) und BAXDrive (Rennen).

## Was ein Spiel zur Edition macht

| Regel | Warum |
| --- | --- |
| Gleiche Welt: Wüste, Schrott, Strahlung, Mutanten. Keine neue Vorgeschichte | Sonst ist es kein Ableger, sondern eine zweite Marke |
| Aussehen wie ein gedrucktes Heft: Tuschelinien, harte Schatten, Rasterpunkte, sechs satte Farben (`shared/comix.css`) | Auf den ersten Blick von den acht Hauptspielen zu unterscheiden |
| In einer Minute verstanden, ein Knopf trägt das Spiel | Arcade: der Witz entsteht beim Spielen, nicht beim Lesen |
| Slapstick mit Folgen: wer fliegt, rutscht oder im Draht hängt, verliert Zeit oder Punkt | Ein Gag ohne Folge ist nach dem dritten Mal nur noch Wartezeit |
| Niemand stirbt, kein Blut. Ruß, Beulen, Sterne | Grenze zu den Hauptspielen |
| Derb, aber nie grausam; keine echten Personen, Marken oder Gruppen als Pointe | Das Publikum pöbelt gegen das Spiel, nicht gegen Menschen |

## Technik

- `shared/comix.css` statt `shared/ui.css`, Klasse `cx` am Behälter. Schriften: Bangers (laut), Comic Neue (Sprechblasen), beide lokal.
- Titelbilder in `assets/comix/`, aus dem Spiel aufgenommen (1600 x 900).
- Klang: echte Aufnahmen (nur CC0, Public Domain oder selbst aufgenommen) über berechnetem Bass und Glitzer, mehrere Takes je Geräusch,
  nie zweimal derselbe nacheinander. Herkunft in `assets/comix/sound/QUELLEN.md`, gepackt mit `tools/sound-packer/pack-comix.py`.
- Jedes Spiel führt mit "Zurück zur COMIX Edition" auf `comix.html`, diese mit "Zurück zur XFIRE Collection" auf `index.html`.
- Ein neues Heft: Fläche in `comix.html` nach dem Muster von `#baxdrive` (Klasse `game`), Seite in `tools/bump-version.mjs` und `tools/collection-tests/lint.js` eintragen,
  eigene Prüfung in `tools/collection-tests/run.mjs`.
