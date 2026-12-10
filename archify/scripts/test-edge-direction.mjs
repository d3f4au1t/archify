import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../assets/repository-explorer.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function routeReservations('),html.indexOf('function drawEdgeLabels('));
const palettes=vm.runInNewContext(html.slice(html.indexOf('const palettes='),html.indexOf('const roleColors='))+'\npalettes');
const colors=palettes.dark;
const sceneState=()=>({palettes,camera:{x:0,y:0,k:1},stretchY:1,readingScope:null,
  edgeScene:null,previousEdgeScene:null,edgeSceneChangedAt:0,reduced:{matches:false}});
function render(height,kind,vertical=false){
  const root={id:'root'};
  const nodes=new Map(['a','b','c'].map(id=>[id,{id,kind,parent:root.id,path:id}]));
  const visible=[...nodes.values()].map((n,i)=>({n,x:vertical?0:i*400,y:vertical?i*300:0,w:vertical?height:280,h:vertical?280:height,alpha:1}));
  const strokes=[],heads=[],lineColors=[],headColors=[],patterns=[];let path=[],dash=[];
  const ctx={save(){},restore(){},setLineDash(value){dash=value;},beginPath(){path=[];},
    moveTo(...p){path.push(p);},lineTo(...p){path.push(p);},
    quadraticCurveTo(...p){path.push(p.slice(-2));},closePath(){},
    stroke(){strokes.push(path);lineColors.push(this.strokeStyle);patterns.push(Array.from(dash));},
    fill(){heads.push(path);headColors.push(this.fillStyle);}};
  const edges=[{from:'a',to:'b',kind:'call'},{from:'b',to:'a',kind:'call'},{from:'b',to:'c',kind:'reference'}];
  const scope={...sceneState(),ctx,clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),nodes,visible,root,data:{edges},edgeMode:'all',selected:vertical?nodes.get('b'):null,connectionView:vertical?{vertical:true}:null,verticalFiles:false,focus:{ids:new Set(vertical?['b']:[])},canvas:{dataset:{}},inScope:()=>true};
  vm.runInNewContext(source,scope);scope.drawEdges(colors,false,false,0);
  assert.equal(heads.length,edges.length,'Each connection ends in exactly one arrowhead');
  assert.equal(new Set(lineColors).size,edges.length,'Arrows meeting the same card have separate colors');
  assert.deepEqual(headColors,lineColors,'Arrowheads match their own route colors');
  assert.deepEqual(patterns,[[],[],[]],'Calls and references use continuous strokes');
  for(let i=0;i<edges.length;i++){
    const a=visible.find(v=>v.n.id===edges[i].from),b=visible.find(v=>v.n.id===edges[i].to);
    const axis=p=>vertical?[p[1],p[0]]:p;
    const along=vertical?'y':'x',cross=vertical?'x':'y',breadth=vertical?'w':'h',length=vertical?'h':'w';
    const forward=b[along]>a[along];
    const start=axis(strokes[i][0]),end=axis(strokes[i].at(-1)),head=heads[i].map(axis);
    assert.deepEqual(head[0],end,'Head must sit at the destination');
    assert.equal(end[0],forward?b[along]:b[along]+b[length],'Tip must touch destination boundary');
    assert.ok(start[1]>a[cross]+a[breadth]/2&&end[1]<b[cross]+b[breadth]/2,'Outgoing tails and incoming tips must use separate ports');
    assert.ok(head.slice(1).every(p=>(end[0]-p[0])*(forward?1:-1)>0),'Head must point into the destination');
    assert.ok(head.every(p=>p[1]>=b[cross]&&p[1]<=b[cross]+b[breadth]),'Small boxes must contain their arrowheads');
  }
  assert.notDeepEqual(strokes[0][0],heads[1][0],'Opposing directions must have separate ports');
  assert.notDeepEqual(strokes[1][0],heads[0][0],'Opposing directions must have separate ports');
}
for(const height of [4,12,66,300]){
  for(const kind of ['method','file','folder'])render(height,kind);
  render(height,'method',true);
}

// The same links are projected onto the boxes being read at each scale.
const root={id:'root',kind:'folder'};
const nodes=new Map([root,...['a','b'].flatMap(id=>[
  {id,kind:'folder',parent:root.id,path:id},
  {id:id+'f',kind:'file',parent:id,path:id+'/file'},
  {id:id+'m',kind:'method',parent:id+'f',path:id+'/file'}
])].map(node=>[node.id,node]));
const scope={clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),nodes,root,edgeMode:'all',selected:null,connectionView:null,data:{edges:[
  {from:'am',to:'bm',kind:'call'},
  {from:'am',to:'bm',kind:'call'},
  {from:'af',to:'bf',kind:'import'},
  {from:'bm',to:'am',kind:'reference'}
]}};
vm.runInNewContext(source,scope);
for(const suffix of ['','f','m']){
 const boxes=['a','b'].map(id=>({n:nodes.get(id+suffix),summary:suffix===''}));
 const edges=scope.collectConnections(boxes);
 assert.deepEqual(Array.from(edges,e=>[e.a.n.id,e.b.n.id,e.kind,e.count]),[
  ['a'+suffix,'b'+suffix,'call',2],
  ...(suffix==='m'?[]:[['a'+suffix,'b'+suffix,'import',1]]),
  ['b'+suffix,'a'+suffix,'reference',1]
 ]);
}

// Direct callers and callees keep different colors regardless of routing order.
{
 const outgoing=Array.from({length:9},(_,i)=>({a:{n:nodes.get('a')},b:{n:{id:'neighbor'+i}},kind:'call'}));
 const original=scope.connectionColors(outgoing,palettes.dark.arrows);
 const reversed=scope.connectionColors([...outgoing].reverse(),palettes.dark.arrows);
 assert.equal(new Set(original.values()).size,outgoing.length);
 for(const edge of outgoing)assert.equal(original.get(edge),reversed.get(edge));
}

// Rounded, unlabeled arrows are picked by distance, with painted arrowheads taking priority.
{
 const route=points=>{
  const edge={route:{points,breadth:60}};
  edge.route.geometry=scope.arrowGeometry(edge.route);
  return edge;
 };
 const first=route([[0,40],[40,40],[40,65],[90,65]]);
 const second=route([[0,45],[90,45]]);
 assert.equal(scope.nearestArrow([first,second],[],{x:20,y:41}),first);
 assert.equal(scope.nearestArrow([first,second],[],{x:20,y:44}),second);
 assert.equal(scope.nearestArrow([first,second],[],{x:90,y:65}),first);
 assert.equal(scope.nearestArrow([first],[],{x:39,y:41}),first);
 assert.equal(scope.nearestArrow([first,second],[],{x:55,y:18}),null);
 assert.equal(scope.nearestArrow([first,second],[{x:6,y:8,w:60,h:16,edge:first}],{x:17,y:16}),first);
}

// Busy overview routes still get separate lanes across shared gutters.
{
 const overview=[
  {id:'team',x:20,y:50,w:462,h:102},
  {id:'core',x:20,y:176,w:219,h:82},
  {id:'scripts',x:263,y:176,w:219,h:82}
 ];
 const boxes=overview.map(({id,...rect})=>({n:{id,path:id,kind:'folder',parent:root.id},...rect,alpha:1,summary:true}));
 const relations=[
  ...['call','import','reference'].map(kind=>({from:'team',to:'core',kind})),
  ...['call','import','reference'].map(kind=>({from:'scripts',to:'team',kind})),
  ...['call','import'].map(kind=>({from:'scripts',to:'core',kind}))
 ];
 for(let i=0;i<42;i++){
  const from='a'+i,to='b'+i,y=360+i*70;
  for(const [id,x] of [[from,0],[to,160]])boxes.push({n:{id,path:id,kind:'folder',parent:root.id},x,y,w:120,h:50,alpha:1,summary:true});
  relations.push({from,to,kind:'call'});
 }
 const layout={...sceneState(),
  ctx:{save(){},restore(){},setLineDash(pattern){assert.equal(pattern.length,0,'Imports also use continuous strokes');}},clamp:(v,min,max)=>Math.max(min,Math.min(max,v)),
  nodes:new Map([root,...boxes.map(b=>b.n)].map(n=>[n.id,n])),visible:boxes,root,data:{edges:relations},
  edgeMode:'all',selected:null,connectionView:null,verticalFiles:true,focus:{ids:new Set()},canvas:{dataset:{}},inScope:()=>true
 };
 vm.runInNewContext(source,layout);
 const drawn=[];
 layout.paintArrow=route=>drawn.push(route);
 layout.drawEdges(colors,true,false,0);
 assert.equal(drawn.length,relations.length);
 const reserved=layout.routeReservations();
 for(const route of drawn){
  for(let i=1;i<route.points.length;i++){
   assert.ok(reserved.sharedLength(route.points[i-1],route.points[i])<.001,'Distinct arrows must use separate lanes through the same gutter');
  }
  reserved.reserve({...route,endpoints:[]});
 }
 const crossing=layout.routeReservations();
 crossing.reserve({points:[[0,20],[60,20]],endpoints:[]});
 assert.equal(crossing.sharedLength([30,0],[30,50]),0,'A perpendicular crossing is allowed');
 assert.equal(crossing.sharedLength([20,20],[90,20]),40,'A shared parallel stretch is detected');

 const [start,obstacle,end]=[0,200,400].map(x=>({x,y:0,w:120,h:70}));
 const occupied=layout.routeReservations();
 for(const y of [-22,-17,-12,82,87,92])occupied.reserve({points:[[120,y],[400,y]],endpoints:[]});
 const clear=layout.routeBetween(start,end,[start,obstacle,end],{out:.5,in:.5,straight:true},false,occupied);
 assert.ok(clear.points.some(([,y])=>y<0||y>70),'A route can use a wider gutter to avoid a crowded card');

 // A newly visible box must not shift or recolor routes during the same zoom gesture.
 const initial=layout.drawEdges(colors,true,false,16).routes;
 const scale=1.35,dx=41,dy=-18;
 layout.camera={x:dx,y:dy,k:scale};
 layout.visible=boxes.slice(0,3).map(box=>({...box,x:box.x*scale+dx,y:box.y*scale+dy,w:box.w*scale,h:box.h*scale}));
 const moving=layout.drawEdges(colors,true,true,33);
 for(const edge of moving.routes){
  const before=initial.find(item=>item.key===edge.key);
  assert.equal(edge.color,before.color);
  assert.deepEqual(Array.from(edge.route.points,point=>[...point]),Array.from(before.route.points,([x,y])=>[x*scale+dx,y*scale+dy]));
 }
 const settled=layout.drawEdges(colors,true,false,50);
 assert.equal(settled.changing,true);
 const after=layout.drawEdges(colors,true,false,250);
 assert.equal(after.changing,false);
 assert.equal(after.routes.length,moving.routes.length);
 for(const edge of after.routes)assert.equal(edge.color,initial.find(item=>item.key===edge.key).color);
}

console.log(JSON.stringify({ok:true,scenarios:24,checks:['one-destination-head','horizontal-and-vertical-directions','separate-incoming-outgoing-ports','reciprocal-links','small-box-head-bounds','typed-link-projection-at-each-scale','dense-gutter-separation-with-crossings','wide-gutters-route-around-cards','distinct-stable-arrow-colors','hit-testing-unlabeled-rounded-arrows','routes-and-colors-stay-fixed-during-zoom']}));
