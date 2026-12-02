/* ==========================================================================
   SALON SETTINGS — edit these freely, then re-upload this file.
   ========================================================================== */

export const SALON = {
  name: "Beauty Plug by Tivetonkhe",
  owner: "Tivetonkhe",
  // Tive's WhatsApp number in international format: 27 + number without the 0
  whatsapp: "27832759684",
  phoneDisplay: "083 275 9684",
  address: "1422 Emagadeni (Ignationz Carwash & Shisanyama)",
  instagram: "beautyplug_by_tivetonkhe",
  arriveEarlyMinutes: 10
};

/* Opening days: 0 = Sunday ... 6 = Saturday. Currently Monday–Saturday. */
export const OPEN_WEEKDAYS = [1, 2, 3, 4, 5, 6];

/* Appointment start times — each session is 1 hour 30 minutes. */
export const SLOT_TIMES = ["08:00", "09:30", "11:00", "12:30", "14:00", "15:30", "17:00"];
export const SESSION_MINUTES = 90;

/* Times that are CLOSED unless Tive opens them for a specific day from her
   dashboard (Time off tab). Currently none. Example: ["12:30"] */
export const DEFAULT_CLOSED_TIMES = [];

/* How many days ahead clients can see at once (one "page" of the calendar). */
export const DAYS_VISIBLE = 7;

/* --------------------------------------------------------------------------
   OPTIONAL: automatic WhatsApp alert to Tive when someone books.
   Uses the free CallMeBot service, which can only message Tive's own number.
   1. Tive saves +34 644 51 95 23 in her contacts (name it CallMeBot).
   2. From her WhatsApp she sends it:  I allow callmebot to send me messages
   3. She receives an API key — paste it below between the quotes.
   Leave it empty ("") to switch this off. The client still gets a button to
   send their booking to Tive on WhatsApp either way.
   -------------------------------------------------------------------------- */
export const CALLMEBOT_APIKEY = "";
