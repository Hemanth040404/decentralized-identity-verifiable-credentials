const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 100,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 255,
    },

    /*
     * Password is stored as a bcrypt hash.
     *
     * select:false prevents it from being returned by
     * normal MongoDB/Mongoose queries.
     */
    password: {
      type: String,
      required: true,
      select: false,
    },

    /*
     * Application role.
     *
     * holder  = Student / Credential owner
     * issuer  = University / Credential issuer
     * verifier = Company / Credential verifier
     */
    role: {
      type: String,
      enum: ["holder", "issuer", "verifier"],
      default: "holder",
      required: true,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model(
  "User",
  userSchema
);