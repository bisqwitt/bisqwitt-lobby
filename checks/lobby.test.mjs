import test from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {request} from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {createLobby,publicHost} from '../server.mjs';

const passcode='A private example password 123!';
const clientSecret='c'.repeat(64);
const origin='https://'+publicHost;
const hash=value=>createHash('sha256').update(value).digest('hex');

export async function setup(t,terminal=null,monitoringSecret=null,options={}){
  let time=Date.now();
  const server=createLobby({passcode,clientSecret,clock:()=>time,terminal,monitoringSecret,...options});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(async()=>{server.close();await once(server,'close')});
  let cookie='';
  function call(route,body,headers={}){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:server.address().port,path:route,method:body===undefined?'GET':'POST',
        headers:{host:publicHost,origin,'x-forwarded-proto':'https','content-type':'application/json',cookie,...headers}},
        async res=>{
          let text='';for await(const chunk of res)text+=chunk;
          const set=res.headers['set-cookie']?.[0];
          if(set){assert.match(set,/; Path=\/; HttpOnly; SameSite=Lax; Max-Age=\d+; Secure/);assert.doesNotMatch(set,/Domain=/i);cookie=set.split(';')[0]}
          let data;try{data=JSON.parse(text)}catch{}
          resolve({status:res.statusCode,location:res.headers.location,contentType:res.headers['content-type'],data,text});
        });
      req.on('error',reject);req.end(body===undefined?undefined:JSON.stringify(body));
    });
  }
  function upgrade(ticket,headers={}){
    return new Promise((resolve,reject)=>{
      const req=request({hostname:'127.0.0.1',port:server.address().port,path:'/ssh/socket',headers:{host:publicHost,origin,
        'x-forwarded-proto':'https',cookie,connection:'Upgrade',upgrade:'websocket','sec-websocket-protocol':'bisqwitt-ssh-v1, t.'+ticket,...headers}},res=>{res.resume();resolve(res.statusCode)});
      req.on('error',reject);req.end();
    });
  }
  return {call,upgrade,advance:ms=>time+=ms};
}
const service={authorization:'Bearer '+clientSecret,origin:''};

test('Dreamland is disabled in the lobby and its routes are unavailable even after login',async t=>{
  const {call}=await setup(t);
  const lobby=await call('/');
  assert.equal(lobby.status,200);
  assert.doesNotMatch(lobby.text.replace(/<!--[^]*?-->/g,''),/href="\/dreamland"/);
  const routes=['/dreamland','/dreamland.html','/dreamland.js','/dreamland.css','/dreamland-world.png','/dreamland-night.png'];
  for(const route of routes)assert.equal((await call(route)).status,404,route);
  assert.equal((await call('/login',{code:passcode})).status,200);
  for(const route of routes)assert.equal((await call(route)).status,404,route);
});

test('Monitoring header icon links to the dedicated domain and SSO tickets are client-bound',async t=>{
  const monitorSecret='d'.repeat(64),monitorAuth={authorization:'Bearer '+monitorSecret,origin:''};
  const {call}=await setup(t,null,monitorSecret);
  const html=await call('/');
  assert.match(html.text,/id="headerActions"[^>]*hidden/);
  assert.match(html.text,/href="https:\/\/monitoring\.bisqwitt\.dev\/"[^>]*aria-label="Monitoring öffnen"/);
  assert.doesNotMatch(html.text,/<h3>Sysdeck<\/h3>/);
  assert.equal((await call('/monitoring')).location,'https://monitoring.bisqwitt.dev/');
  const verifier=randomBytes(32).toString('hex'),state=hash(verifier);
  const route='/sso/authorize?client=monitoring&state='+state;
  assert.equal((await call(route)).location,origin+'/?state='+state+'&client=monitoring');
  assert.equal((await call('/sso/authorize?client=evil&state='+state)).status,400);
  await call('/login',{code:passcode});
  const monitorTicket=new URL((await call(route)).location);
  assert.equal(monitorTicket.origin,'https://monitoring.bisqwitt.dev');
  const code=monitorTicket.searchParams.get('code');
  assert.equal((await call('/sso/exchange',{code,verifier},service)).status,403);
  const result=await call('/sso/exchange',{code,verifier},monitorAuth);
  assert.equal(result.status,200);const {grant}=result.data;
  assert.equal((await call('/sso/exchange',{code,verifier},monitorAuth)).status,403);
  assert.equal((await call('/sso/session',{grant},service)).data.authenticated,false);
  assert.equal((await call('/sso/session',{grant},monitorAuth)).data.authenticated,true);
  const hubTicket=new URL((await call('/sso/authorize?state='+state)).location);
  assert.equal((await call('/sso/exchange',{code:hubTicket.searchParams.get('code'),verifier},monitorAuth)).status,403);
  const hubGrant=(await call('/sso/exchange',{code:hubTicket.searchParams.get('code'),verifier},service)).data.grant;
  await call('/logout',{});
  assert.equal((await call('/sso/session',{grant},monitorAuth)).data.authenticated,false);
  assert.equal((await call('/sso/session',{grant:hubGrant},service)).data.authenticated,false);
});
test('Missing monitoring credentials do not affect the lobby or Codex authorization',async t=>{
  const {call}=await setup(t);
  await call('/login',{code:passcode});
  const state=hash(randomBytes(32).toString('hex'));
  assert.equal((await call('/sso/authorize?client=monitoring&state='+state)).status,503);
  assert.equal((await call('/sso/authorize?state='+state)).status,303);
  assert.equal((await call('/')).status,200);
});

test('independent lobby checks credentials, host and request origin',async t=>{
  const {call}=await setup(t);
  assert.equal((await call('/')).status,200);
  assert.match((await call('/')).text,/Codex Hub/);
  assert.doesNotMatch((await call('/')).text,/Testwerk/);
  for(const route of ['/lobby.css','/lobby.js'])assert.equal((await call(route)).status,200);
  assert.equal((await call('/login',{code:passcode},{host:'codex-hub.bisqwitt.dev'})).status,403);
  assert.equal((await call('/login',{code:passcode},{origin:'https://evil.test'})).status,403);
  assert.equal((await call('/login',{code:passcode},{'x-forwarded-proto':'http'})).status,403);
  assert.equal((await call('/login',{code:'invalid'})).status,401);
  assert.deepEqual((await call('/session')).data,{authenticated:false});
  assert.equal((await call('/login',{code:passcode})).status,200);
  assert.deepEqual((await call('/session')).data,{authenticated:true});
  assert.equal((await call('/state')).status,404);
});
test('SSH tickets require lobby session, fresh code, same origin and allowlisted target',async t=>{
  const accepted=[],revoked=[];
  const terminal={targets:()=>[{id:'lobby',label:'Lobby',available:true},{id:'sandbox',label:'Sandbox',available:false}],
    accept(req,socket,head,options){accepted.push(options);return false},revoke:parent=>revoked.push(parent),closeAll(){}};
  const {call,upgrade,advance}=await setup(t,terminal);
  assert.equal((await call('/ssh/targets')).status,401);
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'lobby'})).status,401);
  await call('/login',{code:passcode});
  assert.equal((await call('/ssh/targets')).data.enabled,true);
  assert.equal((await call('/ssh/ticket',{code:'wrong',target:'lobby'})).status,401);
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'unknown'})).status,400);
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'sandbox'})).status,400);
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'lobby'},{origin:'https://evil.test'})).status,403);
  const make=async()=> (await call('/ssh/ticket',{code:passcode,target:'lobby'})).data.ticket;
  const ticket=await make();
  await upgrade(ticket,{origin:'https://evil.test'});await upgrade(ticket,{cookie:''});await upgrade(ticket,{'x-forwarded-proto':'http'});
  assert.equal(accepted.length,0);
  await upgrade(ticket);await upgrade(ticket);assert.equal(accepted.length,1);assert.equal(accepted[0].target,'lobby');assert.equal(accepted[0].validSession(),true);
  const expired=await make();advance(31000);await upgrade(expired);assert.equal(accepted.length,1);
  const pending=await make();await call('/logout',{});await upgrade(pending);assert.equal(accepted.length,1);assert.equal(accepted[0].validSession(),false);assert.equal(revoked.length,1);
});
test('SSH defaults to disabled and never requires credentials for lobby availability',async t=>{
  const {call}=await setup(t);
  await call('/login',{code:passcode});
  assert.deepEqual((await call('/ssh/targets')).data,{enabled:false,targets:[]});
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'lobby'})).status,503);
});
test('server-to-server single-use exchange, expiry, revocation and separate secret',async t=>{
  const {call,advance}=await setup(t);
  const verifier=randomBytes(32).toString('hex'),state=hash(verifier);
  const auth='/sso/authorize?state='+state;
  const initial=await call(auth);
  assert.equal(initial.location,origin+'/?state='+state);
  await call('/login',{code:passcode});
  async function ticket(){
    const res=await call(auth);
    assert.equal(res.status,303);
    const url=new URL(res.location);
    assert.equal(url.origin,'https://codex-hub.bisqwitt.dev');
    assert.equal(url.searchParams.get('state'),state);
    return url.searchParams.get('code');
  }
  const code=await ticket();
  assert.equal((await call('/sso/exchange',{code,verifier})).status,401);
  assert.equal((await call('/sso/exchange',{code,verifier:state},service)).status,403);
  const res=await call('/sso/exchange',{code,verifier},service);
  assert.equal(res.status,200);
  const {grant}=res.data;
  assert.equal((await call('/sso/exchange',{code,verifier},service)).status,403);
  assert.deepEqual((await call('/sso/session',{grant},service)).data,{authenticated:true});
  assert.deepEqual((await call('/sso/session',{grant,includeOwner:true},service)).data,{authenticated:true,owner:true});
  assert.equal((await call('/sso/session',{grant})).status,401);
  const expired=await ticket();advance(61000);
  assert.equal((await call('/sso/exchange',{code:expired,verifier},service)).status,403);
  await call('/sso/revoke',{grant},service);
  assert.deepEqual((await call('/sso/session',{grant},service)).data,{authenticated:false});
  assert.deepEqual((await call('/sso/session',{grant,includeOwner:true},service)).data,{authenticated:false,owner:false});
  assert.deepEqual((await call('/session')).data,{authenticated:false});
  await call('/login',{code:passcode});
  const second=(await call('/sso/exchange',{code:await ticket(),verifier},service)).data.grant;
  await call('/logout',{});
  assert.deepEqual((await call('/sso/session',{grant:second},service)).data,{authenticated:false});
});


test('sync overview is owner-only and proxies with storage secret',async t=>{
  const storageSecret='d'.repeat(64);let calls=0;
  const server=createLobby({passcode,clientSecret,storageSecret,additionalCodes:[{id:'guest',type:'guest',code:'guest private password 123',services:['storage']}],syncFetch:async(url,options)=>{
    calls++;assert.equal(url,'https://storage.bisqwitt.dev/internal/mise/overview');assert.equal(options.headers.Authorization,'Bearer '+storageSecret);assert.equal(options.redirect,'error');
    return new Response(JSON.stringify({enabled:true,devices:[],events:[],snapshot:null}));
  }});server.listen(0,'127.0.0.1');await once(server,'listening');t.after(()=>new Promise(resolve=>server.close(resolve)));
  let cookie='';const call=(route,body)=>new Promise((resolve,reject)=>{const req=request({hostname:'127.0.0.1',port:server.address().port,path:route,method:body?'POST':'GET',headers:{host:publicHost,origin,'x-forwarded-proto':'https','content-type':'application/json',cookie}},async res=>{if(res.headers['set-cookie'])cookie=res.headers['set-cookie'][0].split(';')[0];let text='';for await(const chunk of res)text+=chunk;resolve({status:res.statusCode,text})});req.on('error',reject);req.end(body?JSON.stringify(body):undefined)});
  assert.equal((await call('/sync')).status,303);assert.equal((await call('/sync/data')).status,403);
  await call('/login',{code:'guest private password 123'});assert.equal((await call('/sync')).status,403);assert.equal((await call('/sync/data')).status,403);assert.equal(calls,0);
  await call('/logout',{});await call('/login',{code:passcode});assert.equal((await call('/sync')).status,200);assert.equal((await call('/sync/data')).status,200);assert.equal(calls,1);
});


test('direct Buglab login verifies central codes and service permissions without issuing a lobby cookie',async t=>{
 const buglabSecret='e'.repeat(64),allowedCode='Buglab guest password 123!',deniedCode='Other guest password 456!';
 const {call,advance}=await setup(t,null,null,{buglabSecret,additionalCodes:[{id:'buglab-guest',type:'guest',code:allowedCode,services:['buglab']},{id:'other-guest',type:'guest',code:deniedCode,services:[]}]});
 const buglab={authorization:'Bearer '+buglabSecret,origin:''};
 assert.equal((await call('/sso/login',{code:passcode})).status,401);
 assert.equal((await call('/sso/login',{code:passcode},service)).status,403);
 assert.equal((await call('/sso/login',{code:deniedCode},buglab)).status,401);
 assert.equal((await call('/sso/login',{code:'wrong'},buglab)).status,401);
 const granted=await call('/sso/login',{code:allowedCode},buglab);assert.equal(granted.status,200);
 const {grant}=granted.data;
 assert.equal((await call('/sso/session',{grant},buglab)).data.authenticated,true);
 assert.equal((await call('/sso/session',{grant},service)).data.authenticated,false);
 const owner=await call('/sso/login',{code:passcode},buglab);assert.equal(owner.status,200);
 assert.equal((await call('/sso/session',{grant:owner.data.grant,includeOwner:true},buglab)).data.owner,true);
 assert.equal((await call('/sso/revoke',{grant},buglab)).status,200);
 assert.equal((await call('/sso/session',{grant},buglab)).data.authenticated,false);
 for(let i=0;i<12;i++)await call('/sso/login',{code:'wrong'},buglab);
 assert.equal((await call('/sso/login',{code:allowedCode},buglab)).status,429);
 advance(60001);assert.equal((await call('/sso/login',{code:allowedCode},buglab)).status,200);
});

import {DatabaseSync} from 'node:sqlite';
import {createHmac} from 'node:crypto';
import {createMacBuilds} from '../mac-builds.mjs';

test('Owner imports build history once, updates the Git hook and uses the original worker',async t=>{
  const db=new DatabaseSync(':memory:'),mac=createMacBuilds(db);
  const {token}=mac.pair(),repo='bisqwitt/demo',branch='main',sha='a'.repeat(40);
  const projects=[{id:'demo',name:'Demo',git:{repo,branch},ipa:true}];
  mac.poll({projects,managedSetup:true});mac.link(repo,branch,'demo');
  const job=mac.enqueue('demo');const claimed=mac.poll({projects,managedSetup:true}).job;
  mac.report({id:job.id,lease:claimed.lease,status:'done'});
  const snapshot={};
  for(const table of ['mac_build_worker','mac_build_links','mac_build_jobs'])snapshot[table]=db.prepare('SELECT * FROM '+table).all();
  db.close();
  const migrationToken='e'.repeat(64),internalToken='f'.repeat(64),hookSecret='d'.repeat(64),hooks=[];
  const {call}=await setup(t,null,null,{additionalCodes:[{id:'guest',type:'guest',code:'test guest password 1234',services:['hub']}],
    buildOptions:{migrationToken,internalToken,hookSecret,gitToken:'git',storageToken:'a'.repeat(64),fetchApi:async(url,o)=>{
      if(url.endsWith('/hooks')&&o.method==='GET')return Response.json([{id:5,config:{url:'https://codex-hub.bisqwitt.dev/gitea/webhook'}}]);
      if(o.method==='PATCH'){hooks.push(JSON.parse(o.body));return Response.json({})}
      const info={full_name:repo,default_branch:branch,permissions:{push:true}};
      return Response.json(url.includes('/user/repos')?[info]:info);
    }}});
  assert.equal((await call('/builds')).location,'/?next=builds');
  await call('/login',{code:'test guest password 1234'});
  assert.equal((await call('/builds')).status,403);
  assert.equal((await call('/mac-builds/state')).status,403);
  await call('/logout',{});
  await call('/login',{code:passcode});
  assert.match((await call('/builds')).text,/iOS Builds/);
  const api={authorization:'Bearer '+internalToken},migration={authorization:'Bearer '+migrationToken};
  assert.equal((await call('/internal/builds/import',snapshot,api)).status,401);
  assert.equal((await call('/internal/builds/import',snapshot,migration)).status,200);
  assert.equal((await call('/internal/builds/import',snapshot,migration)).status,409);
  const state=(await call('/mac-builds/state')).data;
  assert.equal(state.jobs[0].id,job.id);assert.equal(state.gitProjects[0].project_id,repo);
  assert.equal((await call('/mac-builds/hooks',{})).data.count,1);
  assert.equal(hooks[0].config.url,'https://bisqwitt.dev/gitea/webhook');
  const push={repository:{full_name:repo},ref:'refs/heads/main',after:sha};
  const sig=createHmac('sha256',hookSecret).update(JSON.stringify(push)).digest('hex');
  const incoming=await call('/gitea/webhook',push,{'x-gitea-signature':sig,'x-gitea-event':'push',cookie:''});
  assert.ok(incoming.data.id);
  assert.equal((await call('/internal/builds/push',{repo,branch,sha},api)).data.duplicate,true);
  assert.equal((await call('/internal/builds/status',{repo,sha},api)).data[0].state,'queued');
  const poll=await call('/mac-worker/poll',{projects},{authorization:'Bearer '+token,cookie:''});
  assert.equal(poll.data.job.id,incoming.data.id);
});

test('Codex requests setup through the internal API without a browser session',async t=>{
  const internalToken='a'.repeat(64),repo='bisqwitt/app',branch='main';
  const {call}=await setup(t,null,null,{buildOptions:{internalToken,gitToken:'git',storageToken:'b'.repeat(64),
    fetchApi:async(url,o)=>Response.json(url.endsWith('/hooks')?[]:{full_name:repo,default_branch:branch})}});
  await call('/login',{code:passcode});
  const {token}=(await call('/mac-builds/pair',{})).data;
  const worker={authorization:'Bearer '+token,cookie:''};
  await call('/mac-worker/poll',{projects:[],managedSetup:true},worker);
  const body={repo,branch,scheme:'App',container:'App.xcodeproj'};
  assert.equal((await call('/internal/builds/setup',body)).status,401);
  const result=await call('/internal/builds/setup',body,{authorization:'Bearer '+internalToken,cookie:''});
  assert.equal(result.status,202);
  const {job}=(await call('/mac-worker/poll',{projects:[],managedSetup:true},worker)).data;
  assert.equal(job.id,result.data.id);
  assert.equal(job.setup_path,body.container);
});

test('Beren uses an optional separate owner PIN and reauthenticates as Beren',async t=>{
  const berenPin='012345';
  const terminal={closeAll(){},revoke(){},targets:()=>[{id:'lobby',available:true}]};
  const {call}=await setup(t,terminal,null,{berenPin});
  assert.equal((await call('/login',{code:berenPin})).status,200);
  assert.equal((await call('/ssh/ticket',{code:passcode,target:'lobby'})).status,401);
  assert.equal((await call('/ssh/ticket',{code:berenPin,target:'lobby'})).status,200);
  const disabled=await setup(t);
  assert.equal((await disabled.call('/login',{code:berenPin})).status,401);
  assert.throws(()=>createLobby({passcode,clientSecret,berenPin:'12345'}),/Invalid Beren PIN/);
});
