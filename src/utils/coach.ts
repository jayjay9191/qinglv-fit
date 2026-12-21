import type { AppSettings, DayRecord, PlanPatch } from '../types';
import type { PlanReview } from './adaptiveCoach';
import type { ScienceProfile } from './science';

export type CoachSeverity = 'ok' | 'warn' | 'alert';

export interface CoachActionCard {
  id: string;
  domain: 'diet' | 'workout' | 'water';
  severity: CoachSeverity;
  headline: string;
  citation: string;
  verdict: string;
  task: string;
  actionLabel?: string;
  actionPayload?:
    | { type: 'water'; ml: number }
    | { type: 'open_meal' };
}

export interface CoachSnapshot {
  bannerSeverity: CoachSeverity;
  bannerText: string;
  timeSlotTag: string;
  moodLabel: string;
  score: number; // 0-100 strict execution score today
  cards: CoachActionCard[];
}

export interface CoachInput {
  today: DayRecord;
  settings: AppSettings;
  science: ScienceProfile;
  latestWeight: number;
  review: PlanReview;
  schedule: PlanPatch['weekSchedule'];
  isToday: boolean;
  summary: {
    kcalIn: number;
    protein: number;
    waterMl: number;
    workoutKcal: number;
    workoutMin: number;
    activeBurn: number;
    netDeficit: number;
    remainingKcal: number;
  };
  weeklyStats: {
    workoutDays: number;
    waterHitDays: number;
    proteinHitDays: number;
    avgKcal: number;
  };
  cheatStatus: {
    stamps: number;
    cycle: number;
    unlocked: boolean;
    activeToday: boolean;
    daysLeft: number;
  };
  hour?: number;
}

export function evaluateStrictCoach(input: CoachInput): CoachSnapshot {
  const { today, settings, science, summary, weeklyStats } =
    input;
  const hour = input.hour ?? new Date().getHours();

  const proteinGap = Math.max(0, Math.round((settings.proteinTarget - summary.protein) * 10) / 10);
  const waterGap = Math.max(0, settings.waterTarget - summary.waterMl);
  const cards: CoachActionCard[] = [];

  // 1. DIET STRICT AUDIT
  if (today.cheatUsed) {
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'ok',
      headline: '放纵餐特批 · 严守边界',
      citation: '依据：MATADOR 间歇限能研究 (Int J Obes)',
      verdict: '本日记录不参与私教的多餐均值。',
      task: '餐后立刻补水 500ml，明天直接恢复标准热量缺口。',
      actionLabel: '补水 +500ml',
      actionPayload: { type: 'water', ml: 500 },
    });
  } else if (summary.remainingKcal < 0) {
    const over = Math.abs(summary.remainingKcal);
    cards.push({
      id: 'diet', domain: 'diet', severity: 'warn',
      headline: `已记入的热量比预算多约 ${over} kcal`,
      citation: '依据：CDC · 体重管理与记录',
      verdict: '单日估算会有误差，先检查份量和重复记录。',
      task: '下一餐照常安排，不必跳餐或追加训练。',
    });
  } else if (summary.kcalIn > 0 && proteinGap > 35 && hour >= 16) {
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'warn',
      headline: `蛋白缺口 ${proteinGap}g`,
      citation: '依据：ISSN 国际运动营养学会保肌立场 (1.4–1.8g/kg)',
      verdict: `热量还剩 ${summary.remainingKcal} kcal，先核对有没有漏记。`,
      task:
        summary.remainingKcal >= 450
          ? '下顿戒精碳油炸：直接即食鸡胸100g + 清汤麻辣烫（多菜+肉蛋）。'
          : '预算紧张：便利店即食鸡胸100g(24.6g蛋白) + 卤蛋50g(6.5g蛋白)立刻补齐。',
      actionLabel: '去记一餐',
      actionPayload: { type: 'open_meal' },
    });
  } else if (summary.kcalIn === 0 && hour >= 13) {
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'warn',
      headline: '今天还没记餐',
      citation: '依据：行为营养学自我监测原则 (Self-Monitoring)',
      verdict: '还没有饮食记录，暂不判断摄入量。',
      task: '立刻花 3 秒把刚吃的那顿按克数记上，建立真实能量账本。',
      actionLabel: '马上记餐',
      actionPayload: { type: 'open_meal' },
    });
  } else {
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'ok',
      headline: `预算可控 · 剩 ${summary.remainingKcal} kcal`,
      citation: '依据：Mifflin-St Jeor + 中国医学营养治疗指南(2021)',
      verdict:
        proteinGap > 0
          ? `热量处于安全缺口带（底线 ≥${science.safeKcalMin}），优先把剩余 ${proteinGap}g 蛋白吃够。`
          : '热量缺口与 ISSN 保肌蛋白双达标，严守停口窗口别破功。',
      task:
        summary.remainingKcal >= 420
          ? '下顿食堂选半饭+两荤一素(420g)或轻食盒(380g)，先菜后肉控 GI。'
          : '剩余额度只留给高蛋白低脂单品（鸡胸100g / 卤蛋50g / 无糖酸奶150g）。',
      actionLabel: '去记一餐',
      actionPayload: { type: 'open_meal' },
    });
  }

  // 2. WORKOUT STRICT AUDIT
  const weeklyWorkoutsLeft = Math.max(0, settings.weeklyWorkoutTarget - weeklyStats.workoutDays);
  const session = getTodaySchedule(input.schedule, today.date).item;
  const scheduled = !!session?.minutes && weeklyWorkoutsLeft > 0;
  const trainingDone = today.workouts.length > 0;
  cards.push({
    id: 'workout', domain: 'workout',
    severity: !trainingDone && scheduled && hour >= 16 ? 'warn' : 'ok',
    headline: trainingDone ? `已练 ${summary.workoutMin} 分钟` : scheduled ? session.title : '今天可以休息',
    citation: '依据：当前周计划 · 近 7 天训练记录',
    verdict: `近 7 天已练 ${weeklyStats.workoutDays} 天，目标 ${settings.weeklyWorkoutTarget} 天。`,
    task: trainingDone ? '训练已记录，今天不追加任务。' : scheduled
      ? `按计划安排 ${session.minutes} 分钟，累了可以缩短，完成后再打卡。`
      : '按体感活动，不用补练。',
  });

  // 3. WATER STRICT AUDIT
  const expectedWaterByHour = Math.round(
    settings.waterTarget * Math.min(1, Math.max(0.15, (hour - 7) / 14))
  );
  if (waterGap > 0 && summary.waterMl < expectedWaterByHour - 350) {
    cards.push({
      id: 'water',
      domain: 'water',
      severity: waterGap > 1000 && hour >= 17 ? 'alert' : 'warn',
      headline: `喝水严重滞后 · 差 ${waterGap}ml`,
      citation: '依据：中国居民膳食指南(2022) · 30ml/kg 水合标准',
      verdict: '先核对今天已喝但没记的水。',
      task: '按需分次补水，不用一次喝完。',
      actionLabel: '立刻喝 +500ml',
      actionPayload: { type: 'water', ml: 500 },
    });
  } else if (waterGap > 0) {
    cards.push({
      id: 'water',
      domain: 'water',
      severity: 'ok',
      headline: `补水还差 ${waterGap}ml`,
      citation: '依据：中国居民膳食指南(2022)',
      verdict: '这是记录量与个人目标的差值。',
      task: '按需分次喝水，不必睡前赶进度。',
      actionLabel: '喝一杯 +250ml',
      actionPayload: { type: 'water', ml: 250 },
    });
  } else {
    cards.push({
      id: 'water',
      domain: 'water',
      severity: 'ok',
      headline: '饮水达标 100%',
      citation: '依据：中国居民膳食指南(2022)',
      verdict: '今日水合达标，代谢状态在线。',
      task: '接下来按需补水。',
    });
  }

  // Strict execution score (0–100)
  let score = 100;
  if (summary.remainingKcal < 0 && !today.cheatUsed) score -= Math.min(35, Math.round(Math.abs(summary.remainingKcal) / 15));
  if (summary.kcalIn === 0 && hour >= 13) score -= 20;
  if (summary.kcalIn > 0 && proteinGap > 35 && hour >= 16) score -= 18;
  if (today.workouts.length === 0 && hour >= 18 && scheduled) score -= 20;
  if (summary.waterMl < expectedWaterByHour - 350) score -= 15;
  score = Math.max(20, Math.min(100, score));

  // Time-of-day active check-in badge
  const timeSlotTag =
    hour >= 6 && hour < 11
      ? '晨起称重'
      : hour >= 11 && hour < 14
        ? '午间选餐'
        : hour >= 14 && hour < 18
          ? '下午补蛋'
          : hour >= 18 && hour < 21
            ? '晚间控碳'
            : '宵夜防线';

  // Top banner single-line strict directive (pick highest-severity card, crisp & time-aware)
  const priorityCard =
    cards.find((c) => c.severity === 'alert') ??
    cards.find((c) => c.severity === 'warn') ??
    cards[0];

  const bannerSeverity: CoachSeverity = priorityCard.severity;
  const moodLabel =
    bannerSeverity === 'alert' ? '红牌预警' : bannerSeverity === 'warn' ? '重点盯防' : '达标稳态';

  const bannerText = !input.isToday ? `正在查看 ${today.date} 的记录。动态计划以最近两周为准。`
    : input.review.changes.length ? '已根据近期记录生成调整建议，点「调整计划」查看。'
    : `${priorityCard.headline} · ${priorityCard.task}`;

  return {
    bannerSeverity,
    bannerText,
    timeSlotTag,
    moodLabel,
    score,
    cards,
  };
}

/**
 * Offline instant answer for the 4 quick-ask coach pills when no LLM API key is configured.
 */
export function answerQuickQuestionLocally(question: string, input: CoachInput): string {
  const { summary, settings, review } = input;
  if (/吃啥|下顿|夜宵/.test(question)) {
    if (summary.remainingKcal < 0) return '先核对份量，下一餐照常安排，不必用跳餐或加练抵消。';
    const gap = Math.max(0, Math.round(settings.proteinTarget - summary.protein));
    return `当前记录距蛋白目标还差 ${gap}g。下顿可参考食堂轻食盒 380g，按饥饿程度调整。`;
  }
  if (/训练|补练/.test(question)) {
    const card = evaluateStrictCoach(input).cards.find(c => c.domain === 'workout')!;
    return [card.headline, card.verdict, card.task].join(' ');
  }
  return [...review.notes, ...review.changes].join(' ');
}

export type CoachBlueprintId = 'balanced' | 'sprint' | 'campus_combo';

export interface CoachBlueprint {
  id: CoachBlueprintId;
  badge: string;
  desc: string;
  patch: PlanPatch;
}

export function getCoachBlueprints(science: ScienceProfile): CoachBlueprint[] {
  const sprintKcal = Math.max(science.safeKcalMin, Math.round((science.tdee - 850) / 50) * 50);
  const sprintProtein = Math.round((science.proteinTarget + 10) / 5) * 5;
  const sprintWater = Math.min(3200, science.waterBaseline + 200);

  return [
    {
      id: 'balanced',
      badge: '科学推荐 · 0.6–0.8kg/周',
      desc: '食堂+便利店好坚持，三模式均衡保肌不掉代谢',
      patch: {
        title: '稳健保肌 · 三模式减脂计划',
        citation: '依据：Mifflin-St Jeor · ISSN 1.6g/kg · WHO 活动指南',
        kcalTarget: science.recommendedKcal,
        proteinTarget: science.proteinTarget,
        waterTarget: science.waterBaseline,
        stepsTarget: 10000,
        weeklyWorkoutTarget: 3,
        eatStartHour: 12,
        eatEndHour: 20,
        waterSchedule: '晨起 350ml · 上午 500ml · 餐前各 300ml · 训练中 500ml · 睡前小口',
        mealPlan: [
          { slot: '12:00 首餐', suggestion: '食堂半饭120g + 两荤150g + 青菜150g', kcal: 560, protein: 34 },
          { slot: '16:00 加餐', suggestion: '即食鸡胸100g + 无糖酸奶150g', kcal: 226, protein: 30 },
          { slot: '19:00 晚餐', suggestion: '清汤麻辣烫（菜260g+肉蛋140g+少主食）', kcal: 480, protein: 34 },
        ],
        weekSchedule: [
          { day: '周一', modes: ['gym'], title: '推日·胸肩三头 + 爬坡15m', minutes: 55 },
          { day: '周二', modes: ['outdoor'], title: '操场慢跑 / 快走恢复', minutes: 35 },
          { day: '周三', modes: ['gym'], title: '拉日·背二头 + 椭圆机15m', minutes: 55 },
          { day: '周四', modes: [], title: '主动恢复 · 步数拉满 10k', minutes: 0 },
          { day: '周五', modes: ['gym', 'outdoor'], title: '腿臀分化 + 户外快走', minutes: 55 },
          { day: '周六', modes: ['home'], title: '居家核心 + 拉伸放松', minutes: 30 },
          { day: '周日', modes: [], title: 'Refeed 放纵餐日 · 稳瘦素', minutes: 0, isRefeed: true },
        ],
      },
    },
    {
      id: 'sprint',
      badge: '铁律冲刺 · 0.9kg/周',
      desc: '贴近安全底线大缺口 + 4 练高蛋白，适合阶段攻坚',
      patch: {
        title: '铁律冲刺 · 高蛋白 4 练计划',
        citation: '依据：中国医学营养治疗指南 CRD · ISSN 1.8g/kg · ACSM',
        kcalTarget: sprintKcal,
        proteinTarget: sprintProtein,
        waterTarget: sprintWater,
        stepsTarget: 12000,
        weeklyWorkoutTarget: 4,
        eatStartHour: 12,
        eatEndHour: 19,
        waterSchedule: '晨起 400ml · 上午 600ml · 餐前各 350ml · 训练中 600ml',
        mealPlan: [
          { slot: '12:00 首餐', suggestion: '减脂轻食盒380g + 卤蛋50g', kcal: 502, protein: 40.5 },
          { slot: '15:30 蛋白补', suggestion: '即食鸡胸100g + 冰美式', kcal: 143, protein: 24.6 },
          { slot: '18:30 晚餐', suggestion: '清汤麻辣烫（多绿叶菜+鸡胸/瘦牛+双蛋）', kcal: 520, protein: 44 },
        ],
        weekSchedule: [
          { day: '周一', modes: ['gym'], title: '推日力量 + 爬坡机 12°', minutes: 60 },
          { day: '周二', modes: ['outdoor'], title: '操场间歇跑 / 跳绳燃脂', minutes: 40 },
          { day: '周三', modes: ['gym'], title: '拉日力量 + 划船机 15m', minutes: 60 },
          { day: '周四', modes: ['home'], title: '宿舍核心 + 泡沫轴恢复', minutes: 25 },
          { day: '周五', modes: ['gym', 'outdoor'], title: '腿臀复合 + 户外快走', minutes: 60 },
          { day: '周六', modes: ['outdoor'], title: 'Zone2 长距离有氧 45m', minutes: 45 },
          { day: '周日', modes: [], title: 'Refeed 放纵餐日 · 严防反弹', minutes: 0, isRefeed: true },
        ],
      },
    },
    {
      id: 'campus_combo',
      badge: '宿舍+操场 · 零器械',
      desc: '不去健身房也能练，居家自重 + 操场有氧两两结合',
      patch: {
        title: '宿舍+操场 · 零器械双模式计划',
        citation: '依据：WHO 成人身体活动指南 · ACSM 自重代谢当量',
        kcalTarget: science.recommendedKcal,
        proteinTarget: science.proteinTarget,
        waterTarget: science.waterBaseline,
        stepsTarget: 10000,
        weeklyWorkoutTarget: 4,
        eatStartHour: 11,
        eatEndHour: 19,
        waterSchedule: '晨起 350ml · 课间每2h 300ml · 跑后补水 500ml',
        mealPlan: [
          { slot: '11:30 首餐', suggestion: '双蛋100g + 无糖豆浆300ml + 甜玉米160g', kcal: 410, protein: 25.5 },
          { slot: '15:00 加餐', suggestion: '即食鸡胸100g + 无糖酸奶150g', kcal: 226, protein: 30 },
          { slot: '18:30 晚餐', suggestion: '食堂半饭120g + 鸡腿去皮+青菜两份', kcal: 510, protein: 36 },
        ],
        weekSchedule: [
          { day: '周一', modes: ['home', 'outdoor'], title: '俯卧撑+卷腹 20m + 操场跑 25m', minutes: 45 },
          { day: '周二', modes: ['outdoor'], title: '快走 / 跳绳燃脂', minutes: 35 },
          { day: '周三', modes: ['home'], title: 'HIIT 燃脂操 + 徒手深蹲', minutes: 30 },
          { day: '周四', modes: [], title: '休息日 · 步数 10k', minutes: 0 },
          { day: '周五', modes: ['home', 'outdoor'], title: '核心平板 + 操场慢跑', minutes: 45 },
          { day: '周六', modes: ['outdoor'], title: '爬坡/骑行/球类有氧', minutes: 50 },
          { day: '周日', modes: [], title: 'Refeed 放纵餐日', minutes: 0, isRefeed: true },
        ],
      },
    },
  ];
}

export function getTodaySchedule(weekSchedule: PlanPatch['weekSchedule'], date?: string): {
  dayLabel: string;
  item: NonNullable<PlanPatch['weekSchedule']>[number] | null;
} {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dayLabel = days[(date ? new Date(date + 'T12:00:00') : new Date()).getDay()];
  const item = weekSchedule?.find((d) => d.day === dayLabel) ?? null;
  return { dayLabel, item };
}

/**
 * Parse natural-language plan mutation commands offline (works 0-latency without API key)
 */
export function parseOfflinePlanCommand(
  text: string,
  science: ScienceProfile
): { reply: string; patch: PlanPatch } | null {
  const blueprints = getCoachBlueprints(science);

  if (/冲刺|狠一点|严格计划|高强/.test(text) && /计划|方案|规划/.test(text)) {
    const bp = blueprints.find((b) => b.id === 'sprint')!;
    return {
      reply: `已按你的代谢数据生成「${bp.patch.title}」：每日 ${bp.patch.kcalTarget} kcal、蛋白 ${bp.patch.proteinTarget}g、喝水 ${bp.patch.waterTarget}ml、每周 ${bp.patch.weeklyWorkoutTarget} 练（12–19 点进食）。点击下方直接覆盖写入网页计划！`,
      patch: bp.patch,
    };
  }
  if (/宿舍|居家|操场|零器械|不去健身房/.test(text) && /计划|方案|规划/.test(text)) {
    const bp = blueprints.find((b) => b.id === 'campus_combo')!;
    return {
      reply: `已生成「${bp.patch.title}」：居家自重 + 操场有氧两两结合，每日 ${bp.patch.kcalTarget} kcal、蛋白 ${bp.patch.proteinTarget}g、喝水 ${bp.patch.waterTarget}ml。点击下方一键写入网页！`,
      patch: bp.patch,
    };
  }
  if (/制定.*计划|新计划|给我规划|稳健计划|保肌计划/.test(text)) {
    const bp = blueprints.find((b) => b.id === 'balanced')!;
    return {
      reply: `按 Mifflin-St Jeor + ISSN 为你排好「${bp.patch.title}」：每日 ${bp.patch.kcalTarget} kcal、蛋白 ${bp.patch.proteinTarget}g、喝水 ${bp.patch.waterTarget}ml、周日 Refeed。点下方直接写入本页！`,
      patch: bp.patch,
    };
  }

  // Parse explicit numeric overrides (e.g. "热量改1600 蛋白120 喝水2800 每周4练")
  const patch: PlanPatch = {};
  const changes: string[] = [];

  const kcalM = text.match(/(?:热量|卡路里|预算|吃)[^\d]{0,4}(\d{3,4})/);
  if (kcalM) {
    const raw = parseInt(kcalM[1], 10);
    const safe = Math.max(science.safeKcalMin, raw);
    patch.kcalTarget = safe;
    changes.push(
      raw < science.safeKcalMin
        ? `热量 ${safe} kcal（已按应用预算下限调整）`
        : `热量 ${safe} kcal`
    );
  }
  const protM = text.match(/(?:蛋白|蛋白质)[^\d]{0,4}(\d{2,3})/);
  if (protM) {
    patch.proteinTarget = parseInt(protM[1], 10);
    changes.push(`蛋白 ${patch.proteinTarget}g`);
  }
  const waterM = text.match(/(?:喝水|饮水|补水|水)[^\d]{0,4}(\d{4})/);
  if (waterM) {
    patch.waterTarget = parseInt(waterM[1], 10);
    changes.push(`喝水 ${patch.waterTarget}ml`);
  }
  const wkM = text.match(/(?:每周|一周)[^\d]{0,3}(\d)\s*(?:次|练|天)/);
  if (wkM) {
    patch.weeklyWorkoutTarget = Math.min(7, Math.max(1, parseInt(wkM[1], 10)));
    changes.push(`每周训练 ${patch.weeklyWorkoutTarget} 天`);
  }
  const winM = text.match(/(\d{1,2})\s*(?:点|:00)?\s*(?:到|-|~|至)\s*(\d{1,2})\s*(?:点|:00)?/);
  if (winM) {
    patch.eatStartHour = parseInt(winM[1], 10);
    patch.eatEndHour = parseInt(winM[2], 10);
    changes.push(`进食窗 ${patch.eatStartHour}:00–${patch.eatEndHour}:00`);
  }

  if (changes.length > 0 && /改|设|调|目标|每周|预算/.test(text)) {
    return {
      reply: `收到，已按你的要求准备好计划修改：${changes.join('、')}。点击下方按钮立刻生效！`,
      patch,
    };
  }
  return null;
}

export function extractPlanPatchFromLLM(raw: string): { text: string; patch?: PlanPatch } {
  const m = raw.match(/```plan-patch\s*([\s\S]*?)```/);
  if (!m) return { text: raw };
  try {
    const parsed = JSON.parse(m[1]) as PlanPatch;
    const text = raw.replace(/```plan-patch[\s\S]*?```/, '').trim();
    return { text: text || '已为你生成新的网页计划修改提案，点击下方即可写入。', patch: parsed };
  } catch {
    return { text: raw };
  }
}

export async function askCoachLLM(
  question: string,
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  input: CoachInput
): Promise<{ text: string; patch?: PlanPatch }> {
  const { settings, science, summary, today, weeklyStats, latestWeight } = input;
  const apiKey = (settings.aiApiKey || settings.visionApiKey || '').trim();
  const baseUrl = (
    settings.aiBaseUrl ||
    settings.visionBaseUrl ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/+$/, '');
  const model = settings.aiModel?.trim() || 'qwen-plus';

  if (/根据记录调整计划|动态调整|按记录调整/.test(question) && !apiKey) {
    return { text: answerQuickQuestionLocally(question, input) + ' 详见「动态计划」。' };
  }
  if (!apiKey) {
    const offlinePlan = parseOfflinePlanCommand(question, science);
    if (offlinePlan) return { text: offlinePlan.reply, patch: offlinePlan.patch };
    return { text: answerQuickQuestionLocally(question, input) };
  }

  const contextBlock = [
    `用户数据：身高${settings.heightCm}cm，当前体重${latestWeight}kg，目标${settings.targetWeight}kg，BMI ${science.bmi}，BMR ${science.bmr}，TDEE ${science.tdee}。`,
    `用户场景：在校大学生，无做饭条件（全靠食堂/便利店/外卖）。`,
    input.review.context,
    `周安排（分钟）：${input.schedule?.map(d => d.day + d.minutes).join('、')}。本地调整预览：${input.review.changes.length ? '已有，提示用户在动态计划中查看' : '维持'}。`,
    `${input.isToday ? '今日' : today.date}实况：已摄入 ${summary.kcalIn}/${settings.kcalTarget} kcal（剩余 ${summary.remainingKcal}），蛋白 ${summary.protein}/${settings.proteinTarget}g，喝水 ${summary.waterMl}/${settings.waterTarget}ml，运动 ${summary.workoutMin}m（-${summary.workoutKcal} kcal），步数 ${today.steps}，放纵餐状态：${today.cheatUsed ? '今日已开启' : '未开启'}。`,
    `近7天含所选日训练 ${weeklyStats.workoutDays}/${settings.weeklyWorkoutTarget} 天。`,
  ].join('\n');

  const systemPrompt = `你是「轻律 · Fit」的严格督促派科学减脂私教。
风格铁律：
1. 根据两周饮食、周均体重和训练记录，给出一个可行调整。未记不代表没吃或没练。严禁惩罚性补练、跳餐或根据单日波动减餐。对动态计划只解释原因，不输出修改代码。
2. 每条建议必须基于 Mifflin-St Jeor、ISSN 保肌、ACSM 运动消耗、中国医学营养治疗指南等权威依据，严禁建议低于安全底线 ${science.safeKcalMin} kcal；
3. 饮食建议只给食堂/便利店/外卖免烹饪方案，带具体克数；
4. 回复严格控制在 120 字以内，手机上 3 秒看完；
5. 仅当用户明确指定目标数值并要求“制定计划/调整热量/改蛋白/改喝水/改每周训练/改断食窗口”时，在回复末尾附一个标准 JSON 代码块（前端会自动解析成一键修改网页计划的按钮）：
\`\`\`plan-patch
{"kcalTarget":1650,"proteinTarget":115,"waterTarget":2600,"weeklyWorkoutTarget":4,"eatStartHour":12,"eatEndHour":20}
\`\`\`
只包含需要修改的字段即可。

当前用户实时档案：
${contextBlock}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    signal: AbortSignal.timeout?.(45000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.5,
      max_tokens: 340,
      messages: [
        { role: 'system', content: systemPrompt },
        ...history.slice(-6),
        { role: 'user', content: question },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`API ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const reply = data.choices?.[0]?.message?.content?.trim();
  if (!reply) throw new Error('空回复');
  const result = extractPlanPatchFromLLM(reply);
  if (/根据记录调整计划|动态调整|按记录调整/.test(question)) return { text: result.text };
  if (!result.patch) return { text: result.text };
  if (typeof result.patch !== 'object' || Array.isArray(result.patch)) return { text: '计划格式无效，未生成修改。' };
  // The provider cannot supply arbitrary schedule objects or targets the user did not specify.
  const requested = /改|设|调|目标|每周|预算/.test(question)
    ? parseOfflinePlanCommand(question, science)?.patch : undefined;
  const numeric: PlanPatch = {};
  for (const key of ['kcalTarget', 'proteinTarget', 'waterTarget', 'weeklyWorkoutTarget', 'eatStartHour', 'eatEndHour'] as const) {
    const value = result.patch[key];
    if (typeof value === 'number' && value === requested?.[key] && !requested?.title) numeric[key] = value;
  }
  if (!Object.keys(numeric).length || Object.keys(numeric).length !== Object.keys(result.patch).length) {
    return { text: '建议与明确指定的目标不一致，未生成修改。可在「动态计划」查看本地建议。' };
  }
  return { text: result.text, patch: numeric };
}
