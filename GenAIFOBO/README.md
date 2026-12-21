# GenAI-FOBO: ocena ekspercka (etap I)

Strona do oceny trafności treściowej 39 pozycji skali GenAI-FOBO przez panel ekspertów.
Wprowadzenie jest po polsku, pozycje po angielsku, każda na osobnej stronie. Pozycje są pogrupowane według podskal (E → C → I) i ułożone w kolejności numeracji; po każdej podskali sędzia ocenia jej pokrycie treści. Przy każdym pytaniu jest podpowiedź („?”) widoczna po najechaniu kursorem lub dotknięciu.

Aby losować kolejność pozycji wewnątrz podskal, ustaw `CONFIG.RANDOMIZE_WITHIN_SUBSCALE = true`.

## Pliki

- `index.html`: cała procedura (jeden plik, bez zewnętrznych bibliotek). Adres skryptu jest już wpisany w `CONFIG.ENDPOINT`.
- `Code.gs`: skrypt Google Apps Script zapisujący odpowiedzi do Arkusza Google i liczący I-CVI.

## Wdrożenie

1. **Arkusz i skrypt.** Utwórz nowy Arkusz Google → Rozszerzenia → Apps Script → wklej `Code.gs` → zapisz.
2. **Aplikacja internetowa.** Wdróż → Nowe wdrożenie → typ: Aplikacja internetowa; „Wykonaj jako”: Ja; „Kto ma dostęp”: Każdy.
   Zatwierdź uprawnienia i skopiuj URL kończący się na `/exec`.
3. **Konfiguracja strony.** W `index.html` uzupełnij obiekt `CONFIG`: `ENDPOINT` (URL z kroku 2) i `CONTACT` (adres e-mail; już uzupełniony).
4. **GitHub Pages.** Wrzuć folder do repozytorium z włączonym GitHub Pages, np. `vizline/vizline.github.io/GenAIFOBO/` (adres: https://vizline.github.io/GenAIFOBO/).
5. **Test.** Otwórz stronę z `?reset=1`, przejdź całą procedurę i sprawdź, czy w arkuszu pojawiły się zakładki `Pozycje`, `Sedziowie` i `Surowe`.
   Testowe wiersze usuń przed wysłaniem linków.

Po zmianie `Code.gs` użyj „Zarządzaj wdrożeniami → Edytuj → Nowa wersja”, wtedy URL się nie zmienia.

## Linki dla sędziów

Każdy sędzia może dostać własny link z kodem, np. `…/fobo-ekspert/?judge=EX01`.
Postęp zapisuje się w przeglądarce (localStorage), więc sędzia może przerwać i wrócić na tym samym urządzeniu.
`?reset=1` czyści zapisany postęp.

## Zbierane dane

Dla każdej pozycji: trafność (1–4), jasność (1–4), czystość treści (`future_loss` / `current_state` / `coping` / `other`),
zastosowanie wobec osób niepracujących (`yes` / `partly` / `no`), przy pozycjach eksploracyjnych C12 i I12 przynależność do konstruktu
(`yes` / `no` / `unsure`), komentarz, pozycja w kolejności prezentacji i czas na stronie.
Dla sędziego: specjalizacja, stopień, lata doświadczenia, znajomość angielskiego, ocena pokrycia każdej podskali (1–4) z komentarzem, uwagi ogólne.

## Analiza

W arkuszu: menu **FOBO → Przelicz I-CVI** tworzy zakładkę `I-CVI` z wynikami dla każdej pozycji:
I-CVI (odsetek ocen 3–4), kappa* skorygowane o zgodność przypadkową (Polit, Beck i Owen, 2007), średnia jasność,
rozkład ocen czystości treści i zastosowania, a na końcu S-CVI/Ave i S-CVI/UA dla podskal i całej skali.
Jeśli sędzia wysłał odpowiedzi kilka razy, liczy się jego ostatnia wysyłka.

Jeśli `ENDPOINT` jest pusty albo wysyłka się nie powiedzie, sędzia może pobrać odpowiedzi jako plik JSON.
