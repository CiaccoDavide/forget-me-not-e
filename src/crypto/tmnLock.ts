/**
 * Passphrase-encrypted fenced blocks (`tmn-lock`).
 * Payload is base64(JSON) with PBKDF2 + AES-GCM; keys never leave the device.
 */

const FENCE_RE =
  /```tmn-lock\s*\n([\s\S]*?)```/gi;
const PLACEHOLDER = "[encrypted block]";

export type LockEnvelope = {
  v: 1;
  alg: "AES-GCM";
  kdf: "PBKDF2";
  iter: number;
  salt: string;
  iv: string;
  ct: string;
};

function b64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function bytesFromB64(b64: string): Uint8Array {
  const binary = atob(b64.trim());
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number,
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function stripLockFencesForIndex(markdown: string): string {
  return markdown.replace(FENCE_RE, () => `\n\`\`\`\n${PLACEHOLDER}\n\`\`\`\n`);
}

export function parseLockEnvelope(raw: string): LockEnvelope | null {
  try {
    const parsed = JSON.parse(raw.trim()) as LockEnvelope;
    if (
      parsed?.v !== 1 ||
      parsed.alg !== "AES-GCM" ||
      !parsed.salt ||
      !parsed.iv ||
      !parsed.ct
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function encryptLockBlock(
  plaintext: string,
  passphrase: string,
): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iter = 210_000;
  const key = await deriveKey(passphrase, salt, iter);
  const enc = new TextEncoder();
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    enc.encode(plaintext),
  );
  const envelope: LockEnvelope = {
    v: 1,
    alg: "AES-GCM",
    kdf: "PBKDF2",
    iter,
    salt: b64FromBytes(salt),
    iv: b64FromBytes(iv),
    ct: b64FromBytes(new Uint8Array(ct)),
  };
  return `\`\`\`tmn-lock\n${JSON.stringify(envelope)}\n\`\`\``;
}

export async function decryptLockEnvelope(
  envelope: LockEnvelope,
  passphrase: string,
): Promise<string> {
  const salt = bytesFromB64(envelope.salt);
  const iv = bytesFromB64(envelope.iv);
  const ct = bytesFromB64(envelope.ct);
  const key = await deriveKey(passphrase, salt, envelope.iter || 210_000);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    ct as BufferSource,
  );
  return new TextDecoder().decode(plain);
}

/** Empty lock fence ready for the user to encrypt via UI (or replace body). */
export function emptyLockFenceStub(): string {
  return "```tmn-lock\n{\"v\":1,\"alg\":\"AES-GCM\",\"kdf\":\"PBKDF2\",\"iter\":210000,\"salt\":\"\",\"iv\":\"\",\"ct\":\"\"}\n```\n";
}

export function isEmptyLockEnvelope(env: LockEnvelope): boolean {
  return !env.salt || !env.iv || !env.ct;
}

export type LockSegment =
  | { kind: "md"; text: string }
  | { kind: "lock"; raw: string; envelope: LockEnvelope | null };

/** Split markdown into plaintext chunks and tmn-lock fences. */
export function splitLockBlocks(markdown: string): LockSegment[] {
  const re = /```tmn-lock\s*\n([\s\S]*?)```/gi;
  const out: LockSegment[] = [];
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(markdown))) {
    if (match.index > last) {
      out.push({ kind: "md", text: markdown.slice(last, match.index) });
    }
    const raw = match[1] ?? "";
    out.push({ kind: "lock", raw, envelope: parseLockEnvelope(raw) });
    last = match.index + match[0].length;
  }
  if (last < markdown.length) {
    out.push({ kind: "md", text: markdown.slice(last) });
  }
  if (out.length === 0) out.push({ kind: "md", text: markdown });
  return out;
}
