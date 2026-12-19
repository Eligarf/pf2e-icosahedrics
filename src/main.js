import { MODULE_ID } from "./const.js";
import { debuglog, log } from "./utils.js";
import { setupSettings } from "./settings.js";
import { registerJournal, isIcosahedrics, recordSession } from "./recorder.js";
import { doHistogram } from "./histogram.js";

let g_moduleVersion = "";

Hooks.once("setup", () => {
  const module = game.modules.get(MODULE_ID);
  g_moduleVersion = module.version;

  setupSettings();
  log(`${g_moduleVersion} Setup`);
});

Hooks.once("ready", async () => {
  const journal = await registerJournal();
  debuglog("journal", journal);
  log(`${g_moduleVersion} Ready`);
});

Hooks.on("getHeaderControlsJournalEntrySheet", (sheet, controls) => {
  debuglog("getHeaderControlsJournalEntrySheet", { sheet, controls });
  const journal = sheet.document;
  if (!isIcosahedrics(journal)) return;

  controls.unshift({
    icon: "fa-solid fa-chart-column",
    label: `${MODULE_ID}.journal.histogram`,
    action: `${MODULE_ID}-journal-histogram`,
    onClick: () => doHistogram(journal),
  });

  if (game.user.isGM) {
    controls.unshift({
      icon: "fa fa-pen-to-square",
      label: `${MODULE_ID}.journal.record`,
      action: `${MODULE_ID}-record-session`,
      onClick: async () => recordSession(journal),
    });
  }
});

// 2. Per-Session JournalEntryPageSheet header actions
Hooks.on("getHeaderControlsJournalEntryPageSheet", (sheet, controls) => {
  debuglog("getHeaderControlsJournalEntryPageSheet", { sheet, controls });
  // const page = sheet.document;
  // if (!isIcosahedricSheet(page.parent)) return;
  //
  // controls.unshift({
  //   icon: "fa-solid fa-chart-column",
  //   label: `${MODULE_ID}.journal.histogram`,
  //   action: "pf2eIcoshedricsHistogram",
  // //   onClick: () =>
  // //     openHistogramDialog({
  // //       journal: page.parent,
  // //       allowedRollIds: new Set(page.getFlag(MODULE_ID, "rollIds") ?? []),
  // //     }),
  // });
});
