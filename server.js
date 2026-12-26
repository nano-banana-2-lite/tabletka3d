const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const server = http.createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(page); });
const rooms = new Map(); let nextId = 0;
function getRoom(code){if(!rooms.has(code))rooms.set(code,{clients:new Set(),trees:new Map(),blocks:[],wood:new Map(),nextBlock:0});return rooms.get(code)}
const wss = new WebSocketServer({server,maxPayload:2048});
wss.on('connection',(ws,req)=>{
 const code=new URL(req.url,'http://x').searchParams.get('room')||'';if(!/^\d{1,4}$/.test(code))return ws.close();
 const room=getRoom(code);room.clients.add(ws);const id='p'+(++nextId);room.wood.set(ws,0);
 const send=(target,msg)=>{if(target.readyState===1&&target.bufferedAmount<8192)target.send(JSON.stringify(msg))};
 const broadcast=msg=>{for(const other of room.clients)send(other,msg)};
 send(ws,{type:'world',playerId:id,trees:Object.fromEntries(room.trees),blocks:room.blocks,wood:room.wood.get(ws)});
 ws.on('pong',()=>{ws.alive=true});ws.on('error',()=>{});
 ws.on('message',data=>{try{const msg=JSON.parse(data.toString());
  if(msg&&msg.type==='pos'&&Array.isArray(msg.v)&&msg.v.length===4&&msg.v.every(Number.isFinite)&&msg.v.every(n=>Math.abs(n)<1000)){for(const other of room.clients)if(other!==ws)send(other,{type:'pos',id,v:msg.v})}
  if(msg&&msg.type==='treeHit'&&typeof msg.treeId==='string'&&/^t\d{1,3}$/.test(msg.treeId)){
   const state=room.trees.get(msg.treeId)||{phase:'standing',hits:0};if(state.phase==='chopped')return;state.hits++;
   if(state.phase==='standing'&&state.hits>=4)state.phase='fallen';else if(state.phase==='fallen'&&state.hits>=6){state.phase='chopped';const total=(room.wood.get(ws)||0)+4;room.wood.set(ws,total);send(ws,{type:'inventory',id,wood:total})}
   room.trees.set(msg.treeId,state);broadcast({type:'treeState',treeId:msg.treeId,state});
  }
  if(msg&&msg.type==='blockPlace'&&msg.block){const {x,y,z}=msg.block;if(![x,y,z].every(Number.isFinite)||Math.abs(x)>90||Math.abs(y)>40||Math.abs(z)>90)return;const total=room.wood.get(ws)||0;if(total<2){send(ws,{type:'inventory',id,wood:total});return}const block={id:'b'+(++room.nextBlock),x,y,z};room.wood.set(ws,total-2);room.blocks.push(block);send(ws,{type:'inventory',id,wood:total-2});broadcast({type:'blockAdded',block})}
 }catch(e){}});
 ws.on('close',()=>{room.clients.delete(ws);room.wood.delete(ws);broadcast({type:'bye',id});if(!room.clients.size)rooms.delete(code)});
});
setInterval(()=>{for(const ws of wss.clients){if(!ws.alive){ws.terminate();continue}ws.alive=false;ws.ping()}},30000);
server.listen(process.env.PORT||3000,()=>console.log('Игра запущена'));
