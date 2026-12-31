import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as K from '../kern.js';
const ulm = JSON.parse(readFileSync(new URL('./ulm.json', import.meta.url)));
const start = { lat: 48.3994, lon: 9.9829 };
const matrix = (p) => p.map((a) => p.map((b) => K.abstand(a, b) * 1.3));

test('erkennt Bahn-Orte und lässt Fremdes weg', () => {
  const e = K.erkenne;
  assert.equal(e({ railway: 'turntable' }), 'drehscheibe');
  assert.equal(e({ railway: 'abandoned', 'abandoned:railway': 'rail' }), null);
  assert.equal(e({ railway: 'abandoned', highway: 'cycleway' }), 'trasse');
  assert.equal(e({ railway: 'station', station: 'subway' }), 'ubahn');
  assert.equal(e({ 'disused:railway': 'station', name: 'X' }), 'altbahnhof');
  assert.equal(e({ man_made: 'bridge', name: 'Autobahnbrücke' }), null);
  assert.equal(e({ man_made: 'bridge', name: 'Eisenbahnbrücke' }), 'bruecke');
  assert.equal(e({ tourism: 'hotel', name: 'Hotel am Bahnhof' }), null);
  assert.equal(e({ tourism: 'museum', name: 'Eisenbahnmuseum' }), 'museum');
  assert.equal(e({ tourism: 'attraction', name: 'Sommerrodelbahn' }), null);
  assert.equal(e({ historic: 'memorial', name: 'Autobahnkirche' }), null);
});
test('fasst Doppelte zusammen', () => {
  const o = K.orte(ulm);
  assert.equal(o.filter((x) => x.art === 'bahnhof').length, 1);
  assert.equal(o.filter((x) => x.art === 'strecke').length, 1);
});
test('Runden passen zur Wunschlänge', () => {
  for (const l of [2000, 3000, 3500, 5000, 8000, 15000]) for (let saat = 1; saat < 6; saat++) {
    const p = [start, ...K.kandidaten(K.orte(ulm), start, l), ...K.hilfspunkte(start, l)], m = matrix(p);
    const t = K.plane(p, m, l, { saat }), n = K.rundenlaenge(m, t);
    assert.ok(n > l * 0.85 && n <= l * 1.1 + 1, `${l}: ${n}`);
    assert.equal(new Set(t).size, t.length);
    assert.ok(t.some((i) => !p[i].hilf));
  }
});
test('ohne Orte keine Runde, unerreichbare werden übergangen', () => {
  assert.deepEqual(K.plane([start], [[0]], 3000), []);
  const p = [start, { ...start, punkte: 5, art: 'lok', id: 'a' }];
  assert.deepEqual(K.plane(p, [[0, null], [null, 0]], 3000), []);
});
test('GPX und Mapy', () => {
  const g = K.gpx('A & B', [[9.98, 48.39]], [{ lat: 1, lon: 2, name: '<x>', bez: 'Lok' }]);
  assert.match(g, /A &amp; B/); assert.match(g, /1\. &lt;x&gt;/);
  assert.match(K.mapy(start, [start]), /start=9\.982900,48\.399400&end=.*foot_fast&waypoints=9\.98/);
});

test('jede Art hat eine Erklärung, Eckdaten sind lesbar', () => {
  assert.deepEqual(Object.keys(K.ARTEN).sort(), Object.keys(K.ERKLAERT).sort());
  assert.deepEqual(K.eckdaten({ tags: { start_date: '2007-03-18', operator: 'A;B', access: 'private' } }),
    [['Seit', '18.3.2007'], ['Betreiber', 'A, B'], ['Zugang', 'nicht öffentlich']]);
  assert.deepEqual(K.eckdaten({}), []);
});

test('historic=railway bekommt eine genaue Art oder fällt weg', () => {
  const e = (t) => K.erkenne({ historic: 'railway', ...t });
  assert.equal(e({}), null);
  assert.equal(e({ railway: 'razed' }), null);
  assert.equal(e({ railway: 'rail', 'railway:preserved': 'yes' }), 'museumsbahn');
  assert.equal(e({ railway: 'rail' }), 'altgleis');
  assert.equal(e({ railway: 'abandoned' }), 'strecke');
  assert.equal(e({ building: 'yes' }), 'altbau');
  assert.equal(e({ description: 'Alte Achse' }), 'sonst');
  assert.equal(K.erkenne({ railway: 'station', 'railway:preserved': 'yes' }), 'bahnhof');
});

test('Spots: nur Brücken über dem Gleis, mit Gleiszahl und Verlauf', () => {
  const g = (id, lon, tags = {}) => ({ type: 'way', id, tags: { railway: 'rail', usage: 'main', ...tags }, geometry: [{ lat: 48.39, lon }, { lat: 48.41, lon }] });
  const steg = (id, lat, tags = {}) => ({ type: 'way', id, tags: { highway: 'footway', bridge: 'yes', layer: '1', ...tags }, geometry: [{ lat, lon: 9.98 }, { lat, lon: 9.99 }] });
  const e = [g(1, 9.985, { maxspeed: '120' }), g(2, 9.9851), steg(3, 48.4, { name: 'Teststeg', wikidata: 'Q1' }), steg(4, 48.4002),
    steg(5, 48.405, { layer: '0' }), { type: 'node', id: 6, lat: 48.392, lon: 9.985, tags: { railway: 'level_crossing', 'crossing:barrier': 'full' } }];
  const s = K.spots(e);
  assert.deepEqual(s.map((x) => x.art), ['spotbruecke', 'spotuebergang']);
  assert.equal(s[0].name, 'Teststeg'); assert.equal(s[0].wikidata, '');
  assert.deepEqual(K.eckdaten(s[0]), [['Gleise', '2 Streckengleise'], ['Verlauf', 'Nord–Süd'], ['Tempo', 'bis 120 km/h']]);
  const o = K.orte([...e, { type: 'way', id: 9, center: { lat: 48.4, lon: 9.985 }, tags: { man_made: 'bridge', name: 'Bahnsteg' } }]);
  assert.equal(o.length, 2); assert.equal(o[0].name, 'Bahnsteg');
});

const foto = (title, lat, lon, type = 'camera') => ({ title: `File:${title}`, coordinates: [{ lat, lon, primary: true, type }] });
test('Commons: Fotostellen aus mehreren verschiedenen Zugfotos', () => {
  const serie = Array.from({ length: 9 }, (_, i) => foto(`Ulm-Connecting Europe Express-0${i}ASD.jpg`, 48.402, 9.99));
  assert.deepEqual(K.fotostellen({ query: { pages: serie } }), []);
  const f = K.fotostellen({ query: { pages: [...serie, foto('07.06.26 Ulm Hbf 440409.jpg', 48.399059, 9.982965), foto('Diesel-Triebwagen BR 650 103.jpg', 48.399481, 9.982786),
    foto('Intercity im Bahnhof.jpg', 48.3993, 9.9828), foto('Ulm Main Railway Station.jpg', 48.3993, 9.9828), foto('Absinth Ice Cube.jpg', 48.3993, 9.9828), foto('Spaghettieis.jpg', 48.3993, 9.9828)] } });
  assert.equal(f.length, 1); assert.equal(f[0].anzahl, 3);
  assert.deepEqual(K.fotostellen({}), []);
});
const wd = (i, l, typen, lat, lon, mehr = {}) => Object.fromEntries(Object.entries({ i: `http://www.wikidata.org/entity/${i}`, l, typen, c: `Point(${lon} ${lat})`, ...mehr }).map(([k, value]) => [k, { value }]));
test('Wikidata: erkennt, ergänzt und erfindet keine Dubletten', () => {
  const w = K.wikidataOrte({ results: { bindings: [
    wd('Q472937', 'Ulm Hauptbahnhof', 'Bahnhof', 48.3994, 9.983, { schutz: 'x' }), wd('Q2', 'Bahnhofstraße', 'Straße', 48.39, 9.98), wd('Q3', 'Tram', 'Straßenbahnhaltestelle', 48.39, 9.98),
    wd('Q4', 'Alte Eisenbahnbrücke', 'Eisenbahnbrücke', 48.39, 9.97, { bild: 'http://commons.wikimedia.org/wiki/Special:FilePath/Br%C3%BCcke%201.jpg', von: '1850-01-01T00:00:00Z' }),
    wd('Q5', 'Bahnhof Alt', 'Bahnhof', 48.38, 9.97, { ende: '1980-01-01T00:00:00Z' })] } });
  assert.deepEqual(w.map((x) => x.art), ['bahnhof', 'bruecke', 'altbahnhof']); assert.equal(w[1].datei, 'Brücke 1.jpg');
  const basis = K.orte(ulm), alle = K.ergaenze(basis, w, [{ lat: 48.3993, lon: 9.9828, datei: 'a.jpg', anzahl: 3, serien: 3 }, { lat: 48.41, lon: 9.95, datei: 'b.jpg', anzahl: 4, serien: 4 }]);
  assert.equal(alle.length, basis.length + 3);
  const hbf = alle.find((x) => x.name === 'Ulm Hauptbahnhof'); assert.ok(hbf.schutz); assert.ok(hbf.fakten.some(([k]) => k === 'Zugfotos'));
  assert.deepEqual(K.eckdaten(alle.find((x) => x.wikidata === 'Q4')), [['Seit', '1850'], ['Quelle', 'Wikidata']]);
  assert.equal(alle.at(-1).art, 'spotfoto');
  assert.deepEqual(K.ergaenze(basis).length, basis.length);
});
