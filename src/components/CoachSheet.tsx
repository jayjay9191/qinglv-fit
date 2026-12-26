import { TrialMode } from '../trialMode';
import { CoachCheck } from './CoachCheck';
import { sampleLabel } from '../utils/progression.ts';
import { Journey, MealChoice, WorkoutChoice, PlanReceipt } from './CoachJourney';
import { BottomSheet } from './BottomSheet';
import { goalBounds } from '../utils/science';
import { scenes, totals } from '../utils/plans';
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  Bot,
  CalendarDays,
  Check,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { WORKOUT_MODES } from '../data/presets';
import type { ActivePlan, AppSettings, Feeling, PlanPatch } from '../types';
import {
  askCoachLLM,

  getTodaySchedule,
  type CoachActionCard,
  type CoachInput,
  type CoachSeverity,
  type CoachSnapshot,
} from '../utils/coach';
import { playSuccess, playTick, triggerHaptic } from '../utils/sound';
import { AiKeyBar } from './AiKeyBar';
import { CoachAvatar } from './CoachAvatar';

export type CoachTab = 'plan' | 'blueprint' | 'weekly' | 'ask';

interface CoachSheetProps {
  open: boolean;
  initialTab?: CoachTab;
  snapshot: CoachSnapshot;
  coachInput: CoachInput;
  activePlan: ActivePlan;
  settings: AppSettings;
  onAudit: (date:string)=>void;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onApplyPlanPatch: (patch: PlanPatch, review?: boolean) => void;
  onPrepare: (session:import('../types').DayScheduleItem)=>void;
  onLogPlan: (m: import('../types').MealPlanItem) => void;
  onQuickWater: (ml: number) => void;
  onOpenMeal: () => void;
  onUndoReview: () => void;
  onCheck:(v:import('../types').CheckIn)=>void;
  onFeeling: (value?: Feeling) => void;
}

interface ChatMsg {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  patch?: PlanPatch;
  applied?: boolean;
}

const SEV_STYLE: Record<
  CoachSeverity,
  { led: string; border: string; text: string; bg: string }
> = {
  ok: { led: '#10B981', border: 'rgba(16,185,129,0.22)', text: '#059669', bg: '#ECFDF5' },
  warn: { led: '#F59E0B', border: 'rgba(245,158,11,0.28)', text: '#B45309', bg: '#FFFBEB' },
  alert: { led: '#EF4444', border: 'rgba(239,68,68,0.28)', text: '#DC2626', bg: '#FEF2F2' },
};

const QUICK_QUESTIONS = [
  '我现在该做什么？',
  '今天复盘',
  '这周怎么样，下周怎么做？',
  '为什么不掉秤？',
  '根据记录调整计划',
  '下顿吃什么？',
  '今天怎么训练？',
  '下次训练怎么进阶？',
];

function summarizePatch(patch: PlanPatch): string[] {
  const out: string[] = [];
  if (patch.scene) out.push(scenes[patch.scene]);
  if (patch.title) out.push(`方案：${patch.title}`);
  if (patch.kcalTarget) out.push(`热量 ${patch.kcalTarget} kcal`);
  if (patch.proteinTarget) out.push(`蛋白 ${patch.proteinTarget}g`);
  if (patch.waterTarget) out.push(`喝水 ${patch.waterTarget}ml`);
  if (patch.weeklyWorkoutTarget) out.push(`每周 ${patch.weeklyWorkoutTarget} 练`);
  if (patch.eatStartHour !== undefined && patch.eatEndHour !== undefined) {
    out.push(`进食 ${patch.eatStartHour}:00–${patch.eatEndHour}:00`);
  }
  return out;
}

export function CoachSheet({
  open,
  initialTab = 'plan',
  snapshot,
  coachInput,
  activePlan,
  settings,
  onClose, onAudit,
  onUpdateSettings,
  onApplyPlanPatch,
  onQuickWater, onLogPlan, onPrepare,
  onOpenMeal,
  onUndoReview, onCheck, onFeeling,
}: CoachSheetProps) {
  const trial=useContext(TrialMode);
  const [tab, setTab] = useState<CoachTab>(initialTab);
  const [wasOpen, setWasOpen] = useState(open);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'init',
      role: 'assistant',
      content:
        '我会结合四周体重趋势、近期饮食和训练记录回答。调整建议在「动态计划」里，确认后才生效。',
    },
  ]);
  const { review } = coachInput;
  const serial=useRef(0);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setTab(initialTab);
  }

  const total = totals(activePlan.mealPlan);
  const { dayLabel } = useMemo(
    () => getTodaySchedule(activePlan.weekSchedule),
    [activePlan.weekSchedule]
  );

  const thread=useRef<HTMLDivElement>(null);
  useLayoutEffect(()=>{
    const pane=thread.current;
    if(!open || tab!=='ask' || !pane || messages.length<2)return;
    const latest=pane.querySelector<HTMLElement>('[data-chat]:last-child');
    if(latest) pane.scrollTop+=latest.getBoundingClientRect().top-pane.getBoundingClientRect().top;
  },[open,tab,messages]);

  if (!open) return null;

  const hasApiKey = Boolean((settings.aiApiKey || settings.visionApiKey || '').trim());

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const applyPatchWithFeedback = (patch: PlanPatch, msgId?: string) => {
    const bounds=goalBounds(coachInput.science);
    for (const key of Object.keys(bounds) as (keyof typeof bounds)[]) {
      const n=patch[key], [min,max]=bounds[key];
      if (n!==undefined && (!Number.isInteger(n) || n<min || n>max)) {
        showToast('超出当前应用范围 ' + min + '–' + max + '，未修改'); return;
      }
    }
    onApplyPlanPatch(patch);
    playSuccess(settings.soundEnabled);
    triggerHaptic([12, 25, 14]);
    if (msgId) {
      setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, applied: true } : m)));
    }
    showToast('已直接写入本页计划 ✓');
  };

  const runAction = (card: CoachActionCard) => {
    const p = card.actionPayload;
    if (!p) return;
    playSuccess(settings.soundEnabled);
    triggerHaptic(12);

    if (p.type === 'water') {
      onQuickWater(p.ml);
      onClose();
    } else if (p.type === 'open_meal') {
      onClose();
      setTimeout(() => onOpenMeal(), 120);
    }
  };

  const sendQuestion = async (q: string) => {
    const clean = q.trim();
    if (!clean || loading) return;
    playTick(settings.soundEnabled);
    const userMsg: ChatMsg = { id: `u-${++serial.current}`, role: 'user', content: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if(q===draft)setDraft('');
    setLoading(true);
    try {
      const result = await askCoachLLM(
        clean,
        messages.filter(m => m.id !== 'init').map((m) => ({ role: m.role, content: m.content })),
        coachInput
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${userMsg.id}`,
          role: 'assistant',
          content: result.text,
          patch: result.patch,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '请求失败';
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${userMsg.id}`,
          role: 'assistant',
          content: `云端接口异常（${msg}），请检查 API Key/Base URL 或直接用本地指令改计划。`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <BottomSheet label="轻律私教" onClose={onClose}>
        <div className="flex items-center justify-between px-4 pb-2.5 pt-1">
          <div className="flex items-center gap-3">
            <CoachAvatar mood={snapshot.bannerSeverity} size={46} />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#111318]">轻律 AI 私教</h3>
                <span
                  className="mono rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{color:"#047857",backgroundColor:"#ecfdf5"}}
                >
                  {scenes[settings.scene ?? "home"]}
                </span>
              </div>
              <div className="text-[11px] text-[#6B7280]">
                {trial?'体验模式 · 仅根据示例数据在本机回答':hasApiKey ? '已配置 AI · 提问时发送身体数据和记录摘要' : '本机分析 · 无需密钥'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭私教"
            className="hw-btn flex size-10 shrink-0 items-center justify-center rounded-full text-[#6B7280]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 pb-3">
          <div className="fit-segments">
            <span aria-hidden style={{transform: 'translateX('+ ['weekly', 'plan', 'blueprint', 'ask'].indexOf(tab)*100 +'%)'}}/>
            {(
              [
                ['weekly', '动态计划'],
                ['plan', '今日建议'],
                ['blueprint', '我的计划'],
                ['ask', '问私教'],
              ] as Array<[CoachTab, string]>
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  playTick(settings.soundEnabled);
                  setTab(k);
                }}
                aria-pressed={tab===k}
                className="relative flex h-9 items-center justify-center gap-1 text-xs font-semibold text-slate-500 aria-pressed:text-emerald-800"
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div ref={thread} key={tab} className="fit-content no-scrollbar flex-1 overflow-y-auto overscroll-contain px-4 pb-4">
          {tab === 'plan' && (
            <div className="space-y-2.5">
              {snapshot.cards.map((card) => {
                const st = SEV_STYLE[card.severity];
                return (
                  <div
                    key={card.id}
                    className="rounded-2xl border p-3.5"
                    style={{ borderColor: st.border, backgroundColor: st.bg }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className="led-dot shrink-0"
                          style={{ backgroundColor: st.led, borderColor: st.led }}
                        />
                        <span className="text-xs font-bold text-[#111318]">{card.headline}</span>
                      </div>
                      <span className="mono text-[10px] font-medium text-[#6B7280]">
                        {card.domain === 'diet' ? '饮食' : card.domain === 'workout' ? '训练' : '补水'}
                      </span>
                    </div>

                    <div className="mt-1 text-[11px] text-[#596273]">{card.citation}
                      {card.domain!=='diet' && <a className="ml-2 text-emerald-800 underline" target="_blank" rel="noreferrer"
                        href={card.domain==='workout'?'https://www.who.int/europe/news-room/fact-sheets/item/physical-activity/':'https://www.nhc.gov.cn/xcs/c100123/202404/c30d31cb877749ce94ce23d2c55ad973/files/1733220375762_77083.pdf#page=26'}>指南 ↗</a>}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#374151]">{card.verdict}</p>
                    {coachInput.isToday && card.domain==='diet' ?
                      <div className="mt-2"><MealChoice key={coachInput.today.date+coachInput.today.meals.length} input={coachInput} log={onLogPlan}/></div> :
                    <div className="mt-2 rounded-xl bg-white/80 px-3 py-2">
                      <span className="text-[11px] font-semibold" style={{ color: st.text }}>
                        {card.task}
                      </span>
                    </div>}
                    {coachInput.isToday && card.domain==='workout' && <div className="mt-2"><WorkoutChoice key={JSON.stringify([coachInput.schedule,review.training.pool])} input={coachInput} prepare={onPrepare}/></div>}

                    {card.actionLabel && card.actionPayload && (
                      <button
                        type="button"
                        onClick={() => runAction(card)}
                        className="hw-btn mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold text-[#111318]"
                      >
                        <Zap className="h-3.5 w-3.5 text-[#F59E0B]" />
                        <span>{card.actionLabel}</span>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'blueprint' && (
            <div className="space-y-3.5">
              <div className="rounded-2xl border border-[#10B981]/25 bg-[#F5F6F9] p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#059669]">
                    <CalendarDays className="h-4 w-4" />
                    <span>当前生效：{activePlan.title}</span>
                  </div>
                  <span className="mono text-[10px] text-[#6B7280]">{activePlan.updatedAt}</span>
                </div>
                <div className="mono mt-1 text-[10px] text-[#6B7280]">{activePlan.citation}</div>

                <div className="mono mt-2.5 grid grid-cols-4 gap-1.5 rounded-xl bg-white p-2 text-center text-[10px] shadow-2xs">
                  <div>
                    <div className="text-[#6B7280]">热量</div>
                    <div className="font-bold text-[#111318]">{settings.kcalTarget}</div>
                  </div>
                  <div>
                    <div className="text-[#6B7280]">蛋白</div>
                    <div className="font-bold text-[#059669]">{settings.proteinTarget}g</div>
                  </div>
                  <div>
                    <div className="text-[#6B7280]">喝水</div>
                    <div className="font-bold text-[#0284C7]">{settings.waterTarget}</div>
                  </div>
                  <div>
                    <div className="text-[#6B7280]">进食窗</div>
                    <div className="font-bold text-[#D97706]">
                      {settings.fastingEnabled ? settings.eatStartHour+'–'+settings.eatEndHour+'点' : '不限'}
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 space-y-1">
                  {activePlan.mealPlan.length ? <>
                    <div className="flex justify-between py-1 text-xs font-bold"><span>全天参考</span><span>{total.kcal} kcal · 蛋白 {total.protein}g</span></div>
                    {activePlan.mealPlan.map(m=><div key={m.slot} className="fit-arrive rounded-xl bg-white p-2.5 text-xs">
                      <div className="flex justify-between font-semibold"><span>{m.slot} {coachInput.isToday && (coachInput.today.meals.some(entry=>entry.name===m.slot+' · '+m.suggestion) ?
                        <span className="ml-1 inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800"><Check size={13}/>已记</span>
                        : <button className="tactile ml-1 rounded-lg bg-emerald-50 px-2 py-1 text-emerald-800"
                        onClick={()=>onLogPlan(m)}>＋记这餐</button>)}</span><span className="text-emerald-700">{m.kcal} kcal · {m.protein}g</span></div>
                      <p className="mt-1 flex flex-wrap gap-x-2 leading-5 text-gray-600">
                        {m.suggestion.split(' · ').map((text,i)=><span key={i}>{text}</span>)}
                      </p>
                    </div>)}
                    <p className="py-1 text-[11px] leading-4 text-gray-500">按可食部估算，肉菜默认生重，熟食按标注。油已计入。记餐后点记录可改份量。</p>
                  </> : <p className="text-xs leading-5">目前食材组合无法同时匹配热量和蛋白目标。可自行记录，或在档案里调整偏好。</p>}
                </div>
                <div className="mt-2 text-[10px] text-[#6B7280]">
                  补水节奏：{activePlan.waterSchedule}
                </div>

                <div className="mt-2.5 space-y-1 border-t border-black/[0.06] pt-2.5">
                  {(coachInput.schedule??activePlan.weekSchedule).map((item) => {
                    const isTodayRow = item.day === dayLabel;
                    return (
                      <div
                        key={item.day}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-[11px] ${
                          isTodayRow
                            ? 'bg-[#ECFDF5] font-semibold text-[#065F46] ring-1 ring-[#10B981]/30'
                            : 'bg-white text-[#4B5563]'
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          <span className="mono font-semibold">{item.day}</span>
                          {item.modes.length > 0 && (
                            <span className="rounded bg-[#F3F4F7] px-1.5 py-0.5 text-[9px] font-semibold text-[#059669]">
                              {item.modes.map((m) => WORKOUT_MODES[m].short).join('+')}
                            </span>
                          )}
                          <span className="truncate">{item.title}</span>
                        </div>
                        {item.minutes > 0 && (
                          <span className="mono shrink-0 text-[10px]">{item.minutes}m</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <details className="rounded-2xl bg-slate-50 px-3 text-xs leading-5 text-slate-600">
                <summary className="cursor-pointer py-3 font-semibold text-emerald-800">怎么练 · 看强度和组数</summary>
                <div className="fit-arrive space-y-2 pb-3">
                  <p>力量日可从每个动作 1 组、每组 8–12 次起步，先做熟悉的动作。疲劳时休息，有疼痛就停下。</p>
                  <p>快走或骑车时，能交谈但难以唱歌，大致是中等强度。</p>
                  <p>本周计划共 {(coachInput.schedule??activePlan.weekSchedule).reduce((n,d)=>n+d.minutes,0)} 分钟，含力量练习。成人每周可逐步向 150–300 分钟中等强度有氧和至少 2 天肌力训练靠近。日常活动也可计入。</p>
                  <div className="flex gap-4 font-medium text-emerald-800 underline">
                    <a href="https://www.cdc.gov/physical-activity-basics/adding-adults/what-counts.html" target="_blank" rel="noreferrer">CDC 强度与组数 ↗</a>
                    <a href="https://www.who.int/europe/news-room/fact-sheets/item/physical-activity/" target="_blank" rel="noreferrer">WHO 活动指南 ↗</a>
                  </div>
                </div>
              </details>
            </div>
          )}

          {tab === 'weekly' && (
            <div className="space-y-3 pb-1">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold">{review.held ? '本轮观察中' : review.patch ? '建议微调' : '先按原计划执行'}</h4>
                <span className="text-[11px] text-[#596273]">截至昨日 · 两周对比</span>
              </div>
              <div>
                <Journey input={coachInput} plan={activePlan}/>
                {coachInput.isToday && review.quality.auditDay && (
                  <button className="apple-btn-tinted mt-1.5 flex w-full items-center justify-between rounded-xl px-3.5 text-xs font-semibold"
                    onClick={()=>onAudit(review.quality.auditDay!)}>
                    核对 {review.quality.auditDay.slice(5)} 的饮食<span aria-hidden>查看记录 ›</span>
                  </button>
                )}
              </div>
              {coachInput.isToday && <CoachCheck input={coachInput} save={onCheck} update={onUpdateSettings}/>}
              {!!review.strength.length && <details className="group rounded-2xl bg-slate-50 px-3 text-xs text-slate-700">
                <summary className="flex min-h-11 cursor-pointer items-center gap-2">
                  <b className="shrink-0">力量进阶</b>
                  <span className="ml-auto truncate text-emerald-800">{review.strength[0].name} · {review.strength[0].action}</span>
                  <span className="transition-transform group-open:rotate-90">›</span>
                </summary>
                <div className="fit-arrive space-y-2 pb-3 leading-5">
                  {review.strength.map((p,index)=><div key={p.name} className="rounded-xl bg-white p-3">
                    <div className="flex justify-between gap-2"><b className="truncate">{p.name}</b><strong className="shrink-0 text-emerald-800">{p.action}</strong></div>
                    {p.samples.slice(0,4).reverse().map(s=><div key={s.day} className="mono flex justify-between gap-1 text-[11px] text-slate-600">
                      <span>{s.day.slice(5).replace('-','/')}</span><span>{sampleLabel(s)}</span>
                      <span>{s.feedback||(s.hard?'吃力':s.easy?'轻松':s.moderate?'适中':'—')}</span>
                    </div>)}
                    {p.comparison && <p className="mt-1 rounded-lg bg-emerald-50 px-2 py-1 text-emerald-900">{p.comparison}</p>}
                    {!review.strength.slice(0,index).some(prev=>prev.reason===p.reason) && <p className="mt-1">{p.reason}</p>}
                  </div>)}
                  <p className="text-[11px]">展示近 28 天最近四个训练日。若前 4 周有同负重同组数记录，则对比总次数。优先看每组余力，未填参考整场感受。轻律仅在连续两次同量且有余力时建议试调一个动作，加量后观察 7 天。不必练到力竭，疼痛时停练。<a className="underline" href="https://acsm.org/resistance-training-guidelines-update-2026/" target="_blank" rel="noreferrer">ACSM 训练原则 ↗</a></p>
                </div>
              </details>}
              <div className="flex items-center justify-between gap-1 text-xs">
                <span className="text-[#596273]">{coachInput.isToday ? '今天状态' : coachInput.today.date.slice(5) + ' 状态'}</span>
                {(['轻松', '一般', '疲劳', '很饿'] as const).map(feeling => {
                  const picked = coachInput.today.feeling === feeling;
                  return <button type="button" key={feeling} aria-pressed={picked}
                    className={'fit-choice tactile h-9 flex-1 rounded-xl font-medium ' + (picked ? 'bg-[#D9F7E9] text-[#046746]' : 'bg-[#F5F6F9] text-[#596273]')}
                    onClick={() => { triggerHaptic(7); onFeeling(picked ? undefined : feeling); }}>{feeling}</button>;
                })}
              </div>
              {coachInput.today.feeling && <p role="status" key={coachInput.today.feeling} className="fit-arrive text-xs leading-relaxed text-[#047857]">
                {coachInput.today.feeling === '疲劳' ? '留出恢复时间，今天不追加训练。'
                  : coachInput.today.feeling === '很饿' ? '先核对有没有漏记，下一餐照常安排。' : '按原节奏继续，完成后再打卡。'}
              </p>}
              <div className="divide-y divide-black/5 rounded-2xl bg-[#F5F6F9] px-3">
                {review.rows.map((row,i) => {
                  const data=review.evidence[i];
                  return <details key={row.label} name="review-metric" className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-3">
                      <div>
                        <div className="text-xs font-semibold">{row.label}</div>
                        <div className="mt-1 text-[11px] text-[#596273]">{row.detail}</div>
                      </div>
                      <span className="flex shrink-0 items-center gap-1 text-sm font-bold tabular-nums">{row.value}
                        <ChevronDown size={14} className="text-slate-500 transition-transform group-open:rotate-180"/>
                      </span>
                    </summary>
                    <div className="fit-arrive pb-3 text-[11px] text-slate-600">
                      {review.ranges.map((start,w)=><div key={start}>
                        <div className="mb-1 flex justify-between"><span>{w?'近 7 天':'前 7 天'} · {start} 起</span><span>{data.unit}</span></div>
                        <div className="mb-2 grid grid-cols-7 gap-1">
                          {data.values.slice(w*7,w*7+7).map((value,day)=>
                            <span key={day} style={{animationDelay:day*26+'ms'}} className={'fit-arrive mono rounded-md py-1.5 text-center font-semibold '+
                              (value==='—'?'text-slate-400':!Number.isFinite(Number(value))?'bg-amber-50 text-amber-800':w?'bg-emerald-100 text-emerald-900':'bg-white text-slate-700')}>{value}</span>)}
                        </div>
                      </div>)}
                      <p className="leading-5">{data.hint}</p>
                    </div>
                  </details>;
                })}
              </div>
              <div className="space-y-1 text-xs leading-relaxed text-[#4B5563]">
                {review.notes.map(note => <p key={note}>{note}</p>)}
              </div>
              {review.patch && (
                <div className="space-y-2 rounded-2xl bg-[#ECFDF5] p-3">
                  {review.changes.map(change => <p key={change} className="break-words text-xs font-semibold leading-relaxed text-[#065F46]">{change}</p>)}
                  <PlanReceipt input={coachInput}/>
                  <button type="button" className="tactile h-11 w-full rounded-xl apple-btn-primary text-sm font-semibold"
                    onClick={() => {
                      onApplyPlanPatch(review.patch!, true);
                      playSuccess(settings.soundEnabled);
                    }}>采用调整</button>
                </div>
              )}
              {activePlan.previousReview && review.held && (
                <button type="button" className="hw-btn h-10 w-full rounded-xl text-xs font-semibold"
                  onClick={onUndoReview}>
                  撤销本轮调整
                </button>
              )}
              <details className="text-[11px] leading-relaxed text-[#596273]">
                <summary className="py-2 text-xs font-semibold">我的偏好 · 饮食与训练时间</summary>
                <label className="block text-xs">换餐时避开（多个用逗号隔开）
                  <input className="fit-field" placeholder="如：香菜、牛奶" maxLength={60} value={settings.avoidFoods || ''}
                    onChange={e => onUpdateSettings({ avoidFoods: e.target.value })} />
                </label>
                <label className="mt-2 block text-xs">方便训练的时间
                  <select className="fit-field" value={settings.workoutTime || ''} onChange={e => onUpdateSettings({ workoutTime: e.target.value })}>
                    <option value="">按最近记录{review.usualTime && ' · ' + review.usualTime}</option>
                    {['早上','中午','下午','晚上'].map(t => <option key={t}>{t}</option>)}
                  </select>
                </label>
                <p className="mt-2">换餐按菜名匹配，不用于过敏原判断。联网提问时会附上偏好和状态。</p>
              </details>
              <details className="text-[11px] leading-relaxed text-[#596273]">
                <summary className="py-2">轻律如何判断与调整</summary>
                近 7 天与此前 7 天比较。饮食均值只用间隔至少 90 分钟的多餐记录，排除带标记的示例和弹性日。两周各称重至少 3 天才比较均值。
                以下阈值是应用规则。连续两周达到阶段界线后建议维持。四周均重极差不超过 0.4 kg 时先复核份量。最近两次称重若有一次偏离此前最多七次中位数达 1 kg 且达 1%，先观察。周均接近预算但单日偏差的周平均绝对值超过 200 kcal 时，暂不下调。两周未见训练记录，首课最多建议 10 分钟。仅在校准通过、训练稳定、恢复良好且记录支持时可选下调 50–100 kcal，不低于公式建议，28 天内不重复下调。近周两次疲劳，恢复后可缩至 10 分钟。没有动作进阶时，连续两周完成训练且近周至少两次训练日感觉轻松，记录足够且无恢复警示时，可在时长上限内给一节课加 5 分钟。蛋白日均与目标相差 5g 以内不建议换餐。若周均下降超过 0.9 kg 或前周均重的 1% 且两周各有至少 5 天多餐记录，近周均值达到目标的 90%，减脂期可建议增加最多 100 kcal，止于估算维持量。两周都有训练但均未达标且合计至少 3 天时，按训练日时长中位数缩短课程。
                饮食记录蛋白低于目标时，优先从已记餐食中选择热量相近、蛋白更高的一餐。以上为应用规则，非医疗处方。参考
                <a href="https://www.cdc.gov/healthy-weight-growth/losing-weight/" target="_blank" rel="noreferrer" className="text-[#047857] underline">CDC 体重管理指南</a>。
              </details>
              <button type="button" className="tactile h-10 w-full rounded-xl bg-[#F5F6F9] text-xs font-semibold text-[#047857]"
                onClick={() => setTab('blueprint')}>查看当前餐单与周安排</button>
            </div>
          )}

          {tab === 'ask' && (
            <div className="flex flex-col gap-3">
              {!trial && <AiKeyBar
                settings={settings}
                soundEnabled={settings.soundEnabled}
                onUpdateSettings={onUpdateSettings}
              />}

              <div className="flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loading} onClick={() => sendQuestion(q)}
                    className="hw-btn rounded-full px-3 py-1.5 text-[11px] font-medium text-[#374151] disabled:opacity-50"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {messages.map((m) => (
                  <div
                    key={m.id} data-chat=""
                    className={`chat-line flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'apple-btn-tinted'
                          : 'border border-black/[0.07] bg-[#F5F6F9] text-[#111318]'
                      }`}
                    >
                      {m.role === 'assistant' && (
                        <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-[#D97706]">
                          {hasApiKey ? <Sparkles className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                          <span>{hasApiKey ? 'AI 轻律私教' : '本地科学引擎'}</span>
                        </div>
                      )}
                      <div className="whitespace-pre-wrap [overflow-wrap:anywhere]">{m.content}</div>

                      {m.patch && (
                        <div className="mt-2.5 rounded-xl border border-[#10B981]/30 bg-[#ECFDF5] p-2.5">
                          <div className="mono flex flex-wrap gap-1.5 text-[10px] font-semibold text-[#065F46]">
                            {summarizePatch(m.patch).map((s) => (
                              <span key={s} className="rounded bg-white px-1.5 py-0.5">
                                {s}
                              </span>
                            ))}
                          </div>
                          <button
                            type="button"
                            disabled={m.applied}
                            onClick={() => applyPatchWithFeedback(m.patch!, m.id)}
                            className="tactile mt-2 flex h-8 w-full items-center justify-center gap-1 rounded-lg bg-[#10B981] text-[11px] font-semibold text-white disabled:opacity-65"
                          >
                            {m.applied ? (
                              <>
                                <Check className="h-3.5 w-3.5" />
                                <span>已直接写入网页计划</span>
                              </>
                            ) : (
                              <>
                                <Zap className="h-3.5 w-3.5" />
                                <span>立即写入网页计划</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {loading && (
                  <div data-chat="" role="status" className="text-[11px] text-[#6B7280]">私教正在核对你的数据<span className="chat-wait" aria-hidden><i/><i/><i/></span></div>
                )}
              </div>

            </div>
          )}
        </div>

        {tab==='ask' && (
          <div className="flex shrink-0 items-center gap-2 border-t border-slate-100 px-4 pt-3">
            <input type="text" enterKeyHint="send" aria-label="询问私教"
              value={draft} onChange={e=>setDraft(e.target.value)}
              onKeyDown={e=>{
                if(e.key!=='Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode===229 || e.repeat)return;
                e.preventDefault();
                sendQuestion(draft);
              }}
              placeholder="问私教，例如下顿吃什么"
              className="h-11 min-w-0 flex-1 rounded-2xl border border-transparent bg-[#F5F6F9] px-3 text-[#111318] placeholder:text-slate-500 focus:border-emerald-500 focus:bg-white"/>
            <button type="button" aria-label="发送" disabled={loading || !draft.trim()}
              onClick={()=>sendQuestion(draft)}
              className="apple-btn-primary flex size-11 shrink-0 items-center justify-center rounded-full">
              <Send size={17} className={draft.trim()&&!loading?'fit-value':undefined}/>
            </button>
          </div>
        )}

        {toast && (
          <div className="animate-pop fixed top-14 left-1/2 z-50 -translate-x-1/2 rounded-full apple-btn-primary px-4 py-2 text-xs font-semibold text-white shadow-xl">
            {toast}
          </div>
        )}
    </BottomSheet>
  );
}
