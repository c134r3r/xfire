# DUSTLINE: Balance-Zahlen

Stand 21.12.2026. Gemessen, nicht abgestimmt: Geändert wurde nur die
Startverteilung (unten), keine Einheiten- oder Kartenwerte.

## Was die Zahlen wert sind

- **Zufallsspieler** (`node balance.js <Seite> <Stufe>`): verliert immer. Die
  Tabelle zeigt, dass die KI ein planloses Spiel bestraft, über die Balance sagt
  sie nichts.
- **KI gegen KI** (`node balance-ai.js 400`): beide Seiten spielen gleich gut,
  Gefechte werden ausgewürfelt, wer beginnt wechselt. Das vergleicht die Seiten,
  ist aber kein Maß für einen Menschen: Die KI zieht nur einen Schritt weit.

## Zufallsspieler, je 10 Kampagnen

„Runden“ ist die Runde, in der die Kampagne endete (Median, kleinste, größte).
Alt: Evolved starten mit zwei Feldern. Neu: je ein Feld und eine Stadt.

| Seite | Stufe | Siege | Niederlagen | Runden alt | Runden neu |
| --- | --- | --- | --- | --- | --- |
| Survivors | Normal | 0 | 10 | 11,5 (5–24) | 9,5 (6–17) |
| Survivors | Hard | 0 | 10 | 13 (5–21) | 9,5 (6–18) |
| Evolved | Normal | 0 | 10 | 12,5 (6–36) | 11 (6–21) |
| Evolved | Hard | 0 | 10 | 11 (6–24) | 14 (7–18) |

Regelverstöße prüft `campaign-fuzz` (grün). Bei 10 Kampagnen ist die Streuung so
groß, dass die Unterschiede zwischen alt und neu nichts bedeuten.

## KI gegen KI, je 400 Kampagnen, höchstens 80 Runden

| Start | Einkommen S / E | Siege S | Siege E | offen |
| --- | --- | --- | --- | --- |
| alt | 125 / 160 | 49 | 104 | 247 |
| neu | 125 / 125 | 24 | 127 | 249 |

## Befund

1. **Die Evolved sind im KI-Duell klar stärker, und das liegt nicht am
   Startöl.** Auch mit weniger Einkommen als die Survivors (100 gegen 125)
   gewannen sie 39 zu 11 (120 Kampagnen).
2. Die Reihenfolge, in der die KI gleichwertige Ziele wählt, ist nicht die
   Ursache (gemischt: gleiches Bild).
3. Vermutung, nicht bewiesen: Die Karte hat im Osten mehr Ölfelder als im
   Westen, und die kurzsichtige KI nutzt die Wege der beiden Seiten
   unterschiedlich gut.
4. **Die neue Startverteilung verschärft den Abstand im KI-Duell:** Von den
   entschiedenen Partien gewinnen die Survivors jetzt 16 % statt 32 %. Für einen
   Menschen als Survivors wird der Start trotzdem leichter (der Gegner hat
   35 Öl pro Zug weniger und seinen Wachtrupp weiter hinten); für einen
   Menschen als Evolved schwerer. Wer das nicht will, nimmt den einen Commit
   zur Startverteilung zurück.

Offen und eine Designentscheidung: Karte spiegeln, die Survivors beim Start
stärken oder die KI vorausplanen lassen. Vorher sollte ein Mensch beide Seiten
gespielt haben.

## Geändert: Startverteilung

Laut Code bekommt jede Seite ein Nachbarfeld und eine Nachbarstadt. Tatsächlich
nahm er die zwei wertvollsten Nachbarn, am Hive also zwei Felder (+28 %
Einkommen). Jetzt: Pipeline 9 (mit Wachtrupp) und Deadman's Cut, das Spiegelbild
zu Rust Flats und Scraptown. Gilt für neue Kampagnen; Spielstände bleiben.
