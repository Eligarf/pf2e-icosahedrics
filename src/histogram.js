import { debuglog, log, interpolateString, getGM } from "./utils.js";
import { MODULE_ID } from "./const.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

function getDos(d20, margin) {
  let dos;
  if (margin >= 10) dos = 3;
  else if (margin >= 0) dos = 2;
  else if (margin <= -10) dos = 0;
  else dos = 1;
  if (d20 === 20) dos = Math.min(3, dos + 1);
  else if (d20 === 1) dos = Math.max(0, dos - 1);
  return dos;
}

function computeWinningFaces(needs) {
  if (needs <= -9) return 20;
  else if (needs <= 1) return 19;
  else if (needs <= 20) return 21 - needs;
  else if (needs <= 30) return 1;
  return 0;
}

function computePartialPsm(d20, needs) {
  const margin = d20 - target;
  const dos = getDos(d20, margin);
  if (dos >= 2) {
    return dos === 2 && margin === 9 ? 8 : 0;
  }

  let basePsm;
  if (d20 === 1 && margin >= 0) basePsm = 15;
  else if (margin === -10) basePsm = 12;
  else if (margin === -1) basePsm = 10;
  else if (dos === 0) basePsm = 9;
  else basePsm = Math.max(1, 10 + margin);

  const winningFaces = computeWinningFaces(needs);
  const successChance = winningFaces / 20;

  return basePsm + (1 + successChance);
}

function computePsm(original, needs, reroll = -1) {
  const originalPsm = computePartialPsm(original, needs);
  if (reroll === -1) return Math.round(originalPsm * 10) / 10;
  if (getDos(reroll, target) >= 2) {
    return Math.round(originalPsm * 5) / 10;
  }
  const rerollPsm = computePartialPsm(reroll, needs);
  const betrayalMultiplier = reroll <= original ? 2.0 : 1.5;
  return Math.round((originalPsm + rerollPsm) * betrayalMultiplier * 10) / 10;
}

function computeSmi(d20, needs) {
  const margin = d20 - target;
  const dos = getDos(d20, margin);
  if (dos <= 1) return 0;

  let baseSmi;
  if (d20 === 20 && margin <= 0) baseSmi = 15;
  else if (margin === 10) baseSmi = 12;
  else if (margin === 0) baseSmi = 10;
  else if (dos === 3) baseSmi = 9;
  else baseSmi = Math.max(1, 9 - margin);

  const winningFaces = computeWinningFaces(needs);
  const successChance = winningFaces / 20;

  return Math.round(10 * (baseSmi + (2 - successChance))) / 10;
}

var gHistogram;

export async function doHistogram() {
  if (gHistogram) gHistogram.close();
  else gHistogram = new Histogram();
  gHistogram.render(true);
}

class Histogram extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(object, options = {}) {
    super(object, options);

    this.users = {};
    this.types = {};
    this.domains = {};
    this.session = null;
    this.sessions = { all: { started: "All Sessions", selected: false } };
    this.versus = false;
  }

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-histogram`,
    tag: "form",
    form: {
      handler: Histogram.#onSubmit,
      submitOnChange: false,
      closeOnSubmit: false,
    },
    actions: {
      onUser: Histogram.onUser,
      onType: Histogram.onType,
      onDomain: Histogram.onDomain,
      onVersus: Histogram.onVersus,
    },
    window: {
      icon: "fas fa-chart",
      title: `${MODULE_ID}.histogram.title`,
      resizable: true,
    },
  };

  get title() {
    return game.i18n.localize(this.options.window.title);
  }

  static PARTS = {
    form: {
      template: `modules/${MODULE_ID}/templates/histogram.hbs`,
    },
  };

  static async onUser(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.users[name].enabled = checked;
    await this.render();
  }

  static async onType(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.types[name].enabled = checked;
    await this.render();
  }

  static async onDomain(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.domains[name].enabled = checked;
    await this.render();
  }

  static async onVersus(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.versus = checked;
    await this.render();
  }

  filter(context, rawResults) {
    let results = {};
    const inDomains = Object.entries(context.domains).filter(
      ([_k, v]) => v.enabled,
    );
    const multiRoller =
      Object.entries(context.users).filter(([_k, v]) => v.enabled).length > 1;
    const multiType =
      Object.entries(context.types).filter(([_k, v]) => v.enabled).length > 1;

    let domains = {};
    function accrueDomain(domain) {
      if (["all", "check"].includes(domain)) return;
      if (domain in domains) return;
      domains[domain] = {
        enabled: context.domains[domain].enabled,
      };
    }

    for (let f of Object.keys(rawResults)) {
      const rolls = rawResults[f]?.rolls?.filter((r) => {
        if (context.versus) {
          if (!context.users[r.vsId].enabled) return false;
        } else {
          if (!context.users[r.rollerId].enabled) return false;
        }
        if (!context.types[r.type].enabled) return false;
        for (let [k] of inDomains) {
          if (!r?.domains?.includes(k)) return false;
        }
        if (context.session !== "all" && r.session !== context.session)
          return false;

        if (r.domains)
          for (let d of r.domains) {
            accrueDomain(d);
          }
        return true;
      });

      const critFails = rolls?.filter((r) => r?.dos === "criticalFailure");
      const fails = rolls?.filter((r) => r?.dos === "failure");
      const successes = rolls?.filter((r) => r?.dos === "success");
      const crits = rolls?.filter((r) => r?.dos === "criticalSuccess");
      const unknowns = rolls?.filter(
        (r) => !("dos" in r) || r.dos === "unknown",
      );

      let result = {
        rolls: rolls,
      };
      if (critFails.length > 0) {
        result.criticalFailures = {
          count: critFails.length,
          tooltip: critFails.map((r) => {
            let roll = {};
            if ("needed" in r) roll.needed = r.needed;
            if (multiRoller)
              roll.roller = context.versus
                ? "vs-" + context.users[r.vsId].name
                : context.users[r.rollerId].name;
            if (multiType) roll.type = r.type;
            return roll;
          }),
        };
      }
      if (fails.length > 0) {
        result.failures = {
          count: fails.length,
          tooltip: fails.map((r) => {
            let roll = {};
            if ("needed" in r) roll.needed = r.needed;
            if (multiRoller)
              roll.roller = context.versus
                ? "vs-" + context.users[r.vsId].name
                : context.users[r.rollerId].name;
            if (multiType) roll.type = r.type;
            return roll;
          }),
        };
      }
      if (successes.length > 0) {
        result.successes = {
          count: successes.length,
          tooltip: successes.map((r) => {
            let roll = {};
            if ("needed" in r) roll.needed = r.needed;
            if (multiRoller)
              roll.roller = context.versus
                ? "vs-" + context.users[r.vsId].name
                : context.users[r.rollerId].name;
            if (multiType) roll.type = r.type;
            return roll;
          }),
        };
      }
      if (crits.length > 0) {
        result.criticalSuccesses = {
          count: crits.length,
          tooltip: crits.map((r) => {
            let roll = {};
            if ("needed" in r) roll.needed = r.needed;
            if (multiRoller)
              roll.roller = context.versus
                ? "vs-" + context.users[r.vsId].name
                : context.users[r.rollerId].name;
            if (multiType) roll.type = r.type;
            return roll;
          }),
        };
      }
      if (unknowns.length > 0)
        result.unknowns = {
          count: unknowns.length,
          tooltip: unknowns.map((r) => {
            let roll = {};
            if (multiRoller)
              roll.roller = context.versus
                ? "vs-" + context.users[r.vsId].name
                : context.users[r.rollerId].name;
            if (multiType) roll.type = r.type;
            return roll;
          }),
        };
      results[f] = result;
    }
    context.multiRoller = multiRoller;
    context.multiType = multiType;
    context.domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => {
        if (a[0] < b[0]) return -1;
        if (a[0] > b[0]) return 1;
        return 0;
      }),
    );
    debuglog("filterResults", { context, rawResults, results });
    return results;
  }

  async _prepareContext() {
    let context = await super._prepareContext();

    const logger = game.users.find((u) => u.flags[MODULE_ID]?.rolls);
    const srcLog = logger?.flags?.[MODULE_ID];

    const myUserId = game.user.id;

    // remove instance IDs
    let results = {};
    for (let r = 1; r <= 20; ++r) {
      results[r] = {
        rolls: srcLog?.rolls?.[r]
          ? foundry.utils.deepClone(Object.values(srcLog.rolls[r]))
          : [],
      };
    }

    const isGM = game.user.isGM;
    const gm = getGM();
    function accrueUserName(users, id) {
      if (id in users) return;
      users[id] = {
        name: game.users.get(id)?.name ?? id,
        enabled: id === myUserId || isGM,
      };
    }
    function accrueType(types, type) {
      if (type in types) return;
      types[type] = {
        enabled: true,
      };
    }
    function accrueDomain(domains, domain) {
      if (["all", "check"].includes(domain)) return;
      if (domain in domains) return;
      domains[domain] = {
        enabled: false,
      };
    }
    function accrueSession(sessions, session) {
      if (session in sessions) return;
      if (session === srcLog.session) return;
      sessions[session] = {
        started: new Date(srcLog.sessions[session].started),
        selected: false,
      };
    }

    for (let face of Object.values(results)) {
      for (let i of face.rolls) {
        if (!i.rollerId) i.rollerId = gm.id;
        accrueUserName(this.users, i.rollerId);
        if (!i.vsId) i.vsId = gm.id;
        accrueUserName(this.users, i.vsId);
        accrueType(this.types, i.type);
        if (i.domains)
          for (let d of i.domains) {
            accrueDomain(this.domains, d);
          }
        accrueSession(this.sessions, i.session);
      }
    }

    const sortedSessions = Object.entries(this.sessions).sort((a, b) => {
      if (a[0] === "all" || a[1].started > b[1].started) return -1;
      if (b[0] === "all" || a[1].started < b[1].started) return 1;
      return 0;
    });
    this.session =
      this.session ??
      (sortedSessions.length > 1 ? sortedSessions[1][0] : sortedSessions[0][0]);
    this.sessions = Object.fromEntries(sortedSessions);
    this.sessions[this.session].selected = true;

    this.users = Object.fromEntries(
      Object.entries(this.users).sort((a, b) => {
        if (a[1].name < b[1].name) return -1;
        if (a[1].name > b[1].name) return 1;
        return 0;
      }),
    );

    this.types = Object.fromEntries(
      Object.entries(this.types).sort((a, b) => {
        if (a[0] < b[0]) return -1;
        if (a[0] > b[0]) return 1;
        return 0;
      }),
    );

    this.domains = Object.fromEntries(
      Object.entries(this.domains).sort((a, b) => {
        if (a[0] < b[0]) return -1;
        if (a[0] > b[0]) return 1;
        return 0;
      }),
    );

    context = {
      ...context,
      session: this.session,
      sessions: this.sessions,
      users: this.users,
      types: this.types,
      domains: this.domains,
      versus: this.versus,
    };
    context.filteredResults = this.filter(context, results);

    return context;
  }

  _onRender(_context, _options) {
    const sessionElement = this.element.querySelector(".session");
    sessionElement.addEventListener("change", async (event) => {
      const selection = event.target?.value;
      if (!selection) return;
      this.session = selection;
      await this.render();
    });
  }

  static async #onSubmit(_event, _form, formData) {
    const object = formData.object;
  }
}
