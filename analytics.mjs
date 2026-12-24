import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
const DAY=86400000, MAX=50000, KEEP=90*DAY;
export function visitMetadata(req,route){
  return {route,agent:String(req.headers['user-agent']||'').slice(0,512),country:req.headers['cf-ipcountry'],region:req.headers['cf-region'],city:req.headers['cf-ipcity']};
}
function locationPart(value){return typeof value==='string'&&/^[\p{L}\p{N} .,'’()\-]{1,80}$/u.test(value)?value:null}
const countryCode=value=>typeof value==='string'&&/^[A-Z]{2}$/.test(value)&&value!=='XX'&&value!=='T1'?value:null;
export function deviceInfo(agent){
  const ua=typeof agent==='string'?agent.slice(0,512):'';
  const device=/ipad|tablet|android(?!.*mobile)/i.test(ua)?'Tablet':/mobile|iphone|ipod|android/i.test(ua)?'Mobil':ua?'Desktop':'Unbekannt';
  const os=/iphone|ipad|ipod/i.test(ua)?'iOS':/android/i.test(ua)?'Android':/windows/i.test(ua)?'Windows':/macintosh|mac os/i.test(ua)?'macOS':/linux/i.test(ua)?'Linux':'Unbekannt';
  const browser=/edg(?:e|a|ios)?\//i.test(ua)?'Edge':/opr\/|opera/i.test(ua)?'Opera':/firefox|fxios/i.test(ua)?'Firefox':/chrome|crios/i.test(ua)?'Chrome':/safari/i.test(ua)?'Safari':'Unbekannt';
  return {device,os,browser};
}
export function createAnalytics({dataDir='',clock=Date.now}={}){
  const file=dataDir?path.join(dataDir,'visits.json'):null;
  let events=[],persistence=file?'persistent':'memory',lastPrune=0;
  function prune(){const now=clock();events=events.filter(e=>e.at>=now-KEEP&&e.at<=now).slice(-MAX);lastPrune=now;}
  if(file){try{fs.mkdirSync(dataDir,{recursive:true});const data=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(data))throw Error('Invalid analytics file');events=data.filter(e=>e&&Number.isFinite(e.at)&&typeof e.codeId==='string');}catch(e){if(e.code!=='ENOENT')persistence='unavailable'}prune()}
  function persist(){if(!file)return;try{fs.writeFileSync(file+'.tmp',JSON.stringify(events),{mode:0o600});fs.renameSync(file+'.tmp',file);persistence='persistent'}catch{persistence='unavailable'}}
  function record({session,service,visit}){
    if(!session||!visit||typeof visit.route!=='string')return;
    const country=countryCode(visit.country);
    const event={at:clock(),codeId:session.codeId,type:session.type,sessionId:session.visitorSession,service,page:visit.route,...deviceInfo(visit.agent),country,region:country?locationPart(visit.region):null,city:country?locationPart(visit.city):null};
    events.push(event);if(events.length>MAX||clock()-lastPrune>DAY)prune();persist();
  }
  function snapshot(days=30){days=[7,30,90].includes(days)?days:30;const now=clock();const visits=events.filter(e=>e.at>=now-days*DAY&&e.at<=now);const count=(get)=>Object.entries(visits.reduce((acc,e)=>{const key=get(e);acc[key]=(acc[key]||0)+1;return acc},Object.create(null))).map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name));
    return {days,persistence,retentionDays:90,views:visits.length,visitors:new Set(visits.map(e=>e.codeId)).size,sessions:new Set(visits.map(e=>e.sessionId)).size,services:count(e=>e.service),types:count(e=>e.type),devices:count(e=>e.device),daily:count(e=>new Date(e.at).toISOString().slice(0,10)).sort((a,b)=>a.name.localeCompare(b.name)),visits:visits.slice(-5000).reverse().map(({sessionId,...e})=>e)};
  }
  return {record,snapshot};
}
export function newVisitorSession(){return randomUUID()}
