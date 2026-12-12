/*
  Your Firebase project settings.
  Paste the values from: Firebase console → Project settings → General → Your apps → SDK setup and configuration → Config.

  These values are safe to have in a public website. They only identify your project.
  Who can change data is decided by the security rules in firestore.rules.
*/
export const firebaseConfig = {
  apiKey: "AIzaSyDLCkB8NdafW2npaBuZerURVe3If1WqKRk",
  authDomain: "tyre-price-list.firebaseapp.com",
  projectId: "tyre-price-list",
  storageBucket: "tyre-price-list.firebasestorage.app",
  messagingSenderId: "690265206736",
  appId: "1:690265206736:web:fc865a50d3d01ba1ea13d5"
};

/*
  Admin username → Firebase login email.
  Firebase logins use an email address. If you log in with a plain username such as "admin",
  this domain is added to it, so "admin" becomes "admin@example.com".
  Create your admin user in Firebase with that full address.
  (You can also type a full email address on the login screen.)
*/
export const usernameDomain = "example.com";
