// Формулы Crash. Множитель растёт по времени, точка краха выводится из честного числа f ∈ [0, 1).
export const GROWTH_PER_SECOND = 0.07;
export const HOUSE_EDGE = 0.97;
export const MAX_CRASH = 1000;
export const multiplierAt = (elapsedMs: number) => Math.floor(Math.exp(GROWTH_PER_SECOND * Math.max(0, elapsedMs) / 1000) * 100) / 100;
export const crashPointOf = (f: number) => Math.min(MAX_CRASH, Math.max(1, Math.floor((HOUSE_EDGE / (1 - f)) * 100) / 100));
