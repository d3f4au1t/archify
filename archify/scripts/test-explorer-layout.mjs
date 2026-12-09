import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../assets/repository-explorer.html',import.meta.url),'utf8');
const ctx={measureText:value=>({width:[...value].length*7.8})};
const scope=vm.createContext({ctx,clamp:(v,min,max)=>Math.max(min,Math.min(max,v))});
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

console.log(JSON.stringify({ok:true,widths:[320,390,503,850,1200],checks:['bounded-overview','full-method-labels','clear-card-gutters','vertical-arrow-corridor','captions-clear-arrows-headings-and-other-captions']}));
