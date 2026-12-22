import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

function worker(){
  const origin='https://fit.example';
  const events={};
  const calls=[];
  const cache=new Map();
  const caches={open:async()=>({
    match:req=>cache.get(req.url),
    put:(req,res)=>cache.set(req.url,res),
  })};
  runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{
    URL,caches,self:{location:{origin},addEventListener:(name,handler)=>events[name]=handler},
    fetch:async req=>{
      calls.push(req.url);
      return {type:'basic',status:200,body:'fresh',clone(){return {...this}}};
    },
  });
  async function request(path,method='GET'){
    let answer,background;
    const url=new URL(path,origin).href;
    events.fetch({request:{url,method,headers:new Headers()},respondWith:p=>answer=p,waitUntil:p=>background=p});
    await background;
    return answer;
  }
  return {request,cache,calls,origin};
}

test('pass cross-origin requests and writes through without interception',async()=>{
  const {request,calls}=worker();
  assert.equal(await request('https://external.example/ai'),undefined);
  assert.equal(await request('/upload','POST'),undefined);
  assert.deepEqual(calls,[]);
});

test('revalidate stable names in background and reuse hashed bundles',async()=>{
  const {request,cache,calls,origin}=worker();
  for(const path of ['/fit/icon.svg','/fit/coach-avatar.webp?v=2','/fit/manifest.json']){
    cache.set(origin+path,{body:'old'});
    assert.equal((await request(path)).body,'old');
    assert.equal(cache.get(origin+path).body,'fresh');
  }
  const path='/fit/assets/index-D4c6Y1mO.js';
  await request(path);
  await request(path);
  assert.equal(calls.filter(url=>url===origin+path).length,1);
});
