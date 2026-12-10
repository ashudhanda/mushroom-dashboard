var CHANNEL_ID = "3608126";
var FEED_URL = "https://api.thingspeak.com/channels/" + CHANNEL_ID + "/feeds.json";
var KEY_STORE = "mushroom_read_key";
var POLL_MS = 15000;
var DAY_MS = 15 * 60 * 1000;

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

var latest = null;
var dayFeeds = [];
var readKey = "";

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

function fmtTime(d) {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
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
  var age = (Date.now() - new Date(latest.created_at).getTime()) / 1000;
  if (age < 75) { dot.className = "dot live"; text.textContent = "Live"; }
  else if (age < 300) { dot.className = "dot stale"; text.textContent = "Stale — last reading " + Math.round(age / 60) + " min ago"; }
  else { dot.className = "dot off"; text.textContent = "Offline — last reading " + Math.round(age / 60) + " min ago"; }
  $("updatedAt").textContent = "Last updated: " + fmtTime(new Date(latest.created_at));
}

function drawChart(canvasId, fieldKey, label) {
  var canvas = $(canvasId);
  var ctx = canvas.getContext("2d");
  var W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  var cutoff = Date.now() - 24 * 60 * 60 * 1000;
  var pts = dayFeeds
    .filter(function (f) { return new Date(f.created_at).getTime() >= cutoff && num(f[fieldKey]) !== null; })
    .map(function (f) { return { t: new Date(f.created_at).getTime(), v: num(f[fieldKey]) }; });
  ctx.font = "12px sans-serif";
  ctx.fillStyle = "#5a6152";
  if (pts.length < 2) {
    ctx.fillText("Not enough data yet for a 24-hour chart.", 12, 30);
    return;
  }
  var step = Math.max(1, Math.floor(pts.length / 120));
  var thin = [];
  for (var i = 0; i < pts.length; i += step) thin.push(pts[i]);
  if (thin[thin.length - 1] !== pts[pts.length - 1]) thin.push(pts[pts.length - 1]);
  var min = Math.min.apply(null, thin.map(function (p) { return p.v; }));
  var max = Math.max.apply(null, thin.map(function (p) { return p.v; }));
  if (max - min < 1) { max = min + 1; }
  var pad = { l: 44, r: 10, t: 12, b: 24 };
  var x0 = pad.l, x1 = W - pad.r, y0 = pad.t, y1 = H - pad.b;
  var t0 = thin[0].t, t1 = thin[thin.length - 1].t;
  ctx.strokeStyle = "#e2dcc8";
  ctx.fillStyle = "#5a6152";
  ctx.lineWidth = 1;
  for (var g = 0; g <= 4; g++) {
    var y = y0 + (y1 - y0) * g / 4;
    ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
    var val = max - (max - min) * g / 4;
    ctx.fillText(val.toFixed(0), 6, y + 4);
  }
  ctx.fillText(new Date(t0).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }), x0, H - 6);
  var endLabel = new Date(t1).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  ctx.fillText(endLabel, x1 - ctx.measureText(endLabel).width, H - 6);
  ctx.strokeStyle = "#33512f";
  ctx.lineWidth = 2;
  ctx.beginPath();
  thin.forEach(function (p, i) {
    var x = x0 + (x1 - x0) * (t1 === t0 ? 0 : (p.t - t0) / (t1 - t0));
    var y = y1 - (y1 - y0) * (p.v - min) / (max - min);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  });
  ctx.stroke();
  var lastP = thin[thin.length - 1];
  ctx.fillStyle = "#33512f";
  ctx.beginPath();
  ctx.arc(x0 + (x1 - x0) * (t1 === t0 ? 0 : (lastP.t - t0) / (t1 - t0)), y1 - (y1 - y0) * (lastP.v - min) / (max - min), 4, 0, Math.PI * 2);
  ctx.fill();
}

function renderCharts() {
  drawChart("chartTemp", "field1");
  drawChart("chartHum", "field2");
  drawChart("chartGas", "field3");
}

function renderToday() {
  var body = document.querySelector("#todayTable tbody");
  body.innerHTML = "";
  var today = new Date().toDateString();
  var todays = dayFeeds.filter(function (f) { return new Date(f.created_at).toDateString() === today; });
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
      if (!r.ok) throw new Error("ThingSpeak returned " + r.status);
      return r.json();
    })
    .then(function (data) {
      var feeds = data.feeds || [];
      if (feeds.length) {
        latest = feeds[feeds.length - 1];
        $("feedCount").textContent = "Channel: " + (data.channel && data.channel.name ? data.channel.name : CHANNEL_ID);
      }
      renderCards(); renderAlertBar(); renderThermo(); renderStatus();
    })
    .catch(function (err) { showKeyNeeded(err.message); });
}

function fetchDay() {
  return fetch(feedUrl(8000))
    .then(function (r) {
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

function tickClock() {
  $("clock").textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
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
    fetchDay();
    fetchLatest();
  });
  $("clearKey").addEventListener("click", function () {
    readKey = "";
    $("keyInput").value = "";
    try { localStorage.removeItem(KEY_STORE); } catch (e) {}
    $("keyNote").textContent = "Key forgotten. Paste a new one to load the channel again.";
  });
  $("refreshBtn").addEventListener("click", function () { fetchLatest(); });
  tickClock();
  setInterval(tickClock, 1000);
  fetchDay();
  fetchLatest();
  setInterval(fetchLatest, POLL_MS);
  setInterval(fetchDay, DAY_MS);
}

document.addEventListener("DOMContentLoaded", init);
