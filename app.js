(function () {
  "use strict";

  const TAU = Math.PI * 2;
  const $ = (id) => document.getElementById(id);
  const statusText = $("statusText");
  const toggleSidebarBtn = $("toggleSidebarBtn");
  const moduleMenu = $("moduleMenu");
  const moduleSelect = $("moduleSelect");
  const moduleEls = Array.from(document.querySelectorAll(".module"));
  const modules = {};
  let activeModuleId = moduleEls[0]?.dataset.module || "";

  function setStatus(message, isError) {
    statusText.textContent = message;
    statusText.style.color = isError ? "#ff9f8d" : "#afd7e0";
  }

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function nice(v, digits) {
    return Number(v).toFixed(digits ?? 2).replace(/\.?0+$/, "");
  }

  function readoutFor(input) {
    const step = Number(input.step || 1);
    const raw = Number(input.value);
    if (!Number.isFinite(raw)) return input.value;
    let digits = 0;
    if (step < 1) {
      const split = String(step).split(".");
      digits = split[1] ? split[1].length : 2;
      digits = Math.min(4, digits);
    }
    return raw.toFixed(digits);
  }

  function bindRangeReadouts() {
    Array.from(document.querySelectorAll("input[type='range']")).forEach((input) => {
      const out = $(input.id + "Val");
      if (!out) return;
      const sync = () => {
        out.textContent = readoutFor(input);
      };
      input.__syncReadout = sync;
      input.addEventListener("input", sync);
      sync();
    });
  }

  function syncReadout(input) {
    if (input && typeof input.__syncReadout === "function") input.__syncReadout();
  }

  function makeCanvas(id) {
    const canvas = $(id);
    const ctx = canvas.getContext("2d");
    const state = { canvas, ctx, w: 800, h: 420 };
    state.resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const w = rect.width > 0 ? rect.width : 800;
      const h = rect.height > 0 ? rect.height : 420;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      state.w = w;
      state.h = h;
    };
    state.resize();
    return state;
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, width) {
    const w = width || 2;
    const head = 8 + w * 1.5;
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.strokeStyle = color || "#1f3c4d";
    ctx.fillStyle = color || "#1f3c4d";
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - head * Math.cos(angle - Math.PI / 7), y2 - head * Math.sin(angle - Math.PI / 7));
    ctx.lineTo(x2 - head * Math.cos(angle + Math.PI / 7), y2 - head * Math.sin(angle + Math.PI / 7));
    ctx.closePath();
    ctx.fill();
  }

  function waveLengthToRgb(lambda) {
    let r = 0;
    let g = 0;
    let b = 0;
    let factor = 1;
    if (lambda >= 380 && lambda < 440) {
      r = -(lambda - 440) / 60;
      b = 1;
    } else if (lambda < 490) {
      g = (lambda - 440) / 50;
      b = 1;
    } else if (lambda < 510) {
      g = 1;
      b = -(lambda - 510) / 20;
    } else if (lambda < 580) {
      r = (lambda - 510) / 70;
      g = 1;
    } else if (lambda < 645) {
      r = 1;
      g = -(lambda - 645) / 65;
    } else if (lambda <= 780) {
      r = 1;
    }
    if (lambda > 700) factor = 0.3 + 0.7 * (780 - lambda) / 80;
    else if (lambda < 420) factor = 0.3 + 0.7 * (lambda - 380) / 40;
    return `rgb(${Math.round(255 * clamp(r, 0, 1) * factor)},${Math.round(255 * clamp(g, 0, 1) * factor)},${Math.round(255 * clamp(b, 0, 1) * factor)})`;
  }

  function csvEscape(value) {
    const text = value == null ? "" : String(value);
    if (/["\n,]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
    return text;
  }

  function exportCsv(rows, filename) {
    if (!rows) {
      setStatus("当前模块没有可导出的数据", true);
      return;
    }
    const data = Array.isArray(rows) ? rows : [rows];
    if (!data.length) {
      setStatus("当前模块没有可导出的数据", true);
      return;
    }
    const headers = Array.from(
      data.reduce((set, row) => {
        Object.keys(row).forEach((key) => set.add(key));
        return set;
      }, new Set())
    );
    const lines = [headers.join(",")];
    data.forEach((row) => {
      lines.push(headers.map((h) => csvEscape(row[h])).join(","));
    });
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setStatus("CSV 已导出");
  }

  function exportCanvas(canvas, filename) {
    if (!canvas) {
      setStatus("当前模块无可导出的画布", true);
      return;
    }
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setStatus("图片已导出");
  }

  function triggerMathJax(target) {
    if (window.MathJax && typeof window.MathJax.typesetPromise === "function") {
      window.MathJax.typesetPromise([target]).catch(() => undefined);
    }
  }

  function applySidebarState(collapsed) {
    document.body.classList.toggle("sidebar-collapsed", collapsed);
    if (toggleSidebarBtn) {
      toggleSidebarBtn.textContent = collapsed ? "展开左侧" : "收起左侧";
    }
  }

  function initSidebarToggle() {
    if (!toggleSidebarBtn) return;
    let collapsed = false;
    try {
      const saved = window.localStorage.getItem("anvpn.sidebarCollapsed");
      collapsed = saved == null ? window.innerWidth > 1220 : saved === "1";
    } catch (_) {
      collapsed = window.innerWidth > 1220;
    }
    applySidebarState(collapsed);
    toggleSidebarBtn.addEventListener("click", () => {
      const next = !document.body.classList.contains("sidebar-collapsed");
      applySidebarState(next);
      try {
        window.localStorage.setItem("anvpn.sidebarCollapsed", next ? "1" : "0");
      } catch (_) {}
      modules[activeModuleId]?.resize?.();
    });
  }

  function buildNavigation() {
    moduleEls.forEach((el, idx) => {
      const id = el.dataset.module;
      const title = el.dataset.title || id;
      const tab = document.createElement("button");
      tab.className = "module-tab";
      tab.dataset.module = id;
      tab.textContent = title;
      tab.style.animationDelay = `${Math.min(0.42, idx * 0.028)}s`;
      tab.addEventListener("click", () => activateModule(id));
      moduleMenu.appendChild(tab);
      const option = document.createElement("option");
      option.value = id;
      option.textContent = title;
      moduleSelect.appendChild(option);
    });
    moduleSelect.addEventListener("change", () => activateModule(moduleSelect.value));
  }

  function activateModule(id) {
    if (!modules[id]) return;
    activeModuleId = id;
    moduleEls.forEach((el) => el.classList.toggle("active", el.dataset.module === id));
    Array.from(moduleMenu.children).forEach((btn) => btn.classList.toggle("active", btn.dataset.module === id));
    moduleSelect.value = id;
    requestAnimationFrame(() => {
      modules[id].resize?.();
      modules[id].onActivate?.();
      triggerMathJax(document.querySelector(`#module-${id}`));
    });
    const title = document.querySelector(`#module-${id}`)?.dataset?.title || id;
    setStatus(`当前模块：${title}`);
  }

  function initPythagorean() {
    const canvas = makeCanvas("pythCanvas");
    const aInput = $("pythA");
    const bInput = $("pythB");
    const progressInput = $("pythProgress");
    const playBtn = $("pythPlay");
    const state = { a: Number(aInput.value), b: Number(bInput.value), progress: Number(progressInput.value), playing: false, pieces: [], layout: null };

    function rebuild() {
      state.a = Number(aInput.value);
      state.b = Number(bInput.value);
      const c = Math.hypot(state.a, state.b);
      const w = canvas.w;
      const h = canvas.h;
      const scale = Math.min((h * 0.46) / c, (w * 0.28) / Math.max(state.a, state.b), (h * 0.58) / (state.a + state.b + 1));
      const cSide = c * scale;
      const aSide = state.a * scale;
      const bSide = state.b * scale;
      const leftX = w * 0.07;
      const leftY = h * 0.26;
      const rightX = w * 0.60;
      const aY = h * 0.18;
      const bY = aY + aSide + 24;
      state.layout = { c, scale, leftX, leftY, cSide, rightX, aY, bY, aSide, bSide };

      const count = 340;
      const ratioA = (state.a * state.a) / (c * c);
      state.pieces = [];
      for (let i = 0; i < count; i += 1) {
        const sx = leftX + Math.random() * cSide;
        const sy = leftY + Math.random() * cSide;
        const toA = i < count * ratioA;
        state.pieces.push({
          sx,
          sy,
          tx: toA ? rightX + Math.random() * aSide : rightX + Math.random() * bSide,
          ty: toA ? aY + Math.random() * aSide : bY + Math.random() * bSide,
          color: toA ? "#0f8b8daa" : "#ef8354aa",
        });
      }
    }

    function draw() {
      if (!state.layout) return;
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const { c, leftX, leftY, cSide, rightX, aY, bY, aSide, bSide } = state.layout;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "#1730425d";
      ctx.lineWidth = 2;
      ctx.strokeRect(leftX, leftY, cSide, cSide);
      ctx.strokeRect(rightX, aY, aSide, aSide);
      ctx.strokeRect(rightX, bY, bSide, bSide);

      ctx.fillStyle = "#244a5d";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText("c² 区域（被切割）", leftX, leftY - 10);
      ctx.fillText("a² 区域", rightX, aY - 10);
      ctx.fillText("b² 区域", rightX, bY - 10);

      state.pieces.forEach((piece) => {
        const x = lerp(piece.sx, piece.tx, state.progress);
        const y = lerp(piece.sy, piece.ty, state.progress);
        ctx.fillStyle = piece.color;
        ctx.fillRect(x, y, 3, 3);
      });

      const triX = w * 0.18;
      const triY = h * 0.84;
      const triScale = Math.min(28, h * 0.05);
      const ax = state.a * triScale;
      const by = state.b * triScale;
      ctx.strokeStyle = "#1f3f51";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(triX, triY);
      ctx.lineTo(triX + ax, triY);
      ctx.lineTo(triX, triY - by);
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "#173a4b";
      ctx.fillText(`a=${nice(state.a, 1)}`, triX + ax * 0.45, triY + 16);
      ctx.fillText(`b=${nice(state.b, 1)}`, triX - 30, triY - by * 0.45);
      ctx.fillText(`c=${nice(c, 2)}`, triX + ax * 0.36, triY - by * 0.45);

      ctx.fillStyle = "#0e5568";
      ctx.font = "700 20px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`${nice(state.a * state.a, 2)} + ${nice(state.b * state.b, 2)} = ${nice(c * c, 2)}`, w * 0.48, h * 0.88);
    }

    aInput.addEventListener("input", () => {
      state.playing = false;
      state.progress = 0;
      progressInput.value = "0";
      syncReadout(progressInput);
      rebuild();
    });
    bInput.addEventListener("input", () => {
      state.playing = false;
      state.progress = 0;
      progressInput.value = "0";
      syncReadout(progressInput);
      rebuild();
    });
    progressInput.addEventListener("input", () => {
      state.playing = false;
      playBtn.textContent = "播放拼补动画";
      state.progress = Number(progressInput.value);
    });
    playBtn.addEventListener("click", () => {
      state.playing = !state.playing;
      playBtn.textContent = state.playing ? "暂停" : "播放拼补动画";
      if (state.progress >= 1 && state.playing) {
        state.progress = 0;
        progressInput.value = "0";
        syncReadout(progressInput);
      }
    });
    rebuild();

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        rebuild();
      },
      update(dt) {
        if (state.playing) {
          state.progress = Math.min(1, state.progress + dt * 0.36);
          progressInput.value = state.progress.toFixed(2);
          syncReadout(progressInput);
          if (state.progress >= 1) {
            state.playing = false;
            playBtn.textContent = "播放拼补动画";
          }
        }
        draw();
      },
      exportData() {
        const c = Math.hypot(state.a, state.b);
        return [{ a: nice(state.a, 3), b: nice(state.b, 3), c: nice(c, 4), a2: nice(state.a * state.a, 4), b2: nice(state.b * state.b, 4), c2: nice(c * c, 4), progress: nice(state.progress, 3) }];
      },
    };
  }

  function initPi() {
    const canvas = makeCanvas("piCanvas");
    const rInput = $("piRadius");
    const speedInput = $("piSpeed");
    const toggleBtn = $("piToggle");
    const resetBtn = $("piReset");
    const state = { r: Number(rInput.value), speed: Number(speedInput.value), running: true, theta: 0 };

    rInput.addEventListener("input", () => {
      state.r = Number(rInput.value);
      state.theta = 0;
    });
    speedInput.addEventListener("input", () => {
      state.speed = Number(speedInput.value);
    });
    toggleBtn.addEventListener("click", () => {
      state.running = !state.running;
      toggleBtn.textContent = state.running ? "暂停" : "继续";
    });
    resetBtn.addEventListener("click", () => {
      state.theta = 0;
    });

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const baseY = h * 0.68;
      const startX = 80;
      const distance = state.theta * state.r;
      const maxTravel = w - 120;
      if (distance > maxTravel) state.theta = 0;
      const cx = startX + state.theta * state.r;
      const cy = baseY - state.r;
      const rotations = state.theta / TAU;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "#1d3f5275";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, baseY);
      ctx.lineTo(w - 40, baseY);
      ctx.stroke();

      ctx.fillStyle = "#345a6d";
      ctx.font = "12px Space Grotesk, Noto Sans SC, sans-serif";
      for (let i = 0; i <= Math.floor((w - 80) / 60); i += 1) {
        const x = 40 + i * 60;
        ctx.beginPath();
        ctx.moveTo(x, baseY - 6);
        ctx.lineTo(x, baseY + 6);
        ctx.stroke();
        ctx.fillText(String(i * 60), x - 8, baseY + 20);
      }

      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, state.r, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = "#ef8354";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + state.r * Math.cos(-state.theta), cy + state.r * Math.sin(-state.theta));
      ctx.stroke();

      ctx.strokeStyle = "#ef8354aa";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(startX, baseY + 34);
      ctx.lineTo(cx, baseY + 34);
      ctx.stroke();

      const d = state.r * 2;
      const piEstimate = rotations > 0.05 ? (state.theta * state.r) / (rotations * d) : Math.PI;
      ctx.fillStyle = "#133a4c";
      ctx.font = "700 18px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`位移 s=${nice(state.theta * state.r, 2)}   直径 d=${nice(d, 2)}`, 50, 44);
      ctx.fillText(`转数=${nice(rotations, 3)}   π≈${nice(piEstimate, 5)}`, 50, 72);
      ctx.font = "13px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText("圆无滑动滚动：每转一圈，前进一个周长 C=2πr", 50, 98);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update(dt) {
        if (state.running) state.theta += dt * state.speed * TAU;
        draw();
      },
      exportData() {
        const rotations = state.theta / TAU;
        const d = 2 * state.r;
        return [{ radius: nice(state.r, 3), diameter: nice(d, 3), theta: nice(state.theta, 4), turns: nice(rotations, 5), distance: nice(state.theta * state.r, 4), pi_estimate: nice(rotations > 0 ? (state.theta * state.r) / (rotations * d) : 0, 7) }];
      },
    };
  }

  function initQuadratic() {
    const canvas = makeCanvas("quadCanvas");
    const aInput = $("quadA");
    const bInput = $("quadB");
    const cInput = $("quadC");
    const info = $("quadInfo");
    const state = { a: Number(aInput.value), b: Number(bInput.value), c: Number(cInput.value) };
    [aInput, bInput, cInput].forEach((input) => input.addEventListener("input", () => {
      state.a = Number(aInput.value);
      state.b = Number(bInput.value);
      state.c = Number(cInput.value);
    }));

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const pad = 34;
      const xMin = -10, xMax = 10, yMin = -10, yMax = 10;
      const toX = (x) => pad + (x - xMin) * (w - pad * 2) / (xMax - xMin);
      const toY = (y) => h - pad - (y - yMin) * (h - pad * 2) / (yMax - yMin);

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1f445617";
      ctx.lineWidth = 1;
      for (let gx = xMin; gx <= xMax; gx += 1) {
        ctx.beginPath();
        ctx.moveTo(toX(gx), toY(yMin));
        ctx.lineTo(toX(gx), toY(yMax));
        ctx.stroke();
      }
      for (let gy = yMin; gy <= yMax; gy += 1) {
        ctx.beginPath();
        ctx.moveTo(toX(xMin), toY(gy));
        ctx.lineTo(toX(xMax), toY(gy));
        ctx.stroke();
      }
      ctx.strokeStyle = "#173f52";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toX(xMin), toY(0));
      ctx.lineTo(toX(xMax), toY(0));
      ctx.moveTo(toX(0), toY(yMin));
      ctx.lineTo(toX(0), toY(yMax));
      ctx.stroke();

      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i <= 440; i += 1) {
        const x = xMin + (xMax - xMin) * i / 440;
        const y = state.a * x * x + state.b * x + state.c;
        if (i === 0) ctx.moveTo(toX(x), toY(y));
        else ctx.lineTo(toX(x), toY(y));
      }
      ctx.stroke();

      let text = "";
      if (Math.abs(state.a) > 1e-8) {
        const vx = -state.b / (2 * state.a);
        const vy = state.a * vx * vx + state.b * vx + state.c;
        ctx.fillStyle = "#ef8354";
        ctx.beginPath();
        ctx.arc(toX(vx), toY(vy), 5, 0, TAU);
        ctx.fill();
        const delta = state.b * state.b - 4 * state.a * state.c;
        text = `顶点 (${nice(vx, 3)}, ${nice(vy, 3)}) | 判别式 Δ=${nice(delta, 3)}`;
        if (delta >= 0) {
          const r1 = (-state.b + Math.sqrt(delta)) / (2 * state.a);
          const r2 = (-state.b - Math.sqrt(delta)) / (2 * state.a);
          text += ` | 根 x1=${nice(r1, 3)}, x2=${nice(r2, 3)}`;
        } else {
          text += " | 无实根";
        }
      } else {
        text = "a=0 时退化为一次函数";
      }
      info.textContent = text;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update() {
        draw();
      },
      exportData() {
        return [{ a: state.a, b: state.b, c: state.c }];
      },
    };
  }

  function initFunctionPlotter() {
    const canvas = makeCanvas("funcCanvas");
    const input = $("funcInput");
    const xMinInput = $("funcXMin");
    const xMaxInput = $("funcXMax");
    const samplesInput = $("funcSamples");
    const plotBtn = $("funcPlotBtn");
    const demoBtn = $("funcDemoBtn");
    const resetViewBtn = $("funcResetViewBtn");
    const clearBtn = $("funcClearBtn");
    const info = $("funcInfo");
    const palette = ["#5ce8dc", "#ff9d68", "#79b0ff", "#ffe07a", "#f39cff", "#7fe89f"];
    const plotPad = { l: 54, r: 20, t: 20, b: 36 };
    const mathScope = {
      sin: Math.sin,
      cos: Math.cos,
      tan: Math.tan,
      asin: Math.asin,
      acos: Math.acos,
      atan: Math.atan,
      sinh: Math.sinh,
      cosh: Math.cosh,
      tanh: Math.tanh,
      abs: Math.abs,
      sqrt: Math.sqrt,
      exp: Math.exp,
      log: Math.log,
      pow: Math.pow,
      floor: Math.floor,
      ceil: Math.ceil,
      round: Math.round,
      min: Math.min,
      max: Math.max,
      PI: Math.PI,
      E: Math.E,
      sec: (x) => 1 / Math.cos(x),
      csc: (x) => 1 / Math.sin(x),
      cot: (x) => 1 / Math.tan(x),
    };
    const state = {
      xMin: Number(xMinInput.value),
      xMax: Number(xMaxInput.value),
      samples: Number(samplesInput.value),
      compiled: [],
      series: [],
      rows: [],
      messages: [],
      yMin: -1,
      yMax: 1,
      dirty: true,
      dragging: false,
      dragX: 0,
    };

    function normalizeRange() {
      let xMin = Number(xMinInput.value);
      let xMax = Number(xMaxInput.value);
      if (xMax - xMin < 0.5) {
        if (document.activeElement === xMinInput) {
          xMax = clamp(xMin + 0.5, Number(xMaxInput.min), Number(xMaxInput.max));
          xMaxInput.value = String(xMax);
          syncReadout(xMaxInput);
        } else {
          xMin = clamp(xMax - 0.5, Number(xMinInput.min), Number(xMinInput.max));
          xMinInput.value = String(xMin);
          syncReadout(xMinInput);
        }
      }
    }

    function applyXRange(nextMin, nextMax) {
      if (!Number.isFinite(nextMin) || !Number.isFinite(nextMax)) return;
      let xMin = nextMin;
      let xMax = nextMax;
      if (xMax - xMin < 0.5) {
        const mid = (xMin + xMax) * 0.5;
        xMin = mid - 0.25;
        xMax = mid + 0.25;
      }
      const minBound = Number(xMinInput.min);
      const maxBound = Number(xMaxInput.max);
      const fullSpan = maxBound - minBound;
      let span = xMax - xMin;
      if (span > fullSpan) {
        xMin = minBound;
        xMax = maxBound;
        span = fullSpan;
      }
      if (xMin < minBound) {
        xMin = minBound;
        xMax = xMin + span;
      }
      if (xMax > maxBound) {
        xMax = maxBound;
        xMin = xMax - span;
      }
      xMinInput.value = String(xMin);
      xMaxInput.value = String(xMax);
      syncReadout(xMinInput);
      syncReadout(xMaxInput);
      resample();
    }

    function preprocessExpression(raw) {
      let expr = raw.trim();
      expr = expr.replace(/π/g, "pi");
      expr = expr.replace(/\s+/g, "");
      expr = expr.replace(/\^/g, "**");
      expr = expr.replace(/\bln\b/gi, "log");
      expr = expr.replace(/\bpi\b/gi, "PI");
      expr = expr.replace(/\be\b/g, "E");
      expr = expr.replace(/(\d)([a-zA-Z(])/g, "$1*$2");
      expr = expr.replace(/([xX\)])(\d)/g, "$1*$2");
      expr = expr.replace(/([xX\)])([a-zA-Z])/g, "$1*$2");
      expr = expr.replace(/(\))(\()/g, "$1*$2");
      expr = expr.replace(/\bX\b/g, "x");
      return expr;
    }

    function compileExpression(raw, index) {
      const text = raw.trim();
      if (!text) return null;
      if (!/^[0-9A-Za-z_+\-*/^().,\sπ]+$/.test(text)) {
        throw new Error("包含不支持字符");
      }
      const expr = preprocessExpression(text);
      const fn = new Function(
        "x",
        "M",
        `"use strict";
const {sin,cos,tan,asin,acos,atan,sinh,cosh,tanh,abs,sqrt,exp,log,pow,floor,ceil,round,min,max,PI,E,sec,csc,cot}=M;
return (${expr});`
      );
      const probe = Number(fn(0, mathScope));
      if (!Number.isFinite(probe) && !Number.isNaN(probe)) {
        throw new Error("表达式不可计算");
      }
      return {
        raw: text,
        expr,
        fn,
        color: palette[index % palette.length],
      };
    }

    function parseFunctions() {
      const lines = (input.value || "")
        .split(/\n|;/)
        .map((line) => line.trim())
        .filter(Boolean);
      state.compiled = [];
      state.messages = [];
      if (!lines.length) {
        state.messages.push("请输入至少一条函数表达式");
        return;
      }
      lines.forEach((line, idx) => {
        try {
          const built = compileExpression(line, idx);
          if (built) state.compiled.push(built);
        } catch (error) {
          state.messages.push(`第${idx + 1}条错误：${error.message}`);
        }
      });
      if (!state.compiled.length && !state.messages.length) {
        state.messages.push("没有可绘制函数");
      }
    }

    function resample() {
      normalizeRange();
      state.xMin = Number(xMinInput.value);
      state.xMax = Number(xMaxInput.value);
      state.samples = Number(samplesInput.value);
      parseFunctions();

      state.series = state.compiled.map((item) => ({
        label: item.raw,
        color: item.color,
        points: [],
      }));
      state.rows = [];

      let yMin = Infinity;
      let yMax = -Infinity;
      const finiteYs = [];
      const total = state.samples;
      const span = state.xMax - state.xMin;

      for (let i = 0; i <= total; i += 1) {
        const x = state.xMin + (span * i) / total;
        const row = { x: Number(x.toFixed(8)) };
        state.compiled.forEach((item, idx) => {
          let y = NaN;
          try {
            y = Number(item.fn(x, mathScope));
          } catch (_) {
            y = NaN;
          }
          if (!Number.isFinite(y)) y = NaN;
          state.series[idx].points.push({ x, y });
          row[`f${idx + 1}:${item.raw}`] = Number.isFinite(y) ? Number(y.toFixed(10)) : "";
          if (Number.isFinite(y)) {
            finiteYs.push(y);
            if (y < yMin) yMin = y;
            if (y > yMax) yMax = y;
          }
        });
        state.rows.push(row);
      }

      if (finiteYs.length > 30) {
        const sorted = finiteYs.slice().sort((a, b) => a - b);
        const lo = sorted[Math.floor((sorted.length - 1) * 0.02)];
        const hi = sorted[Math.floor((sorted.length - 1) * 0.98)];
        if (Number.isFinite(lo) && Number.isFinite(hi) && hi > lo) {
          yMin = lo;
          yMax = hi;
        }
      }

      if (!Number.isFinite(yMin) || !Number.isFinite(yMax)) {
        yMin = -1;
        yMax = 1;
      }
      if (Math.abs(yMax - yMin) < 1e-9) {
        yMin -= 1;
        yMax += 1;
      }
      const pad = (yMax - yMin) * 0.1;
      state.yMin = yMin - pad;
      state.yMax = yMax + pad;
      state.dirty = true;

      let text = `函数 ${state.compiled.length} 条 | x∈[${nice(state.xMin, 2)}, ${nice(state.xMax, 2)}] | y∈[${nice(state.yMin, 2)}, ${nice(state.yMax, 2)}]`;
      if (state.messages.length) text += ` | ${state.messages.join("；")}`;
      info.textContent = text;
    }

    function draw() {
      if (!state.dirty) return;
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const padL = plotPad.l;
      const padR = plotPad.r;
      const padT = plotPad.t;
      const padB = plotPad.b;
      const xMin = state.xMin;
      const xMax = state.xMax;
      const yMin = state.yMin;
      const yMax = state.yMax;
      const toX = (x) => padL + ((x - xMin) * (w - padL - padR)) / (xMax - xMin);
      const toY = (y) => h - padB - ((y - yMin) * (h - padT - padB)) / (yMax - yMin);

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#0b1522";
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(168,194,218,0.18)";
      ctx.lineWidth = 1;
      const xTicks = 10;
      const yTicks = 8;
      for (let i = 0; i <= xTicks; i += 1) {
        const x = xMin + ((xMax - xMin) * i) / xTicks;
        const px = toX(x);
        ctx.beginPath();
        ctx.moveTo(px, padT);
        ctx.lineTo(px, h - padB);
        ctx.stroke();
      }
      for (let i = 0; i <= yTicks; i += 1) {
        const y = yMin + ((yMax - yMin) * i) / yTicks;
        const py = toY(y);
        ctx.beginPath();
        ctx.moveTo(padL, py);
        ctx.lineTo(w - padR, py);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(124,230,223,0.88)";
      ctx.lineWidth = 1.5;
      if (xMin <= 0 && xMax >= 0) {
        const x0 = toX(0);
        ctx.beginPath();
        ctx.moveTo(x0, padT);
        ctx.lineTo(x0, h - padB);
        ctx.stroke();
      }
      if (yMin <= 0 && yMax >= 0) {
        const y0 = toY(0);
        ctx.beginPath();
        ctx.moveTo(padL, y0);
        ctx.lineTo(w - padR, y0);
        ctx.stroke();
      }

      state.series.forEach((series) => {
        ctx.strokeStyle = series.color;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        let started = false;
        series.points.forEach((p) => {
          if (!Number.isFinite(p.y)) {
            started = false;
            return;
          }
          const px = toX(p.x);
          const py = toY(p.y);
          if (!started) {
            ctx.moveTo(px, py);
            started = true;
          } else {
            ctx.lineTo(px, py);
          }
        });
        ctx.stroke();
      });

      ctx.fillStyle = "#b8cad9";
      ctx.font = "12px Sora, Noto Sans SC, sans-serif";
      for (let i = 0; i <= xTicks; i += 2) {
        const x = xMin + ((xMax - xMin) * i) / xTicks;
        const px = toX(x);
        ctx.fillText(nice(x, 2), px - 10, h - 12);
      }
      for (let i = 0; i <= yTicks; i += 2) {
        const y = yMin + ((yMax - yMin) * i) / yTicks;
        const py = toY(y);
        ctx.fillText(nice(y, 2), 8, py + 4);
      }

      ctx.fillStyle = "#dceffd";
      ctx.fillText("x", w - 16, h - 14);
      ctx.fillText("y", padL + 6, padT + 14);

      let legendY = padT + 8;
      state.series.forEach((series, idx) => {
        ctx.fillStyle = series.color;
        ctx.fillRect(w - 250, legendY, 12, 3);
        ctx.fillStyle = "#c8def0";
        ctx.fillText(`f${idx + 1}(x) = ${series.label}`, w - 232, legendY + 6);
        legendY += 18;
      });

      if (!state.series.length) {
        ctx.fillStyle = "#ffb7aa";
        ctx.font = "14px Sora, Noto Sans SC, sans-serif";
        ctx.fillText("请输入函数后点击“绘制函数”", padL + 10, padT + 28);
      }

      state.dirty = false;
    }

    [xMinInput, xMaxInput, samplesInput].forEach((inputEl) => {
      inputEl.addEventListener("input", resample);
    });
    plotBtn.addEventListener("click", resample);
    demoBtn.addEventListener("click", () => {
      input.value = "sin(x)\n0.2*x^3-2*x\ncos(x)+0.5";
      resample();
    });
    clearBtn.addEventListener("click", () => {
      input.value = "";
      resample();
    });
    resetViewBtn?.addEventListener("click", () => {
      xMinInput.value = "-10";
      xMaxInput.value = "10";
      syncReadout(xMinInput);
      syncReadout(xMaxInput);
      resample();
    });
    input.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
        resample();
      }
    });

    canvas.canvas.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const rect = canvas.canvas.getBoundingClientRect();
        const px = event.clientX - rect.left;
        const plotWidth = Math.max(50, canvas.w - plotPad.l - plotPad.r);
        const ratio = clamp((px - plotPad.l) / plotWidth, 0, 1);
        const centerX = state.xMin + (state.xMax - state.xMin) * ratio;
        const zoom = event.deltaY < 0 ? 0.88 : 1.14;
        let span = (state.xMax - state.xMin) * zoom;
        span = clamp(span, 0.2, 1000);
        const newMin = centerX - span * ratio;
        const newMax = newMin + span;
        applyXRange(newMin, newMax);
      },
      { passive: false }
    );

    canvas.canvas.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      state.dragging = true;
      state.dragX = event.clientX;
      canvas.canvas.classList.add("dragging");
      event.preventDefault();
    });

    window.addEventListener("mousemove", (event) => {
      if (!state.dragging) return;
      const dx = event.clientX - state.dragX;
      state.dragX = event.clientX;
      const plotWidth = Math.max(50, canvas.w - plotPad.l - plotPad.r);
      const shift = -(dx / plotWidth) * (state.xMax - state.xMin);
      applyXRange(state.xMin + shift, state.xMax + shift);
    });

    window.addEventListener("mouseup", () => {
      if (!state.dragging) return;
      state.dragging = false;
      canvas.canvas.classList.remove("dragging");
    });

    canvas.canvas.addEventListener("dblclick", () => {
      xMinInput.value = "-10";
      xMaxInput.value = "10";
      syncReadout(xMinInput);
      syncReadout(xMaxInput);
      resample();
    });

    resample();

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        state.dirty = true;
      },
      onActivate() {
        state.dirty = true;
      },
      update() {
        draw();
      },
      exportData() {
        return state.rows;
      },
    };
  }

  function initFractal() {
    const canvas = makeCanvas("fractalCanvas");
    const typeSel = $("fractalType");
    const kochInput = $("kochIter");
    const mandelInput = $("mandelIter");
    const resetBtn = $("fractalReset");
    const state = { type: typeSel.value, kochIter: Number(kochInput.value), mandelIter: Number(mandelInput.value), centerX: -0.6, centerY: 0, scale: 3.0, needsRender: true, image: null, dragging: false, dragX: 0, dragY: 0 };

    function palette(t) {
      return [Math.floor(9 * (1 - t) * t * t * t * 255), Math.floor(15 * (1 - t) * (1 - t) * t * t * 255), Math.floor(8.5 * (1 - t) * (1 - t) * (1 - t) * t * 255)];
    }

    function kochStep(points) {
      const out = [];
      for (let i = 0; i < points.length - 1; i += 1) {
        const p = points[i], q = points[i + 1];
        const dx = (q.x - p.x) / 3, dy = (q.y - p.y) / 3;
        const a = { x: p.x + dx, y: p.y + dy };
        const c = { x: p.x + 2 * dx, y: p.y + 2 * dy };
        const ang = -Math.PI / 3;
        out.push(p, a, { x: a.x + dx * Math.cos(ang) - dy * Math.sin(ang), y: a.y + dx * Math.sin(ang) + dy * Math.cos(ang) }, c);
      }
      out.push(points[points.length - 1]);
      return out;
    }

    function drawKoch() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const r = Math.min(w, h) * 0.33;
      const cx = w * 0.5;
      const cy = h * 0.57;
      let points = [
        { x: cx + r * Math.cos(-Math.PI / 2), y: cy + r * Math.sin(-Math.PI / 2) },
        { x: cx + r * Math.cos(-Math.PI / 2 + (2 * Math.PI) / 3), y: cy + r * Math.sin(-Math.PI / 2 + (2 * Math.PI) / 3) },
        { x: cx + r * Math.cos(-Math.PI / 2 + (4 * Math.PI) / 3), y: cy + r * Math.sin(-Math.PI / 2 + (4 * Math.PI) / 3) },
        { x: cx + r * Math.cos(-Math.PI / 2), y: cy + r * Math.sin(-Math.PI / 2) },
      ];
      for (let i = 0; i < state.kochIter; i += 1) points = kochStep(points);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.fillStyle = "#2f5060";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`迭代层级: ${state.kochIter}`, 26, 34);
    }

    function renderMandelbrot() {
      const ctx = canvas.ctx;
      const w = Math.max(1, Math.floor(canvas.w));
      const h = Math.max(1, Math.floor(canvas.h));
      const img = ctx.createImageData(w, h);
      const data = img.data;
      const aspect = w / h;
      let ptr = 0;
      for (let py = 0; py < h; py += 1) {
        const y0 = state.centerY + ((py / h) - 0.5) * state.scale;
        for (let px = 0; px < w; px += 1) {
          const x0 = state.centerX + ((px / w) - 0.5) * state.scale * aspect;
          let x = 0, y = 0, iter = 0;
          while (x * x + y * y <= 4 && iter < state.mandelIter) {
            const xNew = x * x - y * y + x0;
            y = 2 * x * y + y0;
            x = xNew;
            iter += 1;
          }
          if (iter >= state.mandelIter) {
            data[ptr] = 12;
            data[ptr + 1] = 20;
            data[ptr + 2] = 28;
            data[ptr + 3] = 255;
          } else {
            const [r, g, b] = palette(iter / state.mandelIter);
            data[ptr] = r;
            data[ptr + 1] = g;
            data[ptr + 2] = b;
            data[ptr + 3] = 255;
          }
          ptr += 4;
        }
      }
      state.image = img;
      state.needsRender = false;
    }

    function drawMandelbrot() {
      if (state.needsRender || !state.image) renderMandelbrot();
      const ctx = canvas.ctx;
      ctx.putImageData(state.image, 0, 0);
      ctx.fillStyle = "#ffffffd9";
      ctx.fillRect(14, 14, 360, 66);
      ctx.fillStyle = "#203f50";
      ctx.font = "13px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`中心: (${nice(state.centerX, 5)}, ${nice(state.centerY, 5)})`, 24, 38);
      ctx.fillText(`缩放: ${nice(state.scale, 5)}  迭代: ${state.mandelIter}`, 24, 60);
    }

    typeSel.addEventListener("change", () => { state.type = typeSel.value; state.needsRender = true; });
    kochInput.addEventListener("input", () => { state.kochIter = Number(kochInput.value); });
    mandelInput.addEventListener("input", () => { state.mandelIter = Number(mandelInput.value); state.needsRender = true; });
    resetBtn.addEventListener("click", () => { state.centerX = -0.6; state.centerY = 0; state.scale = 3.0; state.needsRender = true; });

    canvas.canvas.addEventListener("wheel", (event) => {
      if (state.type !== "mandelbrot") return;
      event.preventDefault();
      const rect = canvas.canvas.getBoundingClientRect();
      const px = event.clientX - rect.left;
      const py = event.clientY - rect.top;
      const aspect = canvas.w / canvas.h;
      const zx = state.centerX + ((px / canvas.w) - 0.5) * state.scale * aspect;
      const zy = state.centerY + ((py / canvas.h) - 0.5) * state.scale;
      const zoom = event.deltaY < 0 ? 0.84 : 1.2;
      state.scale *= zoom;
      state.centerX = zx - ((px / canvas.w) - 0.5) * state.scale * aspect;
      state.centerY = zy - ((py / canvas.h) - 0.5) * state.scale;
      state.needsRender = true;
    }, { passive: false });

    canvas.canvas.addEventListener("mousedown", (event) => {
      if (state.type !== "mandelbrot") return;
      state.dragging = true;
      state.dragX = event.clientX;
      state.dragY = event.clientY;
    });
    window.addEventListener("mouseup", () => { state.dragging = false; });
    window.addEventListener("mousemove", (event) => {
      if (!state.dragging || state.type !== "mandelbrot") return;
      const dx = event.clientX - state.dragX;
      const dy = event.clientY - state.dragY;
      state.dragX = event.clientX;
      state.dragY = event.clientY;
      const aspect = canvas.w / canvas.h;
      state.centerX -= (dx / canvas.w) * state.scale * aspect;
      state.centerY -= (dy / canvas.h) * state.scale;
      state.needsRender = true;
    });

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        state.needsRender = true;
      },
      update() {
        if (state.type === "koch") drawKoch();
        else drawMandelbrot();
      },
      exportData() {
        return [{ type: state.type, koch_iter: state.kochIter, mandelbrot_iter: state.mandelIter, center_x: nice(state.centerX, 7), center_y: nice(state.centerY, 7), scale: nice(state.scale, 7) }];
      },
    };
  }

  function initProjectile() {
    const canvas = makeCanvas("projCanvas");
    const v0Input = $("projV0");
    const hInput = $("projH");
    const gInput = $("projG");
    const toggleBtn = $("projToggle");
    const resetBtn = $("projReset");
    const state = { v0: Number(v0Input.value), h0: Number(hInput.value), g: Number(gInput.value), t: 0, running: true, trail: [] };

    function reset() {
      state.v0 = Number(v0Input.value);
      state.h0 = Number(hInput.value);
      state.g = Number(gInput.value);
      state.t = 0;
      state.running = true;
      state.trail = [];
      toggleBtn.textContent = "暂停";
    }
    [v0Input, hInput, gInput].forEach((input) => input.addEventListener("input", reset));
    toggleBtn.addEventListener("click", () => {
      state.running = !state.running;
      toggleBtn.textContent = state.running ? "暂停" : "继续";
    });
    resetBtn.addEventListener("click", reset);
    reset();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const originX = 90;
      const groundY = h * 0.85;
      const sy = (h * 0.62) / Math.max(20, state.h0 * 1.1);
      const tFall = Math.sqrt((2 * state.h0) / state.g);
      const xMax = Math.max(1, state.v0 * tFall);
      const sx = (w * 0.66) / xMax;
      const tShown = Math.min(state.t, tFall);
      const yShown = Math.max(0, state.h0 - 0.5 * state.g * tShown * tShown);
      const xProj = state.v0 * tShown;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1f415275";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(40, groundY);
      ctx.lineTo(w - 30, groundY);
      ctx.stroke();
      ctx.fillStyle = "#214554";
      ctx.fillText("地面", 46, groundY + 18);

      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 2;
      ctx.beginPath();
      state.trail.forEach((tt, idx) => {
        const y = Math.max(0, state.h0 - 0.5 * state.g * tt * tt);
        const px = originX + state.v0 * tt * sx;
        const py = groundY - y * sy;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
      ctx.strokeStyle = "#ef8354";
      ctx.beginPath();
      state.trail.forEach((tt, idx) => {
        const y = Math.max(0, state.h0 - 0.5 * state.g * tt * tt);
        const py = groundY - y * sy;
        if (idx === 0) ctx.moveTo(originX, py);
        else ctx.lineTo(originX, py);
      });
      ctx.stroke();

      const freeX = originX;
      const freeY = groundY - yShown * sy;
      const projX = originX + xProj * sx;
      const projY = groundY - yShown * sy;
      ctx.fillStyle = "#ef8354";
      ctx.beginPath();
      ctx.arc(freeX, freeY, 8, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#0f8b8d";
      ctx.beginPath();
      ctx.arc(projX, projY, 8, 0, TAU);
      ctx.fill();
      const vy = -state.g * tShown;
      drawArrow(ctx, freeX, freeY, freeX, freeY + vy * 3, "#b24f2e", 2);
      drawArrow(ctx, projX, projY, projX + state.v0 * 2.1, projY + vy * 3, "#0d6f8d", 2);
      ctx.fillStyle = "#173f52";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`t=${nice(tShown, 3)}s  y=${nice(yShown, 3)}m`, 32, 34);
      ctx.fillText(`自由落体速度 vy=${nice(vy, 2)} m/s`, 32, 56);
      ctx.fillText(`平抛速度 (vx, vy)=(${nice(state.v0, 2)}, ${nice(vy, 2)}) m/s`, 32, 78);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      onActivate() {
        if (!state.trail.length) reset();
      },
      update(dt) {
        if (state.running) {
          state.t += dt;
          state.trail.push(state.t);
          if (state.trail.length > 500) state.trail.shift();
          if (state.h0 - 0.5 * state.g * state.t * state.t <= 0) state.running = false;
        }
        draw();
      },
      exportData() {
        return state.trail.slice(-180).map((t) => {
          const y = Math.max(0, state.h0 - 0.5 * state.g * t * t);
          return { t: nice(t, 4), freefall_x: 0, freefall_y: nice(y, 4), projectile_x: nice(state.v0 * t, 4), projectile_y: nice(y, 4) };
        });
      },
    };
  }

  function initMomentum() {
    const canvas = makeCanvas("momCanvas");
    const m1Input = $("momM1");
    const m2Input = $("momM2");
    const v1Input = $("momV1");
    const v2Input = $("momV2");
    const resetBtn = $("momReset");
    const info = $("momInfo");
    const state = { m1: Number(m1Input.value), m2: Number(m2Input.value), v1: Number(v1Input.value), v2: Number(v2Input.value), x1: 0, x2: 0, r1: 0, r2: 0, collided: false, initialV1: Number(v1Input.value), initialV2: Number(v2Input.value) };

    function reset() {
      state.m1 = Number(m1Input.value);
      state.m2 = Number(m2Input.value);
      state.v1 = Number(v1Input.value);
      state.v2 = Number(v2Input.value);
      state.initialV1 = state.v1;
      state.initialV2 = state.v2;
      state.r1 = 12 + state.m1 * 4;
      state.r2 = 12 + state.m2 * 4;
      state.x1 = canvas.w * 0.2;
      state.x2 = canvas.w * 0.8;
      state.collided = false;
    }

    [m1Input, m2Input, v1Input, v2Input].forEach((input) => input.addEventListener("input", reset));
    resetBtn.addEventListener("click", reset);
    reset();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const y = h * 0.66;
      const p0 = state.m1 * state.initialV1 + state.m2 * state.initialV2;
      const pNow = state.m1 * state.v1 + state.m2 * state.v2;
      const e0 = 0.5 * state.m1 * state.initialV1 ** 2 + 0.5 * state.m2 * state.initialV2 ** 2;
      const eNow = 0.5 * state.m1 * state.v1 ** 2 + 0.5 * state.m2 * state.v2 ** 2;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1d3f5178";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(28, y + state.r1 + 8);
      ctx.lineTo(w - 28, y + state.r2 + 8);
      ctx.stroke();

      ctx.fillStyle = "#ef8354";
      ctx.beginPath();
      ctx.arc(state.x1, y, state.r1, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.font = "12px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`m1=${nice(state.m1, 1)}`, state.x1 - state.r1 * 0.8, y + 4);

      ctx.fillStyle = "#0f8b8d";
      ctx.beginPath();
      ctx.arc(state.x2, y, state.r2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText(`m2=${nice(state.m2, 1)}`, state.x2 - state.r2 * 0.8, y + 4);

      drawArrow(ctx, state.x1, y - state.r1 - 12, state.x1 + state.v1 * 12, y - state.r1 - 12, "#b8502a", 2);
      drawArrow(ctx, state.x2, y - state.r2 - 12, state.x2 + state.v2 * 12, y - state.r2 - 12, "#0d6f8d", 2);

      ctx.fillStyle = "#173c4f";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`当前速度: v1=${nice(state.v1, 2)}  v2=${nice(state.v2, 2)}`, 28, 36);
      ctx.fillText(`总动量: 初始 ${nice(p0, 4)}  当前 ${nice(pNow, 4)}`, 28, 58);
      ctx.fillText(`总动能: 初始 ${nice(e0, 4)}  当前 ${nice(eNow, 4)}`, 28, 80);
      info.textContent = `动量偏差: ${nice(pNow - p0, 6)} | 动能偏差: ${nice(eNow - e0, 6)}`;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        reset();
      },
      update(dt) {
        const w = canvas.w;
        const speedScale = 30;
        state.x1 += state.v1 * speedScale * dt;
        state.x2 += state.v2 * speedScale * dt;
        if (!state.collided && state.x1 + state.r1 >= state.x2 - state.r2 && state.v1 > state.v2) {
          const u1 = state.v1;
          const u2 = state.v2;
          state.v1 = ((state.m1 - state.m2) / (state.m1 + state.m2)) * u1 + (2 * state.m2 / (state.m1 + state.m2)) * u2;
          state.v2 = (2 * state.m1 / (state.m1 + state.m2)) * u1 + ((state.m2 - state.m1) / (state.m1 + state.m2)) * u2;
          state.collided = true;
        }
        if (state.x1 - state.r1 < 28 || state.x1 + state.r1 > w - 28) state.v1 *= -1;
        if (state.x2 - state.r2 < 28 || state.x2 + state.r2 > w - 28) state.v2 *= -1;
        if (Math.abs(state.x1 - state.x2) > canvas.w * 0.65) state.collided = false;
        draw();
      },
      exportData() {
        return [{ m1: state.m1, m2: state.m2, v1_initial: state.initialV1, v2_initial: state.initialV2, v1_current: state.v1, v2_current: state.v2, momentum_initial: state.m1 * state.initialV1 + state.m2 * state.initialV2, momentum_current: state.m1 * state.v1 + state.m2 * state.v2 }];
      },
    };
  }

  function initPendulum() {
    const canvas = makeCanvas("penCanvas");
    const lInput = $("penL");
    const gInput = $("penG");
    const thetaInput = $("penTheta");
    const dampInput = $("penDamp");
    const resetBtn = $("penReset");
    const info = $("penInfo");
    const state = { L: Number(lInput.value), g: Number(gInput.value), theta0: Number(thetaInput.value) * Math.PI / 180, damping: Number(dampInput.value), theta: 0, omega: 0, time: 0, maxima: [], prevOmega: 0 };

    function reset() {
      state.L = Number(lInput.value);
      state.g = Number(gInput.value);
      state.theta0 = Number(thetaInput.value) * Math.PI / 180;
      state.damping = Number(dampInput.value);
      state.theta = state.theta0;
      state.omega = 0;
      state.prevOmega = 0;
      state.time = 0;
      state.maxima = [];
    }

    [lInput, gInput, thetaInput, dampInput].forEach((input) => input.addEventListener("input", reset));
    resetBtn.addEventListener("click", reset);
    reset();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const cx = w * 0.5;
      const topY = h * 0.14;
      const lengthPx = clamp((state.L / 5) * (h * 0.6), 90, h * 0.68);
      const bx = cx + lengthPx * Math.sin(state.theta);
      const by = topY + lengthPx * Math.cos(state.theta);
      const theoryT = TAU * Math.sqrt(state.L / state.g);
      const measured = state.maxima.length >= 2 ? state.maxima[state.maxima.length - 1] - state.maxima[state.maxima.length - 2] : "";

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#174054";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(cx - 90, topY);
      ctx.lineTo(cx + 90, topY);
      ctx.stroke();
      ctx.strokeStyle = "#285668";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.fillStyle = "#ef8354";
      ctx.beginPath();
      ctx.arc(bx, by, 14, 0, TAU);
      ctx.fill();
      ctx.strokeStyle = "#0f8b8d66";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, topY, lengthPx, Math.PI / 2 - state.theta0, Math.PI / 2 + state.theta0);
      ctx.stroke();
      ctx.fillStyle = "#173d4f";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`θ=${nice(state.theta * 180 / Math.PI, 2)}°  ω=${nice(state.omega, 3)} rad/s`, 24, 34);
      ctx.fillText(`理论周期 T≈${nice(theoryT, 4)}s`, 24, 56);
      if (measured !== "") ctx.fillText(`仿真周期 T≈${nice(measured, 4)}s`, 24, 78);
      info.textContent = `L=${nice(state.L, 2)}m, g=${nice(state.g, 2)}m/s², 阻尼=${nice(state.damping, 4)}`;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update(dt) {
        let remain = dt;
        const step = 0.008;
        while (remain > 0) {
          const h = Math.min(step, remain);
          const alpha = -(state.g / state.L) * Math.sin(state.theta) - state.damping * state.omega;
          state.prevOmega = state.omega;
          state.omega += alpha * h;
          state.theta += state.omega * h;
          state.time += h;
          if (state.prevOmega > 0 && state.omega <= 0) {
            state.maxima.push(state.time);
            if (state.maxima.length > 10) state.maxima.shift();
          }
          remain -= h;
        }
        draw();
      },
      exportData() {
        const theoryT = TAU * Math.sqrt(state.L / state.g);
        const measured = state.maxima.length >= 2 ? state.maxima[state.maxima.length - 1] - state.maxima[state.maxima.length - 2] : "";
        return [{ length: state.L, gravity: state.g, damping: state.damping, theta_rad: state.theta, omega: state.omega, period_theory: theoryT, period_measured: measured }];
      },
    };
  }

  function initElectrostatic() {
    const canvas = makeCanvas("fieldCanvas");
    const q1Input = $("fieldQ1");
    const q2Input = $("fieldQ2");
    const x1Input = $("fieldX1");
    const x2Input = $("fieldX2");
    const y1Input = $("fieldY1");
    const y2Input = $("fieldY2");
    const state = { charges: [], lines: [], dirty: true };

    function getParams() {
      return { q1: Number(q1Input.value), q2: Number(q2Input.value), x1: Number(x1Input.value) / 100, x2: Number(x2Input.value) / 100, y1: Number(y1Input.value) / 100, y2: Number(y2Input.value) / 100 };
    }

    function fieldAt(x, y, charges) {
      let ex = 0, ey = 0;
      charges.forEach((c) => {
        const dx = x - c.x;
        const dy = y - c.y;
        const r2 = dx * dx + dy * dy + 18;
        const inv = 1 / Math.pow(r2, 1.5);
        ex += c.q * dx * inv;
        ey += c.q * dy * inv;
      });
      return { ex, ey };
    }

    function rebuild() {
      const p = getParams();
      const w = canvas.w;
      const h = canvas.h;
      const charges = [
        { q: p.q1, x: w * p.x1, y: h * p.y1 },
        { q: p.q2, x: w * p.x2, y: h * p.y2 },
      ];
      state.charges = charges;
      const sources = charges.map((c, idx) => ({ ...c, idx })).filter((c) => c.q > 0);
      const useSource = sources.length ? sources.map((s) => ({ ...s, dir: 1 })) : charges.map((c, idx) => ({ ...c, idx, dir: -1 })).filter((c) => c.q < 0);
      const lines = [];
      useSource.forEach((src) => {
        const count = Math.max(10, Math.round(Math.abs(src.q) * 10));
        for (let i = 0; i < count; i += 1) {
          const a = TAU * i / count;
          let x = src.x + Math.cos(a) * 8;
          let y = src.y + Math.sin(a) * 8;
          const pts = [];
          for (let step = 0; step < 440; step += 1) {
            pts.push({ x, y });
            const f = fieldAt(x, y, charges);
            const mag = Math.hypot(f.ex, f.ey);
            if (mag < 1e-6) break;
            x += src.dir * (f.ex / mag) * 3;
            y += src.dir * (f.ey / mag) * 3;
            if (x < 0 || x > w || y < 0 || y > h) break;
            let hit = false;
            for (let c = 0; c < charges.length; c += 1) {
              if (Math.hypot(x - charges[c].x, y - charges[c].y) < 9) {
                if (c !== src.idx) hit = true;
                break;
              }
            }
            if (hit) break;
          }
          if (pts.length > 4) lines.push(pts);
        }
      });
      state.lines = lines;
      state.dirty = true;
    }

    [q1Input, q2Input, x1Input, x2Input, y1Input, y2Input].forEach((input) => input.addEventListener("input", rebuild));
    rebuild();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1f42531f";
      ctx.lineWidth = 1;
      for (let x = 0; x <= w; x += 26) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y <= h; y += 26) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = "#0f8b8d99";
      ctx.lineWidth = 1.3;
      state.lines.forEach((line) => {
        ctx.beginPath();
        line.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.stroke();
      });
      state.charges.forEach((c, idx) => {
        const positive = c.q >= 0;
        ctx.fillStyle = positive ? "#ef8354" : "#2a6f97";
        ctx.beginPath();
        ctx.arc(c.x, c.y, 10 + Math.abs(c.q), 0, TAU);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.font = "700 14px Space Grotesk, Noto Sans SC, sans-serif";
        ctx.fillText(positive ? "+" : "-", c.x - 4, c.y + 5);
        ctx.fillStyle = "#204655";
        ctx.font = "12px Space Grotesk, Noto Sans SC, sans-serif";
        ctx.fillText(`q${idx + 1}=${nice(c.q, 2)}`, c.x + 14, c.y - 10);
      });
      ctx.fillStyle = "#214857";
      ctx.fillText("电场线方向定义为正试探电荷受力方向", 24, 30);
      state.dirty = false;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        rebuild();
      },
      update() {
        if (state.dirty) draw();
      },
      onActivate() {
        state.dirty = true;
      },
      exportData() {
        const samplePoints = [
          { name: "center", x: canvas.w * 0.5, y: canvas.h * 0.5 },
          { name: "left", x: canvas.w * 0.2, y: canvas.h * 0.5 },
          { name: "right", x: canvas.w * 0.8, y: canvas.h * 0.5 },
        ];
        return samplePoints.map((s) => {
          const f = fieldAt(s.x, s.y, state.charges);
          return { point: s.name, x: nice(s.x, 2), y: nice(s.y, 2), Ex: nice(f.ex, 6), Ey: nice(f.ey, 6), Emag: nice(Math.hypot(f.ex, f.ey), 6) };
        });
      },
    };
  }

  function initLorentz() {
    const canvas = makeCanvas("lorCanvas");
    const qInput = $("lorQ");
    const mInput = $("lorM");
    const bInput = $("lorB");
    const vpInput = $("lorVp");
    const vzInput = $("lorVz");
    const resetBtn = $("lorReset");
    const state = { q: Number(qInput.value), m: Number(mInput.value), B: Number(bInput.value), vp: Number(vpInput.value), vz: Number(vzInput.value), t: 0, trail: [] };

    function reset() {
      state.q = Number(qInput.value);
      state.m = Number(mInput.value);
      state.B = Number(bInput.value);
      state.vp = Number(vpInput.value);
      state.vz = Number(vzInput.value);
      state.t = 0;
      state.trail = [];
    }
    [qInput, mInput, bInput, vpInput, vzInput].forEach((input) => input.addEventListener("input", reset));
    resetBtn.addEventListener("click", reset);
    reset();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const eps = 0.2;
      const qb = Math.abs(state.q * state.B);
      const omega = qb > eps ? state.q * state.B / state.m : 0;
      const radiusPhysical = qb > eps ? state.m * state.vp / qb : 0;
      const radiusPx = clamp(radiusPhysical * 0.05, 14, 90);
      const x = radiusPx * Math.cos(omega * state.t);
      const y = radiusPx * Math.sin(omega * state.t);
      const z = state.vz * state.t * 28;
      const px = w * 0.28 + x + z * 0.52;
      const py = h * 0.64 + y - z * 0.2;
      state.trail.push({ x: px, y: py });
      if (state.trail.length > 520) state.trail.shift();

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#ddeff6";
      for (let i = 0; i < 12; i += 1) {
        const bx = 40 + i * ((w - 80) / 11);
        for (let j = 0; j < 6; j += 1) {
          const by = 80 + j * ((h - 120) / 5);
          ctx.fillRect(bx - 1, by - 8, 2, 16);
          ctx.fillRect(bx - 8, by - 1, 16, 2);
        }
      }
      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      state.trail.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.fillStyle = "#ef8354";
      ctx.beginPath();
      ctx.arc(px, py, 8, 0, TAU);
      ctx.fill();
      const period = qb > eps ? TAU * state.m / qb : Infinity;
      ctx.fillStyle = "#173f52";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`q=${nice(state.q, 2)} m=${nice(state.m, 2)} B=${nice(state.B, 2)}`, 24, 34);
      ctx.fillText(`半径 r≈${nice(radiusPhysical, 3)}  周期 T≈${period === Infinity ? "∞" : nice(period, 4)}s`, 24, 58);
      ctx.fillText(`v⊥=${nice(state.vp, 2)}  v∥=${nice(state.vz, 2)}`, 24, 82);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        reset();
      },
      update(dt) {
        state.t += dt;
        draw();
      },
      exportData() {
        const qb = Math.abs(state.q * state.B);
        return [{ q: state.q, m: state.m, B: state.B, v_perp: state.vp, v_parallel: state.vz, radius: qb > 0.2 ? state.m * state.vp / qb : "", cyclotron_period: qb > 0.2 ? TAU * state.m / qb : "" }];
      },
    };
  }

  function initOptics() {
    const canvas = makeCanvas("optCanvas");
    const modeSel = $("optMode");
    const angleInput = $("optAngle");
    const n1Input = $("optN1");
    const n2Input = $("optN2");
    const lamInput = $("optLam");
    const dInput = $("optD");
    const lInput = $("optL");
    const state = { mode: modeSel.value, angle: Number(angleInput.value) * Math.PI / 180, n1: Number(n1Input.value), n2: Number(n2Input.value), lambda: Number(lamInput.value), d: Number(dInput.value), L: Number(lInput.value) };

    function sync() {
      state.mode = modeSel.value;
      state.angle = Number(angleInput.value) * Math.PI / 180;
      state.n1 = Number(n1Input.value);
      state.n2 = Number(n2Input.value);
      state.lambda = Number(lamInput.value);
      state.d = Number(dInput.value);
      state.L = Number(lInput.value);
    }
    [modeSel, angleInput, n1Input, n2Input, lamInput, dInput, lInput].forEach((el) => el.addEventListener("input", sync));
    sync();

    function drawRay() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const px = w * 0.48;
      const py = h * 0.52;
      const len = Math.min(w, h) * 0.38;
      const theta1 = state.angle;
      const sin2 = state.n1 * Math.sin(theta1) / state.n2;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#dff2ffb0";
      ctx.fillRect(0, 0, w, py);
      ctx.fillStyle = "#ffe9d9b8";
      ctx.fillRect(0, py, w, h - py);
      ctx.strokeStyle = "#1f41526f";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, py);
      ctx.lineTo(w, py);
      ctx.stroke();
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(px, 24);
      ctx.lineTo(px, h - 24);
      ctx.stroke();
      ctx.setLineDash([]);

      const inX = px - len * Math.sin(theta1);
      const inY = py - len * Math.cos(theta1);
      drawArrow(ctx, inX, inY, px, py, "#ef8354", 2);
      drawArrow(ctx, px, py, px + len * Math.sin(theta1), py - len * Math.cos(theta1), "#0f8b8d", 2);
      ctx.fillStyle = "#173f52";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      if (Math.abs(sin2) <= 1) {
        const theta2 = Math.asin(sin2);
        drawArrow(ctx, px, py, px + len * Math.sin(theta2), py + len * Math.cos(theta2), "#3b9a5f", 2.3);
        ctx.fillText(`θ₁=${nice(theta1 * 180 / Math.PI, 2)}°  θ₂=${nice(theta2 * 180 / Math.PI, 2)}°`, 24, 34);
      } else {
        ctx.fillText("发生全反射（无折射光）", 24, 34);
      }
      ctx.fillText(`n₁=${nice(state.n1, 2)} n₂=${nice(state.n2, 2)}`, 24, 56);
    }

    function drawDoubleSlit() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const slitX = w * 0.22;
      const screenX = w * 0.82;
      const cy = h * 0.5;
      const gapPx = 26 + (state.d - 0.1) / 0.9 * 90;
      const y1 = cy - gapPx * 0.5;
      const y2 = cy + gapPx * 0.5;
      const Lpx = Math.max(80, screenX - slitX);
      const lambdaPx = 9 + (state.lambda - 380) / 320 * 12;
      const color = waveLengthToRgb(state.lambda);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#203744";
      ctx.fillRect(slitX - 8, 0, 16, h);
      ctx.clearRect(slitX - 8, y1 - 4, 16, 8);
      ctx.clearRect(slitX - 8, y2 - 4, 16, 8);
      ctx.fillStyle = "#1e4254";
      ctx.fillRect(screenX, 10, 8, h - 20);
      for (let yy = 0; yy < h; yy += 1) {
        const dy1 = yy - y1;
        const dy2 = yy - y2;
        const phase = TAU * (Math.hypot(Lpx, dy2) - Math.hypot(Lpx, dy1)) / lambdaPx;
        const intensity = 0.5 * (1 + Math.cos(phase));
        const alpha = 0.08 + intensity * 0.92;
        ctx.fillStyle = color.replace("rgb", "rgba").replace(")", `,${alpha.toFixed(3)})`);
        ctx.fillRect(screenX + 8, yy, 34, 1);
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(slitX, y1);
      ctx.lineTo(screenX, cy);
      ctx.lineTo(slitX, y2);
      ctx.stroke();
      ctx.fillStyle = "#1a4051";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`λ=${state.lambda}nm  d=${nice(state.d, 3)}mm  L=${nice(state.L, 2)}m`, 24, 34);
      ctx.fillText("条纹亮度随路径差变化：I ∝ cos²(π d sinθ / λ)", 24, 56);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update() {
        if (state.mode === "ray") drawRay();
        else drawDoubleSlit();
      },
      exportData() {
        return [{ mode: state.mode, theta_incident_deg: nice(state.angle * 180 / Math.PI, 4), n1: state.n1, n2: state.n2, wavelength_nm: state.lambda, slit_distance_mm: state.d, screen_distance_m: state.L }];
      },
    };
  }

  function initDoppler() {
    const canvas = makeCanvas("dopCanvas");
    const cInput = $("dopC");
    const vsInput = $("dopVs");
    const fInput = $("dopF");
    const obsInput = $("dopObs");
    const resetBtn = $("dopReset");
    const info = $("dopInfo");
    const state = { c: Number(cInput.value), vs: Number(vsInput.value), f: Number(fInput.value), observer: Number(obsInput.value) / 100, sourceX: 0, dir: 1, waves: [], emitTimer: 0 };

    function reset() {
      state.c = Number(cInput.value);
      state.vs = Number(vsInput.value);
      state.f = Number(fInput.value);
      state.observer = Number(obsInput.value) / 100;
      state.sourceX = canvas.w * 0.2;
      state.dir = 1;
      state.waves = [];
      state.emitTimer = 0;
    }

    [cInput, vsInput, fInput, obsInput].forEach((input) => input.addEventListener("input", () => {
      state.c = Number(cInput.value);
      state.vs = Number(vsInput.value);
      state.f = Number(fInput.value);
      state.observer = Number(obsInput.value) / 100;
    }));
    resetBtn.addEventListener("click", reset);
    reset();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const cy = h * 0.56;
      const observerX = w * state.observer;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1f425273";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, cy);
      ctx.lineTo(w - 24, cy);
      ctx.stroke();
      state.waves.forEach((wave) => {
        ctx.strokeStyle = "#0f8b8d65";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(wave.x, cy, wave.r, 0, TAU);
        ctx.stroke();
      });
      ctx.fillStyle = "#ef8354";
      ctx.beginPath();
      ctx.arc(state.sourceX, cy, 12, 0, TAU);
      ctx.fill();
      drawArrow(ctx, state.sourceX, cy - 20, state.sourceX + state.dir * 26, cy - 20, "#b8502a", 2);
      ctx.fillStyle = "#2a6f97";
      ctx.fillRect(observerX - 9, cy - 14, 18, 28);
      const approaching = (observerX - state.sourceX) * state.dir > 0;
      const denom = approaching ? state.c - state.vs : state.c + state.vs;
      const fApp = denom > 1e-6 ? state.f * state.c / denom : Infinity;
      info.textContent = `观察者频率 f'=${fApp === Infinity ? "∞" : nice(fApp, 4)} Hz`;
      ctx.fillStyle = "#173d50";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`c=${nice(state.c, 1)}  vs=${nice(state.vs, 1)}  f=${nice(state.f, 2)}`, 24, 34);
      ctx.fillText(approaching ? "波源朝观察者运动：频率升高" : "波源远离观察者：频率降低", 24, 56);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
        reset();
      },
      update(dt) {
        const pixelScale = 0.55;
        state.sourceX += state.dir * state.vs * dt * pixelScale;
        if (state.sourceX > canvas.w * 0.9) state.dir = -1;
        if (state.sourceX < canvas.w * 0.1) state.dir = 1;
        state.emitTimer += dt;
        const period = 1 / Math.max(0.1, state.f);
        while (state.emitTimer >= period) {
          state.emitTimer -= period;
          state.waves.push({ x: state.sourceX, r: 0 });
        }
        state.waves.forEach((wave) => {
          wave.r += state.c * dt * pixelScale;
        });
        const limit = Math.hypot(canvas.w, canvas.h);
        state.waves = state.waves.filter((wave) => wave.r < limit);
        draw();
      },
      exportData() {
        const observerX = canvas.w * state.observer;
        const approaching = (observerX - state.sourceX) * state.dir > 0;
        const denom = approaching ? state.c - state.vs : state.c + state.vs;
        return [{ wave_speed: state.c, source_speed: state.vs, source_frequency: state.f, observer_fraction_x: state.observer, direction: state.dir, approaching, apparent_frequency: denom > 1e-6 ? state.f * state.c / denom : Infinity }];
      },
    };
  }

  function initRiemann() {
    const canvas = makeCanvas("rieCanvas");
    const fnSel = $("rieFn");
    const nInput = $("rieN");
    const aInput = $("rieA");
    const bInput = $("rieB");
    const info = $("rieInfo");
    const state = { fn: fnSel.value, n: Number(nInput.value), a: Number(aInput.value), b: Number(bInput.value) };

    function sync() {
      state.fn = fnSel.value;
      state.n = Number(nInput.value);
      state.a = Number(aInput.value);
      state.b = Number(bInput.value);
    }
    [fnSel, nInput, aInput, bInput].forEach((el) => el.addEventListener("input", sync));
    sync();

    function f(x) {
      return state.fn === "x2" ? x * x : Math.sin(x) + 1;
    }

    function exactIntegral(a, b) {
      return state.fn === "x2" ? (b ** 3 - a ** 3) / 3 : (-Math.cos(b) + b) - (-Math.cos(a) + a);
    }

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const pad = 36;
      const xMin = -6, xMax = 6;
      const yMin = state.fn === "x2" ? -2 : -1;
      const yMax = state.fn === "x2" ? 30 : 4;
      let a = state.a, b = state.b;
      if (b < a) {
        const t = b;
        b = a;
        a = t;
      }
      if (Math.abs(b - a) < 1e-4) b = a + 0.05;
      const toX = (x) => pad + (x - xMin) * (w - pad * 2) / (xMax - xMin);
      const toY = (y) => h - pad - (y - yMin) * (h - pad * 2) / (yMax - yMin);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#1e445617";
      ctx.lineWidth = 1;
      for (let gx = xMin; gx <= xMax; gx += 1) {
        ctx.beginPath();
        ctx.moveTo(toX(gx), toY(yMin));
        ctx.lineTo(toX(gx), toY(yMax));
        ctx.stroke();
      }
      for (let gy = Math.floor(yMin); gy <= yMax; gy += 1) {
        ctx.beginPath();
        ctx.moveTo(toX(xMin), toY(gy));
        ctx.lineTo(toX(xMax), toY(gy));
        ctx.stroke();
      }
      ctx.strokeStyle = "#173f52";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(toX(xMin), toY(0));
      ctx.lineTo(toX(xMax), toY(0));
      ctx.moveTo(toX(0), toY(yMin));
      ctx.lineTo(toX(0), toY(yMax));
      ctx.stroke();

      const dx = (b - a) / state.n;
      let sum = 0;
      ctx.fillStyle = "#ef835444";
      for (let i = 0; i < state.n; i += 1) {
        const x = a + i * dx;
        const y = f(x);
        sum += y * dx;
        const x1 = toX(x);
        const x2 = toX(x + dx);
        const yPix = toY(y);
        ctx.fillRect(x1, yPix, x2 - x1, toY(0) - yPix);
        ctx.strokeStyle = "#ef83547a";
        ctx.strokeRect(x1, yPix, x2 - x1, toY(0) - yPix);
      }
      ctx.strokeStyle = "#0f8b8d";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let i = 0; i <= 480; i += 1) {
        const x = xMin + (xMax - xMin) * i / 480;
        const y = f(x);
        if (i === 0) ctx.moveTo(toX(x), toY(y));
        else ctx.lineTo(toX(x), toY(y));
      }
      ctx.stroke();
      const exact = exactIntegral(a, b);
      info.textContent = `区间 [${nice(a, 3)}, ${nice(b, 3)}] | 黎曼和=${nice(sum, 6)} | 精确值=${nice(exact, 6)} | 误差=${nice(sum - exact, 6)}`;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update() {
        draw();
      },
      exportData() {
        let a = state.a, b = state.b;
        if (b < a) {
          const t = b;
          b = a;
          a = t;
        }
        const dx = (b - a) / state.n;
        const rows = [];
        let sum = 0;
        for (let i = 0; i < state.n; i += 1) {
          const x = a + i * dx;
          const y = state.fn === "x2" ? x * x : Math.sin(x) + 1;
          const area = y * dx;
          sum += area;
          rows.push({ i, x_left: x, f_x: y, delta_x: dx, rect_area: area });
        }
        rows.push({ i: "sum", rect_area: sum });
        return rows;
      },
    };
  }

  function initFourier() {
    const canvas = makeCanvas("fourierCanvas");
    const shapeSel = $("fourierShape");
    const termsInput = $("fourierTerms");
    const speedInput = $("fourierSpeed");
    const resetBtn = $("fourierReset");
    const state = { shape: shapeSel.value, terms: Number(termsInput.value), speed: Number(speedInput.value), coeffs: [], points: [], t: 0, path: [] };

    function sampleShape(shape, n) {
      const points = [];
      for (let i = 0; i < n; i += 1) {
        const t = TAU * i / n;
        let x = 0, y = 0;
        if (shape === "heart") {
          x = 16 * Math.sin(t) ** 3 / 18;
          y = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 18;
        } else if (shape === "star") {
          const r = 0.65 + 0.35 * Math.cos(5 * t);
          x = r * Math.cos(t);
          y = r * Math.sin(t);
        } else {
          const u = i / n;
          const p = u * 4;
          if (p < 1) {
            x = -1 + 2 * p;
            y = -1;
          } else if (p < 2) {
            x = 1;
            y = -1 + 2 * (p - 1);
          } else if (p < 3) {
            x = 1 - 2 * (p - 2);
            y = 1;
          } else {
            x = -1;
            y = 1 - 2 * (p - 3);
          }
          x *= 0.82;
          y *= 0.82;
        }
        points.push({ re: x, im: y });
      }
      return points;
    }

    function dft(points) {
      const n = points.length;
      const coeffs = [];
      for (let k = 0; k < n; k += 1) {
        let re = 0;
        let im = 0;
        for (let m = 0; m < n; m += 1) {
          const phi = TAU * k * m / n;
          const p = points[m];
          re += p.re * Math.cos(phi) + p.im * Math.sin(phi);
          im += -p.re * Math.sin(phi) + p.im * Math.cos(phi);
        }
        re /= n;
        im /= n;
        const freq = k < n / 2 ? k : k - n;
        coeffs.push({ re, im, freq, amp: Math.hypot(re, im), phase: Math.atan2(im, re) });
      }
      coeffs.sort((a, b) => b.amp - a.amp);
      return coeffs;
    }

    function rebuildShape() {
      state.shape = shapeSel.value;
      state.terms = Number(termsInput.value);
      state.speed = Number(speedInput.value);
      state.points = sampleShape(state.shape, 280);
      state.coeffs = dft(state.points);
      state.t = 0;
      state.path = [];
    }

    [shapeSel, termsInput].forEach((el) => el.addEventListener("input", rebuildShape));
    speedInput.addEventListener("input", () => {
      state.speed = Number(speedInput.value);
    });
    resetBtn.addEventListener("click", () => {
      state.t = 0;
      state.path = [];
    });
    rebuildShape();

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const cx = w * 0.30;
      const cy = h * 0.55;
      const scale = Math.min(w, h) * 0.22;
      let x = cx;
      let y = cy;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);

      const termCount = Math.min(state.terms, state.coeffs.length);
      for (let i = 0; i < termCount; i += 1) {
        const c = state.coeffs[i];
        const prevX = x;
        const prevY = y;
        const ang = c.freq * state.t + c.phase;
        x += c.amp * scale * Math.cos(ang);
        y += c.amp * scale * Math.sin(ang);
        ctx.strokeStyle = "#1f425330";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(prevX, prevY, c.amp * scale, 0, TAU);
        ctx.stroke();
        ctx.strokeStyle = "#0f8b8d";
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
      state.path.push({ x, y });
      if (state.path.length > 1200) state.path.shift();
      ctx.strokeStyle = "#ef8354";
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      state.path.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();

      const refX = w * 0.76;
      const refY = cy;
      ctx.strokeStyle = "#1f425355";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      state.points.forEach((p, idx) => {
        const px = refX + p.re * scale;
        const py = refY + p.im * scale;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();
      ctx.stroke();

      ctx.fillStyle = "#173f52";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`形状: ${state.shape}  | 圆周数量: ${termCount}`, 22, 30);
      ctx.fillText("左侧：旋转圆周重建；右侧：目标闭合曲线", 22, 52);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update(dt) {
        state.t += dt * state.speed * 1.35;
        if (state.t > TAU) {
          state.t -= TAU;
          state.path = [];
        }
        draw();
      },
      exportData() {
        const endpoint = state.path[state.path.length - 1] || { x: "", y: "" };
        return [{ shape: state.shape, terms: state.terms, speed: state.speed, current_t: state.t, endpoint_x: endpoint.x, endpoint_y: endpoint.y }];
      },
    };
  }

  function initLinalg() {
    const canvas = makeCanvas("laCanvas");
    const a11Input = $("la11");
    const a12Input = $("la12");
    const a21Input = $("la21");
    const a22Input = $("la22");
    const info = $("laInfo");
    const state = { a11: Number(a11Input.value), a12: Number(a12Input.value), a21: Number(a21Input.value), a22: Number(a22Input.value) };

    function sync() {
      state.a11 = Number(a11Input.value);
      state.a12 = Number(a12Input.value);
      state.a21 = Number(a21Input.value);
      state.a22 = Number(a22Input.value);
    }
    [a11Input, a12Input, a21Input, a22Input].forEach((el) => el.addEventListener("input", sync));
    sync();

    function transform(x, y) {
      return { x: state.a11 * x + state.a12 * y, y: state.a21 * x + state.a22 * y };
    }

    function drawLineTransformed(ctx, x1, y1, x2, y2, toScreen, color) {
      const p1 = transform(x1, y1);
      const p2 = transform(x2, y2);
      const s1 = toScreen(p1.x, p1.y);
      const s2 = toScreen(p2.x, p2.y);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(s1.x, s1.y);
      ctx.lineTo(s2.x, s2.y);
      ctx.stroke();
    }

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const cx = w * 0.5;
      const cy = h * 0.56;
      const scale = Math.min(w, h) / 13;
      const toScreen = (x, y) => ({ x: cx + x * scale, y: cy - y * scale });
      const det = state.a11 * state.a22 - state.a12 * state.a21;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#9db4c022";
      ctx.lineWidth = 1;
      for (let k = -5; k <= 5; k += 1) {
        const a = toScreen(k, -5);
        const b = toScreen(k, 5);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        const c = toScreen(-5, k);
        const d = toScreen(5, k);
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(d.x, d.y);
        ctx.stroke();
      }
      for (let k = -5; k <= 5; k += 1) {
        drawLineTransformed(ctx, k, -5, k, 5, toScreen, "#0f8b8d8f");
        drawLineTransformed(ctx, -5, k, 5, k, toScreen, "#ef83548f");
      }
      ctx.strokeStyle = "#173f52";
      ctx.lineWidth = 2;
      const xAxis1 = toScreen(-6, 0);
      const xAxis2 = toScreen(6, 0);
      ctx.beginPath();
      ctx.moveTo(xAxis1.x, xAxis1.y);
      ctx.lineTo(xAxis2.x, xAxis2.y);
      ctx.stroke();
      const yAxis1 = toScreen(0, -6);
      const yAxis2 = toScreen(0, 6);
      ctx.beginPath();
      ctx.moveTo(yAxis1.x, yAxis1.y);
      ctx.lineTo(yAxis2.x, yAxis2.y);
      ctx.stroke();
      const e1 = transform(1, 0);
      const e2 = transform(0, 1);
      drawArrow(ctx, cx, cy, cx + e1.x * scale, cy - e1.y * scale, "#0f8b8d", 2.5);
      drawArrow(ctx, cx, cy, cx + e2.x * scale, cy - e2.y * scale, "#ef8354", 2.5);
      info.textContent = `det(A)=${nice(det, 4)} | 面积缩放=${nice(Math.abs(det), 4)} | A=[[${nice(state.a11, 2)}, ${nice(state.a12, 2)}], [${nice(state.a21, 2)}, ${nice(state.a22, 2)}]]`;
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update() {
        draw();
      },
      exportData() {
        const det = state.a11 * state.a22 - state.a12 * state.a21;
        return [{ a11: state.a11, a12: state.a12, a21: state.a21, a22: state.a22, determinant: det }];
      },
    };
  }

  function initArVr() {
    const canvas = makeCanvas("arCanvas");
    const modelSel = $("arModel");
    const speedInput = $("arSpeed");
    const checkBtn = $("xrCheck");
    const startBtn = $("xrStart");
    const info = $("xrInfo");
    const state = { model: modelSel.value, speed: Number(speedInput.value), angle: 0, xrSupported: null, xrText: "尚未检测 AR 支持" };

    function surface(x, y) {
      if (state.model === "surface") {
        const r = Math.sqrt(x * x + y * y) + 1e-6;
        return Math.sin(4 * r) / (3 * r);
      }
      return 0.9 * x * Math.exp(-(x * x + y * y));
    }

    modelSel.addEventListener("input", () => {
      state.model = modelSel.value;
    });
    speedInput.addEventListener("input", () => {
      state.speed = Number(speedInput.value);
    });

    checkBtn.addEventListener("click", async () => {
      if (!("xr" in navigator)) {
        state.xrSupported = false;
        state.xrText = "浏览器不支持 WebXR";
        info.textContent = state.xrText;
        setStatus("WebXR 不可用", true);
        return;
      }
      try {
        const supported = await navigator.xr.isSessionSupported("immersive-ar");
        state.xrSupported = supported;
        state.xrText = supported ? "设备支持 immersive-ar，可尝试启动会话" : "设备或浏览器不支持 immersive-ar";
        info.textContent = state.xrText;
        setStatus("AR 支持检测完成");
      } catch (error) {
        state.xrSupported = false;
        state.xrText = `检测失败: ${error.message}`;
        info.textContent = state.xrText;
        setStatus("AR 支持检测失败", true);
      }
    });

    startBtn.addEventListener("click", async () => {
      if (!("xr" in navigator)) {
        info.textContent = "当前环境不支持 WebXR";
        setStatus("无法启动 AR 会话", true);
        return;
      }
      try {
        const session = await navigator.xr.requestSession("immersive-ar", { optionalFeatures: ["local-floor"] });
        info.textContent = "AR 会话已建立（示例会话将自动结束）";
        setStatus("AR 会话已建立");
        setTimeout(() => {
          session.end().catch(() => undefined);
        }, 1200);
      } catch (error) {
        info.textContent = `AR 会话启动失败: ${error.message}`;
        setStatus("AR 会话启动失败", true);
      }
    });

    function project(x, y, z, angle, w, h) {
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const xr = x * ca - z * sa;
      const zr = x * sa + z * ca + 2.7;
      const yr = y;
      const k = 170 / zr;
      return { x: w * 0.5 + xr * k, y: h * 0.58 - yr * k - z * 44 };
    }

    function draw() {
      const ctx = canvas.ctx;
      const w = canvas.w;
      const h = canvas.h;
      const n = 22;
      const min = -1.4;
      const max = 1.4;
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = "#fffdfc";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#0f8b8d66";
      ctx.lineWidth = 1;
      for (let i = 0; i < n; i += 1) {
        ctx.beginPath();
        for (let j = 0; j < n; j += 1) {
          const u = min + (max - min) * i / (n - 1);
          const v = min + (max - min) * j / (n - 1);
          const p = project(u, v, surface(u, v), state.angle, w, h);
          if (j === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.strokeStyle = "#ef835466";
      for (let j = 0; j < n; j += 1) {
        ctx.beginPath();
        for (let i = 0; i < n; i += 1) {
          const u = min + (max - min) * i / (n - 1);
          const v = min + (max - min) * j / (n - 1);
          const p = project(u, v, surface(u, v), state.angle, w, h);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "#173f52";
      ctx.font = "14px Space Grotesk, Noto Sans SC, sans-serif";
      ctx.fillText(`模型: ${state.model}  旋转速度: ${nice(state.speed, 2)}`, 20, 32);
      ctx.fillText(state.xrText, 20, 54);
    }

    return {
      canvas: canvas.canvas,
      resize() {
        canvas.resize();
      },
      update(dt) {
        state.angle += dt * state.speed;
        draw();
      },
      exportData() {
        return [{ model: state.model, speed: state.speed, angle: state.angle, xr_supported: state.xrSupported, xr_info: state.xrText }];
      },
    };
  }

  function initAllModules() {
    modules.pythagorean = initPythagorean();
    modules.pi = initPi();
    modules.quadratic = initQuadratic();
    modules.functionplot = initFunctionPlotter();
    modules.fractal = initFractal();
    modules.projectile = initProjectile();
    modules.momentum = initMomentum();
    modules.pendulum = initPendulum();
    modules.electrostatic = initElectrostatic();
    modules.lorentz = initLorentz();
    modules.optics = initOptics();
    modules.doppler = initDoppler();
    modules.riemann = initRiemann();
    modules.fourier = initFourier();
    modules.linalg = initLinalg();
    modules.arvr = initArVr();
  }

  function loopFrame(now) {
    if (!loopFrame.last) loopFrame.last = now;
    const dt = Math.min(0.05, (now - loopFrame.last) / 1000);
    loopFrame.last = now;
    const mod = modules[activeModuleId];
    if (mod) mod.update?.(dt, now / 1000);
    requestAnimationFrame(loopFrame);
  }

  bindRangeReadouts();
  buildNavigation();
  initSidebarToggle();
  initAllModules();
  activateModule(activeModuleId);

  $("exportCsvBtn").addEventListener("click", () => {
    const mod = modules[activeModuleId];
    if (!mod || !mod.exportData) {
      setStatus("当前模块没有可导出数据", true);
      return;
    }
    const data = mod.exportData();
    exportCsv(data, `${activeModuleId}-data.csv`);
  });

  $("exportPngBtn").addEventListener("click", () => {
    const mod = modules[activeModuleId];
    exportCanvas(mod?.canvas, `${activeModuleId}.png`);
  });

  window.addEventListener("resize", () => {
    const mod = modules[activeModuleId];
    mod?.resize?.();
  });

  requestAnimationFrame(loopFrame);
})();
