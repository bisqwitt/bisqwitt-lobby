import {createHash} from 'node:crypto';

const uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const gateway='ssh.railway.com';
const labels={lobby:'Bisqwitt Hub',codex:'Codex Hub',sandbox:'Codex-Sandbox',buglab:'Buglab',storage:'Storage',git:'Bisqwitt Git'};
const idleMs=10*60*1000;
const lifetimeMs=30*60*1000;
const maxPending=1024*1024;

// All destinations are server-defined. No browser-provided host, SSH user or key.
export function sshSettings(env){
  if(env.BISQWITT_SSH_ENABLED!=='1')return null;
  const encoded=env.BISQWITT_SSH_PRIVATE_KEY_BASE64||'';
  const privateKey=Buffer.from(encoded,'base64').toString('utf8');
  const hostKeys=(env.BISQWITT_SSH_HOST_KEYS||'').split(/[\s,]+/).filter(Boolean);
  if(!/^-----BEGIN OPENSSH PRIVATE KEY-----\r?\n/.test(privateKey)||!hostKeys.length||hostKeys.some(key=>!/^SHA256:[A-Za-z0-9+/]{43}$/.test(key)))
    throw Error('SSH: separater OpenSSH-Schluessel und erlaubte SHA256-Host-Fingerprints erforderlich.');
  const targets={lobby:'bisqwitt.dev',codex:'codex-hub.bisqwitt.dev',buglab:'buglab.bisqwitt.dev',storage:'storage.bisqwitt.dev',git:'git.bisqwitt.dev'};
  const environment=env.RAILWAY_ENVIRONMENT_ID;
  const sandbox=env.BISQWITT_SSH_SANDBOX_ID;
  if(uuid.test(environment||'')&&uuid.test(sandbox||''))targets.sandbox=`sbx:${environment}:${sandbox}`;
  return {privateKey,hostKeys:new Set(hostKeys),targets,sandboxId:targets.sandbox?sandbox:null,environmentId:environment,
    sandboxToken:env.BISQWITT_SSH_SANDBOX_PROJECT_TOKEN||null};
}

export const fingerprint=key=>'SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'');

// WebSocket and SSH constructors are injected so the transport can be tested offline.
export function createTerminals({settings,WebSocketServer,Client,Sandbox,clock=Date.now}){
  const wss=new WebSocketServer({noServer:true,maxPayload:16384,perMessageDeflate:false,
    handleProtocols:protocols=>protocols.has('bisqwitt-ssh-v1')?'bisqwitt-ssh-v1':false});
  const sessions=new Map();
  const targets=()=>Object.entries(labels).map(([id,label])=>({id,label,available:Object.hasOwn(settings.targets,id)}));
  function accept(req,socket,head,{parent,target,validSession}){
    if(!Object.hasOwn(settings.targets,target)||sessions.has(parent)||sessions.size>=2)return false;
    wss.handleUpgrade(req,socket,head,ws=>{
      const client=new Client();
      let channel,closed=false,hostMismatch='',cols=80,rows=24,last=clock(),alive=true,heartbeatTimer=null,sandboxHandle=null,heartbeatBusy=false;
      const heartbeatAbort=new AbortController();
      const started=last;
      const send=(message,binary=false)=>{
        if(closed||ws.readyState!==1)return false;
        if(ws.bufferedAmount>maxPending){close('Ausgabepuffer voll.');return false}
        ws.send(message,{binary},error=>{if(error)close()});return true;
      };
      const info=(type,message)=>send(JSON.stringify({type,message}));
      async function heartbeat(){
        if(closed||heartbeatBusy||!validSession())return;
        heartbeatBusy=true;
        try{
          sandboxHandle??=await Sandbox.connect(settings.sandboxId,{token:settings.sandboxToken,authType:'project-token',environmentId:settings.environmentId,
            endpoint:'https://backboard.railway.com/graphql/v2',fetch:(input,init={})=>fetch(input,{...init,redirect:'error',signal:AbortSignal.any([heartbeatAbort.signal,AbortSignal.timeout(10000),...(init.signal?[init.signal]:[])])})});
          if(closed)return;
          await sandboxHandle.heartbeat();
        }catch{if(!closed)info('notice','Sandbox-Keepalive fehlgeschlagen; Railway kann die Sandbox schlafen legen.')}
        finally{heartbeatBusy=false}
      }
      function close(reason){
        if(closed)return;
        closed=true;clearInterval(timer);clearInterval(heartbeatTimer);heartbeatAbort.abort();sessions.delete(parent);
        try{channel?.close()}catch{};
        try{client.end();client.destroy?.()}catch{};
        try{if(ws.readyState===1){if(reason)ws.send(JSON.stringify({type:'closed',message:reason}));ws.close(1000)}else ws.terminate()}catch{};
      }
      sessions.set(parent,close);
      const timer=setInterval(()=>{
        if(!validSession()||clock()-started>=lifetimeMs||clock()-last>=idleMs||!alive)return close('Sitzung beendet oder abgelaufen.');
        alive=false;try{ws.ping()}catch{close()}
      },10000);
      timer.unref?.();
      ws.on('pong',()=>alive=true);
      ws.on('close',()=>close());ws.on('error',()=>close());
      ws.on('message',(data,isBinary)=>{
        if(closed)return;
        if(!validSession())return close('Anmeldung abgelaufen.');
        if(isBinary){
          if(!channel)return;
          last=clock();
          if(channel.writableLength>maxPending)return close('Eingabepuffer voll.');
          try{channel.write(data)}catch{close()};return;
        }
        let input;try{input=JSON.parse(data.toString())}catch{return close('Ungültige Terminalnachricht.')}
        if(input?.type!=='resize'||!Number.isInteger(input.cols)||!Number.isInteger(input.rows)||input.cols<2||input.cols>500||input.rows<2||input.rows>200)return close('Ungültige Terminalgrösse.');
        cols=input.cols;rows=input.rows;
        try{channel?.setWindow(rows,cols,0,0)}catch{close()}
      });
      client.on('error',()=>close(hostMismatch?'SSH-Hostschlüssel nicht erlaubt: '+hostMismatch:'SSH-Verbindung fehlgeschlagen. Schlüssel und Railway-Ziel prüfen.'));
      client.on('close',()=>close('SSH-Sitzung beendet.'));
      client.on('ready',()=>{
        if(closed)return;
        client.shell({term:'xterm-256color',cols,rows},(error,stream)=>{
          if(closed){stream?.close();return}
          if(error)return close('Railway konnte keine interaktive Shell öffnen.');
          channel=stream;
          channel.on('data',chunk=>send(chunk,true));
          channel.stderr?.on('data',chunk=>send(chunk,true));
          channel.on('close',()=>close('Shell beendet.'));channel.on('error',()=>close('Shell-Verbindung unterbrochen.'));
          try{channel.setWindow(rows,cols,0,0)}catch{return close('Terminalgrösse konnte nicht gesetzt werden.')}
          info('ready','Verbunden');
          if(target==='sandbox'&&Sandbox&&settings.sandboxToken){heartbeatTimer=setInterval(heartbeat,60000);heartbeatTimer.unref?.();void heartbeat()}
          else if(target==='sandbox')info('notice','Kein Sandbox-Keepalive eingerichtet; Railway kann die Sitzung früher beenden.');
        });
      });
      try{client.connect({host:gateway,port:22,username:settings.targets[target],privateKey:settings.privateKey,
        hostVerifier:key=>{const hash=fingerprint(key);if(settings.hostKeys.has(hash))return true;hostMismatch=hash;return false},
        readyTimeout:20000,keepaliveInterval:15000,keepaliveCountMax:3,agentForward:false});}
      catch{close('SSH-Verbindung konnte nicht gestartet werden.')}
    });
    return true;
  }
  return {targets,accept,revoke:parent=>sessions.get(parent)?.('Anmeldung widerrufen.'),closeAll:()=>{for(const close of sessions.values())close('Server beendet.');wss.close()}};
}
