import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import {createMonitor,probe,readRailway,targets} from './server.mjs';
import {request} from 'node:http';
import {createLobby} from '../server.mjs';
import {monitoringHost} from './auth.mjs';
const secret='a'.repeat(64);
const json=(data,status=200)=>Response.json(data,{status});
test('health checks distinguish actual health responses from error pages and network failures',async()=>{
  assert.equal((await probe(targets[0],async()=>json({ok:true}))).ok,true);
  assert.equal((await probe(targets[0],async()=>json({ok:false}))).ok,false);
  assert.equal((await probe(targets[0],async()=>json({},503))).status,503);
  assert.equal((await probe(targets[0],async()=>{throw Error('network')})).ok,false);
  assert.equal((await probe(targets[0],async()=>new Response('<html>login</html>'))).ok,false);
});
test('collector starts without artificial samples, records real success/failure, and protects data',async t=>{
  let now=Date.now(),up=true;
  const monitor=createMonitor({secret,clock:()=>now,fetcher:async url=>json({ok:url===targets[0].url||up})});
  assert.equal(monitor.snapshot().services[0].uptime,null);
  await monitor.check();now+=60000;up=false;await monitor.check();
  assert.equal(monitor.snapshot().services[0].uptime,100);assert.equal(monitor.snapshot().services[1].uptime,50);
  now+=25*60*60*1000;assert.equal(monitor.snapshot().services[0].uptime,null);
  assert.equal(monitor.snapshot().railway.status,'not-configured');
});
test('optional history is retained after collector restarts',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'sysdeck-'));
  t.after(()=>{fs.unlinkSync(path.join(directory,'health-history.json'));fs.rmdirSync(directory)});
  const monitor=createMonitor({secret,dataDir:directory,fetcher:async()=>json({ok:true})});
  await monitor.check();assert.equal(monitor.snapshot().persistence,'ok');
  assert.equal(createMonitor({secret,dataDir:directory}).snapshot().services[0].samples.length,1);
});
test('Railway API reads documented time series, keeps unknown points null and handles partial error',async()=>{
  const queries=[];
  const data=await readRailway({token:'private-test-token',environmentId:'environment',fetcher:async(url,options)=>{
    assert.equal(url,'https://backboard.railway.com/graphql/v2');assert.equal(options.headers.Authorization,'Bearer private-test-token');assert.equal(options.redirect,'error');
    const {query,variables}=JSON.parse(options.body);queries.push(query);
    if(query.includes('MonitorEnvironment'))return json({data:{environment:{serviceInstances:{edges:[{node:{serviceName:'codex-hub',latestDeployment:{id:'d',status:'SUCCESS',createdAt:'2026-12-24T00:00:00Z'}}}]}}}});
    if(variables.query.includes('memory'))return json({errors:[{message:'denied'}]});
    return json({data:{railqlQuery:{unit:'1',timestamps:[1,2],series:[{labels:[{key:'service',value:'id',display:'codex-hub'}],values:[0.2,null]}]}}});
  }});
  assert.equal(queries.length,3);assert.equal(data.status,'partial');assert.equal(data.deployments[0].status,'SUCCESS');assert.deepEqual(data.cpu[0].points,[{at:1000,value:0.2},{at:2000,value:null}]);assert.deepEqual(data.memory,[]);
  assert.equal(JSON.stringify(data).includes('private-test-token'),false);
});
function call(server,url,method='GET',headers={},body){
  const target=new URL(url);
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path:target.pathname+target.search,method,headers:{host:target.host,'x-forwarded-proto':'https',...headers}},async res=>{let text='';for await(const chunk of res)text+=chunk;resolve({status:res.statusCode,headers:res.headers,text})});req.on('error',reject);req.end(body);
  });
}
test('real central SSO: monitor domain redirects to lobby, requires authorization and revokes with central logout',async t=>{
  const passcode='A private example monitoring password';
  const lobby=createLobby({passcode,clientSecret:'b'.repeat(64),monitoringSecret:secret});
  await new Promise(resolve=>lobby.listen(0,'127.0.0.1',resolve));
  let lobbyUnavailable=false;
  const monitor=createMonitor({secret,fetcher:async()=>json({ok:true}),fetchAuth:async(url,options)=>{
    if(lobbyUnavailable)throw Error('offline');
    assert.equal(new URL(url).origin,'https://bisqwitt.dev');assert.equal(options.redirect,'error');
    const res=await call(lobby,url,options.method,options.headers,options.body);return new Response(res.text,{status:res.status});
  }});
  await new Promise(resolve=>monitor.server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await new Promise(resolve=>monitor.server.close(resolve));await new Promise(resolve=>lobby.close(resolve))});
  const origin='https://'+monitoringHost,jar=new Map();
  async function browse(url,body,headers={}){
    const u=new URL(url),cookies=jar.get(u.hostname)||new Map();
    const res=await call(u.hostname===monitoringHost?monitor.server:lobby,url,body===undefined?'GET':'POST',{origin:u.origin,'content-type':'application/json',cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...headers},body===undefined?undefined:JSON.stringify(body));
    for(const value of res.headers['set-cookie']||[]){assert.match(value,/; Path=\/; (?:Secure; HttpOnly|HttpOnly; SameSite=Lax)/);assert.doesNotMatch(value,/Domain=/i);const [key,token]=value.split(';')[0].split('=');if(token)cookies.set(key,token);else cookies.delete(key);jar.set(u.hostname,cookies)}
    return {...res,location:res.headers.location};
  }
  assert.equal((await browse(origin+'/status')).status,401);
  assert.equal((await browse(origin+'/status',undefined,{authorization:'Bearer '+secret})).status,401);
  assert.equal((await browse(origin+'/',undefined,{host:'evil.test'})).status,403);
  assert.equal((await browse(origin+'/',undefined,{'x-forwarded-proto':'http'})).status,403);
  assert.equal((await browse(origin+'/healthz')).status,200);
  const start=await browse(origin+'/');assert.equal(start.status,303);assert.equal(new URL(start.location).searchParams.get('client'),'monitoring');
  assert.equal((await browse(start.location)).status,303);
  await browse('https://bisqwitt.dev/login',{code:passcode});
  const auth=await browse(start.location);assert.equal(new URL(auth.location).origin,origin);
  const callback=await browse(auth.location);assert.equal(callback.location,origin+'/');
  assert.equal((await browse(auth.location)).status,403);
  assert.match((await browse(origin+'/')).text,/Sysdeck/);
  assert.equal((await browse(origin+'/monitoring.css')).status,200);
  assert.equal((await browse(origin+'/monitoring.js')).status,200);
  await monitor.check();
  const status=await browse(origin+'/status');assert.equal(status.status,200);assert.equal(JSON.parse(status.text).services[0].latest.ok,true);
  lobbyUnavailable=true;assert.equal((await browse(origin+'/status')).status,503);await monitor.check();assert.ok(monitor.snapshot().services[0].samples.length>=2);
  lobbyUnavailable=false;await browse('https://bisqwitt.dev/logout',{});assert.equal((await browse(origin+'/status')).status,401);
});
