// Copy short link with inline visual feedback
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
