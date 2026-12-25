// Fingerprint / face unlock, using the phone's own lock (WebAuthn). The app never sees the fingerprint.
// It is only a faster way past the PIN on THIS phone: the PIN always keeps working, and nothing goes to a server.
// Note: whoever can open the phone's screen lock can also pass this. That is how the phone works.
import { getMeta, setMeta } from './db.js';

const KEY = 'bio'; // meta row, never part of a backup: it only means something on this phone
const random = (n) => crypto.getRandomValues(new Uint8Array(n));
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function bioSupported() {
  try {
    return !!(window.PublicKeyCredential && await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch { return false; }
}
export const bioSaved = async () => (await getMeta(KEY)) || null;

// Asks the phone for a fingerprint once and remembers which key it made. false = not turned on.
export async function bioEnroll(appName) {
  try {
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: random(32),
      rp: { name: appName },
      user: { id: random(16), name: 'owner', displayName: appName },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
      attestation: 'none',
      timeout: 60000,
    } });
    if (!cred) return false;
    await setMeta(KEY, b64(cred.rawId));
    return true;
  } catch { return false; }
}
export const bioForget = () => setMeta(KEY, null);

// true only when the phone says the person was checked (fingerprint, face or screen lock).
export async function bioVerify() {
  const id = await bioSaved();
  if (!id) return false;
  try {
    const got = await navigator.credentials.get({ publicKey: {
      challenge: random(32),
      allowCredentials: [{ type: 'public-key', id: unb64(id), transports: ['internal'] }],
      userVerification: 'required',
      timeout: 60000,
    } });
    return !!(new Uint8Array(got.response.authenticatorData)[32] & 0x04); // "user verified" flag
  } catch { return false; } // cancelled, or the key was removed from the phone
}
