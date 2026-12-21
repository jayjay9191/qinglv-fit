import { useMemo, useRef, useState } from 'react';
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
import { foodKey, type mealMemory } from '../utils/mealMemory';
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
  memory: ReturnType<typeof mealMemory>;
  settings: AppSettings;
  soundEnabled: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onConfirmMeal: (meal: Omit<MealEntry, 'id' | 'time'>) => void;
}

export function PhotoMealPanel({
  memory,
  settings,
  soundEnabled,
  onUpdateSettings,
  onConfirmMeal,
}: PhotoMealPanelProps) {
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const albumInputRef = useRef<HTMLInputElement | null>(null);

  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<VisionMealResult | null>(null);
  const [items, setItems] = useState<RecognizedFoodItem[]>([]);
  const [baseGramsMap, setBaseGramsMap] = useState<Record<string, number>>({});
  const [textDraft, setTextDraft] = useState('');

  const initRecognizedItems = (list: RecognizedFoodItem[]) => {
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

  const totals = useMemo(() => {
    let kcal = 0;
    let protein = 0;
    let carb = 0;
    let fat = 0;
    let totalGrams = 0;
    for (const it of items) {
      if (!it.included) continue;
      const f = it.grams / 100;
      kcal += it.kcalPer100g * f;
      protein += it.proteinPer100g * f;
      carb += it.carbPer100g * f;
      fat += it.fatPer100g * f;
      totalGrams += it.grams;
    }
    return {
      kcal: Math.round(kcal),
      protein: Math.round(protein * 10) / 10,
      carb: Math.round(carb * 10) / 10,
      fat: Math.round(fat * 10) / 10,
      totalGrams,
    };
  }, [items]);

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
        setErrorMsg('请先点击上方「填一次阿里云百炼 Key」粘贴你的 Key，或点下方体验示例识餐。');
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
        setErrorMsg('请先点击上方「填一次阿里云百炼 Key」粘贴你的 Key。');
      } else {
        setErrorMsg(`一句话解析失败：${msg}`);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const changeGrams = (id: string, grams: number) => {
    playTick(soundEnabled);
    triggerHaptic(5);
    setItems(prev => prev.map(it => it.id === id
      ? { ...it, included: true, grams: Math.max(1, Math.min(9999, grams)) } : it));
  };

  const toggleItem = (id: string) => {
    playTick(soundEnabled);
    setItems((prev) =>
      prev.map((it) => (it.id === id ? { ...it, included: !it.included } : it))
    );
  };

  const reset = () => {
    playTick(soundEnabled);
    setPreviewUrl(null);
    setResult(null);
    setItems([]);
    setErrorMsg(null);
  };

  const handleCommit = () => {
    const active = items.filter((i) => i.included);
    if (!active.length || active.some(it => !it.grams) || totals.kcal <= 0) return;
    const shortNames = active.map((a) => `${a.name.replace(/（.*?）/g, '')}${a.grams}g`).join('+');
    onConfirmMeal({
      name: shortNames.length > 26 ? `${result?.title || '拍照识餐'} (${totals.totalGrams}g)` : shortNames,
      kcal: totals.kcal,
      protein: totals.protein,
      carb: totals.carb,
      fat: totals.fat,
      demo: result?.source === 'demo',
      parts: result?.source === 'demo' ? undefined : active.map(it => ({
        name: it.name, grams: it.grams, kcalPer100g: it.kcalPer100g,
        proteinPer100g: it.proteinPer100g, carbPer100g: it.carbPer100g, fatPer100g: it.fatPer100g,
        corrected: it.grams !== baseGramsMap[it.id],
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

      <AiKeyBar
        settings={settings}
        soundEnabled={soundEnabled}
        onUpdateSettings={onUpdateSettings}
      />

      {!result && !analyzing && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                playTick(soundEnabled);
                cameraInputRef.current?.click();
              }}
              className="tactile flex h-24 flex-col items-center justify-center gap-2 rounded-2xl bg-[#ECFDF5] text-[#047857]"
            >
              <Camera className="h-6 w-6" />
              <div className="text-xs font-semibold">拍食堂餐盘</div>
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
              <div className="text-xs font-semibold">从相册选图</div>
            </button>
          </div>

          {memory.recent.length > 0 && (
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
              <span>一句话快记（可用 iPhone 语音输入）</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleTextParse();
                }}
                placeholder="如：半碗米饭、去皮鸡腿"
                className="min-w-0 flex-1 rounded-xl border border-transparent bg-white px-3 py-2 text-base text-[#111318] placeholder-[#9CA3AF] outline-none focus:border-[#10B981]"
              />
              <button
                type="button"
                disabled={!textDraft.trim()}
                onClick={handleTextParse}
                className="tactile shrink-0 rounded-xl bg-[#10B981] px-3 text-xs font-semibold text-white disabled:opacity-40"
              >
                AI 拆解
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
          <div className="rounded-2xl border border-[#F59E0B]/25 bg-[#FFFBEB] p-3">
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
                    {result.coachComment || '核对食物与份量后再记入。'}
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
          </div>

          <div className="space-y-2">
            {items.map((it) => {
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
                          {itemKcal} kcal · 蛋 {itemProt}g
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        disabled={!it.included}
                        onClick={() => changeGrams(it.id, it.grams - 20)}
                        aria-label="减少20克"
                        className="hw-btn flex h-8 w-8 items-center justify-center rounded-lg text-[#4B5563] disabled:opacity-40"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <label className="flex items-center rounded-lg bg-white px-1.5 text-xs text-[#596273] focus-within:ring-2 focus-within:ring-[#10B981]">
                        <input aria-label={it.name + '克数'} inputMode="numeric" disabled={!it.included}
                          className="w-10 py-1 text-center text-base font-semibold text-[#111318] outline-none"
                          value={it.grams || ''} onFocus={event => event.target.select()}
                          onChange={event => {
                            const value = event.target.value;
                            if (/^\d{0,4}$/.test(value)) setItems(prev => prev.map(row =>
                              row.id === it.id ? { ...row, grams: Number(value) } : row));
                          }}
                          onBlur={() => { if (!it.grams) changeGrams(it.id, baseG); }}
                        />g
                      </label>
                      <button
                        type="button"
                        disabled={!it.included}
                        onClick={() => changeGrams(it.id, it.grams + 20)}
                        aria-label="增加20克"
                        className="hw-btn flex h-8 w-8 items-center justify-center rounded-lg text-[#4B5563] disabled:opacity-40"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                  </div>

                  {it.included && (it.uncertain || (previous && previous !== baseG)) && (
                    <div className="mt-1 flex items-center gap-3 pl-6 text-[11px]">
                      {it.uncertain && <span className="text-[#92400E]">请核对份量</span>}
                      {previous && previous !== baseG && (
                        <button type="button" onClick={() => changeGrams(it.id, previous)}
                          className="tactile py-1.5 font-semibold text-[#047857]">
                          {it.grams === previous ? '已用上次份量' : '用上次份量'} · {previous}g
                        </button>
                      )}
                    </div>
                  )}
                  <div className="mt-2 flex items-center gap-1.5 pl-6">
                    {[
                      { label: '半份 ×0.5', factor: 0.5 },
                      { label: '原份 ×1', factor: 1 },
                      { label: '加量 ×1.5', factor: 1.5 },
                    ].map((opt) => {
                      const targetG = Math.max(1, Math.min(9999, Math.round(baseG * opt.factor)));
                      const active = it.included && it.grams === targetG;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => changeGrams(it.id, targetG)}
                          className={`tactile mono rounded-full px-2.5 py-1.5 text-[11px] font-semibold ${
                            active
                              ? 'bg-[#111318] text-white'
                              : 'bg-white text-[#6B7280] ring-1 ring-black/[0.07]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="sticky bottom-0 flex items-center justify-between rounded-2xl bg-[#F5F6F9] px-3 py-3 shadow-[0_-4px_12px_#fff]">
            <div>
              <div className="mono flex items-baseline gap-1 text-lg font-bold text-[#111318]">
                <span className="text-xs font-medium text-[#596273]">约</span><RollingNumber value={totals.kcal} />
                <span className="text-sm font-semibold">kcal</span>
                <span className="ml-1 text-xs font-normal text-[#6B7280]">
                  ({totals.totalGrams}g)
                </span>
              </div>
              <div className="mono mt-0.5 text-[11px] text-[#6B7280]">
                蛋 <strong className="text-[#059669]">{totals.protein}g</strong> · 碳{' '}
                <strong className="text-[#0284C7]">{totals.carb}g</strong> · 脂{' '}
                <strong className="text-[#D97706]">{totals.fat}g</strong>
              </div>
            </div>
            <button
              type="button"
              disabled={totals.kcal <= 0 || items.some(it => it.included && !it.grams)}
              onClick={handleCommit}
              className="tactile flex items-center gap-1 rounded-full shrink-0 bg-[#047E60] px-3 py-3 text-xs font-semibold text-white shadow-sm disabled:opacity-40"
            >
              <Check className="h-4 w-4" />
              <span>记入今日</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
