import { AsyncLocalStorage } from "node:async_hooks";

// Weights are always stored in kg. Text the server writes for the app (leaderboard and challenge labels)
// is shown in the unit the signed-in user picked in Settings. requireVerified sets it for each request.

export type WeightUnit = "KG" | "LB";

export const LB_PER_KG = 2.2046226218;

const store = new AsyncLocalStorage<WeightUnit>();

export function runWithUnit<T>(unit: WeightUnit, fn: () => T): T {
  return store.run(unit, fn);
}

export function currentUnit(): WeightUnit {
  return store.getStore() ?? "KG";
}

// 1200 -> "1,200 kg" or "2,645.5 lb"
export function fmtWeight(kg: number, unit: WeightUnit = currentUnit()): string {
  if (unit === "LB") return `${(Math.round(kg * LB_PER_KG * 10) / 10).toLocaleString("en-US")} lb`;
  return `${(Math.round(kg * 100) / 100).toLocaleString("en-US")} kg`;
}
