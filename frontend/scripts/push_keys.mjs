// Makes the VAPID key pair notifications are signed with, for Vercel.
//
//   node scripts/push_keys.mjs
//
// Prints two lines to paste into the Vercel project's environment variables
// (Production): VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY. Run it once. Changing
// the pair later cuts off every reader who turned notifications on - their
// browsers hold the old public key - so keep the private key only in Vercel
// and do not make a new pair unless the old one leaked.

import { createECDH } from 'node:crypto';

const ecdh = createECDH('prime256v1');
ecdh.generateKeys();
console.log(`VAPID_PUBLIC_KEY=${ecdh.getPublicKey().toString('base64url')}`);
// A private key with leading zero bytes comes back short; it must be 32.
const priv = ecdh.getPrivateKey();
console.log(`VAPID_PRIVATE_KEY=${Buffer.concat([Buffer.alloc(32 - priv.length), priv]).toString('base64url')}`);
