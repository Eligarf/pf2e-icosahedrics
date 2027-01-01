import { MODULE_ID, MODULE_NAME } from "./const.js";
import { debuglog, log, getGM, localizeString } from "./utils.js";

/*global foundry, game, Hooks*/
/*eslint no-undef: "error"*/

const OUTCOME = [
  "unknown",
  "criticalFailure",
  "failure",
  "success",
  "criticalSuccess",
];

const TOOLBELT = "pf2e-toolbelt";
const UTILITY = "pf2e-flatcheck-helper";
const UNTRUSTED_TYPES = ["saving-throw"];

const CONTENT_PATTERN = /<ul>.*?<\/ul>\s(.*)/s;

export function isIcosahedrics(doc) {
  return !!doc.flags[MODULE_ID];
}

async function getRollerBadge(journal, id, alias) {
  const badges = journal.getFlag(MODULE_ID, "badges") ?? {};
  if (id in badges) return badges[id].id;

  // Make a new badge
  const badge = {
    id: foundry.utils.randomID(),
    alias,
  };
  await journal.update({
    [`flags.${MODULE_ID}`]: {
      badges: {
        [id]: badge,
      },
    },
  });
  return badge.id;
}

export async function registerJournal() {
  let journal = game.journal.find(
    (j) => j.getFlag(MODULE_ID, "isActiveRecorder") === true,
  );
  if (journal || !game.user.isGM) return journal;

  journal = await JournalEntry.create({
    name: MODULE_NAME,
    ownership: {
      default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER,
    },
    flags: {
      [MODULE_ID]: {
        isActiveRecorder: true,
        badges: {},
      },
    },
  });
  return journal.update({
    pages: [
      {
        name: "Overview",
        type: "text",
        sort: -1000,
        text: {
          format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
          content: `<ul>
            <li>Use the header controls to scan chat rolls.</li>
            <li>@Icosahedrics[${journal.uuid}]{Histogram over all sessions}</li>
          </ul>`,
        },
      },
    ],
  });
}

async function walkTargetHelper(message, targets) {
  // debuglog("walkTargetHelper", { message, targets });
  const actors = {};
  for (let id of targets) {
    const token = await fromUuid(id);
    const actor = token?.actor;
    if (actor.hasPlayerOwner) actors[token.id] = actor.id;
  }
  if (Object.keys(actors).length > 0) {
    await message.update({
      flags: {
        [MODULE_ID]: actors,
      },
    });
  }
}

async function getSources(journal, message) {
  const badges = [];
  if (message.actor?.hasPlayerOwner) {
    const actor = message.actor;
    badges.push(await getRollerBadge(journal, actor.id, actor.name));
  }
  const user = message.author;
  if (user?.id) {
    badges.push(await getRollerBadge(journal, user.id, user.name));
  }
  return badges;
}

async function getTargets(journal, message) {
  const badges = [];
  const context = message.flags?.pf2e?.context;
  const targetId = context?.target?.actor;
  if (targetId) {
    const target = await fromUuid(targetId);
    if (target?.hasPlayerOwner) {
      badges.push(await getRollerBadge(journal, target.id, target.name));
      const user = game.users.find(
        (u) => !u.isGM && u.character?.id === target.id,
      );
      if (user?.id) {
        badges.push(await getRollerBadge(journal, user.id, user.name));
      }
    } else {
      const gm = getGM();
      badges.push(await getRollerBadge(journal, gm.id, gm.name));
    }
  }
  return badges;
}

function isInteresting(message) {
  const roll = message.rolls[0];
  if (!roll) {
    // debuglog("no roll message", message);
    return null;
  }
  const context = message.flags?.pf2e?.context;
  if (context) {
    if (context.type === "damage-roll") {
      return null;
    }
    // debuglog(`${context.type} message (${roll.naturalResult})`, { message });
    return { type: context.type, face: roll.naturalResult, roll };
  }
  if (roll.dice[0]?.faces !== 20) {
    // debuglog("not a d20 message", message);
    return null;
  }
  // debuglog(`d20 message (${roll.dice[0].total})`, message);
  return { roll, face: roll.dice[0].total };
}

function recordRoll({
  message,
  type,
  sources,
  face,
  targets = [],
  needs = NaN,
  outcome = OUTCOME[0],
  was = undefined,
  flatCheck = undefined,
  domains = [],
}) {
  if (type === undefined || type === "undefined")
    console.trace("pf2e-icosahedrics | undefined type", {
      message,
      type,
      face,
    });
  if (face === undefined) {
    ui.notifications.warn("face is missing from roll - check logs");
    console.trace("pf2e-icosahedrics | face is missing from roll", {
      message,
      type,
      sources,
      targets,
    });
  }
  const copy = [...domains];
  const entry = {
    id: foundry.utils.randomID(),
    face,
    timestamp: message.timestamp,
    messageId: message.id,
    sources,
  };
  if (type !== undefined) entry.type = type;
  if (targets.length > 0) {
    entry.targets = targets;
    const s = new Set(sources);
    const t = new Set(targets);
    if (s.size > 0 && s.size === t.size && s.isSubsetOf(t)) {
      console.trace(`pf2e-icosahedrics | sources=targets`, {
        message,
        type,
        sources,
        face,
        targets,
        needs,
        outcome,
        was,
        flatCheck,
        domains,
      });
    }
  }
  if (outcome !== OUTCOME[0]) entry.outcome = outcome;
  if (!isNaN(needs)) entry.needed = needs;
  if (flatCheck !== undefined) entry.flatCheck = flatCheck;
  if (was !== undefined) {
    copy.push("reroll");
    entry.was = was;
  }
  if (copy.length) entry.domains = copy;
  return entry;
}

async function onBaseRoll(message, roll, type, face, sources) {
  // debuglog("onBaseRoll", { message, roll, type, face, sources });
  const domains = [];
  if (type === undefined) {
    if (message.flavor === "Devise a Stratagem") {
      type = "devise-a-stratagem";
      domains.push(type);
    }
  }
  let was = undefined;
  const results = roll.dice[0]?.results ?? [];
  if (results.length > 1) {
    const other = results.find((r) => !r.active)?.result;
    if (other) {
      was = {
        face: other,
      };
    }
  }
  return recordRoll({
    message,
    type,
    sources,
    face,
    was,
    domains,
  });
}

async function onPf2eRoll(
  journal,
  message,
  roll,
  type,
  face,
  sources,
  rollOpt,
) {
  const context = message.flags?.pf2e?.context;
  const needs = context.dc?.value - rollOpt.totalModifier;
  let was = undefined;
  if (rollOpt.isReroll) {
    const postRoll = context.contextualOptions?.postRoll ?? [];
    const natural = postRoll.find((s) => s.startsWith("check:total:natural"));
    if (natural)
      was = {
        face: Number(natural.split(":").pop()),
        outcome: context.unadjustedOutcome,
      };
  } else {
    const results = roll.dice[0]?.results ?? [];
    if (results.length > 1) {
      const other = results.find((r) => !r.active)?.result;
      if (other) {
        was = {
          face: other,
        };
      }
    }
  }

  const flat = message.flags[UTILITY]?.flatchecks?.target;
  let flatCheck = undefined;
  if (flat) {
    flatCheck = { face: flat.roll, needed: flat.finalDc };
  }

  const targets = await getTargets(journal, message);
  const untrusted = UNTRUSTED_TYPES.includes(type);

  return recordRoll({
    message,
    type,
    sources,
    targets: untrusted ? [] : targets,
    face,
    outcome: OUTCOME[1 + (rollOpt?.degreeOfSuccess ?? -1)],
    needs,
    was,
    flatCheck,
    domains: rollOpt?.domains,
  });
}

async function onToolbeltRolls(journal, message, sources, variant, actors) {
  // debuglog("onToolbeltRolls", { journal, message, sources, variant, actors });
  const entries = [];
  const saves = variant?.saves ?? {};

  for (let tokenId in saves) {
    const save = saves[tokenId];

    const roll = JSON.parse(save.roll);
    // debuglog("roll", roll);
    const badges = [];
    if (actors && tokenId in actors) {
      const actor = game.actors.get(actors[tokenId]);
      badges.push(await getRollerBadge(journal, actor.id, actor.name));
    }
    const rollerId = roll.options?.rollerId;
    const user = game.users.get(rollerId);
    if (user) {
      badges.push(await getRollerBadge(journal, user.id, user.name));
    }
    let was = undefined;
    const other = save.rerolled?.other;
    if (other) {
      was = { face: other.die, outcome: save.unadjustedOutcome };
    }
    const needs = variant.dc - roll.options.totalModifier;
    const entry = recordRoll({
      message,
      type: roll.options.type,
      sources: badges,
      targets: sources,
      face: save.die,
      outcome: save.success,
      needs,
      was,
      domains: roll.options.domains,
    });
    entries.push(entry);
  }
  return entries;
}

function findPreviousCursor(journal) {
  return journal.pages.contents.reduce(
    (latest, page) => {
      const cursor = page.getFlag(MODULE_ID, "cursor") ?? {};
      return cursor?.lastTimestamp > latest.lastTimestamp
        ? { ...cursor, pageId: page.id }
        : latest;
    },
    {
      lastTimestamp: 0,
      idsAtTimestamp: [],
      pageId: null,
    },
  );
}

export async function scanNewMessages(journal, cursor) {
  const newCursor = cursor;
  const newRolls = [];

  for (const message of game.messages.contents) {
    const t = message.timestamp ?? 0;
    if (t < cursor.lastTimestamp) continue;
    if (
      t === cursor.lastTimestamp &&
      newCursor.idsAtTimestamp.includes(message.id)
    )
      continue;

    const sources = await getSources(journal, message);
    const interest = isInteresting(message);
    if (!interest) {
      const targetHelper = message.flags[TOOLBELT]?.targetHelper;
      if (!targetHelper) {
        // debuglog(`Ignored message`, {
        //   message,
        //   sources,
        // });
        continue;
      }

      const variant = targetHelper?.saveVariants?.[null];
      if (!variant) continue;
      const actors = message.flags[MODULE_ID];
      const entries = await onToolbeltRolls(
        journal,
        message,
        sources,
        variant,
        actors,
      );
      newRolls.push(...entries);
    } else {
      const { roll, type, face } = interest;
      const rollOpt = roll.options;
      if (!Object.keys(rollOpt).length) {
        const entry = await onBaseRoll(message, roll, type, face, sources);
        if (entry) newRolls.push(entry);
      } else if (type) {
        const entry = await onPf2eRoll(
          journal,
          message,
          roll,
          type,
          face,
          sources,
          rollOpt,
        );
        if (entry) newRolls.push(entry);
      }
    }

    if (t > newCursor.lastTimestamp) {
      newCursor.lastTimestamp = t;
      newCursor.idsAtTimestamp = [message.id];
    } else if (t === newCursor.lastTimestamp) {
      newCursor.idsAtTimestamp.push(message.id);
    }
  }
  return {
    cursor: newCursor,
    rolls: newRolls,
  };
}

function extractRolls(journal, rolls) {
  const badges = Object.fromEntries(
    Object.values(journal.flags[MODULE_ID].badges).map((b) => [b.id, b.alias]),
  );
  const participants = {};
  const trimmedRolls = rolls.map((r) => {
    for (let id of r.sources ?? []) {
      if (id in participants) continue;
      if (id in badges) participants[id] = badges[id];
    }
    for (let id of r.targets ?? []) {
      if (id in participants) continue;
      if (id in badges) participants[id] = badges[id];
    }
    const copy = { ...r };
    delete copy.messageId;
    return copy;
  });
  const earliest = trimmedRolls[0].timestamp;
  const latest = trimmedRolls[trimmedRolls.length - 1].timestamp;
  const fullFormatter = new Intl.DateTimeFormat(game.i18n.lang, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const when = fullFormatter.formatRange(earliest, latest);
  const rollcall = Object.values(participants)
    .sort((a, b) => a.localeCompare(b))
    .join(", ");
  const content = `<ul>
      <li>${when}</li>
      <li>Rollers: ${rollcall}</li>
      <li>${trimmedRolls.length} rolls captured</li>
      <li>@Icosahedrics{Session Histogram}</li>
    </ul>`;
  return {
    trimmedRolls,
    content,
  };
}

async function recordRolls(journal, cursor, rolls) {
  const { trimmedRolls, content } = extractRolls(journal, rolls);
  const pageNum = journal.pages.size;
  const pageName = `Session ${pageNum}`;
  const page = {
    name: pageName,
    type: "text",
    text: {
      format: CONST.JOURNAL_ENTRY_PAGE_FORMATS.HTML,
      content,
    },
    flags: {
      [MODULE_ID]: { rolls: trimmedRolls, cursor },
    },
  };
  log(`Creating ${page.name}, captured ${trimmedRolls.length} rolls`, page);
  return journal.createEmbeddedDocuments("JournalEntryPage", [page]);
}

async function appendRolls(journal, page, cursor, rolls) {
  const oldRolls = page.flags[MODULE_ID]?.rolls ?? [];
  const mergedRolls = [...oldRolls, ...rolls];
  const { trimmedRolls, content } = extractRolls(journal, mergedRolls);
  const match = page.text.content.match(CONTENT_PATTERN);
  const addendum = match ? match[1] : "";
  const newContent = content + addendum;
  return page.update({
    text: {
      content: newContent,
    },
    flags: {
      [MODULE_ID]: {
        rolls: trimmedRolls,
        cursor,
      },
    },
  });
}

export async function recordSession(journal) {
  const previousCursor = findPreviousCursor(journal);
  const { cursor, rolls } = await scanNewMessages(journal, previousCursor);
  if (!rolls.length) {
    return ui.notifications.info(
      localizeString(`${MODULE_ID}.journal.noRolls`),
    );
  }
  return recordRolls(journal, cursor, rolls);
}

export async function appendToSession(journal) {
  const previousCursor = findPreviousCursor(journal);
  const { cursor, rolls } = await scanNewMessages(journal, previousCursor);
  if (!rolls.length) {
    return ui.notifications.info(
      localizeString(`${MODULE_ID}.journal.noRolls`),
    );
  }
  const pageId = previousCursor?.pageId;
  const page = journal.pages.get(pageId);
  if (!page) return recordRolls(journal, cursor, rolls);

  cursor.pageId = pageId;
  return appendRolls(journal, page, cursor, rolls);
}

Hooks.once("ready", async () => {
  if (!game.user.isGM) return;

  Hooks.on("createChatMessage", async (message, _options, _id) => {
    const gm = getGM();
    if (gm !== game.user) return;
    const targets = message.flags[TOOLBELT]?.targetHelper.targets;
    if (targets) return walkTargetHelper(message, targets);
  });

  Hooks.on("updateChatMessage", async (message, delta, _options, _id) => {
    const gm = getGM();
    if (gm !== game.user) return;
    const targets = delta?.flags?.[TOOLBELT]?.targetHelper.targets;
    if (targets) return walkTargetHelper(message, targets);
  });

  if (!game.modules.get("lib-wrapper")?.active) return;

  libWrapper.register(
    MODULE_ID,
    "foundry.documents.collections.ChatMessages.prototype.flush",
    async function (wrapped, ...args) {
      const journal = await registerJournal();
      const previousCursor = findPreviousCursor(journal);
      const { cursor, rolls } = await scanNewMessages(journal, previousCursor);
      if (rolls.length) {
        const choice = await foundry.applications.api.DialogV2.wait({
          window: { title: `${MODULE_ID}.flush.title` },
          content: localizeString(`${MODULE_ID}.flush.content`, {
            count: rolls.length,
          }),
          buttons: [
            {
              action: "record",
              label: `${MODULE_ID}.flush.record`,
              icon: "fa-solid fa-magnifying-glass",
              default: true,
            },
            {
              action: "skip",
              label: `${MODULE_ID}.flush.skip`,
              icon: "fa-solid fa-trash",
            },
          ],
        });

        if (choice === "record") {
          await recordRolls(journal, cursor, rolls);
        }
      }

      return wrapped(...args);
    },
    "MIXED",
  );
});
