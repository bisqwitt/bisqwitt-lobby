const $=id=>document.getElementById(id);
const date=value=>value?new Intl.DateTimeFormat('de-CH',{dateStyle:'short',timeStyle:'short'}).format(new Date(value)):'–';
const size=value=>value==null?'–':value<1024?`${value} B`:value<1048576?`${(value/1024).toFixed(1)} KiB`:`${(value/1048576).toFixed(1)} MiB`;
const device=(id,platform)=>id?`${platform} · ${id.slice(0,8)}`:'Nicht identifiziert';
const result=status=>({200:'Erfolgreich',304:'Unverändert',409:'Versionskonflikt',429:'Anfragelimit',400:'Ungültige Anfrage',413:'Zu gross'}[status]||`HTTP ${status}`);
function rows(id,items,columns){const target=$(id);target.replaceChildren();if(!items.length){const tr=target.insertRow();const td=tr.insertCell();td.colSpan=columns;td.textContent='Noch keine Einträge.';return}for(const values of items){const tr=target.insertRow();for(const value of values){const td=tr.insertCell();if(typeof value==='object'){td.textContent=value.label;td.dataset.result=value.ok?'ok':'error'}else td.textContent=value}}}
const statusCell=status=>({label:result(status),ok:status<400});
let busy=false;
async function refresh(){if(busy)return;busy=true;$('refresh').disabled=true;$('message').hidden=false;$('message').textContent='Wird geladen …';
try{const response=await fetch('/sync/data',{cache:'no-store'});const data=await response.json();if(!response.ok)throw Error(data.error||'Anfrage fehlgeschlagen');
$('api-status').textContent=data.enabled?'Aktiv':'Deaktiviert';$('api-status').dataset.enabled=String(data.enabled);$('device-count').textContent=data.devices.length;$('last-upload').textContent=date(data.snapshot?.modified);$('snapshot-size').textContent=size(data.snapshot?.bytes);$('last-activity').textContent=date(data.events[0]?.at);
rows('devices',data.devices.map(d=>[device(d.id,d.platform),date(d.firstSeen),date(d.lastSeen),String(d.requests),statusCell(d.lastStatus)]),5);
rows('events',data.events.map(e=>[date(e.at),device(e.deviceId,e.platform),e.method==='upload'?'Upload':'Download / Prüfung',statusCell(e.status)]),4);
$('content').hidden=false;$('message').hidden=true;
}catch(error){$('content').hidden=true;$('message').textContent=error.message}finally{busy=false;$('refresh').disabled=false}}
$('refresh').addEventListener('click',refresh);void refresh();setInterval(()=>{if(!document.hidden)void refresh()},30000);
