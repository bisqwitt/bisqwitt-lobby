import {createHmac,timingSafeEqual} from 'node:crypto';
import {repositoryName,repositoryBranch} from './github-shared.mjs';
const base='https://git.bisqwitt.dev/api/v1';
export const hookUrl='https://bisqwitt.dev/gitea/webhook';
const fail=(message,status=502)=>{throw Object.assign(Error(message),{status})};
export function createGiteaClient({token,fetchApi=fetch}){
  if(typeof token!=='string'||!token.trim()||/[\r\n]/.test(token))throw Error('Git Token fehlt.');
  async function call(route,body,method=body===undefined?'GET':'POST'){
    const response=await fetchApi(base+route,{method,redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'token '+token,Accept:'application/json',...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});
    if(!response.ok)fail('Git Anfrage fehlgeschlagen (HTTP '+response.status+').',response.status===409?409:502);
    return response.json();
  }
  function info(r){return {fullName:repositoryName(r.full_name),branch:repositoryBranch(r.default_branch),private:r.private===true,canPush:r.permissions?.push??null,archived:r.archived===true}}
  const route=repo=>'/repos/'+repositoryName(repo);
  return {
    async repositories(){
      const list=[];
      for(let page=1;page<=10;page++){
        const rows=await call('/user/repos?limit=50&page='+page);
        if(!Array.isArray(rows))fail('Git Repository-Liste ungueltig.');
        for(const row of rows){try{list.push(info(row))}catch{}}
        if(rows.length<50)break;
      }
      return list;
    },
    async repository(repo){return info(await call(route(repo)))},
    async create(name){
      if(typeof name!=='string'||!(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/).test(name)||name.toLowerCase().endsWith('.git'))fail('Ungueltiger Repository-Name.',400);
      return info(await call('/user/repos',{name,private:true,auto_init:true,default_branch:'main'}));
    },
    async createFiles(repo,branch,files){
      // Only create new files; never overwrite existing repository content.
      const items=Object.entries(files);
      if(!items.length||items.length>20||items.some(([p,c])=>typeof c!=='string'||!p.split('/').every(segment=>segment&&segment!=='.'&&segment!=='..')||!(/^[A-Za-z0-9_.\/-]+$/.test(p))||Buffer.byteLength(c)>200000))fail('Ungueltige Projektvorlage.',400);
      return call(route(repo)+'/contents',{branch:repositoryBranch(branch),message:'Initialize SwiftUI iOS app',files:items.map(([path,content])=>({operation:'create',path,content:Buffer.from(content,'utf8').toString('base64')}))});
    },
    async author(){
      const u=await call('/user');
      if(!Number.isSafeInteger(u.id)||typeof u.login!=='string'||!(/^[A-Za-z0-9-]{1,100}$/).test(u.login))fail('Git Benutzer ungueltig.');
      return {name:u.login,email:u.id+'+'+u.login+'@users.noreply.git.bisqwitt.dev'};
    },
    async ensureHook(repo,secret){
      const hooks=await call(route(repo)+'/hooks');
      if(!Array.isArray(hooks))fail('Git Webhook-Liste ungueltig.');
      const existing=hooks.find(h=>h.config?.url===hookUrl||h.config?.url==='https://codex-hub.bisqwitt.dev/gitea/webhook');const settings={active:true,events:['push'],config:{url:hookUrl,content_type:'json',secret}};
      if(existing&&Number.isSafeInteger(existing.id))await call(route(repo)+'/hooks/'+existing.id,settings,'PATCH');
      else await call(route(repo)+'/hooks',{type:'gitea',...settings});
    }
  };
}
export function pushEvent(raw,signature,event,secret){
  if(typeof secret!=='string'||!secret||typeof signature!=='string'||!(/^[a-f0-9]{64}$/i).test(signature))fail('Webhook nicht autorisiert.',401);
  const expected=createHmac('sha256',secret).update(raw).digest();
  if(!timingSafeEqual(Buffer.from(signature,'hex'),expected))fail('Webhook nicht autorisiert.',401);
  if(event!=='push')return null;
  let body;try{body=JSON.parse(raw)}catch{fail('Ungueltiger Webhook.',400)}
  if(typeof body.ref!=='string'||!body.ref.startsWith('refs/heads/')||typeof body.after!=='string'||!(/^[a-f0-9]{40,64}$/.test(body.after))||/^0+$/.test(body.after))return null;
  try{return {repo:repositoryName(body.repository?.full_name),branch:repositoryBranch(body.ref.slice(11)),sha:body.after}}catch{fail('Ungueltige Push-Daten.',400)}
}
