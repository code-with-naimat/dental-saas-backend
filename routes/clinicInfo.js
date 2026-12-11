const express = require("express");
const router = express.Router();
const resolveTenant = require("../middleware/resolveTenant");

router.use(resolveTenant);

// GET /api/clinic-info -> public website ke liye clinic ki basic info
router.get("/", async (req, res) => {
  const { Doctor } = req.tenant.models;
  const doctors = await Doctor.find();

  res.json({
    name: req.tenant.clinic.name,
    subdomain: req.tenant.clinic.subdomain,
    language: req.tenant.clinic.language,
    doctors: doctors.map((d) => ({ name: d.name, specialty: d.specialty, workingHours: d.workingHours })),
  });
});

module.exports = router;
