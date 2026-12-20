import type { AppSettings, DayRecord, PlanPatch, WeightEntry, WorkoutMode } from '../types';
import type { IntensityLevel, ScienceProfile } from './science';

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
    | { type: 'open_meal' }
    | {
        type: 'log_workout';
        modes: WorkoutMode[];
        tags: string[];
        minutes: number;
        intensity: IntensityLevel;
        met: number;
      };
}

export interface CoachSnapshot {
  bannerSeverity: CoachSeverity;
  bannerText: string;
  timeSlotTag: string;
  moodLabel: string;
  score: number; // 0-100 strict execution score today
  cards: CoachActionCard[];
  weeklyVerdict: string;
  weeklyItems: Array<{ label: string; status: CoachSeverity; citation: string; detail: string }>;
}

export interface CoachInput {
  today: DayRecord;
  settings: AppSettings;
  science: ScienceProfile;
  latestWeight: number;
  weights: WeightEntry[];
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
  const { today, settings, science, summary, weeklyStats, cheatStatus, weights, latestWeight } =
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
      verdict: '本周 Refeed 已启用，吃爽这一顿稳住瘦素，但绝不允许演变成全天暴食。',
      task: '餐后立刻补水 500ml，明天直接恢复标准热量缺口。',
      actionLabel: '补水 +500ml',
      actionPayload: { type: 'water', ml: 500 },
    });
  } else if (summary.remainingKcal < 0) {
    const over = Math.abs(summary.remainingKcal);
    const walkMin = Math.max(20, Math.min(75, Math.round(over / 6)));
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'alert',
      headline: `已超预算 +${over} kcal`,
      citation: '依据：中国超重/肥胖医学营养治疗指南(2021)',
      verdict: '今日 CRD 限能量红线已破，立刻停口，禁止再摄入任何含糖饮品与加餐。',
      task: `补救任务：去户外快走 ${walkMin} 分钟（ACSM 4.3 MET）抵消超标热量。`,
      actionLabel: `一键记户外快走 ${walkMin}m`,
      actionPayload: {
        type: 'log_workout',
        modes: ['outdoor'],
        tags: ['快走'],
        minutes: walkMin,
        intensity: 'moderate',
        met: 4.3,
      },
    });
  } else if (proteinGap > 35 && hour >= 16) {
    cards.push({
      id: 'diet',
      domain: 'diet',
      severity: 'warn',
      headline: `蛋白缺口 ${proteinGap}g`,
      citation: '依据：ISSN 国际运动营养学会保肌立场 (1.4–1.8g/kg)',
      verdict: `热量还剩 ${summary.remainingKcal} kcal，但蛋白严重不足，继续这样掉秤会优先分解肌肉。`,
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
      verdict: '临床统计漏记饮食是减脂反弹头号诱因，不记就等于失控。',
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
  if (today.workouts.length === 0) {
    const isLate = hour >= 18;
    const isBehind = weeklyWorkoutsLeft > 0;
    cards.push({
      id: 'workout',
      domain: 'workout',
      severity: isLate && isBehind ? 'alert' : isBehind ? 'warn' : 'ok',
      headline: isBehind ? `今日未动 · 本周差 ${weeklyWorkoutsLeft} 次` : '今日暂无训练',
      citation: '依据：WHO 身体活动指南 · ACSM 抗阻+有氧标准',
      verdict: isBehind
        ? '别找借口，本周抗阻/有氧指标还没交卷，纯节食不练会直接拉低静息代谢。'
        : '本周训练次数已达标，但日常 NEAT 步数别躺平。',
      task: isLate
        ? '来不及去健身房就宿舍开练：25 分钟 HIIT 燃脂操 + 拉伸立刻交卷。'
        : '执行「健身房推/拉 40m + 爬坡 15m」或「居家核心 + 操场慢跑 45m」。',
      actionLabel: isLate ? '直接记居家 25m' : '记组合练 45m',
      actionPayload: isLate
        ? {
            type: 'log_workout',
            modes: ['home'],
            tags: ['HIIT 燃脂操', '泡沫轴拉伸'],
            minutes: 25,
            intensity: 'vigorous',
            met: 6.5,
          }
        : {
            type: 'log_workout',
            modes: ['home', 'outdoor'],
            tags: ['核心卷腹', '操场慢跑'],
            minutes: 45,
            intensity: 'moderate',
            met: 6.0,
          },
    });
  } else {
    cards.push({
      id: 'workout',
      domain: 'workout',
      severity: 'ok',
      headline: `已练 ${summary.workoutMin}m · 消耗 ${summary.workoutKcal} kcal`,
      citation: '依据：ACSM 代谢当量实算 · ISSN 练后蛋白窗口',
      verdict: '训练执行到位！练完严禁用奶茶宵夜“补偿性进食”，把缺口吃回去最亏。',
      task: '练后 1 小时内补足 25–30g 优质蛋白与 500ml 水，今晚睡够 7.5 小时。',
    });
  }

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
      verdict: '轻度脱水会直接诱发假性饥饿，并降低脂肪氧化与训练表现。',
      task: '现在立刻喝 500ml 白开水，别等口渴信号才补水。',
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
      verdict: '进度在线，保持少量多次，餐前喝 300ml 最有助于减少正餐过量。',
      task: '睡前 1 小时把最后额度喝完，明天晨重波动更稳。',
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
      task: '21 点后小口润喉即可，保障深度睡眠与生长激素分泌。',
    });
  }

  // Strict execution score (0–100)
  let score = 100;
  if (summary.remainingKcal < 0 && !today.cheatUsed) score -= Math.min(35, Math.round(Math.abs(summary.remainingKcal) / 15));
  if (summary.kcalIn === 0 && hour >= 13) score -= 20;
  if (proteinGap > 35 && hour >= 16) score -= 18;
  if (today.workouts.length === 0 && hour >= 18 && weeklyWorkoutsLeft > 0) score -= 20;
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

  let bannerText = '';
  if (bannerSeverity === 'alert') {
    bannerText = `${priorityCard.headline}，${priorityCard.task.replace(/^补救任务：/, '')}`;
  } else if (hour >= 21 && !today.cheatUsed) {
    bannerText =
      summary.remainingKcal >= 0
        ? `宵夜防线已开启 · 今日剩 ${summary.remainingKcal} kcal，饿了只喝温水，明早稳掉秤。`
        : `${priorityCard.headline}，今晚严守停口，别让夜宵毁掉一整天。`;
  } else if (hour >= 6 && hour < 11 && summary.kcalIn === 0) {
    bannerText = `早安！空腹称重后先喝 350ml 温水，今日预算 ${settings.kcalTarget} kcal、蛋白 ${settings.proteinTarget}g。`;
  } else if (proteinGap > 35 && hour >= 15) {
    bannerText = `蛋白缺口 ${proteinGap}g · 下顿优先即食鸡胸100g 或清汤麻辣烫（多肉蛋少主食）。`;
  } else {
    bannerText = `${priorityCard.headline} · ${priorityCard.task}`;
  }

  // Weekly strict audit
  const recentWeights = weights.slice(-2);
  let weightTrendDetail = `当前 ${latestWeight.toFixed(2)}kg，记得每周一固定空腹称重对账。`;
  let weightSeverity: CoachSeverity = 'ok';
  if (recentWeights.length >= 2) {
    const delta = Math.round((recentWeights[1].kg - recentWeights[0].kg) * 100) / 100;
    if (delta < -1.5) {
      weightSeverity = 'warn';
      weightTrendDetail = `近期下降 ${Math.abs(delta)}kg 偏快，严防掉肌，热量不得低于 ${science.safeKcalMin} kcal。`;
    } else if (delta <= -0.3) {
      weightSeverity = 'ok';
      weightTrendDetail = `近期下降 ${Math.abs(delta)}kg，稳在黄金减脂带，继续保持。`;
    } else {
      weightSeverity = 'alert';
      weightTrendDetail = `体重停滞/反弹（${delta >= 0 ? '+' : ''}${delta}kg），下周主食每餐减 30g + 步数拉满 10k。`;
    }
  }

  const weeklyItems: CoachSnapshot['weeklyItems'] = [
    {
      label: '训练出勤',
      status: weeklyStats.workoutDays >= settings.weeklyWorkoutTarget ? 'ok' : 'alert',
      citation: 'WHO 活动指南 · ACSM',
      detail: `本周 ${weeklyStats.workoutDays}/${settings.weeklyWorkoutTarget} 天${
        weeklyStats.workoutDays >= settings.weeklyWorkoutTarget
          ? '，达到抗阻+有氧周频标准。'
          : '，出勤不足，剩下几天必须补齐以防瘦体重流失。'
      }`,
    },
    {
      label: '热量均线',
      status:
        weeklyStats.avgKcal === 0
          ? 'warn'
          : weeklyStats.avgKcal < science.safeKcalMin
            ? 'warn'
            : weeklyStats.avgKcal <= settings.kcalTarget + 80
              ? 'ok'
              : 'alert',
      citation: '中国医学营养治疗指南(2021)',
      detail:
        weeklyStats.avgKcal === 0
          ? '本周记录太少，缺乏数据无法精准评估 CRD 缺口。'
          : `近7天均摄入 ${weeklyStats.avgKcal} kcal（临床安全底线 ${science.safeKcalMin}，目标 ${settings.kcalTarget}）。`,
    },
    {
      label: '体重走势',
      status: weightSeverity,
      citation: 'WS/T 428 · 安全速率 0.5–1kg/周',
      detail: weightTrendDetail,
    },
    {
      label: 'Refeed 节奏',
      status: 'ok',
      citation: 'MATADOR 间歇限能研究',
      detail: cheatStatus.unlocked
        ? '7 天集章已满，本周放纵券可用，用完次日立刻回归缺口。'
        : `放纵餐集章 ${cheatStatus.stamps}/${cheatStatus.cycle}，先严守缺口再领周期回补。`,
    },
  ];

  const weeklyVerdict =
    weeklyItems.some((i) => i.status === 'alert')
      ? '本周执行有明显漏洞，先补齐标红项，别指望躺瘦。'
      : weeklyItems.some((i) => i.status === 'warn')
        ? '整体及格但不够狠，把记录和蛋白拉满掉秤才稳。'
        : '本周纪律拉满，保持这个节奏 75kg 稳稳拿下。';

  return {
    bannerSeverity,
    bannerText,
    timeSlotTag,
    moodLabel,
    score,
    cards,
    weeklyVerdict,
    weeklyItems,
  };
}

/**
 * Offline instant answer for the 4 quick-ask coach pills when no LLM API key is configured.
 */
export function answerQuickQuestionLocally(question: string, input: CoachInput): string {
  const { summary, settings, science, cheatStatus } = input;
  const pGap = Math.max(0, Math.round(settings.proteinTarget - summary.protein));

  if (question.includes('吃啥') || question.includes('下顿')) {
    if (summary.remainingKcal < 0) {
      return `你已经超预算 ${Math.abs(summary.remainingKcal)} kcal 了，别想着下顿了！现在只允许喝水或无糖茶，明天早上正常开吃。`;
    }
    if (summary.remainingKcal < 350) {
      return `只剩 ${summary.remainingKcal} kcal，蛋白还差 ${pGap}g。去便利店直接拿：1 袋即食鸡胸肉(100g, 133kcal) + 1 颗卤蛋(50g, 72kcal)，吃完立刻停口。`;
    }
    return `还剩 ${summary.remainingKcal} kcal、蛋白缺口 ${pGap}g。推荐食堂/外卖直接选：清汤麻辣烫(多绿叶菜+瘦肉/鸡胸+1颗蛋，去麻酱) 或 减脂轻食盒(380g)，米饭最多留半碗。`;
  }

  if (question.includes('偷懒') || question.includes('补')) {
    return `承认偷懒比找借口强。立刻执行二选一：① 宿舍原地做 25 分钟 HIIT + 平板支撑（消耗约 ${Math.round(
      6.5 * input.latestWeight * (25 / 60) * 1.05
    )} kcal）；② 下楼操场快走/慢跑 35 分钟。现在换鞋，别等 10 分钟后！`;
  }

  if (question.includes('夜宵') || question.includes('嘴馋')) {
    return `90% 的夜宵冲动都是缺水+无聊！先立刻喝 400ml 温水等 15 分钟。如果还真饿得睡不着，且没超预算，只准吃 1 颗水煮蛋或 100g 无糖酸奶——绝不碰烧烤奶茶炸鸡。`;
  }

  return `你当前 BMR ${science.bmr}、TDEE ${science.tdee}。体重没掉先查三件事：① 酱汁/饮品隐形热量有没有漏记；② 近 7 天蛋白是否每天 ≥ ${settings.proteinTarget}g；③ 每周力量/有氧是否做到 ${settings.weeklyWorkoutTarget} 次。若已严格执行两周仍停滞，用好 7 天 Refeed 放纵券（当前 ${cheatStatus.stamps}/${cheatStatus.cycle}）稳一下瘦素，再把主食每餐减 30g。`;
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

export function getTodaySchedule(weekSchedule: PlanPatch['weekSchedule']): {
  dayLabel: string;
  item: NonNullable<PlanPatch['weekSchedule']>[number] | null;
} {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  const dayLabel = days[new Date().getDay()];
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
        ? `热量 ${safe} kcal（已按临床安全底线防代谢损伤托底）`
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

  if (changes.length > 0) {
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

  if (!apiKey) {
    const offlinePlan = parseOfflinePlanCommand(question, science);
    if (offlinePlan) return { text: offlinePlan.reply, patch: offlinePlan.patch };
    return { text: answerQuickQuestionLocally(question, input) };
  }

  const contextBlock = [
    `用户数据：身高${settings.heightCm}cm，当前体重${latestWeight}kg，目标${settings.targetWeight}kg，BMI ${science.bmi}，BMR ${science.bmr}，TDEE ${science.tdee}。`,
    `用户场景：在校大学生，无做饭条件（全靠食堂/便利店/外卖）。`,
    `今日实况：已摄入 ${summary.kcalIn}/${settings.kcalTarget} kcal（剩余 ${summary.remainingKcal}），蛋白 ${summary.protein}/${settings.proteinTarget}g，喝水 ${summary.waterMl}/${settings.waterTarget}ml，运动 ${summary.workoutMin}m（-${summary.workoutKcal} kcal），步数 ${today.steps}，放纵餐状态：${today.cheatUsed ? '今日已开启' : '未开启'}。`,
    `本周出勤：训练 ${weeklyStats.workoutDays}/${settings.weeklyWorkoutTarget} 天，近7天均摄入 ${weeklyStats.avgKcal} kcal。`,
  ].join('\n');

  const systemPrompt = `你是「轻律 · Fit」的严格督促派科学减脂私教。
风格铁律：
1. 严格直接、不废话、不客套，直接点出超标/偷懒/蛋白不足等问题，给出明确可执行的补救任务；
2. 每条建议必须基于 Mifflin-St Jeor、ISSN 保肌、ACSM 运动消耗、中国医学营养治疗指南等权威依据，严禁建议低于安全底线 ${science.safeKcalMin} kcal；
3. 饮食建议只给食堂/便利店/外卖免烹饪方案，带具体克数；
4. 回复严格控制在 120 字以内，手机上 3 秒看完；
5. 当用户要求“制定计划/调整热量/改蛋白/改喝水/改每周训练/改断食窗口”时，在回复末尾附一个标准 JSON 代码块（前端会自动解析成一键修改网页计划的按钮）：
\`\`\`plan-patch
{"kcalTarget":1650,"proteinTarget":115,"waterTarget":2600,"weeklyWorkoutTarget":4,"eatStartHour":12,"eatEndHour":20}
\`\`\`
只包含需要修改的字段即可。

当前用户实时档案：
${contextBlock}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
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
  return extractPlanPatchFromLLM(reply);
}
