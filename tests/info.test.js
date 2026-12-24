// Ishga tushirish: node --test tests/info.test.js
const test = require("node:test"), assert = require("node:assert"), fs = require("fs"), path = require("path");
const I = require("../app/info.js"), app = path.join(__dirname, "../app");
const db = I.use(JSON.parse(fs.readFileSync(app + "/data/info.json", "utf8")));
const ids = (t, o) => I.match(t, o).map(x => x.med.id).sort();

test("har bir nom faqat oʻz dorisini topadi", () => {
  for (const m of db.meds) for (const a of m.aliases) assert.deepEqual(ids(a), [m.id], a);
});
test("har bir maʼlumotning ovoz fayli bor", () => {
  const has = f => assert.ok(fs.existsSync(app + "/audio/" + f + ".mp3"), f);
  db.meds.forEach(m => { has("info/mn_" + m.id); has("info/m_" + m.id); });
  db.items.forEach(i => has("info/i_" + i.cls.replace(/ /g, "_")));
  db.tips.forEach(t => has("info/" + t.id));
  Object.keys(JSON.parse(fs.readFileSync(app + "/audio/phrases.json", "utf8"))).forEach(has);
});
test("OCR xatosi bilan oʻqilgan nom — aniq emas deb belgilanadi", () => {
  const r = I.match("Парацетамоп 500 мг"); assert.equal(r[0].med.id, "paracetamol"); assert.equal(r[0].exact, false);
  assert.deepEqual(ids("IBUPR0FEN tabletka"), ["ibuprofen"]);
});
test("oʻxshash nomli boshqa dorilar adashtirilmaydi", () => {
  for (const t of ["Эзомепразол 20 мг","Esomeprazole","Pantoprazol","Валсартан","Дезлоратадин","Desloratadine","Левоцетиризин","Амиодарон","Кетопрофен","Нифедипин","Кларитромицин","Ампициллин","Лизиноприл","Рамиприл","Розувастатин","Metoprolol","Глицерин","Травопрост"])
    assert.deepEqual(ids(t), [], t);
});
test("aralash dorilar tarkibi alohida dori deb olinmaydi", () => {
  assert.deepEqual(ids("Цитрамон П ацетилсалициловая кислота парацетамол кофеин"), ["citramon"]);
  assert.deepEqual(ids("АМОКСИКЛАВ амоксициллин клавулановая кислота"), ["amoksiklav"]);
  assert.deepEqual(ids("Терафлю парацетамол"), ["sovuq"]);
  assert.deepEqual(ids("Парацетамол Ибупрофен"), ["ibuprofen", "paracetamol"]);
});
test("nutqdagi qoʻshimchalar", () => assert.deepEqual(ids("paratsetamolni nimaga ichiladi", { suffix: true }), ["paracetamol"]));
test("oddiy matn dori deb topilmaydi", () => {
  for (const t of ["Oʻzbekiston Respublikasi Vazirlar Mahkamasi qarori","Сливочное масло 200 г","Kitob oʻqish foydali, magniy va temir haqida","Coca Cola"]) assert.deepEqual(ids(t), [], t);
  assert.ok(I.looksLikeMedicine("Преднизолон 5 мг")); assert.ok(!I.looksLikeMedicine("Shakar 5 kg"));
});
test("yaroqlilik muddati", () => {
  const now = new Date(2026, 11, 24);
  assert.deepEqual(I.expiry("EXP 05.2027", now), { month: 5, year: 2027, past: false });
  assert.deepEqual(I.expiry("ЕХР 08.2027", now), { month: 8, year: 2027, past: false });   // OCR kirillcha oʻqigan
  assert.deepEqual(I.expiry("Годен до: 11/26", now), { month: 11, year: 2026, past: true });
  assert.deepEqual(I.expiry("EXP: 31.12.2026", now), { month: 12, year: 2026, past: false });
  assert.equal(I.expiry("Срок годности 3 года. Дата изг. 05.2024", now), null);
  assert.equal(I.expiry("05.2024", now), null);
});
