import test from 'node:test';
import assert from 'node:assert/strict';
import {exerciseList,previousSet,appendSet,nextExercise,validDraft,recapMinutes,canSaveRecap,undoWorkoutSave} from '../src/utils/strength.ts';
import {decodeBackup,backupJson} from '../src/utils/backup.ts';
const names=exerciseList('轻量 · 靠墙俯卧撑、坐站、臀桥','home');
const draft={started:1,restUntil:0,names,rounds:1,mode:'home',goalMinutes:15,completed:[]};
test('match plan and location, allow changing order and prevent double log during rest',()=>{
  assert.deepEqual(names,['靠墙俯卧撑','椅子坐站','臀桥']);
  assert.deepEqual(exerciseList('臀桥','gym'),['腿举','器械推胸','坐姿划船']);
  for(const reps of [NaN,0,1.2,101])assert.equal(appendSet(draft,names[0],reps,0,100),draft);
  const one=appendSet(draft,names[1],8,0,100);
  assert.equal(nextExercise(one),names[0]);
  assert.equal(appendSet(one,names[0],8,0,101),one);
  assert.equal(appendSet(one,names[1],8,0,80000),one);
  const two=appendSet(one,names[0],8,0,75100);
  const done=appendSet(two,names[2],8,0,150100);
  assert.equal(nextExercise(done),undefined);
  assert.equal(done.restUntil,0);
});
test('use most recent matching exercise and correct set, including grouped sets',()=>{
  const lift={name:'腿举',sets:2,kg:15,reps:10};
  const h=[{effort:'吃力',lifts:[lift,{...lift,kg:10,sets:1}]},{lifts:[{...lift,kg:25}]}];
  assert.equal(previousSet(h,'腿举',1).lift.kg,15);
  assert.equal(previousSet(h,'腿举',2).lift.kg,10);
  assert.match(previousSet(h,'腿举',0).advice,/减少/);
  assert.equal(previousSet(h,'臀桥',0),undefined);
});
test('backup round-trip, reject invalid exercise and duplicate sets',()=>{
  const date='2026-01-01';
  const strengthDraft=appendSet(draft,names[0],8,0,10);
  const day={date,steps:0,workouts:[],meals:[],waterLogs:[],strengthDraft};
  const base={version:3,days:{[date]:day},settings:{kcalTarget:2000},weights:[],presets:[]};
  assert.deepEqual(decodeBackup(backupJson(base),{},base).days[date].strengthDraft,strengthDraft);
  assert.ok(!validDraft({...strengthDraft,completed:[...strengthDraft.completed,...strengthDraft.completed]}));
  day.strengthDraft={...draft,names:['constructor']};
  assert.throws(()=>decodeBackup(backupJson(base),{},base));
});

test('one extra set belongs only to the chosen exercise and respects rest and backup limits',()=>{
  const d={...draft,extras:[names[0]]};
  const one=appendSet(d,names[0],12,0,1);
  assert.equal(nextExercise(one),names[0]);
  const two=appendSet(one,names[0],10,0,75001);
  assert.ok(validDraft(two));
  assert.equal(nextExercise(two),names[1]);
  assert.ok(!validDraft({...two,extras:[names[1]]}));
  assert.ok(!validDraft({...two,extras:[names[0],names[0]]}));
});
test('save review inputs across backup and lock further sets during review',()=>{
  const date='2026-01-01';
  const recap={minutes:'14',effort:'适中'};
  const strengthDraft={...appendSet(draft,names[0],8,0,10),recap};
  const day={date,steps:0,workouts:[],meals:[],waterLogs:[],strengthDraft};
  const base={version:3,days:{[date]:day},settings:{kcalTarget:2000},weights:[],presets:[]};
  assert.deepEqual(decodeBackup(backupJson(base),{},base).days[date].strengthDraft,strengthDraft);
  assert.equal(appendSet(strengthDraft,names[1],8,0,90000),strengthDraft);
  assert.ok(!validDraft({...draft,recap}));
  for(const bad of [{minutes:'-1'},{minutes:'14',effort:'unknown'}])
    assert.ok(!validDraft({...strengthDraft,recap:bad}));
});
test('ignore stale and reversed timers and validate final duration',()=>{
  assert.equal(recapMinutes(draft,1+14*60000),'14');
  assert.equal(recapMinutes(draft,1+31*60000),'');
  assert.equal(recapMinutes(draft,0),'');
  for(const value of ['','0','181','1.2','-1'])assert.ok(!canSaveRecap(value));
  for(const value of ['1','14','180'])assert.ok(canSaveRecap(value));
});
test('undo preserves unrelated workouts and never replaces a newer session',()=>{
  const day={workouts:[{id:'a'},{id:'b'}]};
  const restored=undoWorkoutSave(day,'b',draft);
  assert.deepEqual(restored,{workouts:[{id:'a'}],strengthDraft:draft});
  assert.equal(undoWorkoutSave(restored,'b',draft),restored);
  const newer={...draft,started:500};
  assert.equal(undoWorkoutSave({...day,strengthDraft:newer},'b',draft).strengthDraft,newer);
});
