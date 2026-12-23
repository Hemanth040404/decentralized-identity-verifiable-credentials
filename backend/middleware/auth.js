const crypto = require("crypto");
const User = require("../models/User");

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000; // 8 hours

function getSigningSecret() {
  const secret = process.env.AUTH_SECRET;

  if (!secret) {
    throw new Error(
      "AUTH_SECRET is not configured in the backend .env file."
    );
  }

  if (secret.length < 32) {
    throw new Error(
      "AUTH_SECRET must contain at least 32 characters."
    );
  }

  return secret;
}

function base64Url(value) {
  return Buffer.from(value).toString("base64url");
}

function sign(value) {
  return crypto
    .createHmac("sha256", getSigningSecret())
    .update(value)
    .digest("base64url");
}

function safeEqual(first, second) {
  if (typeof first !== "string" || typeof second !== "string") {
    return false;
  }

  const firstBuffer = Buffer.from(first);
  const secondBuffer = Buffer.from(second);

  if (firstBuffer.length !== secondBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(firstBuffer, secondBuffer);
}

function createAccessToken(user) {
  if (!user || !user._id) {
    throw new Error("A valid user is required to create an access token.");
  }

  const payload = {
    sub: user._id.toString(),
    role: user.role,
    exp: Date.now() + TOKEN_TTL_MS,
  };

  const encodedPayload = base64Url(
    JSON.stringify(payload)
  );

  const signature = sign(encodedPayload);

  return `${encodedPayload}.${signature}`;
}

async function authenticate(req, res, next) {
  try {
    const authorization =
      req.headers.authorization || "";

    if (!authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required",
      });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
      return res.status(401).json({
        success: false,
        message: "Authentication token is missing",
      });
    }

    const parts = token.split(".");

    if (parts.length !== 2) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    const [encodedPayload, signature] = parts;

    const expectedSignature = sign(encodedPayload);

    if (!safeEqual(signature, expectedSignature)) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    let payload;

    try {
      payload = JSON.parse(
        Buffer.from(
          encodedPayload,
          "base64url"
        ).toString("utf8")
      );
    } catch (error) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    if (
      !payload.sub ||
      !payload.exp ||
      typeof payload.sub !== "string"
    ) {
      return res.status(401).json({
        success: false,
        message: "Invalid authentication token",
      });
    }

    if (payload.exp <= Date.now()) {
      return res.status(401).json({
        success: false,
        message: "Session has expired",
      });
    }

    const user = await User.findById(payload.sub);

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "User session is no longer valid",
      });
    }

    req.user = user;

    next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return res.status(401).json({
      success: false,
      message: "Authentication failed",
    });
  }
}

function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({
        success: false,
        message: "Authentication is required",
      });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized for this action",
      });
    }

    next();
  };
}

module.exports = {
  authenticate,
  allowRoles,
  createAccessToken,
};