"use strict";

const $ = (s, root = document) => root.querySelector(s);
const STORE = "invite-key";
const still = matchMedia("(prefers-reduced-motion: reduce)");
let key, sealed;

/* ---------- Unlocking ---------- */

const bytes = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0));
const importKey = raw => crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["decrypt"]);
const open = (k, data) =>
  crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, k, data.slice(12));

const remember = {
  get() { try { return localStorage.getItem(STORE); } catch { return null; } },
  set(v) { try { localStorage.setItem(STORE, v); } catch { /* private browsing */ } },
  clear() { try { localStorage.removeItem(STORE); } catch { /* private browsing */ } },
};

async function keyFromPassword(password) {
  const clean = password.toLowerCase().trim().split(/\s+/).join(" ");
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(clean), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: bytes(sealed.salt), iterations: sealed.iterations }, base, 256));
}

async function unlock(raw) {
  const k = await importKey(raw);
  const info = JSON.parse(new TextDecoder().decode(await open(k, bytes(sealed.body))));
  key = k;
  return info;
}

async function start() {
  const message = $("#gate-message");
  try {
    const file = await download("data/site.json", { cache: "no-cache" });
    sealed = JSON.parse(new TextDecoder().decode(file));
  } catch {
    message.textContent = "The site didn't load. Check your connection and refresh the page.";
    return;
  }
  const saved = remember.get();
  if (saved) {
    try { return show(await unlock(bytes(saved))); } catch { remember.clear(); }
  }
  $("#password").focus();
}

$("#show").addEventListener("change", e => { $("#password").type = e.target.checked ? "text" : "password"; });

$("#gate-form").addEventListener("submit", async e => {
  e.preventDefault();
  if (!sealed) return;
  const message = $("#gate-message"), button = $("#gate-form .button");
  message.textContent = "";
  button.disabled = true;
  let info;
  try {
    const raw = await keyFromPassword($("#password").value);
    info = await unlock(raw);
    remember.set(btoa(String.fromCharCode(...raw)));
  } catch {
    message.textContent = "That password didn't work. Check your invitation and try again.";
    $("#password").select();
  }
  button.disabled = false;
  if (info) show(info);
});

/* ---------- Building the page ---------- */

function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v);
  }
  node.append(...kids.flat().filter(k => k !== null && k !== undefined && k !== false && k !== ""));
  return node;
}

const link = (href, text, cls) =>
  el("a", { href, target: "_blank", rel: "noopener noreferrer", ...(cls && { class: cls }) }, text);

/** Plain text, with [words](https://...) turned into links. */
function rich(text = "") {
  return text.split(/(\[[^\]]+\]\((?:https?:|mailto:)[^)\s]+\))/).map(part => {
    const m = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    return m ? link(m[2], m[1]) : part;
  });
}

const section = (id, title, cls, ...kids) =>
  el("section", { id, class: cls }, el("div", { class: "inner" }, el("h2", {}, title), ...kids));

const mapLink = address => "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(address);

function show(info) {
  const { couple, wedding, rsvp, registry, travel } = info;
  const { timeline = [], places = [], hotels = [], attractions = [], faqs = [], photos = [] } = info;
  const begins = new Date(wedding.start), ends = new Date(wedding.end);
  const day = (d, tz) => d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: tz });
  const names = `${couple.first} & ${couple.second}`;
  document.title = `${names}'s wedding`;

  if (info.font_data) {
    const face = new FontFace("Wedding Heading", bytes(info.font_data));
    face.load().then(f => document.fonts.add(f)).catch(() => { /* the standard font stays */ });
  }

  const nav = [["day", "The Day"], photos.length && ["photos", "Photos"], ["travel", "Travel"], ["registry", "Registry"], ["faqs", "FAQs"], ["rsvp", "RSVP"]].filter(Boolean);
  const menu = el("button", { class: "menu", type: "button", "aria-expanded": "false", "aria-controls": "nav" }, "Menu");
  const bar = el("header", { class: "bar" }, el("a", { class: "brand", href: "#home" }, couple.site_name), menu,
    el("nav", { id: "nav" }, nav.map(([id, text]) => el("a", { href: "#" + id }, text))));
  const toggle = on => { bar.classList.toggle("open", on); menu.setAttribute("aria-expanded", on); };
  menu.addEventListener("click", () => toggle(!bar.classList.contains("open")));
  $("nav", bar).addEventListener("click", () => toggle(false));
  bar.addEventListener("keydown", e => { if (e.key === "Escape") { toggle(false); menu.focus(); } });

  const clock = el("ul", { class: "countdown" });
  const art = info.hero?.src && el("img", { class: "scene", alt: info.hero.alt, width: info.hero.w, height: info.hero.h });
  if (art) reveal(art, info.hero.src).catch(() => art.remove());
  const hero = el("div", { class: "hero", id: "home" },
    el("div", { class: "hero-text" }, el("h1", {}, couple.first, " ", el("span", {}, "& " + couple.second)),
      el("p", { class: "when" }, el("span", {}, day(begins, wedding.timezone)), " ", el("span", {}, wedding.location_line)), clock), art);
  countdown(clock, begins, ends);

  /* The day */
  const days = [...new Set(timeline.map(t => t.day))];
  const theDay = section("day", "The Day", "",
    el("p", { class: "lede" }, rich(couple.welcome)),
    el("div", { class: "actions", style: "margin-bottom:56px" },
      el("button", { class: "button", type: "button", onclick: () => saveCalendar(info, names, begins, ends) }, "Add to calendar")),
    days.map(d => [el("h3", { class: "day" }, d), el("ol", { class: "events" },
      timeline.filter(t => t.day === d).map(t => el("li", {}, el("span", { class: "time" }, t.time),
        el("div", {}, el("h3", {}, t.title), el("p", {}, t.place), t.text && el("p", { class: "quiet" }, rich(t.text))))))]).flat());

  /* Photos */
  const gallery = photos.length && section("photos", "The Two of Us", "blue", slideshow(photos, info.slideshow?.seconds ?? 5));

  /* Travel */
  const list = items => items.length > 0 && el("ul", {}, items.map(h => el("li", {},
    h.url ? link(h.url, h.name) : h.name, h.address && [el("br"), h.address], h.note && [el("br"), ...rich(h.note)])));
  const row = (title, ...kids) => el("div", {}, el("dt", {}, title), el("dd", {}, ...kids));
  const route = places.length > 1 && "https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=" +
    encodeURIComponent(places[0].address) + "&destination=" + encodeURIComponent(places[1].address);
  const trip = section("travel", "Travel", "",
    el("div", { class: "places" }, places.map(p => el("div", {}, el("p", { class: "quiet" }, p.label), el("h3", {}, p.name),
      el("p", {}, p.address), p.note && el("p", { class: "quiet" }, rich(p.note)), link(mapLink(`${p.name}, ${p.address}`), "Open in Maps")))),
    el("dl", { class: "travel-list" },
      row("Hotel", el("p", {}, rich(travel.hotel_note)), list(hotels)),
      row("Shuttle", el("p", {}, rich(travel.shuttle_note))),
      row("Driving", el("p", {}, rich(travel.driving_note)), route && link(route, "Directions from the ceremony to the reception")),
      row("Flying", el("p", {}, rich(travel.airport_note))),
      attractions.length > 0 && row("Nearby", list(attractions))));

  /* Registry */
  const gifts = section("registry", "Registry", "tint", el("p", { class: "lede" }, rich(registry.note)),
    el("div", { class: "actions" }, registry.url ? link(registry.url, `Visit our ${registry.store} registry`, "button")
      : el("p", { class: "quiet" }, "We're still putting it together, so check back soon.")));

  /* FAQs */
  const answers = section("faqs", "FAQs", "", faqs.map(f => el("details", {}, el("summary", {}, f.q), el("p", {}, rich(f.a)))),
    couple.contact_email && el("p", { class: "after" }, "Something else? Write to us at ",
      el("a", { href: "mailto:" + couple.contact_email }, couple.contact_email), "."));

  /* RSVP */
  const due = new Date(rsvp.deadline + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  const reply = section("rsvp", "RSVP", "dark", el("p", { class: "deadline" }, `Please reply by ${due}`),
    el("p", { class: "lede" }, rich(rsvp.note)), rsvpForm(rsvp.form_url));

  const vine = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  vine.id = "vine";
  vine.setAttribute("aria-hidden", "true");
  const garden = el("main", { class: "garden" }, theDay, gallery, trip, gifts, answers, reply);
  garden.prepend(vine);

  const site = $("#site");
  site.replaceChildren(bar, hero, garden, el("footer", {}, el("p", {}, `${names}, ${day(begins, wedding.timezone)}`),
    el("button", { type: "button", onclick: () => { remember.clear(); location.reload(); } }, "Lock the site on this device")));
  $("#gate").remove();
  document.body.classList.remove("locked");
  site.hidden = false;
  scrollTo(0, 0);

  growVine(vine, garden);
  highlightNav(bar, garden);
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
}

function rsvpForm(url) {
  if (!url) return el("div", { class: "actions" }, el("p", {}, "The form isn't open yet. We'll post it here soon."));
  const parts = [el("div", { class: "actions" }, link(url, "Open the RSVP form", "button"))];
  let parsed;
  try { parsed = new URL(url); } catch { /* shown as a plain link */ }
  if (parsed?.hostname === "docs.google.com") {
    parsed.searchParams.set("embedded", "true");
    parts.push(el("iframe", { class: "form-frame", src: parsed.href, title: "RSVP form", loading: "lazy" }));
  }
  const wrap = document.createDocumentFragment();
  wrap.append(...parts);
  return wrap;
}

function countdown(list, begins, ends) {
  const units = [["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
  const cells = units.map(() => ({ n: el("b"), t: el("span") }));
  list.append(...cells.map(c => el("li", {}, c.n, c.t)));
  const tick = () => {
    let left = Math.floor((begins - Date.now()) / 1000);
    if (left <= 0) {
      clearInterval(timer);
      list.replaceChildren(el("li", {}, el("b", {}, Date.now() < ends ? "It's today!" : "We're married!")));
      return;
    }
    units.forEach(([name, size], i) => {
      const n = Math.floor(left / size);
      left %= size;
      cells[i].n.textContent = n;
      cells[i].t.textContent = n === 1 ? name : name + "s";
    });
  };
  const timer = setInterval(tick, 1000);
  tick();
}

function saveCalendar(info, names, begins, ends) {
  const stamp = d => d.toISOString().replace(/[-:]|\.\d+/g, "");
  const safe = s => s.replace(/([\\;,])/g, "\\$1").replace(/\n/g, "\\n");
  const fold = line => line.replace(/(.{60})(?=.)/gu, "$1\r\n ");
  const plan = (info.timeline || []).map(t => `${t.day}, ${t.time}: ${t.title}, ${t.place}`).join("\n");
  const where = info.places?.[0] ? `${info.places[0].name}, ${info.places[0].address}` : info.wedding.location_line;
  const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Wedding//EN", "BEGIN:VEVENT",
    `UID:wedding-${stamp(begins)}@invite`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(begins)}`, `DTEND:${stamp(ends)}`,
    `SUMMARY:${safe(names + "'s wedding")}`, `LOCATION:${safe(where)}`, `DESCRIPTION:${safe(plan)}`,
    "END:VEVENT", "END:VCALENDAR", ""].map(fold).join("\r\n");
  const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
  el("a", { href: url, download: "wedding.ics" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Fetch an encrypted picture, unlock it, and show it. */
async function reveal(img, src) {
  const data = await open(key, new Uint8Array(await download(src)));
  img.src = URL.createObjectURL(new Blob([data], { type: "image/webp" }));
}

/* ---------- Slideshow ---------- */

function slideshow(photos, seconds) {
  const last = photos.length - 1;
  let now = 0;
  const images = photos.map(p => el("img", { alt: p.alt, width: p.w, height: p.h }));
  const figures = photos.map((p, i) => el("figure", { style: `--shape:${p.w / p.h}` }, images[i], p.caption && el("figcaption", {}, p.caption)));
  const track = el("div", { class: "track", tabindex: "0", role: "group", "aria-label": "Photos. Use the left and right arrow keys to move between them." }, figures);
  const count = el("p");
  const loading = new Set();

  // Photos are only fetched and decrypted when they're next to the one on show.
  function load(i) {
    if (i < 0 || i > last || loading.has(i)) return;
    loading.add(i);
    reveal(images[i], photos[i].src).catch(() => loading.delete(i));                 // tried again next time it's near
  }

  function mark(i) {
    now = i;
    figures.forEach((f, n) => f.classList.toggle("now", n === i));
    count.textContent = `${i + 1} of ${photos.length}`;
    if (ready) for (const n of [i, i + 1, i - 1, i + 2, i === 0 ? last : 0]) load(n);
  }

  function go(i) {
    i = (i + photos.length) % photos.length;
    moving = true;
    clearTimeout(settle);
    settle = setTimeout(landed, 900);
    mark(i);
    track.scrollTo({ left: figures[i].offsetLeft, behavior: still.matches ? "auto" : "smooth" });
  }

  let ready = false, moving = false, settle;
  const landed = () => { moving = false; };
  track.addEventListener("scroll", () => {
    clearTimeout(settle);
    settle = setTimeout(landed, 150);
    if (moving) return;                                // a button chose the photo already
    const x = track.scrollLeft;
    const near = figures.reduce((best, f, n) => Math.abs(f.offsetLeft - x) < Math.abs(figures[best].offsetLeft - x) ? n : best, 0);
    if (near !== now) mark(near);
  }, { passive: true });
  track.addEventListener("keydown", e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (step) { e.preventDefault(); go(now + step); }
  });
  figures.forEach((f, i) => f.addEventListener("click", () => { if (i !== now) go(i); }));


  const near = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    near.disconnect();
    ready = true;
    mark(now);
  }, { rootMargin: "800px" });
  near.observe(track);
  mark(0);

  const icon = d => {
    const span = el("span", { "aria-hidden": "true" });
    span.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22"><path d="${d}"/></svg>`;
    return span;
  };
  const step = (label, by, d) => el("button", { class: "button icon", type: "button", "aria-label": label, onclick: () => go(now + by) }, icon(d));
  const controls = el("div", { class: "controls" }, step("Previous photo", -1, "M15 4 7 12l8 8"), count, step("Next photo", 1, "m9 4 8 8-8 8"));
  const box = el("div", { class: "slides" }, track, controls);

  /* It moves by itself, but waits while someone is pointing at it, touching it,
     using the keyboard on it, has scrolled away, or has pressed Pause. */
  let playing = seconds > 0 && !still.matches, visible = false, hovering = false, touching = false, since = Date.now();
  const toggle = el("button", { class: "button plain", type: "button" });
  const say = () => {
    toggle.textContent = playing ? "Pause" : "Play";
    toggle.setAttribute("aria-label", playing ? "Pause the slideshow" : "Play the slideshow");
    count.setAttribute("aria-live", playing ? "off" : "polite");
  };
  toggle.addEventListener("click", () => { playing = !playing; since = Date.now(); say(); });
  if (seconds > 0) controls.append(toggle);
  say();

  const rest = () => { since = Date.now(); };
  box.addEventListener("pointerenter", e => { if (e.pointerType === "mouse" && matchMedia("(hover: hover)").matches) hovering = true; });
  box.addEventListener("pointerleave", () => { hovering = false; rest(); });
  track.addEventListener("touchstart", () => { touching = true; }, { passive: true });
  for (const type of ["touchend", "touchcancel"]) track.addEventListener(type, () => { touching = false; rest(); }, { passive: true });
  track.addEventListener("scroll", rest, { passive: true });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; rest(); }, { threshold: .4 }).observe(track);
  if (seconds > 0) {
    setInterval(() => {
      const busy = hovering || touching || document.hidden || !visible || track.matches(":focus-visible") || controls.querySelector(":focus-visible");
      if (!playing || busy) rest();
      else if (Date.now() - since >= seconds * 1000) { rest(); go(now + 1); }
    }, 250);
  }
  return box;
}

async function download(url, options = {}, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, options);
      if (!r.ok) throw new Error(r.status);
      return await r.arrayBuffer();
    } catch (e) {
      if (i === tries) throw e;
      await new Promise(done => setTimeout(done, 400 * i));
    }
  }
}

/* ---------- The vine ---------- */

function growVine(svg, garden) {
  let sprouts = [], reach = 0, reveal;
  const make = (tag, attrs, parent) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    parent.append(n);
    return n;
  };
  const line = pts => "M" + pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");

  function draw() {
    let seed = 7;                                      // the same "hand" every time it's redrawn
    const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (b - a) * seed / 2147483647; };
    const w = svg.clientWidth, h = garden.clientHeight - 70;
    const size = Math.max(.42, Math.min(1, w / 215));
    svg.replaceChildren();
    const clip = make("clipPath", { id: "grown" }, make("defs", {}, svg));
    reveal = make("rect", { x: -100, y: 0, width: w + 300, height: 0 }, clip);
    const stem = make("g", { "clip-path": "url(#grown)" }, svg);
    const growth = make("g", {}, svg);

    // The stem wanders down the page, with bends that never quite repeat.
    const dark = garden.querySelector(".dark")?.offsetTop ?? Infinity;   // lighter ink on the dark section
    const spine = [];
    const bends = [rnd(0, 6), rnd(0, 6), rnd(0, 6)];
    for (let y = -30; y <= h; y += 6) {
      const u = y / Math.max(170, w);
      spine.push([w * (.42 + .13 * Math.sin(u * 2.1 + bends[0]) + .055 * Math.sin(u * 4.7 + bends[1]) + .018 * Math.sin(u * 13 + bends[2])), y]);
    }
    const n = spine.length;
    const thick = i => size * (5.2 + 1.5 * Math.sin(i * .11) + .9 * Math.sin(i * .37)) * (.3 + .7 * Math.min(1, (n - i) / 90)) / 2;
    const edge = (side, shake) => {
      let d = 0;
      return spine.map(([x, y], i) => { d = d * .8 + rnd(-shake, shake); return [x + side * thick(i) + d, y]; });
    };
    make("path", { class: "bark", d: line([...edge(-1, .5), ...edge(1, .5).reverse()]) + "Z", transform: "translate(1.5 0)" }, stem);
    make("path", { class: "bark moss", d: line([...edge(-.2, .7), ...edge(1.2, .7).reverse()]) + "Z" }, stem);
    const pen = (pts, width, opacity, into = stem) => make("path", { class: into === stem && pts[0][1] > dark - 40 ? "pen pale" : "pen", d: line(pts), "stroke-width": width.toFixed(2), opacity }, into);
    for (const side of [-1, 1]) {                      // outlines, lifting the pen now and then
      const pts = edge(side, .45);
      for (let i = 0; i < n - 4;) {
        const run = Math.round(rnd(9, 34));
        pen(pts.slice(i, i + run), size * rnd(1, 2.1), .85);
        i += run + Math.round(rnd(-1, 2));
      }
    }
    for (let i = 4; i < n - 12; i += Math.round(rnd(3, 9))) {   // bark
      const run = Math.round(rnd(3, 9)), off = rnd(-.55, .55);
      pen(spine.slice(i, i + run).map(([x, y], k) => [x + thick(i + k) * off + rnd(-.3, .3), y]), size * rnd(.6, 1.1), .5);
    }

    sprouts = [];
    const sprout = (x, y) => {
      const s = make("g", { class: "sprout" }, make("g", { transform: `translate(${x.toFixed(1)} ${y.toFixed(1)})` }, growth));
      sprouts.push([y, s]);
      return s;
    };
    let ink = "";
    const stalk = (s, dx, dy) => {                     // a thin curved stalk, drawn in two passes
      for (const [width, opacity] of [[2.2, .5], [1.1, .85]]) {
        make("path", { class: "pen" + ink, d: `M0 0Q${dx * .3 + rnd(-3, 3)} ${dy * .9 + rnd(-3, 3)} ${dx} ${dy}`, "stroke-width": size * width, opacity }, s);
      }
    };
    const picture = (s, name, x, y, px, turn, joint = .72) =>
      make("image", { class: ink, href: `art/${name}.webp`, width: px, height: px, transform: `translate(${x} ${y}) rotate(${turn.toFixed(0)}) translate(${-px / 2} ${-px * joint})` }, s);

    let side = 1, i = 0;
    for (let y = 40; y < h - 50; y += rnd(58, 122) * size, i++) {
      const [x] = spine[Math.min(n - 1, Math.round((y + 30) / 6))];
      side = rnd() < .8 ? -side : side;
      ink = y > dark ? " pale" : "";
      const s = sprout(x, y), out = side * rnd(14, 34) * size, up = rnd(-22, 12) * size;
      stalk(s, out, up);
      if (i % 9 === 5) picture(s, `grapes-${1 + i % 2}`, out, up, 112 * size, rnd(-9, 9), .04);
      else if (i % 4 === 2) picture(s, `flower-${1 + (i >> 2) % 2}`, out + side * 8 * size, up, rnd(50, 66) * size, rnd(0, 360), .5);
      else {
        picture(s, `leaf-${1 + Math.floor(rnd(0, 5.99))}`, out, up, rnd(84, 128) * size, side * rnd(40, 150));
        if (rnd() < .3) picture(s, `leaf-${rnd() < .5 ? 4 : 6}`, out * .4, up + 6 * size, rnd(52, 70) * size, -side * rnd(50, 120));
      }
      if (rnd() < .32) {                               // a curling tendril
        const t = sprout(x, y + 22 * size), pts = [], dir = -side, turns = rnd(7, 11);
        for (let a = 0; a <= turns; a += .3) {
          const r = 13 * size * (1 - a / (turns + 1.5));
          pts.push([dir * (4 + a * 3.4) * size + Math.cos(a) * r * dir - 13 * size * dir, a * 2.2 * size + Math.sin(a) * r]);
        }
        pen(pts, 1.2 * size, .75, t).classList.toggle("pale", y > dark);
      }
    }
    grow();
  }

  function grow() {
    const seen = still.matches ? Infinity : innerHeight * .82 - garden.getBoundingClientRect().top;
    reach = Math.max(reach, seen);                     // it grows, and never shrinks back
    reveal.setAttribute("height", Math.max(0, Math.min(reach, garden.clientHeight)));
    for (const [y, s] of sprouts) s.classList.toggle("out", y <= reach - 10);
  }

  let queued = false;
  addEventListener("scroll", () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; grow(); });
  }, { passive: true });
  let wait, size = "";
  new ResizeObserver(() => {
    const next = garden.clientWidth + "x" + garden.clientHeight;
    if (next === size) return;
    size = next;
    clearTimeout(wait);
    wait = setTimeout(draw, 80);
  }).observe(garden);
  draw();
}

function highlightNav(bar, garden) {
  const links = new Map([...bar.querySelectorAll("nav a")].map(a => [a.hash.slice(1), a]));
  const spy = new IntersectionObserver(entries => {
    for (const e of entries) {
      const a = links.get(e.target.id);
      if (e.isIntersecting) a?.setAttribute("aria-current", "true");
      else a?.removeAttribute("aria-current");
    }
  }, { rootMargin: "-45% 0px -54% 0px" });
  garden.querySelectorAll("section").forEach(s => spy.observe(s));
}

start();
