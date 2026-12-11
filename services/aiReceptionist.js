const Anthropic = require("@anthropic-ai/sdk");

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

// Model ka naam .env se badal sakte hain (kam kharche ke liye claude-haiku-5-5 try kar sakte hain)
const MODEL = process.env.ANTHROPIC_MODEL || "claude-sonnet-5-5";

// Clinic/website ki supported zabanein
const LANGUAGE_NAMES = {
  en: "English",
  ur: "Urdu (written in Urdu script)",
  roman: "Roman Urdu (Urdu written in Latin letters)",
  ar: "Arabic (written in Arabic script)",
};

// AI jawab na de paye to patient ko uski zaban mein ye message jata hai
const FALLBACK_REPLY = {
  en: "Sorry, something went wrong. Please try again.",
  ur: "معذرت، کچھ مسئلہ ہو گیا۔ براہ کرم دوبارہ کوشش کریں۔",
  roman: "Maazrat, kuch masla ho gaya. Barah-e-meherbani dobara koshish karein.",
  ar: "عذراً، حدث خطأ ما. يرجى المحاولة مرة أخرى.",
};

// LLM ko diye jane wale tools. Descriptions English mein hain taake AI har zaban mein sahi kaam kare.
const tools = [
  {
    name: "check_availability",
    description: "Check the free appointment time slots of a doctor on a given date.",
    input_schema: {
      type: "object",
      properties: {
        doctorName: { type: "string", description: "Doctor's name (optional)" },
        date: { type: "string", description: "Date in YYYY-MM-DD format" },
      },
      required: ["date"],
    },
  },
  {
    name: "book_appointment",
    description:
      "Book an appointment once the patient has confirmed the doctor, date and time. Needs the patient's name and phone number.",
    input_schema: {
      type: "object",
      properties: {
        patientName: { type: "string" },
        patientPhone: { type: "string" },
        doctorName: { type: "string", description: "Doctor's name (optional)" },
        dateTime: { type: "string", description: "Local time in ISO format: YYYY-MM-DDTHH:mm:ss" },
      },
      required: ["patientName", "patientPhone", "dateTime"],
    },
  },
  {
    name: "get_clinic_info",
    description: "Get general information about the clinic such as opening hours.",
    input_schema: { type: "object", properties: {} },
  },
];

// Server ke local time ko YYYY-MM-DDTHH:mm:ss string mein badalta hai.
// (Pehle toISOString() use hota tha jo UTC deta hai, is wajah se Pakistan jaise
// timezone mein booked slots "free" nazar aate the.)
function toLocalIso(d) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(
    d.getMinutes()
  )}:${p(d.getSeconds())}`;
}

/**
 * LLM ke function call ko asal tenant DB operation mein convert karta hai.
 * Error messages English mein hain; AI unhe patient ki zaban mein samjha deta hai.
 */
async function executeFunction(name, input, models, clinic, channel) {
  const { Doctor, Patient, Appointment } = models;

  if (name === "check_availability") {
    const doctorQuery = input.doctorName ? { name: new RegExp(input.doctorName, "i") } : {};
    const doctors = await Doctor.find(doctorQuery);
    if (doctors.length === 0) return { error: "Doctor not found" };

    const dayStart = new Date(`${input.date}T00:00:00`);
    const dayEnd = new Date(`${input.date}T23:59:59`);

    const booked = await Appointment.find({
      doctorId: { $in: doctors.map((d) => d._id) },
      dateTime: { $gte: dayStart, $lte: dayEnd },
      status: "booked",
    });

    // Simple version: clinic 10am-6pm, 1-hour slots
    const allSlots = [];
    for (let h = 10; h < 18; h++) {
      allSlots.push(`${input.date}T${String(h).padStart(2, "0")}:00:00`);
    }
    const bookedTimes = booked.map((b) => toLocalIso(b.dateTime));
    const now = new Date();
    const available = allSlots.filter((s) => !bookedTimes.includes(s) && new Date(s) > now);

    return { doctor: doctors[0].name, date: input.date, availableSlots: available };
  }

  if (name === "book_appointment") {
    let patient = await Patient.findOne({ phone: input.patientPhone });
    if (!patient) {
      patient = await Patient.create({ name: input.patientName, phone: input.patientPhone });
    }

    const doctorQuery = input.doctorName ? { name: new RegExp(input.doctorName, "i") } : {};
    let doctor = await Doctor.findOne(doctorQuery);
    if (!doctor) doctor = await Doctor.findOne(); // fallback: pehla available doctor
    if (!doctor) return { error: "No doctor is set up in this clinic yet" };

    const when = new Date(input.dateTime);
    const clash = await Appointment.findOne({ doctorId: doctor._id, dateTime: when, status: "booked" });
    if (clash) return { error: "That slot was just taken. Please offer the patient another time." };

    const appointment = await Appointment.create({
      patientId: patient._id,
      doctorId: doctor._id,
      dateTime: when,
      source: channel === "voice" ? "call" : "chat",
    });

    return {
      success: true,
      patient: patient.name,
      doctor: doctor.name,
      dateTime: input.dateTime,
      appointmentId: appointment._id,
    };
  }

  if (name === "get_clinic_info") {
    return { clinicName: clinic.name, openingHours: "Monday to Saturday, 10am - 6pm" };
  }

  return { error: "Unknown function" };
}

function buildSystemPrompt(clinic, options) {
  const { channel, preferredLang, voiceScriptNote } = options;
  const now = new Date();
  const isoDate = toLocalIso(now).slice(0, 10);
  const weekday = now.toLocaleDateString("en-US", { weekday: "long" });
  const preferredName = LANGUAGE_NAMES[preferredLang];

  let prompt = `You are the AI receptionist of "${clinic.name}", a dental clinic.
Today is ${weekday}, ${isoDate}. Use this to understand words like "today", "tomorrow" or "next Monday".

What you do:
- Help patients book appointments and tell them which time slots are free.
- Answer general questions about the clinic.
- You are not a doctor. For medical questions give only general information and suggest booking a visit.

Language rules:
- Always reply in the same language the patient writes in. If they write Urdu with Latin letters (Roman Urdu), reply in Roman Urdu.
- If the patient switches language, switch with them. Do not mix languages unless the patient does.
- If you cannot tell the language yet (for example only a greeting or a name), use ${preferredName}.

Booking rules:
- Before booking you need the patient's full name and phone number. Ask for anything that is missing.
- Offer only times returned by check_availability. Never invent a free slot.
- Repeat the doctor, date and time and ask the patient to confirm before you call book_appointment.
- After booking, confirm clearly and politely.

Keep replies short, polite and professional.`;

  if (channel === "voice") {
    prompt += `

This is a live phone call:
- Reply in one or two short sentences. No lists, no emojis, no special symbols.
- Say dates and times the way a person would say them aloud.
- ${voiceScriptNote || "Write in the normal script of the language the caller speaks."}`;
  }

  return prompt;
}

/**
 * Ek user message process karta hai aur LLM se reply generate karta hai.
 * Agar LLM tool call kare to usay execute kar ke result wapas bhejta hai.
 *
 * @param {string} userMessage
 * @param {Array} conversationHistory
 * @param {Object} models - tenant models
 * @param {Object} clinic - clinic document (master DB)
 * @param {Object} options - { channel: "chat"|"voice", langHint: "en"|"ur"|"roman"|"ar", voiceScriptNote }
 */
async function handleReceptionistMessage(userMessage, conversationHistory, models, clinic, options = {}) {
  const channel = options.channel || "chat";
  const defaultLang = LANGUAGE_NAMES[clinic.language] ? clinic.language : "en";
  const preferredLang = LANGUAGE_NAMES[options.langHint] ? options.langHint : defaultLang;

  const systemPrompt = buildSystemPrompt(clinic, {
    channel,
    preferredLang,
    voiceScriptNote: options.voiceScriptNote,
  });

  const messages = [...conversationHistory, { role: "user", content: userMessage }];

  let response = await anthropic.messages.create({
    model: MODEL,
    max_tokens: 1024,
    system: systemPrompt,
    tools,
    messages,
  });

  // Jab tak LLM function call karta rahe, usay execute kar ke result wapas bhejte rahein
  while (response.stop_reason === "tool_use") {
    const toolUseBlocks = response.content.filter((b) => b.type === "tool_use");
    messages.push({ role: "assistant", content: response.content });

    const toolResults = [];
    for (const block of toolUseBlocks) {
      const result = await executeFunction(block.name, block.input, models, clinic, channel);
      toolResults.push({
        type: "tool_result",
        tool_use_id: block.id,
        content: JSON.stringify(result),
      });
    }
    messages.push({ role: "user", content: toolResults });

    response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      system: systemPrompt,
      tools,
      messages,
    });
  }

  const textBlock = response.content.find((b) => b.type === "text");
  return {
    reply: textBlock ? textBlock.text : FALLBACK_REPLY[preferredLang],
    updatedHistory: messages.concat([{ role: "assistant", content: response.content }]),
  };
}

module.exports = { handleReceptionistMessage, FALLBACK_REPLY };
