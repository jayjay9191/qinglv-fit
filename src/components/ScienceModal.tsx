import { BookOpenCheck, ShieldCheck, X } from 'lucide-react';
import type { AppSettings } from '../types';
import type { ScienceProfile } from '../utils/science';

interface ScienceModalProps {
  open: boolean;
  weightKg: number;
  settings: AppSettings;
  science: ScienceProfile;
  onClose: () => void;
}

export function ScienceModal({
  open,
  weightKg,
  settings,
  science,
  onClose,
}: ScienceModalProps) {
  if (!open) return null;

  const items = [
    {
      title: '基础代谢 BMR & 日消耗 TDEE',
      value: `${science.bmr} / ${science.tdee} kcal`,
      source: 'Mifflin-St Jeor (Am J Clin Nutr, 1990)',
      formula:
        settings.sex === 'male'
          ? `10×${weightKg} + 6.25×${settings.heightCm} − 5×${settings.age} + 5 = ${science.bmr} kcal，乘以活动系数 ${settings.activityFactor}`
          : `10×${weightKg} + 6.25×${settings.heightCm} − 5×${settings.age} − 161 = ${science.bmr} kcal，乘以活动系数 ${settings.activityFactor}`,
    },
    {
      title: '临床安全热量底线 & CRD 缺口',
      value: `推荐 ${science.recommendedKcal} · 底线 ≥${science.safeKcalMin} kcal`,
      source: '《中国超重/肥胖医学营养治疗指南 (2021)》',
      formula:
        '标准限能量平衡膳食 (CRD) 建议日缺口 500–750 kcal；严禁长期低于安全底线，防止瘦体重流失与基础代谢下调。',
    },
    {
      title: '减脂期保肌蛋白质目标',
      value: `${science.proteinTarget} g / 天`,
      source: 'ISSN 国际运动营养学会立场声明 (2017)',
      formula:
        '热量缺口期按目标/去脂体重 1.4–1.8 g/kg 供给优质蛋白，最大化维持肌肉量与饱腹感。',
    },
    {
      title: 'BMI 体质判定标准（中国人群）',
      value: `BMI ${science.bmi} · ${science.bmiStatus}`,
      source: '国家卫健委 WS/T 428-2013《成人体重判定》',
      formula: '中国成人标准：18.5–23.9 正常，24.0–27.9 超重，≥28.0 肥胖（较 WHO 欧美阈值更严格）。',
    },
    {
      title: '运动热量与饮水基准',
      value: `饮水 ${science.waterBaseline} ml · ACSM MET 实算`,
      source: 'ACSM 体力活动纲要 ·《中国居民膳食指南 (2022)》',
      formula:
        '运动消耗 = MET × 体重(kg) × 时长(h) × 1.05；饮水按体重 30 ml/kg 动态计算，茶按 95%、美式按 85% 净水合折算。',
    },
    {
      title: '7 日周期 Refeed 放纵餐机制',
      value: '7 天集章 · 1 顿高碳回补',
      source: 'MATADOR 间歇限能随机对照研究 (Int J Obes)',
      formula:
        '周期性单餐回补有助于缓解瘦素下降与心理剥夺感，前提是严守单餐边界、次日立刻恢复标准缺口。',
    },
  ];

  return (
    <div
      className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
      onClick={onClose}
    >
      <div
        className="animate-sheet-up pb-safe flex max-h-[84vh] w-full max-w-[430px] flex-col rounded-t-[28px] border-t border-black/[0.06] bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-1">
          <div className="mx-auto h-1 w-10 rounded-full bg-black/10" />
        </div>

        <div className="flex items-center justify-between px-4 pb-3 pt-1">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
              <BookOpenCheck className="h-4 w-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#111318]">科学模型与文献溯源</h3>
              <p className="text-[11px] text-[#6B7280]">所有目标均基于循证营养与运动医学公式实时计算</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#6B7280]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="no-scrollbar flex-1 space-y-2.5 overflow-y-auto px-4 pb-5">
          {items.map((item) => (
            <div
              key={item.title}
              className="rounded-2xl border border-black/[0.06] bg-[#F8F9FB] p-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-bold text-[#111318]">{item.title}</div>
                <span className="mono shrink-0 rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-[#059669] ring-1 ring-[#10B981]/20">
                  {item.value}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1 text-[10px] font-medium text-[#0284C7]">
                <ShieldCheck className="h-3 w-3 shrink-0" />
                <span>{item.source}</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#4B5563]">{item.formula}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
