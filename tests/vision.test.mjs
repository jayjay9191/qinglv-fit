import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeMealPhoto,analyzeMealText,BAILIAN_VISION} from '../src/utils/visionMeal.ts';
import {eatenGrams,mealTotals,weighedMeal,fitNetWeight,ingredientReview} from '../src/utils/mealEstimate.ts';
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

test('称重校准 · 确认的培根与单列油不变，排除项不占重量',()=>{
  const rows=[['蛋白',100,52,true],['烤红薯',85,110,true],['培根',8,450,false],['食用油',5,900,false],['未吃',60,120,true]]
    .map(([name,grams,k,uncertain],i)=>({...food(name,grams,k,0,0,0),id:String(i),uncertain,included:i<4}));
  const before=structuredClone(rows);
  for(let target=40;target<=1000;target++){
    const next=fitNetWeight(rows,target);
    assert.equal(mealTotals(next).totalGrams,target);
    assert.deepEqual(next.slice(2),rows.slice(2));
    assert.ok(next.slice(0,2).every(row=>row.uncertain && Number.isInteger(row.grams)));
  }
  for(const n of [0,-1,14,1.5,10000,NaN])assert.equal(fitNetWeight(rows,n),undefined);
  assert.deepEqual(rows,before);
  assert.equal(fitNetWeight(rows.map(i=>({...i,uncertain:false})),100),undefined);
});
test('已知净重不证明配料比例，先核对高能量密度小份食物',()=>{
  const rows=[['蛋白',100,52],['烤红薯',85,110],['培根',25,450]]
    .map(([name,grams,k],i)=>({...food(name,grams,k,0,0,0),id:String(i),included:true,uncertain:true}));
  const next=fitNetWeight(rows,193);
  assert.equal(mealTotals(next).kcal,237);
  assert.match(ingredientReview(next).hint,/培根.*45 kcal/);
  next[2].grams=8;
  next[2].uncertain=false;
  const adjusted=fitNetWeight(next,193);
  assert.equal(mealTotals(adjusted).kcal,182);
  assert.equal(ingredientReview(adjusted).hint,'');
});
test('油糖与酱汁 · 只提示不自动加量，已有独立记录不再补',()=>{
  const review=(...names)=>ingredientReview(names.map(name=>({name,included:true})));
  assert.match(review('甜辣炸鸡').hint,/裹粉和酱汁/);
  assert.match(review('蔬菜沙拉').hint,/拌酱/);
  assert.match(review('番茄炒蛋').hint,/油和糖/);
  assert.equal(review('蚝油','酱油','无糖茶').oil,false);
  assert.equal(review('橄榄油（凉拌）').oil,true);
  assert.equal(review('补记烹调油','补记白糖').sugar,true);
  assert.equal(review('补记烹调油','补记白糖').oil,true);
});

test('剩余重量按当前份量扣除，未输入与全部剩下不能混淆',()=>{
  assert.equal(eatenGrams(160,'45'),115);
  assert.equal(eatenGrams(80,'45'),35);
  assert.equal(eatenGrams(160,'0'),160);
  assert.equal(eatenGrams(160,'160'),0);
  for(const bad of ['', ' ', '-2','23.5','161','1e2','12克'])assert.equal(eatenGrams(160,bad),undefined);
});

test('扣掉剩饭仅改变对应一项，未确认的餐食仍不进入份量记忆',()=>{
  const items=[{...rice,kcalPer100g:116,id:'r',included:true,uncertain:true},
    {...chicken,id:'c',included:true,uncertain:false}];
  const adjusted=items.map(i=>i.id==='r'?{...i,grams:eatenGrams(i.grams,'50'),corrected:true}:i);
  assert.equal(mealTotals(adjusted).kcal,366);
  assert.equal(mealTotals(adjusted).totalGrams,270);
  assert.equal(mealMemory([{parts:adjusted}]).recent.length,0);
  assert.equal(items[0].grams,200);
});

test('独立识餐不需要档案，沿用百炼图片接口，拒绝重定向并传递取消信号',async t=>{
  const controller=new AbortController();
  const fetchMock=t.mock.method(globalThis,'fetch',async(url,req)=>{
    assert.equal(url,'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions');
    assert.equal(req.redirect,'error');
    assert.equal(req.signal,controller.signal);
    const body=JSON.parse(req.body);
    assert.equal(body.model,BAILIAN_VISION.model);
    assert.equal(body.messages.length,1);
    assert.equal(body.messages[0].content[1].type,'image_url');
    return Response.json({choices:[{message:{content:JSON.stringify({items:[rice]})}}]});
  });
  await assert.rejects(analyzeMealPhoto('test-image',{}),/NO_API_KEY/);
  assert.equal(fetchMock.mock.callCount(),0);
  const r=await analyzeMealPhoto('test-image',{visionApiKey:'unit-test',visionBaseUrl:BAILIAN_VISION.baseUrl,
    visionModel:BAILIAN_VISION.model,mealSource:'family'},controller.signal);
  assert.equal(r.source,'vision-api');
  assert.equal(fetchMock.mock.callCount(),1);
});
