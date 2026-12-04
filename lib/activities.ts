export type Activity = "breathing" | "listening" | "grounding" | "relaxation";
export const durations = {
  breathing: 128,
  listening: 120,
  grounding: 0,
  relaxation: 120,
};
export function breathingPhase(elapsed: number, count = 4) {
  const second = Math.max(0, Math.floor(elapsed));
  return {
    phase: Math.floor(second / count) % 4,
    remaining: count - (second % count),
    cycle: Math.floor(second / (count * 4)) + 1,
  };
}
export function relaxationPhase(elapsed: number) {
  return {
    group: Math.min(3, Math.floor(elapsed / 30)),
    tense: elapsed < 90 && elapsed % 30 < 5,
  };
}
export function clock(seconds: number) {
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}
