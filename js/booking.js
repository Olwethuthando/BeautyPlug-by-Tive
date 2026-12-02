import { initStore, slotId, localDate } from "./store.js";
import { SERVICE_GROUPS, serviceById, rand, REMOVALS, combine } from "./services-data.js";
import { OPEN_WEEKDAYS, SLOT_TIMES, DAYS_VISIBLE, SALON, DEFAULT_CLOSED_TIMES } from "./config.js";
import { MSG, waLink, toIntl, isValidPhone, prettyDate, autoNotifyTive, arriveBy } from "./whatsapp.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_PAGES = 8; // how far ahead clients can book (8 x 7 days)

const state = { group: null, serviceId: null, addon: null, page: 0, date: null, time: null, slots: {}, busy: false };
let store;

{
  const fromHash = location.hash.replace("#", "");
  state.group = SERVICE_GROUPS.some((g) => g.id === fromHash) ? fromHash : SERVICE_GROUPS[0].id;
  renderGroups();
  ["name", "phone", "notes"].forEach((id) => $(id).addEventListener("input", updateSummary));
  $("prevWeek").addEventListener("click", () => changePage(-1));
  $("nextWeek").addEventListener("click", () => changePage(1));
  $("submitBtn").addEventListener("click", submit);
  start();
}

async function start() {
  store = await initStore();
  await loadPage(true);
}

/* ---------------- Step 1: set ---------------- */
function renderGroups() {
  $("groupChips").innerHTML = SERVICE_GROUPS.map(
    (g) => `<button class="chip ${g.id === state.group ? "selected" : ""}" data-g="${g.id}">${esc(g.name)}</button>`
  ).join("");
  $("groupChips").querySelectorAll(".chip").forEach((b) =>
    b.addEventListener("click", () => {
      state.group = b.dataset.g;
      state.serviceId = null;
      state.addon = null;
      renderGroups();
      updateSummary();
    })
  );
  const g = SERVICE_GROUPS.find((x) => x.id === state.group);
  $("optList").innerHTML = g.items
    .map(
      (i) => `<button class="opt ${i.id === state.serviceId ? "selected" : ""}" data-s="${i.id}" aria-pressed="${i.id === state.serviceId}">
        <span>${esc(i.name)}</span><span class="amt">${rand(i.price)}</span></button>`
    )
    .join("");
  $("optList").querySelectorAll(".opt").forEach((b) =>
    b.addEventListener("click", () => {
      state.serviceId = b.dataset.s;
      renderGroups();
      updateSummary();
    })
  );

  // Removal add-on: offered with any lash set (not when the booking IS a removal)
  const showAddon = state.group !== "other";
  $("addonBox").classList.toggle("hidden", !showAddon);
  if (!showAddon) return;
  const choices = [{ id: "", name: "No removal needed", price: 0 }, ...REMOVALS];
  $("addonList").innerHTML = choices
    .map((r) => {
      const sel = (state.addon || "") === r.id;
      return `<button class="opt ${sel ? "selected" : ""}" data-a="${r.id}" aria-pressed="${sel}">
        <span>${r.id ? "Yes — " + esc(r.name.replace(/^Lash removal \(|\)$/g, "")) : esc(r.name)}</span>
        <span class="amt">${r.price ? "+ " + rand(r.price) : ""}</span></button>`;
    })
    .join("");
  $("addonList").querySelectorAll(".opt").forEach((b) =>
    b.addEventListener("click", () => {
      state.addon = b.dataset.a || null;
      renderGroups();
      updateSummary();
    })
  );
}
const currentAddon = () => (state.group !== "other" && state.addon ? serviceById(state.addon) : null);

/* ---------------- Step 2: calendar ---------------- */
function today0() {
  const t = new Date();
  t.setHours(0, 0, 0, 0);
  return t;
}
function pageDays(page) {
  const t = today0();
  return Array.from({ length: DAYS_VISIBLE }, (_, i) => {
    const d = new Date(t);
    d.setDate(t.getDate() + page * DAYS_VISIBLE + i);
    return d;
  });
}
function timePassed(dateStr, time) {
  if (dateStr !== localDate(new Date())) return false;
  const [h, m] = time.split(":").map(Number);
  const now = new Date();
  return h * 60 + m <= now.getHours() * 60 + now.getMinutes() + 60; // need at least 1 hour notice
}
function slotStatus(dateStr, time) {
  if (timePassed(dateStr, time)) return "past";
  const s = state.slots[slotId(dateStr, time)];
  if (s === "open") return "free"; // Tive opened a normally-closed time
  if (!s && DEFAULT_CLOSED_TIMES.includes(time)) return "blocked";
  return s || "free";
}
function openCount(d) {
  if (!OPEN_WEEKDAYS.includes(d.getDay())) return 0;
  const ds = localDate(d);
  return SLOT_TIMES.filter((t) => slotStatus(ds, t) === "free").length;
}

async function loadPage(autoPick) {
  const days = pageDays(state.page);
  $("dayStrip").innerHTML = '<p class="muted" style="grid-column:1/-1">Checking availability…</p>';
  try {
    state.slots = await store.getSlotStates(localDate(days[0]), localDate(days[days.length - 1]));
  } catch (e) {
    console.error(e);
    state.slots = {};
    $("formError").textContent = "Couldn't load availability. Please check your connection and refresh.";
  }
  if (autoPick) {
    // Open on the first day that still has a free slot (may skip ahead a page).
    const first = days.find((d) => openCount(d) > 0);
    if (!first && state.page < MAX_PAGES - 1 && autoPick === true) {
      state.page++;
      return loadPage("again");
    }
    state.date = first ? localDate(first) : null;
    state.time = null;
  }
  renderDays();
  renderSlots();
  updateSummary();
}

function changePage(dir) {
  const next = state.page + dir;
  if (next < 0 || next >= MAX_PAGES) return;
  state.page = next;
  loadPage("nav");
}

function renderDays() {
  const days = pageDays(state.page);
  const f = (d) => d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
  $("rangeLabel").textContent = `${f(days[0])} – ${f(days[days.length - 1])}`;
  $("prevWeek").disabled = state.page === 0;
  $("nextWeek").disabled = state.page >= MAX_PAGES - 1;
  $("dayStrip").innerHTML = days
    .map((d) => {
      const ds = localDate(d);
      const closed = !OPEN_WEEKDAYS.includes(d.getDay());
      const n = openCount(d);
      const label = closed ? "Closed" : n ? `${n} open` : "Full";
      return `<button class="day-chip ${ds === state.date ? "selected" : ""}" data-d="${ds}" ${closed ? "disabled" : ""}
        aria-label="${prettyDate(ds)}, ${label}">
        <span class="dow">${DOW[d.getDay()]}</span><span class="dom">${d.getDate()}</span>
        <span class="open ${!n ? "full" : ""}">${label}</span></button>`;
    })
    .join("");
  $("dayStrip").querySelectorAll(".day-chip:not([disabled])").forEach((b) =>
    b.addEventListener("click", () => {
      state.date = b.dataset.d;
      state.time = null;
      renderDays();
      renderSlots();
      updateSummary();
    })
  );
}

function renderSlots() {
  if (!state.date) {
    $("selectedDateLabel").textContent = "Choose a day to see the open times.";
    $("slotGrid").innerHTML = "";
    return;
  }
  $("selectedDateLabel").textContent = prettyDate(state.date);
  const label = { pending: "Pending", taken: "Booked", blocked: "Unavailable", past: "Passed" };
  $("slotGrid").innerHTML = SLOT_TIMES.map((t) => {
    const st = slotStatus(state.date, t);
    const free = st === "free";
    return `<button class="slot ${st} ${state.time === t ? "selected" : ""}" data-t="${t}" ${free ? "" : "disabled"}>
      ${t}${free ? "" : `<small>${label[st] || "Booked"}</small>`}</button>`;
  }).join("");
  $("slotGrid").querySelectorAll(".slot:not([disabled])").forEach((b) =>
    b.addEventListener("click", () => {
      state.time = b.dataset.t;
      renderSlots();
      updateSummary();
    })
  );
}

/* ---------------- Summary + submit ---------------- */
function updateSummary() {
  const s = serviceById(state.serviceId);
  $("sumSet").textContent = s ? s.name : "—";
  $("sumDate").textContent = state.date
    ? new Date(state.date + "T00:00:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" })
    : "—";
  $("sumTime").textContent = state.time || "—";
  const add = currentAddon();
  $("sumAddK").classList.toggle("hidden", !add);
  $("sumAdd").classList.toggle("hidden", !add);
  const addLabel = add ? add.name.replace(/^Lash removal \((.*)\)$/, "$1") : "";
  $("sumAdd").textContent = add ? `${addLabel.charAt(0).toUpperCase() + addLabel.slice(1)} · ${rand(add.price)}` : "";
  $("sumPrice").textContent = s ? rand(s.price + (add ? add.price : 0)) : "—";
  const ready = s && state.date && state.time && $("name").value.trim() && $("phone").value.trim();
  $("submitBtn").disabled = !ready || state.busy;
  if (ready) $("formError").textContent = "";
}

async function submit() {
  const s = serviceById(state.serviceId);
  const name = $("name").value.trim();
  const phone = $("phone").value.trim();
  if (!s || !state.date || !state.time) return;
  if (name.length < 2) return ($("formError").textContent = "Please enter your name.");
  if (!isValidPhone(phone)) return ($("formError").textContent = "Please enter a valid WhatsApp number, e.g. 083 123 4567.");

  const booking = {
    name,
    phone: toIntl(phone),
    phoneDisplay: phone,
    serviceId: s.id,
    group: s.group,
    ...combine(s, currentAddon()),
    date: state.date,
    time: state.time,
    notes: $("notes").value.trim().slice(0, 500)
  };

  state.busy = true;
  $("submitBtn").textContent = "Sending…";
  updateSummary();
  try {
    await store.createBooking(booking);
    showDone(booking);
    autoNotifyTive(MSG.newRequestToTive(booking));
  } catch (e) {
    console.error(e);
    if (String(e.message).includes("SLOT_TAKEN")) {
      $("formError").textContent = "Sorry — someone has just taken that time. Please choose another slot.";
      state.time = null;
      await loadPage(false);
    } else if (String(e.message).startsWith("RULES")) {
      $("formError").textContent = "Bookings are being set up right now and couldn't be saved. Please WhatsApp Tive on " + SALON.phoneDisplay + " to book.";
    } else {
      $("formError").textContent = "Something went wrong sending your booking. Please try again, or WhatsApp Tive on " + SALON.phoneDisplay + ".";
    }
  } finally {
    state.busy = false;
    $("submitBtn").textContent = "Request this slot";
    updateSummary();
  }
}

function showDone(b) {
  $("bookingForm").classList.add("hidden");
  $("doneView").classList.remove("hidden");
  const rows = [
    ["Set", `${b.serviceName} (${rand(b.price)})`],
    ["Date", prettyDate(b.date)],
    ["Time", `${b.time} — please arrive by ${arriveBy(b.time)}`],
    ["Where", SALON.address],
    ["Status", "Pending — waiting for Tive to confirm"]
  ];
  $("doneDetails").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("");
  $("waTive").href = waLink(SALON.whatsapp, MSG.newRequestToTive(b));
  document.getElementById("bookingSection").scrollIntoView({ behavior: "smooth" });
}
