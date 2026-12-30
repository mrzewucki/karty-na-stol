# Karty na stół

Gry karciane przeciwko komputerowi, zrobione jako aplikacja webowa
na iPhone'a. Działa w Safari, można ją dodać do ekranu głównego,
a wyniki zostają zapisane w telefonie.

Na ekranie startowym wybiera się grę:

- **PAN**: 2–4 graczy (Ty i komputery), trzy poziomy trudności, wariant „piki cofane”,
  literki P‑A‑N, punkty.
- **Tysiąc**: 2, 3 lub 4 graczy, licytacja, musik, meldunki, beczka, bomba,
  tabela wyników, trzy poziomy trudności.

Obie gry mają listę najlepszych wyników, rekordy i statystyki, a na jednym telefonie
może grać kilku graczy. Gry są bez dźwięków.

Bez zależności i bez budowania: czysty HTML, CSS i JavaScript.

## Uruchomienie

    ./scripts/serwer.sh

Na iPhonie (w tej samej sieci Wi‑Fi) otwórz podany adres w Safari, a potem
**Udostępnij → Do ekranu początkowego**. Gra uruchomi się na pełnym ekranie,
jak zwykła aplikacja.

Działanie bez internetu (service worker) włącza się tylko po HTTPS, czyli
dopiero po wrzuceniu gry na serwer, np. GitHub Pages.

## Testy

    ./tests/run.sh          # zasady obu gier, symulacje rozdań, partie
    ./tests/run.sh --sila   # porównanie siły poziomów komputera (kilka minut)

Testy działają w JavaScriptCore, czyli w silniku JS Safari, wbudowanym w macOS.

## Budowa

| Plik | Zawartość |
|---|---|
| `js/engine.js` | zasady: rozdanie, dozwolone ruchy, branie, piki cofane, remis |
| `js/ai.js` | komputer: łatwy (prosta strategia), średni (Monte Carlo, PIMC), trudny (ISMCTS – przeszukiwanie drzewa ruchów przy ukrytych kartach); żaden nie podgląda kart |
| `js/match.js` | partia: literki, punkty, ranking |
| `js/store.js` | zapis: gracze, statystyki, historia, rekordy |
| `js/ui.js` | ekran startowy, wspólne elementy, ekrany i przebieg PAN-a |
| `js/tysiac.js` | Tysiąc: zasady i partia (licytacja, musik, meldunki, punktacja, beczka, bomba) |
| `js/tysiac-ai.js` | Tysiąc – komputer: łatwy (prosta strategia), średni (PIMC), trudny (ISMCTS, licytacja na podstawie symulacji rozgrywki) |
| `js/tysiac-ui.js` | Tysiąc: ekrany, przebieg gry, tabela wyników |
| `sw.js` | pamięć podręczna do gry bez internetu (zmień `CACHE` przy wydaniu) |

## Szczegóły zasad: PAN

- Cała talia jest rozdawana po równo (24 karty dzielą się bez reszty na 2, 3 i 4 graczy).
- W wariancie z pikami liczy się karta, która po ruchu leży na wierzchu stosu.
  Kładąc czwórkę albo trzy dziewiątki, gracz wybiera, czy pik ma być na wierzchu
  (kolejka się cofa), czy pod inną kartą (bez cofania).
- Bezpiecznik: rozdanie, które przekroczy 2000 ruchów, przegrywa gracz z największą liczbą kart.
  W praktyce się to nie zdarza.

## Szczegóły zasad: Tysiąc

- Talia 24 kart. Przy 3 graczach każdy dostaje 7 kart, a 3 trafiają do musiku.
  Przy 2 graczach po 10 kart i dwa musiki po 2 karty: zwycięzca licytacji wybiera jeden
  i odkłada 2 karty (ich punkty liczą się dla niego).
  Przy 4 graczach rozdający pauzuje, a gra pozostała trójka.
- Licytacja od 100, co 10. Gracz po lewej rozdającego musi zacząć od 100.
  Bez meldunku można licytować najwyżej 120.
- Przy 3 i 4 graczach zwycięzca licytacji bierze musik i daje po karcie każdemu z przeciwników.
  Potem ogłasza, ile gra (co najmniej tyle, ile wylicytował).
- Trzeba dokładać do koloru i przebijać. Gdy nie ma się koloru, trzeba dać atut i przebić atutem, jeśli to możliwe.
- Meldunek (król i dama tego samego koloru) zgłasza się, wychodząc jedną z tych kart. Nie można tego zrobić w pierwszej lewie.
  Meldunek ustala atut: ♥ 100, ♦ 80, ♣ 60, ♠ 40.
- Grający dostaje ± zadeklarowaną liczbę. Obrońcy dostają swoje punkty zaokrąglone do 10.
- Beczka: od 800 pkt punkty dostaje się tylko za ugraną własną grę (jako obrońca nie można przekroczyć 800).
  Kto nie wyjdzie z beczki w 3 rozdaniach, traci 120 pkt.
- Bomba (raz na partię): grający rezygnuje z gry, a obrońcy dostają po 60 pkt.
- Wygrywa ten, kto pierwszy dojdzie do 1000 pkt.
