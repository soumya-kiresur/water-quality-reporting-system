/* =====================================================================
   Lightweight, Offline-Ready Interactive HTML5 Canvas Charts
   Supports: Donut Chart, Vertical Bar Chart, Horizontal Bar Chart,
             Dual-Metric Line/Area Chart with hover tooltips.
   ===================================================================== */

window.AquaCharts = (function () {
  let tooltipEl = null;

  function ensureTooltip() {
    if (!tooltipEl) {
      tooltipEl = document.createElement("div");
      tooltipEl.className = "chart-tooltip";
      document.body.appendChild(tooltipEl);
    }
    return tooltipEl;
  }

  function showTooltip(x, y, html) {
    const tip = ensureTooltip();
    tip.innerHTML = html;
    tip.style.left = x + "px";
    tip.style.top = y + "px";
    tip.classList.add("visible");
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.classList.remove("visible");
  }

  function setupCanvas(canvas) {
    const rect = canvas.parentElement.getBoundingClientRect();
    const width = Math.max(240, Math.floor(rect.width));
    const height = Math.max(200, Math.floor(rect.height || 260));
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = width + "px";
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    return { ctx, width, height };
  }

  function drawEmpty(ctx, width, height, message) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 13px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(message || "No data available yet", width / 2, height / 2);
  }

  function shortLabel(str, maxLen) {
    if (!str) return "";
    return str.length > maxLen ? str.slice(0, maxLen - 1) + "…" : str;
  }

  /* -----------------------------------------------------------------
     1. Donut Chart
     ----------------------------------------------------------------- */
  function renderDonut(canvasId, segments, options = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    const { ctx, width, height } = setupCanvas(canvas);
    const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
    if (total === 0) {
      drawEmpty(ctx, width, height, options.emptyText || "No records yet");
      return;
    }

    const cx = width / 2;
    const cy = height / 2;
    const outerR = Math.min(width, height) * 0.42;
    const innerR = outerR * 0.62;
    const arcs = [];

    let startAngle = -Math.PI / 2;
    segments.forEach((seg) => {
      const val = Number(seg.value) || 0;
      if (val <= 0) return;
      const slice = (val / total) * Math.PI * 2;
      const endAngle = startAngle + slice;

      ctx.beginPath();
      ctx.arc(cx, cy, outerR, startAngle, endAngle);
      ctx.arc(cx, cy, innerR, endAngle, startAngle, true);
      ctx.closePath();
      ctx.fillStyle = seg.color;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      arcs.push({ ...seg, startAngle, endAngle, val });
      startAngle = endAngle;
    });

    // Center label
    ctx.fillStyle = "#0f172a";
    ctx.font = "800 26px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(options.centerValue ?? String(total), cx, cy - 8);

    ctx.fillStyle = "#64748b";
    ctx.font = "600 11px Inter, Segoe UI, sans-serif";
    ctx.fillText(options.centerLabel || "TOTAL", cx, cy + 16);

    // Optional legend container
    if (options.legendId) {
      const legend = document.getElementById(options.legendId);
      if (legend) {
        legend.innerHTML = segments
          .map(
            (s) =>
              `<span class="legend-item"><span class="legend-dot" style="background:${s.color}"></span>${s.label} (${s.value})</span>`
          )
          .join("");
      }
    }

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left - cx;
      const my = e.clientY - rect.top - cy;
      const dist = Math.hypot(mx, my);
      if (dist < innerR || dist > outerR) {
        hideTooltip();
        canvas.style.cursor = "default";
        return;
      }
      let angle = Math.atan2(my, mx);
      if (angle < -Math.PI / 2) angle += Math.PI * 2;
      const hit = arcs.find((a) => angle >= a.startAngle && angle <= a.endAngle);
      if (hit) {
        const pct = ((hit.val / total) * 100).toFixed(1);
        canvas.style.cursor = "pointer";
        showTooltip(e.clientX, e.clientY, `<strong>${hit.label}</strong><br>${hit.val} records (${pct}%)`);
      } else {
        hideTooltip();
      }
    };
    canvas.onmouseleave = hideTooltip;
  }

  /* -----------------------------------------------------------------
     2. Vertical Bar Chart
     ----------------------------------------------------------------- */
  function renderBar(canvasId, items, options = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const { ctx, width, height } = setupCanvas(canvas);
    if (!items || !items.length) {
      drawEmpty(ctx, width, height, options.emptyText || "No data available");
      return;
    }

    const pad = { top: 24, right: 16, bottom: 52, left: 46 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;

    const maxVal = Math.max(
      options.maxValue || 0,
      ...items.map((i) => Number(i.value) || 0),
      1
    );
    const niceMax = Math.ceil(maxVal * 1.15);

    // Horizontal grid lines
    const steps = 4;
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#64748b";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    for (let i = 0; i <= steps; i++) {
      const val = (niceMax / steps) * i;
      const y = pad.top + chartH - (i / steps) * chartH;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(Math.round(val).toString(), pad.left - 8, y);
    }

    const slotW = chartW / items.length;
    const barW = Math.min(44, slotW * 0.56);
    const hitBoxes = [];

    items.forEach((item, idx) => {
      const val = Number(item.value) || 0;
      const barH = (val / niceMax) * chartH;
      const x = pad.left + slotW * idx + (slotW - barW) / 2;
      const y = pad.top + chartH - barH;

      const grad = ctx.createLinearGradient(0, y, 0, pad.top + chartH);
      if (item.color) {
        grad.addColorStop(0, item.color);
        grad.addColorStop(1, item.colorEnd || item.color);
      } else {
        grad.addColorStop(0, "#0284c7");
        grad.addColorStop(1, "#10b981");
      }

      // Rounded top bar
      const r = Math.min(6, barW / 2, barH);
      ctx.beginPath();
      ctx.moveTo(x, pad.top + chartH);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.lineTo(x + barW - r, y);
      ctx.quadraticCurveTo(x + barW, y, x + barW, y + r);
      ctx.lineTo(x + barW, pad.top + chartH);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      // Value above bar
      ctx.fillStyle = "#1e293b";
      ctx.font = "700 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(options.formatVal ? options.formatVal(val) : String(val), x + barW / 2, y - 4);

      // X-axis label
      ctx.fillStyle = "#475569";
      ctx.font = "600 10.5px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(shortLabel(item.label, 12), x + barW / 2, pad.top + chartH + 8);

      hitBoxes.push({ x, y, w: barW, h: Math.max(barH, 16), item, val });
    });

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = hitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y - 10 && my <= pad.top + chartH);
      if (hit) {
        canvas.style.cursor = "pointer";
        const unit = options.unit ? " " + options.unit : "";
        showTooltip(
          e.clientX,
          e.clientY,
          `<strong>${hit.item.fullLabel || hit.item.label}</strong><br>${hit.val}${unit}${hit.item.extra ? "<br>" + hit.item.extra : ""}`
        );
      } else {
        canvas.style.cursor = "default";
        hideTooltip();
      }
    };
    canvas.onmouseleave = hideTooltip;
  }

  /* -----------------------------------------------------------------
     3. Horizontal Bar Chart (great for complaint categories)
     ----------------------------------------------------------------- */
  function renderHorizontalBar(canvasId, items, options = {}) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const { ctx, width, height } = setupCanvas(canvas);
    if (!items || !items.length) {
      drawEmpty(ctx, width, height, options.emptyText || "No complaints yet");
      return;
    }

    const pad = { top: 14, right: 34, bottom: 16, left: 138 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const maxVal = Math.max(...items.map((i) => Number(i.value) || 0), 1);
    const slotH = chartH / items.length;
    const barH = Math.min(24, slotH * 0.6);
    const colors = ["#0284c7", "#059669", "#0ea5e9", "#10b981", "#0369a1", "#14b8a6", "#38bdf8", "#34d399"];
    const hitBoxes = [];

    items.forEach((item, idx) => {
      const val = Number(item.value) || 0;
      const bw = Math.max(4, (val / maxVal) * chartW);
      const y = pad.top + idx * slotH + (slotH - barH) / 2;

      ctx.fillStyle = "#334155";
      ctx.font = "600 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(shortLabel(item.label, 19), pad.left - 10, y + barH / 2);

      // Track
      ctx.fillStyle = "#f1f5f9";
      ctx.fillRect(pad.left, y, chartW, barH);

      // Bar
      ctx.fillStyle = item.color || colors[idx % colors.length];
      ctx.beginPath();
      const r = Math.min(5, barH / 2);
      ctx.roundRect ? ctx.roundRect(pad.left, y, bw, barH, [0, r, r, 0]) : ctx.rect(pad.left, y, bw, barH);
      ctx.fill();

      // Count
      ctx.fillStyle = "#0f172a";
      ctx.font = "700 11px Inter, Segoe UI, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(String(val), pad.left + bw + 7, y + barH / 2);

      hitBoxes.push({ x: pad.left, y, w: chartW, h: barH, item, val });
    });

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const hit = hitBoxes.find((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
      if (hit) {
        canvas.style.cursor = "pointer";
        showTooltip(e.clientX, e.clientY, `<strong>${hit.item.label}</strong><br>${hit.val} complaint(s)`);
      } else {
        canvas.style.cursor = "default";
        hideTooltip();
      }
    };
    canvas.onmouseleave = hideTooltip;
  }

  /* -----------------------------------------------------------------
     4. Line / Area Trend Chart (for pH trend with safe band)
     ----------------------------------------------------------------- */
  function renderPhTrend(canvasId, points) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const { ctx, width, height } = setupCanvas(canvas);
    if (!points || points.length < 2) {
      drawEmpty(ctx, width, height, "Add at least 2 water tests to plot pH trend");
      return;
    }

    const pad = { top: 22, right: 20, bottom: 42, left: 40 };
    const chartW = width - pad.left - pad.right;
    const chartH = height - pad.top - pad.bottom;
    const minPh = 4;
    const maxPh = 11;
    const toY = (v) => pad.top + chartH - ((Math.max(minPh, Math.min(maxPh, v)) - minPh) / (maxPh - minPh)) * chartH;
    const toX = (i) => pad.left + (i / (points.length - 1)) * chartW;

    // Safe pH band (6.5 - 8.5)
    ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
    ctx.fillRect(pad.left, toY(8.5), chartW, toY(6.5) - toY(8.5));

    ctx.fillStyle = "#047857";
    ctx.font = "600 10px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.fillText("Safe band (6.5–8.5)", width - pad.right - 4, toY(8.5) + 11);

    // Y grid
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.fillStyle = "#64748b";
    ctx.font = "500 11px Inter, Segoe UI, sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    [4, 6, 7, 8, 9, 10, 11].forEach((ph) => {
      const y = toY(ph);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(String(ph), pad.left - 8, y);
    });

    // Area fill under line
    ctx.beginPath();
    points.forEach((pt, idx) => {
      const x = toX(idx);
      const y = toY(Number(pt.ph_value));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.lineTo(toX(points.length - 1), pad.top + chartH);
    ctx.lineTo(toX(0), pad.top + chartH);
    ctx.closePath();
    const areaGrad = ctx.createLinearGradient(0, pad.top, 0, pad.top + chartH);
    areaGrad.addColorStop(0, "rgba(2, 132, 199, 0.24)");
    areaGrad.addColorStop(1, "rgba(2, 132, 199, 0.02)");
    ctx.fillStyle = areaGrad;
    ctx.fill();

    // Line stroke
    ctx.beginPath();
    ctx.strokeStyle = "#0284c7";
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    points.forEach((pt, idx) => {
      const x = toX(idx);
      const y = toY(Number(pt.ph_value));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Data points
    const hitPoints = [];
    points.forEach((pt, idx) => {
      const x = toX(idx);
      const y = toY(Number(pt.ph_value));
      const color = pt.status === "Safe" ? "#059669" : pt.status === "Moderate" ? "#d97706" : "#dc2626";
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fillStyle = color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#ffffff";
      ctx.stroke();

      if (idx % Math.ceil(points.length / 5) === 0 || idx === points.length - 1) {
        ctx.fillStyle = "#64748b";
        ctx.font = "600 10px Inter, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(String(pt.testing_date).slice(5), x, pad.top + chartH + 8);
      }
      hitPoints.push({ x, y, pt });
    });

    canvas.onmousemove = (e) => {
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      let nearest = null;
      let best = 18;
      hitPoints.forEach((hp) => {
        const d = Math.hypot(mx - hp.x, my - hp.y);
        if (d < best) {
          best = d;
          nearest = hp;
        }
      });
      if (nearest) {
        canvas.style.cursor = "pointer";
        const p = nearest.pt;
        showTooltip(
          e.clientX,
          e.clientY,
          `<strong>${p.report_code} • ${p.status}</strong><br>${p.village_ward}<br>pH: <b>${p.ph_value}</b> | TDS: <b>${p.tds_value}</b> mg/L`
        );
      } else {
        canvas.style.cursor = "default";
        hideTooltip();
      }
    };
    canvas.onmouseleave = hideTooltip;
  }

  return { renderDonut, renderBar, renderHorizontalBar, renderPhTrend };
})();
