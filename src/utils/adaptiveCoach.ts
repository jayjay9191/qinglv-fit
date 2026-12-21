import type { FitState, PlanPatch } from '../types';

const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;

// Calendar labels only. Subtracting UTC days here avoids daylight-saving drift.
function earlier(day: string, offset: number) {
  return new Date(Date.parse(day + 'T00:00:00Z') - offset * 86400000).toISOString().slice(0, 10);
}

export function reviewPlan(state: FitState, date: string, floor: number) {
  const { settings, activePlan } = state;
  const dates = Array.from({ length: 14 }, (_, i) => earlier(date, i + 1));
  const weights = new Map(state.weights.filter(w => Number.isFinite(w.kg) && w.kg > 0).map(w => [w.date, w.kg]));
  const weeks = [dates.slice(0, 7), dates.slice(7)].map(keys => {
    const kg = keys.flatMap(key => weights.get(key) ?? []);
    const days = keys.flatMap(key => state.days[key] ?? []);
    const meals = days.filter(d => !d.cheatUsed).map(d => d.meals.filter(m =>
      !m.isCheat && !m.demo && Number.isFinite(m.kcal) && m.kcal > 0 && Number.isFinite(m.protein)));
    // Multiple items logged together do not establish two separate meals.
    const logged = meals.filter(list => new Set(list.map(m => m.time?.slice(0, 5))).size >= 2);
    const kcal = logged.map(list => list.reduce((n, m) => n + m.kcal, 0));
    const protein = logged.map(list => list.reduce((n, m) => n + m.protein, 0));
    const minutes = days.map(d => d.workouts.reduce((n, w) => n + w.minutes, 0)).filter(n => n > 0);
    return { kg, logged, kcal, protein, minutes, mealDays: meals.filter(m => m.length).length };
  });
  const [now, prior] = weeks;
  const delta = weeks.every(w => w.kg.length >= 3)
    ? Math.round((mean(now.kg) - mean(prior.kg)) * 100) / 100 : null;
  const adequate = weeks.every(w => w.logged.length >= 5);
  const fast = delta !== null && delta < -0.9;
  const held = !!activePlan.reviewedOn && activePlan.reviewedOn <= date && activePlan.reviewedOn > earlier(date, 7);
  const avg = now.kcal.length ? Math.round(mean(now.kcal)) : null;
  const protein = now.protein.length ? Math.round(mean(now.protein)) : null;
  const minutes = now.minutes.reduce((sum, n) => sum + n, 0);
  const weightText = delta === null ? '待补称重' : (delta > 0 ? '+' : '') + delta.toFixed(2) + ' kg';
  const notes: string[] = [];
  const changes: string[] = [];
  const patch: PlanPatch = {};
  const under = weeks.every(w => w.minutes.length < settings.weeklyWorkoutTarget);
  const typical = [...now.minutes, ...prior.minutes].sort((a, b) => a - b);
  const middle = Math.floor(typical.length / 2);
  const median = !typical.length ? 0 : typical.length % 2 ? typical[middle] : (typical[middle - 1] + typical[middle]) / 2;
  const cap = median ? Math.max(15, Math.ceil(median / 5) * 5) : 0;
  const adult = settings.age >= 18;
  if (delta === null) notes.push('两周各至少称重 3 天，再比较周均体重。');
  else if (fast) notes.push('周均体重下降较快，先核对记录，暂不加练。若持续或不适，请咨询医生。');
  else if (delta >= 0) notes.push('周均体重未下降，先核对份量和漏记，暂不减餐。');
  else notes.push('周均体重在下降，先沿用当前热量目标。');
  if (!adequate) notes.push('两周各至少 5 天记满两餐，再评估热量。');

  if (!held && adult) {
    const belowFloor = settings.kcalTarget < floor;
    if (belowFloor || (fast && adequate && avg !== null && avg >= settings.kcalTarget * 0.9)) {
      if (belowFloor) notes[0] = '当前预算低于应用计算的下限，建议先恢复至下限。';
      patch.kcalTarget = belowFloor ? floor : settings.kcalTarget + 100;
      changes.push('每日预算 ' + settings.kcalTarget + ' → ' + patch.kcalTarget + ' kcal');
    }
    if (now.logged.length >= 3 && protein !== null && protein < settings.proteinTarget) {
      // Reuse only a recorded meal that fits an existing slot and increases its protein.
      const choices = now.logged.flat().filter(m =>
        Array.isArray(m.parts) && m.parts.length
          ? m.parts.every(p => p?.grams > 0 && typeof p.name === 'string')
          : /\d+\s*(g|克)/i.test(m.name));
      for (const slot of activePlan.mealPlan) {
        const match = choices.find(m => Math.abs(m.kcal - slot.kcal) <= 50 && m.protein >= slot.protein + 5);
        if (!match) continue;
        const suggestion = match.parts?.length ? match.parts.map(p => p.name + p.grams + 'g').join(' + ') : match.name;
        patch.mealPlan = activePlan.mealPlan.map(m => m === slot
          ? { ...slot, suggestion, kcal: match.kcal, protein: match.protein } : m);
        changes.push(slot.slot + '换成吃过的 ' + suggestion + '，蛋白 ' + slot.protein + ' → ' + match.protein + 'g');
        break;
      }
      if (!patch.mealPlan) notes.push('记录中的蛋白低于目标，先核对漏记，再按原餐单安排。');
    }
    if (under && weeks.every(w => w.minutes.length) && typical.length >= 3) {
      const shortened = activePlan.weekSchedule.filter(d => d.minutes > cap && d.modes.length && !d.isRefeed);
      if (shortened.length) {
        patch.weekSchedule = activePlan.weekSchedule.map(d => {
          if (!shortened.includes(d)) return d;
          const focus = d.title.replace(/^轻量 · /, '').split(/[+＋]/)[0].replace(/\d+\s*(m|分钟)/g, '').trim();
          return { ...d, minutes: cap, title: '轻量 · ' + (focus || '自由活动') };
        });
        changes.push('两周训练均少于目标，' + shortened.map(d => d.day).join('、') + '缩至每次 ' + cap + ' 分钟');
      }
    }
  }
  if (held) notes.unshift('上次调整于 ' + activePlan.reviewedOn + '，满 7 天再评估。');
  if (!typical.length) notes.push('还没有训练记录，完成后再打卡。');
  else if (under && !patch.weekSchedule && !held) notes.push('训练记录少于目标，先按原计划完成可行的场次。');
  const rows = [
    { label: '饮食', value: now.mealDays + '/7 天', detail: avg === null ? '暂无多餐记录' : now.logged.length + ' 天日均约 ' + avg + ' kcal · 蛋白 ' + protein + 'g' },
    { label: '周均体重变化', value: weightText, detail: delta === null ? '前 7 天称重 ' + prior.kg.length + ' 天 · 近 7 天 ' + now.kg.length + ' 天'
      : mean(prior.kg).toFixed(2) + ' → ' + mean(now.kg).toFixed(2) + ' kg' },
    { label: '训练', value: now.minutes.length + '/' + settings.weeklyWorkoutTarget + ' 天', detail: minutes + ' 分钟 · 上周 ' + prior.minutes.length + ' 天' },
  ];
  // Keep food names and full logs out of the cloud prompt.
  const context = rows.map(r => r.label + ' ' + r.value + '（' + r.detail + '）').join('；') +
    '。统计截至昨日的两个连续七天窗口，均值仅用至少两餐的记录日。' + notes.join('');
  const planSummary = [
    patch.kcalTarget && '建议预算 ' + patch.kcalTarget + ' kcal',
    patch.mealPlan && '建议采用已记录的高蛋白近似热量备选餐',
    patch.weekSchedule && '建议将较长训练缩至 ' + cap + ' 分钟',
  ].filter(Boolean).join('，');
  return { rows, notes, changes, context: context + planSummary, held, patch: changes.length ? patch : undefined };
}

export type PlanReview = ReturnType<typeof reviewPlan>;
