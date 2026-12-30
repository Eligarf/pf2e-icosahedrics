import { debuglog } from "./utils.js";
import { OUTCOME } from "./const.js";

const SPITE_CF_IGNORES = [
  "attack-roll",
  "flat-check",
  "initiative",
  "perception-check",
  "undefined",
];
const MALICE_CF_IGNORES = ["flat-check", "initiative", "undefined"];

function getOutcome(face, margin) {
  let outcome;
  if (margin >= 10) outcome = 3;
  else if (margin >= 0) outcome = 2;
  else if (margin <= -10) outcome = 0;
  else outcome = 1;
  if (face === 20) outcome = Math.min(3, outcome + 1);
  else if (face === 1) outcome = Math.max(0, outcome - 1);
  return outcome;
}

function computeWinningFaces(needed) {
  if (needed <= -9) return 20;
  else if (needed <= 1) return 19;
  else if (needed <= 20) return 21 - needed;
  else if (needed <= 30) return 1;
  return 0;
}

function scoreFace(roll, face, outcome) {
  const spiteCf = !SPITE_CF_IGNORES.includes(roll.type);
  const maliceCf = !MALICE_CF_IGNORES.includes(roll.type);

  const bias = { spite: 0.0, malice: 0.0 };
  const score = { spite: 0.0, malice: 0.0 };
  switch (outcome) {
    case 0:
      score.spite = spiteCf ? 2.0 : 1.0;
      break;
    case 1:
      score.spite = 1.0;
      break;
    case 2:
      score.malice = 1.0;
      break;
    case 3:
      score.malice = maliceCf ? 2.0 : 1.0;
      break;
  }

  if (face === 1) bias.spite += 1.0;
  else if (face === 20) bias.malice += 1.0;

  const margin = face - roll.needed;
  if (
    margin === -1 ||
    (spiteCf && margin === -11) ||
    (maliceCf && margin === 9)
  )
    bias.spite += 0.5;
  if (
    margin === 0 ||
    (maliceCf && margin === 10) ||
    (spiteCf && margin === -10)
  )
    bias.malice += 0.5;

  const winningFaces = computeWinningFaces(roll.needed);
  const rawSuccessChance = winningFaces / 20;
  const successChance = Math.max(1 / 400, rawSuccessChance);
  const failureChance = Math.max(1 / 400, 1 - rawSuccessChance);

  const spiteScale = -Math.log2(failureChance);
  const maliceScale = -Math.log2(successChance);
  return {
    spite: bias.spite + spiteScale * score.spite,
    malice: bias.malice + maliceScale * score.malice,
  };
}

export function scoreRoll(roll) {
  const isOutcome = OUTCOME[roll.outcome];
  const isScore = scoreFace(roll, roll.face, isOutcome);
  if (!("was" in roll)) return isScore;
  const wasOutcome = OUTCOME[roll.was.outcome];
  const wasScore = scoreFace(roll, roll.was.face, wasOutcome);
  const spiteCf = !SPITE_CF_IGNORES.includes(roll.type);
  const maliceCf = !MALICE_CF_IGNORES.includes(roll.type);

  const effectiveIs =
    !spiteCf && isOutcome === OUTCOME.criticalFailure
      ? OUTCOME.failure
      : !maliceCf && isOutcome === OUTCOME.criticalSuccess
        ? OUTCOME.success
        : isOutcome;
  const effectiveWas =
    !spiteCf && wasOutcome === OUTCOME.criticalFailure
      ? OUTCOME.failure
      : !maliceCf && wasOutcome === OUTCOME.criticalSuccess
        ? OUTCOME.success
        : wasOutcome;

  const delta = effectiveIs - effectiveWas;

  if (effectiveIs <= OUTCOME.failure) {
    if (delta > 0) {
      return {
        spite: isScore.spite + wasScore.spite * 0.5,
        malice: 0,
      };
    }
    const wastedMalice = delta < 0 ? wasScore.malice * 0.5 : 0;
    return {
      spite: isScore.spite + wasScore.spite + wastedMalice + 1.0,
      malice: 0,
    };
  }

  if (delta > 0) {
    return {
      spite: isScore.spite,
      malice: isScore.malice + wasScore.spite * 0.5,
    };
  }
  if (delta < 0) {
    return {
      spite: isScore.spite + wasScore.malice * 0.5,
      malice: isScore.malice,
    };
  }
  return {
    spite: isScore.spite,
    malice: Math.max(isScore.malice, wasScore.malice),
  };
}

export function sortRolls(rolls, metric) {
  const sorted = rolls.sort((a, b) => (b[metric] ?? 0) - (a[metric] ?? 0));
  return sorted;
}

export function findDomainClusters(rolls, { minSize = 2 } = {}) {
  if (!Array.isArray(rolls) || rolls.length === 0) return [];

  const domainMasks = new Map();

  for (let rollIndex = 0; rollIndex < rolls.length; rollIndex++) {
    const bit = 1n << BigInt(rollIndex);
    const seenInRoll = rolls[rollIndex]?.domains ?? [];

    for (const domain of seenInRoll) {
      domainMasks.set(domain, (domainMasks.get(domain) ?? 0n) | bit);
    }
  }

  const clustersByMask = new Map();
  for (const [domain, mask] of domainMasks) {
    let group = clustersByMask.get(mask);
    if (!group) {
      group = [];
      clustersByMask.set(mask, group);
    }
    group.push(domain);
  }

  const results = [];
  for (const [mask, domains] of clustersByMask) {
    if (domains.length < minSize) continue;
    domains.sort((a, b) => a.split("-").length - b.split("-").length);

    const rollIndices = [];
    for (let i = 0; i < rolls.length; i++) {
      if ((mask & (1n << BigInt(i))) !== 0n) {
        rollIndices.push(i);
      }
    }

    results.push({
      key: domains[0],
      dups: domains.slice(1),
      count: rollIndices.length,
    });
  }

  results.sort((a, b) => b.count - a.count || b.dups.length - a.dups.length);

  return results;
}
