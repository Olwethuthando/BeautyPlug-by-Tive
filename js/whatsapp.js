import { SALON, CALLMEBOT_APIKEY } from "./config.js";

/* ---------- Helpers ---------- */

/** "083 275 9684" / "+27 83..." / "0832759684" -> "27832759684" */
export function toIntl(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0") && d.length === 10) d = "27" + d.slice(1);
  return d;
}

export function isValidPhone(phone) {
  const d = toIntl(phone);
  return d.length >= 11 && d.length <= 13;
}

export function waLink(phone, text) {
  return `https://wa.me/${toIntl(phone)}?text=${encodeURIComponent(text)}`;
}

export function prettyDate(dateStr) {
  const d = new Date(dateStr + "T00:00:00");
  return d.toLocaleDateString("en-ZA", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
}

export function arriveBy(time) {
  const [h, m] = time.split(":").map(Number);
  const t = h * 60 + m - SALON.arriveEarlyMinutes;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/* ---------- Message templates (edit wording here) ---------- */

export const MSG = {
  // Client -> Tive, straight after booking
  newRequestToTive: (b) =>
    `Hi Tive 💗 I've just booked on the Beauty Plug website.\n\n` +
    `Name: ${b.name}\nSet: ${b.serviceName} (R${b.price})\nDate: ${prettyDate(b.date)}\nTime: ${b.time}\n` +
    (b.notes ? `Notes: ${b.notes}\n` : "") +
    `\nPlease confirm my slot. Thank you!`,

  // Tive -> client, when she accepts
  confirmed: (b) =>
    `Hi ${firstName(b.name)} 💗\n\n` +
    `You have been booked for your lash appointment with Beauty Plug by Tivetonkhe.\n\n` +
    `Set: ${b.serviceName}\nDate: ${prettyDate(b.date)}\nTime: ${b.time}\nPrice: R${b.price}\n\n` +
    `Please arrive ${SALON.arriveEarlyMinutes} minutes prior (by ${arriveBy(b.time)}).\n` +
    `Address: ${SALON.address}\n\nSee you soon! — Tive`,

  // Tive -> client, when she declines a request
  declined: (b) =>
    `Hi ${firstName(b.name)}, thank you for booking with Beauty Plug. ` +
    `Unfortunately I can't take the ${b.time} slot on ${prettyDate(b.date)}. ` +
    `Please pick another time on the website, or reply here and I'll help you find one. — Tive`,

  // Tive -> client, when she cancels a confirmed booking
  cancelled: (b, reason) =>
    `Hi ${firstName(b.name)}, I'm so sorry — I have to cancel your ${b.serviceName} appointment ` +
    `on ${prettyDate(b.date)} at ${b.time}` +
    (reason ? ` (${reason})` : "") +
    `. Please reply here and I'll get you into a new slot as soon as possible. — Tive`,

  // Tive -> client, when she moves a booking to a new time
  rescheduled: (b, newDate, newTime, reason) =>
    `Hi ${firstName(b.name)}, I'm sorry — ` +
    (reason ? `${reason}, so ` : "") +
    `I can't do your ${b.serviceName} appointment on ${prettyDate(b.date)} at ${b.time}.\n\n` +
    `Could you come on ${prettyDate(newDate)} at ${newTime} instead? I'm holding that slot for you.\n\n` +
    `Reply YES to confirm, or let me know what works better. — Tive`,

  // Tive -> client, once client agrees to the new time
  rescheduleConfirmed: (b) =>
    `Thank you ${firstName(b.name)} 💗 Your appointment is moved and confirmed.\n\n` +
    `Set: ${b.serviceName}\nDate: ${prettyDate(b.date)}\nTime: ${b.time}\n\n` +
    `Please arrive ${SALON.arriveEarlyMinutes} minutes prior (by ${arriveBy(b.time)}). — Tive`
};

function firstName(n) {
  return String(n || "").trim().split(/\s+/)[0] || "there";
}

/* ---------- Optional automatic ping to Tive (CallMeBot) ---------- */
export async function autoNotifyTive(text) {
  if (!CALLMEBOT_APIKEY) return false;
  try {
    const url =
      `https://api.callmebot.com/whatsapp.php?phone=${SALON.whatsapp}` +
      `&text=${encodeURIComponent(text)}&apikey=${encodeURIComponent(CALLMEBOT_APIKEY)}`;
    await fetch(url, { mode: "no-cors" });
    return true;
  } catch (e) {
    return false;
  }
}
