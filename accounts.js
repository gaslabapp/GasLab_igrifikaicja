/* ==========================================================================
   GasLab – accounts.js
   Skupna knjižnica za: registracijo uporabnikov, beleženje rezultatov,
   lestvico (high score) in administratorski izvoz.

   SHRANJEVANJE (lokalno, v brskalniku – localStorage):
     gaslab.accounts.users   -> [ {id,type,pseudonym,name,email,phone,pwHash,consent,createdAt} ]
     gaslab.accounts.current -> id trenutnega igralca
     gaslab.accounts.scores  -> [ {userId,pseudonym,type,game,points,date} ]  (najboljši rezultat na uporabnika in igro)

   OPOMBA ZA PRODUKCIJO:
     localStorage je vezan na posamezno napravo/brskalnik – primeren za kiosk
     in testno uporabo. Za skupno (večnapravno) lestvico ali resnično prijavo
     z geslom je potreben strežnik (REST API + baza). Vsi podatki so tu
     strukturirani kot JSON, zato je migracija na strežnik preprosta:
     iste objekte (users / scores) pošljemo na endpoint namesto v localStorage.
   ========================================================================== */
(function (global) {
  "use strict";

  var K = {
    users:   "gaslab.accounts.users",
    current: "gaslab.accounts.current",
    scores:  "gaslab.accounts.scores",
    times:   "gaslab.accounts.times"
  };

  /* Igre v projektu (id -> ime za prikaz). Skladno z obstoječimi igrami. */
  var GAMES = [
    { id: "causes",       name: "Požarne nevarnosti", icon: "🔍" },
    { id: "extinguisher", name: "Gasilnik",           icon: "🧯" },
    { id: "earthquake",   name: "Potres",             icon: "🏚️" },
    { id: "evacuation",   name: "Evakuacija",         icon: "🚪" }
  ];
  var GAME_IDS = GAMES.map(function (g) { return g.id; });

  /* ---- nizko-nivojski dostop do localStorage ---------------------------- */
  function read(key, fallback) {
    try { var r = localStorage.getItem(key); return r ? JSON.parse(r) : fallback; }
    catch (e) { return fallback; }
  }
  function write(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); return true; }
    catch (e) { return false; }
  }
  function uid() {
    return "u" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function todayISO() { return new Date().toISOString(); }

  /* ---- zgoščevanje gesla (SHA-256, brez shranjevanja v čistopisu) -------
     Pomembno: client-side hash NI varna avtentikacija. Služi le temu, da
     gesla ne hranimo v čistopisu lokalno. Za pravo prijavo uporabi strežnik. */
  async function hash(text) {
    try {
      var buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
      return Array.from(new Uint8Array(buf)).map(function (b) {
        return b.toString(16).padStart(2, "0");
      }).join("");
    } catch (e) {
      return "plain:" + text; // skrajni fallback (npr. file:// brez crypto.subtle)
    }
  }

  /* ---- uporabniki ------------------------------------------------------- */
  function getUsers()   { return read(K.users, []); }
  function saveUsers(u) { return write(K.users, u); }
  function currentUser() {
    var id = read(K.current, null);
    if (!id) return null;
    return getUsers().filter(function (u) { return u.id === id; })[0] || null;
  }
  function setCurrent(id) { write(K.current, id); }
  function logout() { try { localStorage.removeItem(K.current); } catch (e) {} }

  /* Ob novi registraciji ponastavi PRIKAZNI seštevek v glavnem meniju na 0.
     Briše samo menijeve "device best" ključe; lestvica (gaslab.accounts.scores)
     ostane nedotaknjena, ker je vodena ločeno po uporabnikih. */
  function resetMenuTotals() {
    try {
      localStorage.removeItem("gaslab.v1");
      GAME_IDS.forEach(function (id) { localStorage.removeItem("gaslab.best." + id); });
    } catch (e) {}
  }

  function nickTaken(pseudonym) {
    var n = (pseudonym || "").trim().toLowerCase();
    return getUsers().some(function (u) { return (u.pseudonym || "").toLowerCase() === n; });
  }

  /* Anonimna registracija – shrani SAMO psevdonim (brez osebnih podatkov). */
  function registerAnon(pseudonym) {
    pseudonym = (pseudonym || "").trim();
    if (!pseudonym) throw new Error("Vpiši psevdonim.");
    var users = getUsers();
    var user = {
      id: uid(), type: "anon", pseudonym: pseudonym,
      name: "", email: "", phone: "", pwHash: "", consent: false,
      createdAt: todayISO()
    };
    users.push(user); saveUsers(users); setCurrent(user.id);
    resetMenuTotals();   // nov igralec -> meni začne pri 0
    return user;
  }

  /* Polna registracija – osebni podatki + GDPR privolitev (obvezna).
     Vrne Promise (zaradi zgoščevanja gesla). */
  async function registerFull(data) {
    var p = (data.pseudonym || "").trim();
    if (!p) throw new Error("Vpiši psevdonim.");
    if (!data.consent) throw new Error("Za registracijo je potrebna privolitev (GDPR).");
    var pwHash = data.password ? await hash(data.password) : "";
    var users = getUsers();
    var user = {
      id: uid(), type: "full", pseudonym: p,
      name: (data.name || "").trim(),
      email: (data.email || "").trim(),
      phone: (data.phone || "").trim(),
      pwHash: pwHash,
      consent: true,
      createdAt: todayISO()
    };
    users.push(user); saveUsers(users); setCurrent(user.id);
    resetMenuTotals();   // nov igralec -> meni začne pri 0
    return user;
  }

  /* ---- rezultati / lestvica -------------------------------------------- */
  function getScores() { return read(K.scores, []); }
  function saveScores(s) { return write(K.scores, s); }

  /* Zabeleži rezultat za trenutnega uporabnika in igro.
     Hrani NAJBOLJŠI rezultat na (uporabnik, igra). Posodobi datum ob izboljšanju. */
  function recordScore(game, points) {
    if (GAME_IDS.indexOf(game) === -1) return false;
    points = parseInt(points, 10) || 0;
    var u = currentUser();
    if (!u) return false; // brez prijavljenega igralca rezultata ne vežemo
    var scores = getScores();
    var rec = scores.filter(function (s) { return s.userId === u.id && s.game === game; })[0];
    if (rec) {
      if (points > rec.points) { rec.points = points; rec.date = todayISO(); rec.pseudonym = u.pseudonym; }
    } else {
      scores.push({ userId: u.id, pseudonym: u.pseudonym, type: u.type, game: game, points: points, date: todayISO() });
    }
    saveScores(scores);
    return true;
  }

  /* Lestvica za posamezno igro: razvrščeno po točkah (padajoče). */
  function leaderboard(game, limit) {
    var rows = getScores()
      .filter(function (s) { return s.game === game; })
      .sort(function (a, b) { return b.points - a.points || new Date(a.date) - new Date(b.date); });
    return limit ? rows.slice(0, limit) : rows;
  }

  /* Skupna lestvica: na uporabnika seštej njegove najboljše rezultate vseh iger. */
  function leaderboardTotal(limit) {
    var byUser = {};
    getScores().forEach(function (s) {
      if (!byUser[s.userId]) byUser[s.userId] = { userId: s.userId, pseudonym: s.pseudonym, type: s.type, points: 0, date: s.date, games: 0 };
      byUser[s.userId].points += s.points;
      byUser[s.userId].games += 1;
      if (new Date(s.date) > new Date(byUser[s.userId].date)) byUser[s.userId].date = s.date;
    });
    var rows = Object.keys(byUser).map(function (k) { return byUser[k]; })
      .sort(function (a, b) { return b.points - a.points || new Date(a.date) - new Date(b.date); });
    return limit ? rows.slice(0, limit) : rows;
  }

  /* ---- čas igranja (samo za administratorja, ni prikazan igralcem) ------
     Beležimo wall-clock čas posamezne igre (od odprtja do konca) za
     trenutnega uporabnika. Skupni čas = vsota časov vseh iger uporabnika.
     Namen: administrator oceni povprečni čas za dokončanje vseh 4 iger. */
  function getTimes() { return read(K.times, []); }
  function saveTimes(t) { return write(K.times, t); }

  function recordTime(game, seconds) {
    if (GAME_IDS.indexOf(game) === -1) return false;
    seconds = parseInt(seconds, 10) || 0;
    if (seconds <= 0) return false;
    var u = currentUser();
    if (!u) return false;
    var times = getTimes();
    var rec = times.filter(function (t) { return t.userId === u.id && t.game === game; })[0];
    if (rec) { rec.seconds = seconds; rec.date = todayISO(); } // zadnji izmerjeni čas
    else { times.push({ userId: u.id, game: game, seconds: seconds, date: todayISO() }); }
    saveTimes(times);
    return true;
  }

  /* Skupni čas in število odigranih iger za uporabnika. */
  function timeFor(userId) {
    var sec = 0, games = 0;
    getTimes().forEach(function (t) { if (t.userId === userId) { sec += t.seconds; games += 1; } });
    return { seconds: sec, games: games };
  }

  /* Povprečni skupni čas: za igralce, ki so dokončali VSE 4 igre (poln vzorec),
     z rezervo na vse igralce, ki imajo vsaj en zabeležen čas. */
  function avgCompletionTime() {
    var byUser = {};
    getTimes().forEach(function (t) {
      if (!byUser[t.userId]) byUser[t.userId] = { sec: 0, games: 0 };
      byUser[t.userId].sec += t.seconds; byUser[t.userId].games += 1;
    });
    var ids = Object.keys(byUser);
    var allFour = ids.filter(function (id) { return byUser[id].games >= GAME_IDS.length; });
    function avg(list) {
      if (!list.length) return 0;
      return Math.round(list.reduce(function (a, id) { return a + byUser[id].sec; }, 0) / list.length);
    }
    return {
      avgAllFour: avg(allFour), nAllFour: allFour.length,
      avgAny: avg(ids),         nAny: ids.length
    };
  }

  function fmtDuration(seconds) {
    seconds = parseInt(seconds, 10) || 0;
    var m = Math.floor(seconds / 60), s = seconds % 60;
    return m + ":" + ("0" + s).slice(-2);
  }

  /* ---- izvoz (administrator) ------------------------------------------- */
  function csvEscape(v) {
    v = (v == null ? "" : String(v));
    return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  }
  function toCSV(rows, columns) {
    var head = columns.map(function (c) { return csvEscape(c.label); }).join(",");
    var body = rows.map(function (r) {
      return columns.map(function (c) { return csvEscape(r[c.key]); }).join(",");
    }).join("\n");
    return head + "\n" + body;
  }
  function gameName(id) {
    var g = GAMES.filter(function (x) { return x.id === id; })[0];
    return g ? g.name : id;
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + d.getFullYear();
  }

  /* Pripravi vrstice za posamezen tip izvoza. */
  function exportRows(kind) {
    if (kind === "users-full") {
      return getUsers().filter(function (u) { return u.type === "full"; }).map(function (u) {
        return { psevdonim: u.pseudonym, ime_priimek: u.name, email: u.email, telefon: u.phone,
                 privolitev: u.consent ? "DA" : "NE", registriran: fmtDate(u.createdAt) };
      });
    }
    if (kind === "users-anon") {
      return getUsers().filter(function (u) { return u.type === "anon"; }).map(function (u) {
        return { psevdonim: u.pseudonym, registriran: fmtDate(u.createdAt) };
      });
    }
    if (kind === "scores") {
      var allTimes = getTimes();
      return getScores().map(function (s) {
        var tr = allTimes.filter(function (t) { return t.userId === s.userId && t.game === s.game; })[0];
        return { psevdonim: s.pseudonym, tip: s.type, igra: gameName(s.game), tocke: s.points,
                 cas: tr ? fmtDuration(tr.seconds) : "", datum: fmtDate(s.date) };
      }).sort(function (a, b) { return b.tocke - a.tocke; });
    }
    if (kind === "totals") {
      return leaderboardTotal().map(function (r, i) {
        var t = timeFor(r.userId);
        return { mesto: i + 1, psevdonim: r.pseudonym, tip: r.type, skupaj: r.points,
                 skupni_cas: fmtDuration(t.seconds), odigranih_iger: t.games,
                 zadnji_rezultat: fmtDate(r.date) };
      });
    }
    return [];
  }
  var EXPORT_COLS = {
    "users-full": [["psevdonim","Psevdonim"],["ime_priimek","Ime in priimek"],["email","E-mail"],["telefon","Telefon"],["privolitev","GDPR privolitev"],["registriran","Registriran"]],
    "users-anon": [["psevdonim","Psevdonim"],["registriran","Registriran"]],
    "scores":     [["psevdonim","Psevdonim"],["tip","Tip"],["igra","Igra"],["tocke","Točke"],["cas","Čas (mm:ss)"],["datum","Datum"]],
    "totals":     [["mesto","Mesto"],["psevdonim","Psevdonim"],["tip","Tip"],["skupaj","Skupaj točk"],["skupni_cas","Skupni čas (mm:ss)"],["odigranih_iger","Odigranih iger"],["zadnji_rezultat","Zadnji rezultat"]]
  };
  function colsFor(kind) { return EXPORT_COLS[kind].map(function (c) { return { key: c[0], label: c[1] }; }); }

  function download(filename, text, mime) {
    var blob = new Blob([text], { type: mime || "text/plain;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 100);
  }
  function exportCSV(kind) {
    var rows = exportRows(kind);
    download("gaslab_" + kind + "_" + Date.now() + ".csv", "\ufeff" + toCSV(rows, colsFor(kind)), "text/csv;charset=utf-8");
  }
  function exportJSON(kind) {
    download("gaslab_" + kind + "_" + Date.now() + ".json", JSON.stringify(exportRows(kind), null, 2), "application/json");
  }
  function exportAllJSON() {
    var all = {
      exportedAt: todayISO(),
      users: getUsers(),
      scores: getScores(),
      times: getTimes()
    };
    download("gaslab_vse_" + Date.now() + ".json", JSON.stringify(all, null, 2), "application/json");
  }

  /* ---- javni API -------------------------------------------------------- */
  var API = {
    GAMES: GAMES, GAME_IDS: GAME_IDS,
    registerAnon: registerAnon, registerFull: registerFull,
    currentUser: currentUser, logout: logout, nickTaken: nickTaken,
    getUsers: getUsers, getScores: getScores,
    recordScore: recordScore, leaderboard: leaderboard, leaderboardTotal: leaderboardTotal,
    recordTime: recordTime, timeFor: timeFor, avgCompletionTime: avgCompletionTime,
    getTimes: getTimes, fmtDuration: fmtDuration,
    gameName: gameName, fmtDate: fmtDate, hash: hash,
    exportRows: exportRows, exportCSV: exportCSV, exportJSON: exportJSON, exportAllJSON: exportAllJSON,
    counts: function () {
      var u = getUsers();
      return {
        usersTotal: u.length,
        full: u.filter(function (x) { return x.type === "full"; }).length,
        anon: u.filter(function (x) { return x.type === "anon"; }).length,
        scores: getScores().length
      };
    }
  };
  global.GLAccounts = API;

  /* ======================================================================
     INTEGRACIJA Z GLAVNIM MENIJEM
     Ko je accounts.js naložen v glavnem meniju (kjer obstaja #menu-grid),
     poslušamo iste 'gaslab:end' dogodke kot meni in beležimo rezultate
     trenutnega igralca. Igre same OSTANEJO NESPREMENJENE.
     ====================================================================== */
  function initMenuIntegration() {
    if (!document.getElementById("menu-grid")) return; // nismo v meniju

    // --- merjenje časa igranja (brez sprememb iger) ----------------------
    // #ext (vsebnik igre) se ustvari šele ob prvem zagonu in ga ob nalaganju
    // še ni, zato opazujemo STATIČNI element #menu: ko se skrije, je igra
    // odprta; ko se znova prikaže, smo nazaj v meniju.
    var openTs = null;
    var menuEl = document.getElementById("menu");
    if (menuEl) {
      var mo = new MutationObserver(function () {
        if (menuEl.hidden) { if (openTs === null) openTs = Date.now(); } // igra odprta
        else { openTs = null; }                                          // nazaj v meniju
      });
      mo.observe(menuEl, { attributes: true, attributeFilter: ["hidden"] });
      if (menuEl.hidden) openTs = Date.now();
    }

    // 1) beleženje rezultatov (in časa) ob koncu vsake igre
    window.addEventListener("message", function (e) {
      var d = e && e.data;
      if (d && d.type === "gaslab:end" && d.game) {
        try { recordScore(d.game, d.score); } catch (err) {}
        try {
          if (openTs !== null) {
            var secs = Math.round((Date.now() - openTs) / 1000);
            recordTime(d.game, secs);
            openTs = null; // do morebitne vrnitve v meni in nove igre
          }
        } catch (err2) {}
      }
    });
    // 2) v glavo menija dodamo psevdonim + gumb do lestvice (brez posega v logiko)
    var bar = document.getElementById("appbar");
    if (bar && !document.getElementById("gl-acct-chip")) {
      var style = document.createElement("style");
      style.textContent =
        "#gl-acct{display:flex;align-items:center;gap:10px;margin-left:14px}" +
        "#gl-acct-chip{display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,.08);" +
        "border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:8px 14px;font-weight:800;color:#fff;font-size:15px}" +
        "#gl-acct-board{display:inline-flex;align-items:center;gap:8px;background:var(--red,#ED3237);color:#fff;" +
        "border:0;border-radius:999px;padding:9px 16px;font-weight:800;font-size:15px;text-decoration:none;cursor:pointer}";
      document.head.appendChild(style);
      var u = currentUser();
      var box = document.createElement("div"); box.id = "gl-acct";
      box.innerHTML =
        '<span id="gl-acct-chip">👤 ' + (u ? u.pseudonym.replace(/[<>&]/g, "") : "Gost") + "</span>" +
        '<a id="gl-acct-board" href="../highscore.html">🏆 Lestvica</a>';
      bar.appendChild(box);
    }
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initMenuIntegration);
  } else {
    initMenuIntegration();
  }
})(window);
