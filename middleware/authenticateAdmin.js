const jwt = require("jsonwebtoken");

module.exports = function (req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Login required" });
  }

  try {
    const token = authHeader.split(" ")[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Check karein ke token Admin ka hai
    if (decoded.role !== "clinic_admin") {
      return res.status(403).json({ error: "Access denied. Admin only." });
    }

    req.adminAuth = decoded; // Aage ke routes ke liye data save karein
    next();
  } catch (err) {
    res.status(401).json({ error: "Invalid or expired token" });
  }
};