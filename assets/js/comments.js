// Nostr-backed comments. See _includes/comments.md and comments.mjs.
import {
  COMMENT_KIND, MAX_CONTENT, MAX_NAME,
  commentPage, generateKey, signEvent, tagValue, verifyEvent,
} from "./nostr.js";

const root = document.getElementById("comments");
const { site, page } = root.dataset;
const relays = JSON.parse(root.dataset.relays);
const thread = root.querySelector(".thread");

// localStorage can throw (private windows, blocked site data); fall back to
// forgetting the identity when the tab closes.
let store = {};
try { store = localStorage; } catch {}
store.nostrCommentKey ||= generateKey();

const elements = new Map(); // event id -> rendered comment
const orphans = []; // replies whose parent hasn't shown up yet

function el(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text) result.textContent = text;
  return result;
}

function renderForm(parent, onDone) {
  const form = el("form");
  const name = el("input");
  name.placeholder = "Name";
  name.maxLength = MAX_NAME;
  name.value = store.nostrCommentName || "";
  const text = el("textarea");
  text.placeholder = parent ? "Reply..." : "New comment...";
  text.maxLength = MAX_CONTENT;
  text.required = true;
  text.rows = 4;
  const button = el("button", "", parent ? "Reply" : "Comment");
  const status = el("span", "status");
  form.append(name, text, button, " ", status);
  form.onsubmit = async (submit) => {
    submit.preventDefault();
    if (!text.value.trim()) return;
    button.disabled = true;
    status.textContent = "Sending...";
    store.nostrCommentName = name.value.trim();
    const tags = [["I", page], ["K", "web"]];
    if (parent) tags.push(["e", parent.id, "", parent.pubkey], ["k", String(COMMENT_KIND)], ["p", parent.pubkey]);
    else tags.push(["i", page], ["k", "web"]);
    tags.push(["r", site], ["name", name.value.trim()]);
    try {
      const event = await signEvent(
        { kind: COMMENT_KIND, created_at: Math.floor(Date.now() / 1000), tags, content: text.value },
        store.nostrCommentKey,
      );
      await publish(event);
      insert(event);
      text.value = status.textContent = "";
      onDone?.();
    } catch (error) {
      status.textContent = `Could not send: ${error.message || error}`;
    }
    button.disabled = false;
  };
  return form;
}

function renderComment(event) {
  const comment = el("div", "comment");
  comment.dataset.createdAt = event.created_at;
  const meta = el("div", "meta");
  const date = new Date(event.created_at * 1000).toLocaleString();
  meta.append(el("b", "", tagValue(event, "name") || "Anonymous"), ` (${event.pubkey.slice(0, 8)}) on ${date} `);
  const text = el("div", "text", event.content);
  const reply = el("a", "", "reply");
  reply.href = "#";
  let form;
  reply.onclick = (click) => {
    click.preventDefault();
    if (form) form = void form.remove();
    else {
      form = renderForm(event, () => (form = void form.remove()));
      text.after(form);
      form.querySelector("textarea").focus();
    }
  };
  meta.append(reply);
  comment.append(meta, text, el("div", "replies"));
  return comment;
}

// Add a comment under its parent, keeping siblings oldest-first, then
// (recursively) any replies that were waiting for it.
function insert(event) {
  if (elements.has(event.id)) return;
  const parentId = tagValue(event, "e");
  const container = parentId ? elements.get(parentId)?.querySelector(":scope > .replies") : thread;
  if (!container) {
    if (!orphans.some((orphan) => orphan.id === event.id)) orphans.push(event);
    return;
  }
  const comment = renderComment(event);
  const next = [...container.children].find((sibling) => sibling.dataset.createdAt > event.created_at);
  container.insertBefore(comment, next || null);
  elements.set(event.id, comment);
  for (const orphan of orphans.filter((orphan) => tagValue(orphan, "e") === event.id)) {
    orphans.splice(orphans.indexOf(orphan), 1);
    insert(orphan);
  }
}

const isBlocked = (event) => blocked.has(event.id) || blocked.has(event.pubkey);

// Resolves once any relay accepts the event.
const sockets = new Map(); // relay url -> socket
const pending = new Map(); // event id -> { resolve, reject, waiting, reason }

function publish(event) {
  const open = [...sockets.values()].filter((socket) => socket.readyState === WebSocket.OPEN);
  if (!open.length) return Promise.reject(new Error("not connected to any relay"));
  return new Promise((resolve, reject) => {
    pending.set(event.id, { resolve, reject, waiting: open.length });
    setTimeout(() => reject(new Error("timed out")), 10000);
    for (const socket of open) socket.send(JSON.stringify(["EVENT", event]));
  });
}

// Stay subscribed for live comments. If the connection drops, reconnect with
// exponential backoff: after 1s, 2s, 4s, ... up to a minute.
function connect(url, delay = 1000) {
  const socket = new WebSocket(url);
  sockets.set(url, socket);
  socket.onopen = () => {
    delay = 1000;
    socket.send(JSON.stringify(["REQ", "comments", { kinds: [COMMENT_KIND], "#I": [page] }]));
  };
  socket.onclose = () => setTimeout(() => connect(url, Math.min(delay * 2, 60000)), delay);
  socket.onmessage = async (message) => {
    let type, a, b, c;
    try { [type, a, b, c] = JSON.parse(message.data); } catch { return; }
    if (type === "EVENT") {
      if (elements.has(b?.id) || commentPage(b, site) !== page || isBlocked(b)) return;
      if (await verifyEvent(b)) insert(b);
    } else if (type === "OK" && pending.has(a)) {
      const publishing = pending.get(a);
      if (b) publishing.resolve();
      else if (--publishing.waiting === 0) publishing.reject(new Error(c || "rejected by relays"));
    }
  };
}

// Checked-in comments first (already verified by the scanner), then live ones.
const blocked = new Set(JSON.parse(root.dataset.blocked) || []);
for (const event of JSON.parse(root.dataset.comments) || []) insert(event);
root.append(renderForm(null));
for (const relay of relays) connect(relay);
