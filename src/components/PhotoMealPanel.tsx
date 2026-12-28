import { eatenGrams, fitNetWeight, ingredientReview, mealTotals } from '../utils/mealEstimate';
import { TrialMode } from '../trialMode';
import { useContext, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Image as ImageIcon,
  Loader2,
  Mic,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { foodKey, type mealMemory, type repeatMeal } from '../utils/mealMemory';
import type { AppSettings, MealEntry } from '../types';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';
import {
  analyzeMealPhoto,
  analyzeMealText,
  compressImageToDataUrl,
  getDemoVisionResult,
  type RecognizedFoodItem,
  type VisionMealResult,
} from '../utils/visionMeal';
import { AiKeyBar } from './AiKeyBar';
import { RollingNumber } from './RollingNumber';

interface PhotoMealPanelProps {
  editing?: MealEntry;
  backfill?:boolean;
  repeat?:ReturnType<typeof repeatMeal>;
  memory: ReturnType<typeof mealMemory>;
  settings: AppSettings;
  soundEnabled: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onConfirmMeal: (meal: Omit<MealEntry, 'id' | 'time'>) => void;
}

export function PhotoMealPanel({
  editing,backfill,
  repeat,
  memory,
  settings,
  soundEnabled,
  onUpdateSettings,
  onConfirmMeal,
}: PhotoMealPanelProps) {
  const trial=useContext(TrialMode);
  const hasKey=!!(settings.aiApiKey || settings.visionApiKey)?.trim();
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [initial] = useState(() => (editing?.parts ?? []).map((part, i) => ({
    ...part, id: String(i), included: true,
  })));
  const [result, setResult] = useState<VisionMealResult | null>(editing
    ? { title: editing.name, source: 'history', coachComment: '', items: initial } : null);
  const [items, setItems] = useState<RecognizedFoodItem[]>(initial);
  const [baseGramsMap, setBaseGramsMap] = useState<Record<string, number>>(
    () => Object.fromEntries(initial.map(it => [it.id, it.grams]))
  );
  const [leftover,setLeftover]=useState<{id:string;value:string}>();
  const [textDraft, setTextDraft] = useState('');

  const initRecognizedItems = (list: RecognizedFoodItem[]) => {
    setNet('');
    setLeftover(undefined);
    setItems(list);
    const map: Record<string, number> = {};
    for (const it of list) map[it.id] = it.grams;
    setBaseGramsMap(map);
  };

  const reuse = (meal: MealEntry) => {
    if (!meal.parts) return;
    const list = meal.parts.map((part, i) => ({ ...part, included: true, id: String(i) }));
    setPreviewUrl(null);
    setErrorMsg(null);
    setResult({ source: 'history', title: '再吃一次', coachComment: '沿用上次份量，可直接调整。', items: list });
    initRecognizedItems(list);
  };

  const totals=useMemo(()=>mealTotals(items),[items]);
  const duplicate=items.some(it=>it.duplicate && !it.included);
  const extras=ingredientReview(items);
  const [net,setNet]=useState('');
  const fitted=net?fitNetWeight(items,Number(net)):undefined;
  const applyingNet=!!net && items.some(it=>it.included && it.uncertain);
  const variable=items.filter(it=>it.included && it.uncertain);
  const portionKcal=variable.length?variable.reduce((n,it)=>n+it.grams*it.kcalPer100g/100,0):totals.kcal;
  const spread=Math.round(portionKcal*0.2);
  function applyNet(){
    if(!fitted)return;
    setItems(fitted);
    // Share shortcuts follow the calibrated amount. Keep the original for correction history.
    setBaseGramsMap(prev=>({...prev,...Object.fromEntries(fitted.filter(i=>i.included && i.uncertain).map(i=>[i.id,i.grams]))}));
    setNet('');
    playTick(soundEnabled);
  }
  function addExtra(kind:'oil'|'sugar',grams:number){
    if(extras[kind])return;
    const oil=kind==='oil';
    const name=oil?'补记烹调油':'补记白糖';
    const id=items.find(i=>i.name===name && !i.included)?.id ?? kind+'-extra';
    const extra={id,name,included:true,grams,kcalPer100g:oil?900:400,
      proteinPer100g:0,carbPer100g:oil?0:100,fatPer100g:oil?100:0};
    setItems(prev=>prev.some(i=>i.id===id)?prev.map(i=>i.id===id?extra:i):[...prev,extra]);
    setBaseGramsMap(prev=>({...prev,[id]:grams}));
    playTick(soundEnabled);
  }
  const originalKcal=editing?.kcal ?? mealTotals(result?.items??[]).kcal;
  const selected=items.find(i=>i.id===leftover?.id);
  const eaten=selected && leftover ? eatenGrams(selected.grams,leftover.value) : undefined;
  const preview=fitted ?? (selected && eaten!==undefined
    ? items.map(i=>i===selected?{...i,grams:eaten}:i) : undefined);
  const shown=preview ? mealTotals(preview) : totals;
  const difference = shown.kcal - originalKcal;
  const handleFile = async (file?: File) => {
    if (!file || analyzing) return;
    setErrorMsg(null);
    setAnalyzing(true);
    try {
      const compressed = await compressImageToDataUrl(file);
      setPreviewUrl(compressed);
      const res = await analyzeMealPhoto(compressed, settings);
      setResult(res);
      initRecognizedItems(res.items);
      playSuccess(soundEnabled);
    } catch (err) {
      const msg = err instanceof DOMException && err.name === 'TimeoutError' ? '请求超时，请重试' : err instanceof Error ? err.message : '识别失败';
      if (msg === 'NO_API_KEY') {
        setErrorMsg('请先点击上方「AI 设置」粘贴你的 Key，或点下方体验示例识餐。');
      } else {
        setErrorMsg(`识图失败：${msg}`);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const runDemo = () => {
    playTick(soundEnabled);
    setErrorMsg(null);
    setPreviewUrl(null);
    const demo = getDemoVisionResult();
    setResult(demo);
    initRecognizedItems(demo.items);
  };

  const handleTextParse = async () => {
    const clean = textDraft.trim();
    if (!clean || analyzing) return;
    playTick(soundEnabled);
    setErrorMsg(null);
    setPreviewUrl(null);
    setAnalyzing(true);
    try {
      const res = await analyzeMealText(clean, settings);
      setResult(res);
      initRecognizedItems(res.items);
      setTextDraft('');
      playSuccess(soundEnabled);
    } catch (err) {
      const msg = err instanceof DOMException && err.name === 'TimeoutError' ? '请求超时，请重试' : err instanceof Error ? err.message : '解析失败';
      if (msg === 'NO_API_KEY') {
        setErrorMsg('无 Key 可输入「米饭200克、煮鸡蛋50克」。复杂菜品请先填 AI 设置。');
      } else {
        setErrorMsg(`一句话解析失败：${msg}`);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const needsCheck=(item:RecognizedFoodItem)=>item.uncertain ||
    result?.items.some(original=>original.id===item.id && original.uncertain);
  const changeGrams = (id: string, grams: number) => {
    playTick(soundEnabled);
    triggerHaptic(5);
    setItems(prev => prev.map(it => it.id === id
      ? { ...it, included: true, uncertain:needsCheck(it), grams: Math.max(1, Math.min(9999, grams)) } : it));
  };

  const toggleItem = (id: string) => {
    if(leftover?.id===id)setLeftover(undefined);
    setNet('');
    playTick(soundEnabled);
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, included: !it.included } : it))
    );
  };

  const reset = () => {
    playTick(soundEnabled);
    setPreviewUrl(null);
    setResult(null);
    setLeftover(undefined);
    setItems([]);
    setErrorMsg(null);
  };

  const handleCommit = () => {
    const active = items.filter((i) => i.included);
    if (leftover || applyingNet || !active.length || active.some(it => !it.grams) || totals.kcal <= 0) return;
    const shortNames = active.map((a) => `${a.name}${a.grams}g`).join('+');
    onConfirmMeal({
      name: shortNames,
      kcal: totals.kcal,
      protein: totals.protein,
      carb: totals.carb,
      fat: totals.fat,
      demo: editing?.demo || (!trial && result?.source === 'demo'),
      parts: result?.source === 'demo' ? undefined : active.map(it => ({
        name: it.name, grams: it.grams, kcalPer100g: it.kcalPer100g,
        proteinPer100g: it.proteinPer100g, carbPer100g: it.carbPer100g, fatPer100g: it.fatPer100g,
        uncertain:it.uncertain || undefined,
        corrected: !!(editing && it.corrected) || it.grams !== (result?.items.find(original=>original.id===it.id)?.grams ?? baseGramsMap[it.id]),
      })),
    });
  };

  return (
    <div className="space-y-3">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={albumInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {repeat && !result && !analyzing && !editing && (
        <section key={repeat.meal.id} aria-label="复用上一餐" className="fit-arrive rounded-2xl bg-emerald-50 px-3 py-2.5 text-xs">
          <div className="flex items-center justify-between gap-2 text-emerald-900">
            <strong>{repeat.label} {repeat.meal.time} · 这次也吃这些？</strong>
            <span className="shrink-0 font-semibold">约 {repeat.meal.kcal} kcal</span>
          </div>
          <p className="my-1.5 break-words leading-5 text-slate-700">{repeat.meal.name}</p>
          <div className="flex items-center justify-between gap-1">
            <button type="button" className="rounded-full px-1 font-semibold text-emerald-800" onClick={()=>reuse(repeat.meal)}>调整份量</button>
            <button type="button" className="apple-btn-tinted rounded-full px-4 font-bold" onClick={()=>onConfirmMeal(repeat.meal)}>照旧记入</button>
          </div>
        </section>
      )}
      {!trial && !editing && !result && <AiKeyBar
        settings={settings}
        soundEnabled={soundEnabled}
        onUpdateSettings={onUpdateSettings}
      />}

      {trial && !result && <button type="button" onClick={runDemo}
        className="meal-camera tactile relative flex min-h-24 w-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-2xl text-white">
        <span className="flex items-center gap-2 text-sm font-bold"><Camera size={18}/>试试识餐 · 食堂三格盘</span>
        <span className="text-xs">使用示例餐，可调整份量 · 不上传照片</span>
      </button>}
      {!trial && !result && !analyzing && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                cameraInputRef.current?.click();
              }}
              className="meal-camera tactile relative flex h-24 flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl text-white"
            >
              <Camera className="h-6 w-6" />
              <div className="text-sm font-semibold">拍照识餐</div>
            </button>
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                albumInputRef.current?.click();
              }}
              className="tactile flex h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-[#F0F9FF] text-[#0369A1]"
            >
              <ImageIcon className="h-6 w-6" />
              <div className="text-sm font-semibold">从相册选图</div>
            </button>
          </div>

          {!repeat && memory.recent.length > 0 && (
            <div className="no-scrollbar flex items-center gap-2 overflow-x-auto">
              <span className="shrink-0 text-xs font-semibold text-[#596273]">再吃一次</span>
              {memory.recent.map(meal => (
                <button key={meal.id} type="button" onClick={() => reuse(meal)}
                  className="tactile flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#F5F6F9] px-3 text-xs">
                  <span className="max-w-36 truncate">{meal.parts?.map(part => part.name).join(' · ')}</span>
                  <span className="text-[11px] text-[#596273]">{meal.parts?.reduce((sum, part) => sum + part.grams, 0)}g</span>
                </button>
              ))}
            </div>
          )}

          <div className="rounded-2xl bg-[#F5F6F9] p-2.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-[#4B5563]">
              <Mic className="h-3 w-3 text-[#10B981]" />
              <span>一句话记餐 · 支持听写</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && textDraft.trim()) handleTextParse();
                }}
                placeholder={hasKey?'如：半碗米饭、去皮鸡腿':'米饭200克、煮鸡蛋50克'}
                className="min-w-0 flex-1 rounded-xl border border-transparent bg-white px-3 py-2 text-base text-[#111318] placeholder-[#9CA3AF] outline-none focus:border-[#10B981]"
              />
              <button
                type="button"
                disabled={!textDraft.trim()}
                onClick={handleTextParse}
                className="tactile shrink-0 rounded-xl apple-btn-primary px-3 text-xs font-semibold"
              >
                {hasKey?'AI 拆解':'按克算'}
              </button>
            </div>
          </div>

          {!(settings.aiApiKey || settings.visionApiKey)?.trim() && (
            <button
              type="button"
              onClick={runDemo}
              className="tactile flex h-10 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-[#B45309]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>体验示例 · 食堂三格盘</span>
            </button>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-[#F59E0B]/30 bg-[#FFFBEB] px-3 py-2 text-xs text-[#B45309]">
              {errorMsg}
            </div>
          )}
        </div>
      )}

      {analyzing && (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl bg-[#F5F6F9] py-10">
          {previewUrl && (
            <img
              src={previewUrl}
              alt="待识别餐盘"
              className="h-24 w-24 rounded-2xl border border-black/10 object-cover"
            />
          )}
          <div className="flex items-center gap-2 text-xs font-medium text-[#059669]">
            <Loader2 className="h-4 w-4 animate-spin text-[#10B981]" />
            <span>正在识别食物，估算份量与热量…</span>
          </div>
        </div>
      )}

      {result && !analyzing && (
        <div className="space-y-3">
          {!editing && <div className="rounded-2xl border border-[#F59E0B]/25 bg-[#FFFBEB] p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="餐盘"
                    className="h-11 w-11 shrink-0 rounded-xl border border-black/10 object-cover"
                  />
                )}
                <div>
                  <div className="break-all text-xs font-bold text-[#111318]">{result.title}</div>
                  <div className="mt-0.5 break-all text-[11px] leading-snug text-[#92400E]">
                    {duplicate?'疑似重复项已取消勾选，确实吃了两份可重选。':result.source==='vision-api'
                      ? extras.hint || (settings.mealSource==='family'?'合菜按自己吃的份量记，主食单独调整。':settings.mealSource==='delivery'?'核对剩饭和酱汁，菜里已有的油不用再加。':'核对实际吃的份量，未吃的取消勾选。')
                      :result.coachComment || '核对食物与份量后再记入。'}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={reset}
                aria-label="返回识餐"
                className="hw-btn flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[#6B7280]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>}

          {totals.kcal>0 && <details onToggle={e=>{if(!e.currentTarget.open)setNet('')}} className="rounded-xl bg-slate-50 px-3 text-xs text-slate-700">
            <summary className="cursor-pointer py-2.5 font-semibold">核对净重和配料 · {totals.totalGrams} g</summary>
            <div className="fit-arrive space-y-2 pb-3 leading-5">
              {variable.length>0 && <>
                <p>先确认已知份量，再填实吃总重。去掉餐盒、骨头和剩菜，余量按比例分配给待核对项。</p>
                <div className="flex gap-2">
                  <input aria-label="实吃净重（克）" disabled={!!leftover} inputMode="numeric" placeholder="实吃净重 g" className="min-w-0 flex-1 rounded-xl bg-white px-3 text-base"
                    value={net} onChange={e=>{if(/^\d{0,4}$/.test(e.target.value))setNet(e.target.value)}}/>
                  <button type="button" className="apple-btn-tinted shrink-0 rounded-xl px-3 disabled:opacity-50"
                    disabled={!fitted || !!leftover} onClick={applyNet}>按净重调整</button>
                </div>
                {net && !fitted && <p role="alert">净重需包含已确认的食物，且每项至少 1 克。</p>}
                <p className="text-[11px]">待核对项份量若差 20%，整餐约 {totals.kcal-spread}–{totals.kcal+spread} kcal。仅供试算。</p>
              </>}
              <p>{extras.oil?'已单列油脂。':''}{extras.sugar?'已单列糖。':''}仅补漏算的油糖。熟菜可能已含油，别重复加。</p>
              <div className="flex flex-wrap gap-2">
                {!extras.oil && [5,10].map(g=><button type="button" key={g} onClick={()=>addExtra('oil',g)}
                  className="tactile min-h-10 flex-1 rounded-xl bg-white px-1 font-semibold">补油 {g}g<span className="block text-[10px]">+{g*9} kcal</span></button>)}
                {!extras.sugar && <button type="button" onClick={()=>addExtra('sugar',5)}
                  className="tactile min-h-10 flex-1 rounded-xl bg-white px-1 font-semibold" aria-label="补糖 5g">补糖 5g<span className="block text-[10px]">+20 kcal</span></button>}
              </div>
            </div>
          </details>}

          <div className="space-y-2">
            {items.map((it) => {
              const remaining=leftover?.id===it.id ? leftover.value : undefined;
              const step=/油$|酱汁|沙拉酱/.test(it.name) || baseGramsMap[it.id]<=40?5:20;
              const itemKcal = Math.round((it.kcalPer100g * it.grams) / 100);
              const itemProt = Math.round(((it.proteinPer100g * it.grams) / 100) * 10) / 10;
              const baseG = baseGramsMap[it.id] ?? it.grams;
              const previous = result.source === 'vision-api' ? memory.portions.get(foodKey(it.name)) : undefined;
              return (
                <div
                  key={it.id}
                  className={`rounded-2xl border px-3 py-2.5 transition-opacity ${
                    it.included
                      ? 'border-black/[0.06] bg-[#F5F6F9]'
                      : 'border-black/[0.03] bg-[#F9FAFB] opacity-45'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-pressed={it.included}
                      onClick={() => toggleItem(it.id)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          it.included
                            ? 'border-[#10B981] bg-[#10B981] text-white'
                            : 'border-black/20 bg-white'
                        }`}
                      >
                        {it.included && <Check className="h-3 w-3" />}
                      </span>
                      <div className="min-w-0">
                        <div className="break-words text-xs font-semibold text-[#111318]">{it.name}</div>
                        <div className="mono text-[10px] text-[#6B7280]">
                          {it.duplicate && !it.included?'疑似重复 · 未计入':itemKcal+' kcal · 蛋 '+itemProt+'g'}
                          {(it.reference || result.source==='vision-api') && it.included && <span className="block text-emerald-800">{it.reference?'食物库':it.fromLabel?'标签':'估算'} · {it.kcalPer100g} kcal/100g</span>}
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!it.included || remaining!==undefined}
                        onClick={() => changeGrams(it.id, it.grams - step)}
                        aria-label={'减少'+step+'克'}
                        className="hw-btn flex h-8 w-8 items-center justify-center rounded-lg text-[#4B5563] disabled:opacity-40"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <label className="flex items-center rounded-lg bg-white px-1.5 text-xs text-[#596273] focus-within:ring-2 focus-within:ring-[#10B981]">
                        <input aria-label={it.name + '克数'} inputMode="numeric" disabled={!it.included || remaining!==undefined}
                          className="w-10 py-1 text-center text-base font-semibold text-[#111318] outline-none"
                          value={it.grams || ''} onFocus={event => event.target.select()}
                          onChange={event => {
                            const value = event.target.value;
                            if (/^\d{0,4}$/.test(value)) setItems(prev => prev.map(row =>
                              row.id === it.id ? { ...row, uncertain:needsCheck(row), grams: Number(value) } : row));
                          }}
                          onBlur={() => { if (!it.grams) changeGrams(it.id, baseG); }}
                        />g
                      </label>
                      <button
                        type="button"
                        disabled={!it.included || remaining!==undefined}
                        onClick={() => changeGrams(it.id, it.grams + step)}
                        aria-label={'增加'+step+'克'}
                        className="hw-btn flex h-8 w-8 items-center justify-center rounded-lg text-[#4B5563] disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {it.included && remaining===undefined && (it.uncertain || (previous && previous !== baseG)) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2 pl-6 text-[11px]">
                      {it.uncertain && <button type="button" disabled={!it.grams} className="tactile min-h-10 rounded-xl bg-amber-50 px-2 font-semibold text-amber-900"
                        onClick={()=>{if(variable.length===1)setNet('');setItems(list=>list.map(row=>row.id===it.id?{...row,uncertain:false}:row))}}>确认 {it.grams} g</button>}
                      {previous && previous !== baseG && (
                        <button type="button" onClick={() => changeGrams(it.id, previous)}
                          className="tactile py-1.5 font-semibold text-[#047857]">
                          {it.grams === previous ? '已用上次份量' : '用上次份量'} · {previous}g
                        </button>
                      )}
                    </div>
                  )}
                  {it.included && (remaining!==undefined ? <div className="fit-arrive mt-2 text-xs">
                    <div className="flex items-center gap-1.5">
                      <label className="flex min-w-0 flex-1 items-center gap-1">
                        <span className="shrink-0">剩了</span>
                        <input autoFocus inputMode="numeric" aria-label={it.name+'剩余克数'} value={remaining}
                          className="min-w-0 flex-1 rounded-lg bg-white px-1.5 py-2 text-center text-base"
                          onChange={e=>{const value=e.target.value;if(/^\d{0,4}$/.test(value))setLeftover({id:it.id,value})}}/>g
                      </label>
                      <button type="button" className="shrink-0 px-1" onClick={()=>setLeftover(undefined)}>取消</button>
                      <button type="button" className="apple-btn-tinted shrink-0 rounded-xl px-2 font-semibold disabled:opacity-50"
                        disabled={eaten===undefined || eaten===it.grams}
                        onClick={()=>{
                          if(eaten===undefined)return;
                          if(eaten===0)toggleItem(it.id);
                          else changeGrams(it.id,eaten);
                          setLeftover(undefined);
                        }}>{eaten===undefined?'扣除':eaten===0?'不计入':'记 '+eaten+'g'}</button>
                    </div>
                    <p role="status" className="mt-1 text-[11px] text-slate-600">
                      {remaining && eaten===undefined?'剩余重量不能超过 '+it.grams+'g。':
                        eaten!==undefined && eaten<it.grams ? it.grams+'g − '+Number(remaining)+'g，实吃约 '+Math.round(eaten*it.kcalPer100g/100)+' kcal。':
                        '从当前 '+it.grams+'g 中扣除，已按实吃净重算过就不用再扣。'}
                    </p>
                  </div> : <div className="mt-1 flex flex-wrap items-center gap-1 pl-6 max-[355px]:pl-0">
                    {[
                      ...((settings.mealSource==='family' || baseG>=300) && baseG>=100 ? [{label:'1/3 份',factor:1/3}] : []),
                      { label: '半份', factor: 0.5 },
                      { label: '原份', factor: 1 },
                      { label: '1.5 份', factor: 1.5 },
                    ].map((opt) => {
                      const targetG = Math.max(1, Math.min(9999, Math.round(baseG * opt.factor)));
                      const active = it.included && it.grams === targetG;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => changeGrams(it.id, targetG)}
                          className={`tactile mono min-w-11 rounded-full px-2 py-1.5 text-[11px] font-semibold ${
                            active
                              ? 'apple-btn-tinted'
                              : 'bg-white text-[#6B7280] ring-1 ring-black/[0.07]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                    {it.grams>0 && !it.name.startsWith('补记') && <button type="button" disabled={applyingNet || !!leftover}
                      className="tactile ml-auto min-h-10 px-1.5 text-[11px] font-semibold text-emerald-800 disabled:opacity-40"
                      onClick={()=>setLeftover({id:it.id,value:''})}>剩了</button>}
                  </div>)}
                </div>
              );
            })}
          </div>

          <div className="sticky bottom-0 flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-3 py-3 shadow-[0_-4px_12px_#fff]">
            <div>
              <div className="mono flex items-baseline gap-1 text-lg font-bold text-[#111318]">
                <span className="text-xs font-medium text-[#596273]">{preview?'预览':'约'}</span><RollingNumber value={shown.kcal} />
                <span className="text-sm font-semibold">kcal</span>
                <span className="ml-1 text-xs font-normal text-[#6B7280]" aria-live="polite">
                  {difference && shown.kcal > 0 ? (
                    <span key={difference} className="fit-arrive inline-block rounded-md bg-white px-1.5 py-0.5 text-[11px] font-semibold text-[#374151]">
                      {difference > 0 ? '+' : '−'}{Math.abs(difference)}
                    </span>
                  ) : '(' + shown.totalGrams + 'g)'}
                </span>
              </div>
              <div className="mono mt-0.5 text-[11px] text-[#6B7280] max-[355px]:text-[10px]">
                {difference !== 0 && shown.kcal > 0 && <span className="max-[355px]:hidden">{shown.totalGrams}g · </span>}
                蛋 <strong className="text-[#059669]">{shown.protein}g</strong> · 碳{' '}
                <strong className="text-[#0284C7]">{shown.carb}g</strong> · 脂{' '}
                <strong className="text-[#D97706]">{shown.fat}g</strong>
              </div>
            </div>
            <button
              type="button"
              disabled={!!leftover || applyingNet || totals.kcal <= 0 || items.some(it => it.included && !it.grams)}
              onClick={handleCommit}
              className="tactile flex items-center gap-1 rounded-full shrink-0 apple-btn-primary px-3 py-3 text-xs font-semibold"
            >
              <Check className="h-4 w-4" />
              <span>{editing ? '保存修改' : trial?'记入体验':backfill?'补记这天':'记入今日'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
