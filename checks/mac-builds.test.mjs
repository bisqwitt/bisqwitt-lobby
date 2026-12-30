import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createMacBuilds} from '../mac-builds.mjs';

test('Mac builds use isolated credentials and allow only worker-configured projects',()=>{
  const db=new DatabaseSync(':memory:');let now=100000;
  const mac=createMacBuilds(db,()=>now);
  assert.throws(()=>mac.authenticate('Bearer cx_fake'),{status:401});
  const {token}=mac.pair();mac.authenticate('Bearer '+token);
  assert.equal(mac.state().online,false);
  mac.poll({projects:[{id:'demo',name:'Demo'}]});
  assert.equal(mac.state().online,true);
  assert.throws(()=>mac.enqueue('unknown'),{status:404});
  const {id}=mac.enqueue('demo');
  assert.throws(()=>mac.enqueue('demo'),{status:409});
  const {job}=mac.poll({projects:[{id:'demo',name:'Demo'}]});
  assert.equal(job.id,id);
  assert.throws(()=>mac.report({id,lease:'fake',status:'done'}),{status:409});
  mac.report({id,lease:job.lease,status:'done'});
  assert.equal(mac.state().jobs[0].status,'done');
  assert.ok(!JSON.stringify(mac.state()).includes(token));
  const next=mac.pair().token;
  assert.throws(()=>mac.authenticate('Bearer '+token),{status:401});
  mac.authenticate('Bearer '+next);
  db.close();
});
test('expired jobs are never automatically run twice',()=>{
  const db=new DatabaseSync(':memory:');let now=100000;
  const mac=createMacBuilds(db,()=>now);mac.pair();
  const projects=[{id:'app',name:'Test app'}];
  mac.poll({projects});const {id}=mac.enqueue('app');
  const {job}=mac.poll({projects});now+=91000;
  assert.equal(mac.state().online,false);
  assert.equal(mac.state().jobs[0].status,'error');
  assert.equal(mac.poll({projects}).job,null);
  assert.throws(()=>mac.report({id,lease:job.lease,status:'done'}),{status:409});
  db.close();
});
import {createLobby} from '../server.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {once} from 'node:events';

test('Mac worker HTTP endpoints require separate bearer token, and browser endpoints require login',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mac-hub-'));
  const code='only-for-tests-abcdefghijkl';
  const server=createLobby({online:false,clientSecret:'c'.repeat(64),passcode:code,buildOptions:{directory:dir}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.close();await once(server,'close');fs.rmSync(dir,{recursive:true,force:true})});
  const origin='http://127.0.0.1:'+server.address().port;
  async function call(route,data,headers={}){
    const res=await fetch(origin+route,{method:data===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Origin:origin,...headers},body:JSON.stringify(data)});
    return [res.status,await res.json(),res.headers.get('set-cookie')];
  }
  assert.equal((await call('/mac-builds/state'))[0],401);
  assert.equal((await call('/mac-worker/poll',{projects:[]}))[0],401);
  const [,,login]=await call('/login',{code});
  const session={cookie:login.split(';')[0]};
  const [status,{token}]=await call('/mac-builds/pair',{},session);assert.equal(status,201);
  const auth={Authorization:'Bearer '+token,Origin:'https://irrelevant.invalid'};
  assert.equal((await call('/mac-worker/poll',{projects:[{id:'demo',name:'Demo'}]},auth))[0],200);
  assert.equal((await call('/mac-builds/start',{project:'demo'},auth))[0],401);
  const [started,{id}]=await call('/mac-builds/start',{project:'demo'},session);assert.equal(started,202);
  const [,claimed]=await call('/mac-worker/poll',{projects:[{id:'demo',name:'Demo'}]},auth);assert.equal(claimed.job.id,id);
  assert.equal((await call('/mac-worker/report',{id,lease:claimed.job.lease,status:'done'},auth))[0],200);
  const [,state]=await call('/mac-builds/state',undefined,session);assert.equal(state.jobs[0].status,'done');
});

import {createMacDeploy} from '../mac-deploy.mjs';

test('IPA link only works for a verified finished build and expires after ten minutes',async()=>{
  const db=new DatabaseSync(':memory:');let now=100000;
  const mac=createMacBuilds(db,()=>now);mac.pair();
  const projects=[{id:'demo',name:'Demo'}];mac.poll({projects});
  const {id}=mac.enqueue('demo'),{job}=mac.poll({projects});
  const a={size:123,bundleId:'dev.bisqwitt.mise',version:'5',title:'Mise & Test'};
  const b={id,lease:job.lease};
  assert.throws(()=>mac.prepareArtifact({...b,artifact:{...a,bundleId:'../bad'}}),{status:400});
  assert.deepEqual(mac.prepareArtifact({...b,artifact:a}),a);
  assert.throws(()=>mac.artifact(id),{status:404});
  assert.throws(()=>mac.report({...b,status:'done'}),{status:409});
  mac.confirmArtifact(b);
  mac.report({...b,status:'done'});
  assert.deepEqual(mac.artifact(id),a);
  const calls=[];
  const deployment=createMacDeploy({secret:'a'.repeat(64),clock:()=>now,fetchApi:async(url,options)=>{
    calls.push({url,options});
    return Response.json({url:'https://bucket.example/ipa?signature=X&key=Y'});
  }});
  const token=deployment.issue(id).url.split('/').at(-1);
  assert.equal(deployment.verify(token),id);
  assert.throws(()=>deployment.verify(token.slice(0,-1)+(token.endsWith('1')?'2':'1')),{status:403});
  assert.match(deployment.page(token,a),/itms-services:\/\//);
  const xml=await deployment.manifest(id,a);
  assert.match(xml,/Mise &amp; Test/);
  assert.match(xml,/signature=X&amp;key=Y/);
  assert.equal(calls[0].url,'https://storage.bisqwitt.dev/internal/mac-build/download');
  now+=600000;
  assert.throws(()=>deployment.verify(token),{status:403});
  db.close();
});
