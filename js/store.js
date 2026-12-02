/* ==========================================================================
   Data layer. Uses Firebase when js/firebase-config.js has real keys.
   Otherwise runs in PREVIEW MODE: everything is saved in this browser only,
   so the site can be tried out before Firebase is set up.

   Collections
   - slots/{date_time}   public, no personal details: { date, time, state }
                         state = "pending" | "taken" | "blocked"
   - bookings/{id}       private (Tive only): client details + status
   - blocks/{date_time}  private: Tive's time off with her reason
   ========================================================================== */

import { FIREBASE_CONFIG, ADMIN_EMAIL } from "./firebase-config.js";
import { SLOT_TIMES, DEFAULT_CLOSED_TIMES } from "./config.js";

const FB = "https://www.gstatic.com/firebasejs/10.12.2/";
export const slotId = (date, time) => `${date}_${time}`;

let impl = null;

export async function initStore() {
  if (impl) return impl;
  const configured = FIREBASE_CONFIG.apiKey && !FIREBASE_CONFIG.apiKey.includes("PASTE");
  if (configured) {
    try {
      impl = await firebaseImpl();
      return impl;
    } catch (e) {
      console.error("Firebase failed to load, falling back to preview mode", e);
    }
  }
  impl = demoImpl();
  return impl;
}

/* ------------------------------------------------------------------------ */
/* Firebase                                                                 */
/* ------------------------------------------------------------------------ */
async function firebaseImpl() {
  const { initializeApp } = await import(FB + "firebase-app.js");
  const fs = await import(FB + "firebase-firestore.js");
  const au = await import(FB + "firebase-auth.js");
  const app = initializeApp(FIREBASE_CONFIG);
  const db = fs.getFirestore(app);
  const auth = au.getAuth(app);
  const { doc, collection, getDocs, query, where, writeBatch } = fs;

  return {
    mode: "firebase",

    async getSlotStates(from, to) {
      const q = query(collection(db, "slots"), where("date", ">=", from), where("date", "<=", to));
      const snap = await getDocs(q);
      const out = {};
      snap.forEach((d) => (out[d.id] = d.data().state));
      return out;
    },

    async createBooking(b) {
      const id = doc(collection(db, "bookings")).id;
      const batch = writeBatch(db);
      // A public visitor may only CREATE a slot (or claim one Tive marked
      // "open"), never overwrite a booked one, so if someone else grabbed it
      // first the whole batch is rejected by the security rules.
      batch.set(doc(db, "slots", slotId(b.date, b.time)), { date: b.date, time: b.time, state: "pending" });
      batch.set(doc(db, "bookings", id), { ...b, status: "pending", createdAt: Date.now() });
      try {
        await batch.commit();
      } catch (e) {
        if (String(e.code || e).includes("permission")) {
          // Either someone took the slot first, or the security rules are wrong.
          let taken = false;
          try {
            const snap = await fs.getDoc(doc(db, "slots", slotId(b.date, b.time)));
            taken = snap.exists() && snap.data().state !== "open";
          } catch (_) {}
          if (taken) throw new Error("SLOT_TAKEN");
          throw new Error("RULES: " + (e.code || e.message));
        }
        throw e;
      }
      return id;
    },

    /* ---- admin ---- */
    onAuth(cb) {
      au.onAuthStateChanged(auth, (u) => cb(u ? { email: u.email } : null));
    },
    async signIn(email, password) {
      await au.signInWithEmailAndPassword(auth, email, password);
    },
    async signOut() {
      await au.signOut(auth);
    },
    adminHint: "",
    adminEmail: ADMIN_EMAIL,

    async listBookings() {
      const snap = await getDocs(collection(db, "bookings"));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    async listBlocks() {
      const snap = await getDocs(collection(db, "blocks"));
      return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    },
    /** ops: [{ kind: "booking", id, data } | { kind: "slot", date, time, state|null } | { kind: "block", date, time, reason|null }] */
    async apply(ops) {
      const batch = writeBatch(db);
      for (const o of ops) {
        if (o.kind === "booking") batch.set(doc(db, "bookings", o.id), o.data, { merge: true });
        if (o.kind === "slot") {
          const r = doc(db, "slots", slotId(o.date, o.time));
          o.state ? batch.set(r, { date: o.date, time: o.time, state: o.state }) : batch.delete(r);
        }
        if (o.kind === "block") {
          const r = doc(db, "blocks", slotId(o.date, o.time));
          o.reason !== null ? batch.set(r, { date: o.date, time: o.time, reason: o.reason || "" }) : batch.delete(r);
        }
      }
      await batch.commit();
    }
  };
}

/* ------------------------------------------------------------------------ */
/* Preview mode (this browser only)                                         */
/* ------------------------------------------------------------------------ */
function demoImpl() {
  const KEY = "beautyplug_preview_v1";
  let mem = { bookings: {}, slots: {}, blocks: {}, seeded: false };
  const load = () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) mem = JSON.parse(raw);
    } catch (e) {}
    return mem;
  };
  const save = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(mem));
    } catch (e) {}
  };
  let user = null;
  try {
    if (sessionStorage.getItem(KEY + "_auth")) user = { email: "preview@beautyplug" };
  } catch (e) {}
  const listeners = [];

  return {
    mode: "demo",

    async getSlotStates(from, to) {
      load();
      const out = {};
      for (const [id, s] of Object.entries(mem.slots)) if (s.date >= from && s.date <= to) out[id] = s.state;
      return out;
    },

    async createBooking(b) {
      load();
      const sid = slotId(b.date, b.time);
      if (mem.slots[sid] && mem.slots[sid].state !== "open") throw new Error("SLOT_TAKEN");
      const id = "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      mem.slots[sid] = { date: b.date, time: b.time, state: "pending" };
      mem.bookings[id] = { ...b, status: "pending", createdAt: Date.now() };
      save();
      return id;
    },

    onAuth(cb) {
      listeners.push(cb);
      cb(user);
    },
    async signIn(email, password) {
      if (password !== "demo") throw new Error("In preview mode the password is: demo");
      user = { email: email || "preview@beautyplug" };
      try {
        sessionStorage.setItem(KEY + "_auth", "1");
      } catch (e) {}
      listeners.forEach((l) => l(user));
    },
    async signOut() {
      user = null;
      try {
        sessionStorage.removeItem(KEY + "_auth");
      } catch (e) {}
      listeners.forEach((l) => l(null));
    },
    adminHint: "Preview mode: use any email and the password demo.",

    async listBookings() {
      load();
      if (!mem.seeded) seedSample();
      return Object.entries(mem.bookings).map(([id, b]) => ({ id, ...b }));
    },
    async listBlocks() {
      load();
      return Object.entries(mem.blocks).map(([id, b]) => ({ id, ...b }));
    },
    async apply(ops) {
      load();
      for (const o of ops) {
        if (o.kind === "booking") mem.bookings[o.id] = { ...(mem.bookings[o.id] || {}), ...o.data };
        if (o.kind === "slot") {
          const k = slotId(o.date, o.time);
          o.state ? (mem.slots[k] = { date: o.date, time: o.time, state: o.state }) : delete mem.slots[k];
        }
        if (o.kind === "block") {
          const k = slotId(o.date, o.time);
          o.reason !== null ? (mem.blocks[k] = { date: o.date, time: o.time, reason: o.reason || "" }) : delete mem.blocks[k];
        }
      }
      save();
    },
    async resetPreview() {
      mem = { bookings: {}, slots: {}, blocks: {}, seeded: true };
      save();
    }
  };

  /* Sample history so the money dashboard has something to show in preview. */
  function seedSample() {
    const names = ["Lerato M", "Ayanda K", "Nomvula D", "Zinhle S", "Thando N", "Palesa R", "Sne B", "Khanyi P", "Mbali Z", "Ntombi H"];
    const svc = [
      ["classic-full", "Classic full set", 300], ["classic-refill", "Classic refill", 150],
      ["hybrid-full", "Hybrid full set", 350], ["hybrid-cateye", "Hybrid cat-eye", 400],
      ["hybrid-refill", "Hybrid refill", 200], ["volume-full", "Volume full set", 400],
      ["volume-cateye", "Volume cat-eye", 450], ["classic-cateye", "Classic cat-eye", 350]
    ];
    let seed = 7;
    const rnd = (n) => ((seed = (seed * 9301 + 49297) % 233280), Math.floor((seed / 233280) * n));
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    for (let back = 300; back >= -6; back--) {
      const d = new Date(today);
      d.setDate(d.getDate() - back);
      if (d.getDay() === 0) continue;
      const count = back < 0 ? rnd(2) : rnd(3) + (d.getDay() === 6 ? 1 : 0);
      const times = SLOT_TIMES.filter((t) => !DEFAULT_CLOSED_TIMES.includes(t)).sort(() => rnd(3) - 1).slice(0, count + 1);
      for (const time of times) {
        const [sid, sname, price] = svc[rnd(svc.length)];
        const date = localDate(d);
        const status = back < 0 ? (rnd(4) === 0 ? "pending" : "confirmed") : rnd(25) === 0 ? "noshow" : "completed";
        const id = "s" + date.replace(/-/g, "") + time.replace(":", "");
        mem.bookings[id] = {
          name: names[rnd(names.length)], phone: "0821234567", serviceId: sid, serviceName: sname, price,
          amountPaid: status === "completed" ? price : null, date, time, notes: "", status, sample: true,
          createdAt: d.getTime() - 86400000 * 3
        };
        if (status === "pending" || status === "confirmed")
          mem.slots[slotId(date, time)] = { date, time, state: status === "pending" ? "pending" : "taken" };
      }
    }
    mem.seeded = true;
    save();
  }
}

export function localDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
