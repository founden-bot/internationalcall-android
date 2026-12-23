// node play-words.mjs [--commit]: the words Google Play finds InternationalCall by, in every listing language.
//
// Play searches the title, then the short description, then the full one, by whole words. "InternationalCall" is one
// word, so on 22 Dec 2026 the app was in no result page for "international calls" (US, GB, CA, AU, IN, KE, ZA), nor for
// its own name typed as one word (Play reads it as two), and it was absent in most languages whose texts never used the
// phrase people type. It stood 3rd in Hindi, 5th in Bengali, 5th in Brazil and 7th in Tagalog, where they did. So:
// "Call family abroad" in the US short description took that search from absent (15 Dec) to 3rd (22 Dec): keep "family".
//   title  "International Call: <the word for calls>"   short  opens on the typed phrase   full  opens on one sentence with it
// Without --commit it only checks and prints; with it, it saves the texts it replaces beside this file and commits one edit.
import { readFileSync, writeFileSync } from "node:fs";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
const env = Object.fromEntries(readFileSync(new URL("../../apps/app/.env", import.meta.url), "utf8").split("\n").filter((l) => /^[A-Z_0-9]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const sa = JSON.parse(Buffer.from(env.PLAY_SERVICE_ACCOUNT_B64, "base64").toString());
const now = Math.floor(Date.now() / 1000);
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
const unsigned = b64({ alg: "RS256", typ: "JWT" }) + "." + b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 });
const sig = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
const tok = (await (await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${unsigned}.${sig}` })).json()).access_token;
const API = "https://androidpublisher.googleapis.com/androidpublisher/v3/applications/co.internationalcall.app";
const once = async (url, method, body) => {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${tok}`, "Content-Type": "application/json" }, body: body && JSON.stringify(body) });
  const t = await r.text();
  if (!r.ok) throw Object.assign(new Error(`${method} ${url.replace(API, "")} -> ${r.status} ${t.slice(0, 600)}`), { status: r.status });
  return t ? JSON.parse(t) : {};
};
// Google's own hiccups (a 503 on one of 83 languages, 23 Dec 2026) are tried again: writing one text twice changes nothing.
const call = async (url, method = "GET", body) => {
  for (let i = 0; ; i++) {
    try { return await once(url, method, body); } catch (e) {
      if (i === 4 || url.endsWith(":commit") || !(e.status >= 500 || e.status === 429)) throw e;
      await new Promise((r) => setTimeout(r, 1000 * 2 ** i));
    }
  }
};

const EN_LEAD = "Cheap international calls from your phone: call abroad to landlines and mobiles, and pay by the minute.";
// language: [title's tail (null keeps today's), short description (null keeps today's), the opening sentence]
const W = {
  "en-US": ["Call Abroad", "International calls to family, landlines, banks & 1-800 lines from $0.03/min.", EN_LEAD],
  "en-GB": ["Call Abroad", "International calls home: family landlines, banks & HMRC from $0.03/min.", EN_LEAD],
  "en-AU": ["Call Abroad", "International calls home: family landlines, banks & 1-800 from $0.03/min.", EN_LEAD],
  "en-CA": ["Call Abroad", "International calls home: family landlines, banks & 1-800 from $0.03/min.", EN_LEAD],
  "en-IN": ["ISD Calls", "Cheap international calls over Wi-Fi or travel eSIM: landlines, banks & 1-800.", "Cheap international calls and ISD calls from your phone: call abroad to landlines and mobiles, and pay by the minute."],
  "en-SG": ["IDD Calls", "Cheap international calls over Wi-Fi or travel eSIM: landlines, banks & 1-800.", "Cheap international calls and IDD calls from your phone: call overseas to landlines and mobiles, and pay by the minute."],
  "en-ZA": ["Call Abroad", "Cheap international calls over Wi-Fi or travel eSIM: landlines, banks & 1-800.", EN_LEAD],
  "es-419": ["Llamadas", "Llamadas internacionales a fijos, celulares y bancos desde $0.03/min. Prepago.", "Llamadas internacionales baratas: haz una llamada internacional a fijos y celulares del extranjero y paga por minuto."],
  "es-US": ["Llamadas", "Llamadas internacionales a México, familia, bancos y 1-800 desde $0.03/min.", "Llamadas internacionales baratas: haz una llamada internacional a fijos y celulares del extranjero y paga por minuto."],
  "es-ES": ["Llamadas", "Llamadas internacionales a fijos, móviles y bancos desde 0,03 $/min. Prepago.", "Llamadas internacionales baratas: haz una llamada internacional a fijos y móviles del extranjero y paga por minuto."],
  "pt-BR": ["Ligações", "Ligações internacionais para fixos, celulares e bancos desde US$ 0,03/min.", "Ligação internacional barata: faça chamadas internacionais para fixos e celulares no exterior e pague por minuto."],
  "pt-PT": ["Chamadas", "Chamadas internacionais para fixos, telemóveis e bancos desde 0,03 $/min.", "Chamadas internacionais baratas: ligue para fixos e telemóveis no estrangeiro e pague ao minuto."],
  "fr-FR": ["Appels", null, "Appels internationaux pas chers : passez un appel international vers un fixe ou un mobile à l'étranger et payez à la minute."],
  "fr-CA": ["Appels", "Appels internationaux vers banques, lignes fixes et numéros sans frais.", "Appels internationaux et interurbains pas chers : appelez à l'étranger, sur un fixe ou un cellulaire, et payez à la minute."],
  "de-DE": ["Anrufe", "Auslandsgespräche ins Festnetz & Mobilnetz ab $0,03/Min. Prepaid, kein Abo.", "Günstige Auslandsgespräche und internationale Anrufe: Telefonieren Sie ins Ausland, ins Festnetz oder Mobilnetz, bezahlt pro Minute."],
  "it-IT": ["Chiamate", "Chiamate internazionali a fissi, cellulari e banche da 0,03 $/min. Prepagato.", "Chiamate internazionali economiche: fai una chiamata internazionale a fissi e cellulari all'estero e paghi al minuto."],
  "nl-NL": ["Bellen", "Internationaal bellen naar vast, mobiel en banken vanaf $0,03/min. Prepaid.", "Goedkoop internationaal bellen: bel naar het buitenland, naar vast en mobiel, en betaal per minuut."],
  "pl-PL": ["Połączenia", "Połączenia międzynarodowe na stacjonarne i komórki od 0,03 $/min. Na kartę.", "Tanie połączenia międzynarodowe i rozmowy za granicę: dzwoń na telefony stacjonarne i komórkowe i płać za minuty."],
  "ru-RU": ["Звонки", "Международные звонки: банки, госучреждения, стационарные и мобильные номера.", "Дешёвые международные звонки: звоните за границу на стационарные и мобильные номера и платите за минуты."],
  id: ["Telepon", "Panggilan internasional ke telepon rumah, HP, bank, dan kantor pemerintah.", "Panggilan internasional murah: telepon ke luar negeri, ke telepon rumah atau HP, dan bayar per menit."],
  vi: ["Gọi quốc tế", "Gọi quốc tế giá rẻ về nhà: ngân hàng, cơ quan nhà nước và số cố định.", "Gọi quốc tế giá rẻ: thực hiện cuộc gọi quốc tế tới số cố định và di động ở nước ngoài, trả tiền theo phút."],
  "tr-TR": ["Yurtdışı", "Yurtdışı arama: bankalar, resmi kurumlar, sabit hatlar ve cep telefonları.", "Ucuz yurtdışı arama: uluslararası aramalarla yurt dışındaki sabit ve cep telefonlarını arayın, dakika başına ödeyin."],
  ar: ["اتصال دولي", "مكالمات دولية إلى الأهل والبنوك والجهات الحكومية والهواتف الأرضية.", "مكالمات دولية رخيصة: أجرِ اتصال دولي بالهواتف الأرضية والجوالة في الخارج وادفع بالدقيقة."],
  "iw-IL": ["שיחות לחו\"ל", null, "שיחות לחו\"ל ושיחות בינלאומיות בזול: התקשרו לקווי ולנייד בחו\"ל ושלמו לפי דקה."],
  fa: ["تماس خارجی", null, "تماس بین‌المللی ارزان: با تلفن ثابت و همراه در خارج از کشور تماس بگیرید و دقیقه‌ای بپردازید."],
  sw: ["Piga Simu", "Simu za kimataifa za bei nafuu: benki, ofisi za serikali, simu za mezani.", "Simu za kimataifa za bei nafuu: piga simu za mezani na za mkononi nje ya nchi na ulipe kwa dakika."],
  am: ["ዓለም አቀፍ ጥሪ", null, "ርካሽ ዓለም አቀፍ ጥሪ፦ ወደ ውጭ አገር መደበኛና ሞባይል ስልኮች ይደውሉ፣ በደቂቃ ይክፈሉ።"],
  af: ["Bel oorsee", "Internasionale oproepe huis toe: banke, SARS, staatskantore en die landlyn.", "Goedkoop internasionale oproepe: bel landlyne en selfone oorsee en betaal per minuut."],
  zu: ["Ucingo", null, "Izingcingo zamazwe ngamazwe ezishibhile: shayela izingcingo zasendlini nomakhalekhukhwini phesheya, ukhokhe ngomzuzu."],
  "ka-GE": ["ზარები", "საერთაშორისო ზარები სახლში: ბანკები, უწყებები, სახლის ტელეფონი.", "იაფი საერთაშორისო ზარები: დარეკეთ საზღვარგარეთ სახლის და მობილურ ნომრებზე და გადაიხადეთ წუთების მიხედვით."],
  "hy-AM": ["Զանգեր", "Միջազգային զանգեր տուն՝ բանկեր, պետական հաստատություններ, քաղաքային համարներ", "Էժան միջազգային զանգեր. զանգեք արտասահմանի քաղաքային և բջջային համարներին և վճարեք րոպեով։"],
  "az-AZ": ["Xaricə zəng", "Beynəlxalq zənglər: stasionar və mobil nömrələr, ABŞ və Kanadanın 1-800-ləri", "Ucuz beynəlxalq zənglər: xaricdəki stasionar və mobil nömrələrə zəng edin, dəqiqəyə görə ödəyin."],
  kk: ["Қоңырау", "Халықаралық қоңырау: банктер, мемлекеттік мекемелер, қалалық телефондар", "Арзан халықаралық қоңыраулар: шетелдегі қалалық және ұялы нөмірлерге қоңырау шалып, минутпен төлеңіз."],
  "ky-KG": ["Чалуу", "Эл аралык чалуулар: банктар, мамлекеттик мекемелер, шаардык телефондор", "Арзан эл аралык чалуулар: чет өлкөдөгү шаардык жана мобилдик номерлерге чалып, мүнөтүнө төлөңүз."],
  uk: ["Дзвінки", "Міжнародні дзвінки в Україну: банки, держустанови та стаціонарні номери.", "Дешеві міжнародні дзвінки: телефонуйте за кордон на стаціонарні та мобільні номери й платіть за хвилини."],
  ro: ["Apeluri", "Apeluri internaționale: bănci, instituții publice și telefoane fixe.", "Apeluri internaționale ieftine: suni în străinătate pe telefoane fixe și mobile și plătești la minut."],
  "el-GR": ["Κλήσεις", "Διεθνείς κλήσεις στην Ελλάδα: τράπεζες, δημόσιες υπηρεσίες, σταθερά.", "Φθηνές διεθνείς κλήσεις: καλέστε σταθερά και κινητά στο εξωτερικό και πληρώστε με το λεπτό."],
  "hu-HU": ["Hívások", "Nemzetközi hívások haza: bankok, hivatalok és vezetékes számok.", "Olcsó nemzetközi hívás: hívjon külföldi vezetékes és mobilszámokat, és fizessen percenként."],
  "cs-CZ": ["Volání", "Mezinárodní hovory domů: banky, úřady, pevné linky a čísla 1-800.", "Levné mezinárodní hovory a volání do zahraničí: volejte na pevné linky i mobily a plaťte po minutách."],
  sk: ["Volania", "Medzinárodné hovory domov: banky, úrady, pevné linky a čísla 1-800.", "Lacné medzinárodné hovory a volania do zahraničia: volajte na pevné linky aj mobily a plaťte po minútach."],
  bg: ["Обаждания", "Международни обаждания до България: банки, институции, стационарни номера.", "Евтини международни обаждания: обаждайте се в чужбина на стационарни и мобилни номера и плащайте на минута."],
  hr: ["Pozivi", "Međunarodni pozivi u Hrvatsku: banke, institucije i fiksni brojevi.", "Jeftini međunarodni pozivi: zovite fiksne i mobilne brojeve u inozemstvu i platite po minuti."],
  sr: ["Позиви", "Међународни позиви у Србију: банке, институције и фиксни бројеви.", "Јефтини међународни позиви: зовите фиксне и мобилне бројеве у иностранству и платите по минуту."],
  sl: ["Klici", "Mednarodni klici domov: banke, javne ustanove in stacionarne številke.", "Poceni mednarodni klici: kličite stacionarne in mobilne številke v tujini in plačajte na minuto."],
  lt: ["Skambučiai", "Tarptautiniai skambučiai į laidinius ir mobiliuosius, be prenumeratos.", "Pigūs tarptautiniai skambučiai: skambinkite į užsienio laidinius ir mobiliuosius numerius ir mokėkite už minutes."],
  lv: ["Zvani", "Starptautiskie zvani uz fiksētajiem un mobilajiem tālruņiem, bez abonementa.", "Lēti starptautiskie zvani: zvaniet uz fiksētajiem un mobilajiem numuriem ārzemēs un maksājiet par minūtēm."],
  et: ["Kõned", "Rahvusvahelised kõned lauatelefonidele ja mobiilidele, ilma kuutasuta.", "Odavad rahvusvahelised kõned: helista välismaa laua- ja mobiiltelefonidele ning maksa minuti kaupa."],
  "fi-FI": ["Puhelut", "Ulkomaanpuhelut kotiin: pankit, virastot, lankapuhelimet ja 1-800-numerot.", "Halvat ulkomaanpuhelut: soita ulkomaille lanka- ja matkapuhelimiin ja maksa minuuttien mukaan."],
  "sv-SE": ["Samtal", "Utlandssamtal hem: banker, myndigheter, fasta nummer och 1-800-nummer.", "Billiga utlandssamtal och internationella samtal: ring fasta nummer och mobiler utomlands och betala per minut."],
  "no-NO": ["Samtaler", "Utenlandssamtaler hjem: banker, offentlige etater, fasttelefon og 1-800.", "Billige utenlandssamtaler og internasjonale samtaler: ring fasttelefoner og mobiler i utlandet og betal per minutt."],
  "da-DK": ["Opkald", "Udlandsopkald hjem: banker, myndigheder, fastnet og 1-800-numre.", "Billige udlandsopkald og internationale opkald: ring til fastnet og mobil i udlandet og betal pr. minut."],
  sq: ["Thirrje", "Thirrje ndërkombëtare në Shqipëri: banka, zyra shtetërore dhe numra fiks.", "Thirrje ndërkombëtare të lira: telefononi numra fiks dhe celularë jashtë vendit dhe paguani me minutë."],
  "mk-MK": ["Повици", "Меѓународни повици дома: банки, институции и фиксни телефони.", "Евтини меѓународни повици: јавете се на фиксни и мобилни броеви во странство и платете по минута."],
  "is-IS": ["Símtöl", "Millilandasímtöl heim: bankar, stofnanir, heimasímar og 1-800 númer.", "Ódýr millilandasímtöl: hringdu í heimasíma og farsíma í útlöndum og borgaðu fyrir mínútuna."],
  ca: ["Trucades", "Trucades internacionals a casa: bancs, administració i telèfons fixos.", "Trucades internacionals barates: truca a l'estranger, a fixos i mòbils, i paga per minut."],
  "eu-ES": ["Deiak", "Nazioarteko deiak etxera: bankuak, administrazioa eta telefono finkoak.", "Nazioarteko dei merkeak: deitu atzerriko telefono finko eta mugikorretara eta ordaindu minutuko."],
  "gl-ES": ["Chamadas", "Chamadas internacionais a casa: bancos, administración e teléfonos fixos.", "Chamadas internacionais baratas: chama ao estranxeiro, a fixos e móbiles, e paga por minuto."],
  be: ["Званкі", "Міжнародныя званкі на стацыянарныя і мабільныя нумары, без падпіскі.", "Танныя міжнародныя званкі: тэлефануйце за мяжу на стацыянарныя і мабільныя нумары і плаціце за хвіліны."],
  "hi-IN": ["विदेश कॉल", null, "सस्ती इंटरनेशनल कॉल (अंतरराष्ट्रीय कॉल): विदेश में लैंडलाइन और मोबाइल पर कॉल करें और मिनट के हिसाब से भुगतान करें।"],
  "bn-BD": ["দেশে কল", null, "সস্তায় আন্তর্জাতিক কল: বিদেশের ল্যান্ডফোন ও মোবাইলে কল করুন, মিনিট হিসেবে খরচ দিন।"],
  ur: ["پاکستان کال", null, "سستی انٹرنیشنل کال: بیرون ملک لینڈ لائن اور موبائل پر کال کریں اور منٹ کے حساب سے ادائیگی کریں۔"],
  "ta-IN": ["ஊருக்கு அழை", null, "மலிவான சர்வதேச அழைப்புகள் (இன்டர்நேஷனல் கால்): வெளிநாட்டு லேண்ட்லைன், மொபைல் எண்களை அழைத்து நிமிடத்திற்குச் செலுத்துங்கள்."],
  "te-IN": ["ఇంటికి కాల్", null, "చౌక అంతర్జాతీయ కాల్స్: విదేశాల్లోని ల్యాండ్‌లైన్, మొబైల్ నంబర్లకు కాల్ చేసి నిమిషానికి చెల్లించండి."],
  "ml-IN": ["വിദേശ കോൾ", null, "കുറഞ്ഞ നിരക്കിൽ അന്താരാഷ്ട്ര കോളുകൾ: വിദേശത്തെ ലാൻഡ്‌ലൈനിലേക്കും മൊബൈലിലേക്കും വിളിച്ച് മിനിറ്റിന് പണം നൽകുക."],
  "mr-IN": ["परदेशी कॉल", null, "स्वस्त आंतरराष्ट्रीय कॉल: परदेशातील लँडलाइन आणि मोबाइलवर कॉल करा आणि मिनिटानुसार पैसे द्या."],
  gu: ["વિદેશ કૉલ", null, "સસ્તા આંતરરાષ્ટ્રીય કૉલ: વિદેશના લેન્ડલાઇન અને મોબાઇલ પર કૉલ કરો અને મિનિટ પ્રમાણે ચૂકવો."],
  "kn-IN": ["ವಿದೇಶಿ ಕರೆ", null, "ಅಗ್ಗದ ಅಂತರರಾಷ್ಟ್ರೀಯ ಕರೆಗಳು: ವಿದೇಶದ ಲ್ಯಾಂಡ್‌ಲೈನ್ ಮತ್ತು ಮೊಬೈಲ್‌ಗೆ ಕರೆ ಮಾಡಿ, ನಿಮಿಷಕ್ಕೆ ತಕ್ಕಂತೆ ಪಾವತಿಸಿ."],
  pa: ["ਵਿਦੇਸ਼ ਕਾਲ", null, "ਸਸਤੀਆਂ ਅੰਤਰਰਾਸ਼ਟਰੀ ਕਾਲਾਂ: ਵਿਦੇਸ਼ ਵਿੱਚ ਲੈਂਡਲਾਈਨ ਅਤੇ ਮੋਬਾਈਲ 'ਤੇ ਕਾਲ ਕਰੋ ਅਤੇ ਮਿੰਟ ਦੇ ਹਿਸਾਬ ਨਾਲ ਭੁਗਤਾਨ ਕਰੋ।"],
  "ne-NP": ["विदेशबाट कल", null, "सस्तो अन्तर्राष्ट्रिय कल: विदेशका ल्यान्डलाइन र मोबाइलमा कल गर्नुहोस् र मिनेटअनुसार तिर्नुहोस्।"],
  "si-LK": ["ලංකාවට කෝල්", null, "අඩු මිලට ජාත්‍යන්තර ඇමතුම්: විදේශ ලෑන්ඩ්ලයින් සහ ජංගම දුරකථනවලට කෝල් කර මිනිත්තුවට ගෙවන්න."],
  th: ["โทรกลับไทย", null, "โทรต่างประเทศราคาถูก: โทรหาเบอร์บ้านและมือถือในต่างประเทศ จ่ายเป็นนาที"],
  ms: ["Panggilan", "Panggilan antarabangsa ke Malaysia: bank, pejabat kerajaan, talian tetap.", "Panggilan antarabangsa murah: telefon talian tetap dan telefon bimbit di luar negara dan bayar mengikut minit."],
  "ms-MY": ["Panggilan", "Panggilan antarabangsa ke Malaysia: bank, pejabat kerajaan, talian tetap.", "Panggilan antarabangsa murah: telefon talian tetap dan telefon bimbit di luar negara dan bayar mengikut minit."],
  "my-MM": ["ပြည်ပဖုန်း", null, "စျေးသက်သာသော နိုင်ငံတကာ ဖုန်းခေါ်ဆိုမှု။ ပြည်ပရှိ ကြိုးဖုန်းနှင့် မိုဘိုင်းဖုန်းများသို့ ခေါ်ဆိုပြီး မိနစ်အလိုက် ပေးချေပါ။"],
  "km-KH": ["ហៅអន្តរជាតិ", null, "ហៅទូរស័ព្ទអន្តរជាតិតម្លៃថោក៖ ហៅទៅលេខលើតុ និងទូរស័ព្ទដៃនៅបរទេស ហើយបង់តាមនាទី។"],
  "lo-LA": ["ໂທຕ່າງປະເທດ", null, "ໂທຕ່າງປະເທດລາຄາຖືກ: ໂທຫາເບີຕັ້ງໂຕະ ແລະ ມືຖືຢູ່ຕ່າງປະເທດ ຈ່າຍຕາມນາທີ."],
  "zh-CN": ["国际电话", null, "便宜的国际长途电话：拨打国外的座机和手机，按分钟计费。"],
  "zh-TW": ["國際電話", "國際電話：在國外打電話回台灣的銀行、政府機關與市話，還有美國與加拿大免付費電話", "便宜的國際電話：撥打國外的市話和手機，按分鐘計費。"],
  "zh-HK": ["國際長途電話", "國際長途電話：身在海外致電香港的銀行、政府部門、固網電話，以及美加免費電話", "平價國際長途電話：致電海外固網及手機，按分鐘收費。"],
  "ja-JP": ["国際電話・海外通話", null, "格安の国際電話アプリ。海外の固定電話や携帯電話に国際通話ができ、料金は1分単位です。"],
  "ko-KR": ["국제전화·해외전화", null, "저렴한 국제전화 앱: 해외 유선전화와 휴대폰으로 국제통화를 걸고 분 단위로 결제하세요."],
  "mn-MN": ["Монгол руу", "Олон улсын дуудлага: банк, төрийн байгууллага, суурин утас, АНУ-ын 1-800", "Хямд олон улсын дуудлага: гадаад дахь суурин болон гар утас руу залгаж, минутаар төлнө."],
  fil: ["Tumawag", "International call pauwi mula abroad: bangko, gobyerno, 1-800 at landline.", "Murang international call: tumawag abroad sa landline at mobile, at magbayad kada minuto."],
};
// 23 Dec 2026, with "Translate this call" live: the languages whose title says "Translator" (tail from the App Store's
// words, ios/store/search_words.py --json) and whose short description names it. Before, we were in none of 12 searches
// for a call translator on Play, where about nine apps compete. TOLD: the title keeps the phrase it already stands
// high for, and only the description tells of it. Languages the translation does not speak (az, be, bn, mk...) are in neither.
const TRANSLATOR = {
 "en-US": [
  "en-US",
  "International calls to family & banks from $0.03/min, with a call translator."
 ],
 "en-GB": [
  "en-GB",
  "International calls home: family & banks from $0.03/min, with call translator."
 ],
 "en-AU": [
  "en-AU",
  "International calls home: family & banks from $0.03/min, with call translator."
 ],
 "en-CA": [
  "en-CA",
  "International calls home: family & banks from $0.03/min, with call translator."
 ],
 "en-ZA": [
  "en-GB",
  "International calls to family & banks over Wi-Fi or eSIM, with call translator."
 ],
 "es-US": [
  "es-MX",
  "Llamadas internacionales a familia y bancos desde $0.03/min, con traductor."
 ],
 "es-ES": [
  "es-ES",
  "Llamadas internacionales a fijos y móviles desde 0,03 $/min, con traductor."
 ],
 "pt-BR": [
  "pt-BR",
  "Ligações internacionais desde US$ 0,03/min, com tradutor de ligações. Pré-pago."
 ],
 "pt-PT": [
  "pt-PT",
  "Chamadas internacionais desde 0,03 $/min, com tradutor de chamadas. Pré-pago."
 ],
 "fr-FR": [
  "fr-FR",
  "Appels internationaux vers fixes, mobiles et banques, avec traducteur d'appels."
 ],
 "fr-CA": [
  "fr-CA",
  "Appels internationaux vers banques et lignes fixes, avec traducteur d'appels."
 ],
 "de-DE": [
  "de-DE",
  "Auslandsgespräche ab $0,03/Min. mit Telefon-Übersetzer. Prepaid, kein Abo."
 ],
 "it-IT": [
  "it",
  "Chiamate internazionali da 0,03 $/min, con traduttore di telefonate. Prepagato."
 ],
 "nl-NL": [
  "nl-NL",
  "Internationaal bellen vanaf $0,03/min en telefoongesprekken vertalen. Prepaid."
 ],
 "pl-PL": [
  "pl",
  "Połączenia międzynarodowe od 0,03 $/min, z tłumaczem rozmów. Na kartę."
 ],
 "ru-RU": [
  "ru",
  "Международные звонки: банки, стационарные и мобильные. С переводчиком звонков."
 ],
 "id": [
  "id",
  "Panggilan internasional ke telepon rumah, HP, dan bank, dengan penerjemah."
 ],
 "tr-TR": [
  "tr",
  "Yurtdışı arama: bankalar, sabit hatlar, cep telefonları ve canlı arama çevirisi."
 ],
 "ar": [
  "ar-SA",
  "مكالمات دولية إلى الأهل والبنوك والهواتف الأرضية، مع ترجمة المكالمات مباشرة."
 ],
 "uk": [
  "uk",
  "Міжнародні дзвінки в Україну: банки й стаціонарні номери, з перекладачем."
 ],
 "ro": [
  "ro",
  "Apeluri internaționale: bănci, instituții și telefoane fixe, cu traducător."
 ],
 "el-GR": [
  "el",
  "Διεθνείς κλήσεις στην Ελλάδα: τράπεζες και σταθερά, με μετάφραση κλήσεων."
 ],
 "hu-HU": [
  "hu",
  "Nemzetközi hívások haza: bankok, hivatalok, vezetékes számok, hívásfordítással."
 ],
 "cs-CZ": [
  "cs",
  "Mezinárodní hovory domů: banky, úřady a pevné linky, s překladem hovorů."
 ],
 "sk": [
  "sk",
  "Medzinárodné hovory domov: banky, úrady a pevné linky, s prekladom hovorov."
 ],
 "hr": [
  "hr",
  "Međunarodni pozivi u Hrvatsku: banke i fiksni brojevi, uz prijevod poziva."
 ],
 "sl": [
  "sl-SI",
  "Mednarodni klici domov: banke in stacionarne številke, s prevajanjem klicev."
 ],
 "fi-FI": [
  "fi",
  "Ulkomaanpuhelut kotiin: pankit, virastot ja lankapuhelimet. Puhelun käännös."
 ],
 "sv-SE": [
  "sv",
  "Utlandssamtal hem: banker, myndigheter och fasta nummer, med samtalsöversättare."
 ],
 "no-NO": [
  "no",
  "Utenlandssamtaler hjem: banker, etater og fasttelefon, med samtaleoversetter."
 ],
 "da-DK": [
  "da",
  "Udlandsopkald hjem: banker, myndigheder og fastnet, med oversættelse af opkald."
 ],
 "ca": [
  "ca",
  "Trucades internacionals a casa: bancs i telèfons fixos, amb traductor."
 ],
 "ms": [
  "ms",
  "Panggilan antarabangsa ke Malaysia: bank dan talian tetap, dengan penterjemah."
 ],
 "ms-MY": [
  "ms",
  "Panggilan antarabangsa ke Malaysia: bank dan talian tetap, dengan penterjemah."
 ],
 "zh-CN": [
  "zh-Hans",
  "国际电话：在国外拨打银行、座机和手机，带实时通话翻译"
 ],
 "zh-TW": [
  "zh-Hant",
  "國際電話：在國外打電話回台灣的銀行、政府機關與市話，附即時通話翻譯"
 ],
 "zh-HK": [
  "zh-Hant",
  "國際長途電話：身在海外致電香港的銀行、政府部門、固網電話，附即時通話翻譯"
 ],
 "th": [
  "th",
  null
 ],
 "ja-JP": [
  "ja",
  null
 ],
 "ko-KR": [
  "ko",
  null
 ]
};
const TOLD = {"en-IN": "en-GB", "en-SG": "en-GB", "vi": "vi", "iw-IL": "he", "hi-IN": "hi", "ur": "ur-PK", "ta-IN": "ta-IN", "te-IN": "te-IN", "ml-IN": "ml-IN", "mr-IN": "mr-IN", "gu": "gu-IN", "kn-IN": "kn-IN", "pa": "pa-IN"};
const FIL = "Tumawag sa taong hindi marunong ng wika mo: i-on ang pagsasalin ng tawag at maririnig ng bawat isa ang kausap sa sarili niyang wika, live. Sinasabihan muna ang sumasagot, at walang nire-record.";
const APP = JSON.parse(execFileSync("python3", [new URL("../../ios/store/search_words.py", import.meta.url).pathname, "--json"], { encoding: "utf8" }));
const title = (tail) => { const colon = `International Call: ${tail}`; return colon.length <= 30 ? colon : `International Call－${tail}`; };

const edit = await call(`${API}/edits`, "POST", {});
const listings = (await call(`${API}/edits/${edit.id}/listings`)).listings;
const wrong = [], next = [];
for (const l of listings) {
  const w = W[l.language];
  if (!w) { wrong.push(`${l.language}: no words for it here`); continue; }
  const [tail0, short0, lead] = w;
  const t = TRANSLATOR[l.language], tail = t ? APP[t[0]].tail : tail0, short = t?.[1] ?? short0;
  const told = t ? APP[t[0]].translates : TOLD[l.language] ? APP[TOLD[l.language]].translates : l.language === "fil" ? FIL : null;
  let full = l.fullDescription.startsWith(lead) ? l.fullDescription : `${lead}\n\n${l.fullDescription}`;
  if (told && !full.includes(told)) full = `${lead}\n\n${told}${full.slice(lead.length)}`;
  const n = { language: l.language, title: title(tail), shortDescription: short ?? l.shortDescription, fullDescription: full };
  for (const [k, max] of [["title", 30], ["shortDescription", 80], ["fullDescription", 4000]]) if (n[k].length > max || n[k].includes("\u2014")) wrong.push(`${l.language} ${k} ${n[k].length}/${max}: ${n[k].slice(0, 90)}`);
  next.push(n);
}
for (const code of Object.keys(W)) if (!listings.some((l) => l.language === code)) wrong.push(`${code}: not a listing language of ours`);
console.log(next.length, "languages checked;", wrong.length ? wrong.join("\n") : "all within Google's limits");
if (wrong.length || !process.argv.includes("--commit")) { await call(`${API}/edits/${edit.id}`, "DELETE"); process.exit(wrong.length ? 1 : 0); }
// The first commit of a day keeps what stood before it; a later one that day leaves that file as it is.
try { writeFileSync(new URL(`../../.attachments/android/listings-before-${new Date().toISOString().slice(0, 10)}.json`, import.meta.url), JSON.stringify(listings, null, 1), { flag: "wx" }); } catch (e) { if (e.code !== "EEXIST") throw e; }
const queue = next.filter((n) => { const b = listings.find((x) => x.language === n.language); return b.title !== n.title || b.shortDescription !== n.shortDescription || b.fullDescription !== n.fullDescription; });
await Promise.all(Array.from({ length: 4 }, async () => { for (let n; (n = queue.shift()); ) await call(`${API}/edits/${edit.id}/listings/${n.language}`, "PATCH", n); }));
const back = (await call(`${API}/edits/${edit.id}/listings`)).listings;
const off = next.filter((n) => { const b = back.find((x) => x.language === n.language); return !b || b.title !== n.title || b.shortDescription !== n.shortDescription || b.fullDescription !== n.fullDescription; });
if (off.length) throw new Error(`not stored as written: ${off.map((x) => x.language)}`);
console.log("committed edit", (await call(`${API}/edits/${edit.id}:commit`, "POST")).id, next.length, "languages");
