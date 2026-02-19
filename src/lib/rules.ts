export type PlayerIndex = 0 | 1;
export type PlayerTotals = [number, number];

export interface HandAward {
  awardedToIndex: PlayerIndex;
  awardedPoints: number;
  undercut: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function normalizePlayerIndex(value: number): PlayerIndex {
  return value === 1 ? 1 : 0;
}

export function getOpponentIndex(playerIndex: PlayerIndex): PlayerIndex {
  return playerIndex === 0 ? 1 : 0;
}

export function sanitizeWholeNumber(value: number, fallback: number, min = 0, max = Number.MAX_SAFE_INTEGER): number {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return clamp(Math.floor(value), min, max);
}

export function normalizeTotals(value: unknown): PlayerTotals {
  if (!Array.isArray(value) || value.length < 2) {
    return [0, 0];
  }

  return [
    sanitizeWholeNumber(Number(value[0]), 0),
    sanitizeWholeNumber(Number(value[1]), 0),
  ];
}

export function calculateGinAward(ginnerIndex: PlayerIndex, ginBonus: number): HandAward {
  return {
    awardedToIndex: ginnerIndex,
    awardedPoints: sanitizeWholeNumber(ginBonus, 0),
    undercut: false,
  };
}

export function calculateKnockAward(
  knockerIndex: PlayerIndex,
  deadwood: PlayerTotals,
  knockLimit: number,
  undercutBonus: number,
): HandAward {
  const sanitizedKnockLimit = sanitizeWholeNumber(knockLimit, 10, 1);
  const sanitizedUndercutBonus = sanitizeWholeNumber(undercutBonus, 10);
  const sanitizedDeadwood: PlayerTotals = [
    sanitizeWholeNumber(deadwood[0], 0),
    sanitizeWholeNumber(deadwood[1], 0),
  ];
  const opponentIndex = getOpponentIndex(knockerIndex);
  const knockerDeadwood = sanitizedDeadwood[knockerIndex];
  const opponentDeadwood = sanitizedDeadwood[opponentIndex];

  if (knockerDeadwood > sanitizedKnockLimit) {
    throw new Error(`Knocker deadwood cannot exceed ${sanitizedKnockLimit}.`);
  }

  if (knockerDeadwood < opponentDeadwood) {
    return {
      awardedToIndex: knockerIndex,
      awardedPoints: opponentDeadwood - knockerDeadwood,
      undercut: false,
    };
  }

  return {
    awardedToIndex: opponentIndex,
    awardedPoints: (knockerDeadwood - opponentDeadwood) + sanitizedUndercutBonus,
    undercut: true,
  };
}

export function applyAward(previousTotals: PlayerTotals, award: HandAward): PlayerTotals {
  const nextTotals: PlayerTotals = [previousTotals[0], previousTotals[1]];
  nextTotals[award.awardedToIndex] += award.awardedPoints;
  return nextTotals;
}

export function getWinnerIndex(totals: PlayerTotals, targetScore: number): PlayerIndex | null {
  const sanitizedTarget = Math.max(1, sanitizeWholeNumber(targetScore, 100));

  if (totals[0] >= sanitizedTarget) {
    return 0;
  }

  if (totals[1] >= sanitizedTarget) {
    return 1;
  }

  return null;
}
