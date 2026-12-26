// The test page over https on this machine: a web view gives a page the microphone only there.
import https from "node:https"; import { readFileSync, existsSync } from "node:fs";
https.createServer({ key: readFileSync("key.pem"), cert: readFileSync("cert.pem") }, (q, r) => { const u = q.url.split("?")[0];
  if (u === "/") return r.setHeader("content-type", "text/html"), r.end(readFileSync("page.html")); if (u === "/bundle.js") return r.setHeader("content-type", "text/javascript"), r.end(readFileSync("bundle.js"));
  const m = /^\/audio\/record\/([\w-]+\.mp3)$/.exec(u); if (m && existsSync("pub/" + m[1])) return r.setHeader("content-type", "audio/mpeg"), r.end(readFileSync("pub/" + m[1])); r.statusCode = 404; r.end(); }).listen(8123, () => console.log("serving"));
