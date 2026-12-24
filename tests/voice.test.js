// Ishga tushirish: node --test tests/voice.test.js
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const V = require("../app/voice.js"), I = require("../app/info.js");
I.use(JSON.parse(fs.readFileSync(path.join(__dirname, "../app/data/info.json"), "utf8")));
const med = t => { const r = I.match(t, { suffix: true }); return r.length ? r[0].med.id : null; };
const p = t => { const r = V.parse(t, med); return r ? [r.cmd, r.view || r.mode || r.theme || r.med || r.by].filter(x => x !== undefined).join(":") : null; };
const cases = {
  "yoʻl": "nav", "йўлда ёрдам": "nav", "yoʻlni toʻxtat": "navOff", "toʻxta": "stop", "jim": "stop",
  "doim tingla": "voiceOn", "tinglashni oʻchir": "voiceOff", "ovozli boshqaruvni oʻchir": "voiceOff",
  "tez yordam": "sos", "тез ёрдам чақир": "sos", "yaqinimga qoʻngʻiroq qil": "callContact", "yordam": "go:help",
  "dori": "run:hand", "qoʻlimda nima bor": "run:hand", "дори": "run:hand", "oʻqi": "run:read", "matnni oʻqib ber": "run:read", "ўқи": "run:read",
  "bu nima": "run:object", "rangi qanday": "run:color", "soat necha": "time", "yorugʻlik bormi": "light", "maslahat ber": "tip",
  "takrorla": "repeat", "tezroq gapir": "rate:1", "sekinroq": "rate:-1", "matnni kattalashtir": "size:1", "kontrast": "theme:contrast",
  "tarix": "go:history", "sozlamalar": "go:settings", "foydali": "go:tools", "bosh sahifa": "go:home", "buyruqlar": "commands", "yop": "close", "orqaga": "back",
  "aspirin nima": "med:aspirin", "paratsetamolni ayt": "med:paracetamol", "yurak dorisi": "run:hand",
  "saat kaç": "time", "Tarih": null, "salom qalaysiz": null, "": null, "bugʻdoy": null,
};
for (const [t, want] of Object.entries(cases)) test(`“${t}” → ${want}`, () => assert.equal(p(t), want));
