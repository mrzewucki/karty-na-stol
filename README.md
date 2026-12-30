# Karty na stół

Gry karciane przeciwko komputerowi, zrobione jako aplikacja webowa
na iPhone'a. Działa w Safari, można ją dodać do ekranu głównego,
a wyniki zostają zapisane w telefonie.

Na ekranie startowym wybiera się grę:

- **PAN**: 2–4 graczy (Ty i komputery), trzy poziomy trudności, wariant „piki cofane”,
  literki P‑A‑N, punkty.
- **Tysiąc**: 2, 3 lub 4 graczy, licytacja, musik, meldunki, beczka, bomba,
  tabela wyników, trzy poziomy trudności.
- **Makao**: 2–4 graczy, talia 52 kart bez jokerów, karty waleczne, żądania,
  przycisk „Makao!”, punkty karne do limitu, trzy poziomy trudności.
- **Pasjans** (Klondike): gra dla jednej osoby, trzy poziomy trudności, na łatwym i średnim
  tylko rozdania, które da się ułożyć. Liczą się czas i liczba ruchów.

Każda gra ma listę najlepszych wyników, rekordy i statystyki, a na jednym telefonie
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

    ./tests/run.sh          # zasady wszystkich gier, symulacje rozdań, partie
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
| `js/makao.js` | Makao: zasady i partia (karty funkcyjne, żądania, makao, punkty karne) |
| `js/makao-ai.js` | Makao – komputer: łatwy (prosta strategia), średni (PIMC), trudny (PIMC z pamięcią, czego kto nie miał) |
| `js/makao-ui.js` | Makao: ekrany, przebieg gry, tabela wyników |
| `js/pasjans.js` | Pasjans: zasady, cofanie, solver (sprawdza, czy rozdanie da się ułożyć, i podpowiada ruchy) |
| `js/pasjans-ui.js` | Pasjans: plansza, dotykanie i przeciąganie kart, czas, rekordy |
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
  W ustawieniach nowej gry można włączyć meldunek już w pierwszej lewie (opcja zapisuje się w partii).
  Karty, którymi można teraz zameldować, mają znaczek 👑. Gdy w pierwszej lewie wychodzisz królem albo damą z parą, gra ostrzega, że to nie będzie meldunek, i czeka na drugie dotknięcie.
  Meldunek ustala atut: ♥ 100, ♦ 80, ♣ 60, ♠ 40.
- Grający dostaje ± zadeklarowaną liczbę. Obrońcy dostają swoje punkty zaokrąglone do 10.
- Beczka: od 800 pkt punkty dostaje się tylko za ugraną własną grę (jako obrońca nie można przekroczyć 800).
  Kto nie wyjdzie z beczki w 3 rozdaniach, traci 120 pkt.
- Bomba (raz na partię): grający rezygnuje z gry, a obrońcy dostają po 60 pkt.
- Wygrywa ten, kto pierwszy dojdzie do 1000 pkt.

## Szczegóły zasad: Makao

- Talia 52 kart bez jokerów, po 5 kart na gracza. Stos zaczyna zwykła karta (5–10).
- Kładzie się kartę w kolorze albo o tej samej wartości. Można położyć kilka kart tej samej wartości naraz.
  Kto nie położy karty, dobiera jedną i może ją od razu zagrać.
- 2 i 3: następny bierze 2 albo 3 karty. K♥: następny bierze 5, K♠: poprzedni bierze 5.
  Obrona kartą waleczną tej samej wartości albo koloru: wtedy kara rośnie i przechodzi dalej.
- 4: następny czeka kolejkę, chyba że położy czwórkę.
- Walet żąda wartości 5–10 na jedną pełną kolejkę (także od żądającego). As zmienia kolor, aż ktoś go położy.
- Dama na wszystko, wszystko na damę (poza atakiem, czekaniem i żądaniem).
- Zostając z jedną kartą, trzeba dotknąć „Makao!”. Kto zapomni, bierze 5 kart karnych.
- Rozdanie kończy pierwszy gracz bez kart. Pozostali dostają punkty karne: 2–10 według wartości, W, D, K po 10, A 11.
  Partia trwa, aż ktoś dojdzie do limitu (50, 100 albo 200). Wygrywa ten, kto ma najmniej punktów.

## Szczegóły zasad: Pasjans

- Klondike: siedem kolumn (1–7 kart, wierzchnia odkryta), talia i cztery stosy bazowe – od asa do króla w każdym kolorze.
- W kolumnach karty układa się malejąco, na przemian czerwone i czarne. Na puste miejsce tylko król.
- Dotknięta karta sama trafia w najlepsze miejsce; można ją też przeciągnąć palcem.
- Poziomy:
  - łatwy – z talii po 1 karcie, bez limitu przejść, z jokerem, każde rozdanie da się ułożyć;
  - średni – po 3 karty, bez limitu przejść, z jokerem, każde rozdanie da się ułożyć;
  - trudny – po 3 karty, najwyżej 3 przejścia przez talię, bez jokera, rozdanie losowe.
- Joker (jeden w talii): można go położyć na dowolnej odkrytej karcie albo na wolnym miejscu, a na niego dowolną kartę.
  Przeciągnięty na stos bazowy znika z gry. Solver sprawdza rozdania razem z jokerem.
- Po odwróceniu talii gra sprawdza, czy z danej pozycji da się jeszcze wygrać, i ostrzega, jeśli nie.
  Podpowiedź 💡 też rozpoznaje taką sytuację zamiast radzić dobieranie w kółko.
- Rozdania na łatwym i średnim sprawdza solver (przeszukiwanie w głąb z pamięcią stanów). Ten sam solver podpowiada ruch 💡.
- Cofanie bez limitu (każde cofnięcie liczy się jako ruch), automatyczne dokończenie, gdy wszystkie karty są odkryte.
- Lista najlepszych osobno dla każdego poziomu, według czasu. Gra przerwana nowym rozdaniem liczy się jako nieułożona.
