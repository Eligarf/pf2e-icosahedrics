import { MODULE_ID } from "./const.js";
import { debuglog, log } from "./utils.js";
import { setupSettings } from "./settings.js";
import {
  registerJournal,
  isIcosahedrics,
  recordSession,
  appendToSession,
} from "./recorder.js";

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

  if (game.user.isGM) {
    controls.unshift(
      {
        icon: "fa fa-pen-to-square",
        label: `${MODULE_ID}.journal.record`,
        action: `${MODULE_ID}-record-session`,
        onClick: async () => recordSession(journal),
      },
      {
        icon: "fa fa-square-plus",
        label: `${MODULE_ID}.journal.append`,
        action: `${MODULE_ID}-append-session`,
        onClick: async () => appendToSession(journal),
      },
    );
  }
});

Hooks.once("init", () => {
  console.log("pf2e-icosahedrics | init hook in histogram");
  CONFIG.TextEditor.enrichers.push({
    pattern: /@Icosahedrics(?:\[([^\]]+)\])?\{([^}]+)\}/gi,
    enricher: async (match, options) => {
      const [_fullMatch, customId, label] = match;
      const a = document.createElement("a");
      a.classList.add("content-link", `${MODULE_ID}-launch-link`);
      a.draggable = false;
      a.dataset.customId = customId ?? "";
      if (options.relativeTo?.uuid) {
        a.dataset.pageUuid = options.relativeTo.uuid;
      }
      a.innerHTML = `<i class="fa-solid fa-window-restore"></i> ${label}`;
      return a;
    },
  });
});

Hooks.once("ready", () => {
  document.body.addEventListener("click", async (event) => {
    const link = event.target.closest(`a.${MODULE_ID}-launch-link`);
    if (!link) return;

    event.preventDefault();
    event.stopPropagation();

    const { pageUuid, customId } = link.dataset;
    const uuid = (customId ?? "").length ? customId : pageUuid;
    const page = uuid ? await fromUuid(uuid) : null;
    const pageType = page?.documentName;
    const journal = pageType === "JournalEntry" ? page : (page?.parent ?? null);
    const sessionId = uuid.split(".").pop();

    const { doHistogram } = await import("./histogram.js");
    doHistogram(journal, sessionId);
  });
});
