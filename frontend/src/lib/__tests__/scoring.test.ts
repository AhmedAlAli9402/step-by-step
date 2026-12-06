import {
  clampScoreValue,
  dayShade,
  getBaseTarget,
  getScoreStatusMessage,
  isGoalMet,
  sliderRatioToValue,
  valueToSliderRatio
} from "../scoring";

describe("scoring", () => {
  it("clamps and rounds scores", () => {
    expect(clampScoreValue(7.6, 10)).toBe(8);
    expect(clampScoreValue(-2, 10)).toBe(0);
    expect(clampScoreValue(12, 10)).toBe(10);
    expect(clampScoreValue(5, 0)).toBe(0);
  });

  it("computes the 60% base target rounded up", () => {
    expect(getBaseTarget(10)).toBe(6);
    expect(getBaseTarget(5)).toBe(3);
    expect(getBaseTarget(1)).toBe(1);
    expect(getBaseTarget(0)).toBe(0);
  });

  it("knows when the goal is met", () => {
    expect(isGoalMet(6, 10)).toBe(true);
    expect(isGoalMet(5, 10)).toBe(false);
    expect(isGoalMet(0, 0)).toBe(false);
  });

  it("returns the same status messages as before", () => {
    expect(getScoreStatusMessage(2, 10)).toBe("Keep going—4 more points to hit today's goal.");
    expect(getScoreStatusMessage(5, 10)).toBe("Keep going—1 more point to hit today's goal.");
    expect(getScoreStatusMessage(6, 10)).toBe("You did what you had to do!");
    expect(getScoreStatusMessage(7, 10)).toBe("You did a little more than you should have—good job!");
    expect(getScoreStatusMessage(8, 10)).toBe("You're going way above the baseline—keep it rolling!");
    expect(getScoreStatusMessage(9, 10)).toBe("Incredible work—you almost maxed the bonus!");
    expect(getScoreStatusMessage(10, 10)).toBe("You absolutely nailed every bonus point!");
    expect(getScoreStatusMessage(1, 1)).toBe("You did what you had to do!");
    expect(getScoreStatusMessage(0, 0)).toBe("Set a max score to start tracking progress.");
  });

  it("maps values to slider position: base fills 80%, bonus the last 20%", () => {
    expect(valueToSliderRatio(0, 10, 6)).toBe(0);
    expect(valueToSliderRatio(3, 10, 6)).toBeCloseTo(0.4);
    expect(valueToSliderRatio(6, 10, 6)).toBeCloseTo(0.8);
    expect(valueToSliderRatio(8, 10, 6)).toBeCloseTo(0.9);
    expect(valueToSliderRatio(10, 10, 6)).toBeCloseTo(1);
    expect(valueToSliderRatio(1, 1, 1)).toBeCloseTo(1);
  });

  it("maps slider position back to values", () => {
    expect(sliderRatioToValue(0.8, 10, 6)).toBe(6);
    expect(sliderRatioToValue(0.9, 10, 6)).toBe(8);
    expect(sliderRatioToValue(1.4, 10, 6)).toBe(10);
    expect(sliderRatioToValue(-1, 10, 6)).toBe(0);
    expect(sliderRatioToValue(0.5, 0, 0)).toBe(0);
  });
});

describe("dayShade", () => {
  it("is green from 50% up and red below, stronger the further from 50%", () => {
    expect(dayShade(1)).toEqual({ tone: "up", intensity: 1 });
    expect(dayShade(0.75)).toEqual({ tone: "up", intensity: 0.5 });
    expect(dayShade(0.5)).toEqual({ tone: "up", intensity: 0 });
    expect(dayShade(0.25)).toEqual({ tone: "down", intensity: 0.5 });
    expect(dayShade(0)).toEqual({ tone: "down", intensity: 1 });
  });

  it("clamps out-of-range percentages", () => {
    expect(dayShade(1.3)).toEqual({ tone: "up", intensity: 1 });
    expect(dayShade(-0.2)).toEqual({ tone: "down", intensity: 1 });
  });
});
