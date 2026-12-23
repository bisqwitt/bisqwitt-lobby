import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {randomBytes,createHash,timingSafeEqual} from 'node:crypto';

export const publicHost='bisqwitt.dev';
const hubOrigin='https://codex-hub.bisqwitt.dev';
const sessionAge=8*60*60;
const ticketAge=60000;
const sessionCookie='__Host-bisqwitt-session';
const fresh=()=>randomBytes(32).toString('hex');
const digest=value=>createHash('sha256').update(value).digest('hex');
const valid=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const equal=(a,b)=>timingSafeEqual(Buffer.from(digest(a)),Buffer.from(digest(b)));
const validPassword=value=>typeof value==='string'&&value.length>=20&&value.length<=256&&value===value.trim()&&!/[\x00-\x1f\x7f-\x9f]/.test(value);
const pages={'/':['lobby.html','text/html'],'/lobby.css':['lobby.css','text/css'],'/lobby.js':['lobby.js','text/javascript']};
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
export function createLobby({passcode,clientSecret,online=true,clock=Date.now}){
  check(validPassword(passcode),'BISQWITT_ACCESS_CODE: 20 bis 256 Zeichen erforderlich.');
  check(valid(clientSecret),'BISQWITT_SSO_SECRET: 64 zufällige Hex-Zeichen erforderlich.');
  check(!equal(passcode,clientSecret),'SSO-Secret darf nicht dem Zugangscode entsprechen.');
  const central=new Map(),tickets=new Map(),grants=new Map(),limits=new Map();
  const cookieName=online?sessionCookie:'bisqwitt-local';
  function cookie(res,value,age){
    res.setHeader('Set-Cookie',cookieName+'='+value+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+age+(online?'; Secure':''));
  }
  function prune(){
    const now=clock();
    for(const [id,expiry] of central)if(expiry<=now)central.delete(id);
    for(const [id,ticket] of tickets)if(ticket.expiry<=now||!central.has(ticket.parent))tickets.delete(id);
    for(const [id,parent] of grants)if(!central.has(parent))grants.delete(id);
    for(const [id,entry] of limits)if(entry.until<=now)limits.delete(id);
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
  function revoke(parent){if(parent)central.delete(parent);prune()}
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    const reply=(body,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(body))};
    try{
      if(req.method==='GET'&&req.url==='/healthz')return reply({ok:true});
      const host=online?publicHost:'127.0.0.1:'+server.address().port,origin=(online?'https://':'http://')+host;
      check(req.headers.host===host,'Ungültiger Host.',403);
      if(online){check(req.headers['x-forwarded-proto']==='https','HTTPS erforderlich.',403);res.setHeader('Strict-Transport-Security','max-age=31536000')}
      const post=req.method==='POST';
      check(post||req.method==='GET','Methode nicht erlaubt.',405);
      const url=new URL(req.url,origin);
      check(url.origin===origin,'Ungültiger Pfad.',400);
      prune();
      // Server-to-server only, with a separate client credential (never sent to browsers).
      if(post&&['/sso/exchange','/sso/session','/sso/revoke'].includes(url.pathname)){
        const auth=req.headers.authorization?.match(/^Bearer ([a-f0-9]{64})$/)?.[1];
        check(auth&&equal(auth,clientSecret),'Nicht autorisiert.',401);
        const body=await read(req);
        if(url.pathname==='/sso/exchange'){
          limit('exchange',120);
          check(valid(body.code)&&valid(body.verifier),'Ungültiges Ticket.',403);
          const code=digest(body.code),ticket=tickets.get(code);
          check(ticket&&ticket.challenge===digest(body.verifier),'Ungültiges oder abgelaufenes Ticket.',403);
          tickets.delete(code);
          const grant=fresh();
          grants.set(digest(grant),ticket.parent);
          return reply({grant,expiresAt:central.get(ticket.parent)});
        }
        check(valid(body.grant),'Ungültige Sitzung.',401);
        const parent=grants.get(digest(body.grant));
        if(url.pathname==='/sso/revoke'){revoke(parent);return reply({ok:true})}
        return reply({authenticated:!!parent});
      }
      if(post)check(req.headers.origin===origin,'Ungültige Herkunft.',403);
      if(!post&&Object.hasOwn(pages,url.pathname)){
        const [file,type]=pages[url.pathname];
        res.setHeader('Content-Type',type+'; charset=utf-8');
        return res.end(fs.readFileSync(new URL(file,import.meta.url)));
      }
      if(!post&&url.pathname==='/session')return reply({authenticated:!!parentFor(req)});
      if(post&&url.pathname==='/login'){
        if(parentFor(req))return reply({ok:true});
        limit('login',12);
        const body=await read(req);
        check(typeof body.code==='string'&&equal(body.code.trim(),passcode),'Zugangscode prüfen.',401);
        const session=fresh();central.set(digest(session),clock()+sessionAge*1000);
        cookie(res,session,sessionAge);
        return reply({ok:true});
      }
      if(post&&url.pathname==='/logout'){
        await read(req);revoke(parentFor(req));cookie(res,'',0);
        return reply({ok:true});
      }
      if(!post&&url.pathname==='/sso/authorize'){
        const state=url.searchParams.get('state');
        check(valid(state),'Ungültige Anmeldung.',400);
        const parent=parentFor(req);
        if(!parent)return redirect(res,origin+'/?state='+state);
        limit('sso:'+parent,60);
        const code=fresh();
        tickets.set(digest(code),{parent,challenge:state,expiry:clock()+ticketAge});
        return redirect(res,hubOrigin+'/sso/callback?code='+code+'&state='+state);
      }
      return reply({error:'Unbekannter Pfad.'},404);
    }catch(error){return reply({error:error.status?error.message:'Interner Fehler.'},error.status||500)}
  });
  return server;
}
if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename){
  const online=!!process.env.RAILWAY_PROJECT_ID;
  const server=createLobby({online,passcode:process.env.BISQWITT_ACCESS_CODE,clientSecret:process.env.BISQWITT_SSO_SECRET});
  server.listen(Number(process.env.PORT||8080),online?'::':'127.0.0.1',()=>console.log('Bisqwitt Hub bereit'));
}
