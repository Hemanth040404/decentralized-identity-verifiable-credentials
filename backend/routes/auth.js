const express = require("express");
const bcrypt = require("bcryptjs");

const User = require("../models/User");

const {
  authenticate,
  createAccessToken,
} = require("../middleware/auth");

const router = express.Router();

const ROLES = [
  "holder",
  "issuer",
  "verifier",
];

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;

/**
 * Convert a User document into the object that is safe
 * to send to the frontend.
 *
 * Never return the password/password hash.
 */
function userDto(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

/**
 * POST /api/auth/register
 *
 * Create a new account and immediately issue an
 * application access token.
 */
router.post("/register", async (req, res) => {
  try {
    const name = String(
      req.body?.name || ""
    ).trim();

    const email = String(
      req.body?.email || ""
    )
      .trim()
      .toLowerCase();

    const password = String(
      req.body?.password || ""
    );

    const role = String(
      req.body?.role || "holder"
    )
      .trim()
      .toLowerCase();

    /*
     * Basic validation.
     */
    if (!name || !email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Name, email and password are required",
      });
    }

    if (name.length < 2 || name.length > 100) {
      return res.status(400).json({
        success: false,
        message:
          "Name must contain between 2 and 100 characters",
      });
    }

    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Enter a valid email address",
      });
    }

    if (
      password.length < MIN_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        success: false,
        message:
          `Password must contain at least ${MIN_PASSWORD_LENGTH} characters`,
      });
    }

    if (
      password.length > MAX_PASSWORD_LENGTH
    ) {
      return res.status(400).json({
        success: false,
        message:
          `Password cannot exceed ${MAX_PASSWORD_LENGTH} characters`,
      });
    }

    if (!ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message:
          "Choose a valid account role",
      });
    }

    /*
     * Check whether the email is already registered.
     */
    const existingUser = await User.findOne({
      email,
    }).lean();

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists",
      });
    }

    /*
     * Hash the password.
     *
     * The plain-text password is never stored.
     */
    const passwordHash = await bcrypt.hash(
      password,
      12
    );

    const user = await User.create({
      name,
      email,
      password: passwordHash,
      role,
    });

    const safeUser = userDto(user);

    const token = createAccessToken(user);

    return res.status(201).json({
      success: true,
      message: "Registration successful",

      data: {
        user: safeUser,
        token,
      },

      /*
       * Kept for compatibility with the existing
       * frontend implementation.
       */
      user: safeUser,
      token,
    });
  } catch (error) {
    /*
     * MongoDB duplicate-key protection.
     *
     * The pre-check above is not enough by itself because
     * two registration requests could arrive simultaneously.
     */
    if (error?.code === 11000) {
      return res.status(409).json({
        success: false,
        message:
          "An account with this email already exists",
      });
    }

    console.error(
      "Registration error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message:
        "Server error during registration",
    });
  }
});

/**
 * POST /api/auth/login
 *
 * Authenticate an existing user.
 */
router.post("/login", async (req, res) => {
  try {
    const email = String(
      req.body?.email || ""
    )
      .trim()
      .toLowerCase();

    const password = String(
      req.body?.password || ""
    );

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message:
          "Email and password are required",
      });
    }

    /*
     * Password has select:false in User.js,
     * so explicitly request it for authentication.
     */
    const user = await User.findOne({
      email,
    }).select("+password");

    if (!user) {
      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password",
      });
    }

    const passwordMatches =
      await bcrypt.compare(
        password,
        user.password
      );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message:
          "Invalid email or password",
      });
    }

    const safeUser = userDto(user);

    const token = createAccessToken(user);

    return res.json({
      success: true,
      message: "Login successful",

      data: {
        user: safeUser,
        token,
      },

      /*
       * Kept for compatibility with existing
       * frontend code.
       */
      user: safeUser,
      token,
    });
  } catch (error) {
    console.error(
      "Login error:",
      error.message
    );

    return res.status(500).json({
      success: false,
      message:
        "Server error during login",
    });
  }
});

/**
 * GET /api/auth/me
 *
 * Return the currently authenticated user.
 */
router.get(
  "/me",
  authenticate,
  (req, res) => {
    const user = userDto(req.user);

    return res.json({
      success: true,

      data: {
        user,
      },

      user,
    });
  }
);

module.exports = router;