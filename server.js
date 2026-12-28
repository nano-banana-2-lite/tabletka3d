const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page);
});
const rooms = new Map();
const seeds = new Map();
const history = new Map(); // что уже сделано в комнате, для тех, кто зашёл позже
let nextId = 0;
const wss = new WebSocketServer({ server, maxPayload: 256 });
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  const code = q.get('room') || '';
  if (!/^\d{1,4}$/.test(code)) return ws.close();
  const room = rooms.get(code) || new Set();
  rooms.set(code, room.add(ws));
  const id = 'p' + (++nextId);
  const log = history.get(code) || [];
  history.set(code, log);
  if (!seeds.has(code)) seeds.set(code, parseInt(q.get('seed'), 10) || 1);
  ws.name = (q.get('name') || '').slice(0, 16);
  ws.send(JSON.stringify({ hist: log, seed: seeds.get(code) }));
  const send = msg => {
    const text = JSON.stringify(msg);
    for (const other of room) if (other !== ws && other.readyState === 1 && other.bufferedAmount < 4096) other.send(text);
  };
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', data => {
    try {
      const v = JSON.parse(data);
      if (Array.isArray(v) && v.length === 6 && v.every(Number.isFinite)) { ws.pos = v; return send({ id, v, n: ws.name }); }
      const src = v.e;
      if (!['hit', 'take', 'drop', 'block', 'pick', 'bench', 'smash', 'toss', 'grab', 'fish', 'snow'].includes(src.t) || log.length >= 20000) return;
      const e = { t: src.t, p: id };
      for (const k of ['i', 'x', 'y', 'z', 'ry', 'v', 'd', 'k']) if (Number.isFinite(src[k])) e[k] = src[k];
      if (e.t === 'take') ws.held = e.i;
      if (e.t === 'drop') ws.held = undefined;
      if (e.t !== 'snow') log.push(e);
      send({ e });
    } catch (e) {}
  });
  ws.on('close', () => {
    room.delete(ws);
    if (ws.held !== undefined && ws.pos) { // вышел с деревом в руках: оставляем его на месте
      const [x, y, z, ry] = ws.pos, e = { t: 'drop', p: id, i: ws.held, x, y, z, ry };
      log.push(e);
      send({ e });
    }
    send({ bye: id });
    if (!room.size) { rooms.delete(code); history.delete(code); seeds.delete(code); }
  });
});
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.alive) { ws.terminate(); continue; }
    ws.alive = false;
    ws.ping();
  }
}, 30000);
server.listen(process.env.PORT || 3000, () => console.log('Игра запущена'));
