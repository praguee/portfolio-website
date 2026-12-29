/* The hero's 3D Postgres cluster: three database nodes behind a connection pooler.
   Click (or tap) a node to take it down and watch the cluster recover.
   Plain WebGL 1, no libraries. The drill itself runs without WebGL too, so the
   buttons and the status panel work everywhere. */
(function () {
  "use strict";

  var stage = document.getElementById("cluster");
  if (!stage) return;

  var root = document.documentElement;
  var canvas = stage.querySelector(".cluster__canvas");
  var tagEls = Array.prototype.slice.call(stage.querySelectorAll(".node-tag[data-node]"));
  var poolerTag = stage.querySelector(".node-tag--pooler");
  var el = {
    status: document.getElementById("clusterStatus"),
    primary: document.getElementById("clusterPrimary"),
    writes: document.getElementById("clusterWrites"),
    clock: document.getElementById("clusterClock"),
    log: document.getElementById("clusterLog"),
    pause: document.getElementById("clusterPause"),
    nav: document.getElementById("navStatus")
  };

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var coarse = window.matchMedia("(pointer: coarse)").matches;
  var verb = coarse ? "Tap" : "Click";

  /* ---------- Scene layout (world units, y up, slab top at y = 0) ---------- */
  var PLATES = 4, PLATE_H = 0.3, PLATE_GAP = 0.05, TOWER_W = 0.9, TOWER_D = 0.9;
  var TOWER_H = PLATES * PLATE_H + (PLATES - 1) * PLATE_GAP;
  var CAP_H = 0.08;
  var SLAB = { w: 5.6, h: 0.24, d: 4.1 };
  var POOLER = { x: 0, z: 1.2, w: 1.4, h: 0.32, d: 0.6 };

  var nodes = [
    { name: "db-1", x: -1.75, z: -0.35 },
    { name: "db-2", x: 0, z: -0.95 },
    { name: "db-3", x: 1.75, z: -0.35 }
  ].map(function (n, i) {
    n.i = i;
    n.role = i === 0 ? "primary" : "replica";
    n.state = "up"; // up | down | rebuilding
    n.downAt = -1; // sim time it went down
    n.buildAt = -1; // sim time rebuild started
    n.tint = 0; // 0 healthy .. 1 failed look
    n.hover = 0;
    n.repl = i === 0 ? 0 : 1; // replication stream level into this node
    return n;
  });

  var primary = 0;
  var writes = 1; // write stream level, pooler -> primary
  var writesOn = true;
  var cap = { on: 0, from: 0, to: 0, t0: -1, dur: 1.4 }; // the primary marker: where it rests, and its flight
  var drill = null; // the running drill, if any
  var outage = { start: -1, last: -1 };
  var clock = 0; // drill time, seconds (always advances while a drill runs)
  var motionT = 0; // decorative time (LED flicker, data particles), frozen when paused
  var paused = reduceMotion;
  var raf = 0, last = 0, visible = true; // render loop state

  /* ---------- Drill logic: works with or without the renderer ---------- */
  function say(msg) {
    if (el.log) el.log.textContent = msg;
  }
  function setStatus(text, state) {
    if (el.status) {
      el.status.textContent = text;
      el.status.setAttribute("data-state", state);
    }
    if (el.nav) {
      el.nav.setAttribute("data-state", state);
      var t = el.nav.querySelector(".nav-status__text");
      if (t) t.textContent = state === "ok" ? "pg-main healthy" : "pg-main " + text;
    }
  }
  function setWrites(on) {
    writesOn = on;
    if (el.writes) {
      el.writes.textContent = on ? "accepted" : "paused";
      el.writes.setAttribute("data-state", on ? "ok" : "alert");
    }
  }
  function syncTags() {
    tagEls.forEach(function (tag, i) {
      var n = nodes[i];
      var role = n.state === "down" ? "down" : n.state === "rebuilding" ? "rebuilding" : n.role;
      tag.setAttribute("data-state", role);
      tag.querySelector(".node-tag__role").textContent = role;
      var canBreak = n.state === "up";
      tag.setAttribute("aria-disabled", canBreak ? "false" : "true");
      tag.setAttribute("aria-label", canBreak ? n.name + " " + role + ", take it down" : n.name + " " + role);
    });
    if (el.primary) el.primary.textContent = primary >= 0 ? nodes[primary].name : "none";
    if (R && R.measure) R.measure();
  }

  function runDrill(steps) {
    drill = { t: 0, steps: steps.map(function (s) { return { at: s[0], fn: s[1], done: false }; }) };
    stage.classList.add("is-drilling");
    kick();
  }

  function breakNode(i) {
    var n = nodes[i];
    if (!n || n.state !== "up") return;
    if (drill) {
      say("One failure at a time. Let the cluster finish recovering first.");
      return;
    }
    if (i === primary) breakPrimary(i);
    else breakReplica(i);
  }

  function goDown(n) {
    n.state = "down";
    n.downAt = clock;
    syncTags();
  }
  function rebuild(n) {
    n.state = "rebuilding";
    n.buildAt = clock;
    syncTags();
  }
  function rejoin(n) {
    n.state = "up";
    n.role = "replica";
    n.buildAt = -1;
    syncTags();
  }

  function breakPrimary(i) {
    var n = nodes[i];
    var next = nodes[(i + 1) % 3].state === "up" ? (i + 1) % 3 : (i + 2) % 3;
    var m = nodes[next];
    runDrill([
      [0, function () {
        goDown(n);
        setWrites(false);
        outage.start = clock;
        setStatus("primary down", "alert");
        say(n.name + " just died. It was the primary, so writes stop for a moment.");
      }],
      [1.2, function () {
        say("Health checks fail. " + m.name + " has the newest copy of the data, so it gets promoted.");
      }],
      [2.0, function () {
        cap.from = cap.on;
        cap.to = next;
        cap.t0 = clock;
        m.role = "promoting";
        setStatus("promoting " + m.name, "warn");
        syncTags();
      }],
      [4.5, function () {
        primary = next;
        m.role = "primary";
        n.role = "replica";
        setWrites(true);
        outage.last = 4.5;
        outage.start = -1;
        setStatus("recovering", "warn");
        say("Writes are back on " + m.name + " after 4.5 seconds, with no data lost. That's the time from my own failover drill.");
        syncTags();
      }],
      [6.0, function () {
        rebuild(n);
        say("Meanwhile " + n.name + " is rebuilt and comes back as a replica.");
      }],
      [7.8, function () {
        rejoin(n);
        setStatus("healthy", "ok");
        say(n.name + " has caught up. The cluster is healthy again. " + verb + " another node if you like.");
      }]
    ]);
  }

  function breakReplica(i) {
    var n = nodes[i];
    runDrill([
      [0, function () {
        goDown(n);
        setStatus("replica down", "warn");
        say(n.name + " is down. It was a replica, so the primary keeps taking writes and users notice nothing.");
      }],
      [1.6, function () {
        rebuild(n);
        setStatus("rebuilding " + n.name, "warn");
      }],
      [3.4, function () {
        rejoin(n);
        setStatus("healthy", "ok");
        say(n.name + " was rebuilt from the primary and caught up. Downtime: none. Now try the primary.");
      }]
    ]);
  }

  function stepDrill(dt) {
    if (!drill) return;
    drill.t += dt;
    var pending = 0;
    drill.steps.forEach(function (s) {
      if (!s.done && s.at <= drill.t) {
        s.done = true;
        s.fn();
      }
      if (!s.done) pending++;
    });
    if (!pending) {
      drill = null;
      stage.classList.remove("is-drilling");
    }
  }

  function updateClock() {
    if (!el.clock) return;
    if (outage.start >= 0) el.clock.textContent = Math.min(clock - outage.start, 4.5).toFixed(1) + " s";
    else if (outage.last >= 0) el.clock.textContent = outage.last.toFixed(1) + " s";
  }

  tagEls.forEach(function (tag, i) {
    tag.addEventListener("click", function () {
      breakNode(i);
    });
  });

  /* ---------- Renderer ---------- */
  var gl = null;
  try {
    gl = canvas && canvas.getContext("webgl", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "low-power" });
  } catch (e) {
    gl = null;
  }

  // Build the scene once the page is idle, so it never competes with the first paint.
  var R = null;
  function startRenderer() {
    R = gl ? initRenderer() : null;
    stage.classList.add(R ? "has-webgl" : "no-webgl");
    kick();
  }
  if (window.requestIdleCallback) window.requestIdleCallback(startRenderer, { timeout: 700 });
  else setTimeout(startRenderer, 150);

  say(verb + " a database to take it down.");
  syncTags();

  /* ---------- Main loop ---------- */
  function wantsFrames() {
    if (!visible || document.hidden) return false;
    return !!drill || (!!R && (!paused || R.busy()));
  }
  function frame(now) {
    raf = 0;
    var dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    clock += dt;
    if (!paused) motionT += dt;
    stepDrill(dt);
    updateClock();
    if (R) R.draw(dt);
    if (wantsFrames()) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() {
    if (!raf) raf = requestAnimationFrame(frame);
  }

  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) {
      visible = entries[0].isIntersecting;
      if (visible) kick();
    }).observe(stage);
  }
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) kick();
  });

  if (el.pause) {
    var syncPause = function () {
      el.pause.setAttribute("aria-pressed", String(paused));
      el.pause.querySelector("span").textContent = paused ? "Play motion" : "Pause motion";
    };
    syncPause();
    el.pause.addEventListener("click", function () {
      paused = !paused;
      syncPause();
      kick();
    });
  }

  kick();

  /* ======================================================================= */
  function initRenderer() {
    var deriv = gl.getExtension("OES_standard_derivatives");
    var head = (deriv ? "#extension GL_OES_standard_derivatives : enable\n#define HAS_DERIV 1\n" : "") +
      "#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n";

    var SOLID_VS = [
      "attribute vec3 aPos;",
      "attribute vec3 aNrm;",
      "uniform mat4 uVP;",
      "uniform mat4 uModel;",
      "varying vec3 vObj;",
      "varying vec3 vNO;",
      "varying vec3 vW;",
      "varying vec3 vN;",
      "void main() {",
      "  vec4 w = uModel * vec4(aPos, 1.0);",
      "  vW = w.xyz;",
      "  vN = (uModel * vec4(aNrm, 0.0)).xyz;",
      "  vObj = aPos;",
      "  vNO = aNrm;",
      "  gl_Position = uVP * w;",
      "}"
    ].join("\n");

    var SOLID_FS = head + [
      "uniform vec3 uBase;",
      "uniform vec3 uEye;",
      "uniform vec3 uSky;",
      "uniform vec3 uGround;",
      "uniform vec3 uKeyCol;",
      "uniform vec3 uKeyDir;",
      "uniform vec3 uFog;",
      "uniform vec2 uFogRange;",
      "uniform vec3 uHalf;",
      "uniform float uKind;", // 0 plain, 1 server plate, 2 slab, 3 pooler
      "uniform vec3 uPanel;",
      "uniform vec3 uLine;",
      "uniform vec3 uLed;",
      "uniform float uLedLevel;",
      "uniform float uBlink;",
      "uniform float uTime;",
      "uniform float uSeed;",
      "uniform float uHover;",
      "uniform float uAO;",
      "uniform float uRim;",
      "varying vec3 vObj;",
      "varying vec3 vNO;",
      "varying vec3 vW;",
      "varying vec3 vN;",
      "float aaw(float x) {",
      "#ifdef HAS_DERIV",
      "  return max(fwidth(x), 0.0005);",
      "#else",
      "  return 0.008;",
      "#endif",
      "}",
      "float hash(float n) { return fract(sin(n) * 43758.5453); }",
      "float dot2(vec2 p, vec2 c, float r) {",
      "  float d = length(p - c);",
      "  float w = aaw(d);",
      "  return 1.0 - smoothstep(r - w, r + w, d);",
      "}",
      "void main() {",
      "  vec3 N = normalize(vN);",
      "  vec3 V = normalize(uEye - vW);",
      "  vec3 base = uBase;",
      "  float ledMask = 0.0;",
      "  vec3 ledCol = vec3(0.0);",
      "  vec3 glow = vec3(0.0);",
      "  bool front = vNO.z > 0.6;",
      "  if (front && (abs(uKind - 1.0) < 0.1 || abs(uKind - 3.0) < 0.1)) {",
      "    vec2 p = vObj.xy;",
      "    vec2 m = vec2(uHalf.x - 0.055, uHalf.y - 0.05);",
      "    vec2 q = abs(p) - m;",
      "    float box = max(q.x, q.y);",
      "    float bw = aaw(box);",
      "    float inPanel = 1.0 - smoothstep(-bw, bw, box);",
      "    base = mix(base, uPanel, inPanel);",
      "    vec3 lit = uLed * uLedLevel;",
      "    if (abs(uKind - 1.0) < 0.1) {",
      // vent slots on the left half
      "      float vx = step(-uHalf.x + 0.11, p.x) * step(p.x, -0.04);",
      "      float s = abs(fract(p.y / 0.045) - 0.5);",
      "      float sw = aaw(p.y / 0.045);",
      "      float vent = (1.0 - smoothstep(0.16 - sw, 0.16 + sw, s)) * vx * step(abs(p.y), m.y - 0.035) * inPanel;",
      "      base = mix(base, uPanel + vec3(0.09), vent * 0.8);",
      // status LED and activity LED
      "      vec2 c1 = vec2(uHalf.x - 0.15, 0.0);",
      "      vec2 c2 = vec2(uHalf.x - 0.27, 0.0);",
      "      float a1 = dot2(p, c1, 0.033) * inPanel;",
      "      float act = mix(1.0, step(0.42, hash(floor(uTime * 9.0) + uSeed * 17.0)), uBlink);",
      "      float a2 = dot2(p, c2, 0.021) * inPanel;",
      "      ledMask = max(a1, a2 * act * uLedLevel);",
      "      ledCol = mix(uPanel, lit, max(a1, a2 * act));",
      "      float d1 = length(p - c1);",
      "      glow = lit * exp(-d1 * d1 / 0.0035) * 0.55 * inPanel;",
      "    } else {",
      // pooler: a row of small LEDs
      "      float cx = (fract((p.x + uHalf.x) / 0.14) - 0.5) * 0.14;",
      "      float idx = floor((p.x + uHalf.x) / 0.14);",
      "      float row = step(abs(p.x), uHalf.x - 0.12);",
      "      float on = mix(1.0, step(0.35, hash(floor(uTime * 7.0) + idx * 3.1 + uSeed)), uBlink);",
      "      float a = dot2(vec2(cx, p.y), vec2(0.0), 0.022) * row * inPanel;",
      "      ledMask = a * mix(0.25, 1.0, on);",
      "      ledCol = mix(uPanel, lit, on);",
      "    }",
      "  }",
      "  if (abs(uKind - 2.0) < 0.1 && vNO.y > 0.6) {",
      "    vec2 g = vObj.xz / 0.32;",
      "    vec2 gw = vec2(aaw(g.x), aaw(g.y));",
      "    vec2 gl2 = abs(fract(g - 0.5) - 0.5) / gw;",
      "    float line = 1.0 - min(min(gl2.x, gl2.y), 1.0);",
      "    float edge = smoothstep(0.05, 0.6, min(uHalf.x - abs(vObj.x), uHalf.z - abs(vObj.z)));",
      "    base = mix(base, uLine, line * 0.6 * edge);",
      "  }",
      "  vec3 L = normalize(uKeyDir);",
      "  float wrap = clamp((dot(N, L) + 0.2) / 1.2, 0.0, 1.0);",
      "  vec3 amb = mix(uGround, uSky, N.y * 0.5 + 0.5);",
      "  float ao = mix(uAO, 1.0, smoothstep(-uHalf.y, -uHalf.y + 0.2, vObj.y));",
      "  vec3 col = base * (amb + uKeyCol * wrap) * ao;",
      "  vec3 H = normalize(L + V);",
      "  col += pow(max(dot(N, H), 0.0), 48.0) * 0.12 * uKeyCol;",
      "  col += pow(1.0 - max(dot(N, V), 0.0), 3.0) * uRim;",
      "  col += uHover * 0.07;",
      "  col = mix(col, ledCol, ledMask) + glow;",
      "  float f = smoothstep(uFogRange.x, uFogRange.y, length(uEye - vW));",
      "  col = mix(col, uFog, f * 0.6);",
      "  gl_FragColor = vec4(col, 1.0);",
      "}"
    ].join("\n");

    var SHADOW_VS = [
      "attribute vec2 aXZ;",
      "uniform mat4 uVP;",
      "uniform vec3 uCenter;",
      "uniform vec2 uSize;",
      "varying vec2 vUV;",
      "void main() {",
      "  vUV = aXZ;",
      "  gl_Position = uVP * vec4(uCenter.x + aXZ.x * uSize.x, uCenter.y, uCenter.z + aXZ.y * uSize.y, 1.0);",
      "}"
    ].join("\n");
    var SHADOW_FS = head + [
      "uniform float uAlpha;",
      "uniform vec2 uInner;",
      "varying vec2 vUV;",
      "void main() {",
      "  vec2 q = abs(vUV) - uInner;",
      "  float d = length(max(q, 0.0)) / (1.0 - max(uInner.x, uInner.y));",
      "  float a = 1.0 - smoothstep(0.0, 1.0, d);",
      "  gl_FragColor = vec4(0.0, 0.0, 0.0, a * a * uAlpha);",
      "}"
    ].join("\n");

    var POINT_VS = [
      "attribute vec3 aPos;",
      "attribute vec4 aCol;",
      "attribute float aSize;",
      "uniform mat4 uVP;",
      "uniform float uProj;",
      "varying vec4 vCol;",
      "void main() {",
      "  gl_Position = uVP * vec4(aPos, 1.0);",
      "  gl_PointSize = max(1.5, aSize * uProj / gl_Position.w);",
      "  vCol = aCol;",
      "}"
    ].join("\n");
    var POINT_FS = head + [
      "varying vec4 vCol;",
      "void main() {",
      "  vec2 c = gl_PointCoord * 2.0 - 1.0;",
      "  float d = dot(c, c);",
      "  if (d > 1.0) discard;",
      "  gl_FragColor = vCol * (1.0 - smoothstep(0.45, 1.0, d));",
      "}"
    ].join("\n");

    var solid = program(SOLID_VS, SOLID_FS);
    var shadow = program(SHADOW_VS, SHADOW_FS);
    var points = program(POINT_VS, POINT_FS);
    if (!solid || !shadow || !points) return null;

    /* Geometry */
    var plateMesh = mesh(roundedBox(TOWER_W, PLATE_H, TOWER_D, 0.045, 4));
    var capMesh = mesh(roundedBox(TOWER_W - 0.02, CAP_H, TOWER_D - 0.02, 0.035, 3));
    var slabMesh = mesh(roundedBox(SLAB.w, SLAB.h, SLAB.d, 0.1, 4));
    var poolerMesh = mesh(roundedBox(POOLER.w, POOLER.h, POOLER.d, 0.06, 4));
    var quad = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);

    var MAXP = 200;
    var pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 4), pSize = new Float32Array(MAXP);
    var pPosBuf = gl.createBuffer(), pColBuf = gl.createBuffer(), pSizeBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, pPosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pPos.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, pColBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pCol.byteLength, gl.DYNAMIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, pSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pSize.byteLength, gl.DYNAMIC_DRAW);

    /* Camera */
    var cam = { yaw: -0.62, pitch: 0.5, fov: (26 * Math.PI) / 180, dist: 13, target: [0, 0.62, 0.05] };
    var orbit = { base: cam.yaw, vel: 0, idle: 0, phase: 0, dragging: false };
    var proj = new Float32Array(16), view = new Float32Array(16), vp = new Float32Array(16), model = new Float32Array(16);
    var eye = [0, 0, 0], basis = { r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, -1] };
    var size = { w: 1, h: 1, dpr: 1, cssW: 1, cssH: 1 };

    /* Colours */
    var pal = {};
    var PALETTES = {
      light: {
        slab: "#d4d4cd", tower: "#f1f1ed", pooler: "#e4e4de", panel: "#26272b", line: "#b4b4ac",
        sky: [0.66, 0.66, 0.65], ground: [0.42, 0.42, 0.4], key: [0.46, 0.45, 0.43], ao: 0.74,
        shadow: 0.24, rim: 0.05, fail: "#d7b9b3", ok: "#1fb766", repl: "#159a52", write: "#ff5a1f", cap: "#ff5a1f"
      },
      dark: {
        slab: "#2a2b2f", tower: "#3a3b40", pooler: "#323337", panel: "#0c0d0f", line: "#3d3e44",
        sky: [0.5, 0.5, 0.53], ground: [0.16, 0.16, 0.17], key: [0.62, 0.6, 0.58], ao: 0.62,
        shadow: 0.6, rim: 0.12, fail: "#5e3532", ok: "#33d17f", repl: "#33d17f", write: "#ff6a33", cap: "#ff5a1f"
      }
    };
    var FAIL_LED = hex("#ff3b30"), BUILD_LED = hex("#ffb020");

    function readPalette() {
      var t = root.getAttribute("data-theme") === "light" ? "light" : "dark";
      var p = PALETTES[t];
      pal = {};
      Object.keys(p).forEach(function (k) {
        pal[k] = typeof p[k] === "string" ? hex(p[k]) : p[k];
      });
      var bg = getComputedStyle(root).getPropertyValue("--bg").trim();
      pal.fog = /^#[0-9a-f]{6}$/i.test(bg) ? hex(bg) : t === "light" ? hex("#e9e9e4") : hex("#0f1011");
    }
    readPalette();
    new MutationObserver(function () {
      readPalette();
      kick();
    }).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

    /* Size */
    function resize() {
      var cssW = canvas.clientWidth || 1, cssH = canvas.clientHeight || 1;
      var dpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.75 : 2);
      var w = Math.round(cssW * dpr), h = Math.round(cssH * dpr);
      if (w !== size.w || h !== size.h) {
        canvas.width = w;
        canvas.height = h;
      }
      size = { w: w, h: h, dpr: dpr, cssW: cssW, cssH: cssH };
      tagSize = [];
      var aspect = cssW / cssH;
      var fovH = 2 * Math.atan(Math.tan(cam.fov / 2) * aspect);
      var radius = aspect < 1.15 ? 3.35 : 3.0; // narrow screens: step back so the platform fits
      cam.dist = radius / Math.sin(Math.min(cam.fov, fovH) / 2);
      kick();
    }
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(canvas);
    else window.addEventListener("resize", resize);
    resize();

    /* Pointer: drag to turn, click to break, hover to highlight */
    var hovered = -1, down = null;
    canvas.addEventListener("pointerdown", function (e) {
      down = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, id: e.pointerId, t: performance.now(), moved: false, type: e.pointerType };
      if (e.pointerType !== "touch") canvas.setPointerCapture(e.pointerId);
      orbit.vel = 0;
    });
    canvas.addEventListener("pointermove", function (e) {
      if (down && e.pointerId === down.id) {
        var dx = e.clientX - down.lx, dy = e.clientY - down.ly;
        down.lx = e.clientX;
        down.ly = e.clientY;
        if (Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) > 6) down.moved = true;
        if (down.moved) {
          orbit.dragging = true;
          stage.classList.add("is-dragging");
          cam.yaw -= dx * 0.0065;
          orbit.vel = (-dx * 0.0065) / 0.016;
          if (down.type !== "touch") cam.pitch = clamp(cam.pitch + dy * 0.004, 0.22, 0.95);
          orbit.idle = 0;
          kick();
        }
      } else if (e.pointerType === "mouse") {
        var h = pick(e.clientX, e.clientY);
        if (h !== hovered) {
          hovered = h;
          canvas.style.cursor = h >= 0 && nodes[h].state === "up" ? "pointer" : "";
          tagEls.forEach(function (t, i) {
            t.classList.toggle("is-hover", i === h);
          });
          kick();
        }
      }
    });
    function endDrag(e, cancelled) {
      if (!down || e.pointerId !== down.id) return;
      if (!cancelled && !down.moved && performance.now() - down.t < 600) {
        var h = pick(e.clientX, e.clientY);
        if (h >= 0) breakNode(h);
      }
      down = null;
      orbit.dragging = false;
      orbit.base = cam.yaw;
      orbit.phase = 0;
      stage.classList.remove("is-dragging");
      kick();
    }
    canvas.addEventListener("pointerup", function (e) {
      endDrag(e, false);
    });
    canvas.addEventListener("pointercancel", function (e) {
      endDrag(e, true);
    });
    canvas.addEventListener("pointerleave", function () {
      if (hovered !== -1) {
        hovered = -1;
        canvas.style.cursor = "";
        tagEls.forEach(function (t) {
          t.classList.remove("is-hover");
        });
        kick();
      }
    });
    tagEls.forEach(function (t, i) {
      t.addEventListener("mouseenter", function () {
        hovered = i;
        kick();
      });
      t.addEventListener("mouseleave", function () {
        hovered = -1;
        kick();
      });
    });

    canvas.addEventListener("webglcontextlost", function (e) {
      e.preventDefault();
      R = null;
      stage.classList.remove("has-webgl");
      stage.classList.add("no-webgl");
    });

    /* Picking: ray against each tower's box */
    function pick(cx, cy) {
      var rect = canvas.getBoundingClientRect();
      var nx = ((cx - rect.left) / rect.width) * 2 - 1;
      var ny = -(((cy - rect.top) / rect.height) * 2 - 1);
      var th = Math.tan(cam.fov / 2), aspect = rect.width / rect.height;
      var d = norm(add(basis.f, add(scale(basis.r, nx * th * aspect), scale(basis.u, ny * th))));
      var best = -1, bestT = Infinity;
      nodes.forEach(function (n, i) {
        var t = rayBox(eye, d, [n.x - TOWER_W / 2, 0, n.z - TOWER_D / 2], [n.x + TOWER_W / 2, TOWER_H + CAP_H, n.z + TOWER_D / 2]);
        if (t > 0 && t < bestT) {
          bestT = t;
          best = i;
        }
      });
      return best;
    }

    /* Frame */
    function updateCamera(dt) {
      if (!orbit.dragging) {
        if (Math.abs(orbit.vel) > 0.0005) {
          cam.yaw += orbit.vel * dt;
          orbit.vel *= Math.exp(-dt * 4.5);
          orbit.base = cam.yaw;
          orbit.phase = 0;
        } else if (!paused) {
          orbit.idle += dt;
          if (orbit.idle > 2.5) {
            orbit.phase += dt * 0.16;
            cam.yaw = orbit.base + Math.sin(orbit.phase) * 0.32;
          }
        }
      }
      var cp = Math.cos(cam.pitch);
      eye = [
        cam.target[0] + cam.dist * cp * Math.sin(cam.yaw),
        cam.target[1] + cam.dist * Math.sin(cam.pitch),
        cam.target[2] + cam.dist * cp * Math.cos(cam.yaw)
      ];
      perspective(proj, cam.fov, size.cssW / size.cssH, 1, 60);
      lookAt(view, eye, cam.target, [0, 1, 0], basis);
      multiply(vp, proj, view);
    }

    function busy() {
      return orbit.dragging || Math.abs(orbit.vel) > 0.0005 || cap.t0 >= 0 || nodes.some(function (n) {
        return Math.abs(n.hover - (hovered === n.i ? 1 : 0)) > 0.01 || (n.state === "up" && n.tint > 0.01) || (n.state !== "up" && n.tint < 0.99) || n.state === "rebuilding";
      }) || Math.abs(writes - (writesOn ? 1 : 0)) > 0.01 || nodes.some(function (n) {
        return Math.abs(n.repl - replTarget(n)) > 0.01;
      });
    }
    function replTarget(n) {
      return primary >= 0 && n.i !== primary && n.state === "up" && nodes[primary].state === "up" ? 1 : 0;
    }

    function approach(v, target, dt, speed) {
      return v + (target - v) * (1 - Math.exp(-dt * speed));
    }

    function draw(dt) {
      if (!R) return;
      updateCamera(dt);

      nodes.forEach(function (n) {
        n.hover = approach(n.hover, hovered === n.i && n.state === "up" ? 1 : 0, dt, 14);
        n.tint = approach(n.tint, n.state === "up" ? 0 : 1, dt, n.state === "down" ? 10 : 3);
        n.repl = approach(n.repl, replTarget(n), dt, 5);
      });
      writes = approach(writes, writesOn ? 1 : 0, dt, writesOn ? 4 : 9);

      gl.viewport(0, 0, size.w, size.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.disable(gl.BLEND);
      gl.depthMask(true);

      /* Solids */
      gl.useProgram(solid.p);
      setCommon();
      drawSolid(slabMesh, 0, -SLAB.h / 2, 0, 1, pal.slab, 2, [SLAB.w / 2, SLAB.h / 2, SLAB.d / 2], null, 0);
      drawSolid(poolerMesh, POOLER.x, POOLER.h / 2, POOLER.z, 1, pal.pooler, 3, [POOLER.w / 2, POOLER.h / 2, POOLER.d / 2],
        { col: pal.ok, level: 1, blink: 1, seed: 7 }, 0);

      var capPos = null;
      nodes.forEach(function (n) {
        var shake = 0;
        if (n.state === "down" && !reduceMotion) {
          var st = clock - n.downAt;
          if (st < 0.5) shake = Math.sin(st * 70) * 0.035 * (1 - st / 0.5);
        }
        var base = mixc(pal.tower, pal.fail, n.tint);
        var led = n.state === "down" ? FAIL_LED : n.state === "rebuilding" ? BUILD_LED : pal.ok;
        var level = n.state === "down" ? (reduceMotion ? 1 : 0.35 + 0.65 * (Math.sin(clock * 5) > 0 ? 1 : 0)) : 1;
        var blink = n.state === "up" && !paused ? 1 : 0;
        for (var k = 0; k < PLATES; k++) {
          var s = 1, drop = 0;
          if (n.state === "rebuilding") {
            var rt = clock - n.buildAt;
            if (reduceMotion) s = rt > 1.2 ? 1 : 0.0001;
            else if (rt < 0.3) s = Math.max(1 - easeInOut(rt / 0.3), 0.0001);
            else {
              var e = clamp((rt - 0.3 - k * 0.3) / 0.38, 0, 1);
              s = Math.max(easeOut(e), 0.0001);
              drop = (1 - easeOut(e)) * 0.35;
            }
          }
          var y = k * (PLATE_H + PLATE_GAP) + PLATE_H / 2 + drop;
          drawSolid(plateMesh, n.x + shake, y, n.z, s, base, 1, [TOWER_W / 2, PLATE_H / 2, TOWER_D / 2],
            { col: led, level: level, blink: blink, seed: n.i * 4 + k }, n.hover);
        }
        if (cap.t0 < 0 && cap.on === n.i) capPos = [n.x + shake, TOWER_H + CAP_H / 2 + 0.012, n.z];
      });

      /* The primary marker: sits on the primary, flies to the new one during a failover */
      if (cap.t0 >= 0) {
        var a = nodes[cap.from], b = nodes[cap.to];
        var ct = clamp((clock - cap.t0) / cap.dur, 0, 1);
        var e2 = reduceMotion ? (ct < 1 ? 0 : 1) : easeInOut(ct);
        capPos = [
          a.x + (b.x - a.x) * e2,
          TOWER_H + CAP_H / 2 + 0.012 + Math.sin(Math.PI * e2) * 0.75,
          a.z + (b.z - a.z) * e2
        ];
        if (ct >= 1) {
          cap.t0 = -1;
          cap.on = cap.to;
        }
      }
      if (capPos) drawSolid(capMesh, capPos[0], capPos[1], capPos[2], 1, pal.cap, 0, [TOWER_W / 2, CAP_H / 2, TOWER_D / 2], null, 0);

      /* Contact shadows */
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-1, -4);
      gl.useProgram(shadow.p);
      gl.uniformMatrix4fv(shadow.u.uVP, false, vp);
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.enableVertexAttribArray(shadow.a.aXZ);
      gl.vertexAttribPointer(shadow.a.aXZ, 2, gl.FLOAT, false, 0, 0);
      nodes.forEach(function (n) {
        blob(n.x, n.z, TOWER_W * 0.95, TOWER_D * 0.95, 0.55, pal.shadow);
      });
      blob(POOLER.x, POOLER.z, POOLER.w * 0.85, POOLER.d * 0.95, 0.5, pal.shadow * 0.8);
      gl.disableVertexAttribArray(shadow.a.aXZ);
      gl.disable(gl.POLYGON_OFFSET_FILL);

      /* Data in flight: writes from the pooler, replication from the primary */
      var count = 0;
      function dotAt(A, C, B, t, col, al, sz) {
        if (count >= MAXP) return;
        var u = 1 - t;
        for (var c = 0; c < 3; c++) pPos[count * 3 + c] = u * u * A[c] + 2 * u * t * C[c] + t * t * B[c];
        pCol[count * 4] = col[0] * al;
        pCol[count * 4 + 1] = col[1] * al;
        pCol[count * 4 + 2] = col[2] * al;
        pCol[count * 4 + 3] = al;
        pSize[count] = sz;
        count++;
      }
      function stream(A, B, lift, nPts, speed, col, level, phase) {
        if (level < 0.02) return;
        var C = [(A[0] + B[0]) / 2, Math.max(A[1], B[1]) + lift, (A[2] + B[2]) / 2];
        var k;
        // the path itself, as faint dots
        for (k = 1; k < 22; k++) dotAt(A, C, B, k / 22, col, 0.28 * level, 0.03);
        if (reduceMotion) return;
        // data moving along it
        for (k = 0; k < nPts; k++) {
          var t = (motionT * speed + k / nPts + phase) % 1;
          dotAt(A, C, B, t, col, Math.pow(Math.sin(Math.PI * t), 0.8) * level, 0.075);
        }
      }
      var target = primary >= 0 ? nodes[primary] : null;
      if (target) stream([POOLER.x, POOLER.h + 0.02, POOLER.z], [target.x, TOWER_H + 0.12, target.z], 0.9, 9, 0.42, pal.write, writes, 0);
      if (primary >= 0) {
        var P = nodes[primary];
        nodes.forEach(function (n, i) {
          if (i !== primary) stream([P.x, TOWER_H + 0.12, P.z], [n.x, TOWER_H + 0.12, n.z], 0.75, 7, 0.36, pal.repl, n.repl, i * 0.13);
        });
      }
      if (count) {
        gl.useProgram(points.p);
        gl.uniformMatrix4fv(points.u.uVP, false, vp);
        gl.uniform1f(points.u.uProj, size.h / (2 * Math.tan(cam.fov / 2)));
        gl.bindBuffer(gl.ARRAY_BUFFER, pPosBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pPos.subarray(0, count * 3));
        gl.enableVertexAttribArray(points.a.aPos);
        gl.vertexAttribPointer(points.a.aPos, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, pColBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pCol.subarray(0, count * 4));
        gl.enableVertexAttribArray(points.a.aCol);
        gl.vertexAttribPointer(points.a.aCol, 4, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, pSizeBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, pSize.subarray(0, count));
        gl.enableVertexAttribArray(points.a.aSize);
        gl.vertexAttribPointer(points.a.aSize, 1, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.disableVertexAttribArray(points.a.aPos);
        gl.disableVertexAttribArray(points.a.aCol);
        gl.disableVertexAttribArray(points.a.aSize);
      }
      gl.depthMask(true);

      placeTags();
    }

    function setCommon() {
      var u = solid.u;
      gl.uniformMatrix4fv(u.uVP, false, vp);
      gl.uniform3fv(u.uEye, eye);
      gl.uniform3fv(u.uSky, pal.sky);
      gl.uniform3fv(u.uGround, pal.ground);
      gl.uniform3fv(u.uKeyCol, pal.key);
      gl.uniform3fv(u.uKeyDir, [-0.5, 0.85, 0.45]);
      gl.uniform3fv(u.uFog, pal.fog);
      gl.uniform2fv(u.uFogRange, [cam.dist - 1.5, cam.dist + 6]);
      gl.uniform3fv(u.uPanel, pal.panel);
      gl.uniform3fv(u.uLine, pal.line);
      gl.uniform1f(u.uTime, motionT);
      gl.uniform1f(u.uAO, pal.ao);
      gl.uniform1f(u.uRim, pal.rim);
    }

    function drawSolid(m, x, y, z, s, color, kind, half, led, hover) {
      var u = solid.u;
      model.fill(0);
      model[0] = model[5] = model[10] = s;
      model[12] = x;
      model[13] = y;
      model[14] = z;
      model[15] = 1;
      gl.uniformMatrix4fv(u.uModel, false, model);
      gl.uniform3fv(u.uBase, color);
      gl.uniform1f(u.uKind, kind);
      gl.uniform3fv(u.uHalf, half);
      gl.uniform1f(u.uHover, hover || 0);
      if (led) {
        gl.uniform3fv(u.uLed, led.col);
        gl.uniform1f(u.uLedLevel, led.level);
        gl.uniform1f(u.uBlink, led.blink);
        gl.uniform1f(u.uSeed, led.seed);
      } else {
        gl.uniform1f(u.uLedLevel, 0);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.enableVertexAttribArray(solid.a.aPos);
      gl.vertexAttribPointer(solid.a.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nrm);
      gl.enableVertexAttribArray(solid.a.aNrm);
      gl.vertexAttribPointer(solid.a.aNrm, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    }

    function blob(x, z, w, d, inner, alpha) {
      gl.uniform3fv(shadow.u.uCenter, [x, 0.002, z]);
      gl.uniform2fv(shadow.u.uSize, [w * 0.85, d * 0.85]);
      gl.uniform2fv(shadow.u.uInner, [inner, inner]);
      gl.uniform1f(shadow.u.uAlpha, alpha);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }

    /* Labels: real buttons that follow the towers on screen */
    var tagSize = [];
    function measure() {
      tagSize = tagEls.map(function (t) {
        return { w: t.offsetWidth, h: t.offsetHeight };
      });
    }
    function placeTags() {
      if (!stage.classList.contains("is-ready")) stage.classList.add("is-ready");
      if (tagSize.length !== tagEls.length) measure();
      var pos = nodes.map(function (n, i) {
        var p = project([n.x, TOWER_H + CAP_H + 0.2, n.z]);
        return { i: i, x: p[0], y: p[1], lift: 0, w: tagSize[i].w, h: tagSize[i].h };
      });
      // Nearer towers keep their label in place; a label behind one that overlaps moves up.
      pos.sort(function (a, b) {
        return b.y - a.y;
      });
      for (var a = 1; a < pos.length; a++) {
        for (var b = 0; b < a; b++) {
          var A = pos[a], B = pos[b];
          var ya = A.y - A.lift, yb = B.y - B.lift;
          if (Math.abs(A.x - B.x) < (A.w + B.w) / 2 + 6 && Math.abs(ya - yb) < A.h + 4) A.lift = A.y - (yb - B.h - 6);
        }
      }
      pos.forEach(function (p) {
        var t = tagEls[p.i];
        t.style.setProperty("--stem", (9 + p.lift).toFixed(0) + "px");
        t.style.transform = "translate3d(" + p.x.toFixed(1) + "px," + (p.y - p.lift).toFixed(1) + "px,0) translate(-50%,-100%)";
      });
      if (poolerTag) {
        var q = project([POOLER.x, 0, POOLER.z + POOLER.d / 2 + 0.25]);
        poolerTag.style.transform = "translate3d(" + q[0].toFixed(1) + "px," + q[1].toFixed(1) + "px,0) translate(-50%,0)";
      }
    }
    function project(p) {
      var x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
      var y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
      var w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
      return [((x / w) * 0.5 + 0.5) * size.cssW, (0.5 - (y / w) * 0.5) * size.cssH];
    }

    /* GL helpers */
    function shader(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        if (window.console) console.warn("cluster shader:", gl.getShaderInfoLog(s));
        return null;
      }
      return s;
    }
    function program(vs, fs) {
      var v = shader(gl.VERTEX_SHADER, vs), f = shader(gl.FRAGMENT_SHADER, fs);
      if (!v || !f) return null;
      var p = gl.createProgram();
      gl.attachShader(p, v);
      gl.attachShader(p, f);
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
      var out = { p: p, u: {}, a: {} };
      var i, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (i = 0; i < n; i++) {
        var un = gl.getActiveUniform(p, i).name;
        out.u[un] = gl.getUniformLocation(p, un);
      }
      n = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (i = 0; i < n; i++) {
        var an = gl.getActiveAttrib(p, i).name;
        out.a[an] = gl.getAttribLocation(p, an);
      }
      return out;
    }
    function mesh(g) {
      var m = { pos: gl.createBuffer(), nrm: gl.createBuffer(), idx: gl.createBuffer(), count: g.idx.length };
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pos);
      gl.bufferData(gl.ARRAY_BUFFER, g.pos, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nrm);
      gl.bufferData(gl.ARRAY_BUFFER, g.nrm, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.idx);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.idx, gl.STATIC_DRAW);
      return m;
    }

    return { draw: draw, busy: busy, measure: measure };
  }

  /* ---------- Geometry: a box with rounded edges ---------- */
  function roundedBox(w, h, d, r, k) {
    var H = [w / 2, h / 2, d / 2];
    function coords(hh) {
      var c = [], i;
      for (i = k; i >= 0; i--) c.push(-hh + r - r * Math.tan(((i / k) * Math.PI) / 4));
      for (i = 0; i <= k; i++) c.push(hh - r + r * Math.tan(((i / k) * Math.PI) / 4));
      return c;
    }
    var C = [coords(H[0]), coords(H[1]), coords(H[2])];
    var pos = [], nrm = [], idx = [];
    for (var n = 0; n < 3; n++) {
      for (var sign = -1; sign <= 1; sign += 2) {
        var ua = (n + 1) % 3, va = (n + 2) % 3;
        var cu = C[ua], cv = C[va], start = pos.length / 3;
        for (var i = 0; i < cu.length; i++) {
          for (var j = 0; j < cv.length; j++) {
            var p = [0, 0, 0];
            p[n] = sign * H[n];
            p[ua] = cu[i];
            p[va] = cv[j];
            var inner = [0, 1, 2].map(function (a) {
              return clamp(p[a], -H[a] + r, H[a] - r);
            });
            var off = [p[0] - inner[0], p[1] - inner[1], p[2] - inner[2]];
            var len = Math.sqrt(off[0] * off[0] + off[1] * off[1] + off[2] * off[2]) || 1;
            for (var a = 0; a < 3; a++) {
              nrm.push(off[a] / len);
              pos.push(inner[a] + (off[a] / len) * r);
            }
          }
        }
        var nv = cv.length;
        for (i = 0; i < cu.length - 1; i++) {
          for (j = 0; j < nv - 1; j++) {
            var q = start + i * nv + j;
            idx.push(q, q + nv, q + 1, q + 1, q + nv, q + nv + 1);
          }
        }
      }
    }
    return { pos: new Float32Array(pos), nrm: new Float32Array(nrm), idx: new Uint16Array(idx) };
  }

  /* ---------- Small maths ---------- */
  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }
  function easeInOut(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function easeOut(t) {
    return 1 - Math.pow(1 - t, 3);
  }
  function hex(h) {
    var n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }
  function mixc(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  }
  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }
  function scale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
  }
  function norm(a) {
    var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }
  function cross(a, b) {
    return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  }
  function dot(a, b) {
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  }
  function perspective(out, fovy, aspect, near, far) {
    var f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    out.fill(0);
    out[0] = f / aspect;
    out[5] = f;
    out[10] = (far + near) * nf;
    out[11] = -1;
    out[14] = 2 * far * near * nf;
  }
  function lookAt(out, eyeP, target, up, basisOut) {
    var z = norm([eyeP[0] - target[0], eyeP[1] - target[1], eyeP[2] - target[2]]);
    var x = norm(cross(up, z));
    var y = cross(z, x);
    out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
    out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
    out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
    out[12] = -dot(x, eyeP); out[13] = -dot(y, eyeP); out[14] = -dot(z, eyeP); out[15] = 1;
    basisOut.r = x;
    basisOut.u = y;
    basisOut.f = [-z[0], -z[1], -z[2]];
  }
  function multiply(out, a, b) {
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
  }
  function rayBox(o, d, min, max) {
    var tmin = -Infinity, tmax = Infinity;
    for (var a = 0; a < 3; a++) {
      if (Math.abs(d[a]) < 1e-9) {
        if (o[a] < min[a] || o[a] > max[a]) return -1;
      } else {
        var t1 = (min[a] - o[a]) / d[a], t2 = (max[a] - o[a]) / d[a];
        if (t1 > t2) { var tmp = t1; t1 = t2; t2 = tmp; }
        tmin = Math.max(tmin, t1);
        tmax = Math.min(tmax, t2);
        if (tmin > tmax) return -1;
      }
    }
    return tmin > 0 ? tmin : -1;
  }
})();
