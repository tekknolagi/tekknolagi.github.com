#!/usr/bin/env node
// Scan Nostr relays for comments on this site and save them to
// _data/comments.json, keyed by page URL, so that pages can render them
// without waiting on a relay. Meant to run hourly; see
// .github/workflows/update_comments.yml. Needs Node 22+ (built-in WebSocket).
//
// To remove a comment (or everything by one author), add its event id (or
// pubkey) to _data/comments_blocked.json.
import { readFileSync, writeFileSync } from "node:fs";
import { COMMENT_KIND, commentPage, verifyEvent } from "./assets/js/nostr.js";

// Pass another site URL to scan for comments made on a dev server, e.g.
// node comments.mjs http://0.0.0.0:4000
const SITE = process.argv[2] || "https://bernsteinbear.com";
const DB = new URL("./_data/comments.json", import.meta.url);
const readData = (name) => JSON.parse(readFileSync(new URL(`./_data/${name}.json`, import.meta.url)));

function fetchEvents(relay) {
  return new Promise((resolve) => {
    const events = [];
    const socket = new WebSocket(relay);
    const timeout = setTimeout(() => done("timed out"), 20000);
    const done = (why) => {
      if (socket.onmessage) console.log(`${relay}: ${events.length} events (${why})`);
      socket.onmessage = socket.onerror = socket.onclose = null;
      clearTimeout(timeout);
      socket.close();
      resolve(events);
    };
    socket.onopen = () => socket.send(JSON.stringify(["REQ", "scan", { kinds: [COMMENT_KIND], "#r": [SITE] }]));
    socket.onmessage = (message) => {
      const [type, , event] = JSON.parse(message.data);
      if (type === "EVENT") events.push(event);
      else if (type === "EOSE" || type === "CLOSED") done(type);
    };
    socket.onerror = socket.onclose = () => done("disconnected");
  });
}

const db = readData("comments");
const blocked = new Set(readData("comments_blocked"));
const isBlocked = (event) => blocked.has(event.id) || blocked.has(event.pubkey);
const known = new Set(Object.values(db).flat().map((event) => event.id));

const batches = await Promise.all(readData("nostr").relays.map(fetchEvents));
for (const event of batches.flat()) {
  const page = commentPage(event, SITE);
  if (!page || known.has(event.id) || isBlocked(event) || !(await verifyEvent(event))) continue;
  known.add(event.id);
  const { id, pubkey, created_at, kind, tags, content, sig } = event;
  (db[page.slice(SITE.length)] ||= []).push({ id, pubkey, created_at, kind, tags, content, sig });
  console.log(`New comment ${id} on ${page}`);
}

// One comment per line, for readable diffs.
const pages = [];
for (const page of Object.keys(db).sort()) {
  const events = db[page].filter((event) => !isBlocked(event));
  events.sort((a, b) => a.created_at - b.created_at || a.id.localeCompare(b.id));
  const lines = events.map((event) => `  ${JSON.stringify(event)}`).join(",\n");
  if (events.length) pages.push(` ${JSON.stringify(page)}: [\n${lines}\n ]`);
}
writeFileSync(DB, pages.length ? `{\n${pages.join(",\n")}\n}\n` : "{}\n");
