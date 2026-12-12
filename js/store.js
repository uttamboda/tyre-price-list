/* All communication with Firebase: admin login and the tyre list.
   The tyre list is stored as ONE Firestore document (catalog/main), so a visitor
   costs a single database read and every admin save is one all-or-nothing write. */
import { firebaseConfig, usernameDomain } from './firebase-config.js';
import {
  initializeApp, getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  getFirestore, doc, getDoc, getDocFromServer, runTransaction
} from './vendor/firebase.js';

export const isConfigured = !Object.values(firebaseConfig).some(v => !v || String(v).includes('PASTE_'));

let app = null;
let db = null;
let auth = null;

function init() {
  if (!isConfigured) {
    throw new Error('Firebase is not set up yet. Fill in js/firebase-config.js (see README.md).');
  }
  if (!app) {
    app = initializeApp(firebaseConfig);
    db = getFirestore(app);
  }
}

function getAuthInstance() {
  init();
  if (!auth) auth = getAuth(app);
  return auth;
}

const catalogRef = () => doc(db, 'catalog', 'main');

export function friendlyError(e) {
  const code = (e && e.code) || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/invalid-login-credentials':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'Wrong username or password.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/user-disabled':
      return 'This admin account has been disabled in Firebase.';
    case 'auth/network-request-failed':
    case 'unavailable':
      return 'Could not reach the server. Check your internet connection and try again.';
    case 'auth/unauthorized-domain':
      return 'This website address is not allowed to log in. Add it under Firebase → Authentication → Settings → Authorized domains.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not turned on in Firebase (Authentication → Sign-in method).';
    case 'permission-denied':
      return 'Permission denied. Only the admin account can change the tyre list. If you are the admin, check that your User UID is in the Firestore rules.';
    case 'conflict':
      return e.message;
    default:
      return (e && e.message) || 'Something went wrong. Please try again.';
  }
}

/* ---------- Tyre list ---------- */

// Public page: one read of the whole list.
export async function loadCatalog({ fresh = false } = {}) {
  init();
  const snap = fresh ? await getDocFromServer(catalogRef()) : await getDoc(catalogRef());
  return snap.exists() ? snap.data() : null;
}

// Admin save. `expectedUpdated` is the "updated" value we loaded; if the list was
// changed elsewhere since then (e.g. from the admin's phone), the save is refused
// instead of overwriting those changes.
export async function saveCatalog(payload, expectedUpdated) {
  init();
  const ref = catalogRef();
  await runTransaction(db, async tx => {
    const snap = await tx.get(ref);
    const current = snap.exists() ? (snap.data().updated || null) : null;
    if (current !== (expectedUpdated || null)) {
      const err = new Error('The tyre list was changed from another device since you opened it. Click "Reload" and make your changes again.');
      err.code = 'conflict';
      throw err;
    }
    tx.set(ref, payload);
  });
}

/* ---------- Admin login ---------- */

export function usernameToEmail(username) {
  const u = String(username || '').trim().toLowerCase();
  return u.includes('@') ? u : `${u}@${usernameDomain}`;
}

export function signIn(username, password) {
  return signInWithEmailAndPassword(getAuthInstance(), usernameToEmail(username), password);
}

export function logOut() {
  return signOut(getAuthInstance());
}

export function onAdminChange(callback) {
  return onAuthStateChanged(getAuthInstance(), callback);
}
