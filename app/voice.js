/* =====================================================================
   KoʻzMadad — ovozli buyruqlarni tushunish.
   parse(matn) → { cmd, ... } yoki null. Kamera va ovozga bogʻliq emas (tests/voice.test.js).
   ===================================================================== */
(function (root) {
  "use strict";
  var CYR = { "а":"a","б":"b","в":"v","г":"g","д":"d","е":"e","ё":"yo","ж":"j","з":"z","и":"i","й":"y","к":"k","л":"l","м":"m","н":"n","о":"o","п":"p","р":"r","с":"s","т":"t","у":"u","ф":"f","х":"x","ц":"ts","ч":"ch","ш":"sh","щ":"sh","ъ":"","ы":"i","ь":"","э":"e","ю":"yu","я":"ya","ў":"o","қ":"q","ғ":"g","ҳ":"h",
    // turkcha nutq modeli yozuvi (telefonda oʻzbekcha boʻlmasa)
    "ş":"sh","ç":"ch","ı":"i","ö":"o","ü":"u","ğ":"g","â":"a" };
  function norm(t) {
    return t.toLocaleLowerCase("en").replace(/i̇/g, "i").replace(/[ʻʼ‘’`'´]/g, "")
      .replace(/[а-яёўқғҳşçıöüğâ]/g, function (c) { return CYR[c] === undefined ? c : CYR[c]; })
      .replace(/[^a-z0-9]+/g, " ").trim();
  }
  function parse(text, findMed) {
    var n = norm(text), w = n.split(" ");
    if (!n) return null;
    // p — soʻz boshi boʻyicha, "=" bilan boshlansa toʻliq mos
    function has(list) {
      return list.split(" ").some(function (p) { return w.some(function (x) { return p[0] === "=" ? x === p.slice(1) : x.indexOf(p) === 0; }); });
    }
    var off = has("ochir toxta tugat kerakmas"), m;

    if (has("tingla") || /ovozli bosh?qar/.test(n)) return { cmd: off ? "voiceOff" : "voiceOn" };
    if (has("qongiroq =telefon") && has("yaqin oila qarindosh")) return { cmd: "callContact" };
    if (/tez yordam|bir yuz uch/.test(n) || has("shoshilinch qongiroq =103 =112 ambulans")) return { cmd: "sos" };
    if (has("yol =yur =yuramiz =yuraman navigats")) return { cmd: off ? "navOff" : "nav" };
    if (has("toxta =jim =bas yetar =tinch =stop =dur")) return { cmd: "stop" };
    if (has("buyruq") || /nima deyish|nimalar qila/.test(n)) return { cmd: "commands" };
    if (findMed && (m = findMed(text))) return { cmd: "med", med: m };
    if (has("tarix")) return { cmd: "go", view: "history" };
    if (has("sozlama")) return { cmd: "go", view: "settings" };
    if (has("foydali")) return { cmd: "go", view: "tools" };
    if (has("yordam qollanma yardim")) return { cmd: "go", view: "help" };
    if (/bosh (sahifa|saxifa|ekran)/.test(n) || has("asosiy")) return { cmd: "go", view: "home" };
    if (has("orqaga =ortga")) return { cmd: "back" };
    if (has("=yop yopish yopil")) return { cmd: "close" };
    if (has("tezroq") || /tez gapir/.test(n)) return { cmd: "rate", by: 1 };
    if (has("sekin")) return { cmd: "rate", by: -1 };
    if (has("katta")) return { cmd: "size", by: 1 };
    if (has("kichik kichray")) return { cmd: "size", by: -1 };
    if (has("kontrast")) return { cmd: "theme", theme: "contrast" };
    if (has("=tun tungi qorongi")) return { cmd: "theme", theme: "dark" };
    if (has("kunduz") || /kun rejim/.test(n)) return { cmd: "theme", theme: "light" };
    if (has("takror qayta") || /nima deding/.test(n)) return { cmd: "repeat" };
    if (has("soat saat vaqt sana =bugun")) return { cmd: "time" };
    if (has("yorug chiroq =ishik")) return { cmd: "light" };
    if (has("maslahat maslaxat")) return { cmd: "tip" };
    if (has("dori =ilach qolim ushla tarkib")) return { cmd: "run", mode: "hand" };
    if (has("oqi =oku matn")) return { cmd: "run", mode: "read" };
    if (has("rang =renk")) return { cmd: "run", mode: "color" };
    if (has("nima =kim oldim")) return { cmd: "run", mode: "object" };
    return null;
  }
  var api = { parse: parse, norm: norm };
  if (typeof module !== "undefined") module.exports = api; else root.KZVoice = api;
})(typeof window !== "undefined" ? window : this);
