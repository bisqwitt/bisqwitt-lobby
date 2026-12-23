let vendor;
function loadTerminal(){
  if(!vendor)vendor=new Promise((resolve,reject)=>{
    const css=document.createElement('link');css.rel='stylesheet';css.href='/vendor/xterm.css';
    const script=src=>new Promise((ok,fail)=>{const tag=document.createElement('script');tag.src=src;tag.onload=ok;tag.onerror=fail;document.head.append(tag)});
    css.onload=()=>script('/vendor/xterm.js').then(()=>script('/vendor/fit.js')).then(resolve,reject);
    css.onerror=reject;document.head.append(css);
  }).catch(error=>{vendor=null;throw error});
  return vendor;
}

export function createSshView(api,$){
  let socket=null,term=null,fit=null,observer=null,enabled=false,opening=false,revision=0;
  const target=$('sshTarget'),code=$('sshCode'),connect=$('sshConnect'),disconnectButton=$('sshDisconnect'),interrupt=$('sshInterrupt');
  const showError=message=>{$('sshError').textContent=message;$('sshError').hidden=!message};
  const status=(message,connected=false)=>{$('sshStatus').textContent=message;$('sshStatus').dataset.connected=String(connected)};
  function buttons(){connect.disabled=!enabled||opening||!!socket||!target.value;target.disabled=opening||!!socket;code.disabled=opening||!!socket;disconnectButton.disabled=!opening&&!socket;interrupt.disabled=socket?.readyState!==WebSocket.OPEN||$('sshStatus').dataset.connected!=='true'}
  function dispose(){observer?.disconnect();observer=null;term?.dispose();term=null;fit=null;$('terminalMount')?.remove();$('terminalPlaceholder').hidden=false}
  function disconnect({keepOutput=false}={}){
    revision++;opening=false;const previous=socket;socket=null;
    if(previous&&previous.readyState<2)previous.close();
    if(!keepOutput)dispose();
    code.value='';status('Getrennt');buttons();
  }
  async function open(){
    disconnect();enabled=false;buttons();showError('');
    const current=revision;
    const settings=await api('/ssh/targets');if(current!==revision)return;
    target.replaceChildren();
    for(const item of settings.targets){const option=new Option(item.label+(item.available?'':' (nicht eingerichtet)'),item.id);option.disabled=!item.available;target.add(option)}
    if(!settings.enabled){target.add(new Option('Noch nicht eingerichtet',''));showError('SSH ist in Railway noch nicht eingerichtet.');return}
    enabled=true;buttons();
  }
  function resize(){if(!term||!fit)return;try{fit.fit();if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify({type:'resize',cols:term.cols,rows:term.rows}))}catch{}}
  $('sshForm').addEventListener('submit',async event=>{
    event.preventDefault();if(!enabled||opening||socket)return;
    showError('');dispose();opening=true;status('Verbindung …');buttons();
    const current=++revision;
    try{
      await loadTerminal();if(current!==revision)return;
      const {ticket}=await api('/ssh/ticket',{target:target.value,code:code.value});code.value='';
      if(current!==revision)return;
      const mount=document.createElement('div');mount.id='terminalMount';mount.className='terminal-mount';$('terminalPlaceholder').hidden=true;$('terminalViewport').append(mount);
      term=new window.Terminal({cursorBlink:true,scrollback:3000,fontFamily:'Consolas, SFMono-Regular, monospace',fontSize:14,theme:{background:'#0a0e0b',foreground:'#e2ecdc',cursor:'#ccf2a4'}});
      fit=new window.FitAddon.FitAddon();term.loadAddon(fit);term.open(mount);fit.fit();
      $('consoleTitle').textContent=target.selectedOptions[0].textContent;
      const url=new URL('/ssh/socket',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
      const ws=new WebSocket(url,['bisqwitt-ssh-v1','t.'+ticket]);ws.binaryType='arraybuffer';socket=ws;opening=false;buttons();
      const send=data=>{if(ws===socket&&ws.readyState===WebSocket.OPEN&&$('sshStatus').dataset.connected==='true'){if(ws.bufferedAmount>1024*1024){showError('Eingabepuffer voll.');disconnect({keepOutput:true});return}ws.send(new TextEncoder().encode(data))}};
      term.onData(send);term.onBinary(data=>{if(ws===socket&&ws.readyState===WebSocket.OPEN)ws.send(Uint8Array.from(data,c=>c.charCodeAt(0)))});
      observer=new ResizeObserver(resize);observer.observe(mount);
      ws.onopen=()=>{if(ws===socket)resize()};
      ws.onmessage=event=>{
        if(ws!==socket)return;
        if(typeof event.data!=='string'){term.write(new Uint8Array(event.data));return}
        let message;try{message=JSON.parse(event.data)}catch{return}
        if(message.type==='ready'){status('Verbunden',true);buttons();term.focus()}
        if(message.type==='notice')showError(message.message);
        if(message.type==='closed'){showError(message.message);disconnect({keepOutput:true})}
      };
      ws.onerror=()=>{if(ws===socket){showError('SSH/WebSocket-Verbindung fehlgeschlagen.');disconnect({keepOutput:true})}};
      ws.onclose=()=>{if(ws===socket)disconnect({keepOutput:true})};
    }catch(error){if(current===revision){showError(error.message||'Verbindung fehlgeschlagen.');disconnect()}}
  });
  target.addEventListener('change',buttons);disconnectButton.addEventListener('click',()=>disconnect({keepOutput:true}));
  interrupt.addEventListener('click',()=>{if(socket?.readyState===WebSocket.OPEN)socket.send(Uint8Array.of(3));term?.focus()});
  window.addEventListener('pagehide',()=>disconnect());
  return {open,disconnect};
}
