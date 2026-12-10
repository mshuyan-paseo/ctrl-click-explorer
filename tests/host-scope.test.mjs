import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_IDENTITY_RETRY_DELAYS_MS,DEFAULT_IDENTITY_TIMEOUT_MS,confirmLocalIdentity,installClickExplorer} from '../client/gesture.ts';
import contribute from '../index.server.ts';
import {localDaemonIdentity} from '../client/identity.ts';
const settled=()=>new Promise(r=>setImmediate(r));
function fixture(desktopId='desktop-local',options={}){
  const listeners=[];const opens=[];const errors=[];const warns=[];const sleeps=[];let statusCalls=0;
  const document={addEventListener(_n,h){listeners.push(h);},removeEventListener(_n,h){const i=listeners.indexOf(h);if(i>=0)listeners.splice(i,1);}};
  const surface={document,desktop:{platform:'win32',invoke:async command=>{assert.equal(command,'desktop_daemon_status');statusCalls++;return options.status?options.status():{serverId:desktopId};}},showError:e=>errors.push(e),confirm:async()=>true,
    ...(options.identityTimeoutMs===undefined?{}:{identityTimeoutMs:options.identityTimeoutMs}),
    // Tests never wait for real retry delays unless a test asks for them.
    identityRetryDelaysMs:options.identityRetryDelaysMs??[],sleep:async ms=>{sleeps.push(ms);},warn:m=>warns.push(m)};
  const install=(id,identity=async()=>({serverId:id}))=>installClickExplorer({getDaemonIdentity:identity,openPath:async path=>opens.push({id,path}),resolvePath:async path=>({exists:true,path,directory:'C:\\work',kind:'file'})},surface);
  const click=()=>{const e={isTrusted:true,button:0,ctrlKey:false,altKey:false,metaKey:false,shiftKey:false,target:{closest:()=>({getAttribute:()=> 'E:/workspace/demo-app/code/frontend/ai-framework/docs/demo-guide.html'})},preventDefault(){},stopImmediatePropagation(){this.stopped=true;}};for(const h of [...listeners]){h(e);if(e.stopped)break;}};
  return {listeners,opens,errors,warns,sleeps,surface,install,click,get statusCalls(){return statusCalls;}};
}
test('remote installation loaded first cannot handle desktop-local links',async()=>{const f=fixture();const remote=f.install('remote-host');const local=f.install('desktop-local');await settled();f.click();await settled();assert.deepEqual(f.opens.map(x=>x.id),['desktop-local']);assert.equal(f.listeners.length,1);remote();local();});
test('a missing native identity bridge never falls back to a remote launcher',async()=>{const f=fixture();delete f.surface.desktop.invoke;const dispose=f.install('remote-host');await settled();f.click();await settled();assert.equal(f.listeners.length,0);assert.equal(f.opens.length,0);dispose();});
test('cleanup while identity loads cannot install a handler later',async()=>{const f=fixture();let resolve;const dispose=f.install('desktop-local',()=>new Promise(r=>{resolve=r;}));dispose();resolve({serverId:'desktop-local'});await settled();assert.equal(f.listeners.length,0);});
test('empty identities are not a match',async()=>{const f=fixture('');const dispose=f.install('');await settled();assert.equal(f.listeners.length,0);dispose();});
test('only the desktop-local installation follows mappings and shows the settings screen',async()=>{
  const f=fixture();const calls=[];
  const install=id=>installClickExplorer({getDaemonIdentity:async()=>({serverId:id}),openPath:async()=>{},resolvePath:async path=>({exists:true,path,directory:'C:\\work',kind:'file'}),
   watchMappings:()=>{calls.push(`watch:${id}`);return()=>calls.push(`unwatch:${id}`);},
   registerLocalUi:()=>{calls.push(`ui:${id}`);return()=>calls.push(`unui:${id}`);}},f.surface);
  const remote=install('remote-host');const local=install('desktop-local');await settled();
  assert.deepEqual(calls,['watch:desktop-local','ui:desktop-local']);
  remote();local();
  assert.deepEqual(calls.slice(2),['unwatch:desktop-local','unui:desktop-local']);
});

test('an identity lookup that fails never installs a handler and never throws',async()=>{
  const f=fixture();const unhandled=[];const onUnhandled=e=>unhandled.push(e);process.on('unhandledRejection',onUnhandled);
  const dispose=f.install('desktop-local',async()=>{throw new Error('host_offline');});
  await settled();await settled();
  try{f.click();await settled();assert.equal(f.listeners.length,0);assert.equal(f.opens.length,0);assert.deepEqual(unhandled,[]);}
  finally{process.off('unhandledRejection',onUnhandled);dispose();}
});

test('the daemon identity comes from client.paseo.hosts.list().self and no server RPC',async()=>{
  const calls=[];
  const identity=await localDaemonIdentity({paseo:{hosts:{async list(){calls.push('list');return {self:{serverId:'desktop-local',label:'Local'},hosts:[]};}}}});
  assert.deepEqual(calls,['list']);assert.deepEqual(identity,{serverId:'desktop-local'});
  await assert.rejects(localDaemonIdentity({paseo:{hosts:{async list(){throw new Error('unsupported_capability');}}}}),/unsupported_capability/);
  // The plugin no longer reads the server-id file through an RPC of its own.
  const handlers=[];
  const server=contribute({handle(contract){handlers.push(contract.name);},registerSettings(){return {read:async()=>({status:'ready',values:{mappings:[]}}),subscribe(){return ()=>{};}};}});
  server();
  assert.deepEqual(handlers.sort(),['local-path.open','local-path.resolve','path-mappings.watch']);
});

// ---------------------------------------------------------------------------
// Identity confirmation: bounded timeout and bounded retries
// ---------------------------------------------------------------------------

test('identity confirmation defaults to a 10s timeout and the same delays as the sidebar resolver',()=>{
  assert.equal(DEFAULT_IDENTITY_TIMEOUT_MS,10_000);
  assert.deepEqual(DEFAULT_IDENTITY_RETRY_DELAYS_MS,[1000,2000,5000]);
});

test('a daemon that is still starting is retried until both ids are known and matching',async()=>{
  let statusCalls=0;
  const f=fixture('desktop-local',{status:()=>({serverId:++statusCalls<3?'':'desktop-local'}),identityRetryDelaysMs:[0,0,0]});
  const dispose=f.install('desktop-local');
  await settled();
  assert.equal(f.listeners.length,1,'mounted once the ids match');
  assert.equal(f.statusCalls,3,'two blank answers, then the matching one');
  assert.deepEqual(f.sleeps,[0,0]);
  assert.deepEqual(f.warns,[]);
  f.click();await settled();
  assert.deepEqual(f.opens.map(x=>x.id),['desktop-local']);
  dispose();
});

test('a lookup that never answers times out, retries a bounded number of times and then gives up with a warning',async()=>{
  const f=fixture('desktop-local',{status:()=>new Promise(()=>{}),identityTimeoutMs:20,identityRetryDelaysMs:[0,0]});
  const dispose=f.install('desktop-local',()=>new Promise(()=>{}));
  await new Promise(r=>setTimeout(r,150));
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,3,'one first attempt plus one per retry delay');
  assert.deepEqual(f.sleeps,[0,0]);
  assert.equal(f.warns.length,1);
  assert.match(f.warns[0],/未能确认本机宿主身份/);
  f.click();await settled();
  assert.equal(f.opens.length,0,'links stay with Paseo instead of being launched remotely');
  dispose();
});

test('a blank identity is retried and finally gives up instead of staying pending forever',async()=>{
  const f=fixture('');
  f.surface.identityRetryDelaysMs=[0];
  const dispose=f.install('');await settled();await settled();await settled();
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,2);
  assert.equal(f.warns.length,1);
  dispose();
});

test('a confirmed mismatch is final, never retried and never warned',async()=>{
  const f=fixture('desktop-local');
  f.surface.identityRetryDelaysMs=[0,0];
  const dispose=f.install('remote-host');await settled();await settled();
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,1,'a remote installation is known not to match; no retry');
  assert.deepEqual(f.sleeps,[]);
  assert.deepEqual(f.warns,[],'a remote host is the normal multi-host case, not a failure');
  dispose();
});

test('confirmLocalIdentity reports match, mismatch and query failure as distinct outcomes',async()=>{
  const base={timeoutMs:50,retryDelaysMs:[],sleep:async()=>{},isCancelled:()=>false};
  const match=await confirmLocalIdentity({...base,invoke:async()=>({serverId:'desktop-local'}),getDaemonIdentity:async()=>({serverId:'desktop-local'})});
  assert.equal(match,'match');
  const mismatch=await confirmLocalIdentity({...base,invoke:async()=>({serverId:'desktop-local'}),getDaemonIdentity:async()=>({serverId:'remote-host'})});
  assert.equal(mismatch,'mismatch');
  const failed=await confirmLocalIdentity({...base,invoke:async()=>{throw new Error('host_offline');},getDaemonIdentity:async()=>({serverId:'desktop-local'})});
  assert.equal(failed,'query-failed');
  // A blank id is "not ready yet", not a mismatch: bounded retries then failure.
  let calls=0;
  const blank=await confirmLocalIdentity({...base,retryDelaysMs:[0],invoke:async()=>({serverId:++calls<2?'':'desktop-local'}),getDaemonIdentity:async()=>({serverId:'desktop-local'})});
  assert.equal(blank,'match','the retry eventually sees both ids');
});

test('cleanup during the retries stops the loop and nothing is mounted or warned later',async()=>{
  const f=fixture('desktop-local',{status:()=>({serverId:''}),identityRetryDelaysMs:[0,0,0]});
  // Unload before the first lookup settles.
  const dispose=f.install('desktop-local');dispose();
  await settled();await settled();await settled();
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,1,'the cancelled loop stops at the next check');
  assert.deepEqual(f.warns,[],'a disposed plugin stays silent');
});
