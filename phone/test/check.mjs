// Drives the app on the emulator through its web view's debugging door (Chrome DevTools protocol) and says PASS or FAIL
// for what an app store's reviewer and a caller would meet. Node 22, no dependencies. Run by check.sh.
import { execSync } from "node:child_process";
import { writeFileSync, appendFileSync } from "node:fs";

const PKG = "co.internationalcall.phone";
const sh = (c) => { try { return execSync(c, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 60000 }).trim(); } catch (e) { return String(e.stdout || "") + String(e.stderr || ""); } };
const adb = (c) => sh(`adb ${c}`);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
writeFileSync("out/result.txt", "");
function say(ok, what, seen = "") {
  if (!ok) failed++;
  const line = `${ok ? "PASS" : "FAIL"} ${what}${seen !== "" ? `: ${seen}` : ""}`;
  console.log(line);
  appendFileSync("out/result.txt", line + "\n");
}
const shot = (name) => sh(`adb exec-out screencap -p > out/${name}.png`);

let ws = null, next = 0;
const waiting = new Map();
async function attach() {
  if (ws) try { ws.close(); } catch {}
  const pid = adb(`shell pidof ${PKG}`).split(/\s+/)[0];
  adb("forward --remove-all");
  adb(`forward tcp:9222 localabstract:webview_devtools_remote_${pid}`);
  let page = null;
  for (let i = 0; i < 20 && !page; i++) {
    try { page = (await (await fetch("http://127.0.0.1:9222/json")).json()).find((t) => t.type === "page" && !t.url.startsWith("about:")); } catch {}
    if (!page) await wait(1000);
  }
  if (!page) throw new Error("no page to attach to");
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); const w = waiting.get(d.id); if (w) { waiting.delete(d.id); w(d); } };
}
const send = (method, params = {}) => new Promise((r) => { const id = ++next; waiting.set(id, r); ws.send(JSON.stringify({ id, method, params })); setTimeout(() => { if (waiting.delete(id)) r({ error: { message: "no answer in 40 s" } }); }, 40000); });
async function js(code) {
  const d = await send("Runtime.evaluate", { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true });
  if (d.error) return { error: d.error.message };
  if (d.result.exceptionDetails) return { error: d.result.exceptionDetails.exception?.description?.slice(0, 200) || "threw" };
  return d.result.result.value;
}
const until = async (code, s = 40) => { for (let i = 0; i < s; i++) { const v = await js(`return (${code})`); if (v && !v.error) return v; await wait(1000); } return null; };
const service = () => /isForeground=true/.test(adb(`shell dumpsys activity services ${PKG}/.LiveCallService`));

try {
  const webview = adb("shell dumpsys webviewupdate").match(/Current WebView package.*\(([^)]*)\)/)?.[1] || "?";
  say(true, "phone", `Android ${adb("shell getprop ro.build.version.release")}, web view ${webview}`);
  // A web view older than our pages can run on (OLDEST_WEB_VIEW in MainActivity): the phone's browser takes them.
  if (+(webview.match(/, (\d+)\./)?.[1] ?? 999) < 85) {
    const top = adb("shell dumpsys activity activities").match(/(?:mResumedActivity|topResumedActivity|ResumedActivity).*/)?.[0] || "";
    // A question which app to use would offer this app again, and going round in circles is what it would do.
    // The emulator's test browser hands a page's own reload back to Android, which asks again; a real browser keeps it.
    const reached = /WebViewBrowserActivity/.test(adb("shell dumpsys activity activities"));
    say(top !== "" && !top.includes(PKG) && (reached || !/Resolver|Chooser/.test(top)), "a web view too old for our pages: the phone's browser opens them", top.trim().slice(0, 120));
    shot("1-browser");
    const crashed = adb("logcat -d -b crash");
    say(!crashed.includes(PKG), "no crash");
    process.exit(failed ? 1 : 0);
  }
  await attach();

  // 1. Our site, known as the app.
  const ready = await until("document.readyState==='complete' && !!document.querySelector('input[type=tel],input[inputmode=tel]')");
  say(!!ready, "our dialer is on the screen", await js("return location.href"));
  say(/InternationalCallAndroid\/\d/.test(await js("return navigator.userAgent")), "the page can tell it is in the app");
  // Web views before 103 have no AbortSignal.timeout, which our pages need for every price (the site's lib/older-browsers.ts).
  const fixed = await js("return typeof AbortSignal.timeout === 'function'");
  say(fixed === true, "the site makes up for what this web view lacks", String(fixed));
  const door = await js("return window.__icPhoneApp ? window.__icPhoneApp.features.join(',') : 'none'");
  say(true, "the app's door", door);
  shot("1-dialer");

  // 2. The microphone, and a connection like a call's: it must go on out of sight and with the screen off.
  await js("location.href='https://internationalcall.co/pricing?app=phone'");
  await wait(8000); await attach();
  say(true, "before the call", await js("window.__step='start'; return location.pathname + ' ' + document.readyState + ' ' + document.visibilityState"));
  shot("3b-before-call");
  const talk = await js(`
    window.__step = 'microphone asked';
    const s = await navigator.mediaDevices.getUserMedia({audio:true});
    window.__step = 'microphone given';
    const a = new RTCPeerConnection(), b = new RTCPeerConnection();
    a.onicecandidate = e => e.candidate && b.addIceCandidate(e.candidate); b.onicecandidate = e => e.candidate && a.addIceCandidate(e.candidate);
    s.getTracks().forEach(t => a.addTrack(t, s));
    const el = document.createElement('audio'); el.autoplay = true; document.body.append(el); b.ontrack = e => { el.srcObject = e.streams[0]; };
    await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
    window.__t = {a, b, s, ticks: 0}; setInterval(() => window.__t.ticks++, 200);
    await new Promise(r => setTimeout(r, 3000));
    return a.connectionState + ' ' + el.paused;`);
  say(talk === "connected false", "microphone and a live connection", JSON.stringify(talk));
  if (talk !== "connected false") { shot("3c-no-call"); say(true, "how far it came", JSON.stringify(await js("return window.__step + ' ' + location.href"))); writeFileSync("out/audio.txt", adb("shell dumpsys audio").slice(0, 20000)); }
  const packets = "const n=async()=>{let p=0;(await window.__t.b.getStats()).forEach(s=>{if(s.type==='inbound-rtp')p=s.packetsReceived});return p}; return {packets: await n(), ticks: window.__t.ticks, hidden: document.hidden};";
  await wait(2000);
  say(service(), "the call has its notice, which keeps it alive");
  say(/KEEP_SCREEN_ON/.test(adb("shell dumpsys window windows")) || /mHoldScreen/.test(adb("shell dumpsys window")), "the screen stays on during the call");
  const before = await js(packets);
  adb("shell input keyevent KEYCODE_HOME");
  await wait(20000);
  const away = await js(packets);
  say(away.packets - before.packets > 700, "20 s with another app in front: the voice goes on", `${away.packets - before.packets} packets, ${away.ticks - before.ticks} ticks of 100, page hidden ${away.hidden}`);
  adb("shell input keyevent KEYCODE_SLEEP");
  await wait(30000);
  const asleep = await js(packets);
  say(asleep.packets - away.packets > 1050, "30 s with the screen off: the voice goes on", `${asleep.packets - away.packets} packets, ${asleep.ticks - away.ticks} ticks of 150`);
  say(service(), "the notice is still there");
  adb("shell input keyevent KEYCODE_WAKEUP"); adb("shell wm dismiss-keyguard");
  // A phone number tapped in another app during the call must not end it.
  adb(`shell am start -a android.intent.action.VIEW -d tel:+442071234567 -n ${PKG}/.MainActivity`);
  await wait(4000);
  const still = await js("return window.__t ? window.__t.a.connectionState : 'gone'");
  say(still === "connected", "a number tapped elsewhere does not end the call", JSON.stringify(still));
  await js("window.__t.s.getTracks().forEach(t=>t.stop()); window.__t.a.close(); window.__t.b.close(); return 1");
  await wait(4000);
  say(!service(), "the notice goes when the call ends");

  // 3. Prices, and Call opens the payment with the card form.
  await js("location.href='https://internationalcall.co/?app=phone&n=18007721213&d=5'");
  await wait(6000); await attach();
  await until("document.readyState==='complete' && [...document.querySelectorAll('button')].some(b=>/^\\s*Call\\s*$/.test(b.innerText)&&!b.disabled)");
  await wait(3000);
  await js("const b=[...document.querySelectorAll('button')].filter(b=>/^\\s*Call\\s*$/.test(b.innerText)&&b.offsetParent&&!b.disabled)[0]; b.scrollIntoView({block:'center'}); b.click(); return 1");
  const pay = await until("[...document.querySelectorAll('[role=dialog]')].map(d=>d.innerText).join(' ').replace(/\\s+/g,' ')", 25);
  // GitHub's phones are inside the United States, where nobody can call since 24 Dec 2026: there Call says so instead.
  const inUs = pay ? "" : String(await js("return (document.body.innerText.match(/You can.t call from inside the US/) || [''])[0]"));
  say(/(Pay|Add) \$5/.test(String(pay)) || inUs !== "", inUs ? "Call says that calls from inside the US are not possible" : "Call opens the payment", String(pay || inUs).slice(0, 160));
  await wait(5000);
  shot("2-pay");
  say((await js("return document.documentElement.scrollWidth - innerWidth")) <= 0, "the page fits the screen");
  // The card form itself, with an address that pays nothing: opening it is as far as this goes. It opens a checkout on
  // the live site, which counts there, so only the phone told to (CARD=1) does it.
  if (process.env.CARD) {
  await js(`const i=document.querySelector('[role=dialog] input[type=email]'); if(!i) return 0; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'app-check+${Date.now()}@internationalcall.co'); i.dispatchEvent(new Event('input',{bubbles:true})); [...document.querySelectorAll('[role=dialog] button')].find(b=>/^Pay \\$5/.test(b.innerText.trim())).click(); return 1`);
  const frames = await until("[...document.querySelectorAll('[role=dialog] iframe')].filter(f=>/stripe/.test(f.src)&&f.getBoundingClientRect().height>200).length", 30);
  await wait(12000);
  shot("3-card-form");
  say(!!frames, "Stripe's card form opens in the app", await js("return [...document.querySelectorAll('[role=dialog] iframe')].map(f=>f.src.slice(0,60)+' '+Math.round(f.getBoundingClientRect().width)+'x'+Math.round(f.getBoundingClientRect().height)).join(' | ')"));
  await js("document.querySelector('[role=dialog] .overflow-y-auto, [role=dialog]').scrollBy(0, 160); return 1");
  await wait(3000);
  shot("3-card-form-scrolled");
  await wait(15000);
  shot("3-card-form-later");
  }

  // 4. A phone number from another app lands in the dialer.
  adb(`shell am start -a android.intent.action.VIEW -d tel:+442071234567 -n ${PKG}/.MainActivity`);
  await wait(7000); await attach();
  say(!!(await until("/[?&]n=442071234567/.test(location.href) || document.body.innerText.includes('7123') || [...document.querySelectorAll('input')].some(i=>/7123/.test(i.value))", 25)), "a tel: link opens our dialer with the number", await js("return location.href"));
  shot("4-tel");

  // 5. No connection: words and a way back, never a blank page.
  adb("shell svc wifi disable"); adb("shell svc data disable");
  await wait(3000);
  await js("location.href='https://internationalcall.co/support?x=1'; return 1");
  await wait(6000);
  // The site's own offline page (its service worker keeps it), or the app's own screen when there is none.
  const words = async () => { const t = await js("return document.body ? document.body.innerText : ''"); adb("shell uiautomator dump /sdcard/u.xml"); return `${typeof t === "string" ? t : ""} ${adb("shell cat /sdcard/u.xml")}`; };
  say(/No (internet )?connection/.test(await words()), "without internet the app says so");
  shot("5-offline");
  adb("shell svc wifi enable"); adb("shell svc data enable");
  await wait(9000);
  const at = (await words()).match(/text="Try again"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  if (at) adb(`shell input tap ${(+at[1] + +at[3]) / 2 | 0} ${(+at[2] + +at[4]) / 2 | 0}`);
  else await js("[...document.querySelectorAll('button,a')].find(b=>/Try again/.test(b.innerText))?.click(); return 1");
  await wait(12000); await attach();
  const back = await words();
  say(!/No (internet )?connection/.test(back) && back.trim().length > 200, "Try again brings the page back");
  shot("6-back");
  const crash = adb("logcat -d -b crash");
  say(!crash.includes(PKG), "no crash", crash.includes(PKG) ? crash.slice(0, 400) : "");
} catch (e) {
  say(false, "the check itself", String(e.stack || e).slice(0, 400));
  // Whether the app was gone, and Android's own reason for ending it (from Android 11): a phone that restarts the web view while
  // it settles in ends the app too, which is no fault of the app.
  console.log("the app's process now:", adb(`shell pidof ${PKG}`) || "none");
  console.log("why it last ended:", adb(`shell dumpsys activity exit-info ${PKG}`).slice(0, 1500) || "not said");
  console.log("crashes:", adb("logcat -d -b crash").slice(-1500) || "none");
  shot("9-stopped");
}
process.exit(failed ? 1 : 0);
