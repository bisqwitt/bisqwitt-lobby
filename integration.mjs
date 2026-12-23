import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createLobby,publicHost as lobbyHost} from './server.mjs';
import {createHub,publicHost as hubHost} from '../codex-hub/server.mjs';

const passcode='An example password for the integration test.';
const secret='a'.repeat(64);
const lobbyOrigin='https://'+lobbyHost,hubOrigin='https://'+hubHost;
function httpCall(server,url,method,headers,body){
  const target=new URL(url);
  return new Promise((resolve,reject)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path:target.pathname+target.search,method,
      headers:{host:target.hostname,'x-forwarded-proto':'https',...headers}},
      async res=>{let text='';for await(const chunk of res)text+=chunk;resolve({status:res.statusCode,headers:res.headers,text})});
    req.on('error',reject);req.end(body);
  });
}
test('two separate servers: apex login, one-time handoff, common logout and fail closed',async t=>{
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'bisqwitt-integration-'));
  const workspace=path.join(directory,'projects');fs.mkdirSync(workspace);
  let time=Date.now();
  const lobby=createLobby({passcode,clientSecret:secret,clock:()=>time});
  lobby.listen(0,'127.0.0.1');await once(lobby,'listening');
  let offline=false;
  const hub=createHub({directory,workspace,passcode,ssoSecret:secret,ssoClock:()=>time,
    ssoFetch:async(url,options)=>{
      if(offline)throw Error('offline');
      assert.equal(new URL(url).origin,lobbyOrigin);
      assert.equal(options.redirect,'error');
      const res=await httpCall(lobby,url,options.method,options.headers,options.body);
      return new Response(res.text,{status:res.status});
    }});
  hub.listen(0,'127.0.0.1');await once(hub,'listening');
  t.after(async()=>{for(const server of [hub,lobby]){server.close();await once(server,'close')}fs.rmSync(directory,{recursive:true,force:true})});
  const jar=new Map();
  async function browse(url,body,headers={}){
    const target=new URL(url),cookies=jar.get(target.hostname)||new Map();
    const res=await httpCall(target.hostname===hubHost?hub:lobby,url,body===undefined?'GET':'POST',
      {origin:target.origin,'content-type':'application/json',cookie:[...cookies].map(([k,v])=>k+'='+v).join('; '),...headers},body===undefined?undefined:JSON.stringify(body));
    for(const value of res.headers['set-cookie']||[]){
      assert.match(value,/; Path=\/; (?:Secure; HttpOnly|HttpOnly; SameSite=Lax)/);
      assert.doesNotMatch(value,/Domain=/i);
      const [key,token]=value.split(';')[0].split('=');
      if(token)cookies.set(key,token);else cookies.delete(key);
      jar.set(target.hostname,cookies);
    }
    let data;try{data=JSON.parse(res.text)}catch{}
    return {...res,data,location:res.headers.location};
  }
  async function link(){
    const first=await browse(hubOrigin+'/');
    assert.equal(first.status,303);
    const auth=await browse(first.location);
    assert.equal(auth.status,303);
    assert.equal(new URL(auth.location).origin,hubOrigin);
    const done=await browse(auth.location);
    assert.equal(done.status,303);
    assert.equal(done.location,hubOrigin+'/');
    assert.match((await browse(done.location)).text,/data-sso="true"/);
    assert.equal((await browse(hubOrigin+'/state')).status,200);
    return auth.location;
  }
  assert.equal((await browse(lobbyOrigin+'/')).status,200);
  assert.equal((await browse(hubOrigin+'/state')).status,401);
  assert.equal((await httpCall(hub,lobbyOrigin+'/', 'GET',{})).status,403);
  assert.equal((await browse(lobbyOrigin+'/login',{code:passcode})).status,200);
  const ticket=await link();
  assert.equal((await browse(ticket)).status,403);
  assert.equal((await browse(hubOrigin+'/tokens',{label:'demo',scope:'ask'})).status,201);
  assert.equal((await browse(hubOrigin+'/tokens',{label:'demo',scope:'ask'},{origin:lobbyOrigin})).status,403);
  offline=true;
  assert.equal((await browse(hubOrigin+'/state')).status,503);
  offline=false;
  await browse(lobbyOrigin+'/logout',{});
  assert.equal((await browse(hubOrigin+'/state')).status,401);
  await browse(lobbyOrigin+'/login',{code:passcode});
  await link();
  await browse(hubOrigin+'/logout',{});
  assert.deepEqual((await browse(lobbyOrigin+'/session')).data,{authenticated:false});
  await browse(lobbyOrigin+'/login',{code:passcode});
  await link();
  time+=8*60*60*1000;
  assert.equal((await browse(hubOrigin+'/state')).status,401);
});
