// Minimale SMTP-vanger voor de e2e-test (alleen lokaal, alleen 127.0.0.1): de API verstuurt mail
// echt via SMTP (MAIL_MODE=smtp, zonder STARTTLS), deze server vangt ze op en bewaart ze in het
// geheugen. De test haalt de uitnodigingslink eruit via HTTP (GET /messages?to=...).
// Geen afhankelijkheden: SMTP is een eenvoudig tekstprotocol (RFC 5321, alleen wat de API gebruikt).
import { createServer as createHttp } from 'node:http';
import { createServer as createTcp } from 'node:net';

const SMTP_PORT = Number(process.env.MAIL_CATCHER_SMTP_PORT ?? 2525);
const HTTP_PORT = Number(process.env.MAIL_CATCHER_HTTP_PORT ?? 2526);
const HOST = '127.0.0.1';
const MAX_MESSAGE = 256 * 1024;

/** @type {Array<{to: string[], raw: string}>} */
const messages = [];

createTcp((socket) => {
  socket.setEncoding('utf8');
  let buffer = '';
  let inData = false;
  let data = '';
  /** @type {string[]} */
  let rcpt = [];
  const reply = (line) => socket.write(`${line}\r\n`);
  reply('220 qweon-mail-catcher');
  socket.on('data', (chunk) => {
    buffer += chunk;
    let index;
    while ((index = buffer.indexOf('\r\n')) !== -1) {
      const line = buffer.slice(0, index);
      buffer = buffer.slice(index + 2);
      if (inData) {
        if (line === '.') {
          inData = false;
          messages.push({ to: rcpt, raw: data });
          data = '';
          rcpt = [];
          reply('250 opgeslagen');
        } else if (data.length < MAX_MESSAGE) {
          data += `${line.startsWith('..') ? line.slice(1) : line}\n`;
        }
        continue;
      }
      const command = line.slice(0, 4).toUpperCase();
      if (command === 'EHLO' || command === 'HELO') reply('250 qweon-mail-catcher');
      else if (command === 'MAIL') reply('250 ok');
      else if (command === 'RCPT') {
        rcpt.push(line.replace(/^RCPT TO:\s*<?([^>]*)>?.*$/i, '$1').toLowerCase());
        reply('250 ok');
      } else if (command === 'DATA') {
        inData = true;
        reply('354 einde met <CRLF>.<CRLF>');
      } else if (command === 'RSET') {
        rcpt = [];
        reply('250 ok');
      } else if (command === 'NOOP') reply('250 ok');
      else if (command === 'QUIT') {
        reply('221 tot ziens');
        socket.end();
      } else reply('502 niet ondersteund');
    }
  });
  socket.on('error', () => socket.destroy());
}).listen(SMTP_PORT, HOST);

createHttp((request, response) => {
  const url = new URL(request.url ?? '/', `http://${HOST}`);
  if (request.method === 'GET' && url.pathname === '/messages') {
    const to = url.searchParams.get('to')?.toLowerCase();
    const found = to ? messages.filter((message) => message.to.includes(to)) : messages;
    response.writeHead(200, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(found));
    return;
  }
  if (request.method === 'GET' && url.pathname === '/health') {
    response.writeHead(200);
    response.end('ok');
    return;
  }
  response.writeHead(404);
  response.end();
}).listen(HTTP_PORT, HOST, () => {
  process.stdout.write(`mail-catcher smtp ${HOST}:${SMTP_PORT} http ${HOST}:${HTTP_PORT}\n`);
});
