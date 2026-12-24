/* =====================================================================
   KoʻzMadad — UI qatlami: yoʻnalish (router), tanishtiruv, tarix,
   sozlamalar, modellarni yuklash, bildirishnomalar.
   Asosiy funksiyalar app.js da (window.KZApp).
   ===================================================================== */
(function () {
  "use strict";
  var App = window.KZApp;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var SPRITE = "icons/sprite.svg#";
  function icon(id, cls) { return '<svg class="icon ' + (cls || "") + '" aria-hidden="true"><use href="' + SPRITE + id + '"/></svg>'; }
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function load(k, d) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }

  /* ============================ Bildirishnoma ============================ */
  var toastRegion = $("#toasts");
  function toast(text, tone, action) {
    var el = document.createElement("div");
    el.className = "toast toast-" + (tone || "info");
    el.setAttribute("role", tone === "danger" ? "alert" : "status");
    el.innerHTML = icon(tone === "success" ? "i-check-circle" : tone === "danger" ? "i-alert" : "i-info") + "<span>" + esc(text) + "</span>";
    if (action) {
      var b = document.createElement("button"); b.className = "toast-action"; b.textContent = action.label;
      b.addEventListener("click", function () { action.run(); dismiss(); });
      el.appendChild(b);
    }
    toastRegion.appendChild(el);
    while (toastRegion.children.length > 2) toastRegion.removeChild(toastRegion.firstChild);
    var t = setTimeout(dismiss, action ? 6000 : 3200);
    function dismiss() {
      clearTimeout(t); el.classList.add("is-leaving");
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }
  }

  /* ============================ Yoʻnalish ============================ */
  var VIEWS = ["home", "tools", "history", "settings", "help"];
  var current = null;
  function route() {
    var name = (location.hash.replace(/^#\/?/, "") || "home").split("?")[0];
    if (VIEWS.indexOf(name) === -1) name = "home";
    if (name === current) return;
    var prev = current; current = name;
    VIEWS.forEach(function (v) {
      var el = document.getElementById("view-" + v);
      var on = v === name;
      el.hidden = !on;
      if (on) { el.classList.remove("is-entering"); void el.offsetWidth; el.classList.add("is-entering"); }
    });
    $$(".tab").forEach(function (t) {
      if (t.getAttribute("data-tab") === name) t.setAttribute("aria-current", "page"); else t.removeAttribute("aria-current");
    });
    var titles = { home: "KoʻzMadad AI", tools: "Foydali — KoʻzMadad", history: "Tarix — KoʻzMadad", settings: "Sozlamalar — KoʻzMadad", help: "Yordam — KoʻzMadad" };
    document.title = titles[name];
    if (name === "history") renderHistory();
    if (name === "tools") renderLib();
    if (name === "settings") refreshModels();
    window.scrollTo(0, 0);
    // Ekran oʻquvchi uchun: yangi sahifa sarlavhasiga fokus
    if (prev) { var h = $("#view-" + name + " h1"); if (h) { h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true }); } }
  }
  window.addEventListener("hashchange", route);
  window.addEventListener("scroll", function () {
    var tb = $("#view-" + current + " .topbar"); if (tb) tb.classList.toggle("is-scrolled", window.scrollY > 4);
  }, { passive: true });

  /* ============================ Sozlamalar ============================ */
  var DEF = { theme: "system", textScale: "1", rate: 1, vibrate: true, history: true, voice: false };
  var S = Object.assign({}, DEF, load("kz-settings", {}));
  var RATE_LABEL = function (r) { return r < 0.85 ? "Sekin" : r > 1.15 ? "Tez" : "Oddiy"; };
  function applySettings() {
    var root = document.documentElement;
    if (S.theme === "system") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", S.theme);
    root.style.setProperty("--text-scale", S.textScale);
    var meta = $('meta[name="theme-color"]');
    var dark = S.theme === "dark" || S.theme === "contrast" || (S.theme === "system" && !matchMedia("(prefers-color-scheme: light)").matches);
    meta.setAttribute("content", S.theme === "contrast" ? "#000000" : dark ? "#09080d" : "#f8f7fa");
    App.setSettings({ vibrate: S.vibrate, rate: +S.rate });
  }
  function persist() { save("kz-settings", S); applySettings(); }

  var rate = $("#set-rate"), rateVal = $("#set-rate-val");
  function paintRate() {
    var pct = ((rate.value - rate.min) / (rate.max - rate.min)) * 100;
    rate.style.setProperty("--pct", pct + "%");
    rateVal.textContent = RATE_LABEL(+rate.value) + " · " + (+rate.value).toFixed(2).replace(/0$/, "") + "×";
    rate.setAttribute("aria-valuetext", RATE_LABEL(+rate.value));
  }
  rate.value = S.rate; paintRate();
  rate.addEventListener("input", function () { S.rate = +rate.value; paintRate(); persist(); });
  $("#set-rate-test").addEventListener("click", function () { App.play(["a_clear"]); });

  var vib = $("#set-vibrate"); vib.checked = !!S.vibrate;
  vib.addEventListener("change", function () { S.vibrate = vib.checked; persist(); if (vib.checked) App.vibrate(60); toast(vib.checked ? "Tebranish yoqildi" : "Tebranish oʻchirildi", "success"); });
  var hist = $("#set-history"); hist.checked = !!S.history;
  hist.addEventListener("change", function () { S.history = hist.checked; persist(); toast(hist.checked ? "Tarix saqlanadi" : "Tarix endi saqlanmaydi", "success"); });

  var voiceSw = $("#set-voice"); voiceSw.checked = !!S.voice;
  voiceSw.addEventListener("change", function () { App.setHands(voiceSw.checked); });
  var pill = $("#voice-pill"), pillText = $("#voice-pill-text"), pillTimer;
  function paintVoice(ev) {
    clearTimeout(pillTimer);
    pill.hidden = ev.state !== "on" && !ev.heard;
    pill.classList.toggle("is-heard", !!ev.heard);
    pillText.textContent = ev.heard ? "“" + ev.heard.slice(0, 40) + "”" : "Tinglayapman";
    if (ev.heard) pillTimer = setTimeout(function () { if (ev.state === "on") { pill.classList.remove("is-heard"); pillText.textContent = "Tinglayapman"; } else pill.hidden = true; }, 1800);
  }
  // Ovoz bilan sozlash buyruqlari
  function uiCommand(c) {
    function radio(name, v) { S[name === "ts" ? "textScale" : name] = v; $$('input[name="' + name + '"]').forEach(function (r) { r.checked = r.value === v; }); persist(); }
    if (c.cmd === "rate") {
      S.rate = Math.max(0.7, Math.min(1.4, Math.round((+S.rate + c.by * 0.15) * 100) / 100)); rate.value = S.rate; paintRate(); persist();
      App.play([c.by > 0 ? "v_faster" : "v_slower"]);
    } else if (c.cmd === "size") {
      var steps = ["1", "1.15", "1.3"], i = Math.max(0, Math.min(2, steps.indexOf(String(S.textScale)) + c.by));
      radio("ts", steps[i]); App.play([c.by > 0 ? "v_bigger" : "v_smaller"]);
    } else if (c.cmd === "theme") { radio("theme", c.theme); App.play(["v_th_" + c.theme]); }
    else if (c.cmd === "back") { if (current !== "home") { window.history.back(); } App.vibrate(40); }
    else if (c.cmd === "callContact") {
      if (!S.contact) { openSos(); App.play(["v_nocontact"]); return; }
      App.play(["v_calling"], { onend: function () { location.href = "tel:" + S.contact; } });
    } else App.vibrate(40);      // “yop”: oynalar allaqachon yopildi
  }

  function bindRadios(name, key) {
    $$('input[name="' + name + '"]').forEach(function (r) {
      r.checked = String(S[key]) === r.value;
      r.addEventListener("change", function () { if (r.checked) { S[key] = r.value; persist(); } });
    });
  }
  bindRadios("theme", "theme");
  bindRadios("ts", "textScale");
  matchMedia("(prefers-color-scheme: light)").addEventListener("change", applySettings);
  applySettings();

  /* ============================ Tarix ============================ */
  var KIND = {
    hand:   { label: "Qoʻlda", icon: "i-hand", tone: "" },
    read:   { label: "Matn",  icon: "i-read", tone: "" },
    object: { label: "Buyum", icon: "i-eye",  tone: "tone-danger" },
    color:  { label: "Rang",  icon: "i-drop", tone: "tone-signal" },
    nav:    { label: "Yoʻl",  icon: "i-walk", tone: "tone-success" }
  };
  var history = load("kz-history", []);
  var filter = "all";
  App.on(function (ev) {
    if (ev.type === "sos") return openSos();
    if (ev.type === "command") { if (!ob.hidden) finishOnboarding(); $$("dialog[open]").forEach(function (d) { d.close(); }); return; }
    if (ev.type === "go") { location.hash = ev.view === "home" ? "#/" : "#/" + ev.view; return; }
    if (ev.type === "ui") return uiCommand(ev.cmd);
    if (ev.type === "voice") return paintVoice(ev);
    if (ev.type === "voice-setting") { S.voice = ev.on; voiceSw.checked = ev.on; persist(); return; }
    if (ev.type === "toast") return toast(ev.text, ev.tone);
    if (ev.type === "error" && ev.reason === "load") return toast("SI modelini yuklab boʻlmadi. Internetni tekshiring.", "danger", { label: "Sozlamalar", run: function () { location.hash = "#/settings"; } });
    if (ev.type !== "result" || !S.history || !KIND[ev.kind]) return;
    var top = history[0];
    if (top && top.kind === ev.kind && top.text === ev.text && ev.at - top.at < 30000) return;   // takrorni yozmaymiz
    history.unshift({ id: ev.at + "-" + Math.random().toString(36).slice(2, 6), kind: ev.kind, text: ev.text, at: ev.at });
    if (history.length > 150) history.length = 150;
    save("kz-history", history);
    $("#result-meta").textContent = KIND[ev.kind].label + " · hozir";
    if (current === "history") renderHistory();
  });

  function dayLabel(ts) {
    var d = new Date(ts), now = new Date();
    var day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (day === today) return "Bugun";
    if (day === today - 864e5) return "Kecha";
    var M = ["yanvar", "fevral", "mart", "aprel", "may", "iyun", "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr"];
    return d.getDate() + "-" + M[d.getMonth()];
  }
  function timeLabel(ts) { var d = new Date(ts); return ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2); }

  var listEl = $("#history-list"), emptyEl = $("#history-empty"), clearBtn = $("#history-clear");
  function renderHistory() {
    var items = history.filter(function (h) { return filter === "all" || h.kind === filter; });
    clearBtn.disabled = !history.length;
    if (!items.length) {
      listEl.innerHTML = ""; emptyEl.hidden = false;
      var filtered = history.length && filter !== "all";
      $("#history-empty-title").textContent = filtered ? "Bu turda natija yoʻq" : (S.history ? "Hali hech narsa yoʻq" : "Tarix oʻchirilgan");
      $("#history-empty-text").textContent = filtered ? "Boshqa turni tanlang yoki yangi amal bajaring."
        : S.history ? "Oʻqilgan matnlar, tanilgan buyumlar va yoʻl ogohlantirishlari shu yerda saqlanadi."
        : "Sozlamalarda “Tarixni saqlash”ni yoqsangiz, natijalar shu yerda koʻrinadi.";
      return;
    }
    emptyEl.hidden = true;
    var groups = [], map = {};
    items.forEach(function (h) { var k = dayLabel(h.at); if (!map[k]) { map[k] = []; groups.push(k); } map[k].push(h); });
    listEl.innerHTML = groups.map(function (g) {
      return '<section class="history-group"><h2 class="t-overline">' + g + '</h2><ul class="list">' + map[g].map(function (h) {
        var k = KIND[h.kind];
        return '<li><div class="list-item history-item" data-id="' + h.id + '">' +
          '<span class="list-icon ' + k.tone + '">' + icon(k.icon) + '</span>' +
          '<div class="list-body"><p class="history-text">' + esc(h.text) + '</p><p class="list-sub">' + k.label + " · " + timeLabel(h.at) + '</p></div>' +
          '<div class="history-actions">' +
            '<button class="icon-btn" data-act="say" aria-label="Eshitish: ' + esc(h.text.slice(0, 60)) + '">' + icon("i-play") + '</button>' +
            '<button class="icon-btn" data-act="del" aria-label="Oʻchirish">' + icon("i-close") + '</button>' +
          '</div></div></li>';
      }).join("") + '</ul></section>';
    }).join("");
  }
  listEl.addEventListener("click", function (e) {
    var b = e.target.closest("button[data-act]"); if (!b) return;
    var id = b.closest("[data-id]").getAttribute("data-id");
    var idx = history.findIndex(function (h) { return h.id === id; }); if (idx < 0) return;
    var item = history[idx];
    if (b.getAttribute("data-act") === "say") {
      App.speakText(item.text);
    } else {
      history.splice(idx, 1); save("kz-history", history); renderHistory();
      toast("Yozuv oʻchirildi", "info", { label: "Qaytarish", run: function () {
        history.splice(Math.min(idx, history.length), 0, item); save("kz-history", history); renderHistory();
      } });
    }
  });
  $$('input[name="hf"]').forEach(function (r) { r.addEventListener("change", function () { if (r.checked) { filter = r.value; renderHistory(); } }); });

  // Tasdiqlash varagʻi
  var sheet = $("#confirm-sheet");
  clearBtn.addEventListener("click", function () { if (!history.length) return; sheet.showModal(); $("#confirm-cancel").focus(); });
  $("#confirm-cancel").addEventListener("click", function () { sheet.close(); });
  sheet.addEventListener("click", function (e) { if (e.target === sheet) sheet.close(); });
  $("#confirm-ok").addEventListener("click", function () {
    var n = history.length; history = []; save("kz-history", history); sheet.close(); renderHistory();
    toast(n + " ta yozuv oʻchirildi", "success");
  });

  /* ============================ SI modellari ============================ */
  var KEYS = { object: "lib/coco/model.json", read: "lib/lang/uzb.traineddata.gz", depth: "lib/depth/midas-small-u8.onnx", info: "audio/info/i_suitcase.mp3" };
  var modelsEl = $("#models"), modelsBtn = $("#models-btn"), modelsChip = $("#models-chip"), modelsSub = $("#models-sub"), modelsProg = $("#models-progress");
  var status = { object: "idle", read: "idle", depth: "idle", info: "idle" }, downloading = false;
  function paintModels() {
    $$("#models-steps li").forEach(function (li) { li.setAttribute("data-status", status[li.getAttribute("data-step")]); });
    var done = Object.keys(status).filter(function (k) { return status[k] === "done"; }).length;
    var err = Object.keys(status).some(function (k) { return status[k] === "error"; });
    modelsProg.hidden = !downloading;
    modelsProg.firstElementChild.style.setProperty("--value", Math.max(8, done / 4 * 100) + "%");
    modelsBtn.setAttribute("data-loading", downloading ? "true" : "false");
    modelsBtn.setAttribute("aria-busy", downloading ? "true" : "false");
    var icn = $("#models-icon");
    if (done === 4) {
      modelsEl.setAttribute("data-state", "done");
      modelsChip.className = "chip chip-success"; modelsChip.textContent = "Tayyor";
      modelsSub.textContent = "Hammasi qurilmada saqlangan — internetsiz ishlaydi.";
      icn.className = "list-icon tone-success"; icn.innerHTML = icon("i-cloud-check");
      modelsBtn.hidden = true;
    } else {
      modelsBtn.hidden = false;
      icn.className = "list-icon"; icn.innerHTML = icon("i-download");
      if (err) {
        modelsChip.className = "chip chip-danger"; modelsChip.textContent = "Xato";
        modelsSub.textContent = navigator.onLine ? "Yuklashda xato boʻldi. Qayta urinib koʻring." : "Internet yoʻq. Ulanib, qayta urinib koʻring.";
        modelsBtn.lastElementChild.textContent = "Qayta urinish";
      } else if (downloading) {
        modelsChip.className = "chip chip-brand"; modelsChip.textContent = done + " / 4";
        modelsSub.textContent = "Yuklanmoqda… Ilovani yopmang.";
      } else {
        modelsChip.className = "chip"; modelsChip.textContent = done ? done + " / 4" : "Yuklanmagan";
        modelsSub.textContent = "Taxminan 55 MB. Bir marta yuklab olinadi.";
        modelsBtn.lastElementChild.textContent = "Oldindan yuklab olish";
      }
    }
  }
  function refreshModels() {
    if (!window.caches || downloading) return paintModels();
    Promise.all(Object.keys(KEYS).map(function (k) {
      return caches.match(KEYS[k], { ignoreSearch: true }).then(function (hit) { if (hit && status[k] !== "error") status[k] = "done"; });
    })).then(paintModels, paintModels);
  }
  modelsBtn.addEventListener("click", function () {
    if (downloading) return;
    if (!navigator.onLine) { toast("Internet yoʻq. Ulanib, qayta urinib koʻring.", "danger"); return; }
    downloading = true;
    var order = ["info", "object", "read", "depth"].filter(function (k) { return status[k] !== "done"; });
    order.forEach(function (k) { status[k] = "idle"; });
    paintModels();
    var chain = Promise.resolve(), failed = 0;
    order.forEach(function (k) {
      chain = chain.then(function () {
        status[k] = "loading"; paintModels();
        return App.preload[k]().then(function () { status[k] = "done"; }, function (e) { console.error(e); status[k] = "error"; failed++; }).then(paintModels);
      });
    });
    chain.then(function () {
      downloading = false; paintModels();
      if (failed) toast("Ba’zi modellar yuklanmadi", "danger");
      else { toast("Barcha modellar yuklandi — internetsiz ishlaydi", "success"); App.vibrate([60, 40, 60]); }
    });
  });

  /* ============================ Tarmoq holati ============================ */
  var netChip = $("#net-chip");
  function paintNet() {
    if (navigator.onLine) { netChip.className = "chip chip-success chip-dot"; netChip.textContent = "Tayyor"; netChip.removeAttribute("title"); }
    else { netChip.className = "chip chip-signal chip-dot"; netChip.textContent = "Oflayn"; netChip.title = "Internet yoʻq — yuklangan modellar ishlaydi"; }
  }
  window.addEventListener("online", function () { paintNet(); toast("Internet qayta ulandi", "success"); });
  window.addEventListener("offline", function () { paintNet(); toast("Internet yoʻq. Yuklangan funksiyalar ishlashda davom etadi.", "info"); });
  paintNet();

  /* ============================ Foydali ============================ */
  var toolOut = $("#tool-out");
  function toolShow(t) { toolOut.hidden = !t; toolOut.textContent = t || ""; }
  $("#tool-time").addEventListener("click", function () { toolShow(App.sayTime()); });
  $("#tool-tip").addEventListener("click", function () { App.sayTip().then(function (t) { toolShow(t ? t.text : "Maʼlumot yuklanmadi. Qayta urinib koʻring."); }); });
  $("#tool-light").addEventListener("click", function () {
    if (App.isBusy()) return;
    toolShow("Yorugʻlik oʻlchanmoqda…");
    App.run("light").then(function () { toolShow($("#result").textContent); });
  });

  var sos = $("#sos-sheet"), sosLink = $("#sos-contact"), sosInput = $("#sos-input"), sosErr = $("#sos-err");
  function paintContact() { sosLink.hidden = !S.contact; if (S.contact) { sosLink.href = "tel:" + S.contact; sosInput.value = S.contact; } else { sosLink.removeAttribute("href"); } }
  function openSos() { paintContact(); sosErr.textContent = ""; sosInput.removeAttribute("aria-invalid"); if (!sos.open) sos.showModal(); $("#sos-sheet a").focus(); }
  $("#tool-sos").addEventListener("click", function () { openSos(); App.play(["sos_open"]); });
  $("#sos-close").addEventListener("click", function () { sos.close(); });
  sos.addEventListener("click", function (e) { if (e.target === sos) sos.close(); });
  sos.addEventListener("close", function () { App.stopAll(); });
  $("#sos-form").addEventListener("submit", function (e) {
    e.preventDefault();
    var n = sosInput.value.replace(/[\s()-]/g, "");
    if (n && !/^\+?\d{3,15}$/.test(n)) { sosErr.textContent = "Raqamni toʻgʻri yozing, masalan +998901234567"; sosInput.setAttribute("aria-invalid", "true"); sosInput.focus(); return; }
    sosErr.textContent = ""; sosInput.removeAttribute("aria-invalid");
    S.contact = n; persist(); paintContact();
    sosErr.textContent = ""; $("#sos-form button").textContent = "Saqlandi"; setTimeout(function () { $("#sos-form button").textContent = "Saqlash"; }, 2000);
    App.vibrate(40);
  });

  /* ------- Maʼlumotnoma ------- */
  var lib = "meds", libList = $("#lib-list"), libEmpty = $("#lib-empty"), libSearch = $("#lib-search"), libBtn = $("#lib-empty-btn");
  function plain(t) { return t.toLowerCase().replace(/[ʻʼ‘’`']/g, ""); }
  function libEntries(d) {
    if (lib === "meds") return d.meds.map(function (m) { return { name: m.name, sub: m.cat, text: m.text, ids: ["mn_" + m.id, "m_" + m.id, "med_note"], key: m.id, extra: m.aliases.join(" ") }; });
    if (lib === "items") return d.items.map(function (i) { var k = i.cls.replace(/ /g, "_"); return { name: i.name, text: i.text, ids: ["o_" + k, "i_" + k], key: k }; });
    return d.tips.map(function (t) { return { name: t.name, text: t.text, ids: [t.id], key: t.id }; });
  }
  var LIB_ICON = { meds: "i-pill", items: "i-hand", tips: "i-sparkle" }, entries = [];
  function renderLib() {
    $("#lib-note").hidden = lib !== "meds";
    if (!KZInfo.get()) libList.innerHTML = [1, 2, 3, 4].map(function () { return '<li class="list-stack" aria-hidden="true"><div class="skeleton skeleton-line" style="width:45%"></div><div class="skeleton skeleton-line" style="width:75%"></div></li>'; }).join("");
    App.loadInfo().then(function (d) {
      var q = plain(libSearch.value.trim());
      var near = lib === "meds" && q ? KZInfo.match(libSearch.value).map(function (x) { return x.med.id; }) : [];
      entries = libEntries(d).filter(function (e) { return !q || plain(e.name + " " + (e.sub || "") + " " + (e.extra || "")).indexOf(q) >= 0 || near.indexOf(e.key) >= 0; });
      libList.hidden = !entries.length; libEmpty.hidden = !!entries.length;
      $("#lib-count").textContent = q ? entries.length + " ta natija" : "";
      $("#lib-empty-title").textContent = "Topilmadi";
      $("#lib-empty-text").textContent = "“" + libSearch.value.trim() + "” boʻyicha maʼlumot yoʻq. Boshqacha yozib koʻring.";
      libBtn.firstElementChild.textContent = "Qidiruvni tozalash";
      libList.innerHTML = entries.map(function (e, i) {
        return '<li><button class="list-item lib-item" data-i="' + i + '" aria-expanded="false"><span class="list-icon">' + icon(LIB_ICON[lib]) + '</span><span class="list-body"><span class="list-title">' + esc(e.name) + '</span>' +
          (e.sub ? '<span class="list-sub">' + esc(e.sub) + '</span>' : '') + '</span><span class="lib-play">' + icon("i-play") + '</span></button><p class="lib-text" hidden>' + esc(e.text) + '</p></li>';
      }).join("");
    }, function () {
      libList.hidden = true; libEmpty.hidden = false;
      $("#lib-empty-title").textContent = "Maʼlumot yuklanmadi"; $("#lib-empty-text").textContent = "Internetni tekshirib, qayta urinib koʻring.";
      libBtn.firstElementChild.textContent = "Qayta urinish";
    });
  }
  libList.addEventListener("click", function (e) {
    var b = e.target.closest(".lib-item"); if (!b) return;
    var open = b.getAttribute("aria-expanded") === "true";
    $$(".lib-item[aria-expanded=true]", libList).forEach(function (x) { x.setAttribute("aria-expanded", "false"); x.nextElementSibling.hidden = true; });
    if (open) return App.stopAll();
    b.setAttribute("aria-expanded", "true"); b.nextElementSibling.hidden = false;
    App.vibrate(30); App.play(entries[+b.getAttribute("data-i")].ids);
  });
  libSearch.addEventListener("input", renderLib);
  libBtn.addEventListener("click", function () { libSearch.value = ""; renderLib(); libSearch.focus(); });
  $$('input[name="lib"]').forEach(function (r) { r.addEventListener("change", function () { if (r.checked) { lib = r.value; libSearch.value = ""; App.stopAll(); renderLib(); } }); });

  /* ============================ Yordam ============================ */
  $("#help-listen").addEventListener("click", function () { App.play(["help"]); });

  /* ============================ Tanishtiruv ============================ */
  var ob = $("#onboarding"), step = 0, slides = $$(".ob-slide"), dots = $$(".ob-dot");
  var nextBtn = $("#ob-next"), nextLbl = $("#ob-next-label");
  var LABELS = ["Boshlash va tinglash", "Davom etish", "Kameraga ruxsat berish"], camDenied = false;
  function goStep(n) {
    step = n;
    slides.forEach(function (s, i) { s.hidden = i !== n; });
    dots.forEach(function (d, i) { d.setAttribute("aria-selected", i === n ? "true" : "false"); });
    ob.setAttribute("aria-labelledby", "ob-title-" + (n + 1));
    nextLbl.textContent = n === 2 && camDenied ? "Ruxsatsiz davom etish" : LABELS[n];
    var h = slides[n].querySelector("h1"); h.setAttribute("tabindex", "-1"); h.focus({ preventScroll: true });
  }
  function finishOnboarding() {
    try { localStorage.setItem("kz-welcomed", "1"); } catch (e) {}
    ob.hidden = true; document.body.style.overflow = "";
    $("#shell").removeAttribute("inert");
    var first = $("#btn-nav"); if (first) first.focus({ preventScroll: true });
  }
  function openOnboarding() {
    ob.hidden = false; document.body.style.overflow = "hidden";
    $("#shell").setAttribute("inert", "");
    $("#ob-cam-status").hidden = true; camDenied = false;
    goStep(0);
  }
  nextBtn.addEventListener("click", function () {
    if (step === 0) { App.play(["welcome"]); goStep(1); return; }
    if (step === 1) { goStep(2); return; }
    // 3-qadam: kameraga ruxsat soʻrash — real soʻrov, rad etilsa holat koʻrsatiladi
    if (camDenied) { App.stopAll(); finishOnboarding(); return; }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { finishOnboarding(); return; }
    nextBtn.setAttribute("data-loading", "true");
    navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false }).then(function (s) {
      s.getTracks().forEach(function (t) { t.stop(); });
      nextBtn.removeAttribute("data-loading");
      finishOnboarding(); toast("Tayyor! Amalni tanlang.", "success"); App.vibrate([60, 40, 60]);
    }).catch(function (e) {
      nextBtn.removeAttribute("data-loading");
      $("#ob-cam-status").hidden = false; App.play(["cam_denied"]);
      camDenied = true; nextLbl.textContent = "Ruxsatsiz davom etish";
    });
  });
  $("#ob-skip").addEventListener("click", function () { App.stopAll(); finishOnboarding(); });
  dots.forEach(function (d) { d.addEventListener("click", function () { goStep(+d.getAttribute("data-go")); }); });
  ob.addEventListener("keydown", function (e) {
    if (e.key === "ArrowRight" && step < 2) goStep(step + 1);
    else if (e.key === "ArrowLeft" && step > 0) goStep(step - 1);
  });
  $("#set-replay-intro").addEventListener("click", openOnboarding);

  /* ============================ Ishga tushirish ============================ */
  route();
  var welcomed = false; try { welcomed = !!localStorage.getItem("kz-welcomed"); } catch (e) {}
  if (!welcomed) openOnboarding();
  if (S.voice) App.setHands(true, true);      // oldin yoqilgan boʻlsa — ilova ochilishi bilan tinglaydi

  window.KZUI = { toast: toast, route: route, history: function () { return history; } };
})();
