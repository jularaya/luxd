/* ============================================================
   LUX DENTAL — 3D implant scene · cinematic edition
   Physically-based titanium + translucent ceramic crown,
   studio lighting, reflective podium, contact shadow and
   UnrealBloom post-processing. Scroll-driven assembly.
   Exposes window.LuxScene
   ============================================================ */
(function () {
  if (typeof THREE === "undefined") { console.warn("THREE not loaded"); return; }

  var renderer, scene, camera, group, crown, motes, clock, composer, bloom;
  var canvas, container;
  var progress = 0, active = false, ready = false, spinMult = 1;
  var goldMat, titaniumMat, ceramicMat, floorMat;
  var raf = null;

  function hslToHex(h, s, l) {
    s /= 100; l /= 100;
    var k = function (n) { return (n + h / 30) % 12; };
    var a = s * Math.min(l, 1 - l);
    var f = function (n) { return l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))); };
    return new THREE.Color(f(0), f(8), f(4));
  }
  function readGoldHue() {
    var v = getComputedStyle(document.documentElement).getPropertyValue("--gold-h");
    var n = parseFloat(v); return isNaN(n) ? 41 : n;
  }

  /* ---- richer studio environment: soft boxes read as streaks on metal ---- */
  function buildEnv() {
    var c = document.createElement("canvas");
    c.width = 1024; c.height = 512;
    var x = c.getContext("2d");
    x.fillStyle = "#070605"; x.fillRect(0, 0, 1024, 512);
    function soft(cx, cy, w, h, col) {
      var g = x.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h));
      g.addColorStop(0, col); g.addColorStop(1, "rgba(0,0,0,0)");
      x.save(); x.translate(cx, cy); x.scale(w / Math.max(w, h), h / Math.max(w, h));
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, Math.max(w, h), 0, 7); x.fill(); x.restore();
    }
    // crisp vertical softboxes (these become the elegant reflection streaks)
    function box(cx, w, top, bot, col) {
      var g = x.createLinearGradient(cx - w, 0, cx + w, 0);
      g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(.5, col); g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g; x.fillRect(cx - w, top, w * 2, bot - top);
    }
    soft(330, 150, 360, 240, "rgba(255,246,228,0.95)");   // warm key
    soft(820, 230, 300, 260, "rgba(236,198,120,0.85)");   // gold
    soft(120, 380, 260, 220, "rgba(74,116,168,0.5)");     // cool rim
    box(250, 26, 60, 470, "rgba(255,250,240,0.9)");       // bright streak
    box(700, 18, 90, 440, "rgba(255,228,180,0.8)");       // gold streak
    box(900, 30, 40, 480, "rgba(255,252,246,0.7)");
    // horizon glow
    var lg = x.createLinearGradient(0, 250, 0, 300);
    lg.addColorStop(0, "rgba(0,0,0,0)"); lg.addColorStop(.5, "rgba(255,236,206,0.5)"); lg.addColorStop(1, "rgba(0,0,0,0)");
    x.fillStyle = lg; x.fillRect(0, 250, 1024, 50);

    var tex = new THREE.CanvasTexture(c);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    var pmrem = new THREE.PMREMGenerator(renderer);
    var env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose(); tex.dispose();
    return env;
  }

  function helixCurve(yTop, yBot, rTop, rBot, turns, samples) {
    var pts = [];
    for (var i = 0; i <= samples; i++) {
      var t = i / samples, ang = t * Math.PI * 2 * turns;
      var y = yTop + (yBot - yTop) * t, r = rTop + (rBot - rTop) * t;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
    }
    return new THREE.CatmullRomCurve3(pts);
  }

  function buildImplant(hue) {
    var g = new THREE.Group();

    titaniumMat = new THREE.MeshPhysicalMaterial({
      color: 0xcdd2d8, metalness: 1.0, roughness: 0.26,
      clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 1.55
    });
    goldMat = new THREE.MeshPhysicalMaterial({
      color: hslToHex(hue, 62, 56), metalness: 1.0, roughness: 0.17,
      clearcoat: 0.8, clearcoatRoughness: 0.12, envMapIntensity: 1.85
    });
    ceramicMat = new THREE.MeshPhysicalMaterial({
      color: 0xece4d4, metalness: 0.0, roughness: 0.16,
      clearcoat: 1.0, clearcoatRoughness: 0.09, envMapIntensity: 0.85,
      transmission: 0.16, thickness: 0.6, ior: 1.6,
      attenuationColor: new THREE.Color(0xffe9cf), attenuationDistance: 1.2,
      sheen: 0.7, sheenColor: new THREE.Color(0xffeedd), sheenRoughness: 0.6,
      specularIntensity: 0.9
    });

    // screw post (tapered) + rounded tip
    var post = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.11, 1.9, 80), titaniumMat);
    post.position.y = -1.45; g.add(post);
    var tip = new THREE.Mesh(new THREE.SphereGeometry(0.115, 48, 32, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), titaniumMat);
    tip.position.y = -2.40; g.add(tip);

    // threads
    var helix = helixCurve(-0.62, -2.34, 0.31, 0.135, 12, 700);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(helix, 700, 0.046, 16, false), titaniumMat));

    // abutment
    var abut = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.30, 0.5, 80), titaniumMat);
    abut.position.y = -0.25; g.add(abut);
    var seat = new THREE.Mesh(new THREE.CylinderGeometry(0.20, 0.25, 0.12, 80), titaniumMat);
    seat.position.y = 0.04; g.add(seat);

    // gold junction
    var band = new THREE.Mesh(new THREE.CylinderGeometry(0.315, 0.315, 0.12, 80), goldMat);
    band.position.y = -0.55; g.add(band);
    var ring = new THREE.Mesh(new THREE.TorusGeometry(0.27, 0.034, 24, 80), goldMat);
    ring.position.y = 0.02; ring.rotation.x = Math.PI / 2; g.add(ring);

    // tooth-shaped crown (lathe) with cervical neck, cusps + elliptical section
    var profile = [
      [0.255, 0.00], [0.215, 0.07], [0.27, 0.18], [0.36, 0.32],
      [0.435, 0.48], [0.465, 0.62], [0.45, 0.78], [0.405, 0.93],
      [0.33, 1.06], [0.235, 1.16], [0.14, 1.235], [0.06, 1.275], [0.0, 1.285]
    ].map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    var cg = new THREE.LatheGeometry(profile, 120);
    var pos = cg.attributes.position;
    for (var vi = 0; vi < pos.count; vi++) {
      var vx = pos.getX(vi), vy = pos.getY(vi), vz = pos.getZ(vi);
      var th = Math.atan2(vz, vx);
      // occlusal cusps + central fissure on the top third
      if (vy > 0.78) {
        var k = Math.min(1, (vy - 0.78) / 0.5);
        var cusp = 1 + (0.10 * Math.cos(2 * th) + 0.045 * Math.cos(4 * th)) * k;
        vx *= cusp; vz *= cusp;
      }
      // elliptical cross-section: wider mesiodistal (x), narrower buccolingual (z)
      vz *= 0.80;
      pos.setX(vi, vx); pos.setZ(vi, vz);
    }
    cg.computeVertexNormals();
    crown = new THREE.Mesh(cg, ceramicMat);
    crown.position.y = 0.06; g.add(crown);

    // ceramic crown margin (shoulder ring at the cervical line)
    var margin = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.028, 20, 90), ceramicMat);
    margin.position.y = 0.07; margin.rotation.x = Math.PI / 2; margin.scale.z = 0.82;
    crown.add(margin);

    g.position.y = 0.5; g.rotation.x = -0.1;
    return g;
  }

  function buildPodium() {
    var grp = new THREE.Group();
    // reflective dark floor disc
    floorMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0a09, metalness: 0.85, roughness: 0.42, envMapIntensity: 0.8
    });
    var floor = new THREE.Mesh(new THREE.CircleGeometry(7, 96), floorMat);
    floor.rotation.x = -Math.PI / 2; floor.position.y = -2.62; grp.add(floor);

    // soft contact shadow (radial gradient sprite)
    var sc = document.createElement("canvas"); sc.width = sc.height = 256;
    var sx = sc.getContext("2d");
    var rg = sx.createRadialGradient(128, 128, 0, 128, 128, 128);
    rg.addColorStop(0, "rgba(0,0,0,0.7)"); rg.addColorStop(0.5, "rgba(0,0,0,0.32)"); rg.addColorStop(1, "rgba(0,0,0,0)");
    sx.fillStyle = rg; sx.fillRect(0, 0, 256, 256);
    var shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(3.4, 3.4),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -2.6; grp.add(shadow);
    return grp;
  }

  function buildMotes(hue) {
    var n = 220, pos = new Float32Array(n * 3);
    for (var i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 9;
      pos[i * 3 + 1] = (Math.random() - 0.5) * 8;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 6 - 1;
    }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    var mat = new THREE.PointsMaterial({
      color: hslToHex(hue, 72, 70), size: 0.026, transparent: true,
      opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending
    });
    return new THREE.Points(geo, mat);
  }

  function init(cv) {
    canvas = cv; container = cv.parentElement;
    var w = container.clientWidth, h = container.clientHeight;

    renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 100);
    camera.position.set(0, 0.3, 8); camera.lookAt(0, 0.15, 0);

    scene.environment = buildEnv();

    scene.add(new THREE.AmbientLight(0x2c2418, 0.45));
    var key = new THREE.DirectionalLight(0xfff4de, 1.35); key.position.set(4, 6, 6); scene.add(key);
    var rim = new THREE.DirectionalLight(0xffcf86, 2.1); rim.position.set(-5, 2.5, -4); scene.add(rim);
    var fill = new THREE.DirectionalLight(0x5f86b0, 0.55); fill.position.set(-3, -1.5, 4); scene.add(fill);
    var top = new THREE.PointLight(0xffe6b0, 0.8, 20); top.position.set(0, 3.4, 2.5); scene.add(top);
    var spark = new THREE.PointLight(0xfff2da, 0.6, 12); spark.position.set(1.5, 0.5, 3); scene.add(spark);

    var hue = readGoldHue();
    group = buildImplant(hue); scene.add(group);
    scene.add(buildPodium());
    motes = buildMotes(hue); scene.add(motes);

    // post-processing: UnrealBloom for the cinematic glow
    try {
      if (THREE.EffectComposer && THREE.RenderPass && THREE.UnrealBloomPass) {
        composer = new THREE.EffectComposer(renderer);
        composer.addPass(new THREE.RenderPass(scene, camera));
        bloom = new THREE.UnrealBloomPass(new THREE.Vector2(w, h), 0.3, 0.55, 0.9);
        composer.addPass(bloom);
        composer.setSize(w, h);
        composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      }
    } catch (e) { composer = null; console.warn("bloom unavailable", e && e.message); }

    clock = new THREE.Clock();
    ready = true;
    window.addEventListener("resize", onResize);
    onResize(); setProgress(0); loop();
  }

  function onResize() {
    if (!ready) return;
    var w = container.clientWidth, h = container.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer) composer.setSize(w, h);
    if (bloom) bloom.setSize(w, h);
    if (group) group.position.x = (w / h) > 1.05 ? 1.45 : 0;
  }

  function easeInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function map(v, a, b) { return clamp01((v - a) / (b - a)); }

  function setProgress(p) {
    progress = clamp01(p);
    if (!ready) return;
    var seat = easeInOut(map(progress, 0.05, 0.5));
    crown.position.y = 0.06 + (1 - seat) * 1.95;
    crown.material.envMapIntensity = 0.7 + seat * 0.35;
    group.rotation.x = -0.1 - map(progress, 0.45, 1) * 0.24;
    camera.position.z = 8 - easeInOut(progress) * 1.6;
    camera.position.y = 0.3 + progress * 0.1;
    camera.lookAt((group ? group.position.x * 0.5 : 0), 0.15 - progress * 0.08, 0);
  }

  function loop() {
    raf = requestAnimationFrame(loop);
    if (!ready || !active) return;
    var t = clock.getElapsedTime();
    group.rotation.y = t * 0.26 * spinMult + progress * Math.PI * 2.0;
    group.position.y = 0.5 + Math.sin(t * 0.7) * 0.045;        // gentle float
    if (motes) { motes.rotation.y = t * 0.035; motes.position.y = Math.sin(t * 0.3) * 0.15; }
    if (composer) composer.render(); else renderer.render(scene, camera);
  }

  function setActive(v) { active = !!v; if (active && ready) clock.getDelta(); }
  function setSpin(m) { spinMult = m; }
  function setGoldHue(h) {
    if (!ready) return;
    if (goldMat) goldMat.color = hslToHex(h, 62, 56);
    if (motes) motes.material.color = hslToHex(h, 72, 70);
  }

  window.LuxScene = {
    init: init, setProgress: setProgress, setActive: setActive,
    setGoldHue: setGoldHue, setSpin: setSpin,
    get ready() { return ready; }
  };
})();
