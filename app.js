var CHANNEL_ID = "3608126";
var FEED_URL = "https://api.thingspeak.com/channels/" + CHANNEL_ID + "/feeds.json";
var KEY_STORE = "mushroom_read_key";
var POLL_MS = 15000;
var DAY_MS = 15 * 60 * 1000;
var IST = "Asia/Kolkata";

var RANGES = {
  "1h":  { label: "1 hour",  ms: 1 * 60 * 60 * 1000,      results: 250 },
  "6h":  { label: "6 hours", ms: 6 * 60 * 60 * 1000,      results: 1450 },
  "24h": { label: "24 hours", ms: 24 * 60 * 60 * 1000,    results: 5770 },
  "7d":  { label: "7 days",  ms: 7 * 24 * 60 * 60 * 1000, minutes: 10080, average: 60 }
};
var currentRange = "24h";

var SENSORS = [
  { key: "field1", name: "Temperature", unit: "°C", decimals: 1,
    ok: [18, 26], warn: [15, 30],
    lowMsg: "Too cold for fruiting.", highMsg: "Too warm for fruiting.",
    lowHint: "Add gentle heat or move the chamber somewhere warmer.",
    highHint: "Vent the chamber and keep it out of direct sun." },
  { key: "field2", name: "Humidity", unit: "%", decimals: 1,
    ok: [80, 95], warn: [60, 98],
    lowMsg: "Humidity is low — mushrooms need damp air.", highMsg: "Air is very damp.",
    lowHint: "Mist the chamber walls and substrate with clean water.",
    highHint: "Open a vent a little so condensation can escape." },
  { key: "field3", name: "Gas", unit: "", decimals: 0,
    ok: [0, 300], warn: [0, 500],
    lowMsg: "", highMsg: "Gas level is high.",
    lowHint: "",
    highHint: "Vent the chamber right away and check the substrate for contamination." },
  { key: "field4", name: "Moisture", unit: " / 1023", decimals: 0,
    ok: [150, 850], warn: [80, 950],
    lowMsg: "Substrate reading is very low.", highMsg: "Substrate reading is very high.",
    lowHint: "Check the substrate by hand and adjust watering.",
    highHint: "Check the substrate by hand and adjust watering." },
  { key: "field5", name: "Light", unit: " / 1023", decimals: 0,
    ok: [0, 900], warn: [0, 1000],
    lowMsg: "", highMsg: "Too bright for the chamber.",
    lowHint: "",
    highHint: "Shade the chamber — mushrooms fruit best in dim light." },
  { key: "field6", name: "Distance", unit: " cm", decimals: 1,
    ok: [2, 40], warn: [1, 60],
    lowMsg: "Sensor reading is out of range.", highMsg: "Sensor reading is out of range.",
    lowHint: "Check the ultrasonic sensor is clear and pointing at the substrate.",
    highHint: "Check the ultrasonic sensor is clear and pointing at the substrate." }
];

var CHARTS = [
  { id: "chartTemp", sensor: 0 },
  { id: "chartHum", sensor: 1 },
  { id: "chartGas", sensor: 2 },
  { id: "chartMoist", sensor: 3 },
  { id: "chartLight", sensor: 4 },
  { id: "chartDist", sensor: 5 }
];

var latest = null;
var dayFeeds = [];
var todayFeeds = [];
var readKey = "";
var chartState = {};

var timeOffsetMs = 0;
var serverTimeKnown = false;

function $(id) { return document.getElementById(id); }

function loadKey() {
  if (window.THINGSPEAK_READ_KEY) return window.THINGSPEAK_READ_KEY;
  try { return localStorage.getItem(KEY_STORE) || ""; } catch (e) { return ""; }
}

function feedUrl(results) {
  var url = FEED_URL + "?results=" + results;
  if (readKey) url += "&api_key=" + encodeURIComponent(readKey);
  return url;
}

function rangeUrl() {
  var range = RANGES[currentRange];
  var url = FEED_URL + "?";
  if (range.average) url += "minutes=" + range.minutes + "&average=" + range.average;
  else url += "results=" + range.results;
  if (readKey) url += "&api_key=" + encodeURIComponent(readKey);
  return url;
}

function todayUrl() {
  var url = FEED_URL + "?minutes=1440&results=8000";
  if (readKey) url += "&api_key=" + encodeURIComponent(readKey);
  return url;
}

function num(v) {
  var n = parseFloat(v);
  return isNaN(n) ? null : n;
}

function grade(sensor, value) {
  if (value === null) return "none";
  if (value < sensor.warn[0] || value > sensor.warn[1]) return "bad";
  if (value < sensor.ok[0] || value > sensor.ok[1]) return "warn";
  return "ok";
}

function warningFor(sensor, value) {
  if (value === null) return null;
  if (value < sensor.ok[0]) return { level: value < sensor.warn[0] ? "bad" : "warn", msg: sensor.lowMsg, hint: sensor.lowHint };
  if (value > sensor.ok[1]) return { level: value > sensor.warn[1] ? "bad" : "warn", msg: sensor.highMsg, hint: sensor.highHint };
  return null;
}

function noteServerTime(resp) {
  try {
    var d = resp.headers.get("Date");
    if (!d) return;
    var ms = Date.parse(d);
    if (isNaN(ms)) return;
    timeOffsetMs = ms - Date.now();
    serverTimeKnown = true;
  } catch (e) {}
}

function nowMs() {
  return Date.now() + timeOffsetMs;
}

function fmtTime(d) {
  return d.toLocaleTimeString("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

function fmtTimeShort(d) {
  return d.toLocaleTimeString("en-GB", { timeZone: IST, hour: "2-digit", minute: "2-digit" });
}

function fmtDateIST(d) {
  return d.toLocaleDateString("en-CA", { timeZone: IST });
}

function fmtDateTimeIST(d) {
  return d.toLocaleString("en-GB", { timeZone: IST, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

function ageText(ageSec) {
  if (ageSec < 0) ageSec = 0;
  if (ageSec < 90) return Math.round(ageSec) + " s ago";
  if (ageSec < 3600) return Math.round(ageSec / 60) + " min ago";
  return (ageSec / 3600).toFixed(1) + " h ago";
}

function renderCards() {
  var wrap = $("cards");
  wrap.innerHTML = "";
  SENSORS.forEach(function (s) {
    var v = latest ? num(latest[s.key]) : null;
    var g = grade(s, v);
    var w = v === null ? null : warningFor(s, v);
    var card = document.createElement("div");
    card.className = "card" + (g === "warn" ? " warn" : g === "bad" ? " bad" : "");
    var html = "<h3>" + s.name + "</h3>";
    html += v === null
      ? "<div class=\"value\">&ndash;</div>"
      : "<div class=\"value\">" + v.toFixed(s.decimals) + "<small>" + s.unit + "</small></div>";
    if (w) {
      html += "<p class=\"state\">" + w.msg + "</p><p class=\"hint\">" + w.hint + "</p>";
    } else if (v !== null) {
      html += "<p class=\"state\">In range.</p>";
    } else {
      html += "<p class=\"state\">No reading yet.</p>";
    }
    card.innerHTML = html;
    wrap.appendChild(card);
  });
}

function renderAlertBar() {
  var bar = $("alertBar");
  var items = [];
  var severe = false;
  SENSORS.forEach(function (s) {
    var v = latest ? num(latest[s.key]) : null;
    var w = v === null ? null : warningFor(s, v);
    if (w) {
      if (w.level === "bad") severe = true;
      items.push("<li><strong>" + s.name + ":</strong> " + w.msg +
        " <span class=\"hint\">" + w.hint + "</span></li>");
    }
  });
  if (!items.length) { bar.classList.add("hidden"); bar.innerHTML = ""; return; }
  bar.className = "alertbar" + (severe ? " severe" : "");
  bar.innerHTML = "<h2>" + (severe ? "Attention needed in the chamber" : "A few things to check") + "</h2><ul>" + items.join("") + "</ul>";
}

function renderThermo() {
  var v = latest ? num(latest.field1) : null;
  if (v === null) { $("bigTemp").textContent = "–"; $("tempNote").textContent = "Waiting for the first reading."; return; }
  $("bigTemp").textContent = v.toFixed(1);
  var pct = Math.max(0, Math.min(100, (v / 40) * 100));
  var fill = $("thermoFill");
  fill.style.width = pct + "%";
  fill.className = "thermo-fill" + (grade(SENSORS[0], v) === "warn" ? " warn" : grade(SENSORS[0], v) === "bad" ? " bad" : "");
  var w = warningFor(SENSORS[0], v);
  $("tempNote").textContent = w ? w.msg + " " + w.hint : "Inside the 18–26°C fruiting band. Good.";
}

function renderStatus() {
  var dot = $("connDot"), text = $("connText");
  if (!latest) { dot.className = "dot off"; text.textContent = "No data yet"; return; }
  var age = (nowMs() - new Date(latest.created_at).getTime()) / 1000;
  if (age < 75) { dot.className = "dot live"; text.textContent = "Live · last reading " + ageText(age); }
  else if (age < 300) { dot.className = "dot stale"; text.textContent = "Stale · last reading " + ageText(age); }
  else { dot.className = "dot off"; text.textContent = "Offline · last reading " + ageText(age); }
  $("updatedAt").textContent = "Last updated: " + fmtTime(new Date(latest.created_at)) + " IST";
}

function drawChart(canvasId, sensor) {
  var canvas = $(canvasId);
  var ctx = canvas.getContext("2d");
  var W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  var range = RANGES[currentRange];
  var cutoff = nowMs() - range.ms;
  var pts = dayFeeds
    .filter(function (f) { return new Date(f.created_at).getTime() >= cutoff && num(f[sensor.key]) !== null; })
    .map(function (f) { return { t: new Date(f.created_at).getTime(), v: num(f[sensor.key]) }; });
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#5a6152";
  if (pts.length < 2) {
    ctx.fillText("Not enough data yet for this range.", 12, 30);
    chartState[canvasId] = { thin: [], sensor: sensor };
    return;
  }
  var step = Math.max(1, Math.floor(pts.length / 120));
  var thin = [];
  for (var i = 0; i < pts.length; i += step) thin.push(pts[i]);
  if (thin[thin.length - 1] !== pts[pts.length - 1]) thin.push(pts[pts.length - 1]);
  var min = Math.min.apply(null, thin.map(function (p) { return p.v; }));
  var max = Math.max.apply(null, thin.map(function (p) { return p.v; }));
  min = Math.min(min, sensor.ok[0]);
  max = Math.max(max, sensor.ok[1]);
  if (max - min < 1) { max = min + 1; }
  var pad = { l: 48, r: 12, t: 14, b: 24 };
  var x0 = pad.l, x1 = W - pad.r, y0 = pad.t, y1 = H - pad.b;
  var t0 = thin[0].t, t1 = thin[thin.length - 1].t;
  var xFor = function (t) { return x0 + (x1 - x0) * (t1 === t0 ? 0 : (t - t0) / (t1 - t0)); };
  var yFor = function (v) { return y1 - (y1 - y0) * (v - min) / (max - min); };
  chartState[canvasId] = { thin: thin, min: min, max: max, t0: t0, t1: t1, pad: pad, W: W, H: H, sensor: sensor, xFor: xFor, yFor: yFor };
  ctx.strokeStyle = "#e2dcc8";
  ctx.fillStyle = "#5a6152";
  ctx.lineWidth = 1;
  for (var g = 0; g <= 4; g++) {
    var y = y0 + (y1 - y0) * g / 4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    var val = max - (max - min) * g / 4;
    ctx.fillText(val.toFixed(sensor.decimals), 6, y + 4);
  }
  ctx.fillText(fmtTimeShort(new Date(t0)), x0, H - 6);
  var endLabel = fmtTimeShort(new Date(t1));
  ctx.fillText(endLabel, x1 - ctx.measureText(endLabel).width, H - 6);
  sensor.ok.forEach(function (edge) {
    if (edge < min || edge > max) return;
    var y = yFor(edge);
    ctx.save();
    ctx.strokeStyle = "#a35d00";
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = "#a35d00";
    ctx.fillText(edge + sensor.unit.replace(" / 1023", ""), x1 - ctx.measureText(edge + sensor.unit.replace(" / 1023", "")).width - 2, y - 4);
  });
  ctx.strokeStyle = "#33512f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  thin.forEach(function (p, i) {
    var x = xFor(p.t), y = yFor(p.v);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  var minP = thin[0], maxP = thin[0];
  thin.forEach(function (p) { if (p.v < minP.v) minP = p; if (p.v > maxP.v) maxP = p; });
  ctx.fillStyle = "#a93226";
  ctx.beginPath(); ctx.arc(xFor(maxP.t), yFor(maxP.v), 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillText("max " + maxP.v.toFixed(sensor.decimals), Math.min(xFor(maxP.t) + 7, x1 - 52), Math.max(yFor(maxP.v) - 7, y0 + 4));
  ctx.fillStyle = "#33512f";
  ctx.beginPath(); ctx.arc(xFor(minP.t), yFor(minP.v), 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillText("min " + minP.v.toFixed(sensor.decimals), Math.min(xFor(minP.t) + 7, x1 - 52), Math.min(yFor(minP.v) + 15, y1 - 2));
  var lastP = thin[thin.length - 1];
  ctx.fillStyle = "#33512f";
  ctx.beginPath(); ctx.arc(xFor(lastP.t), yFor(lastP.v), 4, 0, Math.PI * 2); ctx.fill();
}

function chartHover(canvasId, evt) {
  var st = chartState[canvasId];
  var canvas = $(canvasId);
  var tip = canvas.parentElement.querySelector(".tip");
  if (!st || !st.thin || !st.thin.length) { if (tip) tip.classList.add("hidden"); return; }
  var rect = canvas.getBoundingClientRect();
  var mx = (evt.clientX - rect.left) * (canvas.width / rect.width);
  var x0 = st.pad.l, x1 = canvas.width - st.pad.r;
  var frac = Math.max(0, Math.min(1, (mx - x0) / (x1 - x0)));
  var idx = Math.round(frac * (st.thin.length - 1));
  var p = st.thin[idx];
  drawChart(canvasId, st.sensor);
  var ctx = canvas.getContext("2d");
  var x = st.xFor(p.t), y = st.yFor(p.v);
  ctx.save();
  ctx.strokeStyle = "#a35d00";
  ctx.setLineDash([3, 3]);
  ctx.lineWidth = 1;
  ctx.beginPath(); ctx.moveTo(x, st.pad.t); ctx.lineTo(x, canvas.height - st.pad.b); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = "#a93226";
  ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
  tip.textContent = p.v.toFixed(st.sensor.decimals) + st.sensor.unit + " · " + fmtDateTimeIST(new Date(p.t)) + " IST";
  tip.classList.remove("hidden");
  var tx = Math.min(Math.max(evt.clientX - rect.left + 10, 4), Math.max(4, rect.width - 190));
  var ty = Math.max(evt.clientY - rect.top - 34, 4);
  tip.style.left = tx + "px";
  tip.style.top = ty + "px";
}

function chartLeave(canvasId) {
  var st = chartState[canvasId];
  var canvas = $(canvasId);
  var tip = canvas.parentElement.querySelector(".tip");
  if (tip) tip.classList.add("hidden");
  if (st && st.sensor) drawChart(canvasId, st.sensor);
}

function renderCharts() {
  CHARTS.forEach(function (c) { drawChart(c.id, SENSORS[c.sensor]); });
}

function renderToday() {
  var body = document.querySelector("#todayTable tbody");
  body.innerHTML = "";
  var todayStr = fmtDateIST(new Date(nowMs()));
  var todays = todayFeeds.filter(function (f) { return fmtDateIST(new Date(f.created_at)) === todayStr; });
  SENSORS.forEach(function (s) {
    var vals = todays.map(function (f) { return num(f[s.key]); }).filter(function (v) { return v !== null; });
    var row = document.createElement("tr");
    if (!vals.length) {
      row.innerHTML = "<td>" + s.name + "</td><td colspan=\"4\">No readings today yet.</td>";
    } else {
      var min = Math.min.apply(null, vals), max = Math.max.apply(null, vals);
      var avg = vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
      var cur = latest ? num(latest[s.key]) : null;
      var cls = cur !== null && grade(s, cur) !== "ok" ? " class=\"bad\"" : "";
      row.innerHTML = "<td>" + s.name + "</td><td>" + min.toFixed(s.decimals) + s.unit + "</td><td>" +
        max.toFixed(s.decimals) + s.unit + "</td><td>" + avg.toFixed(s.decimals) + s.unit + "</td><td" + cls + ">" +
        vals.length + "</td>";
    }
    body.appendChild(row);
  });
}

function renderAll() {
  renderCards();
  renderAlertBar();
  renderThermo();
  renderStatus();
  renderCharts();
  renderToday();
}

function fetchLatest() {
  return fetch(feedUrl(2))
    .then(function (r) {
      noteServerTime(r);
      if (!r.ok) throw new Error("ThingSpeak returned " + r.status);
      return r.json();
    })
    .then(function (data) {
      var feeds = data.feeds || [];
      if (feeds.length) {
        latest = feeds[feeds.length - 1];
        $("feedCount").textContent = "Channel: " + (data.channel && data.channel.name ? data.channel.name : CHANNEL_ID);
        var newT = new Date(latest.created_at).getTime();
        if (!dayFeeds.length || newT > new Date(dayFeeds[dayFeeds.length - 1].created_at).getTime()) {
          dayFeeds.push(latest);
          var weekAgo = nowMs() - 7 * 24 * 60 * 60 * 1000;
          dayFeeds = dayFeeds.filter(function (f) { return new Date(f.created_at).getTime() >= weekAgo; });
          renderCharts();
        }
        var todayStr = fmtDateIST(new Date(nowMs()));
        if (fmtDateIST(new Date(latest.created_at)) === todayStr) {
          if (!todayFeeds.length || newT > new Date(todayFeeds[todayFeeds.length - 1].created_at).getTime()) {
            todayFeeds.push(latest);
            renderToday();
          }
        }
      }
      renderCards(); renderAlertBar(); renderThermo(); renderStatus();
    })
    .catch(function (err) { showKeyNeeded(err.message); });
}

function fetchRange() {
  return fetch(rangeUrl())
    .then(function (r) {
      noteServerTime(r);
      if (!r.ok) throw new Error("ThingSpeak returned " + r.status);
      return r.json();
    })
    .then(function (data) {
      dayFeeds = data.feeds || [];
      if (dayFeeds.length && !latest) latest = dayFeeds[dayFeeds.length - 1];
      renderAll();
    })
    .catch(function (err) { showKeyNeeded(err.message); });
}

function fetchToday() {
  return fetch(todayUrl())
    .then(function (r) {
      noteServerTime(r);
      if (!r.ok) throw new Error("ThingSpeak returned " + r.status);
      return r.json();
    })
    .then(function (data) {
      todayFeeds = data.feeds || [];
      renderToday();
    })
    .catch(function (err) { showKeyNeeded(err.message); });
}

function showKeyNeeded(msg) {
  $("connDot").className = "dot off";
  $("connText").textContent = "Cannot reach the channel";
  var note = $("keyNote");
  if (msg && msg.indexOf("401") !== -1) {
    note.textContent = "ThingSpeak refused the request (401). The channel is private — paste the Read API Key above and save it.";
  } else if (!readKey) {
    note.textContent = "The channel is private and no key is saved yet. Paste the Read API Key above and save it.";
  } else {
    note.textContent = "Could not load data (" + msg + "). Check the connection and the saved key.";
  }
  var bar = $("alertBar");
  bar.className = "alertbar";
  bar.innerHTML = "<h2>Dashboard is waiting for data</h2><ul><li>The channel is private. Paste the ThingSpeak Read API Key in the settings box below, save it, and the dashboard will load.</li></ul>";
}

function downloadCSV() {
  var note = $("csvNote");
  var build = function (rows) {
    var todayStr = fmtDateIST(new Date(nowMs()));
    var todays = rows.filter(function (f) { return fmtDateIST(new Date(f.created_at)) === todayStr; });
    if (!todays.length) { note.textContent = "No readings today yet, nothing to download."; return; }
    var head = "time_ist,temperature_c,humidity_pct,gas_raw,moisture_raw,light_raw,distance_cm";
    var lines = todays.map(function (f) {
      return [fmtTime(new Date(f.created_at)), f.field1, f.field2, f.field3, f.field4, f.field5, f.field6]
        .map(function (v) { return v === null || v === undefined ? "" : v; }).join(",");
    });
    var blob = new Blob([head + "\n" + lines.join("\n") + "\n"], { type: "text/csv" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "mushroom-chamber-" + todayStr + ".csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    note.textContent = todays.length + " readings downloaded.";
  };
  if (todayFeeds.length) { build(todayFeeds); return; }
  note.textContent = "Loading today's readings…";
  fetchToday().then(function () { build(todayFeeds); });
}

function tickClock() {
  if (!serverTimeKnown) { $("clock").textContent = "–"; return; }
  $("clock").textContent = fmtTime(new Date(nowMs())) + " IST";
  renderStatus();
}

function init() {
  readKey = loadKey();
  if (readKey) $("keyInput").value = readKey;
  $("saveKey").addEventListener("click", function () {
    var v = $("keyInput").value.trim();
    if (!v) { $("keyNote").textContent = "Paste the key first — the box is empty."; return; }
    readKey = v;
    try { localStorage.setItem(KEY_STORE, v); } catch (e) {}
    $("keyNote").textContent = "Key saved in this browser. Loading data now.";
    fetchRange();
    fetchToday();
    fetchLatest();
  });
  $("clearKey").addEventListener("click", function () {
    readKey = "";
    $("keyInput").value = "";
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    $("keyNote").textContent = "Key forgotten. Paste a new one to load the channel again.";
  });
  $("refreshBtn").addEventListener("click", function () { fetchLatest(); });
  $("csvBtn").addEventListener("click", downloadCSV);
  document.querySelectorAll(".ranges button").forEach(function (btn) {
    btn.addEventListener("click", function () {
      if (btn.getAttribute("data-range") === currentRange) return;
      currentRange = btn.getAttribute("data-range");
      document.querySelectorAll(".ranges button").forEach(function (b) { b.classList.toggle("active", b === btn); });
      fetchRange();
    });
  });
  CHARTS.forEach(function (c) {
    var canvas = $(c.id);
    canvas.addEventListener("mousemove", function (evt) { chartHover(c.id, evt); });
    canvas.addEventListener("mouseleave", function () { chartLeave(c.id); });
  });
  tickClock();
  setInterval(tickClock, 1000);
  fetchRange();
  fetchToday();
  fetchLatest();
  setInterval(fetchLatest, POLL_MS);
  setInterval(fetchRange, DAY_MS);
  setInterval(fetchToday, DAY_MS);
}

document.addEventListener("DOMContentLoaded", init);
