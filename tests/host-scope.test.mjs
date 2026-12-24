import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DEFAULT_IDENTITY_RETRY_DELAYS_MS,DEFAULT_IDENTITY_ROUND_DELAYS_MS,DEFAULT_IDENTITY_TIMEOUT_MS,IDENTITY_ROUND_DELAY_CAP_MS,PERSISTENT_REPORT_ROUNDS,confirmLocalIdentity,installClickExplorer} from '../client/gesture.ts';
import contribute from '../index.server.ts';
import {localDaemonIdentity} from '../client/identity.ts';
import {desktopDiagnosticRpc} from '../shared/diagnostic.ts';
const settled=()=>new Promise(r=>setImmediate(r));
// ---------------------------------------------------------------------------
// CCE-R47-01 (dispatch 139): deterministic clock for the re-confirmation loop.
// gesture.ts schedules rounds and bounds each attempt with the REAL setTimeout
// (there is no injection point for those two), so these tests advance Node's
// mock clock instead of sleeping real time: `tick` fires exactly the timers that
// are due, `flush` drains the promise/immediate chain between ticks. Negative
// ("must never happen") assertions first advance to a provably late virtual
// point — they never judge at an arbitrary real-time moment, and machine load
// can no longer stretch or starve the loop. The G3-CCE-05 defaultSleep test
// below deliberately keeps REAL timers and is unchanged.
// ---------------------------------------------------------------------------
const flush=async(n=4)=>{for(let i=0;i<n;i++)await settled();};
async function advanceUntil(t,predicate,{maxTicks=400,stepMs=20,label='condition'}={}){
  await flush();
  for(let i=0;i<maxTicks;i++){
    if(predicate())return;
    t.mock.timers.tick(stepMs);
    await flush();
  }
  assert.ok(predicate(),`advanceUntil: ${label} not reached within ${maxTicks*stepMs}ms virtual time`);
}
async function advanceVirtual(t,ticks,stepMs=20){
  for(let i=0;i<ticks;i++){t.mock.timers.tick(stepMs);await flush();}
}
function fixture(desktopId='desktop-local',options={}){
  const listeners=[];const opens=[];const errors=[];const warns=[];const debugs=[];const sleeps=[];const diagnostics=[];const registrations=[];let statusCalls=0;
  const document={addEventListener(_n,h){listeners.push(h);},removeEventListener(_n,h){const i=listeners.indexOf(h);if(i>=0)listeners.splice(i,1);}};
  const surface={document,desktop:{platform:'win32',invoke:async command=>{assert.equal(command,'desktop_daemon_status');statusCalls++;return options.status?options.status():{serverId:desktopId};}},showError:e=>errors.push(e),confirm:async()=>true,
    ...(options.identityTimeoutMs===undefined?{}:{identityTimeoutMs:options.identityTimeoutMs}),
    // Tests never wait for real retry delays unless a test asks for them.
    identityRetryDelaysMs:options.identityRetryDelaysMs??[],sleep:async ms=>{sleeps.push(ms);},warn:m=>warns.push(m),
    debug:m=>debugs.push(m),
    identityRoundDelaysMs:options.identityRoundDelaysMs??[0,0,0],
    ...(options.persistentReportRounds===undefined?{}:{persistentReportRounds:options.persistentReportRounds})};
  const install=(id,identity=async()=>({serverId:id}))=>installClickExplorer({getDaemonIdentity:identity,openPath:async path=>opens.push({id,path}),resolvePath:async path=>({exists:true,path,directory:'C:\\work',kind:'file',realPath:path,decision:'direct',reason:'known-inert'}),
    watchMappings:()=>{registrations.push(`watch:${id}`);return()=>registrations.push(`unwatch:${id}`);},
    registerLocalUi:()=>{registrations.push(`ui:${id}`);return()=>registrations.push(`unui:${id}`);},
    registerSettingsScreen:()=>{registrations.push(`settings:${id}`);return()=>registrations.push(`unsettings:${id}`);},
    ...(options.appInstanceId===undefined?{}:{appInstanceId:options.appInstanceId}),
    reportDiagnostic:r=>diagnostics.push(r)},surface);
  const click=()=>{const e={isTrusted:true,button:0,ctrlKey:false,altKey:false,metaKey:false,shiftKey:false,target:{closest:()=>({getAttribute:()=> 'E:/workspace/demo-app/code/frontend/ai-framework/docs/demo-guide.html'})},preventDefault(){},stopImmediatePropagation(){this.stopped=true;}};for(const h of [...listeners]){h(e);if(e.stopped)break;}};
  return {listeners,opens,errors,warns,debugs,sleeps,diagnostics,registrations,surface,install,click,get statusCalls(){return statusCalls;}};
}
test('remote installation loaded first cannot handle desktop-local links',async()=>{const f=fixture();const remote=f.install('remote-host');const local=f.install('desktop-local');await settled();f.click();await settled();assert.deepEqual(f.opens.map(x=>x.id),['desktop-local']);assert.equal(f.listeners.length,1);remote();local();});
test('a missing native identity bridge never falls back to a remote launcher',async()=>{const f=fixture();delete f.surface.desktop.invoke;const dispose=f.install('remote-host');await settled();f.click();await settled();assert.equal(f.listeners.length,0);assert.equal(f.opens.length,0);dispose();});
test('cleanup while identity loads cannot install a handler later',async()=>{const f=fixture();let resolve;const dispose=f.install('desktop-local',()=>new Promise(r=>{resolve=r;}));dispose();resolve({serverId:'desktop-local'});await settled();assert.equal(f.listeners.length,0);});
test('empty identities are not a match',async()=>{const f=fixture('');const dispose=f.install('');await settled();assert.equal(f.listeners.length,0);dispose();});
test('only the desktop-local installation follows mappings and shows the settings screen',async()=>{
  const f=fixture();const calls=[];
  const install=id=>installClickExplorer({getDaemonIdentity:async()=>({serverId:id}),openPath:async()=>{},resolvePath:async path=>({exists:true,path,directory:'C:\\work',kind:'file',realPath:path,decision:'direct',reason:'known-inert'}),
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
  assert.deepEqual(handlers.sort(),['desktop.diagnostic','local-path.open','local-path.resolve','path-mappings.watch']);
});

// ---------------------------------------------------------------------------
// Identity confirmation: bounded timeout and bounded retries per round
// ---------------------------------------------------------------------------

test('identity confirmation defaults to a 10s timeout and the same delays as the sidebar resolver',()=>{
  assert.equal(DEFAULT_IDENTITY_TIMEOUT_MS,10_000);
  assert.deepEqual(DEFAULT_IDENTITY_RETRY_DELAYS_MS,[1000,2000,5000]);
});

test('27B: re-confirmation rounds escalate with a cap and a persistent-failure threshold',()=>{
  assert.deepEqual(DEFAULT_IDENTITY_ROUND_DELAYS_MS,[5000,15000,30000]);
  assert.equal(IDENTITY_ROUND_DELAY_CAP_MS,60_000);
  assert.equal(PERSISTENT_REPORT_ROUNDS,3);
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

// 27B (26B §2): a failed round is never a permanent give-up. The startup window
// (app before its managed daemon) must not disable the click takeover forever.

test('a never-answering bridge stays in bounded rounds and is only reported as persistent after the threshold',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture('desktop-local',{status:()=>new Promise(()=>{}),identityTimeoutMs:20,identityRetryDelaysMs:[0,0],identityRoundDelaysMs:[0,0,0],persistentReportRounds:3});
  const dispose=f.install('desktop-local',()=>new Promise(()=>{}));
  await advanceUntil(t,()=>f.warns.length===1,{label:'the persistent-failure warning'});
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,9,'exactly three bounded rounds of three attempts');
  assert.equal(f.warns.length,1,'one persistent-failure warning, not one per round');
  assert.match(f.warns[0],/未能确认本机宿主身份/);
  assert.equal(f.diagnostics.length,1);
  assert.equal(f.diagnostics[0].reason,'desktop-bridge-failed');
  assert.deepEqual(f.registrations,['settings:desktop-local'],'settings kept for a possibly-local persistent bridge failure');
  f.click();await settled();
  assert.equal(f.opens.length,0,'links stay with Paseo instead of being launched remotely');
  // Advance well past the threshold: the bounded rounds keep going, but the
  // warning and the diagnostic are never repeated (one report per installation).
  await advanceUntil(t,()=>f.statusCalls>=18,{label:'three more bounded rounds'});
  assert.equal(f.warns.length,1,'no repeated warning after the persistent report');
  assert.equal(f.diagnostics.length,1,'no repeated diagnostic after the persistent report');
  assert.equal(f.listeners.length,0,'a never-answering bridge never mounts');
  dispose();
});

test('a transient bridge failure recovers: re-confirmation mounts the takeover without a permanent disable',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0;
  const f=fixture('desktop-local',{status:()=>{calls+=1;if(calls<=6)throw new Error('bridge busy during startup');return {serverId:'desktop-local'};},
    identityTimeoutMs:20,identityRetryDelaysMs:[0,0],identityRoundDelaysMs:[0,0,0],persistentReportRounds:3});
  const dispose=f.install('desktop-local');
  await advanceUntil(t,()=>f.listeners.length===1,{label:'the takeover mounts after recovery'});
  assert.equal(f.statusCalls,7,'two failed rounds of three attempts, recovery on the first attempt of round three');
  assert.deepEqual(f.warns,[],'two failed rounds below the threshold never warn');
  assert.deepEqual(f.diagnostics.map(d=>d.reason),['bridge-editor-missing'],'no bridge-failed error was reported');
  f.click();await settled();
  assert.deepEqual(f.opens.map(x=>x.id),['desktop-local']);
  dispose();
});

test('a responsive bridge with a blank id is daemon-not-ready: informational, no error, mounts when the daemon is ready',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0;
  // With identityRetryDelaysMs:[0] each round makes 2 attempts; 6 blank answers
  // span 3 full rounds (meeting NOT_READY_REPORT_ROUNDS=3) before recovery on call 7.
  const f=fixture('desktop-local',{status:()=>{calls+=1;return calls<7?{serverId:'',status:'stopped',hostname:'DESKTOP-BOX'}:{serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'};},
    identityRetryDelaysMs:[0],identityRoundDelaysMs:[0,0,0],appInstanceId:'app-instance-1'});
  const dispose=f.install('desktop-local');
  await advanceUntil(t,()=>f.listeners.length===1,{label:'mounted after the daemon became ready'});
  assert.equal(f.statusCalls,7,'six blank answers span three rounds, recovery on call seven');
  assert.equal(f.listeners.length,1,'mounted after the daemon became ready');
  assert.deepEqual(f.warns,[],'the startup window is never an error');
  const notReady=f.diagnostics.filter(d=>d.reason==='daemon-not-ready');
  assert.equal(notReady.length,1,'one informational report per installation after grace window');
  assert.equal(notReady[0].desktopStatus,'stopped');
  assert.equal(notReady[0].desktopHostname,'DESKTOP-BOX');
  assert.equal(notReady[0].installationHostId,'desktop-local');
  assert.equal(notReady[0].appInstanceId,'app-instance-1');
  assert.deepEqual(f.registrations,['watch:desktop-local','ui:desktop-local','settings:desktop-local'],'no settings-only registration while unconfirmed');
  dispose();
});

test('daemon-not-ready never escalates to an error or settings-only, however many rounds pass',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture('desktop-local',{status:()=>({serverId:'',status:'stopped'}),identityRetryDelaysMs:[0],identityRoundDelaysMs:[0,0,0],persistentReportRounds:2});
  const dispose=f.install('desktop-local');
  // Six full not-ready rounds (one debug line each), far past the report threshold.
  await advanceUntil(t,()=>f.debugs.length>=6,{label:'six bounded not-ready rounds'});
  assert.equal(f.statusCalls,12,'six rounds of two attempts');
  assert.equal(f.listeners.length,0);
  assert.deepEqual(f.warns,[],'a stopped daemon is normal, not a failure');
  assert.deepEqual(f.diagnostics.map(d=>d.reason),['daemon-not-ready']);
  assert.deepEqual(f.registrations,[],'no settings screen for a possibly-remote installation while unconfirmed');
  assert.ok(f.debugs.length>0,'waiting is visible at debug level');
  dispose();
  const callsAfterDispose=f.statusCalls;
  // 400ms of virtual time: many rounds would have run had dispose not stopped the loop.
  await advanceVirtual(t,20);
  assert.equal(f.statusCalls,callsAfterDispose,'dispose stops the re-confirmation loop');
});

test('a remote installation failing during the startup window stays debug-level and ends silent on mismatch',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0;
  const f=fixture('desktop-local',{status:()=>{calls+=1;return calls<3?{serverId:'',status:'stopped',hostname:'DESKTOP-BOX'}:{serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'};},
    identityRetryDelaysMs:[0],identityRoundDelaysMs:[0,0,0]});
  const dispose=f.install('remote-host');
  await advanceUntil(t,()=>f.statusCalls>=3,{label:'the mismatch answer'});
  // A confirmed mismatch is final: advance further and prove nothing else runs.
  await advanceVirtual(t,10);
  assert.equal(f.statusCalls,3,'a confirmed mismatch is never retried');
  assert.equal(f.listeners.length,0,'a remote installation never mounts');
  assert.deepEqual(f.warns,[],'no error for the startup window of a remote installation');
  assert.deepEqual(f.diagnostics,[],'transient startup window before mismatch emits zero cross-host noise');
  assert.deepEqual(f.registrations,[],'no settings screen for a remote installation');
  dispose();
});

test('a persistent desktop-bridge-failed keeps settings, reports once with where-context, and still mounts on recovery',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let broken=true;
  const f=fixture('desktop-local',{status:()=>{if(broken)throw new Error('bridge gone');return {serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'};},
    identityTimeoutMs:20,identityRetryDelaysMs:[0],identityRoundDelaysMs:[0,0,0],persistentReportRounds:2,appInstanceId:'app-instance-2'});
  const dispose=f.install('desktop-local');
  await advanceUntil(t,()=>f.warns.length===1,{label:'the persistent-failure warning'});
  assert.equal(f.warns.length,1);
  assert.equal(f.diagnostics.length,1);
  assert.equal(f.diagnostics[0].reason,'desktop-bridge-failed');
  assert.equal(f.diagnostics[0].installationHostId,'desktop-local','the report says which installation host it lands on');
  assert.equal(f.diagnostics[0].appInstanceId,'app-instance-2','the report says which app instance observed it');
  assert.ok(!/[A-Za-z]:[\\/]/.test(f.diagnostics[0].detail),'the report carries no path');
  assert.deepEqual(f.registrations,['settings:desktop-local']);
  broken=false;
  await advanceUntil(t,()=>f.listeners.length===1,{label:'recovery mounts the takeover'});
  assert.equal(f.listeners.length,1,'recovery mounts the takeover even after the persistent report');
  assert.deepEqual(f.registrations,['settings:desktop-local','watch:desktop-local','ui:desktop-local'],'settings is never registered twice');
  dispose();
});

test('a persistent daemon-identity-failed warns and reports with desktop context, without settings or listener',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  const f=fixture('desktop-local',{status:()=>({serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'}),
    identityRetryDelaysMs:[0],identityRoundDelaysMs:[0,0,0],persistentReportRounds:2});
  const dispose=f.install('desktop-local',async()=>{throw new Error('host_offline');});
  await advanceUntil(t,()=>f.warns.length===1,{label:'the persistent-failure warning'});
  assert.equal(f.listeners.length,0);
  assert.deepEqual(f.registrations,[]);
  assert.equal(f.warns.length,1);
  assert.match(f.warns[0],/未能确认本机宿主身份/);
  assert.equal(f.diagnostics.length,1);
  assert.equal(f.diagnostics[0].reason,'daemon-identity-failed');
  assert.equal(f.diagnostics[0].desktopServerId,'desktop-local');
  assert.equal(f.diagnostics[0].desktopHostname,'DESKTOP-BOX');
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

test('27B: confirmLocalIdentity classifies the failure and reports where it happened',async()=>{
  const base={timeoutMs:50,retryDelaysMs:[],sleep:async()=>{},isCancelled:()=>false};
  const seen=[];
  const onQueryFailed=(reason,context)=>seen.push({reason,context});
  // Bridge never answered -> desktop-bridge-failed; installation id is carried.
  await confirmLocalIdentity({...base,onQueryFailed,invoke:async()=>{throw new Error('ipc gone');},getDaemonIdentity:async()=>({serverId:'remote-host'})});
  assert.equal(seen[0].reason,'desktop-bridge-failed');
  assert.equal(seen[0].context.desktopResponsive,false);
  assert.equal(seen[0].context.installationHostId,'remote-host');
  // Bridge answered with no id -> daemon-not-ready with the desktop status/hostname.
  await confirmLocalIdentity({...base,onQueryFailed,invoke:async()=>({serverId:'',status:'stopped',hostname:'DESKTOP-BOX'}),getDaemonIdentity:async()=>({serverId:'desktop-local'})});
  assert.equal(seen[1].reason,'daemon-not-ready');
  assert.equal(seen[1].context.desktopResponsive,true);
  assert.equal(seen[1].context.desktopStatus,'stopped');
  assert.equal(seen[1].context.desktopHostname,'DESKTOP-BOX');
  assert.equal(seen[1].context.installationHostId,'desktop-local');
  // Bridge answered with an id but the installation side never did -> daemon-identity-failed.
  await confirmLocalIdentity({...base,onQueryFailed,invoke:async()=>({serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'}),getDaemonIdentity:async()=>{throw new Error('host_offline');}});
  assert.equal(seen[2].reason,'daemon-identity-failed');
  assert.equal(seen[2].context.desktopServerId,'desktop-local');
  assert.equal(seen[2].context.desktopHostname,'DESKTOP-BOX');
});

test('cleanup during the retries stops the loop and nothing is mounted or warned later',async()=>{
  const f=fixture('desktop-local',{status:()=>({serverId:''}),identityRetryDelaysMs:[0,0,0]});
  // Unload before the first lookup settles.
  const dispose=f.install('desktop-local');dispose();
  await settled();await settled();await settled();
  assert.equal(f.listeners.length,0);
  assert.equal(f.statusCalls,1,'the cancelled loop stops at the next check');
  assert.deepEqual(f.warns,[],'a disposed plugin stays silent');
  assert.deepEqual(f.diagnostics,[],'a disposed plugin reports nothing');
  assert.deepEqual(f.registrations,[],'a disposed plugin registers nothing');
});

// ---------------------------------------------------------------------------
// Desktop-bridge diagnostics and settings-screen retention
// ---------------------------------------------------------------------------

test('bridge-invoke-missing: warn + one structural report + settings screen kept, no listener',async()=>{
  const f=fixture();delete f.surface.desktop.invoke;
  const dispose=f.install('desktop-local');await settled();
  assert.equal(f.listeners.length,0,'local links are never intercepted without identity confirmation');
  assert.deepEqual(f.registrations,['settings:desktop-local'],'only the settings screen is registered');
  assert.equal(f.warns.length,1);
  assert.match(f.warns[0],/未能确认本机宿主身份/);
  assert.equal(f.diagnostics.length,1);
  assert.equal(f.diagnostics[0].reason,'bridge-invoke-missing');
  assert.deepEqual(f.diagnostics[0].missingFields,['invoke']);
  assert.ok(!/[A-Za-z]:[\\/]/.test(f.diagnostics[0].detail),'the report carries no path');
  dispose();
  assert.deepEqual(f.registrations.slice(1),['unsettings:desktop-local']);
});

test('match: full local UI + settings mount; missing editor capabilities report once and plain open still works',async()=>{
  const f=fixture(); // the fixture bridge has no editor capabilities
  const dispose=f.install('desktop-local');await settled();
  assert.equal(f.listeners.length,1);
  assert.deepEqual(f.registrations,['watch:desktop-local','ui:desktop-local','settings:desktop-local']);
  assert.equal(f.diagnostics.length,1);
  assert.equal(f.diagnostics[0].reason,'bridge-editor-missing');
  assert.deepEqual(f.diagnostics[0].missingFields,['editor.listTargets','editor.openTarget']);
  f.click();await settled();
  assert.deepEqual(f.opens.map(x=>x.id),['desktop-local'],'plain left-click open still works without editor capabilities');
  dispose();
  assert.deepEqual(f.registrations.slice(3),['unwatch:desktop-local','unui:desktop-local','unsettings:desktop-local']);
});

test('match with complete editor capabilities reports nothing',async()=>{
  const f=fixture();
  f.surface.desktop.editor={listTargets:async()=>[],openTarget:async()=>{}};
  const dispose=f.install('desktop-local');await settled();
  assert.equal(f.listeners.length,1);
  assert.deepEqual(f.diagnostics,[]);
  dispose();
});

test('a remote mismatch stays fully silent even with settings and diagnostics available',async()=>{
  const f=fixture();
  const dispose=f.install('remote-host');await settled();await settled();
  assert.equal(f.listeners.length,0);
  assert.deepEqual(f.registrations,[],'the settings screen is never registered for a remote host');
  assert.deepEqual(f.diagnostics,[]);
  assert.deepEqual(f.warns,[]);
  dispose();
});

test('the desktop diagnostic handler writes one sanitized Chinese warning to the host log',async()=>{
  const warnings=[];const original=console.warn;console.warn=m=>warnings.push(m);
  let handler;
  try{
    const server=contribute({handle(contract,h){if(contract.name==='desktop.diagnostic')handler=h;},registerSettings(){return {read:async()=>({status:'ready',values:{mappings:[]}}),subscribe(){return ()=>{};}};}});
    assert.deepEqual(await handler({reason:'bridge-editor-missing',missingFields:['editor.listTargets'],detail:'structural detail only'}),{ok:true});
    server();
  }finally{console.warn=original;}
  assert.equal(warnings.length,1);
  assert.match(warnings[0],/\[ctrl-click-explorer\]/);
  assert.match(warnings[0],/bridge-editor-missing/);
  assert.match(warnings[0],/editor\.listTargets/);
  assert.ok(!warnings[0].includes('\n'),'one log line per report');
});

test('27B: the diagnostic handler logs where it happened and keeps daemon-not-ready at info level',async()=>{
  const warnings=[];const logs=[];
  const originalWarn=console.warn;const originalLog=console.log;
  console.warn=m=>warnings.push(m);console.log=m=>logs.push(m);
  let handler;
  try{
    const server=contribute({handle(contract,h){if(contract.name==='desktop.diagnostic')handler=h;},registerSettings(){return {read:async()=>({status:'ready',values:{mappings:[]}}),subscribe(){return ()=>{};}};}});
    await handler({reason:'desktop-bridge-failed',detail:'persistent failure',installationHostId:'srv_remote',desktopHostname:'DESKTOP-BOX',desktopServerId:'srv_local',desktopStatus:'running',appInstanceId:'app-1'});
    await handler({reason:'daemon-not-ready',detail:'desktop daemon not ready (stopped); waiting',desktopHostname:'DESKTOP-BOX',desktopStatus:'stopped',appInstanceId:'app-1'});
    server();
  }finally{console.warn=originalWarn;console.log=originalLog;}
  assert.equal(warnings.length,1,'only the real failure is an error');
  assert.match(warnings[0],/安装宿主=srv_remote/);
  assert.match(warnings[0],/桌面主机=DESKTOP-BOX/);
  assert.match(warnings[0],/桌面守护=srv_local/);
  assert.match(warnings[0],/应用实例=app-1/);
  assert.ok(!warnings[0].includes('\n'),'one log line per report');
  assert.equal(logs.length,1,'daemon-not-ready is informational stdout, not stderr');
  assert.match(logs[0],/daemon-not-ready/);
  assert.match(logs[0],/桌面状态=stopped/);
  assert.ok(!logs[0].includes('\n'),'one log line per report');
});

test('G3-CCE-04: transient daemon-not-ready during restart window reports nothing before the grace threshold',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let calls=0;
  const f=fixture('desktop-local',{
    status:()=>{calls+=1;return calls<=2?{serverId:'',status:'starting',hostname:'DESKTOP-BOX'}:{serverId:'desktop-local',status:'running',hostname:'DESKTOP-BOX'};},
    identityRetryDelaysMs:[],identityRoundDelaysMs:[0,0,0],
  });
  const dispose=f.install('remote-host');
  await advanceUntil(t,()=>f.statusCalls>=3,{label:'the mismatch answer'});
  // Advance past the point where a third not-ready round would have reported.
  await advanceVirtual(t,10);
  assert.equal(f.statusCalls,3,'a confirmed mismatch is final');
  assert.equal(f.listeners.length,0);
  assert.deepEqual(f.diagnostics.filter(d=>d.reason==='daemon-not-ready'),[],'two transient not-ready rounds must not emit cross-host diagnostic noise');
  dispose();
});

test('G3-CCE-05: dispose cancels an active defaultSleep timer during identity retries',async()=>{
  const activeTimers=new Set();
  const origSet=globalThis.setTimeout;
  const origClear=globalThis.clearTimeout;
  globalThis.setTimeout=(fn,ms,...args)=>{
    const handle=origSet(fn,ms,...args);
    if(ms===60_000)activeTimers.add(handle);
    return handle;
  };
  globalThis.clearTimeout=(handle)=>{
    activeTimers.delete(handle);
    return origClear(handle);
  };
  try{
    const f=fixture('desktop-local',{status:()=>({serverId:'',status:'starting'}),identityRetryDelaysMs:[60_000],identityRoundDelaysMs:[0]});
    delete f.surface.sleep;
    const dispose=f.install('desktop-local');
    await settled();await settled();
    assert.equal(activeTimers.size,1,'defaultSleep timer should be pending before dispose');
    dispose();
    assert.equal(activeTimers.size,0,'dispose must clearTimeout the pending defaultSleep timer');
  }finally{
    globalThis.setTimeout=origSet;
    globalThis.clearTimeout=origClear;
  }
});

test('G3-CCE-05: desktopDiagnosticRpc bounds missingFields count and item length',()=>{
  assert.equal(desktopDiagnosticRpc.input.safeParse({reason:'bridge-editor-missing',missingFields:['editor.listTargets'],detail:'ok'}).success,true);
  assert.equal(desktopDiagnosticRpc.input.safeParse({reason:'bridge-editor-missing',missingFields:['x'.repeat(81)],detail:'too long item'}).success,false);
  assert.equal(desktopDiagnosticRpc.input.safeParse({reason:'bridge-editor-missing',missingFields:Array.from({length:17},(_,i)=>`f${i}`),detail:'too many items'}).success,false);
});

// CCE-R47-01 (dispatch 139): the `active` flag already stops a fired round from
// doing anything, so only a direct timer-tracking test can observe the dispose
// cleanup contract for the re-confirmation round timer (same real-timer style as
// G3-CCE-05 above; deliberately NOT on the mock clock).
test('CCE-R47-01: dispose clears a pending re-confirmation round timer',async()=>{
  const activeTimers=new Set();
  const origSet=globalThis.setTimeout;
  const origClear=globalThis.clearTimeout;
  globalThis.setTimeout=(fn,ms,...args)=>{
    const handle=origSet(fn,ms,...args);
    if(ms===15_000)activeTimers.add(handle);
    return handle;
  };
  globalThis.clearTimeout=(handle)=>{
    activeTimers.delete(handle);
    return origClear(handle);
  };
  try{
    const f=fixture('desktop-local',{status:()=>({serverId:'',status:'starting'}),identityRetryDelaysMs:[],identityRoundDelaysMs:[15_000]});
    const dispose=f.install('desktop-local');
    await settled();await settled();
    assert.equal(activeTimers.size,1,'a round timer should be pending before dispose');
    dispose();
    assert.equal(activeTimers.size,0,'dispose must clearTimeout the pending round timer');
  }finally{
    globalThis.setTimeout=origSet;
    globalThis.clearTimeout=origClear;
  }
});
