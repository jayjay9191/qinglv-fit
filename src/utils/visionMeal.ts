import type { AppSettings } from '../types';

export interface RecognizedFoodItem {
  id: string;
  name: string;
  grams: number;
  kcalPer100g: number;
  proteinPer100g: number;
  carbPer100g: number;
  fatPer100g: number;
  included: boolean;
}

export interface VisionMealResult {
  title: string;
  coachComment: string;
  items: RecognizedFoodItem[];
  source: 'vision-api' | 'demo';
}

export const VISION_PRESETS = [
  {
    label: '通义千问 VL（推荐）',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-vl-plus',
  },
  {
    label: '硅基流动 Qwen2.5-VL',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'Qwen/Qwen2.5-VL-72B-Instruct',
  },
  {
    label: 'OpenAI GPT-4o-mini',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
];

/**
 * Compress iPhone camera photo (often 4-8MB HEIC/JPEG) down to <=1024px JPEG (~120KB)
 * using offscreen canvas for instant upload over mobile networks.
 */
export function compressImageToDataUrl(file: File, maxDim = 1024, quality = 0.82): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('图片格式不支持'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 不可用'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function getDemoVisionResult(): VisionMealResult {
  return {
    title: '食堂三格盘（示例识别）',
    coachComment: '米饭略多，建议主动拨掉 1/3（约 60g），鸡腿去皮吃，这顿热量和蛋白就非常漂亮。',
    source: 'demo',
    items: [
      {
        id: 'd1',
        name: '熟白米饭',
        grams: 180,
        kcalPer100g: 116,
        proteinPer100g: 2.6,
        carbPer100g: 25.9,
        fatPer100g: 0.3,
        included: true,
      },
      {
        id: 'd2',
        name: '卤鸡腿肉（去皮）',
        grams: 130,
        kcalPer100g: 158,
        proteinPer100g: 22.5,
        carbPer100g: 1.5,
        fatPer100g: 6.8,
        included: true,
      },
      {
        id: 'd3',
        name: '清炒西兰花/青菜',
        grams: 150,
        kcalPer100g: 52,
        proteinPer100g: 3.2,
        carbPer100g: 4.8,
        fatPer100g: 2.4,
        included: true,
      },
    ],
  };
}

export async function analyzeMealPhoto(
  imageDataUrl: string,
  settings: AppSettings
): Promise<VisionMealResult> {
  const apiKey = (settings.aiApiKey || settings.visionApiKey || '').trim();
  const baseUrl = (
    settings.visionBaseUrl ||
    settings.aiBaseUrl ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/+$/, '');
  const model = (settings.visionModel || 'qwen-vl-plus').trim();

  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const prompt = `你是基于《中国食物成分表第6版》的权威临床运动营养师，同时是严格督促派减脂私教。
请识别这张餐盘/食物照片中的每一种主要食物，结合常见食堂餐盘/餐具比例估算可食部克数（grams），并给出每100g的权威热量与宏量营养素。
严格只输出纯 JSON，不要任何多余文字或 markdown 之外的内容，格式如下：
{
  "title": "简短餐食总称（如：食堂午饭·米饭+卤鸡腿+青菜）",
  "coachComment": "35字以内的严格私教控脂点评（指出隐形油/主食过量或蛋白不足）",
  "items": [
    {
      "name": "食物名称",
      "grams": 150,
      "kcalPer100g": 116,
      "proteinPer100g": 2.6,
      "carbPer100g": 25.9,
      "fatPer100g": 0.3
    }
  ]
}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 600,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } },
          ],
        },
      ],
    }),
  });

  if (!res.ok) {
    throw new Error(`识图接口返回 ${res.status}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content?.trim() || '';
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('模型未返回有效 JSON');
  }

  const parsed = JSON.parse(jsonMatch[0]) as {
    title?: string;
    coachComment?: string;
    items?: Array<{
      name?: string;
      grams?: number;
      kcalPer100g?: number;
      proteinPer100g?: number;
      carbPer100g?: number;
      fatPer100g?: number;
    }>;
  };

  const items: RecognizedFoodItem[] = (parsed.items || [])
    .filter((it) => it && it.name)
    .map((it, idx) => ({
      id: `v-${Date.now()}-${idx}`,
      name: String(it.name),
      grams: Math.max(10, Math.round(Number(it.grams) || 100)),
      kcalPer100g: Math.max(0, Math.round(Number(it.kcalPer100g) || 100)),
      proteinPer100g: Math.max(0, Math.round((Number(it.proteinPer100g) || 0) * 10) / 10),
      carbPer100g: Math.max(0, Math.round((Number(it.carbPer100g) || 0) * 10) / 10),
      fatPer100g: Math.max(0, Math.round((Number(it.fatPer100g) || 0) * 10) / 10),
      included: true,
    }));

  if (items.length === 0) {
    throw new Error('未识别出具体食物');
  }

  return {
    title: parsed.title?.trim() || '拍照识餐记录',
    coachComment: parsed.coachComment?.trim() || '已按国标成分表拆解，核对克数后即可入账。',
    items,
    source: 'vision-api',
  };
}

/**
 * One-sentence natural-language meal parser (works with iPhone keyboard voice dictation!).
 * Reuses the unified Aliyun Bailian (qwen-plus) API Key and returns the exact same gram-editable breakdown.
 */
export async function analyzeMealText(
  sentence: string,
  settings: AppSettings
): Promise<VisionMealResult> {
  const apiKey = (settings.aiApiKey || settings.visionApiKey || '').trim();
  const baseUrl = (
    settings.aiBaseUrl ||
    settings.visionBaseUrl ||
    'https://dashscope.aliyuncs.com/compatible-mode/v1'
  ).replace(/\/+$/, '');
  const model = (settings.aiModel || 'qwen-plus').trim();

  if (!apiKey) {
    throw new Error('NO_API_KEY');
  }

  const prompt = `你是基于《中国食物成分表第6版》的权威临床运动营养师，同时是严格督促派减脂私教。
用户口述/输入了刚吃的一餐：「${sentence}」
请把它拆解成具体食物项，结合国内常见食堂/便利店份量给出合理克数（grams）及每100g热量和宏量营养素。
严格只输出纯 JSON，不要任何多余文字，格式如下：
{
  "title": "简短餐食总称",
  "coachComment": "30字以内严格私教点评",
  "items": [
    {
      "name": "食物名称",
      "grams": 150,
      "kcalPer100g": 116,
      "proteinPer100g": 2.6,
      "carbPer100g": 25.9,
      "fatPer100g": 0.3
    }
  ]
}`;

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      max_tokens: 520,
      messages: [{ role: 'user', content: prompt }],
    }),
  });

  if (!res.ok) {
    throw new Error(`解析接口返回 ${res.status}`);
  }
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const raw = data.choices?.[0]?.message?.content?.trim() || '';
  const jsonMatch = raw.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('模型未返回有效 JSON');

  const parsed = JSON.parse(jsonMatch[0]) as {
    title?: string;
    coachComment?: string;
    items?: Array<{
      name?: string;
      grams?: number;
      kcalPer100g?: number;
      proteinPer100g?: number;
      carbPer100g?: number;
      fatPer100g?: number;
    }>;
  };

  const items: RecognizedFoodItem[] = (parsed.items || [])
    .filter((it) => it && it.name)
    .map((it, idx) => ({
      id: `t-${Date.now()}-${idx}`,
      name: String(it.name),
      grams: Math.max(10, Math.round(Number(it.grams) || 100)),
      kcalPer100g: Math.max(0, Math.round(Number(it.kcalPer100g) || 100)),
      proteinPer100g: Math.max(0, Math.round((Number(it.proteinPer100g) || 0) * 10) / 10),
      carbPer100g: Math.max(0, Math.round((Number(it.carbPer100g) || 0) * 10) / 10),
      fatPer100g: Math.max(0, Math.round((Number(it.fatPer100g) || 0) * 10) / 10),
      included: true,
    }));

  if (items.length === 0) throw new Error('未拆解出具体食物');

  return {
    title: parsed.title?.trim() || '一句话快记',
    coachComment: parsed.coachComment?.trim() || '已按国标成分表拆解，核对克数后即可入账。',
    items,
    source: 'vision-api',
  };
}
