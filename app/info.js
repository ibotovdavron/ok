/* =====================================================================
   KoʻzMadad — maʼlumotnoma: dorilar, buyumlar, maslahatlar.
   Qutidan oʻqilgan (xatosi boʻlishi mumkin) matndan dori nomini topadi.
   Qoida: shubha boʻlsa — taxmin qilmaymiz, foydalanuvchiga aytamiz.
   ===================================================================== */
(function (root) {
  "use strict";
  var CYR = { "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"io","ж":"j","з":"z","и":"i","й":"i","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"h","ц":"s","ч":"h","ш":"sh","щ":"sh","ъ":"","ы":"i","ь":"","э":"e","ю":"iu","я":"ia","ў":"o","қ":"k","ғ":"g","ҳ":"h" };
  // Kirill, lotin va oʻzbekcha yozuvni bitta tovush shakliga keltirish
  function fold(w) {
    return w.toLowerCase().replace(/[ʻʼ‘’`'´]/g, "")
      .replace(/0/g, /[a-zа-я]{3}/i.test(w) ? "o" : "0")
      .replace(/ts/g, "s").replace(/ph/g, "f").replace(/th/g, "t").replace(/ch/g, "h")
      .replace(/c(?=[eiy])/g, "s").replace(/c/g, "k").replace(/x/g, "ks").replace(/y/g, "i").replace(/w/g, "v").replace(/q/g, "k")
      .replace(/[а-яёўқғҳ]/g, function (c) { return CYR[c] === undefined ? c : CYR[c]; })
      .replace(/z/g, "s").replace(/(.)\1+/g, "$1");
  }
  function words(t) {
    return t.replace(/([A-Za-zА-яЁёЎўҚқҒғҲҳ])-\s*(?=[A-Za-zА-яЁёЎўҚқҒғҲҳ])/g, "$1")
      .split(/[^A-Za-z0-9А-яЁёЎўҚқҒғҲҳʻʼ‘’`'´]+/).filter(Boolean).map(fold).filter(Boolean);
  }
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j;
    for (i = 1; i <= a.length; i++) {
      var c = [i];
      for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      p = c;
    }
    return p[b.length];
  }
  function tol(n) { return n >= 11 ? 2 : n >= 7 ? 1 : 0; }
  // Roʻyxatimizda yoʻq, lekin nomi oʻxshash dorilar — ular bilan adashtirmaslik uchun
  var DECOYS = ("esomeprazole эзомепразол pantoprazole пантопразол lansoprazole лансопразол rabeprazole рабепразол valsartan валсартан telmisartan телмисартан " +
    "irbesartan ирбесартан desloratadine дезлоратадин levocetirizine левоцетиризин amiodarone амиодарон ketoprofen кетопрофен ketotifen кетотифен nifedipine нифедипин " +
    "nimodipine нимодипин felodipine фелодипин lercanidipine лерканидипин clarithromycin кларитромицин erythromycin эритромицин roxithromycin рокситромицин ampicillin ампициллин " +
    "ramipril рамиприл lisinopril лизиноприл perindopril периндоприл fosinopril фозиноприл metoprolol метопролол propranolol пропранолол carvedilol карведилол " +
    "rosuvastatin розувастатин simvastatin симвастатин pravastatin правастатин bromhexine бромгексин torasemide торасемид prednisolone преднизолон aceclofenac ацеклофенак " +
    "flurbiprofen флурбипрофен travoprost травопрост bimatoprost биматопрост betaxolol бетаксолол metronidazole метронидазол chloramphenicol formoterol формотерол glycerin глицерин glycerol глицерол").split(" ").map(fold);

  var OTHER = DECOYS.concat("hydrochlorothiazide гидрохлоротиазид indapamide индапамид codeine кодеин caffeine кофеин phenylephrine фенилэфрин pseudoephedrine псевдоэфедрин chlorpheniramine хлорфенирамин domperidone домперидон sitagliptin ситаглиптин glibenclamide глибенкламид dapagliflozin дапаглифлозин pitofenone питофенон".split(" ").map(fold));

  var db = null, loading = null, index = [];
  function use(d) {
    db = d; index = [];
    d.meds.forEach(function (m) {
      m.aliases.forEach(function (a) { var w = words(a); index.push({ med: m, n: w.length, key: w.join("") }); });
    });
    return d;
  }
  function load() {
    if (db) return Promise.resolve(db);
    if (!loading) loading = fetch("data/info.json").then(function (r) { if (!r.ok) throw new Error("load info"); return r.json(); })
      .then(use).catch(function (e) { loading = null; throw e; });
    return loading;
  }
  /* → [{med, exact}] ; opts.suffix — nutqdan kelgan soʻzlar (“paratsetamolni”) uchun */
  function match(text, opts) {
    var w = words(text), found = {};
    for (var i = 0; i < w.length; i++) for (var n = 1; n <= 2 && i + n <= w.length; n++) {
      var t = w.slice(i, i + n).join(""), best = null, bd = 9;
      index.forEach(function (x) {
        if (x.n !== n) return;
        var d = dist(t, x.key, tol(x.key.length));
        if (d > tol(x.key.length)) {
          if (!(opts && opts.suffix && x.key.length >= 5 && t.indexOf(x.key) === 0 && t.length - x.key.length <= 5)) return;
          d = 0;
        }
        if (d < bd) { bd = d; best = [x.med]; } else if (d === bd && best.indexOf(x.med) < 0) best.push(x.med);
      });
      if (!best) continue;
      if (bd > 0 && DECOYS.some(function (k) { return dist(t, k, 2) <= bd; })) continue;
      best.forEach(function (m) { if (!found[m.id] || bd === 0) found[m.id] = { med: m, exact: bd === 0 }; });
    }
    // Aralash dori topilsa, uning tarkibidagi moddalar alohida dori hisoblanmaydi
    Object.keys(found).forEach(function (id) { ((found[id] && found[id].med.covers) || []).forEach(function (c) { delete found[c]; }); });
    var list = Object.keys(found).map(function (k) { return found[k]; });
    var sure = list.filter(function (x) { return x.exact; });
    return sure.length ? sure : list;
  }
  /* Qutida roʻyxatimizda yoʻq boshqa faol modda ham yozilganmi? */
  function hasOther(text) { return words(text).some(function (w) { return w.length > 5 && OTHER.indexOf(w) >= 0; }); }
  function looksLikeMedicine(t) {
    return /таблет|капсул|сироп|ампул|суспенз|раствор для|tabletka|tablets?\b|kapsula|capsules?\b|sirop|ampula|(^|[^a-zа-я])\d+([.,]\d+)?\s*(мг|mg|мкг|mcg)(?![a-zа-я])/i.test(t);
  }
  /* Yaroqlilik muddati: faqat aniq kalit soʻzdan keyin kelgan sana olinadi */
  function expiry(t, now) {
    var re = /([eе][xх][pр]|годен|годности|yaroqli|muddat|use by|best before)([^\d]{0,24})(?:(\d{1,2})[.\/\- ])?(\d{1,2})[.\/\- ](20\d\d|\d\d)(?!\d)/gi, m, out = null;
    while ((m = re.exec(t))) {
      if (/изг|произ|mfg|mfd|ishlab|сери|lot|batch/i.test(m[2])) continue;
      var mo = +m[4], y = +m[5]; if (y < 100) y += 2000;
      if (mo < 1 || mo > 12 || y < 2015 || y > 2045) continue;
      out = { month: mo, year: y, past: new Date(y, mo, 1) <= (now || new Date()) };
    }
    return out;
  }
  var api = { load: load, use: use, match: match, hasOther: hasOther, expiry: expiry, looksLikeMedicine: looksLikeMedicine, get: function () { return db; },
    item: function (cls) { return db && db.items.filter(function (i) { return i.cls === cls; })[0] || null; } };
  if (typeof module !== "undefined") module.exports = api; else root.KZInfo = api;
})(typeof window !== "undefined" ? window : this);
