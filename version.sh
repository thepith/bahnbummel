#!/bin/sh
# Vor jedem Push: neue Versionsnummer, damit Browser keine alten Dateien mischen
v=$(date +%Y%m%d%H%M)
sed -i -E "s/(app\.js|stil\.css)(\?v=[0-9]+)?\"/\1?v=$v\"/" index.html
sed -i -E "s/kern\.js(\?v=[0-9]+)?'/kern.js?v=$v'/" app.js
