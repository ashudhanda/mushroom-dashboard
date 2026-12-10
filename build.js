var fs = require("fs");
var key = process.env.THINGSPEAK_READ_KEY || "";
fs.writeFileSync("config.js", "window.THINGSPEAK_READ_KEY = " + JSON.stringify(key) + ";\n");
