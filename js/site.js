/* ============================================================
   LUX DENTAL — site interactions
   Scroll orchestration · 3D progress · lobby video scrub ·
   reveals · nav · card tilt · counters · tweaks hooks
   ============================================================ */
(function () {
  "use strict";
  var doc = document, root = doc.documentElement;
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- preloader + 3D init ---------- */
  function hidePreload() {
    var p = doc.getElementById("preload");
    if (p) p.classList.add("done");
  }
  function startScene() {
    var cv = doc.getElementById("implant-canvas");
    if (cv && window.LuxScene && !window.LuxScene.ready) {
      try { window.LuxScene.init(cv); } catch (e) { console.warn("scene init failed:", e && e.message, e && e.stack); }
    }
  }
  // scripts run at end of body: DOM + THREE ready now
  startScene();
  setTimeout(hidePreload, 700);
  window.addEventListener("load", function () { startScene(); hidePreload(); });
  // safety: never trap behind preloader
  setTimeout(hidePreload, 3000);

  /* ---------- nav ---------- */
  var nav = doc.getElementById("nav");
  var burger = doc.getElementById("burger");
  var navLinks = doc.getElementById("navlinks");
  if (burger) burger.addEventListener("click", function () {
    navLinks.classList.toggle("open");
  });
  if (navLinks) navLinks.addEventListener("click", function (e) {
    if (e.target.tagName === "A") navLinks.classList.remove("open");
  });

  /* ---------- reveal on scroll ---------- */
  var io = new IntersectionObserver(function (entries) {
    entries.forEach(function (en) {
      if (en.isIntersecting) {
        en.target.classList.add("in");
        if (en.target.hasAttribute("data-count")) animateCount(en.target);
        io.unobserve(en.target);
      }
    });
  }, { threshold: 0.18, rootMargin: "0px 0px -8% 0px" });
  doc.querySelectorAll(".reveal, [data-count]").forEach(function (el) { io.observe(el); });

  /* ---------- counters ---------- */
  function animateCount(el) {
    var end = parseFloat(el.getAttribute("data-count"));
    var suffix = el.getAttribute("data-suffix") || "";
    var dec = (end % 1 !== 0) ? 1 : 0;
    var dur = 1500, t0 = performance.now();
    function tick(now) {
      var k = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - k, 3);
      el.textContent = (end * e).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + suffix;
      if (k < 1) requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }

  /* ---------- 3D section + lobby video scrub ---------- */
  var sceneSec = doc.getElementById("scene-sec");
  var steps = Array.prototype.slice.call(doc.querySelectorAll(".scene-steps .step"));
  var dots = Array.prototype.slice.call(doc.querySelectorAll(".step-progress i"));
  var lobbyVideo = doc.getElementById("lobby-video");
  // clinic lobby video is a simple muted autoplay loop (declared in HTML);
  // nudge play() in case the browser defers autoplay
  if (lobbyVideo) { var lp = lobbyVideo.play(); if (lp && lp.catch) lp.catch(function () {}); }

  function sectionProgress(sec) {
    var r = sec.getBoundingClientRect();
    var total = sec.offsetHeight - window.innerHeight;
    if (total <= 0) return 0;
    return Math.max(0, Math.min(1, -r.top / total));
  }
  function inView(sec) {
    var r = sec.getBoundingClientRect();
    return r.top < window.innerHeight && r.bottom > 0;
  }

  var curStep = -1;
  function updateScene() {
    if (sceneSec && window.LuxScene) {
      var act = inView(sceneSec);
      window.LuxScene.setActive(act);
      if (act) {
        var p = sectionProgress(sceneSec);
        window.LuxScene.setProgress(p);
        var s = p < 0.32 ? 0 : (p < 0.66 ? 1 : 2);
        if (s !== curStep) {
          curStep = s;
          steps.forEach(function (st, i) { st.classList.toggle("active", i === s); });
          dots.forEach(function (d, i) { d.classList.toggle("on", i <= s); });
        }
      }
    }
  }

  /* ---------- nav solidity + parallax bits ---------- */
  function updateChrome() {
    var y = window.pageYOffset || doc.documentElement.scrollTop;
    if (nav) nav.classList.toggle("solid", y > 60);
  }

  var ticking = false;
  function onScroll() {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(function () {
        updateChrome(); updateScene(); ticking = false;
      });
    }
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  // keep scene progress fresh even without scroll (e.g. after load)
  (function rafKeep() { updateScene(); requestAnimationFrame(rafKeep); })();
  updateChrome();

  /* ---------- card tilt (fine pointers only) ---------- */
  if (!coarse && !reduce) {
    doc.querySelectorAll("[data-tilt]").forEach(function (card) {
      card.addEventListener("mousemove", function (e) {
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width;
        var py = (e.clientY - r.top) / r.height;
        card.style.transform = "perspective(900px) rotateY(" + (px - 0.5) * 9 + "deg) rotateX(" + (0.5 - py) * 9 + "deg) translateY(-4px)";
        card.style.setProperty("--mx", (px * 100) + "%");
        card.style.setProperty("--my", (py * 100) + "%");
      });
      card.addEventListener("mouseleave", function () {
        card.style.transform = "";
      });
    });
  }

  /* ---------- tweaks API ---------- */
  var heroH1 = doc.getElementById("hero-h1");
  var headlines = {
    vidas: 'Transformamos vidas a trav\u00e9s de tu <em class="gold-text serif-it">sonrisa</em>',
    lujo: 'La odontolog\u00eda como una <em class="gold-text serif-it">experiencia de lujo</em>',
    confianza: 'Devolvemos la <em class="gold-text serif-it">seguridad</em> de sonre\u00edr'
  };
  window.LuxApply = {
    goldHue: function (h) {
      root.style.setProperty("--gold-h", h);
      if (window.LuxScene && window.LuxScene.setGoldHue) window.LuxScene.setGoldHue(h);
    },
    grain: function (on) { doc.body.classList.toggle("no-grain", !on); },
    spin: function (m) { if (window.LuxScene && window.LuxScene.setSpin) window.LuxScene.setSpin(m); },
    headline: function (key) { if (heroH1 && headlines[key]) heroH1.innerHTML = headlines[key]; }
  };
})();
