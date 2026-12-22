// CSRF helper for dynamically rendered forms (WebSocket updates)
const getCsrfToken = () =>
  document.querySelector('meta[name="csrf-token"]')?.getAttribute("content") || "";

const createEl = (tag, className, text) => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
};

const setTextPulse = (id, value, titleText) => {
  const el = document.getElementById(id);
  if (!el) return;
  const next = String(value);
  const changed = el.textContent !== next;
  el.textContent = next;
  if (titleText !== undefined) el.title = titleText;
  if (changed) {
    const card = el.closest(".kpi-card");
    if (card) {
      card.classList.add("is-updated");
      clearTimeout(card._pulseTimer);
      card._pulseTimer = setTimeout(() => card.classList.remove("is-updated"), 700);
    }
  }
};

const createSvgIcon = (paths, size = 15, strokeWidth = 2.2) => {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", String(strokeWidth));
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  for (const [tag, attrs] of paths) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      node.setAttribute(k, String(v));
    }
    svg.appendChild(node);
  }
  return svg;
};

// Inline toast renderer targeted to the exact section where an action happened
const showNotice = (slotName, message, compact = true) => {
  const slot = document.querySelector(`[data-notice-slot="${slotName}"]`);
  if (!slot) return;
  slot.textContent = "";

  const isSuccess = String(message).startsWith("Created:");
  const isInfo = message === "Deleted." || message === "Statistics cleared.";
  const variant = isSuccess ? "toast-success" : isInfo ? "toast-neutral" : "toast-error";

  const toast = createEl("div", `toast${compact ? " toast-inline" : ""} ${variant}`);
  toast.setAttribute("role", "status");

  const iconPaths = isSuccess
    ? [
        ["path", { d: "M22 11.08V12a10 10 0 1 1-5.93-9.14" }],
        ["polyline", { points: "22 4 12 14.01 9 11.01" }],
      ]
    : [
        ["circle", { cx: "12", cy: "12", r: "10" }],
        ["line", { x1: "12", y1: "8", x2: "12", y2: "12" }],
        ["line", { x1: "12", y1: "16", x2: "12.01", y2: "16" }],
      ];

  toast.appendChild(createSvgIcon(iconPaths, 15, 2.2));
  toast.appendChild(createEl("span", "toast-text", String(message)));

  const closeBtn = createEl("button", "toast-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("data-dismiss-toast", "");
  closeBtn.setAttribute("aria-label", "Dismiss message");
  closeBtn.appendChild(
    createSvgIcon(
      [
        ["line", { x1: "18", y1: "6", x2: "6", y2: "18" }],
        ["line", { x1: "6", y1: "6", x2: "18", y2: "18" }],
      ],
      14,
      2.2
    )
  );
  toast.appendChild(closeBtn);
  slot.appendChild(toast);
};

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
  const next =
    Object.prototype.hasOwnProperty.call(viewPanes, viewName) && viewPanes[viewName]
      ? viewName
      : "overview";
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
  if (activeView === "analytics") {
    if (typeof window._renderAnalyticsScope === "function") {
      window._renderAnalyticsScope();
    }
    if (typeof window._redrawAnalyticsChart === "function") {
      requestAnimationFrame(() => window._redrawAnalyticsChart());
    }
  }
  if (activeView === "create") {
    const input = document.getElementById("create-url-input");
    if (input) setTimeout(() => input.focus(), 20);
  }
};

// Live short URL slug preview on dedicated Create Link page
const slugPreviewInput = document.querySelector("[data-slug-preview-input]");
const slugPreviewOutput = document.getElementById("slug-preview-output");
const resetSlugPreview = () => {
  if (!slugPreviewOutput) return;
  const baseHost = slugPreviewOutput.dataset.host || "/";
  const clean = (slugPreviewInput?.value || "").trim().replace(/[^A-Za-z0-9_-]/g, "");
  slugPreviewOutput.textContent = "";
  slugPreviewOutput.appendChild(document.createTextNode(baseHost));
  slugPreviewOutput.appendChild(createEl("span", "preview-slug", clean || "random7"));
};
if (slugPreviewInput && slugPreviewOutput) {
  slugPreviewInput.addEventListener("input", resetSlugPreview);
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

  const inspectBtn = e.target.closest("[data-inspect-link]");
  if (inspectBtn) {
    const code = inspectBtn.dataset.inspectLink || "";
    if (typeof window._selectAnalyticsLink === "function") {
      window._selectAnalyticsLink(code);
    }
    switchView("analytics");
    return;
  }

  const navBtn = e.target.closest("[data-nav-target]");
  if (navBtn) {
    if (activeView !== "overview") switchView("overview");
    const targetId = navBtn.dataset.navTarget;
    const targetEl = document.getElementById(targetId);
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

// Custom HTML Modal for Clear Statistics (admin password required)
const clearModal = document.getElementById("clear-stats-modal");
const clearPassInput = document.getElementById("clear-pass-input");

const closeClearModal = () => {
  if (!clearModal) return;
  clearModal.classList.add("is-hidden");
  const modalSlot = clearModal.querySelector('[data-notice-slot="clear_stats_modal"]');
  if (modalSlot) modalSlot.textContent = "";
};

if (clearModal) {
  const openClearModal = () => {
    clearModal.classList.remove("is-hidden");
    const modalSlot = clearModal.querySelector('[data-notice-slot="clear_stats_modal"]');
    if (modalSlot) modalSlot.textContent = "";
    if (clearPassInput) {
      clearPassInput.value = "";
      setTimeout(() => clearPassInput.focus(), 20);
    }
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

// Unified submit handler: two-step Delete confirm + zero-refresh async form actions
document.addEventListener("submit", async (e) => {
  const deleteForm = e.target.closest("[data-delete-form]");
  if (deleteForm) {
    const btn = deleteForm.querySelector("[data-delete-btn]");
    const label = btn?.querySelector("[data-label]");
    if (!btn) return;
    if (btn.dataset.confirmed !== "true") {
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
      return;
    }

    e.preventDefault();
    btn.disabled = true;
    const source = deleteForm.querySelector('input[name="source"]')?.value || "overview";
    try {
      const resp = await fetch(deleteForm.action, {
        method: "POST",
        body: new FormData(deleteForm),
        headers: { "X-Requested-With": "fetch", Accept: "application/json" },
        credentials: "same-origin",
      });
      const data = await resp.json();
      showNotice(data.category || `delete_${source}`, data.message || "Done.", true);
    } catch {
      showNotice(`delete_${source}`, "Network error. Please try again.", true);
    } finally {
      btn.disabled = false;
    }
    return;
  }

  const asyncForm = e.target.closest("[data-async-form]");
  if (!asyncForm) return;

  e.preventDefault();
  const kind = asyncForm.dataset.asyncForm;
  const submitBtn = asyncForm.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  try {
    const resp = await fetch(asyncForm.action, {
      method: "POST",
      body: new FormData(asyncForm),
      headers: { "X-Requested-With": "fetch", Accept: "application/json" },
      credentials: "same-origin",
    });
    const data = await resp.json();

    if (kind === "clear_stats") {
      if (data.ok) {
        closeClearModal();
        showNotice("clear_stats", data.message || "Statistics cleared.", false);
      } else {
        showNotice("clear_stats_modal", data.message || "Wrong password.", true);
        if (clearPassInput) {
          clearPassInput.value = "";
          clearPassInput.focus();
        }
      }
      return;
    }

    showNotice(data.category || kind, data.message || "Done.", true);
    if (data.ok) {
      asyncForm.reset();
      if (kind === "create_create") resetSlugPreview();
    }
  } catch {
    const fallbackSlot = kind === "clear_stats" ? "clear_stats_modal" : kind;
    showNotice(fallbackSlot, "Network error. Please try again.", true);
  } finally {
    if (submitBtn) submitBtn.disabled = false;
  }
});

// Client-side search filter (supports dynamically updated rows from WebSocket)
const searchInput = document.getElementById("link-search");
const applySearchFilters = () => {
  const query = (searchInput?.value || "").trim().toLowerCase();

  const filterTable = (rowSelector, countId, emptyId) => {
    const rows = Array.from(document.querySelectorAll(rowSelector));
    let visible = 0;
    for (const row of rows) {
      const match = !query || (row.dataset.search || "").includes(query);
      row.classList.toggle("is-hidden", !match);
      if (match) visible += 1;
    }
    const pill = document.getElementById(countId);
    if (pill) {
      pill.textContent = query ? `${visible} / ${rows.length}` : String(rows.length);
    }
    const emptyRow = document.getElementById(emptyId);
    if (emptyRow) {
      emptyRow.classList.toggle("is-hidden", visible > 0 || rows.length === 0);
    }
  };

  filterTable(".link-row", "visible-count", "search-empty");
  filterTable(".all-link-row", "all-links-count", "all-search-empty");

  if (typeof window._renderBreakdown === "function") {
    window._renderBreakdown();
  }
};

if (searchInput) {
  searchInput.addEventListener("input", applySearchFilters);
}

// Shared Click Analytics Smooth Area + Line Spline Chart (Day / Week / Month)
const rangeMeta = {
  day: { label: "Last 14 days", tag: "14 days" },
  week: { label: "Last 8 weeks", tag: "8 weeks" },
  month: { label: "Last 12 months", tag: "12 months" },
};

const createAreaChartController = ({
  idPrefix,
  cardEl,
  wrapEl,
  tooltipEl,
  summaryEl,
  periodValEl,
  periodTagEl,
  getData,
  getContextSuffix,
}) => {
  if (!cardEl || !wrapEl) return null;

  let activeRange = "day";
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

  const hideTooltip = (crosshair, activeDot) => {
    if (tooltipEl) tooltipEl.classList.add("is-hidden");
    if (crosshair) crosshair.classList.add("is-hidden");
    if (activeDot) activeDot.classList.add("is-hidden");
  };

  const render = (range = activeRange) => {
    const data = (typeof getData === "function" ? getData() : {}) || {};
    const points = Array.isArray(data[range]) ? data[range] : [];
    const total = points.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
    const meta = rangeMeta[range] || rangeMeta.day;
    const suffix = typeof getContextSuffix === "function" ? getContextSuffix() : "";

    if (summaryEl) {
      const base = `${total} click${total === 1 ? "" : "s"} · ${meta.label}`;
      summaryEl.textContent = suffix ? `${base} · ${suffix}` : base;
    }
    if (periodValEl) periodValEl.textContent = String(total);
    if (periodTagEl) periodTagEl.textContent = meta.tag;

    const oldSvg = wrapEl.querySelector("svg.chart-svg");
    if (oldSvg) oldSvg.remove();
    if (tooltipEl) tooltipEl.classList.add("is-hidden");

    if (!points.length) return;

    const width = Math.max(300, Math.floor(wrapEl.clientWidth || 600));
    const height = Math.max(76, Math.floor(wrapEl.clientHeight || 112));
    const padLeft = 32;
    const padRight = 12;
    const padTop = 10;
    const padBottom = 20;
    const plotW = width - padLeft - padRight;
    const plotH = height - padTop - padBottom;
    const baselineY = padTop + plotH;

    const maxRaw = Math.max(...points.map((p) => Number(p.value) || 0), 0);
    const maxVal = maxRaw <= 0 ? 4 : Math.ceil(maxRaw / 4) * 4 || maxRaw;

    const gradId = `dataai-area-grad-${idPrefix}-${range}`;
    const svg = svgEl("svg", {
      class: "chart-svg",
      viewBox: `0 0 ${width} ${height}`,
      role: "img",
      "aria-label": `Clicks chart for ${meta.label}`,
    });

    const defs = svgEl("defs");
    const grad = svgEl("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.appendChild(svgEl("stop", { offset: "0%", class: "chart-area-stop-top" }));
    grad.appendChild(svgEl("stop", { offset: "100%", class: "chart-area-stop-bottom" }));
    defs.appendChild(grad);
    svg.appendChild(defs);

    for (let i = 0; i <= 3; i += 1) {
      const tick = (maxVal / 3) * i;
      const y = baselineY - (tick / maxVal) * plotH;
      svg.appendChild(svgEl("line", { class: "chart-grid", x1: padLeft, y1: y, x2: width - padRight, y2: y }));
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

      if (tooltipEl) {
        const wrapRect = wrapEl.getBoundingClientRect();
        const scaleX = wrapRect.width / width;
        const scaleY = wrapRect.height / height;
        const rawX = c.x * scaleX;
        const rawY = c.y * scaleY - 10;
        const clampedX = Math.min(Math.max(66, rawX), Math.max(66, wrapRect.width - 66));
        const clampedY = Math.max(26, rawY);
        tooltipEl.textContent = `${c.p.full} · ${c.val} click${c.val === 1 ? "" : "s"}`;
        tooltipEl.style.left = `${clampedX}px`;
        tooltipEl.style.top = `${clampedY}px`;
        tooltipEl.classList.remove("is-hidden");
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
    wrapEl.appendChild(svg);
  };

  cardEl.addEventListener("click", (e) => {
    const tab = e.target.closest("[data-range]");
    if (!tab) return;
    activeRange = tab.dataset.range;
    for (const btn of cardEl.querySelectorAll("[data-range]")) {
      const isActive = btn === tab;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    }
    render(activeRange);
  });

  render(activeRange);
  return { redraw: () => render(activeRange) };
};

// Overview Chart state & controller
const analyticsCard = document.getElementById("analytics-section");
let analyticsData = { day: [], week: [], month: [] };
if (analyticsCard) {
  try {
    analyticsData = JSON.parse(analyticsCard.dataset.analytics || "{}");
  } catch {
    analyticsData = { day: [], week: [], month: [] };
  }
}

const overviewChartCtrl = createAreaChartController({
  idPrefix: "ov",
  cardEl: analyticsCard,
  wrapEl: document.getElementById("analytics-chart"),
  tooltipEl: document.getElementById("chart-tooltip"),
  summaryEl: document.getElementById("analytics-summary"),
  periodValEl: document.getElementById("kpi-period-value"),
  periodTagEl: document.getElementById("kpi-period-tag"),
  getData: () => analyticsData,
});
if (overviewChartCtrl) {
  window._redrawLinkooChart = overviewChartCtrl.redraw;
}

// Analytics Details Engine (All Links Overall OR Individual Single Link)
const viewAnalytics = viewPanes.analytics;
let breakdownData = { unique: 0, dimensions: {} };
let perLinkData = {};
let linksList = [];
let selectedAnalyticsCode = "";

if (viewAnalytics) {
  try {
    breakdownData = JSON.parse(viewAnalytics.dataset.breakdown || "{}");
  } catch {
    breakdownData = { unique: 0, dimensions: {} };
  }
  try {
    perLinkData = JSON.parse(viewAnalytics.dataset.perLink || "{}");
  } catch {
    perLinkData = {};
  }
  try {
    linksList = JSON.parse(viewAnalytics.dataset.links || "[]");
  } catch {
    linksList = [];
  }

  const dimLabels = {
    country: "Country",
    referrer: "Referrer",
    device: "Device",
    browser: "Browser",
    os: "OS",
  };

  const linkSelect = document.getElementById("analytics-link-select");
  const scopeResetBtn = document.getElementById("scope-reset-btn");
  const scopeOverallPill = document.getElementById("scope-overall-pill");
  const scopeSelectedInfo = document.getElementById("scope-selected-info");
  const scopeShortLink = document.getElementById("scope-short-link");
  const scopeDestLink = document.getElementById("scope-dest-link");
  const scopeCopyBtn = document.getElementById("scope-copy-btn");
  const scopeOpenBtn = document.getElementById("scope-open-btn");
  const breakdownScopeSub = document.getElementById("breakdown-scope-sub");

  const tbody = document.getElementById("breakdown-tbody");
  const countPill = document.getElementById("breakdown-count");
  const colLabel = document.getElementById("dim-col-label");
  let activeDim = "country";
  let sortKey = "clicks";
  let sortDir = "desc";

  const getActiveScope = () => {
    if (selectedAnalyticsCode) {
      const link = linksList.find((l) => l.code === selectedAnalyticsCode);
      if (link) {
        const entry = perLinkData[selectedAnalyticsCode] || {};
        return {
          isSingle: true,
          link,
          totalClicks: Number(link.clicks || 0),
          analytics: entry.analytics || { day: [], week: [], month: [] },
          breakdown: entry.breakdown || { unique: 0, dimensions: {} },
        };
      }
      selectedAnalyticsCode = "";
    }
    const totalClicks = linksList.reduce((sum, l) => sum + Number(l.clicks || 0), 0);
    return {
      isSingle: false,
      link: null,
      totalClicks,
      analytics: analyticsData,
      breakdown: breakdownData,
    };
  };

  const anChartCtrl = createAreaChartController({
    idPrefix: "an",
    cardEl: document.getElementById("an-chart-card"),
    wrapEl: document.getElementById("an-chart-wrap"),
    tooltipEl: document.getElementById("an-chart-tooltip"),
    summaryEl: document.getElementById("an-chart-summary"),
    periodValEl: document.getElementById("an-period-value"),
    periodTagEl: document.getElementById("an-period-tag"),
    getData: () => getActiveScope().analytics,
    getContextSuffix: () => {
      const scope = getActiveScope();
      return scope.isSingle ? `/${scope.link.code}` : "All Links";
    },
  });
  if (anChartCtrl) {
    window._redrawAnalyticsChart = anChartCtrl.redraw;
  }

  const populateLinkSelect = () => {
    if (!linkSelect) return;
    if (selectedAnalyticsCode && !linksList.some((l) => l.code === selectedAnalyticsCode)) {
      selectedAnalyticsCode = "";
    }
    linkSelect.textContent = "";
    const allOpt = document.createElement("option");
    allOpt.value = "";
    allOpt.textContent = "All Links (Overall Analytics)";
    linkSelect.appendChild(allOpt);

    for (const r of linksList) {
      const opt = document.createElement("option");
      opt.value = r.code;
      const clicks = Number(r.clicks || 0);
      opt.textContent = `${r.host}/${r.code} — ${r.url} (${clicks} click${clicks === 1 ? "" : "s"})`;
      linkSelect.appendChild(opt);
    }
    linkSelect.value = selectedAnalyticsCode;
  };

  const renderBreakdown = () => {
    if (!tbody) return;
    const scope = getActiveScope();
    const activeBreakdown = scope.breakdown || { unique: 0, dimensions: {} };
    const query = (searchInput?.value || "").trim().toLowerCase();
    const rawRows = (activeBreakdown.dimensions && activeBreakdown.dimensions[activeDim]) || [];
    const list = rawRows.filter((r) => !query || String(r.name || "").toLowerCase().includes(query));

    list.sort((a, b) => {
      const cmp =
        sortKey === "name"
          ? String(a.name).localeCompare(String(b.name))
          : (Number(a[sortKey]) || 0) - (Number(b[sortKey]) || 0);
      return sortDir === "asc" ? cmp : -cmp;
    });

    if (colLabel) colLabel.textContent = dimLabels[activeDim] || "Source";
    if (countPill) countPill.textContent = query ? `${list.length} / ${rawRows.length}` : String(rawRows.length);
    if (breakdownScopeSub) {
      breakdownScopeSub.textContent = scope.isSingle ? `${scope.link.host}/${scope.link.code}` : "All Links";
    }

    for (const arrow of viewAnalytics.querySelectorAll("[data-arrow]")) {
      arrow.textContent = arrow.dataset.arrow === sortKey ? (sortDir === "asc" ? "↑" : "↓") : "";
    }

    tbody.textContent = "";
    if (!list.length) {
      const tr = createEl("tr");
      const emptyMsg = query
        ? "No entries match your search."
        : scope.isSingle
          ? `No detailed click data yet for /${scope.link.code}. Open this short link to record Country, Referrer, Device, Browser, and OS breakdowns.`
          : "No detailed click data yet. Open any short link to record Country, Referrer, Device, Browser, and OS breakdowns.";
      const td = createEl("td", "table-empty", emptyMsg);
      td.colSpan = 5;
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }

    for (const r of list) {
      const tr = createEl("tr");

      const tdName = createEl("td", "col-dim-name");
      tdName.appendChild(createEl("span", "dim-name-text", r.name));
      tr.appendChild(tdName);

      const tdClicks = createEl("td", "col-num");
      tdClicks.appendChild(createEl("span", "status-pill", String(r.clicks)));
      tr.appendChild(tdClicks);

      const tdUnique = createEl("td", "col-num");
      tdUnique.appendChild(createEl("span", "unique-pill", String(r.unique)));
      tr.appendChild(tdUnique);

      const tdShare = createEl("td", "col-share");
      const wrap = createEl("div", "share-cell");
      wrap.appendChild(createEl("span", "share-pct", `${Number(r.share || 0).toFixed(1)}%`));
      const track = createEl("div", "progress-track share-bar");
      const prog = createEl("progress", "progress-bar");
      prog.value = Math.min(100, Math.max(0, Number(r.share || 0)));
      prog.max = 100;
      track.appendChild(prog);
      wrap.appendChild(track);
      tdShare.appendChild(wrap);
      tr.appendChild(tdShare);

      tr.appendChild(createEl("td", "col-last", r.last || "—"));
      tbody.appendChild(tr);
    }
  };

  const renderAnalyticsScope = () => {
    const scope = getActiveScope();
    const b = scope.breakdown || { unique: 0, dimensions: {} };
    const countries = (b.dimensions && b.dimensions.country) || [];
    const referrers = (b.dimensions && b.dimensions.referrer) || [];
    const topCountry = countries[0] || null;
    const topRef = referrers[0] || null;
    const days = (scope.analytics && scope.analytics.day) || [];
    const todayItem = days[days.length - 1] || null;

    if (linkSelect) linkSelect.value = scope.isSingle ? scope.link.code : "";
    if (scopeResetBtn) scopeResetBtn.classList.toggle("is-hidden", !scope.isSingle);
    if (scopeOverallPill) {
      scopeOverallPill.classList.toggle("is-hidden", scope.isSingle);
      const count = linksList.length;
      scopeOverallPill.textContent = `All ${count} link${count === 1 ? "" : "s"} combined`;
    }
    if (scopeSelectedInfo) {
      scopeSelectedInfo.classList.toggle("is-hidden", !scope.isSingle);
      if (scope.isSingle) {
        if (scopeShortLink) {
          scopeShortLink.href = scope.link.short;
          scopeShortLink.title = scope.link.short;
          scopeShortLink.textContent = `${scope.link.host}/${scope.link.code}`;
        }
        if (scopeDestLink) {
          scopeDestLink.href = scope.link.url;
          scopeDestLink.title = scope.link.url;
          scopeDestLink.textContent = scope.link.url;
        }
        if (scopeCopyBtn) scopeCopyBtn.dataset.copy = scope.link.short;
        if (scopeOpenBtn) scopeOpenBtn.href = scope.link.short;
      }
    }

    setTextPulse("an-total-clicks", scope.totalClicks);
    setTextPulse("an-scope-badge", scope.isSingle ? `/${scope.link.code}` : "All links");
    setTextPulse("an-unique-clicks", b.unique ?? 0);
    setTextPulse("an-today-clicks", todayItem ? todayItem.value : 0);
    setTextPulse("an-today-label", todayItem ? todayItem.label : "Today");
    setTextPulse("an-top-country", topCountry ? topCountry.name : "—", topCountry ? topCountry.name : "No data");
    setTextPulse(
      "an-top-country-clicks",
      topCountry ? `${topCountry.clicks} click${topCountry.clicks === 1 ? "" : "s"}` : "No data"
    );
    setTextPulse("an-top-country-share", topCountry ? `${topCountry.share}% share` : "");
    setTextPulse("an-top-source", topRef ? topRef.name : "—", topRef ? topRef.name : "No data");
    setTextPulse(
      "an-top-source-clicks",
      topRef ? `${topRef.clicks} click${topRef.clicks === 1 ? "" : "s"}` : "No data"
    );
    setTextPulse("an-top-source-share", topRef ? `${topRef.share}% share` : "");

    if (anChartCtrl) anChartCtrl.redraw();
    renderBreakdown();
  };

  if (linkSelect) {
    linkSelect.addEventListener("change", () => {
      selectedAnalyticsCode = linkSelect.value || "";
      renderAnalyticsScope();
    });
  }

  if (scopeResetBtn) {
    scopeResetBtn.addEventListener("click", () => {
      selectedAnalyticsCode = "";
      renderAnalyticsScope();
    });
  }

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
  window._renderAnalyticsScope = renderAnalyticsScope;
  window._populateLinkSelect = populateLinkSelect;
  window._selectAnalyticsLink = (code) => {
    selectedAnalyticsCode = code || "";
    populateLinkSelect();
    renderAnalyticsScope();
  };

  populateLinkSelect();
  renderAnalyticsScope();
}

// Restore the view where the last server-rendered form action happened
const initialView = document.body.dataset.initialView;
if (initialView && initialView !== "overview") {
  switchView(initialView);
}

let resizeTimer;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    if (overviewChartCtrl) overviewChartCtrl.redraw();
    if (typeof window._redrawAnalyticsChart === "function" && activeView === "analytics") {
      window._redrawAnalyticsChart();
    }
  }, 120);
});

// ---------- Real-Time WebSocket Engine (zero polling, zero poke/ping) ----------
const liveBadge = document.getElementById("live-status");
const liveText = document.getElementById("live-status-text");

const setLiveStatus = (state, text) => {
  if (!liveBadge || !liveText) return;
  liveBadge.classList.remove("is-live", "is-connecting", "is-offline");
  liveBadge.classList.add(`is-${state}`);
  liveText.textContent = text;
};

const buildLinkRow = (r, rowClass, source) => {
  const tr = createEl("tr", rowClass);
  tr.dataset.search = `${r.code} ${r.url}`.toLowerCase();

  const tdShort = createEl("td", "cell-short");
  const shortA = createEl("a", "short-link");
  shortA.href = r.short;
  shortA.target = "_blank";
  shortA.rel = "noopener noreferrer";
  shortA.title = r.short;
  shortA.appendChild(createEl("span", "short-domain", `${r.host}/`));
  shortA.appendChild(document.createTextNode(r.code));
  tdShort.appendChild(shortA);
  tr.appendChild(tdShort);

  const tdDest = createEl("td", "cell-dest");
  const destA = createEl("a", "dest-link", r.url);
  destA.href = r.url;
  destA.target = "_blank";
  destA.rel = "noopener noreferrer";
  destA.title = r.url;
  tdDest.appendChild(destA);
  tr.appendChild(tdDest);

  const tdClicks = createEl("td", "col-clicks");
  tdClicks.appendChild(createEl("span", "status-pill", String(r.clicks)));
  tr.appendChild(tdClicks);

  const tdAct = createEl("td", "col-actions");
  const wrap = createEl("div", "row-actions");

  const statsBtn = createEl("button", "act-btn act-stats", "Stats");
  statsBtn.type = "button";
  statsBtn.dataset.inspectLink = r.code;
  statsBtn.title = `View analytics for ${r.code}`;
  wrap.appendChild(statsBtn);

  const copyBtn = createEl("button", "act-btn act-copy");
  copyBtn.type = "button";
  copyBtn.dataset.copy = r.short;
  copyBtn.title = "Copy short link";
  const copyLbl = createEl("span", "", "Copy");
  copyLbl.setAttribute("data-label", "");
  copyBtn.appendChild(copyLbl);
  wrap.appendChild(copyBtn);

  const openA = createEl("a", "act-btn act-open", "Open");
  openA.href = r.short;
  openA.target = "_blank";
  openA.rel = "noopener noreferrer";
  openA.title = "Open in new tab";
  wrap.appendChild(openA);

  const form = createEl("form");
  form.method = "post";
  form.action = `/delete/${encodeURIComponent(r.code)}`;
  form.setAttribute("data-delete-form", "");

  const csrfInput = createEl("input");
  csrfInput.type = "hidden";
  csrfInput.name = "csrf";
  csrfInput.value = getCsrfToken();
  form.appendChild(csrfInput);

  const srcInput = createEl("input");
  srcInput.type = "hidden";
  srcInput.name = "source";
  srcInput.value = source;
  form.appendChild(srcInput);

  const delBtn = createEl("button", "act-btn act-del");
  delBtn.type = "submit";
  delBtn.setAttribute("data-delete-btn", "");
  delBtn.title = "Delete link";
  const delLbl = createEl("span", "", "Delete");
  delLbl.setAttribute("data-label", "");
  delBtn.appendChild(delLbl);
  form.appendChild(delBtn);

  wrap.appendChild(form);
  tdAct.appendChild(wrap);
  tr.appendChild(tdAct);
  return tr;
};

const renderLinksTableBody = (tbodyId, rows, rowClass, source, emptyId, emptyText) => {
  const tbody = document.getElementById(tbodyId);
  if (!tbody) return;
  tbody.textContent = "";

  if (!rows.length) {
    const tr = createEl("tr");
    const td = createEl("td", "table-empty", emptyText);
    td.colSpan = 4;
    tr.appendChild(td);
    tbody.appendChild(tr);
  } else {
    for (const r of rows) {
      tbody.appendChild(buildLinkRow(r, rowClass, source));
    }
  }

  const emptySearchTr = createEl("tr", "is-hidden");
  emptySearchTr.id = emptyId;
  const emptySearchTd = createEl("td", "table-empty", "No links match your search.");
  emptySearchTd.colSpan = 4;
  emptySearchTr.appendChild(emptySearchTd);
  tbody.appendChild(emptySearchTr);
};

const renderTopLinks = (topLinks) => {
  const container = document.getElementById("top-links-list");
  if (!container) return;
  container.textContent = "";

  if (!topLinks.length) {
    container.appendChild(createEl("p", "mini-empty", "Create a link to see top performers here."));
    return;
  }

  topLinks.forEach((t, idx) => {
    const item = createEl("div", "top-item");
    const meta = createEl("div", "top-meta");

    const slugA = createEl("a", "top-slug", `${t.host}/${t.code}`);
    slugA.href = t.short;
    slugA.target = "_blank";
    slugA.rel = "noopener noreferrer";
    slugA.title = t.short;
    meta.appendChild(slugA);

    meta.appendChild(createEl("span", "top-count", String(t.clicks)));
    item.appendChild(meta);

    const track = createEl("div", "progress-track");
    const prog = createEl("progress", `progress-bar bar-${idx + 1}`);
    prog.value = Math.min(100, Math.max(0, Number(t.pct || 0)));
    prog.max = 100;
    prog.textContent = `${prog.value}%`;
    track.appendChild(prog);
    item.appendChild(track);

    container.appendChild(item);
  });
};

const renderLatestGuide = (rows) => {
  const container = document.getElementById("guide-latest-list");
  if (!container) return;
  container.textContent = "";
  const latest = rows.slice(0, 3);
  if (!latest.length) {
    container.appendChild(createEl("p", "mini-empty", "No links created yet."));
    return;
  }
  for (const r of latest) {
    const item = createEl("div", "guide-recent-item");
    const a = createEl("a", "short-link");
    a.href = r.short;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.title = r.short;
    a.appendChild(createEl("span", "short-domain", `${r.host}/`));
    a.appendChild(document.createTextNode(r.code));
    item.appendChild(a);

    const copyBtn = createEl("button", "act-btn act-copy");
    copyBtn.type = "button";
    copyBtn.dataset.copy = r.short;
    const lbl = createEl("span", "", "Copy");
    lbl.setAttribute("data-label", "");
    copyBtn.appendChild(lbl);
    item.appendChild(copyBtn);

    container.appendChild(item);
  }
};

let lastSnapshotSignature = "";

const applySnapshot = (snap) => {
  if (!snap || snap.type !== "snapshot") return;

  const signature = JSON.stringify({
    s: snap.summary,
    r: snap.rows,
    a: snap.analytics,
    b: snap.breakdown,
    p: snap.per_link,
  });
  if (signature === lastSnapshotSignature) return;
  lastSnapshotSignature = signature;

  const s = snap.summary || {};
  const b = snap.breakdown || { unique: 0, dimensions: {} };
  const rows = Array.isArray(snap.rows) ? snap.rows : [];
  const topLinks = Array.isArray(snap.top_links) ? snap.top_links : [];
  const countries = (b.dimensions && b.dimensions.country) || [];
  const topCountry = countries[0] || null;

  // Overview KPIs
  setTextPulse("kpi-total-links", s.total_links ?? 0);
  setTextPulse("kpi-total-clicks", s.total_clicks ?? 0);
  setTextPulse("kpi-unique-badge", `${s.unique_clicks ?? 0} unique`);
  setTextPulse("kpi-avg-clicks", s.avg_clicks ?? "0.0");
  setTextPulse("kpi-today-clicks", s.today_clicks ?? 0);
  setTextPulse("kpi-today-label", s.today_label || "Today");
  setTextPulse("kpi-top-country", topCountry ? topCountry.name : "—", topCountry ? topCountry.name : "No data");
  setTextPulse(
    "kpi-top-country-clicks",
    topCountry ? `${topCountry.clicks} click${topCountry.clicks === 1 ? "" : "s"}` : "0 clicks"
  );
  setTextPulse("kpi-top-country-share", topCountry ? `${topCountry.share}% share` : "No data");

  // Create Link & Your Links metadata
  const viewAllBtn = document.getElementById("create-view-all-btn");
  if (viewAllBtn) viewAllBtn.textContent = `View all links (${s.total_links ?? 0})`;
  const allSub = document.getElementById("all-links-sub");
  if (allSub) {
    const tc = Number(s.total_clicks ?? 0);
    allSub.textContent = `Full library · ${tc} total click${tc === 1 ? "" : "s"}`;
  }

  // Chart, breakdown, and per-link state
  linksList = rows;
  if (snap.analytics) {
    analyticsData = snap.analytics;
    if (typeof window._redrawLinkooChart === "function") {
      window._redrawLinkooChart();
    }
  }
  breakdownData = b;
  perLinkData = snap.per_link && typeof snap.per_link === "object" ? snap.per_link : {};
  if (typeof window._populateLinkSelect === "function") {
    window._populateLinkSelect();
  }
  if (typeof window._renderAnalyticsScope === "function") {
    window._renderAnalyticsScope();
  }

  // Lists & tables
  renderTopLinks(topLinks);
  renderLatestGuide(rows);
  renderLinksTableBody(
    "recent-links-tbody",
    rows,
    "link-row",
    "overview",
    "search-empty",
    "No links yet. Use Create Short Link above to make your first one."
  );
  renderLinksTableBody(
    "all-links-tbody",
    rows,
    "all-link-row",
    "links",
    "all-search-empty",
    "No links yet. Click Create Link above to make your first one."
  );

  // Re-apply active search filter seamlessly
  applySearchFilters();
};

if (document.body.classList.contains("is-dashboard") && "WebSocket" in window) {
  let ws = null;
  let retryDelay = 1000;
  let retryTimer = null;
  let intentionallyClosed = false;

  const connect = () => {
    if (intentionallyClosed) return;
    if (retryTimer) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }

    const scheme = window.location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${scheme}//${window.location.host}/ws`;
    setLiveStatus("connecting", "Connecting");

    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }

    ws.addEventListener("open", () => {
      retryDelay = 1000;
      setLiveStatus("live", "Live");
    });

    ws.addEventListener("message", (event) => {
      try {
        const payload = JSON.parse(event.data);
        applySnapshot(payload);
      } catch {
        // Ignore malformed frames
      }
    });

    ws.addEventListener("close", (event) => {
      ws = null;
      if (intentionallyClosed) return;
      // 1008 = Unauthorized (session expired)
      if (event.code === 1008) {
        setLiveStatus("offline", "Signed out");
        return;
      }
      scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      // onclose handles cleanup and backoff reconnect
    });
  };

  const scheduleReconnect = () => {
    if (intentionallyClosed || retryTimer) return;
    const jitter = Math.floor(Math.random() * 400);
    const delay = Math.min(15000, retryDelay) + jitter;
    setLiveStatus("connecting", "Reconnecting");
    retryTimer = setTimeout(connect, delay);
    retryDelay = Math.min(15000, retryDelay * 2);
  };

  window.addEventListener("online", () => {
    if (!ws || ws.readyState === WebSocket.CLOSED) {
      retryDelay = 1000;
      connect();
    }
  });

  window.addEventListener("offline", () => {
    setLiveStatus("offline", "Offline");
  });

  window.addEventListener("pagehide", () => {
    intentionallyClosed = true;
    if (retryTimer) clearTimeout(retryTimer);
    if (ws) {
      try {
        ws.close(1000, "Page closed");
      } catch {
        // Ignore
      }
    }
  });

  connect();
}
