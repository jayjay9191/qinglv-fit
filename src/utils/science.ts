// Resting energy and activity estimates. Product assumptions are shown in ScienceModal.
export type Sex = 'male' | 'female';
export type IntensityLevel = 'light' | 'moderate' | 'vigorous';

export interface BodyMetrics {
  heightCm: number;
  weightKg: number;
  age: number;
  sex: Sex;
  pace?: 'maintain' | 'gentle' | 'steady';
  targetWeight?: number;
  activityFactor: number; // 1.2 sedentary, 1.375 light, 1.55 moderate, 1.725 active
}

export interface ScienceProfile {
  bmi: number;
  bmiStatus: string;
  bmr: number;
  tdee: number;
  safeKcalMin: number;
  recommendedKcal: number;
  proteinMin: number;
  proteinTarget: number;
  waterBaseline: number;
}

export function calcScienceProfile(m: BodyMetrics): ScienceProfile {
  const hM = Math.max(1.2, m.heightCm / 100);
  const rawBmi = m.weightKg / (hM * hM);
  const bmi = Math.round(rawBmi * 10) / 10;
  // China WS/T 428-2013 adult BMI standard
  const bmiStatus =
    rawBmi < 18.5 ? '偏轻' : rawBmi < 24 ? '标准' : rawBmi < 28 ? '超重' : '肥胖范围';

  const bmrRaw =
    10 * m.weightKg + 6.25 * m.heightCm - 5 * m.age + (m.sex === 'male' ? 5 : -161);
  const bmr = Math.round(bmrRaw);
  const tdee = Math.round(bmr * m.activityFactor);

  // Product limits for adult estimates, not clinical cut-offs.
  const safeKcalMin = Math.max(m.sex === 'male' ? 1600 : 1400, Math.ceil(bmr * 0.85 / 50) * 50);
  const maintain = m.pace === 'maintain' || rawBmi < 24 || m.weightKg <= (m.targetWeight ?? 0);
  const deficit = maintain ? 0 : Math.min(m.pace === 'steady' ? 500 : 300, tdee * 0.2);
  const recommendedKcal = Math.max(safeKcalMin, Math.ceil((tdee - deficit) / 50) * 50);
  const refWeight = Math.min(m.weightKg, 24 * hM * hM);
  const proteinMin = Math.round(refWeight * 0.8);
  const proteinTarget = Math.round(refWeight * 1.4 / 5) * 5;
  const waterBaseline = m.sex === 'male' ? 1700 : 1500;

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
  { label: string; short: string; mult: number; effortHint: string }
> = {
  light: { label: '轻松活动', short: '轻度', mult: 0.78, effortHint: '呼吸平稳' },
  moderate: { label: '中等强度', short: '中等', mult: 1.0, effortHint: '能说话难唱歌' },
  vigorous: { label: '较高强度', short: '高强', mult: 1.28, effortHint: '只能说几字' },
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
  return { effectiveMet, kcal: Math.max(0, kcal) };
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

export interface WeightTrendResult {
  points: TrendWeightPoint[];
  latestTrendKg: number;
  waterNoiseKg: number; // deviation from trend, cause unknown
  weeklyRateKg: number | null; // negative = losing weight
}

export function weightTrend(weights: Array<{date:string;kg:number}>): WeightTrendResult {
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

  return {points,latestTrendKg,waterNoiseKg,weeklyRateKg};
}

// Approximate energy balance over the interval between two weekly means.
// This is a bounded product estimate, not a metabolic measurement.
export function calibrateEnergy(theory:number,floor:number,averages:(number|null)[],intake:(number|null)[]){
  const days=intake.filter(k=>k!==null && k>=floor && Number.isFinite(k)) as number[];
  const base={estimated:theory,live:false,days:days.length};
  if(averages.length!==4 || averages.some(x=>x===null) || days.length<18)
    return {...base,reason:'需四周各称重至少 3 天，中间 21 天至少 18 天有三餐或已确认的多餐记录，且达到参考下限。'};
  const weeks=averages as number[];
  if(weeks.some((w,i)=>i>0 && Math.round(Math.abs(w-weeks[i-1])*100)>90))
    return {...base,reason:'周均体重波动较大，等趋势稳定再校准。'};
  const avg=days.reduce((a,b)=>a+b,0)/days.length;
  const raw=avg-(weeks[3]-weeks[0])*7700/21;
  if(!Number.isFinite(raw) || Math.abs(raw-theory)>600 || raw<floor)
    return {...base,reason:'记录与公式差异较大，先核对漏餐、份量和称重条件。'};
  const estimated=Math.max(floor,Math.round((theory+Math.max(-150,Math.min(150,(raw-theory)*0.3)))/10)*10);
  return {...base,live:true,estimated,reason:'近四周均重与中间 21 天饮食记录粗估，须确认后才用于预算建议。'};
}

export function goalBounds(s:ScienceProfile){
  return {
    kcalTarget:[Math.max(s.safeKcalMin,s.recommendedKcal),Math.max(s.recommendedKcal,s.tdee+500)],
    proteinTarget:[Math.max(30,s.proteinMin),Math.round(s.proteinTarget*1.45)],
    waterTarget:[1200,3500],
    stepsTarget:[500,50000],
    weeklyWorkoutTarget:[1,7],
  };
}
