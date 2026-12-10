# Mushroom Chamber Dashboard

Live dashboard for a smart mushroom farming chamber. It reads sensor data from ThingSpeak channel 3608126, which an ESP8266 updates every 15 seconds from an Arduino UNO wired to a DHT22, MQ2 gas sensor, soil moisture sensor, LDR and an ultrasonic sensor.

## What it shows

- Live cards for all six sensors: temperature, humidity, gas, moisture, light, distance.
- Warnings and alerts with a plain-language hint next to each one, for example "mist the chamber" when humidity is low.
- 24-hour charts for all six sensors, drawn on canvas. Hover a chart to see the exact value and time, dashed lines mark the healthy range, and the highest and lowest point of the range are marked. Switch the range between 1 hour, 6 hours, 24 hours and 7 days.
- Today's lowest, highest and average per sensor, for all six sensors, plus a button to download today's readings as a CSV file.
- Live / stale / offline connection status with seconds since the last reading.
- All times come from the ThingSpeak server and are shown in IST — the dashboard never trusts the visitor's laptop clock.
- Auto-refresh every 15 seconds, plus a manual refresh button.

## Warning thresholds

| Sensor | In range | Warning | Severe |
|---|---|---|---|
| Temperature | 18–26 °C | below 18 or above 26 | below 15 or above 30 |
| Humidity | 80–95 % | below 80 or above 95 | below 60 |
| Gas (raw MQ2) | 0–300 | 300–500 | above 500 (same as the chamber buzzer) |
| Moisture (raw, 0–1023) | 150–850 | below 150 or above 850 | below 80 or above 950 |
| Light (raw, 0–1023) | 0–900 | above 900 | above 1000 |
| Distance (cm) | 2–40 | below 2 or above 40 | below 1 or above 60 |

Moisture and light are raw analog values, so their bands assume the usual 0–1023 range. If the sensor polarity reads the other way round, change the bands in `app.js`.

## The Read API Key

The ThingSpeak channel is private. The dashboard needs its Read API Key, and there are two ways to give it:

1. **In the browser (recommended):** open the dashboard, paste the key in the settings box at the bottom, save it. It is stored only in that browser's localStorage and is never sent anywhere except to ThingSpeak.
2. **At deploy time:** set a `THINGSPEAK_READ_KEY` environment variable in Vercel. The build step writes it into `config.js`. Note this embeds the key in the deployed files, so anyone who opens the page source can read it — the key is read-only, but the localStorage route keeps the channel properly private.

Never commit a real key. `config.js` in this repo is an empty placeholder.

## Running it locally

Any static server works, for example `python3 -m http.server` in this directory, then open http://localhost:8000.

## Files

- `index.html` — page structure
- `styles.css` — all styling
- `app.js` — data fetching, warnings, charts, stats
- `build.js` — writes `config.js` from `THINGSPEAK_READ_KEY` at build time
- `vercel.json` — Vercel build settings
