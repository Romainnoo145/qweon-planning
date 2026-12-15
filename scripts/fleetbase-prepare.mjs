import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = path.join(root, 'data/fleetbase');
mkdirSync(path.join(data, 'runtime'), { recursive: true, mode: 0o700 });
const dockerConfig = process.env.DOCKER_CONFIG || '/tmp/qweon-docker-public';
if (!existsSync(path.join(data,'current/index.html'))) throw new Error('Bouw eerst de Qweon-frontend met npm run build:ui.');

const hasApiEnvironment = existsSync(path.join(data, 'api.env'));
const hasDatabaseEnvironment = existsSync(path.join(data, 'database.env'));
if (hasApiEnvironment !== hasDatabaseEnvironment) throw new Error('One private environment file is missing; restore it from backup. Credentials were not changed.');
if (!hasApiEnvironment) {
  const volumes = execFileSync('docker', ['--config', dockerConfig, 'volume', 'ls', '--filter', 'name=^qweon-fleetbase_database$', '--format', '{{.Name}}'], { timeout: 15_000 }).toString().trim();
  if (volumes) throw new Error('An existing Fleetbase database was found without its private configuration. Restore the environment files from backup.');
  const dbPassword = randomBytes(32).toString('hex');
  const env = {
    APP_NAME: 'Qweon', APP_ENV: 'local', ENVIRONMENT: 'development', APP_DEBUG: 'false',
    APP_KEY: `base64:${randomBytes(32).toString('base64')}`,
    APP_URL: 'http://localhost:8000', CONSOLE_HOST: 'http://localhost:5175',
    DATABASE_URL: `mysql://root:${dbPassword}@database/fleetbase`,
    DB_CONNECTION: 'mysql', DB_HOST: 'database', DB_PORT: '3306', DB_DATABASE: 'fleetbase', DB_USERNAME: 'root', DB_PASSWORD: dbPassword,
    QUEUE_CONNECTION: 'redis', CACHE_DRIVER: 'redis', CACHE_PATH: '/fleetbase/api/storage/framework/cache',
    CACHE_URL: 'tcp://cache', REDIS_URL: 'tcp://cache', REDIS_HOST: 'cache',
    SESSION_DOMAIN: 'localhost', SESSION_DRIVER: 'file', FRONTEND_HOSTS: 'http://localhost:5175',
    BROADCAST_DRIVER: 'socketcluster', SOCKETCLUSTER_HOST: 'socket', SOCKETCLUSTER_PORT: '8000', SOCKETCLUSTER_SECURE: 'false',
    MAIL_MAILER: 'log', MAIL_FROM_ADDRESS: 'noreply@qweon.invalid', MAIL_FROM_NAME: 'Qweon',
    FILESYSTEM_DRIVER: 'public', LOG_CHANNEL: 'daily', REGISTRY_HOST: 'https://registry.fleetbase.io',
    REGISTRY_PREINSTALLED_EXTENSIONS: 'true', OSRM_HOST: 'https://router.project-osrm.org',
  };
  writeFileSync(path.join(data, 'api.env'), Object.entries(env).map(([k,v]) => `${k}=${v}`).join('\n') + '\n', { mode: 0o600 });
  writeFileSync(path.join(data, 'database.env'), `MYSQL_DATABASE=fleetbase\nMYSQL_ROOT_PASSWORD=${dbPassword}\nMYSQL_ROOT_HOST=%\n`, { mode: 0o600 });
}
if (!existsSync(path.join(data, 'database.env'))) throw new Error('Database environment is missing; restore it from backup.');
console.log('Fleetbase runtime prepared. Existing database credentials retained; no secrets printed.');
