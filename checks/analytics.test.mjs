import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {request} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {createLobby,publicHost} from '../server.mjs';
import {createAnalytics,deviceInfo} from '../analytics.mjs';
const passcode='Primary private testing passcode';
const other='Another private testing passcode';
const secrets={hub:'a'.repeat(64),monitoring:'b'.repeat(64),storage:'c'.repeat(64),buglab:'d'.repeat(64)};
const origin='https://'+publicHost;
const hash=value=>createHash('sha256').update(value).digest('hex');

test('owner-only analytics attributes authenticated visits to the code and service, without collecting credentials',async t=>{
 const server=createLobby({passcode,clientSecret:secrets.hub,monitoringSecret:secrets.monitoring,storageSecret:secrets.storage,buglabSecret:secrets.buglab,additionalCodes:[{id:'test-guest',type:'guest',code:other,services:['storage']}]});
 server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
 let cookie='';
 const call=(route,body,headers={})=>new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port:server.address().port,path:route,method:body===undefined?'GET':'POST',headers:{host:publicHost,origin,'x-forwarded-proto':'https','content-type':'application/json',cookie,'user-agent':'Mozilla/5.0 (iPhone) Safari/604','cf-ipcountry':'CH',...headers}},async res=>{let raw='';for await(const chunk of res)raw+=chunk;const set=res.headers['set-cookie']?.[0];if(set)cookie=set.split(';')[0];let data;try{data=JSON.parse(raw)}catch{}resolve({status:res.statusCode,data,raw,location:res.headers.location})});req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body))});
 async function link(id){const verifier=randomBytes(32).toString('hex');const ticket=await call('/sso/authorize?client='+id+'&state='+hash(verifier));assert.equal(ticket.status,303);const code=new URL(ticket.location).searchParams.get('code');const headers={authorization:'Bearer '+secrets[id]};const exchanged=await call('/sso/exchange',{code,verifier},headers);assert.equal(exchanged.status,200);return {grant:exchanged.data.grant,headers}}
 assert.equal((await call('/analytics/data')).status,403);
 await call('/login',{code:other});assert.equal((await call('/analytics')).status,403);assert.equal((await call('/analytics/data')).status,403);assert.equal((await call('/ssh/targets')).status,401);
 assert.equal((await call('/sso/authorize?client=hub&state='+hash('x'))).status,403);
 const guest=await link('storage');const visit={route:'/',agent:'Mozilla/5.0 (Android Mobile) Chrome/120',country:'CH',city:'Aarau'};
 await call('/sso/session',{grant:guest.grant,visit},guest.headers);
 await call('/sso/session',{grant:guest.grant,visit:{...visit,route:'/secret?token=do-not-store'}},guest.headers);
 await call('/logout',{});await call('/login',{code:passcode});
 for(const id of Object.keys(secrets)){const client=await link(id);await call('/sso/session',{grant:client.grant,visit},client.headers);await call('/sso/session',{grant:client.grant},client.headers);}
 const result=await call('/analytics/data?days=7');assert.equal(result.status,200);assert.equal(result.data.views,7);assert.equal(result.data.visitors,2);assert.equal(result.data.sessions,2);
 assert.deepEqual(new Set(result.data.services.map(s=>s.name)),new Set(['lobby','hub','monitoring','storage','buglab']));assert.equal(result.data.visits.find(v=>v.codeId==='bisqwitt').type,'bisqwitt');assert.equal(result.data.visits.find(v=>v.codeId==='test-guest'&&v.service==='storage').device,'Mobil');assert.equal(result.data.visits.find(v=>v.service==='storage').city,'Aarau');assert.doesNotMatch(result.raw,/do-not-store|Primary private|Another private|Mozilla|sessionId/);
});
test('device categories and retention windows',()=>{let now=Date.now();const analytics=createAnalytics({clock:()=>now});const session={codeId:'bisqwitt',type:'bisqwitt',visitorSession:'test'};const record=()=>analytics.record({session,service:'lobby',visit:{route:'/'}});record();now+=91*86400000;record();assert.equal(analytics.snapshot(90).views,1);assert.equal(deviceInfo('Mozilla/5.0 (iPad) Safari/604').device,'Tablet');assert.equal(deviceInfo('Mozilla/5.0 (Windows NT 10.0) Chrome/120').os,'Windows')});

test('analytics history is restored after a process restart',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'bisqwitt-analytics-'));
 const file=path.join(dir,'visits.json');
 try{
   const session={codeId:'bisqwitt',type:'bisqwitt',visitorSession:'test'};
   const original=createAnalytics({dataDir:dir});
   original.record({session,service:'lobby',visit:{route:'/',agent:'Mozilla/5.0 (Windows NT 10.0) Chrome/120',country:'CH'}});
   assert.equal(original.snapshot().persistence,'persistent');
   const restored=createAnalytics({dataDir:dir});
   assert.equal(restored.snapshot().views,1);
   assert.equal(restored.snapshot().visits[0].country,'CH');
   assert.equal(restored.snapshot().visits[0].codeId,'bisqwitt');
 }finally{if(fs.existsSync(file))fs.unlinkSync(file);if(fs.existsSync(file+'.tmp'))fs.unlinkSync(file+'.tmp');fs.rmdirSync(dir)}
});
