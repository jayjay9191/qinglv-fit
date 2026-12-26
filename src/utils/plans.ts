import foods from '../data/foods-cn.json' with { type: 'json' };
import type { AppSettings, DayScheduleItem, MealPart, MealPlanItem, Scene, WorkoutMode } from '../types';

export const scenes = {
  home: '放假在家', campus: '在校', gym: '健身房', travel: '外出', busy: '忙碌期',
};
const table = new Map(foods.map(row => [String(row[0]), row]));
const labels = {
  '生大米': '稻米（代表值）', '熟米饭': '米饭（蒸，代表值）', '熟面条': '面条（富强粉，煮）', '馒头': '馒头（代表值）',
  '燕麦干重': '燕麦', '煮鸡蛋': '鸡蛋（煮）', '纯牛奶': '纯牛奶（代表值，全脂）', '豆浆': '豆浆',
  '香蕉': '香蕉', '葡萄': '葡萄［代表值］', '炒花生仁': '花生仁（炒）',
  '青菜': '小白菜［青菜，油菜］', '胡萝卜': '胡萝卜［红萝卜，黄萝卜］', '北豆腐': '豆腐（北豆腐）',
  '鸡胸肉': '鸡胸脯肉', '瘦猪肉': '猪肉（瘦）', '鲈鱼': '鲈鱼［鲈花］', '烤鳕鱼': '鳕鱼（烤）',
  '豆腐干': '豆腐干（代表值）', '酱牛肉': '牛肉（酱，五香）', '菜籽油': '菜籽油［青油］',
};
type Food = keyof typeof labels;
export function part(name: Food, grams: number): MealPart {
  const row = table.get(labels[name]);
  if (!row) throw new Error('食物库缺少 ' + name);
  return { name, grams, kcalPer100g: +row[1], proteinPer100g: +row[2], carbPer100g: +row[3], fatPer100g: +row[4] };
}
function meal(slot: string, parts: MealPart[]): MealPlanItem {
  return { slot, parts, suggestion: parts.map(p => p.name + p.grams + 'g').join(' · '),
    kcal: Math.round(parts.reduce((n,p) => n + p.grams * p.kcalPer100g / 100, 0)),
    protein: Math.round(parts.reduce((n,p) => n + p.grams * p.proteinPer100g / 100, 0) * 10) / 10 };
}
export function portionPreview(base:MealPlanItem,edits:Record<number,string>){
  if(!base.parts?.length)return {item:base,changed:false,valid:true};
  const amounts=base.parts.map((p,i)=>edits[i]??String(p.grams));
  if(amounts.some(g=>!/^\d{1,4}$/.test(g)))return {item:base,changed:true,valid:false};
  const parts=base.parts.map((p,i)=>({...p,grams:+amounts[i],corrected:+amounts[i]!==p.grams})).filter(p=>p.grams>0);
  const changed=parts.length!==base.parts.length || parts.some(p=>p.corrected);
  const item=changed?meal(base.slot,parts):base;
  return {item,changed,valid:item.kcal>0 && Number.isFinite(item.kcal)};
}
export function totals(list: MealPlanItem[]) {
  return { kcal: list.reduce((n,m) => n + m.kcal, 0),
    protein: Math.round(list.reduce((n,m) => n + m.protein, 0) * 10) / 10 };
}
export function matches(list: MealPlanItem[], s: AppSettings) {
  const sum = totals(list);
  return list.length >= 3 && Math.abs(sum.kcal - s.kcalTarget) <= 30 &&
    Math.abs(sum.protein - s.proteinTarget) <= 5;
}

function avoidList(s:AppSettings){
  const avoid = (s.avoidFoods || '').split(/[，、,；;\s]+/).map(word=>word.replace(/^(不吃|不喝|不要)/,'')).filter(Boolean);
  if (avoid.some(word=>['素食','全素','纯素','荤','荤菜','动物制品'].includes(word))) return null;
  if (avoid.includes('海鲜')) avoid.push('鱼','虾','蟹','贝','蛤','蚝');
  if (avoid.includes('乳制品')) avoid.push('奶');
  if (avoid.includes('坚果')) avoid.push('花生');
  if (avoid.includes('豆制品')) avoid.push('豆腐','豆浆');
  return avoid;
}
export function menu(s: AppSettings): MealPlanItem[] {
  const avoid=avoidList(s);
  if(!avoid)return [];
  const allowed = (name: Food) => !avoid.some(word => (name + labels[name]).includes(word));
  const pick = (...names: Food[]) => names.find(allowed);
  const home = s.mealSource ? s.mealSource==='family' : s.scene === 'home';
  const quick = s.mealSource ? s.mealSource==='delivery' : s.scene === 'travel' || s.scene === 'busy';
  const budget = s.foodBudget === 'simple';
  const milk = pick('纯牛奶','豆浆');
  const egg = pick('煮鸡蛋','北豆腐');
  const grain = home ? pick('燕麦干重','馒头') : pick('馒头','燕麦干重');
  const veg = pick('青菜','胡萝卜');
  const fruit = pick('香蕉','葡萄');
  const staple = pick('熟米饭','熟面条');
  const second = s.proteinTarget < 85 || quick ? staple : pick('熟面条','熟米饭');
  const canteen = s.mealSource==='canteen' || (!s.mealSource && !home && !quick);
  const lunch = canteen ? pick('瘦猪肉','鸡胸肉','豆腐干') : quick ? budget ? pick('豆腐干','鸡胸肉') : pick('烤鳕鱼','酱牛肉','豆腐干') : pick('鸡胸肉','瘦猪肉','鲈鱼','豆腐干');
  const dinner = canteen ? pick('鸡胸肉','瘦猪肉','豆腐干') : budget ? quick ? pick('鸡胸肉','豆腐干') : pick('瘦猪肉','鸡胸肉','豆腐干') : home ? pick('鲈鱼','鸡胸肉','瘦猪肉') : pick('酱牛肉','烤鳕鱼','豆腐干');
  if (!milk || !egg || !grain || !veg || !fruit || !staple || !second || !lunch || !dinner || !allowed('菜籽油')) return [];
  const scale = s.kcalTarget / 2000;
  const round5 = (v: number) => Math.round(v / 5) * 5;
  const extra = Math.min(150, Math.max(0, round5((s.kcalTarget - 1950) / 5)));
  const breakfast = meal('早餐', [part(grain, round5((grain === '馒头' ? 100 : 65) * scale)),
    part(egg, 50), part(milk, 300)]);
  const snack = meal('加餐', [part(fruit, s.kcalTarget > 2450 ? 300 : 200), ...(extra && allowed('馒头') ? [part('馒头', extra)] : []), ...(allowed('炒花生仁') ? [part('炒花生仁', round5(20 * scale))] : [])]);
  const sides = [part(veg, 200), part(pick('胡萝卜','青菜')!, 100)];
  const greens = [part(veg, 200), ...(s.proteinTarget >= 85 && allowed('北豆腐') ? [part('北豆腐', 80)] : [])];
  const base = totals([breakfast, snack, meal('', sides), meal('', greens)]);
  const a = part(staple, 100), b = part(second, 100), c = part(lunch, 100), d = part(dinner, 100);
  let best: MealPlanItem[] = [], score = Infinity;
  // Search practical 5 g portion steps. Never change nutrition values to force a match.
  for (const oil of [10, 8, 12, 15]) {
    for (let grams = 25; grams <= 210; grams += 5) {
      const remaining = s.kcalTarget - base.kcal - (c.kcalPer100g + d.kcalPer100g) * grams / 100 - 2 * oil * 8.99;
      const rice = 5 * Math.ceil((remaining + 1) * 20 / (a.kcalPer100g + b.kcalPer100g));
      if (rice < 70 || rice > 400) continue;
      const list = [breakfast, meal('午餐',[part(staple,rice),part(lunch,grams),...sides,part('菜籽油',oil)]),
        snack, meal('晚餐',[part(second,rice),part(dinner,grams),...greens,part('菜籽油',oil)])];
      const sum = totals(list);
      const cost = Math.abs(sum.kcal - s.kcalTarget) + 4 * Math.abs(sum.protein - s.proteinTarget);
      if (cost < score && sum.kcal >= s.kcalTarget && matches(list, s)) { best = list; score = cost; }
    }
  }
  return best;
}

export function schedule(s: AppSettings): DayScheduleItem[] {
  const days = ['周一','周二','周三','周四','周五','周六','周日'];
  const order = [0,3,5,1,4,2,6];
  const active = order.slice(0, s.weeklyWorkoutTarget);
  const shorter = s.scene === 'busy' || s.scene === 'travel' || s.experience === 'new';
  return days.map((day, index) => {
    if (!active.includes(index)) return { day, modes: [], minutes: 0, title: '休息或自由活动' };
    const strength = index === 0 || index === 3;
    const mode: WorkoutMode = s.scene === 'gym' ? 'gym' : strength ? 'home' : 'outdoor';
    const title = strength ? (mode === 'gym' ? '器械推胸、坐姿划船、腿举' : '靠墙俯卧撑、坐站、臀桥')
      : mode === 'gym' ? '单车或走步机' : s.lowImpact ? '平路散步' : '步行或骑行';
    return { day, modes: [mode], minutes: Math.min(s.sessionLimit || 35,shorter ? 15 : strength ? 35 : 30), title };
  });
}

export function makePlan(s: AppSettings, date: string) {
  const scene: Scene = s.scene ?? 'home';
  return { title: scenes[scene] + ' · 日常计划', citation: '食物库估算 · 个人目标 · WHO 活动指南',
    updatedAt: date, mealPlan: menu(s), weekSchedule: schedule(s),
    waterSchedule: '按需分次喝水。炎热或运动出汗时按实际情况调整。' };
}

export const sources = {
  family: {name:'家常',tip:'合菜先分出自己的一份，按吃下的量记。'},
  canteen:{name:'食堂',tip:'按窗口实际份量调整，带汁的菜记上酱汁。'},
  delivery:{name:'外卖',tip:'酱料可以另放，按实际吃掉的量记。'},
};
export function mealSource(s: AppSettings) {
  return s.mealSource ?? (s.scene==='home'?'family':s.scene==='campus'||s.scene==='gym'?'canteen':'delivery');
}

export function suggestMeal(s:AppSettings, list:MealPlanItem[], logged:{name:string;time:string;demo?:boolean}[],
  hour:number, remaining:number, protein:number, hungry:boolean) {
  const elapsed=hour-(s.wakeHour??7);
  const slot=(h:number)=>h<3?'早餐':h<7?'午餐':h<10?'加餐':'晚餐';
  if(elapsed<0 || elapsed>=15 || !list.length || remaining<=0) return;
  const used=new Set(logged.filter(m=>!m.demo).map(m=>{
    const tag=list.find(x=>m.name.startsWith(x.slot+' · '));
    return tag?.slot ?? slot(Number(m.time?.slice(0,2))-(s.wakeHour??7));
  }));
  const index=list.findIndex(m=>m.slot===slot(elapsed));
  if(index<0) return;
  const options=list.slice(index).filter(m=>!used.has(m.slot));
  const next=hungry && slot(elapsed)==='加餐' ? options[0] : options.find(m=>m.slot!=='加餐');
  if(!next) return;
  // A small portion adjustment applies to the staple only. Retain the main protein and vegetables.
  const gap=s.proteinTarget-protein;
  const scale=hungry?1:remaining<next.kcal?0.85:1;
  const parts=next.parts?.map(p=>/熟米饭|熟面条|馒头|燕麦/.test(p.name)
    ? {...p,grams:Math.max(5,Math.round(p.grams*scale/5)*5)} : p);
  const item=parts?.length?meal(next.slot,parts):next;
  const reason=hungry?'按饥饿感正常进餐，不刻意减量。':remaining<item.kcal?
    '这份比剩余预算多约 '+(item.kcal-remaining)+' kcal，先核对记录，不用跳餐。':
    gap>0?'记入后距蛋白目标还差约 '+Math.max(0,Math.round(gap-item.protein))+'g。':'按食欲调整份量，不用再追蛋白数值。';
  return {item,reason};
}

// Only propose a complete swap. Never trim a logged meal to force it under budget.
export function alternatives(s:AppSettings,base:MealPlanItem,remaining:number,gap:number,
  history:ReturnType<typeof import('./mealMemory').usualMeals>){
  const avoid=avoidList(s);
  if(!avoid || !base.parts?.length || !['午餐','晚餐'].includes(base.slot))return [];
  const candidates:{item:MealPlanItem;reason:string;score:number}[]=[];
  const add=(parts:MealPart[],reason:string,bonus=0)=>{
    const item=meal(base.slot,parts);
    if(item.suggestion===base.suggestion || candidates.some(v=>v.item.suggestion===item.suggestion) ||
      item.kcal<base.kcal*0.72 || item.kcal>base.kcal*1.25 ||
      parts.some(p=>avoid.some(w=>(p.name+(labels[p.name as Food]??'')).includes(w))))return;
    const score=Math.abs(item.kcal-base.kcal)*0.15+Math.max(0,item.kcal-remaining)+
      Math.max(0,Math.min(gap,base.protein+10)-item.protein)*4-bonus;
    candidates.push({item,reason,score});
  };
  for(const row of history){
    const hour=Number(row.time?.slice(0,2));
    if(avoid.length || row.parts.length<2 || !Number.isFinite(hour) || Math.abs(hour-(base.slot==='午餐'?12:18))>3)continue;
    if(row.parts.some(p=>/补记烹调油/.test(p.name)))continue;
    const comfortable=row.rated>=3 && row.comfortable/row.rated>=0.75;
    if(row.rated>=3 && row.comfortable===0)continue;
    add(row.parts,'近 8 周有 '+row.count+' 天吃过，'+(comfortable?row.rated+' 次反馈中 '+row.comfortable+' 次刚好。':'沿用上次克数。'),comfortable?30:20);
  }
  const proteins:Food[]=['鸡胸肉','瘦猪肉','豆腐干','酱牛肉','烤鳕鱼','鲈鱼'];
  const index=base.parts.findIndex(p=>proteins.includes(p.name as Food));
  if(index>=0 && base.slot==='晚餐' && gap>=base.protein+5 && Number.isFinite(remaining)){
    const old=base.parts[index];
    const grams=old.grams+30;
    if(grams<=200 && old.proteinPer100g*0.3>=5 && old.kcalPer100g*0.3<=50 && base.kcal+old.kcalPer100g*0.3<=remaining)
      add(base.parts.map((p,i)=>i===index?{...p,grams}:p),'保留原搭配，增加 30 g '+old.name+'。',10);
  }
  if(index>=0)for(const name of (s.foodBudget==='simple'?proteins.slice(0,3):proteins)){
    const old=base.parts[index];
    if(old.name===name)continue;
    const grams=Math.min(200,Math.max(70,Math.round(old.grams*old.proteinPer100g/part(name,100).proteinPer100g/5)*5));
    add(base.parts.map((p,i)=>i===index?part(name,grams):p),'保留主食和配菜，换一份蛋白来源。');
  }
  return candidates.sort((a,b)=>a.score-b.score).slice(0,3);
}

// Menu text is untrusted. Choose among recognisable dishes without estimating portions.
export function pickLunch(raw:string,settings:AppSettings,needProtein:boolean){
  const avoid=avoidList(settings);
  if(!avoid)return {items:[],tip:'当前饮食限制需要人工确认，请向窗口核对配料。'};
  const dishes=[...new Set(raw.split(/[，、,；;\s]+/).filter(x=>x && x.length<=20 &&
    !avoid.some(w=>x.includes(w)) && !/饮料|奶茶|果汁|甜品|蛋糕|薯条|咖啡|鸡尾酒|啤酒|虾片|薯片|蛋挞|蛋卷饼干|鸡蛋仔/.test(x)))];
  const combo=/(?:面|炒饭|盖饭|拌饭|米线|汉堡|三明治|饺子|包子|炒粉)(?:条)?$/;
  const fried=(s:string)=>Number(/炸|裹粉|糖醋|干锅|红烧|油焖/.test(s));
  const choose=(pattern:RegExp)=>dishes.filter(x=>pattern.test(x.replace(/鱼香|鸡精|鱼露|牛油|蚝油|肉味|鸡汁|鸡腿菇|鸡枞|鱼腥草|鸡毛菜|蛋黄酱|虾酱|鱼豆腐味/g,''))).sort((a,b)=>Number(combo.test(a))-Number(combo.test(b)) || fried(a)-fried(b))[0];
  const protein=choose(/鸡|鱼|肉|牛腩|虾|蛋|豆腐|豆干|豆皮|排骨|鸭/);
  const veg=choose(/青菜|白菜|西兰花|黄瓜|油麦菜|番茄|菠菜|生菜|空心菜|冬瓜|菜心|芹菜|茄子|西红柿|豆角|时蔬/);
  const grain=protein && combo.test(protein)?protein:choose(/米饭|杂粮饭|馒头|玉米|红薯|面条|荞麦面|米线|盖饭|拌饭|炒饭|面$|饺子|包子/);
  const items=[...new Set((needProtein?[protein,veg,grain]:[veg,grain,protein]).filter((x):x is string=>!!x))];
  const missing=[!protein&&'蛋白质食物',!veg&&'蔬菜',!grain&&'主食'].filter(Boolean);
  const tip=!items.length?'没找到合适组合，核对菜名和忌口。':missing.length?'再看看有没有'+missing.join('、')+'。':
    items.some(x=>combo.test(x))?'组合餐的肉和菜量不确定，先看实际配料。':items.some(fried)?'有浓汁或油炸菜，酱汁可另放，按实际份量记。':'搭配了主食、蔬菜和蛋白质食物，按食欲选份量。';
  return {items,tip};
}
