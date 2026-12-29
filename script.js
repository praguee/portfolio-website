/* Parag Khalde — portfolio interactions. Plain JS, no dependencies. */
(function () {
  "use strict";

  var root = document.documentElement;
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var finePointer = window.matchMedia("(pointer: fine)").matches;

  /* ---------- Hero entrance ---------- */
  requestAnimationFrame(function () {
    document.body.classList.add("is-loaded");
  });

  /* ---------- Theme ---------- */
  var themeToggle = document.getElementById("themeToggle");
  var themeMeta = document.querySelector('meta[name="theme-color"]');

  function applyTheme(theme) {
    root.setAttribute("data-theme", theme);
    if (themeMeta) themeMeta.setAttribute("content", theme === "dark" ? "#0b0c0b" : "#f3f1ea");
    themeToggle.setAttribute("aria-label", theme === "dark" ? "Switch to light theme" : "Switch to dark theme");
  }
  applyTheme(root.getAttribute("data-theme") || "dark");

  themeToggle.addEventListener("click", function () {
    var next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    applyTheme(next);
    try { localStorage.setItem("theme", next); } catch (e) {}
  });

  /* ---------- Nav: background on scroll ---------- */
  var nav = document.getElementById("nav");
  function onScroll() {
    nav.classList.toggle("is-scrolled", window.scrollY > 12);
  }
  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });

  /* ---------- Mobile menu ---------- */
  var menuToggle = document.getElementById("menuToggle");
  var mobileMenu = document.getElementById("mobileMenu");
  var behindMenu = [document.getElementById("main"), document.querySelector(".footer")];

  function setMenu(open) {
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    mobileMenu.hidden = !open;
    document.body.style.overflow = open ? "hidden" : "";
    // Keep keyboard and screen-reader focus inside the menu while it covers the page.
    behindMenu.forEach(function (el) {
      if (el) el.inert = open;
    });
    if (open) {
      var firstLink = mobileMenu.querySelector("a");
      if (firstLink) firstLink.focus({ preventScroll: true });
    }
  }
  menuToggle.addEventListener("click", function () {
    setMenu(menuToggle.getAttribute("aria-expanded") !== "true");
  });
  mobileMenu.addEventListener("click", function (e) {
    if (e.target.closest("a")) setMenu(false);
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && !mobileMenu.hidden) {
      setMenu(false);
      menuToggle.focus();
    }
  });
  window.addEventListener("resize", function () {
    if (window.innerWidth > 1100 && !mobileMenu.hidden) setMenu(false);
  });

  /* ---------- Active section in nav ---------- */
  var navLinks = Array.prototype.slice.call(document.querySelectorAll(".nav__links a"));
  if ("IntersectionObserver" in window) {
    var sectionObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          var id = entry.target.id;
          navLinks.forEach(function (a) {
            var on = a.getAttribute("href") === "#" + id;
            a.classList.toggle("is-active", on);
            if (on) a.setAttribute("aria-current", "true");
            else a.removeAttribute("aria-current");
          });
        });
      },
      { rootMargin: "-45% 0px -50% 0px" }
    );
    // "top" (the hero) has no nav link, so reaching it clears the highlight.
    ["top", "services", "work", "process", "experience", "about", "contact"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) sectionObserver.observe(el);
    });
  }

  /* ---------- Count-up numbers ---------- */
  function countUp(el) {
    var to = parseFloat(el.getAttribute("data-to"));
    var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
    if (reduceMotion || isNaN(to)) {
      el.textContent = isNaN(to) ? el.textContent : to.toFixed(decimals);
      return;
    }
    var start = null;
    var duration = 1400;
    function frame(ts) {
      if (start === null) start = ts;
      var p = Math.min((ts - start) / duration, 1);
      var eased = 1 - Math.pow(1 - p, 3);
      el.textContent = (to * eased).toFixed(decimals);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  /* ---------- Reveal on scroll ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));

  // Small stagger for siblings that share a parent (cards, steps, rows).
  revealEls.forEach(function (el) {
    var siblings = Array.prototype.filter.call(el.parentElement.children, function (c) {
      return c.hasAttribute("data-reveal");
    });
    var index = siblings.indexOf(el);
    if (index > 0) el.style.setProperty("--delay", Math.min(index * 0.07, 0.42) + "s");
  });

  function reveal(el) {
    el.classList.add("is-visible");
    Array.prototype.forEach.call(el.querySelectorAll(".count"), countUp);
  }

  // Everything in the hero is above the fold: show it on load, not on scroll.
  var heroReveals = revealEls.filter(function (el) {
    return el.closest(".hero");
  });
  revealEls = revealEls.filter(function (el) {
    return !el.closest(".hero");
  });
  heroReveals.forEach(function (el, i) {
    el.style.setProperty("--delay", 0.25 + i * 0.1 + "s");
    requestAnimationFrame(function () {
      reveal(el);
    });
  });

  if ("IntersectionObserver" in window && !reduceMotion) {
    var revealObserver = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            reveal(entry.target);
            revealObserver.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }
    );
    revealEls.forEach(function (el) {
      revealObserver.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  /* ---------- Status board: cluster nodes ---------- */
  var nodesWrap = document.getElementById("nodes");
  if (nodesWrap) {
    var nodes = [];
    for (var i = 0; i < 18; i++) {
      var n = document.createElement("span");
      if (Math.random() > 0.55) n.className = "on";
      nodesWrap.appendChild(n);
      nodes.push(n);
    }
    if (!reduceMotion) {
      var nodesTimer = null;
      var heroOnScreen = true;
      var tick = function () {
        var pick = nodes[Math.floor(Math.random() * nodes.length)];
        pick.classList.toggle("on");
      };
      var syncNodes = function () {
        var run = heroOnScreen && !document.hidden;
        if (run && !nodesTimer) nodesTimer = setInterval(tick, 420);
        if (!run && nodesTimer) {
          clearInterval(nodesTimer);
          nodesTimer = null;
        }
      };
      var heroEl = document.querySelector(".hero");
      if ("IntersectionObserver" in window && heroEl) {
        new IntersectionObserver(function (entries) {
          heroOnScreen = entries[0].isIntersecting;
          heroEl.classList.toggle("is-paused", !heroOnScreen);
          syncNodes();
        }).observe(heroEl);
      }
      document.addEventListener("visibilitychange", syncNodes);
      syncNodes();
    }
  }

  /* ---------- Cursor spotlight on cards ---------- */
  if (finePointer) {
    Array.prototype.forEach.call(document.querySelectorAll(".spot"), function (card) {
      card.addEventListener("pointermove", function (e) {
        var r = card.getBoundingClientRect();
        card.style.setProperty("--mx", e.clientX - r.left + "px");
        card.style.setProperty("--my", e.clientY - r.top + "px");
      });
    });
  }

  /* ---------- Magnetic buttons (subtle) ---------- */
  if (finePointer && !reduceMotion) {
    Array.prototype.forEach.call(document.querySelectorAll(".magnetic"), function (btn) {
      btn.addEventListener("pointermove", function (e) {
        var r = btn.getBoundingClientRect();
        var x = (e.clientX - (r.left + r.width / 2)) * 0.18;
        var y = (e.clientY - (r.top + r.height / 2)) * 0.28;
        btn.style.transform = "translate(" + x + "px," + y + "px)";
      });
      btn.addEventListener("pointerleave", function () {
        btn.style.transform = "";
      });
    });
  }

  /* ---------- Copy email ---------- */
  var toast = document.getElementById("toast");
  var toastTimer;
  function showToast(msg) {
    toast.textContent = msg;
    toast.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toast.classList.remove("is-visible");
    }, 2200);
  }

  var copyBtn = document.getElementById("copyEmail");
  if (copyBtn) {
    copyBtn.addEventListener("click", function () {
      var email = copyBtn.getAttribute("data-email");
      var done = function () {
        copyBtn.querySelector("span").textContent = "Copied";
        showToast("Email copied to clipboard");
        setTimeout(function () {
          copyBtn.querySelector("span").textContent = "Copy";
        }, 2200);
      };
      var fallback = function () {
        var ta = document.createElement("textarea");
        ta.value = email;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        var ok = false;
        try {
          ok = document.execCommand("copy");
        } catch (e) {}
        document.body.removeChild(ta);
        if (ok) done();
        else window.location.href = "mailto:" + email;
      };
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(email).then(done, fallback);
      } else {
        fallback();
      }
    });
  }

  /* ---------- Footer: year + Mumbai clock ---------- */
  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  var clockEl = document.getElementById("clock");
  if (clockEl && window.Intl) {
    var fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    var tick = function () {
      clockEl.textContent = fmt.format(new Date());
    };
    tick();
    setInterval(tick, 30000);
  }

  // Everything above ran: the inline safety net in index.html can stand down.
  window.pkReady = true;
})();
