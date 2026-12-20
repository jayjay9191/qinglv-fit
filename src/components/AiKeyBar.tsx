import { useState } from 'react';
import { CheckCircle2, KeyRound } from 'lucide-react';
import type { AppSettings } from '../types';
import { playTick } from '../utils/sound';

interface AiKeyBarProps {
  settings: AppSettings;
  soundEnabled: boolean;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
}

const UNIFIED_PRESETS = [
  {
    label: '阿里云百炼（全能推荐）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    chatModel: 'qwen-plus',
    visionModel: 'qwen-vl-plus',
  },
  {
    label: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
    chatModel: 'Qwen/Qwen2.5-72B-Instruct',
    visionModel: 'Qwen/Qwen2.5-VL-72B-Instruct',
  },
  {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    chatModel: 'gpt-4o-mini',
    visionModel: 'gpt-4o-mini',
  },
];

export function AiKeyBar({ settings, soundEnabled, onUpdateSettings }: AiKeyBarProps) {
  const [open, setOpen] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const key = (settings.aiApiKey || settings.visionApiKey || '').trim();
  const hasKey = Boolean(key);

  return (
    <div className="rounded-2xl border border-black/[0.07] bg-[#F5F6F9] px-3 py-2">
      <button
        type="button"
        onClick={() => {
          playTick(soundEnabled);
          setOpen((v) => !v);
        }}
        className="flex w-full items-center justify-between text-xs font-medium text-[#111318]"
      >
        <span className="flex items-center gap-1.5">
          {hasKey ? (
            <CheckCircle2 className="h-3.5 w-3.5 text-[#10B981]" />
          ) : (
            <KeyRound className="h-3.5 w-3.5 text-[#D97706]" />
          )}
          <span>
            {hasKey
              ? 'AI 引擎已连通（拍照识餐 + 私教通用）'
              : '填一次阿里云百炼 Key（拍照 + 私教通用）'}
          </span>
        </span>
        <span className="text-[11px] text-[#6B7280]">{open ? '收起' : hasKey ? '修改' : '填写'}</span>
      </button>

      {open && (
        <div className="mt-2.5 space-y-2 border-t border-black/[0.06] pt-2.5">
          <div className="flex flex-wrap gap-1.5">
            {UNIFIED_PRESETS.map((p) => {
              const active = (settings.aiBaseUrl || '').includes(
                p.baseUrl.replace('https://', '').split('/')[0]
              );
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    playTick(soundEnabled);
                    onUpdateSettings({
                      aiBaseUrl: p.baseUrl,
                      visionBaseUrl: p.baseUrl,
                      aiModel: p.chatModel,
                      visionModel: p.visionModel,
                    });
                  }}
                  className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold ${
                    active
                      ? 'border-[#10B981]/50 bg-[#ECFDF5] text-[#059669]'
                      : 'border-black/[0.08] bg-white text-[#6B7280]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <input
            type="password"
            value={settings.aiApiKey ?? settings.visionApiKey ?? ''}
            onChange={(e) => {
              const v = e.target.value;
              onUpdateSettings({ aiApiKey: v, visionApiKey: v });
            }}
            placeholder="直接粘贴阿里云百炼 API Key（sk-...，仅存本机）"
            className="mono w-full rounded-xl border border-black/[0.1] bg-white px-3 py-2 text-xs text-[#111318] placeholder-[#9CA3AF] outline-none focus:border-[#10B981]"
          />

          <div className="flex items-center justify-between text-[10px] text-[#6B7280]">
            <span className="mono">
              私教 {settings.aiModel || 'qwen-plus'} · 识图 {settings.visionModel || 'qwen-vl-plus'}
            </span>
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="text-[#059669] underline-offset-2 hover:underline"
            >
              {showAdvanced ? '隐藏高级' : '改模型/地址'}
            </button>
          </div>

          {showAdvanced && (
            <div className="space-y-1.5 pt-1">
              <input
                type="text"
                value={settings.aiBaseUrl ?? ''}
                onChange={(e) =>
                  onUpdateSettings({ aiBaseUrl: e.target.value, visionBaseUrl: e.target.value })
                }
                placeholder="Base URL"
                className="mono w-full rounded-xl border border-black/[0.1] bg-white px-2.5 py-1.5 text-[11px] text-[#111318] outline-none focus:border-[#10B981]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={settings.aiModel ?? ''}
                  onChange={(e) => onUpdateSettings({ aiModel: e.target.value })}
                  placeholder="私教模型（qwen-plus）"
                  className="mono rounded-xl border border-black/[0.1] bg-white px-2.5 py-1.5 text-[11px] text-[#111318] outline-none focus:border-[#10B981]"
                />
                <input
                  type="text"
                  value={settings.visionModel ?? ''}
                  onChange={(e) => onUpdateSettings({ visionModel: e.target.value })}
                  placeholder="识图模型（qwen-vl-plus）"
                  className="mono rounded-xl border border-black/[0.1] bg-white px-2.5 py-1.5 text-[11px] text-[#111318] outline-none focus:border-[#10B981]"
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
