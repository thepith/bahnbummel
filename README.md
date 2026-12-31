# Bahnbummel

Plant kurze Rundspaziergänge zu Bahn-Orten in der Nähe: Startpunkt wählen, Länge antippen, loslaufen. Ohne Konto, Schlüssel oder eigenen Server.

**Öffnen:** https://thepith.github.io/bahnbummel/

## Bedienung

1. **Start:** „Mein Standort“, Ortssuche oder Tipp auf die Karte.
2. **Länge:** 1 bis 15 km in Schritten von 0,5 km. Regler loslassen, dann wird geplant.

Fester Start als Lesezeichen: Koordinaten anhängen, z. B. `#48.3984,9.9916`.

Danach: Halte durchblättern, unter **Mehr zum Ort** Foto, Text und Eckdaten ansehen, Runde in **Mapy** öffnen, als **GPX** teilen oder mit **Andere Runde** neue Orte bekommen.

Das GPX enthält genau die gezeigte Strecke. Mapy bekommt nur die Zwischenpunkte und rechnet die Wege selbst, deshalb kann die Länge dort leicht abweichen.

## Was zählt als Bahn-Ort?

Vor allem aus OpenStreetMap: ausgestellte Loks, Museen, Drehscheiben, Lokschuppen, Wasserkräne, ehemalige Bahnhöfe, Stellwerke, benannte Bahnbrücken, Denkmäler, Bahntrassenwege, stillgelegte Strecken und normale Bahnhöfe. Seltenes zählt mehr (`ARTEN` in `kern.js`). Orte mehr als 200 m neben dem nächsten Fußweg fallen raus. Nicht alles ist zugänglich, manches sieht man nur von außen.

Dazu kommen Bahn-Orte aus **Wikidata** (Bahnhöfe, Brücken, denkmalgeschützte Bahngebäude). Was OpenStreetMap schon kennt, wird nur ergänzt. Bei Orten aus den Zusatzquellen steht die Quelle unter „Mehr zum Ort“.

## Trainspotting

Gelbe Halte sind Stellen zum Züge schauen. OpenStreetMap kennt dafür kein eigenes Merkmal, deshalb werden sie berechnet: Wege-Brücken über befahrene Strecken, Bahnübergänge und Aussichtspunkte höchstens 120 m neben der Strecke. Stellen, an denen für **Wikimedia Commons** mindestens drei verschiedene Zugfotos entstanden sind, zählen auch dazu (Bilderserien nur einmal). Pro Runde sind es höchstens drei, ab 9,5 km fünf. Freie Sicht, Schutzgitter und Zugzahlen sind nicht eingetragen.

## Dienste

Orte: Overpass API (overpass-api.de, Ersatz ovp.dresel.systems und overpass.private.coffee). Wege: OSRM von FOSSGIS. Weitere Orte, Texte und Fotos: Wikipedia, Wikidata und Wikimedia Commons (Urheber und Lizenz stehen am Bild). Ortssuche: Nominatim, Ersatz Photon. Der Startpunkt geht an diese Dienste; auf dem Gerät bleiben nur der letzte Kartenausschnitt und die letzte Länge gespeichert. Daten und Karte: © OpenStreetMap-Mitwirkende (ODbL). Kartenbibliothek: Leaflet (BSD-2).

## Tests

```
node --test
```
