import test from 'node:test';
import assert from 'node:assert/strict';
import {repeatMeal} from '../src/utils/mealMemory.ts';
import {customNutrition} from '../src/utils/diary.ts';

const date='2028-03-01', previous='2028-02-29';
function entry(name,time) {
  return {id:name,name,time,kcal:200,protein:10,parts:[
    {name,grams:200,kcalPer100g:100,proteinPer100g:5,carbPer100g:11,fatPer100g:4,corrected:true}
  ]};
}
const source=()=>({meals:[entry('菜','19:45'),entry('饭','19:00'),entry('奶','20:15')]});

test('整餐按第一项起算 45 分钟，跨闰日且不沿用校正标记',()=>{
  const day=source();
  const {label,meal}=repeatMeal({[previous]:day},date,'19:00');
  assert.equal(label,'昨天');
  assert.deepEqual(meal.parts.map(p=>p.name),['饭','菜']);
  assert.deepEqual([meal.kcal,meal.protein,meal.carb,meal.fat],[400,20,44,16]);
  assert.equal(meal.parts[0].corrected,false);
  meal.parts[0].grams=10;
  assert.deepEqual(day,source());
});

test('仅取所选日期之前七天，限制时差且同餐不重推',()=>{
  const days={ '2028-02-22':source(),'2028-03-02':source(),[date]:{meals:[]} };
  const lookup=()=>repeatMeal(days,date,'17:30');
  assert.equal(lookup(),undefined);
  days['2028-02-23']=source();
  assert.equal(lookup().label,'02-23');
  assert.equal(repeatMeal(days,date,'17:29'),undefined);
  assert.equal(repeatMeal(days,date,'25:00'),undefined);
  assert.equal(repeatMeal(days,date,'19:00',true),undefined);
  days[date].meals.push(entry('饭','19:00'));
  assert.equal(lookup(),undefined);
});

test('不把有漏记、估算待核对或手改总量的餐当作可靠组合',()=>{
  for(const change of [
    d=>d.dietLog='漏记',d=>d.brief={},d=>d.cheatUsed=true,
    d=>d.meals[0].parts[0].uncertain=true,d=>d.meals[0].parts=[],
    d=>d.meals[0].kcal=250,d=>d.meals[0].protein=NaN,d=>d.meals[0].isCheat=true
  ]){
    const day=source();
    change(day);
    assert.equal(repeatMeal({[previous]:day},date,'19:00'),undefined);
  }
});

test('空白蛋白质和明确填零分开处理',()=>{
  assert.equal(typeof customNutrition('100','65','  '),'string');
  assert.equal(customNutrition('100','65','0').protein,0);
});

test('同餐两项反向改过热量，即使总量相等也不直接复用',()=>{
  const day=source();
  day.meals[0].kcal+=50;
  day.meals[1].kcal-=50;
  assert.equal(repeatMeal({[previous]:day},date,'19:00'),undefined);
});
