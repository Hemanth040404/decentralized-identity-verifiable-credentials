const express = require("express");
const mongoose = require("mongoose");
const cors = require("cors");

require("dotenv").config();

// =====================================================
// Routes
// =====================================================

const authRoutes = require("./routes/auth");
const didRoutes = require("./routes/did");
const credentialRoutes = require("./routes/credential");
const verificationRoutes = require("./routes/verification");

// =====================================================
// App
// =====================================================

const app = express();

const PORT = process.env.PORT || 8000;

// =====================================================
// Middleware
// =====================================================

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST", "PUT"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);

app.use(express.json({ limit: "200kb" }));

// =====================================================
// Authentication Routes
// =====================================================

app.use("/api/auth", authRoutes);

// =====================================================
// DID Routes
// =====================================================

app.use("/api/did", didRoutes);

// =====================================================
// Verifiable Credential Routes
// =====================================================

app.use("/api/credentials", credentialRoutes);

// =====================================================
// Verification / presentation routes
// =====================================================

app.use("/api/verification", verificationRoutes);

// =====================================================
// Home Route
// =====================================================

app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "DID/VC Backend is running successfully!",
  });
});

// =====================================================
// Health Check
// =====================================================

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "Backend and API are working!",
    database:
      mongoose.connection.readyState === 1
        ? "MongoDB Connected"
        : "MongoDB Not Connected",
  });
});

// =====================================================
// MongoDB Connection
// =====================================================

mongoose
  .connect(process.env.MONGODB_URI)
  .then(() => {
    console.log("✅ MongoDB connected successfully!");

    app.listen(PORT, () => {
      console.log(
        `✅ Server running at http://localhost:${PORT}`
      );
    });
  })
  .catch((error) => {
    console.error(
      "❌ MongoDB connection failed:",
      error.message
    );
  });
