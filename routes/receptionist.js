const express = require("express");
const router = express.Router();
const resolveTenant = require("../middleware/resolveTenant");
const { handleReceptionistMessage, FALLBACK_REPLY } = require("../services/aiReceptionist");

// In-memory conversation store (demo ke liye). Production mein Redis/DB use karein.
const chatSessions = {};
const callSessions = {};

/**
 * PHONE CALL KI ZABANEIN
 * stt        = Twilio <Gather> ka speech recognition language code (caller ki awaaz samajhne ke liye)
 * voice      = <Say> ki awaaz, ttsLanguage = us awaaz ki language
 * scriptNote = AI ko batata hai ke jawab kis script mein likhe taake awaaz sahi bole
 *
 * Twilio ki published voice list mein Urdu awaaz nahi mili, isliye Urdu ke liye
 * Hindi awaaz use ho rahi hai (bolchaal mein Hindustani/Urdu milti julti hain).
 * Is ka asar asli call karke check karna zaroori hai. Baad mein koi behtar Urdu awaaz
 * mil jaye to sirf neeche "ur" wali voice/ttsLanguage/scriptNote badalni hongi.
 * Speech recognition ka ur-PK bhi Twilio console mein ek baar test kar lein.
 */
const VOICE_CONFIG = {
  en: {
    stt: "en-US",
    voice: "Polly.Joanna",
    ttsLanguage: "en-US",
    scriptNote: "Write in plain English.",
    greeting: (name) => `Welcome to ${name}. Would you like to book an appointment?`,
    noInput: "We did not hear anything. Please call again.",
    goodbye: "Thank you. Goodbye.",
    error: "Sorry, something went wrong.",
  },
  ur: {
    stt: "ur-PK",
    voice: "Google.hi-IN-Standard-E",
    ttsLanguage: "hi-IN",
    scriptNote:
      "The voice is a Hindi voice, so write your reply in Devanagari script using simple everyday Hindustani words that an Urdu speaker understands. Avoid heavy Sanskrit words.",
    greeting: (name) => `${name} में आपका स्वागत है। क्या आप अपॉइंटमेंट बुक करना चाहते हैं?`,
    noInput: "कोई आवाज़ नहीं सुनाई दी। कृपया दोबारा कॉल करें।",
    goodbye: "शुक्रिया, अल्लाह हाफ़िज़।",
    error: "माफ़ कीजिए, कुछ गड़बड़ हो गई।",
  },
  ar: {
    stt: "ar-SA",
    voice: "Google.ar-XA-Standard-A",
    ttsLanguage: "ar-XA",
    scriptNote: "Write in Arabic script.",
    greeting: (name) => `مرحباً بكم في ${name}. هل تريدون حجز موعد؟`,
    noInput: "لم نسمع شيئاً. يرجى الاتصال مرة أخرى.",
    goodbye: "شكراً لكم. مع السلامة.",
    error: "عذراً، حدث خطأ ما.",
  },
};
// Roman Urdu sirf likhne ke liye hai; phone par bolne ke liye Urdu wali setting use hoti hai
VOICE_CONFIG.roman = VOICE_CONFIG.ur;

function getVoiceConfig(clinic) {
  return VOICE_CONFIG[clinic.language] || VOICE_CONFIG.en;
}

function escapeXml(str) {
  return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function say(cfg, text) {
  return `<Say voice="${cfg.voice}" language="${cfg.ttsLanguage}">${escapeXml(text)}</Say>`;
}

router.use(resolveTenant);

/**
 * CHAT WIDGET
 * POST /api/receptionist/chat
 * Header: x-clinic-id: smilecare
 * Body: { sessionId, message, lang }   (lang optional: website par patient ne jo zaban chuni)
 */
router.post("/chat", async (req, res) => {
  try {
    const { sessionId, message, lang } = req.body;
    if (!sessionId || !message) {
      return res.status(400).json({ error: "sessionId and message are required" });
    }

    const history = chatSessions[sessionId] || [];
    const { reply, updatedHistory } = await handleReceptionistMessage(
      message,
      history,
      req.tenant.models,
      req.tenant.clinic,
      { channel: "chat", langHint: lang }
    );

    chatSessions[sessionId] = updatedHistory;
    res.json({ reply });
  } catch (err) {
    console.error("[Chat] Error:", err.message);
    const fallback = FALLBACK_REPLY[req.tenant.clinic.language] || FALLBACK_REPLY.en;
    res.status(500).json({ error: "Chat error", reply: fallback });
  }
});

/**
 * VOICE CALL (Twilio)
 * Twilio number ka webhook (clinic ka subdomain query mein dena zaroori hai,
 * kyunke Twilio custom headers nahi bhej sakta):
 *   POST https://<aapka-url>/api/receptionist/voice/incoming?clinic=smilecare
 */
router.post("/voice/incoming", (req, res) => {
  const clinic = req.tenant.clinic;
  const cfg = getVoiceConfig(clinic);
  callSessions[req.body.CallSid] = [];

  const action = `/api/receptionist/voice/process?clinic=${encodeURIComponent(clinic.subdomain)}`;
  const twiml = `
    <Response>
      <Gather input="speech" action="${action}" method="POST" speechTimeout="auto" language="${cfg.stt}">
        ${say(cfg, cfg.greeting(clinic.name))}
      </Gather>
      ${say(cfg, cfg.noInput)}
    </Response>
  `.trim();

  res.type("text/xml").send(twiml);
});

/**
 * Caller ki baat (speech-to-text) yahan aati hai; AI jawab deta hai aur Twilio bolta hai.
 * POST /api/receptionist/voice/process?clinic=smilecare
 */
router.post("/voice/process", async (req, res) => {
  const clinic = req.tenant.clinic;
  const cfg = getVoiceConfig(clinic);

  try {
    const callSid = req.body.CallSid;
    const speechText = req.body.SpeechResult || "";
    const history = callSessions[callSid] || [];

    const { reply, updatedHistory } = await handleReceptionistMessage(
      speechText,
      history,
      req.tenant.models,
      clinic,
      { channel: "voice", voiceScriptNote: cfg.scriptNote }
    );
    callSessions[callSid] = updatedHistory;

    const action = `/api/receptionist/voice/process?clinic=${encodeURIComponent(clinic.subdomain)}`;
    const twiml = `
      <Response>
        <Gather input="speech" action="${action}" method="POST" speechTimeout="auto" language="${cfg.stt}">
          ${say(cfg, reply)}
        </Gather>
        ${say(cfg, cfg.goodbye)}
      </Response>
    `.trim();

    res.type("text/xml").send(twiml);
  } catch (err) {
    console.error("[Voice] Error:", err.message);
    res.type("text/xml").send(`<Response>${say(cfg, cfg.error)}</Response>`);
  }
});

module.exports = router;
