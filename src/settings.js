import { MODULE_ID } from "./const.js";

export const SETTINGS = {
  // Advanced settings
  logLevel: "logLevel",
  schema: "schema",
};

export let cachedSettings = {
  logLevel: "none",
};

export function setupSettings() {
  game.settings.register(MODULE_ID, SETTINGS.logLevel, {
    name: game.i18n.localize(`${MODULE_ID}.${SETTINGS.logLevel}.name`),
    scope: "client",
    config: true,
    type: String,
    choices: {
      none: game.i18n.localize(`${MODULE_ID}.${SETTINGS.logLevel}.none`),
      debug: game.i18n.localize(`${MODULE_ID}.${SETTINGS.logLevel}.debug`),
      log: game.i18n.localize(`${MODULE_ID}.${SETTINGS.logLevel}.log`),
    },
    default: cachedSettings.logLevel,
    onChange: (newValue) => {
      cachedSettings.logLevel = newValue;
    },
  });
  cachedSettings.logLevel = game.settings.get(MODULE_ID, SETTINGS.logLevel);
}

const SETTING_GROUPS = [{ label: "debug", before: SETTINGS.logLevel }];

globalThis.Hooks.on("renderSettingsConfig", (_app, html, _data) => {
  const container = html instanceof HTMLElement ? html : html[0];
  if (!container) return;

  for (const section of SETTING_GROUPS) {
    $("<div>")
      .addClass("form-group group-header")
      .html(game.i18n.localize(`${MODULE_ID}.config.${section.label}`))
      .insertBefore(
        $(`[name="${MODULE_ID}.${section.before}"]`).parents(
          "div.form-group:first",
        ),
      );
  }
});
