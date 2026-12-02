/* ==========================================================================
   FIREBASE KEYS — until these are filled in, the site runs in PREVIEW MODE
   (bookings are saved only in the visitor's own browser).

   HOW TO GET THESE VALUES (free, about 10 minutes) — full steps in README.md
   1. Go to https://console.firebase.google.com and sign in with YOUR OWN
      (developer) Google account.
   2. "Add project" -> name it e.g. "beauty-plug" -> finish the wizard.
   3. Build > Firestore Database > Create database (any region near SA,
      e.g. europe-west or africa-south1 if offered).
   4. Build > Authentication > Get started > enable "Email/Password".
      Users tab > Add user: Tive's email + a password you give her.
      Put that same email in ADMIN_EMAIL below AND in the security rules.
   5. Project Overview > "</>" (Web) icon > register app > copy the six
      values into the matching spots below.
   ========================================================================== */

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyA5j2wXEx73Ds9WBrYWVvYkKguFgS9ja9o",
  authDomain: "beauty-plug-ce9e9.firebaseapp.com",
  projectId: "beauty-plug-ce9e9",
  storageBucket: "beauty-plug-ce9e9.firebasestorage.app",
  messagingSenderId: "759686000510",
  appId: "1:759686000510:web:7d2041596ae7700d224d2f"
};

/* The one email address allowed into the dashboard (Tive's login). */
export const ADMIN_EMAIL = "PASTE_TIVES_LOGIN_EMAIL_HERE";
