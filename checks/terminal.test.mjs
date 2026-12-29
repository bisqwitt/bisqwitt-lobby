import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {createTerminals,fingerprint,sshSettings} from '../terminal.mjs';

const key=Buffer.from('example host key');
const settings=sshSettings({BISQWITT_SSH_ENABLED:'1',BISQWITT_SSH_PRIVATE_KEY_BASE64:Buffer.from('-----BEGIN OPENSSH PRIVATE KEY-----\nexample\n').toString('base64'),BISQWITT_SSH_HOST_KEYS:fingerprint(key),RAILWAY_ENVIRONMENT_ID:'5b71314b-af7e-4867-a328-23e2bd58851c',BISQWITT_SSH_SANDBOX_ID:'f81e521f-11b8-4b87-a9f1-5c89a7d57dca'});
test('SSH config is explicit and targets cannot be chosen by browser host or user',()=>{
  assert.equal(sshSettings({}),null);
  assert.throws(()=>sshSettings({BISQWITT_SSH_ENABLED:'1'}));
  assert.equal(settings.targets.lobby,'bisqwitt.dev');
  assert.equal(settings.targets.codex,'codex-hub.bisqwitt.dev');
  assert.equal(settings.targets.buglab,'buglab.bisqwitt.dev');
  assert.equal(settings.targets.storage,'storage.bisqwitt.dev');
  assert.equal(settings.targets.git,'git.bisqwitt.dev');
  assert.equal(Object.hasOwn(settings.targets,'monitoring'),false);
  assert.match(settings.targets.sandbox,/^sbx:[a-f0-9-]+:[a-f0-9-]+$/);
  assert.equal(Object.hasOwn(settings.targets,'constructor'),false);
});
test('interactive SSH PTY verifies host, relays bytes and size, and closes on revoke',()=>{
  class Socket extends EventEmitter{
    readyState=1;bufferedAmount=0;sent=[];
    send(data,options,callback){this.sent.push({data,options});callback?.()}
    close(){this.readyState=3;this.emit('close')}
    ping(){}
  }
  const ws=new Socket();
  class WSS{handleUpgrade(req,socket,head,cb){cb(ws)}close(){}}
  let client;
  class Client extends EventEmitter{
    constructor(){super();client=this}
    connect(options){this.options=options}
    shell(options,cb){this.shellOptions=options;cb(null,this.channel=new Channel())}
    end(){this.ended=true}
    destroy(){this.destroyed=true}
  }
  class Channel extends EventEmitter{
    stderr=new EventEmitter();writableLength=0;entered=[];
    write(data){this.entered.push(data)}
    setWindow(...size){this.size=size}
    close(){this.closed=true}
  }
  const terminal=createTerminals({settings,WebSocketServer:WSS,Client});
  assert.equal(terminal.accept(null,null,null,{parent:'p',target:'constructor',validSession:()=>true}),false);
  assert.equal(terminal.accept(null,null,null,{parent:'p',target:'git',validSession:()=>true}),true);
  assert.equal(terminal.accept(null,null,null,{parent:'p',target:'lobby',validSession:()=>true}),false);
  assert.equal(client.options.host,'ssh.railway.com');assert.equal(client.options.username,'git.bisqwitt.dev');
  assert.equal(client.options.hostVerifier(key),true);assert.equal(client.options.hostVerifier(Buffer.from('other')),false);
  client.emit('ready');assert.equal(client.shellOptions.term,'xterm-256color');
  ws.emit('message',Buffer.from(JSON.stringify({type:'resize',cols:100,rows:40})),false);assert.deepEqual(client.channel.size,[40,100,0,0]);
  ws.emit('message',Buffer.from('ls\r'),true);assert.deepEqual(client.channel.entered,[Buffer.from('ls\r')]);
  client.channel.emit('data',Buffer.from('hello'));assert.equal(ws.sent.at(-1).options.binary,true);assert.deepEqual(ws.sent.at(-1).data,Buffer.from('hello'));
  terminal.revoke('p');assert.equal(client.ended,true);assert.equal(client.channel.closed,true);assert.equal(ws.readyState,3);
  terminal.closeAll();
});
test('sandbox heartbeat uses only the configured sandbox and project token, stops on disconnect',async()=>{
  const ws=new EventEmitter();Object.assign(ws,{readyState:1,bufferedAmount:0,send(){},close(){this.readyState=3;this.emit('close')},ping(){}});
  class WSS{handleUpgrade(req,socket,head,cb){cb(ws)}close(){}}
  let client,connectArgs,beats=0;
  class Client extends EventEmitter{
    constructor(){super();client=this}
    connect(){}
    shell(options,cb){const channel=new EventEmitter();Object.assign(channel,{setWindow(){},close(){}});cb(null,channel)}
    end(){}
  }
  const Sandbox={async connect(...args){connectArgs=args;return {async heartbeat(){beats++}}}};
  const terminal=createTerminals({settings:{...settings,sandboxToken:'test-project-token'},WebSocketServer:WSS,Client,Sandbox});
  terminal.accept(null,null,null,{parent:'sandbox-session',target:'sandbox',validSession:()=>true});
  client.emit('ready');await new Promise(resolve=>setImmediate(resolve));
  assert.equal(connectArgs[0],settings.sandboxId);assert.equal(connectArgs[1].environmentId,settings.environmentId);
  assert.equal(connectArgs[1].authType,'project-token');assert.equal(beats,1);
  terminal.revoke('sandbox-session');assert.equal(ws.readyState,3);terminal.closeAll();
});
