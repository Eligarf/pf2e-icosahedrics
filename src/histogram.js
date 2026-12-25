import { debuglog, log, localizeString } from "./utils.js";
import { MODULE_ID } from "./const.js";
import { scoreRoll } from "./score.js";
import { registerJournal } from "./recorder.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const ID_REGEX = /(?:^|[-.])(?:[a-zA-Z0-9]{16})(?:$|[-.])/;

function describeRoll({ journal, roll, spite = false, malice = false }) {
  if (spite && !(roll.spite >= 0)) return null;
  if (malice && !(roll.malice >= 0)) return null;

  const label = spite ? "spite" : malice ? "malice" : "";
  const metric =
    label.length > 0
      ? localizeString(`${MODULE_ID}.histogram.${label}-value`, {
          spite: roll.spite ?? "",
          malice: roll.malice ?? "",
        })
      : "";
  const badges = Object.values(journal.flags[MODULE_ID].badges);
  const sources = (roll.sources ?? [])
    .map((s) => badges.find((b) => b.id === s)?.alias)
    .join("/");
  const targets = (roll.targets ?? [])
    .map((s) => badges.find((b) => b.id === s)?.alias)
    .join("/");
  const faces = roll.was?.face
    ? `${roll.face}(${roll.was.face})`
    : `${roll.face}`;
  const result = localizeString(`${MODULE_ID}.histogram.description`, {
    metric,
    sources,
    face: faces,
    targets: targets.length
      ? localizeString(`${MODULE_ID}.histogram.targets`, { targets })
      : "",
    type: roll.type,
    needed:
      "needed" in roll
        ? localizeString(`${MODULE_ID}.histogram.needed`, {
            needed: roll.needed,
          })
        : "",
  });
  return result;
}

export async function doHistogram(journal, session = null) {
  const histogram = new Histogram(journal, session ? session : journal.id);
  histogram.render({ force: true });
}

class Histogram extends HandlebarsApplicationMixin(ApplicationV2) {
  constructor(journal, session, options = {}) {
    super(journal, session, options);

    this.journal = journal;
    this.mode = "spite";

    const batch = journal.pages.contents.flatMap((page) => {
      const flags = page.flags?.[MODULE_ID];
      if (!flags?.rolls?.length) return [];
      return flags.rolls
        .filter((r) => r?.face !== undefined)
        .map((roll) => {
          const r = {
            ...roll,
            session: page.id,
          };
          if ("needed" in roll) {
            const score = scoreRoll(roll);
            r.spite = Math.round(score.spite * 10) / 10;
            r.malice = Math.round(score.malice * 10) / 10;
          }
          return r;
        })
        .reduce((acc, r) => {
          acc.push(r);
          const flatCheck = r.flatCheck;
          if (flatCheck && flatCheck.face !== undefined) {
            acc.push({
              id: foundry.utils.randomID(),
              face: flatCheck.face,
              timestamp: r.timestamp,
              sources: r.sources,
              type: "flat-check",
              needed: flatCheck.needed,
              session: r.session,
              domains: ["flat-check"],
            });
          }
          return acc;
        }, []);
    });

    // const types = batch.reduce((acc, r) => {
    //   const type = r.type;
    //   acc[type] = (acc[type] || 0) + 1;
    //   return acc;
    // }, {});
    // debuglog("types", types);
    // const spites = batch
    //   .filter((r) => r.spite > 0)
    //   .sort((a, b) => b.spite - a.spite);
    // debuglog("spites", spites);
    // const malices = batch
    //   .filter((r) => r.malice > 0)
    //   .sort((a, b) => b.malice - a.malice);
    // debuglog("malices", malices);

    const rolls = Object.groupBy(batch, (r) => r.face);
    for (let i = 1; i <= 20; ++i) {
      rolls[i] ??= [];
    }
    this.rolls = rolls;
    const badges = Object.values(journal.flags[MODULE_ID].badges);
    this.badges = badges;
    function findBadge(id) {
      return badges.find((b) => b.id === id);
    }

    const rollers = {};
    function accrueRoller(rollers, id) {
      if (id in rollers) return;
      const badge = findBadge(id);
      if (!badge) return;
      rollers[id] = {
        name: badge.alias,
        enabled: false,
      };
    }

    const domains = {};
    function accrueDomain(domains, domain) {
      if (["all", "check"].includes(domain)) return;
      if (domain in domains) return;
      if (ID_REGEX.test(domain)) return;
      domains[domain] = {
        enabled: false,
      };
    }

    this.session = session;
    const sessions = {
      [this.session]: {
        name: "All Sessions",
        timestamp: Infinity,
        selected: true,
      },
    };
    function accrueSession(sessions, session) {
      if (session in sessions) return;
      const page = journal.pages.get(session);
      if (!page) return;
      const cursor = page.flags[MODULE_ID]?.cursor;
      if (!cursor) return;
      sessions[session] = {
        name: page.name,
        timestamp: cursor.lastTimestamp,
        selected: false,
      };
    }

    for (let face of Object.values(rolls)) {
      for (let roll of face) {
        for (let source of roll.sources ?? []) accrueRoller(rollers, source);
        // for (let target of roll.targets ?? []) accrueBadge(this.rollers, target);
        if (roll.domains) for (let d of roll.domains) accrueDomain(domains, d);
        accrueSession(sessions, roll.session);
      }
    }

    this.sessions = Object.fromEntries(
      Object.entries(sessions).toSorted(
        (a, b) => b[1].timestamp - a[1].timestamp,
      ),
    );

    this.rollers = Object.fromEntries(
      Object.entries(rollers).sort((a, b) =>
        a[1].name.localeCompare(b[1].name),
      ),
    );

    this.domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    debuglog("captured:", {
      rolls: this.rolls,
      domains: this.domains,
      sessions: this.sessions,
      rollers: this.rollers,
    });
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

  static async onRoller(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.rollers[name].enabled = checked;
    await this.render();
  }

  static async onDomain(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.domains[name].enabled = checked;
    await this.render();
  }

  static async onMode(_event, target) {
    const mode =
      target.dataset.mode ?? (this.mode === "spite" ? "malice" : "spite");
    if (this.mode === mode) return;
    this.mode = mode;
    await this.render();
  }

  // _onClose(options) {
  //   super._onClose(options);
  //   if (gHistogram === this) gHistogram = null;
  // }

  filter(context, allRolls) {
    let results = {};
    const inDomains = Object.entries(context.domains).filter(
      ([_k, v]) => v.enabled,
    );
    const inRollers = Object.entries(context.rollers).filter(
      ([_k, v]) => v.enabled,
    );
    const journal = this.journal;

    let domains = {};
    function accrueDomain(domain) {
      if (["all", "check"].includes(domain)) return;
      if (domain in domains) return;
      if (ID_REGEX.test(domain)) return;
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

    for (let f of Object.keys(allRolls)) {
      const rolls = allRolls[f].filter((r) => {
        // First filter
        if (context.session !== journal.id && r.session !== context.session)
          return false;
        for (let [k] of inDomains) {
          const domains = r.domains;
          if (!domains) return false;
          if (!domains.includes(k)) return false;
        }
        for (let [k] of inRollers) {
          switch (context.mode.choice) {
            case "spite":
              const sources = r.sources;
              if (!sources) return false;
              if (!sources.includes(k)) return false;
              break;
            case "malice":
              const targets = r.targets;
              if (!targets) return false;
              if (!targets.includes(k)) return false;
              break;
          }
        }

        // Then accrue
        for (let d of r.domains ?? []) {
          accrueDomain(d);
        }
        switch (context.mode.choice) {
          case "spite":
            for (let s of r.sources ?? []) {
              accrueRoller(s);
            }
            break;
          case "malice":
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
      function outcomeTip(roll) {
        return {
          needed: describeRoll({
            journal,
            roll,
            [context.mode.choice]: roll[context.mode.choice] > 0,
          }),
        };
      }
      if (critFails.length > 0) {
        result.criticalFailures = {
          count: critFails.length,
          tooltip: critFails
            .map((r) => outcomeTip(r))
            .filter((t) => Object.keys(t).length),
        };
      }
      if (fails.length > 0) {
        result.failures = {
          count: fails.length,
          tooltip: fails
            .map((r) => outcomeTip(r))
            .filter((t) => Object.keys(t).length),
        };
      }
      if (successes.length > 0) {
        result.successes = {
          count: successes.length,
          tooltip: successes
            .map((r) => outcomeTip(r))
            .filter((t) => Object.keys(t).length),
        };
      }
      if (crits.length > 0) {
        result.criticalSuccesses = {
          count: crits.length,
          tooltip: crits
            .map((r) => outcomeTip(r))
            .filter((t) => Object.keys(t).length),
        };
      }
      if (unknowns.length > 0)
        result.unknowns = {
          count: unknowns.length,
          tooltip: unknowns
            .map((r) => outcomeTip(r))
            .filter((t) => Object.keys(t).length),
        };
      results[f] = result;
    }

    const badges = this.badges;
    context.rollers = Object.fromEntries(
      Object.entries(rollers)
        .map(([k, v]) => [
          k,
          { ...v, name: badges.find((b) => b.id === k).alias },
        ])
        .sort((a, b) => {
          const x = badges.find((badge) => badge.id === a[0]);
          const y = badges.find((badge) => badge.id === b[0]);
          x.alias.localeCompare(y.alias);
        }),
    );

    context.domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    return results;
  }

  async _prepareContext() {
    let context = await super._prepareContext();

    const rolls = this.rolls;

    context = {
      ...context,
      session: this.session,
      sessions: this.sessions,
      rollers: this.rollers,
      domains: this.domains,
      mode: {
        choice: this.mode,
        choices: {
          spite: `${MODULE_ID}.histogram.mode.spite`,
          malice: `${MODULE_ID}.histogram.mode.malice`,
        },
      },
    };
    context.filteredResults = this.filter(context, rolls);

    context.summary = Object.values(context.filteredResults).reduce(
      (acc, f) => {
        acc.count += f.rolls.length;
        for (let r of f.rolls) {
          if (r?.spite > acc.peakSpite.spite) acc.peakSpite = r;
          if (r?.malice > acc.peakMalice.malice) acc.peakMalice = r;
        }
        return acc;
      },
      {
        count: 0,
        peakSpite: { spite: -1 },
        peakMalice: { malice: -1 },
      },
    );
    if (context.mode.choice === "spite")
      context.summary.spite = describeRoll({
        journal: this.journal,
        roll: context.summary.peakSpite,
        spite: true,
      });
    else
      context.summary.malice = describeRoll({
        journal: this.journal,
        roll: context.summary.peakMalice,
        malice: true,
      });
    debuglog("context", context);
    return context;
  }

  _onRender(_context, _options) {
    const sessionElement = this.element.querySelector(".session");
    sessionElement.addEventListener("change", async (event) => {
      const selection = event.target?.value;
      if (!selection) return;
      this.sessions[this.session].selected = false;
      this.session = selection;
      this.sessions[this.session].selected = true;
      await this.render();
    });
  }

  static async #onSubmit(_event, _form, _formData) {
    // const object = formData.object;
  }
}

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

    doHistogram(journal, sessionId);
    // Instantiate and render your ApplicationV2 form, passing the page data
    // new MyModuleApp({
    //   page,
    //   journalEntry: page?.parent ?? null,
    //   customId: customId || null
    // }).render({ force: true });
  });
});
