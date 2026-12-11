// Texts sent to patients (SMS / WhatsApp / email), written in the clinic's language.
// To add a language: add a block here and the matching code in Clinic.js / clinicSettings.js.

const LOCALES = { en: "en-US", roman: "en-GB", ur: "ur-PK", ar: "ar-SA-u-ca-gregory" };

const TEXT = {
  en: {
    reminder: (clinic, when) => `Reminder: you have an appointment at ${clinic} on ${when}.`,
    reminderSubject: "Appointment Reminder",
    review: (clinic, link) => `How was your visit to ${clinic}? Please share your feedback: ${link}`,
    reviewSubject: "Share your feedback",
  },
  roman: {
    reminder: (clinic, when) => `Yaad dahani: ${clinic} mein aap ki appointment ${when} ko hai.`,
    reminderSubject: "Appointment ki Yaad Dahani",
    review: (clinic, link) => `${clinic} mein aap ki visit kaisi rahi? Apna feedback yahan dein: ${link}`,
    reviewSubject: "Apna Feedback Dein",
  },
  ur: {
    reminder: (clinic, when) => `یاد دہانی: ${clinic} میں آپ کی اپوائنٹمنٹ ${when} کو ہے۔`,
    reminderSubject: "اپوائنٹمنٹ کی یاد دہانی",
    review: (clinic, link) => `${clinic} میں آپ کی وزٹ کیسی رہی؟ اپنی رائے یہاں دیں: ${link}`,
    reviewSubject: "اپنی رائے دیں",
  },
  ar: {
    reminder: (clinic, when) => `تذكير: لديك موعد في ${clinic} بتاريخ ${when}.`,
    reminderSubject: "تذكير بالموعد",
    review: (clinic, link) => `كيف كانت زيارتك إلى ${clinic}؟ شاركنا رأيك: ${link}`,
    reviewSubject: "شاركنا رأيك",
  },
};

function getText(language) {
  return TEXT[language] || TEXT.en;
}

function formatWhen(date, language) {
  return new Date(date).toLocaleString(LOCALES[language] || LOCALES.en);
}

module.exports = { getText, formatWhen };
