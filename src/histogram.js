import { debuglog, log, localizeString } from "./utils.js";
import { MODULE_ID } from "./const.js";
import { scoreRoll } from "./score.js";

import {
  Chart,
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
} from "chart.js";

Chart.register(
  BarController,
  BarElement,
  CategoryScale,
  LinearScale,
  Tooltip,
  Legend,
);

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const DATASET_LABELS = [
  "rawRolls",
  "criticalFailures",
  "failures",
  "successes",
  "criticalSuccesses",
];

const ID_REGEX = /(?:^|[-.])(?:[a-zA-Z0-9]{16})(?:$|[-.])/;

function describeRoll({ journal, roll, mode = "raw" }) {
  const hasDc = "needed" in roll;
  let metric = "";
  if (hasDc) {
    switch (mode) {
      case "spite": {
        if (!(roll.spite > 0)) break;
        metric = localizeString(`${MODULE_ID}.description.spite-value`, {
          spite: roll.spite,
        });
        break;
      }
      case "malice": {
        if (!(roll.malice > 0)) break;
        metric = localizeString(`${MODULE_ID}.description.malice-value`, {
          malice: roll.malice,
        });
        break;
      }
      case "venom": {
        if (!("venom" in roll)) break;
        metric = localizeString(`${MODULE_ID}.description.venom-value`, {
          venom: roll.venom,
        });
        break;
      }
      case "bias": {
        if (!("bias" in roll)) break;
        metric = localizeString(`${MODULE_ID}.description.bias-value`, {
          bias: roll.bias,
        });
        break;
      }
    }
  }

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
  const result = localizeString(`${MODULE_ID}.description.string`, {
    metric,
    sources,
    face: faces,
    targets: targets.length
      ? localizeString(`${MODULE_ID}.description.targets`, { targets })
      : "",
    type:
      roll.type !== undefined && roll.type !== "undefined"
        ? localizeString(`${MODULE_ID}.description.type`, { type: roll.type })
        : "",
    needed: hasDc
      ? localizeString(`${MODULE_ID}.description.needed`, {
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
  #chart = null;
  #journal = null;
  #mode = "spite";
  #rolls = [];
  #session = null;
  #sessions = {};
  #badges = {};
  #domains = {};
  #rollers = {};
  #modes = {
    raw: {
      label: `${MODULE_ID}.histogram.mode.raw`,
    },
    spite: {
      label: `${MODULE_ID}.histogram.mode.spite`,
      selected: true,
    },
    malice: {
      label: `${MODULE_ID}.histogram.mode.malice`,
    },
    venom: {
      label: `${MODULE_ID}.histogram.mode.venom`,
    },
    bias: {
      label: `${MODULE_ID}.histogram.mode.bias`,
    },
  };

  constructor(journal, session, options = {}) {
    super(journal, session, options);

    this.#journal = journal;
    this.#session = session;
    this.#chart = null;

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
          if (r.domains)
            r.domains = r.domains.filter(
              (d) => d !== "check" && d !== "all" && !ID_REGEX.test(d),
            );
          if ("needed" in roll) {
            const score = scoreRoll(roll);
            r.spite = Math.round(score.spite * 10) / 10;
            r.malice = Math.round(score.malice * 10) / 10;
            r.venom = r.spite - r.malice;
            r.bias = r.malice - r.spite;
          }
          return r;
        })
        .reduce((rolls, r) => {
          rolls.push(r);
          const flatCheck = r.flatCheck;
          if (flatCheck && flatCheck.face !== undefined) {
            rolls.push({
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
          return rolls;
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
    this.#rolls = rolls;
    const badges = Object.values(journal.flags[MODULE_ID].badges);
    this.#badges = badges;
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

    const sessions = {
      [journal.id]: {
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
        for (let target of roll.targets ?? []) accrueRoller(rollers, target);
        if (roll.domains) for (let d of roll.domains) accrueDomain(domains, d);
        accrueSession(sessions, roll.session);
      }
    }

    this.#sessions = Object.fromEntries(
      Object.entries(sessions).toSorted(
        (a, b) => b[1].timestamp - a[1].timestamp,
      ),
    );
    sessions[session].selected = true;

    this.#rollers = Object.fromEntries(
      Object.entries(rollers).sort((a, b) =>
        a[1].name.localeCompare(b[1].name),
      ),
    );

    this.#domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    debuglog("captured:", {
      rolls: this.#rolls,
      domains: this.#domains,
      sessions: this.#sessions,
      rollers: this.#rollers,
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
    this.#rollers[name].enabled = checked;
    await this.render();
  }

  static async onDomain(_event, target) {
    let { name, checked } = target;
    name = name.split("-").slice(1).join("-");
    this.#domains[name].enabled = checked;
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
    const journal = this.#journal;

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
        if (this.#session !== journal.id && r.session !== this.#session)
          return false;
        for (let [k] of inDomains) {
          const domains = r.domains;
          if (!domains) return false;
          if (!domains.includes(k)) return false;
        }
        for (let [k] of inRollers) {
          switch (this.#mode) {
            case "raw":
            case "spite": {
              const sources = r.sources;
              if (!sources) return false;
              if (!sources.includes(k)) return false;
              break;
            }
            case "malice": {
              const targets = r.targets;
              if (!targets) return false;
              if (!targets.includes(k)) return false;
              break;
            }
            case "venom":
            case "bias": {
              let t = [];
              if ("sources" in r) t.push(...r.sources);
              if ("targets" in r) t.push(...r.targets);
              if (!t.length) return false;
              if (!t.includes(k)) return false;
              break;
            }
          }
        }

        // Then accrue
        for (let d of r.domains ?? []) {
          accrueDomain(d);
        }
        switch (this.#mode) {
          case "spite":
          case "raw":
            for (let s of r.sources ?? []) {
              accrueRoller(s);
            }
            break;
          case "malice":
            for (let t of r.targets ?? []) {
              accrueRoller(t);
            }
            break;
          case "venom":
          case "bias": {
            let t = [];
            if ("sources" in r) t.push(...r.sources);
            if ("targets" in r) t.push(...r.targets);
            for (let s of t) {
              accrueRoller(s);
            }
            break;
          }
        }
        return true;
      });

      let result = {
        rolls: rolls,
      };

      const critFails = rolls.filter((r) => r.outcome === "criticalFailure");
      if (critFails.length > 0) result.criticalFailures = critFails;
      const fails = rolls.filter((r) => r.outcome === "failure");
      if (fails.length > 0) result.failures = fails;
      const successes = rolls.filter((r) => r.outcome === "success");
      if (successes.length > 0) result.successes = successes;
      const crits = rolls.filter((r) => r.outcome === "criticalSuccess");
      if (crits.length > 0) result.criticalSuccesses = crits;
      const rawRolls = rolls.filter(
        (r) => !("outcome" in r) || r.outcome === "unknown",
      );
      if (rawRolls.length > 0) result.rawRolls = rawRolls;

      results[f] = result;
    }

    const badges = this.#badges;
    context.rollers = Object.fromEntries(
      Object.entries(rollers)
        .map(([k, v]) => [
          k,
          { ...v, name: badges.find((b) => b.id === k).alias },
        ])
        .sort((a, b) => {
          const x = badges.find((badge) => badge.id === a[0]);
          const y = badges.find((badge) => badge.id === b[0]);
          return x.alias.localeCompare(y.alias);
        }),
    );

    context.domains = Object.fromEntries(
      Object.entries(domains).sort((a, b) => a[0].localeCompare(b[0])),
    );

    return results;
  }

  async _prepareContext() {
    let context = await super._prepareContext();

    const rolls = this.#rolls;

    context = {
      ...context,
      journal: this.#journal,
      mode: this.#mode,
      modes: this.#modes,
      session: this.#session,
      sessions: this.#sessions,
      rollers: this.#rollers,
      domains: this.#domains,
    };
    context.filteredResults = this.filter(context, rolls);

    context.summary = Object.values(context.filteredResults).reduce(
      (summary, f) => {
        summary.count += f.rolls.length;
        for (let r of f.rolls) {
          const spite = r?.spite ?? -1;
          const malice = r?.malice ?? -1;
          if (spite > summary.peakSpite.spite) summary.peakSpite = r;
          if (malice > summary.peakMalice.malice) summary.peakMalice = r;
        }
        return summary;
      },
      {
        count: 0,
        peakSpite: { spite: -1 },
        peakMalice: { malice: -1 },
        peakVenom: { venom: -Infinity },
        peakBias: { bias: -Infinity },
      },
    );

    delete context.summary.spite;
    delete context.summary.malice;
    delete context.summary.venom;
    delete context.summary.bias;

    switch (this.#mode) {
      case "spite":
        context.summary.spite = describeRoll({
          journal: this.#journal,
          roll: context.summary.peakSpite,
          mode: "spite",
        });
        break;
      case "malice":
        context.summary.malice = describeRoll({
          journal: this.#journal,
          roll: context.summary.peakMalice,
          mode: "malice",
        });
        break;
      case "venom":
        context.summary.venom = describeRoll({
          journal: this.#journal,
          roll: context.summary.peakVenom,
          mode: "venom",
        });
        break;
      case "bias":
        context.summary.bias = describeRoll({
          journal: this.#journal,
          roll: context.summary.peakBias,
          mode: "bias",
        });
        break;
      case "raw":
        break;
    }
    debuglog("context", context);
    return context;
  }

  _onRender(context, _options) {
    const sessionElement = this.element.querySelector(".session");
    sessionElement.addEventListener("change", async (event) => {
      const selection = event.target?.value;
      if (!selection) return;
      this.#sessions[this.#session].selected = false;
      this.#session = selection;
      this.#sessions[selection].selected = true;
      await this.render();
    });

    const modeElement = this.element.querySelector(".mode");
    modeElement.addEventListener("change", async (event) => {
      const mode = event.target?.value;
      if (!mode) return;
      debuglog("mode", { event, mode, modes: this.#modes, now: this.#mode });
      this.#modes[this.#mode].selected = false;
      this.#mode = mode;
      this.#modes[mode].selected = true;
      await this.render();
    });

    const canvas = this.element.querySelector('canvas[data-chart="histogram"]');
    if (!canvas) return;

    this.#chart?.destroy();
    const values = Object.values(context.filteredResults);
    const journal = context.journal;
    this.#chart = new Chart(canvas, {
      type: "bar",
      data: {
        labels: Object.keys(context.filteredResults),
        datasets: [
          {
            label: localizeString(`${MODULE_ID}.histogram.rawRoll`),
            data: values.map((v) => v.rawRolls?.length ?? 0),
            backgroundColor: "gray",
            borderColor: "#a0a0a0",
            borderWidth: 1,
          },
          {
            label: localizeString(`${MODULE_ID}.histogram.criticalFailure`),
            data: values.map((v) => v.criticalFailures?.length ?? 0),
            backgroundColor: "red",
            borderColor: "#f07171",
            borderWidth: 1,
          },
          {
            label: localizeString(`${MODULE_ID}.histogram.failure`),
            data: values.map((v) => v.failures?.length ?? 0),
            backgroundColor: "orange",
            borderColor: "#ffb366",
            borderWidth: 1,
          },
          {
            label: localizeString(`${MODULE_ID}.histogram.success`),
            data: values.map((v) => v.successes?.length ?? 0),
            backgroundColor: "blue",
            borderColor: "#66a3ff",
            borderWidth: 1,
          },
          {
            label: localizeString(`${MODULE_ID}.histogram.criticalSuccess`),
            data: values.map((v) => v.criticalSuccesses?.length ?? 0),
            backgroundColor: "green",
            borderColor: "#66cc80",
            borderWidth: 1,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        scales: {
          x: { stacked: true },
          y: { beginAtZero: true, stacked: true, ticks: { precision: 0 } },
        },
        plugins: {
          legend: { position: "bottom" },
          tooltip: {
            mode: "nearest",
            intersect: true,
            callbacks: {
              title: (items) => {
                const label = items[0]?.label;
                return localizeString(`${MODULE_ID}.histogram.segment.face`, {
                  face: label,
                });
              },
              label: (item) => {
                return localizeString(
                  `${MODULE_ID}.histogram.segment.${DATASET_LABELS[item.datasetIndex]}`,
                  {
                    count: item.parsed.y,
                  },
                );
              },
              afterBody: (items) => {
                const item = items[0];
                const face = item.dataIndex + 1;
                const outcome = DATASET_LABELS[item.datasetIndex];
                const results = context.filteredResults[face];
                let rolls = results[outcome];
                switch (this.#mode) {
                  case "spite":
                    rolls = rolls.sort(
                      (a, b) => (b.spite ?? 0) - (a.spite ?? 0),
                    );
                    break;
                  case "malice":
                    rolls = rolls.sort(
                      (a, b) => (b.malice ?? 0) - (a.malice ?? 0),
                    );
                    break;
                  case "venom":
                    rolls = rolls.sort(
                      (a, b) => (b.venom ?? 0) - (a.venom ?? 0),
                    );
                    break;
                  case "bias":
                    rolls = rolls.sort((a, b) => (b.bias ?? 0) - (a.bias ?? 0));
                    break;
                }
                const lines = [];
                if (rolls.length <= 6) {
                  for (let roll of rolls) {
                    const line = describeRoll({
                      journal,
                      roll,
                      mode: context.mode,
                    });
                    if (line) lines.push(line);
                  }
                } else {
                  const top3 = rolls.slice(0, 3);
                  const mode = this.#mode;
                  const summary = rolls.reduce(
                    (summary, roll) => {
                      for (const d of roll.domains ?? []) {
                        if (context.domains[d]?.enabled) continue;
                        summary.domains[d] = (summary.domains[d] ?? 0) + 1;
                      }
                      let rollers = [];
                      switch (mode) {
                        case "raw":
                        case "spite":
                          rollers = roll.sources ?? [];
                          break;
                        case "malice":
                          rollers = roll.targets ?? [];
                          break;
                        case "bias":
                        case "venom": {
                          if ("sources" in roll) rollers.push(...roll.sources);
                          if ("targets" in roll) rollers.push(...roll.targets);
                          break;
                        }
                      }
                      for (const r of rollers) {
                        if (context.rollers[r]?.enabled) continue;
                        summary.rollers[r] = (summary.rollers[r] ?? 0) + 1;
                      }
                      return summary;
                    },
                    {
                      rollers: {},
                      domains: {},
                    },
                  );
                  for (const roll of top3) {
                    const line = describeRoll({
                      journal,
                      roll,
                      mode: context.mode,
                    });
                    if (line) lines.push(line);
                  }
                  lines.push(
                    localizeString(`${MODULE_ID}.histogram.segment.extra`, {
                      count: rolls.length - 3,
                    }),
                  );
                  const domains = Object.entries(summary.domains)
                    .filter(([_k, v]) => v < rolls.length)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 2)
                    .map(([k, _v]) => k)
                    .join(", ");
                  lines.push(
                    localizeString(`${MODULE_ID}.histogram.segment.domains`, {
                      domains,
                    }),
                  );
                  const badges = this.#badges;
                  function findBadge(id) {
                    return badges.find((b) => b.id === id);
                  }
                  const rollers = Object.entries(summary.rollers)
                    .filter(([_k, v]) => v < rolls.length)
                    .sort((a, b) => b[1] - a[1])
                    .slice(0, 2)
                    .map(([k, _v]) => findBadge(k).alias)
                    .join(", ");
                  lines.push(
                    localizeString(`${MODULE_ID}.histogram.segment.rollers`, {
                      rollers,
                    }),
                  );
                }
                return lines;
              },
            },
          },
        },
      },
    });
  }

  _onClose(options) {
    this.#chart?.destroy();
    this.#chart = null;
    super._onClose(options);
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
