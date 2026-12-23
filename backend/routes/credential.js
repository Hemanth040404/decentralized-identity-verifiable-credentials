const express = require("express");
const crypto = require("crypto");
const mongoose = require("mongoose");

const Credential = require("../models/Credential");
const DID = require("../models/DID");
const User = require("../models/User");

const {
  authenticate,
  allowRoles,
} = require("../middleware/auth");

const {
  createOrRepairDid,
} = require("../utils/did");

const {
  decryptPrivateKey,
  signCanonical,
} = require("../utils/crypto");

const {
  credentialPayload,
  isExpired,
} = require("../utils/credential");

const router = express.Router();

/**
 * Update the stored status if an active credential
 * has passed its expiration date.
 *
 * Revoked credentials are never changed back to expired.
 */
async function currentStatus(credential) {
  if (
    credential.status === "active" &&
    isExpired(credential)
  ) {
    credential.status = "expired";
    await credential.save();
  }

  return credential.status;
}

/**
 * Find the issuer's DID and make sure protected
 * signing-key material exists.
 */
async function issuerSigningDid(issuerId) {
  let did = await DID.findOne({
    user: issuerId,
  }).select("+encryptedPrivateKey");

  if (!did) {
    return null;
  }

  if (!did.encryptedPrivateKey) {
    const result = await createOrRepairDid(
      issuerId
    );

    did = result.did;
  }

  return did;
}

/**
 * Validate a credential expiration date.
 */
function parseExpiration(value) {
  if (!value) {
    return null;
  }

  const expiration = new Date(value);

  if (Number.isNaN(expiration.getTime())) {
    throw new Error(
      "Expiry date is invalid."
    );
  }

  if (expiration <= new Date()) {
    throw new Error(
      "Expiry date must be in the future."
    );
  }

  return expiration;
}

/**
 * POST /api/credentials/issue
 *
 * Issuer creates and cryptographically signs
 * a Verifiable Credential for a holder.
 */
router.post(
  "/issue",
  authenticate,
  allowRoles("issuer"),
  async (req, res) => {
    try {
      const studentEmail = String(
        req.body?.studentEmail || ""
      )
        .trim()
        .toLowerCase();

      const credentialType = String(
        req.body?.credentialType ||
          "UniversityDegreeCredential"
      ).trim();

      const course = String(
        req.body?.course || ""
      ).trim();

      const university = String(
        req.body?.university || ""
      ).trim();

      const graduationYear = String(
        req.body?.graduationYear || ""
      ).trim();

      const expiration = parseExpiration(
        req.body?.expiresAt
      );

      /*
       * Required fields.
       */
      if (
        !studentEmail ||
        !course ||
        !university ||
        !graduationYear
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Student email, course, university and graduation year are required",
        });
      }

      /*
       * Basic length validation.
       */
      if (credentialType.length > 100) {
        return res.status(400).json({
          success: false,
          message:
            "Credential type is too long",
        });
      }

      if (course.length > 200) {
        return res.status(400).json({
          success: false,
          message:
            "Course name is too long",
        });
      }

      if (university.length > 200) {
        return res.status(400).json({
          success: false,
          message:
            "University name is too long",
        });
      }

      /*
       * Find the student.
       */
      const holder = await User.findOne({
        email: studentEmail,
        role: "holder",
      });

      if (!holder) {
        return res.status(404).json({
          success: false,
          message:
            "No holder account was found for this student email",
        });
      }

      /*
       * Find issuer DID and protected private key.
       */
      const issuerDid =
        await issuerSigningDid(
          req.user._id
        );

      if (!issuerDid) {
        return res.status(409).json({
          success: false,
          message:
            "Create an issuer DID before issuing a credential",
        });
      }

      if (
        issuerDid.status !== "active"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "The issuer DID is not active",
        });
      }

      if (
        !issuerDid.encryptedPrivateKey
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Issuer signing key material is unavailable",
        });
      }

      /*
       * Find holder DID.
       */
      const holderDid = await DID.findOne({
        user: holder._id,
      });

      if (!holderDid) {
        return res.status(409).json({
          success: false,
          message:
            "The holder must create a DID before a credential can be issued",
        });
      }

      if (
        holderDid.status !== "active"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "The holder DID is not active",
        });
      }

      /*
       * The issued credential is constructed without
       * the proof first.
       */
      const issuedAt = new Date();

      const unsignedCredential = {
        credentialId:
          `urn:uuid:${crypto.randomUUID()}`,

        context: [
          "https://www.w3.org/2018/credentials/v1",
        ],

        type: [
          "VerifiableCredential",
          credentialType,
        ],

        credentialType,

        issuer: req.user._id,

        holder: holder._id,

        issuerDid: issuerDid.did,

        holderDid: holderDid.did,

        /*
         * The holder's registered identity is the
         * source of truth for name/email.
         */
        subject: {
          name: holder.name,

          email: holder.email,

          course,

          university,

          graduationYear,
        },

        issuedAt,

        expiresAt: expiration,
      };

      /*
       * Decrypt the issuer's private signing key
       * only in server memory.
       */
      const privateKey =
        decryptPrivateKey(
          issuerDid.encryptedPrivateKey
        );

      /*
       * Sign the credential payload.
       *
       * The proof itself is NOT included in the
       * signed payload.
       */
      const proof = {
        type: "Ed25519Signature2020",

        created: issuedAt,

        verificationMethod:
          `${issuerDid.did}#${issuerDid.keyId || "key-1"}`,

        proofPurpose:
          "assertionMethod",

        proofValue: signCanonical(
          credentialPayload(
            unsignedCredential
          ),
          privateKey
        ),
      };

      /*
       * Store the signed credential.
       */
      const credential =
        await Credential.create({
          ...unsignedCredential,

          proof,

          status: "active",
        });

      /*
       * Never return the private key.
       */
      return res.status(201).json({
        success: true,

        message:
          "Verifiable Credential issued successfully",

        data: {
          credential,
        },

        /*
         * Compatibility with existing frontend.
         */
        credential,
      });
    } catch (error) {
      console.error(
        "Credential issuing error:",
        error.message
      );

      /*
       * Expected validation/configuration errors.
       */
      if (
        error.message.includes(
          "Expiry date"
        ) ||
        error.message.includes(
          "private key"
        ) ||
        error.message.includes(
          "encryption"
        )
      ) {
        return res.status(400).json({
          success: false,
          message: error.message,
        });
      }

      return res.status(500).json({
        success: false,
        message:
          "Server error while issuing credential",
      });
    }
  }
);

/**
 * GET /api/credentials/holder/me
 *
 * Student wallet.
 */
router.get(
  "/holder/me",
  authenticate,
  allowRoles("holder"),
  async (req, res) => {
    try {
      const credentials =
        await Credential.find({
          holder: req.user._id,
        }).sort({
          createdAt: -1,
        });

      await Promise.all(
        credentials.map(currentStatus)
      );

      return res.json({
        success: true,

        data: {
          credentials,
        },

        credentials,
      });
    } catch (error) {
      console.error(
        "Wallet loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to load wallet credentials",
      });
    }
  }
);

/**
 * GET /api/credentials/issued/me
 *
 * Issuer dashboard.
 */
router.get(
  "/issued/me",
  authenticate,
  allowRoles("issuer"),
  async (req, res) => {
    try {
      const credentials =
        await Credential.find({
          issuer: req.user._id,
        }).sort({
          createdAt: -1,
        });

      await Promise.all(
        credentials.map(currentStatus)
      );

      const statistics = {
        total: credentials.length,

        active: credentials.filter(
          (credential) =>
            credential.status === "active"
        ).length,

        revoked: credentials.filter(
          (credential) =>
            credential.status === "revoked"
        ).length,

        expired: credentials.filter(
          (credential) =>
            credential.status === "expired"
        ).length,
      };

      return res.json({
        success: true,

        data: {
          credentials,
          statistics,
        },

        credentials,
        statistics,
      });
    } catch (error) {
      console.error(
        "Issued credential loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to load issued credentials",
      });
    }
  }
);

/**
 * GET /api/credentials/holder/:userId
 *
 * Compatibility endpoint for the existing frontend.
 *
 * A holder can only access their own wallet.
 */
router.get(
  "/holder/:userId",
  authenticate,
  async (req, res) => {
    try {
      const { userId } = req.params;

      if (
        !mongoose.isValidObjectId(userId)
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Invalid user identifier",
        });
      }

      if (
        req.user.role !== "holder" ||
        req.user._id.toString() !== userId
      ) {
        return res.status(403).json({
          success: false,
          message:
            "You can only access your own wallet",
        });
      }

      const credentials =
        await Credential.find({
          holder: req.user._id,
        }).sort({
          createdAt: -1,
        });

      await Promise.all(
        credentials.map(currentStatus)
      );

      return res.json({
        success: true,

        data: {
          credentials,
        },

        credentials,
      });
    } catch (error) {
      console.error(
        "Holder credential loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to load wallet credentials",
      });
    }
  }
);

/**
 * GET /api/credentials/:credentialId
 *
 * Retrieve a specific credential.
 */
router.get(
  "/:credentialId",
  authenticate,
  async (req, res) => {
    try {
      const credential =
        await Credential.findOne({
          credentialId:
            req.params.credentialId,
        });

      if (!credential) {
        return res.status(404).json({
          success: false,
          message:
            "Credential not found",
        });
      }

      /*
       * Holder can only see their own credential.
       */
      if (
        req.user.role === "holder" &&
        credential.holder.toString() !==
          req.user._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message:
            "You can only access your own credentials",
        });
      }

      /*
       * Issuer can only see credentials they issued.
       */
      if (
        req.user.role === "issuer" &&
        credential.issuer.toString() !==
          req.user._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message:
            "You can only access credentials you issued",
        });
      }

      /*
       * Verifiers may retrieve credentials by ID
       * for verification. They do not get private key
       * material because the Credential model contains
       * only the public proof.
       */
      await currentStatus(credential);

      return res.json({
        success: true,

        data: {
          credential,
        },

        credential,
      });
    } catch (error) {
      console.error(
        "Credential loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to load credential",
      });
    }
  }
);

/**
 * PUT /api/credentials/:credentialId/revoke
 *
 * Only the original issuer can revoke a credential.
 */
router.put(
  "/:credentialId/revoke",
  authenticate,
  allowRoles("issuer"),
  async (req, res) => {
    try {
      const credential =
        await Credential.findOne({
          credentialId:
            req.params.credentialId,
        });

      if (!credential) {
        return res.status(404).json({
          success: false,
          message:
            "Credential not found",
        });
      }

      /*
       * Only the issuer who originally created
       * the credential can revoke it.
       */
      if (
        credential.issuer.toString() !==
        req.user._id.toString()
      ) {
        return res.status(403).json({
          success: false,
          message:
            "Only the original issuer can revoke this credential",
        });
      }

      if (
        credential.status === "revoked"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Credential is already revoked",
        });
      }

      const reason = String(
        req.body?.reason ||
          "Revoked by issuer"
      )
        .trim()
        .slice(0, 240);

      credential.status = "revoked";

      credential.revokedAt =
        new Date();

      credential.revocationReason =
        reason;

      await credential.save();

      return res.json({
        success: true,

        message:
          "Credential revoked successfully",

        data: {
          credential,
        },

        credential,
      });
    } catch (error) {
      console.error(
        "Credential revocation error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Failed to revoke credential",
      });
    }
  }
);

module.exports = router;