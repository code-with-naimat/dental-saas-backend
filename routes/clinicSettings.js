const express = require("express");
const router = express.Router();
const authenticateAdmin = require("../middleware/authenticateAdmin");
const Clinic = require("../models/master/Clinic");

const ALLOWED_LANGUAGES = ["en", "ur", "roman", "ar"];

router.use(authenticateAdmin);

// GET /api/clinic-settings -> clinic ki current settings
router.get("/", async (req, res) => {
  try {
    const clinic = await Clinic.findOne({ clinicId: req.adminAuth.clinicId });
    res.json({ language: clinic.language });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/clinic-settings/language
// Body: { language: "en" | "ur" | "roman" | "ar" }
// Is se clinic ki website, AI receptionist aur phone call ki default zaban badalti hai.
router.put("/language", async (req, res) => {
  try {
    const { language } = req.body;
    if (!ALLOWED_LANGUAGES.includes(language)) {
      return res.status(400).json({ error: "This language is not supported" });
    }
    await Clinic.findOneAndUpdate({ clinicId: req.adminAuth.clinicId }, { language });
    res.json({ message: "Language updated", language });
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

module.exports = router;
