import {createHmac,timingSafeEqual} from 'node:crypto';
import {requireValue as check} from './validation.mjs';
const idPattern=/^[a-f0-9]{64}$/;
const base='https://bisqwitt.dev';
const storage='https://storage.bisqwitt.dev/internal/mac-build/';
export const escapeXml=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function validateArtifact(a){
  check(a&&typeof a==='object'&&Number.isSafeInteger(a.size)&&a.size>0&&a.size<=4*1024**3,'Ungueltige IPA-Groesse.');
  check(typeof a.bundleId==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,249}$/.test(a.bundleId),'Ungueltige Bundle-ID.');
  check(typeof a.version==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,79}$/.test(a.version),'Ungueltige Build-Version.');
  check(typeof a.title==='string'&&a.title.length>0&&a.title.length<=100&&!/[\x00-\x1f\x7f]/.test(a.title),'Ungueltiger App-Name.');
  return {size:a.size,bundleId:a.bundleId,version:a.version,title:a.title};
}
export function createMacDeploy({secret,fetchApi=fetch,clock=Date.now}){
  if(!secret)return null;
  check(idPattern.test(secret),'MAC_DEPLOY_STORAGE_TOKEN must be 64 hex characters.');
  const sign=payload=>createHmac('sha256',secret).update('mac-install-v1:'+payload).digest('hex');
  async function call(operation,id,size){
    check(idPattern.test(id),'Ungueltige Build-ID.');
    const response=await fetchApi(storage+operation,{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
      headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({id,size})});
    check(response.ok,'IPA-Speicher nicht erreichbar (HTTP '+response.status+').',502);
    return response.json();
  }
  function issue(id){
    check(idPattern.test(id),'Ungueltige Build-ID.');
    const payload=id+'.'+(clock()+10*60*1000);
    return {url:base+'/mac-install/'+payload+'.'+sign(payload)};
  }
  function verify(token){
    const match=/^([a-f0-9]{64})\.(\d{1,16})\.([a-f0-9]{64})$/.exec(token);
    check(match&&Number(match[2])>clock()&&Number(match[2])<=clock()+600000,'Installationslink ungueltig oder abgelaufen.',403);
    check(timingSafeEqual(Buffer.from(match[3]),Buffer.from(sign(match[1]+'.'+match[2]))),'Installationslink ungueltig.',403);
    return match[1];
  }
  function page(token,a){
    const url='itms-services://?action=download-manifest&url='+encodeURIComponent(base+'/mac-manifest/'+token);
    return '<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+escapeXml(a.title)+'</title><link rel="stylesheet" href="/builds.css"></head><body><article class="mac-page"><h1>'+escapeXml(a.title)+'</h1><p>Build '+escapeXml(a.version)+'</p><p>Nur registrierte iPhones koennen diese App installieren.</p><p><a class="primary install-link" href="'+escapeXml(url)+'">App installieren</a></p><p>Dieser Link ist 10 Minuten gueltig.</p></article></body></html>';
  }
  async function manifest(id,a){
    const {url}=await call('download',id,a.size);
    const address=new URL(url);check(address.protocol==='https:'&&!address.username&&!address.password,'Ungueltige IPA-URL.',502);
    return '<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd"><plist version="1.0"><dict><key>items</key><array><dict><key>assets</key><array><dict><key>kind</key><string>software-package</string><key>url</key><string>'+escapeXml(url)+'</string></dict></array><key>metadata</key><dict><key>bundle-identifier</key><string>'+escapeXml(a.bundleId)+'</string><key>bundle-version</key><string>'+escapeXml(a.version)+'</string><key>kind</key><string>software</string><key>title</key><string>'+escapeXml(a.title)+'</string></dict></dict></array></dict></plist>';
  }
  return {issue,verify,page,manifest,prepare:(id,size)=>call('prepare',id,size),confirm:(id,size)=>call('verify',id,size)};
}
