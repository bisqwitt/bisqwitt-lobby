const $=id=>document.getElementById(id);
const el=(tag,className,text)=>{const n=document.createElement(tag);if(className)n.className=className;if(text!==undefined)n.textContent=text;return n};
const formatTime=at=>new Date(at).toLocaleString('de-CH',{dateStyle:'short',timeStyle:'short'});
const number=(n,digits=0)=>n==null?'—':n.toLocaleString('de-CH',{maximumFractionDigits:digits});
const state=(text,kind)=>el('span','state '+kind,text);
const stat=(name,value)=>{const box=el('div','stat');box.append(el('small','',name),el('strong','',value));return box};
const freshness=(s,at)=>s.latest&&at-s.latest.at<=180000;
function healthCard(service,at){
  const card=el('article','check-card'),top=el('div','check-top');
  const latest=service.latest,fresh=freshness(service,at);
  top.append(el('h3','',service.name),state(!fresh?'Keine aktuellen Daten':latest.ok?'Online':'Offline',!fresh?'':latest.ok?'good':'bad'));
  const stats=el('div','stats');stats.append(stat('Antwortzeit',fresh&&latest.ok?number(latest.ms)+' ms':'—'),stat('Gemessene Verfügbarkeit',service.uptime==null?'—':number(service.uptime,2)+' %'));
  const track=el('div','uptime-track'),halfHour=30*60*1000;track.setAttribute('role','img');track.setAttribute('aria-label','Verfügbarkeit in 30-Minuten-Abschnitten während der letzten 24 Stunden');
  for(let i=0;i<48;i++){
    const start=at-(48-i)*halfHour;const samples=service.samples.filter(s=>s.at>start&&s.at<=start+halfHour);const successes=samples.filter(s=>s.ok).length;
    const kind=!samples.length?'':successes===samples.length?'good':successes===0?'bad':'partial';
    const segment=el('i',kind);segment.title=formatTime(start)+': '+(samples.length?successes+'/'+samples.length+' erfolgreich':'Keine Messung');track.append(segment);
  }
  const labels=el('div','track-labels');labels.append(el('span','','Vor 24 h'),el('span','',service.samples.length+' Messungen'),el('span','','Jetzt'));
  card.append(top,el('p','check-url',new URL(service.url).hostname),stats,track,labels);return card;
}
function metric(title,series,format){
  const box=el('div','metric'),top=el('div'),points=series?.points||[];const last=points.at(-1)?.value;
  top.append(el('small','',title),el('strong','',last==null?'—':format(last)));box.append(top);
  if(!points.some(p=>p.value!=null)){box.append(el('span','metric-empty','Keine Messdaten'));return box}
  const chart=el('div','metric-bars');chart.setAttribute('role','img');chart.setAttribute('aria-label',title+' – letzte Messwerte');
  const max=Math.max(...points.map(p=>p.value??0),1e-10);
  for(const point of points){const bar=el('i',point.value==null?'gap':'');bar.style.height=point.value==null?'0':Math.max(2,Math.min(100,point.value/max*100))+'%';bar.title=formatTime(point.at)+': '+(point.value==null?'Keine Daten':format(point.value));chart.append(bar)}
  box.append(chart);return box;
}
function railwayCards(railway){
  const names=new Set([...railway.deployments.map(d=>d.service),...railway.cpu.map(d=>d.service),...railway.memory.map(d=>d.service)]);
  return [...names].sort().map(name=>{
    const card=el('article','resource'),top=el('div','resource-top'),deployment=railway.deployments.find(d=>d.service===name),status=deployment?.status;
    const kind=status==='SUCCESS'?'good':/FAILED|CRASHED|REMOVED/.test(status||'')?'bad':status?'partial':'';
    top.append(el('h3','',name),state(status||'Kein Deployment',kind));
    const metrics=el('div','metrics');metrics.append(metric('CPU',railway.cpu.find(d=>d.service===name),v=>number(v,3)+' Cores'),metric('RAM',railway.memory.find(d=>d.service===name),v=>number(v/1048576,1)+' MiB'));
    card.append(top,el('p','resource-deploy',deployment?.createdAt?'Letztes Deployment: '+formatTime(deployment.createdAt):'Deployment-Zeit unbekannt'),metrics);return card;
  });
}
function render(data){
  const now=Date.now(),at=data.at,stale=now-at>180000;
  const active=data.services.filter(s=>freshness(s,now)&&s.latest.ok);
  $('collector').textContent=stale?'Veraltet':'Online';
  $('online').textContent=active.length+' / '+data.services.length;
  $('latency').textContent=active.length?number(active.reduce((sum,s)=>sum+s.latest.ms,0)/active.length)+' ms':'—';
  $('feedback').textContent=stale?'Messdaten sind nicht aktuell.':data.persistence==='memory'?'Verlauf im Arbeitsspeicher: Bei einem Neustart beginnt die Historie neu.':data.persistence==='unavailable'?'Der Verlauf konnte nicht gespeichert werden.':'';
  $('checks').replaceChildren(...data.services.map(service=>healthCard(service,now)));
  const notes={'not-configured':'Railway Workspace-Token noch nicht eingerichtet. HTTP-Messungen funktionieren unabhängig davon.',pending:'Railway-Messwerte werden geladen …',partial:'Ein Teil der Railway-Daten ist derzeit nicht verfügbar.',unavailable:'Railway-API nicht erreichbar oder Token ungültig.',ok:''};
  $('railwayNotice').textContent=notes[data.railway.status]||'';
  const cards=railwayCards(data.railway);$('services').replaceChildren(...cards);
  if(!cards.length&&data.railway.status==='ok')$('railwayNotice').textContent='Noch keine Railway-Messwerte verfügbar.';
  $('updated').textContent='Collector: '+formatTime(at)+(data.railway.at?' · Railway: '+formatTime(data.railway.at):'');
}
let loading=false;
async function refresh(){
  if(loading)return;loading=true;$('refresh').disabled=true;
  try{
    const response=await fetch('/status',{cache:'no-store',signal:AbortSignal.timeout(10000)});
    if(response.status===401){location.replace('/');return}
    const data=await response.json();if(!response.ok)throw Error(data.error||'Collector nicht erreichbar.');render(data);
  }catch(error){$('collector').textContent='Nicht erreichbar';$('online').textContent='—';$('latency').textContent='—';$('feedback').textContent=error.message||'Collector nicht erreichbar.';$('checks').replaceChildren();$('services').replaceChildren();$('railwayNotice').textContent='';$('updated').textContent='Keine aktuellen Messdaten';}
  finally{loading=false;$('refresh').disabled=false}
}
$('refresh').addEventListener('click',refresh);void refresh();setInterval(()=>{if(!document.hidden)void refresh()},30000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh()});
