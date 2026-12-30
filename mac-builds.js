const $=id=>document.getElementById(id);
async function api(route,body){
  const response=await fetch('/mac-builds/'+route,{method:body===undefined?'GET':'POST',credentials:'same-origin',
    headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(response.status===401){location.replace('/');throw Error('Anmeldung erforderlich.')}
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Anfrage fehlgeschlagen.');
  return data;
}
let latest,setupBusy=false,buildBusy=false,linkBusy=false,jobSignature='',linkSignature='';
const labels={queued:'Wartet',running:'Läuft',done:'Erfolgreich',error:'Fehlgeschlagen',cancelled:'Abgebrochen'};
const optionsCache=new Map();
function options(id,items){
  const signature=JSON.stringify(items),select=$(id);
  if(optionsCache.get(id)===signature)return;
  optionsCache.set(id,signature);
  const previous=select.value;select.replaceChildren(...items.map(([value,label])=>new Option(label,value)));
  if(items.some(([value])=>value===previous))select.value=previous;
}
function projectName(id){return latest?.projects.find(p=>p.id===id)?.name||id}
function paragraph(text,className=''){const p=document.createElement('p');p.textContent=text;if(className)p.className=className;return p}
function renderJobs(){
  if(!latest)return;
  const project=$('buildProjectFilter').value,status=$('buildStatusFilter').value;
  const jobs=latest.jobs.filter(j=>(!project||j.project===project)&&(!status||j.status===status));
  const signature=JSON.stringify([jobs,latest.projects,latest.distributionEnabled]);
  if(jobSignature===signature)return;jobSignature=signature;
  $('jobs').replaceChildren(...jobs.map(j=>{
    const row=document.createElement('div');row.className='build-row';
    const main=document.createElement('div');main.className='build-row-main';
    const heading=document.createElement('div');heading.className='build-row-title';
    const title=document.createElement('strong');title.textContent=j.kind==='setup'?'Einrichtung: '+j.git_repo:projectName(j.project);
    const status=document.createElement('span');status.className='job-state '+j.status;status.textContent=labels[j.status]||j.status;heading.append(title,status);main.append(heading);
    const time=new Date(j.created).toLocaleString('de-CH');main.append(paragraph(time));
    if(j.detail)main.append(paragraph(j.detail));
    if(j.git_sha)main.append(paragraph('Git '+j.git_branch+' · '+j.git_sha.slice(0,9)));
    if(j.artifact)main.append(paragraph(j.artifact.title+' · Build '+j.artifact.version));
    row.append(main);
    if(j.artifact){
      const install=document.createElement('button');install.className='primary';install.textContent='Auf iPhone installieren';
      install.disabled=!latest.distributionEnabled;
      install.onclick=async()=>{install.disabled=true;try{const {url}=await api('install',{id:j.id});location.assign(url)}catch(e){fail(e);install.disabled=false}};
      row.append(install);
    }
    return row;
  }));
  if(!jobs.length)$('jobs').append(paragraph('Keine passenden Builds vorhanden.','subtle'));
}
function renderLinks(){
  if(!latest)return;
  const links=latest.links||[],signature=JSON.stringify([links,latest.projects]);
  if(signature===linkSignature)return;linkSignature=signature;
  $('gitLinks').replaceChildren(...links.map(link=>{
    const row=document.createElement('div');row.className='mac-link-row';
    const info=document.createElement('div'),name=document.createElement('strong'),meta=document.createElement('small');
    name.textContent=projectName(link.project);meta.textContent=link.repo+' / '+link.branch;
    const button=document.createElement('button');button.textContent='Deaktivieren';button.className='danger';
    button.onclick=async()=>{if(!confirm('Automatische Push-Builds für dieses Projekt deaktivieren?'))return;try{await api('unlink',{macProject:link.project});await refresh()}catch(e){fail(e)}};
    info.append(name,meta);row.append(info,button);return row;
  }));
  if(!links.length)$('gitLinks').append(paragraph('Noch keine automatischen Push-Builds.','subtle'));
}
function renderLinkChoices(){
  if(!latest)return;
  const repo=(latest.gitProjects||[]).find(p=>p.project_id===$('gitProject').value);
  const candidates=latest.projects.filter(p=>p.git&&p.ipa&&repo&&p.git.repo.toLowerCase()===repo.full_name.toLowerCase()&&p.git.branch===repo.branch);
  options('gitMacProject',candidates.map(p=>[p.id,p.name]));
  $('linkButton').disabled=linkBusy||!latest.gitEnabled||!$('gitProject').value||!$('gitMacProject').value;
}
function render(data){
  const first=!latest;latest=data;
  $('workerStatus').textContent=data.online?'Mac online':data.paired?'Mac offline':'Mac nicht verbunden';
  $('workerStatus').className='status-pill'+(data.online?' mac-online':'');
  $('distributionStatus').textContent=data.distributionEnabled?'IPA-Verteilung aktiv':'IPA-Verteilung fehlt';
  $('distributionStatus').className='status-pill'+(data.distributionEnabled?' mac-online':'');
  if(first&&!data.paired)$('workerSettings').open=true;
  options('project',data.projects.map(p=>[p.id,p.name]));
  $('build').disabled=buildBusy||!data.online||!data.projects.length||data.jobs.some(j=>['queued','running'].includes(j.status));
  const index=new Map(data.projects.map(p=>[p.id,p.name]));
  for(const j of data.jobs)if(!index.has(j.project))index.set(j.project,j.git_repo||j.project);
  options('buildProjectFilter',[['','Alle Projekte'],...index]);
  const setupProjects=(data.gitProjects||[]).filter(p=>!data.projects.some(m=>m.git?.repo.toLowerCase()===p.full_name.toLowerCase()&&m.git.branch===p.branch)&&!(data.links||[]).some(m=>m.repo.toLowerCase()===p.full_name.toLowerCase()&&m.branch===p.branch)&&!data.jobs.some(j=>j.kind==='setup'&&['queued','running'].includes(j.status)&&j.git_repo?.toLowerCase()===p.full_name.toLowerCase()&&j.git_branch===p.branch));
  options('setupProject',setupProjects.map(p=>[p.project_id,p.full_name+' / '+p.branch]));
  $('setupStatus').textContent=data.gitError?data.gitError:!data.managedSetup?'Mac-Worker einmal aktualisieren, um Projekte automatisch einzurichten.':!data.gitEnabled||!data.distributionEnabled?'Git- und IPA-Verteilung müssen eingerichtet sein.':!setupProjects.length?'Keine neuen Repositories. Erstelle ein iOS-Repository in Git.':!data.online?'Auftrag wartet, bis der Mac wieder online ist.':'Wähle ein Repository aus.';
  $('setupButton').disabled=setupBusy||!data.managedSetup||!data.gitEnabled||!data.distributionEnabled||!setupProjects.length;
  $('gitStatus').textContent=data.gitEnabled?'Pushes auf verbundene Branches starten automatisch Builds.':'Git oder Webhook nicht konfiguriert.';
  options('gitProject',(data.gitProjects||[]).map(p=>[p.project_id,p.full_name+' / '+p.branch]));
  renderLinkChoices();renderLinks();renderJobs();
}
let refreshVersion=0;
async function refresh(){const version=++refreshVersion,data=await api('state');if(version===refreshVersion)render(data)}
function fail(e){$('error').textContent=e.message}
$('buildProjectFilter').onchange=$('buildStatusFilter').onchange=renderJobs;
$('gitProject').onchange=renderLinkChoices;
$('hooks').onclick=async()=>{
  $('hooks').disabled=true;
  try{const {count}=await api('hooks',{});$('hooksStatus').textContent='Webhooks aktualisiert für '+count+' Repositories.'}
  catch(e){fail(e)}finally{$('hooks').disabled=false}
};
$('pair').onclick=async()=>{
  if(latest?.paired&&!confirm('Vorhandenen Worker-Token ersetzen?'))return;
  try{const {token}=await api('pair',{});$('token').textContent=token;$('token').hidden=false;await refresh()}catch(e){fail(e)}
};
$('start').onsubmit=async event=>{
  event.preventDefault();if(buildBusy)return;buildBusy=true;$('build').disabled=true;$('error').textContent='';
  try{await api('start',{project:$('project').value});await refresh()}catch(e){fail(e)}finally{buildBusy=false;if(latest)render(latest)}
};
$('linkForm').onsubmit=async event=>{
  event.preventDefault();if(linkBusy)return;linkBusy=true;$('linkButton').disabled=true;
  try{await api('link',{project:$('gitProject').value,macProject:$('gitMacProject').value});await refresh();$('linkSettings').open=false}catch(e){fail(e)}finally{linkBusy=false;renderLinkChoices()}
};
$('setupForm').onsubmit=async event=>{
  event.preventDefault();if(setupBusy)return;setupBusy=true;$('setupButton').disabled=true;$('error').textContent='';
  try{await api('setup',{project:$('setupProject').value,scheme:$('setupScheme').value.trim(),container:$('setupPath').value.trim(),confirm:$('setupConfirm').checked});$('setupForm').reset();await refresh()}catch(e){fail(e)}finally{setupBusy=false;if(latest)render(latest)}
};
refresh().catch(fail);setInterval(()=>refresh().catch(fail),5000);
