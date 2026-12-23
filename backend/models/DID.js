const mongoose = require("mongoose");

const didSchema = new mongoose.Schema(
  {
    // One DID per user
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    // Decentralized Identifier
    // Example: did:demo:550e8400-e29b-41d4-a716-446655440000
    did: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    // DID method
    method: {
      type: String,
      required: true,
      default: "did:demo",
      trim: true,
    },

    // Public key used to verify signatures
    publicKey: {
      type: String,
      required: true,
      trim: true,
    },

    // Encrypted private key.
    // select:false prevents it from being returned by normal queries.
    encryptedPrivateKey: {
      type: String,
      required: false,
      select: false,
    },

    // Identifier for the verification key
    keyId: {
      type: String,
      required: true,
      default: "key-1",
      trim: true,
    },

    // DID lifecycle status
    status: {
      type: String,
      enum: ["active", "deactivated"],
      default: "active",
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("DID", didSchema);