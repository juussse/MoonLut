// Conexión en tiempo real con reconexión automática y reloj sincronizado con el servidor.
export class Net {
  constructor({ onMessage, onStatus }) {
    this.onMessage = onMessage;
    this.onStatus = onStatus || (() => {});
    this.offset = 0; // serverNow = Date.now() + offset
    this.rtt = 100;
    this.ws = null;
    this.retry = 0;
    this.closedByUs = false;
    this.onOpen = null;
  }

  connect() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this.ws = ws;
    this.onStatus('connecting');
    ws.onopen = () => {
      this.retry = 0;
      this.onStatus('open');
      this.ping();
      if (this.onOpen) this.onOpen();
    };
    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'pong') {
        const now = Date.now();
        const rtt = now - m.c;
        this.rtt = this.rtt * 0.7 + rtt * 0.3;
        const off = m.n + rtt / 2 - now;
        this.offset = this.offsetSet ? this.offset * 0.8 + off * 0.2 : off;
        this.offsetSet = true;
        return;
      }
      if (m.t === 'room' && !this.offsetSet && m.now) this.offset = m.now - Date.now();
      this.onMessage(m);
    };
    ws.onclose = () => {
      this.onStatus('closed');
      if (this.closedByUs) return;
      const wait = Math.min(8000, 600 * 2 ** this.retry++);
      setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => {};
    clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => this.ping(), 5000);
  }

  ping() { this.send({ t: 'ping', c: Date.now() }); }

  send(o) {
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(o)); return true; }
    return false;
  }

  close() { this.closedByUs = true; clearInterval(this.pingTimer); try { this.ws.close(); } catch {} }

  serverNow() { return Date.now() + this.offset; }
}
