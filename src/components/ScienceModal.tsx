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
      title: '静息与全天消耗估算',
      value: `${science.bmr} / ${science.tdee} kcal`,
      href:'https://pubmed.ncbi.nlm.nih.gov/2305711/', source: 'Mifflin-St Jeor (Am J Clin Nutr, 1990)',
      formula:
        settings.sex === 'male'
          ? `10×${weightKg} + 6.25×${settings.heightCm} − 5×${settings.age} + 5 = ${science.bmr} kcal，乘以活动系数 ${settings.activityFactor}`
          : `10×${weightKg} + 6.25×${settings.heightCm} − 5×${settings.age} − 161 = ${science.bmr} kcal，乘以活动系数 ${settings.activityFactor}`,
    },
    { title:'成人 BMI · 中国标准',value:String(science.bmi),source:'国家卫健委 · WS/T 428—2013',
      href:'https://www.nhc.gov.cn/ewebeditor/uploadfile/2013/08/20130808135715967.pdf#page=4',
      formula:'按体重 kg ÷ 身高 m 的平方估算。18.5、24、28 为分类界值。BMI 不能单独判断体脂和健康状况。' },
    { title:'初始预算 · 轻律规则',value:science.recommendedKcal+' kcal',source:'产品估算，并非医学处方',href:'',
      formula:'日消耗已含活动，不再叠加步数和训练。BMI 低于 24 或达到目标时按维持估算。温和与稳步减量分别最多减 300、500 kcal，且不超过日消耗的 20%，向上取整至 50 kcal。应用下限取男 1600 或女 1400 与静息估算的 85% 中较高者，向上取整至 50。若新体重使预算低于应用下限，会自动补到下限。弹性餐周期仅用于记录。' },
    { title:'蛋白质 · 轻律估算',value:science.proteinTarget+' g',source:'ISSN 立场声明 · 2017',href:'https://pubmed.ncbi.nlm.nih.gov/28642676/',
      formula:'ISSN 对健康运动人群给出每日每公斤 1.4–2 g 参考范围。轻律取 1.4，计算体重最高按 BMI 24 折算，取整到 5g。封顶与取整是应用选择，不是人人必须吃够的量。' },
    { title:'饮水起点',value:science.waterBaseline+' ml',source:'国家卫健委 · 中国公民健康素养第 31 条',href:'https://www.nhc.gov.cn/xcs/c100123/202404/c30d31cb877749ce94ce23d2c55ad973/files/1733220375762_77083.pdf#page=26',
      formula:'温和气候、低活动量下，成年男性 1700 ml、女性 1500 ml。随气温和出汗调整，记录量不能判断是否缺水。' },
    { title:'成人活动参考',value:'每周',source:'WHO · 身体活动',href:'https://www.who.int/europe/news-room/fact-sheets/item/physical-activity/',
      formula:'每周累计 150–300 分钟中等强度有氧或等量活动，并至少 2 天强化主要肌群。应用周计划按经验和场景起步，未必达到指南总量。' },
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
              <p className="text-[11px] text-[#6B7280]">蓝色链接可查原文 · 目标为估算，可按记录调整</p>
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
                {item.href ? <a href={item.href} target="_blank" rel="noreferrer" className="underline">{item.source} ↗</a> : <span className="text-gray-500">{item.source}</span>}
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-[#4B5563]">{item.formula}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
