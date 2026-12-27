/**
 * Puts the phone screenshots of the Google Play listing in place, per language: `node android/store/play-shots.mjs <folder> [--tablet] [--commit]`.
 * With --tablet the folder's pictures (compose.mjs tablet) go in the 7 and 10 inch tablet sets and the phone's stay.
 * The folder holds one folder per set (en-US, de-DE, fr-FR ..., as ios/store/cards/compose.mjs writes them) with the shots in the order they should show. Each set replaces
 * everything its languages had. Without --commit the edit is validated and thrown away. A commit cancels a Play review
 * that is under way and sends everything again, so commit words and shots close together.
 * Reads PLAY_SERVICE_ACCOUNT_B64 from apps/app/.env; prints no secret.
 */
import { readFileSync, readdirSync } from "node:fs"; import { join, dirname } from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const folder = process.argv[2]; const commit = process.argv.includes("--commit");
const KINDS = process.argv.includes("--tablet") ? ["sevenInchScreenshots", "tenInchScreenshots"] : ["phoneScreenshots"];
/** Which Play languages take which set. */
const SETS = { "en-US": ["en-US", "en-GB", "en-AU", "en-CA", "en-IN", "en-SG", "en-ZA"], "es-MX": ["es-419", "es-US"], "es-ES": ["es-ES"], "pt-BR": ["pt-BR"], "pt-PT": ["pt-PT"], "de-DE": ["de-DE"], "fr-FR": ["fr-FR", "fr-CA"], it: ["it-IT"], "nl-NL": ["nl-NL"], pl: ["pl-PL"], ja: ["ja-JP"], ko: ["ko-KR"],
  id: ["id"], "ar-SA": ["ar"], tr: ["tr-TR"], vi: ["vi"], th: ["th"], ms: ["ms", "ms-MY"], ru: ["ru-RU"], uk: ["uk"], ro: ["ro"], sv: ["sv-SE"], da: ["da-DK"], no: ["no-NO"], fi: ["fi-FI"], cs: ["cs-CZ"], sk: ["sk"], hu: ["hu-HU"], el: ["el-GR"], he: ["iw-IL"], hr: ["hr"], ca: ["ca"], "sl-SI": ["sl"], hi: ["hi-IN"], "zh-Hant": ["zh-TW", "zh-HK"], "zh-Hans": ["zh-CN"] };
const line = readFileSync(join(ROOT, "apps/app/.env"), "utf8").split("\n").find((l) => l.startsWith("PLAY_SERVICE_ACCOUNT_B64="));
const sa = JSON.parse(Buffer.from(line.slice(line.indexOf("=") + 1).replace(/^"|"$/g, ""), "base64").toString());
const now = Math.floor(Date.now() / 1000); const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const unsigned = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/androidpublisher", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 })}`;
const signature = crypto.createSign("RSA-SHA256").update(unsigned).sign(sa.private_key, "base64url");
const token = (await (await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: `grant_type=urn:ietf:params:oauth:grant-type:jwt-bearer&assertion=${unsigned}.${signature}` })).json()).access_token;
const APP = "applications/co.internationalcall.app"; const BASE = "https://androidpublisher.googleapis.com";
/** One call, tried again when Google itself fails. Anything else that is not a success ends the run before a commit. */
async function call(method, path, body, type = "application/json") {
  for (let turn = 1; ; turn++) {
    let r; try { r = await fetch(`${BASE}${path}`, { signal: AbortSignal.timeout(60000), method, headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": type } : {}) }, body }); } catch (error) { if (turn < 6) { await new Promise((f) => setTimeout(f, 1500 * turn)); continue; } throw error; } // no connection
    if (r.ok) { const text = await r.text(); return text ? JSON.parse(text) : {}; }
    if ((r.status >= 500 || r.status === 429) && turn < 6) { await new Promise((f) => setTimeout(f, 1500 * turn)); continue; }
    throw new Error(`${method} ${path.replace(/edits\/\w+/, "edits/…")} -> ${r.status} ${(await r.text()).slice(0, 300)}`);
  }
}
const edit = (await call("POST", `/androidpublisher/v3/${APP}/edits`, "{}")).id; const E = `/androidpublisher/v3/${APP}/edits/${edit}`;
try {
  const listed = new Set((await call("GET", `${E}/listings`)).listings.map((l) => l.language));
  const jobs = readdirSync(folder).filter((s) => SETS[s]).flatMap((s) => SETS[s].filter((l) => listed.has(l)).map((l) => [l, s]));
  // Five languages at a time: more connections than that at once and this Mac's router drops some.
  await Promise.all([0, 1, 2, 3, 4].map(async () => { for (let job; (job = jobs.shift()); ) { const [lang, set] = job; for (const kind of KINDS) {
    const files = readdirSync(join(folder, set)).filter((f) => f.endsWith(".png")).sort();
    await call("DELETE", `${E}/listings/${lang}/${kind}`);
    for (const f of files) await call("POST", `/upload${E}/listings/${lang}/${kind}?uploadType=media`, readFileSync(join(folder, set, f)), "image/png");
    const has = (await call("GET", `${E}/listings/${lang}/${kind}`)).images ?? [];
    const right = has.length === files.length && has.every((image, i) => image.sha256 === crypto.createHash("sha256").update(readFileSync(join(folder, set, files[i]))).digest("hex"));
    console.log(lang, set, kind, has.length, right ? "in order" : "NOT AS SENT"); if (!right) throw new Error(`${lang}: the listing does not hold what was sent`);
  } } }));
  await call("POST", `${E}:validate`);
  if (commit) { await call("POST", `${E}:commit`); console.log("committed", edit); } else { await call("DELETE", E); console.log("checked, nothing committed"); }
} catch (error) { console.error(String(error)); await call("DELETE", E).catch(() => {}); process.exit(1); }
