const mongoose = require("mongoose");

const proofSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      default: "Ed25519Signature2020",
      trim: true,
    },

    created: {
      type: Date,
      required: true,
      default: Date.now,
    },

    verificationMethod: {
      type: String,
      required: true,
      trim: true,
    },

    proofPurpose: {
      type: String,
      required: true,
      default: "assertionMethod",
      trim: true,
    },

    proofValue: {
      type: String,
      required: true,
      trim: true,
    },
  },
  {
    _id: false,
  }
);

const credentialSchema = new mongoose.Schema(
  {
    /*
     * Unique identifier for the credential.
     *
     * Example:
     * vc:demo:550e8400-e29b-41d4-a716-446655440000
     */
    credentialId: {
      type: String,
      required: true,
      unique: true,
      index: true,
      trim: true,
    },

    /*
     * W3C Verifiable Credential context.
     */
    context: {
      type: [String],
      default: [
        "https://www.w3.org/2018/credentials/v1",
      ],
    },

    /*
     * Credential types.
     *
     * Example:
     * [
     *   "VerifiableCredential",
     *   "UniversityDegreeCredential"
     * ]
     */
    type: {
      type: [String],
      default: ["VerifiableCredential"],
    },

    /*
     * Application-level credential type.
     *
     * Example:
     * "UniversityDegreeCredential"
     */
    credentialType: {
      type: String,
      required: true,
      trim: true,
    },

    /*
     * User who issued the credential.
     */
    issuer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    /*
     * Student/user who owns the credential.
     */
    holder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    /*
     * DID of the issuer.
     */
    issuerDid: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },

    /*
     * DID of the holder.
     */
    holderDid: {
      type: String,
      required: true,
      index: true,
      trim: true,
    },

    /*
     * Claims contained in the credential.
     */
    subject: {
      name: {
        type: String,
        required: true,
        trim: true,
      },

      email: {
        type: String,
        required: true,
        lowercase: true,
        trim: true,
      },

      course: {
        type: String,
        required: true,
        trim: true,
      },

      university: {
        type: String,
        required: true,
        trim: true,
      },

      graduationYear: {
        type: String,
        required: true,
        trim: true,
      },
    },

    /*
     * Time when the credential was issued.
     */
    issuedAt: {
      type: Date,
      required: true,
      default: Date.now,
    },

    /*
     * Optional expiration date.
     */
    expiresAt: {
      type: Date,
      default: null,
    },

    /*
     * Current credential status.
     */
    status: {
      type: String,
      enum: ["active", "revoked", "expired"],
      default: "active",
      index: true,
    },

    /*
     * Revocation information.
     */
    revokedAt: {
      type: Date,
      default: null,
    },

    revocationReason: {
      type: String,
      default: null,
      trim: true,
    },

    /*
     * Cryptographic proof created by the issuer.
     */
    proof: {
      type: proofSchema,
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

/*
 * Useful indexes for holder wallet queries.
 */
credentialSchema.index({
  holder: 1,
  status: 1,
  createdAt: -1,
});

/*
 * Useful indexes for issuer credential management.
 */
credentialSchema.index({
  issuer: 1,
  status: 1,
  createdAt: -1,
});

module.exports = mongoose.model(
  "Credential",
  credentialSchema
);