import { part } from './plans.ts';
import type { RecognizedFoodItem, VisionMealResult } from './visionMeal.ts';

// Exact matches only. Dish names, brands and preparations must not inherit a raw ingredient.
const plain = new Map<string,Parameters<typeof part>[0]>([
  ['米饭','熟米饭'],['白米饭','熟米饭'],['米饭(熟)','熟米饭'],['熟白米饭','熟米饭'],['熟米饭','熟米饭'],
  ['生大米','生大米'],['生米','生大米'],['大米(生)','生大米'],
  ['鸡蛋(煮)','煮鸡蛋'],['水煮蛋','煮鸡蛋'],['水煮鸡蛋','煮鸡蛋'],['煮鸡蛋','煮鸡蛋'],
  ['熟面条','熟面条'],['白馒头','馒头'],['馒头','馒头'],['燕麦干重','燕麦干重'],
  ['香蕉','香蕉'],['北豆腐','北豆腐'],['菜籽油','菜籽油'],['葡萄','葡萄'],
]);
function reference(name:string,grams:number){
  const label=plain.get(name.normalize('NFKC').trim());
  return label && part(label,grams);
}

// Parse the whole sentence or none of it. Never discard an unrecognized side dish.
export function weighedMeal(sentence:string):VisionMealResult|undefined{
  const items:RecognizedFoodItem[]=[];
  for(const token of sentence.normalize('NFKC').split(/[,、+;\n]/)){
    const match=/^([^0-9]+?)\s*([1-9]\d{0,3})\s*(?:克|g)$/i.exec(token.trim());
    if(!match)return;
    const entry=reference(match[1],Number(match[2]));
    if(!entry)return;
    items.push({...entry,id:String(items.length),included:true,reference:true});
  }
  return {title:'按克数记餐',source:'local',coachComment:'按食物库估算，请核对生熟和可食重量。',items};
}

export function checkEstimate(row:RecognizedFoodItem,seen:Set<string>){
  const ref=!row.fromLabel && reference(row.name,row.grams);
  if(ref)Object.assign(row,ref,{reference:true});
  const {kcalPer100g:k,proteinPer100g:p,carbPer100g:c,fatPer100g:f}=row;
  const macro=4*(p+c)+9*f;
  // Consistency screen, not a substitute for label energy (fiber, polyols, etc.).
  if(p+c+f>103 || k>910 || (k===0 && macro>5) || (!macro && k>50 && !/酒/.test(row.name)) || (macro>0 && Math.abs(macro-k)>Math.max(65,macro*0.6)))
    throw new Error(row.name+' 的热量与营养数据矛盾，请核对每 100 克数据或手动记录');
  const canonical=row.name.normalize('NFKC').replace(/\s/g,'');
  const key=(/^(白糖|白砂糖|蔗糖)$/.test(canonical)?'白糖':canonical)+'|'+row.grams;
  row.duplicate=seen.has(key);
  seen.add(key);
  row.included=!row.duplicate;
  return row;
}

export function mealTotals(items:RecognizedFoodItem[]){
  let kcal=0,protein=0,carb=0,fat=0,totalGrams=0;
  for(const it of items){
    if(!it.included)continue;
    kcal+=it.kcalPer100g*it.grams;
    protein+=it.proteinPer100g*it.grams;
    carb+=it.carbPer100g*it.grams;
    fat+=it.fatPer100g*it.grams;
    totalGrams+=it.grams;
  }
  // Per-100g values are summed before rounding the serving total.
  const grams=(value:number)=>Math.round(value/10+1e-9)/10;
  return {kcal:Math.round(kcal/100+1e-9),protein:grams(protein),carb:grams(carb),fat:grams(fat),totalGrams};
}

// Scale only unverified parts. Confirmed portions and separately logged extras stay fixed.
export function fitNetWeight(items:RecognizedFoodItem[], target:number){
  const pending=items.filter(i=>i.included && i.uncertain);
  const fixed=items.reduce((n,i)=>n+(i.included && !i.uncertain?i.grams:0),0);
  const available=target-fixed;
  if(!Number.isInteger(target)||target>9999||available<pending.length||!pending.length||pending.some(i=>i.grams<=0))return;
  const weight=pending.reduce((n,i)=>n+i.grams,0);
  const shares=pending.map(i=>{
    const raw=available*i.grams/weight;
    return {id:i.id,grams:Math.floor(raw),rest:raw-Math.floor(raw)};
  });
  const remainder=available-shares.reduce((n,i)=>n+i.grams,0);
  shares.sort((a,b)=>b.rest-a.rest).slice(0,remainder).forEach(i=>i.grams++);
  if(shares.some(i=>!i.grams))return;
  const byId=new Map(shares.map(i=>[i.id,i.grams]));
  return items.map(i=>byId.has(i.id)?{...i,grams:byId.get(i.id)!}:i);
}

export function ingredientReview(items:RecognizedFoodItem[]){
  const active=items.filter(i=>i.included);
  const names=active.map(i=>i.name).join(' ');
  const oil=active.some(i=>/^(补记)?(食用|烹调|植物|橄榄|菜籽|花生|大豆|豆|调和|炒菜|玉米|芝麻|香|猪|黄|葵花籽|色拉|煎炸)?油(脂|[（(].*)?$/.test(i.name.trim()));
  const sugar=active.some(i=>/^(补记)?(白砂|白|红|冰|蔗|绵白)?糖$/.test(i.name.trim()));
  const dense=active.filter(i=>i.uncertain && i.kcalPer100g>=300 && i.grams>0)
    .sort((a,b)=>b.kcalPer100g-a.kcalPer100g)[0];
  const hint=/炸|裹粉|酥脆|锅包肉|咕咾|糖醋/.test(names)?'核对裹粉和酱汁，炸物估值通常已含油。':
    /沙拉|凉拌|麻酱|拌面|拌饭|混合生菜|蔬菜沙律/.test(names)?'拌酱可能藏在菜底，按实际吃掉的量核对。':
    /炒|干锅|红烧|鱼香|宫保|回锅|烧茄子/.test(names)?'核对炒菜油和糖，合菜只算自己吃的部分。':
    dense?'先核对'+dense.name+'，每差 10g 约差 '+Math.round(dense.kcalPer100g/10)+' kcal。':
    /排骨|鸡腿|带骨|鸡翅/.test(names)?'按去骨后吃下的净重记录，留意鸡皮和酱汁。':'';
  return {oil,sugar,hint};
}

// Leftovers are relative to the current serving, never the original photo estimate.
export function eatenGrams(served:number,left:string){
  if(!/^\d{1,4}$/.test(left) || !Number.isInteger(served) || served<=0)return;
  const grams=served-Number(left);
  return grams>=0 ? grams : undefined;
}
