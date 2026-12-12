import "server-only";
import { argon2 as cryptoArgon2, randomBytes, timingSafeEqual } from "node:crypto";

const ARGON2_VERSION = 19;
const DEFAULT_MEMORY_KIB = 65536;
const DEFAULT_PASSES = 3;
const DEFAULT_PARALLELISM = 1;
const DEFAULT_TAG_LENGTH = 32;
const DEFAULT_SALT_BYTES = 16;

// Safe operational parameter bounds to reject tampered or DoS-prone hash strings.
const MIN_MEMORY_KIB = 8192;
const MAX_MEMORY_KIB = 1048576;
const MIN_PASSES = 1;
const MAX_PASSES = 20;
const MIN_PARALLELISM = 1;
const MAX_PARALLELISM = 16;
const MIN_SALT_BYTES = 16;
const MIN_TAG_BYTES = 16;
const MAX_TAG_BYTES = 64;
export const MAX_PASSWORD_BYTES = 1024;

export interface PasswordHashParams {
  memoryKiB?: number;
  passes?: number;
  parallelism?: number;
  tagLength?: number;
}

interface ParsedPhcHash {
  memory: number;
  passes: number;
  parallelism: number;
  salt: Buffer;
  digest: Buffer;
}

function deriveArgon2id(options: {
  password: string;
  salt: Buffer;
  memory: number;
  passes: number;
  parallelism: number;
  tagLength: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    cryptoArgon2(
      "argon2id",
      {
        message: options.password,
        nonce: options.salt,
        memory: options.memory,
        passes: options.passes,
        parallelism: options.parallelism,
        tagLength: options.tagLength,
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function encodeBase64NoPad(buffer: Buffer): string {
  return buffer.toString("base64").replace(/=+$/g, "");
}

function decodeBase64NoPad(value: string): Buffer | null {
  if (!/^[A-Za-z0-9+/]+$/.test(value)) {
    return null;
  }
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  const decoded = Buffer.from(padded, "base64");
  if (encodeBase64NoPad(decoded) !== value) {
    return null;
  }
  return decoded;
}

/**
 * Parses and strictly validates an RFC 9106 / PHC-formatted Argon2id hash string:
 * `$argon2id$v=19$m=65536,t=3,p=1$<salt_b64>$<hash_b64>`
 */
export function parsePasswordHash(storedHash: string): ParsedPhcHash | null {
  if (!storedHash || typeof storedHash !== "string" || storedHash.length > 512) {
    return null;
  }

  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "") {
    return null;
  }

  const [, algorithm, versionPart, paramPart, saltB64, hashB64] = parts;
  if (algorithm !== "argon2id" || versionPart !== `v=${ARGON2_VERSION}`) {
    return null;
  }

  const paramMatch = /^m=(\d+),t=(\d+),p=(\d+)$/.exec(paramPart ?? "");
  if (!paramMatch) {
    return null;
  }

  const memory = Number(paramMatch[1]);
  const passes = Number(paramMatch[2]);
  const parallelism = Number(paramMatch[3]);

  if (
    !Number.isSafeInteger(memory) ||
    memory < MIN_MEMORY_KIB ||
    memory > MAX_MEMORY_KIB ||
    !Number.isSafeInteger(passes) ||
    passes < MIN_PASSES ||
    passes > MAX_PASSES ||
    !Number.isSafeInteger(parallelism) ||
    parallelism < MIN_PARALLELISM ||
    parallelism > MAX_PARALLELISM
  ) {
    return null;
  }

  const salt = decodeBase64NoPad(saltB64 ?? "");
  const digest = decodeBase64NoPad(hashB64 ?? "");

  if (
    !salt ||
    salt.length < MIN_SALT_BYTES ||
    !digest ||
    digest.length < MIN_TAG_BYTES ||
    digest.length > MAX_TAG_BYTES
  ) {
    return null;
  }

  return { memory, passes, parallelism, salt, digest };
}

/**
 * Asynchronously hashes a plaintext password using Node.js 24 native Argon2id
 * and encodes parameters, salt, and digest into a PHC-formatted string.
 */
export async function hashPassword(
  password: string,
  params: PasswordHashParams = {},
): Promise<string> {
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("Password must be a non-empty string.");
  }

  if (Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES) {
    throw new Error(`Password must not exceed ${MAX_PASSWORD_BYTES} bytes.`);
  }

  const memory = params.memoryKiB ?? DEFAULT_MEMORY_KIB;
  const passes = params.passes ?? DEFAULT_PASSES;
  const parallelism = params.parallelism ?? DEFAULT_PARALLELISM;
  const tagLength = params.tagLength ?? DEFAULT_TAG_LENGTH;

  if (
    memory < MIN_MEMORY_KIB ||
    memory > MAX_MEMORY_KIB ||
    passes < MIN_PASSES ||
    passes > MAX_PASSES ||
    parallelism < MIN_PARALLELISM ||
    parallelism > MAX_PARALLELISM ||
    tagLength < MIN_TAG_BYTES ||
    tagLength > MAX_TAG_BYTES
  ) {
    throw new Error("Argon2id parameters are outside supported safety bounds.");
  }

  const salt = randomBytes(DEFAULT_SALT_BYTES);
  const derivedKey = await deriveArgon2id({
    password,
    salt,
    memory,
    passes,
    parallelism,
    tagLength,
  });

  return `$argon2id$v=${ARGON2_VERSION}$m=${memory},t=${passes},p=${parallelism}$${encodeBase64NoPad(salt)}$${encodeBase64NoPad(derivedKey)}`;
}

/**
 * Verifies a plaintext password against a stored PHC Argon2id hash using constant-time comparison.
 * Malformed, empty, sentinel (e.g. LOCKED_NO_LOGIN_SET), or unsupported hashes safely return false.
 */
export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (
    typeof password !== "string" ||
    password.length === 0 ||
    Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES ||
    typeof storedHash !== "string"
  ) {
    return false;
  }

  const parsed = parsePasswordHash(storedHash);
  if (!parsed) {
    return false;
  }

  try {
    const derived = await deriveArgon2id({
      password,
      salt: parsed.salt,
      memory: parsed.memory,
      passes: parsed.passes,
      parallelism: parsed.parallelism,
      tagLength: parsed.digest.length,
    });

    if (derived.length !== parsed.digest.length) {
      return false;
    }

    return timingSafeEqual(derived, parsed.digest);
  } catch {
    return false;
  }
}
