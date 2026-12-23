const express = require("express");
const crypto = require("crypto");

const Credential = require("../models/Credential");
const DID = require("../models/DID");
const User = require("../models/User");
const VerificationRequest = require("../models/VerificationRequest");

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
  verifyCanonical,
} = require("../utils/crypto");

const {
  credentialPayload,
  presentationPayload,
  isExpired,
} = require("../utils/credential");

const router = express.Router();

const ALLOWED_CLAIMS = [
  "name",
  "email",
  "course",
  "university",
  "graduationYear",
];

/**
 * Verify the issuer-signed credential.
 *
 * This checks:
 * 1. Credential exists
 * 2. Revocation status
 * 3. Expiration
 * 4. Issuer DID exists
 * 5. Issuer DID is active
 * 6. Proof verification method is correct
 * 7. Issuer signature is valid
 * 8. Holder DID exists
 * 9. Holder DID is active
 */
async function verifyStoredCredential(credential) {
  const reasons = [];

  const checks = {
    credentialExists: Boolean(credential),
    notRevoked: false,
    notExpired: false,
    issuerDidFound: false,
    issuerDidActive: false,
    issuerSignatureValid: false,
    holderDidFound: false,
    holderDidActive: false,
  };

  if (!credential) {
    reasons.push("Credential does not exist");

    return {
      valid: false,
      reasons,
      checks,
      issuerDid: null,
      holderDid: null,
    };
  }

  /*
   * Revocation check.
   */
  if (credential.status === "revoked") {
    reasons.push(
      "Credential has been revoked"
    );
  } else {
    checks.notRevoked = true;
  }

  /*
   * Expiration check.
   */
  if (isExpired(credential)) {
    if (credential.status === "active") {
      credential.status = "expired";
      await credential.save();
    }

    reasons.push(
      "Credential has expired"
    );
  } else if (credential.status !== "expired") {
    checks.notExpired = true;
  }

  /*
   * A credential explicitly marked expired is invalid.
   */
  if (
    credential.status === "expired" &&
    !reasons.includes(
      "Credential has expired"
    )
  ) {
    reasons.push(
      "Credential has expired"
    );
  }

  /*
   * Resolve issuer DID.
   */
  const issuerDid = await DID.findOne({
    did: credential.issuerDid,
  });

  if (!issuerDid) {
    reasons.push(
      "Issuer DID was not found"
    );
  } else {
    checks.issuerDidFound = true;

    if (issuerDid.status !== "active") {
      reasons.push(
        "Issuer DID is not active"
      );
    } else {
      checks.issuerDidActive = true;
    }

    /*
     * Make sure the credential proof points to
     * the issuer's actual verification method.
     */
    const expectedVerificationMethod =
      `${issuerDid.did}#${issuerDid.keyId || "key-1"}`;

    if (
      credential.proof?.verificationMethod !==
      expectedVerificationMethod
    ) {
      reasons.push(
        "Credential proof verification method is invalid"
      );
    }

    /*
     * Verify issuer signature.
     */
    if (!credential.proof?.proofValue) {
      reasons.push(
        "Credential proof is missing"
      );
    } else if (!issuerDid.publicKey) {
      reasons.push(
        "Issuer public key is unavailable"
      );
    } else {
      const signatureValid =
        verifyCanonical(
          credentialPayload(
            credential
          ),
          credential.proof.proofValue,
          issuerDid.publicKey
        );

      if (!signatureValid) {
        reasons.push(
          "Credential signature is invalid or credential data was modified"
        );
      } else {
        checks.issuerSignatureValid =
          true;
      }
    }
  }

  /*
   * Resolve holder DID.
   */
  const holderDid = await DID.findOne({
    did: credential.holderDid,
  });

  if (!holderDid) {
    reasons.push(
      "Holder DID was not found"
    );
  } else {
    checks.holderDidFound = true;

    if (holderDid.status !== "active") {
      reasons.push(
        "Holder DID is not active"
      );
    } else {
      checks.holderDidActive = true;
    }
  }

  return {
    valid: reasons.length === 0,
    reasons,
    checks,
    issuerDid,
    holderDid,
  };
}

/**
 * POST /api/verification/request
 *
 * Verifier requests selected claims from a holder.
 */
router.post(
  "/request",
  authenticate,
  allowRoles("verifier"),
  async (req, res) => {
    try {
      const holderEmail = String(
        req.body?.holderEmail || ""
      )
        .trim()
        .toLowerCase();

      const purpose = String(
        req.body?.purpose ||
          "Verify academic qualification"
      )
        .trim()
        .slice(0, 500);

      const requestedClaims = [
        ...new Set(
          (
            Array.isArray(
              req.body?.requestedClaims
            )
              ? req.body.requestedClaims
              : []
          ).filter((claim) =>
            ALLOWED_CLAIMS.includes(claim)
          )
        ),
      ];

      if (
        !holderEmail ||
        requestedClaims.length === 0
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Holder email and at least one valid requested claim are required",
        });
      }

      /*
       * Find holder.
       */
      const holder = await User.findOne({
        email: holderEmail,
        role: "holder",
      });

      if (!holder) {
        return res.status(404).json({
          success: false,
          message:
            "No holder account was found for this email",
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
            "The holder needs a DID before receiving a verification request",
        });
      }

      if (holderDid.status !== "active") {
        return res.status(409).json({
          success: false,
          message:
            "The holder DID is not active",
        });
      }

      /*
       * Verifier DID is optional for now.
       */
      const verifierDid = await DID.findOne({
        user: req.user._id,
      });

      const request =
        await VerificationRequest.create({
          requestId:
            `vr:${crypto.randomUUID()}`,

          verifier: req.user._id,

          holder: holder._id,

          verifierDid:
            verifierDid?.did || null,

          holderDid: holderDid.did,

          purpose:
            purpose ||
            "Verify academic qualification",

          requestedClaims,

          expiresAt: new Date(
            Date.now() +
              24 * 60 * 60 * 1000
          ),
        });

      return res.status(201).json({
        success: true,
        message:
          "Verification request created",

        data: {
          request,
        },

        request,
      });
    } catch (error) {
      console.error(
        "Verification request error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to create verification request",
      });
    }
  }
);

/**
 * GET /api/verification/requests/holder/me
 */
router.get(
  "/requests/holder/me",
  authenticate,
  allowRoles("holder"),
  async (req, res) => {
    try {
      const requests =
        await VerificationRequest.find({
          holder: req.user._id,
        })
          .populate(
            "verifier",
            "name email"
          )
          .sort({
            createdAt: -1,
          });

      return res.json({
        success: true,

        data: {
          requests,
        },

        requests,
      });
    } catch (error) {
      console.error(
        "Holder request loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to load verification requests",
      });
    }
  }
);

/**
 * GET /api/verification/requests/verifier/me
 */
router.get(
  "/requests/verifier/me",
  authenticate,
  allowRoles("verifier"),
  async (req, res) => {
    try {
      const requests =
        await VerificationRequest.find({
          verifier: req.user._id,
        })
          .populate(
            "holder",
            "name email"
          )
          .sort({
            createdAt: -1,
          });

      return res.json({
        success: true,

        data: {
          requests,
        },

        requests,
      });
    } catch (error) {
      console.error(
        "Verifier request loading error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to load verification requests",
      });
    }
  }
);

/**
 * POST /api/verification/request/:requestId/approve
 *
 * Holder approves a verification request and
 * creates a signed presentation.
 */
router.post(
  "/request/:requestId/approve",
  authenticate,
  allowRoles("holder"),
  async (req, res) => {
    try {
      const request =
        await VerificationRequest.findOne({
          requestId: req.params.requestId,
          holder: req.user._id,
        });

      if (!request) {
        return res.status(404).json({
          success: false,
          message:
            "Verification request not found",
        });
      }

      if (request.status !== "pending") {
        return res.status(409).json({
          success: false,
          message:
            "This verification request has already been resolved",
        });
      }

      /*
       * Check request expiration.
       */
      if (
        request.expiresAt <= new Date()
      ) {
        request.status = "expired";
        await request.save();

        return res.status(410).json({
          success: false,
          message:
            "This verification request has expired",
        });
      }

      const credentialId = String(
        req.body?.credentialId || ""
      ).trim();

      if (!credentialId) {
        return res.status(400).json({
          success: false,
          message:
            "Credential ID is required",
        });
      }

      /*
       * Only the holder can select one of their
       * own credentials.
       */
      const credential =
        await Credential.findOne({
          credentialId,
          holder: req.user._id,
        });

      const assessment =
        await verifyStoredCredential(
          credential
        );

      if (!assessment.valid) {
        return res.status(400).json({
          success: false,
          message:
            assessment.reasons[0] ||
            "Credential cannot be presented",
          reasons: assessment.reasons,
        });
      }

      /*
       * Make sure the credential's holder DID
       * matches the DID recorded in the request.
       */
      if (
        credential.holderDid !==
        request.holderDid
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Credential holder DID does not match the verification request",
        });
      }

      /*
       * Get holder signing DID.
       *
       * createOrRepairDid() selects encryptedPrivateKey.
       */
      const result =
        await createOrRepairDid(
          req.user._id
        );

      const holderDid = result.did;

      if (
        holderDid.status !== "active"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Holder DID is not active",
        });
      }

      if (
        holderDid.did !==
        credential.holderDid
      ) {
        return res.status(400).json({
          success: false,
          message:
            "Holder DID does not match the credential",
        });
      }

      if (
        !holderDid.encryptedPrivateKey
      ) {
        return res.status(409).json({
          success: false,
          message:
            "Holder signing key material is unavailable",
        });
      }

      /*
       * Select only the claims requested by
       * the verifier.
       */
      const disclosedClaims =
        Object.fromEntries(
          request.requestedClaims.map(
            (claim) => [
              claim,
              credential.subject[claim],
            ]
          )
        );

      /*
       * Make sure every requested claim actually
       * exists in the credential.
       */
      const missingClaims =
        request.requestedClaims.filter(
          (claim) =>
            credential.subject[claim] ===
            undefined
        );

      if (missingClaims.length > 0) {
        return res.status(400).json({
          success: false,
          message:
            "One or more requested claims are not present in the credential",
          missingClaims,
        });
      }

      /*
       * The request ID is included in the signed
       * presentation to bind the presentation
       * to this specific verification request.
       */
      const unsignedPresentation = {
        type: [
          "VerifiablePresentation",
        ],

        requestId:
          request.requestId,

        credentialId:
          credential.credentialId,

        holderDid: holderDid.did,

        disclosedClaims,

        created: new Date(),
      };

      const privateKey =
        decryptPrivateKey(
          holderDid.encryptedPrivateKey
        );

      const presentation = {
        ...unsignedPresentation,

        proof: {
          type: "Ed25519Signature2020",

          created:
            unsignedPresentation.created,

          verificationMethod:
            `${holderDid.did}#${holderDid.keyId || "key-1"}`,

          proofPurpose:
            "authentication",

          proofValue: signCanonical(
            presentationPayload(
              unsignedPresentation
            ),
            privateKey
          ),
        },
      };

      request.credential =
        credential._id;

      request.presentation =
        presentation;

      request.status = "approved";

      await request.save();

      return res.json({
        success: true,

        message:
          "Selected claims were approved and presented",

        data: {
          request,
        },
      });
    } catch (error) {
      console.error(
        "Presentation approval error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to approve this verification request",
      });
    }
  }
);

/**
 * POST /api/verification/request/:requestId/reject
 */
router.post(
  "/request/:requestId/reject",
  authenticate,
  allowRoles("holder"),
  async (req, res) => {
    try {
      const request =
        await VerificationRequest.findOne({
          requestId: req.params.requestId,
          holder: req.user._id,
        });

      if (!request) {
        return res.status(404).json({
          success: false,
          message:
            "Verification request not found",
        });
      }

      if (request.status !== "pending") {
        return res.status(409).json({
          success: false,
          message:
            "This verification request has already been resolved",
        });
      }

      if (
        request.expiresAt <= new Date()
      ) {
        request.status = "expired";
        await request.save();

        return res.status(410).json({
          success: false,
          message:
            "This verification request has expired",
        });
      }

      request.status = "rejected";

      await request.save();

      return res.json({
        success: true,

        message:
          "Verification request rejected",

        data: {
          request,
        },
      });
    } catch (error) {
      console.error(
        "Verification rejection error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to reject verification request",
      });
    }
  }
);

/**
 * POST /api/verification/verify
 *
 * Verifier verifies either:
 *
 * 1. An approved verification request
 * OR
 * 2. A credential directly by credential ID.
 */
router.post(
  "/verify",
  authenticate,
  allowRoles("verifier"),
  async (req, res) => {
    try {
      const requestId = String(
        req.body?.requestId || ""
      ).trim();

      const credentialId = String(
        req.body?.credentialId || ""
      ).trim();

      let request = null;
      let credential = null;

      /*
       * Verification through a request.
       */
      if (requestId) {
        request =
          await VerificationRequest.findOne({
            requestId,
            verifier: req.user._id,
          });

        if (!request) {
          return res.status(404).json({
            success: false,
            message:
              "Verification request not found",
          });
        }

        /*
         * Expired requests cannot be verified.
         */
        if (
          request.expiresAt <= new Date()
        ) {
          request.status = "expired";

          request.verificationResult = {
            verified: false,
            checkedAt: new Date(),
            reasons: [
              "Verification request has expired",
            ],
          };

          await request.save();

          return res.status(410).json({
            success: false,
            message:
              "Verification request has expired",
          });
        }

        if (
          request.status !== "approved"
        ) {
          return res.status(409).json({
            success: false,
            message:
              "The holder has not approved this request",
          });
        }

        credential =
          await Credential.findById(
            request.credential
          );
      }

      /*
       * Direct credential verification.
       */
      else if (credentialId) {
        credential =
          await Credential.findOne({
            credentialId,
          });

        if (!credential) {
          return res.status(404).json({
            success: false,
            message:
              "Credential not found",
          });
        }
      }

      else {
        return res.status(400).json({
          success: false,
          message:
            "Provide a verification request ID or credential ID",
        });
      }

      /*
       * Verify issuer-signed credential.
       */
      const assessment =
        await verifyStoredCredential(
          credential
        );

      const reasons = [
        ...assessment.reasons,
      ];

      let disclosedClaims = null;

      let presentationSignatureValid =
        false;

      /*
       * If this is a verification request,
       * verify the holder presentation.
       */
      if (request) {
        const presentation =
          request.presentation;

        if (!presentation) {
          reasons.push(
            "Holder presentation is missing"
          );
        } else {
          /*
           * Credential must match.
           */
          if (
            presentation.credentialId !==
            credential?.credentialId
          ) {
            reasons.push(
              "Presentation does not match the requested credential"
            );
          }

          /*
           * Holder DID must match.
           */
          if (
            presentation.holderDid !==
            credential?.holderDid
          ) {
            reasons.push(
              "Presentation holder DID does not match the credential"
            );
          }

          /*
           * Bind presentation to this request.
           */
          if (
            presentation.requestId !==
            request.requestId
          ) {
            reasons.push(
              "Presentation is not bound to this verification request"
            );
          }

          disclosedClaims =
            presentation.disclosedClaims ||
            {};

          const expectedClaimKeys = [
            ...request.requestedClaims,
          ].sort();

          const actualClaimKeys =
            Object.keys(
              disclosedClaims
            ).sort();

          /*
           * Ensure exactly the requested claims
           * are disclosed.
           */
          if (
            JSON.stringify(
              expectedClaimKeys
            ) !==
            JSON.stringify(
              actualClaimKeys
            )
          ) {
            reasons.push(
              "Presentation claims do not match the requested claims"
            );
          }

          /*
           * Ensure disclosed values match the
           * issuer-signed credential.
           */
          for (const [
            claim,
            value,
          ] of Object.entries(
            disclosedClaims
          )) {
            if (
              !credential ||
              credential.subject[
                claim
              ] !== value
            ) {
              reasons.push(
                `Disclosed ${claim} does not match the signed credential`
              );
            }
          }

          /*
           * Verify holder DID.
           */
          const holderDid =
            assessment.holderDid;

          if (!holderDid) {
            reasons.push(
              "Holder DID is unavailable"
            );
          } else if (
            holderDid.status !== "active"
          ) {
            reasons.push(
              "Holder DID is not active"
            );
          } else if (
            !presentation.proof
              ?.proofValue
          ) {
            reasons.push(
              "Holder presentation proof is missing"
            );
          } else {
            const expectedMethod =
              `${holderDid.did}#${holderDid.keyId || "key-1"}`;

            if (
              presentation.proof
                .verificationMethod !==
              expectedMethod
            ) {
              reasons.push(
                "Holder presentation verification method is invalid"
              );
            }

            presentationSignatureValid =
              verifyCanonical(
                presentationPayload(
                  presentation
                ),
                presentation.proof
                  .proofValue,
                holderDid.publicKey
              );

            if (
              !presentationSignatureValid
            ) {
              reasons.push(
                "Holder presentation signature is invalid"
              );
            }
          }
        }
      }

      const verified =
        reasons.length === 0;

      /*
       * Update verification request result.
       */
      if (request) {
        request.status = verified
          ? "verified"
          : "failed";

        request.verificationResult = {
          verified,

          checkedAt: new Date(),

          reasons,
        };

        await request.save();
      }

      return res.json({
        success: true,

        message: verified
          ? "Credential verified successfully"
          : "Credential verification failed",

        data: {
          verified,

          reasons,

          credentialId:
            credential?.credentialId ||
            null,

          credentialType:
            credential?.credentialType ||
            null,

          ...(disclosedClaims
            ? {
                disclosedClaims,
              }
            : {}),

          checks: {
            credentialExists:
              Boolean(credential),

            issuerDidFound:
              assessment.checks
                .issuerDidFound,

            issuerDidActive:
              assessment.checks
                .issuerDidActive,

            credentialSignatureValid:
              assessment.checks
                .issuerSignatureValid,

            holderDidFound:
              assessment.checks
                .holderDidFound,

            holderDidActive:
              assessment.checks
                .holderDidActive,

            holderPresentationSignatureValid:
              request
                ? presentationSignatureValid
                : null,

            notRevoked:
              assessment.checks
                .notRevoked,

            notExpired:
              assessment.checks
                .notExpired,

            status:
              credential?.status ||
              null,
          },
        },
      });
    } catch (error) {
      console.error(
        "Verification error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message:
          "Unable to verify credential",
      });
    }
  }
);

module.exports = router;