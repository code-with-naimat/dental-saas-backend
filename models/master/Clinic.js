const mongoose = require("mongoose");
const masterConnection = require("../../config/masterDb");

const clinicSchema = new mongoose.Schema(
  {
    clinicId: { type: String, required: true, unique: true }, // used for tenant DB name
    name: { type: String, required: true },
    subdomain: { type: String, required: true, unique: true }, // e.g. "smilecare" -> smilecare.yourapp.com
    ownerEmail: { type: String, required: true },
    phone: { type: String },
    // Clinic ki default zaban: website, AI receptionist aur phone call isi se shuru hote hain
    // en = English, ur = Urdu, roman = Roman Urdu, ar = Arabic
    language: { type: String, enum: ["en", "ur", "roman", "ar"], default: "en" },
    status: {
      type: String,
      enum: ["active", "suspended", "trial", "cancelled"],
      default: "trial",
    },
    // Clinic ke apne payment gateway credentials — PATIENT invoice payments isi se
    // process hongi (subscription payment se alag, jo platform ke apne account se jati hai)
    paymentSettings: {
      stripeConnectedAccountId: { type: String }, // Stripe Connect (Express account)
      stripeOnboardingComplete: { type: Boolean, default: false },
      jazzcashMerchantId: { type: String },
      jazzcashPassword: { type: String },
      jazzcashIntegritySalt: { type: String },
      easypaisaStoreId: { type: String },
      easypaisaHashKey: { type: String },
    },
  },
  { timestamps: true }
);

module.exports = masterConnection.model("Clinic", clinicSchema);
