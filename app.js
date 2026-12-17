(function () {
  "use strict";

  var REFRESH_MS = 5 * 60 * 1000;
  var SOURCE_LABELS = {
    "ksos-online": "dane online KSOS (pula 60/120)",
    "google-live": "Google Popular Times (na żywo)",
    "google-typical": "Google Popular Times (typowo o tej godzinie)"
  };

  var dataUrl = window.DATA_URL ? window.DATA_URL : "./data.json";
  var currentData = null;

  var els = {
    updated: document.getElementById("updated"),
    venues: document.getElementById("venues"),
    quiet: document.getElementById("quiet-notice"),
    error: document.getElementById("error-box"),
    filterMultisport: document.getElementById("filter-multisport"),
    filterOpen: document.getElementById("filter-open"),
    sortMode: document.getElementById("sort-mode"),
    featured: document.getElementById("featured"),
    othersHeading: document.getElementById("others-heading")
  };

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function padTime(t) {
    var parts = String(t).split(":");
    var h = parts[0].length === 1 ? "0" + parts[0] : parts[0];
    return h + ":" + (parts[1] || "00");
  }

  function formatDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleString("pl-PL", {
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    });
  }

  function barClass(score) {
    if (score === null || score === undefined) return "";
    if (score < 60) return "";
    if (score < 90) return " mid";
    return " high";
  }

  function statusBadge(venue) {
    if (venue.open_now === true) {
      return el("span", "badge status-open", "Otwarte teraz");
    }
    if (venue.open_now === false) {
      return el("span", "badge status-closed", "Zamknięte");
    }
    return el("span", "badge status-unknown", "Brak danych o godzinach");
  }

  function sessionDateTime(s, field) {
    var d = s.date.split("-");
    var t = padTime(s[field]).split(":");
    return new Date(+d[0], +d[1] - 1, +d[2], +t[0], +t[1], 0);
  }

  function relevantPublicSession(venue, nowDate) {
    var sessions = (venue.ksos && venue.ksos.sessions) || [];
    var current = null;
    var upcoming = null;
    sessions.forEach(function (s) {
      if (s.status !== "public") return;
      var start = sessionDateTime(s, "start");
      var end = sessionDateTime(s, "end");
      if (start <= nowDate && nowDate < end) current = s;
      else if (end > nowDate && !upcoming) upcoming = s;
    });
    return current ? { session: current, isCurrent: true } : { session: upcoming, isCurrent: false };
  }

  function countdownText(targetDate, nowDate) {
    var mins = Math.round((targetDate.getTime() - nowDate.getTime()) / 60000);
    if (mins <= 0) return "za chwilę";
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return h > 0 ? "za " + h + " h " + m + " min" : "za " + m + " min";
  }

  function link(url, label) {
    var a = el("a", null, label);
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
  }

  function ksosSessionsBlock(venue, todayStr, nowTimeStr) {
    if (!venue.ksos || !venue.ksos.sessions) return null;
    var todays = venue.ksos.sessions.filter(function (s) { return s.date === todayStr; });
    if (!todays.length) return null;

    var box = el("div", "ksos-sessions");
    box.appendChild(el("h3", null, "Dzisiejsze sesje (KSOS)"));
    todays.forEach(function (s) {
      var start = padTime(s.start);
      var end = padTime(s.end);
      var row = el("div", "session-row");
      var right;
      if (s.status === "zajeta") {
        row.classList.add("is-zajeta");
        right = "zajęta";
      } else if (s.queue) {
        right = "wyprzedane online";
      } else if (s.free !== null && s.free !== undefined) {
        right = s.free + " wolnych online";
      } else {
        right = "—";
      }
      if (end <= nowTimeStr) row.classList.add("is-past");
      row.appendChild(el("span", null, start + "–" + end));
      row.appendChild(el("span", "free", right));
      box.appendChild(row);
    });
    return box;
  }

  function googleChartBlock(venue, nowHour) {
    var g = venue.google;
    if (!g || !g.typical_today) return null;
    var vals = g.typical_today;
    var any = vals.some(function (v) { return v !== null && v !== undefined; });
    if (!any) return null;

    var box = el("div", "google-chart");
    box.appendChild(el("h3", null, "Typowe obłożenie dziś (Google)"));
    var bars = el("div", "bars");
    var max = 0;
    vals.forEach(function (v) { if (v !== null && v !== undefined && v > max) max = v; });
    if (max <= 0) max = 100;
    for (var h = 0; h < 24; h++) {
      var v = vals[h];
      var col = el("div", "col" + (v === null || v === undefined ? " empty" : "") + (h === nowHour ? " now" : ""));
      if (v !== null && v !== undefined) {
        col.style.height = Math.max(4, Math.round((v / max) * 100)) + "%";
        col.title = h + ":00 — " + v + "%";
      }
      bars.appendChild(col);
    }
    box.appendChild(bars);
    var axis = el("div", "chart-axis");
    axis.appendChild(el("span", null, "0:00"));
    axis.appendChild(el("span", null, "6:00"));
    axis.appendChild(el("span", null, "12:00"));
    axis.appendChild(el("span", null, "18:00"));
    axis.appendChild(el("span", null, "23:00"));
    box.appendChild(axis);
    return box;
  }

  function featuredCard(venue, todayStr, nowTimeStr, nowDate) {
    var card = el("article", "featured");

    var eyebrow = el("p", "eyebrow");
    eyebrow.appendChild(el("span", "live-dot"));
    eyebrow.appendChild(document.createTextNode("Na żywo z systemu KSOS"));
    card.appendChild(eyebrow);

    card.appendChild(el("h2", null, venue.name));
    var addressLine = el("p", "address-line", venue.district + " · " + venue.address +
      (venue.multisport === true ? " · akceptuje MultiSport (tylko kasa)" : ""));
    card.appendChild(addressLine);

    var c = venue.congestion || {};
    var score = (c.score === null || c.score === undefined) ? null : c.score;

    var main = el("div", "featured-main");
    var scoreBox = el("div", "featured-score");
    scoreBox.appendChild(el("span", "big", score !== null ? score + "%" : "—"));
    scoreBox.appendChild(el("span", "big-label", c.label || "Brak danych o obłożeniu"));
    if (c.detail) scoreBox.appendChild(el("span", "big-detail", c.detail));
    main.appendChild(scoreBox);

    var bar = el("div", "featured-bar");
    var fill = el("div", "fill" + barClass(score));
    fill.style.width = (score !== null ? score : 0) + "%";
    bar.appendChild(fill);
    main.appendChild(bar);

    var rel = relevantPublicSession(venue, nowDate);
    var nextBox = el("div", "featured-next");
    if (rel.session) {
      var s = rel.session;
      var range = padTime(s.start) + "–" + padTime(s.end);
      if (rel.isCurrent) {
        nextBox.appendChild(el("span", "label", "Teraz trwa sesja"));
        nextBox.appendChild(el("span", "value", range));
      } else if (s.date === todayStr) {
        nextBox.appendChild(el("span", "label", "Następna sesja dziś"));
        nextBox.appendChild(el("span", "value", range + " · " + countdownText(sessionDateTime(s, "start"), nowDate)));
      } else {
        nextBox.appendChild(el("span", "label", "Następna sesja"));
        nextBox.appendChild(el("span", "value", s.date + " " + range));
      }
    } else {
      nextBox.appendChild(el("span", "label", "Kolejne sesje"));
      nextBox.appendChild(el("span", "value", "brak danych"));
    }
    main.appendChild(nextBox);
    card.appendChild(main);

    var todays = ((venue.ksos && venue.ksos.sessions) || []).filter(function (s) {
      return s.date === todayStr && s.status === "public";
    });
    if (todays.length) {
      var cap = (venue.ksos && venue.ksos.capacity_online) || 60;
      var sessBox = el("div", "featured-sessions");
      sessBox.appendChild(el("h3", null, "Porównanie obłożenia dzisiejszych sesji (wolne miejsca w puli online " + cap + "/" + (cap * 2) + ")"));
      todays.forEach(function (s) {
        var sessionScore = null;
        var valueText;
        if (s.queue) {
          sessionScore = 100;
          valueText = "100% · wyprzedane online";
        } else if (s.free !== null && s.free !== undefined) {
          sessionScore = Math.max(0, Math.min(100, Math.round((cap - s.free) / cap * 100)));
          valueText = sessionScore + "% · wolne: " + s.free;
        } else {
          valueText = "brak danych";
        }
        var isRel = rel.session && s === rel.session;
        var rowCls = "cmp-row" + (isRel ? " is-relevant" : "") + (padTime(s.end) <= nowTimeStr ? " is-past" : "");
        var row = el("div", rowCls);
        var timeLabel = padTime(s.start) + "–" + padTime(s.end);
        if (isRel) timeLabel += rel.isCurrent ? " · teraz" : " · najbliższa";
        row.appendChild(el("span", "cmp-time", timeLabel));
        var cmpBar = el("div", "cmp-bar");
        var cmpFill = el("div", "fill" + barClass(sessionScore));
        cmpFill.style.width = (sessionScore !== null ? sessionScore : 0) + "%";
        cmpBar.appendChild(cmpFill);
        row.appendChild(cmpBar);
        row.appendChild(el("span", "cmp-value", valueText));
        sessBox.appendChild(row);
      });
      card.appendChild(sessBox);
    }

    var actions = el("div", "featured-actions");
    if (venue.tickets_url) actions.appendChild(link(venue.tickets_url, "Kup bilet online"));
    if (venue.website) { var w = link(venue.website, "Strona KSOS"); w.className = "secondary"; actions.appendChild(w); }
    if (venue.maps_url) { var m = link(venue.maps_url, "Jak dojechać"); m.className = "secondary"; actions.appendChild(m); }
    if (actions.children.length) card.appendChild(actions);

    card.appendChild(el("p", "featured-note",
      "Wyróżnione, bo to jedyne lodowisko z aktualnymi danymi o wolnych miejscach. Obłożenie dotyczy puli online (60 z 120 miejsc); bilety MultiSport tylko w kasie."));
    return card;
  }

  function venueCard(venue, todayStr, nowTimeStr, nowHour) {
    var card = el("article", "card");

    var badges = el("div", "badges");
    if (venue.multisport === true) {
      badges.appendChild(el("span", "badge", "MultiSport"));
    }
    badges.appendChild(statusBadge(venue));
    card.appendChild(badges);

    card.appendChild(el("h2", null, venue.name));
    card.appendChild(el("p", "address", venue.district + " · " + venue.address));

    if (venue.today_hours) {
      var hours = el("p", "hours-line");
      var label = el("span", "label", "Dziś: ");
      hours.appendChild(label);
      hours.appendChild(document.createTextNode(venue.today_hours));
      card.appendChild(hours);
    }
    if (venue.note) {
      card.appendChild(el("p", "note", venue.note));
    }
    if (venue.multisport === true && venue.multisport_note) {
      card.appendChild(el("p", "note", venue.multisport_note));
    }

    var c = venue.congestion || {};
    var score = (c.score === null || c.score === undefined) ? null : c.score;
    var head = el("div", "congestion-head");
    head.appendChild(el("span", "score-label", c.label || "Brak danych o obłożeniu"));
    var sourceText = SOURCE_LABELS[c.source] || "";
    head.appendChild(el("span", "score-value", score !== null ? score + "%" : sourceText));
    card.appendChild(head);

    var bar = el("div", "bar");
    var fill = el("div", "fill" + barClass(score));
    fill.style.width = (score !== null ? score : 0) + "%";
    bar.appendChild(fill);
    card.appendChild(bar);

    if (c.detail) {
      card.appendChild(el("p", "congestion-detail", c.detail + (sourceText ? " (" + sourceText + ")" : "")));
    } else if (score !== null && sourceText) {
      card.appendChild(el("p", "congestion-detail", sourceText));
    }

    var ksosBlock = ksosSessionsBlock(venue, todayStr, nowTimeStr);
    if (ksosBlock) card.appendChild(ksosBlock);

    var gBlock = googleChartBlock(venue, nowHour);
    if (gBlock) card.appendChild(gBlock);

    var links = el("div", "links");
    if (venue.tickets_url) links.appendChild(link(venue.tickets_url, "Bilety online"));
    if (venue.website) links.appendChild(link(venue.website, "Strona obiektu"));
    if (venue.maps_url) links.appendChild(link(venue.maps_url, "Mapa Google"));
    if (venue.source_url && venue.source_url !== venue.website && venue.source_url !== venue.tickets_url) {
      links.appendChild(link(venue.source_url, "Źródło godzin"));
    }
    if (links.children.length) card.appendChild(links);

    return card;
  }

  function sortedVenues(list) {
    var mode = els.sortMode.value;
    var arr = list.slice();
    function scoreOf(v) {
      return v.congestion && v.congestion.score !== null && v.congestion.score !== undefined
        ? v.congestion.score : null;
    }
    arr.sort(function (a, b) {
      if (mode === "name") return a.name.localeCompare(b.name, "pl");
      var sa = scoreOf(a);
      var sb = scoreOf(b);
      if (sa === null && sb === null) return a.name.localeCompare(b.name, "pl");
      if (sa === null) return 1;
      if (sb === null) return -1;
      return mode === "busy-asc" ? sa - sb : sb - sa;
    });
    return arr;
  }

  function render(data) {
    currentData = data;
    var generatedAt = data.generated_at || "";
    var todayStr = generatedAt.slice(0, 10);
    var nowTimeStr = generatedAt.slice(11, 16) || "00:00";
    var nowHour = parseInt(generatedAt.slice(11, 13), 10);
    if (isNaN(nowHour)) nowHour = new Date().getHours();

    els.updated.textContent = "";
    var upd = document.createTextNode("Dane z: ");
    els.updated.appendChild(upd);
    var strong = el("strong", null, formatDateTime(generatedAt));
    els.updated.appendChild(strong);
    els.updated.appendChild(document.createTextNode(" · odświeżane co 5 minut"));

    var venues = data.venues || [];
    var nowDate = new Date(generatedAt);
    if (isNaN(nowDate.getTime())) nowDate = new Date();

    // wyróżnione lodowisko z danymi KSOS (panel na górze, poza siatką)
    var featuredVenue = null;
    venues.forEach(function (v) { if (!featuredVenue && v.ksos) featuredVenue = v; });
    var gridVenues = venues.filter(function (v) { return v !== featuredVenue; });

    els.featured.textContent = "";
    if (featuredVenue) {
      els.featured.appendChild(featuredCard(featuredVenue, todayStr, nowTimeStr, nowDate));
    }

    var showMultisport = els.filterMultisport.checked;
    var showOpen = els.filterOpen.checked;
    var filtered = gridVenues.filter(function (v) {
      if (showMultisport && v.multisport !== true) return false;
      if (showOpen && v.open_now !== true) return false;
      return true;
    });
    els.othersHeading.hidden = !filtered.length;

    // powiadomienie o najmniej obleganym aktualnie otwartym miejscu ze znanym obłożeniem
    // (spośród miejsc w siatce — Lodowa Arena ma własny panel powyżej)
    var withScore = gridVenues.filter(function (v) {
      return v.open_now === true && v.congestion && v.congestion.score !== null && v.congestion.score !== undefined;
    });
    if (withScore.length) {
      withScore.sort(function (a, b) { return a.congestion.score - b.congestion.score; });
      var best = withScore[0];
      els.quiet.textContent = "W tej chwili najmniej oblegane (spośród miejsc ze znanym obłożeniem): " +
        best.name + " — " + best.congestion.score + "%";
      if (best.congestion.detail) els.quiet.textContent += " (" + best.congestion.detail + ")";
      els.quiet.hidden = false;
    } else {
      els.quiet.hidden = true;
    }

    els.venues.textContent = "";
    if (!filtered.length) {
      els.venues.appendChild(el("p", "empty-state", "Brak lodowisk spełniających wybrane filtry."));
      return;
    }
    sortedVenues(filtered).forEach(function (venue) {
      els.venues.appendChild(venueCard(venue, todayStr, nowTimeStr, nowHour));
    });
    els.error.hidden = true;
  }

  function fetchData() {
    var url = dataUrl + (dataUrl.indexOf("?") >= 0 ? "&" : "?") + "_=" + Date.now();
    fetch(url, { cache: "no-store" })
      .then(function (resp) {
        if (!resp.ok) throw new Error("HTTP " + resp.status);
        return resp.json();
      })
      .then(function (data) { render(data); })
      .catch(function (err) {
        els.error.textContent = "Nie udało się pobrać aktualnych danych (" + err.message + "). " +
          "Spróbuj odświeżyć stronę za chwilę.";
        els.error.hidden = false;
        if (!currentData) {
          els.updated.textContent = "Brak danych.";
        }
      });
  }

  els.filterMultisport.addEventListener("change", function () { if (currentData) render(currentData); });
  els.filterOpen.addEventListener("change", function () { if (currentData) render(currentData); });
  els.sortMode.addEventListener("change", function () { if (currentData) render(currentData); });

  fetchData();
  setInterval(fetchData, REFRESH_MS);
})();
