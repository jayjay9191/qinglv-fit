import type { CompactFood, DrinkType, QuickMealPreset, WorkoutMode } from '../types';
import type { IntensityLevel } from '../utils/science';

// Curated lean 10-item student presets with authoritative CN6 gram weights & portion breakdowns
export const DEFAULT_PRESETS: QuickMealPreset[] = [
  // 食堂 4 项
  {
    id: 'c1',
    name: '食堂半饭+两荤一素',
    grams: 420,
    portionNote: '熟饭120g + 荤150g + 素150g',
    kcal: 560,
    protein: 32,
    category: 'canteen',
    emoji: '🍱',
  },
  {
    id: 'c2',
    name: '清汤麻辣烫',
    grams: 500,
    portionNote: '蔬菜260g + 肉蛋140g + 主食100g',
    kcal: 480,
    protein: 30,
    category: 'canteen',
    emoji: '🍲',
  },
  {
    id: 'c3',
    name: '减脂轻食盒',
    grams: 380,
    portionNote: '鸡胸120g + 粗粮110g + 蔬果150g',
    kcal: 430,
    protein: 34,
    category: 'canteen',
    emoji: '🥗',
  },
  {
    id: 'c4',
    name: '盖浇饭（少汁半饭）',
    grams: 360,
    portionNote: '熟饭130g + 浇头230g',
    kcal: 580,
    protein: 24,
    category: 'canteen',
    emoji: '🍛',
  },
  // 便利店 4 项
  {
    id: 's1',
    name: '即食鸡胸肉',
    grams: 100,
    portionNote: '1 袋标准装 · 100g',
    kcal: 133,
    protein: 24.6,
    category: 'store',
    emoji: '🥩',
  },
  {
    id: 's2',
    name: '卤蛋 / 水煮蛋',
    grams: 50,
    portionNote: '1 颗去壳可食部 · 50g',
    kcal: 72,
    protein: 6.5,
    category: 'store',
    emoji: '🥚',
  },
  {
    id: 's3',
    name: '甜玉米 / 烤红薯',
    grams: 160,
    portionNote: '1 根玉米可食部 / 中个红薯',
    kcal: 175,
    protein: 4.5,
    category: 'store',
    emoji: '🌽',
  },
  {
    id: 's4',
    name: '无糖酸奶',
    grams: 150,
    portionNote: '1 小杯 · 150g',
    kcal: 93,
    protein: 5.3,
    category: 'store',
    emoji: '🥛',
  },
  // 早餐 2 项
  {
    id: 'b1',
    name: '全麦吐司+纯牛奶',
    grams: 310,
    portionNote: '全麦吐司60g + 纯牛奶250ml',
    kcal: 283,
    protein: 12.6,
    category: 'breakfast',
    emoji: '🍞',
  },
  {
    id: 'b2',
    name: '双蛋+无糖豆浆',
    grams: 400,
    portionNote: '双蛋100g + 无糖豆浆300ml',
    kcal: 235,
    protein: 21,
    category: 'breakfast',
    emoji: '🫘',
  },
];

// Clean everyday staples shown before typing in food search (replaces messy raw table rows)
export const CURATED_STAPLES: CompactFood[] = [
  ['熟白米饭', 116, 2.6, 25.9, 0.3],
  ['鸡胸肉（熟）', 133, 24.6, 0.6, 3.2],
  ['水煮鸡蛋', 144, 13.3, 1.5, 8.8],
  ['瘦牛肉', 125, 20.2, 1.2, 4.2],
  ['鲜虾仁', 85, 18.6, 0.8, 0.8],
  ['全麦面包', 246, 8.5, 46.2, 2.8],
  ['甜玉米（可食部）', 112, 4.0, 22.8, 1.2],
  ['烤红薯', 102, 1.4, 24.7, 0.2],
  ['纯牛奶', 54, 3.0, 3.4, 3.2],
  ['无糖酸奶', 62, 3.5, 4.5, 3.1],
  ['西兰花', 36, 4.1, 4.3, 0.6],
  ['香蕉', 93, 1.4, 22.0, 0.2],
];

export const DRINK_META: Record<
  DrinkType,
  { label: string; factor: number; defaultMl: number; color: string }
> = {
  water: { label: '白开水', factor: 1.0, defaultMl: 250, color: '#38BDF8' },
  tea: { label: '无糖茶', factor: 0.95, defaultMl: 300, color: '#34D399' },
  coffee: { label: '黑咖啡', factor: 0.85, defaultMl: 250, color: '#D6A46F' },
};

export interface ExerciseItem {
  name: string;
  met: number;
  focus: string;
}

export const WORKOUT_MODES: Record<
  WorkoutMode,
  {
    label: string;
    short: string;
    defaultMet: number;
    exercises: ExerciseItem[];
  }
> = {
  home: {
    label: '居家',
    short: '居家',
    defaultMet: 5.0,
    exercises: [
      { name: '俯卧撑', met: 5.5, focus: '胸/三头' },
      { name: '徒手深蹲', met: 5.0, focus: '下肢' },
      { name: '核心卷腹', met: 4.5, focus: '腹肌' },
      { name: '平板支撑', met: 4.0, focus: '核心' },
      { name: 'HIIT 燃脂操', met: 8.0, focus: '全身有氧' },
      { name: '波比跳', met: 8.5, focus: '心肺爆发' },
      { name: '哑铃/弹力带', met: 5.2, focus: '抗阻塑形' },
      { name: '泡沫轴拉伸', met: 2.5, focus: '恢复放松' },
    ],
  },
  outdoor: {
    label: '户外',
    short: '户外',
    defaultMet: 7.0,
    exercises: [
      { name: '操场慢跑', met: 7.5, focus: 'Zone2 燃脂' },
      { name: '间歇冲刺跑', met: 10.0, focus: 'VO2max' },
      { name: '快走', met: 4.3, focus: '低冲击有氧' },
      { name: '跳绳', met: 9.8, focus: '高效燃脂' },
      { name: '骑行', met: 6.8, focus: '护膝耐力' },
      { name: '爬楼/爬坡', met: 8.0, focus: '臀腿心肺' },
      { name: '单杠引体', met: 6.0, focus: '背部拉力' },
      { name: '球类运动', met: 7.2, focus: '综合体能' },
    ],
  },
  gym: {
    label: '健身房',
    short: '健身房',
    defaultMet: 6.0,
    exercises: [
      { name: '推日·胸肩三头', met: 5.8, focus: '上肢推力' },
      { name: '拉日·背二头', met: 5.8, focus: '上肢拉力' },
      { name: '腿臀分化', met: 6.5, focus: '大肌群代谢' },
      { name: '爬坡机 12°', met: 7.5, focus: '黄金燃脂' },
      { name: '椭圆机', met: 5.5, focus: '大体重护膝' },
      { name: '划船机', met: 7.0, focus: '全身有氧' },
      { name: '硬拉/深蹲', met: 6.8, focus: '复合力量' },
      { name: '核心器械', met: 4.5, focus: '腹斜肌' },
    ],
  },
};

export interface ComboTemplate {
  id: string;
  label: string;
  modes: WorkoutMode[];
  tags: string[];
  minutes: number;
  intensity: IntensityLevel;
  note: string;
}

export const WORKOUT_COMBO_TEMPLATES: ComboTemplate[] = [
  {
    id: 't1',
    label: '力训 + 爬坡',
    modes: ['gym'],
    tags: ['推日·胸肩三头', '爬坡机 12°'],
    minutes: 60,
    intensity: 'moderate',
    note: '减脂保肌黄金配',
  },
  {
    id: 't2',
    label: '居家核心 + 操场跑',
    modes: ['home', 'outdoor'],
    tags: ['核心卷腹', '操场慢跑'],
    minutes: 45,
    intensity: 'moderate',
    note: '零器械高效组合',
  },
  {
    id: 't3',
    label: '健身房 + 户外快走',
    modes: ['gym', 'outdoor'],
    tags: ['拉日·背二头', '快走'],
    minutes: 55,
    intensity: 'moderate',
    note: '护膝低皮质醇',
  },
  {
    id: 't4',
    label: '宿舍20m燃脂',
    modes: ['home'],
    tags: ['HIIT 燃脂操', '泡沫轴拉伸'],
    minutes: 25,
    intensity: 'vigorous',
    note: '雨天/忙时保底',
  },
];

export const PITFALL_TIPS: Array<{ ok: boolean; badge: string; text: string }> = [
  { ok: true, badge: '控 GI', text: '进食顺序：先蔬菜 → 再肉蛋 → 最后主食' },
  { ok: true, badge: '饱腹 20m', text: '餐前先喝 300ml 水，细嚼慢咽防过量' },
  { ok: true, badge: 'TEF 产热', text: '蛋白优先：鸡胸/瘦牛/鸡蛋食物热效应最高' },
  { ok: true, badge: '麻辣烫', text: '选清汤底，麻酱减半，多拿绿叶菜+豆制品' },
  { ok: false, badge: '隐形油', text: '盖浇饭/黄焖鸡少淋汤汁，米饭主动留一半' },
  { ok: false, badge: '液体糖', text: '奶茶果汁换冰美式/无糖茶，省下 300+ kcal' },
  { ok: true, badge: '便利店', text: '黄金组合：即食鸡胸 + 卤蛋 + 玉米/烤红薯' },
  { ok: true, badge: 'Refeed', text: '每周 1 顿放纵餐稳瘦素，次日多喝水归位' },
];

export function translateRemainingKcal(remaining: number, isCheat: boolean): string {
  if (isCheat) return 'Refeed 稳瘦素模式 · 多喝水，明天归位';
  if (remaining >= 900) return '≈ 两顿清淡正餐 + 1 份高蛋白加餐';
  if (remaining >= 550) return '≈ 1 顿食堂半饭两荤一素';
  if (remaining >= 360) return '≈ 1 盒轻食或清汤麻辣烫';
  if (remaining >= 180) return '≈ 1 块鸡胸肉 + 1 颗卤蛋';
  if (remaining >= 60) return '≈ 1 颗卤蛋或 1 杯无糖酸奶';
  if (remaining >= 0) return '今日热量预算精准收官';
  const over = Math.abs(remaining);
  const walkMin = Math.max(10, Math.round(over / 5.5));
  return `超预算 ${over} kcal · 约需快走 ${walkMin} 分钟`;
}

export function getTimeAtmosphere(hour: number): { greeting: string; hint: string } {
  if (hour < 10) return { greeting: '早安', hint: '先补水激活代谢' };
  if (hour < 14) return { greeting: '午间', hint: '先菜后肉留半饭' };
  if (hour < 18) return { greeting: '下午', hint: '补水防假性饥饿' };
  if (hour < 21) return { greeting: '晚间', hint: '补蛋白，控精碳' };
  return { greeting: '夜静', hint: '停口喝水早点睡' };
}
