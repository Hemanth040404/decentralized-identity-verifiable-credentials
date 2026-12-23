const crypto = require("crypto");

/**
 * Canonical JSON serialization.
 *
 * Objects are sorted by key so that the same logical
 * credential always produces the same byte representation
 * before signing/verifying.
 */
function canonicalize(value) {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map(canonicalize).join(",")}]`;
  }

  return `{${Object.keys(value)
    .sort()
    .map(
      (key) =>
        `${JSON.stringify(key)}:${canonicalize(value[key])}`
    )
    .join(",")}}`;
}

/**
 * Get the dedicated secret used to encrypt private keys.
 *
 * IMPORTANT:
 * This must NOT fall back to the MongoDB connection string.
 */
function encryptionKey() {
  const secret = process.env.KEY_ENCRYPTION_SECRET;

  if (!secret) {
    throw new Error(
      "KEY_ENCRYPTION_SECRET is not configured."
    );
  }

  if (secret.length < 32) {
    throw new Error(
      "KEY_ENCRYPTION_SECRET must contain at least 32 characters."
    );
  }

  return crypto
    .createHash("sha256")
    .update(secret, "utf8")
    .digest();
}

/**
 * Encrypt an Ed25519 private key using AES-256-GCM.
 *
 * Stored format:
 *
 * base64url(iv).base64url(authTag).base64url(ciphertext)
 */
function encryptPrivateKey(privateKey) {
  if (!privateKey) {
    throw new Error("Private key is required for encryption.");
  }

  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    encryptionKey(),
    iv
  );

  const ciphertext = Buffer.concat([
    cipher.update(privateKey, "utf8"),
    cipher.final(),
  ]);

  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/**
 * Decrypt an encrypted private key.
 */
function decryptPrivateKey(encryptedValue) {
  if (
    typeof encryptedValue !== "string" ||
    !encryptedValue
  ) {
    throw new Error(
      "Encrypted private key is missing."
    );
  }

  const parts = encryptedValue.split(".");

  if (parts.length !== 3) {
    throw new Error(
      "Invalid encrypted private key format."
    );
  }

  const [
    ivValue,
    tagValue,
    ciphertextValue,
  ] = parts;

  try {
    const iv = Buffer.from(ivValue, "base64url");
    const authTag = Buffer.from(
      tagValue,
      "base64url"
    );
    const ciphertext = Buffer.from(
      ciphertextValue,
      "base64url"
    );

    if (iv.length !== 12) {
      throw new Error("Invalid encryption IV.");
    }

    if (authTag.length !== 16) {
      throw new Error("Invalid encryption authentication tag.");
    }

    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      encryptionKey(),
      iv
    );

    decipher.setAuthTag(authTag);

    const plaintext = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);

    return plaintext.toString("utf8");
  } catch (error) {
    throw new Error(
      "Unable to decrypt private key. The key may be corrupted or the encryption secret may be incorrect."
    );
  }
}

/**
 * Generate an Ed25519 signing key pair.
 */
function generateKeyPair() {
  return crypto.generateKeyPairSync("ed25519", {
    publicKeyEncoding: {
      type: "spki",
      format: "pem",
    },

    privateKeyEncoding: {
      type: "pkcs8",
      format: "pem",
    },
  });
}

/**
 * Sign canonicalized data using an Ed25519 private key.
 */
function signCanonical(value, privateKey) {
  if (!privateKey) {
    throw new Error(
      "Private key is required for signing."
    );
  }

  const canonicalData = canonicalize(value);

  return crypto
    .sign(
      null,
      Buffer.from(canonicalData, "utf8"),
      privateKey
    )
    .toString("base64url");
}

/**
 * Verify an Ed25519 signature against canonicalized data.
 */
function verifyCanonical(
  value,
  proofValue,
  publicKey
) {
  if (!proofValue || !publicKey) {
    return false;
  }

  try {
    const canonicalData = canonicalize(value);

    return crypto.verify(
      null,
      Buffer.from(canonicalData, "utf8"),
      publicKey,
      Buffer.from(proofValue, "base64url")
    );
  } catch (error) {
    return false;
  }
}

/**
 * Create a simplified DID Document representation.
 *
 * This is a project-level representation for our prototype.
 */
function toDidDocument(did) {
  if (!did) {
    throw new Error("DID record is required.");
  }

  const verificationMethod =
    `${did.did}#${did.keyId || "key-1"}`;

  return {
    id: did.did,
    method: did.method,
    status: did.status,

    verificationMethod,

    publicKey: did.publicKey,

    createdAt: did.createdAt,
  };
}

module.exports = {
  canonicalize,
  encryptPrivateKey,
  decryptPrivateKey,
  generateKeyPair,
  signCanonical,
  verifyCanonical,
  toDidDocument,
};