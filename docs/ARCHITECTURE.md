# How Pares Payatas is built

A point-of-sale for a small paresan. It runs fully **offline on the cashier's own phone**. There is no server, no account and no database to run.

| | |
|---|---|
| Language | Plain JavaScript (ES modules). **No framework, no build step, no dependencies.** |
| Storage | IndexedDB, on the device. Backups are files the owner downloads (optionally locked with a password). |
| Offline | Service worker (`sw.js`) caches every file listed in `SHELL`. |
| Printing | Web Bluetooth / Web Serial / USB to ESC/POS thermal printers, or the browser's print dialog. |
| Hosting | Any static host that reads `_headers` (Cloudflare Pages). Strict CSP: only the app's own files can run. |
| Text | Every word is in `js/text*.js` (Filipino, Taglish, English), so a word is changed in one place. |

## Layers (an import may only go down)

```
screens      app.js (shell), home.js, mode.js, guide.js, help.js
  Benta      sell.js, pay.js, done.js, orders.js, kaha.js, sellnav.js, goal.js
  Paninda    foods.js, menu.js, shop.js
  Reports    reportnav.js, period.js, dashboard.js, records.js, refund.js, gastos.js, expenses.js, utang.js, receive.js
  Settings   settings.js, printer-card.js, backupflow.js, install.js, look.js, notify.js
helpers      ui.js (build DOM safely), keypad.js, charts.js, icons.js, peek.js, reason.js, pin.js, bio.js, photo.js, product-images.js, qr.js, net.js
output       print.js, escpos.js, printer-connection.js, csv.js, zip.js, monthexport.js, dayreport.js
data         db.js  (the ONLY file that opens IndexedDB)      backup.js (pure: build / check a backup file)
pure rules   sales.js, stats.js, money.js, dates.js, compare.js, plan.js            <- no DOM, no database
text         text.js, text-en.js, text-taglish.js
```

* **Money is whole centavos** (`6000` = ₱60.00). Never floating pesos. Percentages are **basis points** (`1500` = 15%).
* `db.js` is the single door to the data. Each write that touches several stores (a sale, its stock, its queue number, a refund) runs in **one transaction**, so a power cut cannot leave half a sale.
* `sell.js` and `orders.js` import each other. It works because neither calls the other while loading; keep it that way.
* Screens never use `innerHTML`; `ui.js` sets text as text, so a food or customer name can never run as code.
* Old saved rows keep working: `upgradeSale` / `upgradeMenuItem` fill in fields that older versions did not have, and new fields are always optional.

## The sale record (what `saveSale` stores)

`no` (receipt number), `q` (Order # that restarts each day), `uid` (a unique id: saving the same sale twice returns `duplicate`), `items[]` (price and cost **at the time of sale**), `totalC` (what was paid after any discount), `payC0` (money received at the time, which feeds the cash drawer), `method` / `via` (cash or QR and which e-wallet), `orderType` (`dine` / `take` / `deliv`), `tag`, and optionally:

* **Delivery** (`orderType: 'deliv'`): `platform`, `commBp`. The commission rate is stored **on the sale**, so changing the rate later never changes history. A delivery sale never enters the cash drawer, has no utang and no table. Returns copy `platform` / `commBp`, so a return gives back its share of the commission.
* **Senior/PWD discount**: `discType`, `discC`, `grossC`, `discBaseC`, `discId`. `saveSale` re-computes the discount from the items and refuses a total that does not match (`BAD_AMOUNT`). A return is worth the same share of what was paid, and the last piece returns exactly what is left, so centavos always add up.

* **Combo**: a menu item with `parts: [{ id, qty }]`. Cost and "left" are derived (`effectiveMenu` in `sales.js`), and a sale line keeps a copy of `parts`, so `takeStock` / `giveStock` move the stock of the parts and history never depends on later menu changes. No combo inside a combo.

## Where the numbers on the Buod screen come from

`stats.js → computeStats` (pure): Sales = sold − returned. Profit = Sales − food cost − delivery commission. Net = Profit − expenses. The Senior/PWD discount is already out of `totalC`, so it is only *reported* (not subtracted again). If any food has no cost, profit is shown as incomplete instead of a wrong number.

## Rules that keep it safe

* Nothing is ever sent out (`connect-src 'self'`). The only request the app makes itself is `net.js` asking its own server for the manifest, to know if the phone is really online. See `SECURITY.md` and `privacy.html`.
* A PIN guards Settings, price changes, void, refund and deleting an expense. It is **never** asked while selling.
* Backup files are checked and cleaned on restore (`backup.js`: unknown fields dropped, settings re-validated).

## Tests

```
npm run test:unit   # Node's built-in runner. Business rules, stats, ZIP, and file checks (offline list, text keys, CSP-safe HTML)
npm run test:e2e    # Playwright + Chromium against the real app, with the same headers as production
npm test            # both
```

The file checks fail the build if: a `.js` file is missing from the offline list in `sw.js`, English or Taglish text has a key the Filipino text does not (or the other way round), the version differs between `sw.js`, `backup.js` and the README, `index.html` contains an inline script, or the CSP allows `unsafe-*`.

**When you change an app file**, bump `VERSION` in `sw.js` and `APP_VERSION` in `js/backup.js`, add a README section for it, and add any new `.js` file to `SHELL`.
