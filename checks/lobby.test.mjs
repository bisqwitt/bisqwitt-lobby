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

export async function setup(t,terminal=null){
  let time=Date.now();
  const server=createLobby({passcode,clientSecret,clock:()=>time,terminal});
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

test('Dreamland is linked from the lobby, requires a session and serves both original scenes',async t=>{
  const {call}=await setup(t);
  assert.match((await call('/')).text,/href="\/dreamland"/);
  const locked=await call('/dreamland');
  assert.equal(locked.status,303);assert.equal(locked.location,'/');
  await call('/login',{code:passcode});
  const dream=await call('/dreamland');
  assert.equal(dream.status,200);assert.match(dream.text,/id="dreamWorld"/);
  assert.match(dream.text,/id="motionToggle"/);
  for(const route of ['/dreamland.js','/dreamland.css']){
    assert.equal((await call(route)).status,200);
  }
  for(const route of ['/dreamland-world.png','/dreamland-night.png']){
    const image=await call(route);
    assert.equal(image.status,200);assert.equal(image.contentType,'image/png');
    assert.ok(image.text.length>10000);
  }
  await call('/logout',{});
  assert.equal((await call('/dreamland')).status,303);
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
  assert.equal((await call('/sso/session',{grant})).status,401);
  const expired=await ticket();advance(61000);
  assert.equal((await call('/sso/exchange',{code:expired,verifier},service)).status,403);
  await call('/sso/revoke',{grant},service);
  assert.deepEqual((await call('/sso/session',{grant},service)).data,{authenticated:false});
  assert.deepEqual((await call('/session')).data,{authenticated:false});
  await call('/login',{code:passcode});
  const second=(await call('/sso/exchange',{code:await ticket(),verifier},service)).data.grant;
  await call('/logout',{});
  assert.deepEqual((await call('/sso/session',{grant:second},service)).data,{authenticated:false});
});
