import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Info,
  MessageSquareText,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  TrendingDown,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CheatMealStrip } from './components/CheatMealStrip';
import { CoachAvatar } from './components/CoachAvatar';
import { CoachSheet, type CoachTab } from './components/CoachSheet';
import { FastingPill } from './components/FastingPill';
import { MealSheet } from './components/MealSheet';
import { RollingNumber } from './components/RollingNumber';
import { ScienceModal } from './components/ScienceModal';
import { TrendsTab } from './components/TrendsTab';
import { WaterWaveCard } from './components/WaterWaveCard';
import { WorkoutCard } from './components/WorkoutCard';
import { getTimeAtmosphere, translateRemainingKcal } from './data/presets';
import { getLocalDateStr, useFitStore } from './store/useFitStore';
import { evaluateStrictCoach, getTodaySchedule } from './utils/coach';
import { reviewPlan } from './utils/adaptiveCoach';
import { mealMemory } from './utils/mealMemory';
import { playTick } from './utils/sound';

type MainTab = 'today' | 'trends';

function shiftDate(dateStr: string, delta: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + delta);
  return getLocalDateStr(d);
}

function formatDateLabel(dateStr: string): string {
  const todayStr = getLocalDateStr();
  if (dateStr === todayStr) return '今天';
  if (dateStr === shiftDate(todayStr, -1)) return '昨天';
  return `${Number(dateStr.slice(5, 7))}月${Number(dateStr.slice(8, 10))}日`;
}

const BEZEL_TICKS = Array.from({ length: 24 }, (_, i) => i * 15);

export default function App() {
  const store = useFitStore();
  const [tab, setTab] = useState<MainTab>('today');
  const [mealSheetOpen, setMealSheetOpen] = useState(false);
  const [coachOpen, setCoachOpen] = useState(false);
  const [scienceOpen, setScienceOpen] = useState(false);
  const [equivIdx, setEquivIdx] = useState(0);
  const [coachInitTab, setCoachInitTab] = useState<CoachTab>('plan');
  const [pokeLine, setPokeLine] = useState<string | null>(null);
  const [pokeBounce, setPokeBounce] = useState(false);
  const [undoToast, setUndoToast] = useState<{
    message: string;
    actionLabel: string;
    onUndo: () => void;
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const showUndoToast = (message: string, onUndo: () => void, actionLabel = '撤销') => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast({ message, actionLabel, onUndo });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 3500);
  };

  const {
    state,
    selectedDate,
    setSelectedDate,
    today,
    latestWeight,
    science,
    summary,
    cheatStatus,
    weeklyStats,
    needsBackup,
  } = store;
  const { settings } = state;

  const openCoach = (targetTab: CoachTab) => {
    playTick(settings.soundEnabled);
    setCoachInitTab(targetTab);
    setCoachOpen(true);
  };

  const isToday = selectedDate === getLocalDateStr();
  const atmosphere = getTimeAtmosphere(new Date().getHours());

  const ringR = 38;
  const ringC = 2 * Math.PI * ringR;
  const pctClamped = Math.min(1, summary.kcalIn / Math.max(1, settings.kcalTarget));
  const progress = today.cheatUsed ? 1 : pctClamped;

  const ringColor = today.cheatUsed
    ? '#F59E0B'
    : summary.remainingKcal < 0
      ? '#EF4444'
      : summary.remainingKcal < 220
        ? '#F59E0B'
        : '#10B981';

  const proteinPct = Math.min(
    100,
    Math.round((summary.protein / Math.max(1, settings.proteinTarget)) * 100)
  );

  // 3-pillar daily execution micro-LEDs: Calorie control, Protein target, Hydration target
  const pillarKcalOk = summary.kcalIn > 0 && (summary.remainingKcal >= 0 || today.cheatUsed);
  const pillarProteinOk = summary.protein >= settings.proteinTarget * 0.85;
  const pillarWaterOk = summary.waterMl >= settings.waterTarget;

  // Tappable dorm/canteen food equivalents for remaining calories
  const dormEquivalents = useMemo(() => {
    if (today.cheatUsed) {
      return ['本周 Refeed 特批 · 吃爽这一顿，明天回归缺口', '餐后补水 500ml · 稳住瘦素不暴食'];
    }
    const rem = summary.remainingKcal;
    if (rem < 0) {

      return [
        `已超预算约 ${Math.abs(rem)} kcal，先核对份量`,
        '下顿按原计划吃，不用额外加练',
      ];
    }
    if (rem < 220) {
      return [
        translateRemainingKcal(rem, false),
        '≈ 1 袋即食鸡胸(100g) + 1 颗卤蛋(50g)',
        '≈ 1 杯无糖酸奶(150g) + 1 颗水煮蛋',
      ];
    }
    if (rem < 520) {
      return [
        translateRemainingKcal(rem, false),
        '≈ 2 袋即食鸡胸(200g) + 2 颗卤蛋',
        '≈ 食堂半饭(120g) + 去皮鸡腿 + 清炒青菜',
      ];
    }
    return [
      translateRemainingKcal(rem, false),
      '≈ 食堂半饭+两荤一素(420g) + 1 袋鸡胸',
      '≈ 1 碗清汤麻辣烫(多菜肉蛋) + 无糖酸奶',
    ];
  }, [summary.remainingKcal, today.cheatUsed]);

  const reviewDate = getLocalDateStr();
  const review = useMemo(() => reviewPlan(state, reviewDate, science.safeKcalMin),
    [state, reviewDate, science.safeKcalMin]);
  const coachInput = useMemo(
    () => ({
      today,
      settings,
      science,
      latestWeight,
      review,
      schedule: state.activePlan.weekSchedule,
      isToday,
      summary,
      weeklyStats,
      cheatStatus,
    }),
    [today, settings, science, latestWeight, review, state.activePlan.weekSchedule, isToday, summary, weeklyStats, cheatStatus]
  );

  const coachSnapshot = useMemo(() => evaluateStrictCoach(coachInput), [coachInput]);
  const todayPlan = useMemo(
    () => getTodaySchedule(state.activePlan.weekSchedule),
    [state.activePlan.weekSchedule]
  );

  const memory = useMemo(() => mealMemory(
    Object.keys(state.days).sort().reverse().flatMap(date => state.days[date].meals)
  ), [state.days]);

  const recentMeals = useMemo(() => {
    const seen = new Set<string>();
    const out: typeof today.meals = [];
    const dates = Object.keys(state.days).sort().reverse();
    for (const d of dates) {
      for (const m of state.days[d].meals) {
        if (m.isCheat || seen.has(m.name)) continue;
        seen.add(m.name);
        out.push(m);
        if (out.length >= 4) return out;
      }
    }
    return out;
  }, [state.days]);

  const coachLed =
    coachSnapshot.bannerSeverity === 'alert'
      ? { color: '#EF4444', soft: '#FEF2F2' }
      : coachSnapshot.bannerSeverity === 'warn'
        ? { color: '#D97706', soft: '#FFFBEB' }
        : { color: '#059669', soft: '#ECFDF5' };

  const handleAddMealWithUndo: typeof store.addMeal = (meal) => {
    const created = store.addMeal(meal);
    showUndoToast(
      `已记入 ${created.name.slice(0, 14)}${created.name.length > 14 ? '…' : ''} · ${created.kcal} kcal`,
      () => store.removeMeal(created.id)
    );
    return created;
  };

  const handleRemoveMealWithUndo = (meal: (typeof today.meals)[number]) => {
    store.removeMeal(meal.id);
    showUndoToast(`已删除 ${meal.name.slice(0, 14)}`, () => store.restoreMeal(meal), '恢复');
  };

  const handleAddWaterWithUndo: typeof store.addWater = (ml, drinkType = 'water') => {
    store.addWater(ml, drinkType);
    const label = drinkType === 'tea' ? '无糖茶' : drinkType === 'coffee' ? '黑咖啡' : '饮水';
    showUndoToast(`${label} +${ml} ml`, store.undoLastWater);
  };

  const handleAddWorkoutWithUndo: typeof store.addWorkout = (
    modes,
    tags,
    minutes,
    kcal,
    intensity,
    met
  ) => {
    const created = store.addWorkout(modes, tags, minutes, kcal, intensity, met);
    showUndoToast(`已打卡 ${tags[0] || '训练'} · -${created.kcal} kcal`, () =>
      store.removeWorkout(created.id)
    );
    return created;
  };

  const handleRemoveWorkoutWithUndo = (w: (typeof today.workouts)[number]) => {
    store.removeWorkout(w.id);
    showUndoToast(`已删除 ${w.tags[0] || '训练'}`, () => store.restoreWorkout(w), '恢复');
  };

  const handlePokeCoach = () => {
    playTick(settings.soundEnabled);
    setPokeBounce(true);
    setTimeout(() => setPokeBounce(false), 360);
    const hr = new Date().getHours();
    const pGap = Math.max(0, Math.round(settings.proteinTarget - summary.protein));
    const lines =
      coachSnapshot.bannerSeverity === 'alert'
        ? ['别戳我了，先去把超标的热量走掉！', '红牌警告中，今晚停口喝水，少找借口。']
        : hr >= 21
          ? ['宵夜防线值班中，饿了就喝温水早点睡！', '管住 21 点后的嘴，明早秤上会有惊喜。']
          : pGap > 30
            ? [
                `还差 ${pGap}g 蛋白，别光戳我，去补块鸡胸肉！`,
                '想保住肌肉线条，蛋白质必须按克吃够。',
              ]
            : [
                '今天节奏稳得不错，继续保持，不许夜宵破功。',
                '耳麦随时在线，想改计划直接点右下角找我。',
              ];
    setPokeLine(lines[Math.floor(Math.random() * lines.length)]);
    setTimeout(() => setPokeLine(null), 3200);
  };

  return (
    <div className="relative z-10 min-h-dvh text-[#111318]">
      <div className="mx-auto min-h-dvh w-full max-w-[430px] px-4 pt-safe pb-nav-safe">
        {/* Clean Daylight Top Bar */}
        <header className="mb-3.5 flex items-center justify-between gap-2 pt-1">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex shrink-0 items-center rounded-full border border-black/[0.07] bg-white p-0.5 shadow-2xs">
              <button
                type="button"
                onClick={() => {
                  playTick(settings.soundEnabled);
                  setSelectedDate(shiftDate(selectedDate, -1));
                }}
                aria-label="前一天"
                className="tactile flex h-7 w-7 items-center justify-center rounded-full text-[#6B7280] hover:text-[#111318]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="whitespace-nowrap px-1.5 text-[13px] font-bold tracking-tight text-[#111318]">
                {formatDateLabel(selectedDate)}
              </span>
              <button
                type="button"
                disabled={isToday}
                onClick={() => {
                  playTick(settings.soundEnabled);
                  setSelectedDate(shiftDate(selectedDate, 1));
                }}
                aria-label="后一天"
                className={`tactile flex h-7 w-7 items-center justify-center rounded-full text-[#6B7280] ${
                  isToday ? 'opacity-25' : 'hover:text-[#111318]'
                }`}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 3-Pillar Daily Status Micro-LEDs (控卡 · 蛋白 · 喝水) */}
            <div
              className="flex items-center gap-1 rounded-full px-1 py-1.5"
              title="今日三环：热量控稳 / 蛋白保肌 / 饮水达标"
              aria-label="今日三环完成度"
            >
              <span
                className="h-1.5 w-1.5 rounded-full transition-colors duration-300"
                style={{
                  backgroundColor: pillarKcalOk ? '#10B981' : '#D1D5DB',
                  boxShadow: pillarKcalOk ? '0 0 6px rgba(16,185,129,0.6)' : 'none',
                }}
              />
              <span
                className="h-1.5 w-1.5 rounded-full transition-colors duration-300"
                style={{
                  backgroundColor: pillarProteinOk ? '#F59E0B' : '#D1D5DB',
                  boxShadow: pillarProteinOk ? '0 0 6px rgba(245,158,11,0.6)' : 'none',
                }}
              />
              <span
                className="h-1.5 w-1.5 rounded-full transition-colors duration-300"
                style={{
                  backgroundColor: pillarWaterOk ? '#0EA5E9' : '#D1D5DB',
                  boxShadow: pillarWaterOk ? '0 0 6px rgba(14,165,233,0.6)' : 'none',
                }}
              />
            </div>

            <span className="hidden truncate text-[11px] text-[#6B7280] sm:inline">
              {isToday ? `${atmosphere.greeting} · ${atmosphere.hint}` : selectedDate}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <FastingPill
              enabled={settings.fastingEnabled}
              eatStartHour={settings.eatStartHour}
              eatEndHour={settings.eatEndHour}
              soundEnabled={settings.soundEnabled}
              onUpdate={store.updateSettings}
            />
            <button
              type="button"
              onClick={() => store.updateSettings({ soundEnabled: !settings.soundEnabled })}
              aria-label="音效开关"
              className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
            >
              {settings.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </header>

        {tab === 'today' ? (
          <main className="space-y-3">
            {/* 0. Daylight Living Virtual AI Coach Presence Card */}
            <section
              className="coach-card animate-card-in relative overflow-hidden rounded-[22px] p-3"
            >
              <div className="flex items-center gap-3.5">
                <button
                  type="button"
                  onClick={handlePokeCoach}
                  aria-label="戳一戳铁律AI私教"
                  className={`tactile shrink-0 ${pokeBounce ? 'animate-pop' : ''}`}
                  title="点我互动"
                >
                  <CoachAvatar mood={coachSnapshot.bannerSeverity} size={60} />
                </button>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-bold tracking-tight text-[#111318]">
                        铁律 AI 私教
                      </span>
                      <span aria-hidden className="flex h-2.5 items-end gap-[2px] px-0.5">
                        <span
                          className="w-[2px] rounded-full"
                          style={{
                            height: '100%',
                            backgroundColor: coachLed.color,
                            animation: 'eqBar 0.9s ease-in-out infinite',
                          }}
                        />
                        <span
                          className="w-[2px] rounded-full"
                          style={{
                            height: '100%',
                            backgroundColor: coachLed.color,
                            animation: 'eqBar 0.9s ease-in-out 0.2s infinite',
                          }}
                        />
                        <span
                          className="w-[2px] rounded-full"
                          style={{
                            height: '100%',
                            backgroundColor: coachLed.color,
                            animation: 'eqBar 0.9s ease-in-out 0.4s infinite',
                          }}
                        />
                      </span>
                      <span
                        className="mono rounded-full px-1.5 py-0.5 text-[10px] font-bold"
                        style={{ color: coachLed.color, backgroundColor: coachLed.soft }}
                      >
                        {coachSnapshot.score}分
                      </span>
                    </div>
                    <span className="mono truncate text-[10px] font-medium text-[#6B7280]">
                      {coachSnapshot.timeSlotTag} · {todayPlan.dayLabel}
                    </span>
                  </div>

                  <p
                    key={pokeLine ?? 'default'}
                    className={`mt-1 text-pretty text-xs leading-[1.5] ${
                      pokeLine ? 'animate-fade-in font-semibold text-[#B45309]' : 'text-[#4B5563]'
                    }`}
                  >
                    {pokeLine ? `“${pokeLine}”` : coachSnapshot.bannerText}
                  </p>

                  <div className="mt-2 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openCoach('weekly')}
                      className="tactile flex h-8 items-center gap-1 rounded-xl bg-[#ECFDF5] px-2.5 text-xs font-semibold text-[#047857]"
                    >
                      <CalendarDays className="h-3 w-3" />
                      <span>调整计划</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openCoach('ask')}
                      className="tactile flex h-8 items-center gap-1 rounded-xl px-2.5 text-xs font-semibold text-[#4B5563]"
                    >
                      <MessageSquareText className="h-3 w-3" />
                      <span>问私教</span>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            {/* 1. Flagship Apple Health Hero Card */}
            <section
              className={`animate-card-in relative overflow-hidden rounded-[26px] p-4 ${
                today.cheatUsed ? 'brass-ticket' : 'hero-card'
              }`}
              style={{ animationDelay: '45ms' }}
            >
              <div className="relative z-10 flex items-center justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#4B5563]">
                    <span>{today.cheatUsed ? '本周 Refeed 放纵餐' : '今日还能吃'}</span>
                    {today.cheatUsed && <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />}
                    <button
                      type="button"
                      onClick={() => {
                        playTick(settings.soundEnabled);
                        setScienceOpen(true);
                      }}
                      aria-label="查看权威科学公式与文献依据"
                      className="tactile inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[11px] font-medium text-[#4B5563] hover:bg-[#ECFDF5] hover:text-[#059669]"
                    >
                      <Info className="h-2.5 w-2.5" />
                      <span>依据</span>
                    </button>
                  </div>

                  <div className="mt-1 flex items-baseline gap-1.5">
                    {today.cheatUsed ? (
                      <span className="text-3xl font-bold tracking-tight text-[#B45309]">
                        放轻松吃
                      </span>
                    ) : (
                      <>
                        <RollingNumber
                          value={summary.remainingKcal}
                          className={`mono text-[44px] leading-none font-bold tracking-tight ${
                            summary.remainingKcal < 0 ? 'text-[#EF4444]' : 'text-[#111318]'
                          }`}
                        />
                        <span className="mono text-xs font-medium text-[#6B7280]">kcal</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      playTick(settings.soundEnabled);
                      setEquivIdx((i) => (i + 1) % dormEquivalents.length);
                    }}
                    className="tactile mt-2 flex max-w-full items-center gap-1 text-left text-xs text-[#6B7280] hover:text-[#111318]"
                    title="点击切换食堂/宿舍等价食物参考"
                  >
                    <span className="truncate">
                      {dormEquivalents[equivIdx % dormEquivalents.length]}
                    </span>
                  </button>
                </div>

                {/* Precision Chronograph Dial */}
                <div className="relative flex h-[102px] w-[102px] shrink-0 items-center justify-center">
                  <svg aria-hidden="true" viewBox="0 0 104 104" className="h-[102px] w-[102px]">
                    <g>
                      {BEZEL_TICKS.map((deg) => (
                        <line
                          key={deg}
                          x1="52"
                          y1="4"
                          x2="52"
                          y2={deg % 90 === 0 ? '9' : '7'}
                          stroke={
                            deg % 90 === 0 ? 'rgba(17,19,24,0.22)' : 'rgba(17,19,24,0.08)'
                          }
                          strokeWidth={deg % 90 === 0 ? '1.5' : '1'}
                          strokeLinecap="round"
                          transform={`rotate(${deg} 52 52)`}
                        />
                      ))}
                    </g>

                    <circle
                      cx="52"
                      cy="52"
                      r={ringR}
                      fill="none"
                      stroke="#DFEDE9"
                      strokeWidth="8"
                    />
                    <circle
                      cx="52"
                      cy="52"
                      r={ringR}
                      fill="none"
                      stroke={ringColor}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringC * (1 - progress)}
                      opacity={progress > 0 ? 1 : 0}
                      transform="rotate(-90 52 52)"
                      className="transition-all duration-500 ease-out"
                    />
                    <circle
                      cx="52" cy={52 - ringR} r="2.25" fill="white"
                      opacity={progress > 0 ? 1 : 0}
                      className="origin-center transition-all duration-500 ease-out"
                      style={{ transform: `rotate(${progress * 360}deg)` }}
                    />
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="sr-only">已摄入（千卡）</span>
                    <RollingNumber
                      value={summary.kcalIn}
                      className="mono text-base font-bold leading-tight text-[#111318]"
                    />
                    <span className="mono text-[11px] text-[#596273]">/ {settings.kcalTarget}</span>
                  </div>
                </div>
              </div>

              {/* Unified Soft Light Instrument Tray */}
              <div className="relative z-10 mt-3.5 rounded-2xl bg-[#F5F6F9] p-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#374151]">蛋白质</span>
                    <span className="text-[10px] font-medium text-[#6B7280]">
                      ISSN 保肌
                    </span>
                    {proteinPct >= 100 && (
                      <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[9px] font-bold text-[#059669]">
                        ✓ 达标
                      </span>
                    )}
                  </div>
                  <span className="mono font-bold text-[#111318]">
                    <RollingNumber value={summary.protein} decimals={1} />
                    <span className="font-normal text-[#6B7280]"> / {settings.proteinTarget}g</span>
                  </span>
                </div>
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
                  <div
                    className="h-full rounded-full bg-[#10B981] transition-all duration-500"
                    style={{ width: `${proteinPct}%` }}
                  />
                  {/* 80% ISSN minimum muscle-retention milestone tick */}
                  <span
                    aria-hidden
                    title="80% 保肌底线"
                    className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white/85"
                    style={{ left: '80%' }}
                  />
                </div>

                <div className="mt-3 grid grid-cols-3 divide-x divide-black/[0.06] border-t border-black/[0.06] pt-2.5 text-center">
                  <div>
                    <div className="text-[11px] text-[#6B7280]">BMR 代谢</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[#111318]">
                      {science.bmr}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B7280]">活动消耗</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[#0284C7]">
                      +{summary.activeBurn}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B7280]">
                      {summary.netDeficit > 1000 ? '缺口过深' : '预估缺口'}
                    </div>
                    <div
                      className={`mono mt-0.5 text-sm font-semibold ${
                        summary.netDeficit > 1000 ? 'text-[#D97706]' : 'text-[#059669]'
                      }`}
                    >
                      {summary.netDeficit > 0 ? `-${summary.netDeficit}` : '—'}
                    </div>
                  </div>
                </div>
              </div>

              {today.meals.length > 0 && (
                <div className="relative z-10 mt-3 divide-y divide-black/[0.05] border-t border-black/[0.06] pt-1">
                  {today.meals.map((m) => (
                    <div key={m.id} className="flex items-center justify-between py-2 text-xs">
                      <div className="flex min-w-0 items-center gap-2 pr-2">
                        <span
                          aria-hidden
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: m.isCheat
                              ? '#F59E0B'
                              : m.protein >= 25
                                ? '#10B981'
                                : '#94A3B8',
                          }}
                        />
                        <span className="mono text-[10px] text-[#9CA3AF]">{m.time}</span>
                        <span className="truncate font-medium text-[#111318]">{m.name}</span>
                      </div>
                      <div className="mono flex shrink-0 items-center gap-2">
                        {m.isCheat ? (
                          <span className="font-semibold text-[#D97706]">Refeed ✨</span>
                        ) : (
                          <span className="text-[#6B7280]">
                            <strong className="font-bold text-[#111318]">{m.kcal}</strong> ·{' '}
                            {m.protein}g
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemoveMealWithUndo(m)}
                          aria-label="删除餐食"
                          className="text-[#9CA3AF] hover:text-[#EF4444]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* 2. 60fps Daylight Crystal Water Wave Card */}
            <WaterWaveCard
              waterMl={summary.waterMl}
              targetMl={settings.waterTarget}
              hasLogs={today.waterLogs.length > 0}
              soundEnabled={settings.soundEnabled}
              onAdd={handleAddWaterWithUndo}
              onUndo={() => {
                store.undoLastWater();
                // Only dismiss the toast for this day's water, preserving other undo actions.
                if (undoToast?.onUndo === store.undoLastWater) setUndoToast(null);
              }}
            />

            {/* 3. Physical Notched 7-Day Refeed Ticket */}
            <CheatMealStrip
              stamps={cheatStatus.stamps}
              cycle={cheatStatus.cycle}
              unlocked={cheatStatus.unlocked}
              activeToday={cheatStatus.activeToday}
              daysLeft={cheatStatus.daysLeft}
              soundEnabled={settings.soundEnabled}
              onActivate={() => store.activateCheatMeal()}
              onCancel={store.cancelCheatMeal}
            />

            {/* 4. Pro 3-Mode Combinable Workout Card */}
            <WorkoutCard
              weightKg={latestWeight}
              steps={today.steps}
              stepsTarget={settings.stepsTarget}
              workouts={today.workouts}
              soundEnabled={settings.soundEnabled}
              onSetSteps={store.setSteps}
              onAddWorkout={handleAddWorkoutWithUndo}
              onRemoveWorkout={(id) => {
                const target = today.workouts.find((w) => w.id === id);
                if (target) handleRemoveWorkoutWithUndo(target);
              }}
            />
          </main>
        ) : (
          <TrendsTab
            weights={state.weights}
            days={state.days}
            settings={settings}
            science={science}
            weeklyStats={weeklyStats}
            needsBackup={needsBackup}
            onLogWeight={store.logWeight}
            onUpdateSettings={store.updateSettings}
            onApplyScienceTargets={store.applyScienceTargets}
            onExportJson={store.exportJson}
            onImportJson={store.importJson}
            onCopyMarkdownRow={store.getTodayMarkdownRow}
            onResetForFreshStart={store.resetForFreshStart}
          />
        )}
      </div>

      {/* Tactile 3.5s Undo Toast above Floating Dock */}
      {undoToast && (
        <div
          className="animate-pop fixed inset-x-0 z-50 mx-auto flex max-w-[430px] justify-center px-5 pointer-events-none"
          style={{ bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="pointer-events-auto flex items-center gap-3 rounded-full bg-[#111318] py-2 pl-4 pr-2 text-xs text-white shadow-[0_12px_28px_rgba(17,19,24,0.28)]">
            <span role="status" className="max-w-[220px] truncate font-medium">{undoToast.message}</span>
            <button
              type="button"
              onClick={() => {
                playTick(settings.soundEnabled);
                undoToast.onUndo();
                setUndoToast(null);
              }}
              className="tactile flex shrink-0 items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-xs font-semibold text-[#34D399] hover:bg-white/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{undoToast.actionLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Frosted Daylight Floating Dock */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[430px] px-4 pt-2">
        <div className="flex items-center justify-between gap-1 rounded-full border border-black/[0.05] bg-white/95 p-1.5 shadow-[0_4px_24px_rgba(17,19,24,0.12)] backdrop-blur-2xl">
          <button
            type="button"
            onClick={() => {
              playTick(settings.soundEnabled);
              setTab('today');
            }}
            aria-current={tab === 'today' ? 'page' : undefined}
            className={`tactile flex h-11 flex-1 items-center justify-center gap-1 rounded-full text-[13px] font-semibold ${
              tab === 'today' ? 'bg-[#E7F8F1] text-[#047857]' : 'text-[#596273]'
            }`}
          >
            <Activity className={`h-4 w-4 ${tab === 'today' ? 'text-[#10B981]' : ''}`} />
            <span>今日</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playTick(settings.soundEnabled);
              setMealSheetOpen(true);
            }}
            className="tactile flex h-11 items-center justify-center gap-1 rounded-full bg-[#111318] px-4 text-[13px] font-bold text-white"
          >
            <Plus className="h-4 w-4 stroke-[2.5]" />
            <span>记餐</span>
          </button>

          <button
            type="button"
            onClick={() => openCoach('weekly')}
            className="tactile flex h-11 flex-1 items-center justify-center gap-1 rounded-full text-[13px] font-semibold text-[#596273]"
          >
            <MessageSquareText className="h-4 w-4" />
            <span>私教</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playTick(settings.soundEnabled);
              setTab('trends');
            }}
            aria-current={tab === 'trends' ? 'page' : undefined}
            className={`tactile relative flex h-11 flex-1 items-center justify-center gap-1 rounded-full text-[13px] font-semibold ${
              tab === 'trends' ? 'bg-[#E7F8F1] text-[#047857]' : 'text-[#596273]'
            }`}
          >
            <TrendingDown className={`h-4 w-4 ${tab === 'trends' ? 'text-[#10B981]' : ''}`} />
            <span>趋势</span>
            {needsBackup && (
              <span className="absolute top-2.5 right-3.5 h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
            )}
          </button>
        </div>
      </nav>

      <MealSheet
        open={mealSheetOpen}
        presets={state.presets}
        recentMeals={recentMeals}
        memory={memory}
        settings={settings}
        soundEnabled={settings.soundEnabled}
        onClose={() => setMealSheetOpen(false)}
        onUpdateSettings={store.updateSettings}
        onLogMeal={handleAddMealWithUndo}
        onAddPreset={store.addPreset}
      />

      <CoachSheet
        open={coachOpen}
        initialTab={coachInitTab}
        snapshot={coachSnapshot}
        coachInput={coachInput}
        activePlan={state.activePlan}
        settings={settings}
        onClose={() => setCoachOpen(false)}
        onUpdateSettings={store.updateSettings}
        onApplyPlanPatch={store.applyPlanPatch}
        onQuickWater={(ml) => handleAddWaterWithUndo(ml, 'water')}
        onOpenMeal={() => setMealSheetOpen(true)}
        onUndoReview={store.undoReview}
      />
      <ScienceModal
        open={scienceOpen}
        weightKg={latestWeight}
        settings={settings}
        science={science}
        onClose={() => setScienceOpen(false)}
      />
    </div>
  );
}
