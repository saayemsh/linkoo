// Copy short link with inline visual feedback & toast dismiss
document.addEventListener("click", async (e) => {
  const dismissBtn = e.target.closest("[data-dismiss-toast]");
  if (dismissBtn) {
    dismissBtn.closest(".toast")?.remove();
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
    label.textContent = "Copy failed";
  }

  clearTimeout(copyBtn._resetTimer);
  copyBtn._resetTimer = setTimeout(() => {
    label.textContent = "Copy link";
    copyBtn.classList.remove("is-copied");
  }, 1600);
});

// Two-step inline delete confirmation (no ugly browser confirm dialog)
document.addEventListener("submit", (e) => {
  const form = e.target.closest("[data-delete-form]");
  if (!form) return;

  const btn = form.querySelector("[data-delete-btn]");
  const label = btn?.querySelector("[data-label]");
  if (!btn || btn.dataset.confirmed === "true") return;

  e.preventDefault();
  btn.dataset.confirmed = "true";
  btn.classList.add("is-confirming");
  if (label) label.textContent = "Confirm?";

  clearTimeout(btn._confirmTimer);
  btn._confirmTimer = setTimeout(() => {
    btn.dataset.confirmed = "false";
    btn.classList.remove("is-confirming");
    if (label) label.textContent = "Delete";
  }, 3000);
});

// Instant client-side search filter
const searchInput = document.getElementById("link-search");
if (searchInput) {
  const cards = Array.from(document.querySelectorAll(".link-card"));
  const countPill = document.getElementById("visible-count");
  const emptyState = document.getElementById("search-empty");

  const applyFilter = () => {
    const query = searchInput.value.trim().toLowerCase();
    let visible = 0;

    for (const card of cards) {
      const match = !query || (card.dataset.search || "").includes(query);
      card.classList.toggle("is-hidden", !match);
      if (match) visible += 1;
    }

    if (countPill) {
      countPill.textContent = query ? `${visible} / ${cards.length}` : String(cards.length);
    }
    if (emptyState) {
      emptyState.classList.toggle("is-hidden", visible > 0 || cards.length === 0);
    }
  };

  searchInput.addEventListener("input", applyFilter);
}

// Click Analytics SVG Bar Chart (Day / Week / Month)
const analyticsCard = document.getElementById("analytics-card");
const chartWrap = document.getElementById("analytics-chart");
const chartTooltip = document.getElementById("chart-tooltip");
const analyticsSummary = document.getElementById("analytics-summary");

if (analyticsCard && chartWrap) {
  let analyticsData = { day: [], week: [], month: [] };
  try {
    analyticsData = JSON.parse(analyticsCard.dataset.analytics || "{}");
  } catch {
    analyticsData = { day: [], week: [], month: [] };
  }

  const rangeLabels = {
    day: "Last 14 days",
    week: "Last 8 weeks",
    month: "Last 12 months",
  };

  const SVG_NS = "http://www.w3.org/2000/svg";
  const svgEl = (tag, attrs = {}) => {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, String(v));
    }
    return el;
  };

  let activeRange = "day";

  const hideTooltip = () => {
    if (chartTooltip) chartTooltip.classList.add("is-hidden");
  };

  const showTooltip = (barGroup, point) => {
    if (!chartTooltip) return;
    const wrapRect = chartWrap.getBoundingClientRect();
    const hit = barGroup.querySelector(".chart-bar-hit") || barGroup;
    const barRect = hit.getBoundingClientRect();
    const x = Math.min(Math.max(58, barRect.left - wrapRect.left + barRect.width / 2), Math.max(58, wrapRect.width - 58));
    const y = Math.max(22, barRect.top - wrapRect.top + 8);
    chartTooltip.textContent = `${point.full}: ${point.value} click${point.value === 1 ? "" : "s"}`;
    chartTooltip.style.left = `${x}px`;
    chartTooltip.style.top = `${y}px`;
    chartTooltip.classList.remove("is-hidden");
  };

  const renderChart = (range) => {
    const points = Array.isArray(analyticsData[range]) ? analyticsData[range] : [];
    const total = points.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
    if (analyticsSummary) {
      analyticsSummary.textContent = `${total} click${total === 1 ? "" : "s"} · ${rangeLabels[range] || ""}`;
    }

    // Clear previous SVG while preserving tooltip element
    const oldSvg = chartWrap.querySelector("svg.chart-svg");
    if (oldSvg) oldSvg.remove();
    hideTooltip();

    if (!points.length) return;

    const width = Math.max(320, Math.floor(chartWrap.clientWidth || 640));
    const height = 118;
    const padLeft = 28;
    const padRight = 8;
    const padTop = 10;
    const padBottom = 22;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;

    const maxRaw = Math.max(...points.map((p) => Number(p.value) || 0), 0);
    const maxVal = maxRaw <= 0 ? 4 : Math.ceil(maxRaw / 4) * 4 || maxRaw;

    const svg = svgEl("svg", {
      class: "chart-svg",
      viewBox: `0 0 ${width} ${height}`,
      preserveAspectRatio: "none",
      role: "img",
      "aria-label": `Click analytics chart for ${rangeLabels[range]}`,
    });

    // Horizontal grid lines (0, mid, max)
    const ticks = [0, maxVal / 2, maxVal];
    for (const tick of ticks) {
      const y = padTop + plotH - (tick / maxVal) * plotH;
      svg.appendChild(svgEl("line", {
        class: "chart-grid",
        x1: padLeft,
        y1: y,
        x2: width - padRight,
        y2: y,
      }));
      const label = svgEl("text", {
        class: "chart-axis-text",
        x: padLeft - 6,
        y: y + 3.5,
        "text-anchor": "end",
      });
      label.textContent = String(Math.round(tick));
      svg.appendChild(label);
    }

    // Bars
    const slotW = plotW / points.length;
    const barW = Math.max(6, Math.min(34, slotW * 0.58));
    const labelStep = points.length > 10 ? (width < 460 ? 3 : 2) : 1;

    points.forEach((p, idx) => {
      const val = Number(p.value) || 0;
      const barH = val > 0 ? Math.max(4, (val / maxVal) * plotH) : 0;
      const cx = padLeft + idx * slotW + slotW / 2;
      const x = cx - barW / 2;
      const y = padTop + plotH - barH;

      const g = svgEl("g", { class: "chart-bar-group", tabindex: "0" });

      // Subtle track bar
      g.appendChild(svgEl("rect", {
        class: "chart-bar-bg",
        x,
        y: padTop,
        width: barW,
        height: plotH,
        rx: 4,
      }));

      // Active value bar
      if (barH > 0) {
        g.appendChild(svgEl("rect", {
          class: "chart-bar",
          x,
          y,
          width: barW,
          height: barH,
          rx: 4,
        }));
      }

      // Full-slot invisible hit target for easy hovering
      g.appendChild(svgEl("rect", {
        class: "chart-bar-hit",
        x: padLeft + idx * slotW,
        y: padTop,
        width: slotW,
        height: plotH,
      }));

      g.addEventListener("mouseenter", () => showTooltip(g, p));
      g.addEventListener("focus", () => showTooltip(g, p));
      g.addEventListener("mouseleave", hideTooltip);
      g.addEventListener("blur", hideTooltip);

      svg.appendChild(g);

      // X-axis label (avoid overlapping the final tick)
      if (idx === points.length - 1 || (idx % labelStep === 0 && points.length - 1 - idx >= labelStep)) {
        const text = svgEl("text", {
          class: "chart-axis-text",
          x: cx,
          y: height - 5,
          "text-anchor": "middle",
        });
        text.textContent = p.label;
        svg.appendChild(text);
      }
    });

    chartWrap.appendChild(svg);
  };

  // Range tab clicks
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

  // Initial render + responsive resize redraw
  renderChart(activeRange);
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderChart(activeRange), 120);
  });
}
