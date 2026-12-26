const http = require('http'), fs = require('fs'), path = require('path');
const { WebSocketServer } = require('ws');
const page = fs.readFileSync(path.join(__dirname, 'index.html'));
const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(page);
});
const rooms = new Map();
let nextId = 0;
const wss = new WebSocketServer({ server, maxPayload: 256 });
wss.on('connection', (ws, req) => {
  const code = new URL(req.url, 'http://x').searchParams.get('room') || '';
  if (!/^\d{1,4}$/.test(code)) return ws.close();
  const room = rooms.get(code) || new Set();
  rooms.set(code, room.add(ws));
  const id = 'p' + (++nextId);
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
      if (Array.isArray(v) && v.length === 4 && v.every(Number.isFinite)) send({ id, v });
    } catch (e) {}
  });
  ws.on('close', () => {
    room.delete(ws);
    send({ bye: id });
    if (!room.size) rooms.delete(code);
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
