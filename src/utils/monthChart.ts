import type { TrendWeightPoint } from './science';

const day = (date:string) => Date.parse(date) / 86400000;

export function monthChart(points: TrendWeightPoint[], today:string) {
  const end = day(today);
  const recent = points.filter(p => day(p.date) > end - 30 && day(p.date) <= end);
  if (!recent.length) return null;
  const start = day(recent[0].date);
  const span = end - start;
  const values = recent.flatMap(p => [p.scaleKg, p.trendKg]);
  const min = Math.min(...values) - 0.4;
  const max = Math.max(...values) + 0.4;
  const w = 300, h = 96;
  const y = (kg:number) => h - 14 - (kg-min) / Math.max(0.5,max-min) * (h-28);
  const coords = recent.map(p => ({
    ...p, x:span ? 14 + (day(p.date)-start)/span*(w-28) : w/2,
    y:y(p.scaleKg), trendY:y(p.trendKg),
  }));
  const groups: (typeof coords)[] = [];
  for (const c of coords) {
    const last = groups.at(-1)?.at(-1);
    if (!last || day(c.date)-day(last.date)>1) groups.push([]);
    groups.at(-1)!.push(c);
  }
  // Leave gaps on unmeasured days. Each area closes against its own baseline.
  const paths = groups.filter(g=>g.length>1).map(g=>{
    const path = (k:'y'|'trendY') => 'M'+g.map(c=>c.x+','+c[k]).join(' L');
    const trend = path('trendY');
    return { line:path('y'), trend, area:trend+' V'+h+' H'+g[0].x+' Z' };
  });
  const closest = (x:number) => coords.reduce((a,b)=>Math.abs(b.x-x)<Math.abs(a.x-x)?b:a);
  return { w,h,coords,closest,span,paths,missing:span+1-coords.length };
}
