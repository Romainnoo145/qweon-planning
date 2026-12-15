// Diensten starten en stoppen voor een lokale Qweon-stack (e2e-test en demo).
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';

/** Faalt met een duidelijke melding als een van de poorten op 127.0.0.1 al in gebruik is. */
export async function assertPortsFree(ports) {
  const busy = [];
  for (const [name, port] of Object.entries(ports)) {
    const free = await new Promise((resolve) => {
      const server = createServer();
      server.once('error', () => resolve(false));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
    if (!free) busy.push(`${port} (${name})`);
  }
  if (busy.length) throw new Error(`Poort al in gebruik: ${busy.join(', ')}`);
}

/** Voert een commando uit en wacht; faalt bij een exitcode ongelijk aan 0. */
export function run(command, args, options) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'inherit', ...options });
    child.on('error', reject);
    child.on('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${command} ${args[0] ?? ''} stopte met ${code}`)),
    );
  });
}

/** Wacht tot `url` 2xx geeft, of faalt na `timeoutMs`. */
export async function waitFor(name, url, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Nog niet klaar.
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error(`${name} kwam niet op binnen ${timeoutMs / 1000} s (${url})`);
}

/**
 * Houdt achtergronddiensten bij. `start` zet de uitvoer met een voorvoegsel op de console
 * (`quiet` onderdrukt dat), `stopAll` stopt alles wat nog draait.
 */
export function createServices() {
  let stopping = false;
  const children = [];

  function start(name, command, args, { quiet = false, ...options } = {}) {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'], ...options });
    const prefix = (chunk) => {
      if (quiet) return;
      chunk
        .toString()
        .split('\n')
        .filter(Boolean)
        .forEach((line) => process.stdout.write(`[${name}] ${line}\n`));
    };
    child.stdout.on('data', prefix);
    child.stderr.on('data', prefix);
    child.on('exit', (code, signal) => {
      if (!stopping) process.stdout.write(`[${name}] gestopt (${code ?? signal})\n`);
    });
    children.push(child);
    return child;
  }

  function stopAll() {
    stopping = true;
    for (const child of children) {
      if (child.exitCode === null) child.kill('SIGTERM');
    }
  }

  return { start, stopAll };
}
