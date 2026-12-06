export const BASE_VISUAL_RATIO = 0.8;

export const clampScoreValue = (value: number, max: number) => {
  if (max <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(max, Math.round(value)));
};

export const getBaseTarget = (scoreMax: number) => {
  if (scoreMax <= 0) {
    return 0;
  }
  return Math.min(scoreMax, Math.max(0, Math.ceil(scoreMax * 0.6)));
};

export const isGoalMet = (score: number, scoreMax: number) => {
  const base = getBaseTarget(scoreMax);
  return base > 0 && score >= base;
};

export const getScoreStatusMessage = (score: number, scoreMax: number) => {
  if (scoreMax <= 0) {
    return "Set a max score to start tracking progress.";
  }
  const capped = clampScoreValue(score, scoreMax);
  const base = getBaseTarget(scoreMax);
  if (capped < base) {
    const remaining = base - capped;
    return `Keep going—${remaining} more point${remaining === 1 ? "" : "s"} to hit today's goal.`;
  }
  const bonusCapacity = Math.max(0, scoreMax - base);
  if (bonusCapacity === 0) {
    return "You did what you had to do!";
  }
  const extra = capped - base;
  if (extra <= 0) {
    return "You did what you had to do!";
  }
  const fraction = extra / bonusCapacity;
  if (fraction >= 1) return "You absolutely nailed every bonus point!";
  if (fraction >= 0.75) return "Incredible work—you almost maxed the bonus!";
  if (fraction >= 0.5) return "You're going way above the baseline—keep it rolling!";
  if (fraction >= 0.25) return "You did a little more than you should have—good job!";
  return "Bonus mode unlocked—keep pushing for extra credit!";
};

const sliderShape = (max: number, baseTarget: number) => {
  const safeMax = Math.max(0, max);
  const base = Math.min(Math.max(baseTarget, 0), safeMax);
  const hasBonus = safeMax > 0 && base < safeMax;
  const baseVisual = hasBonus ? BASE_VISUAL_RATIO : 1;
  return { safeMax, base, hasBonus, baseVisual, bonusVisual: 1 - baseVisual };
};

export const sliderRatioToValue = (ratio: number, max: number, baseTarget: number) => {
  const { safeMax, base, hasBonus, baseVisual, bonusVisual } = sliderShape(max, baseTarget);
  if (safeMax === 0) return 0;
  const r = Math.max(0, Math.min(1, ratio));
  if (!hasBonus || r <= baseVisual || bonusVisual === 0) {
    const baseRange = base === 0 ? safeMax : base;
    return clampScoreValue((r / baseVisual) * baseRange, safeMax);
  }
  const normalized = (r - baseVisual) / bonusVisual;
  return clampScoreValue(base + normalized * (safeMax - base), safeMax);
};

export const valueToSliderRatio = (value: number, max: number, baseTarget: number) => {
  const { safeMax, base, hasBonus, baseVisual, bonusVisual } = sliderShape(max, baseTarget);
  if (safeMax === 0) return 0;
  const v = clampScoreValue(value, safeMax);
  if (!hasBonus || v <= base || bonusVisual === 0) {
    const baseRange = base === 0 ? safeMax : base;
    return baseRange === 0 ? 0 : (v / baseRange) * baseVisual;
  }
  const bonusRange = safeMax - base;
  return baseVisual + (bonusRange === 0 ? 0 : (v - base) / bonusRange) * bonusVisual;
};

export type DayShade = { tone: "up" | "down"; intensity: number };

/**
 * Colour for a finished day: green from 50% up, red below. `intensity` (0–1) grows with the
 * distance from the 50% line, so 100% is the strongest green and 0% the strongest red.
 */
export const dayShade = (percent: number): DayShade => {
  const p = Math.max(0, Math.min(1, percent));
  return { tone: p >= 0.5 ? "up" : "down", intensity: Math.min(1, Math.abs(p - 0.5) * 2) };
};
