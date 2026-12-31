# Pares Payatas POS

Point-of-sale app para sa Pares Payatas. Benta, bukas na order kada mesa (kain muna, bayad mamaya), bilin sa order, bayad (cash / online QR / utang), resibo at slip sa kusina, bilang ng kaha, paninda at stock, ulat (Buod, Benta, Gastos, Utang), refund, PIN, at backup. Gumagana offline pagkatapos ng unang bukas.

Walang server at walang database sa labas: nasa mismong device ang datos (IndexedDB). Ang benta sa isang phone ay hindi lumalabas sa ibang device, kaya pumili ng ISANG device na pang-kahera.

## Mahalaga: ang datos at ang "Clear data"

| Ginawa sa phone | Mawawala ba ang benta? |
|---|---|
| Clear cache / cached files lang | Hindi |
| Clear data / Clear site data / Clear cookies and site data | OO, mabubura lahat |
| Uninstall ng app o browser, o factory reset | OO |
| Lipat ng link o domain | OO (bagong "tahanan" ang datos) |

Proteksyon:

0. **Ipadala ang Araw na Ito** (isang pindot, sa kaha pagkasara, sa Settings, o sa ⋮ menu sa itaas): ipapadala nang sabay ang **Summary** (madaling basahin), mga **CSV** (benta, gastos, bayad, utang; para sa Excel o Google Sheets), at ang **Backup**. Sa phone, bubukas ang share list (Messenger, Gmail, Drive). Sa PC, magda-download ang lahat. **Ang BACKUP lang ang gamit sa pag-restore**; ang Summary at CSV ay pambasa lang.
0. May **Backup Password** na opsyonal (Settings). Kung meron, naka-lock ang backup (AES-256) at hihingin sa pag-restore; ISULAT ito sa papel, dahil kapag nawala, hindi na mabubuksan ang backup ng kahit sino. Kung wala, ipadala lang sa pribadong chat o sa sarili ninyong Drive.
1. Humihingi ang app ng backup araw-araw (pindutin ang pill sa itaas, ilagay ang PIN, ipadala sa Messenger / Drive / email).
2. Kapag isinara ang kaha, inaalok din ang pag-send ng backup.
3. Humihiling ang app sa browser na huwag burahin ang datos nito (Setting ay nagpapakita kung pumayag).
4. Para ibalik: Setting > Ibalik mula sa backup, piliin ang `.txt` file.

Ang tunay na lunas sa panganib na ito at para magamit ang iisang datos sa maraming device ay cloud sync. Hindi pa ito kasama sa bersyong ito.

## Paano i-online

1. Gumawa ng GitHub repo (halimbawa `pares-payatas`) at i-upload ang LAMAN ng folder na ito (nasa root ang `index.html`).
2. I-deploy bilang static site, walang build command. Dapat naka-https.
   - Cloudflare Pages o Netlify (inirerekomenda: binabasa nila ang `_headers` na pang-seguridad).
   - GitHub Pages: gumagana rin, kahit nasa sub-folder, pero hindi nito ginagamit ang `_headers`.
3. Buksan ang link sa device ng kahera at pindutin ang "I-install ang App".
4. Itakda ang PIN at isulat ang recovery code.

## Pag-print

Setting > Printer at Resibo. Bawat device ay may sariling piniling paraan.

| Device | Gamitin | Kung ayaw |
|---|---|---|
| Android (Chrome) | Bluetooth (pangunahin) | Bluetooth na naka-pair / COM port, o RawBT app |
| iPhone / iPad | Buksan ang app sa Bluefy browser, Bluetooth | Print window (AirPrint printer lang) |
| Windows PC, Bluetooth | Bluetooth sa Chrome o Edge | I-pair sa Windows, tapos Bluetooth na naka-pair / COM port |
| Windows PC, USB | Print window ng device (naka-install ang driver) | |
| Mac / Linux / ChromeOS | Bluetooth | USB cable (diretso) |
| Android, USB (OTG) | USB cable (diretso) | RawBT app |

Unang beses:

1. I-on ang printer at ang Bluetooth.
2. Pindutin ang printer icon sa itaas ng app (o Settings > Printer) at piliin ang printer. Berdeng tuldok = connected, pula = hindi connected, dilaw na kumukurap = kumokonekta.
3. Piliin ang 58 mm o 80 mm.
4. Pindutin ang "Subukang i-print". Tingnan na buo ang bawat linya at hindi putol.
5. Kung gusto, i-on ang auto print, slip sa kusina, at auto-cutter (kung may cutter ang printer).

Kung mawala ang Bluetooth (nag-sleep ang printer), kusang susubukan ng app na kumonekta ulit. Kapag nabigo ang unang pag-print bago may lumabas, kusa rin itong uulit ng isang beses. Kung hindi pa rin, pindutin ang printer icon.

Tandaan: ang Bluetooth sa web ay para sa BLE printer. Kung Bluetooth Classic ang printer (luma), i-pair muna sa Android/Windows at gamitin ang "Bluetooth na naka-pair / COM port" o ang RawBT app.

## Login

Home screen na may logo, pangalan, "Araw-araw mong babalikan!" at **Sign in** button sa ibabaw ng larawan ng paresan (`img/background.webp`). Kapag pinindot ang Sign in, mapapalitan ito ng PIN pad sa parehong screen (may "Bumalik"). Sa unang bukas, gagawa ng PIN at lalabas ang Recovery Code (isulat sa papel, puwede ring i-copy o i-screenshot). Kapag maling PIN, uuga ang mga tuldok at may bilang ng natitirang subok; pagkatapos ng 5 mali, maghihintay ng 60 segundo.

## Araw-araw na gamit

- Benta: pindutin ang paninda para magdagdag (isang pindot = isa), tapos "Bayad". Depende sa paraan ng order (Setting > Bentahan), may "Mamaya" o mga mesa.
- Bilin: pindutin ang order sa ibaba, tapos ang "Bilin" sa bawat linya (hal. "walang sibuyas"). Lumalabas ito sa slip ng kusina.
- Mga Mesa / Di Bayad: mga order na hindi pa bayad. "+ Dagdag", "Print Bill", "Slip Kusina", "Bayad Na". Sa restaurant, dito nagsisimula: pindutin ang mesa.
- Kaha: ilagay ang panimulang barya sa umpisa; sa pagsara, bilangin ang pera at ipapakita ang kulang o sobra.
- Ulat: Buod, Benta, Gastos, Utang.
- Paninda: dito binabago ang presyo, stock, at ang pagtatago ng paninda.

## Checklist bago gamitin sa totoong araw

1. Itakda ang PIN at isulat ang recovery code sa ligtas na lugar.
2. Palitan ang sample na QR ng totoong QR ng Pares Payatas (Setting).
3. Ilagay ang pangalan, address, at pasasalamat sa resibo.
4. Subukan ang printer sa mismong device na gagamitin (test print, resibo, slip kusina).
5. Magsanay ng ilang benta, tapos burahin ang mga ito sa Setting bago magbukas.
6. Subukan ang app sa airplane mode para makita na gumagana offline.
7. Subukan ang backup: ipadala sa Messenger at subukang ibalik.
8. Ilagay ang app sa Home screen (I-install) at bigyan ng pahintulot ang notifications/storage kung hihingin.

## Wika

Taglish ang default (Settings > Language). May Filipino at English din.

## Seguridad

Tingnan ang `SECURITY.md`: ano ang nasa repo (walang secrets o datos), mga proteksyon ng app, at mga dapat i-on sa GitHub/hosting (2FA, branch protection, secret scanning).

## Mga limitasyon

- Walang cloud sync at walang multi-device na iisang datos.
- Walang Senior/PWD discount (hindi hiniling).
- Hindi ito BIR-accredited na resibo o e-invoicing system. Kumonsulta sa accountant kung kailangan.
- Ang printer ay nasubok lamang sa simulation; subukan sa totoong printer bago ang araw ng launch.

## Para sa developer

Vanilla JS (ES modules), walang build. Kapag may binago sa anumang file ng app, palitan ang `VERSION` sa `sw.js` at idagdag ang bagong file sa `SHELL`. Ang pangalan ng database na `grace-paresan-pos` ay sadyang hindi pinalitan para hindi mawala ang datos ng mga naunang bersyon.

## 3.29.0

- **Sino ang gumawa:** nakatala na ang kahera na nag-void, nag-refund at tumanggap ng bayad sa utang (kita sa detalye ng benta at sa CSV). Kailangang may pangalan sa Settings > Kahera at napili ito.
- **Kasaysayan ng pagbabago** (Paninda, sa ibaba): stock, presyo, puhunan, pangalan, idinagdag at inalis, may oras at kahera. Kapag binawasan ang stock nang walang benta, tinatanong ang dahilan. Kasama sa backup.
- **Total:** tinatanggihan na ang benta na hindi tugma ang total sa mga item kapag walang diskwento.
- **Backup:** sinusuri muna ang file na kaya itong i-restore bago ipadala.

## 3.28.4

- **Napakakitid na screen (mga 280px, gaya ng harap ng nakatiklop na phone):** hindi na nagpapatong ang mga salita sa Benta at Settings.

## 3.28.3

- **Void ng bentang may tip o service charge:** kasama na sa perang ibabalik ang tip, at hindi na ito binibilang sa Tips at sa kaha.
- **PIN gamit ang totoong keyboard:** hindi na nababago ang halaga ng gastos sa likod ng PIN.
- **Bilang ng mesa:** naaalala na kahit lumipat sa "kain muna, walang mesa" at bumalik.
- **"Mesa 1" at "Table 1":** iisang mesa na rin kapag may napiling pagkain pa at pinalitan ang wika.
- **Nakahigang phone:** kita na ang pangalan at presyo ng pagkain, at nasa screen ang DONE.
- **Maliit na phone:** hindi na napuputol ang mahabang halaga sa Settings.

## 3.28.2

- **Naiiwan na ang hindi pa naipapadalang order kahit magsara o mag-reload ang app.** Pagbalik, nandoon pa ang mesa at ang napiling pagkain (hanggang 12 oras).

## 3.28.1

- **Hindi na nabubura nang tahimik ang pagkaing hindi pa naipapadala:** kapag lumipat sa ibang mesa, sa Take-out, o nagbayad, nagtatanong muna.
- **Utang na may tip:** ang total na ang ipinapakita, walang kasamang tip.
- **Pagpalit ng wika:** nananatili sa tamang mesa ang bukas na order ("Mesa 3" at "Table 3" ay iisang mesa).
- Inayos ang isang sirang style at inalis ang mga lumang style at salita na wala nang gumagamit. Walang nabago sa itsura.

## 3.28.0

- **Apat na paraan ng order at bayad** (Setting > Bentahan, at tinatanong din sa bagong install): bayad muna; bayad muna at hatid sa mesa; kain muna na walang mesa; restaurant na may waiter.
- **Restaurant:** mga mesa ang unang screen. Pindutin ang mesa, piliin ang pagkain, "Ipadala sa Kusina". Kapag may order na ang mesa: Bayad Na, Dagdag, Bill, Kusina, Alisin. May hiwalay na "Take-out / Delivery".
- **Hatid sa mesa:** kapag dine-in, pipili ng numero ng mesa bago ma-confirm ang bayad.
- Iisang device lang ang kailangan. Ang waiter ay puwedeng magsulat ng order at ipasok sa device.

## 3.27.0

- **Bagong itsura ng mga mensahe:** ang problema (halimbawa hindi na-print) ay lumalabas na sa gitnang box na may "OK" o "Subukan ulit", hindi na pulang bilog sa taas. Ang magandang balita (Na-save) ay maliit na card na kusang nawawala. Ang mga tanong na oo/hindi ay box din sa gitna.
- **Tabs sa Benta:** wala nang blangkong puwesto sa tabi ng Kaha kapag walang Mesa tab.

## 3.26.1

- Inayos ang Tulong at unang gabay: hindi na "I-tap ang Mesa" ang sinasabi kung wala namang Mesa button. Sinasabi na kung saan i-on ("kain muna" sa Settings > Bentahan) at ang pangalan ng tab kapag walang mesa.

## 3.26.0

- **Mas kaunting button sa Refund, Void at pag-alis ng item:** isang dropdown na ang dahilan (may "Iba pa" para mag-type), dropdown ang dami ng ibabalik, at isang dropdown kung ano ang aalisin sa hindi pa bayad na order. Ang total ng refund ay maikling listahan na.
- **Kailan nagbabayad ang customer (Settings > Bentahan):** bayad muna bago kain (default), kain muna na may numero ang mesa (1 hanggang 40), o kain muna na walang mesa. Sa walang mesa, puwedeng blangko ang pangalan at magiging "Order 1", "Order 2" at iba pa. Kasama ang setting na ito sa backup.

## 3.25.1

- Hindi na bumabaligtad ang icon ng isang section sa Settings kapag binuksan.
- Ang (i) na button ay hindi na nakapatong sa field o button. Katabi na ito ng X sa mga pop-up, at nasa dulo ng section sa Settings.
- Kita na ang paliwanag sa ilalim ng "Fingerprint" kapag hindi kaya ng phone.
- Inayos sa dark mode ang numero sa Mesa at bell, at ang nakasulat sa kahon ng QR.
- Pantay na ang mga pagpipilian sa Delivery app at sa halaga ng Open Kaha, mas malaki ang ilang maliliit na button, at kita na ang button sa ilalim ng sample QR.

## 3.25.0

- Bagong itsura sa buong app: mainit na off-white na background, mga card na may manipis na border, at iisang **orange** na accent (kapalit ng gold) para sa pangunahing button at sa napiling tab o pindutan.
- Ang Inbox ay naka-card na bawat row, at may soft orange ang kailangan ng pansin.
- Itsura lang ang binago. Pareho pa rin ang features, computations at data.

## 3.24.0

- Ang bell ay **Inbox** na: naka-grupo sa "Kailangan ng pansin" at "Iba pa", buong row ang pipindutin (wala nang mga button na "Tingnan"), at may pulang tuldok ang hindi pa nababasa.
- Nawawala ang numero sa bell kapag nabuksan na ang Inbox. Bumabalik ito kinabukasan o kapag may nagbago, hangga't hindi pa naaayos.

## 3.23.0

- **Mga paalala (kampanilya)** sa tabi ng printer: ubos at paubos na, utang, Mesa, kaha, bibilhin, huling backup, printer, at bagong version. Sa Kahera mode, walang pera o utang na ipinapakita sa helper.
- **Internet**: berde kapag may koneksyon, pula kapag wala. Tuloy ang benta kahit pula.
- **Mga tab sa baba**: laging may pangalan; may pill na bumubukas sa napiling tab. Gear na ang icon ng Settings.
- **Pangalan ng mga icon sa taas**: i-hover o pindutin nang matagal.
- **Benta**: bentahan lang ang laman. Ang goal ay nasa Reports at kampanilya; ang "Huling benta" ay lumulutang nang ilang segundo at nasa kampanilya rin.
- **Bagong font** (Plus Jakarta Sans, lisensya sa `fonts/OFL.txt`) at mas mainit na light mode.
- **App at update** sa Settings: i-install, version, at "Tingnan kung may update".

## 3.22.0

- **Bagong itsura**: minimalist, parang totoong app sa Android at iPhone. Puting header na may pangalan ng screen, mas malinis na tabs sa baba, at mga sheet na umaakyat mula sa ibaba.
- **Petsa sa Reports**: isang dropdown (Today, Yesterday, Month, Year, o sariling date).
- **Settings**: naka-grupo (Tindahan, Phone na ito, Seguridad at data) at maiikli ang pangalan.
- **Paninda**: nakalutang na "Bago" button. Ang bar ng bayad sa Benta ay lalabas lang kapag may order.
- Mas maiikling salita sa mga button at card.

## 3.21.0

- **Benta goal** bawat araw (Settings → Paraan ng Bentahan): makikita sa Benta at Buod, pati ilang order pa.
- **Tubo** habang nagse-set ng presyo, at kuwenta ng puhunan mula sa presyo ng pack.
- **Paubos na**: tantiya kung ilang araw na lang, mula sa sariling benta.
- **Bibilhin** (Paninda): listahan na may dami, presyo at total. "Dumating na" ang nagdadagdag ng stock at gastos.
- **Gabay** sa unang gamit at checklist (⋮ menu).
- **Shortcuts**: pindutin nang matagal ang icon ng app para dumiretso sa Benta, Utang o Ulat.

## 3.20.0

- **Kahera mode** (Settings → PIN): benta lang ang bukas. Paninda, Ulat, Kaha at Settings ay PIN ng may-ari. Bubukas ang app nang diretso sa Benta.
- **Fingerprint**: opsyonal na pamalit sa pag-type ng PIN, gamit ang lock ng phone. Gagana pa rin ang PIN.
- **Madilim na kulay** at **laki ng letra**: sa ⋮ menu o sa Settings.

## 3.19.0

- Utang: limit bawat tao at petsa ng pangako (Reports > Utang > pangalan). Kapag lampas sa limit, may babala sa Bayad at kailangan ang PIN ng may-ari.
- Utang: may markang "Lampas sa pangako", "Mahigit 30 araw", o "Maayos magbayad".
- Resibo: puwedeng i-share bilang text (Messenger, SMS).
- Maling Cash o QR: mapapalitan sa loob ng araw, may PIN.
- Naayos: ang mga PIN pop-up ay hindi na nakikinig sa keyboard pagkasara.

## 3.18.0

- Seguridad: ang pag-sign in ay hindi na nagbubukas ng refund, void, presyo, at Settings. Hihingin ulit ang PIN, at naka-lock na ulit pagbalik sa Benta.
- Benta: bawat tap sa paninda ay dagdag 1; may − sa card. Isang bilang lang ang aksidenteng dobleng tap.
- Benta: "Huling benta" na may Ayusin (resibo, refund, void) sa loob ng 10 minuto.
- Bayad: may pangalan na ang Dine-in, Take-out, Delivery, at mga paraan ng bayad.

## 3.17.0

Mas malinis na screen. Walang tinanggal na feature; ang mga hindi madalas gamitin ay nasa loob na ng menu (⋮) o dropdown.

- Itaas: Help, Backup, at Install ay nasa isang ⋮ menu. Lumalabas pa rin ang backup at offline na paalala kapag kailangan.
- Benta: ang search ay isang icon; ang kahera ay dropdown; sa order, ang "Note sa kusina" at "Alisin" ay nasa ⋮ ng bawat linya.
- Bayad: Mesa/Pangalan, Discount, at Tip ay nasa isang ⋮ at lumalabas lang kapag pinili.
- Reports: isang summary card, filter dropdown, at ⋮ para sa CSV, print, refund, at void.

## 3.16.0

- **Kumpara sa dati** sa Buod: ang benta ngayon laban sa kahapon (hanggang ganitong oras), ang buwan laban sa parehong mga unang araw ng nakaraang buwan, ang taon laban sa parehong mga araw ng nakaraang taon, at ang sarili mong petsa laban sa parehong dami ng araw bago nito. May ▲/▼ at porsyento. Lumalabas ito pagkatapos mag-load ng pahina kaya hindi bumabagal ang Buod.
- **Pinaka-abalang oras** (hal. 12–1 PM, 23 order) at graph na **Benta kada oras** para sa lahat ng araw ng napiling panahon.
- **Para sa 2 taon ng benta (mga 60,000):** ang listahan ng Benta ay 100 ang ipinapakita at may "Dagdag pa" (dati 28,000 hilera ang sabay-sabay, 7 segundo); ang "Lahat ng petsa" ay hindi na nagbabasa ng lahat ng benta para hanapin ang unang petsa; ang limit ng backup ay itinaas mula 40 MB hanggang 250 MB (ang 2 taon ay mga 30 MB, kaya tatanggihan sana ang sarili mong backup); mas mabilis ang restore (8 → 4 na segundo); inayos ang `Math.max(...lahat)` na babagsak sa mahigit 100,000 benta.
- Mas maikli ang Senior/PWD pay screen (magkatabi ang dalawang input), may placeholder na ang telepono sa utang, at kasya na sa 360 px na telepono ang hilera ng uri ng order.
- Bagong test: `compare.py`, `bigdata.py` (18,000 benta sa 2 taon) at unit tests.

## 3.15.3

Mas sakto na ang laki ng total sa Pay screen.

## 3.15.2

Sa Mesa card, apat na button ang nasa isang hilera.

## 3.15.1

Linis ng UI: ang Mesa card ay may apat na icon na button (Dagdag, Bill, Kusina, Alisin) imbes na mahahabang button. Ang food editor ay may close icon at ang mahahabang paliwanag ay nasa likod ng (i).

## 3.15.0
**Tip at Service charge** (nakatago hanggang pindutin):
- Sa **Bayad**, pindutin ang icon na regalo (gift). Pumili ng **Wala / Service / Tip**. Ang Tip ay ilalagay mo ang halaga; ang Service ay isang tap lang at kinukuwenta sa %.
- **Settings > Service charge**: ilagay ang % (0 hanggang 30). Kapag 0, wala ang pindutang Service.
- Ang tip at service ay **hindi benta at hindi kita ng tindahan** (para ito sa crew). Hindi ito kasama sa Benta, Kita o Profit. Lumalabas ito sa resibo, sa Records, sa CSV (column Tip / Service), sa Buod ("Tip at service") at sa ulat ng araw.
- Kasama ito sa **pera sa Kaha** (para tumama ang bilang). Kapag nag-void o refund, hindi ibinabalik ang tip.
- Sa Cash, kasama sa kailangang ibayad at sa sukli ang tip. Hindi puwede ang tip sa Utang at sa Delivery.
- Mas malaki na ang kabuuang halaga at mas maliit ang numpad sa Bayad.

## 3.14.3
Maliit na ayos sa **Gastos**: mas compact ang mga kategorya at inalis ang dobleng "+".

## 3.14.2
**Mas malinis pa sa lahat ng tab** (icon muna, kaunting salita):
- Lahat ng **Back/Close** ng pop-up ay icon na (X).
- **Settings**: nakatago na sa maliit na (i) ang mahahabang paliwanag. Pindutin lang kung kailangan.
- **Order**: icon na lang ang Note sa kusina; isang basurahan na lang para sa clear.
- **Paninda**: ang Add Stock, Sold out, Itago at I-edit ay malalaking icon tile.
- **Benta (Records)**: Resibo, Kusina, Refund at Void ay icon tile. **Tapos na ang benta**: Resibo at Kusina ay icon tile.
- **Gastos**: icon ang mga uri, nakatago ang petsa at note sa lapis na icon, at hindi na natatakpan ng I-save ang keypad. Maliit na ang mga kategorya.
- **Utang** at **Kaha**: inalis ang mga paliwanag na inuulit lang ang pamagat; icon na ang CSV at Print.
- Walang binago sa mga kuwenta o sa data.

## 3.14.1
**Mas malinis na screen** (mas kaunting salita, mas maraming icon):
- **Bayad**: isang hanay ng icon lang ang makikita (Dine-in / Take-out / Delivery at Cash / Online / Utang); ang pangalan ng napili lang ang may salita. Nakatago hanggang kailangan ang **tag** (pangalan o mesa) at ang **%** (Senior, PWD, Promo). Wala nang paulit-ulit na label at "Babayaran", at hindi na natatakpan ng Confirm ang keypad.
- **Reports**: inalis ang "Period:" at ang mahabang hint sa mga card; icon na lang ang Print at ang CSV.
- **Settings**: tamang icon ang Delivery, Mga kahera at Language.
- Walang binago sa mga kuwenta o sa data.

## 3.14.0
**Promo / voucher na diskwento** sa Bayad screen:
- Sa tabi ng Senior at PWD, may bagong **Promo**. Pumili ng **%** o **₱**, ilagay ang halaga, at (kung gusto) ang pangalan ng promo o voucher code. Sa buong order ito ina-apply.
- Hindi puwedeng gawing libre ang buong order. Hindi ito available sa Delivery at sa Mesa (tulad ng Senior/PWD).
- Lalabas sa resibo, Records, CSV (Uri ng Diskwento = Promo) at sa Buod bilang bahagi ng "Diskwento". Ang return ay proporsyonal sa binayaran, gaya ng Senior/PWD.

## 3.13.0
**Kahera sa bawat benta** (walang login, pangalan lang para sa pananagutan):
- **Settings > Mga kahera**: ilagay ang pangalan ng mga nasa kaha (hanggang 8). Iwanang blangko para alisin.
- Kapag may pangalan, lalabas ang mga ito sa itaas ng **Benta**. Pindutin ang pangalan ng nasa kaha ngayon (pindutin ulit para tanggalin ang pili). Hindi ito kailanman humaharang sa benta.
- Nakasulat ang kahera sa bawat benta, sa resibo ("Kahera: Ana"), sa **Records** at sa CSV (bagong column na Kahera). Ang return at void ay nakapangalan sa kahera na nagbenta.
- Sa **Buod** may bagong card na **Benta kada kahera** (lalabas kapag dalawa o higit pa ang gumamit ng kaha). Nasa Backup ang listahan ng mga pangalan.

## 3.12.0
**Combo** (ilang putahe sa isang presyo, hal. Pares + Inumin):
- **Paninda > (putahe) > I-edit**: lagyan ng tsek ang **Combo**, pindutin ang **+** sa bawat putahe na kasama (hanggang 6, may bilang bawat isa), at ilagay ang presyo ng combo.
- Ang **puhunan ng combo** ay kusang kinukuwenta mula sa puhunan ng mga laman. Kapag may putahe sa loob na walang puhunan, sinasabing hindi pa kumpleto, hindi maling tubo.
- Kapag nabenta ang combo, **ibinabawas ang stock ng bawat laman**. Ang "natitira" ng combo ay sumusunod sa pinakakaunting laman; kapag may laman na ubos na, "Ubos na" din ang combo. Ibinabalik ang stock ng mga laman sa Void at sa Return na may restock.
- Hindi puwedeng combo sa loob ng combo. Ang mga lumang benta ay hindi nagbabago, at nasa Backup ang mga combo.
- Ang mga **add-ons** (dagdag kanin, itlog at iba pa) ay nasa kategoryang **Add-ons** na dati pa, kaya walang bago doon.

## 3.11.1
- Inayos: sa Filipino mode, blangko ang dalawang linya sa ilalim ng pangalan sa login screen. Kumpleto na ang text.
- Bago: `privacy.html` (Privacy Policy, English at Filipino) na gumagana rin offline.
- Bago sa repo para sa mga developer: `tests/` (unit at browser tests), `npm test`, GitHub Actions (`.github/workflows/ci.yml`), `docs/ARCHITECTURE.md` at `docs/STORES.md`.

## 3.11.0
**Senior / PWD discount (20%)**:
- Sa **Bayad** may bagong **Discount** na pili: Wala, Senior, o PWD. Awtomatikong bumababa ang babayaran. Kung isang tao lang ang Senior/PWD sa grupo, ilagay ang halaga ng order niya sa "Halaga ng order ng Senior/PWD"; ang iwanang blangko ay buong order. May lalagyan din para sa ID no. o pangalan (puwede wala).
- Hindi puwede ang discount sa **Delivery** at sa Mesa (bayad mamaya).
- Nasa **resibo** ang Subtotal, ang diskwento at ang ID, at nasa Done screen, Records at `benta.csv` (mga column na **Diskwento**, **Uri ng Diskwento**, **ID**).
- Ang Benta sa Reports ay ang perang talagang binayaran na (bawas na ang diskwento). Sa **Buod > Higit pang numero** may **Discount (Senior/PWD)** na nagpapakita kung magkano ang naibigay, at kasama ito sa Summary print at sa buwanang ZIP.
- **Return** sa diskwentong benta: ang halaga ng ibabalik ay ang katumbas na bahagi ng binayad, at kapag ang huling piraso, eksaktong natitira, kaya laging tama ang sentimo.
- Bawat benta ay nagtatago ng sarili nitong diskwento, kaya hindi nagbabago ang lumang benta.

## 3.10.0
**Delivery (GrabFood, Foodpanda at iba pa)** para hindi mukhang mas malaki ang kita kaysa sa totoo:
- Sa **Bayad** may bagong **Delivery** na pindutan (katabi ng Dine-in at Take-out). Piliin ang app, at makikita agad ang **komisyon** at ang **Matatanggap mo**. Puwedeng ilagay ang Order # ng app sa tabi.
- Ang Delivery ay **hindi cash sa kaha**: hindi ito nakakaapekto sa Kaha. Ang app ang magbabayad sa iyo mamaya. Walang utang at walang Mesa sa Delivery.
- **Settings > Delivery**: hanggang 4 na app, bawat isa ay may sariling % ng komisyon. Ang bawat benta ay nagtatago ng sarili nitong komisyon kaya hindi nagbabago ang lumang benta kapag binago ang %. Kasama ito sa Backup.
- Ang komisyon ay **ibinabawas na** sa Tinatayang Tubo at Netong Kita. Kapag may Return, ibinabalik din ang katumbas na bahagi ng komisyon.
- **Reports > Buod**: may **Delivery** na card (Benta, Komisyon, Net kada app). Ang Pera na Pumasok ay buong presyo pa rin (nasa QR/Online).
- Kitchen Slip at resibo: nakasulat ang **Delivery** at ang app. Ang komisyon ay hindi nakasulat sa resibo ng customer. Nasa Records ang platform, komisyon at net, at may bagong columns na **Delivery App** at **Komisyon ng App** sa `benta.csv`.

## 3.9.0
- **Reports > Buod**: ang **Pinakamabenta** (top 3) at **Paubos na** ay nasa itaas na, hindi na nakatago sa fold.
- **Sariling "Paubos na" na bilang kada putahe**: Paninda > pindutin ang putahe > Add Stock > "Kailan sasabihing paubos na?". Iwanang walang laman para sa karaniwang 5. Hindi ito nawawala kapag ine-edit ang putahe at kasama sa Backup.
- **I-download ang Buwan** (Reports > Buod, sa ibaba): isang ZIP na may `buod.csv`, `benta.csv`, `refund.csv`, `gastos.csv`, `bayad-sa-utang.csv` at `may-utang-ngayon.csv` para sa accountant. Para ito sa pagbabasa lang; ang Backup pa rin ang pang-restore.
- Ang `benta.csv` ay may **Order #** na column na.

## 3.8.0
Para sa paresan na **bayad muna bago gawin ang order** (pay-as-you-order):
- **Order # na pang-araw-araw**: 1, 2, 3... at nagre-reset kinabukasan. Lumalabas ito sa "Done" screen, sa resibo, at malaki sa Kitchen Slip. Ang dating resibo number (Benta #) ay nandoon pa rin sa records. Ang lumang benta na walang Order # ay gumagana pa rin.
- **Mesa ay opsyonal at naka-off** sa simula. I-on sa Settings > Paraan ng Bentahan kung may kakain muna bago magbayad. Kung may bukas pang Mesa, lalabas pa rin ito para hindi malimutan. Kasama na ang setting na ito sa Backup, kaya hindi ito mawawala sa bagong phone.

## 3.7.0

- **Mesa (bayad mamaya) naibalik:** sa Benta, may button na "Ilagay sa Mesa" sa tabi ng Bayad (sa bar sa baba at sa Order list). Doon makikita ang order sa tab na Mesa, puwedeng dagdagan, i-print ang bill, bayaran o i-cancel.
- **Paninda:** isang linya bawat paninda; pindutin para sa Add Stock, Sold out, Itago, I-edit.
- **Settings:** naka-grupo sa mga seksyon (Backup, Printer, QR, PIN, Language, Install, Data).
- **Reports:** malaki ang Benta sa taas; "Pera na Pumasok" ang tawag sa kabuuang natanggap (cash + online + bayad sa utang).
- Kapag tinap ulit ang pagkaing nasa order na, may paalala na gamitin ang + sa order list.
