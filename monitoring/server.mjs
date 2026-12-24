import http from 'node:http';
import {createMonitorAuth,monitoringHost,monitoringOrigin} from './auth.mjs';
import {performance} from 'node:perf_hooks';
import fs from 'node:fs';
import path from 'node:path';

export const targets=[
  {id:'lobby',name:'Lobby',service:'bisqwitt-hub',url:'https://bisqwitt.dev/healthz'},
  {id:'codex-hub',name:'Codex Hub',service:'codex-hub',url:'https://codex-hub.bisqwitt.dev/healthz'}
];
const healthyHistoryMs=24*60*60*1000;
const keepRecent=(samples,time)=>samples.filter(s=>s.at>=time-healthyHistoryMs&&s.at<=time).slice(-1440);
const apiUrl='https://backboard.railway.com/graphql/v2';
const railql=`query MonitorMetrics($environmentId: String!, $query: String!, $startDate: DateTime!) {
  railqlQuery(environmentId:$environmentId,query:$query,startDate:$startDate) {
    ... on RailqlSeriesResult { unit timestamps series {labels { key value display } values} }
  }
}`;
const deploymentQuery=`query MonitorEnvironment($id:String!) {
  environment(id:$id){serviceInstances{edges{node{serviceName latestDeployment{id status createdAt}}}}}
}`;

export async function probe(target,fetcher=fetch,clock=Date.now){
  const at=clock(),start=performance.now();
  try{
    const response=await fetcher(target.url,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{Accept:'application/json'}});
    const data=response.ok?await response.json():null;
    if(!response.ok)await response.body?.cancel();
    return {at,ok:response.ok&&data?.ok===true,status:response.status,ms:Math.round(performance.now()-start)};
  }catch{return {at,ok:false,status:null,ms:Math.round(performance.now()-start)}}
}

function sampleSeries(result){
  if(!Array.isArray(result?.series)||!Array.isArray(result.timestamps))throw Error('Missing metrics');
  return result.series.flatMap(series=>{
    const label=series.labels?.find(l=>l.key==='service');
    if(!label||typeof label.value!=='string'||!Array.isArray(series.values))return [];
    return [{service:label.display||label.value,unit:result.unit,points:result.timestamps.map((t,i)=>({at:Number(t)*1000,value:typeof series.values[i]==='number'&&Number.isFinite(series.values[i])?series.values[i]:null})).slice(-120).filter(p=>Number.isFinite(p.at))}];
  });
}
export async function readRailway({token,environmentId,fetcher=fetch,clock=Date.now}){
  if(!token||!environmentId)return {status:'not-configured',deployments:[],cpu:[],memory:[],at:null};
  const at=clock();
  const query=async(query,variables)=>{
    const response=await fetcher(apiUrl,{method:'POST',redirect:'error',signal:AbortSignal.timeout(12000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({query,variables})});
    if(!response.ok){await response.body?.cancel();throw Error('Railway API error')}
    const body=await response.json();
    if(body.errors?.length||!body.data)throw Error('Railway query error');
    return body.data;
  };
  const readMetric=async expression=>sampleSeries((await query(railql,{environmentId,query:expression,startDate:new Date(at-60*60*1000).toISOString()})).railqlQuery);
  const reads=await Promise.allSettled([
    query(deploymentQuery,{id:environmentId}).then(data=>data.environment.serviceInstances.edges.map(({node})=>({service:node.serviceName,status:node.latestDeployment?.status??null,createdAt:node.latestDeployment?.createdAt??null}))),
    readMetric('metric railway.cpu.time | sum by service | rate'),
    readMetric('metric railway.memory.usage | sum by service')
  ]);
  return {status:reads.every(r=>r.status==='fulfilled')?'ok':reads.some(r=>r.status==='fulfilled')?'partial':'unavailable',at,deployments:reads[0].value||[],cpu:reads[1].value||[],memory:reads[2].value||[]};
}

export function createMonitor({secret,token='',environmentId='',dataDir='',fetcher=fetch,fetchAuth=fetch,clock=Date.now}={}){
  const auth=createMonitorAuth({secret,fetchAuth,clock});
  const file=dataDir&&path.join(dataDir,'health-history.json');
  const history=Object.fromEntries(targets.map(t=>[t.id,[]]));
  let persistence=file?'ok':'memory',railway={status:token&&environmentId?'pending':'not-configured',at:null,deployments:[],cpu:[],memory:[]};
  if(file){try{fs.mkdirSync(dataDir,{recursive:true});const saved=JSON.parse(fs.readFileSync(file,'utf8'));for(const t of targets){if(Array.isArray(saved[t.id]))history[t.id]=keepRecent(saved[t.id].filter(s=>typeof s?.at==='number'&&typeof s.ok==='boolean'&&Number.isFinite(s.ms)),clock())}}catch(error){if(error.code!=='ENOENT')persistence='unavailable'}}
  let checking=false,reading=false;
  async function check(){
    if(checking)return;checking=true;
    try{
      const samples=await Promise.all(targets.map(t=>probe(t,fetcher,clock)));
      targets.forEach((t,i)=>{history[t.id]=keepRecent([...history[t.id],samples[i]],clock())});
      if(file){try{fs.writeFileSync(file+'.tmp',JSON.stringify(history),{mode:0o600});fs.renameSync(file+'.tmp',file);persistence='ok'}catch{persistence='unavailable'}}
    }finally{checking=false}
  }
  async function refreshRailway(){if(reading)return;reading=true;try{railway=await readRailway({token,environmentId,fetcher,clock})}finally{reading=false}}
  function snapshot(){
    return {at:clock(),intervalSeconds:60,persistence,railway,services:targets.map(t=>{
      const samples=keepRecent(history[t.id],clock());
      return {...t,samples,latest:samples.at(-1)||null,uptime:samples.length?samples.filter(s=>s.ok).length/samples.length*100:null};
    })};
  }
  const assets={'/':['monitoring.html','text/html'],'/monitoring.css':['monitoring.css','text/css'],'/monitoring.js':['monitoring.js','text/javascript']};
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'");
    const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data))};
    try{
      if(req.method==='GET'&&req.url==='/healthz')return send(200,{ok:true});
      if(req.headers.host!==monitoringHost||req.headers['x-forwarded-proto']!=='https')return send(403,{error:'Ungültiger Host.'});
      res.setHeader('Strict-Transport-Security','max-age=31536000');
      if(req.method!=='GET')return send(405,{error:'Methode nicht erlaubt.'});
      const url=new URL(req.url,monitoringOrigin);
      if(url.origin!==monitoringOrigin)return send(400,{error:'Ungültiger Pfad.'});
      if(url.pathname==='/sso/callback')return await auth.callback(req,res,url);
      if(url.pathname==='/status'){
        if(!(await auth.authenticated(req)))return send(401,{error:'Nicht angemeldet.'});
        return send(200,snapshot());
      }
      if(Object.hasOwn(assets,url.pathname)){
        if(url.pathname==='/'&&!(await auth.authenticated(req)))return auth.start(res);
        const [file,type]=assets[url.pathname];
        res.setHeader('Content-Type',type+'; charset=utf-8');
        return res.end(fs.readFileSync(new URL(file,import.meta.url)));
      }
      return send(404,{error:'Unbekannter Pfad.'});
    }catch(error){return send(error.status||500,{error:error.status?error.message:'Interner Fehler.'})}
  });
  let timers=[];
  function start(){if(timers.length)return;void check();void refreshRailway();timers=[setInterval(check,60000),setInterval(refreshRailway,300000)];}
  server.on('close',()=>timers.forEach(clearInterval));
  return {server,start,check,refreshRailway,snapshot};
}

if(process.argv[1]&&path.resolve(process.argv[1])===import.meta.filename){
  const monitor=createMonitor({secret:process.env.BISQWITT_MONITOR_SECRET,token:process.env.MONITOR_RAILWAY_WORKSPACE_TOKEN,environmentId:process.env.RAILWAY_ENVIRONMENT_ID,dataDir:process.env.MONITOR_DATA_DIR});
  monitor.server.listen(Number(process.env.PORT||8080),'::',()=>{monitor.start();console.log('Monitoring collector ready')});
}
