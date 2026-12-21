// View switcher (Overview / Analytics / Create Link / Your Links)
const viewPanes = {
  overview: document.getElementById("view-overview"),
  analytics: document.getElementById("view-analytics"),
  create: document.getElementById("view-create"),
  links: document.getElementById("view-links"),
};
const viewTitles = {
  overview: "Dashboard",
  analytics: "Click Analytics",
  create: "Create Link",
  links: "Your Links",
};
const pageTitleEl = document.getElementById("page-title");
let activeView = "overview";

const switchView = (viewName) => {
  const next = Object.prototype.hasOwnProperty.call(viewPanes, viewName) && viewPanes[viewName] ? viewName : "overview";
  activeView = next;
  for (const [key, el] of Object.entries(viewPanes)) {
    if (el) el.classList.toggle("is-hidden", key !== activeView);
  }
  if (pageTitleEl) {
    pageTitleEl.textContent = viewTitles[activeView] || "Dashboard";
  }
  for (const btn of document.querySelectorAll("[data-view-switch]")) {
    const match = btn.dataset.viewSwitch === activeView;
    if (btn.classList.contains("nav-item") || btn.classList.contains("m-tab")) {
      btn.classList.toggle("is-active", match);
    }
  }
  if (activeView === "overview" && typeof window._redrawLinkooChart === "function") {
    requestAnimationFrame(() => window._redrawLinkooChart());
  }
  if (activeView === "analytics" && typeof window._renderBreakdown === "function") {
    window._renderBreakdown();
  }
  if (activeView === "create") {
    const input = document.getElementById("create-url-input");
    if (input) setTimeout(() => input.focus(), 20);
  }
};

// Live short URL slug preview on dedicated Create Link page
const slugPreviewInput = document.querySelector("[data-slug-preview-input]");
const slugPreviewOutput = document.getElementById("slug-preview-output");
if (slugPreviewInput && slugPreviewOutput) {
  const baseHost = slugPreviewOutput.dataset.host || "/";
  slugPreviewInput.addEventListener("input", () => {
    const clean = slugPreviewInput.value.trim().replace(/[^A-Za-z0-9_-]/g, "");
    slugPreviewOutput.textContent = "";
    slugPreviewOutput.appendChild(document.createTextNode(baseHost));
    const slugSpan = document.createElement("span");
    slugSpan.className = "preview-slug";
    slugSpan.textContent = clean || "random7";
    slugPreviewOutput.appendChild(slugSpan);
  });
}

// Copy short link, dismiss toast, nav view switch
document.addEventListener("click", async (e) => {
  const dismissBtn = e.target.closest("[data-dismiss-toast]");
  if (dismissBtn) {
    dismissBtn.closest(".toast")?.remove();
    return;
  }

  const viewBtn = e.target.closest("[data-view-switch]");
  if (viewBtn) {
    switchView(viewBtn.dataset.viewSwitch);
    return;
  }

  // Sidebar navigation quick-focus
  const navBtn = e.target.closest("[data-nav-target]");
  if (navBtn) {
    if (activeView !== "overview") switchView("overview");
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
  const allRows = Array.from(document.querySelectorAll(".all-link-row"));
  const allCountPill = document.getElementById("all-links-count");
  const allEmptyRow = document.getElementById("all-search-empty");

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

    let allVisible = 0;
    for (const row of allRows) {
      const match = !query || (row.dataset.search || "").includes(query);
      row.classList.toggle("is-hidden", !match);
      if (match) allVisible += 1;
    }
    if (allCountPill) {
      allCountPill.textContent = query ? `${allVisible} / ${allRows.length}` : String(allRows.length);
    }
    if (allEmptyRow) {
      allEmptyRow.classList.toggle("is-hidden", allVisible > 0 || allRows.length === 0);
    }

    if (typeof window._renderBreakdown === "function") {
      window._renderBreakdown();
    }
  };

  searchInput.addEventListener("input", applyFilter);
}

// Analytics Details Engine (Country / Referrer / Device / Browser / OS)
const viewAnalytics = viewPanes.analytics;
if (viewAnalytics) {
  let breakdownData = { unique: 0, dimensions: {} };
  try {
    breakdownData = JSON.parse(viewAnalytics.dataset.breakdown || "{}");
  } catch {
    breakdownData = { unique: 0, dimensions: {} };
  }

  const dimLabels = {
    country: "Country",
    referrer: "Referrer",
    device: "Device",
    browser: "Browser",
    os: "OS",
  };

  const tbody = document.getElementById("breakdown-tbody");
  const countPill = document.getElementById("breakdown-count");
  const colLabel = document.getElementById("dim-col-label");
  let activeDim = "country";
  let sortKey = "clicks";
  let sortDir = "desc";

  const makeEl = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const renderBreakdown = () => {
    if (!tbody) return;
    const query = (searchInput?.value || "").trim().toLowerCase();
    const rawRows = (breakdownData.dimensions && breakdownData.dimensions[activeDim]) || [];
    let list = rawRows.filter((r) => !query || String(r.name || "").toLowerCase().includes(query));

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === "name") {
        cmp = String(a.name).localeCompare(String(b.name));
      } else {
        cmp = (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    if (colLabel) colLabel.textContent = dimLabels[activeDim] || "Source";
    if (countPill) countPill.textContent = query ? `${list.length} / ${rawRows.length}` : String(rawRows.length);

    for (const arrow of viewAnalytics.querySelectorAll("[data-arrow]")) {
      arrow.textContent = arrow.dataset.arrow === sortKey ? (sortDir === "asc" ? "↑" : "↓") : "";
    }

    tbody.textContent = "";
    if (!list.length) {
      const tr = makeEl("tr");
      const td = makeEl(
        "td",
        "table-empty",
        query
          ? "No entries match your search."
          : "No detailed click data yet. Open any short link to record Country, Referrer, Device, Browser, and OS breakdowns."
      );
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const r of list) {
      const tr = makeEl("tr");

      // Name cell
      const tdName = makeEl("td", "col-dim-name");
      tdName.appendChild(makeEl("span", "dim-name-text", r.name));
      tr.appendChild(tdName);

      // Clicks cell
      const tdClicks = makeEl("td", "col-num");
      tdClicks.appendChild(makeEl("span", "status-pill", String(r.clicks)));
      tr.appendChild(tdClicks);

      // Unique Clicks cell
      const tdUnique = makeEl("td", "col-num");
      tdUnique.appendChild(makeEl("span", "unique-pill", String(r.unique)));
      tr.appendChild(tdUnique);

      // Share cell
      const tdShare = makeEl("td", "col-share");
      const wrap = makeEl("div", "share-cell");
      wrap.appendChild(makeEl("span", "share-pct", `${Number(r.share || 0).toFixed(1)}%`));
      const track = makeEl("div", "progress-track share-bar");
      const prog = makeEl("progress", "progress-bar");
      prog.value = Math.min(100, Math.max(0, Number(r.share || 0)));
      prog.max = 100;
      track.appendChild(prog);
      wrap.appendChild(track);
      tdShare.appendChild(wrap);
      tr.appendChild(tdShare);

      // Last Click cell
      tr.appendChild(makeEl("td", "col-last", r.last || "—"));
      tbody.appendChild(tr);
    }
  };

  viewAnalytics.addEventListener("click", (e) => {
    const dimBtn = e.target.closest("[data-dim]");
    if (dimBtn) {
      activeDim = dimBtn.dataset.dim;
      for (const b of viewAnalytics.querySelectorAll("[data-dim]")) {
        const match = b === dimBtn;
        b.classList.toggle("is-active", match);
        b.setAttribute("aria-selected", String(match));
      }
      renderBreakdown();
      return;
    }

    const sortBtn = e.target.closest("[data-sort]");
    if (sortBtn) {
      const key = sortBtn.dataset.sort;
      if (sortKey === key) {
        sortDir = sortDir === "desc" ? "asc" : "desc";
      } else {
        sortKey = key;
        sortDir = key === "name" ? "asc" : "desc";
      }
      renderBreakdown();
    }
  });

  window._renderBreakdown = renderBreakdown;
  renderBreakdown();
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
    window._redrawLinkooChart = () => renderChart(activeRange);
  renderChart(activeRange);
  });

  window._redrawLinkooChart = () => renderChart(activeRange);
  renderChart(activeRange);
  let resizeTimer;
  window.addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => renderChart(activeRange), 120);
  });
}
