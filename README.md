# Bahnbummel

Plant kurze Rundspaziergänge zu Bahn-Orten in der Nähe: Startpunkt wählen, Länge antippen, loslaufen. Ohne Konto, Schlüssel oder eigenen Server.

**Öffnen:** https://thepith.github.io/bahnbummel/

## Bedienung

1. **Start:** „Mein Standort“, Ortssuche oder Tipp auf die Karte.
2. **Länge:** 2, 3, 5 oder 8 km. Die Planung startet sofort.

Fester Start als Lesezeichen: Koordinaten anhängen, z. B. `#48.3984,9.9916`.

Danach: Halte durchblättern, Runde in **Mapy** öffnen, als **GPX** teilen oder mit **Andere Runde** neue Orte bekommen.

Das GPX enthält genau die gezeigte Strecke. Mapy bekommt nur die Zwischenpunkte und rechnet die Wege selbst, deshalb kann die Länge dort leicht abweichen.

## Was zählt als Bahn-Ort?

Alles aus OpenStreetMap: ausgestellte Loks, Museen, Drehscheiben, Lokschuppen, Wasserkräne, ehemalige Bahnhöfe, Stellwerke, benannte Bahnbrücken, Denkmäler, Bahntrassenwege, stillgelegte Strecken und normale Bahnhöfe. Seltenes zählt mehr (`ARTEN` in `kern.js`). Orte mehr als 200 m neben dem nächsten Fußweg fallen raus. Nicht alles ist zugänglich, manches sieht man nur von außen.

## Dienste

Orte: Overpass API (overpass-api.de, Ersatz ovp.dresel.systems und overpass.private.coffee). Wege: OSRM von FOSSGIS. Ortssuche: Nominatim, Ersatz Photon. Der Startpunkt geht an diese Dienste; auf dem Gerät bleibt nur der letzte Kartenausschnitt gespeichert. Daten und Karte: © OpenStreetMap-Mitwirkende (ODbL). Kartenbibliothek: Leaflet (BSD-2).

## Tests

```
node --test
```
