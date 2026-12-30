# Karty na stół

Gry karciane przeciwko komputerowi, zrobione jako aplikacja webowa
na iPhone'a. Działa w Safari, można ją dodać do ekranu głównego,
a wyniki zostają zapisane w telefonie.

Na ekranie startowym wybiera się grę. Na razie dostępna jest **PAN**,
kolejne gry będą dochodzić.

- 2–4 graczy (Ty i komputery), trzy poziomy trudności, wariant „piki cofane”.
- Gra na czas: 7, 10 albo 15 minut; po upływie czasu wygrywa ten, kto ma najmniej literek.
- Literki P‑A‑N, punkty, lista najlepszych wyników, rekordy, statystyki, kilku graczy na jednym telefonie.
- Bez zależności i bez budowania: czysty HTML, CSS i JavaScript.

## Uruchomienie

    ./scripts/serwer.sh

Na iPhonie (w tej samej sieci Wi‑Fi) otwórz podany adres w Safari, a potem
**Udostępnij → Do ekranu początkowego**. Gra uruchomi się na pełnym ekranie,
jak zwykła aplikacja.

Działanie bez internetu (service worker) włącza się tylko po HTTPS, czyli
dopiero po wrzuceniu gry na serwer, np. GitHub Pages.

## Testy

    ./tests/run.sh          # zasady, symulacje 120 rozdań, partie
    ./tests/run.sh --sila   # porównanie siły poziomów komputera (kilka minut)

Testy działają w JavaScriptCore, czyli w silniku JS Safari, wbudowanym w macOS.

## Budowa

| Plik | Zawartość |
|---|---|
| `js/engine.js` | zasady: rozdanie, dozwolone ruchy, branie, piki cofane, remis |
| `js/ai.js` | komputer: łatwy (prosta strategia), średni (Monte Carlo, PIMC), trudny (ISMCTS – przeszukiwanie drzewa ruchów przy ukrytych kartach); żaden nie podgląda kart |
| `js/match.js` | partia: literki, punkty, ranking |
| `js/store.js` | zapis: gracze, statystyki, historia, rekordy |
| `js/ui.js` | ekrany, przebieg gry, animacje |
| `sw.js` | pamięć podręczna do gry bez internetu (zmień `CACHE` przy wydaniu) |

## Szczegóły zasad

- Cała talia jest rozdawana po równo (24 karty dzielą się bez reszty na 2, 3 i 4 graczy).
- W wariancie z pikami liczy się karta, która po ruchu leży na wierzchu stosu.
  Kładąc czwórkę albo trzy dziewiątki, gracz wybiera, czy pik ma być na wierzchu
  (kolejka się cofa), czy pod inną kartą (bez cofania).
- Bezpiecznik: rozdanie, które przekroczy 2000 ruchów, przegrywa gracz z największą liczbą kart.
  W praktyce się to nie zdarza.
