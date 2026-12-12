# Tyre Price List

A static website hosted on **GitHub Pages**, using **Firebase** only for the admin login and to store the tyre data.

- **Public page** (`index.html`): anyone can view and search tyre brands, sizes and prices. No editing.
- **Admin page** (`admin.html`): log in with your username and password to add, edit and delete tyres, change prices (one at a time or in bulk), set the currency, and create PDF price lists to download or share on WhatsApp.

## How it works

```
Visitor / Admin browser
   │  loads the website files from ──► GitHub Pages  (index.html, admin.html, css, js)
   │  reads the tyre list from ─────► Firebase Firestore  (anyone can read)
   └─ admin logs in + saves to ─────► Firebase Authentication + Firestore (only the admin can write)
```

- The tyre list is stored in **one Firestore document**: `catalog/main`. Each tyre is a record with `brand`, `size` and `price`.
- Saved data lives on Google's servers. It stays saved after you close the browser or restart your computer, and it's the same on every device.
- The security rules in `firestore.rules` let anyone read, but only your admin account write. Firebase enforces this on its servers, so visitors can't get around it.
- The values in `js/firebase-config.js` are safe to publish. They only identify your Firebase project.

---

## One-time Firebase setup (about 15 minutes)

### 1. Create a Firebase project
1. Go to **https://console.firebase.google.com** and sign in with your Google account.
2. Click **Create a project** (or **Add project**). Name: `tyre-price-list`.
3. Google Analytics isn't needed, so you can turn it off. Click **Create project**, then **Continue**.

### 2. Register the website and copy its settings
1. On the project home page, click the **Web** icon `</>` (or **Add app → Web**).
2. App nickname: `Tyre website`. **Don't** tick "Firebase Hosting" (the site stays on GitHub Pages). Click **Register app**.
3. Firebase shows a `firebaseConfig` block. Open `js/firebase-config.js` in VS Code and replace each `PASTE_…` value with the matching value from that block (`apiKey`, `authDomain`, `projectId`, `storageBucket`, `messagingSenderId`, `appId`). Save the file.
   - You can find these again later under **Project settings (gear icon) → General → Your apps**.

### 3. Turn on username + password login
1. In the left menu: **Build → Authentication → Get started**.
2. **Sign-in method** tab → **Email/Password** → turn on **Email/Password** (the first switch only) → **Save**.

### 4. Create your admin account
1. **Authentication → Users** tab → **Add user**.
2. Email: `admin@example.com`. This lets you log in with the username **`admin`**.
   - Any username works: `uttam@example.com` → log in as `uttam`.
   - Or use your real email address and type the full email on the login screen. This lets Firebase send you a password-reset email if you ever forget the password.
3. Choose a **strong password** (12+ characters) and click **Add user**.
4. In the user list, copy the long **User UID** of this account. You need it in step 7.

### 5. (Recommended) Block new sign-ups
In **Authentication → Settings → User actions**, if you see **Enable create (sign-up)**, untick it and save. This stops anyone else from creating accounts. The rules in step 7 already block other accounts from changing anything; this is an extra layer.

### 6. Allow your website address to log in
**Authentication → Settings → Authorized domains → Add domain** → enter `uttamboda.github.io` → **Add**.
(`localhost` is already on the list, so testing on your Mac works.)

### 7. Create the database and its security rules
1. Left menu: **Build → Firestore Database → Create database**.
2. If asked for an edition, choose **Standard**. Choose a **location** near you; it can't be changed later. Choose **Start in production mode** → **Create**.
3. Open the **Rules** tab. Delete what's there and paste the full contents of `firestore.rules` from this project.
4. Replace `PASTE_ADMIN_UID` with the User UID you copied in step 4 (keep the quotes).
5. Click **Publish**.

---

## Test on your Mac

In the VS Code terminal, inside the project folder:

```bash
python3 -m http.server 8000
```

1. Open **http://localhost:8000/admin.html** and log in with your username (e.g. `admin`) and password.
2. Add a few tyres and click **Save & publish**.
3. Open **http://localhost:8000** to see them on the public page.
4. Press **Control + C** in the terminal to stop the server.

The data goes to Firebase, so what you add while testing on your Mac is what the live site will show.

---

## Put it on GitHub Pages

1. Upload all files in this folder to your repository (`index.html`, `admin.html`, `README.md`, `firestore.rules`, and the `css` and `js` folders).
   - If you uploaded the earlier GitHub-token version before, delete these from the repository: `data/tyres.json` (the whole `data` folder) and `js/github.js`.
2. Repository **Settings → Pages** → Source: **Deploy from a branch**, Branch: **main**, folder **/ (root)** → **Save**.
3. After 1–2 minutes the site is live at `https://uttamboda.github.io/<repository-name>/`. The admin page is at `…/admin.html`. It isn't linked from the public page, so bookmark it.

After that, price changes need no GitHub work at all. Log in on the admin page and save; the public site shows the new prices straight away.

---

## Daily use

- **Change a price:** Tyres tab → type the new price → **Save & publish**.
- **Add / edit / delete:** Tyres tab → **Save & publish**.
- **Bulk change:** *Bulk price change* tab (e.g. Bridgestone, increase by 5%, round to nearest 10).
- **Currency:** *Settings* tab (e.g. `Rs.`, `₹`, `$`, `AED`). In PDFs, `₹` is printed as `Rs.`.
- **PDF:** *Generate PDF* tab → choose brands and sizes → **Generate PDF** → **Share** (WhatsApp, email… on a phone) or **Download**.
- You stay logged in on a device until you click **Log out**. Log out on shared computers.

## Changing the admin password

Firebase console → **Authentication → Users** → the menu (⋮) next to your user.
- If your login is a real email: choose **Reset password** and follow the email.
- If it's a made-up address like `admin@example.com`: delete the user, add it again with a new password, then put the **new User UID** into the Firestore rules and **Publish**.

## Files

```
index.html             public tyre list (read-only)
admin.html             admin page (login + editing + PDF)
firestore.rules        security rules to paste into Firebase
css/style.css          styles
js/firebase-config.js  your Firebase project settings  ← you fill this in
js/store.js            login, loading and saving with Firebase
js/common.js           shared helpers
js/app.js              public page logic
js/admin.js            admin page logic
js/pdf.js              PDF layout
js/vendor/             Firebase SDK v13.5.0, jsPDF, jsPDF-AutoTable (bundled, no CDN needed)
```
