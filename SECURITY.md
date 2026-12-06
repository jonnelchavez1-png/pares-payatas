# Security notes

## What is in this repo
Only the app code, the logo, menu photos and sample prices. There are no passwords, API keys, tokens, server settings or customer data here, and the app never sends data to any server (it has no backend; the security headers also block outside connections).

Sales, customers, the PIN and the real payment QR live only on the cashier's own device.

## What protects the app
- Strict Content-Security-Policy (set in `_headers` and again in `index.html`, so it also applies on GitHub Pages): only the app's own files can run; no outside scripts, no inline scripts.
- The page cannot be put inside another site (frame-ancestors / X-Frame-Options).
- No `innerHTML`, `eval` or inline handlers in the code; customer names and notes are always shown as plain text.
- Backups can be locked with an optional password before they leave the app (see below).
- The PIN and Recovery Code are stored scrambled with PBKDF2 (SHA-256, 100,000 rounds, random salt), never as plain text.
- Bluetooth, USB and Serial are allowed for this site only; camera, microphone and location are off.

## Honest limits
- The PIN is a lock for staff, not strong encryption. Someone who holds the unlocked phone and knows how to use developer tools can read the data on it. Use the phone's own screen lock.
- The Backup Password is OPTIONAL (Settings). With it, backup files are locked (AES-256-GCM, key made with PBKDF2, 200,000 rounds); without it, backup files are plain text. The daily Summary and CSV files are never locked. A lost password cannot be recovered by anyone, so write it on paper and keep it safe. Files made without a password are readable by anyone who gets them: send them only to a private chat or your own Drive, and delete old copies.
- Clearing site data erases everything on that device. Back up daily.

## Keeping the repo safe (do these in GitHub / your host)
1. Turn on two-factor authentication for every account that can edit the repo or the hosting.
2. Protect the `main` branch: require a pull request, no force-push. Only the owner can merge.
3. Turn on GitHub secret scanning and push protection (Settings > Code security).
4. Prefer a private repo with Cloudflare Pages or Netlify (they read `_headers`). GitHub Pages on a free plan needs a public repo: that is fine, because no secrets are inside, but do not put real QR images, backups or exports in the repo.
5. Never commit backups, CSV exports or screenshots of real sales. `.gitignore` blocks the common ones.
6. When you change any app file, change `VERSION` in `sw.js` so devices pick up the update.
7. Give hosting access only to people who need it; remove ex-staff.

## Reporting a problem
Tell the owner of this repo directly (do not post details publicly).
