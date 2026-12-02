import { initStore, slotId, localDate } from "./store.js";
import { SLOT_TIMES, OPEN_WEEKDAYS, DEFAULT_CLOSED_TIMES, SESSION_MINUTES } from "./config.js";
import { SERVICE_GROUPS, ALL_SERVICES, serviceById, rand, REMOVALS, combine } from "./services-data.js";
import { MSG, waLink, prettyDate, toIntl, isValidPhone } from "./whatsapp.js";

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ACTIVE = ["pending", "confirmed", "moved"];
const shortDate = (ds) => new Date(ds + "T00:00:00").toLocaleDateString("en-ZA", { weekday: "short", day: "numeric", month: "short" });

let store;
const S = { bookings: [], blocks: [], opened: [], tab: "requests", period: "week", offset: 0 };

{
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => showTab(t.dataset.tab)));
  $("loginForm").addEventListener("submit", login);
  $("logoutBtn").addEventListener("click", () => store.signOut());
  $("refreshBtn").addEventListener("click", load);
  $("addBtn").addEventListener("click", addAppointment);
  $("resetBtn").addEventListener("click", resetPreview);
  $("blockForm").addEventListener("submit", addBlock);
  $("openForm").addEventListener("submit", openTime);
  $("openTime").innerHTML = DEFAULT_CLOSED_TIMES.map((t) => `<option>${t}</option>`).join("");
  $("openDate").value = localDate(new Date());
  if (!DEFAULT_CLOSED_TIMES.length) $("openForm").closest(".panel").hidden = true;
  $("blockTime").innerHTML = `<option value="ALL">All day</option>` + SLOT_TIMES.map((t) => `<option>${t}</option>`).join("");
  $("blockDate").value = localDate(new Date());
  $("periodChips").querySelectorAll(".chip").forEach((c) =>
    c.addEventListener("click", () => {
      S.period = c.dataset.p;
      S.offset = 0;
      $("periodChips").querySelectorAll(".chip").forEach((x) => x.classList.toggle("selected", x === c));
      renderMoney();
    })
  );
  $("perPrev").addEventListener("click", () => { S.offset--; renderMoney(); });
  $("perNext").addEventListener("click", () => { S.offset++; renderMoney(); });
  boot();
}

async function boot() {
  store = await initStore();
  $("loginHint").textContent = store.adminHint || "";
  $("resetBtn").hidden = store.mode !== "demo";
  store.onAuth((u) => {
    S.user = u ? u.email : "";
    $("loginView").classList.toggle("hidden", !!u);
    $("dashView").classList.toggle("hidden", !u);
    if (u) load();
  });
}

async function login(e) {
  e.preventDefault();
  $("loginError").textContent = "";
  try {
    await store.signIn($("email").value.trim(), $("password").value);
  } catch (err) {
    $("loginError").textContent = err.message.includes("preview") ? err.message : "Wrong email or password.";
  }
}

async function load() {
  try {
    const ahead = new Date();
    ahead.setDate(ahead.getDate() + 120);
    let states;
    [S.bookings, S.blocks, states] = await Promise.all([store.listBookings(), store.listBlocks(), store.getSlotStates(todayStr(), localDate(ahead))]);
    S.opened = Object.entries(states).filter(([, v]) => v === "open").map(([k]) => ({ date: k.split("_")[0], time: k.split("_")[1] }))
      .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  } catch (e) {
    console.error(e);
    const perm = String(e.code || e.message).includes("permission");
    $("reqList").innerHTML = `<div class="empty-state" style="text-align:left;color:var(--ink)">
      <strong>${perm ? "Firebase refused access to the bookings." : "Couldn't load bookings."}</strong><br>
      ${perm
        ? "The email in the Firestore security rules must match the email you logged in with (" + esc(S.user || "") + ") exactly, in lowercase, and the rules must be published."
        : "Check your internet connection and tap Refresh."}
      <br><span class="muted small">Error: ${esc(e.code || e.message)}</span></div>`;
    return;
  }
  S.bookings.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  renderAll();
}

function renderAll() {
  renderRequests();
  renderUpcoming();
  renderPast();
  renderBlocks();
  renderOpened();
  renderMoney();
}

function showTab(name) {
  S.tab = name;
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  document.querySelectorAll("[data-panel]").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== name));
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
const todayStr = () => localDate(new Date());
function isPast(b) {
  const t = todayStr();
  if (b.date < t) return true;
  if (b.date > t) return false;
  const now = new Date();
  const [h, m] = b.time.split(":").map(Number);
  return h * 60 + m + 60 <= now.getHours() * 60 + now.getMinutes();
}
const amount = (b) => Number(b.amountPaid ?? b.price ?? 0);
const isEarned = (b) => (b.status === "confirmed" || b.status === "completed") && isPast(b);
const isAhead = (b) => (b.status === "confirmed" || b.status === "moved") && !isPast(b);
const byId = (id) => S.bookings.find((b) => b.id === id);
/* Freeing a normally-closed time (e.g. 13:00) puts it back to "open", since Tive had opened it. */
const freeSlot = (date, time) => ({ kind: "slot", date, time, state: DEFAULT_CLOSED_TIMES.includes(time) ? "open" : null });
/* A booking at a custom time also holds the standard slots it overlaps; free them all together. */
const freeOps = (b) => [freeSlot(b.date, b.time), ...(b.holds || []).map((t) => freeSlot(b.date, t))];
const mins = (t) => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };

async function save(ops, okMsg) {
  try {
    await store.apply(ops);
    if (okMsg) toast(okMsg);
    await load();
    return true;
  } catch (e) {
    console.error(e);
    toast("Couldn't save — please try again.");
    return false;
  }
}

function card(b, actions, extra = "") {
  const sample = (b.sample ? ' <span class="pill sample">sample</span>' : "") + (b.addedBy === "tive" ? ' <span class="pill">added by you</span>' : "");
  return `<div class="req ${esc(b.status)}">
    <div>
      <h4>${esc(b.name)}${sample}</h4>
      <div class="meta"><span class="when">${esc(shortDate(b.date))} · ${esc(b.time)}</span> · ${esc(b.serviceName)} · ${rand(amount(b))}</div>
      <div class="meta">WhatsApp: <a href="${waLink(b.phone, "")}" target="_blank" rel="noopener">${esc(b.phoneDisplay || b.phone)}</a>${b.notes ? ` · “${esc(b.notes)}”` : ""}</div>
      ${extra}
    </div>
    <div class="req-actions">${actions}</div>
  </div>`;
}
const btn = (cls, act, id, label) => `<button class="btn btn-sm ${cls}" data-act="${act}" data-id="${esc(id)}">${label}</button>`;

function bindActions(root) {
  root.querySelectorAll("[data-act]").forEach((el) => el.addEventListener("click", () => ACTIONS[el.dataset.act](byId(el.dataset.id))));
}

/* ------------------------------------------------------------------ */
/* Requests                                                            */
/* ------------------------------------------------------------------ */
function renderRequests() {
  const pend = S.bookings.filter((b) => b.status === "pending");
  const moved = S.bookings.filter((b) => b.status === "moved");
  $("reqCount").textContent = pend.length;
  $("reqCount").classList.toggle("hidden", !pend.length);
  $("reqList").innerHTML = pend.length
    ? pend.map((b) => card(b,
        btn("btn-accept", "accept", b.id, "Accept") + btn("btn-decline", "decline", b.id, "Decline"),
        isPast(b) ? `<div class="meta" style="color:var(--bad)">This time has already passed.</div>` : ""
      )).join("")
    : `<div class="empty-state">No new requests. New bookings show up here for you to accept.</div>`;
  $("movedHead").classList.toggle("hidden", !moved.length);
  $("movedList").innerHTML = moved.map((b) => card(b,
      btn("btn-accept", "agreed", b.id, "Client agreed") + btn("btn-move", "resendMove", b.id, "Resend message") + btn("btn-cancel", "cancel", b.id, "Cancel"),
      `<div class="meta">Moved from ${esc(shortDate(b.prevDate))} · ${esc(b.prevTime)} — new slot is held for them.</div>`
    )).join("");
  bindActions($("reqList"));
  bindActions($("movedList"));
}

/* ------------------------------------------------------------------ */
/* Upcoming                                                            */
/* ------------------------------------------------------------------ */
function renderUpcoming() {
  const up = S.bookings.filter((b) => b.status === "confirmed" && !isPast(b));
  if (!up.length) {
    $("upList").innerHTML = `<div class="empty-state">No confirmed appointments coming up yet.</div>`;
    return;
  }
  const days = {};
  up.forEach((b) => (days[b.date] = days[b.date] || []).push(b));
  $("upList").innerHTML = Object.entries(days).map(([d, list]) => `
    <div class="day-group"><h3>${d === todayStr() ? "Today — " : ""}${esc(prettyDate(d))}</h3>
      <div class="req-list">${list.map((b) => card(b,
        `<a class="btn btn-sm btn-wa" href="${waLink(b.phone, "")}" target="_blank" rel="noopener">WhatsApp</a>` +
        btn("btn-move", "move", b.id, "Move") + btn("btn-cancel", "cancel", b.id, "Cancel"))).join("")}
      </div></div>`).join("");
  bindActions($("upList"));
}

/* ------------------------------------------------------------------ */
/* Past                                                                */
/* ------------------------------------------------------------------ */
function renderPast() {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 60);
  const from = localDate(cutoff);
  const past = S.bookings
    .filter((b) => ["confirmed", "completed", "noshow"].includes(b.status) && isPast(b) && b.date >= from)
    .reverse();
  if (!past.length) {
    $("pastList").innerHTML = `<div class="empty-state">No past appointments in the last 60 days.</div>`;
    return;
  }
  $("pastList").innerHTML = `<div class="panel" style="padding:0.6rem 1.2rem"><table class="list stack">
    <thead><tr><th>Date</th><th>Client</th><th>Set</th><th class="r">Paid</th><th></th></tr></thead><tbody>
    ${past.map((b) => `<tr>
      <td data-l="Date">${esc(shortDate(b.date))} ${esc(b.time)}</td>
      <td data-l="Client">${esc(b.name)}${b.sample ? ' <span class="pill sample">sample</span>' : ""}</td>
      <td data-l="Set">${esc(b.serviceName)}</td>
      <td data-l="Paid" class="r">${b.status === "noshow" ? '<span class="pill">no-show</span>' : rand(amount(b))}</td>
      <td class="r"><div class="req-actions">
        ${b.status === "noshow"
          ? btn("btn-ghost", "undoNoshow", b.id, "Undo no-show")
          : btn("btn-ghost", "amount", b.id, "Edit amount") + btn("btn-decline", "noshow", b.id, "No-show")}
      </div></td></tr>`).join("")}
    </tbody></table></div>`;
  bindActions($("pastList"));
}

/* ------------------------------------------------------------------ */
/* Time off                                                            */
/* ------------------------------------------------------------------ */
async function addBlock(e) {
  e.preventDefault();
  const date = $("blockDate").value;
  const choice = $("blockTime").value;
  const reason = $("blockReason").value.trim();
  if (!date) return;
  const states = await store.getSlotStates(date, date);
  const times = choice === "ALL" ? SLOT_TIMES : [choice];
  const free = times.filter((t) => !states[slotId(date, t)] || states[slotId(date, t)] === "open");
  const skipped = times.length - free.length;
  if (!free.length) return toast("Those times are already booked or blocked.");
  const ops = free.flatMap((t) => [
    { kind: "slot", date, time: t, state: "blocked" },
    { kind: "block", date, time: t, reason }
  ]);
  if (await save(ops, `Blocked ${free.length} slot${free.length > 1 ? "s" : ""}${skipped ? ` (${skipped} already booked — left as is)` : ""}.`))
    $("blockReason").value = "";
}

function renderBlocks() {
  const t = todayStr();
  const list = S.blocks.filter((b) => b.date >= t).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  $("blockList").innerHTML = list.length
    ? list.map((b) => `<div class="req"><div><h4>${esc(prettyDate(b.date))} · ${esc(b.time)}</h4>
        <div class="meta">${esc(b.reason || "No reason given")}</div></div>
        <div class="req-actions"><button class="btn btn-sm btn-ghost" data-unblock="${esc(b.date)}|${esc(b.time)}">Unblock</button></div></div>`).join("")
    : `<div class="empty-state">No time blocked off.</div>`;
  $("blockList").querySelectorAll("[data-unblock]").forEach((el) =>
    el.addEventListener("click", () => {
      const [date, time] = el.dataset.unblock.split("|");
      save([{ kind: "slot", date, time, state: null }, { kind: "block", date, time, reason: null }], "Slot reopened.");
    })
  );
}

/* Opening a normally-closed time (school run) for one day */
async function openTime(e) {
  e.preventDefault();
  const date = $("openDate").value;
  const time = $("openTime").value;
  if (!date) return;
  const st = (await store.getSlotStates(date, date))[slotId(date, time)];
  if (st) return toast(st === "open" ? "That time is already open." : "That time is already booked or blocked.");
  save([{ kind: "slot", date, time, state: "open" }], `${time} is now open for bookings on ${shortDate(date)}.`);
}

function renderOpened() {
  $("openedList").innerHTML = S.opened.length
    ? S.opened.map((o) => `<div class="req"><div><h4>${esc(prettyDate(o.date))} · ${esc(o.time)}</h4>
        <div class="meta">Open for clients to book</div></div>
        <div class="req-actions"><button class="btn btn-sm btn-ghost" data-close-open="${esc(o.date)}|${esc(o.time)}">Close again</button></div></div>`).join("")
    : `<div class="empty-state">${DEFAULT_CLOSED_TIMES.join(", ")} is closed on all days right now.</div>`;
  $("openedList").querySelectorAll("[data-close-open]").forEach((el) =>
    el.addEventListener("click", () => {
      const [date, time] = el.dataset.closeOpen.split("|");
      save([{ kind: "slot", date, time, state: null }], `${time} closed again on ${shortDate(date)}.`);
    })
  );
}

/* ------------------------------------------------------------------ */
/* Tive adds an appointment herself — confirmed straight away          */
/* ------------------------------------------------------------------ */
function addAppointment() {
  let pickTime = null;
  const opts = SERVICE_GROUPS.map((g) => `<optgroup label="${esc(g.name)}">${g.items
    .map((i) => `<option value="${i.id}">${esc(i.name)} — ${rand(i.price)}</option>`).join("")}</optgroup>`).join("");
  modal(`<h3>Add an appointment</h3>
    <p class="muted small">For bookings made by phone, WhatsApp or walk-in. It's confirmed straight away and the client gets a WhatsApp confirmation.</p>
    <div class="field"><label for="aName">Client name</label><input id="aName" autocomplete="off"></div>
    <div class="field"><label for="aPhone">Client WhatsApp number</label><input id="aPhone" type="tel" inputmode="tel" placeholder="e.g. 083 123 4567"></div>
    <div class="field"><label for="aSet">Set</label><select id="aSet">${opts}</select></div>
    <div class="field"><label for="aAdd">Removal first?</label><select id="aAdd"><option value="">No removal</option>${REMOVALS
      .map((r) => `<option value="${r.id}">${esc(r.name)} — + ${rand(r.price)}</option>`).join("")}</select></div>
    <div class="field"><label for="aDate">Date</label><input type="date" id="aDate" value="${todayStr()}"></div>
    <label>Time</label>
    <p class="small muted" id="aDayNote" style="margin:0"></p>
    <div class="mini-slots" id="aSlots"></div>
    <div class="field"><label for="aOther">Or another time</label><input type="time" id="aOther" step="900"></div>
    <div class="field"><label for="aNotes">Notes (optional)</label><input id="aNotes"></div>
    <p class="form-error" id="aErr"></p>
    <div class="btn-row"><button class="btn btn-rose" id="aSave">Add &amp; send WhatsApp</button><button class="btn btn-ghost" data-close>Cancel</button></div>`,
    (m) => {
      const q = (sel) => m.querySelector(sel);
      const loadDay = async () => {
        const date = q("#aDate").value;
        pickTime = null;
        if (!date) return;
        const dow = new Date(date + "T00:00:00").getDay();
        q("#aDayNote").textContent = OPEN_WEEKDAYS.includes(dow) ? "" : "Heads up: the studio is normally closed this day.";
        const st = await store.getSlotStates(date, date);
        q("#aSlots").innerHTML = SLOT_TIMES.map((t) => {
          const raw = st[slotId(date, t)];
          const s = raw === "open" ? null : raw;
          const usuallyClosed = !raw && DEFAULT_CLOSED_TIMES.includes(t);
          return `<button class="slot" data-t="${t}" ${s ? "disabled" : ""}>${t}${s ? `<small>${s === "blocked" ? "Blocked" : s === "pending" ? "Pending" : "Booked"}</small>` : usuallyClosed ? "<small>Usually closed</small>" : ""}</button>`;
        }).join("");
        m.querySelectorAll("#aSlots .slot:not([disabled])").forEach((el) =>
          el.addEventListener("click", () => {
            pickTime = el.dataset.t;
            q("#aOther").value = "";
            m.querySelectorAll("#aSlots .slot").forEach((x) => x.classList.toggle("selected", x === el));
          }));
      };
      q("#aDate").addEventListener("change", loadDay);
      q("#aOther").addEventListener("input", () => {
        if (q("#aOther").value) {
          pickTime = null;
          m.querySelectorAll("#aSlots .slot").forEach((x) => x.classList.remove("selected"));
        }
      });
      loadDay();
      q("#aSave").addEventListener("click", async () => {
        const name = q("#aName").value.trim();
        const phone = q("#aPhone").value.trim();
        const svc = serviceById(q("#aSet").value);
        const date = q("#aDate").value;
        const time = pickTime || q("#aOther").value;
        const err = (t) => (q("#aErr").textContent = t);
        if (name.length < 2) return err("Please enter the client's name.");
        if (!isValidPhone(phone)) return err("Please enter a valid WhatsApp number, e.g. 083 123 4567.");
        if (!date || !time) return err("Please choose a date and a time.");
        const states = await store.getSlotStates(date, date);
        const st = states[slotId(date, time)];
        if (st && st !== "open") return err("That time is already " + (st === "blocked" ? "blocked" : "booked") + ". Choose another.");
        // A custom time (not one of the standard slots) must not overlap a 1h30 session,
        // and it takes the standard slots it overlaps so clients can't book on top of it.
        let holds = [];
        if (!SLOT_TIMES.includes(time)) {
          holds = SLOT_TIMES.filter((t) => Math.abs(mins(t) - mins(time)) < SESSION_MINUTES);
          const clash = holds.find((t) => states[slotId(date, t)] && states[slotId(date, t)] !== "open");
          if (clash) return err(`${time} overlaps the ${clash} appointment (sessions are 1 hr 30 min). Choose another time.`);
          const other = S.bookings.find((x) => x.date === date && ACTIVE.includes(x.status) && !SLOT_TIMES.includes(x.time) && Math.abs(mins(x.time) - mins(time)) < SESSION_MINUTES);
          if (other) return err(`${time} overlaps ${other.name}'s appointment at ${other.time}. Choose another time.`);
        }
        const b = {
          name, phone: toIntl(phone), phoneDisplay: phone, serviceId: svc.id, group: svc.group,
          ...combine(svc, svc.group === "other" ? null : serviceById(q("#aAdd").value)), date, time, notes: q("#aNotes").value.trim().slice(0, 500),
          status: "confirmed", addedBy: "tive", createdAt: Date.now(), confirmedAt: Date.now(), holds
        };
        const id = "t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        closeModal();
        const ok = await save([
          { kind: "booking", id, data: b },
          { kind: "slot", date, time, state: "taken" },
          ...holds.map((t) => ({ kind: "slot", date, time: t, state: "taken" }))
        ], "Appointment added.");
        if (ok) {
          showTab(isPast(b) ? "past" : "upcoming");
          waModal("Send the confirmation to " + name, b.phone, MSG.confirmed(b));
        }
      });
    });
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */
const ACTIONS = {
  async accept(b) {
    const ok = await save([
      { kind: "booking", id: b.id, data: { status: "confirmed", confirmedAt: Date.now() } },
      { kind: "slot", date: b.date, time: b.time, state: "taken" }
    ], "Booking accepted.");
    if (ok) waModal("Send the confirmation to " + b.name, b.phone, MSG.confirmed(b));
  },

  decline(b) {
    modal(`<h3>Decline this request?</h3>
      <p>${esc(b.name)} · ${esc(b.serviceName)} · ${esc(prettyDate(b.date))} at ${esc(b.time)}</p>
      <p class="muted">The slot opens up again for other clients.</p>
      <div class="btn-row"><button class="btn btn-decline" id="mYes">Decline</button><button class="btn btn-ghost" data-close>Keep it</button></div>`,
      (m) => m.querySelector("#mYes").addEventListener("click", async () => {
        closeModal();
        const ok = await save([
          { kind: "booking", id: b.id, data: { status: "declined", declinedAt: Date.now() } },
          ...freeOps(b)
        ], "Request declined.");
        if (ok) waModal("Let " + b.name + " know", b.phone, MSG.declined(b));
      }));
  },

  cancel(b) {
    modal(`<h3>Cancel ${esc(b.name)}'s appointment?</h3>
      <p>${esc(b.serviceName)} · ${esc(prettyDate(b.date))} at ${esc(b.time)}</p>
      <p class="muted">Would moving them to another time work instead? Use <strong>Move</strong> for that.</p>
      <div class="field"><label for="mReason">Reason (included in the WhatsApp message, optional)</label>
      <input id="mReason" placeholder="e.g. a family emergency"></div>
      <div class="btn-row"><button class="btn btn-decline" id="mYes">Cancel appointment</button>
      ${b.status === "confirmed" ? '<button class="btn btn-move" id="mMove">Move instead</button>' : ""}
      <button class="btn btn-ghost" data-close>Keep it</button></div>`,
      (m) => {
        m.querySelector("#mMove")?.addEventListener("click", () => { closeModal(); ACTIONS.move(b); });
        m.querySelector("#mYes").addEventListener("click", async () => {
          const reason = m.querySelector("#mReason").value.trim();
          closeModal();
          const ok = await save([
            { kind: "booking", id: b.id, data: { status: "cancelled", cancelReason: reason, cancelledAt: Date.now() } },
            ...freeOps(b)
          ], "Appointment cancelled.");
          if (ok) waModal("Let " + b.name + " know", b.phone, MSG.cancelled(b, reason));
        });
      });
  },

  move(b) {
    const d0 = new Date(b.date + "T00:00:00");
    d0.setDate(d0.getDate() + 1);
    let pick = null;
    modal(`<h3>Move ${esc(b.name)} to a new time</h3>
      <p class="muted">Now: ${esc(prettyDate(b.date))} at ${esc(b.time)} · ${esc(b.serviceName)}</p>
      <div class="field"><label for="mDate">New date</label><input type="date" id="mDate" min="${todayStr()}" value="${localDate(d0)}"></div>
      <p class="small muted" id="mDayNote"></p>
      <div class="mini-slots" id="mSlots"></div>
      <div class="field"><label for="mReason">Reason (included in the message, optional)</label><input id="mReason" placeholder="e.g. a family emergency"></div>
      <div class="btn-row"><button class="btn btn-rose" id="mYes" disabled>Hold new slot &amp; message client</button><button class="btn btn-ghost" data-close>Back</button></div>`,
      (m) => {
        const loadDay = async () => {
          const date = m.querySelector("#mDate").value;
          pick = null;
          m.querySelector("#mYes").disabled = true;
          if (!date) return;
          const dow = new Date(date + "T00:00:00").getDay();
          m.querySelector("#mDayNote").textContent = OPEN_WEEKDAYS.includes(dow) ? "" : "Heads up: the studio is normally closed this day.";
          const st = await store.getSlotStates(date, date);
          m.querySelector("#mSlots").innerHTML = SLOT_TIMES.map((t) => {
            const raw = st[slotId(date, t)];
            const s = raw === "open" ? null : raw;
            const passed = date === todayStr() && isPast({ date, time: t });
            const usuallyClosed = !raw && DEFAULT_CLOSED_TIMES.includes(t);
            return `<button class="slot" data-t="${t}" ${s || passed ? "disabled" : ""}>${t}${s ? `<small>${s === "blocked" ? "Blocked" : s === "pending" ? "Pending" : "Booked"}</small>` : usuallyClosed ? "<small>Usually closed</small>" : ""}</button>`;
          }).join("");
          m.querySelectorAll("#mSlots .slot:not([disabled])").forEach((el) =>
            el.addEventListener("click", () => {
              pick = { date, time: el.dataset.t };
              m.querySelectorAll("#mSlots .slot").forEach((x) => x.classList.toggle("selected", x === el));
              m.querySelector("#mYes").disabled = false;
            }));
        };
        m.querySelector("#mDate").addEventListener("change", loadDay);
        loadDay();
        m.querySelector("#mYes").addEventListener("click", async () => {
          if (!pick) return;
          const reason = m.querySelector("#mReason").value.trim();
          closeModal();
          const ok = await save([
            { kind: "booking", id: b.id, data: {
              status: "moved", date: pick.date, time: pick.time,
              prevDate: b.date, prevTime: b.time, moveReason: reason, movedAt: Date.now(), holds: [] } },
            ...freeOps(b),
            { kind: "slot", date: pick.date, time: pick.time, state: "taken" }
          ], "New slot held. Waiting for the client to agree.");
          if (ok) {
            waModal("Ask " + b.name + " about the new time", b.phone, MSG.rescheduled(b, pick.date, pick.time, reason));
            showTab("requests");
          }
        });
      });
  },

  resendMove(b) {
    const old = { ...b, date: b.prevDate, time: b.prevTime };
    waModal("Ask " + b.name + " about the new time", b.phone, MSG.rescheduled(old, b.date, b.time, b.moveReason));
  },

  async agreed(b) {
    const ok = await save([{ kind: "booking", id: b.id, data: { status: "confirmed", confirmedAt: Date.now() } }], "Moved appointment confirmed.");
    if (ok) waModal("Confirm the new time with " + b.name, b.phone, MSG.rescheduleConfirmed(b));
  },

  noshow(b) { save([{ kind: "booking", id: b.id, data: { status: "noshow" } }], "Marked as no-show."); },
  undoNoshow(b) { save([{ kind: "booking", id: b.id, data: { status: "completed" } }], "No-show removed."); },

  amount(b) {
    modal(`<h3>Amount paid</h3>
      <p class="muted">${esc(b.name)} · ${esc(b.serviceName)} (list price ${rand(b.price)})</p>
      <div class="field"><label for="mAmt">Amount in rand</label><input id="mAmt" type="number" min="0" step="10" inputmode="numeric" value="${amount(b)}"></div>
      <div class="btn-row"><button class="btn btn-primary" id="mYes">Save</button><button class="btn btn-ghost" data-close>Cancel</button></div>`,
      (m) => m.querySelector("#mYes").addEventListener("click", () => {
        const v = Math.max(0, Number(m.querySelector("#mAmt").value) || 0);
        closeModal();
        save([{ kind: "booking", id: b.id, data: { amountPaid: v, status: "completed" } }], "Amount saved.");
      }));
  }
};

/* ------------------------------------------------------------------ */
/* Money                                                               */
/* ------------------------------------------------------------------ */
function periodRange(type, offset) {
  const now = new Date();
  now.setHours(0, 0, 0, 0);
  let start, end, label, buckets;
  if (type === "week") {
    start = new Date(now);
    start.setDate(now.getDate() - ((now.getDay() + 6) % 7) + offset * 7);
    end = new Date(start);
    end.setDate(start.getDate() + 6);
    const f = (d) => d.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
    label = offset === 0 ? "This week" : `${f(start)} – ${f(end)}`;
    buckets = Array.from({ length: 7 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return { key: localDate(d), label: d.toLocaleDateString("en-ZA", { weekday: "short" }), test: (b) => b.date === localDate(d) };
    });
  } else if (type === "month") {
    start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
    label = start.toLocaleDateString("en-ZA", { month: "long", year: "numeric" });
    buckets = Array.from({ length: end.getDate() }, (_, i) => {
      const d = new Date(start.getFullYear(), start.getMonth(), i + 1);
      const n = i + 1;
      return { key: localDate(d), label: n === 1 || n % 5 === 0 ? String(n) : "", test: (b) => b.date === localDate(d) };
    });
  } else {
    start = new Date(now.getFullYear() + offset, 0, 1);
    end = new Date(now.getFullYear() + offset, 11, 31);
    label = String(start.getFullYear());
    buckets = Array.from({ length: 12 }, (_, i) => {
      const m = `${start.getFullYear()}-${String(i + 1).padStart(2, "0")}`;
      return { key: m, label: new Date(start.getFullYear(), i, 1).toLocaleDateString("en-ZA", { month: "short" }), test: (b) => b.date.startsWith(m) };
    });
  }
  return { from: localDate(start), to: localDate(end), label, buckets };
}

function sumUp(list) {
  return list.reduce((s, b) => s + amount(b), 0);
}

function renderMoney() {
  const r = periodRange(S.period, S.offset);
  const prev = periodRange(S.period, S.offset - 1);
  $("perLabel").textContent = r.label;
  $("perNext").disabled = S.offset >= 1;
  $("sampleNote").classList.toggle("hidden", !S.bookings.some((b) => b.sample));

  const inR = (b, rr) => b.date >= rr.from && b.date <= rr.to;
  const earned = S.bookings.filter((b) => inR(b, r) && isEarned(b));
  const ahead = S.bookings.filter((b) => inR(b, r) && isAhead(b));
  // For the current period, compare with the same point in the previous one
  // (e.g. Mon–Wed this week vs Mon–Wed last week), not the whole previous period.
  let prevTo = prev.to;
  const partial = S.offset === 0;
  if (partial) {
    const days = Math.round((new Date(todayStr() + "T00:00:00") - new Date(r.from + "T00:00:00")) / 86400000);
    const cut = new Date(prev.from + "T00:00:00");
    if (S.period === "year") cut.setFullYear(cut.getFullYear(), new Date().getMonth(), new Date().getDate());
    else if (S.period === "month") cut.setDate(Math.min(new Date().getDate(), new Date(cut.getFullYear(), cut.getMonth() + 1, 0).getDate()));
    else cut.setDate(cut.getDate() + days);
    prevTo = localDate(cut) < prev.to ? localDate(cut) : prev.to;
  }
  const prevEarned = sumUp(S.bookings.filter((b) => b.date >= prev.from && b.date <= prevTo && isEarned(b)));
  const total = sumUp(earned);
  const avg = earned.length ? total / earned.length : 0;
  const word = (partial ? "same point " : "") + { week: "last week", month: "last month", year: "last year" }[S.period];

  let delta = "";
  if (prevEarned > 0) {
    const pct = Math.round(((total - prevEarned) / prevEarned) * 100);
    delta = `<div class="d ${pct >= 0 ? "up" : "down"}">${pct >= 0 ? "▲" : "▼"} ${Math.abs(pct)}% vs ${word} (${rand(prevEarned)})</div>`;
  } else delta = `<div class="d">${word}: ${rand(prevEarned)}</div>`;

  $("stats").innerHTML = `
    <div class="stat hero-stat"><div class="k">Earned</div><div class="v">${rand(total)}</div>${delta}</div>
    <div class="stat"><div class="k">Still to come</div><div class="v">${rand(sumUp(ahead))}</div><div class="d">${ahead.length} booked appointment${ahead.length === 1 ? "" : "s"}</div></div>
    <div class="stat"><div class="k">Clients done</div><div class="v">${earned.length}</div><div class="d">appointments completed</div></div>
    <div class="stat"><div class="k">Average per client</div><div class="v">${rand(avg)}</div><div class="d">earned ÷ clients</div></div>`;

  // Chart
  $("chartTitle").textContent = { week: "Takings per day", month: "Takings per day", year: "Takings per month" }[S.period];
  const data = r.buckets.map((bk) => ({
    label: bk.label,
    e: sumUp(earned.filter(bk.test)),
    f: sumUp(ahead.filter(bk.test)),
    now: bk.key === todayStr() || (S.period === "year" && todayStr().startsWith(bk.key))
  }));
  const max = Math.max(1, ...data.map((d) => d.e + d.f));
  const showVals = data.length <= 12;
  $("chart").innerHTML = data.map((d) => {
    const he = (d.e / max) * 100, hf = (d.f / max) * 100;
    const tip = `${d.label}: earned ${rand(d.e)}${d.f ? `, still to come ${rand(d.f)}` : ""}`;
    return `<div class="col" title="${esc(tip)}">
      ${hf ? `<div class="bar future" style="height:${hf}%">${showVals && !he ? `<span class="val">${rand(d.f)}</span>` : ""}</div>` : ""}
      ${he ? `<div class="bar ${d.now ? "now" : ""}" style="height:${he}%;${hf ? "border-radius:0" : ""}">${showVals && !hf ? `<span class="val">${rand(d.e)}</span>` : ""}</div>` : ""}
      ${!he && !hf ? '<div class="bar" style="height:0;min-height:0"></div>' : ""}
    </div>`;
  }).join("");
  $("chartLabels").innerHTML = data.map((d) => `<span>${esc(d.label)}</span>`).join("");

  // Breakdowns (earned only)
  const bars = (rows) => {
    const top = Math.max(1, ...rows.map((x) => x.v));
    return rows.length
      ? rows.map((x) => `<div class="row"><span>${esc(x.k)}</span><div class="track"><div class="fill" style="width:${(x.v / top) * 100}%"></div></div><span class="num">${rand(x.v)} · ${x.n}</span></div>`).join("")
      : `<p class="muted" style="margin:0">Nothing earned in this period yet.</p>`;
  };
  const group = (keyFn) => {
    const m = {};
    earned.forEach((b) => {
      const k = keyFn(b);
      m[k] = m[k] || { k, v: 0, n: 0 };
      m[k].v += amount(b);
      m[k].n++;
    });
    return Object.values(m).sort((a, b) => b.v - a.v);
  };
  const gname = (b) => (SERVICE_GROUPS.find((g) => g.id === (b.group || String(b.serviceId).split("-")[0])) || { name: "Other" }).name;
  $("bySet").innerHTML = bars(group((b) => b.baseServiceName || b.serviceName));
  $("byStyle").innerHTML = bars(group(gname));

  const cancelled = S.bookings.filter((b) => inR(b, r) && b.status === "cancelled");
  const noshow = S.bookings.filter((b) => inR(b, r) && b.status === "noshow");
  $("lost").innerHTML = `<p style="margin:0 0 .3rem">Cancelled: <strong>${cancelled.length}</strong> (${rand(sumUp(cancelled))})</p>
    <p style="margin:0">No-shows: <strong>${noshow.length}</strong> (${rand(sumUp(noshow))})</p>`;
}

/* ------------------------------------------------------------------ */
/* Modal, WhatsApp composer, toast                                     */
/* ------------------------------------------------------------------ */
function modal(html, bind) {
  $("modalRoot").innerHTML = `<div class="modal-back"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const back = $("modalRoot").firstElementChild;
  back.addEventListener("click", (e) => { if (e.target === back) closeModal(); });
  back.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", closeModal));
  document.addEventListener("keydown", escClose);
  bind && bind(back);
  back.querySelector("input, textarea, button")?.focus();
}
function escClose(e) { if (e.key === "Escape") closeModal(); }
function closeModal() {
  $("modalRoot").innerHTML = "";
  document.removeEventListener("keydown", escClose);
}

function waModal(title, phone, text) {
  modal(`<h3>${esc(title)}</h3>
    <p class="muted small">Check the message, edit it if you like, then tap the green button — WhatsApp opens with it ready to send.</p>
    <textarea class="wa-text" id="waText">${esc(text)}</textarea>
    <div class="btn-row">
      <a class="btn btn-wa" id="waGo" href="${waLink(phone, text)}" target="_blank" rel="noopener">Open WhatsApp</a>
      <button class="btn btn-ghost" id="waCopy">Copy message</button>
      <button class="btn btn-ghost" data-close>Done</button>
    </div>`,
    (m) => {
      const ta = m.querySelector("#waText");
      ta.addEventListener("input", () => (m.querySelector("#waGo").href = waLink(phone, ta.value)));
      m.querySelector("#waGo").addEventListener("click", () => setTimeout(closeModal, 300));
      m.querySelector("#waCopy").addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(ta.value); toast("Message copied."); }
        catch (e) { ta.select(); toast("Select-all done — copy with your keyboard."); }
      });
    });
}

let toastTimer;
function toast(msg) {
  document.querySelector(".toast")?.remove();
  const t = document.createElement("div");
  t.className = "toast";
  t.setAttribute("role", "status");
  t.textContent = msg;
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), 3200);
}

async function resetPreview() {
  if (store.resetPreview) {
    await store.resetPreview();
    toast("Preview data cleared.");
    load();
  }
}
