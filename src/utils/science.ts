// Evidence-based physiological & exercise science formulas:
// - BMR: Mifflin-St Jeor (1990), most validated clinical equation
// - Exercise Burn: ACSM Compendium of Physical Activities (MET × weight_kg × hours × 1.05)
// - Protein: ISSN Position Stand for fat loss & lean mass retention (1.4–1.8 g/kg)
// - Hydration: 33 ml/kg baseline + sweat compensation

export type Sex = 'male' | 'female';
export type IntensityLevel = 'light' | 'moderate' | 'vigorous';

export interface BodyMetrics {
  heightCm: number;
  weightKg: number;
  age: number;
  sex: Sex;
  activityFactor: number; // 1.2 sedentary, 1.375 light, 1.55 moderate, 1.725 active
}

export interface ScienceProfile {
  bmi: number;
  bmiStatus: string;
  bmr: number;
  tdee: number;
  safeKcalMin: number;
  recommendedKcal: number; // ~550–750 deficit, clamped above safe floor
  proteinMin: number;
  proteinTarget: number;
  waterBaseline: number;
}

export function calcScienceProfile(m: BodyMetrics): ScienceProfile {
  const hM = Math.max(1.2, m.heightCm / 100);
  const bmi = Math.round((m.weightKg / (hM * hM)) * 10) / 10;
  // China WS/T 428-2013 adult BMI standard
  const bmiStatus =
    bmi < 18.5 ? '偏轻' : bmi < 24 ? '标准' : bmi < 28 ? '超重' : '肥胖（减脂期）';

  const bmrRaw =
    10 * m.weightKg + 6.25 * m.heightCm - 5 * m.age + (m.sex === 'male' ? 5 : -161);
  const bmr = Math.round(bmrRaw);
  const tdee = Math.round(bmr * m.activityFactor);

  // Clinical floor: avoid severe metabolic adaptation (< 80% BMR or < 1400 for adult male)
  const safeKcalMin = Math.max(m.sex === 'male' ? 1450 : 1200, Math.round(bmr * 0.8));
  // Sustainable 600–750 kcal deficit (0.55–0.75 kg/week fat loss)
  const recommendedKcal = Math.max(safeKcalMin, Math.round((tdee - 650) / 50) * 50);

  // ISSN fat-loss lean mass retention: 1.4–1.6 g/kg based on target/lean-adjusted weight
  const refWeight = Math.min(m.weightKg, Math.round(24 * hM * hM)); // avoid over-inflating at high BMI
  const proteinMin = Math.round(refWeight * 1.4);
  const proteinTarget = Math.round((refWeight * 1.6) / 5) * 5;

  // Baseline hydration: ~32 ml/kg clamped to sensible 2000–3200 ml range
  const waterBaseline = Math.min(3200, Math.max(2000, Math.round((m.weightKg * 30) / 100) * 100));

  return {
    bmi,
    bmiStatus,
    bmr,
    tdee,
    safeKcalMin,
    recommendedKcal,
    proteinMin,
    proteinTarget,
    waterBaseline,
  };
}

export const INTENSITY_META: Record<
  IntensityLevel,
  { label: string; short: string; mult: number; hrZone: string }
> = {
  light: { label: '轻度恢复', short: '轻度', mult: 0.78, hrZone: 'Zone 1–2' },
  moderate: { label: '中等燃脂', short: '中等', mult: 1.0, hrZone: 'Zone 2–3' },
  vigorous: { label: '高强冲刺', short: '高强', mult: 1.28, hrZone: 'Zone 4' },
};

/**
 * ACSM standard caloric expenditure formula:
 * kcal = MET × weight(kg) × (minutes / 60) × 1.05
 */
export function calcWorkoutKcal(baseMet: number, intensity: IntensityLevel, weightKg: number, minutes: number): {
  effectiveMet: number;
  kcal: number;
} {
  const effectiveMet = Math.round(baseMet * INTENSITY_META[intensity].mult * 10) / 10;
  const kcal = Math.round(effectiveMet * weightKg * (minutes / 60) * 1.05);
  return { effectiveMet, kcal: Math.max(15, kcal) };
}

/**
 * Walking caloric burn based on weight (~0.04 kcal per step at 70kg, scaled by weight)
 */
export function calcStepsKcal(steps: number, weightKg: number): number {
  return Math.round(steps * 0.00052 * weightKg);
}

export interface TrendWeightPoint {
  date: string;
  scaleKg: number;
  trendKg: number;
}

export interface AdaptiveTdeeResult {
  points: TrendWeightPoint[];
  latestTrendKg: number;
  waterNoiseKg: number; // scale - trend (positive = water retention)
  weeklyRateKg: number | null; // negative = losing weight
  estimatedTdee: number;
  confidence: 'calibrating' | 'live';
  suggestedKcalDelta: number; // e.g. -100, 0, +100
  note: string;
}

/**
 * MacroFactor-inspired EWMA Trend Weight + Adaptive TDEE estimation:
 * - Exponential Moving Average (alpha = 0.25) filters out daily sodium/water fluctuations.
 * - Uses 7700 kcal per kg body-mass energy equivalence over the observed span to back-calculate
 *   real-world TDEE when enough intake + weight logs exist.
 */
export function calcAdaptiveExpenditure(
  weights: Array<{ date: string; kg: number }>,
  days: Record<string, { meals: Array<{ kcal: number; isCheat?: boolean }> }>,
  theoreticalTdee: number,
  currentTargetKcal: number,
  safeKcalMin: number
): AdaptiveTdeeResult {
  const sorted = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const alpha = 0.28;
  const points: TrendWeightPoint[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const cur = sorted[i];
    const prevTrend = i === 0 ? cur.kg : points[i - 1].trendKg;
    const trendKg =
      i === 0 ? cur.kg : Math.round((prevTrend + alpha * (cur.kg - prevTrend)) * 100) / 100;
    points.push({ date: cur.date, scaleKg: cur.kg, trendKg });
  }

  const latest = points[points.length - 1];
  const latestTrendKg = latest ? latest.trendKg : 0;
  const waterNoiseKg = latest ? Math.round((latest.scaleKg - latest.trendKg) * 100) / 100 : 0;

  if (points.length < 2) {
    return {
      points,
      latestTrendKg,
      waterNoiseKg,
      weeklyRateKg: null,
      estimatedTdee: theoreticalTdee,
      confidence: 'calibrating',
      suggestedKcalDelta: 0,
      note: '再记 1–2 次体重即可开启实测 TDEE 自适应校准。',
    };
  }

  const recent = points.slice(-7);
  const first = recent[0];
  const last = recent[recent.length - 1];
  const spanDays = Math.max(
    1,
    Math.round(
      (new Date(last.date + 'T00:00:00').getTime() -
        new Date(first.date + 'T00:00:00').getTime()) /
        86400000
    )
  );
  const deltaKg = last.trendKg - first.trendKg;
  const weeklyRateKg = Math.round(((deltaKg / spanDays) * 7) * 100) / 100;

  // Gather logged daily kcal in that span
  const loggedKcals = Object.entries(days)
    .filter(([d]) => d >= first.date && d <= last.date)
    .map(([, rec]) => rec.meals.reduce((s, m) => s + (m.isCheat ? 0 : m.kcal), 0))
    .filter((k) => k > 400);

  if (spanDays >= 5 && loggedKcals.length >= 3) {
    const avgIn = loggedKcals.reduce((a, b) => a + b, 0) / loggedKcals.length;
    // Real expenditure = avg intake - (deltaKg * 7700 / spanDays)
    const rawTdee = avgIn - (deltaKg * 7700) / spanDays;
    // Blend 60% observed + 40% theoretical for stability
    const blended = Math.round((rawTdee * 0.6 + theoreticalTdee * 0.4) / 10) * 10;
    const clampedTdee = Math.max(safeKcalMin + 250, Math.min(theoreticalTdee + 650, blended));

    let suggestedKcalDelta = 0;
    let note = `实测消耗约 ${clampedTdee} kcal，与理论接近，当前预算精准。`;
    if (weeklyRateKg < -1.15) {
      suggestedKcalDelta = 100;
      note = `趋势掉速 ${Math.abs(weeklyRateKg)}kg/周 偏快，建议 +100 kcal 蛋白防掉肌。`;
    } else if (weeklyRateKg > -0.35 && currentTargetKcal - 100 >= safeKcalMin) {
      suggestedKcalDelta = -100;
      note = `趋势掉速偏缓（${weeklyRateKg}kg/周），建议微调 -100 kcal 或增加步数。`;
    }
    return {
      points,
      latestTrendKg,
      waterNoiseKg,
      weeklyRateKg,
      estimatedTdee: clampedTdee,
      confidence: 'live',
      suggestedKcalDelta,
      note,
    };
  }

  return {
    points,
    latestTrendKg,
    waterNoiseKg,
    weeklyRateKg,
    estimatedTdee: theoreticalTdee,
    confidence: 'calibrating',
    suggestedKcalDelta: 0,
    note: `趋势周变化 ${weeklyRateKg > 0 ? '+' : ''}${weeklyRateKg}kg/周 · 累计 3 天以上饮食记录将解锁实测 TDEE 校准。`,
  };
}
