// Copy short link & dismiss toast
document.addEventListener("click", async (e) => {
  const dismissBtn = e.target.closest("[data-dismiss-toast]");
  if (dismissBtn) {
    dismissBtn.closest(".toast")?.remove();
    return;
  }

  // Sidebar navigation quick-focus
  const navBtn = e.target.closest("[data-nav-target]");
  if (navBtn) {
    const targetId = navBtn.dataset.navTarget;
    const targetEl = document.getElementById(targetId);
    if (navBtn.classList.contains("nav-item")) {
      for (const item of document.querySelectorAll(".nav-item")) {
        item.classList.toggle("is-active", item === navBtn);
      }
    }
    if (targetEl) {
      targetEl.scrollIntoView({ behavior: "smooth", block: "nearest" });
      if (targetId === "url-input") targetEl.focus();
    }
    return;
  }

  const copyBtn = e.target.closest("[data-copy]");
  if (!copyBtn) return;

  const label = copyBtn.querySelector("[data-label]") || copyBtn;
  try {
    await navigator.clipboard.writeText(copyBtn.dataset.copy);
    label.textContent = "Copied!";
    copyBtn.classList.add("is-copied");
  } catch {
    label.textContent = "Failed";
  }

  clearTimeout(copyBtn._resetTimer);
  copyBtn._resetTimer = setTimeout(() => {
    label.textContent = "Copy";
    copyBtn.classList.remove("is-copied");
  }, 1500);
});

// Two-step inline delete confirmation
document.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-delete-form]");
  if (!form) return;

  const btn = form.querySelector("[data-delete-btn]");
  const label = btn?.querySelector("[data-label]");
  if (!btn || btn.dataset.confirmed === "true") return;

  e.preventDefault();
  btn.dataset.confirmed = "true";
  btn.classList.add("is-confirming");
  if (label) label.textContent = "Sure?";

  clearTimeout(btn._confirmTimer);
  btn._confirmTimer = setTimeout(() => {
    btn.dataset.confirmed = "false";
    btn.classList.remove("is-confirming");
    if (label) label.textContent = "Delete";
  }, 3000);
});

// Custom HTML Modal for Clear Statistics (admin password required)
const clearModal = document.getElementById("clear-stats-modal");
const clearPassInput = document.getElementById("clear-pass-input");

if (clearModal) {
  const openClearModal = () => {
    clearModal.classList.remove("is-hidden");
    if (clearPassInput) {
      clearPassInput.value = "";
      setTimeout(() => clearPassInput.focus(), 20);
    }
  };

  const closeClearModal = () => {
    clearModal.classList.add("is-hidden");
  };

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-open-clear-modal]")) {
      openClearModal();
    } else if (e.target.closest("[data-close-clear-modal]") || e.target === clearModal) {
      closeClearModal();
    }
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !clearModal.classList.contains("is-hidden")) {
      closeClearModal();
    }
  });
}

// Instant client-side search filter for table rows
const searchInput = document.getElementById("link-search");
if (searchInput) {
  const rows = Array.from(document.querySelectorAll(".link-row"));
  const countPill = document.getElementById("visible-count");
  const emptyRow = document.getElementById("search-empty");

  const applyFilter = () => {
    const query = searchInput.value.trim().toLowerCase();
    let visible = 0;

    for (const row of rows) {
      const match = !query || (row.dataset.search || "").includes(query);
      row.classList.toggle("is-hidden", !match);
      if (match) visible += 1;
    }

    if (countPill) {
      countPill.textContent = query ? `${visible} / ${rows.length}` : String(rows.length);
    }
    if (emptyRow) {
      emptyRow.classList.toggle("is-hidden", visible > 0 || rows.length === 0);
    }
  };

  searchInput.addEventListener("input", applyFilter);
}

// Click Analytics Smooth Area + Line Spline Chart (Day / Week / Month)
const analyticsCard = document.getElementById("analytics-section");
const chartWrap = document.getElementById("analytics-chart");
const chartTooltip = document.getElementById("chart-tooltip");
const analyticsSummary = document.getElementById("analytics-summary");
const kpiPeriodValue = document.getElementById("kpi-period-value");
const kpiPeriodTag = document.getElementById("kpi-period-tag");

if (analyticsCard && chartWrap) {
  let analyticsData = { day: [], week: [], month: [] };
  try {
    analyticsData = JSON.parse(analyticsCard.dataset.analytics || "{}");
  } catch {
    analyticsData = { day: [], week: [], month: [] };
  }

  const rangeMeta = {
    day: { label: "Last 14 days", tag: "14 days" },
    week: { label: "Last 8 weeks", tag: "8 weeks" },
    month: { label: "Last 12 months", tag: "12 months" },
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs = {}) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  };

  const buildSmoothPath = (pts) => {
    if (pts.length === 0) return "";
    if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
    let d = `M ${pts[0].x.toFixed(2)} ${pts[0].y.toFixed(2)}`;
    for (let i = 0; i < pts.length - 1; i += 1) {
      const p0 = pts[i];
      const p1 = pts[i + 1];
      const midX = (p0.x + p1.x) / 2;
      d += ` C ${midX.toFixed(2)} ${p0.y.toFixed(2)}, ${midX.toFixed(2)} ${p1.y.toFixed(2)}, ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
    }
    return d;
  };

  let activeRange = "day";

  const hideTooltip = (crosshair, activeDot) => {
    if (chartTooltip) chartTooltip.classList.add("is-hidden");
    if (crosshair) crosshair.classList.add("is-hidden");
    if (activeDot) activeDot.classList.add("is-hidden");
  };

  const renderChart = (range) => {
    const points = Array.isArray(analyticsData[range]) ? analyticsData[range] : [];
    const total = points.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
    const meta = rangeMeta[range] || rangeMeta.day;

    if (analyticsSummary) {
      analyticsSummary.textContent = `${total} click${total === 1 ? "" : "s"} · ${meta.label}`;
    }
    if (kpiPeriodValue) kpiPeriodValue.textContent = String(total);
    if (kpiPeriodTag) kpiPeriodTag.textContent = meta.tag;

    const oldSvg = chartWrap.querySelector("svg.chart-svg");
    if (oldSvg) oldSvg.remove();
    if (chartTooltip) chartTooltip.classList.add("is-hidden");

    if (!points.length) return;

    const width = Math.max(300, Math.floor(chartWrap.clientWidth || 600));
    const height = 112;
    const padLeft = 32;
    const padRight = 12;
    const padTop = 10;
    const padBottom = 20;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const baselineY = padTop + plotH;

    const maxRaw = Math.max(...points.map((p) => Number(p.value) || 0), 0);
    const maxVal = maxRaw <= 0 ? 4 : Math.ceil(maxRaw / 4) * 4 || maxRaw;

    const gradId = `dataai-area-grad-${range}`;
    const svg = svgEl("svg", {
      class: "chart-svg",
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": `Clicks overview chart for ${meta.label}`,
    });

    const defs = svgEl("defs");
    const grad = svgEl("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(svgEl("stop", { offset: "0%", class: "chart-area-stop-top" }));
    grad.appendChild(svgEl("stop", { offset: "100%", class: "chart-area-stop-bottom" }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    // 4 subtle horizontal gridlines
    for (let i = 0; i <= 3; i += 1) {
      const tick = (maxVal / 3) * i;
      const y = baselineY - (tick / maxVal) * plotH;
      svg.appendChild(svgEl("line", {
        class: "chart-grid",
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
      }));
      const label = svgEl("text", {
        class: "chart-axis-text",
        x: padLeft - 7,
        y: y + 3.5,
        "text-anchor": "end",
      });
      label.textContent = String(Math.round(tick));
      svg.appendChild(label);
    }

    const stepX = points.length > 1 ? plotW / (points.length - 1) : 0;
    const coords = points.map((p, idx) => {
      const val = Number(p.value) || 0;
      const x = points.length > 1 ? padLeft + idx * stepX : padLeft + plotW / 2;
      const y = baselineY - (val / maxVal) * plotH;
      return { x, y, val, p };
    });

    const linePath = buildSmoothPath(coords);
    const first = coords[0];
    const last = coords[coords.length - 1];
    const areaPath = `${linePath} L ${last.x.toFixed(2)} ${baselineY.toFixed(2)} L ${first.x.toFixed(2)} ${baselineY.toFixed(2)} Z`;

    svg.appendChild(svgEl("path", { d: areaPath, fill: `url(#${gradId})` }));
    svg.appendChild(svgEl("path", { d: linePath, class: "chart-line" }));

    const labelStep = points.length > 10 ? (width < 440 ? 3 : 2) : 1;
    coords.forEach((c, idx) => {
      if (idx === coords.length - 1 || (idx % labelStep === 0 && coords.length - 1 - idx >= labelStep)) {
        const text = svgEl("text", {
          class: "chart-axis-text",
          x: c.x,
          y: height - 6,
          "text-anchor": idx === 0 ? "start" : idx === coords.length - 1 ? "end" : "middle",
        });
        text.textContent = c.p.label;
        svg.appendChild(text);
      }
    });

    const crosshair = svgEl("line", {
      class: "chart-crosshair is-hidden",
      x1: 0,
      y1: padTop,
      x2: 0,
      y2: baselineY,
    });
    const activeDot = svgEl("circle", {
      class: "chart-dot-active is-hidden",
      cx: 0,
      cy: 0,
      r: 5,
    });
    svg.appendChild(crosshair);
    svg.appendChild(activeDot);

    const hit = svgEl("rect", {
      class: "chart-hit",
      x: padLeft - 8,
      y: 0,
      width: plotW + 16,
      height: height - padBottom + 4,
    });

    const showPoint = (c) => {
      crosshair.setAttribute("x1", c.x.toFixed(2));
      crosshair.setAttribute("x2", c.x.toFixed(2));
      crosshair.classList.remove("is-hidden");

      activeDot.setAttribute("cx", c.x.toFixed(2));
      activeDot.setAttribute("cy", c.y.toFixed(2));
      activeDot.classList.remove("is-hidden");

      if (chartTooltip) {
        const wrapRect = chartWrap.getBoundingClientRect();
        const scaleX = wrapRect.width / width;
        const scaleY = wrapRect.height / height;
        const rawX = c.x * scaleX;
        const rawY = c.y * scaleY - 10;
        const clampedX = Math.min(Math.max(66, rawX), Math.max(66, wrapRect.width - 66));
        const clampedY = Math.max(26, rawY);
        chartTooltip.textContent = `${c.p.full} · ${c.val} click${c.val === 1 ? "" : "s"}`;
        chartTooltip.style.left = `${clampedX}px`;
        chartTooltip.style.top = `${clampedY}px`;
        chartTooltip.classList.remove("is-hidden");
      }
    };

    const handlePointer = (clientX) => {
      const rect = svg.getBoundingClientRect();
      const svgX = ((clientX - rect.left) / rect.width) * width;
      let nearest = coords[0];
      let bestDist = Infinity;
      for (const c of coords) {
        const dist = Math.abs(c.x - svgX);
        if (dist < bestDist) {
          bestDist = dist;
          nearest = c;
        }
      }
      showPoint(nearest);
    };

    hit.addEventListener("mousemove", (e) => handlePointer(e.clientX));
    hit.addEventListener("touchstart", (e) => {
      if (e.touches[0]) handlePointer(e.touches[0].clientX);
    }, { passive: true });
    hit.addEventListener("touchmove", (e) => {
      if (e.touches[0]) handlePointer(e.touches[0].clientX);
    }, { passive: true });
    hit.addEventListener("mouseleave", () => hideTooltip(crosshair, activeDot));
    hit.addEventListener("touchend", () => hideTooltip(crosshair, activeDot));

    svg.appendChild(hit);
    chartWrap.appendChild(svg);
  };

  analyticsCard.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-range]");
    if (!tab) return;
    activeRange = tab.dataset.range;
    for (const btn of analyticsCard.querySelectorAll("[data-range]")) {
      const isActive = btn === tab;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }
    renderChart(activeRange);
  });

  renderChart(activeRange);
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderChart(activeRange), 120);
  });
}
