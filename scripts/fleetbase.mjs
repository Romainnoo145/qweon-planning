import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const command = process.argv[2] || 'up';
if (!['up', 'stop', 'ps'].includes(command)) throw new Error('Use up, stop, or ps.');
if (command === 'up') {
  const prepared = spawnSync(process.execPath, ['scripts/fleetbase-prepare.mjs'], { cwd: root, stdio: 'inherit' });
  if (prepared.error) throw prepared.error;
  if (prepared.status !== 0) process.exit(prepared.status || 1);
}
const args = ['--config', process.env.DOCKER_CONFIG || '/tmp/qweon-docker-public', 'compose', '-f', 'deployment/fleetbase/compose.yaml', command];
if (command === 'up') args.push('-d');
const result = spawnSync('docker', args, { cwd: root, stdio: 'inherit' });
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status || 1);
if (command === 'up') console.log('Qweon / Fleetbase: http://localhost:5175');
