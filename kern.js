// Rechenkern ohne Browser-Abhängigkeiten: Bahn-Orte erkennen, Runde wählen, Export bauen

const RAD = Math.PI / 180;
export function abstand(a, b) {
  const x = (b.lon - a.lon) * RAD * Math.cos((a.lat + b.lat) / 2 * RAD), y = (b.lat - a.lat) * RAD;
  return Math.hypot(x, y) * 6371000;
}
export function versetzt(p, meter, grad) {
  return { lat: p.lat + meter * Math.cos(grad * RAD) / 111195,
    lon: p.lon + meter * Math.sin(grad * RAD) / (111195 * Math.cos(p.lat * RAD)) };
}

// Luftlinie, bis zu der sich ein Ort für die gewünschte Länge lohnt (Hin- und Rückweg mit Umwegen)
export const reichweite = (laenge) => laenge / 2.3;

const ALT = 'station|halt|signal_box|crossing_box|turntable|roundhouse|water_crane|water_tower|engine_shed';
export function abfrage(p, radius) {
  const no = versetzt(p, radius * Math.SQRT2, 45), sw = versetzt(p, radius * Math.SQRT2, 225);
  const box = [sw.lat, sw.lon, no.lat, no.lon].map((z) => z.toFixed(5)).join(',');
  const wort = 'bahn|gleis|lokomotiv|dampflok|stellwerk';
  return `[out:json][timeout:25][bbox:${box}];(
nwr[railway~"^(${ALT}|traverser|museum|monument|coaling_facility|workshop)$"];
nwr["disused:railway"~"^(${ALT})$"];
nwr["abandoned:railway"~"^(${ALT})$"];
nwr["railway:historic"~"^(${ALT})"];
nwr[historic~"^(railway|railway_station|locomotive|railway_car|railway_carriage|tram|train)$"];
way["railway:preserved"=yes];
nwr[building=train_station];
nwr[tourism][name~"${wort}",i];
nwr[historic][name~"${wort}",i];
way[man_made=bridge][name~"bahn|viadukt",i];
way[railway][bridge]["bridge:name"];
way[railway=abandoned][highway];
way[railway~"^(disused|abandoned)$"][usage~"^(main|branch)$"];
);out center tags 500;
${spotAbfrage(p, Math.min(radius, 3500))}`;
}
// Trainspotting: Wege-Brücken über befahrene Strecken (mit Geometrie), Bahnübergänge, Aussichtspunkte an der Strecke
function spotAbfrage(p, radius) {
  const no = versetzt(p, radius * Math.SQRT2, 45), sw = versetzt(p, radius * Math.SQRT2, 225);
  const box = [sw.lat, sw.lon, no.lat, no.lon].map((z) => z.toFixed(5)).join(',');
  return `way[railway=rail][usage~"^(main|branch)$"][!service](${box})->.g;
way(around.g:3)[highway][bridge][bridge!=no][highway!~"^(motorway|motorway_link|trunk|trunk_link|proposed|construction)$"][foot!=no][access!~"^(private|no)$"]->.b;
.b out tags geom;
way.g(around.b:3);out tags geom;
node(w.g)[railway~"^(level_crossing|crossing)$"](${box});out;
node(around.g:120)[tourism=viewpoint];out;`;
}

function schnitt(a, b, c, d) {
  const k = Math.cos(a.lat * RAD), x = (p, q) => (q.lon - p.lon) * k, y = (p, q) => q.lat - p.lat;
  const n = x(a, b) * y(c, d) - y(a, b) * x(c, d);
  if (!n) return null;
  const s = (x(a, c) * y(c, d) - y(a, c) * x(c, d)) / n, t = (x(a, c) * y(a, b) - y(a, c) * x(a, b)) / n;
  return s >= 0 && s <= 1 && t >= 0 && t <= 1 ? { lat: a.lat + s * (b.lat - a.lat), lon: a.lon + s * (b.lon - a.lon) } : null;
}
function verlauf(a, b) {
  const g = (Math.atan2((b.lon - a.lon) * Math.cos(a.lat * RAD), b.lat - a.lat) / RAD + 360) % 180;
  return ['Nord–Süd', 'Nordost–Südwest', 'Ost–West', 'Südost–Nordwest'][Math.round(g / 45) % 4];
}
const ebeneVon = (t) => t.layer != null ? +t.layer || 0 : t.tunnel && t.tunnel !== 'no' ? -1 : t.bridge && t.bridge !== 'no' ? 1 : 0;
export function spots(elemente) {
  const wege = elemente.filter((e) => e.geometry && e.tags), roh = [];
  const gleise = wege.filter((e) => e.tags.railway === 'rail' && (!e.tags.tunnel || e.tags.tunnel === 'no'));
  for (const w of wege) {
    const t = w.tags;
    if (!t.highway || t.railway || t.bus === 'yes' || /^(use_sidepath)$/.test(t.foot || '')) continue;
    const punkte = [], strecken = new Set(), tempi = [];
    let richtung = '', anzahl = 0;
    for (const g of gleise) {
      if (ebeneVon(t) <= ebeneVon(g.tags)) continue; // Weg muss über dem Gleis liegen
      let x = null;
      for (let i = 1; i < w.geometry.length && !x; i++) for (let j = 1; j < g.geometry.length && !x; j++) {
        const [a, b, c, d] = [w.geometry[i - 1], w.geometry[i], g.geometry[j - 1], g.geometry[j]];
        if (a && b && c && d && (x = schnitt(a, b, c, d))) richtung ||= verlauf(c, d);
      }
      if (!x) continue;
      punkte.push(x); anzahl += Math.max(1, parseInt(g.tags.tracks) || 1);
      if (g.tags.name) strecken.add(g.tags.name);
      for (const k of ['maxspeed', 'maxspeed:forward', 'maxspeed:backward']) if (/^\d+$/.test(g.tags[k] || '')) tempi.push(+g.tags[k]);
    }
    if (!punkte.length) continue;
    const fuss = /^(footway|path|pedestrian|cycleway|steps|track|living_street)$/.test(t.highway);
    const name = t['bridge:name'] || t.loc_name || (/steg|brücke/i.test(t.name || '') ? t.name : '');
    const fakten = [['Gleise', anzahl === 1 ? '1 Streckengleis' : `${anzahl} Streckengleise`], ['Verlauf', richtung]];
    if (strecken.size) fakten.push(['Strecke', [...strecken].join(', ')]);
    if (tempi.length) fakten.push(['Tempo', `bis ${Math.max(...tempi)} km/h`]);
    if (t.covered === 'yes') fakten.push(['Hinweis', 'überdacht, Sicht evtl. eingeschränkt']);
    roh.push({ lat: punkte.reduce((n, p) => n + p.lat, 0) / punkte.length, lon: punkte.reduce((n, p) => n + p.lon, 0) / punkte.length,
      art: 'spotbruecke', name, fakten, punkte: 5 + Math.min(anzahl, 4) * 0.7 + (fuss ? 1 : 0), id: `way/${w.id}` });
  }
  for (const e of elemente) {
    const t = e.tags;
    if (e.type !== 'node' || !t) continue;
    const art = /^(level_)?crossing$/.test(t.railway || '') ? 'spotuebergang' : t.tourism === 'viewpoint' ? 'spotblick' : '';
    if (!art) continue;
    const schranke = t['crossing:barrier'], fakten = art === 'spotuebergang' && schranke ? [['Schranken', schranke === 'no' ? 'nein' : 'ja']] : [];
    roh.push({ lat: e.lat, lon: e.lon, art, name: art === 'spotblick' ? t.name || '' : '', fakten, punkte: art === 'spotblick' ? 6 : 5, id: `node/${e.id}` });
  }
  roh.sort((a, b) => b.punkte - a.punkte);
  const aus = [];
  for (const o of roh) {
    const nah = aus.find((x) => abstand(x, o) < 120);
    if (nah) { if (nah.art === o.art) nah.name ||= o.name; } else aus.push({ ...o, bez: ARTEN[o.art][0], wiki: '', wikidata: '', jahr: '', tags: {} });
  }
  return aus;
}
export const istSpot = (o) => /^spot/.test(o.art || '');

// Art → [Bezeichnung, Punkte]. Mehr Punkte = lohnt eher den Weg.
export const ARTEN = {
  lok: ['Ausgestelltes Schienenfahrzeug', 10], museum: ['Bahnmuseum', 9], drehscheibe: ['Drehscheibe', 9],
  lokschuppen: ['Lokschuppen', 9], wasserkran: ['Wasserkran', 8], wasserturm: ['Wasserturm', 7],
  altbahnhof: ['Ehemaliger Bahnhof', 8], bruecke: ['Bahnbrücke', 7], denkmal: ['Bahn-Denkmal', 7],
  altstellwerk: ['Ehemaliges Stellwerk', 7], schranke: ['Schrankenposten', 6], stellwerk: ['Stellwerk', 5],
  bahnhof: ['Bahnhof', 5], trasse: ['Weg auf alter Bahntrasse', 6], schiebebuehne: ['Schiebebühne', 6],
  bekohlung: ['Bekohlungsanlage', 7], haltepunkt: ['Haltepunkt', 3], werk: ['Bahnwerkstatt', 3],
  estw: ['Elektronisches Stellwerk', 2], ubahn: ['U-Bahn- oder Stadtbahn-Station', 1], strecke: ['Stillgelegte Strecke', 2],
  museumsbahn: ['Museumsbahn', 7], altgleis: ['Historisches Gleis', 4], signal: ['Historisches Signal', 6], prellbock: ['Historischer Prellbock', 5],
  tunnel: ['Historischer Bahntunnel', 6], altbau: ['Historisches Bahngebäude', 6],
  spotbruecke: ['Trainspotting: Brücke über die Gleise', 6], spotuebergang: ['Trainspotting: Bahnübergang', 5], spotblick: ['Trainspotting: Aussichtspunkt', 6],
  spotfoto: ['Trainspotting: Beliebte Fotostelle', 6],
  info: ['Infotafel oder Infostelle', 4], sonst: ['Bahn-Ort', 5],
};

// Was man an so einem Ort sieht, falls es keinen eigenen Text gibt
export const ERKLAERT = {
  lok: 'Hier steht ein altes Schienenfahrzeug als Ausstellungsstück.',
  museum: 'Ein Museum rund um die Bahn. Schau vor dem Besuch nach den Öffnungszeiten.',
  drehscheibe: 'Eine drehbare Gleisbrücke. Auf ihr werden Loks gewendet oder auf die Gleise eines Lokschuppens verteilt. Vor allem Dampfloks mussten gewendet werden.',
  lokschuppen: 'Hier werden oder wurden Loks abgestellt und gewartet. Ringförmige Schuppen liegen meist an einer Drehscheibe.',
  wasserkran: 'Aus dem schwenkbaren Kran bekamen Dampfloks ihr Wasser.',
  wasserturm: 'Der Turm speicherte Wasser für die Dampfloks und sorgte für den nötigen Druck.',
  altbahnhof: 'Hier hielten früher Züge. Oft erkennt man noch das Empfangsgebäude oder den Bahnsteig.',
  bruecke: 'Eine Brücke mit Bezug zur Bahn: Entweder fahren Züge darüber oder sie führt über die Gleise.',
  denkmal: 'Ein Denkmal oder eine Gedenktafel mit Bezug zur Bahn.',
  altstellwerk: 'Von hier wurden früher Weichen und Signale gestellt.',
  schranke: 'Von so einem Posten aus wurden die Schranken eines Bahnübergangs bedient.',
  stellwerk: 'Von hier werden Weichen und Signale gestellt.',
  estw: 'Ein elektronisches Stellwerk: Computer steuern Weichen und Signale. Von außen meist ein schlichter Zweckbau.',
  bahnhof: 'Ein Bahnhof mit Zugverkehr.',
  haltepunkt: 'Eine kleine Station ohne Weichen: Züge halten hier nur, sie können nicht wenden oder überholen.',
  trasse: 'Hier verläuft der Weg auf einer ehemaligen Bahnstrecke. Typisch sind sanfte Steigungen, weite Kurven, Dämme und Einschnitte.',
  schiebebuehne: 'Eine seitlich fahrbare Gleisbrücke, die Fahrzeuge zwischen parallelen Gleisen versetzt.',
  bekohlung: 'Hier wurden Dampfloks mit Kohle beladen.',
  werk: 'In dieser Werkstatt werden Züge gewartet. Zu sehen ist sie meist nur von außen.',
  ubahn: 'Eine Station der U-Bahn oder Stadtbahn.',
  strecke: 'Ein Streckengleis, das nicht mehr befahren wird. Je nach Stelle sieht man Schienen, Schotter oder nur noch den Verlauf.',
  info: 'Hier gibt es Informationen zu einem Bahnthema.',
  museumsbahn: 'Auf diesem Gleis fahren historische Züge, meist nur an bestimmten Tagen. Den Fahrplan hat der Betreiber.',
  altgleis: 'Ein Gleis, das als historisch eingetragen ist.',
  signal: 'Ein altes Eisenbahnsignal, das erhalten geblieben ist.',
  prellbock: 'Ein alter Prellbock. Er schließt ein Gleis ab und verhindert, dass Fahrzeuge darüber hinausrollen.',
  tunnel: 'Ein historischer Bahntunnel. Zu sehen ist meist nur das Portal.',
  altbau: 'Ein altes Gebäude, das zur Bahn gehörte.',
  spotbruecke: 'Von hier siehst du die Züge unter dir durchfahren. Geländer oder Schutzgitter können die Sicht einschränken.',
  spotuebergang: 'Hier kommen die Züge ganz nah vorbei. Bleib hinter Schranke oder Andreaskreuz und geh nie auf die Gleise.',
  spotblick: 'Ein Aussichtspunkt direkt an der Bahnstrecke. Ob die Züge frei zu sehen sind, ist nicht eingetragen.',
  spotfoto: 'Hier sind mehrere Zugfotos entstanden, die auf Wikimedia Commons liegen. Manche können älter sein, und nicht jeder Standort ist noch zugänglich.',
  sonst: 'Dieser Ort hat mit der Bahn zu tun. Was genau dort steht, ist in OpenStreetMap nicht näher angegeben.',
};

const sauber = (t) => String(t || '').split(';').map((x) => x.trim()).filter(Boolean).join(', ');
// Eckdaten aus den OpenStreetMap-Angaben: [[Bezeichnung, Wert]]
export function eckdaten(o) {
  const t = o.tags || {}, aus = [...(o.fakten || [])];
  const dazu = (k, w) => { w = sauber(w); if (w && w.length <= 140) aus.push([k, w]); };
  const datum = (d) => { const m = /^(\d{4})(?:-(\d\d))?(?:-(\d\d))?$/.exec(d || ''); return m ? [m[3] && +m[3], m[2] && +m[2], m[1]].filter(Boolean).join('.') : d; };
  dazu('Seit', datum(t.start_date));
  dazu('Bis', datum(t.end_date));
  dazu('Baureihe', t['railway:class'] || t.model);
  dazu('Hersteller', t.manufacturer);
  dazu('Architekt', t.architect);
  dazu('Betreiber', t.operator);
  dazu('Öffnungszeiten', t.opening_hours);
  if (o.schutz || (t.heritage && t.heritage !== 'no')) dazu('Denkmalschutz', 'ja');
  if (/^(private|no)$/.test(t.access || '')) dazu('Zugang', 'nicht öffentlich');
  if (o.quelle) dazu('Quelle', o.quelle);
  return aus;
}
export const eigentext = (o) => { const t = o.tags || {}; return t['description:de'] || t.description || t['inscription:de'] || t.inscription || ''; };

export function erkenne(t) {
  const frueher = t['disused:railway'] || t['abandoned:railway'] || t['railway:historic'] || '';
  const r = t.railway || '', stillgelegt = t.disused === 'yes' || t.abandoned === 'yes';
  const alt = (w) => new RegExp(`^${w}`).test(frueher);
  const ist = (w) => r === w || alt(w);
  if (/^(locomotive|railway_car|railway_carriage|tram|train)$/.test(t.historic || '')) return 'lok';
  if (r === 'museum') return 'museum';
  if (ist('turntable')) return 'drehscheibe';
  if (ist('roundhouse') || ist('engine_shed')) return 'lokschuppen';
  if (ist('water_crane')) return 'wasserkran';
  if (ist('water_tower')) return 'wasserturm';
  if (r === 'coaling_facility') return 'bekohlung';
  if (r === 'traverser') return 'schiebebuehne';
  if (ist('crossing_box')) return 'schranke';
  if (ist('signal_box') && t['railway:signal_box'] === 'electronic') return 'estw';
  if (alt('signal_box') || (r === 'signal_box' && stillgelegt)) return 'altstellwerk';
  if (r === 'signal_box') return 'stellwerk';
  if (r === 'workshop') return 'werk';
  if (r === 'station' || r === 'halt') {
    if (stillgelegt) return 'altbahnhof';
    if (/^(subway|light_rail)$/.test(t.station || '') || (t.subway === 'yes' && t.train !== 'yes')) return 'ubahn';
    return r === 'halt' ? 'haltepunkt' : 'bahnhof';
  }
  if (alt('station') || alt('halt') || t.historic === 'railway_station') return 'altbahnhof';
  if (t.building === 'train_station') return 'bahnhof';
  if (r === 'monument') return 'denkmal';
  // Ab hier zählt der Name; Autobahn, Seilbahn, Kegelbahn usw. sind keine Eisenbahn
  const name = t['bridge:name'] || t.name || '';
  const fremd = /(auto|kegel|bowling|seil|renn|kart|eis|lauf|rodel|minigolf|schwebe|luft|flug)bahn(?!hof)|gleisdreieck/i.test(name.replace(/eisenbahn/ig, 'Zug'));
  if (/^(rail|narrow_gauge|disused|abandoned|preserved)$/.test(r) && t.bridge && t['bridge:name']) return 'bruecke';
  if (t.man_made === 'bridge') return fremd ? null : 'bruecke';
  if (/^(abandoned|disused)$/.test(r)) return t.highway ? 'trasse' : t.usage || t.historic === 'railway' ? 'strecke' : null;
  if (/^(razed|dismantled)$/.test(r)) return null; // nichts mehr zu sehen
  if (t['railway:preserved'] === 'yes' || (/^(rail|narrow_gauge)$/.test(r) && t.usage === 'tourism')) return 'museumsbahn';
  if (t.historic === 'railway') {
    if (/^(rail|narrow_gauge|preserved|light_rail|tram)$/.test(r)) return 'altgleis';
    if (r === 'signal') return 'signal';
    if (r === 'buffer_stop') return 'prellbock';
    if (t.bridge) return 'bruecke';
    if (t.tunnel) return 'tunnel';
    if (t.building) return 'altbau';
    if (/^(rail|narrow_gauge)$/.test(frueher)) return 'strecke';
    // Ohne jede Angabe, was es ist, lohnt der Umweg nicht
    return name || t.description || t.inscription || t.wikipedia || t.wikidata || t.wikimedia_commons ? 'sonst' : null;
  }
  if (fremd || /^(hotel|guest_house|apartment|hostel|chalet|motel|camp_site|caravan_site|picnic_site)$/.test(t.tourism || '')) return null;
  if (t.tourism === 'museum') return 'museum';
  if (t.tourism === 'information') return 'info';
  if (/^(memorial|monument)$/.test(t.historic || '')) return 'denkmal';
  if (t.historic || t.tourism) return 'sonst';
  return null;
}

export function orte(elemente) {
  const roh = [];
  for (const e of elemente) {
    const t = e.tags || {}, art = erkenne(t), p = e.center || e;
    if (!art || p.lat == null) continue;
    const [bez, basis] = ARTEN[art];
    const name = (art === 'bruecke' && t['bridge:name']) || (/^(strecke|trasse|altgleis)$/.test(art) ? '' : t.name) || '';
    const bekannt = t.wikipedia || t.wikidata || t.heritage || (t.historic && t.historic !== 'railway');
    const jahr = /^\d{4}/.exec(t.start_date || '');
    roh.push({ lat: +p.lat, lon: +p.lon, art, bez, name, punkte: basis + (bekannt ? 2 : 0),
      wiki: t.wikipedia || '', wikidata: /^Q\d+$/.test(t.wikidata || '') ? t.wikidata : '', tags: t, jahr: jahr ? jahr[0] : '', id: `${e.type}/${e.id}` });
  }
  roh.sort((a, b) => b.punkte - a.punkte || (b.name ? 1 : 0) - (a.name ? 1 : 0));
  const aus = [];
  for (const o of roh) {
    const doppelt = aus.find((x) => {
      const d = abstand(x, o);
      if (o.name && o.name === x.name && d < 300) return true;
      if (/^(strecke|trasse|altgleis|museumsbahn)$/.test(o.art)) return d < (o.art === x.art ? 700 : 150);
      return o.art === x.art && d < 60 || /bahnhof|haltepunkt/.test(o.art) && /bahnhof/.test(x.art) && d < 150;
    });
    if (doppelt) { doppelt.wiki ||= o.wiki; doppelt.wikidata ||= o.wikidata; doppelt.tags = { ...o.tags, ...doppelt.tags }; doppelt.jahr ||= o.jahr; } else aus.push(o);
  }
  // Spots dazu; dieselbe Brücke nicht doppelt führen
  for (const s of spots(elemente)) {
    const i = s.art === 'spotbruecke' ? aus.findIndex((x) => x.art === 'bruecke' && abstand(x, s) < 80) : -1;
    if (i >= 0) { const [b] = aus.splice(i, 1); Object.assign(s, { name: b.name || s.name, wiki: b.wiki, wikidata: b.wikidata, tags: b.tags, jahr: b.jahr }); }
    aus.push(s);
  }
  return aus;
}

// ---- Wikidata: Bahn-Orte im Umkreis, erkannt am deutschen Namen der Objektart oder des Orts
export function wikidataAbfrage(p, radius) {
  return `SELECT ?i ?l ?c (GROUP_CONCAT(DISTINCT ?tl;separator="|") AS ?typen) (SAMPLE(?b) AS ?bild) (SAMPLE(?s) AS ?schutz) (MIN(?v) AS ?von) (MIN(?e) AS ?ende) WHERE {
SERVICE wikibase:around { ?i wdt:P625 ?c. bd:serviceParam wikibase:center "Point(${p.lon.toFixed(5)} ${p.lat.toFixed(5)})"^^geo:wktLiteral; wikibase:radius "${(radius / 1000).toFixed(2)}". }
?i wdt:P31 ?t. ?t rdfs:label ?tl. FILTER(LANG(?tl)="de")
OPTIONAL { ?i rdfs:label ?l. FILTER(LANG(?l)="de") }
FILTER(REGEX(CONCAT(?tl," ",COALESCE(?l,"")),"bahn|stellwerk|lokschuppen|lokomotiv|drehscheibe|viadukt","i"))
OPTIONAL { ?i wdt:P18 ?b } OPTIONAL { ?i wdt:P1435 ?s } OPTIONAL { ?i wdt:P1619|wdt:P571 ?v } OPTIONAL { ?i wdt:P576|wdt:P3999 ?e }
} GROUP BY ?i ?l ?c LIMIT 200`;
}
function wikidataArt(typen, name, schutz, ende) {
  if (/stra(ß|ss)enbahn|u-bahn|stadtbahn|busbahnhof|autobahn|seilbahn|schwebebahn|rennbahn|kegelbahn|eisbahn|flugbahn|bahnstrecke|eisenbahnlinie|unfall|unternehmen|verein|(^|\|)(straße|platz|innerortsstraße|stadtviertel|hotel|gaststätte)/i.test(typen)) return null;
  if (/(straße|platz|allee|weg|hotel)$/i.test(name)) return null;
  const beides = `${typen}|${name}`;
  if (/drehscheibe/i.test(beides)) return /gleis|bahn|lok/i.test(beides) ? 'drehscheibe' : null;
  if (/lokschuppen|ringlokschuppen|bahnbetriebswerk/i.test(beides)) return 'lokschuppen';
  if (/stellwerk/i.test(beides)) return ende ? 'altstellwerk' : 'stellwerk';
  if (/(eisen)?bahnmuseum/i.test(beides)) return 'museum';
  if (/museums(eisen)?bahn/i.test(typen)) return 'museumsbahn';
  if (/lokomotive|schienenfahrzeug|triebwagen/i.test(typen)) return 'lok';
  if (/bahn.*brücke|viadukt/i.test(beides)) return 'bruecke';
  if (/bahntunnel/i.test(beides)) return 'tunnel';
  if (/empfangsgebäude|bahnwärterhaus|bahnhofsgebäude|güterschuppen/i.test(beides)) return 'altbau';
  if (/bahnhof|haltepunkt|bahnstation/i.test(typen)) return ende || /ehemalig|aufgelassen|stillgelegt/i.test(typen) ? 'altbahnhof' : /haltepunkt/i.test(typen) ? 'haltepunkt' : 'bahnhof';
  return schutz && /bahnhof|eisenbahn/i.test(name) ? 'altbau' : null;
}
export function wikidataOrte(antwort) {
  const aus = [];
  for (const z of antwort?.results?.bindings || []) {
    const w = (k) => z[k]?.value || '', m = /Point\(([-\d.]+) ([-\d.]+)\)/i.exec(w('c')), name = w('l');
    const art = m && name && wikidataArt(w('typen'), name, w('schutz'), w('ende'));
    if (!art) continue;
    let datei = '';
    try { datei = decodeURIComponent(w('bild').split('/Special:FilePath/')[1] || ''); } catch {}
    aus.push({ lat: +m[2], lon: +m[1], art, name, wikidata: w('i').split('/').pop(), datei, schutz: !!w('schutz'), jahr: /^(\d{4})-/.exec(w('von'))?.[1] || '' });
  }
  return aus;
}

// ---- Wikimedia Commons: Wo stehen mehrere Zugfotografen? Die Koordinate ist der Standort der Kamera.
export const commonsSuche = (p, radius) => `nearcoord:${Math.round(radius)}m,${p.lat.toFixed(5)},${p.lon.toFixed(5)} (Baureihe OR Lokomotive OR locomotive OR Triebwagen OR Güterzug OR Eisenbahn OR Bahnhof OR railway OR Hbf)`;
const ZUGWORT = /lokomotiv|locomotive|\b(diesel|dampf|e-|elektro|rangier)?lok\b|triebwagen|triebzug|\btrains?\b(?! station)|güterzug|dampfzug|intercity|express\b|baureihe/i;
const KUERZEL = /\b(ICE|IC|EC|TGV|RJX?|BR ?\d{3})\b|\b\d{3}[ .-]\d{3}\b/;
const istZugfoto = (t) => ZUGWORT.test(t) || KUERZEL.test(t) || (/\b(Hbf|Bf)\b|bahnhof/i.test(t) && /\b[1-9]\d{5,6}\b/.test(t));
export function fotostellen(antwort) {
  const fotos = [];
  for (const s of antwort?.query?.pages || []) {
    const k = s.coordinates?.find((x) => x.primary && x.type !== 'object') || null, titel = s.title.replace(/^File:/, '');
    if (!k || !istZugfoto(titel) || /innen|interior|board|anzeige|fahrplan|karte|\bmap\b|\.(svg|pdf|webm|ogv|tiff?)$/i.test(titel)) continue;
    // Bilderserien zählen nur einmal
    fotos.push({ lat: k.lat, lon: k.lon, datei: titel, serie: `${k.lat.toFixed(4)},${k.lon.toFixed(4)} ${titel.replace(/[^\p{L}]+/gu, ' ').toLowerCase()}` });
  }
  const aus = [];
  for (let offen = fotos; offen.length;) {
    let beste = null;
    for (const f of offen) {
      const nah = offen.filter((x) => abstand(f, x) <= 80), n = new Set(nah.map((x) => x.serie)).size;
      if (!beste || n > beste.n) beste = { f, nah, n };
    }
    if (beste.n < 3) break;
    aus.push({ lat: beste.f.lat, lon: beste.f.lon, datei: beste.f.datei, anzahl: beste.nah.length, serien: beste.n });
    offen = offen.filter((x) => !beste.nah.includes(x));
  }
  return aus;
}

const STATION = /^(bahnhof|haltepunkt|altbahnhof|altbau)$/;
export function ergaenze(liste, ausWikidata = [], ausCommons = []) {
  const aus = liste.map((o) => ({ ...o, fakten: [...(o.fakten || [])] }));
  const neu = (o, quelle) => aus.push({ bez: ARTEN[o.art][0], name: '', wiki: '', wikidata: '', jahr: '', tags: {}, fakten: [], ...o, quelle });
  for (const w of ausWikidata) {
    const da = aus.find((x) => x.wikidata && x.wikidata === w.wikidata) || aus.find((x) => {
      const d = abstand(x, w);
      return (x.name && x.name === w.name && d < 400) || (x.art === w.art && d < 120) || (STATION.test(x.art) && STATION.test(w.art) && d < 250) || (x.art === 'spotbruecke' && w.art === 'bruecke' && d < 80);
    });
    if (da) {
      if (w.schutz && !da.schutz) { da.schutz = true; da.punkte += 1; }
      da.wikidata ||= w.wikidata; da.datei ||= w.datei; da.name ||= w.name; da.jahr ||= w.jahr;
    } else neu({ ...w, punkte: ARTEN[w.art][1] + (w.schutz ? 2 : 0), id: `wikidata/${w.wikidata}`, fakten: w.jahr ? [['Seit', w.jahr]] : [] }, 'Wikidata');
  }
  for (const f of ausCommons) {
    const fakt = ['Zugfotos', `${f.anzahl} von hier auf Wikimedia Commons`];
    const da = aus.filter((x) => (istSpot(x) || /^(bahnhof|haltepunkt|bruecke)$/.test(x.art)) && !x.fakten.some(([k]) => k === fakt[0]))
      .map((x) => [abstand(x, f), x]).filter(([d]) => d < 130).sort((a, b) => a[0] - b[0])[0]?.[1];
    if (da) { da.fakten.push(fakt); da.punkte += Math.min(2, Math.log2(f.serien) / 2); da.datei ||= f.datei; }
    // Dicht neben einem schon bekannten Halt wäre es derselbe Ort noch einmal
    else if (!aus.some((x) => (istSpot(x) || STATION.test(x.art)) && abstand(x, f) < 130))
      neu({ lat: f.lat, lon: f.lon, art: 'spotfoto', datei: f.datei, punkte: 5 + Math.min(3, Math.log2(f.serien) / 1.5), id: `commons/${f.lat},${f.lon}`, fakten: [fakt] }, 'Wikimedia Commons');
  }
  return aus;
}

// Die besten Orte im Umkreis; nahe Orte zuerst, wenn sie gleich interessant sind
export function kandidaten(alle, start, laenge, max = 45) {
  const r = reichweite(laenge);
  return alle.map((o) => ({ ...o, luft: abstand(start, o) })).filter((o) => o.luft <= r)
    .sort((a, b) => (b.punkte - 4 * b.luft / r) - (a.punkte - 4 * a.luft / r)).slice(0, max);
}
// Hilfspunkte ohne Bahnbezug, mit denen eine zu kurze Runde verlängert wird
export function hilfspunkte(start, laenge) {
  const aus = [];
  for (const [f, dreh] of [[0.12, 0], [0.2, 22.5], [0.3, 0]])
    for (let g = 0; g < 360; g += 45) aus.push({ ...versetzt(start, laenge * f, g + dreh), hilf: true, punkte: 0 });
  return aus;
}

function zufall(saat) {
  return () => { saat = (saat + 0x6D2B79F5) | 0; let t = Math.imul(saat ^ (saat >>> 15), 1 | saat);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function rundenlaenge(m, tour) {
  let s = 0, vor = 0;
  for (const i of tour) { s += m[vor][i]; vor = i; }
  return s + m[vor][0];
}
function besterPlatz(m, tour, k) {
  let bestes = Infinity, platz = 0;
  for (let i = 0; i <= tour.length; i++) {
    const a = i ? tour[i - 1] : 0, b = i < tour.length ? tour[i] : 0;
    const mehr = m[a][k] + m[k][b] - m[a][b];
    if (mehr < bestes) { bestes = mehr; platz = i; }
  }
  return [bestes, platz];
}
function entwirre(m, tour) {
  for (let besser = true, n = 0; besser && n < 30; n++) {
    besser = false;
    for (let i = 0; i < tour.length - 1; i++) for (let j = i + 1; j < tour.length; j++) {
      const neu = [...tour.slice(0, i), ...tour.slice(i, j + 1).reverse(), ...tour.slice(j + 1)];
      if (rundenlaenge(m, neu) < rundenlaenge(m, tour) - 1) { tour = neu; besser = true; }
    }
  }
  return tour;
}

// punkte[0] ist der Start. m: Fußwege in Metern. Liefert die Reihenfolge als Indizes ohne Start.
export function plane(punkte, m, laenge, { gesehen = new Set(), saat = 1, maxOrte = laenge > 9000 ? 11 : 8 } = {}) {
  const w = zufall(saat), grenze = laenge * 1.1;
  const erreichbar = (i) => m[0][i] != null && m[i][0] != null && punkte.every((_, j) => m[i][j] != null || m[0][j] == null);
  const wert = (i) => punkte[i].punkte * (gesehen.has(punkte[i].id) ? 0.25 : 1) * ((punkte[i].abseits || 0) > 90 ? 0.7 : 1);
  const alle = punkte.map((_, i) => i).slice(1).filter(erreichbar);
  const ziele = alle.filter((i) => !punkte[i].hilf), helfer = alle.filter((i) => punkte[i].hilf);
  let beste = [], bestwert = -Infinity;
  for (let lauf = 0; lauf < 250; lauf++) {
    let tour = [], offen = ziele.slice(), l = 0;
    const streu = lauf ? 0.8 : 0;
    while (offen.length && tour.length < maxOrte) {
      let wahl = null;
      const voll = tour.filter((i) => istSpot(punkte[i])).length >= (laenge > 9000 ? 5 : 3); // Spots sollen die übrigen Orte nicht verdrängen
      for (const k of offen) {
        if (voll && istSpot(punkte[k])) continue;
        const [mehr, platz] = besterPlatz(m, tour, k);
        if (l + mehr > grenze) continue;
        const g = wert(k) / (Math.max(mehr, 0) + laenge * 0.05) * (1 + streu * (w() * 2 - 1));
        if (!wahl || g > wahl.g) wahl = { k, platz, g };
      }
      if (!wahl) break;
      tour.splice(wahl.platz, 0, wahl.k);
      tour = entwirre(m, tour);
      l = rundenlaenge(m, tour);
      offen = offen.filter((k) => k !== wahl.k);
    }
    // Viele gleiche Orte sind langweilig: jede Wiederholung einer Art zählt weniger
    const arten = {};
    const summe = tour.reduce((s, i) => { const n = arten[punkte[i].art] = (arten[punkte[i].art] || 0) + 1; return s + wert(i) / Math.sqrt(n); }, 0);
    const g = summe - 8 * Math.abs(laenge - l) / laenge;
    if (tour.length && g > bestwert) { bestwert = g; beste = tour; }
  }
  if (!beste.length) return [];
  // Zu kurz? Ein oder zwei Schlenker, die am nächsten an die Wunschlänge kommen
  const fehl = (t) => Math.abs(laenge - rundenlaenge(m, t));
  for (let n = 0; n < 2 && rundenlaenge(m, beste) < laenge * 0.9; n++) {
    let neu = beste;
    for (const h of helfer) {
      if (beste.includes(h)) continue;
      const t = beste.slice(); t.splice(besterPlatz(m, beste, h)[1], 0, h);
      if (rundenlaenge(m, t) <= grenze && fehl(t) < fehl(neu)) neu = t;
    }
    if (neu === beste) break;
    beste = neu;
  }
  return beste;
}

const xml = (s) => String(s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
export const titel = (o) => o.name || o.bez;
export function gpx(name, linie, halte) {
  const wpt = halte.map((o, i) => `  <wpt lat="${o.lat.toFixed(6)}" lon="${o.lon.toFixed(6)}"><name>${xml(`${i + 1}. ${titel(o)}`)}</name><desc>${xml([o.name && o.bez, o.text].filter(Boolean).join('. ') || o.bez)}</desc></wpt>`).join('\n');
  const trk = linie.map(([lon, lat]) => `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Bahnbummel" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${xml(name)}</name><copyright author="OpenStreetMap contributors"><license>https://www.openstreetmap.org/copyright</license></copyright></metadata>
${wpt}
  <trk><name>${xml(name)}</name><trkseg>
${trk}
  </trkseg></trk>
</gpx>
`;
}
// Mapy nimmt höchstens 15 Zwischenpunkte
export function mapy(start, punkte) {
  const k = (p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`;
  return `https://mapy.com/fnc/v1/route?mapset=outdoor&start=${k(start)}&end=${k(start)}&routeType=foot_fast&waypoints=${punkte.slice(0, 15).map(k).join(';')}`;
}
