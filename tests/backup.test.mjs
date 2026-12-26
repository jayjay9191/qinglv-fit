import test from 'node:test';
import assert from 'node:assert/strict';
import { backupJson, decodeBackup, prepareRestore, backupPreview } from '../src/utils/backup.ts';

const local = { kcalTarget: 1650, aiApiKey: 'local-only', visionApiKey: 'photo-only', aiBaseUrl: 'https://local.invalid' };
const base = { version: 3, settings: local, days: {}, weights: [], presets: [],
  activePlan: { title: '测试', mealPlan: [], weekSchedule: [] } };

test('backup excludes both credentials and provider settings, also without weights', () => {
  const raw = backupJson(base);
  assert.doesNotMatch(raw, /local-only|photo-only|local.invalid|ApiKey|BaseUrl/);
  const restored = decodeBackup(raw, local, base);
  assert.deepEqual(restored.weights, []);
  assert.equal(restored.settings.aiApiKey, local.aiApiKey);
});

test('legacy backup cannot replace credentials or redirect the local key', () => {
  const raw = JSON.stringify({ ...base, version: 2,
    settings: { ...local, aiApiKey: 'other', aiBaseUrl: 'https://other.invalid', visionBaseUrl: 'https://other.invalid' } });
  const { settings } = decodeBackup(raw, local, base);
  assert.equal(settings.aiApiKey, local.aiApiKey);
  assert.equal(settings.aiBaseUrl, local.aiBaseUrl);
  assert.equal(settings.visionBaseUrl, undefined);
});

test('reject invalid records before replacing a working diary', () => {
  for (const invalid of [{settings:{}}, {...base,days:{'2026-01-01':{}}}, {...base,weights:[{kg:'90'}]},
    {...base,activePlan:{weekSchedule:[]}}, {...base, settings:{...local,avoidFoods:[]}}]) {
    assert.throws(() => decodeBackup(JSON.stringify(invalid), local, base));
  }
});

const date='2027-12-31';
const entry={id:'a',time:'23:57',kcal:350,protein:12,name:'夜宵 250g'};
function diary(meals,weights=[]) {
  return backupJson({...base,version:2,weights,days:{[date]:{date,steps:0,meals,workouts:[],waterLogs:[]}}});
}
test('preview counts real meals and includes weight-only dates without displaying meal names',()=>{
  const raw=diary([entry,{...entry,id:'b',demo:true},{...entry,id:'c',isCheat:true}],[{date:'2027-12-10',kg:88}]);
  const preview=backupPreview(raw,local,base,date);
  assert.equal(preview.range,'2027-12-10 至 2027-12-31');
  assert.equal(preview.text,'饮食 1 条 · 训练 0 次 · 体重 1 次');
});
test('future dates, impossible times and duplicate IDs cannot be restored',()=>{
  for(const raw of [diary([entry,entry]),diary([{...entry,time:'24:00'}]),diary([],[{date:'2028-01-01',kg:67}])]){
    assert.equal(backupPreview(raw,local,base,date).valid,false);
    assert.throws(()=>prepareRestore(raw,local,base,date));
  }
  assert.throws(()=>prepareRestore(diary([]),local,base,'2027-12-30'));
});
test('legacy meals without IDs remain separately editable and have sortable times',()=>{
  const raw=diary(['7:05','12:00'].map(time=>({...entry,id:undefined,time})));
  const restored=prepareRestore(raw,local,base,date);
  const [a,b]=restored.days[date].meals;
  assert.equal(a.time,'07:05');
  assert.notEqual(a.id,b.id);
  assert.deepEqual(prepareRestore(backupJson(restored),local,base,date).days,restored.days);
});

test('拒绝异常杯量、时间和饮品类型，兼容只含有效水量的旧记录',()=>{
  const date='2026-12-20';
  const restore=fields=>prepareRestore(backupJson({...base,days:{[date]:{
    date,steps:0,meals:[],workouts:[],waterLogs:[{effectiveMl:250,...fields}]
  }}}),local,base,date).days[date].waterLogs[0];
  assert.equal(restore({}).effectiveMl,250);
  assert.equal(restore({ml:250,time:'8:30',drinkType:'tea'}).ml,250);
  for(const invalid of [{ml:-100},{ml:{}},{time:'24:00'},{time:{}},{drinkType:'milk'}])
    assert.throws(()=>restore(invalid));
});
