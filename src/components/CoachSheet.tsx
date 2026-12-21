import { useMemo, useState } from 'react';
import {
  Bot,
  CalendarDays,
  Check,
  Send,
  Sparkles,
  X,
  Zap,
} from 'lucide-react';
import { WORKOUT_MODES } from '../data/presets';
import type { ActivePlan, AppSettings, PlanPatch } from '../types';
import {
  askCoachLLM,
  getCoachBlueprints,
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
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onApplyPlanPatch: (patch: PlanPatch, review?: boolean) => void;
  onQuickWater: (ml: number) => void;
  onOpenMeal: () => void;
  onUndoReview: () => void;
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
  '根据记录调整计划',
  '下顿食堂吃啥？',
  '今天怎么训练？',
];

function summarizePatch(patch: PlanPatch): string[] {
  const out: string[] = [];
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
  onClose,
  onUpdateSettings,
  onApplyPlanPatch,
  onQuickWater,
  onOpenMeal,
  onUndoReview,
}: CoachSheetProps) {
  const [tab, setTab] = useState<CoachTab>(initialTab);
  const [wasOpen, setWasOpen] = useState(open);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: 'init',
      role: 'assistant',
      content:
        '我会结合近两周记录回答。调整建议在「动态计划」里，确认后才生效。',
    },
  ]);
  const { review } = coachInput;
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  if (wasOpen !== open) {
    setWasOpen(open);
    if (open) setTab(initialTab);
  }

  const blueprints = useMemo(() => getCoachBlueprints(coachInput.science), [coachInput.science]);
  const { dayLabel } = useMemo(
    () => getTodaySchedule(activePlan.weekSchedule),
    [activePlan.weekSchedule]
  );

  if (!open) return null;

  const hasApiKey = Boolean((settings.aiApiKey || settings.visionApiKey || '').trim());

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const applyPatchWithFeedback = (patch: PlanPatch, msgId?: string) => {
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
    const userMsg: ChatMsg = { id: `u-${Date.now()}`, role: 'user', content: clean };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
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
          id: `a-${Date.now()}`,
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
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: `云端接口异常（${msg}），请检查 API Key/Base URL 或直接用本地指令改计划。`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const scoreColor =
    snapshot.score >= 85 ? '#059669' : snapshot.score >= 65 ? '#D97706' : '#DC2626';

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up pb-safe flex max-h-[88vh] w-full max-w-[430px] flex-col rounded-t-[28px] border-t border-black/[0.06] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1">
          <div className="mx-auto h-1 w-10 rounded-full bg-black/10" />
        </div>

        <div className="flex items-center justify-between px-4 pb-2.5 pt-1">
          <div className="flex items-center gap-3">
            <CoachAvatar mood={snapshot.bannerSeverity} size={46} />
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[#111318]">铁律 AI 私教</h3>
                <span
                  className="mono rounded-full px-2 py-0.5 text-[10px] font-bold"
                  style={{ color: scoreColor, backgroundColor: `${scoreColor}16` }}
                >
                  执行分 {snapshot.score}
                </span>
              </div>
              <div className="text-[11px] text-[#6B7280]">
                {hasApiKey ? '已配置 AI · 提问时发送身体数据和记录摘要' : '本机分析 · 无需密钥'}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="关闭私教"
            className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-4 pb-3">
          <div className="grid grid-cols-4 rounded-full bg-[#F3F4F7] p-1">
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
                className={`rounded-full py-2 text-xs font-semibold transition-colors ${
                  tab === k ? 'bg-white text-[#111318] shadow-xs' : 'text-[#6B7280]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div key={tab} className="no-scrollbar flex-1 overflow-y-auto px-4 pb-4">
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

                    <div className="mono mt-1 text-[10px] text-[#6B7280]">{card.citation}</div>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#374151]">{card.verdict}</p>
                    <div className="mt-2 rounded-xl bg-white/80 px-3 py-2">
                      <span className="text-[11px] font-semibold" style={{ color: st.text }}>
                        {card.task}
                      </span>
                    </div>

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
                      {settings.eatStartHour}–{settings.eatEndHour}点
                    </div>
                  </div>
                </div>

                <div className="mt-2.5 space-y-1">
                  {activePlan.mealPlan.map((m) => (
                    <div
                      key={m.slot}
                      className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[11px]"
                    >
                      <span className="shrink-0 font-semibold text-[#111318]">{m.slot}</span>
                      <span className="mx-2 truncate text-[#4B5563]">{m.suggestion}</span>
                      <span className="mono shrink-0 font-semibold text-[#059669]">{m.kcal}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-2 text-[10px] text-[#6B7280]">
                  补水节奏：{activePlan.waterSchedule}
                </div>

                <div className="mt-2.5 space-y-1 border-t border-black/[0.06] pt-2.5">
                  {activePlan.weekSchedule.map((item) => {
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

              <div className="text-xs font-bold text-[#111318]">
                私教一键重设整套计划（直接修改本页参数）
              </div>
              <div className="space-y-2.5">
                {blueprints.map((bp) => {
                  const isCurrent = activePlan.title === bp.patch.title;
                  return (
                    <div
                      key={bp.id}
                      className="rounded-2xl border border-black/[0.07] bg-[#F5F6F9] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#111318]">{bp.patch.title}</span>
                        <span className="mono shrink-0 rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                          {bp.badge}
                        </span>
                      </div>
                      <p className="mt-1 text-[11px] text-[#6B7280]">{bp.desc}</p>
                      <div className="mono mt-2 flex flex-wrap gap-1.5 text-[10px] text-[#374151]">
                        <span className="rounded bg-white px-2 py-0.5">{bp.patch.kcalTarget} kcal</span>
                        <span className="rounded bg-white px-2 py-0.5">蛋 {bp.patch.proteinTarget}g</span>
                        <span className="rounded bg-white px-2 py-0.5">水 {bp.patch.waterTarget}ml</span>
                        <span className="rounded bg-white px-2 py-0.5">每周 {bp.patch.weeklyWorkoutTarget} 练</span>
                        <span className="rounded bg-white px-2 py-0.5">
                          {bp.patch.eatStartHour}–{bp.patch.eatEndHour}点
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => applyPatchWithFeedback(bp.patch)}
                        className={`tactile mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-xl text-xs font-semibold ${
                          isCurrent
                            ? 'bg-white text-[#059669] ring-1 ring-[#10B981]/35'
                            : 'bg-[#10B981] text-white shadow-xs'
                        }`}
                      >
                        {isCurrent ? <Check className="h-3.5 w-3.5" /> : <Zap className="h-3.5 w-3.5" />}
                        <span>{isCurrent ? '当前方案 · 重新同步参数' : '一键写入网页计划'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'weekly' && (
            <div className="space-y-3 pb-1">
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold">{review.held ? '本轮观察中' : review.patch ? '建议微调' : '先按原计划执行'}</h4>
                <span className="text-[11px] text-[#596273]">截至昨日 · 近两周</span>
              </div>
              <div className="divide-y divide-black/5 rounded-2xl bg-[#F5F6F9] px-3">
                {review.rows.map(row => (
                  <div key={row.label} className="flex items-center justify-between gap-2 py-3">
                    <div>
                      <div className="text-xs font-semibold">{row.label}</div>
                      <div className="mt-1 text-[11px] text-[#596273]">{row.detail}</div>
                    </div>
                    <span className="shrink-0 text-sm font-bold tabular-nums">{row.value}</span>
                  </div>
                ))}
              </div>
              <div className="space-y-1 text-xs leading-relaxed text-[#4B5563]">
                {review.notes.map(note => <p key={note}>{note}</p>)}
              </div>
              {review.patch && (
                <div className="space-y-2 rounded-2xl bg-[#ECFDF5] p-3">
                  {review.changes.map(change => <p key={change} className="break-words text-xs font-semibold leading-relaxed text-[#065F46]">{change}</p>)}
                  <button type="button" className="tactile h-11 w-full rounded-xl bg-[#047857] text-sm font-semibold text-white"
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
                <summary className="py-2">如何判断与调整</summary>
                近 7 天与此前 7 天比较。饮食均值只用每天至少两餐的记录，排除带标记的示例和放纵日。两周各称重至少 3 天才比较均值。
                若周均下降超过 0.9 kg 且两周各有至少 5 天多餐记录，近周均值达到目标的 90%，可建议增加 100 kcal。两周都有训练但均未达标且合计至少 3 天时，按训练日时长中位数缩短课程。
                饮食记录蛋白低于目标时，优先从已记餐食中选择热量相近、蛋白更高的一餐。以上为应用规则，非医疗处方。参考
                <a href="https://www.cdc.gov/healthy-weight-growth/losing-weight/index.html" target="_blank" rel="noreferrer" className="text-[#047857] underline">CDC 体重管理指南</a>。
              </details>
              <button type="button" className="tactile h-10 w-full rounded-xl bg-[#F5F6F9] text-xs font-semibold text-[#047857]"
                onClick={() => setTab('blueprint')}>查看当前餐单与周安排</button>
            </div>
          )}

          {tab === 'ask' && (
            <div className="flex flex-col gap-3">
              <AiKeyBar
                settings={settings}
                soundEnabled={settings.soundEnabled}
                onUpdateSettings={onUpdateSettings}
              />

              <div className="flex flex-wrap gap-1.5">
                {QUICK_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    type="button"
                    onClick={() => sendQuestion(q)}
                    className="hw-btn rounded-full px-3 py-1.5 text-[11px] font-medium text-[#374151]"
                  >
                    {q}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                        m.role === 'user'
                          ? 'bg-[#111318] text-white'
                          : 'border border-black/[0.07] bg-[#F5F6F9] text-[#111318]'
                      }`}
                    >
                      {m.role === 'assistant' && (
                        <div className="mb-1 flex items-center gap-1 text-[10px] font-semibold text-[#D97706]">
                          {hasApiKey ? <Sparkles className="h-3 w-3" /> : <Bot className="h-3 w-3" />}
                          <span>{hasApiKey ? 'AI 铁律私教' : '本地科学引擎'}</span>
                        </div>
                      )}
                      <div>{m.content}</div>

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
                  <div className="text-[11px] text-[#6B7280]">私教正在核对你的数据…</div>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') sendQuestion(draft);
                  }}
                  placeholder="输入指令直接改计划，如：热量改1600 喝水2800"
                  className="flex-1 rounded-xl border border-black/[0.08] bg-[#F5F6F9] px-3 py-2 text-xs text-[#111318] placeholder-[#9CA3AF] outline-none focus:bg-white focus:border-[#10B981]"
                />
                <button
                  type="button"
                  disabled={loading || !draft.trim()}
                  onClick={() => sendQuestion(draft)}
                  aria-label="发送"
                  className="tactile flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#111318] text-white disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {toast && (
          <div className="animate-pop fixed top-14 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#111318] px-4 py-2 text-xs font-semibold text-white shadow-xl">
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}
