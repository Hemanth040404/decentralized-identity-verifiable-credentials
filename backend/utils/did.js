const crypto = require("crypto");
const DID = require("../models/DID");

const {
  encryptPrivateKey,
  generateKeyPair,
} = require("./crypto");

/**
 * Create a DID for a user if one does not already exist.
 *
 * If an existing DID was created by an older/incomplete version
 * of the application and does not contain encrypted private-key
 * material, the DID is repaired by generating a new Ed25519
 * key pair.
 */
async function createOrRepairDid(userId) {
  if (!userId) {
    throw new Error("User ID is required to create a DID.");
  }

  let did = await DID.findOne({ user: userId }).select(
    "+encryptedPrivateKey"
  );

  /*
   * Existing DID
   */
  if (did) {
    /*
     * Do not automatically reactivate a DID that was deliberately
     * deactivated.
     */
    if (did.status === "deactivated") {
      throw new Error(
        "This DID has been deactivated and cannot be repaired."
      );
    }

    /*
     * Existing DID already has protected key material.
     */
    if (did.encryptedPrivateKey) {
      return {
        did,
        repaired: false,
      };
    }

    /*
     * Legacy/incomplete DID.
     *
     * Generate a fresh Ed25519 key pair and protect the
     * private key before storing it.
     */
    const keys = generateKeyPair();

    did.publicKey = keys.publicKey;

    did.encryptedPrivateKey =
      encryptPrivateKey(keys.privateKey);

    did.keyId = "key-1";
    did.status = "active";

    await did.save();

    return {
      did,
      repaired: true,
    };
  }

  /*
   * No DID exists yet.
   *
   * Generate a new Ed25519 key pair.
   */
  const keys = generateKeyPair();

  const newDid = `did:demo:${crypto.randomUUID()}`;

  did = await DID.create({
    user: userId,

    did: newDid,

    method: "did:demo",

    publicKey: keys.publicKey,

    encryptedPrivateKey:
      encryptPrivateKey(keys.privateKey),

    keyId: "key-1",

    status: "active",
  });

  return {
    did,
    repaired: false,
  };
}

module.exports = {
  createOrRepairDid,
};