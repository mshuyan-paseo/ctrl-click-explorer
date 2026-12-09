import assert from 'node:assert/strict';
import {test} from 'node:test';
import {installClickExplorer} from '../client/gesture.ts';
import contribute from '../index.server.ts';
import {localDaemonIdentity} from '../client/identity.ts';
const settled=()=>new Promise(r=>setImmediate(r));
function fixture(desktopId='desktop-local'){
 const listeners=[];const opens=[];const errors=[];
 const document={addEventListener(_n,h){listeners.push(h);},removeEventListener(_n,h){const i=listeners.indexOf(h);if(i>=0)listeners.splice(i,1);}};
 const surface={document,desktop:{platform:'win32',invoke:async command=>{assert.equal(command,'desktop_daemon_status');return {serverId:desktopId};}},showError:e=>errors.push(e),confirm:async()=>true};
 const install=(id,identity=async()=>({serverId:id}))=>installClickExplorer({getDaemonIdentity:identity,openPath:async path=>opens.push({id,path}),resolvePath:async path=>({exists:true,path,directory:'C:\\work',kind:'file'})},surface);
 const click=()=>{const e={isTrusted:true,button:0,ctrlKey:false,altKey:false,metaKey:false,shiftKey:false,target:{closest:()=>({getAttribute:()=> 'E:/workspace/demo-app/code/frontend/ai-framework/docs/demo-guide.html'})},preventDefault(){},stopImmediatePropagation(){this.stopped=true;}};for(const h of [...listeners]){h(e);if(e.stopped)break;}};
 return {listeners,opens,errors,install,click,surface};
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
