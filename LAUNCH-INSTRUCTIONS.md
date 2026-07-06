# Singing CRM — How to Launch (one-time, ~15 minutes)

This folder is a complete, ready-to-deploy app. Follow these steps once,
and Moshe will have a real app icon on his phone.

---

## Step 1 — Put the project online (Vercel, free)

**Option A: no coding tools needed (easiest)**
1. Go to https://vercel.com and sign up (free).
2. Go to https://github.com and sign up (free), create a new repository
   called `singing-crm`, and upload ALL the files in this folder
   (keep the folder structure: `src/`, `public/`, `index.html`, etc.).
3. In Vercel: "Add New Project" → import that GitHub repository →
   it auto-detects Vite → click **Deploy**.
4. In ~1 minute you get a live link like: `https://singing-crm.vercel.app`

**Option B: if you have Node.js on your computer**
```
cd singing-crm
npm install
npm run dev        ← test locally at http://localhost:5173
npx vercel         ← deploys; follow the prompts
```

## Step 2 — Put the icon on Moshe's phone

Send Moshe the link. On his phone he opens it once in the browser, then:

- **Android (Chrome):** a "Install app" / "Add Singing CRM to Home screen"
  banner appears automatically (or menu ⋮ → "Install app"). Tap it.
- **iPhone (Safari):** tap the Share button (square with arrow) →
  **"Add to Home Screen"** → Add.

That's it. He now has a real icon (gold music note on navy) on his home
screen. Tapping it opens the CRM full-screen — no browser address bar,
looks and feels like a normal app. It even opens offline.

## About the data — read this

- **Where data lives:** on the phone itself (browser storage). It survives
  closing the app, restarting the phone, going offline — everything except
  deleting the browser's site data. Nothing to configure.
- **Fresh start guaranteed:** the app ships with zero bookings/contacts/
  venues. Whatever test data you created while developing lives only in
  YOUR browser — Moshe's phone starts completely empty automatically.
  Nothing to clean up.
- **Backups:** tell Moshe to occasionally use Settings → Backup & data →
  "Download a backup". If he ever loses/changes his phone, that one file
  restores everything. (Data does NOT sync between devices — one phone is
  the "real" copy.)

## AI Assistant (optional, do later)

The AI chat needs one more step to work on the hosted app:
1. Get a free Gemini key: https://aistudio.google.com/apikey
2. Create a folder `api` in the project and put the `api-chat.js` file
   (I gave it to you earlier — ask me again if you need it) inside it
   as `api/chat.js`.
3. In Vercel → project → Settings → Environment Variables, add
   `GEMINI_API_KEY` = your key. Redeploy.
4. In `src/SingingCRM.jsx`, find `const AI_PROVIDER = "gemini"` and
   change it to `const AI_PROVIDER = "backend"`. Redeploy.

Everything else in the app works fully without this step.

## Updating the app later

When I give you a new SingingCRM.jsx: replace `src/SingingCRM.jsx` in the
GitHub repository with the new file. Vercel redeploys automatically within
a minute, and Moshe gets the update next time he opens the app. His data
is never touched by updates.
