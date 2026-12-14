import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../assets/repository-explorer.html',import.meta.url),'utf8');
const ctx={measureText:value=>({width:[...value].length*7.8})};
const scope=vm.createContext({ctx,clamp:(v,min,max)=>Math.max(min,Math.min(max,v))});
vm.runInContext(readFileSync(new URL('../assets/method-layout.js',import.meta.url),'utf8'),scope);
for(const [start,end] of [
 ['function layoutOverview(','function layout(n)'],
 ['function methodLabelLines(','function rounded('],
 ['const connectionFont=','function refreshConnections('],
 ['function routeReservations(','function paintArrow('],
 ['function placeEdgeLabels(','function drawEdgeLabels(']
])vm.runInContext(html.slice(html.indexOf(start),html.indexOf(end)),scope);

const node=(id,label)=>({id,label});
const middle=node('middle','_modern_slugify()');
const callers=[node('caller','slugify()')];
const callees=['_decode_entities()','_transliterate()','_replace_disallowed_unicode()',
 '_extraordinarily_long_unbroken_function_name_for_a_narrow_viewport()'].map((label,i)=>node('out'+i,label));
const intersects=(a,b)=>a.x<b.x+b.w&&b.x<a.x+a.w&&a.y<b.y+b.h&&b.y<a.y+a.h;
for(const width of [320,390,503,850,1200]){
 const {cards,vertical}=scope.layoutConnections(middle,callers,callees,width,650,scope.wrapConnectionLabel);
 assert.equal(cards.length,6);
 assert.equal(vertical,width<750);
 for(const box of cards){
  assert.ok(box.x>=16&&box.x+box.w<=width-16,'Cards need side margins');
  assert.equal(box.lines.join(''),box.n.label,'Every symbol must be readable without abbreviating its name');
  assert.ok(box.lines.every(line=>ctx.measureText(line).width<=box.w-28));
  assert.ok(cards.every(other=>other===box||!intersects(box,other)));
 }
 const center=cards[1];
 assert.equal(center.x+center.w/2,width/2,'The selected block stays centered horizontally');
 assert.equal(center.y+center.h/2,(650-10)/2,'Neighbor count does not push the selected block away from center');
 assert.ok(center.y>=60&&center.y+center.h<=650-60,'Selection stays between the toolbars');
 if(vertical)assert.ok(cards[0].y<center.y&&cards.slice(2).every(item=>item.y>center.y));
 else assert.ok(cards[0].x<center.x&&cards.slice(2).every(item=>item.x>center.x));
 if(width===503){
  const target=cards[4],route=scope.routeBetween(center,target,cards,{out:.62,in:.62},true);
  assert.ok(route,'The selected method reaches neighbors below the first row');
  for(const [a,b] of route.points.slice(1).map((point,i)=>[route.points[i],point])){
   const segment={x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),w:Math.abs(a[0]-b[0]),h:Math.abs(a[1]-b[1])};
   assert.ok(!cards.slice(2,4).some(box=>intersects(segment,box)),'Far edges use a corridor around closer cards');
  }
 }
 const overview=scope.layoutOverview(Array.from({length:30},(_,i)=>node(String(i),String(i))),width,650);
 assert.ok(overview.length>1&&overview.length<30,'Overview keeps a readable subset');
 assert.ok(overview[0].w>=overview[1].w);
 for(const box of overview){
  assert.ok(box.x>=16&&box.x+box.w<=width-16&&box.y+box.h<=650-60);
  assert.ok(overview.every(other=>other===box||!intersects(box,other)));
 }
}

const names=[['root','','folder'],['area','area','folder','root'],['entry','area/run.py','file','area'],
 ['run','area/run.py','method','entry'],['helper','area/run.py','method','entry'],['support','support','folder','root'],
 ['util','support/util.py','file','support'],['read','support/util.py','method','util']];
const byId=new Map(names.map(([id,path,kind,parent])=>[id,{id,label:id,path,kind,parent}]));
for(const count of [1,3,42]){
 const contents=Array.from({length:count},(_,i)=>node('child'+i,'Child '+i));
 const subject={...byId.get('area'),children:contents};
 for(const width of [288,503,1200]){
  const {home}=scope.layoutConnections(subject,[],[],width,650,scope.wrapConnectionLabel);
  const children=scope.layoutConnectionContents(home,contents);
  assert.equal(children.length,count);
  for(const box of children){
   assert.ok(box.x>home.x&&box.x+box.w<home.x+home.w&&box.y>home.y&&box.y+box.h<home.y+home.h);
   assert.ok(children.every(other=>other===box||!intersects(box,other)));
   assert.equal(scope.connectionContentOpacity(box,1),0);
   const scale=Math.max(1.55,110/box.w,42/box.h);
   assert.equal(scope.connectionContentOpacity(scope.projectConnectionBox(box,{x:0,y:0,k:scale}),scale),1);
  }
 }
}
const links=[{from:'run',to:'helper',kind:'call'},{from:'run',to:'run',kind:'call'},
 {from:'run',to:'read',kind:'call'},{from:'read',to:'run',kind:'reference'},
 {from:'entry',to:'util',kind:'import'},{from:'helper',to:'read',kind:'call'}];
for(const [id,peer] of [['area','support'],['entry','util']]){
 const graph=scope.connectionNeighborhood(byId.get(id),links,byId);
 assert.equal(graph.total,4,'Every link across a block boundary contributes to the connection count');
 assert.deepEqual([...graph.neighbors.keys()],[peer],'Cross-boundary links use the nearest peer at the selected level');
 assert.equal(graph.neighbors.get(peer).incoming,1);
 assert.equal(graph.neighbors.get(peer).outgoing,3);
 assert.equal(graph.links.find(link=>link.kinds.call).kinds.call,2,'Repeated calls share one directed arrow');
}
const method=scope.connectionNeighborhood(byId.get('run'),links,byId);
assert.deepEqual([...method.neighbors.keys()],['helper','read'],'Method views retain exact method endpoints');
assert.equal(method.links.find(link=>link.from==='run'&&link.to==='run').count,1,'Recursive calls remain visible');
assert.equal(scope.connectionNeighborhood(byId.get('util'),[],byId).total,0,'Unlinked blocks still have a neighborhood');

const subject={...byId.get('run'),label:'run()'};
const dependencyA=byId.get('helper'),dependencyB=byId.get('read');
const fixture=new Map(byId).set(subject.id,subject);
const chain=scope.connectionNeighborhood(subject,[...links.filter(e=>e.from==='run'&&e.to!=='run'),
 {from:'helper',to:'read',kind:'call'},{from:'helper',to:'read',kind:'reference'}],fixture);
assert.equal(chain.total,2,'Neighbor links do not inflate the subject’s direct link count');
assert.equal(chain.links.find(edge=>edge.from==='run'&&edge.to==='read').shortcut,true);
const peer=chain.links.find(edge=>edge.from==='helper'&&edge.to==='read');
assert.equal(peer.direct,false);
assert.equal(peer.count,2);
assert.deepEqual({...peer.kinds},{call:1,reference:1},'A single arrow retains each link type');
for(const width of [503,1200]){
 const {home,cards,vertical}=scope.layoutConnections(subject,[],[dependencyB,dependencyA],width,650,scope.wrapConnectionLabel,chain.links);
 const axis=vertical?'y':'x';
 assert.ok(cards.find(box=>box.n===dependencyB)[axis]>cards.find(box=>box.n===dependencyA)[axis]);
 assert.ok(cards.find(box=>box.n===dependencyA)[axis]>home[axis]);
}
const cyclic=[...chain.links,{from:'read',to:'helper'}];
const [layer]=scope.connectionLayers([dependencyA,dependencyB],cyclic,false);
assert.equal(layer.length,2,'Mutually dependent blocks share a level');
// Two close parallel arrows and a crossing share a corridor with a visible heading.
const routes=[[[30,96],[365,96]],[[75,116],[365,116]],[[211,40],[211,240]]];
const badges=routes.map((points,i)=>({points,color:'white',count:3-i,value:['Imports 24','Calls 3','References'][i]}));
const obstacles=[{x:152,y:54,w:98,h:23}];
const frame={left:12,top:12,right:390,bottom:280};
const placements=scope.placeEdgeLabels(badges,routes,obstacles,frame,value=>ctx.measureText(value).width);
assert.equal(placements.length,badges.length,'All captions fit when the map has open space');
for(const [i,box] of placements.entries()){
 assert.ok(placements.every((other,j)=>i===j||!intersects(box,other)),'Captions leave space for one another');
 assert.ok(obstacles.every(other=>!intersects(box,other)),'Captions clear nearby headings');
 for(const [[x,y],[u,v]] of routes){
  assert.ok(!intersects(box,{x:Math.min(x,u)-3,y:Math.min(y,v)-3,w:Math.abs(x-u)+6,h:Math.abs(y-v)+6}),'Captions clear every arrow stroke');
 }
 assert.ok(box.x>=frame.left&&box.x+box.w<=frame.right&&box.y>=frame.top&&box.y+box.h<=frame.bottom);
}
const filled=[{x:0,y:0,w:400,h:300}];
assert.equal(scope.placeEdgeLabels(badges,routes,filled,frame,value=>ctx.measureText(value).width).length,0,'A badge waits for a free spot rather than covering the map');

console.log(JSON.stringify({ok:true,widths:[320,390,503,850,1200],checks:['bounded-overview','full-method-labels','clear-card-gutters','vertical-arrow-corridor','captions-clear-arrows-headings-and-other-captions','centered-selection','folder-and-file-link-projection','method-neighbors-and-recursion','unlinked-blocks','zoom-reveals-contained-children','peer-links-and-shortcuts','dependency-ranks-and-cycles']}));
