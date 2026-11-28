const express = require("express");
const router = express.Router();
const resolveTenant = require("../middleware/resolveTenant");

// resolveTenant runs before every route identify which clinic's request it is
router.use(resolveTenant);

// GET /api/appointments -> all apointments for this clinic
router.get("/", async (req, res) => {
  try {
    const { Appointment } = req.tenant.models;
    const appointments = await Appointment.find()
      .populate("patientId")
      .populate("doctorId")
      .sort({ dateTime: 1 });
    res.json(appointments);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/appointments -> book a new appointments
// Body: { patientId, doctorId, dateTime, source }
router.post("/", async (req, res) => {
  try {
    const { Appointment, Doctor } = req.tenant.models;
    const { patientId, doctorId, dateTime, source } = req.body;

    // Basic clash check: same doctor, same time pe already koi booking to nahi
    const clash = await Appointment.findOne({ doctorId, dateTime, status: "booked" });
    if (clash) {
      return res.status(409).json({ error: "This slot is already booked" });
    }

    const appointment = await Appointment.create({
      patientId,
      doctorId,
      dateTime,
      source: source || "manual",
    });

    res.status(201).json(appointment);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PUT /api/appointments/:id (Appointment reschedule/update karne ke liye)
router.put("/:id", async (req, res) => {
  try {
    const { Appointment } = req.tenant.models;
    const appointment = await Appointment.findByIdAndUpdate(
      req.params.id, 
      req.body, 
      { new: true } // Yeh updated data return karega
    );
    
    if (!appointment) {
      return res.status(404).json({ error: "Appointment not found" });
    }
    
    res.status(200).json(appointment);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// DELETE /api/appointments/:id (Appointment cancel/delete karne ke liye)
router.delete("/:id", async (req, res) => {
  try {
    const { Appointment } = req.tenant.models;
    const appointment = await Appointment.findByIdAndDelete(req.params.id);
    
    if (!appointment) {
      return res.status(404).json({ error: "Appointment not found" });
    }
    
    res.status(200).json({ message: "Appointment deleted successfully" });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
