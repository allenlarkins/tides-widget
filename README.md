# Tides Near Me

An Android Home Screen widget for the Claude app. It shows local tides (next high or low, today's tide curve, upcoming tides) and the sea water temperature.

- **Location:** worked out from the phone's internet connection (ipwho.is, with get.geojs.io as a backup). Tap the pin and type a town or beach to choose a place; type "here" to go back to automatic.
- **Data:** [Open-Meteo Marine API](https://open-meteo.com/en/docs/marine-weather-api) for sea level and sea surface temperature; Open-Meteo geocoding for typed places. Tide times are taken from the modelled hourly sea level, so they are estimates, not official tide tables.
- **Updates:** about once a day, or on demand with the refresh button.

Files: `widget.js` (the widget code) and `widget.json` (its manifest).
