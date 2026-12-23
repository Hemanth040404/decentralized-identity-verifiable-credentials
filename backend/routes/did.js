const express = require("express");
const mongoose = require("mongoose");

const DID = require("../models/DID");

const { authenticate } = require("../middleware/auth");
const { createOrRepairDid } = require("../utils/did");
const { toDidDocument } = require("../utils/crypto");

const router = express.Router();

/**
 * POST /api/did/create
 *
 * Creates a DID for the currently authenticated user.
 *
 * If the user already has a DID, the existing DID is returned.
 * If an older DID is missing protected private-key material,
 * createOrRepairDid() repairs it.
 */
router.post("/create", authenticate, async (req, res) => {
  try {
    /*
     * Backward compatibility:
     *
     * Older frontend code may still send userId.
     * We allow it only if it belongs to the logged-in user.
     */
    const requestedUserId = req.body?.userId;

    if (
      requestedUserId &&
      requestedUserId !== req.user._id.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "You can only create your own DID",
      });
    }

    const result = await createOrRepairDid(
      req.user._id
    );

    const document = toDidDocument(result.did);

    return res.status(
      result.repaired ? 200 : 201
    ).json({
      success: true,

      message: result.repaired
        ? "DID signing key material was secured"
        : "Prototype DID created successfully",

      data: {
        did: document,

        prototypeNotice:
          "did:demo is an academic prototype DID method, not a production decentralized DID network.",
      },

      /*
       * Kept for compatibility with the existing frontend.
       */
      did: document,
    });
  } catch (error) {
    console.error(
      "DID creation error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: error.message.includes(
        "deactivated"
      )
        ? error.message
        : "Failed to create DID",
    });
  }
});

/**
 * GET /api/did/me
 *
 * Returns the DID of the currently authenticated user.
 */
router.get("/me", authenticate, async (req, res) => {
  try {
    const did = await DID.findOne({
      user: req.user._id,
    });

    if (!did) {
      return res.status(404).json({
        success: false,
        message:
          "No DID has been created for this account",
      });
    }

    const document = toDidDocument(did);

    return res.json({
      success: true,

      data: {
        did: document,
      },

      /*
       * Compatibility with older frontend code.
       */
      did: document,
    });
  } catch (error) {
    console.error(
      "Load DID error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message: "Failed to load DID",
    });
  }
});

/**
 * GET /api/did/:userId
 *
 * Returns a user's public DID document.
 *
 * This does NOT expose the private key.
 */
router.get(
  "/:userId",
  authenticate,
  async (req, res) => {
    try {
      const { userId } = req.params;

      if (!mongoose.isValidObjectId(userId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid user identifier",
        });
      }

      /*
       * Users can retrieve their own DID.
       *
       * Issuers/verifiers may also need to resolve another
       * user's public DID later. For now, only expose the
       * public DID document and never private key material.
       */
      const did = await DID.findOne({
        user: userId,
      });

      if (!did) {
        return res.status(404).json({
          success: false,
          message: "DID not found",
        });
      }

      const document = toDidDocument(did);

      return res.json({
        success: true,

        data: {
          did: document,
        },

        did: document,
      });
    } catch (error) {
      console.error(
        "Get DID error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message: "Failed to load DID",
      });
    }
  }
);

/**
 * PUT /api/did/me/deactivate
 *
 * Deactivates the authenticated user's DID.
 */
router.put(
  "/me/deactivate",
  authenticate,
  async (req, res) => {
    try {
      const did = await DID.findOneAndUpdate(
        {
          user: req.user._id,
        },
        {
          $set: {
            status: "deactivated",
          },
        },
        {
          new: true,
        }
      );

      if (!did) {
        return res.status(404).json({
          success: false,
          message: "DID not found",
        });
      }

      const document = toDidDocument(did);

      return res.json({
        success: true,
        message: "DID deactivated",

        data: {
          did: document,
        },
      });
    } catch (error) {
      console.error(
        "DID deactivation error:",
        error.message
      );

      return res.status(500).json({
        success: false,
        message: "Failed to deactivate DID",
      });
    }
  }
);

module.exports = router;