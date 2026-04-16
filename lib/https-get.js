'use strict';

const tls = require('tls');

const USER_AGENT = 'HomeyAlpineLakes/1.0';

function httpsGet(hostname, path, callback) {
  let called = false;
  const done = (err, data) => {
    if (called) return;
    called = true;
    clearTimeout(timer);
    callback(err, data);
  };

  const timer = setTimeout(() => {
    if (socket) socket.destroy();
    done(new Error('HTTPS request timed out'));
  }, 30000);

  let socket;
  try {
    socket = tls.connect(443, hostname, { servername: hostname }, () => {
      const request = `GET ${path} HTTP/1.1\r\nHost: ${hostname}\r\nAccept: application/json\r\nUser-Agent: ${USER_AGENT}\r\nConnection: close\r\n\r\n`;
      socket.write(request);
    });
  } catch (e) {
    done(e);
    return;
  }

  let raw = Buffer.alloc(0);

  socket.on('data', (chunk) => {
    raw = Buffer.concat([raw, chunk]);
  });

  socket.on('end', () => {
    try {
      const text = raw.toString('utf8');
      const splitIdx = text.indexOf('\r\n\r\n');
      if (splitIdx === -1) {
        done(new Error('Invalid HTTP response'));
        return;
      }

      const headers = text.slice(0, splitIdx);
      let body = text.slice(splitIdx + 4);

      const statusLine = headers.split('\r\n')[0];
      const statusMatch = statusLine.match(/HTTP\/\d\.\d (\d{3})/);
      const status = statusMatch ? parseInt(statusMatch[1], 10) : 0;

      if (headers.toLowerCase().includes('transfer-encoding: chunked')) {
        body = decodeChunked(body);
      }

      if (status !== 200) {
        const err = new Error(`HTTP ${status || 'unknown'}: ${statusLine}`);
        err.status = status;
        err.body = body;
        done(err);
        return;
      }

      const json = JSON.parse(body);
      done(null, json);
    } catch (e) {
      done(new Error(`Parse error: ${e.message}`));
    }
  });

  socket.on('error', (err) => done(err));
}

function decodeChunked(raw) {
  let result = '';
  let pos = 0;
  while (pos < raw.length) {
    const lineEnd = raw.indexOf('\r\n', pos);
    if (lineEnd === -1) break;
    const sizeStr = raw.slice(pos, lineEnd).trim();
    const size = parseInt(sizeStr, 16);
    if (isNaN(size) || size === 0) break;
    const start = lineEnd + 2;
    result += raw.slice(start, start + size);
    pos = start + size + 2;
  }
  return result;
}

module.exports = httpsGet;
