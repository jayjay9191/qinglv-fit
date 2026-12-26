import { cues, validDraft, validReserve } from './strength.ts';
import type { ActivePlan, AppSettings, FitState } from '../types';

const localOnly = ['aiApiKey', 'visionApiKey', 'aiBaseUrl', 'visionBaseUrl', 'aiModel', 'visionModel'] as const;

export function backupJson(state: FitState) {
  const settings = { ...state.settings };
  for (const key of localOnly) delete settings[key];
  return JSON.stringify({ ...state, settings });
}

function validPlan(plan: ActivePlan) {
  return typeof plan?.title === 'string' &&
    (plan.reviewedOn===undefined || dateKey(plan.reviewedOn)) &&
    (plan.maintenanceSince===undefined || dateKey(plan.maintenanceSince)) &&
    (plan.startedOn===undefined || dateKey(plan.startedOn)) &&
    (plan.history===undefined || (Array.isArray(plan.history) && plan.history.every(h=>dateKey(h.date) &&
      typeof h.reason==='string' && Number.isFinite(h.kcal)))) && Array.isArray(plan.mealPlan) &&
    plan.mealPlan.every(m => typeof m?.suggestion === 'string' && Number.isFinite(m.kcal)) &&
    Array.isArray(plan.weekSchedule) && plan.weekSchedule.every(d =>
      typeof d?.title === 'string' && Number.isFinite(d.minutes) && Array.isArray(d.modes) &&
      d.modes.every(mode => ['gym','home','outdoor'].includes(mode)));
}

// Some older exports omit entry IDs. Synthesize stable IDs per diary day,
// but never silently merge two entries with the same explicit ID.
function restoreIds(entries:{id:string}[],prefix:string) {
  const ids=new Set<string>();
  for (const [index,entry] of entries.entries()) {
    if (entry.id == null || entry.id==='') entry.id=prefix+'-'+index;
    if (typeof entry.id!=='string' || !entry.id.trim() || ids.has(entry.id)) {
      throw new Error('记录编号重复或无效');
    }
    ids.add(entry.id);
  }
}

const validTime=(time:string)=>typeof time==='string' && /^([01]?\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(time);
const dateKey = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0,10)===date;
export function decodeBackup(raw: string, current: AppSettings, defaults: FitState): FitState {
  const data: FitState = JSON.parse(raw);
  if (![2, 3].includes(data?.version) || !data.settings || !data.days || Array.isArray(data.days) ||
      typeof data.days !== 'object' || !Array.isArray(data.weights) ||
      new Set(data.weights.map(w=>w.date)).size!==data.weights.length ||
      !data.weights.every(w => dateKey(w.date) && Number.isFinite(w.kg) && w.kg > 0) ||
      !Array.isArray(data.presets) || !data.presets.every(p => typeof p.name === 'string' && Number.isFinite(p.kcal)) ||
      (data.activePlan && (!validPlan(data.activePlan) ||
        (data.activePlan.previousReview && !validPlan(data.activePlan.previousReview.plan)))) ||
      !Object.entries(data.days).every(([key, d]) =>
        (d.hungerHour===undefined || (Number.isInteger(d.hungerHour)&&d.hungerHour>=0&&d.hungerHour<24)) &&
        (d.waist===undefined || (Number.isFinite(d.waist)&&d.waist>=30&&d.waist<=250)) &&
        (d.sore===undefined || ['上肢','下肢','腰腹','全身'].includes(d.sore)) &&
        (d.restToday===undefined || typeof d.restToday==='boolean') &&
        (d.poorSleep===undefined || typeof d.poorSleep==='boolean') &&
        (d.brief===undefined || (d.brief && ['正常吃了','外食聚餐','吃了夜宵','记不清了'].includes(d.brief.label) &&
          (d.brief.kcal===undefined || Number.isInteger(d.brief.kcal) && d.brief.kcal>0 && d.brief.kcal<=9999))) &&
        (d.dietLog===undefined || ['漏记','完整'].includes(d.dietLog)) &&
        (d.journal===undefined || typeof d.journal==='string') && dateKey(key) && d.date === key && Number.isFinite(d.steps) && d.steps>=0 &&
        Array.isArray(d.waterLogs) && d.waterLogs.every(w => Number.isFinite(w.effectiveMl) && w.effectiveMl>=0 &&
          (w.ml===undefined || (Number.isFinite(w.ml) && w.ml>0)) &&
          (w.time===undefined || validTime(w.time)) &&
          (w.drinkType===undefined || ['water','tea','coffee'].includes(w.drinkType))) &&
        Array.isArray(d.meals) && d.meals.every(m =>
          (m.fullness===undefined || ['还饿','刚好','有点撑'].includes(m.fullness)) && typeof m.name === 'string' && validTime(m.time) && Number.isFinite(m.kcal) && m.kcal>=0 &&
          Number.isFinite(m.protein) && m.protein>=0 && (m.parts === undefined || (Array.isArray(m.parts) &&
            m.parts.every(p => (p.uncertain===undefined || typeof p.uncertain==='boolean') && typeof p.name === 'string' && p.grams > 0 &&
              [p.grams, p.kcalPer100g, p.proteinPer100g, p.carbPer100g, p.fatPer100g].every(n=>Number.isFinite(n) && n>=0))))) &&
        (d.strengthDraft===undefined || validDraft(d.strengthDraft)) &&
        Array.isArray(d.workouts) && d.workouts.every(w =>
          (w.effort===undefined || ['轻松','适中','吃力'].includes(w.effort)) &&
          Array.isArray(w.tags) && w.tags.every(t => typeof t === 'string') && Number.isFinite(w.minutes) && w.minutes>=0 &&
          Number.isFinite(w.kcal) && w.kcal>=0 && Array.isArray(w.modes) && w.modes.length > 0 &&
          w.modes.every(mode => ['gym','home','outdoor'].includes(mode)) &&
          (!w.lifts || (Array.isArray(w.lifts) && w.lifts.every(l => validReserve(l) && typeof l.name === 'string' &&
            [l.kg, l.reps, l.sets].every(Number.isFinite))))))) throw new Error('无效的轻律备份');

  // A backup must never change where this device sends its key.
  const settings = { ...defaults.settings, ...data.settings };
  if ((settings.excludedMoves!==undefined && (!Array.isArray(settings.excludedMoves)||!settings.excludedMoves.every(n=>typeof n==='string'&&Object.hasOwn(cues,n)))) ||
      (settings.dumbbell!==undefined && typeof settings.dumbbell!=='boolean') ||
      (settings.ignoreHistory!==undefined && typeof settings.ignoreHistory!=='boolean') ||
      (settings.wakeHour!==undefined && ![6,7,8,9,10].includes(settings.wakeHour)) ||
      (settings.sessionLimit!==undefined && ![10,20,35].includes(settings.sessionLimit)) ||
      (settings.mealSource!==undefined && !['family','canteen','delivery'].includes(settings.mealSource)))
    throw new Error('生活偏好无效');
  for (const key of localOnly) settings[key] = current[key];
  for (const key of Object.keys(defaults.settings) as (keyof AppSettings)[]) {
    if (typeof defaults.settings[key] === 'number' && !Number.isFinite(settings[key])) throw new Error('目标格式有误');
  }
  if (typeof (settings.avoidFoods ?? '') !== 'string' || typeof (settings.workoutTime ?? '') !== 'string') throw new Error('偏好格式有误');
  if (!Number.isFinite(data.settings.kcalTarget)) throw new Error('缺少目标');
  return { version: 3, settings, days: data.days, weights: data.weights.sort((a,b) => a.date.localeCompare(b.date)),
    presets: data.presets, activePlan: data.activePlan ?? defaults.activePlan };
}


export function prepareRestore(raw:string, settings:AppSettings, defaults:FitState, today:string) {
  const data=decodeBackup(raw, settings, defaults);
  if (data.weights.some(w=>w.date>today) || Object.keys(data.days).some(date=>date>today)) {
    throw new Error('备份含未来日期，请核对设备日期或备份文件');
  }
  for (const day of Object.values(data.days)) {
    restoreIds(day.meals,day.date+'-meal');
    restoreIds(day.waterLogs,day.date+'-water');
    restoreIds(day.workouts,day.date+'-workout');
    for (const meal of day.meals) {
      if (meal.time.indexOf(':')===1) meal.time='0'+meal.time;
    }
  }
  return data;
}

export function backupPreview(raw:string, settings:AppSettings, defaults:FitState, today:string) {
  if (!raw.trim()) return null;
  try {
    const state = prepareRestore(raw, settings, defaults, today);
    const dates = [...new Set([...Object.keys(state.days),...state.weights.map(w=>w.date)])].sort();
    const range = dates.length>1 ? dates[0]+' 至 '+dates.at(-1) : dates[0] ?? '没有日记或体重记录';
    const totals = Object.values(state.days).reduce((total,d)=>{
      total.meals += d.meals.filter(m=>!m.demo && !m.isCheat).length;
      total.sessions += d.workouts.length;
      return total;
    },{meals:0,sessions:0});
    return {valid:true, range, text:'饮食 '+totals.meals+' 条 · 训练 '+totals.sessions+' 次 · 体重 '+state.weights.length+' 次'};
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (reason==='记录编号重复或无效' || reason==='备份含未来日期，请核对设备日期或备份文件')
      return {valid:false,text:reason};
    return {valid:false,text:'备份不完整或格式有误，原记录未改动'};
  }
}
