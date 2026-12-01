import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

export const NVIDIA_COOKIE_NAME = 'inkscript_nvidia_key';

const globalForSecret = globalThis as unknown as {
  __inkscriptSessionSecret?: Buffer;
};

function getEncryptionKey(): Buffer {
  const envSecret = process.env.SESSION_SECRET;
  if (envSecret && envSecret.length >= 16) {
    return crypto.createHash('sha256').update(envSecret).digest();
  }
  if (!globalForSecret.__inkscriptSessionSecret) {
    globalForSecret.__inkscriptSessionSecret = crypto.randomBytes(32);
  }
  return globalForSecret.__inkscriptSessionSecret;
}

export function encryptSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function decryptSecret(payload: string): string | null {
  try {
    const parts = payload.split('.');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const data = Buffer.from(dataB64, 'base64url');

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function maskApiKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 10) return '••••••••';
  const prefix = trimmed.startsWith('nvapi-') ? 'nvapi-' : trimmed.slice(0, 4);
  const suffix = trimmed.slice(-4);
  return `${prefix}••••${suffix}`;
}

export async function getStoredNvidiaKey(): Promise<string | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(NVIDIA_COOKIE_NAME)?.value;
  if (!token) return null;
  return decryptSecret(token);
}

export function attachNvidiaKeyCookie(res: NextResponse, apiKey: string): void {
  const encrypted = encryptSecret(apiKey.trim());
  const maxAge = 60 * 60 * 24 * 7; // 7 days
  res.headers.append(
    'Set-Cookie',
    `${NVIDIA_COOKIE_NAME}=${encrypted}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearNvidiaKeyCookie(res: NextResponse): void {
  res.headers.append(
    'Set-Cookie',
    `${NVIDIA_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}
