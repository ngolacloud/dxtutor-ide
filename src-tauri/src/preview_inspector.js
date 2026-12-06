/* dxtutor — o modo de design da pré-visualização (fase 9). Corre em TODAS as molduras da janela (o Tauri embrulha-o numa
   função: `js_init_script_on_all_frames`), antes dos scripts da página. Só acorda numa moldura FILHA DIRECTA da janela
   da app (a pré-visualização localhost): na própria app e nas molduras dentro da página não faz nada. Não publica nada
   na página (nenhuma variável global) e não dá nada à página: só responde à app, à origem que lhe falou, com o que a
   página já mostra — o elemento escolhido, o seletor, um excerto do HTML e os estilos calculados. O que a página diz é
   da página: a app trata-o como texto não verificado (limites, escape, redacção antes de um modelo). */
if (window.top === window || window.parent !== window.top) return;

var TAG = "dxtutor-design";
/* as referências tiram-se já, antes dos scripts da página (que podiam substituí-las) */
var doc = window.document;
var app = window.parent;
var on = window.addEventListener.bind(window);
var off = window.removeEventListener.bind(window);
var getStyle = window.getComputedStyle.bind(window);
/* a resposta vai só para a janela da app (`window.parent` é a de topo); a origem dela pode ser um esquema próprio
   (`tauri://localhost`), que o `postMessage` não sabe nomear: aí o destino é `*` — o destinatário é o mesmo */
var post = function (msg, origin) {
  try { app.postMessage(msg, /^https?:\/\//.test(origin) ? origin : "*"); } catch (e) { /* a app foi-se */ }
};
var armedBy = null;
var host = null, box = null, label = null, current = null;

var clip = function (s, n) {
  s = String(s == null ? "" : s);
  return s.length > n ? s.slice(0, n) + "…" : s;
};

var ident = function (s) {
  return /^[A-Za-z_][A-Za-z0-9_-]*$/.test(s) ? s : null;
};

/* um seletor que a pessoa (e o agente) lê: o id quando é único, senão o caminho com classes e :nth-of-type */
function selectorOf(el) {
  var parts = [];
  var node = el;
  while (node && node.nodeType === 1 && parts.length < 7) {
    var tag = node.localName;
    if (node.id && ident(node.id) && doc.querySelectorAll("#" + node.id).length === 1) {
      parts.unshift("#" + node.id);
      break;
    }
    if (tag === "html" || tag === "body") {
      parts.unshift(tag);
      break;
    }
    var part = tag;
    var classes = [];
    for (var i = 0; i < node.classList.length && classes.length < 2; i++) {
      var c = node.classList[i];
      if (ident(c) && !/\d{3,}|^css-|^sc-|^_/.test(c)) classes.push(c);
    }
    if (classes.length) part += "." + classes.join(".");
    var parent = node.parentElement;
    if (parent) {
      var same = 0, index = 0;
      for (var k = 0; k < parent.children.length; k++) {
        var sib = parent.children[k];
        if (sib.localName === tag) {
          same++;
          if (sib === node) index = same;
        }
      }
      if (same > 1) part += ":nth-of-type(" + index + ")";
    }
    parts.unshift(part);
    node = parent;
  }
  return parts.join(" > ");
}

/* de onde vem o elemento, quando o framework o diz em desenvolvimento (React < 19, Vue, Svelte) */
function sourceOf(el) {
  try {
    for (var node = el; node && node.nodeType === 1; node = node.parentElement) {
      var keys = Object.keys(node);
      for (var i = 0; i < keys.length; i++) {
        if (keys[i].indexOf("__reactFiber$") === 0) {
          for (var f = node[keys[i]]; f; f = f._debugOwner || f.return) {
            var s = f._debugSource;
            if (s && s.fileName) return { file: String(s.fileName), line: Number(s.lineNumber) || 0 };
          }
        }
      }
      var v = node.__vueParentComponent;
      if (v && v.type && v.type.__file) return { file: String(v.type.__file), line: 0 };
      var m = node.__svelte_meta;
      if (m && m.loc && m.loc.file) return { file: String(m.loc.file), line: (Number(m.loc.line) || 0) + 1 };
    }
  } catch (e) { /* um getter da página que falha não pára a escolha */ }
  return null;
}

/* o HTML do elemento sem os valores dos campos escondidos e de palavra-passe (um token CSRF, uma sessão) */
function htmlOf(el) {
  var copy = el.cloneNode(true);
  var hide = function (n) {
    var t = (n.getAttribute("type") || "").toLowerCase();
    if (n.localName === "input" && (t === "password" || t === "hidden")) n.removeAttribute("value");
  };
  hide(copy);
  var inner = copy.querySelectorAll ? copy.querySelectorAll("input") : [];
  for (var i = 0; i < inner.length; i++) hide(inner[i]);
  return copy.outerHTML;
}

var STYLES = ["display", "position", "width", "height", "margin", "padding", "color", "background-color",
  "font-family", "font-size", "font-weight", "line-height", "text-align", "border", "border-radius", "box-shadow",
  "gap", "flex-direction", "justify-content", "align-items", "grid-template-columns", "opacity", "z-index", "overflow"];

function describe(el) {
  var r = el.getBoundingClientRect();
  var cs = getStyle(el);
  var styles = {};
  for (var i = 0; i < STYLES.length; i++) {
    var v = cs.getPropertyValue(STYLES[i]);
    if (v) styles[STYLES[i]] = clip(v, 160);
  }
  var attrs = {};
  ["id", "role", "aria-label", "name", "type", "data-testid", "href", "alt", "placeholder"].forEach(function (a) {
    var v = el.getAttribute(a);
    if (v != null) attrs[a] = clip(v, 200);
  });
  return {
    selector: clip(selectorOf(el), 400),
    tag: el.localName,
    classes: Array.prototype.slice.call(el.classList, 0, 8).map(function (c) { return clip(c, 60); }),
    attrs: attrs,
    text: clip((el.innerText || el.textContent || "").replace(/\s+/g, " ").trim(), 200),
    html: clip(htmlOf(el), 3000),
    rect: { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) },
    styles: styles,
    source: sourceOf(el),
    page: clip(window.location.origin + window.location.pathname, 300),
    title: clip(doc.title, 120),
  };
}

/* o destaque: uma caixa numa raiz de sombra FECHADA (a página não a estiliza nem a lê), sem receber o rato */
function overlay() {
  if (host && host.isConnected) return;
  host = doc.createElement("dxtutor-design");
  host.style.cssText = "all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647";
  var root = host.attachShadow({ mode: "closed" });
  box = doc.createElement("div");
  box.style.cssText = "position:fixed;border:2px solid #4c8dff;background:rgba(76,141,255,.12);border-radius:2px;display:none;box-sizing:border-box";
  label = doc.createElement("div");
  label.style.cssText = "position:fixed;font:12px/1.4 ui-monospace,monospace;color:#fff;background:#1f5fd6;padding:1px 6px;border-radius:3px;white-space:nowrap;display:none";
  root.appendChild(box);
  root.appendChild(label);
  (doc.documentElement || doc).appendChild(host);
}

function paint(el) {
  if (!box) return;
  var r = el.getBoundingClientRect();
  box.style.display = label.style.display = "block";
  box.style.left = r.left + "px";
  box.style.top = r.top + "px";
  box.style.width = r.width + "px";
  box.style.height = r.height + "px";
  var cls = el.classList.length ? "." + Array.prototype.slice.call(el.classList, 0, 2).join(".") : "";
  label.textContent = el.localName + cls + "  " + Math.round(r.width) + "×" + Math.round(r.height);
  label.style.left = Math.max(0, r.left) + "px";
  label.style.top = (r.top > 22 ? r.top - 20 : r.bottom + 2) + "px";
}

var target = function (e) {
  var el = e.target;
  return el && el.nodeType === 1 && el !== host ? el : null;
};

function onMove(e) {
  var el = target(e);
  if (!el || el === current) return;
  current = el;
  paint(el);
}

function swallow(e) {
  e.preventDefault();
  e.stopImmediatePropagation();
}

function onClick(e) {
  swallow(e);
  var el = target(e) || current;
  var origin = armedBy;
  disarm();
  if (el && origin) post({ type: TAG, kind: "pick", element: describe(el) }, origin);
}

function onKey(e) {
  if (e.key !== "Escape") return;
  swallow(e);
  var origin = armedBy;
  disarm();
  if (origin) post({ type: TAG, kind: "cancel" }, origin);
}

var PRESS = ["mousedown", "mouseup", "pointerdown", "pointerup", "dblclick", "contextmenu", "auxclick"];

function arm(origin) {
  if (armedBy) { armedBy = origin; return; }
  armedBy = origin;
  overlay();
  on("mousemove", onMove, true);
  on("click", onClick, true);
  on("keydown", onKey, true);
  for (var i = 0; i < PRESS.length; i++) on(PRESS[i], swallow, true);
}

function disarm() {
  armedBy = null;
  current = null;
  off("mousemove", onMove, true);
  off("click", onClick, true);
  off("keydown", onKey, true);
  for (var i = 0; i < PRESS.length; i++) off(PRESS[i], swallow, true);
  if (host) host.remove();
  host = box = label = null;
}

on("message", function (e) {
  if (e.source !== app) return;
  var d = e.data;
  if (!d || d.type !== TAG) return;
  if (d.cmd === "hello") post({ type: TAG, kind: "ready", v: 1 }, e.origin);
  else if (d.cmd === "arm") arm(e.origin);
  else if (d.cmd === "disarm") disarm();
});
