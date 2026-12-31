import { abfrage, orte, kandidaten, hilfspunkte, plane, reichweite, gpx, mapy, titel, abstand } from './kern.js?v=202612311428';

const $ = (id) => document.getElementById(id);
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://ovp.dresel.systems/api/interpreter', 'https://overpass.private.coffee/api/interpreter'];
const OSRM = 'https://routing.openstreetmap.de/routed-foot';
const merke = (k, v) => { try { localStorage.setItem('bahnbummel.' + k, JSON.stringify(v)); } catch {} };
const hole = (k) => { try { return JSON.parse(localStorage.getItem('bahnbummel.' + k)); } catch { return null; } };

let start = null, km = 0, runde = null, halt = 0, lauf = null, versuch = 1, gesehen = new Set();
const speicher = new Map();

// Karte
const karte = L.map('karte', { zoomControl: false }).setView([50.6, 10.2], 5);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(karte);
karte.attributionControl.setPrefix(false);
const zuletzt = hole('blick');
if (zuletzt) karte.setView(zuletzt, 14);
const ebene = L.layerGroup().addTo(karte);
let startmarke = null, marken = [];
new ResizeObserver(() => karte.invalidateSize({ pan: false })).observe($('karte'));

function zeige(name) {
  for (const s of ['wahl', 'laden', 'ergebnis']) $(s).hidden = s !== name;
}
function fehler(text) { $('fehler').textContent = text || ''; $('fehler').hidden = !text; }

function setzeStart(p, name) {
  start = { lat: p.lat, lon: p.lon };
  versuch = 1; gesehen = new Set();
  merke('blick', [p.lat, p.lon]);
  startmarke?.remove();
  startmarke = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: '<div class="startp"></div>', iconSize: [42, 42] }), alt: 'Start', interactive: false }).addTo(karte);
  karte.setView([p.lat, p.lon], Math.max(karte.getZoom(), 14));
  $('startname').textContent = `Start: ${name}`;
  $('startname').classList.add('gesetzt');
  $('treffer').hidden = true;
  fehler();
  if (km) los();
}

karte.on('click', (e) => {
  if ($('wahl').hidden) return;
  setzeStart({ lat: e.latlng.lat, lon: e.latlng.wrap().lng }, 'Punkt auf der Karte');
});

$('hier').onclick = () => {
  if (!navigator.geolocation) return fehler('Dieser Browser kann den Standort nicht bestimmen. Such einen Ort oder tippe auf die Karte.');
  fehler();
  $('hier').disabled = true; $('startname').textContent = 'Standort wird bestimmt …';
  navigator.geolocation.getCurrentPosition((p) => {
    $('hier').disabled = false;
    setzeStart({ lat: p.coords.latitude, lon: p.coords.longitude }, 'Mein Standort');
  }, (f) => {
    $('hier').disabled = false; $('startname').textContent = 'Oder tippe auf die Karte.';
    fehler(f.code === 1 ? 'Der Standort ist für diese Seite gesperrt. Such einen Ort oder tippe auf die Karte.' : 'Kein Standort gefunden. Such einen Ort oder tippe auf die Karte.');
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
};

// Nominatim, bei Fehler Photon (beide mit OpenStreetMap-Daten)
async function sucheOrt(q) {
  const hol = async (url) => {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(r.status);
    return r.json();
  };
  try {
    const d = await hol(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=de&q=${encodeURIComponent(q)}`);
    return d.map((t) => ({ lat: +t.lat, lon: +t.lon, name: t.display_name }));
  } catch (e) {
    console.warn('Nominatim:', e);
    const d = await hol(`https://photon.komoot.io/api/?lang=de&limit=6&q=${encodeURIComponent(q)}`);
    return d.features.map(({ geometry: g, properties: p }) => ({ lat: g.coordinates[1], lon: g.coordinates[0],
      name: [...new Set([p.name, [p.street, p.housenumber].filter(Boolean).join(' '), p.city, p.state].filter(Boolean))].join(', ') }));
  }
}
$('suche').onsubmit = async (e) => {
  e.preventDefault();
  const q = $('q').value.trim();
  if (!q) return;
  $('q').blur(); fehler();
  try {
    const liste = [];
    for (const p of await sucheOrt(q)) if (!liste.some((x) => abstand(x, p) < 300)) liste.push(p);
    if (!liste.length) return fehler(`„${q}“ wurde nicht gefunden. Versuch es mit Straße und Stadt.`);
    const kurz = (n) => n.split(', ').slice(0, 4).join(', ');
    if (liste.length === 1) return setzeStart(liste[0], kurz(liste[0].name));
    $('treffer').replaceChildren(...liste.slice(0, 3).map((p) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = kurz(p.name);
      b.onclick = () => setzeStart(p, kurz(p.name));
      return b;
    }));
    $('treffer').hidden = false;
  } catch { fehler('Die Ortssuche antwortet nicht. Tippe den Start auf der Karte an.'); }
};

for (const b of document.querySelectorAll('[data-km]')) b.onclick = () => {
  km = +b.dataset.km; versuch = 1; gesehen = new Set();
  markiereLaenge(); fehler();
  if (start) los(); else $('startname').textContent = 'Jetzt noch den Start wählen, auch per Tipp auf die Karte.';
};
function markiereLaenge() {
  for (const b of document.querySelectorAll('[data-km]')) b.setAttribute('aria-pressed', String(+b.dataset.km === km));
}

// Bahn-Orte holen: Server nacheinander im Abstand von 5 s oder sofort bei Fehler, zwei Durchgänge; die erste Antwort zählt
async function bahnorte(p, laenge, signal) {
  const schluessel = [p.lat.toFixed(4), p.lon.toFixed(4), laenge].join();
  if (speicher.has(schluessel)) return speicher.get(schluessel);
  const text = abfrage(p, reichweite(laenge)), schluss = new AbortController();
  const s = AbortSignal.any ? AbortSignal.any([signal, schluss.signal, AbortSignal.timeout(45000)]) : signal;
  const frage = async (url) => {
    const r = await fetch(url, { method: 'POST', body: new URLSearchParams({ data: text }), signal: s });
    if (!r.ok) throw new Error(r.status);
    const d = await r.json();
    if (d.remark && /error/i.test(d.remark)) throw new Error(d.remark);
    return d.elements;
  };
  const warte = (ms) => new Promise((ok) => setTimeout(ok, ms));
  const anfragen = [];
  try {
    for (const [i, url] of [...OVERPASS, ...OVERPASS].entries()) {
      if (i === OVERPASS.length) await Promise.race([warte(8000), Promise.any(anfragen).catch(() => warte(8000))]);
      if (s.aborted) break;
      const a = frage(url);
      a.catch((e) => console.warn(url, e));
      anfragen.push(a);
      const da = await Promise.race([a.then(() => true, () => false), Promise.any(anfragen).then(() => true, () => false), warte(5000)]);
      if (da) break;
    }
    const liste = orte(await Promise.any(anfragen));
    speicher.set(schluessel, liste);
    return liste;
  } finally { schluss.abort(); }
}
async function osrm(pfad, punkte, zusatz, signal) {
  const k = punkte.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';');
  const r = await fetch(`${OSRM}/${pfad}/v1/foot/${k}?${zusatz}`, { signal });
  const d = await r.json();
  if (d.code !== 'Ok') throw new Error(d.code);
  return d;
}

async function los() {
  lauf?.abort();
  const ich = lauf = new AbortController(), signal = ich.signal, laenge = km * 1000;
  fehler(); zeige('laden');
  let schritt = 'Orte';
  try {
    $('ladetext').textContent = 'Suche Bahn-Orte …';
    const nah = kandidaten(await bahnorte(start, laenge, signal), start, laenge);
    if (signal.aborted) return;
    if (!nah.length) return stopp(km < 8 ? `Bei ${km} km liegt kein Bahn-Ort in Reichweite. Wähl eine längere Runde oder einen anderen Start.` : 'Hier liegt kein Bahn-Ort in Reichweite. Wähl einen anderen Start.');
    schritt = 'Wege';
    $('ladetext').textContent = `${nah.length} ${nah.length === 1 ? 'Bahn-Ort' : 'Bahn-Orte'} gefunden, plane die Runde …`;
    const alle = [start, ...nah, ...hilfspunkte(start, laenge)];
    const tab = await osrm('table', alle, 'annotations=distance', signal);
    // Weg-Punkt neben dem Ort; was weiter als 200 m vom nächsten Weg liegt, fällt raus
    const pkt = alle.map((p, i) => ({ ...p, abseits: tab.sources[i].distance, weg: { lon: tab.sources[i].location[0], lat: tab.sources[i].location[1] } }));
    const nutzbar = pkt.map((p, i) => i).filter((i) => i === 0 || pkt[i].abseits <= 200);
    const liste = nutzbar.map((i) => pkt[i]), m = nutzbar.map((i) => nutzbar.map((j) => tab.distances[i][j]));
    const tour = plane(liste, m, laenge, { gesehen, saat: versuch }).map((i) => liste[i]);
    if (!tour.length) return stopp(`Die Bahn-Orte hier sind für ${km} km zu Fuß zu weit weg. Wähl eine längere Runde oder einen anderen Start.`);
    const weg = await osrm('route', [start, ...tour.map((p) => p.weg), start], 'overview=full&geometries=geojson', signal);
    if (signal.aborted) return;
    const r = weg.routes[0];
    runde = { start, laenge: r.distance, linie: r.geometry.coordinates, punkte: tour, halte: tour.filter((p) => !p.hilf) };
    zeichne();
  } catch (e) {
    if (signal.aborted) return;
    console.error(e);
    stopp(schritt === 'Orte' ? 'Der OpenStreetMap-Server ist gerade überlastet. Versuch es in einer Minute noch mal.' : 'Der Wegeplaner antwortet nicht. Versuch es gleich noch mal.');
  }
}
function stopp(text) { ebene.clearLayers(); runde = null; km = 0; markiereLaenge(); zeige('wahl'); fehler(text); }
$('abbruch').onclick = () => { lauf?.abort(); stopp(); };

function zeichne() {
  ebene.clearLayers();
  const ll = runde.linie.map(([lon, lat]) => [lat, lon]);
  // Route wie eine Bahnlinie auf alten Karten: schwarz mit weißen Strichen
  const linie = L.polyline(ll, { color: '#18201c', weight: 8, interactive: false }).addTo(ebene);
  L.polyline(ll, { color: '#fff', weight: 4, dashArray: '12 12', lineCap: 'butt', interactive: false }).addTo(ebene);
  marken = runde.halte.map((o, i) => L.marker([o.lat, o.lon], { icon: L.divIcon({ className: '', html: `<div class="nr">${i + 1}</div>`, iconSize: [30, 30] }), alt: `${i + 1}. ${titel(o)}`, zIndexOffset: 100 })
    .on('click', () => zeigeHalt(i)).addTo(ebene));
  const min = Math.round(runde.laenge / 4500 * 60 / 5) * 5;
  $('masse').textContent = `${(runde.laenge / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km, ca. ${min < 60 ? `${min} Min.` : `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')} Std.`}`;
  $('mapy').href = mapy(start, runde.punkte.map((p) => p.weg));
  zeige('ergebnis');
  zeigeHalt(0, false);
  requestAnimationFrame(() => { karte.invalidateSize({ pan: false }); karte.fitBounds(linie.getBounds().extend(L.latLngBounds(runde.halte.map((o) => [o.lat, o.lon]))), { padding: [28, 28] }); });
}
function zeigeHalt(i, schwenk = true) {
  const n = runde.halte.length, o = runde.halte[halt = (i + n) % n];
  $('haltnr').textContent = `Halt ${halt + 1} von ${n}`;
  $('haltname').textContent = titel(o);
  const teile = [];
  if (o.name) teile.push(o.bez);
  if (o.jahr) teile.push(`seit ${o.jahr}`);
  if (o.abseits > 40) teile.push(`${Math.round(o.abseits / 10) * 10} m neben dem Weg`);
  $('haltinfo').textContent = teile.join(', ');
  const w = /^([a-z-]+):(.+)$/.exec(o.wiki);
  if (w) {
    const a = document.createElement('a');
    a.href = `https://${w[1]}.wikipedia.org/wiki/${encodeURIComponent(w[2].replace(/ /g, '_'))}`;
    a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Wikipedia';
    $('haltinfo').append(teile.length ? ' · ' : '', a);
  }
  $('vor').disabled = $('nach').disabled = n < 2;
  marken.forEach((mk, j) => { mk.getElement()?.firstChild.classList.toggle('aktiv', j === halt); mk.setZIndexOffset(j === halt ? 500 : 100); });
  if (schwenk) karte.panInside([o.lat, o.lon], { padding: [40, 40] });
}
$('vor').onclick = () => zeigeHalt(halt - 1);
$('nach').onclick = () => zeigeHalt(halt + 1);
$('zurueck').onclick = () => { ebene.clearLayers(); runde = null; km = 0; markiereLaenge(); zeige('wahl'); };
$('andere').onclick = () => { for (const o of runde.halte) gesehen.add(o.id); versuch++; los(); };

$('gpx').onclick = async () => {
  const name = `Bahnbummel ${(runde.laenge / 1000).toFixed(1).replace('.', ',')} km`;
  const datei = new File([gpx(name, runde.linie, runde.halte)], `bahnbummel-${new Date().toISOString().slice(0, 10)}.gpx`, { type: 'application/gpx+xml' });
  // Am Handy über „Teilen“ direkt an Mapy & Co., sonst als Download
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [datei] })) {
    try { await navigator.share({ files: [datei] }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(datei); a.download = datei.name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
};

// Fester Start als Lesezeichen: …/bahnbummel/#48.3984,9.9916
const fest = /^#(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)$/.exec(location.hash);
if (fest && Math.abs(fest[1]) <= 85 && Math.abs(fest[2]) <= 180) setzeStart({ lat: +fest[1], lon: +fest[2] }, 'aus dem Lesezeichen');
