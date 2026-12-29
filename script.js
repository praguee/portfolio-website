/* Parag Khalde, portfolio: page interactions. Plain JS, no dependencies.
   The 3D cluster in the hero lives in cluster.js. */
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
  var themeMeta = document.querySelector('meta[name="theme-color"]');
  var themeToggle = document.getElementById("themeToggle");
  function syncThemeColor() {
    var light = root.getAttribute("data-theme") === "light";
    if (themeMeta) themeMeta.setAttribute("content", light ? "#e9e9e4" : "#0f1011");
    if (themeToggle) themeToggle.setAttribute("aria-label", light ? "Switch to dark theme" : "Switch to light theme");
  }
  syncThemeColor();
  if (themeToggle) {
    themeToggle.addEventListener("click", function () {
      var next = root.getAttribute("data-theme") === "light" ? "dark" : "light";
      root.setAttribute("data-theme", next);
      try {
        localStorage.setItem("theme", next);
      } catch (e) {}
      syncThemeColor();
    });
  }

  /* ---------- Nav background once the page scrolls ---------- */
  var nav = document.getElementById("nav");
  var ticking = false;
  function onScroll() {
    ticking = false;
    nav.classList.toggle("is-scrolled", window.scrollY > 8);
  }
  window.addEventListener(
    "scroll",
    function () {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(onScroll);
      }
    },
    { passive: true }
  );
  onScroll();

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
      nav.classList.add("is-scrolled");
      var firstLink = mobileMenu.querySelector("a");
      if (firstLink) firstLink.focus({ preventScroll: true });
    } else {
      onScroll();
    }
  }
  if (menuToggle && mobileMenu) {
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
  }

  /* ---------- Active section in the nav ---------- */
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
    // "top" (the hero) and "contact" have no nav link, so reaching them clears the highlight.
    ["top", "work", "services", "experience", "about", "contact"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) sectionObserver.observe(el);
    });
  }

  /* ---------- Count-up for the result numbers ---------- */
  function countUp(el) {
    var target = parseFloat(el.getAttribute("data-count"));
    var decimals = parseInt(el.getAttribute("data-decimals") || "0", 10);
    if (isNaN(target) || reduceMotion) return;
    var start = null;
    var dur = 1200;
    el.textContent = (0).toFixed(decimals);
    function step(now) {
      if (start === null) start = now;
      var t = Math.min((now - start) / dur, 1);
      var eased = 1 - Math.pow(1 - t, 3);
      el.textContent = (target * eased).toFixed(decimals);
      if (t < 1) requestAnimationFrame(step);
      else el.textContent = target.toFixed(decimals);
    }
    requestAnimationFrame(step);
  }

  /* ---------- Reveal on scroll ---------- */
  var revealEls = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
  // Stagger siblings that share a parent (service cards, cases, jobs).
  revealEls.forEach(function (el) {
    var group = Array.prototype.filter.call(el.parentNode.children, function (c) {
      return c.hasAttribute("data-reveal");
    });
    var i = group.indexOf(el);
    if (group.length > 1 && i > 0) el.style.setProperty("--delay", Math.min(i, 5) * 0.07 + "s");
  });
  function reveal(el) {
    el.classList.add("is-visible");
    Array.prototype.forEach.call(el.querySelectorAll("[data-count]"), countUp);
  }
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
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 }
    );
    revealEls.forEach(function (el) {
      revealObserver.observe(el);
    });
  } else {
    revealEls.forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  /* ---------- Portrait tilts toward the pointer ---------- */
  if (finePointer && !reduceMotion) {
    Array.prototype.forEach.call(document.querySelectorAll("[data-tilt]"), function (frame) {
      frame.addEventListener("pointermove", function (e) {
        var r = frame.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        frame.style.setProperty("--ry", (x * 7).toFixed(2) + "deg");
        frame.style.setProperty("--rx", (-y * 7).toFixed(2) + "deg");
      });
      frame.addEventListener("pointerleave", function () {
        frame.style.setProperty("--ry", "0deg");
        frame.style.setProperty("--rx", "0deg");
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
      var label = copyBtn.querySelector("span");
      var done = function () {
        label.textContent = "Copied";
        showToast("Email address copied");
        setTimeout(function () {
          label.textContent = "Copy";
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

  /* ---------- Footer: year and Mumbai time ---------- */
  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  var clockEl = document.getElementById("clock");
  if (clockEl && window.Intl) {
    var fmt = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hour12: false });
    var tick = function () {
      clockEl.textContent = fmt.format(new Date());
    };
    tick();
    setInterval(tick, 30000);
  }

  // Everything above ran: the inline safety net in index.html can stand down.
  window.pkReady = true;
})();
