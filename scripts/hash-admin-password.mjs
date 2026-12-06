import { hashPassword } from '../src/lib/server/admin-auth.js';

let password = process.env.ADMIN_PASSWORD;

if (!password) {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
}

if (!password) {
  console.error('Usage: ADMIN_PASSWORD=... npm run admin:hash');
  console.error('Interactive: read -s ADMIN_PASSWORD && export ADMIN_PASSWORD && npm run admin:hash');
  process.exit(1);
}

try {
  console.log(hashPassword(password));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
