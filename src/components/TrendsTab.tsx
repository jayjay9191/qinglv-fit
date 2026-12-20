import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  RotateCcw,
  Scale,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { AppSettings, DayRecord, WeightEntry } from '../types';
import { calcAdaptiveExpenditure, type ScienceProfile } from '../utils/science';
import { playSuccess, playTick } from '../utils/sound';
import { TactileRuler } from './TactileRuler';

interface TrendsTabProps {
  weights: WeightEntry[];
  days: Record<string, DayRecord>;
  settings: AppSettings;
  science: ScienceProfile;
  weeklyStats: {
    workoutDays: number;
    waterHitDays: number;
    proteinHitDays: number;
    avgKcal: number;
  };
  needsBackup: boolean;
  onLogWeight: (kg: number) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onApplyScienceTargets: () => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
  onCopyMarkdownRow: () => string;
  onResetForFreshStart: () => void;
}

const ACTIVITY_OPTIONS = [
  { val: 1.2, label: '久坐' },
  { val: 1.375, label: '轻动' },
  { val: 1.55, label: '中等' },
  { val: 1.725, label: '高活' },
];

export function TrendsTab({
  weights,
  days,
  settings,
  science,
  weeklyStats,
  needsBackup,
  onLogWeight,
  onUpdateSettings,
  onApplyScienceTargets,
  onExportJson,
  onImportJson,
  onCopyMarkdownRow,
  onResetForFreshStart,
}: TrendsTabProps) {
  const latestWeight = weights.length > 0 ? weights[weights.length - 1].kg : settings.startWeight;
  const [weightSheetOpen, setWeightSheetOpen] = useState(false);
  const [draftWeight, setDraftWeight] = useState(latestWeight);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const totalLost = Math.round((settings.startWeight - latestWeight) * 100) / 100;
  const remainToGoal = Math.max(0, Math.round((latestWeight - settings.targetWeight) * 100) / 100);
  const goalPct = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        ((settings.startWeight - latestWeight) /
          Math.max(0.1, settings.startWeight - settings.targetWeight)) *
          100
      )
    )
  );

  const adaptive = useMemo(
    () =>
      calcAdaptiveExpenditure(
        weights,
        days,
        science.tdee,
        settings.kcalTarget,
        science.safeKcalMin
      ),
    [weights, days, science.tdee, settings.kcalTarget, science.safeKcalMin]
  );

  const chart = useMemo(() => {
    const pts = adaptive.points.slice(-10);
    if (pts.length === 0) return null;
    const allVals = pts.flatMap((p) => [p.scaleKg, p.trendKg]);
    const minKg = Math.min(...allVals, settings.targetWeight) - 1;
    const maxKg = Math.max(...allVals) + 1;
    const w = 300;
    const h = 96;
    const coords = pts.map((p, i) => {
      const x = pts.length === 1 ? w / 2 : 14 + (i / (pts.length - 1)) * (w - 28);
      const scaleY = h - 14 - ((p.scaleKg - minKg) / Math.max(0.5, maxKg - minKg)) * (h - 28);
      const trendY = h - 14 - ((p.trendKg - minKg) / Math.max(0.5, maxKg - minKg)) * (h - 28);
      return { x, y: scaleY, trendY, ...p };
    });
    const line = coords.map((c) => `${c.x},${c.y}`).join(' ');
    const trendLine = coords.map((c) => `${c.x},${c.trendY}`).join(' ');
    const area =
      coords.length > 1
        ? `M${coords[0].x},${h} L${coords.map((c) => `${c.x},${c.trendY}`).join(' L')} L${
            coords[coords.length - 1].x
          },${h} Z`
        : '';
    return { coords, line, trendLine, area, w, h };
  }, [adaptive.points, settings.targetWeight]);

  const handleCopyMd = async () => {
    const row = onCopyMarkdownRow();
    try {
      await navigator.clipboard.writeText(row);
      playSuccess(settings.soundEnabled);
      showToast('已复制今日账本行');
    } catch {
      showToast('复制失败，请手动导出');
    }
  };

  const handleExport = async () => {
    const json = onExportJson();
    try {
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `qinglv-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      playSuccess(settings.soundEnabled);
      showToast('已下载备份文件');
    } catch {
      try {
        await navigator.clipboard.writeText(json);
        showToast('已复制备份 JSON');
      } catch {
        showToast('导出失败');
      }
    }
  };

  const handleImport = () => {
    const ok = onImportJson(importText.trim());
    if (ok) {
      playSuccess(settings.soundEnabled);
      setImportOpen(false);
      setImportText('');
      showToast('数据已恢复');
    } else {
      showToast('JSON 格式有误');
    }
  };

  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  return (
    <div className="space-y-3">
      {/* Weight Hero Card */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-medium text-[#596273]">当前体重</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="mono text-[34px] leading-tight font-bold tracking-tight text-[#111318]">
                {latestWeight.toFixed(2)}
              </span>
              <span className="mono text-xs text-[#596273]">kg</span>
              <span className="mono ml-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
                {totalLost >= 0 ? `-${totalLost}kg` : `+${Math.abs(totalLost)}kg`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playTick(settings.soundEnabled);
              setDraftWeight(latestWeight);
              setWeightSheetOpen(true);
            }}
            className="tactile flex items-center gap-1.5 rounded-full bg-[#111318] px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>记体重</span>
          </button>
        </div>

        <div className="mt-3">
          <div className="mono mb-1.5 flex justify-between text-[11px] text-[#596273]">
            <span>起点 {settings.startWeight}kg</span>
            <span>距 {settings.targetWeight}kg 还差 {remainToGoal}kg</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E5E7EB]">
            <div
              className="h-full rounded-full bg-[#10B981] transition-all duration-500"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>

        {chart && (
          <div className="mt-3 rounded-2xl bg-[#F5F6F9] px-2.5 py-2.5">
            <div className="mb-1 flex items-center justify-between px-1 text-[11px]">
              <span className="flex items-center gap-2 text-[#4B5563]">
                <span className="inline-flex items-center gap-1 font-medium">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                  真实趋势线 {adaptive.latestTrendKg.toFixed(2)}kg
                </span>
                <span className="inline-flex items-center gap-1 text-[#596273]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#9CA3AF]" />
                  称重实测
                </span>
              </span>
              <span className="mono font-semibold text-[#D97706]">
                水分波动 {adaptive.waterNoiseKg >= 0 ? `+${adaptive.waterNoiseKg}` : adaptive.waterNoiseKg}kg
              </span>
            </div>
            <svg viewBox={`0 0 ${chart.w} ${chart.h}`} className="h-24 w-full overflow-visible">
              <defs>
                <linearGradient id="wGradLight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              {chart.area && <path d={chart.area} fill="url(#wGradLight)" />}
              {chart.coords.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#9CA3AF"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                  points={chart.line}
                />
              )}
              {chart.coords.length > 1 && (
                <polyline
                  fill="none"
                  stroke="#10B981"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={chart.trendLine}
                />
              )}
              {chart.coords.map((c) => (
                <g key={c.date}>
                  <circle cx={c.x} cy={c.y} r="3" fill="#9CA3AF" />
                  <circle cx={c.x} cy={c.trendY} r="3.8" fill="#FFFFFF" stroke="#10B981" strokeWidth="2.4" />
                  <text
                    x={c.x}
                    y={Math.min(c.y, c.trendY) - 8}
                    textAnchor="middle"
                    className="mono fill-[#374151] text-[10px] font-semibold"
                  >
                    {c.scaleKg}
                  </text>
                </g>
              ))}
            </svg>

            <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-2 shadow-2xs">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#111318]">
                  <span>自适应 TDEE 校准</span>
                  <span className="mono rounded bg-[#ECFDF5] px-1.5 py-0.5 text-[10px] font-semibold text-[#059669]">
                    {adaptive.confidence === 'live' ? `实测 ${adaptive.estimatedTdee}` : '校准中'}
                  </span>
                </div>
                <div className="mt-0.5 text-[11px] leading-snug text-[#596273]">{adaptive.note}</div>
              </div>
              {adaptive.suggestedKcalDelta !== 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onUpdateSettings({
                      kcalTarget: Math.max(
                        science.safeKcalMin,
                        settings.kcalTarget + adaptive.suggestedKcalDelta
                      ),
                    });
                    playSuccess(settings.soundEnabled);
                    showToast(
                      `已按实测趋势微调 ${adaptive.suggestedKcalDelta > 0 ? '+' : ''}${adaptive.suggestedKcalDelta} kcal`
                    );
                  }}
                  className="tactile mono shrink-0 rounded-full bg-[#10B981] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  {adaptive.suggestedKcalDelta > 0 ? `+${adaptive.suggestedKcalDelta}` : adaptive.suggestedKcalDelta}
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Physiological Science Profile */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-[#10B981]" />
            <span className="text-sm font-bold text-[#111318]">生理代谢测算</span>
          </div>
          <span className="mono text-[11px] text-[#596273]">Mifflin-St Jeor · ISSN</span>
        </div>

        <div className="mt-3 grid grid-cols-3 divide-x divide-black/[0.06] rounded-2xl bg-[#F5F6F9] py-2.5 text-center">
          <div>
            <div className="text-[11px] text-[#596273]">BMI · {science.bmiStatus}</div>
            <div className="mono mt-0.5 text-lg font-bold text-[#111318]">{science.bmi}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#596273]">BMR 基础代谢</div>
            <div className="mono mt-0.5 text-lg font-bold text-[#111318]">{science.bmr}</div>
          </div>
          <div>
            <div className="text-[11px] text-[#596273]">TDEE 日消耗</div>
            <div className="mono mt-0.5 text-lg font-bold text-[#059669]">{science.tdee}</div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-3 gap-2">
          <label className="rounded-xl bg-[#F5F6F9] px-2.5 py-1.5">
            <div className="text-[11px] text-[#596273]">身高 cm</div>
            <input
              type="number"
              inputMode="numeric"
              value={settings.heightCm}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (!Number.isNaN(n) && n > 100 && n < 240) onUpdateSettings({ heightCm: n });
              }}
              className="mono w-full bg-transparent text-sm font-bold text-[#111318] outline-none"
            />
          </label>
          <label className="rounded-xl bg-[#F5F6F9] px-2.5 py-1.5">
            <div className="text-[11px] text-[#596273]">年龄</div>
            <input
              type="number"
              inputMode="numeric"
              value={settings.age}
              onChange={(e) => {
                const n = parseInt(e.target.value, 10);
                if (!Number.isNaN(n) && n >= 12 && n <= 90) onUpdateSettings({ age: n });
              }}
              className="mono w-full bg-transparent text-sm font-bold text-[#111318] outline-none"
            />
          </label>
          <div className="rounded-xl bg-[#F5F6F9] px-2 py-1.5">
            <div className="text-[11px] text-[#596273]">性别</div>
            <div className="mt-0.5 flex gap-1">
              {(
                [
                  ['male', '男'],
                  ['female', '女'],
                ] as const
              ).map(([s, lbl]) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => onUpdateSettings({ sex: s })}
                  className={`flex-1 rounded-md py-0.5 text-xs font-semibold ${
                    settings.sex === s ? 'bg-[#111318] text-white' : 'text-[#596273]'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-2 grid grid-cols-4 gap-1.5">
          {ACTIVITY_OPTIONS.map((opt) => (
            <button
              key={opt.val}
              type="button"
              onClick={() => {
                playTick(settings.soundEnabled);
                onUpdateSettings({ activityFactor: opt.val });
              }}
              className={`tactile rounded-lg py-1.5 text-[11px] font-semibold ${
                settings.activityFactor === opt.val
                  ? 'bg-[#111318] text-white'
                  : 'bg-[#F3F4F7] text-[#596273]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#10B981]/20 bg-[#ECFDF5] px-3 py-2.5">
          <div className="mono text-[11px] font-medium text-[#065F46]">
            推荐 {science.recommendedKcal} kcal · 蛋 {science.proteinTarget}g · 水 {science.waterBaseline}ml
            <div className="mt-0.5 text-[11px] text-[#059669]">
              安全底线 ≥ {science.safeKcalMin} kcal（防代谢损伤）
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              onApplyScienceTargets();
              playSuccess(settings.soundEnabled);
              showToast('已同步权威科学目标');
            }}
            className="tactile flex shrink-0 items-center gap-1 rounded-full bg-[#10B981] px-3 py-1.5 text-[11px] font-semibold text-white"
          >
            <Sparkles className="h-3 w-3" />
            <span>同步</span>
          </button>
        </div>
      </section>

      {/* Weekly 4-Grid */}
      <section className="grid grid-cols-2 gap-2.5">
        {[
          { label: '近7天均摄入', value: weeklyStats.avgKcal > 0 ? `${weeklyStats.avgKcal}` : '—', unit: 'kcal' },
          { label: '本周训练', value: `${weeklyStats.workoutDays}/${settings.weeklyWorkoutTarget}`, unit: '天' },
          { label: '蛋白达标', value: `${weeklyStats.proteinHitDays}`, unit: '天' },
          { label: '喝水达标', value: `${weeklyStats.waterHitDays}`, unit: '天' },
        ].map((item) => (
          <div key={item.label} className="lux-card rounded-[20px] p-3.5">
            <div className="text-[11px] font-medium text-[#596273]">{item.label}</div>
            <div className="mt-1 flex items-baseline gap-1">
              <span className="mono text-2xl font-bold text-[#111318]">{item.value}</span>
              <span className="mono text-xs text-[#596273]">{item.unit}</span>
            </div>
          </div>
        ))}
      </section>

      {/* Targets */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-bold text-[#111318]">每日目标</span>
          <button
            type="button"
            onClick={() => onUpdateSettings({ soundEnabled: !settings.soundEnabled })}
            className="hw-btn flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-[#374151]"
          >
            {settings.soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5 text-[#10B981]" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            <span>{settings.soundEnabled ? '微音效开' : '静音'}</span>
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          {(
            [
              { key: 'kcalTarget', label: '热量 (kcal)', val: settings.kcalTarget },
              { key: 'proteinTarget', label: '蛋白 (g)', val: settings.proteinTarget },
              { key: 'waterTarget', label: '喝水 (ml)', val: settings.waterTarget },
              { key: 'targetWeight', label: '目标体重 (kg)', val: settings.targetWeight },
            ] as const
          ).map((f) => (
            <label key={f.key} className="rounded-xl bg-[#F5F6F9] px-3 py-2">
              <div className="text-[11px] text-[#596273]">{f.label}</div>
              <input
                type="number"
                inputMode="decimal"
                value={f.val}
                onChange={(e) => {
                  const n = parseFloat(e.target.value);
                  if (!Number.isNaN(n) && n > 0) onUpdateSettings({ [f.key]: n });
                }}
                className="mono mt-0.5 w-full bg-transparent text-base font-bold text-[#111318] outline-none"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Backup */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-[#111318]">数据备份</span>
            {needsBackup && <span className="h-2 w-2 rounded-full bg-[#F59E0B]" title="建议备份" />}
          </div>
          <span className="text-[11px] text-[#596273]">防 Safari 清缓存</span>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={handleCopyMd}
            className="hw-btn flex flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium text-[#111318]"
          >
            <Copy className="h-4 w-4 text-[#10B981]" />
            <span>复制账本行</span>
          </button>
          <button
            type="button"
            onClick={handleExport}
            className="hw-btn flex flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium text-[#111318]"
          >
            <Download className="h-4 w-4 text-[#0EA5E9]" />
            <span>导出备份</span>
          </button>
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="hw-btn flex flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium text-[#111318]"
          >
            <Upload className="h-4 w-4 text-[#F59E0B]" />
            <span>导入恢复</span>
          </button>
        </div>

        {!isStandalone && (
          <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F5F6F9] px-3 py-2 text-[11px] text-[#4B5563]">
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
            <span>iPhone Safari 点底部「分享」→「添加到主屏幕」即可离线秒开</span>
          </div>
        )}

        <div className="mt-3 border-t border-black/[0.06] pt-3">
          {!confirmReset ? (
            <button
              type="button"
              onClick={() => {
                playTick(settings.soundEnabled);
                setConfirmReset(true);
              }}
              className="tactile flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#F5F6F9] py-2 text-xs font-medium text-[#596273] hover:text-[#111318]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>清空演示记录，从今天重新开始</span>
            </button>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#EF4444]/25 bg-[#FEF2F2] px-3 py-2">
              <span className="text-[11px] font-medium text-[#B91C1C]">
                清空每日记录？（保留 AI Key 与目标）
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="rounded-lg bg-white px-2.5 py-1 text-[11px] font-medium text-[#4B5563]"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onResetForFreshStart();
                    playSuccess(settings.soundEnabled);
                    setConfirmReset(false);
                    showToast('已清零，今天是你的第 1 天');
                  }}
                  className="tactile rounded-lg bg-[#EF4444] px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  确认清空
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {weightSheetOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setWeightSheetOpen(false)}
        >
          <div
            className="animate-sheet-up pb-safe w-full max-w-[430px] rounded-t-[28px] border-t border-black/[0.06] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/10" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">记录体重</h3>
              <button
                type="button"
                onClick={() => setWeightSheetOpen(false)}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#596273]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <TactileRuler
              value={draftWeight}
              min={45}
              max={130}
              step={0.1}
              unit="kg"
              majorEvery={5}
              soundEnabled={settings.soundEnabled}
              onChange={setDraftWeight}
            />
            <button
              type="button"
              onClick={() => {
                onLogWeight(draftWeight);
                playSuccess(settings.soundEnabled);
                setWeightSheetOpen(false);
                showToast(`已记录 ${draftWeight.toFixed(1)} kg`);
              }}
              className="tactile mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-[#10B981] text-sm font-semibold text-white shadow-sm"
            >
              <Check className="h-4 w-4" />
              <span>保存体重</span>
            </button>
          </div>
        </div>
      )}

      {importOpen && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setImportOpen(false)}
        >
          <div
            className="animate-sheet-up pb-safe w-full max-w-[430px] rounded-t-[28px] border-t border-black/[0.06] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">粘贴备份 JSON</h3>
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#596273]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <textarea
              rows={5}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="粘贴之前导出的 JSON 内容..."
              className="mono w-full rounded-2xl border border-black/[0.08] bg-[#F5F6F9] p-3 text-xs text-[#111318] outline-none focus:border-[#10B981]"
            />
            <button
              type="button"
              onClick={handleImport}
              className="tactile mt-3 h-11 w-full rounded-2xl bg-[#111318] text-sm font-semibold text-white"
            >
              确认恢复
            </button>
          </div>
        </div>
      )}

      {toast && (
        <div className="animate-pop fixed top-14 left-1/2 z-50 -translate-x-1/2 rounded-full bg-[#111318] px-4 py-2 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
