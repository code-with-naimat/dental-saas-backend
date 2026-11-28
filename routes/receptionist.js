const express = require("express");
const router = express.Router();
const resolveTenant = require("../middleware/resolveTenant");
const { handleReceptionistMessage } = require("../services/aiReceptionist");

// In-memory conversation store (demo ke liye). Production mein Redis/DB use karein.
const chatSessions = {};
const callSessions = {};

router.use(resolveTenant);

/**
 * CHAT WIDGET
 * POST /api/receptionist/chat
 * Header: x-clinic-id: smilecare
 * Body: { sessionId, message }
 */
router.post("/chat", async (req, res) => {
  try {
    const { sessionId, message } = req.body;
    if (!sessionId || !message) {
      return res.status(400).json({ error: "Both sessionId and message are required" });
    }

    const history = chatSessions[sessionId] || [];
    const { reply, updatedHistory } = await handleReceptionistMessage(
      message,
      history,
      req.tenant.models,
      req.tenant.clinic
    );

    chatSessions[sessionId] = updatedHistory;
    res.json({ reply });
  } catch (err) {
    console.error("[Chat] Error:", err.message);
    res.status(500).json({ error: "Error occurred while processing chat" });
  }
});

/**
 * VOICE CALL (Twilio)
 * Twilio number ka webhook isi URL par set hoga:
 * POST /api/receptionist/voice/incoming
 * Header (Twilio config mein set karein): x-clinic-id: smilecare
 */
router.post("/voice/incoming", (req, res) => {
  const callSid = req.body.CallSid;
  callSessions[callSid] = [];

  // Twilio <Gather input="speech"> khud hi call karne wale ki awaaz
  // ko text mein convert kar deta hai (built-in STT) — hume alag se
  // Whisper/Deepgram setup nahi karna padta shuru mein.
  const twiml = `
    <Response>
      <Gather input="speech" action="/api/receptionist/voice/process" method="POST" speechTimeout="auto" language="ur-PK">
        <Say language="en-US">Welcome to ${req.tenant.clinic.name}. Welcome you like to book an appointment?</Say>
      </Gather>
      <Say>No response received. Please call again.</Say>
    </Response>
  `.trim();

  res.type("text/xml").send(twiml);
});

/**
 * Twilio speech result yahan aata hai, hum usay LLM se process karke
 * TwiML <Say> ke zariye jawab bolte hain aur <Gather> se agli baat sunte hain.
 * POST /api/receptionist/voice/process
 */
router.post("/voice/process", async (req, res) => {
  try {
    const callSid = req.body.CallSid;
    const speechText = req.body.SpeechResult || "";
    const history = callSessions[callSid] || [];

    const { reply, updatedHistory } = await handleReceptionistMessage(
      speechText,
      history,
      req.tenant.models,
      req.tenant.clinic
    );
    callSessions[callSid] = updatedHistory;

    const twiml = `
      <Response>
        <Gather input="speech" action="/api/receptionist/voice/process" method="POST" speechTimeout="auto" language="ur-PK">
          <Say language="en-US">${escapeXml(reply)}</Say>
        </Gather>
        <Say>Thank you, goodbye.</Say>
      </Response>
    `.trim();

    res.type("text/xml").send(twiml);
  } catch (err) {
    console.error("[Voice] Error:", err.message);
    res.type("text/xml").send(`<Response><Say>Sorry, there is an error in the system.</Say></Response>`);
  }
});

function escapeXml(str) {
  return str.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

module.exports = router;
