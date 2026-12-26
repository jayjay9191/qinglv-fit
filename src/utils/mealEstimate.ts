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
  const key=row.name.normalize('NFKC').replace(/\s/g,'')+'|'+row.grams;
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
