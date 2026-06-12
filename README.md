# GasLab — modularna kiosk struktura / modular kiosk structure

Vsaka igra je **samostojna** in deluje neodvisno. Glavni meni jih povezuje in
sešteva rezultate. Vse je v slovenščini **in** angleščini (preklop SL/EN).

Each game is **self-contained** and runs independently. The hub links them and
sums the scores. Everything is available in Slovenian **and** English (SL/EN toggle).

## Struktura / Structure
```
GasLab_kiosk/
  index.html                       → preusmeri na glavni meni / redirect to hub
  glavni_meni/
    index.html                     → glavni krovni meni (izbor iger, rezultati, skupna vsota)
  igra1_pozarne_nevarnosti/
    index.html  +  images/         → Igra 1: Nevarnosti za požar
  igra2_gasilni_aparat/
    index.html  +  images/         → Igra 2: Gasilni aparat
  igra3_potres/
    index.html  +  images/         → Igra 3: Potres
  igra4_evakuacija/
    index.html                     → Igra 4: Evakuacija (3D, proceduralna grafika)
```

## Dva načina uporabe / Two ways to use

**1. Cela postavitev (en kiosk) / Full setup (one kiosk)**
Odpri `glavni_meni/index.html` (ali koren `index.html`). Iz menija izbiraš igre;
vsaka se naloži v okvirju, rezultat se vpiše, prikaže se skupna vsota vseh iger.

Open `glavni_meni/index.html` (or the root `index.html`). Pick games from the menu;
each loads in a frame, the score is recorded, and the combined total of all games is shown.

**2. Ločene postaje (ena igra na postajo) / Separate stations (one game per station)**
Na vsako postajo postavi **samo mapo tiste igre** in odpri njen `index.html`
neposredno — deluje povsem samostojno (lasten meni, SL/EN, ponovitev).

Put **only that game's folder** on each station and open its `index.html`
directly — it runs fully standalone (own start, SL/EN, replay).

## Jezik / Language
- Preklop SL/EN je v glavnem meniju **in** v vsaki igri (gumb zgoraj desno).
- Glavni meni igri ob zagonu posreduje izbrani jezik (`?lang=sl` / `?lang=en`).
- The SL/EN toggle is in the hub **and** in every game (top-right button).
- The hub passes the chosen language to a game on launch (`?lang=sl` / `?lang=en`).

## Točkovanje / Scoring
- Vsaka igra hrani svoj najboljši rezultat (localStorage: `gaslab.best.<id>`).
- Glavni meni prikaže najboljši rezultat vsake igre in **vsoto vseh iger**.
- Each game stores its own best score (localStorage: `gaslab.best.<id>`).
- The hub shows each game's best plus the **sum of all games**.

## Zagon / Running
- Deluje z dvoklikom na `index.html` (file://) v Chromiu/Chrome.
- Za zanesljivo deljenje rezultatov med igrami priporočamo lokalni strežnik:
  `python3 -m http.server` v mapi `GasLab_kiosk/`, nato odpri `http://localhost:8000/`.
- Works by double-clicking `index.html` (file://) in Chromium/Chrome.
- For reliable score sharing across games, a local server is recommended:
  `python3 -m http.server` inside `GasLab_kiosk/`, then open `http://localhost:8000/`.

## Grafika / Graphics
Vse slike iger 1–3 so navadne datoteke v `images/` posamezne igre — jih lahko
prosto zamenjaš (ohrani ime datoteke). Igra 4 nima zunanjih slik (3D je proceduralen).

All images for games 1–3 are plain files in each game's `images/` — replace them
freely (keep the filename). Game 4 has no external images (the 3D is procedural).
