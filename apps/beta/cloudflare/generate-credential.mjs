// Only run in your own private terminal. Do not send outputs to Git or chat.
import { randomBytes,createHmac } from 'node:crypto';
const pass=randomBytes(24).toString('hex'), key=randomBytes(32), mac=createHmac('sha256',key).update(pass).digest('hex');
console.log('Test password (keep private): '+pass);
console.log('BETA_AUTH_KEY (Cloudflare secret): '+key.toString('hex'));
console.log('BETA_AUTH_MAC (Cloudflare secret): '+mac);
