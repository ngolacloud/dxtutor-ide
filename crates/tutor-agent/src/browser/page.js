// The `browser` tool's view of the page, evaluated in an ISOLATED world (Page.createIsolatedWorld): the page's own
// scripts see neither these functions nor the refs, and cannot forge them. Every function returns plain JSON.
// `globalThis.__dx` holds the elements of the last snapshot; a ref is its index + 1.
globalThis.__dxPage = {
  MAX_EL: 200,
  MAX_TEXT: 6000,
  SEL: [
    "a[href]", "button", "input:not([type=hidden])", "select", "textarea", "summary",
    "[role=button]", "[role=link]", "[role=checkbox]", "[role=radio]", "[role=tab]", "[role=menuitem]",
    "[role=menuitemcheckbox]", "[role=switch]", "[role=option]", "[role=combobox]", "[role=textbox]",
    "[role=searchbox]", "[role=slider]", "[contenteditable='']", "[contenteditable=true]", "[onclick]",
    "[tabindex]:not([tabindex='-1'])",
  ].join(","),

  clean(s, n) {
    return String(s || "").replace(/\s+/g, " ").trim().slice(0, n || 80);
  },

  visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0 && !el.closest("[aria-hidden=true],[inert]");
  },

  role(el) {
    const r = el.getAttribute("role");
    if (r) return r;
    const tag = el.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "button" || tag === "summary") return "button";
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "label") return "label";
    if (tag === "input") {
      const t = (el.getAttribute("type") || "text").toLowerCase();
      if (["submit", "button", "reset", "image"].includes(t)) return "button";
      if (["checkbox", "radio", "range", "file"].includes(t)) return t === "range" ? "slider" : t;
      if (t === "search") return "searchbox";
      return "textbox";
    }
    if (el.isContentEditable) return "textbox";
    return "clickable";
  },

  name(el) {
    const by = el.getAttribute("aria-labelledby");
    if (by) {
      const t = by.split(/\s+/).map((id) => document.getElementById(id)?.innerText || "").join(" ");
      if (t.trim()) return this.clean(t);
    }
    const label = el.getAttribute("aria-label") || (el.labels && el.labels[0] && el.labels[0].innerText);
    if (label) return this.clean(label);
    const tag = el.tagName.toLowerCase();
    const textual = tag === "input" || tag === "textarea" || tag === "select";
    const own = textual ? "" : el.innerText;
    return this.clean(own || el.getAttribute("placeholder") || el.getAttribute("title") || el.getAttribute("alt") ||
      (el.querySelector && el.querySelector("img[alt]")?.getAttribute("alt")) || el.getAttribute("name") || "");
  },

  describe(el) {
    if (!el) return "nothing";
    const id = el.id ? `#${el.id}` : "";
    const cls = typeof el.className === "string" && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join(".")}` : "";
    return `${el.tagName.toLowerCase()}${id}${cls} "${this.clean(el.innerText, 40)}"`;
  },

  snapshot() {
    const out = [];
    const seen = new Set();
    globalThis.__dx = [];
    let more = 0;
    for (const el of document.querySelectorAll(this.SEL)) {
      if (seen.has(el) || !this.visible(el)) continue;
      // a clickable inside a link or button is the same target: the outer one counts
      const outer = el.parentElement && el.parentElement.closest("a[href],button,[role=button],[role=link]");
      if (outer && seen.has(outer)) continue;
      seen.add(el);
      if (out.length >= this.MAX_EL) { more++; continue; }
      globalThis.__dx.push(el);
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute("type") || "").toLowerCase();
      const e = { ref: globalThis.__dx.length, role: this.role(el), name: this.name(el) };
      if ((tag === "input" && !["checkbox", "radio", "submit", "button", "reset", "image", "file"].includes(type)) || tag === "textarea") {
        e.value = type === "password" ? (el.value ? "••••" : "") : this.clean(el.value, 120);
      }
      if (tag === "select") e.value = this.clean(el.selectedOptions[0]?.innerText || "", 80);
      if (type === "checkbox" || type === "radio") e.checked = !!el.checked;
      if (el.getAttribute("aria-checked")) e.checked = el.getAttribute("aria-checked") === "true";
      if (el.getAttribute("aria-expanded")) e.expanded = el.getAttribute("aria-expanded") === "true";
      if (el.disabled || el.getAttribute("aria-disabled") === "true") e.disabled = true;
      if (tag === "a") e.href = this.clean(el.getAttribute("href"), 120);
      const r = el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) e.offscreen = true;
      out.push(e);
    }
    const headings = [...document.querySelectorAll("h1,h2,h3")]
      .filter((h) => this.visible(h)).slice(0, 30)
      .map((h) => `${h.tagName.toLowerCase()}: ${this.clean(h.innerText, 100)}`);
    const text = (document.body ? document.body.innerText : "").replace(/\n{3,}/g, "\n\n").trim();
    return {
      url: location.href,
      title: this.clean(document.title, 120),
      elements: out,
      more,
      headings,
      text: text.slice(0, this.MAX_TEXT),
      textMore: Math.max(0, text.length - this.MAX_TEXT),
      scroll: { y: Math.round(scrollY), height: Math.round(document.documentElement.scrollHeight), view: innerHeight },
    };
  },

  el(ref) {
    const el = globalThis.__dx && globalThis.__dx[ref - 1];
    if (!el) return { error: `no element [${ref}] in the last snapshot` };
    if (!el.isConnected) return { error: `[${ref}] is no longer on the page (it changed): take a new snapshot` };
    return { el };
  },

  // where to click: the centre of the element, scrolled into view, and whether something else covers it
  point(ref) {
    const got = this.el(ref);
    if (got.error) return got;
    const el = got.el;
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    const rects = [...el.getClientRects()].filter((r) => r.width >= 1 && r.height >= 1);
    const r = rects[0] || el.getBoundingClientRect();
    const x = Math.max(0, Math.min(innerWidth - 1, r.left + r.width / 2));
    const y = Math.max(0, Math.min(innerHeight - 1, r.top + r.height / 2));
    const top = document.elementFromPoint(x, y);
    const label = top && top.closest && top.closest("label");
    const ok = top && (top === el || el.contains(top) || top.contains(el) || (label && label.control === el));
    return { x, y, covered: ok ? null : this.describe(top), disabled: !!el.disabled };
  },

  // ready to type: focused, and its text selected when it is replaced
  focus(ref, clear) {
    const got = this.el(ref);
    if (got.error) return got;
    const el = got.el;
    const tag = el.tagName.toLowerCase();
    if (tag === "select") return { select: true };
    const type = (el.getAttribute("type") || "").toLowerCase();
    if (tag === "input" && ["checkbox", "radio", "submit", "button", "reset", "image", "file", "range"].includes(type)) {
      return { error: `[${ref}] is a ${type}, not a text field: use click` };
    }
    if (!(tag === "input" || tag === "textarea" || el.isContentEditable)) {
      return { error: `[${ref}] is not a text field (${this.describe(el)})` };
    }
    if (el.disabled || el.readOnly) return { error: `[${ref}] cannot be typed into (disabled or read-only)` };
    el.scrollIntoView({ block: "center", behavior: "instant" });
    el.focus();
    if (clear) {
      if (el.isContentEditable) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      } else if (typeof el.select === "function") {
        el.select();
      }
    } else if (!el.isContentEditable && typeof el.setSelectionRange === "function") {
      try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) { /* email/number fields */ }
    }
    return { focused: document.activeElement === el || el.contains(document.activeElement) };
  },

  // a <select>: the option by its text or value (the page sees input and change, as from a person)
  choose(ref, want) {
    const got = this.el(ref);
    if (got.error) return got;
    const el = got.el;
    const w = String(want).trim().toLowerCase();
    const opt = [...el.options].find((o) => o.value.toLowerCase() === w || this.clean(o.innerText, 200).toLowerCase() === w) ||
      [...el.options].find((o) => this.clean(o.innerText, 200).toLowerCase().includes(w));
    if (!opt) return { error: `[${ref}] has no option "${want}" (it has: ${[...el.options].map((o) => this.clean(o.innerText, 30)).slice(0, 20).join(", ")})` };
    el.value = opt.value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return { chose: this.clean(opt.innerText, 80) };
  },

  scrollTo(ref) {
    const got = this.el(ref);
    if (got.error) return got;
    got.el.scrollIntoView({ block: "center", behavior: "instant" });
    return { ok: true };
  },

  // the page by a step (the mouse wheel of the DevTools protocol waits on frames a window without a screen may not draw)
  scrollBy(dy) {
    const before = scrollY;
    scrollBy({ top: dy, behavior: "instant" });
    return { moved: Math.round(scrollY - before) };
  },

  url() {
    return location.href;
  },

  hasText(t) {
    return !!document.body && document.body.innerText.includes(t);
  },
};
true;
