import { useState } from 'react';
import type { MealEntry } from '../types';
import { portionBase, scaleMeal } from '../utils/diary';

export function MealEditForm({ meal, save }: {
  meal: MealEntry; save: (changes: Partial<MealEntry>) => void;
}) {
  const base = portionBase(meal.name);
  const [label, setLabel] = useState(base?.label ?? meal.name);
  const [grams, setGrams] = useState(String(base?.grams ?? ''));
  const [kcal, setKcal] = useState(String(meal.kcal));
  const [protein, setProtein] = useState(String(meal.protein));
  const scaled = scaleMeal(meal, Number(grams));
  const resize = (value: string) => {
    setGrams(value);
    const next = scaleMeal(meal, Number(value));
    if (next) {
      setKcal(String(next.kcal));
      setProtein(String(next.protein));
    }
  };
  const delta = Number(kcal) - meal.kcal;
  const error = !label.trim() ? '请填写餐食名称' :
    base && !scaled ? '请输入 1–9999 的整数克数' :
    !Number.isInteger(Number(kcal)) || +kcal < 1 || +kcal > 9999 ? '请检查总热量' :
    !protein || !Number.isFinite(+protein) || +protein < 0 || +protein > (base ? +grams : 9999) ?
      '请检查蛋白质克数' : '';
  return <form className="grid grid-cols-2 gap-3 text-xs text-slate-600" onSubmit={e => {
    e.preventDefault();
    if (error) return;
    const name = base && scaled
      ? label.trim() === base.label ? scaled.name : label.trim() + ' ' + Number(grams) + 'g'
      : label.trim();
    const manual = +kcal !== (scaled?.kcal ?? meal.kcal) ||
      +protein !== (scaled?.protein ?? meal.protein) || label.trim() !== (base?.label ?? meal.name);
    save({ ...scaled, name, kcal: +kcal, protein: +protein, ...(manual ? { carb: undefined, fat: undefined } : {}) });
  }}>
    <label className={base ? 'min-w-0' : 'col-span-2'}>{base ? '餐食' : '餐食与份量'}
      <input required value={label} onChange={e=>setLabel(e.target.value)} className="fit-field" />
    </label>
    {base && <>
      <label>实际份量 g<input required type="number" min="1" max="9999" inputMode="numeric"
        value={grams} onChange={e=>resize(e.target.value)} className="fit-field mono" /></label>
      <div className="col-span-2 flex gap-1 rounded-2xl bg-slate-100 p-1">
        {[0.5,0.75,1,1.5].map((ratio,i)=>{
          const amount = Math.round(base.grams * ratio);
          return <button type="button" key={ratio} aria-pressed={amount===Number(grams)}
            disabled={amount<1 || amount>9999} onClick={()=>resize(String(amount))}
            className="tactile min-h-10 flex-1 rounded-xl font-semibold aria-pressed:bg-white aria-pressed:text-emerald-800 aria-pressed:shadow-sm disabled:opacity-40">
            {['半份','¾ 份','原份量','1.5 份'][i]}
          </button>;
        })}
      </div>
    </>}
    <label>热量 kcal<input required type="number" inputMode="numeric" value={kcal}
      onChange={e=>setKcal(e.target.value)} className="fit-field mono" /></label>
    <label>蛋白质 g<input required type="number" inputMode="decimal" step="0.1" value={protein}
      onChange={e=>setProtein(e.target.value)} className="fit-field mono" /></label>
    <div role="status" className={'col-span-2 '+(error?'text-rose-700':'text-slate-500')}>
      <span key={delta} className="fit-arrive inline-block">{error || (meal.demo ? '示例不计入当天饮食' :
        delta ? '当天摄入变化约 ' + (delta>0?'+':'−') + Math.abs(delta) + ' kcal' :
        base ? '调整份量会按原记录换算热量和蛋白质' : '填写这份餐食的总量')}</span>
    </div>
    <button disabled={!!error} className="tactile col-span-2 h-12 rounded-2xl bg-[#047857] text-sm font-semibold text-white disabled:opacity-40">保存修改</button>
  </form>;
}
