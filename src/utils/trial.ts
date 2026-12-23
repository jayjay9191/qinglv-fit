import type { AppSettings, DayRecord, FitState } from '../types';
import { calcScienceProfile, calcWorkoutKcal } from './science.ts';
import { makePlan } from './plans.ts';

// The caller supplies a clean initial state, never a user's diary or settings.
export function createTrial(initial:FitState, today:string):FitState {
  const settings:AppSettings={
    ...initial.settings, profileMode:'guided', age:28, sex:'male', heightCm:174,
    startWeight:84, targetWeight:74, activityFactor:1.375, pace:'gentle',
    scene:'home', mealSource:'family', experience:'new', wakeHour:7, sessionLimit:30,
    weeklyWorkoutTarget:3, soundEnabled:false, aiApiKey:'', visionApiKey:'',
  };
  const samples=[84,83.9,84.1,83.8,83.9,83.7,83.8,83.6,83.8,83.5,83.6,83.4,83.5,83.3,83.4];
  const weights=samples.map((kg,i)=>({
    date:new Date(Date.parse(today)+(i+1-samples.length)*86400000).toISOString().slice(0,10),kg,
  }));
  const ref=calcScienceProfile({...settings,weightKg:weights.at(-1)!.kg});
  settings.kcalTarget=ref.recommendedKcal;
  settings.proteinTarget=ref.proteinTarget;
  settings.waterTarget=ref.waterBaseline;
  const activePlan={...makePlan(settings,today),startedOn:weights[0].date};
  const times:Record<string,string>={'早餐':'08:00','午餐':'12:15','加餐':'15:30','晚餐':'18:30'};
  const days:Record<string,DayRecord>={};
  weights.forEach(({date,kg},i)=>{
    const current=date===today;
    const minutes=i%2?20:25;
    const {effectiveMet,kcal}=calcWorkoutKcal(4,'moderate',kg,minutes);
    days[date]={
      date,steps:current?2150:5500+(i*997)%3800,cheatUsed:false,
      dietLog:current?undefined:'完整',
      meals:activePlan.mealPlan.filter(m=>!current || m.slot==='早餐').map((m,j)=>({
        id:date+'-m'+j,time:times[m.slot],name:m.suggestion,
        kcal:m.kcal,protein:m.protein,parts:m.parts,
      })).reverse(),
      waterLogs:(current?['08:30']:['18:30','15:00','12:30','08:30']).map((time,j)=>({
        id:date+'-w'+j,time,ml:350,effectiveMl:350,drinkType:'water',
      })),
      workouts:!current && [0,2,4].includes(i%7)?[{
        id:date+'-walk',time:'17:00',tags:['快走'],modes:['outdoor'],minutes,
        intensity:'moderate',met:effectiveMet,kcal,effort:'适中',
      }]:[],
    };
  });
  return {...initial,settings,activePlan,weights,days};
}
