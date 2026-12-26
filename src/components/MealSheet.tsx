import { getTimeStr } from '../store/useFitStore';
import { customNutrition } from '../utils/diary';
import { BriefEntry,MenuPicker } from './MealShortcuts';
import type {BriefMeal,FitState} from '../types';
import { BottomSheet } from './BottomSheet';
import {repeatMeal, type mealMemory} from '../utils/mealMemory';
import { useMemo, useState } from 'react';
import { AlertTriangle, Camera, Check, Copy, Plus, Search, ShieldCheck, X } from 'lucide-react';
import foodsRaw from '../data/foods-cn.json';
import { CURATED_STAPLES, PITFALL_TIPS } from '../data/presets';
import type { AppSettings, CompactFood, MealEntry, PresetCategory, QuickMealPreset } from '../types';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';
import { PhotoMealPanel } from './PhotoMealPanel';
import { TactileRuler } from './TactileRuler';

const FOODS = foodsRaw as CompactFood[];
const OBSCURE_PATTERN = /（标[一二三四五六]|代表值|均值|标准粉|特一粉|特二粉/;

interface MealSheetProps {
  date: string;
  isToday: boolean;
  brief?:BriefMeal;
  needProtein:boolean;
  saveBrief:(value?:BriefMeal)=>void;
  memory: ReturnType<typeof mealMemory>;
  open: boolean;
  presets: QuickMealPreset[];
  days: FitState['days'];
  recentMeals: MealEntry[];
  settings: AppSettings;
  soundEnabled: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onLogMeal: (meal: Omit<MealEntry, 'id'>) => void;
  onAddPreset: (preset: Omit<QuickMealPreset, 'id'>) => void;
}

type SheetTab = 'photo' | 'quick' | 'search' | 'tips';

const CAT_LABELS: Array<{ key: PresetCategory | 'all'; label: string }> = [
  { key: 'all', label: '常吃' },
  { key: 'canteen', label: '食堂' },
  { key: 'store', label: '便利店' },
  { key: 'breakfast', label: '早餐' },
];

export function MealSheet({days,date,isToday,brief,saveBrief,needProtein,
  open,
  presets,
  recentMeals,
  memory,
  settings,
  soundEnabled,
  onClose,
  onUpdateSettings,
  onLogMeal,
  onAddPreset,
}: MealSheetProps) {
  const [tab, setTab] = useState<SheetTab>('photo');
  const [cat, setCat] = useState<PresetCategory | 'all'>('all');
  const [query, setQuery] = useState('');
  const [pickedFood, setPickedFood] = useState<CompactFood | null>(null);
  const [pickedPreset, setPickedPreset] = useState<QuickMealPreset | null>(null);
  const presetPortion=useState(150);
  const searchPortion=useState(100);
  const [grams,setGrams]=tab==='search'?searchPortion:presetPortion;

  const [time,setTime] = useState(()=>getTimeStr());
  const [showCustom, setShowCustom] = useState(false);
  const [cName, setCName] = useState('');
  const [cGrams, setCGrams] = useState('250');
  const [cKcal, setCKcal] = useState('');
  const [cProtein, setCProtein] = useState('');
  const [saveAsPreset, setSaveAsPreset] = useState(true);

  const filteredPresets = useMemo(
    () => (cat === 'all' ? presets.slice(0, 10) : presets.filter((p) => p.category === cat)),
    [presets, cat]
  );

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return CURATED_STAPLES;

    // Prefer familiar foods and direct names over ingredient mentions and aliases.
    const seen = new Set<string>();
    const hits: {food:CompactFood; rank:number}[] = [];
    for (const food of [...CURATED_STAPLES,...FOODS]) {
      const name=food[0].toLowerCase();
      const base=name.split(/[（［(]/)[0];
      if (seen.has(name)) continue;
      const rank=name===q ? 0 : CURATED_STAPLES.includes(food) && name.includes(q) ? 0.5 :
        base===q ? 1 :
        base.startsWith(q) ? 2 : base.includes(q) ? 3 : name.includes(q) ? 4 :
        food[5]?.toLowerCase().includes(q) ? 5 : -1;
      if (rank<0) continue;
      seen.add(name);
      const common = /（代表值|（煮）|（蒸）/.test(name);
      hits.push({food,rank:rank+(common ? -0.2 : OBSCURE_PATTERN.test(name)?0.5:0)});
    }
    const first: CompactFood[] = [], variants: CompactFood[] = [];
    const counts=new Map<string,number>();
    for (const {food} of hits.sort((a,b)=>a.rank-b.rank)) {
      const base=food[0].split(/[（［(]/)[0];
      const count=counts.get(base) ?? 0;
      (count<2 ? first : variants).push(food);
      counts.set(base,count+1);
    }
    return [...first,...variants].slice(0,14);
  }, [query]);

  const repeat=useMemo(()=>open ? repeatMeal(days,date,time,settings.ignoreHistory || !!settings.avoidFoods?.trim()) : undefined,
    [open,days,date,time,settings.ignoreHistory,settings.avoidFoods]);
  if (!open) return null;

  const quickLog = (name: string, kcal: number, protein: number, carb?: number, fat?: number, parts?: MealEntry['parts'], demo?: boolean) => {
    onLogMeal({ name, kcal, protein, carb, fat, parts, demo, time });
    playSuccess(soundEnabled);
    triggerHaptic(10);
    onClose();
  };

  const nutrition = customNutrition(cGrams,cKcal,cProtein);
  const submitCustom = () => {
    if (typeof nutrition === 'string') return;
    const {grams:g,kcal,protein} = nutrition;
    const name = cName.trim() || '自定义餐食';
    if (saveAsPreset) {
      onAddPreset({
        name,
        grams: g,
        portionNote: `自定义基准 · ${g}g`,
        kcal,
        protein,
        category: 'custom',
        emoji: '🍽️',
      });
    }
    setCName('');
    setCGrams('250');
    setCKcal('');
    setCProtein('');
    setShowCustom(false);
    quickLog(`${name} ${g}g`, kcal, protein);
  };

  const confirmPresetLog = () => {
    if (!pickedPreset) return;
    const baseG = Math.max(1, pickedPreset.grams || 100);
    const ratio = grams / baseG;
    const kcal = Math.round(pickedPreset.kcal * ratio);
    const protein = Math.round(pickedPreset.protein * ratio * 10) / 10;
    const label = `${pickedPreset.name} ${grams}g`;
    setPickedPreset(null);
    quickLog(label, kcal, protein);
  };

  const confirmFoodLog = () => {
    if (!pickedFood) return;
    const factor = grams / 100;
    const kcal = Math.round(pickedFood[1] * factor);
    const protein = Math.round(pickedFood[2] * factor * 10) / 10;
    const carb = Math.round(pickedFood[3] * factor * 10) / 10;
    const fat = Math.round(pickedFood[4] * factor * 10) / 10;
    const label = `${pickedFood[0].replace(/（.*?）/g, '')} ${grams}g`;
    setPickedFood(null);
    quickLog(label, kcal, protein, carb, fat, [{
      name: pickedFood[0], grams, kcalPer100g: pickedFood[1], proteinPer100g: pickedFood[2],
      carbPer100g: pickedFood[3], fatPer100g: pickedFood[4], corrected: true,
    }]);
  };

  return (
    <BottomSheet label="记餐" onClose={onClose}>
        <div className="flex items-center justify-between px-4 pb-3 pt-1">
          <div className="fit-segments">
            <span aria-hidden style={{transform: 'translateX('+ ['photo', 'quick', 'search', 'tips'].indexOf(tab)*100 +'%)'}}/>
            {(
              [
                ['photo', '拍照'],
                ['quick', '常吃'],
                ['search', '搜索'],
                ['tips', '选餐'],
              ] as Array<[SheetTab, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  playTick(soundEnabled);
                  if (k===tab) return;
                  setTab(k);
                }}
                aria-pressed={tab===k}
                className="relative flex h-9 items-center justify-center gap-1 text-xs font-semibold text-slate-500 aria-pressed:text-emerald-800"
              >
                {k === 'photo' && <Camera className="h-3 w-3 text-[#10B981]" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="hw-btn flex size-10 shrink-0 items-center justify-center rounded-full text-[#6B7280]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-2 flex shrink-0 items-center justify-between px-5 text-xs text-slate-600">
          {isToday ? <span>今天 · 用餐时间</span> : <>
            <span className="shrink-0">补记 {date.slice(5).replace('-','/')}</span>
            <div role="group" aria-label="快捷选择用餐时间" className="flex">
              {['08:00','12:00','18:30'].map((value,i)=>
                <button key={value} type="button" aria-pressed={time===value}
                  aria-label={['早餐','午餐','晚餐'][i]+' '+value}
                  className="fit-choice min-h-10 w-9 rounded-xl font-semibold aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800"
                  onClick={()=>setTime(value)}>{'早午晚'[i]}</button>)}
            </div>
          </>}
          <input aria-label="用餐时间" type="time" value={time}
            onChange={e=>{if(e.target.value)setTime(e.target.value)}}
            className="min-h-10 min-w-0 rounded-xl bg-slate-100 px-2 font-medium text-slate-900" />
        </div>
        <div hidden={tab!=='photo'} className="fit-content no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
            <BriefEntry value={brief} save={v=>{saveBrief(v);onClose()}}/>
            <PhotoMealPanel backfill={!isToday}
              settings={settings}
              soundEnabled={soundEnabled}
              onUpdateSettings={onUpdateSettings}
              repeat={repeat} memory={memory}
              onConfirmMeal={(m) => quickLog(m.name, m.kcal, m.protein, m.carb, m.fat, m.parts, m.demo)}
            />
        </div>
        <div hidden={tab==='photo'} key={tab+(tab==='search'&&pickedFood || tab==='quick'&&pickedPreset?'-portion':'')} className="fit-content no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {tab === 'quick' && (
            <div>
              {pickedPreset ? (
                <div className="space-y-4 py-1">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span>{pickedPreset.emoji}</span>
                        <span className="text-base font-bold text-[#111318]">
                          {pickedPreset.name}
                        </span>
                      </div>
                      <div className="mono mt-0.5 text-xs text-[#4B5563]">
                        {pickedPreset.portionNote || `基准 ${pickedPreset.grams}g`}
                      </div>
                      <div className="mono mt-0.5 text-[11px] text-[#6B7280]">
                        每100g 约 {Math.round((pickedPreset.kcal / Math.max(1, pickedPreset.grams)) * 100)} kcal · 蛋白{' '}
                        {Math.round((pickedPreset.protein / Math.max(1, pickedPreset.grams)) * 1000) / 10}g
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickedPreset(null)}
                      className="hw-btn shrink-0 rounded-full px-3 py-1 text-xs font-medium text-[#4B5563]"
                    >
                      返回
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[
                      { mult: 0.5, label: '0.5 份' },
                      { mult: 0.75, label: '0.75 份' },
                      { mult: 1, label: '1 份标准' },
                      { mult: 1.5, label: '1.5 份' },
                    ].map((opt) => {
                      const targetG = Math.max(1, Math.round(pickedPreset.grams * opt.mult));
                      const active = grams === targetG;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => {
                            playTick(soundEnabled);
                            setGrams(targetG);
                          }}
                          className={`rounded-xl py-2 text-center transition-colors ${
                            active ? 'apple-btn-tinted' : 'bg-[#F3F4F7] text-[#4B5563]'
                          }`}
                        >
                          <div className="text-[11px] font-semibold">{opt.label}</div>
                          <div className="mono text-[10px] opacity-80">{targetG}g</div>
                        </button>
                      );
                    })}
                  </div>

                  <TactileRuler
                    value={grams}
                    min={1}
                    max={Math.max(600, pickedPreset.grams * 2)}
                    step={10}
                    unit="g"
                    majorEvery={5}
                    soundEnabled={soundEnabled}
                    onChange={setGrams}
                  />

                  <div className="flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
                    <div>
                      <div className="mono text-lg font-bold text-[#111318]">
                        {Math.round((pickedPreset.kcal * grams) / Math.max(1, pickedPreset.grams))} kcal
                      </div>
                      <div className="mono mt-0.5 text-[11px] text-[#6B7280]">
                        实算 {grams}g · 蛋白{' '}
                        <strong className="text-[#059669]">
                          {Math.round(((pickedPreset.protein * grams) / Math.max(1, pickedPreset.grams)) * 10) / 10}g
                        </strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={confirmPresetLog}
                      className="tactile flex items-center gap-1 rounded-full apple-btn-primary px-5 py-2.5 text-sm font-semibold"
                    >
                      <Check className="h-4 w-4" />
                      <span>记入</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex items-center justify-between gap-2">
                    <div className="flex gap-1.5">
                      {CAT_LABELS.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => {
                            playTick(soundEnabled);
                            setCat(c.key);
                          }}
                          className={`rounded-full px-3 py-1 text-xs font-medium ${
                            cat === c.key ? 'apple-btn-tinted' : 'bg-[#F3F4F7] text-[#6B7280]'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        playTick(soundEnabled);
                        setShowCustom((s) => !s);
                      }}
                      className="tactile flex items-center gap-1 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#059669]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>自填</span>
                    </button>
                  </div>

                  {showCustom && (
                    <div className="mb-3 space-y-2.5 rounded-2xl bg-[#F5F6F9] p-3">
                      <input
                        type="text"
                        placeholder="餐食名称（如：黄焖鸡去皮半饭）"
                        value={cName}
                        onChange={(e) => setCName(e.target.value)}
                        className="w-full rounded-xl border border-black/[0.08] bg-white px-3 py-2 text-sm text-[#111318] placeholder-[#9CA3AF] outline-none focus:border-[#10B981]"
                      />
                      <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
                        <span>总重量 g</span><span>总热量 kcal</span><span>蛋白质 g</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label="总重量 g" placeholder="克数 g"
                          value={cGrams}
                          onChange={(e) => setCGrams(e.target.value)}
                          className="mono min-w-0 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-sm text-[#111318] outline-none focus:border-[#10B981]"
                        />
                        <input
                          type="number"
                          inputMode="numeric"
                          aria-label="总热量 kcal" placeholder="热量 kcal"
                          value={cKcal}
                          onChange={(e) => setCKcal(e.target.value)}
                          className="mono min-w-0 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-sm text-[#111318] outline-none focus:border-[#10B981]"
                        />
                        <input
                          type="number"
                          inputMode="decimal"
                          aria-label="蛋白质 g" placeholder="蛋白 g"
                          value={cProtein}
                          onChange={(e) => setCProtein(e.target.value)}
                          className="mono min-w-0 rounded-xl border border-black/[0.08] bg-white px-2.5 py-2 text-sm text-[#111318] outline-none focus:border-[#10B981]"
                        />
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <label className="flex items-center gap-1.5 text-xs text-[#6B7280]">
                          <input
                            type="checkbox"
                            checked={saveAsPreset}
                            onChange={(e) => setSaveAsPreset(e.target.checked)}
                            className="accent-[#10B981]"
                          />
                          存到常吃
                        </label>
                        <button
                          type="button"
                          disabled={typeof nutrition==='string'}
                          onClick={submitCustom}
                          className="tactile min-h-10 rounded-full apple-btn-primary px-4 py-1.5 text-xs font-semibold"
                        >
                          入账
                        </button>
                      </div>
                      <p role="status" className="text-xs text-slate-600">
                        {typeof nutrition==='string' ? nutrition : '整份约 '+nutrition.kcal+' kcal · 每 100g 约 '+Math.round(nutrition.kcal*100/nutrition.grams)+' kcal'}
                      </p>
                    </div>
                  )}

                  {recentMeals.length > 0 && (
                    <div className="mb-3 rounded-2xl bg-[#F5F6F9] p-2.5">
                      <div className="mb-1.5 flex items-center gap-1 text-[10px] font-medium text-[#6B7280]">
                        <Copy className="h-3 w-3 text-[#10B981]" />
                        <span>一键复用近期吃过</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentMeals.slice(0, 4).map((rm) => (
                          <button
                            key={rm.id}
                            type="button"
                            onClick={() => quickLog(rm.name, rm.kcal, rm.protein, rm.carb, rm.fat, Array.isArray(rm.parts) ? rm.parts.map(part => ({ ...part, corrected: false })) : undefined, rm.demo)}
                            className="hw-btn flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium text-[#111318]"
                          >
                            <span className="max-w-[120px] truncate">{rm.name}</span>
                            <span className="mono text-[10px] font-semibold text-[#059669]">
                              {rm.kcal}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    {filteredPresets.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          playTick(soundEnabled);
                          setGrams(p.grams || 150);
                          setPickedPreset(p);
                        }}
                        className="hw-btn flex flex-col justify-between rounded-2xl p-3 text-left"
                      >
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-base leading-none">{p.emoji}</span>
                          <span className="mono rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
                            {p.kcal}
                          </span>
                        </div>
                        <div className="mt-2 line-clamp-1 text-xs font-semibold text-[#111318]">
                          {p.name}
                        </div>
                        <div className="mono mt-0.5 flex items-center justify-between text-[11px] text-[#6B7280]">
                          <span>{p.grams}g</span>
                          <span>蛋 {p.protein}g</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'search' && (
            <div>
              {pickedFood ? (
                <div className="space-y-4 py-1">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-base font-bold text-[#111318]">{pickedFood[0]}</div>
                      <div className="mono text-xs text-[#6B7280]">
                        每100g · {pickedFood[1]} kcal · 《中国食物成分表》
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPickedFood(null)}
                      className="hw-btn rounded-full px-3 py-1 text-xs font-medium text-[#4B5563]"
                    >
                      重选
                    </button>
                  </div>

                  <div className="grid grid-cols-4 gap-2">
                    {[50, 100, 150, 250].map((g) => (
                      <button
                        key={g} aria-pressed={grams===g}
                        type="button"
                        onClick={() => {
                          playTick(soundEnabled);
                          setGrams(g);
                        }}
                        className={`mono rounded-xl py-2 text-xs font-semibold ${
                          grams === g ? 'apple-btn-tinted' : 'bg-[#F3F4F7] text-[#4B5563]'
                        }`}
                      >
                        {g}g
                      </button>
                    ))}
                  </div>

                  <TactileRuler
                    value={grams}
                    min={10}
                    max={600}
                    step={10}
                    unit="g"
                    majorEvery={5}
                    soundEnabled={soundEnabled}
                    onChange={setGrams}
                  />

                  <div className="flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-4 py-3">
                    <div>
                      <div className="mono text-lg font-bold text-[#111318]">
                        {Math.round((pickedFood[1] * grams) / 100)} kcal
                      </div>
                      <div className="mono mt-0.5 text-[11px] text-[#6B7280]">
                        蛋 <strong className="text-[#059669]">{Math.round(((pickedFood[2] * grams) / 100) * 10) / 10}g</strong> ·
                        碳 <strong className="text-[#0284C7]">{Math.round(((pickedFood[3] * grams) / 100) * 10) / 10}g</strong> ·
                        脂 <strong className="text-[#D97706]">{Math.round(((pickedFood[4] * grams) / 100) * 10) / 10}g</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={confirmFoodLog}
                      className="tactile flex items-center gap-1 rounded-full apple-btn-primary px-5 py-2.5 text-sm font-semibold"
                    >
                      <Check className="h-4 w-4" />
                      <span>记入</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="relative mb-2.5">
                    <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9CA3AF]" />
                    <input
                      type="search" aria-label="搜索食物" value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="搜食材，如米饭、鸡蛋"
                      className="w-full rounded-2xl border border-black/[0.08] bg-[#F5F6F9] py-2.5 pr-3 pl-10 text-sm text-[#111318] placeholder-[#9CA3AF] outline-none focus:bg-white focus:border-[#10B981]"
                    />
                  </div>
                  {!query.trim() && (
                    <div className="mb-2 text-[11px] text-[#6B7280]">精选高频单品</div>
                  )}
                  <div className="space-y-1.5">
                    {searchResults.map((f, idx) => (
                      <button
                        key={`${f[0]}-${idx}`}
                        type="button"
                        onClick={() => {
                          playTick(soundEnabled);
                          setGrams(100);
                          setPickedFood(f);
                        }}
                        className="hw-btn flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left"
                      >
                        <div className="min-w-0 pr-2">
                          <div className="truncate text-sm font-semibold text-[#111318]">{f[0]}</div>
                          <div className="mono text-[11px] text-[#6B7280]">
                            蛋 {f[2]}g · 碳 {f[3]}g · 脂 {f[4]}g
                          </div>
                        </div>
                        <span className="mono shrink-0 rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#059669]">
                          {f[1]} kcal / 100g
                        </span>
                      </button>
                    ))}
                    {searchResults.length === 0 && (
                      <div className="py-8 text-center text-xs text-[#6B7280]">
                        <p>没找到匹配的食物</p>
                        <button type="button" className="tactile mt-3 max-w-full truncate rounded-full bg-emerald-50 px-4 py-3 font-semibold text-emerald-800"
                          onClick={()=>{setTab('quick');setPickedPreset(null);setShowCustom(true);if(!cName.trim())setCName(query.trim())}}>
                          {cName.trim() ? '继续自填' : '自填「'+query.trim()+'」'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'tips' && (
            <div className="grid grid-cols-1 gap-2 py-1">
              <MenuPicker settings={settings} needProtein={needProtein}/>
              <details>
              <summary className="cursor-pointer px-2 py-3 text-xs font-semibold text-slate-600">食堂与外卖小贴士</summary>
              <div className="grid gap-2">
              {PITFALL_TIPS.map((tip, idx) => (
                <div
                  key={idx}
                  className={`flex items-center gap-2.5 rounded-2xl border px-3.5 py-2.5 text-xs ${
                    tip.ok
                      ? 'border-[#10B981]/20 bg-[#ECFDF5] text-[#065F46]'
                      : 'border-[#F59E0B]/25 bg-[#FFFBEB] text-[#92400E]'
                  }`}
                >
                  {tip.ok ? (
                    <ShieldCheck className="h-4 w-4 shrink-0 text-[#10B981]" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#F59E0B]" />
                  )}
                  <span className="mono shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-semibold">
                    {tip.badge}
                  </span>
                  <span className="font-medium">{tip.text}</span>
                </div>
              ))}
              </div>
              </details>
            </div>
          )}
        </div>
    </BottomSheet>
  );
}
