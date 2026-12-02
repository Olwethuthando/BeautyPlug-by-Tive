# Beauty Plug by Tivetonkhe — website

Pages: `index.html` (home with salon video), `services.html` (lashes & prices),
`about.html`, `booking.html` (calendar booking) and `admin.html` (Tive's dashboard).

Until Firebase is connected, the site runs in **preview mode**: everything works,
but bookings are saved only in the browser you are using. The dashboard
password in preview mode is `demo`, and it shows sample history so you can see
the Money page.

---

## How bookings and WhatsApp work

1. **Client books** a set and a free slot. The slot becomes **Pending**, so no one
   else can take it. On the thank-you screen they tap **Send to Tive on WhatsApp**,
   which opens WhatsApp with their booking already typed out to 083 275 9684.
   *(Optional: switch on the automatic alert below so Tive gets a WhatsApp ping even if
   the client doesn't tap the button.)*
2. **Tive accepts** in the dashboard. The slot shows as **Booked** to everyone,
   and WhatsApp opens with the confirmation for the client already typed out:
   *"You have been booked for your lash appointment with Beauty Plug… Set… Date…
   Time… Please arrive 10 minutes prior."* She taps send.
3. **Emergency?** From *Upcoming* Tive can:
   - **Move:** pick a new free date and time. That slot is held, and WhatsApp opens
     asking the client whether the new time suits them. If the client says yes, Tive taps
     **Client agreed** and a final confirmation is sent. If the client says no, she taps **Cancel**.
   - **Cancel:** frees the slot and opens a WhatsApp apology with the reason.
4. **Money tab:** shows earnings for this week, month or year (with arrows for earlier
   periods), money still to come from booked appointments, a chart, earnings by set and
   style, and cancellations and no-shows. Past appointments count as earned
   automatically. Use the *Past* tab to mark a no-show or change the amount paid.

All message wording is in `js/whatsapp.js` and can be edited.

### About "automatic" WhatsApp messages
WhatsApp doesn't let a website send messages from someone's number by itself.
This site uses the free method: WhatsApp opens with the message ready, and Tive
or the client taps **Send**. Messages come from Tive's own number, which clients
recognise.

- **Automatic alert to Tive (free, optional):** fill in `CALLMEBOT_APIKEY` in
  `js/config.js` (the steps are in that file). Tive then gets a WhatsApp message
  automatically for every new booking.
- **Fully automatic messages to clients:** this needs the WhatsApp Business
  Platform (Meta Cloud API, or a provider like Twilio), a verified business, approved
  message templates, a small server (for example Firebase Cloud Functions on the
  pay-as-you-go plan) and a per-message fee. It can be added later without changing
  how the site looks.

---

## Settings to check (`js/config.js`)
- Monday to Saturday. Appointment times (1 hour 30 minutes each): 08:00, 09:30, 11:00, 12:30, 14:00, 15:30, 17:00.
- Tive can add her own appointments (+ Add appointment). A custom time, such as 10:00, also
  holds the standard slots it overlaps, so clients can't double-book her.
- Optional: `DEFAULT_CLOSED_TIMES` in js/config.js can list a time that stays closed unless Tive
  opens it for a specific day (Dashboard → Time off). It's empty at the moment.
- WhatsApp number, address, and the "arrive 10 minutes early" rule.
- Prices are in `js/services-data.js`.

---

## Going live

### 1. Firebase (about 10 minutes)
Follow the steps at the top of `js/firebase-config.js`. Use **your own** Google
account. Create Tive's dashboard login under Authentication → Users, and paste her
login email into `ADMIN_EMAIL`.

### 2. Security rules (do this straight away)
Firestore Database → Rules → replace everything with the rules below, put Tive's
login email in place of `TIVE_LOGIN_EMAIL`, then click **Publish**:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isTive() {
      return request.auth != null && request.auth.token.email == 'TIVE_LOGIN_EMAIL';
    }

    // Public availability: date, time and state only. No names or numbers.
    match /slots/{slotId} {
      allow read: if true;
      allow create: if isTive() || (
        request.resource.data.keys().hasOnly(['date', 'time', 'state']) &&
        request.resource.data.state == 'pending' &&
        slotId == request.resource.data.date + '_' + request.resource.data.time
      );
      // A client may claim a slot Tive has opened (e.g. 13:00 school-run slot)
      allow update: if isTive() || (
        resource.data.state == 'open' &&
        request.resource.data.keys().hasOnly(['date', 'time', 'state']) &&
        request.resource.data.state == 'pending' &&
        request.resource.data.date == resource.data.date &&
        request.resource.data.time == resource.data.time
      );
      allow delete: if isTive();
    }

    // Client details: anyone may create a pending booking for a slot they
    // are claiming in the same step; only Tive can read or change them.
    match /bookings/{id} {
      allow create: if isTive() || request.resource.data.status == 'pending' &&
        existsAfter(/databases/$(database)/documents/slots/$(request.resource.data.date + '_' + request.resource.data.time));
      allow read, update, delete: if isTive();
    }

    match /blocks/{id} {
      allow read, write: if isTive();
    }
  }
}
```

### 3. Indexes
Nothing to set up. The site only uses simple queries.

### 4. Publish on GitHub Pages
Upload the whole folder (`index.html`, `css/`, `js/`, `assets/`) to a repository,
then go to Settings → Pages → Branch `main` / root. After pasting your keys, re-upload
`js/firebase-config.js` (and `js/config.js` if you changed it).
Then in Firebase go to Authentication → Settings → Authorised domains and add
your `yourname.github.io` domain.

### 5. Test
Make a test booking on the live link from your phone. Log in to `admin.html` as Tive,
then accept it, move it and cancel it, and check each WhatsApp message.
