import { AiTestButton, AiTestPage } from './components/AiTest';
import { TrialMode } from './trialMode';
import { BottomSheet } from './components/BottomSheet';
import { MealEditForm } from './components/MealEditForm';
import { newestMeals } from './utils/diary';
import { Journal, ProfileSetup } from './components/ProfileSetup';
import { scenes } from './utils/plans';
import type { Scene, DayScheduleItem } from './types';
import { useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  Utensils,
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
import { TodayCoach } from './components/TodayCoach';
import { CoachSheet, type CoachTab } from './components/CoachSheet';
import { PhotoMealPanel } from './components/PhotoMealPanel';
import type { MealEntry } from './types';
import { MealSheet } from './components/MealSheet';
import { RollingNumber } from './components/RollingNumber';
import { ScienceModal } from './components/ScienceModal';
import { TrendsTab } from './components/TrendsTab';
import { WaterWaveCard } from './components/WaterWaveCard';
import { WorkoutCard } from './components/WorkoutCard';
import { getTimeAtmosphere } from './data/presets';
import { getLocalDateStr, useFitStore } from './store/useFitStore';
import { evaluateStrictCoach, getTodaySchedule } from './utils/coach';
import { reviewPlan } from './utils/adaptiveCoach';
import { diarySuggestions } from './utils/mealMemory';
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

type Entry='normal'|'trial'|'setup';

export default function App() {
  const [entry,setEntry]=useState<Entry>(()=>new URLSearchParams(location.search).get('demo')==='1'?'trial':'normal');
  function enter(next:Entry){
    const url=new URL(location.href);
    if(next==='trial')url.searchParams.set('demo','1');
    else url.searchParams.delete('demo');
    history.replaceState(history.state,'',url);
    setEntry(next);
    window.scrollTo(0,0);
  }
  if(new URLSearchParams(location.search).get('ai')==='1')return <AiTestPage/>;
  const trial=entry==='trial';
  return <TrialMode.Provider value={trial}>
    <FitApp key={entry} trial={trial} setup={entry==='setup'} enter={enter}/>
  </TrialMode.Provider>;
}

function FitApp({trial,setup,enter}:{trial:boolean;setup:boolean;enter:(mode:Entry)=>void}){
  const store = useFitStore(trial);
  const [tab, setTab] = useState<MainTab>('today');
  const [auditDate,setAuditDate]=useState<string>();
  const [energyOpen, setEnergyOpen] = useState(false);
  const [sceneOpen, setSceneOpen] = useState(false);
  const [glance, setGlance] = useState(false);
  const [editingMeal, setEditingMeal] = useState<MealEntry | null>(null);
  const [mealTime, setMealTime] = useState('');
  const [mealSheetOpen, setMealSheetOpen] = useState(false);
  const [prepared,setPrepared]=useState<{key:string;session:DayScheduleItem}|null>(null);
  const [coachOpen, setCoachOpen] = useState(false);
  const [scienceOpen, setScienceOpen] = useState(false);
  const [configuring, configure] = useState(setup);
  const [coachInitTab, setCoachInitTab] = useState<CoachTab>('plan');
  const [undoToast, setUndoToast] = useState<{
    serial: number; date:string;
    message: string;
    actionLabel: string;
    onUndo: () => void;
  } | null>(null);
  const undoSerial = useRef(0);
  const undoTimerRef = useRef<number | null>(null);

  const showUndoToast = (message: string, onUndo: () => void, actionLabel = '撤销') => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndoToast({ serial:++undoSerial.current, date:store.selectedDate, message, actionLabel, onUndo });
    undoTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      undoTimerRef.current = null;
    }, 5000);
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
  const mealLog = useMemo(() => newestMeals(today.meals), [today.meals]);

  function changeDay(date:string){
    setAuditDate(undefined);
    setSelectedDate(date);
  }

  function showDiary(date:string,audit=false){
    setCoachOpen(false);
    setAuditDate(audit?date:undefined);
    setSelectedDate(date);
    setTab('today');
    requestAnimationFrame(()=>{
      const log=document.getElementById(audit?'meal-audit':'meal-log');
      if(log)log.scrollIntoView({block:'center'});
      else window.scrollTo({top:0});
    });
  }

  // Keep the selected diary day while the editor is open, including across midnight.
  function openMeal(entry?: MealEntry) {
    store.holdSelectedDate();
    if (entry) {
      setMealTime(entry.time);
      setEditingMeal(entry);
    } else setMealSheetOpen(true);
  }
  function closeMeal() {
    setMealSheetOpen(false);
    setEditingMeal(null);
    setSelectedDate(selectedDate);
  }

  const openCoach = (targetTab: CoachTab) => {
    playTick(settings.soundEnabled);
    setCoachInitTab(targetTab);
    setCoachOpen(true);
  };

  const isToday = selectedDate === store.liveDate;
  const atmosphere = getTimeAtmosphere(store.hour);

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
  const pendingAmount=today.meals.some(m=>!m.demo && !m.isCheat && m.parts?.some(p=>p.uncertain));
  const onlyBrief=!!today.brief && !today.meals.some(m=>!m.demo&&!m.isCheat);
  const auditing=auditDate===selectedDate && !isToday;
  const partialDay=pendingAmount || today.dietLog==='漏记' || (auditing && !today.dietLog);
  const pillarKcalOk = !pendingAmount && today.dietLog==='完整' && !today.cheatUsed && summary.kcalIn>=science.safeKcalMin && summary.remainingKcal>=0;
  const pillarProteinOk = summary.protein >= settings.proteinTarget * 0.85;
  const pillarWaterOk = summary.waterMl >= settings.waterTarget;

  const reviewDate = store.liveDate;
  const maintenanceKcal=science.tdee;
  const floor = science.safeKcalMin;
  const review = useMemo(() => reviewPlan(state, reviewDate, floor, maintenanceKcal, science.recommendedKcal),
    [state, reviewDate, floor, maintenanceKcal, science.recommendedKcal]);
  const coachInput = useMemo(
    () => ({
      today,
      settings,
      science,
      latestWeight,
      review,
      mealPlan: state.activePlan.mealPlan, schedule: isToday?review.training.week:state.activePlan.weekSchedule,
      isToday, hour: store.hour,
      summary,
      weeklyStats,
      cheatStatus,
    }),
    [today, settings, science, latestWeight, review, state.activePlan, isToday, store.hour, summary, weeklyStats, cheatStatus]
  );

  const coachSnapshot = useMemo(() => evaluateStrictCoach(coachInput), [coachInput]);
  const todayPlan = useMemo(
    () => getTodaySchedule(coachInput.schedule, selectedDate),
    [coachInput.schedule, selectedDate]
  );

  const workoutKey=[selectedDate,settings.scene,settings.excludedMoves?.join(','),settings.dumbbell,today.sore,today.poorSleep,todayPlan.item?.minutes,todayPlan.item?.title].join('-');
  const workout=prepared?.key===workoutKey && !review.journey.recover ? prepared.session : todayPlan.item;
  const {memory,recentMeals}=useMemo(()=>diarySuggestions(state.days,selectedDate,settings.ignoreHistory),
    [state.days,selectedDate,settings.ignoreHistory]);

  const handleAddMealWithUndo: typeof store.addMeal = (meal) => {
    const created = store.addMeal(meal);
    showUndoToast(
      created.demo?'示例已保存 · 不计入热量':`已记入 ${created.name.slice(0, 14)}${created.name.length > 14 ? '…' : ''} · ${created.kcal} kcal`,
      () => store.undoMealChange(created.id)
    );
    return created;
  };

  const saveMeal = (changes: Partial<MealEntry>) => {
    if (!editingMeal) return;
    const next = { ...editingMeal, ...changes, time: mealTime || editingMeal.time };
    if (JSON.stringify(next) !== JSON.stringify(editingMeal)) {
      store.editMeal(next);
      showUndoToast('已修改餐食', () => store.undoMealChange(editingMeal.id));
    }
    closeMeal();
  };

  const handleRemoveMealWithUndo = (meal: (typeof today.meals)[number]) => {
    store.removeMeal(meal.id);
    showUndoToast(`已删除 ${meal.name.slice(0, 14)}`, () => store.undoMealChange(meal.id), '恢复');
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
    met, lifts, effort
  ) => {
    const created = store.addWorkout(modes, tags, minutes, kcal, intensity, met, lifts, effort);
    showUndoToast(effort==='吃力'?'训练已记 · 今天先恢复':`已练 ${created.minutes} 分钟 · 消耗约 ${created.kcal} kcal`, () =>
      store.undoWorkout(created.id)
    );
    return created;
  };

  const handleRemoveWorkoutWithUndo = (w: (typeof today.workouts)[number]) => {
    store.removeWorkout(w.id);
    showUndoToast(`已删除 ${w.tags[0] || '训练'}`, () => store.restoreWorkout(w.id), '恢复');
  };

  function followCoach(){
    const action=coachSnapshot.focus.action;
    if(action==='today')return changeDay(store.liveDate);
    if(action==='meal')return openMeal();
    if(action==='resume'){document.getElementById('guided-session')?.click();return}
    if(action==='check'){
      const pending=today.meals.find(m=>!m.demo&&!m.isCheat&&m.parts?.some(p=>p.uncertain));
      if(pending){openMeal(pending);return}
      document.getElementById('meal-log')?.scrollIntoView({
        behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'center'});
      return;
    }
    openCoach(action==='review'?'weekly':'plan');
  }

  if(trial && latestWeight < 18.5 * (settings.heightCm/100)**2)
    return <main className="mx-auto max-w-sm px-5 pt-safe">
      <p className="my-6">示例体重已超出计划适用范围，体验建议已暂停。</p>
      <button className="apple-btn-primary w-full rounded-2xl" onClick={()=>location.reload()}>重置体验</button>
      <button className="mt-3 w-full" onClick={()=>enter('normal')}>退出体验</button>
    </main>;
  if (!settings.profileMode || configuring) return <ProfileSetup preview={()=>enter('trial')} store={store} close={() => configure(false)}/>;
  if (settings.profileMode !== 'guided' || latestWeight < 18.5 * (settings.heightCm/100)**2) return <Journal preview={()=>enter('trial')} store={store} edit={()=>configure(true)}/>;

  const dietChoices=!today.brief && !today.cheatUsed && today.meals.some(m=>!m.demo) &&
    (['完整','漏记'] as const).map(v=><button key={v} className="fit-choice min-h-10 rounded-xl bg-slate-50 px-3 aria-pressed:bg-emerald-100 aria-pressed:text-emerald-900" aria-pressed={today.dietLog===v}
      onClick={()=>store.checkIn({dietLog:today.dietLog===v?undefined:v})}>{v==='完整'?'记全了':'有漏记'}</button>);

  return (
    <div className="relative z-10 min-h-dvh text-[#111318]" data-light={atmosphere.greeting}>
      <div className="mx-auto min-h-dvh w-full max-w-[430px] px-4 pt-safe pb-nav-safe">
        {trial && <aside aria-label="体验模式" className="fit-arrive mb-2 flex items-center gap-1 rounded-2xl bg-emerald-50 px-2 text-xs text-emerald-900">
          <div className="mr-auto py-1.5 pl-1">
            <strong>体验模式<span className="max-[355px]:hidden"> · 示例数据</span></strong>
            <p className="mt-0.5 text-[11px]">示例不保存</p>
          </div>
          <AiTestButton/>
          <button className="shrink-0 rounded-full px-2" onClick={()=>enter('normal')}>退出</button>
          <button className="apple-btn-tinted shrink-0 rounded-full px-3 font-semibold" onClick={()=>enter('setup')}>正式使用</button>
        </aside>}
        {/* Clean Daylight Top Bar */}
        <header className="fit-header mb-3.5 flex items-center justify-between gap-2 pt-1">
          <div className="flex min-w-0 items-center gap-2">
            <div className="apple-glass-pill flex h-10 shrink-0 items-center rounded-full">
              <button
                type="button"
                onClick={() => {
                  playTick(settings.soundEnabled);
                  changeDay(shiftDate(selectedDate, -1));
                }}
                aria-label="前一天"
                className="tactile flex h-9 w-9 items-center justify-center rounded-full text-[#6B7280] hover:text-[#111318]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button type="button" key={selectedDate} disabled={isToday}
                aria-label={isToday ? '今天' : formatDateLabel(selectedDate) + '，点按回到今天'}
                onClick={() => { playTick(settings.soundEnabled); changeDay(getLocalDateStr()); }}
                className="fit-arrive whitespace-nowrap px-1.5 text-[13px] font-bold tracking-tight text-[#047857] disabled:text-[#111318]">
                {formatDateLabel(selectedDate)}
              </button>
              <button
                type="button"
                disabled={isToday}
                onClick={() => {
                  playTick(settings.soundEnabled);
                  changeDay(shiftDate(selectedDate, 1));
                }}
                aria-label="后一天"
                className={`tactile flex h-9 w-9 items-center justify-center rounded-full text-[#6B7280] ${
                  isToday ? 'opacity-25' : 'hover:text-[#111318]'
                }`}
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* 3-Pillar Daily Status Micro-LEDs (控卡 · 蛋白 · 喝水) */}
            <button type="button" onClick={() => setGlance(!glance)} aria-expanded={glance}
              className="apple-glass-pill flex shrink-0 size-10 items-center justify-center gap-1 rounded-full"
              title="今日三环：热量控稳 / 蛋白保肌 / 饮水达标"
              aria-haspopup="dialog" aria-label={isToday?'今日三环完成度':formatDateLabel(selectedDate)+'三环完成度'}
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
            </button>
            {glance && (
              <BottomSheet label="记录进度" onClose={()=>setGlance(false)}>
                <div className="px-5 pb-4">
                  <div className="flex items-center justify-between text-sm font-semibold">
                    <span>{formatDateLabel(selectedDate)} · 记录进度</span>
                    <button type="button" className="apple-btn-tinted rounded-full px-4 text-xs" onClick={()=>setGlance(false)}>收起</button>
                  </div>
                  {([
                    ['热量', summary.kcalIn, settings.kcalTarget, 'kcal', '#10B981'],
                    ['蛋白质', summary.protein, settings.proteinTarget, 'g', '#F59E0B'],
                    ['喝水', summary.waterMl, settings.waterTarget, 'ml', '#0EA5E9'],
                  ] as const).map(([label,value,goal,unit,color],i) => (
                    <div key={label} className="mt-2.5 flex items-center gap-2 text-xs">
                      <span className="w-10">{label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#EDF0F4]">
                        <div className="fit-grow h-full rounded-full" style={{ backgroundColor: color,
                          width: Math.min(100, value / Math.max(1,goal) * 100) + '%', animationDelay: i * 55 + 'ms' }} />
                      </div>
                      <span className="w-28 text-right text-[11px] tabular-nums text-[#596273]"><strong className="text-[#111318]">{value}</strong> / {goal} {unit}</span>
                    </div>
                  ))}
                </div>
              </BottomSheet>
            )}

            <span className="hidden truncate text-[11px] text-[#6B7280] sm:inline">
              {isToday ? `${atmosphere.greeting} · ${atmosphere.hint}` : selectedDate}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button aria-label="切换生活场景" aria-description={scenes[settings.scene ?? 'home']} aria-haspopup="dialog" aria-expanded={sceneOpen}
              className="scene-toggle apple-glass-pill flex h-10 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-emerald-800"
              onClick={()=>setSceneOpen(true)}>
              <span className="max-[370px]:hidden">{scenes[settings.scene ?? 'home']}</span>
              <span className="min-[370px]:hidden">{settings.scene==='home'||!settings.scene?'居家':scenes[settings.scene]}</span>
              <ChevronDown size={14}/>
            </button>
            {sceneOpen && <BottomSheet label="切换生活场景" onClose={()=>setSceneOpen(false)}>
              <div className="pb-safe px-5">
                <h2 className="mb-3 text-base font-bold">切换生活场景</h2>
                {Object.entries(scenes).map(([key,label])=><button key={key}
                  aria-pressed={key===settings.scene}
                  className="mb-1 flex h-12 w-full items-center justify-between rounded-2xl px-4 text-sm font-semibold aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800"
                  onClick={()=>{
                    setSceneOpen(false);
                    if(key===settings.scene)return;
                    store.applyPlanPatch({scene:key as Scene});
                    openCoach('blueprint');
                  }}>{label}{key===settings.scene && <span className="text-xs">当前</span>}</button>)}
              </div>
            </BottomSheet>}
            <button
              type="button"
              onClick={() => store.updateSettings({ soundEnabled: !settings.soundEnabled })}
              aria-label="音效开关"
              aria-pressed={settings.soundEnabled} className="apple-glass-pill flex h-10 w-10 items-center justify-center rounded-full text-[#6B7280]"
            >
              {settings.soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
              ) : (
                <VolumeX className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </header>

        {store.saveError && <p role="alert" className="mb-2 text-sm text-red-700">本机保存失败，请先在趋势页导出备份。</p>}
        {tab === 'today' ? (
          <main className="space-y-3.5">
            {auditing ? (
              <section id="meal-audit" className="fit-arrive rounded-[24px] bg-white p-4">
                <div className="flex items-center justify-between text-sm font-bold">
                  <h2>{selectedDate.slice(5)} · 饮食核对</h2>
                  <button className="rounded-full px-2 text-xs text-emerald-800" onClick={()=>{
                    changeDay(getLocalDateStr());
                    window.scrollTo(0,0);
                    openCoach('weekly');
                  }}>返回复盘</button>
                </div>
                <p role="status" className="mb-2 text-xs leading-5 text-slate-600">
                  {today.dietLog==='漏记'?'已保留记录，这天不参与热量校准。':pendingAmount?'点开标有待核量的餐食，核对每项份量。':today.dietLog==='完整'?'已确认记全，返回复盘查看更新。':'核对下方明细。记得的可以补上，想不起来就选「有漏记」。'}
                </p>
                <div className="flex gap-2 text-xs">
                  <button className="apple-btn-tinted flex-1 rounded-xl font-bold" onClick={()=>openMeal()}>补记这一天</button>
                  {dietChoices}
                </div>
              </section>
            ) : <TodayCoach key={'coach-'+selectedDate} input={coachInput} snapshot={coachSnapshot} act={followCoach}
              review={()=>openCoach(coachSnapshot.focus.action==='review'?'plan':'weekly')}
              check={store.checkIn} feel={store.setFeeling}/>}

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
                    <span>{today.cheatUsed?'本周弹性餐':onlyBrief?(isToday?'今天已简记':'当日已简记'):today.brief?'明细热量 · 不含简记':pendingAmount?'待核量 · 已记估算':partialDay?'仅已记热量':summary.remainingKcal<0?'超出参考预算':isToday?'今日剩余预算':'当日剩余预算'}</span>
                    {today.cheatUsed && <Sparkles className="h-3.5 w-3.5 text-[#F59E0B]" />}
                    <button
                      type="button"
                      onClick={() => {
                        playTick(settings.soundEnabled);
                        setScienceOpen(true);
                      }}
                      aria-label="查看估算方法与资料来源"
                      className="tactile -my-3 inline-flex shrink-0 items-center whitespace-nowrap gap-0.5 px-1.5 py-0.5 text-[11px] font-medium text-[#4B5563] hover:bg-[#ECFDF5] hover:text-[#059669]"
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
                    ) : onlyBrief ? (
                      <b className="text-2xl">{today.brief?.kcal?'约 '+today.brief.kcal+' kcal':'份量未知'}</b>
                    ) : (
                      <>
                        <RollingNumber
                          value={partialDay?summary.kcalIn:Math.abs(summary.remainingKcal)}
                          className={`mono text-[46px] leading-none font-bold tracking-[-0.04em] ${
                            summary.remainingKcal < 0 ? 'text-[#EF4444]' : 'text-[#111318]'
                          }`}
                        />
                        <span className="mono text-xs font-medium text-[#6B7280]">kcal</span>
                      </>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => openCoach('blueprint')}
                    className="tactile mt-2 inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-50 px-3 text-xs font-semibold text-emerald-800">
                    <Utensils size={14}/>参考餐单<ChevronRight size={13}/>
                  </button>
                </div>

                {/* Precision Chronograph Dial */}
                <div className="relative flex h-[110px] w-[110px] shrink-0 items-center justify-center">
                  <svg aria-hidden="true" viewBox="0 0 104 104" className="h-[110px] w-[110px]">
                    <defs>
                      <linearGradient id="energy-stroke" x1="0" y1="0" x2="1" y2="1">
                        <stop stopColor="#047857"/><stop offset="1" stopColor="#34D399"/>
                      </linearGradient>
                    </defs>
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
                      strokeWidth="9"
                    />
                    <circle
                      cx="52"
                      cy="52"
                      r={ringR}
                      fill="none"
                      stroke={ringColor === "#10B981" ? "url(#energy-stroke)" : ringColor}
                      strokeWidth="9"
                      strokeLinecap="round"
                      strokeDasharray={ringC}
                      strokeDashoffset={ringC * (1 - progress)}
                      opacity={progress > 0 ? 1 : 0}
                      transform="rotate(-90 52 52)"
                      className={`transition-all duration-500 ease-out ${ringColor === '#10B981' ? 'energy-glow' : ''}`}
                    />
                    <circle
                      cx="52" cy={52 - ringR} r="2.25" fill="white"
                      opacity={progress > 0 ? 1 : 0}
                      className="origin-center transition-all duration-500 ease-out"
                      style={{ transform: `rotate(${progress * 360}deg)` }}
                    />
                  </svg>

                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-[10px] font-medium text-[#596273]">{partialDay?'个人目标':'已记录'}</span>
                    <RollingNumber
                      value={partialDay?settings.kcalTarget:summary.kcalIn}
                      className="mono text-base font-bold leading-tight text-[#111318]"
                    />
                    <span className="mono text-[11px] text-[#596273]">{partialDay?'kcal':'/ '+settings.kcalTarget}</span>
                  </div>
                </div>
              </div>

              {/* Unified Soft Light Instrument Tray */}
              <div className="relative z-10 mt-3 rounded-[18px] bg-[#F5F7F9] px-3 pb-2 pt-3">
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#374151]">蛋白质</span>
                    <span className="text-[10px] font-medium text-[#6B7280]">
                      {partialDay||today.cheatUsed?'仅已记':proteinPct < 100 ? "还差 "+Math.ceil(settings.proteinTarget-summary.protein)+"g" : ""}
                    </span>
                    {proteinPct >= 100 && !partialDay && !today.cheatUsed && (
                      <span className="rounded-full bg-[#ECFDF5] px-1.5 py-0.5 text-[9px] font-bold text-[#059669]">
                        ✓ 达标
                      </span>
                    )}
                  </div>
                  <span className="mono font-bold text-[#111318]">
                    {onlyBrief?'—':<RollingNumber value={summary.protein} decimals={1} />}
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
                    title="目标进度 80%"
                    className="pointer-events-none absolute top-0 bottom-0 w-[1.5px] bg-white/85"
                    style={{ left: '80%' }}
                  />
                </div>

                <button type="button" aria-expanded={energyOpen} aria-controls="energy-detail"
                  className="mt-1 flex min-h-9 w-full items-center justify-between text-xs text-slate-600"
                  onClick={()=>{playTick(settings.soundEnabled);setEnergyOpen(!energyOpen)}}>
                  <span className="flex items-center gap-1.5"><Activity size={15} className="text-sky-600"/>活动消耗
                    <b className="mono text-slate-900">{summary.activeBurn} kcal</b></span>
                  <span className="flex items-center gap-1">消耗明细<ChevronDown size={15} className={energyOpen?'rotate-180 transition-transform':'transition-transform'}/></span>
                </button>
                <div id="energy-detail" className="energy-detail" aria-hidden={!energyOpen}>
                <div className="min-h-0 overflow-hidden"><div className="grid grid-cols-3 divide-x divide-black/[0.06] border-t border-black/[0.06] py-2.5 text-center">
                  <div>
                    <div className="text-[11px] text-[#6B7280]">静息估算</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[#111318]">
                      {science.bmr}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B7280]">训练估算</div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[#0284C7]">
                      {summary.workoutKcal}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-[#6B7280]">
                      估算日消耗
                    </div>
                    <div className="mono mt-0.5 text-sm font-semibold text-[#059669]">
                      {science.tdee}
                    </div>
                  </div>
                </div>
                <p className="pb-1 text-[11px] leading-4 text-slate-500">活动消耗取步行和训练估算中的较高值。全天估算已包含活动，不重复相加。</p>
                </div></div>
              </div>

              {today.brief && <button type="button" onClick={()=>openMeal()} className="fit-arrive mt-2 flex min-h-11 w-full items-center justify-between rounded-xl bg-amber-50 px-3 text-left text-xs text-amber-900">
                <b>简记 · {today.brief.label}</b><span>{today.brief.kcal?'另约 '+today.brief.kcal+' kcal':'份量未知'} · 修改 ›</span>
              </button>}
              {today.meals.length > 0 && (
                <div id="meal-log" className="relative z-10 mt-1.5 -mb-1.5 divide-y divide-black/[0.05]">
                  {mealLog.map((m) => (
                    <div key={m.id} className="fit-arrive flex items-center justify-between py-1 text-xs">
                      <button type="button" disabled={m.isCheat} aria-label={'编辑餐食 ' + m.name}
                        onClick={() => { openMeal(m); }}
                        className="tactile flex min-h-11 min-w-0 flex-1 items-center gap-2 py-1.5 pr-2 text-left">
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
                        <span className="mono text-[11px] text-slate-500">{m.time}</span>
                        <span className="truncate font-medium text-[#111318]">{m.demo?'示例 · 不计入 ':m.parts?.some(p=>p.uncertain)?'待核量 · ':''}{m.name}</span>
                        {!m.isCheat && <ChevronRight className="h-3 w-3 shrink-0 text-gray-400" />}
                      </button>
                      <div className="mono flex shrink-0 items-center gap-2">
                        {m.isCheat ? (
                          <span className="font-semibold text-[#D97706]">弹性餐 ✨</span>
                        ) : (
                          <span className="text-[#6B7280]">
                            <strong className="font-bold text-[#111318]">{m.kcal}</strong> ·{' '}
                            {m.protein}g
                          </span>
                        )}
                        {!m.isCheat && <button
                          type="button"
                          onClick={() => handleRemoveMealWithUndo(m)}
                          aria-label={"删除餐食 "+m.name}
                          className="tactile -mx-2 grid size-10 place-items-center rounded-full text-slate-400 active:bg-rose-50 active:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>}
                      </div>
                    </div>
                  ))}
                  {today.meals.some(m=>!m.demo&&!m.isCheat) && <details className="group text-[11px] text-slate-600">
                    <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between">
                      <span>吃完感觉如何？</span><span className="text-emerald-800">{mealLog.find(m=>!m.demo&&!m.isCheat)?.fullness??'选填'} ›</span>
                    </summary>
                    {mealLog.filter(m=>!m.demo&&!m.isCheat).map(m=><div key={m.id} className="fit-arrive flex items-center gap-1 pb-1">
                      <span className="flex-1 truncate">{m.time} {m.name}</span>
                      {(['还饿','刚好','有点撑'] as const).map(v=><button type="button" key={v} className="fit-choice min-h-10 shrink-0 rounded-xl bg-slate-50 px-2 aria-pressed:bg-emerald-700 aria-pressed:text-white" aria-pressed={m.fullness===v} onClick={()=>store.rateMeal(m.id,m.fullness===v?undefined:v)}>{v}</button>)}
                    </div>)}
                  </details>}
                  {!auditing && dietChoices && <div className="flex items-center gap-2 py-1 text-[11px] text-slate-500">
                    <span className="mr-auto" role="status">{today.dietLog==='漏记'?'不参与饮食校准':pendingAmount?'点餐食核对份量':today.dietLog?'已记全 · 修改后需再确认':isToday?'全天饮食记全了吗？':selectedDate.slice(5)+' 饮食记全了吗？'}</span>
                    {dietChoices}
                  </div>}
                </div>
              )}
            </section>

            {/* 2. 60fps Daylight Crystal Water Wave Card */}
            <WaterWaveCard
              waterMl={summary.waterMl}
              targetMl={settings.waterTarget}
              key={'water-'+selectedDate} logs={today.waterLogs}
              soundEnabled={settings.soundEnabled}
              onAdd={handleAddWaterWithUndo}
              onRemove={log=>{
                store.removeWater(log.id);
                showUndoToast(`已删除 ${log.time || ''} · ${log.ml ?? log.effectiveMl} ml`,()=>store.restoreWater(log.id),'恢复');
              }}
              onShowLogs={()=>setUndoToast(prev=>prev?.onUndo===store.undoLastWater ? null : prev)}
              onUndo={() => {
                store.undoLastWater();
                // Only dismiss the toast for this day's water, preserving other undo actions.
                if (undoToast?.onUndo === store.undoLastWater) setUndoToast(null);
              }}
            />

            {/* 3. Physical Notched 7-Day 弹性餐 Ticket */}
            <CheatMealStrip
              stamps={cheatStatus.stamps}
              cycle={cheatStatus.cycle}
              unlocked={cheatStatus.unlocked} blocked={cheatStatus.blocked} onRecord={()=>openMeal()}
              activeToday={cheatStatus.activeToday}
              daysLeft={cheatStatus.daysLeft}
              soundEnabled={settings.soundEnabled}
              onActivate={() => store.activateCheatMeal()}
              onCancel={store.cancelCheatMeal}
            />

            {/* 4. Pro 3-Mode Combinable Workout Card */}
            <div id="workout-start" className="relative -mb-3 scroll-mt-4"/>
            <WorkoutCard
              trainingOptions={review.training} sore={today.sore} poorSleep={today.poorSleep}
              isToday={isToday} progress={review.strength} regular={settings.experience==='regular'}
              draft={today.strengthDraft} onDraft={store.setStrengthDraft}
              date={selectedDate}
              weightKg={isToday?latestWeight:state.weights.findLast(w=>w.date<=selectedDate)?.kg??settings.startWeight}
              steps={today.steps}
              stepsTarget={settings.stepsTarget}
              recoveryDay={isToday && (!!review.training.draftNotice || (!today.strengthDraft && !!workout?.note && !workout.minutes))}
              plan={workout}
              key={[workoutKey,workout?.minutes,workout?.title].join('-')}
              workouts={today.workouts}
              history={Object.keys(state.days).filter(date => date <= selectedDate).sort().reverse().flatMap(date => state.days[date].workouts)}
              onEditWorkout={entry => {
                const prev = today.workouts.find(w => w.id === entry.id);
                if (!prev) return;
                store.editWorkout(entry);
                showUndoToast('已修改训练', () => store.editWorkout(prev));
              }}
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
          <TrendsTab liveDate={store.liveDate} selectedDate={selectedDate} onDay={date=>showDiary(date)} onProfile={()=>trial?enter('setup'):configure(true)}
            weights={state.weights}
            review={review}
            onReview={() => openCoach('weekly')}
            recovery={store.recovery}
            settings={settings}
            science={science}
            needsBackup={needsBackup}
            onLogWeight={store.logWeight}
            onUpdateSettings={store.updateSettings}
            onApplyScienceTargets={store.applyScienceTargets}
            onExportJson={store.exportJson}
            onImportJson={raw => {
              const ok = store.importJson(raw);
              if (ok) setUndoToast(null);
              return ok;
            }}
            onCopyMarkdownRow={store.getTodayMarkdownRow}
            onResetForFreshStart={() => {
              const ok = store.resetForFreshStart();
              if (ok) setUndoToast(null);
              return ok;
            }}
          />
        )}
      </div>

      {/* Tactile 5s Undo Toast above Floating Dock */}
      {undoToast && undoToast.date===selectedDate && tab === 'today' && (
        <div key={undoToast.serial}
          className="fit-arrive fixed inset-x-0 z-[45] mx-auto flex max-w-[430px] justify-center px-5 pointer-events-none"
          style={{ bottom: 'calc(84px + env(safe-area-inset-bottom, 0px))' }}
        >
          <div className="fit-undo pointer-events-auto relative flex items-center gap-3 overflow-hidden apple-glass-pill rounded-full py-1 pl-4 pr-1 text-xs text-slate-900">
            <span role="status" className="max-w-[220px] truncate font-medium">{undoToast.message}</span>
            <button
              type="button"
              onClick={() => {
                playTick(settings.soundEnabled);
                undoToast.onUndo();
                setUndoToast(null);
              }}
              className="tactile flex shrink-0 items-center gap-1 rounded-full apple-btn-tinted px-3 text-xs font-semibold"
            >
              <RotateCcw className="h-3 w-3" />
              <span>{undoToast.actionLabel}</span>
            </button>
          </div>
        </div>
      )}

      {/* Frosted Daylight Floating Dock */}
      <nav className="pb-safe fixed inset-x-0 bottom-0 z-40 mx-auto max-w-[430px] px-4 pt-2">
        <div className="flex items-center gap-3">
          <div className="apple-glass-dock flex h-14 flex-1 items-center rounded-full p-[5px]">
            <button
              type="button"
              onClick={() => {
                playTick(settings.soundEnabled);
                window.scrollTo({ top: 0, behavior: tab === 'today' && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
                changeDay(getLocalDateStr());
                setTab('today');
              }}
              aria-current={tab === 'today' && isToday ? 'page' : undefined}
              className={`tactile flex h-11 flex-1 items-center justify-center gap-1 rounded-full text-[13px] font-semibold ${
                tab === 'today' && isToday ? 'bg-white/90 text-[#047857] shadow-sm' : 'text-[#596273]'
              }`}
            >
              <Activity className={`h-4 w-4 ${tab === 'today' && isToday ? 'text-[#10B981]' : ''}`} />
              <span>今日</span>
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
                window.scrollTo({ top: 0, behavior: tab === 'trends' && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'instant' });
                setTab('trends');
              }}
              aria-current={tab === 'trends' ? 'page' : undefined}
              className={`tactile relative flex h-11 flex-1 items-center justify-center gap-1 rounded-full text-[13px] font-semibold ${
                tab === 'trends' ? 'bg-white/90 text-[#047857] shadow-sm' : 'text-[#596273]'
              }`}
            >
              <TrendingDown className={`h-4 w-4 ${tab === 'trends' ? 'text-[#10B981]' : ''}`} />
              <span>趋势</span>
              {needsBackup && (
                <span className="absolute top-2.5 right-3.5 h-1.5 w-1.5 rounded-full bg-[#F59E0B]" />
              )}
            </button>
          </div>
          <button type="button" aria-label={isToday?'记餐':'补记 '+formatDateLabel(selectedDate)+' 的餐食'} onClick={()=>{playTick(settings.soundEnabled);openMeal()}}
            className="apple-btn-primary flex size-[52px] shrink-0 items-center justify-center rounded-full">
            {isToday?<Plus size={26} strokeWidth={2.4}/>:<span className="text-xs font-semibold">补记</span>}
          </button>
        </div>
      </nav>

      {editingMeal && today.meals.some(m=>m.id===editingMeal.id) && (
        <BottomSheet label="编辑餐食" onClose={closeMeal}>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-2">
            <div className="mb-4 flex items-center justify-between">
              <h3 tabIndex={-1} className="font-bold outline-none">{isToday?'编辑餐食':selectedDate.slice(5)+' · 编辑'}</h3>
              <input aria-label="用餐时间" type="time" className="min-h-10 rounded-xl bg-[#F5F6F9] px-2 py-1 text-base"
                value={mealTime} onChange={e => setMealTime(e.target.value)} />
              <button className="p-2 text-sm text-[#596273]" onClick={closeMeal}>取消</button>
            </div>
            {editingMeal.parts?.length ? (
              <PhotoMealPanel editing={editingMeal} memory={memory} settings={settings} soundEnabled={settings.soundEnabled}
                onUpdateSettings={store.updateSettings} onConfirmMeal={saveMeal} />
            ) : (
              <MealEditForm meal={editingMeal} save={saveMeal} />
            )}
          </div>
        </BottomSheet>
      )}
      <MealSheet key={selectedDate+String(mealSheetOpen)}
        date={selectedDate} isToday={isToday} brief={today.brief} needProtein={!partialDay && !today.cheatUsed && summary.protein<settings.proteinTarget}
        saveBrief={brief=>{
          const old=today.brief;
          store.checkIn({brief});
          showUndoToast(brief?'已简记 · 不参与校准':'已移除简记',()=>store.checkIn({brief:old,dietLog:state.days[selectedDate]?.dietLog}));
        }}
        open={mealSheetOpen}
        presets={state.presets}
        days={state.days} recentMeals={recentMeals}
        memory={memory}
        settings={settings}
        soundEnabled={settings.soundEnabled}
        onClose={closeMeal}
        onUpdateSettings={store.updateSettings}
        onLogMeal={handleAddMealWithUndo}
        onAddPreset={store.addPreset}
      />

      <CoachSheet key={selectedDate} onAudit={date=>showDiary(date,true)}
        onPrepare={session=>{
          setPrepared({key:workoutKey,session});
          setCoachOpen(false);setTab('today');
          requestAnimationFrame(()=>document.getElementById('workout-start')?.scrollIntoView({
            behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'
          }));
        }}
        onLogPlan={m => {
          setCoachOpen(false);
          setTab('today');
          handleAddMealWithUndo({name:m.slot+' · '+m.suggestion,kcal:m.kcal,protein:m.protein,parts:m.parts});
        }}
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
        onOpenMeal={() => openMeal()}
        onUndoReview={store.undoReview}
        onCheck={store.checkIn} onFeeling={store.setFeeling}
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
