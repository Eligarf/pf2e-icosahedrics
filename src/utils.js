import { MODULE_ID, CONSOLE_COLORS } from "./const.js";
import { cachedSettings } from "./settings.js";

function colorizeOutput(format, ...args) {
  return [`%c${MODULE_ID} %c|`, ...CONSOLE_COLORS, format, ...args];
}

export function log(format, ...args) {
  const level = cachedSettings.logLevel;
  if (level !== "none") {
    if (level === "debug") console.debug(...colorizeOutput(format, ...args));
    else if (level === "log") console.log(...colorizeOutput(format, ...args));
  }
}

export function debuglog(format, ...args) {
  const level = cachedSettings.logLevel;
  if (level === "debug") console.debug(...colorizeOutput(format, ...args));
}

export function warnlog(format, ...args) {
  console.warn(...colorizeOutput(format, ...args));
}

export function interpolateString(str, interpolations) {
  return str.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key) =>
    interpolations.hasOwnProperty(key) ? interpolations[key] : match,
  );
}

export function localizeString(str, interpolations) {
  return interpolateString(game.i18n.localize(str), interpolations);
}

export function getGM() {
  let gm = game.users.activeGM;
  if (gm) return gm;
  let gms = game.users.filter((u) => u.isGM);
  gms.sort((a, b) => b.id - a.id);
  return gms[0];
}

export function isVersionAtLeast(version, target) {
  var a = version.split(".");
  var b = target.split(".");

  for (var i = 0; i < a.length; ++i) {
    a[i] = Number(a[i]);
  }
  for (var i = 0; i < b.length; ++i) {
    b[i] = Number(b[i]);
  }
  if (a.length == 2) {
    a[2] = 0;
  }

  if (a[0] > b[0]) return true;
  if (a[0] < b[0]) return false;

  if (a[1] > b[1]) return true;
  if (a[1] < b[1]) return false;

  if (a[2] > b[2]) return true;
  if (a[2] < b[2]) return false;

  return true;
}
