import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import {ChromeVisualBrowser,findChrome} from '../bin/visual-check.mjs';

const [input,directory]=process.argv.slice(2);
if(!input||!directory)throw new Error('Usage: node check-repository-explorer.mjs <html> <evidence-directory>');
const artifact=resolve(input),out=resolve(directory);await mkdir(out,{recursive:true});
const html=await readFile(artifact,'utf8');
const data=JSON.parse(html.match(/<script id="repository-data" type="application\/json">([\s\S]*?)<\/script>/)?.[1] || 'null');
assert.ok(data?.nodes?.length,'Expected an indexed repository explorer');
const byId=new Map(data.nodes.map(n=>[n.id,n]));
const localCall=data.edges.find(e=>{const a=byId.get(e.from),b=byId.get(e.to);return a?.kind==='method'&&b?.kind==='method'&&a.id!==b.id&&a.parent===b.parent&&a.ownerName===b.ownerName;});
assert.ok(localCall,'Browser verification requires a file with a local method call');
const method=byId.get(localCall.from),file=byId.get(method.parent);
const endpointFiles=data.edges.map(e=>[e.from,e.to].map(id=>{
 const node=byId.get(id);
 return node.kind==='method'?byId.get(node.parent):node;
}));
const linkedAreas=new Set();
for(const [from,to] of endpointFiles){
 const a=from.path.split('/')[0],b=to.path.split('/')[0];
 if(a!==b){linkedAreas.add(a);linkedAreas.add(b);}
}
const linkedSiblingFiles=endpointFiles.find(([a,b])=>a!==b&&a.parent===b.parent&&a.parent!=='root'&&
 data.nodes.filter(n=>n.parent===a.parent).length<=8);
const linkedFolder=linkedSiblingFiles?byId.get(linkedSiblingFiles[0].parent):null;
const area=data.nodes.find(node=>node.parent==='root'&&node.kind==='folder'&&linkedAreas.has(node.path));
const linkedFile=endpointFiles.find(([a,b])=>a!==b)?.[0];
const subfolder=data.nodes.find(node=>node.kind==='folder'&&node.parent==='dir:TeamCode')||
 data.nodes.find(node=>node.kind==='folder'&&node.parent!=='root'&&byId.get(node.parent)?.kind==='folder'&&!node.path.startsWith('.'));
const chassis=data.nodes.find(node=>node.kind==='folder'&&node.path.endsWith('/ftc/teamcode/subsystems/chassis'));
const browser=new ChromeVisualBrowser(findChrome()),session=await browser.sessionPromise,checks=[],captures=[],errors=[];
browser.cdp.subscribe(event=>{if(event.method==='Runtime.exceptionThrown')errors.push(event.params.exceptionDetails.exception?.description||event.params.exceptionDetails.text);});
async function evaluate(expression){const r=await browser.cdp.send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true},session);if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function ready(){await evaluate(`new Promise((resolve,reject)=>{const start=Date.now();let previous='',stable=0;function check(){const c=document.getElementById('canvas');const state=c?.dataset.zoom+':'+c?.dataset.cameraX+':'+c?.dataset.cameraY;if(c?.dataset.ready==='true'&&c.dataset.motion!=='moving'&&state===previous)stable++;else stable=0;previous=state;if(stable>5)return resolve();if(Date.now()-start>12000)return reject(new Error('Canvas did not settle'));requestAnimationFrame(check)}check()})`);}
async function capture(name){const r=await browser.cdp.send('Page.captureScreenshot',{format:'png',captureBeyondViewport:false},session);const p=resolve(out,name+'.png');await writeFile(p,Buffer.from(r.data,'base64'));captures.push(p);}
async function edgeCount(){return evaluate(`Number(document.getElementById('canvas').dataset.visibleEdges)`);}
async function state(){return evaluate(`(()=>{const c=document.getElementById('canvas'),r=c.getBoundingClientRect();return{k:Number(c.dataset.zoom),x:Number(c.dataset.cameraX),y:Number(c.dataset.cameraY),left:r.x,top:r.y,width:r.width,height:r.height,level:c.dataset.level,pageX:scrollX,pageY:scrollY,selected:document.getElementById('inspector').dataset.node}})()`);}
async function hoverArrow(types,{bundle=false}={}){
 const colors=[...html.matchAll(/arrows:\[([^\]]+)\]/g)].flatMap(match=>[...match[1].matchAll(/#([a-f\d]{6})/gi)].map(color=>parseInt(color[1],16)));
 // Find a real colored stroke on the canvas without depending on fixed camera coordinates.
 const screen=await evaluate(`(()=>{
  const c=document.getElementById('canvas'),tip=document.getElementById('edge-tooltip'),r=c.getBoundingClientRect();
  const colors=new Set(${JSON.stringify(colors)}),data=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
  const sx=r.width/c.width,sy=r.height/c.height;
  for(let y=12;y<c.height-12;y++){
   for(let x=12;x<c.width-12;x++){
    const i=(y*c.width+x)*4;
    if(data[i+3]<100||!colors.has(data[i]*65536+data[i+1]*256+data[i+2]))continue;
    const clientX=r.x+(x+.5)*sx,clientY=r.y+(y+.5)*sy;
    if(document.elementFromPoint(clientX,clientY)!==c)continue;
    c.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX,clientY}));
    const heading=tip.querySelector('strong').textContent;
    if(!tip.hidden&&(${bundle}?heading.includes('call')&&heading.includes('import'):${JSON.stringify(types)}.includes(heading.split(' · ')[0])))return {x:clientX,y:clientY};
   }
  }
  return null;
 })()`);
 assert.ok(screen,'A visible arrow must reveal its connection type');
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',...screen},session);
 const report=await evaluate(`(()=>{
  const tip=document.getElementById('edge-tooltip'),box=tip.getBoundingClientRect(),stage=document.getElementById('stage').getBoundingClientRect();
  return {type:tip.querySelector('strong').textContent,
   endpoints:[...tip.querySelectorAll('dd')].map(endpoint=>endpoint.firstChild?.textContent),
   shown:!tip.hidden,inside:box.left>=stage.left&&box.top>=stage.top&&box.right<=stage.right&&box.bottom<=stage.bottom};
 })()`);
 assert.ok(report.shown&&report.inside);
 assert.ok(report.endpoints.length===2&&report.endpoints.every(Boolean));
 return report;
}
function fitsFileEntrance(box,space){
 return box&&box.x>=0&&box.y>=0&&box.x+box.w<=space.width+.1&&box.y<space.height-60;
}
async function findBlock(labels){
 return evaluate(`new Promise(resolve=>{
  const c=document.getElementById('canvas'),ctx=c.getContext('2d'),r=c.getBoundingClientRect(),hits=[];
  const wanted=new Set(${JSON.stringify(labels)}),fill=ctx.fillText;
  ctx.fillText=function(text,x,y,...args){
   const px=r.x+x+4,py=r.y+y-6;
   if(wanted.has(text)&&document.elementFromPoint(px,py)===c)hits.push({x:px,y:py,label:text});
   return fill.call(this,text,x,y,...args);
  };
  c.dispatchEvent(new PointerEvent('pointerleave'));
  requestAnimationFrame(()=>{ctx.fillText=fill;resolve(hits[0]||null);});
 })`);
}
async function clickBlock(labels){
 const spot=await findBlock(labels);
 assert.ok(spot,'At least one requested block must be visible: '+labels.join(', '));
 const {x,y}=spot;
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1},session);
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1},session);
 await ready();return spot.label;
}
async function assertCentered(node){
 const current=await state();
 assert.equal(current.level,'Connections');assert.equal(current.selected,node.id);
 const box=await evaluate(`JSON.parse(document.getElementById('canvas').dataset.selectedBounds)`);
 assert.ok(Math.abs(box.x+box.w/2-current.width/2)<1);
 assert.ok(Math.abs(box.y+box.h/2-(current.height-10)/2)<2);
}
async function search(node){
 const query=node.kind==='method'?node.path+' '+node.label:node.path;
 const detail=`${node.subtitle?node.subtitle+' · ':''}${node.kind} · ${node.path}${node.line?' · L'+node.line:''}`;
 await evaluate(`(()=>{const i=document.getElementById('search');i.value=${JSON.stringify(query)};i.dispatchEvent(new Event('input'));const button=Array.from(document.querySelectorAll('#results button')).find(b=>b.querySelector('small')?.textContent===${JSON.stringify(detail)});if(!button)throw new Error('No matching search result');button.click()})()`);await ready();
 assert.equal((await state()).selected,node.id);
}
try{
 await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},session);
 await browser.cdp.send('Page.navigate',{url:pathToFileURL(artifact).href},session);await ready();
 assert.equal(await evaluate('document.querySelectorAll("iframe").length'),0);
 assert.equal(await evaluate('document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth'),true);
 await capture('project');checks.push('single-fixed-canvas');
 if(linkedAreas.size>0&&linkedAreas.size<=8){
  assert.ok(await edgeCount()>0,'Overview must draw the links between visible project areas');
  const betweenAreas=data.edges.filter(edge=>byId.get(edge.from).path.split('/')[0]!==byId.get(edge.to).path.split('/')[0]);
  const imports=betweenAreas.filter(edge=>edge.kind==='import');
  const report=await hoverArrow(imports.length?['Import']:['Call','Method reference']);
  const importPairs=imports.map(edge=>[byId.get(edge.from).path.split('/')[0],byId.get(edge.to).path.split('/')[0]]);
  if(imports.length)assert.ok(importPairs.some(([from,to])=>report.endpoints[0]===from&&report.endpoints[1]===to),'Import tooltip preserves endpoint direction');
  await capture('arrow-hover-overview');
  await evaluate(`(()=>{const e=document.getElementById('edges');e.value='none';e.dispatchEvent(new Event('change'))})()`);await ready();
  assert.equal(await edgeCount(),0);
  assert.equal(await evaluate(`document.getElementById('edge-tooltip').hidden`),true,'Hiding connections also clears hover details');
  await evaluate(`(()=>{const e=document.getElementById('edges');e.value='all';e.dispatchEvent(new Event('change'))})()`);await ready();
  assert.ok(await edgeCount()>0);
  checks.push('overview-renders-directed-links-and-respects-filter','hover-reveals-direction-and-type-and-clears-when-filtered');
 }
 const before=await state(),point={x:before.left+before.width*.61,y:before.top+before.height*.46};
 const world={x:(point.x-before.left-before.x)/before.k,y:(point.y-before.top-before.y)/before.k};
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:-35},session);
 await ready();const after=await state();assert.ok(after.k>before.k&&after.k<before.k*1.2,'Small wheel input must change scale continuously');
 assert.ok(Math.abs(world.x*after.k+after.x-(point.x-after.left))<.3,'Zoom must keep pointer world position');
 assert.ok(Math.abs(world.y*after.k+after.y-(point.y-after.top))<.3,'Vertical zoom anchor drift');
 assert.equal(after.pageY,0);assert.equal(after.pageX,0);checks.push('continuous-pointer-anchored-wheel');
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...point,deltaX:0,deltaY:35},session);await ready();assert.ok(Math.abs((await state()).k-before.k)<.00002);checks.push('reversible-zoom');
 if(area){
  const initial=await state();
  await clickBlock([area.label]);await assertCentered(area);
  const areaLinks=endpointFiles.filter(([a,b])=>(a.path.split('/')[0]===area.path)!==(b.path.split('/')[0]===area.path));
  assert.equal(await evaluate(`document.getElementById('status').textContent`),area.label+' · '+areaLinks.length.toLocaleString()+' links');
  await capture('folder-neighborhood');
  const neighborNames=[...new Set(areaLinks.flatMap(([a,b])=>[a.path.split('/')[0],b.path.split('/')[0]]))].filter(path=>path!==area.path);
  const peer=await clickBlock(neighborNames);
  await assertCentered(data.nodes.find(node=>node.parent==='root'&&node.path===peer));
  await evaluate(`document.getElementById('back-to-map').click()`);await ready();
  const back=await state();
  assert.deepEqual([back.x,back.y,back.k],[initial.x,initial.y,initial.k],'Back restores the original map after multiple hops');
  checks.push('click-folder-and-recenter-on-its-neighbor','back-to-original-map-after-neighbor-hops');
 }
 if(linkedFile){
  await search(linkedFile);await evaluate(`document.querySelector('#inspector .heading button').click()`);await ready();
  await clickBlock([linkedFile.label]);await assertCentered(linkedFile);
  const count=endpointFiles.filter(([a,b])=>(a===linkedFile)!==(b===linkedFile)).length;
  assert.equal(await evaluate(`document.getElementById('status').textContent`),linkedFile.label+' · '+count.toLocaleString()+(count===1?' link':' links'));
  await evaluate(`document.getElementById('show-in-map').click()`);await ready();
  assert.notEqual((await state()).level,'Connections');checks.push('click-file-and-return-to-its-contents');
 }
 for(const node of data.nodes.filter(n=>n.subtitle).slice(0,4)){
  await search(node);const {label:name,subtitle}=node;
  assert.equal(await evaluate(`document.querySelector('#inspector h2').textContent`),name);
  assert.equal(await evaluate(`document.querySelector('#inspector .subtitle').textContent`),subtitle);
  assert.equal(await evaluate(`document.querySelector('#breadcrumbs button:last-child').textContent`),name);
  assert.ok(await evaluate(`Array.from(document.querySelectorAll('#results button')).some(b=>b.firstChild.textContent===${JSON.stringify(name)})`));
 }
 if(data.nodes.some(n=>n.subtitle))checks.push('original-folder-file-names-with-descriptive-subtitles');
 await search(file);await capture('file-inventory');
 const fitted=await evaluate(`JSON.parse(document.getElementById('canvas').dataset.selectedBounds)`),space=await state();assert.ok(fitsFileEntrance(fitted,space),'The file width and title must fit after the inspector opens');checks.push('fit-after-inspector-resize');
 const hasMethod=await evaluate(`document.getElementById('inspector').innerText.includes('Methods and constructors')`);assert.ok(hasMethod);checks.push('file-search-and-method-inventory');
 assert.ok(await evaluate(`document.getElementById('inspector').innerText.includes('Calls from')`));await capture('structured-methods');checks.push('class-groups-and-directed-call-chains');
 await search(method);assert.equal((await state()).level,'Methods');
 assert.ok(await evaluate(`document.getElementById('inspector').innerText.includes('Outgoing static links')`));
 const evidence=await evaluate(`Array.from(document.querySelectorAll('#inspector a')).find(a=>a.href.includes('/blob/'))?.href`);if(data.repository.url.startsWith('https://github.com/'))assert.ok(evidence?.includes('/blob/'+data.repository.revision+'/'));await capture('method-source');checks.push('method-search-source-and-links');
 const neighbors=await evaluate(`(()=>{const d=JSON.parse(document.getElementById('repository-data').textContent),id=document.getElementById('inspector').dataset.node;const edges=d.edges.filter(e=>e.from===id||e.to===id);return{expected:[...new Set([id,...edges.flatMap(e=>[e.from,e.to])])].sort(),actual:JSON.parse(document.getElementById('canvas').dataset.highlightedNodes).sort(),edges:edges.length,highlighted:Number(document.getElementById('canvas').dataset.highlightedEdges)}})()`);
 assert.ok(neighbors.expected.length>1);assert.deepEqual(neighbors.actual,neighbors.expected);assert.equal(neighbors.highlighted,neighbors.edges);checks.push('selected-method-highlights-callers-callees-and-edges');
 await evaluate(`Array.from(document.querySelectorAll('#inspector button')).find(b=>b.textContent==='Fit connections').click()`);await ready();await capture('highlighted-connections');
 await assertCentered(method);
 await evaluate(`document.getElementById('show-in-map').click()`);await ready();
 await clickBlock([method.label]);await assertCentered(method);
 await evaluate(`document.getElementById('details').click()`);await ready();
 assert.ok(await evaluate(`Array.from(document.querySelectorAll('#inspector summary')).some(b=>b.textContent.startsWith('Connected blocks'))`));
 await evaluate(`document.querySelector('#inspector .heading button').click()`);await ready();
 await evaluate(`document.getElementById('show-in-map').click()`);await ready();checks.push('click-method-and-read-neighbors-in-details');
 const dragStart=await state(),p={x:dragStart.left+dragStart.width/2,y:dragStart.top+dragStart.height/2};
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1},session);
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+100,y:p.y+40,button:'left',buttons:1},session);
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+100,y:p.y+40,button:'left',clickCount:1},session);await ready();
 const dragEnd=await state();assert.ok(Math.abs(dragEnd.x-dragStart.x-100)<1&&Math.abs(dragEnd.y-dragStart.y-40)<1);assert.equal(await evaluate(`document.getElementById('inspector').hidden`),true);checks.push('drag-pan-without-accidental-selection');
 await browser.cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape'},session);await ready();assert.deepEqual(await evaluate(`JSON.parse(document.getElementById('canvas').dataset.highlightedNodes)`),[]);checks.push('escape-clears-method-highlights');
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...p,deltaX:0,deltaY:-12,modifiers:2},session);await ready();assert.ok((await state()).k>dragEnd.k);checks.push('trackpad-pinch-wheel');
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1},session);
 await evaluate(`document.getElementById('canvas').dispatchEvent(new PointerEvent('pointercancel',{pointerId:1,clientX:${p.x},clientY:${p.y}}))`);
 const cancelled=await state();await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:p.x+80,y:p.y,buttons:1,button:'left'},session);await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x+80,y:p.y,button:'left',clickCount:1},session);await ready();assert.ok(Math.abs((await state()).x-cancelled.x)<1);checks.push('cancelled-drag-releases-pan');
 await evaluate(`document.getElementById('canvas').focus()`);const keyboardBefore=await state();await browser.cdp.send('Input.dispatchKeyEvent',{type:'keyDown',key:'-',code:'Minus'},session);await ready();assert.ok((await state()).k<keyboardBefore.k);checks.push('keyboard-zoom');
 if(data.flows.length){await evaluate(`document.getElementById('tour').value='0';document.getElementById('tour').dispatchEvent(new Event('change'))`);await ready();assert.ok(await evaluate(`document.getElementById('inspector').innerText.includes('Source-backed walkthrough')`));checks.push('guided-runtime-flow');}
 await evaluate(`document.getElementById('coverage').click()`);await ready();const beforeInspector=await state();const panelPoint=await evaluate(`(()=>{const r=document.getElementById('inspector').getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...panelPoint,deltaX:0,deltaY:450},session);await evaluate('new Promise(r=>setTimeout(r,150))');assert.ok(await evaluate(`document.getElementById('inspector').scrollTop>0`));assert.equal((await state()).k,beforeInspector.k);assert.equal((await state()).pageY,0);checks.push('independent-inspector-scroll');
 await evaluate(`document.getElementById('fit').click()`);await ready();
 await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width:535,height:850,deviceScaleFactor:1,mobile:false},session);await ready();
 await evaluate(`document.getElementById('fit').click()`);await ready();await capture('narrow-project');
 assert.equal(await evaluate('document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth'),true);
 assert.ok(await evaluate(`document.getElementById('coverage').getBoundingClientRect().width>0`),'Coverage must remain available in narrow preview');
 if(linkedAreas.size>0&&linkedAreas.size<=8){
  assert.ok(await edgeCount()>0,'Narrow overview must retain directed links');
  checks.push('narrow-overview-retains-directed-links');
 }
 if(chassis){
  await search(chassis);
  await evaluate(`Array.from(document.querySelectorAll('#inspector button')).find(b=>b.textContent==='Fit connections').click()`);await ready();
  await assertCentered(chassis);
  const atRest=await state();
  await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:atRest.left+atRest.width/2,y:atRest.top+atRest.height/2,deltaX:0,deltaY:100},session);await ready();
  const positions=new Map();
  for(const name of ['scripts','auto','teleop','RobotHardware.java','chassis','Constants.java','PedroCore','LoopTimer.java']){
   const spot=await findBlock([name]);assert.ok(spot,name+' is visible in the compact Connections map');positions.set(name,spot.y);
  }
  const y=name=>positions.get(name);
  assert.ok(y('scripts')<y('auto')&&y('auto')<y('RobotHardware.java')&&y('RobotHardware.java')<y('chassis'));
  assert.ok(Math.abs(y('auto')-y('teleop'))<2,'Peers with the same dependency share a row');
  assert.ok(['Constants.java','LoopTimer.java'].every(name=>Math.abs(y(name)-y('PedroCore'))<5));
  const paths=await edgeCount();assert.equal(paths,8,'Compact chassis diagram follows the dependency paths');
  await capture('chassis-dependency-paths');
  const arrow=await hoverArrow([],{bundle:true});assert.match(arrow.type,/calls?.*imports?/);
  await capture('chassis-link-breakdown');
  const filter=async value=>{
   await evaluate(`(()=>{const e=document.getElementById('edges');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change'))})()`);await ready();
  };
  await filter('full');assert.ok(await edgeCount()>paths,'All links restores shortcuts between blocks');
  await filter('selected');assert.equal(await edgeCount(),7,'Selected only restores all seven direct neighbors');
  await filter('all');
  await evaluate(`document.getElementById('back-to-map').click()`);await ready();
  checks.push('chassis-dependencies-read-in-source-order','bundled-arrows-retain-types-and-shortcuts');
 }
 if(linkedFolder){
  await search(linkedFolder);await evaluate(`document.querySelector('#inspector .heading button').click()`);await ready();
  assert.equal((await state()).level,'Files');
  assert.ok(await edgeCount()>0,'Opening a folder must show the links between its files');
  await capture('narrow-folder-links');checks.push('folder-renders-directed-file-links');
 }
 if(subfolder){
  const subject=byId.get(subfolder.parent);
  await search(subject);
  await evaluate(`Array.from(document.querySelectorAll('#inspector button')).find(b=>b.textContent==='Fit connections').click()`);await ready();
  await assertCentered(subject);
  assert.equal(await findBlock([subfolder.label]),null,'Contents wait for a readable zoom');
  const atRest=await state(),zoomPoint={x:atRest.left+atRest.width/2,y:atRest.top+(atRest.height-10)/2};
  const wheel=deltaY=>browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',...zoomPoint,deltaX:0,deltaY},session);
  await wheel(-180);await ready();
  assert.ok(await findBlock([subfolder.label]),'Zoom reveals the real immediate subfolder');
  const zoomed=await state();
  assert.equal(zoomed.level,'Connections');assert.equal(zoomed.selected,subject.id);assert.equal(zoomed.pageY,0);
  await capture('nested-folder-in-connections');checks.push('zoom-reveals-subfolder-inside-connections');
  await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width:610,height:850,deviceScaleFactor:1,mobile:false},session);await ready();
  assert.equal((await state()).k,zoomed.k,'Resizing preserves the selected block’s zoom');
  assert.ok(await findBlock([subfolder.label]));
  await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width:535,height:850,deviceScaleFactor:1,mobile:false},session);await ready();
  checks.push('connection-contents-stay-expanded-on-resize');
  await wheel(180);await ready();
  assert.equal(await findBlock([subfolder.label]),null,'Zooming out collapses the contents again');
  await wheel(-180);await ready();
  await evaluate(`new Promise((resolve,reject)=>{const start=Date.now();function saved(){if(Number(new URLSearchParams(location.hash.slice(1)).get('z'))>1.5)return resolve();if(Date.now()-start>2500)return reject(new Error('Expanded view was not saved'));requestAnimationFrame(saved)}saved()})`);
  await browser.cdp.send('Page.reload',{},session);await ready();
  assert.ok(await findBlock([subfolder.label]),'A saved connections address restores the zoomed contents');
  await clickBlock([subfolder.label]);await assertCentered(subfolder);
  await evaluate(`document.getElementById('back-to-map').click()`);await ready();
  assert.notEqual((await state()).level,'Connections');
  checks.push('connection-contents-collapse-restore-and-recenter');
 }
 await search(file);
 await evaluate(`Array.from(document.querySelectorAll('#inspector button')).find(b=>b.textContent==='Fit connections').click()`);await ready();
 await evaluate(`document.getElementById('in').click()`);await ready();
 assert.ok(await findBlock([method.label]),'File contents reveal methods through the same zoom control');
 await clickBlock([method.label]);await assertCentered(method);
 await evaluate(`document.getElementById('back-to-map').click()`);await ready();
 checks.push('zoom-reveals-clickable-methods-inside-files');
 await search(file);assert.ok(await evaluate(`document.getElementById('canvas').dataset.selectedBounds`),'Selected file must remain visible through collapsed ancestors');await capture('narrow-file');assert.ok((await state()).width>=500);assert.ok(await evaluate(`document.getElementById('inspector').getBoundingClientRect().top-document.getElementById('canvas').getBoundingClientRect().bottom>=8`),'Narrow source details must leave the full map width clear');checks.push('narrow-canvas-and-docked-details');
 await evaluate(`document.querySelector('#inspector .heading button').click()`);await ready();
 await evaluate(`document.getElementById('canvas').focus();document.getElementById('canvas').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}))`);await ready();
 assert.equal((await state()).level,'Methods','Opening a file on the narrow map must reveal method cards');
 await capture('narrow-nested-methods');checks.push('narrow-nested-map-reveals-readable-methods');
 await search(method);
 await evaluate(`Array.from(document.querySelectorAll('#inspector button')).find(b=>b.textContent==='Fit connections').click()`);await ready();
 assert.equal(await evaluate(`document.getElementById('inspector').hidden`),true);assert.ok(await evaluate(`JSON.parse(document.getElementById('canvas').dataset.highlightedNodes).length>1`));assert.ok(await edgeCount()>0);await capture('narrow-highlighted-connections');checks.push('narrow-fit-connections-uses-full-canvas');
 const compactHover=await hoverArrow(['Call','Method reference']);
 assert.ok(compactHover.endpoints.includes(method.label),'Focused hover names the selected method');
 await capture('arrow-hover-narrow');
 await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:4,y:6},session);
 assert.equal(await evaluate(`document.getElementById('edge-tooltip').hidden`),true);
 checks.push('arrow-hover-stays-in-narrow-map-and-clears-on-leave');
 const methodNeighbors=[...new Set(data.edges.flatMap(({from,to})=>
  from===method.id&&to!==method.id?[byId.get(to).label]:to===method.id&&from!==method.id?[byId.get(from).label]:[]))];
 const narrowNeighbor=await clickBlock(methodNeighbors);
 assert.equal((await state()).level,'Connections');
 assert.equal(await evaluate(`document.querySelector('#breadcrumbs button:last-child').textContent`),narrowNeighbor);
 assert.notEqual((await state()).selected,method.id);
 checks.push('click-method-neighbor-in-narrow-view');
 await evaluate(`document.getElementById('details').click()`);await ready();
 await evaluate(`document.getElementById('fit').click()`);await ready();const narrow=await state();
 assert.equal(narrow.level,'Project');checks.push('overview-exits-neighborhood-with-details-open');
 for(const delta of [-120,-120,120,120])await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseWheel',x:narrow.left+narrow.width/2,y:narrow.top+narrow.height/2,deltaX:0,deltaY:delta},session);
 await ready();assert.equal((await state()).pageY,0);checks.push('no-page-scroll-during-zoom');
 for(const width of [390,535,920]){
  await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:false},session);await ready();
  assert.ok(await evaluate(`['#search-wrap','.actions','#context'].every(selector=>{const r=document.querySelector(selector).getBoundingClientRect();return r.left>=16&&r.right<=innerWidth-16})`),'Header controls must keep margins at '+width+'px');
  assert.equal(await evaluate('document.documentElement.scrollHeight<=innerHeight&&document.documentElement.scrollWidth<=innerWidth'),true);
 }
 checks.push('responsive-header-margins');
 await browser.cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]},session);
 await evaluate(`document.getElementById('in').click()`);await ready();checks.push('reduced-motion');
 await browser.cdp.send('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false},session);
 await evaluate(`document.getElementById('theme').click();document.getElementById('fit').click()`);await ready();await capture('alternate-theme');
 const legacyNode=file.id;
 await browser.cdp.send('Page.navigate',{url:'about:blank'},session);
 await browser.cdp.send('Page.navigate',{url:pathToFileURL(artifact).href+'#layout=calls-v7&axis=horizontal&x=-900000&y=-900000&z=4&node='+encodeURIComponent(legacyNode)},session);await ready();
 const restored=await evaluate(`JSON.parse(document.getElementById('canvas').dataset.selectedBounds)`),restoredSpace=await state();assert.ok(fitsFileEntrance(restored,restoredSpace));checks.push('old-grid-reading-links-refit-selected-box');
 // An app preview has a srcdoc URL, which may reject browser history changes.
 await browser.cdp.send('Page.navigate',{url:'about:blank'},session);
 await evaluate(`(async()=>{document.body.style.margin='0';const f=document.createElement('iframe');f.style='width:100%;height:100vh;border:0';f.srcdoc=${JSON.stringify(html)};document.body.append(f);await new Promise((resolve,reject)=>{const start=Date.now();function check(){if(f.contentDocument?.getElementById('canvas')?.dataset.ready==='true')return resolve();if(Date.now()-start>5000)return reject(new Error('Embedded canvas blank'));setTimeout(check,25)}check()});f.contentDocument.getElementById('in').click()})()`);
 await capture('embedded-preview');checks.push('embedded-srcdoc-preview');
 assert.deepEqual(errors,[],'Unexpected browser errors');
 const receipt={ok:true,artifact:{path:artifact,sha256:createHash('sha256').update(html).digest('hex')},checks,captures};await writeFile(resolve(out,'repository-check.json'),JSON.stringify(receipt,null,2)+'\n');console.log(JSON.stringify(receipt));
}finally{await browser.close();}
