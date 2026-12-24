(function () {
  "use strict";

  function abs(p) { return new URL(p, location.href).href; }
  var LIBS = { tesseract: "lib/tesseract.min.js", tf: "lib/tf.min.js", coco: "lib/coco-ssd.min.js" };

  var video = document.getElementById("video");
  var canvas = document.getElementById("canvas");
  var overlay = document.getElementById("overlay");
  var busyEl = document.getElementById("busy");
  var resultEl = document.getElementById("result");
  var micBtn = document.getElementById("btn-mic");
  var navBtn = document.getElementById("btn-nav");
  var navBadge = document.getElementById("nav-badge");
  var cameraEl = document.getElementById("camera");
  var busyLabel = document.getElementById("busy-label");
  var navSub = document.getElementById("nav-sub");
  var copyBtn = document.getElementById("btn-copy");

  /* Sozlamalar (ui.js oʻzgartiradi) */
  var settings = { vibrate: true, rate: 1 };
  /* Natija tinglovchilari (tarix, UI) */
  var listeners = [], currentKind = null;
  function emit(ev) { listeners.forEach(function (fn) { try { fn(ev); } catch (e) { console.error(e); } }); }
  var stream = null, busy = false, ocrWorker = null, cocoModel = null;
  var last = { ids: null, text: resultEl.textContent };

  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } }
  function loadScript(src) {
    return new Promise(function (res, rej) {
      if (document.querySelector('script[src="' + src + '"]')) return res();
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = function () { rej(new Error("load " + src)); };
      document.head.appendChild(s);
    });
  }
  function vibrate(p) { if (!settings.vibrate) return; try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  var BUSY_LABEL = { read: "Matn oʻqilmoqda…", object: "Buyumlar aniqlanmoqda…", color: "Rang aniqlanmoqda…", hand: "Qoʻldagi narsa tekshirilmoqda…", light: "Yorugʻlik oʻlchanmoqda…" };
  function setBusy(on, mode) {
    busy = on; busyEl.hidden = !on;
    if (on) busyLabel.textContent = BUSY_LABEL[mode] || "Ishlanmoqda…";
    cameraEl.setAttribute("aria-busy", on ? "true" : "false");
    document.querySelectorAll(".act[data-mode]").forEach(function (b) {
      b.disabled = on;
      b.classList.toggle("is-running", on && b.getAttribute("data-mode") === mode);
    });
    navBtn.disabled = on;   // amal tugaguncha yoʻl rejimi kutadi (ekran oʻquvchi “faol emas” deydi)
  }
  function camState(st) { cameraEl.setAttribute("data-state", st); }
  function show(text, kind) {
    resultEl.textContent = text;
    resultEl.classList.remove("is-empty");
    resultEl.classList.remove("is-updated"); void resultEl.offsetWidth; resultEl.classList.add("is-updated");
    if (copyBtn) copyBtn.disabled = !text;
    if (kind) emit({ type: "result", kind: kind, text: text, at: Date.now() });
  }

  /* =====================================================================
     OVOZ 1: oldindan yozib olingan ravon oʻzbekcha iboralar (Madina ovozi)
     ===================================================================== */
  var PHRASES = {};
  fetch("audio/phrases.json").then(function (r) { return r.json(); }).then(function (j) { Object.assign(PHRASES, j); }).catch(function () {});
  // Maʼlumotnoma matnlari (ovoz fayllari audio/info/ ichida)
  var INFO_IDS = {};
  function loadInfo() {
    return KZInfo.load().then(function (d) {
      if (INFO_IDS.ready) return d;
      function add(id, t) { PHRASES[id] = t; INFO_IDS[id] = 1; }
      d.meds.forEach(function (m) { add("mn_" + m.id, m.name + "."); add("m_" + m.id, m.text); });
      d.items.forEach(function (i) { add("i_" + i.cls.replace(/ /g, "_"), i.text); });
      d.tips.forEach(function (t) { add(t.id, t.text); });
      INFO_IDS.ready = 1;
      return d;
    });
  }
  loadInfo().catch(function () {});
  var clipCache = {};
  var queue = [], playing = null, onQueueEnd = null, speakingUntil = 0;

  function clip(id) {
    if (!clipCache[id]) { var a = new Audio("audio/" + (INFO_IDS[id] ? "info/" : "") + id + ".mp3"); a.preload = "auto"; clipCache[id] = a; }
    return clipCache[id];
  }
  function textOf(ids) {
    return ids.map(function (id, k) { var t = id.tts || PHRASES[id] || ""; return (/^o_/.test(id) && /^(i_|c_)/.test(ids[k + 1] || "")) || ids[k + 1] === "t_today" && !/\.$/.test(t) ? t + "." : t; }).join(" ").replace(/\s+/g, " ").replace(/ ([.,!?])/g, "$1").trim();
  }
  // Navbat raqami: bekor qilingan ovozning kechikkan “tugadi” hodisasi yangi navbatga aralashmasin
  var gen = 0, speaking = false;
  function setSpeaking(on) { if (speaking === on) return; speaking = on; if (on) listenStop(); voiceSync(); }   // oʻz ovozimiz hech qachon buyruq boʻlib tushmasin
  function stopAll() {
    gen++; speaking = false;
    queue = [];
    if (playing) { playing.pause(); playing.onended = playing.onerror = null; playing = null; }
    if (synth) synth.cancel();
    var cb = onQueueEnd; onQueueEnd = null; speakingUntil = 0;
    return cb;
  }
  function playNext() {
    if (!queue.length) {
      playing = null; speakingUntil = 0; setSpeaking(false);
      var cb = onQueueEnd; onQueueEnd = null; if (cb) cb();
      return;
    }
    var id = queue.shift(), g = gen;
    function next() { if (g === gen) { g = -1; playNext(); } }
    if (id.tts) { playing = null; return speakTTS(id.tts, next); }   // navbat ichidagi dinamik matn
    var a = clip(id);
    playing = a;
    try { a.currentTime = 0; } catch (e) {}
    a.onended = next;
    a.playbackRate = settings.rate;
    a.onerror = function () { if (g === gen) speakTTS(PHRASES[id] || "", next); };
    var p = a.play();
    if (p && p.catch) p.catch(function () { if (g === gen) speakTTS(PHRASES[id] || "", next); });
  }
  // ids — iboralar roʻyxati; opts.text — ekranga chiqadigan matn; opts.onend — tugaganda
  function play(ids, opts) {
    opts = opts || {};
    stopAll();
    var text = opts.text || textOf(ids);
    show(text, opts.noRepeat || opts.replay ? null : (opts.kind !== undefined ? opts.kind : currentKind));
    if (!opts.noRepeat) last = { ids: ids.slice(), text: text };
    queue = ids.slice(); onQueueEnd = opts.onend || null;
    speakingUntil = Date.now() + 60000;
    setSpeaking(true);
    playNext();
  }
  // oldindan yuklab qoʻyish
  ["d0","d1","d2","d3","d4","d5","s_center","s_left","s_right","a_stop","a_go_left","a_go_right","a_clear","a_careful","o_person","o_car","o_bicycle","o_chair"].forEach(clip);

  /* =====================================================================
     OVOZ 2: oʻqilgan matn uchun qurilma ovozi (oʻzbekcha boʻlmasa — turkcha
     ovoz bilan oʻzbekcha talaffuzga yaqinlashtirib oʻqiladi)
     ===================================================================== */
  var synth = window.speechSynthesis, voices = [];
  function loadVoices() { voices = synth ? synth.getVoices() : []; }
  if (synth) { loadVoices(); synth.onvoiceschanged = loadVoices; }
  function findVoice(prefs) {
    for (var i = 0; i < prefs.length; i++)
      for (var j = 0; j < voices.length; j++)
        if ((voices[j].lang || "").toLowerCase().replace("_", "-").indexOf(prefs[i]) === 0) return voices[j];
    return null;
  }
  var CYR = { "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"yo","ж":"j","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"x","ц":"ts","ч":"ch","ш":"sh","щ":"sh","ъ":"ʼ","ы":"i","ь":"","э":"e","ю":"yu","я":"ya","ў":"oʻ","қ":"q","ғ":"gʻ","ҳ":"h" };
  function cyrToLat(t) {
    return t.replace(/[А-яЁёЎўҚқҒғҲҳ]/g, function (ch) {
      var lo = ch.toLowerCase(), r = CYR[lo]; if (r === undefined) return ch;
      return ch === lo ? r : r.charAt(0).toUpperCase() + r.slice(1);
    });
  }
  // Oʻzbek lotin yozuvini turkcha ovoz toʻgʻri talaffuz qiladigan shaklga keltirish
  function uzForTurkish(t) {
    return cyrToLat(t)
      .replace(/([OoGg])[ʻ‘'`ʼ’]/g, "$1")
      .replace(/sh/g, "ş").replace(/Sh|SH/g, "Ş")
      .replace(/ch/g, "ç").replace(/Ch|CH/g, "Ç")
      .replace(/ng/g, "ng")
      .replace(/x/g, "h").replace(/X/g, "H")
      .replace(/q/g, "k").replace(/Q/g, "K")
      .replace(/j/g, "c").replace(/J/g, "C")
      .replace(/[ʻʼ‘’`']/g, "");
  }
  function speakTTS(text, onend) {
    if (!synth || !text) { if (onend) setTimeout(onend, 50); return; }
    var v = findVoice(["uz"]), t = text;
    if (!v) { var tr = findVoice(["tr"]); if (tr) { v = tr; t = uzForTurkish(text); } else v = findVoice(["kk", "az", "ru"]); }
    var u = new SpeechSynthesisUtterance(t.replace(/[ʻʼ‘’`]/g, "'"));
    u.lang = v ? v.lang : "uz-UZ"; if (v) u.voice = v;
    u.rate = 0.92 * settings.rate;
    u.onend = u.onerror = function () { if (onend) onend(); };
    synth.speak(u);
  }
  function sayText(text, kind) {
    stopAll(); show(text, kind === undefined ? currentKind : kind); last = { ids: null, text: text };
    speakingUntil = Date.now() + 60000;
    var g = gen; setSpeaking(true);
    speakTTS(text, function () { if (g === gen) { speakingUntil = 0; setSpeaking(false); } });
  }
  function repeat() { if (last.ids) play(last.ids, { text: last.text, replay: true }); else sayText(last.text, null); }

  /* ========================== Kamera ========================== */
  function startCamera() {
    if (stream) return Promise.resolve();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return Promise.reject(new Error("nocam"));
    return navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false
    }).then(function (s) {
      stream = s; video.srcObject = s; camState("live");
      return video.play();
    }).then(function () {
      return new Promise(function (r) { if (video.videoWidth) r(); else video.onloadedmetadata = function () { r(); }; });
    }).then(function () { return new Promise(function (r) { setTimeout(r, 400); }); });
  }
  function grab(maxW) {
    var w = video.videoWidth, h = video.videoHeight, k = Math.min(1, (maxW || 1600) / w);
    canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  function loadCoco(silent) {
    if (cocoModel) return Promise.resolve(cocoModel);
    if (!silent) play(["load_obj"], { noRepeat: true });
    return loadScript(LIBS.tf).then(function () { return loadScript(LIBS.coco); }).then(function () {
      return cocoSsd.load({ base: "lite_mobilenet_v2", modelUrl: abs("lib/coco/model.json") });
    }).then(function (m) { cocoModel = m; return m; });
  }
  function objId(cls) { return "o_" + cls.replace(/ /g, "_"); }

  /* ===================== 1. Matnni oʻqish ===================== */
  var ocrLoading = null;
  function loadOcr(silent) {
    if (ocrWorker) return Promise.resolve(ocrWorker);
    if (!ocrLoading) ocrLoading = loadScript(LIBS.tesseract).then(function () {
      if (!silent) play(["load_ocr"], { noRepeat: true });
      return Tesseract.createWorker(["uzb", "uzb_cyrl"], 1, {
        workerPath: abs("lib/worker.min.js"), corePath: abs("lib/core"), langPath: abs("lib/lang"), gzip: true
      });
    }).then(function (w) { ocrWorker = w; return w; }, function (e) { ocrLoading = null; throw e; });
    else if (!silent) play(["load_ocr"], { noRepeat: true });
    return ocrLoading;
  }
  // Avval sahifani avtomatik boʻlish rejimi (3): qatorlar tushib qolmaydi. Hech narsa chiqmasa — bitta blok rejimi (6)
  function recognize(img) {
    function go(mode) { return ocrWorker.setParameters({ tessedit_pageseg_mode: mode }).then(function () { return ocrWorker.recognize(img); }); }
    return go("3").then(function (r) { return (r.data.text || "").trim().length >= 3 ? r : go("6"); });
  }
  function readText() {
    return loadOcr(false).then(function () {
      if (!playing) play(["reading"], { noRepeat: true });
      return recognize(grab(1800));
    }).then(function (r) {
      var lines = (r.data.lines || [])
        .filter(function (l) { return l.confidence > 45 && /[A-Za-zА-яЁёЎўҚқҒғҲҳ]{2,}/.test(l.text); })
        .map(function (l) { return l.text.trim(); });
      var text = lines.join(" ").replace(/\s+/g, " ").trim();
      if (text.length < 3) return play(["no_text"], { kind: null });
      vibrate(80);
      sayText(text);
    });
  }

  /* ===================== 2. Bu nima? ===================== */
  var NUM = { 2: "n2", 3: "n3", 4: "n4" };
  function sideOf(cx) { return cx < 0.36 ? "s_left" : cx > 0.64 ? "s_right" : "s_center"; }
  function describeObjects() {
    return loadCoco().then(function (m) { return m.detect(grab(640), 15, 0.5); }).then(function (preds) {
      if (!preds.length) return play(["no_obj"], { kind: null });
      var W = canvas.width, groups = {}, order = [];
      preds.forEach(function (p) {
        var side = sideOf((p.bbox[0] + p.bbox[2] / 2) / W), key = p.class + "|" + side;
        if (!groups[key]) { groups[key] = { cls: p.class, side: side, n: 0, score: 0 }; order.push(key); }
        groups[key].n++; groups[key].score = Math.max(groups[key].score, p.score);
      });
      var list = order.map(function (k) { return groups[k]; }).sort(function (a, b) { return b.score - a.score; }).slice(0, 4);
      var ids = [];
      list.forEach(function (g) {
        if (g.n > 1) ids.push(NUM[g.n] || "n5");
        ids.push(objId(g.cls), g.side);
      });
      vibrate(80);
      play(ids);
    });
  }

  /* ===================== 3. Rang ===================== */
  function colorIds(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min, h = 0, s = 0;
    if (d) {
      s = d / (1 - Math.abs(2 * l - 1));
      h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
      h = (h * 60 + 360) % 360;
    }
    if (l < 0.12) return ["c_black"];
    if (s < 0.14) return l > 0.85 ? ["c_white"] : l > 0.6 ? ["c_light", "c_gray"] : l > 0.3 ? ["c_gray"] : ["c_dark", "c_gray"];
    var c;
    if (h < 12 || h >= 345) c = l > 0.7 ? "c_pink" : "c_red";
    else if (h < 40) c = l < 0.4 ? "c_brown" : "c_orange";
    else if (h < 68) c = l < 0.35 ? "c_olive" : "c_yellow";
    else if (h < 160) c = "c_green";
    else if (h < 195) c = "c_cyan";
    else if (h < 250) c = "c_blue";
    else if (h < 290) c = "c_purple";
    else c = "c_pink";
    var pre = l > 0.72 ? ["c_light"] : (l < 0.28 && c !== "c_brown" && c !== "c_olive") ? ["c_dark"] : [];
    return pre.concat([c]);
  }
  function detectColor() {
    var c = grab(400), ctx = c.getContext("2d");
    var sz = Math.round(Math.min(c.width, c.height) * 0.16);
    var d = ctx.getImageData((c.width - sz) >> 1, (c.height - sz) >> 1, sz, sz).data;
    var r = 0, g = 0, b = 0, n = d.length / 4;
    for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    vibrate(60);
    play(["c_prefix"].concat(colorIds(r / n, g / n, b / n)));
    return Promise.resolve();
  }

  /* =====================================================================
     4. QOʻLIMDA NIMA? — dori qutisi yoki buyum haqida maʼlumot
     ===================================================================== */
  function numIds(n) { return n > 10 && n % 10 ? ["q" + (n - n % 10), "q" + n % 10] : ["q" + n]; }
  function ordIds(n) { return n > 10 && n % 10 ? ["q" + (n - n % 10), "r" + n % 10] : ["r" + n]; }
  function medIds(m) { return ["mn_" + m.id, "m_" + m.id]; }
  function cleanLines(data) {
    return (data.lines || []).filter(function (l) { return l.confidence > 45 && /[A-Za-zА-яЁёЎўҚқҒғҲҳ]{2,}/.test(l.text); })
      .map(function (l) { return l.text.trim(); }).join(" ").replace(/\s+/g, " ").trim();
  }
  // Oʻqilgan matn va tanilgan buyumlardan javob tuzish (kamerasiz ham sinash mumkin)
  function handAnswer(raw, clean, held, colors) {
    var found = KZInfo.match(raw), exp = KZInfo.expiry(raw), medish = found.length || KZInfo.looksLikeMedicine(raw), ids;
    if (medish) {
      if (found.length === 1) {
        ids = [found[0].exact ? "med_found" : "med_maybe"].concat(medIds(found[0].med));
        if (KZInfo.hasOther(raw)) ids.push("med_combo");
      } else if (found.length) {
        ids = ["med_multi"].concat(found.slice(0, 4).map(function (f) { return "mn_" + f.med.id; }));
      } else ids = ["med_unknown", { tts: clean || raw.replace(/\s+/g, " ").trim() }];
      if (exp) {
        var ex = ["exp_pre", "q_2000"].concat(ordIds(exp.year - 2000), ["t_year", "mo" + exp.month]);
        ids = exp.past ? ["exp_past"].concat(ex, ids) : ids.concat(ex);   // muddati oʻtgan boʻlsa — eng avval shu aytiladi
      }
      return ids.concat(found.length ? ["med_note"] : []);
    }
    if (held) return ["i_prefix", objId(held.cls)].concat(colors && !/^(cup|bowl|bottle|wine glass)$/.test(held.cls) ? ["c_prefix"].concat(colors) : [], ["i_" + held.cls.replace(/ /g, "_")]);
    if (clean.length >= 3) return ["i_text", { tts: clean }];
    return ["i_none"];
  }
  function heldObject(preds, W, H) {
    var best = null, bs = 0;
    preds.forEach(function (p) {
      var area = p.bbox[2] * p.bbox[3] / (W * H), cx = (p.bbox[0] + p.bbox[2] / 2) / W, cy = (p.bbox[1] + p.bbox[3] / 2) / H;
      if (!KZInfo.item(p.class) || area < 0.03) return;
      var s = p.score * Math.sqrt(area) * (1 - Math.min(0.8, Math.hypot(cx - 0.5, cy - 0.5)));
      if (s > bs) { bs = s; best = { cls: p.class, bbox: p.bbox }; }
    });
    return best;
  }
  function meanColor(c, x, y, w, h) {
    x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y));
    var d = c.getContext("2d").getImageData(x, y, Math.max(1, Math.round(w)), Math.max(1, Math.round(h))).data, r = 0, g = 0, b = 0, n = d.length / 4;
    for (var i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
    return [r / n, g / n, b / n];
  }
  function copyCanvas(c) { var k = document.createElement("canvas"); k.width = c.width; k.height = c.height; k.getContext("2d").drawImage(c, 0, 0); return k; }
  function handInfo() {
    play(ocrWorker ? ["hand_look"] : ["hand_look", "load_ocr"], { noRepeat: true });
    var big, small, preds = [], ocr = { text: "", lines: [] }, fails = 0;
    return loadInfo().catch(function () { throw new Error("load info"); }).then(function () {
      // Modellar tayyor boʻlgach suratga olamiz: foydalanuvchi buyumni toʻgʻrilab ulguradi
      return Promise.all([loadCoco(true).catch(function (e) { console.error(e); fails++; }), loadOcr(true).catch(function (e) { console.error(e); fails++; })]);
    }).then(function () {
      if (fails === 2) throw new Error("load models");
      big = copyCanvas(grab(1800)); small = copyCanvas(grab(640));
      return cocoModel ? cocoModel.detect(small, 15, 0.45).then(function (p) { preds = p; }) : null;
    }).then(function () {
      return ocrWorker ? recognize(big).then(function (r) { ocr = r.data; }) : null;
    }).then(function () {
      var held = heldObject(preds, small.width, small.height), colors = null;
      if (held) { var b = held.bbox, m = meanColor(small, b[0] + b[2] * 0.35, b[1] + b[3] * 0.35, b[2] * 0.3, b[3] * 0.3); colors = colorIds(m[0], m[1], m[2]); }
      var ids = handAnswer(ocr.text || "", cleanLines(ocr), held, colors);
      vibrate(ids[0] === "i_none" ? 40 : [80, 50, 80]);
      play(ids, ids[0] === "i_none" ? { kind: null } : {});
    });
  }

  /* ================= 5. Yorugʻlik, soat, maslahat ================= */
  function lightIds(px, W, H) {
    var l = 0, r = 0, t = 0, nl = 0, nr = 0, third = W / 3;
    for (var y = 0; y < H; y++) for (var x = 0; x < W; x++) {
      var i = (y * W + x) * 4, v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      t += v; if (x < third) { l += v; nl++; } else if (x >= 2 * third) { r += v; nr++; }
    }
    t /= W * H; l /= nl; r /= nr;
    var ids = [t < 35 ? "l_dark" : t < 90 ? "l_dim" : "l_bright"];
    if (Math.abs(l - r) > 25 && Math.max(l, r) > 1.4 * Math.min(l, r)) ids.push(l > r ? "l_left" : "l_right");
    return ids;
  }
  function detectLight() {
    var c = grab(120), d = c.getContext("2d").getImageData(0, 0, c.width, c.height);
    vibrate(40); play(lightIds(d.data, c.width, c.height), { kind: null });
    return Promise.resolve();
  }
  function timeIds(d) {
    var ids = ["t_now"].concat(numIds(d.getHours()));
    if (d.getMinutes()) ids = ids.concat(numIds(d.getMinutes()), ["t_min"]);
    return ids.concat(["t_today", "wd" + d.getDay()], ordIds(d.getDate()), ["mo" + (d.getMonth() + 1)]);
  }
  function sayTime() { play(timeIds(new Date()), { kind: null }); return textOf(last.ids); }
  function sayTip() {
    return loadInfo().then(function (d) {
      var i = (+store("kz-tip") || 0) % d.tips.length; store("kz-tip", String(i + 1));
      play([d.tips[i].id], { kind: null }); return d.tips[i];
    }, function () { play(["no_data"], { kind: null }); });
  }

  /* =====================================================================
     6. YOʻLDA YORDAM — yurib ketayotganda toʻsiqlarni aytish
     ===================================================================== */
  // Taxminiy haqiqiy balandlik (metr) — masofani hisoblash uchun
  var HEIGHT = { person: 1.65, bicycle: 1.0, car: 1.5, motorcycle: 1.1, bus: 3.0, truck: 3.0, train: 3.5,
    "traffic light": 0.9, "fire hydrant": 0.7, "stop sign": 0.75, "parking meter": 1.3, bench: 0.85,
    dog: 0.55, cat: 0.3, horse: 1.6, cow: 1.4, sheep: 0.8, chair: 0.9, couch: 0.85, bed: 0.6,
    "dining table": 0.75, "potted plant": 0.6, suitcase: 0.65, backpack: 0.5, umbrella: 0.9,
    toilet: 0.75, refrigerator: 1.7, tv: 0.6, sink: 0.85, oven: 0.85 };
  // Yoʻlda ahamiyatsiz kichik buyumlar
  var IGNORE = { fork: 1, knife: 1, spoon: 1, cup: 1, "wine glass": 1, "cell phone": 1, mouse: 1, remote: 1,
    toothbrush: 1, "hair drier": 1, scissors: 1, book: 1, banana: 1, apple: 1, orange: 1, sandwich: 1,
    broccoli: 1, carrot: 1, "hot dog": 1, pizza: 1, donut: 1, cake: 1, tie: 1, clock: 1, vase: 1, keyboard: 1, laptop: 1,
    // koʻchada deyarli uchramaydigan, koʻpincha xato taniladigan sinflar
    airplane: 1, kite: 1, frisbee: 1, skis: 1, snowboard: 1, surfboard: 1, elephant: 1, bear: 1, zebra: 1, giraffe: 1,
    "sports ball": 1, "baseball bat": 1, "baseball glove": 1, "tennis racket": 1, boat: 1, "teddy bear": 1 };

  var nav = { on: false, timer: null, lastKey: "", lastAt: 0, lastObstacleAt: 0, saidClear: true, wake: null, frames: {} };

  function estimateMeters(p, W, H) {
    var hFrac = p.bbox[3] / H, wFrac = p.bbox[2] / W;
    var bottomCut = (p.bbox[1] + p.bbox[3]) > H * 0.97;            // pastki chetga tegib turibdi
    if (hFrac > 0.75 || wFrac > 0.7 || (bottomCut && hFrac > 0.55)) return 0.7;
    var realH = HEIGHT[p.class] || 0.8;
    var vfov = (H >= W ? 64 : 48) * Math.PI / 180;               // telefon kamerasining taxminiy koʻrish burchagi
    var f = (H / 2) / Math.tan(vfov / 2);
    return realH * f / Math.max(p.bbox[3], 1);
  }
  function distId(m) { return m < 1 ? "d0" : m < 1.6 ? "d1" : m < 2.6 ? "d2" : m < 3.6 ? "d3" : m < 4.8 ? "d4" : "d5"; }

  function drawBoxes(list, W, H) {
    var r = overlay.getBoundingClientRect();
    overlay.width = r.width; overlay.height = r.height;
    var ctx = overlay.getContext("2d"); ctx.clearRect(0, 0, r.width, r.height);
    // video object-fit: cover — koordinatalarni moslash
    var k = Math.max(r.width / W, r.height / H), ox = (r.width - W * k) / 2, oy = (r.height - H * k) / 2;
    list.forEach(function (o) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = o.m < 1.6 ? "#ff3b4e" : o.inPath ? "#ffe14d" : "#7dff9b";
      ctx.strokeRect(ox + o.p.bbox[0] * k, oy + o.p.bbox[1] * k, o.p.bbox[2] * k, o.p.bbox[3] * k);
    });
  }

  /* --- Telefon qiyaligi (zinapoya/chuqur masofasini hisoblash uchun) --- */
  var tilt = { pitch: null };
  window.addEventListener("deviceorientation", function (e) {
    if (e.beta == null) return;
    // tik ushlangan telefon: beta≈90 → kamera ufqqa qaragan; pastga egilsa beta kamayadi
    tilt.pitch = Math.max(-40, Math.min(85, 90 - Math.abs(e.beta)));
  });
  function askOrientation() {
    try {
      if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function")
        DeviceOrientationEvent.requestPermission().catch(function () {});
    } catch (e) {}
  }

  var depthOk = false;
  nav.hz = [];            // oxirgi 3 ta chuqurlik natijasi
  nav.hazard = null;      // barqaror xavf: {type, meters}
  nav.objMain = null;
  nav.lastTiltAt = 0;

  function objectsStep(now) {
    var c = grab(480), W = c.width, H = c.height;
    return cocoModel.detect(c, 20, 0.45).then(function (preds) {
      var objs = preds.filter(function (p) { return !IGNORE[p.class]; }).map(function (p) {
        var cx = (p.bbox[0] + p.bbox[2] / 2) / W;
        var x0 = p.bbox[0] / W, x1 = (p.bbox[0] + p.bbox[2]) / W;
        return { p: p, cx: cx, inPath: x1 > 0.3 && x0 < 0.7, side: sideOf(cx), m: estimateMeters(p, W, H) };
      });
      drawBoxes(objs, W, H);
      var seen = {};
      objs.forEach(function (o) { var k = o.p.class + "|" + o.side; seen[k] = (nav.frames[k] || 0) + 1; });
      nav.frames = seen;
      nav.stable = objs.filter(function (o) { return seen[o.p.class + "|" + o.side] >= 2 || o.m < 1.2; });
      var path = nav.stable.filter(function (o) { return o.inPath && o.m < 5; }).sort(function (a, b) { return a.m - b.m; });
      nav.objMain = path[0] || null;
    });
  }

  function depthStep(now) {
    var pitch = tilt.pitch;
    if (pitch != null && pitch < 12) {           // kamera ufqqa yoki tepaga qaragan — pol koʻrinmaydi
      nav.hz = []; nav.hazard = null;
      if (now - nav.lastTiltAt > 15000 && Date.now() > speakingUntil) { nav.lastTiltAt = now; play(["h_tilt"]); }
      return Promise.resolve();
    }
    return KZDepth.run(video, pitch == null ? 30 : pitch).then(function (res) {
      nav.hz.push(res); if (nav.hz.length > 3) nav.hz.shift();
      // ketma-ket 3 natijadan kamida 2 tasida bir xil xavf boʻlsa — ishonchli
      var counts = {};
      nav.hz.forEach(function (h) { if (h.type === "drop" || h.type === "stairs_up" || h.type === "wall") counts[h.type] = (counts[h.type] || 0) + 1; });
      var best = null;
      ["drop", "stairs_up", "wall"].forEach(function (t) { if (!best && counts[t] >= 2) best = t; });
      // yaqin pastlik — bitta kadrda koʻrinsa ham darhol ogohlantiramiz
      if (!best && res.type === "drop" && res.meters < 2.2) best = "drop";
      if (best) {
        var lastOf = null; nav.hz.forEach(function (h) { if (h.type === best) lastOf = h; });
        var maxM = best === "wall" ? 2 : 4.5;
        var m = lastOf.meters;
        // Pastlik "uzoqlashib" keta olmaydi: yaqinda yaqin koʻringan boʻlsa, oʻsha masofani saqlaymiz
        if (best === "drop" && nav.dropMem && now - nav.dropMem.at < 8000 && m > nav.dropMem.meters) m = nav.dropMem.meters;
        nav.hazard = m <= maxM ? { type: best, meters: m } : null;
        if (nav.hazard && best === "drop") nav.dropMem = { meters: m, at: now };
      } else nav.hazard = null;
      // Pastlik chetiga juda yaqinlashganda u kadrdan chiqib ketadi — xavfni bir necha soniya eslab qolamiz
      if (!nav.hazard && nav.dropMem && now - nav.dropMem.at < 6000 && nav.dropMem.meters < 2.2)
        nav.hazard = { type: "drop", meters: nav.dropMem.meters, remembered: true };
    });
  }

  function decide(now) {
    var main = nav.objMain, hz = nav.hazard, idle = Date.now() > speakingUntil, ids = null, key = "", urgent = false;
    // Xavf darajasi: pastlik eng xavfli (masofasi 0.7 ga koʻpaytirib solishtiriladi)
    var hzScore = hz ? hz.meters * (hz.type === "drop" ? 0.7 : 1) : 99;
    var obScore = main ? main.m : 99;

    if (main) {
      nav.lastObstacleAt = now;
      if (main.m < 1) vibrate([300, 80, 300]);
      else if (main.m < 1.6) vibrate(180);
      else if (main.m < 2.6 && (nav.tick = (nav.tick || 0) + 1) % 3 === 0) vibrate(70);
    }
    if (hz) {
      nav.lastObstacleAt = now;
      if (hz.type === "drop" && hz.meters < 1.8) vibrate([500, 100, 500]);
      else if (hz.meters < 1.8) vibrate([150, 80, 150]);
    }

    if (hz && hzScore <= obScore) {
      var dId = distId(hz.meters);
      urgent = hz.type === "drop" ? hz.meters < 2.6 : hz.meters < 1.8;
      key = "hz|" + hz.type + "|" + dId;
      ids = [];
      if (hz.type === "drop" && urgent) ids.push("a_stop");
      ids.push(hz.type === "drop" ? "h_drop" : hz.type === "stairs_up" ? "h_stairs_up" : "h_wall", dId);
      if (urgent && hz.type !== "stairs_up") ids.push("a_careful");
    } else if (main) {
      var dId2 = distId(main.m);
      urgent = dId2 === "d0" || dId2 === "d1";
      key = main.p.class + "|" + main.side + "|" + dId2;
      ids = [];
      if (dId2 === "d0") ids.push("a_stop");
      ids.push(objId(main.p.class), main.side, dId2);
      if (urgent) {
        var st = nav.stable || [];
        var leftBusy = st.some(function (o) { return o.cx < 0.45 && o.m < 2.6 && o !== main; });
        var rightBusy = st.some(function (o) { return o.cx > 0.55 && o.m < 2.6 && o !== main; });
        if (main.cx >= 0.5 && !leftBusy) ids.push("a_go_left");
        else if (main.cx < 0.5 && !rightBusy) ids.push("a_go_right");
        else if (!leftBusy) ids.push("a_go_left");
        else if (!rightBusy) ids.push("a_go_right");
        else ids.push("a_careful");
      }
    }

    if (ids) {
      var repeatAfter = urgent ? 3000 : 7000;
      var changed = key !== nav.lastKey;
      var hzNew = changed && hz && key.indexOf("hz|") === 0;   // yangi xavf (zinapoya/pastlik) — darhol aytiladi
      if ((changed && (idle || urgent || hzNew)) || (idle && now - nav.lastAt > repeatAfter)) {
        nav.lastKey = key; nav.lastAt = now; nav.saidClear = false;
        // Pastlik yoki zinapoyadan keyin "Yoʻl ochiq" aytilmaydi: chet kadrdan chiqib ketgan boʻlishi mumkin
        nav.hazardWarned = nav.hazardWarned || key.indexOf("hz|") === 0;
        play(ids);
      }
    } else if (!nav.saidClear && !nav.hazardWarned && now - nav.lastObstacleAt > 2500 && idle) {
      nav.saidClear = true; nav.lastKey = "";
      play(["a_clear"]);
    }
  }

  function navTick() {
    if (!nav.on) return;
    if (!cocoModel || video.readyState < 2) { nav.timer = setTimeout(navTick, 300); return; }
    var now = Date.now();
    nav.step = (nav.step || 0) + 1;
    // navbat bilan: buyumlarni tanish va chuqurlik tahlili
    var job = objectsStep(now).then(function () { return depthOk && nav.on ? depthStep(Date.now()) : null; });
    job.then(function () {
      if (!nav.on) return;
      decide(Date.now());
      nav.timer = setTimeout(navTick, 120);
    }).catch(function (e) { console.error(e); nav.timer = setTimeout(navTick, 800); });
  }

  function navStart() {
    if (busy) return;
    nav.on = true; nav.lastKey = ""; nav.lastAt = 0; nav.saidClear = true; nav.frames = {};
    nav.hz = []; nav.hazard = null; nav.objMain = null; nav.step = 0; nav.dropMem = null; nav.hazardWarned = false;
    askOrientation();
    navBtn.setAttribute("aria-pressed", "true");
    navBtn.querySelector(".nav-lbl").textContent = "Toʻxtatish";
    navSub.textContent = "Tayyorlanmoqda…";
    navBadge.hidden = false; currentKind = "nav";
    document.body.classList.add("is-nav"); voiceSync();
    document.querySelectorAll(".act[data-mode]").forEach(function (b) { b.disabled = true; });
    vibrate([100, 60, 100]);
    if (navigator.wakeLock) navigator.wakeLock.request("screen").then(function (w) { nav.wake = w; }).catch(function () {});
    var firstTime = !store("kz-nav-note");
    var depthJob = window.KZDepth ? KZDepth.load().then(function () { depthOk = true; }).catch(function (e) { console.error(e); depthOk = false; }) : Promise.resolve();
    startCamera().then(loadCoco).then(function () { return depthJob; }).then(function () {
      if (!nav.on) return;
      navSub.textContent = "Kuzatilmoqda · toʻxtatish uchun bosing";
      var ids = ["nav_on"]; if (firstTime) { ids.push("nav_note"); store("kz-nav-note", "1"); }
      play(ids, { noRepeat: true, onend: function () { speakingUntil = 0; } });
      navTick();
    }).catch(function (e) { navStop(true); handleError(e); });
  }
  function navStop(silent) {
    nav.on = false; clearTimeout(nav.timer);
    navBtn.setAttribute("aria-pressed", "false");
    navBtn.querySelector(".nav-lbl").textContent = "Yoʻlda yordam";
    navSub.textContent = "Toʻsiq, zinapoya va chuqurni aytadi";
    navBadge.hidden = true; currentKind = null;
    document.body.classList.remove("is-nav");
    overlay.getContext("2d").clearRect(0, 0, overlay.width, overlay.height);
    document.querySelectorAll(".act[data-mode]").forEach(function (b) { b.disabled = false; });
    if (nav.wake) { nav.wake.release().catch(function () {}); nav.wake = null; }
    if (!silent) { vibrate(100); play(["nav_off"], { noRepeat: true }); } else voiceSync();
  }
  navBtn.addEventListener("click", function () { nav.on ? navStop() : navStart(); });
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState === "visible" && nav.on && !nav.wake && navigator.wakeLock)
      navigator.wakeLock.request("screen").then(function (w) { nav.wake = w; }).catch(function () {});
  });

  /* ===================== Rejimlarni ishga tushirish ===================== */
  var camErrTitle = document.getElementById("cam-error-title"), camErrText = document.getElementById("cam-error-text");
  function camError(title, text) { camErrTitle.textContent = title; camErrText.textContent = text; camState("error"); }
  function handleError(e) {
    console.error(e);
    if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
      camError("Kameraga ruxsat yoʻq", "Brauzer sozlamalarida ushbu sayt uchun kameraga ruxsat bering, soʻng qayta urining.");
      play(["cam_denied"], { kind: null });
    } else if (e && (e.message === "nocam" || e.name === "NotFoundError")) {
      camError("Kamera topilmadi", "Bu qurilmada kamera yoʻq yoki boshqa ilova uni band qilgan.");
      play(["no_cam"], { kind: null });
    } else if (e && /load /.test(e.message || "")) {
      play(["load_fail"], { kind: null }); emit({ type: "error", reason: "load" });
    } else { play(["error"], { kind: null }); emit({ type: "error", reason: "other" }); }
  }
  var MODES = { read: readText, object: describeObjects, color: detectColor, hand: handInfo, light: detectLight };
  function run(mode) {
    if (busy) return Promise.resolve();
    if (nav.on) navStop(true);
    currentKind = mode;
    setBusy(true, mode);
    return startCamera().then(function () { return MODES[mode](); }).catch(handleError).then(function () { setBusy(false); });
  }
  document.querySelectorAll(".act[data-mode]").forEach(function (b) {
    b.addEventListener("click", function () { run(b.getAttribute("data-mode")); });
  });
  document.getElementById("btn-repeat").addEventListener("click", repeat);
  document.getElementById("cam-retry").addEventListener("click", function () {
    camState("idle");
    startCamera().then(function () { emit({ type: "toast", tone: "success", text: "Kamera yoqildi" }); }).catch(handleError);
  });
  if (copyBtn) copyBtn.addEventListener("click", function () {
    var t = resultEl.textContent;
    (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () {
      emit({ type: "toast", tone: "success", text: "Matn nusxalandi" }); vibrate(30);
    }, function () { emit({ type: "toast", tone: "danger", text: "Nusxa olib boʻlmadi" }); });
  });

  /* ===================== Ovozli buyruqlar ===================== */
  // Ikki usul: bir martalik (mikrofon tugmasi yoki ekranni bosib turish) va doimiy tinglash.
  // Ilova gapirayotganda tinglanmaydi — aks holda oʻz ovozini buyruq deb oʻylaydi.
  // “Yoʻlda yordam” paytida doimiy tinglash toʻxtaydi: ogohlantirishlar eng muhimi.
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  var vc = { rec: null, hands: false, lang: "uz-UZ", timer: null, netFails: 0, lastText: "", lastAt: 0, needTap: false };
  var micSub = document.getElementById("mic-sub"), micSubDefault = micSub.textContent;
  function findMed(t) { var r = KZInfo.match(t, { suffix: true }); return r.length ? r[0] : null; }
  function voicePaint(state, heard) {
    micBtn.setAttribute("aria-pressed", vc.hands || state === "on" ? "true" : "false");
    micSub.textContent = state === "on" ? "Tinglanmoqda…" : vc.hands ? "Doimiy tinglash yoniq" : micSubDefault;
    emit({ type: "voice", state: state, hands: vc.hands, heard: heard });
  }
  function executeCommand(t, quiet) {
    var c = KZVoice.parse(t, findMed);
    if (!c) { if (!quiet) play(["v_unknown"], { noRepeat: true }); return false; }
    emit({ type: "command", cmd: c.cmd });
    switch (c.cmd) {
      case "voiceOn": setHands(true); break;
      case "voiceOff": setHands(false); break;
      case "nav": case "navOff":
        if (nav.on) navStop(); else if (c.cmd === "nav") { emit({ type: "go", view: "home" }); navStart(); }
        break;
      case "stop": if (nav.on) navStop(); else { stopAll(); vibrate(40); voiceSync(); } break;
      case "commands": play(["v_commands"], { noRepeat: true }); break;
      case "med": play((c.med.exact ? [] : ["med_maybe"]).concat(medIds(c.med.med), ["med_note"]), { kind: "hand" }); break;
      case "sos": emit({ type: "sos" }); play(["sos_open"], { noRepeat: true }); break;
      case "go": emit({ type: "go", view: c.view }); play(c.view === "help" ? ["v_go_help", "help"] : ["v_go_" + c.view], { noRepeat: true }); break;
      case "repeat": repeat(); break;
      case "time": sayTime(); break;
      case "tip": sayTip(); break;
      case "light": run("light"); break;
      case "run": emit({ type: "go", view: "home" }); run(c.mode); break;
      default: emit({ type: "ui", cmd: c });      // rate, size, theme, close, back, callContact — ui.js
    }
    return true;
  }
  function handleCommand(t) { return executeCommand(t, false); }

  function listenStop() { if (vc.rec) { var r = vc.rec; vc.rec = null; r.onend = r.onresult = r.onerror = r.onstart = null; try { r.abort(); } catch (e) {} } }
  function listen(once) {
    if (!SR) { play(["no_sr"], { noRepeat: true }); return; }
    if (vc.rec) return;
    var r = new SR(), got = false, err = null;
    vc.rec = r;
    r.lang = vc.lang; r.interimResults = false; r.maxAlternatives = 3; r.continuous = !once;
    r.onstart = function () { if (once) { vibrate(40); show("Gapiring…"); } voicePaint("on"); };
    r.onresult = function (e) {
      var res = e.results[e.resultIndex || 0]; if (res.isFinal === false) return;
      got = true; vc.netFails = 0;
      var alts = []; for (var i = 0; i < res.length; i++) alts.push(res[i].transcript);
      var now = Date.now();
      if (!once && alts[0] === vc.lastText && now - vc.lastAt < 1500) return;      // Android baʼzan bir natijani ikki marta beradi
      vc.lastText = alts[0]; vc.lastAt = now;
      // Tushunilgan birinchi variantni olamiz
      var pick = alts.filter(function (a) { return KZVoice.parse(a, findMed); })[0];
      // Doimiy tinglashda uzun gap — odatda suhbat, buyruq emas
      if (!once && (!pick || KZVoice.norm(pick).split(" ").length > 6)) return voicePaint("on", alts[0]);
      listenStop(); voicePaint("off", pick || alts[0]);
      executeCommand(pick || alts[0], false);
      voiceSync();
    };
    r.onerror = function (e) { err = e.error; };
    r.onend = function () {
      if (vc.rec !== r) return;
      vc.rec = null; voicePaint("off");
      if (err === "not-allowed" || err === "service-not-allowed") {
        if (vc.auto) { vc.auto = false; vc.needTap = true; return; }      // brauzer teginishni kutmoqda
        if (vc.hands) { vc.hands = false; emit({ type: "voice-setting", on: false }); voicePaint("off"); }
        return play(["mic_denied"], { noRepeat: true });
      }
      if (err === "language-not-supported") {
        if (vc.lang === "uz-UZ") { vc.lang = "tr-TR"; return listen(once); }    // yaqin til: buyruqlar qisman tushuniladi
        if (vc.hands) { vc.hands = false; emit({ type: "voice-setting", on: false }); }
        return play(["v_lang"], { noRepeat: true });
      }
      if (err === "network") {
        vc.netFails++;
        if (once || vc.netFails === 1) play(["v_net"], { noRepeat: true });
        return;                                                             // “online” hodisasi yoki 30 soniyadan keyin qayta
      }
      if (once && !got && err !== "aborted") return play(["no_speech"], { noRepeat: true });
      vc.auto = false;
      voiceSync();
    };
    try { r.start(); } catch (e) { vc.rec = null; voiceSync(1500); }
  }
  // Doimiy tinglashni holatga moslash
  function voiceSync(delay) {
    clearTimeout(vc.timer);
    if (!vc.hands) return;
    if (speaking || nav.on || document.hidden) { listenStop(); voicePaint(nav.on ? "nav" : "off"); return; }
    if (vc.rec || vc.needTap) return;
    vc.timer = setTimeout(function () {
      if (vc.hands && !speaking && !nav.on && !document.hidden && !busy) listen(false);
      else if (vc.hands && busy) voiceSync(700);
    }, delay || (vc.netFails ? 30000 : 400));
  }
  function setHands(on, silent) {
    if (on && !SR) { emit({ type: "voice-setting", on: false }); return play(["no_sr"], { noRepeat: true }); }
    vc.hands = on; vc.netFails = 0; vc.needTap = false; vc.auto = !!silent;
    listenStop();
    emit({ type: "voice-setting", on: on });
    voicePaint("off");
    if (silent) voiceSync(); else play([on ? "vc_on" : "vc_off"], { noRepeat: true });
  }
  // Bir martalik buyruq: gapirayotgan boʻlsa — jim boʻlib tinglaydi
  function askOnce() { stopAll(); listenStop(); clearTimeout(vc.timer); listen(true); }

  micBtn.addEventListener("click", function () {
    if (vc.hands && !speaking && !nav.on) return setHands(false);
    if (vc.rec) { listenStop(); voicePaint("off"); return; }
    askOnce();
  });
  document.addEventListener("visibilitychange", function () { voiceSync(); });
  window.addEventListener("online", function () { vc.netFails = 0; voiceSync(); });
  document.addEventListener("pointerup", function () { if (vc.needTap) { vc.needTap = false; voiceSync(); } });

  // Ekranning istalgan joyini bosib turish — buyruq berish (tugmani izlash shart emas)
  var hold = null, swallow = false;
  function holdCancel() { if (hold) { clearTimeout(hold.t); hold = null; } }
  document.addEventListener("pointerdown", function (e) {
    swallow = false; holdCancel();
    if (!e.isPrimary || e.button > 0 || e.target.closest("input, textarea, select, a[href^='tel:']") || (nav.on && e.target.closest("#btn-nav"))) return;
    hold = { x: e.clientX, y: e.clientY, t: setTimeout(function () { hold = null; swallow = true; vibrate(60); askOnce(); }, 650) };
  });
  document.addEventListener("pointermove", function (e) { if (hold && Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 14) holdCancel(); });
  ["pointerup", "pointercancel", "scroll"].forEach(function (n) { document.addEventListener(n, holdCancel, true); });
  document.addEventListener("click", function (e) { if (swallow) { swallow = false; e.preventDefault(); e.stopPropagation(); } }, true);
  document.addEventListener("contextmenu", function (e) { if (swallow || hold) e.preventDefault(); });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () { navigator.serviceWorker.register("sw.js").catch(function () {}); });
  }

  // Sinov uchun
  window.__kz = { uzForTurkish: uzForTurkish, colorIds: colorIds, estimateMeters: estimateMeters, nav: nav,
    handAnswer: handAnswer, heldObject: heldObject, timeIds: timeIds, lightIds: lightIds, textOf: textOf, command: handleCommand, vc: vc, isSpeaking: function () { return speaking; } };

  /* UI qatlami (ui.js) uchun ochiq interfeys */
  window.KZApp = {
    play: function (ids, opts) { play(ids, Object.assign({ noRepeat: true }, opts || {})); },
    stopAll: function () { stopAll(); voiceSync(); },
    sayTime: sayTime, sayTip: sayTip, loadInfo: loadInfo,
    speakText: function (t) { sayText(t, null); },
    run: run,
    toggleNav: function () { nav.on ? navStop() : navStart(); },
    setHands: setHands,
    isBusy: function () { return busy; },
    isNavOn: function () { return nav.on; },
    on: function (fn) { listeners.push(fn); },
    setSettings: function (s) { Object.assign(settings, s); },
    vibrate: vibrate,
    preload: {
      object: function () { return loadCoco(true); },
      read: function () { return loadOcr(true); },
      info: function () {
        return loadInfo().then(function () {
          var ids = Object.keys(INFO_IDS).filter(function (k) { return k !== "ready"; });
          // 6 tadan parallel yuklaymiz (service worker keshga oladi)
          function next() { var id = ids.pop(); return id ? fetch("audio/info/" + id + ".mp3").then(function (r) { if (!r.ok) throw new Error("load " + id); return r.arrayBuffer(); }).then(next) : null; }
          return Promise.all([1, 2, 3, 4, 5, 6].map(next));
        });
      },
      depth: function () { return window.KZDepth ? KZDepth.load().then(function () { depthOk = true; }) : Promise.reject(new Error("load depth")); }
    }
  };
})();
