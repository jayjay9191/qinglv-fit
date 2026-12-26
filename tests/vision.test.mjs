import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeMealPhoto,analyzeMealText} from '../src/utils/visionMeal.ts';
import {mealTotals,weighedMeal} from '../src/utils/mealEstimate.ts';
import {mealMemory} from '../src/utils/mealMemory.ts';

function food(name,grams,kcalPer100g,proteinPer100g,carbPer100g,fatPer100g){
  return {name,grams,kcalPer100g,proteinPer100g,carbPer100g,fatPer100g,uncertain:false};
}
const rice=food('熟米饭',200,346,7.9,77.2,0.9);
const chicken=food('去骨卤鸡腿肉',120,160,22,0,8);
const sauce=food('酱汁',30,120,2,19,4);
async function run(t,scene,items,sentence){
  const settings={aiApiKey:'mock-only',mealSource:scene};
  const mock=t.mock.method(globalThis,'fetch',async (_,req)=>{
    const content=JSON.parse(req.body).messages[0].content;
    const prompt=sentence?content:content[0].text;
    assert.ok(prompt.includes(({family:'家常饭',delivery:'外卖',canteen:'食堂'})[scene]));
    return Response.json({choices:[{message:{content:JSON.stringify({items})}}]});
  });
  try {
    return sentence?await analyzeMealText(sentence,settings):await analyzeMealPhoto('data:image/jpeg;base64,AA==',settings);
  } finally {mock.mock.restore();}
}
test('食堂 · 熟饭误用生米数据时按熟饭复算，不修改混合菜',async t=>{
  const {items}=await run(t,'canteen',[rice,chicken]);
  assert.deepEqual(mealTotals(items),{totalGrams:320,kcal:424,protein:31.6,carb:51.8,fat:10.2});
  assert.equal(items[0].reference,true);
  assert.ok(items.every(i=>i.uncertain));
  assert.equal(mealMemory([{parts:items}]).recent.length,0);
  const fried=await run(t,'canteen',[food('蛋炒饭',200,180,6,25,6)]);
  assert.equal(mealTotals(fried.items).kcal,360);
});
test('外卖 · 重复酱料默认只算一次，允许两包或全部不吃',async t=>{
  const {items}=await run(t,'delivery',[food('牛肉饭',350,180,10,26,4),sauce,sauce]);
  assert.equal(mealTotals(items).kcal,666);
  items[2].included=true;
  assert.equal(mealTotals(items).kcal,702);
  items[1].included=items[2].included=false;
  assert.equal(mealTotals(items).kcal,630);
});
test('家常饭 · 分菜不分饭，合计后才四舍五入',async t=>{
  const {items}=await run(t,'family',[food('番茄炒蛋',450,120,6,6,8),{...rice,grams:150}]);
  items[0].grams/=3;
  assert.equal(mealTotals(items).kcal,354);
  assert.equal(mealTotals([1,2,3].map(()=>({...items[0],grams:2}))).kcal,7);
});
test('营养标签 · 50g 一份 418.4kJ，吃 75g 只换算一次，优先包装而非通用值',async t=>{
  for(const [unit,energy] of [['kJ',418.4],['kcal',100]]){
    const label={perGrams:50,unit,energy,protein:3,carb:13,fat:4};
    const {items}=await run(t,'delivery',[{name:'米饭',grams:75,label}]);
    assert.deepEqual(mealTotals(items),{kcal:150,protein:4.5,carb:19.5,fat:6,totalGrams:75});
    assert.equal(items[0].fromLabel,true);
  }
});
test('标签不完整、单位错误、克数为空、供能矛盾和超过100g的宏量合计不入账',async t=>{
  for(const patch of [{grams:''},{grams:-1},{proteinPer100g:null},{kcalPer100g:820},
    {proteinPer100g:55,carbPer100g:55},{label:{unit:'kJ',perGrams:0}},{label:{unit:'cal'}},
    {label:{unit:'kcal',perGrams:100,energy:210}}]){
    await assert.rejects(run(t,'delivery',[{...chicken,...patch}]));
  }
});
test('称过重量的简单食物可完全离线输入，未知菜品与剩饭不能被丢弃',async()=>{
  const local=await analyzeMealText('米饭２００克、煮鸡蛋50g',{});
  assert.equal(local.source,'local');
  assert.equal(mealTotals(local.items).kcal,304);
  assert.equal(mealTotals(weighedMeal('生米100克').items).kcal,346);
  for(const q of ['熟米饭200克、辣子鸡100克','米饭200克剩了一半','牛奶250ml','蛋炒饭200g','熟米饭0克','香蕉带皮150克'])
    assert.equal(weighedMeal(q),undefined,q);
});
test('口述半碗不可因模型自报确定而当成称重值',async t=>{
  const {items}=await run(t,'canteen',[rice],'食堂吃半碗饭');
  assert.ok(items[0].uncertain);
});
test('30至600克逐克核算，按可食重量折算熟饭、面条、鸡蛋',()=>{
  for(let g=30;g<=600;g++){
    const {items}=weighedMeal('熟米饭'+g+'g、熟面条'+g+'g、煮鸡蛋'+g+'g');
    assert.equal(mealTotals(items).kcal,Math.round(366*g/100),String(g));
  }
});
