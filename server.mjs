import {createBuildService} from './build-service.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';
import {createTerminals,sshSettings} from './terminal.mjs';
import {createAnalytics,visitMetadata,newVisitorSession} from './analytics.mjs';

export const publicHost='bisqwitt.dev';
const hubOrigin='https://codex-hub.bisqwitt.dev';
const monitoringOrigin='https://monitoring.bisqwitt.dev';
const sessionAge=8*60*60;
const ticketAge=60000;
const sessionCookie='__Host-bisqwitt-session';
const fresh=()=>randomBytes(32).toString('hex');
const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const equal=(a,b)=>timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)));
const validPassword=value=>typeof value==='string'&&value.length>=20&&value.length<=256&&value===value.trim()&&!/[\x00-\x1f\x7f-\x9f]/.test(value);
const dreamlandEnabled=false;
const pages={'/':['lobby.html','text/html'],'/lobby.css':['lobby.css','text/css'],'/lobby.js':['lobby.js','text/javascript'],
  ...(dreamlandEnabled?{
  '/dreamland':['dreamland.html','text/html'],'/dreamland.css':['dreamland.css','text/css'],
  '/dreamland.js':['dreamland.js','text/javascript'],'/dreamland-world.png':['dreamland-world.png','image/png'],
  '/dreamland-night.png':['dreamland-night.png','image/png'],
  }:{}),
  '/builds.css':['builds.css','text/css'],'/mac-builds.js':['mac-builds.js','text/javascript'],'/mac-worker.mjs':['mac-worker.mjs','text/javascript'],
  '/terminal.js':['terminal.js','text/javascript'],
  '/sync.js':['sync.js','text/javascript'], '/sync.css':['sync.css','text/css'],
  '/analytics.css':['analytics.css','text/css'], '/analytics.js':['analytics.js','text/javascript'],
  '/vendor/xterm.js':['node_modules/@xterm/xterm/lib/xterm.js','text/javascript'],
  '/vendor/xterm.css':['node_modules/@xterm/xterm/css/xterm.css','text/css'],
  '/vendor/fit.js':['node_modules/@xterm/addon-fit/lib/addon-fit.js','text/javascript']};
function check(ok,message,status=400){if(!ok)throw Object.assign(Error(message),{status})}
function redirect(res,to){res.writeHead(303,{Location:to});res.end()}
async function read(req){
  check(req.headers['content-type']?.split(';')[0]==='application/json','JSON erwartet.',415);
  const parts=[];let size=0;
  for await(const chunk of req){size+=chunk.length;check(size<=4096,'Anfrage zu gross.',413);parts.push(chunk)}
  try{const body=JSON.parse(Buffer.concat(parts));if(body&&typeof body==='object'&&!Array.isArray(body))return body}catch{}
  check(false,'Ungültige Anfrage.');
}
function getCookie(req,name){
  const values=(req.headers.cookie||'').split(';').map(value=>value.trim()).filter(value=>value.startsWith(name+'='));
  const value=values.length===1?values[0].slice(name.length+1):'';
  return valid(value)?value:null;
}
export function createLobby({buildOptions={},berenPin,passcode,clientSecret,online=true,clock=Date.now,terminal=null,monitoringSecret=null,storageSecret=null,buglabSecret=null,additionalCodes=[],extraServices=[],analyticsDir='',syncFetch=fetch}){
  check(validPassword(passcode),'BISQWITT_ACCESS_CODE: 20 bis 256 Zeichen erforderlich.');
  check(valid(clientSecret),'BISQWITT_SSO_SECRET: 64 zufällige Hex-Zeichen erforderlich.');
  check(!equal(passcode,clientSecret),'SSO-Secret darf nicht dem Zugangscode entsprechen.');
  const builds=buildOptions===null?null:createBuildService(buildOptions);
  const services=new Map([['hub',{origin:hubOrigin,secret:clientSecret,pages:['/']}]]);
  const candidates=[{id:'monitoring',origin:monitoringOrigin,secret:monitoringSecret,pages:['/']},{id:'storage',origin:'https://storage.bisqwitt.dev',secret:storageSecret,pages:['/']},{id:'buglab',origin:'https://buglab.bisqwitt.dev',secret:buglabSecret,pages:['/']},...extraServices];
  const nameOk=value=>typeof value==='string'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(value);
  for(const service of candidates){
    if(!service.secret)continue;
    check(nameOk(service.id)&&!services.has(service.id)&&/^https:\/\/[a-z0-9-]+\.bisqwitt\.dev$/.test(service.origin)&&valid(service.secret)&&!equal(service.secret,passcode)&&![...services.values()].some(v=>equal(v.secret,service.secret)||v.origin===service.origin),'Invalid SSO service configuration.');
    check(Array.isArray(service.pages)&&service.pages.every(p=>typeof p==='string'&&/^\/[a-zA-Z0-9/_-]{0,100}$/.test(p)),'Invalid service pages.');
    services.set(service.id,service);
  }
  const codes=[{id:'bisqwitt',type:'bisqwitt',code:passcode,owner:true,services:[]}];
  if(berenPin!==undefined){
    check(typeof berenPin==='string'&&/^[0-9]{6}$/.test(berenPin),'Invalid Beren PIN.');
    codes.push({id:'beren',type:'Beren',code:berenPin,owner:true,services:[]});
  }
  for(const entry of additionalCodes){
    check(nameOk(entry.id)&&nameOk(entry.type)&&validPassword(entry.code)&&!codes.some(c=>c.id===entry.id||equal(c.code,entry.code))&&![...services.values()].some(v=>equal(v.secret,entry.code)),'Invalid additional access code.');
    check(Array.isArray(entry.services)&&entry.services.every(id=>services.has(id)),'Invalid access code services.');
    codes.push({...entry,owner:false});
  }
  const analytics=createAnalytics({dataDir:analyticsDir,clock});
  const canAccess=(parent,audience)=>{const session=central.get(parent);return !!session&&(session.owner||session.services.includes(audience))};
  const record=(parent,service,visit)=>{if(service==='lobby'?['/','/analytics','/ssh','/sync'].includes(visit?.route):services.get(service)?.pages.includes(visit?.route))analytics.record({session:central.get(parent),service,visit})};
  const central=new Map(),tickets=new Map(),grants=new Map(),limits=new Map(),sshTickets=new Map();
  const cookieName=online?sessionCookie:'bisqwitt-local';
  function cookie(res,value,age){
    res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(online?'; Secure':''));
  }
  function prune(){
    const now=clock();
    for(const [id,session] of central)if(session.expiry<=now){central.delete(id);terminal?.revoke(id)}
    for(const [id,ticket] of tickets)if(ticket.expiry<=now||!central.has(ticket.parent))tickets.delete(id);
    for(const [id,grant] of grants)if(!central.has(grant.parent))grants.delete(id);
    for(const [id,entry] of limits)if(entry.until<=now)limits.delete(id);
    for(const [id,ticket] of sshTickets)if(ticket.expiry<=now||!central.has(ticket.parent))sshTickets.delete(id);
  }
  function limit(key,count){
    let entry=limits.get(key);
    if(!entry||entry.until<=clock())limits.set(key,entry={count:0,until:clock()+60000});
    check(++entry.count<=count,'Zu viele Anfragen. Bitte kurz warten.',429);
  }
  function parentFor(req){
    const value=getCookie(req,cookieName),id=value&&digest(value);
    return central.has(id)?id:null;
  }
  function revoke(parent){if(parent){central.delete(parent);terminal?.revoke(parent)}prune()}
  const hostFor=()=>online?publicHost:'127.0.0.1:'+server.address().port;
  const originFor=()=> (online?'https://':'http://')+hostFor();
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' "+(online?'wss://'+publicHost:'ws://'+hostFor())+"; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const reply=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))};
    try{
      if(req.method==='GET'&&req.url==='/healthz')return reply({ok:true});
      const host=hostFor(),origin=originFor();
      check(req.headers.host===host,'Ungültiger Host.',403);
      if(online){check(req.headers['x-forwarded-proto']==='https','HTTPS erforderlich.',403);res.setHeader('Strict-Transport-Security','max-age=31536000')}
      const post=req.method==='POST';
      check(post||req.method==='GET','Methode nicht erlaubt.',405);
      const url=new URL(req.url,origin);
      check(url.origin===origin,'Ungültiger Pfad.',400);
      prune();
      if(!post&&url.pathname==='/builds'){
        const parent=parentFor(req);
        if(!parent)return redirect(res,'/?next=builds');
        check(central.get(parent).owner,'Nicht autorisiert.',403);
        record(parent,'lobby',visitMetadata(req,'/builds'));
        res.setHeader('Content-Type','text/html; charset=utf-8');
        return res.end(fs.readFileSync(new URL('mac-builds.html',import.meta.url)));
      }
      if(['/mac-builds/','/mac-worker/','/mac-install/','/mac-manifest/','/internal/builds/'].some(p=>url.pathname.startsWith(p))||url.pathname==='/gitea/webhook'){
        check(builds,'Für Builds muss ein dauerhaftes Volume unter /data eingerichtet sein.',503);
        return await builds.handle(req,res,reply,central.get(parentFor(req))?.owner,origin);
      }
      // Server-to-server only, with a separate client credential (never sent to browsers).
      if(post&&['/sso/exchange','/sso/session','/sso/revoke','/sso/login'].includes(url.pathname)){
        const auth=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
        const audience=auth?[...services].find(([,v])=>equal(v.secret,auth))?.[0]:null;
        check(audience,'Nicht autorisiert.',401);
        const body=await read(req);
        if(url.pathname==='/sso/login'){
          // Only Buglab may verify central access codes for direct service login.
          check(audience==='buglab','Nicht autorisiert.',403);
          limit('login',12);
          const access=typeof body.code==='string'&&body.code.length<=256&&codes.find(c=>equal(body.code.trim(),c.code));
          check(access&&(access.owner||access.services.includes(audience)),'Zugangscode ungültig oder Dienst nicht freigegeben.',401);
          const parent=digest(fresh()),expiresAt=clock()+sessionAge*1000;
          central.set(parent,{expiry:expiresAt,codeId:access.id,type:access.type,owner:access.owner,services:access.services,visitorSession:newVisitorSession()});
          const grant=fresh();grants.set(digest(grant),{parent,audience});
          return reply({grant,expiresAt});
        }
        if(url.pathname==='/sso/exchange'){
          limit('exchange',120);
          check(valid(body.code)&&valid(body.verifier),'Ungültiges Ticket.',403);
          const code=digest(body.code),ticket=tickets.get(code);
          check(ticket&&ticket.audience===audience&&ticket.challenge===digest(body.verifier),'Ungültiges oder abgelaufenes Ticket.',403);
          tickets.delete(code);
          const grant=fresh();
          grants.set(digest(grant),{parent:ticket.parent,audience});
          return reply({grant,expiresAt:central.get(ticket.parent).expiry});
        }
        check(valid(body.grant),'Ungültige Sitzung.',401);
        const grant=grants.get(digest(body.grant));
        const parent=grant?.audience===audience?grant.parent:null;
        if(url.pathname==='/sso/revoke'){revoke(parent);return reply({ok:true})}
        if(parent&&body.visit&&typeof body.visit==='object')record(parent,audience,body.visit);
        return reply({authenticated:!!parent,...(body.includeOwner===true?{owner:!!(parent&&central.get(parent)?.owner)}:{})});
      }
      if(post)check(req.headers.origin===origin,'Ungültige Herkunft.',403);
      if(!post&&url.pathname==='/sync'){
        const parent=parentFor(req);if(!parent)return redirect(res,'/');
        check(central.get(parent).owner,'Nicht autorisiert.',403);
        record(parent,'lobby',visitMetadata(req,'/sync'));
        res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(new URL('sync.html',import.meta.url)));
      }
      if(!post&&url.pathname==='/sync/data'){
        check(central.get(parentFor(req))?.owner,'Nicht autorisiert.',403);
        check(storageSecret,'Storage-Verbindung noch nicht eingerichtet.',503);
        limit('sync-overview',30);
        let response;
        try{response=await syncFetch('https://storage.bisqwitt.dev/internal/mise/overview',{headers:{Authorization:'Bearer '+storageSecret},redirect:'error',signal:AbortSignal.timeout(25000)});
          if(!response.ok)throw Error('Storage unavailable');
          return reply(await response.json());
        }catch{check(false,'Sync-API momentan nicht erreichbar.',503)}
      }
      if(!post&&url.pathname==='/analytics'){
        const parent=parentFor(req);if(!parent)return redirect(res,'/');
        check(central.get(parent).owner,'Nicht autorisiert.',403);
        record(parent,'lobby',visitMetadata(req,'/analytics'));
        res.setHeader('Content-Type','text/html; charset=utf-8');return res.end(fs.readFileSync(new URL('analytics.html',import.meta.url)));
      }
      if(!post&&url.pathname==='/analytics/data'){
        check(central.get(parentFor(req))?.owner,'Nicht autorisiert.',403);return reply(analytics.snapshot(Number(url.searchParams.get('days'))));
      }
      if(post&&url.pathname==='/analytics/visit'){
        const parent=parentFor(req);check(parent,'Nicht angemeldet.',401);const body=await read(req);
        if(body.route==='/ssh'&&central.get(parent).owner)record(parent,'lobby',visitMetadata(req,'/ssh'));return reply({ok:true});
      }
      if(!post&&Object.hasOwn(pages,url.pathname)){
        if(url.pathname==='/'&&!url.searchParams.has('state')&&parentFor(req))record(parentFor(req),'lobby',visitMetadata(req,'/'));
        if(url.pathname==='/dreamland'&&!parentFor(req))return redirect(res,'/');
        const [file,type]=pages[url.pathname];
        if(file.startsWith('node_modules/')&&!fs.existsSync(new URL(file,import.meta.url)))return reply({error:'Terminal nicht installiert.'},404);
        res.setHeader('Content-Type',type.startsWith('image/')?type:type+'; charset=utf-8');
        return res.end(fs.readFileSync(new URL(file,import.meta.url)));
      }
      if(!post&&url.pathname==='/monitoring')return redirect(res,monitoringOrigin+'/');
      if(!post&&url.pathname==='/session')return reply({authenticated:!!parentFor(req)});
      if(url.pathname==='/ssh/targets'&&!post){
        check(central.get(parentFor(req))?.owner,'Nicht angemeldet.',401);
        return reply({enabled:!!terminal,targets:terminal?.targets()||[]});
      }
      if(url.pathname==='/ssh/ticket'&&post){
        const parent=parentFor(req);check(central.get(parent)?.owner,'Nicht angemeldet.',401);
        check(terminal,'SSH ist noch nicht eingerichtet.',503);
        limit('ssh',8);
        const body=await read(req);
        check(typeof body.code==='string'&&codes.some(c=>c.owner&&c.id===central.get(parent).codeId&&equal(body.code.trim(),c.code)),'Zugangscode prüfen.',401);
        check(terminal.targets().some(target=>target.id===body.target&&target.available),'SSH-Ziel nicht verfügbar.',400);
        // One outstanding, short-lived, single-use ticket per parent session.
        for(const [id,ticket] of sshTickets)if(ticket.parent===parent)sshTickets.delete(id);
        const ticket=fresh();sshTickets.set(digest(ticket),{parent,target:body.target,expiry:clock()+30000});
        return reply({ticket});
      }
      if(post&&url.pathname==='/login'){
        if(parentFor(req))return reply({ok:true});
        limit('login',12);
        const body=await read(req);
        const access=typeof body.code==='string'&&codes.find(c=>equal(body.code.trim(),c.code));
        check(access,'Zugangscode prüfen.',401);
        const session=fresh();const parent=digest(session);central.set(parent,{expiry:clock()+sessionAge*1000,codeId:access.id,type:access.type,owner:access.owner,services:access.services,visitorSession:newVisitorSession()});
        record(parent,'lobby',visitMetadata(req,'/'));
        cookie(res,session,sessionAge);
        return reply({ok:true});
      }
      if(post&&url.pathname==='/logout'){
        await read(req);revoke(parentFor(req));cookie(res,'',0);
        return reply({ok:true});
      }
      if(!post&&url.pathname==='/sso/authorize'){
        const state=url.searchParams.get('state'),client=url.searchParams.get('client');
        const audience=client||'hub';
        check(services.has(audience)||['monitoring','storage','buglab'].includes(audience),'Unbekannter Dienst.',400);
        check(services.has(audience),'Dienst noch nicht eingerichtet.',503);
        check(valid(state),'Ungültige Anmeldung.',400);
        const parent=parentFor(req);
        if(!parent)return redirect(res,origin+'/?state='+state+(audience==='hub'?'':'&client='+encodeURIComponent(audience)));
        check(canAccess(parent,audience),'Dienst nicht freigegeben.',403);
        limit('sso:'+parent,60);
        const code=fresh();
        tickets.set(digest(code),{parent,audience,challenge:state,expiry:clock()+ticketAge});
        return redirect(res,services.get(audience).origin+'/sso/callback?code='+code+'&state='+state);
      }
      return reply({error:'Unbekannter Pfad.'},404);
    }catch(error){return reply({error:error.status?error.message:'Interner Fehler.'},error.status||500)}
  });
  server.on('upgrade',(req,socket,head)=>{
    const deny=()=>socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
    try{
      prune();
      if(!terminal||req.url!=='/ssh/socket'||req.headers.host!==hostFor()||req.headers.origin!==originFor()||
          (online&&req.headers['x-forwarded-proto']!=='https'))return deny();
      const parent=parentFor(req);
      const protocols=req.headers['sec-websocket-protocol']?.split(',').map(x=>x.trim())||[];
      if(!parent||protocols.length!==2||protocols[0]!=='bisqwitt-ssh-v1'||!/^t\.[a-f0-9]{64}$/.test(protocols[1]))return deny();
      const id=digest(protocols[1].slice(2)),ticket=sshTickets.get(id);
      if(!ticket||ticket.parent!==parent)return deny();
      sshTickets.delete(id);
      if(!terminal.accept(req,socket,head,{parent,target:ticket.target,validSession:()=>central.get(parent)?.expiry>clock()}))return deny();
    }catch{socket.destroy()}
  });
  server.on('close',()=>{builds?.close();terminal?.closeAll()});
  return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename){
  const online=!!process.env.RAILWAY_PROJECT_ID;
  let terminal=null;
  try{
    const settings=sshSettings(process.env);
    if(settings){
      const [{WebSocketServer},{default:{Client}}]=await Promise.all([import('ws'),import('ssh2')]);
      const Sandbox=settings.sandboxToken&&settings.sandboxId?(await import('railway')).Sandbox:null;
      terminal=createTerminals({settings,WebSocketServer,Client,Sandbox});
    }
  }catch{console.error('SSH-Konfiguration ungültig. Terminal deaktiviert; Lobby bleibt verfügbar.')}
  const buildOptions=online&&process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'?null:{
    directory:online?'/data/builds':path.join(import.meta.dirname,'.builds'),
    gitToken:process.env.BUILDS_GITEA_TOKEN,storageToken:process.env.MAC_DEPLOY_STORAGE_TOKEN,
    internalToken:process.env.BUILDS_API_TOKEN,migrationToken:process.env.BUILDS_MIGRATION_TOKEN
  };
  const server=createLobby({online,buildOptions,berenPin:process.env.BISQWITT_BEREN_PIN,monitoringSecret:process.env.BISQWITT_MONITOR_SECRET,storageSecret:process.env.BISQWITT_STORAGE_SSO_SECRET,buglabSecret:process.env.BISQWITT_BUGLAB_SSO_SECRET,additionalCodes:JSON.parse(process.env.BISQWITT_ACCESS_CODES_JSON||'[]'),extraServices:JSON.parse(process.env.BISQWITT_SSO_CLIENTS_JSON||'[]'),analyticsDir:process.env.ANALYTICS_DATA_DIR||'',passcode:process.env.BISQWITT_ACCESS_CODE,clientSecret:process.env.BISQWITT_SSO_SECRET,terminal});
  server.listen(Number(process.env.PORT||8080),online?'::':'127.0.0.1',()=>console.log('Bisqwitt Hub bereit'));
}
