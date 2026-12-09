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
 ['function routeReservations(','function paintArrow(']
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
console.log(JSON.stringify({ok:true,widths:[320,390,503,850,1200],checks:['bounded-overview','full-method-labels','clear-card-gutters','vertical-arrow-corridor']}));
