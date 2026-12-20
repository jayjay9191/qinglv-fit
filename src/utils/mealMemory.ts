import type { MealEntry, MealPart } from '../types';

// Keep preparation qualifiers. Only explicitly equivalent rice names share a portion.
export function foodKey(name: string) {
  const key = name.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  return /^(熟白米饭|熟米饭|米饭|白米饭|米饭\(熟\)|白米饭\(熟\))$/.test(key) ? '熟米饭' : key;
}

export function mealMemory(meals: MealEntry[]) {
  const portions = new Map<string, number>();
  const recent: MealEntry[] = [];
  const seen = new Set<string>();
  for (const meal of meals) {
    if (meal.isCheat) continue;
    const parts = meal.parts;
    if (Array.isArray(parts) && parts.length && parts.every(validPart)) {
      const key = JSON.stringify(parts.map(part => foodKey(part.name)).sort());
      if (!seen.has(key) && recent.length < 4) recent.push(meal);
      seen.add(key);
      for (const part of parts) {
        const food = foodKey(part.name);
        if (part.corrected && !portions.has(food)) portions.set(food, part.grams);
      }
    }
  }
  return { portions, recent };
}

function validPart(part: MealPart) {
  return typeof part?.name === 'string' && Number.isInteger(part.grams) && part.grams > 0 && part.grams <= 9999 &&
    [part.kcalPer100g, part.proteinPer100g, part.carbPer100g, part.fatPer100g].every(n => Number.isFinite(n) && n >= 0);
}
