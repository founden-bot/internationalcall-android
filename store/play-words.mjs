// node android/store/play-words.mjs [--commit]: search-first localized Google Play store metadata across all 83 locales.
//
// Why search-first localized store naming (proven 22-26 Dec 2026 on Google Play + YapCam fleet benchmark):
// - Play searches Title (30 chars) > Short Description (80 chars) > Full Description (4000 chars) by whole words.
// - On 23 Dec 2026, overwriting 35 non-English titles to "International Call: <Translator>" burned 20/30 chars on
//   English words and removed local calling terms: DE dropped #10 -> #0, RU #15 -> #0, MX #20 -> #0, ES #25 -> #0,
//   KR #10 -> #0, HU #18 -> #32, NL #7 -> #10, while every non-English translator query stayed #0.
// - On 25-26 Dec 2026, live Play search scrapes showed #1-#5 apps in DE, ES, MX, FR, IT, NL, PL, KR, JP, SA, US, GB
//   lead with the local buyer search phrase in the 30-char title ("Auslandsgespräche", "Llamadas internacionales",
//   "Chiamate internazionali", "Rozmowy międzynarodowe", "Internationaal bellen", "International calls", "국제전화").
// - Every locale now leads its 30-char title with the exact local search phrase (+ local USA/translator where space
//   fits, zero banned promo words like "Free"/"Best"/"#1"), pairs it with a search-first 80-char short description
//   covering call abroad + call USA/1-800 + banks/landlines + phone call translator, and keeps "InternationalCall.co"
//   plus all verified Dec 26 domestic-number tests and live call translation copy in the full description.
//
// Safety: refuses to commit while another Google Play review is active (?changesInReviewBehavior=ERROR_IF_IN_REVIEW)
// unless --over-review is explicitly passed, so Custom Store Listings or bundle reviews are never restarted.
import { readFileSync, writeFileSync } from "node:fs";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const env = Object.fromEntries(
  readFileSync(new URL("../../apps/app/.env", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => /^[A-Z_0-9]+=/.test(l))
    .map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]),
);
const sa = JSON.parse(Buffer.from(env.PLAY_SERVICE_ACCOUNT_B64, "base64").toString());
const now = Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const unsigned =
  b64({ alg: "RS256", typ: "JWT" }) +
  "." +
  b64({
    iss: sa.client_email,
    scope: "https://www.googleapis.com/auth/androidpublisher",
    aud: "https://oauth2.googleapis.com/token",
    iat: now,
    exp: now + 3600,
  });
const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
const tok = (
  await (
    await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${unsigned}.${sig}`,
    })
  ).json()
).access_token;

const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/co.internationalcall.app";
const OVER = process.argv.includes("--over-review") ? "" : "?changesInReviewBehavior=ERROR_IF_IN_REVIEW";

const once = async (url, method, body) => {
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${method} ${url.replace(API, "")} -> ${r.status} ${t.slice(0, 600)}`), { status: r.status });
  return t ? JSON.parse(t) : {};
};
const call = async (url, method = "GET", body) => {
  for (let i = 0; ; i++) {
    try {
      return await once(url, method, body);
    } catch (e) {
      if (i === 4 || url.includes(":commit") || !(e.status >= 500 || e.status === 429)) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
};

const EN_FULL = (translates) => `Call USA phone numbers from abroad, including 1-800, 888, 877 and 866 toll-free numbers, from any country outside the United States. InternationalCall.co lets you call abroad over Wi-Fi or mobile data and ring any ordinary landline or mobile from $0.03 a minute, with a built-in live phone call translator.

International calling without a calling card: call the USA, Canada, the UK, India, Mexico, Germany, Australia and 200+ countries overseas over Wi-Fi or a data-only travel eSIM. The bank, airline, embassy, tax office or relative you ring answers on their usual phone and needs no app and no internet. You see the price per minute before you call, and a call nobody answers costs nothing.

It works from Mexico, Colombia, Germany, the UK, UAE, Thailand, Australia, the Philippines and nearly every other country. Callers inside the United States cannot use it.

${translates}

CALL USA NUMBERS AND 1-800 LINES FROM ABROAD
- Call US and Canadian landlines, mobiles and toll-free 1-800, 888, 877 and 866 numbers from abroad: from $0.03/min
- Reach the IRS, Social Security, USCIS, US and UK banks, HMRC, embassies, airlines or insurers: 3,000+ overseas numbers checked and listed in the app
- Full DTMF keypad during the call for phone menus ("press 1 for English")
- On hold? Press "Wait for me" and the app rings you when a person answers

INTERNATIONAL CALLS HOME, WITH THE PRICE BEFORE IT RINGS
- US, Canada, UK, Mexico, Italy & Portugal landlines: $0.03/min
- France & Spain landlines: $0.04/min (mobiles $0.07/min France, $0.09/min Spain)
- Netherlands landlines: $0.04/min (mobiles $0.05/min)
- Germany landlines: $0.05/min (mobiles $0.08/min)
- Poland landlines: $0.06/min (mobiles $0.12/min)
- Australia landlines: $0.05/min (mobiles $0.13/min)

MORE THAN ONE PERSON, MORE THAN ONE WAY TO DIAL
- Live phone call translator in 50+ languages: speak your language and hear theirs live
- Group calls: up to 5 phones in different countries on one call, landlines included. You see each person's price before anyone is rung.
- Tap a phone number on a web page, in an email or in your contacts, and call it with this app.

OVER WI-FI OR A DATA-ONLY TRAVEL eSIM
- Uses about 1 MB of data per minute
- Your home SIM can stay switched off, so there is no roaming charge
- No SIM card or phone number of your own is needed

PREPAID CREDIT THAT NEVER EXPIRES
Buy calling credit in the app, starting from $5. No subscription, no contract and no connection fee. Your balance stays on your InternationalCall.co account and works on Android, iPhone and in any web browser.

InternationalCall places outbound calls only and cannot call emergency numbers (911, 112, 999). Always keep a normal phone available for emergencies.`;

// [search-first title (<=30), search-first shortDescription (<=80), opening lead sentence or function]
const W = {
  "en-US": [
    "International Calls: Call USA",
    "Call abroad & USA 1-800, banks, landlines from $0.03/min. Phone call translator.",
    EN_FULL,
  ],
  "en-GB": [
    "International Calls: Call USA",
    "Call abroad & USA 1-800, UK banks & HMRC from $0.03/min. Phone call translator.",
    EN_FULL,
  ],
  "en-AU": [
    "International Calls: Call USA",
    "Call abroad, USA 1-800 & AU banks from $0.03/min. Live phone call translator.",
    EN_FULL,
  ],
  "en-CA": [
    "International Calls: Call USA",
    "Call abroad, USA 1-800, banks & CRA from $0.03/min. Phone call translator.",
    EN_FULL,
  ],
  "en-ZA": [
    "International Calls: Call USA",
    "Call abroad, USA 1-800 & banks from $0.03/min. Live phone call translator.",
    EN_FULL,
  ],
  "en-IN": [
    "International Calls: ISD & USA",
    "Call abroad, USA 1-800 & ISD landlines from $0.03/min. Phone call translator.",
    "InternationalCall.co: cheap international calls and ISD calls from your phone. Call USA, India, Canada, the UK and 200+ countries abroad over Wi-Fi or travel eSIM with a live phone call translator, and pay by the minute.",
  ],
  "en-SG": [
    "International Calls: IDD & USA",
    "Call abroad, USA 1-800 & IDD landlines from $0.03/min. Phone call translator.",
    "InternationalCall.co: cheap international calls and IDD calls from your phone. Call USA, Singapore, the UK, Australia and 200+ countries overseas over Wi-Fi or travel eSIM with a live phone call translator, and pay by the minute.",
  ],
  "de-DE": [
    "Auslandsgespräche · Übersetzer",
    "Auslandsgespräche ab $0,03/Min: USA, Banken & Festnetz. Telefon-Übersetzer.",
    "InternationalCall.co: günstige Auslandsgespräche und internationale Anrufe. Telefonieren Sie ins Ausland und in die USA (auch 1-800), ins Festnetz oder Mobilnetz, mit Live-Telefon-Übersetzer, bezahlt pro Minute.",
  ],
  "es-ES": [
    "Llamadas internacionales: USA",
    "Llama al extranjero y USA desde 0,03 $/min: fijos, bancos, traductor llamadas.",
    "InternationalCall.co: llamadas internacionales baratas. Llama al extranjero y a EE. UU. (incluidos números 1-800), a fijos y móviles con traductor de llamadas en directo, y paga por minuto.",
  ],
  "es-419": [
    "Llamadas internacionales: USA",
    "Llama a USA y al extranjero desde $0.03/min: fijos, bancos, 1-800 y traductor.",
    "InternationalCall.co: llamadas internacionales baratas. Llama a USA y al extranjero (incluidos números 1-800), a fijos y celulares con traductor de llamadas en vivo, y paga por minuto.",
  ],
  "es-US": [
    "Llamadas internacionales: EEUU",
    "Llama al extranjero, México, EEUU 1-800 y bancos desde $0.03/min con traductor.",
    "InternationalCall.co: llamadas internacionales baratas. Llama al extranjero, México y EE. UU. (incluidos 1-800), a fijos y celulares con traductor de llamadas en vivo, y paga por minuto.",
  ],
  "fr-FR": [
    "Appels internationaux: USA",
    "Appel international vers les USA, l'étranger, banques & traducteur d'appels.",
    "InternationalCall.co : appels internationaux pas chers. Passez un appel international à l'étranger et vers les USA (numéros 1-800 inclus), vers fixes et mobiles, avec traducteur d'appels en direct, payé à la minute.",
  ],
  "fr-CA": [
    "Appels internationaux: USA",
    "Appel international vers les USA, l'étranger, banques & traducteur d'appels.",
    "InternationalCall.co : appels internationaux et interurbains pas chers. Appelez à l'étranger et aux États-Unis (1-800 inclus), sur fixe ou cellulaire, avec traducteur d'appels en direct, payé à la minute.",
  ],
  "it-IT": [
    "Chiamate internazionali & USA",
    "Chiama all'estero e USA da 0,03 $/min: fissi, banche e traduttore di chiamate.",
    "InternationalCall.co: chiamate internazionali economiche. Chiama all'estero e negli USA (anche numeri 1-800), su fissi e cellulari con traduttore di telefonate dal vivo, pagando al minuto.",
  ],
  "nl-NL": [
    "Internationaal bellen·Vertalen",
    "Bellen naar buitenland en USA vanaf $0,03/min: vast, banken & gespreksvertaler.",
    "InternationalCall.co: goedkoop internationaal bellen. Bel naar het buitenland en de USA (ook 1-800), naar vast en mobiel, met live telefoongesprek-vertaler, betaald per minuut.",
  ],
  "pl-PL": [
    "Rozmowy międzynarodowe i USA",
    "Połączenia międzynarodowe za granicę od 0,03 $/min: stacjonarne i tłumacz.",
    "InternationalCall.co: tanie połączenia międzynarodowe i rozmowy za granicę. Dzwoń do USA (także 1-800) oraz na telefony stacjonarne i komórkowe z tłumaczem rozmów na żywo, płacąc za minuty.",
  ],
  "pt-BR": [
    "Ligação internacional: EUA",
    "Ligações internacionais pro exterior e EUA desde $0,03/min, tradutor chamadas.",
    "InternationalCall.co: ligação internacional barata. Faça chamadas internacionais para o exterior e os EUA (números 1-800 inclusos), para fixos e celulares, com tradutor de ligações ao vivo, pagando por minuto.",
  ],
  "pt-PT": [
    "Chamadas internacionais: EUA",
    "Ligar para o estrangeiro e EUA desde 0,03 $/min: fixos e tradutor de chamadas.",
    "InternationalCall.co: chamadas internacionais baratas. Ligue para o estrangeiro e para os EUA (1-800 incluídos), para fixos e telemóveis, com tradutor de chamadas em direto, pagando ao minuto.",
  ],
  "ja-JP": [
    "国際電話・海外通話・電話翻訳: アメリカ1-800",
    "海外からアメリカ・日本へ国際電話。eSIM・Wi-Fiで銀行や固定電話へ発信、通話翻訳付き。",
    "InternationalCall.co：格安の国際電話・海外通話アプリ。アメリカ（1-800含む）や日本など200以上の国・地域の固定電話・携帯電話へ、リアルタイム電話翻訳付きで1分単位で通話できます。",
  ],
  "ko-KR": [
    "국제전화·해외전화·통화 번역: 미국 1-800",
    "해외에서 미국·한국 국제전화: eSIM·Wi-Fi로 은행·유선전화·1-800 발신, 실시간 통화 번역.",
    "InternationalCall.co: 저렴한 국제전화·해외전화 앱. 해외에서 미국(1-800 포함)·한국 등 200여 개국 유선전화와 휴대폰으로 실시간 통화 번역과 함께 분 단위로 통화하세요.",
  ],
  "zh-CN": [
    "国际电话·海外通话·实时电话翻译: 拨打美国1-800",
    "国际电话拨打美国1-800、海外银行与座机，Wi-Fi/eSIM按分钟计费，支持实时电话翻译。",
    "InternationalCall.co：便宜的国际长途电话与海外通话应用。在国外拨打美国（含1-800）及全球200多个国家和地区的座机与手机，支持实时电话翻译，按分钟计费。",
  ],
  "zh-TW": [
    "國際電話·海外通話·即時電話翻譯: 撥打美國1-800",
    "國際電話撥打美國1-800、海外銀行與市話，Wi-Fi/eSIM按分鐘計費，附即時電話翻譯。",
    "InternationalCall.co：便宜的國際電話與海外通話App。在國外撥打美國（含1-800）、台灣及全球200多國市話與手機，附即時電話翻譯，按分鐘計費。",
  ],
  "zh-HK": [
    "國際長途電話·海外通話·即時翻譯: 撥打美國1-800",
    "國際長途電話致電美國1-800、香港銀行與固網，Wi-Fi/eSIM按分鐘收費，附即時翻譯。",
    "InternationalCall.co：平價國際長途電話與海外通話App。身在海外致電美國（含1-800）、香港及200多個地區固網及手機，附即時通話翻譯，按分鐘收費。",
  ],
  ar: [
    "مكالمات دولية وترجمة: اتصال",
    "مكالمات دولية إلى أمريكا والأهل والبنوك من الخارج عبر Wi-Fi مع ترجمة المكالمات.",
    "InternationalCall.co: مكالمات دولية رخيصة من الخارج. أجرِ اتصالاً دولياً إلى أمريكا (بما في ذلك أرقام 1-800) والهواتف الأرضية والجوالة في أكثر من 200 دولة مع ترجمة المكالمات مباشرة، وادفع بالدقيقة.",
  ],
  "tr-TR": [
    "Yurtdışı Arama & Çeviri: ABD",
    "Yurtdışı arama ve ABD 1-800: bankalar, sabit hatlar ve canlı arama çevirisi.",
    "InternationalCall.co: ucuz yurtdışı arama ve uluslararası aramalar. Yurt dışındaki ve ABD'deki (1-800 dahil) sabit ve cep telefonlarını canlı arama çevirisi ile arayın, dakika başına ödeyin.",
  ],
  "ru-RU": [
    "Международные звонки: Перевод",
    "Звонки за границу и в США от $0,03/мин: банки, городские, переводчик звонков.",
    "InternationalCall.co: дешёвые международные звонки за границу. Звоните в США (включая 1-800) и на стационарные и мобильные номера в 200+ странах с живым переводчиком звонков и оплатой по минутам.",
  ],
  uk: [
    "Міжнародні дзвінки: Переклад",
    "Дзвінки за кордон і в США від $0,03/хв: банки, стаціонарні, перекладач дзвінків.",
    "InternationalCall.co: дешеві міжнародні дзвінки за кордон. Телефонуйте в США (включно з 1-800), в Україну та 200+ країн на стаціонарні й мобільні номери з живим перекладачем дзвінків.",
  ],
  "sv-SE": [
    "Utlandssamtal & Översättare",
    "Ring utomlands & USA från $0,03/min: banker, fasta nummer & samtalsöversättare.",
    "InternationalCall.co: billiga utlandssamtal och internationella samtal. Ring utomlands och till USA (inklusive 1-800), fasta nummer och mobiler, med live samtalsöversättare, betala per minut.",
  ],
  "no-NO": [
    "Utenlandssamtaler & Oversetter",
    "Ring til utlandet & USA fra $0,03/min: banker, fasttelefon & samtaleoversetter.",
    "InternationalCall.co: billige utenlandssamtaler og internasjonale samtaler. Ring til utlandet og USA (1-800 inkludert), fasttelefon og mobil, med live samtaleoversetter, betal per minutt.",
  ],
  "da-DK": [
    "Udlandsopkald & Oversætter",
    "Ring til udlandet & USA fra $0,03/min: banker, fastnet & opkaldsoversættelse.",
    "InternationalCall.co: billige udlandsopkald og internationale opkald. Ring til udlandet og USA (inkl. 1-800), fastnet og mobil, med live opkaldsoversættelse, betal pr. minut.",
  ],
  "fi-FI": [
    "Ulkomaanpuhelut & Kääntäjä",
    "Soita ulkomaille & USA:han alk. $0,03/min: pankit, lankapuhelin & puhelukäännös.",
    "InternationalCall.co: halvat ulkomaanpuhelut ja kansainväliset puhelut. Soita ulkomaille ja Yhdysvaltoihin (1-800 mukaan lukien), lanka- ja matkapuhelimiin live-puhelukäännöksellä.",
  ],
  "hu-HU": [
    "Nemzetközi hívások & Fordító",
    "Hívás külföldre & USA 1-800: bankok, vezetékes számok és élő hívásfordítás.",
    "InternationalCall.co: olcsó nemzetközi hívás külföldre. Hívjon külföldi és amerikai (1-800) vezetékes és mobilszámokat élő hívásfordítással, percalapú fizetéssel.",
  ],
  "cs-CZ": [
    "Mezinárodní hovory & Překladač",
    "Volání do zahraničí a USA 1-800 od $0,03/min: banky, pevné linky a překlad.",
    "InternationalCall.co: levné mezinárodní hovory a volání do zahraničí. Volejte do USA (včetně 1-800), na pevné linky i mobily s živým překladem hovorů, plaťte po minutách.",
  ],
  sk: [
    "Medzinárodné hovory: Prekladač",
    "Volania do zahraničia a USA 1-800 od $0,03/min: banky, pevné linky a preklad.",
    "InternationalCall.co: lacné medzinárodné hovory a volania do zahraničia. Volajte do USA (vrátane 1-800), na pevné linky aj mobily so živým prekladom hovorov.",
  ],
  ro: [
    "Apeluri internaționale & USA",
    "Sună în străinătate și SUA 1-800 de la $0,03/min: fix, bănci și traducător.",
    "InternationalCall.co: apeluri internaționale ieftine. Suni în străinătate și în SUA (inclusiv 1-800) pe telefoane fixe și mobile, cu traducător de apeluri live, și plătești la minut.",
  ],
  "el-GR": [
    "Διεθνείς κλήσεις & Μετάφραση",
    "Κλήσεις στο εξωτερικό & ΗΠΑ 1-800: τράπεζες, σταθερά και μετάφραση κλήσεων.",
    "InternationalCall.co: φθηνές διεθνείς κλήσεις στο εξωτερικό και στις ΗΠΑ (1-800). Καλέστε σταθερά και κινητά με ζωντανή μετάφραση κλήσεων και πληρώστε με το λεπτό.",
  ],
  hr: [
    "Međunarodni pozivi & Prijevod",
    "Pozivi u inozemstvo i SAD 1-800: banke, fiksni brojevi i prijevod poziva.",
    "InternationalCall.co: jeftini međunarodni pozivi u inozemstvo i SAD (1-800). Zovite fiksne i mobilne brojeve uz živi prijevod poziva i platite po minuti.",
  ],
  sl: [
    "Mednarodni klici & Prevajalnik",
    "Klici v tujino in ZDA 1-800: banke, stacionarne številke in prevajanje klicev.",
    "InternationalCall.co: poceni mednarodni klici v tujino in ZDA (1-800). Kličite stacionarne in mobilne številke s prevajanjem klicev v živo in plačajte na minuto.",
  ],
  bg: [
    "Международни обаждания & САЩ",
    "Обаждания в чужбина и САЩ 1-800 от $0,03/мин: банки, стационарни и мобилни.",
    "InternationalCall.co: евтини международни обаждания в чужбина и САЩ (вкл. 1-800). Обаждайте се на стационарни и мобилни номера и плащайте на минута.",
  ],
  sr: [
    "Међународни позиви и САД 1-800",
    "Позиви у иностранство и САД од $0,03/мин: банке, фиксни и мобилни бројеви.",
    "InternationalCall.co: јефтини међународни позиви у иностранство и САД (1-800). Зовите фиксне и мобилне бројеве и платите по минуту.",
  ],
  ca: [
    "Trucades internacionals & EUA",
    "Truca a l'estranger i EUA 1-800 des de 0,03 $/min: fixos, bancs i traductor.",
    "InternationalCall.co: trucades internacionals barates. Truca a l'estranger i als EUA (1-800 inclosos), a fixos i mòbils amb traductor de trucades en directe, i paga per minut.",
  ],
  "eu-ES": [
    "Nazioarteko deiak & AEB 1-800",
    "Deitu atzerrira eta AEBra 0,03 $/min: bankuak, telefono finkoak eta mugikorrak.",
    "InternationalCall.co: nazioarteko dei merkeak. Deitu atzerriko eta AEBetako (1-800) telefono finko eta mugikorretara eta ordaindu minutuko.",
  ],
  "gl-ES": [
    "Chamadas internacionais & EUA",
    "Chama ao estranxeiro e EUA 1-800 desde 0,03 $/min: bancos e teléfonos fixos.",
    "InternationalCall.co: chamadas internacionais baratas. Chama ao estranxeiro e aos EUA (1-800), a fixos e móbiles, e paga por minuto.",
  ],
  lt: [
    "Tarptautiniai skambučiai: JAV",
    "Skambinkite į užsienį ir JAV 1-800 nuo $0,03/min: laidiniai, mobilūs, bankai.",
    "InternationalCall.co: pigūs tarptautiniai skambučiai į užsienį ir JAV (1-800). Skambinkite į laidinius ir mobiliuosius numerius ir mokėkite už minutes.",
  ],
  lv: [
    "Starptautiskie zvani un ASV",
    "Zvaniet uz ārzemēm un ASV 1-800 no $0,03/min: fiksētie, mobilie un bankas.",
    "InternationalCall.co: lēti starptautiskie zvani uz ārzemēm un ASV (1-800). Zvaniet uz fiksētajiem un mobilajiem numuriem un maksājiet par minūtēm.",
  ],
  et: [
    "Rahvusvahelised kõned ja USA",
    "Helista välismaale ja USA 1-800 al. $0,03/min: lauatelefonid, mobiilid, pangad.",
    "InternationalCall.co: odavad rahvusvahelised kõned välismaale ja USA-sse (1-800). Helista laua- ja mobiiltelefonidele ning maksa minuti kaupa.",
  ],
  sq: [
    "Thirrje ndërkombëtare & SHBA",
    "Telefononi jashtë vendit dhe SHBA 1-800 nga $0,03/min: banka dhe numra fiks.",
    "InternationalCall.co: thirrje ndërkombëtare të lira. Telefononi jashtë vendit dhe në SHBA (1-800), numra fiks dhe celularë, dhe paguani me minutë.",
  ],
  "mk-MK": [
    "Меѓународни повици и САД 1-800",
    "Јавете се во странство и САД од $0,03/мин: банки, институции и фиксни броеви.",
    "InternationalCall.co: евтини меѓународни повици во странство и САД (1-800). Јавете се на фиксни и мобилни броеви и платете по минута.",
  ],
  "is-IS": [
    "Millilandasímtöl & USA 1-800",
    "Hringdu til útlanda og USA frá $0,03/mín: bankar, heimasímar og 1-800 númer.",
    "InternationalCall.co: ódýr millilandasímtöl til útlanda og USA (1-800). Hringdu í heimasíma og farsíma og borgaðu fyrir mínútuna.",
  ],
  be: [
    "Міжнародныя званкі і ЗША 1-800",
    "Званкі за мяжу і ў ЗША ад $0,03/хв: стацыянарныя, мабільныя і банкі.",
    "InternationalCall.co: танныя міжнародныя званкі за мяжу і ў ЗША (1-800). Тэлефануйце на стацыянарныя і мабільныя нумары і плаціце за хвіліны.",
  ],
  id: [
    "Panggilan internasional & USA",
    "Telepon luar negeri & USA 1-800 dari $0,03/mnt: bank, rumah & penerjemah.",
    "InternationalCall.co: panggilan internasional murah. Telepon ke luar negeri dan USA (termasuk 1-800), ke telepon rumah atau HP, dengan penerjemah panggilan langsung, bayar per menit.",
  ],
  ms: [
    "Panggilan antarabangsa & USA",
    "Hubungi luar negara & USA 1-800 dari $0.03/min: bank, tetap & penterjemah.",
    "InternationalCall.co: panggilan antarabangsa murah. Telefon ke luar negara dan USA (1-800), talian tetap dan bimbit, dengan penterjemah panggilan langsung, bayar ikut minit.",
  ],
  "ms-MY": [
    "Panggilan antarabangsa & USA",
    "Hubungi luar negara & USA 1-800 dari $0.03/min: bank, tetap & penterjemah.",
    "InternationalCall.co: panggilan antarabangsa murah. Telefon ke luar negara dan USA (1-800), talian tetap dan bimbit, dengan penterjemah panggilan langsung, bayar ikut minit.",
  ],
  vi: [
    "Gọi quốc tế & gọi đi Mỹ 1-800",
    "Gọi quốc tế ra nước ngoài & Mỹ 1-800 từ $0.03/phút: ngân hàng, số cố định, dịch.",
    "InternationalCall.co: gọi quốc tế giá rẻ ra nước ngoài và gọi đi Mỹ (gồm số 1-800). Gọi số cố định và di động ở 200+ quốc gia có dịch cuộc gọi trực tiếp, trả tiền theo phút.",
  ],
  th: [
    "โทรต่างประเทศ & แปลสาย: USA",
    "โทรต่างประเทศ โทรไปอเมริกา 1-800 ธนาคาร เบอร์บ้าน จาก $0.03/นาที พร้อมแปลสายสด",
    "InternationalCall.co: โทรต่างประเทศราคาถูก โทรไปอเมริกา (รวม 1-800) และ 200+ ประเทศ โทรหาเบอร์บ้านและมือถือพร้อมแปลสายสนทนาสด จ่ายเป็นนาที",
  ],
  fil: [
    "International Call: Abroad USA",
    "Tumawag abroad & USA 1-800 mula $0.03/min: bangko, landline at call translator.",
    "InternationalCall.co: murang international call pauwi at sa USA (kasama ang 1-800). Tumawag abroad sa landline at mobile na may live call translator, at magbayad kada minuto.",
  ],
  "iw-IL": [
    "שיחות לחו\"ל ותרגום: ארה\"ב",
    "שיחות לחו\"ל ולארה\"ב 1-800 מ-$0.03/דקה: בנקים, קווי ותרגום שיחות בזמן אמת.",
    "InternationalCall.co: שיחות לחו\"ל ושיחות בינלאומיות בזול. התקשרו לארה\"ב (כולל 1-800), לישראל ול-200+ מדינות לקווי ולנייד עם תרגום שיחה חי, ושלמו לפי דקה.",
  ],
  fa: [
    "تماس بین‌المللی و خارج: آمریکا",
    "تماس خارجی به آمریکا 1-800، تلفن ثابت و موبایل از $0.03/دقیقه، بدون اشتراک.",
    "InternationalCall.co: تماس بین‌المللی ارزان به خارج از کشور و آمریکا (شامل 1-800). با تلفن ثابت و همراه در بیش از 200 کشور تماس بگیرید و دقیقه‌ای بپردازید.",
  ],
  "hi-IN": [
    "इंटरनेशनल कॉल और अनुवाद: USA",
    "विदेश और USA 1-800 पर कॉल $0.03/मिनट से: बैंक, लैंडलाइन और लाइव कॉल अनुवाद।",
    "InternationalCall.co: सस्ती इंटरनेशनल कॉल (अंतरराष्ट्रीय कॉल)। विदेश और USA (1-800 सहित) में लैंडलाइन व मोबाइल पर लाइव कॉल अनुवाद के साथ कॉल करें और मिनट के हिसाब से भुगतान करें।",
  ],
  "bn-BD": [
    "আন্তর্জাতিক কল: বিদেশ ও USA",
    "বিদেশ ও আমেরিকা 1-800 কল $0.03/মিনিট থেকে: ব্যাংক, সরকারি অফিস ও ল্যান্ডফোন।",
    "InternationalCall.co: সস্তায় আন্তর্জাতিক কল। বিদেশ ও আমেরিকার (1-800 সহ) ল্যান্ডফোন ও মোবাইলে কল করুন, মিনিট হিসেবে খরচ দিন।",
  ],
  ur: [
    "انٹرنیشنل کال: بیرون ملک و USA",
    "بیرون ملک اور امریکہ 1-800 پر کال $0.03/منٹ سے: بینک، لینڈ لائن اور ترجمہ۔",
    "InternationalCall.co: سستی انٹرنیشنل کال۔ بیرون ملک اور امریکہ (1-800 سمیت) لینڈ لائن اور موبائل پر براہِ راست ترجمے کے ساتھ کال کریں اور منٹ کے حساب سے ادائیگی کریں۔",
  ],
  "ta-IN": [
    "சர்வதேச அழைப்பு: USA வெளிநாடு",
    "வெளிநாடு & USA 1-800 கால் $0.03/நிமிடம்: வங்கி, லேண்ட்லைன் & நேரலை மொழிபெயர்ப்பு",
    "InternationalCall.co: மலிவான சர்வதேச அழைப்புகள் (இன்டர்நேஷனல் கால்). வெளிநாடு மற்றும் USA (1-800 உட்பட) லேண்ட்லைன், மொபைல் எண்களை நேரலை மொழிபெயர்ப்புடன் அழைத்து நிமிடத்திற்குச் செலுத்துங்கள்.",
  ],
  "te-IN": [
    "అంతర్జాతీయ కాల్స్: USA విదేశం",
    "విదేశం & USA 1-800 కాల్ $0.03/నిమిషం: బ్యాంకులు, ల్యాండ్‌లైన్ & లైవ్ అనువాదం.",
    "InternationalCall.co: చౌక అంతర్జాతీయ కాల్స్. విదేశాలు, USA (1-800 సహా) ల్యాండ్‌లైన్, మొబైల్ నంబర్లకు లైవ్ కాల్ అనువాదంతో కాల్ చేసి నిమిషానికి చెల్లించండి.",
  ],
  "ml-IN": [
    "അന്താരാഷ്ട്ര കോൾ: USA & വിദേശം",
    "വിദേശത്തേക്കും USA 1-800 ലേക്കും $0.03/മിനിറ്റ്: ബാങ്ക്, ലാൻഡ്‌ലൈൻ & പരിഭാഷ.",
    "InternationalCall.co: കുറഞ്ഞ നിരക്കിൽ അന്താരാഷ്ട്ര കോളുകൾ. വിദേശത്തെയും USA (1-800 ഉൾപ്പെടെ) ലാൻഡ്‌ലൈനിലേക്കും മൊബൈലിലേക്കും തത്സമയ വിവർത്തനത്തോടെ വിളിച്ച് മിനിറ്റിന് പണം നൽകുക.",
  ],
  "mr-IN": [
    "आंतरराष्ट्रीय कॉल: USA व परदेश",
    "परदेशात व USA 1-800 वर कॉल $0.03/मिनिट: बँक, लँडलाइन आणि लाइव्ह भाषांतर.",
    "InternationalCall.co: स्वस्त आंतरराष्ट्रीय कॉल. परदेशातील व USA (1-800 सह) लँडलाइन आणि मोबाइलवर लाइव्ह भाषांतरासह कॉल करा आणि मिनिटानुसार पैसे द्या.",
  ],
  gu: [
    "આંતરરાષ્ટ્રીય કૉલ: USA વિદેશ",
    "વિદેશ અને USA 1-800 કૉલ $0.03/મિનિટ: બેંક, લેન્ડલાઇન અને લાઇવ કૉલ અનુવાદ.",
    "InternationalCall.co: સસ્તા આંતરરાષ્ટ્રીય કૉલ. વિદેશ અને USA (1-800 સહિત) ના લેન્ડલાઇન અને મોબાઇલ પર લાઇવ અનુવાદ સાથે કૉલ કરો અને મિનિટ પ્રમાણે ચૂકવો.",
  ],
  "kn-IN": [
    "ಅಂತರರಾಷ್ಟ್ರೀಯ ಕರೆ: USA ವಿದೇಶ",
    "ವಿದೇಶ ಮತ್ತು USA 1-800 ಕರೆ $0.03/ನಿಮಿಷ: ಬ್ಯಾಂಕ್, ಲ್ಯಾಂಡ್‌ಲೈನ್ ಮತ್ತು ಲೈವ್ ಅನುವಾದ.",
    "InternationalCall.co: ಅಗ್ಗದ ಅಂತರರಾಷ್ಟ್ರೀಯ ಕರೆಗಳು. ವಿದೇಶ ಮತ್ತು USA (1-800 ಸೇರಿ) ಲ್ಯಾಂಡ್‌ಲೈನ್, ಮೊಬೈಲ್‌ಗೆ ಲೈವ್ ಅನುವಾದದೊಂದಿಗೆ ಕರೆ ಮಾಡಿ, ನಿಮಿಷಕ್ಕೆ ಪಾವತಿಸಿ.",
  ],
  pa: [
    "ਅੰਤਰਰਾਸ਼ਟਰੀ ਕਾਲ: USA ਤੇ ਵਿਦੇਸ਼",
    "ਵਿਦੇਸ਼ ਤੇ USA 1-800 ਕਾਲ $0.03/ਮਿੰਟ: ਬੈਂਕ, ਲੈਂਡਲਾਈਨ ਤੇ ਲਾਈਵ ਕਾਲ ਅਨੁਵਾਦ।",
    "InternationalCall.co: ਸਸਤੀਆਂ ਅੰਤਰਰਾਸ਼ਟਰੀ ਕਾਲਾਂ। ਵਿਦੇਸ਼ ਤੇ USA (1-800 ਸਮੇਤ) ਲੈਂਡਲਾਈਨ ਅਤੇ ਮੋਬਾਈਲ 'ਤੇ ਲਾਈਵ ਅਨੁਵਾਦ ਨਾਲ ਕਾਲ ਕਰੋ ਅਤੇ ਮਿੰਟ ਦੇ ਹਿਸਾਬ ਨਾਲ ਭੁਗਤਾਨ ਕਰੋ।",
  ],
  "ne-NP": [
    "अन्तर्राष्ट्रिय कल: USA विदेश",
    "विदेश र अमेरिका 1-800 फोन $0.03/मिनेट: बैंक, सरकारी कार्यालय र ल्यान्डलाइन।",
    "InternationalCall.co: सस्तो अन्तर्राष्ट्रिय कल। विदेश र अमेरिका (1-800 सहित) का ल्यान्डलाइन र मोबाइलमा कल गर्नुहोस् र मिनेटअनुसार तिर्नुहोस्।",
  ],
  "si-LK": [
    "ජාත්‍යන්තර ඇමතුම්: USA විදේශ",
    "විදේශ සහ USA 1-800 කෝල් $0.03/මිනිත්තුව: බැංකු, රජයේ කාර්යාල, ලෑන්ඩ්ලයින්.",
    "InternationalCall.co: අඩු මිලට ජාත්‍යන්තර ඇමතුම්. විදේශ සහ USA (1-800 ඇතුළුව) ලෑන්ඩ්ලයින් සහ ජංගම දුරකථනවලට කෝල් කර මිනිත්තුවට ගෙවන්න.",
  ],
  "my-MM": [
    "နိုင်ငံတကာ ဖုန်းခေါ်: USA",
    "ပြည်ပနှင့် USA 1-800 ဖုန်းခေါ် $0.03/မိနစ်: ဘဏ်၊ အစိုးရရုံး၊ အိမ်ဖုန်း။",
    "InternationalCall.co: စျေးသက်သာသော နိုင်ငံတကာ ဖုန်းခေါ်ဆိုမှု။ ပြည်ပနှင့် USA (1-800 အပါအဝင်) ကြိုးဖုန်းနှင့် မိုဘိုင်းဖုန်းများသို့ ခေါ်ဆိုပြီး မိနစ်အလိုက် ပေးချေပါ။",
  ],
  "km-KH": [
    "ហៅអន្តរជាតិ & USA 1-800",
    "ហៅទៅបរទេស និង USA 1-800 ចាប់ពី $0.03/នាទី: ធនាគារ ទូរស័ព្ទលើតុ និងដៃ។",
    "InternationalCall.co: ហៅទូរស័ព្ទអន្តរជាតិតម្លៃថោក។ ហៅទៅលេខលើតុ និងទូរស័ព្ទដៃនៅបរទេស និង USA (1-800) ហើយបង់តាមនាទី។",
  ],
  "lo-LA": [
    "ໂທຕ່າງປະເທດ & USA 1-800",
    "ໂທໄປຕ່າງປະເທດ ແລະ USA 1-800 ເລີ່ມ $0.03/ນາທີ: ທະນາຄານ, ເບີບ້ານ, ມືຖື.",
    "InternationalCall.co: ໂທຕ່າງປະເທດລາຄາຖືກ. ໂທຫາເບີຕັ້ງໂຕະ ແລະ ມືຖືຢູ່ຕ່າງປະເທດ ແລະ USA (1-800) ຈ່າຍຕາມນາທີ.",
  ],
  af: [
    "Internasionale oproepe & VSA",
    "Bel oorsee en VSA 1-800 van $0,03/min: banke, SARS, staatskantore en landlyne.",
    "InternationalCall.co: goedkoop internasionale oproepe. Bel landlyne en selfone oorsee en in die VSA (1-800 ingesluit) en betaal per minuut.",
  ],
  sw: [
    "Simu za kimataifa & USA 1-800",
    "Piga simu nje ya nchi na USA 1-800 kuanzia $0.03/dak: benki, mezani, simu.",
    "InternationalCall.co: simu za kimataifa za bei nafuu. Piga simu nje ya nchi na USA (1-800), simu za mezani na za mkononi, ulipe kwa dakika.",
  ],
  am: [
    "ዓለም አቀፍ ጥሪ: ወደ ውጭ እና USA",
    "ወደ ውጭ አገር እና USA 1-800 ይደውሉ ከ$0.03/ደቂቃ፦ መደበኛ ስልክ፣ ሞባይል እና ባንክ",
    "InternationalCall.co: ርካሽ ዓለም አቀፍ ጥሪ፦ ወደ ውጭ አገር እና አሜሪካ (1-800) መደበኛና ሞባይል ስልኮች ይደውሉ፣ በደቂቃ ይክፈሉ።",
  ],
  zu: [
    "Izingcingo zaphesheya & USA",
    "Shayela phesheya ne-USA 1-800 kusuka ku-$0.03/min: amabhange nezingcingo.",
    "InternationalCall.co: izingcingo zamazwe ngamazwe ezishibhile. Shayela izingcingo zasendlini nomakhalekhukhwini phesheya nase-USA (1-800), ukhokhe ngomzuzu.",
  ],
  "ka-GE": [
    "საერთაშორისო ზარები & აშშ",
    "დარეკეთ საზღვარგარეთ და აშშ-ში 1-800 $0,03/წთ-დან: ბანკები და სახლის ნომერი.",
    "InternationalCall.co: იაფი საერთაშორისო ზარები. დარეკეთ საზღვარგარეთ და აშშ-ში (1-800) სახლის და მობილურ ნომრებზე და გადაიხადეთ წუთებით.",
  ],
  "hy-AM": [
    "Միջազգային զանգեր և ԱՄՆ 1-800",
    "Զանգեք արտասահման և ԱՄՆ 1-800 $0.03/րոպեից՝ բանկեր, քաղաքային և բջջային:",
    "InternationalCall.co: էժան միջազգային զանգեր. զանգեք արտասահմանի և ԱՄՆ-ի (1-800) քաղաքային և բջջային համարներին և վճարեք րոպեով։",
  ],
  "az-AZ": [
    "Beynəlxalq zənglər: Xaricə ABŞ",
    "Xaricə və ABŞ 1-800 zəng $0.03/dəq-dən: banklar, stasionar və mobil nömrələr.",
    "InternationalCall.co: ucuz beynəlxalq zənglər. Xaricdəki və ABŞ-dakı (1-800) stasionar və mobil nömrələrə zəng edin, dəqiqəyə görə ödəyin.",
  ],
  kk: [
    "Халықаралық қоңырау: АҚШ 1-800",
    "Шетелге және АҚШ 1-800 қоңырау $0,03/мин: банктер, қалалық және ұялы нөмірлер.",
    "InternationalCall.co: арзан халықаралық қоңыраулар. Шетелдегі және АҚШ-тағы (1-800) қалалық және ұялы нөмірлерге қоңырау шалып, минутпен төлеңіз.",
  ],
  "ky-KG": [
    "Эл аралык чалуулар: АКШ 1-800",
    "Чет өлкөгө жана АКШ 1-800 чалуу $0,03/мүн: банктар, шаардык жана мобилдик.",
    "InternationalCall.co: арзан эл аралык чалуулар. Чет өлкөдөгү жана АКШдагы (1-800) шаардык жана мобилдик номерлерге чалып, мүнөтүнө төлөңүз.",
  ],
  "mn-MN": [
    "Олон улсын дуудлага: АНУ 1-800",
    "Гадаад болон АНУ 1-800 руу $0.03/мин-аас: банк, суурин утас, гар утас.",
    "InternationalCall.co: хямд олон улсын дуудлага. Гадаад болон АНУ-ын (1-800) суурин болон гар утас руу залгаж, минутаар төлнө.",
  ],
};

// Mapping from Play locale -> App Store locale in ios/store/search_words.py for the live call translation paragraph.
const TOLD_APP = {
  "en-IN": "en-GB",
  "en-SG": "en-GB",
  "es-419": "es-MX",
  "es-US": "es-MX",
  "es-ES": "es-ES",
  "pt-BR": "pt-BR",
  "pt-PT": "pt-PT",
  "fr-FR": "fr-FR",
  "fr-CA": "fr-CA",
  "de-DE": "de-DE",
  "it-IT": "it",
  "nl-NL": "nl-NL",
  "pl-PL": "pl",
  "ru-RU": "ru",
  id: "id",
  "tr-TR": "tr",
  ar: "ar-SA",
  uk: "uk",
  ro: "ro",
  "el-GR": "el",
  "hu-HU": "hu",
  "cs-CZ": "cs",
  sk: "sk",
  hr: "hr",
  sl: "sl-SI",
  "fi-FI": "fi",
  "sv-SE": "sv",
  "no-NO": "no",
  "da-DK": "da",
  ca: "ca",
  ms: "ms",
  "ms-MY": "ms",
  "zh-CN": "zh-Hans",
  "zh-TW": "zh-Hant",
  "zh-HK": "zh-Hant",
  th: "th",
  "ja-JP": "ja",
  "ko-KR": "ko",
  vi: "vi",
  "iw-IL": "he",
  "hi-IN": "hi",
  ur: "ur-PK",
  "ta-IN": "ta-IN",
  "te-IN": "te-IN",
  "ml-IN": "ml-IN",
  "mr-IN": "mr-IN",
  gu: "gu-IN",
  "kn-IN": "kn-IN",
  pa: "pa-IN",
};
const FIL_TOLD =
  "Tumawag sa taong hindi marunong ng wika mo: i-on ang pagsasalin ng tawag at maririnig ng bawat isa ang kausap sa sarili niyang wika, live. Sinasabihan muna ang sumasagot, at walang nire-record.";

// 26 Dec 2026: tested domestic freephone/national short numbers (apps/app/src/lib/calling/domestic-tests.data.ts)
// and verified official overseas bank/government numbers (home-lines/*), preserved across all 36 languages.
const DOMESTIC = {
  "de-DE":
    "Deutsche 0800-Nummern aus dem Ausland: In unseren Testanrufen am 26. Dezember 2026 nahmen Telekom, Vodafone, Techniker Krankenkasse, Arbeitsagentur und ERGO Direkt ab. Sie zahlen nur, wenn jemand abnimmt.",
  "es-ES":
    "Números 900 de España desde el extranjero: en nuestras llamadas de prueba del 26 de diciembre de 2026 contestaron CaixaBank, BBVA, ING e Iberdrola. Solo pagas si responden.",
  "es-419":
    "Números 800 y 0800 desde el extranjero: en nuestras llamadas de prueba del 26 de diciembre de 2026 contestaron BBVA e IMSS en México (800), BBVA Argentina y Banco Supervielle (0800), y AFP Capital, Cuprum y PlanVital en Chile (600 y 800). Solo pagas si responden.",
  "es-US":
    "Llamadas desde fuera de EE. UU. a números 1-800 de EE. UU. (USCIS, IRS, bancos) y números 800 de México (BBVA e IMSS contestaron nuestras pruebas del 26 de diciembre de 2026). No se puede llamar desde dentro de Estados Unidos.",
  "fr-FR":
    "Appeler le 3646, le 3939, le 3960 ou une banque depuis l'étranger : les numéros courts français ne passent pas depuis l'étranger, mais l'application réunit les numéros officiels en +33 d'Ameli (+33 1 84 90 36 46), Allô Service Public (+33 1 73 60 39 39), Assurance retraite, France Travail, Urssaf et vos banques.",
  "fr-CA":
    "Appeler les numéros 1-800 du Canada (ARC, Service Canada, banques canadiennes) ou les numéros en +33 de France depuis l'étranger sur Wi-Fi ou eSIM, sans abonnement. Tarif affiché avant l'appel.",
  "it-IT":
    "Numeri verdi 800 e 803 dall'estero: i numeri verdi italiani non sono raggiungibili dall'estero, ma nell'app trovi i numeri ufficiali +39 per l'estero di INPS, Agenzia delle Entrate, Poste Italiane, Intesa Sanpaolo e UniCredit, pronti da chiamare con tastiera DTMF.",
  "ja-JP":
    "海外から0120・0570にかけるときの代替番号：日本のフリーダイヤル・ナビダイヤルは海外から繋がりませんが、アプリ内にねんきんダイヤル（+81-3-6700-1165）、三菱UFJ銀行、三井住友カード、JALなどの海外向け+81公式番号を掲載しています。",
  "ko-KR":
    "해외에서 1588·1599·1577 대표번호 전화하기: 2026년 12월 26일 시험 통화에서 KB국민·신한·우리·하나·NH농협·IBK기업은행, 롯데·삼성·현대카드, 국민건강보험공단 11곳이 모두 응답했습니다. 상대방이 받을 때만 요금이 부과됩니다.",
  "tr-TR":
    "Yurt dışından 444 ve 0850'li numaraları arama: 26 Aralık 2026 tarihindeki deneme aramalarımızda Garanti BBVA, VakıfBank, Ziraat Bankası, DenizBank, Türk Hava Yolları ve Türk Telekom aramamızı açtı. Yalnızca karşı taraf açarsa ücret alınır.",
  "pl-PL":
    "Infolinie 800 i 801 z zagranicy: w naszych połączeniach testowych 26 grudnia 2026 odebrały PKO Bank Polski, Inteligo, Bank Millennium, mBank oraz Krajowa Informacja Skarbowa (KIS). Płacisz tylko wtedy, gdy ktoś odbierze.",
  "pt-BR":
    "Ligar para 0800 do Brasil estando no exterior: em nossos testes de 26 de dezembro de 2026, Banco do Brasil (0800 729 0722) e Azul (0800 887 1118) atenderam pelo aplicativo. Você só paga se alguém atender.",
  "pt-PT":
    "Ligar do estrangeiro para Portugal: números oficiais +351 das Finanças (+351 217 206 707), Emergência Consular (+351 21 792 97 14), AIMA, Millennium bcp, CGD, Santander e BPI, prontos para marcar com teclado DTMF.",
  "nl-NL":
    "Bellen vanuit het buitenland naar Nederland en België: officiële +31 nummers van Belastingdienst (+31 555 385 385), DUO, IND, DigiD, Nederland Wereldwijd en banken. Belgische 0800-nummers (Proximus, Beobank) namen onze testgesprekken op 26 december 2026 op.",
  ar: "الاتصال بأرقام 9200 و800 السعودية من خارج المملكة: في مكالماتنا التجريبية بتاريخ 26 ديسمبر 2026 ردّ بنك الرياض ومصرف الإنماء والبنك العربي الوطني وبنك البلاد. كما تتوفر أرقام البنوك والسفارات الرسمية لمصر والسعودية والإمارات والأردن ولبنان وقطر.",
  "hu-HU":
    "Magyar 06 80-as számok hívása külföldről: 2026. december 26-i teszthívásainkat a Raiffeisen Bank (06 80 488 588) és a Konzuli Szolgálat (06 80 368 036) is fogadta. Csak akkor fizetsz, ha felveszik.",
  "sv-SE":
    "Svenska 020-nummer och myndigheter från utlandet: i våra testsamtal den 26 december 2026 svarade Telenor (020-22 22 22), och i appen finns officiella +46-nummer till Skatteverket, Försäkringskassan och svenska banker.",
  "no-NO":
    "Norske 800-nummer fra utlandet: i vår testoppringning 26. desember 2026 svarte Skatteetaten (800 80 000). Du ser prisen før det ringer og betaler bare hvis noen svarer.",
  bg: "Номера 0700 от чужбина: при тестовите ни обаждания на 26 декември 2026 г. отговориха НОИ (0700 14 802) и ОББ (0700 11 717). Плащате само ако някой вдигне.",
  vi: "Gọi số 1800 Việt Nam từ nước ngoài: trong cuộc gọi thử nghiệm ngày 26/12/2026, cả Techcombank (1800 588 822) và Sacombank (1800 585 888) đều bắt máy. Chỉ tính phí khi có người nghe.",
  af: "Bel Suid-Afrikaanse 0860-nommers uit die buiteland: in ons toetsoproepe op 26 Desember 2026 het Standard Bank (0860 123 000) en Discovery Health (0860 999 911) geantwoord. Jy betaal net as iemand antwoord.",
  fil: "Para sa mga OFW sa abroad: opisyal na +63 2 landline ng SSS OFW, Pag-IBIG, PhilHealth, BPI, Metrobank, Landbank, RCBC at NBI Clearance, at diretsong tawag sa US 1-800 numbers. Prepaid mula $5, walang subscription.",
  "da-DK":
    "Ring hjem til Danmark fra udlandet: officielle +45-numre til banker, Skattestyrelsen, Udenrigsministeriet og flyselskaber, plus amerikanske 1-800-numre. Prisen vises før opkaldet.",
  "fi-FI":
    "Soita Suomeen ulkomailta: pankit, Kela, Verohallinto, konsulaatit (+358) sekä Yhdysvaltain 1-800-numerot suoraan sovelluksesta ilman kuukausimaksua.",
  ro: "Sună în România din străinătate: numere oficiale +40 pentru bănci, consulate și instituții publice, plus numere 1-800 din SUA, fără abonament.",
  uk: "Дзвінки в Україну з-за кордону: офіційні номери банків, консульств та держустанов (+380), а також американські номери 1-800, без підписки.",
  "ru-RU":
    "Звонки в банки, консульства, авиакомпании, на стационарные и мобильные номера в 200+ стран и американские 1-800 по Wi-Fi или eSIM без подписки.",
  "zh-CN":
    "身在海外拨打银行、使领馆、航空公司、固定电话及美国 1-800 免费电话，支持按键分机（DTMF）与按分钟预付费，无月租费。",
  "zh-TW":
    "身在海外致電台灣銀行、政府機關、航空公司、市話與美國 1-800 免付費電話，支援語音選單按鍵（DTMF），預付制免月租。",
  "zh-HK":
    "身在海外致電香港銀行、政府部門、航空公司、固網電話及美加 1-800 免費電話，支援語音系統按鍵（DTMF），按分鐘預付無月費。",
  id: "Hubungi bank Indonesia, kedutaan, maskapai, telepon rumah, dan nomor 1-800 AS dari luar negeri lewat Wi-Fi atau eSIM dengan keypad DTMF, prabayar tanpa langganan.",
  ms: "Hubungi bank Malaysia, pejabat kerajaan, syarikat penerbangan, talian tetap dan nombor 1-800 AS dari luar negara melalui Wi-Fi atau eSIM tanpa langganan.",
  "ms-MY":
    "Hubungi bank Malaysia, pejabat kerajaan, syarikat penerbangan, talian tetap dan nombor 1-800 AS dari luar negara melalui Wi-Fi atau eSIM tanpa langganan.",
  th: "โทรหาธนาคารไทย สถานทูต สายการบิน เบอร์บ้าน และเบอร์ 1-800 ของสหรัฐฯ จากต่างประเทศผ่าน Wi-Fi หรือ eSIM พร้อมปุ่มกด DTMF ไม่มีรายเดือน",
  "iw-IL":
    "התקשרו לבנקים בישראל, משרדי ממשלה, חברות תעופה ומספרי 1-800 בארה\"ב מחו\"ל דרך Wi-Fi או eSIM עם מקלדת DTMF, תשלום מראש ללא מנוי.",
  "hi-IN":
    "विदेश से भारतीय बैंकों, दूतावासों, एयरलाइंस, लैंडलाइन और अमेरिका के 1-800 नंबरों पर Wi-Fi या eSIM से कॉल करें। DTMF कीपैड और बिना मासिक शुल्क प्रीपेड क्रेडिट।",
};

const APP = JSON.parse(execFileSync("python3", [new URL("../../ios/store/search_words.py", import.meta.url).pathname, "--json"], { encoding: "utf8" }));

const edit = await call(`${API}/edits`, "POST", {});
const listings = (await call(`${API}/edits/${edit.id}/listings`)).listings;
const wrong = [];
const next = [];

for (const l of listings) {
  const w = W[l.language];
  if (!w) {
    wrong.push(`${l.language}: no words for it here`);
    continue;
  }
  const [title, short, lead] = w;
  const told = TOLD_APP[l.language] ? APP[TOLD_APP[l.language]].translates : l.language === "fil" ? FIL_TOLD : null;
  let full;
  if (typeof lead === "function") {
    full = lead(APP["en-US"].translates);
  } else {
    // Replace only the first paragraph (the old lead sentence) if we already had a lead, preserving the body.
    const parts = l.fullDescription.split("\n\n");
    const rest = parts.length > 1 ? parts.slice(1).join("\n\n") : "";
    full = l.fullDescription.startsWith(lead) ? l.fullDescription : rest ? `${lead}\n\n${rest}` : lead;
    if (told && !full.includes(told)) {
      const idx = full.indexOf("\n\n");
      full = idx < 0 ? `${full}\n\n${told}` : `${full.slice(0, idx)}\n\n${told}${full.slice(idx)}`;
    }
    const dom = DOMESTIC[l.language];
    if (dom && !full.includes(dom)) {
      const anchor = told && full.includes(told) ? full.indexOf(told) + told.length : lead.length;
      full = `${full.slice(0, anchor)}\n\n${dom}${full.slice(anchor)}`;
    }
  }
  const n = { language: l.language, title, shortDescription: short, fullDescription: full };
  for (const [k, max] of [
    ["title", 30],
    ["shortDescription", 80],
    ["fullDescription", 4000],
  ]) {
    if (n[k].length > max || n[k].includes("\u2014")) {
      wrong.push(`${l.language} ${k} ${n[k].length}/${max}: ${n[k].slice(0, 90)}`);
    }
  }
  next.push(n);
}
for (const code of Object.keys(W)) {
  if (!listings.some((l) => l.language === code)) wrong.push(`${code}: not a listing language of ours`);
}
console.log(next.length, "languages checked;", wrong.length ? wrong.join("\n") : "all within Google's limits");
const changed = next.filter((n) => {
  const b = listings.find((x) => x.language === n.language);
  return b.title !== n.title || b.shortDescription !== n.shortDescription || b.fullDescription !== n.fullDescription;
});
console.log("to change:", changed.length, "languages");
if (wrong.length || !process.argv.includes("--commit")) {
  await call(`${API}/edits/${edit.id}`, "DELETE");
  process.exit(wrong.length ? 1 : 0);
}

try {
  writeFileSync(
    new URL(`../../.attachments/android/listings-before-search-first-${new Date().toISOString().slice(0, 10)}.json`, import.meta.url),
    JSON.stringify(listings, null, 1),
    { flag: "wx" },
  );
} catch (e) {
  if (e.code !== "EEXIST") throw e;
}

const queue = [...changed];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let n; (n = queue.shift()); ) {
      await call(`${API}/edits/${edit.id}/listings/${n.language}`, "PATCH", n);
    }
  }),
);
const back = (await call(`${API}/edits/${edit.id}/listings`)).listings;
const off = next.filter((n) => {
  const b = back.find((x) => x.language === n.language);
  return !b || b.title !== n.title || b.shortDescription !== n.shortDescription || b.fullDescription !== n.fullDescription;
});
if (off.length) throw new Error(`not stored as written: ${off.map((x) => x.language)}`);
const committed = await call(`${API}/edits/${edit.id}:commit${OVER}`, "POST");
console.log("committed edit", committed.id, next.length, "languages at", new Date().toISOString());
