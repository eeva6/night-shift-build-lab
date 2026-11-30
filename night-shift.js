/* Night Shift: shared header behavior on every page. The menu button, and large-text mode
   (the "Aa" button, the P key, or ?present=1 / #present on load). Large text carries to the
   next page through ?present=1 on internal links while it is on. */
(function () {
  var doc = document, root = doc.documentElement;

  // Menu button: opens the primary nav on narrow screens.
  var hdr = doc.getElementById("x-site");
  var mb = hdr && hdr.querySelector(".x-menu");
  if (mb) {
    mb.addEventListener("click", function () {
      var open = hdr.classList.toggle("is-open");
      mb.setAttribute("aria-expanded", open ? "true" : "false");
    });
    doc.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && hdr.classList.contains("is-open")) { hdr.classList.remove("is-open"); mb.setAttribute("aria-expanded", "false"); mb.focus(); }
    });
  }

  // Large text.
  var pbtn = doc.getElementById("x-present");
  function typing(t) {
    if (!t || t === doc.body) return false;
    if (t.isContentEditable) return true;
    return /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
  }
  var LINK = /^((?:https:\/\/eeva6\.github\.io\/night-shift-build-lab\/)?[a-z0-9_-]+\.html)(?:\?present=1)?(#.*)?$/i;
  function fixLinks() {
    var on = root.classList.contains("present");
    var links = doc.querySelectorAll("a[href]");
    for (var i = 0; i < links.length; i++) {
      var h = links[i].getAttribute("href") || "";
      var m = h.match(LINK);
      if (!m) continue;
      var nh = m[1] + (on ? "?present=1" : "") + (m[2] || "");
      if (nh !== h) links[i].setAttribute("href", nh);
    }
  }
  function setPresent(on) {
    root.classList.toggle("present", on);
    fixLinks();
    if (pbtn) {
      pbtn.setAttribute("aria-pressed", on ? "true" : "false");
      var s = pbtn.querySelector("span");
      if (s) s.textContent = on ? "Standard text" : "Large text";
    }
  }
  if (pbtn) pbtn.addEventListener("click", function () { setPresent(!root.classList.contains("present")); });
  doc.addEventListener("keydown", function (e) {
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || typing(e.target)) return;
    if (e.key !== "p" && e.key !== "P") return;
    e.preventDefault();
    setPresent(!root.classList.contains("present"));
  });
  if (/[?&]present=(1|true|on)(&|#|$)/.test(location.search) || /^#present$/.test(location.hash)) setPresent(true);

  // While large text is on, links to the site's other pages keep it on: rewrite on load,
  // after toggling (in setPresent), after late-built links, and once more on click.
  fixLinks();
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", fixLinks);
  window.addEventListener("load", fixLinks);
  setTimeout(fixLinks, 500);
  doc.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a[href]");
    if (!a) return;
    var h = a.getAttribute("href") || "";
    var m = h.match(LINK);
    if (!m) return;
    a.setAttribute("href", m[1] + (root.classList.contains("present") ? "?present=1" : "") + (m[2] || ""));
  }, true);
})();
