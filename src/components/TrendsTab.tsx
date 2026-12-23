import { TrialMode } from '../trialMode';
import { createInitialState } from '../store/useFitStore';
import { backupPreview } from '../utils/backup';
import { BottomSheet } from './BottomSheet';
import { monthChart } from '../utils/monthChart';
import { FastingPill } from './FastingPill';
import { goalBounds } from '../utils/science';
import { useContext, useMemo, useRef, useState } from 'react';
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
import type { PlanReview } from '../utils/adaptiveCoach';
import type { AppSettings, WeightEntry } from '../types';
import { weightTrend, type ScienceProfile } from '../utils/science';
import { playSuccess, playTick } from '../utils/sound';
import { TactileRuler } from './TactileRuler';

import { WeekReview } from './WeekReview';

interface TrendsTabProps {
  liveDate: string;
  selectedDate: string;
  onDay: (date:string)=>void;
  weights: WeightEntry[];
  settings: AppSettings;
  science: ScienceProfile;
  needsBackup: boolean;
  onLogWeight: (kg: number, date:string) => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onApplyScienceTargets: () => void;
  onExportJson: () => string;
  onImportJson: (raw: string) => boolean;
  onCopyMarkdownRow: () => string;
  onResetForFreshStart: () => boolean;
  recovery: { date: string; json: string } | null;
  review: PlanReview;
  onProfile: () => void;
  onReview: () => void;
}

export function TrendsTab({ liveDate, selectedDate, onDay, onProfile,
  weights,
  settings,
  science,

  needsBackup,
  onLogWeight,
  onUpdateSettings,
  onApplyScienceTargets,
  onExportJson,
  onImportJson,
  onCopyMarkdownRow,
  onResetForFreshStart, recovery, review, onReview,
}: TrendsTabProps) {

  const latestWeight = weights.length > 0 ? weights[weights.length - 1].kg : settings.startWeight;
  const trial=useContext(TrialMode);
  const [weightDate, setWeightDate] = useState<string | null>(null);
  const targetDate = weightDate ?? selectedDate;
  const savedWeight = weights.find(w=>w.date===targetDate);
  const [draftWeight, setDraftWeight] = useState(latestWeight);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [fileName, setFileName] = useState('');
  const fileRead = useRef(0);
  const preview = useMemo(()=>importOpen ? backupPreview(importText,settings,createInitialState(),liveDate) : null,
    [importOpen,importText,settings,liveDate]);
  function closeImport() {
    fileRead.current++;
    setImportOpen(false);
    setImportText('');
    setFileName('');
  }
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

  const adaptive=useMemo(()=>weightTrend(weights),[weights]);
  const energy=review.energy;

  const [readDate, setReadDate] = useState<string | null>(null);
  const chart = useMemo(() => monthChart(adaptive.points, liveDate), [adaptive.points,liveDate]);
  const picked = chart?.coords.find(c => c.date === readDate);
  const handleCopyMd = async () => {
    const row = onCopyMarkdownRow();
    try {
      await navigator.clipboard.writeText(row);
      playSuccess(settings.soundEnabled);
      showToast('已复制 '+selectedDate.slice(5)+' 账本行');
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
      a.download = `qinglv-backup-${liveDate}.json`;
      a.click();
      URL.revokeObjectURL(url);
      playSuccess(settings.soundEnabled);
      onUpdateSettings({ lastBackupAt: new Date().toISOString() });
      showToast('已请求下载，请确认文件已保存');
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
    if (!preview?.valid) return;
    const ok = onImportJson(importText.trim());
    if (ok) {
      playSuccess(settings.soundEnabled);
      closeImport();
      showToast('数据已恢复');
    } else {
      showToast('恢复失败，请核对备份格式与可用空间');
    }
  };

  return (
    <div className="space-y-3">
      {/* Weight Hero Card */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs font-medium text-[#596273]">{weights.length ? '最近体重 · ' + weights.at(-1)!.date.slice(5) : '起始体重 · 待称重'}</div>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className="mono text-[34px] leading-tight font-bold tracking-tight text-[#111318]">
                {latestWeight.toFixed(2)}
              </span>
              <span className="mono text-xs text-[#596273]">kg</span>
              <span className="mono ml-1 rounded-full bg-[#ECFDF5] px-2 py-0.5 text-[11px] font-semibold text-[#059669]">
                {totalLost === 0 ? '起点' : totalLost >= 0 ? `-${totalLost}kg` : `+${Math.abs(totalLost)}kg`}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              playTick(settings.soundEnabled);
              setDraftWeight(savedWeight?.kg ?? weights.filter(w=>w.date<selectedDate).at(-1)?.kg ?? settings.startWeight);
              setWeightDate(selectedDate);
            }}
            className="tactile flex items-center gap-1.5 rounded-full apple-btn-primary px-3.5 py-2 text-xs font-semibold text-white"
          >
            <Scale className="h-3.5 w-3.5" />
            <span>{selectedDate===liveDate?'记体重':selectedDate.slice(5)+' 体重'}</span>
          </button>
        </div>

        <div className="mt-3">
          <div className="mono mb-1.5 flex justify-between text-[11px] text-[#596273]">
            <span>起点 {settings.startWeight}kg</span>
            <span>{settings.pace==='maintain' ? '维持参考 ' + settings.targetWeight + ' kg' : '距目标还差 ' + remainToGoal + ' kg'}</span>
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
              {picked ? (
                <button type="button" className="flex w-full items-center justify-between tabular-nums" onClick={() => setReadDate(null)}>
                  <strong className="text-[#047857]">{picked.date.slice(5)} · {picked.scaleKg.toFixed(2)} kg</strong>
                  <span>趋势 {picked.trendKg.toFixed(2)} kg</span>
                  <span className="text-[#596273]">收起 ×</span>
                </button>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1 font-medium text-[#047857]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />趋势 {adaptive.latestTrendKg.toFixed(2)} kg
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#596273]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#9CA3AF]" />实测
                  </span>
                  <span className="text-[#596273]">{chart.coords.length > 1 ? '滑动看详情' : '实测记录'}</span>
                </>
              )}
            </div>
            <div className="relative">
            <svg viewBox={`0 0 ${chart.w} ${chart.h}`} preserveAspectRatio="none" className="block h-24 w-full overflow-visible">
              <defs>
                <linearGradient id="wGradLight" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10B981" stopOpacity="0.2" />
                  <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
                </linearGradient>
              </defs>
              {chart.paths.map(({line,trend,area})=><g key={line}>
                <path d={area} fill="url(#wGradLight)" />
                <path fill="none" stroke="#9CA3AF" strokeWidth="1.5" strokeDasharray="3 3" d={line} />
                <path fill="none" stroke="#10B981" strokeWidth="2.4" strokeLinecap="round"
                  strokeLinejoin="round" className="fit-trace" pathLength="1" d={trend} />
              </g>)}
              {chart.coords.map((c, i) => (
                <g key={c.date}>
                  <circle cx={c.x} cy={c.y} r={chart.span>18?2:3} fill="#9CA3AF" />
                  <circle cx={c.x} cy={c.trendY} r={chart.span>18?2.5:3.8} fill="#FFFFFF" stroke="#10B981" strokeWidth="2" />
                  {!picked && (i === chart.coords.length - 1 || (i === 0 && chart.coords.at(-1)!.x-c.x>42)) && <text
                    x={c.x}
                    y={Math.min(c.y, c.trendY) - 8}
                    textAnchor="middle"
                    className="mono fill-[#374151] text-[10px] font-semibold"
                  >
                    {c.scaleKg}
                  </text>}
                </g>
              ))}
              {picked && (
                <g>
                  <line x1={picked.x} x2={picked.x} y1="3" y2={chart.h} stroke="#047857" strokeDasharray="2 3" />
                  <circle cx={picked.x} cy={picked.y} r="5" stroke="white" strokeWidth="2" fill="#344054" />
                  <circle className="fit-point" key={picked.date} cx={picked.x} cy={picked.trendY} r="6" stroke="white" strokeWidth="2" fill="#059669" />
                </g>
              )}
            </svg>
            {chart.coords.length > 1 && (
              <>
              <input type="range" min="0" max={chart.coords.length - 1} step="1" aria-label="逐日查看体重"
                aria-valuetext={picked ? picked.date + ' 实测 ' + picked.scaleKg + ' kg，趋势 ' + picked.trendKg + ' kg' : '最近一次'}
                value={picked ? chart.coords.indexOf(picked) : chart.coords.length - 1}
                className="fit-scrub" onChange={e => setReadDate(chart.coords[Number(e.target.value)].date)}
                onKeyDown={e => { if (e.key === 'Escape') setReadDate(null); }}
              />
              <div aria-hidden="true" className="absolute inset-0 cursor-ew-resize touch-pan-y"
                onPointerDown={e => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect=e.currentTarget.getBoundingClientRect();
                  setReadDate(chart.closest((e.clientX-rect.left)*chart.w/rect.width).date);
                }}
                onPointerMove={e=>{
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const rect=e.currentTarget.getBoundingClientRect();
                  setReadDate(chart.closest((e.clientX-rect.left)*chart.w/rect.width).date);
                }}
              />
              </>
            )}
            </div>
            <div className="flex justify-between px-1 text-[10px] text-[#596273]">
              <span>{chart.coords[0].date.slice(5)}</span>
              <span>近 30 天称重 {chart.coords.length} 次{chart.missing>0?' · 空白为未称重':''}</span>
              {chart.span>0 && <span>{liveDate.slice(5)}</span>}
            </div>
          </div>
        )}
        <button type="button" onClick={onReview} className="tactile mt-3 flex w-full items-center justify-between gap-3 rounded-2xl bg-[#ECFDF5] px-3 py-3 text-left text-[#065F46]">
          <span className="min-w-0">
            <strong className="block text-xs">{review.held ? '计划观察中' : review.patch ? '有新的调整建议' : '近两周复盘'}</strong>
            <span className="mt-1 block text-[11px] leading-relaxed">{review.notes[0]}</span>
          </span>
          <span className="shrink-0 text-xs font-semibold">查看私教 ›</span>
        </button>
      </section>

      <WeekReview key={liveDate+selectedDate} selectedDate={selectedDate} review={review} settings={settings} onDay={onDay}/>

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
            <div className="text-[11px] text-[#596273]">{energy.live?'日消耗 · 估算':'日消耗 · 公式'}</div>
            <div className="mono mt-0.5 text-lg font-bold text-[#059669]">{energy.estimated}</div>
          </div>
        </div>

        <button onClick={onProfile} className="tactile mt-3 flex w-full justify-between rounded-xl bg-gray-50 p-3 text-xs">
          <span>{settings.heightCm} cm · {settings.age} 岁 · 目标 {settings.targetWeight} kg</span>
          <b className="text-emerald-700">{trial?'填写我的资料':'编辑档案'} ›</b>
        </button>
        <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-[#10B981]/20 bg-[#ECFDF5] px-3 py-2.5">
          <div className="mono text-[11px] font-medium text-[#065F46]">
            <details className="mb-1">
              <summary className="cursor-pointer py-1">{energy.live?(energy.confirmedEstimate?'已校准':'待确认')+' · 公式值 '+science.tdee:'四周校准中'} · {energy.days}/21 天</summary>
              <p className="mb-2 leading-5">已确认 {review.quality.confirmed} 天，至少 18 天确认完整且校准通过才用于预算调整。达到门槛后只用已确认日重算。近两周排除 {review.quality.partial} 天漏记。{energy.reason} 餐次至少间隔 90 分钟，属应用估算，漏记可能影响估算。轻律按体重每千克变化约 7700 kcal 粗算，记录权重 30%，最多修正 150 kcal。<a className="underline" href="https://www.niddk.nih.gov/bwp" target="_blank" rel="noreferrer">了解估算局限 ↗</a></p>
            </details>
            初始参考 · {science.recommendedKcal} kcal · 蛋白 {science.proteinTarget}g
            <div className="mt-0.5 text-[11px] text-[#059669]">
              手动预算下限 {goalBounds(science).kcalTarget[0]} kcal
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!window.confirm('使用初始参考值覆盖当前计划？热量 ' + science.recommendedKcal + ' kcal，蛋白 ' + science.proteinTarget + 'g，饮水 ' + science.waterBaseline + 'ml。')) return;
              onApplyScienceTargets();
              playSuccess(settings.soundEnabled);
              showToast('已恢复初始参考值');
            }}
            className="tactile flex shrink-0 items-center gap-1 rounded-full bg-[#10B981] px-3 py-1.5 text-[11px] font-semibold text-white"
          >
            <Sparkles className="h-3 w-3" />
            <span>重设</span>
          </button>
        </div>
      </section>

      {/* Targets */}
      <section className="lux-card rounded-[24px] p-4">
        <div className="mb-3 flex items-center justify-between">
          <span className="text-sm font-bold text-[#111318]">每日目标</span>
          <FastingPill enabled={settings.fastingEnabled} eatStartHour={settings.eatStartHour}
            eatEndHour={settings.eatEndHour} soundEnabled={settings.soundEnabled} onUpdate={onUpdateSettings}/>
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
              { key: 'stepsTarget', label: '步数', val: settings.stepsTarget },
            ] as const
          ).map((f) => (
            <label key={f.key} className="rounded-xl bg-[#F5F6F9] px-3 py-2">
              <div className="text-[11px] text-[#596273]">{f.label}</div>
              <input
                type="number"
                inputMode="decimal"
                key={f.val}
                defaultValue={f.val}
                onBlur={(e) => {
                  const n = parseFloat(e.target.value);
                  const value = Number.isFinite(n) && n > 0 ? n : f.val;
                  const [min,max] = goalBounds(science)[f.key];
                  const next = Math.max(min,Math.min(max, Math.round(value)));
                  if (next !== value) showToast('应用可设范围 ' + min + '–' + max);
                  e.target.value = String(next);
                  if (next !== f.val) onUpdateSettings({ [f.key]: next });
                }}
                className="mono mt-0.5 w-full bg-transparent text-base font-bold text-[#111318] outline-none"
              />
            </label>
          ))}
        </div>
      </section>

      {/* Backup */}
      {!trial && <section className="lux-card rounded-[24px] p-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-bold text-[#111318]">数据备份</span>
            {needsBackup && <span className="h-2 w-2 rounded-full bg-[#F59E0B]" title="建议备份" />}
          </div>
          <span className="text-[11px] text-[#596273]">导出不含 AI 密钥</span>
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
            onClick={() => { setFileName(''); setImportText(''); setImportOpen(true); }}
            className="hw-btn flex flex-col items-center justify-center gap-1 rounded-xl py-3 text-xs font-medium text-[#111318]"
          >
            <Upload className="h-4 w-4 text-[#F59E0B]" />
            <span>导入恢复</span>
          </button>
        </div>

        {recovery && (
          <button type="button" onClick={() => { setFileName(recovery.date+' 本机恢复点'); setImportText(recovery.json); setImportOpen(true); }}
            className="tactile mt-3 flex w-full justify-between text-xs text-[#596273]">
            <span>本机恢复点 · {recovery.date}</span><span className="font-semibold text-[#047857]">查看恢复</span>
          </button>
        )}
        <div className="mt-3 flex items-center gap-2 rounded-xl bg-[#F5F6F9] px-3 py-2 text-[11px] text-[#4B5563]">
            <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#10B981]" />
            <span>本机恢复点会随网站数据一起清除。换机或清缓存前请导出备份。</span>
        </div>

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
              <span>清空记录，重新开始</span>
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
                    if (!onResetForFreshStart()) {
                      showToast('无法创建恢复点，未清空');
                      return;
                    }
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
      </section>}

      {weightDate && (
        <div
          className="animate-fade-in fixed inset-0 z-50 flex items-end justify-center bg-black/30 backdrop-blur-[3px]"
          onClick={() => setWeightDate(null)}
        >
          <div
            className="animate-sheet-up pb-safe w-full max-w-[430px] rounded-t-[28px] border-t border-black/[0.06] bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-black/10" />
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">{targetDate.slice(5)} · {savedWeight?'修改体重':'记录体重'}</h3>
              <button
                type="button"
                onClick={() => setWeightDate(null)} aria-label="关闭体重记录"
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#596273]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <TactileRuler
              value={draftWeight}
              min={35}
              max={250}
              step={0.1}
              unit="kg"
              majorEvery={5}
              soundEnabled={settings.soundEnabled}
              onChange={setDraftWeight}
            />
            <button
              type="button"
              onClick={() => {
                onLogWeight(draftWeight,targetDate);
                playSuccess(settings.soundEnabled);
                setWeightDate(null);
                showToast(`${targetDate.slice(5)} 已记录 ${draftWeight.toFixed(2)} kg`);
              }}
              className="tactile mt-4 flex h-12 w-full items-center justify-center gap-1.5 rounded-2xl bg-[#10B981] text-sm font-semibold text-white shadow-sm"
            >
              <Check className="h-4 w-4" />
              <span>{savedWeight?'更新':'保存'} {targetDate.slice(5)} 体重</span>
            </button>
          </div>
        </div>
      )}

      {importOpen && (
        <BottomSheet label="恢复记录" onClose={closeImport}>
          <div className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-2">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#111318]">恢复记录</h3>
              <button
                type="button"
                aria-label="关闭恢复" onClick={closeImport}
                className="hw-btn flex h-8 w-8 items-center justify-center rounded-full text-[#596273]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-[#596273]">将替换记录和目标，保留本机 AI 设置。恢复前会自动保存当前记录。</p>
            <label className="mb-3 block rounded-xl bg-[#ECFDF5] p-3 text-center text-sm font-semibold text-[#047857]">
              选择备份文件
              <input type="file" accept=".json,application/json" className="hidden"
                onChange={async e => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const request=++fileRead.current;
                  e.target.value='';
                  setImportText('');
                  setFileName('');
                  try {
                    const raw=await file.text();
                    if(request!==fileRead.current)return;
                    setImportText(raw);
                    setFileName(raw.trim()?'已选择 '+file.name:'文件为空，请重新选择');
                  } catch { if(request===fileRead.current)setFileName('读取失败，请重新选择'); }
                }} />
            </label>
            {fileName ? <p className="truncate pb-2 text-xs text-slate-600">{fileName}</p> : <textarea
              rows={2} autoComplete="off" spellCheck={false}
              value={importText}
              onChange={(e) => {fileRead.current++;setImportText(e.target.value)}}
              placeholder="或粘贴备份 JSON"
              className="mono w-full rounded-2xl border border-black/[0.08] bg-[#F5F6F9] p-3 text-xs text-[#111318] outline-none focus:border-[#10B981]"
            />}
            {preview && <div role="status" className="fit-arrive mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
              {preview.valid && <strong className="block text-slate-900">{preview.range}</strong>}
              <span className={preview.valid?'':'text-rose-700'}>{preview.text}</span>
            </div>}
            <button
              type="button"
              disabled={!preview?.valid}
              onClick={handleImport}
              className="tactile mt-3 h-11 w-full rounded-2xl apple-btn-primary text-sm font-semibold text-white disabled:opacity-40"
            >
              确认恢复
            </button>
          </div>
        </BottomSheet>
      )}

      {toast && (
        <div className="animate-pop fixed top-14 left-1/2 z-50 -translate-x-1/2 rounded-full apple-btn-primary px-4 py-2 text-xs font-medium text-white shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
