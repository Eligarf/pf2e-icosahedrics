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

export async function doHistogram(journal) {
  if (!gHistogram) gHistogram = new Histogram(journal);
  gHistogram.render(true);
}

class Histogram extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(journal, options = {}) {
    super(journal, options);

    this.journal = journal;
    this.rollers = {};
    this.types = {};
    this.domains = {};
    this.sessions = {
      all: { name: "All Sessions", timestamp: Infinity, enabled: false },
    };
    this.mode = "psm";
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
      onSession: Histogram.onSession,
      onRoller: Histogram.onRoller,
      onType: Histogram.onType,
      onDomain: Histogram.onDomain,
      onMode: Histogram.onMode,
    },
    window: {
      icon: "fas fa-chart",
      title: `${MODULE_ID}.histogram.title`,
      resizable: true,
    },
    position: {
      width: 1100,
      height: "auto",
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

  static async onSession(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.sessions[name].enabled = checked;
    await this.render();
  }

  static async onRoller(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.rollers[name].enabled = checked;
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

  static async onMode(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.mode = checked ? "smi" : "psm";
    await this.render();
  }

  filter(context, allRolls) {
    let results = {};
    const inDomains = Object.entries(context.domains).filter(
      ([_k, v]) => v.enabled,
    );
    const inRollers = Object.entries(context.rollers).filter(
      ([_k, v]) => v.enabled,
    );
    const inSessions = Object.entries(context.sessions).filter(
      ([_k, v]) => v.enabled,
    );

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
    let rollers = {};
    function accrueRoller(roller) {
      if (roller in rollers) return;
      rollers[roller] = {
        enabled: context.rollers[roller].enabled,
      };
    }
    let sessions = {};
    function accrueSession(session) {
      if (session in sessions) return;
      sessions[session] = {
        enabled: context.sessions[session].enabled,
      };
    }

    for (let f of Object.keys(allRolls)) {
      const rolls = allRolls[f].filter((r) => {
        // First filter
        if (!context.types[r.type].enabled) return false;
        for (let [k] of inSessions) {
          if (r.session !== k) return false;
        }
        for (let [k] of inDomains) {
          const domains = r.domains;
          if (!domains) return false;
          if (!domains.includes(k)) return false;
        }
        for (let [k] of inRollers) {
          switch (context.mode) {
            case "psm":
              const sources = r.sources;
              if (!sources) return false;
              if (!sources.includes(k)) return false;
              break;
            case "smi":
              const targets = r.targets;
              if (!targets) return false;
              if (!targets.includes(k)) return false;
              break;
          }
        }

        // Then accrue
        accrueSession(r.session);
        for (let d of r.domains ?? []) {
          accrueDomain(d);
        }
        switch (context.mode) {
          case "psm":
            for (let s of r.sources ?? []) {
              accrueRoller(s);
            }
            break;
          case "smi":
            for (let t of r.targets ?? []) {
              accrueRoller(t);
            }
            break;
        }
        return true;
      });

      const critFails = rolls.filter((r) => r.outcome === "criticalFailure");
      const fails = rolls.filter((r) => r.outcome === "failure");
      const successes = rolls.filter((r) => r.outcome === "success");
      const crits = rolls.filter((r) => r.outcome === "criticalSuccess");
      const unknowns = rolls.filter(
        (r) => !("outcome" in r) || r.outcome === "unknown",
      );

      let result = {
        rolls: rolls,
      };
      function outcome(roll) {
        let tip = {};
        if ("needed" in roll) tip.needed = roll.needed;
        if (multiType) tip.type = roll.type;
        return tip;
      }
      if (critFails.length > 0) {
        result.criticalFailures = {
          count: critFails.length,
          tooltip: critFails.map((r) => outcome(r)),
        };
      }
      if (fails.length > 0) {
        result.failures = {
          count: fails.length,
          tooltip: fails.map((r) => outcome(r)),
        };
      }
      if (successes.length > 0) {
        result.successes = {
          count: successes.length,
          tooltip: successes.map((r) => outcome(r)),
        };
      }
      if (crits.length > 0) {
        result.criticalSuccesses = {
          count: crits.length,
          tooltip: crits.map((r) => outcome(r)),
        };
      }
      if (unknowns.length > 0)
        result.unknowns = {
          count: unknowns.length,
          tooltip: unknowns.map((r) => outcome(r)),
        };
      results[f] = result;
    }

    const journal = this.journal;

    context.multiType = multiType;

    context.sessions = Object.fromEntries(
      Object.entries(sessions).toSorted((a, b) => {
        const x = journal.pages.get(b[0]).flags[MODULE_ID].cursor.lastTimestamp;
        const y = journal.pages.get(a[0]).flags[MODULE_ID].cursor.lastTimestamp;
        return x - y;
      }),
    );

    const badges = Object.values(journal.flags[MODULE_ID].badges);
    context.rollers = Object.fromEntries(
      Object.entries(this.rollers).sort((a, b) => {
        const x = badges.find((badge) => badge.id === a[0]);
        const y = badges.find((badge) => badge.id === b[0]);
        x.alias.localeCompare(y.alias);
      }),
    );

    context.domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    debuglog("filterResults", { context, allRolls, results });
    return results;
  }

  async _prepareContext() {
    let context = await super._prepareContext();

    const journal = this.journal;
    const badges = Object.values(journal.flags[MODULE_ID].badges);
    function findBadge(id) {
      return badges.find((b) => b.id === id);
    }

    const batch = journal.pages.contents.flatMap((page) => {
      const flags = page.flags?.[MODULE_ID];
      if (!flags?.rolls?.length) return [];
      return flags.rolls.map((roll) => ({ ...roll, session: page.id }));
    });
    const rolls = Object.groupBy(batch, (r) => r.face);
    for (let i = 1; i <= 20; ++i) {
      rolls[i] ??= [];
    }

    function accrueBadge(rollers, id) {
      if (id in rollers) return;
      const badge = findBadge(id);
      if (!badge) return;
      rollers[id] = {
        name: badge.alias,
        enabled: false,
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
      const page = journal.pages.get(session);
      if (!page) return;
      const cursor = page.flags[MODULE_ID]?.cursor;
      if (!cursor) return;
      sessions[session] = {
        name: page.name,
        timestamp: cursor.lastTimestamp,
        enabled: false,
      };
    }

    for (let face of Object.values(rolls)) {
      for (let roll of face) {
        for (let source of roll.sources ?? [])
          accrueBadge(this.rollers, source);
        for (let target of roll.targets ?? [])
          accrueBadge(this.rollers, target);
        accrueBadge(this.rollers, roll.rollerId);
        accrueType(this.types, roll.type);
        if (roll.domains)
          for (let d of roll.domains) {
            accrueDomain(this.domains, d);
          }
        accrueSession(this.sessions, roll.session);
      }
    }

    this.sessions = Object.fromEntries(
      Object.entries(this.sessions).toSorted(
        (a, b) => b[1].timestamp - a[1].timestamp,
      ),
    );

    this.rollers = Object.fromEntries(
      Object.entries(this.rollers).sort((a, b) =>
        a[1].name.localeCompare(b[1].name),
      ),
    );

    this.types = Object.fromEntries(
      Object.entries(this.types).sort((a, b) => a[0].localeCompare(b[0])),
    );

    this.domains = Object.fromEntries(
      Object.entries(this.domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    context = {
      ...context,
      session: this.session,
      sessions: this.sessions,
      rollers: this.rollers,
      types: this.types,
      domains: this.domains,
      mode: this.mode,
    };
    context.filteredResults = this.filter(context, rolls);

    return context;
  }

  static async #onSubmit(_event, _form, _formData) {
    // const object = formData.object;
  }
}
