const $ = (s) => document.querySelector(s);
const escape = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const fold = (s) =>
  String(s ?? "")
    .trim()
    .toLocaleLowerCase("fr")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/œ/g, "oe");

const ICON = {
  moon: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`,
  sun: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-14.93 1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>`,
  user: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M20 21a8 8 0 0 0-16 0"/></svg>`,
  search: `<svg class="search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`,
  clock: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg>`,
  heart: (liked) =>
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="${liked ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>`,
};

const state = {
  user: null,
  ingredients: [],
  categories: [],
  category: "",
  browsing: false,
  search: "",
  recipeSearch: "",
  onlyAvailable: false,
  ai: {},
  pantry: [],
  recipes: [],
  favorites: [],
  groceries: [],
  page: "kitchen",
  mobileKitchenView: "pantry",
  time: 0,
  vegetarian: false,
  limit: 6,
  query: "",
  auth: "login",
  openView: "",
  openRecipeId: null,
  cookRecipeId: null,
  cookStep: 0,
  generatingImageFor: new Set(),
};

const modal = $("#modal");
const phoneLayout = matchMedia("(max-width: 640px)");
let toastTimeout,
  toastHideTimeout,
  timerInterval,
  backdropMouseDown = false;

const timer = {
  recipeId: null,
  running: false,
  selectedMinutes: 5,
  remaining: 300,
  endAt: 0,
};

function formatSeconds(sec) {
  const s = Math.max(0, Math.ceil(sec));
  return (
    String(Math.floor(s / 60)).padStart(2, "0") +
    ":" +
    String(s % 60).padStart(2, "0")
  );
}

function stopTimer(resetAll = false) {
  clearInterval(timerInterval);
  timerInterval = null;
  timer.running = false;
  if (resetAll) {
    timer.recipeId = null;
    timer.selectedMinutes = 5;
    timer.remaining = 300;
    timer.endAt = 0;
  }
}

function applyTheme(theme) {
  const dark = theme === "dark";
  document.documentElement.dataset.theme = dark ? "dark" : "light";
  const btn = $("#theme");
  if (btn) {
    btn.innerHTML = dark ? ICON.sun : ICON.moon;
    btn.setAttribute(
      "aria-label",
      dark ? "Passer au mode clair" : "Passer au mode sombre",
    );
  }
  const meta = $("#theme-meta");
  if (meta) meta.setAttribute("content", dark ? "#161715" : "#faf7f2");
}

function promoteToast() {
  const el = $("#toast");
  if (!el || typeof el.showPopover !== "function") return;
  try {
    if (el.matches(":popover-open")) el.hidePopover();
    el.showPopover();
  } catch {}
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  clearTimeout(toastTimeout);
  clearTimeout(toastHideTimeout);
  promoteToast();
  requestAnimationFrame(() => el.classList.add("visible"));
  toastTimeout = setTimeout(() => {
    el.classList.remove("visible");
    toastHideTimeout = setTimeout(() => {
      try {
        if (!el.classList.contains("visible") && el.matches?.(":popover-open"))
          el.hidePopover();
      } catch {}
    }, 230);
  }, 3800);
}

async function api(path, options = {}) {
  const r = await fetch("/api" + path, {
    ...options,
    headers: { "Content-Type": "application/json", ...options.headers },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && state.user) {
      state.user = null;
      render();
    }
    throw new Error(data.error || "Impossible de joindre la cuisine.");
  }
  return data;
}

function open(html, { preserveScroll = false, view = "other", recipeId = null } = {}) {
  const prevScroll = modal.scrollTop;
  state.openView = view;
  state.openRecipeId = recipeId;
  $("#modal-content").innerHTML = html;
  if (!modal.open) {
    modal.showModal();
    if ($("#toast").classList.contains("visible")) promoteToast();
  }
  modal.scrollTop = preserveScroll ? prevScroll : 0;
}

function close() {
  if (modal.open) modal.close();
  stopTimer(true);
  state.openView = "";
  state.openRecipeId = null;
  state.cookRecipeId = null;
  state.cookStep = 0;
}

const modalHead = (title) =>
  `<div class="dialog-header"><h2>${escape(title)}</h2><button type="button" class="close" data-action="close" aria-label="Fermer">×</button></div>`;

const ingredient = (id) => state.ingredients.find((x) => x.id === id);
const ingredientName = (id) => ingredient(id)?.name || id;

function categoryIcon(id) {
  const c =
    state.categories.find((x) => x.id === id) || state.categories.at(-1);
  return `<span class="category-icon category-${c?.image ?? 11}" aria-hidden="true"></span>`;
}

function ingredientThumb(itemOrId, extraClass = "") {
  const item =
    typeof itemOrId === "object" && itemOrId
      ? itemOrId
      : ingredient(itemOrId);
  if (!item) return categoryIcon("other");
  if (item.custom || String(item.id).startsWith("custom-")) {
    return categoryIcon(item.category);
  }
  return `<img class="ing-thumb ${extraClass}" src="/images/items/${encodeURIComponent(item.id)}.webp" alt="" loading="lazy" decoding="async">`;
}

function recipeImageSrc(r) {
  if (r.source === "gemini") return r.imageUrl || "";
  return `/images/recipes/${encodeURIComponent(r.id)}.webp`;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function available(id) {
  const p = state.pantry.find((x) => x.ingredient_id === id);
  return Boolean(p && (!p.expires || p.expires >= today()));
}

async function refresh() {
  const [pantry, recipes, favorites, groceries, ingredients, ai] =
    await Promise.all([
      api("/pantry"),
      api("/recipes?time=" + state.time + "&vegetarian=" + state.vegetarian),
      api("/favorites"),
      api("/groceries"),
      api("/ingredients"),
      api("/ai/status"),
    ]);
  state.pantry = pantry;
  state.recipes = recipes;
  state.favorites = favorites;
  state.groceries = groceries;
  state.ingredients = ingredients;
  state.ai = ai;
  render();
  backfillMissingAiImages();
}

let backfillingImages = false;
async function backfillMissingAiImages() {
  if (backfillingImages || !state.ai.configured) return;
  const pending = state.recipes.filter(
    (r) => r.source === "gemini" && !r.imageUrl && !state.generatingImageFor.has(r.id),
  );
  if (!pending.length) return;
  backfillingImages = true;
  try {
    for (const r of pending) {
      await ensureRecipeImage(r.id, { fresh: false, silent: true });
    }
  } finally {
    backfillingImages = false;
  }
}

async function ensureRecipeImage(recipeId, { fresh = false, silent = false } = {}) {
  if (!recipeId || state.generatingImageFor.has(recipeId)) return;
  state.generatingImageFor.add(recipeId);
  render();
  if (modal.open && state.openView === "detail" && state.openRecipeId === recipeId) {
    detail(recipeId, { preserveScroll: true });
  }
  try {
    const res = await api(`/ai/recipes/${encodeURIComponent(recipeId)}/image`, {
      method: "POST",
      body: { fresh },
    });
    const target = state.recipes.find((x) => x.id === recipeId);
    if (target && res.imageUrl) target.imageUrl = res.imageUrl;
    if (res.remaining !== undefined) state.ai.remaining = res.remaining;
    if (!silent && !res.cached) toast("✦ Photo du plat créée avec l’IA !");
  } catch (err) {
    if (!silent) toast(err.message);
  } finally {
    state.generatingImageFor.delete(recipeId);
    render();
    if (modal.open && state.openView === "detail" && state.openRecipeId === recipeId) {
      detail(recipeId, { preserveScroll: true });
    }
  }
}

function syncChrome() {
  const nav = $("#main-nav");
  const intro = $("#intro");
  const account = $("#account");
  nav.hidden = !state.user;
  intro.hidden = !state.user || state.page !== "kitchen";

  document.querySelectorAll("[data-page]").forEach((b) => {
    const active = Boolean(state.user && b.dataset.page === state.page);
    b.classList.toggle("active", active);
    if (active) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  });

  if (state.user) {
    const initial = (state.user.name.trim()[0] || "C").toUpperCase();
    account.className = "account-button";
    account.innerHTML = `<span class="avatar-circle" aria-hidden="true">${escape(initial)}</span><span class="account-name">${escape(state.user.name)}</span>`;
    account.setAttribute("aria-label", "Mon compte : " + state.user.name);
  } else {
    account.className = "account-button guest";
    account.innerHTML = `${ICON.user}<span>Connexion</span>`;
    account.setAttribute("aria-label", "Se connecter ou créer un compte");
  }

  const favBadge = $("#fav-count");
  if (favBadge) {
    const favCount = state.user ? state.favorites.length : 0;
    favBadge.textContent = favCount ? String(favCount) : "";
    favBadge.hidden = !favCount;
  }

  const grocBadge = $("#grocery-count");
  if (grocBadge) {
    const remaining = state.user
      ? state.groceries.filter((x) => !x.checked).length
      : 0;
    grocBadge.textContent = remaining ? String(remaining) : "";
    grocBadge.hidden = !remaining;
  }
}

function filteredRecipes() {
  const q = fold(state.recipeSearch);
  return state.recipes.filter((r) => {
    if (state.query && !r.ingredients.some((i) => i.id === state.query))
      return false;
    if (state.onlyAvailable && r.missing.length > 0) return false;
    if (!q) return true;
    return (
      fold(r.title).includes(q) ||
      r.ingredients.some((i) => fold(ingredientName(i.id)).includes(q))
    );
  });
}

function sortedPantry() {
  const t = today();
  return [...state.pantry].sort((a, b) => {
    const aExp = Boolean(a.expires && a.expires < t);
    const bExp = Boolean(b.expires && b.expires < t);
    if (aExp !== bExp) return aExp ? 1 : -1;
    if (!aExp && a.expires && b.expires && a.expires !== b.expires)
      return a.expires.localeCompare(b.expires);
    if (!aExp && (a.expires || b.expires)) return a.expires ? -1 : 1;
    return ingredientName(a.ingredient_id).localeCompare(
      ingredientName(b.ingredient_id),
      "fr",
    );
  });
}

function categoryBrowserHtml() {
  if (!state.browsing) return "";
  const current = state.category || "all";
  return `<div class="category-grid"><button type="button" class="category-choice category-all ${current === "all" ? "active" : ""}" data-category="all" aria-pressed="${current === "all"}">Toutes les familles (${state.ingredients.length})</button>${state.categories
    .map(
      (c) =>
        `<button type="button" class="category-choice ${state.category === c.id ? "active" : ""}" data-category="${c.id}" aria-pressed="${state.category === c.id}">${categoryIcon(c.id)}<span>${escape(c.name)}</span></button>`,
    )
    .join("")}</div>`;
}

function durationFilters(view) {
  const titleId = `duration-${view}`;
  const options = [
    [15, "15 min"],
    [30, "30 min"],
    [0, "Peu importe"],
  ];
  return `<h3 id="${titleId}">J’ai combien de temps ?</h3><div class="pills" role="group" aria-labelledby="${titleId}">${options
    .map(
      ([minutes, label]) =>
        `<button type="button" id="${titleId}-${minutes}" class="pill ${state.time === minutes ? "active" : ""}" data-time="${minutes}" aria-pressed="${state.time === minutes}">${label}</button>`,
    )
    .join("")}</div>`;
}

function kitchenSwitcher() {
  const views = [
    ["pantry", "Mon frigo"],
    ["recipes", "Recettes"],
  ];
  return `<div class="kitchen-switcher" role="group" aria-label="Dans ma cuisine">${views
    .map(
      ([view, label]) =>
        `<button type="button" id="show-${view}" data-kitchen-view="${view}" aria-controls="kitchen-${view}" aria-pressed="${state.mobileKitchenView === view}">${label}</button>`,
    )
    .join("")}</div>`;
}

function showKitchenView(view) {
  const workspace = $(".workspace");
  if (!workspace) return;
  state.mobileKitchenView = view;
  workspace.dataset.mobileView = view;
  workspace.querySelectorAll("[data-kitchen-view]").forEach((button) => {
    button.setAttribute("aria-pressed", String(button.dataset.kitchenView === view));
  });
}

function resultsBodyHtml() {
  const list = filteredRecipes();
  const readyCount = state.recipes.filter((r) => r.missing.length === 0).length;
  const queryIng = state.query ? ingredient(state.query) : null;
  const hasFilters =
    state.time > 0 ||
    state.vegetarian ||
    state.onlyAvailable ||
    Boolean(state.query) ||
    Boolean(state.recipeSearch.trim());

  return `<div class="results-head"><div><h2>${
    queryIng
      ? `Idées avec : ${escape(queryIng.name.toLocaleLowerCase("fr"))}`
      : "Tu as déjà de quoi te régaler."
  }</h2><p>${list.length} recette${list.length > 1 ? "s" : ""} affichée${list.length > 1 ? "s" : ""} · huile, sel et poivre du placard.</p></div></div><div class="mobile-duration">${durationFilters("recipes")}</div><div class="results-toolbar"><div class="search recipe-filter-search">${ICON.search}<input id="recipe-search" type="search" placeholder="Filtrer un plat ou ingrédient…" aria-label="Filtrer les recettes" autocomplete="off" value="${escape(state.recipeSearch)}">${state.recipeSearch ? '<button type="button" class="search-clear" data-action="clear-recipe-search" aria-label="Effacer la recherche">×</button>' : ""}</div><div class="pills"><button type="button" class="pill ${!state.vegetarian && !state.onlyAvailable ? "active" : ""}" data-filter="all" aria-pressed="${!state.vegetarian && !state.onlyAvailable}">Tout</button><button type="button" class="pill ${state.onlyAvailable ? "active" : ""}" data-action="toggle-available" aria-pressed="${state.onlyAvailable}">Prêt à cuisiner (${readyCount})</button><button type="button" class="pill ${state.vegetarian ? "active" : ""}" data-filter="vegetarian" aria-pressed="${state.vegetarian}">Végétarien</button>${queryIng ? `<button type="button" class="pill active" data-action="clear-query" aria-label="Retirer le filtre ${escape(queryIng.name)}">${escape(queryIng.name)} ×</button>` : ""}</div></div>${
    list.length
      ? `<div class="recipe-grid">${list.slice(0, state.limit).map(card).join("")}</div>${
          list.length > state.limit
            ? `<div class="more"><button type="button" class="secondary" data-action="more">Voir plus d’idées (${list.length - state.limit} restante${list.length - state.limit > 1 ? "s" : ""}) ↓</button></div>`
            : ""
        }`
      : empty(
          "Aucune recette pour ces critères.",
          hasFilters
            ? "Essaie une autre durée, élargis ta recherche ou réinitialise les filtres."
            : "Ajoute quelques ingrédients dans ton frigo pour voir des suggestions.",
          "Réinitialiser les filtres",
          "reset-filters",
        )
  }`;
}

function render() {
  const activeId = document.activeElement?.id;
  const selStart = document.activeElement?.selectionStart ?? null;

  syncChrome();

  if (!state.user) {
    $("#app").innerHTML =
      `<section class="welcome"><div class="welcome-text"><p class="eyebrow">TA CUISINE COMMENCE ICI</p><h2>De bonnes idées.<br>Déjà dans ton frigo.</h2><p class="welcome-lead">Ajoute ce que tu as sous la main et trouve ta prochaine recette en quelques secondes. Garde tes préférées et prépare ta liste de courses en un clic.</p><div class="welcome-cta"><button type="button" class="primary" data-action="register">Créer ma cuisine →</button><button type="button" class="text-link" data-action="login">J’ai déjà un compte ↗</button></div><div class="welcome-points"><span>✓ Gratuit &amp; sans pub</span><span>✓ 288 ingrédients photographiés</span><span>✓ Recettes &amp; photos IA</span></div></div><div class="welcome-visual"><img class="food-img" src="/images/recipes/pates-feta.webp" alt="Pâtes aux tomates rôties et à la feta"><div class="welcome-caption"><div><strong>Pâtes tomate &amp; feta</strong><div class="muted">20 min · Prêt avec 3 ingrédients</div></div><span class="availability">✓ Tu as tout !</span></div></div></section>`;
    return;
  }

  if (state.page === "groceries") return renderGroceries();

  if (state.page === "favorites") {
    const favList = state.recipes.filter((r) => state.favorites.includes(r.id));
    $("#app").innerHTML =
      `<div class="page-header"><p class="eyebrow">TON CARNET PERSONNEL</p><h2 class="page-heading">Tes recettes, à garder.</h2><p class="page-subtitle">Les bonnes idées qu’on aime retrouver soir après soir.</p></div>${
        favList.length
          ? `<div class="recipe-grid">${favList.map(card).join("")}</div>`
          : empty(
              "Ton carnet attend ses premières recettes.",
              "Touche le cœur sur une recette pour la retrouver ici à tout moment.",
              "Explorer les recettes",
              "recipe-ideas",
            )
      }`;
    return;
  }

  const orderedPantry = sortedPantry();
  $("#app").innerHTML =
    `<div class="workspace" data-mobile-view="${state.mobileKitchenView}">${kitchenSwitcher()}<aside id="kitchen-pantry" class="pantry" aria-label="Mon frigo"><div class="pantry-head"><h2>Dans mon frigo</h2><span class="count">${state.pantry.length} ingrédient${state.pantry.length > 1 ? "s" : ""}</span></div><button type="button" class="catalog-toggle text-link" data-action="browse" aria-expanded="${state.browsing}">${state.browsing ? "Fermer les familles ×" : "Explorer les 12 familles ↗"}</button><div id="category-browser">${categoryBrowserHtml()}</div><div class="search">${ICON.search}<input id="ingredient-search" type="search" placeholder="Ajouter un ingrédient…" aria-label="Rechercher un ingrédient" autocomplete="off" aria-controls="suggestions" value="${escape(state.search)}">${state.search ? '<button type="button" class="search-clear" data-action="clear-ingredient-search" aria-label="Effacer">×</button>' : ""}</div><div id="suggestions"></div><div class="pantry-list">${orderedPantry.length ? orderedPantry.map(pantryRow).join("") : '<div class="pantry-empty"><p>Ton frigo est vide pour l’instant. Recherche un produit ci-dessus ou explore les familles.</p></div>'}</div><p class="helper">Astuce : touche un ingrédient pour préciser sa quantité ou sa date limite.</p><div class="pantry-bottom"><div class="desktop-duration">${durationFilters("pantry")}</div><button type="button" class="primary wide" data-action="find">Voir mes recettes →</button><p class="tagline">Moins de gaspillage, plus de bonnes idées.</p></div></aside><section id="kitchen-recipes" class="results" aria-label="Recettes">${aiPanel()}<div id="results-body">${resultsBodyHtml()}</div>${antiwaste()}</section></div>`;

  if (state.search || state.browsing || state.category) {
    showSuggestions(state.search);
  }

  if (activeId) {
    const nextInput = document.getElementById(activeId);
    if (nextInput && typeof nextInput.focus === "function") {
      nextInput.focus({ preventScroll: true });
      if (selStart !== null && typeof nextInput.setSelectionRange === "function") {
        try {
          nextInput.setSelectionRange(selStart, selStart);
        } catch {}
      }
    }
  }
}

function empty(title, description, label, action) {
  return `<div class="empty"><h2>${escape(title)}</h2><p>${escape(description)}</p><button type="button" class="secondary" data-action="${action}">${escape(label)}</button></div>`;
}

function pantryRow(p) {
  const i = ingredient(p.ingredient_id);
  if (!i) return "";
  const date = p.expires;
  const t = today();
  const isExpired = Boolean(date && date < t);
  const isSoon =
    Boolean(date && !isExpired) &&
    date <= new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10);
  const formattedDate = date
    ? new Date(date + "T12:00:00").toLocaleDateString("fr-FR", {
        day: "numeric",
        month: "short",
      })
    : "";
  const dateHtml = date
    ? isExpired
      ? `<span class="badge-expired">Périmé (${escape(formattedDate)}) · exclu</span>`
      : isSoon
        ? `<span class="badge-expiring">À cuisiner avant le ${escape(formattedDate)}</span>`
        : `<small>Avant le ${escape(formattedDate)}</small>`
    : "";

  return `<div class="ingredient ${isExpired ? "is-expired" : ""}">${ingredientThumb(i)}<button type="button" class="ingredient-edit" data-edit="${i.id}"><strong>${escape(i.name)}</strong>${p.quantity || dateHtml ? `<span class="ingredient-meta">${p.quantity ? `<small>${escape(p.quantity)}</small>` : ""}${dateHtml}</span>` : ""}</button><button type="button" class="remove" data-remove="${i.id}" aria-label="Retirer ${escape(i.name)}">×</button></div>`;
}

function cardCoverHtml(r) {
  const imgSrc = recipeImageSrc(r);
  if (state.generatingImageFor.has(r.id)) {
    return `<div class="ai-image-loading"><span class="spinner" aria-hidden="true"></span><span>Photo IA en création…</span></div>`;
  }
  if (imgSrc) {
    return `<img class="food-img" src="${escape(imgSrc)}" alt="" loading="lazy" decoding="async">`;
  }
  return `<div class="food food-ai"><span class="ai-dish-mark">✦</span><span>Création sur mesure</span></div>`;
}

function card(r) {
  const liked = state.favorites.includes(r.id);
  const missingNames = r.missing
    .slice(0, 2)
    .map((m) => m.name)
    .join(", ");
  const moreMissing = r.missing.length > 2 ? ` +${r.missing.length - 2}` : "";

  return `<article class="recipe-card"><button type="button" class="food-wrap" data-recipe="${r.id}" aria-label="Voir ${escape(r.title)}">${cardCoverHtml(r)}</button><span class="card-time-badge">${r.time} min</span><button type="button" class="favorite" data-favorite="${r.id}" aria-label="${liked ? "Retirer des" : "Ajouter aux"} favoris : ${escape(r.title)}" aria-pressed="${liked}">${ICON.heart(liked)}</button><div class="card-body"><p class="availability ${r.missing.length ? "missing" : ""}">${r.source === "gemini" ? "✦ Gemini · " : ""}${r.missing.length ? `Il manque ${r.missing.length} ingrédient${r.missing.length > 1 ? "s" : ""}` : "✓ Tu as tout !"}</p><button type="button" class="card-title-btn" data-recipe="${r.id}"><h3>${escape(r.title)}</h3></button><p class="recipe-meta">${r.servings} pers. · ${escape(r.difficulty)}${r.vegetarian ? " · Végétarien" : ""}${r.missing.length ? `<span class="missing-preview">Manque : ${escape(missingNames)}${escape(moreMissing)}</span>` : ""}</p><div class="card-footer"><button type="button" class="text-link" data-recipe="${r.id}">Voir la recette →</button></div></div></article>`;
}

function antiwaste() {
  const t = today();
  const validPantry = state.pantry.filter((p) => !p.expires || p.expires >= t);
  const dated = validPantry
    .filter((p) => p.expires)
    .sort((a, b) => a.expires.localeCompare(b.expires));
  const chosen =
    dated[0] ||
    validPantry.find((p) => p.ingredient_id === "tomate") ||
    validPantry[0];
  if (!chosen) return "";
  const i = ingredient(chosen.ingredient_id);
  if (!i) return "";
  const visual =
    i.custom || String(i.id).startsWith("custom-")
      ? `<span class="antiwaste-icon" aria-hidden="true">${i.emoji}</span>`
      : `<img class="antiwaste-thumb" src="/images/items/${encodeURIComponent(i.id)}.webp" alt="" loading="lazy">`;
  return `<aside class="antiwaste"><div><p class="eyebrow">LE BON RÉFLEXE ANTI-GASPI</p><h3>${dated.length ? "À cuisiner en priorité." : "Rien ne se perd, tout se cuisine."}</h3><p>${dated.length ? `${escape(i.name)} : à consommer avant le ${new Date(chosen.expires + "T12:00:00").toLocaleDateString("fr-FR")}.` : `Découvre les recettes qui utilisent tes ${escape(i.name.toLocaleLowerCase("fr"))}.`}</p><button type="button" class="text-link" data-save="${i.id}">Filtrer les idées avec cet ingrédient →</button></div>${visual}</aside>`;
}

function auth(mode = "login", prefillEmail = "") {
  const existingEmail =
    prefillEmail ||
    (modal.open ? $("#auth-form input[name=email]")?.value || "" : "");
  state.auth = mode;
  open(
    `<div class="dialog-inner">${modalHead(mode === "login" ? "Heureux de te revoir." : "Bienvenue dans ta cuisine.")}<div class="auth-tabs"><button type="button" class="pill ${mode === "login" ? "active" : ""}" data-action="login">Connexion</button><button type="button" class="pill ${mode === "register" ? "active" : ""}" data-action="register">Créer un compte</button></div><p class="auth-intro">Retrouve ton frigo, tes recettes préférées et ta liste de courses sur tous tes appareils.</p><form id="auth-form">${mode === "register" ? '<label class="field-label" for="name">Ton prénom</label><input id="name" name="name" autocomplete="given-name" placeholder="Ex. : Camille" required maxlength="60">' : ""}<label class="field-label" for="email">Adresse e-mail</label><input id="email" name="email" type="email" autocomplete="email" placeholder="toi@exemple.fr" value="${escape(existingEmail)}" required maxlength="254"><label class="field-label" for="password">Mot de passe</label><div class="password-wrap"><input id="password" name="password" type="password" autocomplete="${mode === "register" ? "new-password" : "current-password"}" minlength="10" maxlength="128" required><button type="button" class="password-toggle" data-action="toggle-password" aria-label="Afficher le mot de passe">Afficher</button></div><p class="auth-note">10 caractères minimum.${mode === "register" ? " Ton nouveau frigo contient six ingrédients d’exemple que tu peux modifier." : ""}</p><p class="error" id="form-error" role="alert"></p><button type="submit" class="primary wide auth-submit">${mode === "login" ? "Ouvrir mon frigo →" : "Créer ma cuisine →"}</button></form><p class="auth-note">Tes ingrédients, favoris et courses restent personnels à ton compte.</p></div>`,
    { view: "auth" },
  );
  const firstInput = $(mode === "register" ? "#name" : "#email");
  firstInput?.focus();
}

function editIngredient(id) {
  const i = ingredient(id);
  if (!i) return;
  const p = state.pantry.find((x) => x.ingredient_id === id) || {};
  open(
    `<div class="dialog-inner"><div class="dialog-header"><div class="dialog-ing-title">${ingredientThumb(i, "ing-thumb-lg")}<h2>${escape(i.name)}</h2></div><button type="button" class="close" data-action="close" aria-label="Fermer">×</button></div><form id="ingredient-form" data-id="${id}"><label class="field-label" for="quantity">Quantité disponible (facultatif)</label><input id="quantity" name="quantity" maxlength="60" placeholder="Ex. : 3 pièces, 250 g, ½ bouteille" value="${escape(p.quantity || "")}"><label class="field-label" for="expires">À consommer avant le (facultatif)</label><input type="date" id="expires" name="expires" value="${escape(p.expires || "")}"><p class="auth-note">Le site compare la présence des ingrédients, pas leurs grammages exacts. Une date dépassée exclut automatiquement cet ingrédient des recettes « Tu as tout ».</p><p class="error" id="form-error" role="alert"></p><div class="dialog-actions"><button type="submit" class="primary">Enregistrer →</button>${p.expires || p.quantity ? `<button type="button" class="secondary" data-action="clear-ingredient-meta" data-id="${id}">Effacer les détails</button>` : ""}<button type="button" class="secondary danger-text" data-remove="${id}" data-close-after="true">Retirer du frigo</button></div></form></div>`,
    { view: "ingredient" },
  );
}

function detailCoverHtml(r) {
  const imgSrc = recipeImageSrc(r);
  const isGenerating = state.generatingImageFor.has(r.id);
  if (r.source === "gemini") {
    if (isGenerating) {
      return `<div class="dialog-cover"><div class="ai-image-loading"><span class="spinner" aria-hidden="true"></span><span>✦ Création automatique de la photo du plat…</span></div><button type="button" class="dialog-close-float" data-action="close" aria-label="Fermer">×</button></div>`;
    }
    if (imgSrc) {
      return `<div class="dialog-cover"><img class="dialog-food-img" src="${escape(imgSrc)}" alt="${escape(r.title)}"><button type="button" class="dialog-close-float" data-action="close" aria-label="Fermer">×</button></div>`;
    }
    return `<div class="ai-detail-label"><span>✦ Recette créée sur mesure par Gemini</span><button type="button" class="close" data-action="close" aria-label="Fermer">×</button></div>`;
  }
  return `<div class="dialog-cover"><img class="dialog-food-img" src="${escape(imgSrc)}" alt="${escape(r.title)}"><button type="button" class="dialog-close-float" data-action="close" aria-label="Fermer">×</button></div>`;
}

function detail(id, { preserveScroll = false } = {}) {
  const r = state.recipes.find((x) => x.id === id);
  if (!r) return;
  const liked = state.favorites.includes(r.id);
  const resumeStep =
    state.cookRecipeId === r.id && state.cookStep > 0 ? state.cookStep : 0;

  open(
    `${detailCoverHtml(r)}<div class="dialog-inner detail"><div class="dialog-header"><h2>${escape(r.title)}</h2></div><div class="detail-meta"><span class="meta-chip">⏱ ${r.time} min</span><span class="meta-chip">🍽 ${r.servings} personnes</span><span class="meta-chip">${escape(r.difficulty)}</span>${r.vegetarian ? '<span class="meta-chip">🌿 Végétarien</span>' : ""}${r.source === "gemini" ? '<span class="meta-chip">✦ Gemini</span>' : ""}</div><p class="helper">${r.source === "gemini" ? "Recette et visuel créés par IA à partir de ton frigo : vérifie toujours les quantités et cuissons." : "Recette maison prévue pour deux personnes."}</p><h3>Sur le plan de travail</h3><div>${r.ingredients
      .map((i) => {
        const has = available(i.id);
        return `<div class="ingredient-line ${has ? "available" : "missing"}"><span class="ingredient-line-left">${ingredientThumb(i.id)}<span><span class="ing-status">${has ? "✓" : "+"}</span> ${escape(ingredientName(i.id))}</span></span><span class="ingredient-line-qty">${escape(i.quantity)}</span></div>`;
      })
      .join("")}</div><p class="helper">Prévois aussi de l’huile d’olive, du sel et du poivre du placard. Vérifie toujours les étiquettes et allergènes éventuels.</p>${r.missing.length ? `<div class="missing-cta"><button type="button" class="secondary" data-missing="${r.id}">+ Ajouter ${r.missing.length} ingrédient${r.missing.length > 1 ? "s" : ""} manquant${r.missing.length > 1 ? "s" : ""} aux courses</button></div>` : ""}<h3>À toi de jouer</h3><div>${r.steps.map((s, idx) => `<div class="step"><span class="step-number">${idx + 1}</span><span>${escape(s)}</span></div>`).join("")}</div><div class="dialog-actions"><button type="button" class="primary" data-cook="${r.id}" data-step="${resumeStep}">${resumeStep ? `Reprendre à l’étape ${resumeStep + 1} →` : "Commencer à cuisiner →"}</button><button type="button" class="secondary" data-favorite="${r.id}" aria-pressed="${liked}">${liked ? "♥ Dans mes recettes" : "♡ Garder cette recette"}</button></div></div>`,
    { preserveScroll, view: "detail", recipeId: r.id },
  );
}

function syncTimerDom() {
  const display = $("#timer-display");
  const toggleBtn = $("[data-action=timer-toggle]");
  const resetBtn = $("[data-action=timer-reset]");
  const box = $(".timer");
  if (display) display.textContent = formatSeconds(timer.remaining);
  if (box) box.classList.toggle("running", timer.running);
  if (toggleBtn) {
    toggleBtn.textContent = timer.running
      ? "Pause"
      : timer.remaining < timer.selectedMinutes * 60 && timer.remaining > 0
        ? "Reprendre"
        : "Démarrer";
  }
  if (resetBtn) {
    resetBtn.hidden =
      !timer.running && timer.remaining === timer.selectedMinutes * 60;
  }
}

function startTimerInterval() {
  clearInterval(timerInterval);
  timer.running = true;
  timer.endAt = Date.now() + timer.remaining * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
    timer.remaining = left;
    syncTimerDom();
    if (left <= 0) {
      stopTimer(false);
      timer.remaining = timer.selectedMinutes * 60;
      syncTimerDom();
      toast("⏰ Le minuteur est terminé ! Vérifie ta cuisson.");
    }
  };
  tick();
  timerInterval = setInterval(tick, 250);
}

function cook(id, index) {
  const r = state.recipes.find((x) => x.id === id);
  if (!r) return;
  if (timer.recipeId !== id) {
    stopTimer(false);
    timer.recipeId = id;
    timer.selectedMinutes = 5;
    timer.remaining = 300;
  }
  state.cookRecipeId = id;
  state.cookStep = index;

  const timerModified =
    timer.running || timer.remaining !== timer.selectedMinutes * 60;
  const toggleLabel = timer.running
    ? "Pause"
    : timer.remaining < timer.selectedMinutes * 60 && timer.remaining > 0
      ? "Reprendre"
      : "Démarrer";

  open(
    `<div class="dialog-inner">${modalHead(r.title)}<div class="cook-top"><p class="progress">ÉTAPE ${index + 1} SUR ${r.steps.length}</p><button type="button" class="text-link" data-recipe="${r.id}">← Voir les ingrédients</button></div><div class="step-bars" aria-hidden="true">${r.steps.map((_, i) => `<span class="step-bar ${i <= index ? "done" : ""}"></span>`).join("")}</div><p class="cook-step">${escape(r.steps[index])}</p><div class="timer ${timer.running ? "running" : ""}"><div class="timer-clock">${ICON.clock}<output id="timer-display" aria-live="off">${formatSeconds(timer.remaining)}</output></div><select id="timer-minutes" aria-label="Durée du minuteur">${[1, 2, 3, 5, 8, 10, 12, 15, 20, 30, 45].map((m) => `<option value="${m}" ${m === timer.selectedMinutes ? "selected" : ""}>${m} min</option>`).join("")}</select><button type="button" class="secondary" data-action="timer-toggle">${toggleLabel}</button><button type="button" class="text-link" data-action="timer-reset" ${timerModified ? "" : "hidden"}>Réinitialiser</button></div><p class="helper">Le minuteur continue de tourner quand tu passes d’une étape à l’autre.</p><div class="dialog-actions">${index > 0 ? `<button type="button" class="secondary" data-cook="${id}" data-step="${index - 1}">← Étape précédente</button>` : ""}${index + 1 < r.steps.length ? `<button type="button" class="primary" data-cook="${id}" data-step="${index + 1}">Étape suivante →</button>` : '<button type="button" class="primary" data-action="finish">C’est prêt, à table !</button>'}</div></div>`,
    { view: "cook", recipeId: id },
  );
}

function renderGroceries() {
  const remainingCount = state.groceries.filter((i) => !i.checked).length;
  const checkedCount = state.groceries.length - remainingCount;
  $("#app").innerHTML =
    `<section class="shopping"><div class="page-header"><p class="eyebrow">COURSES SANS OUBLI</p><h2 class="page-heading">La prochaine fois, on prend…</h2><p class="page-subtitle">${
      state.groceries.length
        ? `${remainingCount} article${remainingCount > 1 ? "s" : ""} à acheter${checkedCount ? ` · ${checkedCount} déjà dans le panier` : ""}.`
        : "Une liste simple qui te suit du plan de travail au magasin."
    }</p></div><form id="grocery-form" class="shopping-form"><input id="grocery-input" name="name" maxlength="100" required placeholder="Ajouter un produit (ex. : Huile d’olive, Citrons…)" aria-label="Produit à ajouter"><button type="submit" class="primary">Ajouter +</button></form>${
      state.groceries.length
        ? `<div class="shopping-card">${state.groceries.map((g) => `<div class="grocery ${g.checked ? "checked" : ""}"><input type="checkbox" id="grocery-${g.id}" data-check="${g.id}" ${g.checked ? "checked" : ""}><label for="grocery-${g.id}">${escape(g.name)}</label><button type="button" class="remove" data-delete-grocery="${g.id}" aria-label="Supprimer ${escape(g.name)}">×</button></div>`).join("")}</div><div class="shopping-tools"><button type="button" class="secondary" data-action="copy-list">Copier les articles à acheter</button>${checkedCount ? `<button type="button" class="secondary danger-text" data-action="clear-checked">Retirer les articles cochés (${checkedCount})</button>` : ""}</div>`
        : empty(
            "Le panier est encore vide.",
            "Ajoute un produit ci-dessus ou envoie directement les ingrédients manquants depuis une fiche recette.",
            "Retour en cuisine",
            "kitchen",
          )
    }</section>`;
}

async function navigate(page) {
  if (!state.user) return auth();
  state.page = page;
  state.query = "";
  if (page === "favorites") {
    state.time = 0;
    state.vegetarian = false;
  }
  await refresh();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

document.addEventListener("click", async (e) => {
  const homeLink = e.target.closest("[data-action=home]");
  if (homeLink) {
    e.preventDefault();
    if (state.user && state.page !== "kitchen") await navigate("kitchen");
    else window.scrollTo({ top: 0, behavior: "smooth" });
    return;
  }

  const b = e.target.closest("button");
  if (!b) return;

  try {
    if (b.dataset.page) return await navigate(b.dataset.page);

    if (b.dataset.kitchenView) return showKitchenView(b.dataset.kitchenView);

    if (b.dataset.category !== undefined) {
      state.category = b.dataset.category;
      const target = $("#category-browser");
      if (target) target.innerHTML = categoryBrowserHtml();
      showSuggestions(state.search);
      return;
    }

    if (b.dataset.action === "browse") {
      state.browsing = !state.browsing;
      if (!state.browsing) state.category = "";
      else if (!state.category) state.category = "all";
      b.setAttribute("aria-expanded", String(state.browsing));
      b.textContent = state.browsing
        ? "Fermer les familles ×"
        : "Explorer les 12 familles ↗";
      const target = $("#category-browser");
      if (target) target.innerHTML = categoryBrowserHtml();
      showSuggestions(state.search);
      return;
    }

    if (b.dataset.action === "clear-ingredient-search") {
      state.search = "";
      render();
      $("#ingredient-search")?.focus();
      return;
    }

    if (b.dataset.action === "clear-recipe-search") {
      state.recipeSearch = "";
      const rb = $("#results-body");
      if (rb) rb.innerHTML = resultsBodyHtml();
      $("#recipe-search")?.focus();
      return;
    }

    if (b.dataset.action === "toggle-available") {
      state.onlyAvailable = !state.onlyAvailable;
      state.limit = 6;
      const rb = $("#results-body");
      if (rb) rb.innerHTML = resultsBodyHtml();
      else render();
      return;
    }

    if (b.dataset.action === "toggle-password") {
      const pwd = $("#password");
      if (!pwd) return;
      const show = pwd.type === "password";
      pwd.type = show ? "text" : "password";
      b.textContent = show ? "Masquer" : "Afficher";
      pwd.focus();
      return;
    }

    if (b.dataset.action === "clear-ingredient-meta") {
      const qInput = $("#quantity");
      const eInput = $("#expires");
      if (qInput) qInput.value = "";
      if (eInput) eInput.value = "";
      return;
    }

    if (b.dataset.action === "custom-ingredient") {
      return customIngredient(state.search || $("#ingredient-search")?.value || "");
    }

    if (b.dataset.action === "generate-image") {
      const id = b.dataset.id;
      const fresh = b.dataset.fresh === "true";
      await ensureRecipeImage(id, { fresh, silent: false });
      return;
    }

    if (b.dataset.action === "generate") {
      if (!state.user) return auth();
      const originalLabel = b.textContent;
      b.disabled = true;
      b.textContent = "Recette & photo IA en cours…";
      try {
        const generated = await api("/ai/generate", {
          method: "POST",
          body: {
            time: state.time,
            vegetarian: state.vegetarian,
            fresh: b.dataset.fresh === "true",
            includeImage: true,
          },
        });
        state.time = 0;
        state.vegetarian = false;
        state.onlyAvailable = false;
        state.query = "";
        state.recipeSearch = "";
        await refresh();
        detail(generated.id);
        toast(
          generated.cached
            ? "Ta recette illustrée est déjà prête !"
            : "✦ Nouvelle recette et sa photo IA créées !",
        );
      } finally {
        b.disabled = false;
        if (b.isConnected) b.textContent = originalLabel;
      }
      return;
    }

    if (b.id === "theme") {
      const next =
        document.documentElement.dataset.theme === "dark" ? "light" : "dark";
      applyTheme(next);
      try {
        localStorage.setItem("frigo-theme", next);
      } catch {}
      return;
    }

    if (b.id === "account") {
      if (!state.user) return auth();
      return open(
        `<div class="dialog-inner">${modalHead("Ta cuisine personnelle.")}<p class="account-info"><strong>${escape(state.user.name)}</strong><br>${escape(state.user.email)}</p><p class="helper">${state.pantry.length} ingrédient${state.pantry.length > 1 ? "s" : ""} dans le frigo · ${state.favorites.length} recette${state.favorites.length > 1 ? "s" : ""} enregistrée${state.favorites.length > 1 ? "s" : ""}</p><div class="dialog-actions"><button type="button" class="secondary danger-text" data-action="logout">Se déconnecter</button><button type="button" class="secondary" data-action="close">Fermer</button></div></div>`,
        { view: "account" },
      );
    }

    if (b.id === "surprise") {
      if (!state.user) return auth();
      const pool = state.recipes.filter((r) => r.missing.length === 0);
      const list = pool.length ? pool : state.recipes;
      if (!list.length) return toast("Aucune recette disponible avec ces filtres.");
      return detail(list[Math.floor(Math.random() * list.length)].id);
    }

    if (b.dataset.recipe) return detail(b.dataset.recipe);
    if (b.dataset.edit) return editIngredient(b.dataset.edit);

    if (b.dataset.add) {
      b.disabled = true;
      const addedName = ingredientName(b.dataset.add);
      await api("/pantry", {
        method: "POST",
        body: { ingredient_id: b.dataset.add },
      });
      if (!state.browsing) state.search = "";
      await refresh();
      $("#ingredient-search")?.focus({ preventScroll: true });
      toast(`${addedName} ajouté au frigo.`);
      return;
    }

    if (b.dataset.remove) {
      b.disabled = true;
      const removedName = ingredientName(b.dataset.remove);
      await api("/pantry/" + encodeURIComponent(b.dataset.remove), {
        method: "DELETE",
      });
      if (b.dataset.closeAfter === "true") close();
      await refresh();
      toast(`${removedName} retiré du frigo.`);
      return;
    }

    if (b.dataset.time !== undefined) {
      state.time = Number(b.dataset.time);
      state.limit = 6;
      return await refresh();
    }

    if (b.dataset.filter) {
      if (b.dataset.filter === "all") {
        state.vegetarian = false;
        state.onlyAvailable = false;
      } else {
        state.vegetarian = !state.vegetarian;
      }
      state.limit = 6;
      return await refresh();
    }

    if (b.dataset.favorite) {
      b.disabled = true;
      const id = b.dataset.favorite,
        liked = state.favorites.includes(id);
      await api("/favorites/" + encodeURIComponent(id), {
        method: liked ? "DELETE" : "PUT",
        body: {},
      });
      state.favorites = liked
        ? state.favorites.filter((x) => x !== id)
        : [...state.favorites, id];
      render();
      if (modal.open && state.openView === "detail" && state.openRecipeId === id) {
        detail(id, { preserveScroll: true });
      }
      toast(
        liked ? "Recette retirée de ton carnet." : "♥ Recette gardée dans ton carnet.",
      );
      return;
    }

    if (b.dataset.save) {
      state.query = b.dataset.save;
      state.time = 0;
      state.vegetarian = false;
      state.onlyAvailable = false;
      state.limit = 6;
      await refresh();
      const results = phoneLayout.matches ? $("#results-body") : $(".results");
      results?.scrollIntoView({ block: "start" });
      return;
    }

    if (b.dataset.missing) {
      const r = state.recipes.find((x) => x.id === b.dataset.missing);
      if (!r) return;
      b.disabled = true;
      await api("/groceries", {
        method: "POST",
        body: { names: r.missing.map((i) => i.name) },
      });
      await refresh();
      b.textContent = "✓ Ajouté à ta liste de courses";
      toast("Ingrédients manquants ajoutés aux courses.");
      return;
    }

    if (b.dataset.cook) return cook(b.dataset.cook, Number(b.dataset.step));

    if (b.dataset.deleteGrocery) {
      b.disabled = true;
      await api("/groceries/" + b.dataset.deleteGrocery, { method: "DELETE" });
      return await refresh();
    }

    switch (b.dataset.action) {
      case "close":
        return close();
      case "login":
        return auth("login");
      case "register":
        return auth("register");
      case "logout":
        await api("/auth/logout", { method: "POST", body: {} });
        state.user = null;
        state.pantry = [];
        state.recipes = [];
        state.favorites = [];
        state.groceries = [];
        state.browsing = false;
        state.category = "";
        state.search = "";
        state.recipeSearch = "";
        state.mobileKitchenView = "pantry";
        close();
        render();
        toast("À bientôt en cuisine !");
        return;
      case "find":
        state.limit = 6;
        state.query = "";
        await refresh();
        if (phoneLayout.matches) {
          showKitchenView("recipes");
          $("#show-recipes")?.focus({ preventScroll: true });
          $(".workspace")?.scrollIntoView({ block: "start" });
        } else if (innerWidth < 821) {
          $(".results")?.scrollIntoView({ block: "start" });
        }
        return;
      case "more":
        state.limit += 6;
        return render();
      case "clear-query":
        state.query = "";
        return render();
      case "reset-filters":
        state.time = 0;
        state.vegetarian = false;
        state.onlyAvailable = false;
        state.query = "";
        state.recipeSearch = "";
        return await refresh();
      case "recipe-ideas":
        state.mobileKitchenView = "recipes";
        return await navigate("kitchen");
      case "kitchen":
        return await navigate("kitchen");
      case "finish":
        close();
        return toast(
          "Bon appétit ! Pense au cœur si tu veux garder cette recette.",
        );
      case "timer-toggle":
        if (timer.running) {
          timer.remaining = Math.max(
            0,
            Math.ceil((timer.endAt - Date.now()) / 1000),
          );
          stopTimer(false);
          syncTimerDom();
        } else {
          if (timer.remaining <= 0)
            timer.remaining = timer.selectedMinutes * 60;
          startTimerInterval();
        }
        return;
      case "timer-reset":
        stopTimer(false);
        timer.remaining = timer.selectedMinutes * 60;
        syncTimerDom();
        return;
      case "copy-list": {
        const list = state.groceries
          .filter((g) => !g.checked)
          .map((g) => "☐ " + g.name)
          .join("\n");
        if (!list) return toast("Tous les articles sont déjà cochés !");
        try {
          await navigator.clipboard.writeText("Ma liste — Le Frigo\n" + list);
          toast("✓ Liste copiée dans le presse-papiers.");
        } catch {
          open(
            `<div class="dialog-inner">${modalHead("Ta liste à copier")}<p class="helper">Sélectionne le texte ci-dessous pour le copier :</p><pre class="copy-pre">${escape(list)}</pre></div>`,
            { view: "copy" },
          );
        }
        return;
      }
      case "clear-checked":
        b.disabled = true;
        await Promise.all(
          state.groceries
            .filter((g) => g.checked)
            .map((g) => api("/groceries/" + g.id, { method: "DELETE" })),
        );
        await refresh();
        toast("Articles cochés retirés de la liste.");
        return;
    }
  } catch (error) {
    toast(error.message);
    b.disabled = false;
  }
});

function showSuggestions(value) {
  const container = $("#suggestions");
  if (!container) return;
  const q = fold(value);
  if (!q && !state.category && !state.browsing) {
    container.innerHTML = "";
    return;
  }
  const activeCat = state.category || (state.browsing ? "all" : "");
  const matches = state.ingredients.filter(
    (i) =>
      (!activeCat || activeCat === "all" || i.category === activeCat) &&
      !state.pantry.some((p) => p.ingredient_id === i.id) &&
      fold(i.name).includes(q),
  );
  container.innerHTML = `<div class="suggestions">${
    matches.length
      ? matches
          .slice(0, 200)
          .map(
            (i) =>
              `<button type="button" data-add="${i.id}">${ingredientThumb(i)}<span class="suggestion-name">${escape(i.name)}</span><span class="suggestion-plus" aria-hidden="true">+</span></button>`,
          )
          .join("")
      : '<p class="suggestions-empty">Aucun produit disponible dans cette sélection (ou déjà dans ton frigo).</p>'
  }${q.length >= 2 ? `<button type="button" class="custom-add" data-action="custom-ingredient">+ Ajouter « ${escape(value.trim())} » comme produit personnel</button>` : ""}</div>`;
}

document.addEventListener("input", (e) => {
  if (e.target.id === "ingredient-search") {
    state.search = e.target.value;
    showSuggestions(state.search);
    const parent = e.target.parentElement;
    const existingClear = parent?.querySelector(".search-clear");
    if (state.search && !existingClear && parent) {
      parent.insertAdjacentHTML(
        "beforeend",
        '<button type="button" class="search-clear" data-action="clear-ingredient-search" aria-label="Effacer">×</button>',
      );
    } else if (!state.search && existingClear) {
      existingClear.remove();
    }
  }
  if (e.target.id === "recipe-search") {
    const pos = e.target.selectionStart;
    state.recipeSearch = e.target.value;
    state.limit = 6;
    const rb = $("#results-body");
    if (rb) {
      rb.innerHTML = resultsBodyHtml();
      const next = $("#recipe-search");
      if (next) {
        next.focus({ preventScroll: true });
        if (pos !== null) {
          try {
            next.setSelectionRange(pos, pos);
          } catch {}
        }
      }
    }
  }
});

document.addEventListener("change", async (e) => {
  if (e.target.id === "timer-minutes") {
    const mins = Number(e.target.value) || 5;
    stopTimer(false);
    timer.selectedMinutes = mins;
    timer.remaining = mins * 60;
    syncTimerDom();
    return;
  }
  if (!e.target.dataset.check) return;
  try {
    await api("/groceries/" + e.target.dataset.check, {
      method: "PATCH",
      body: { checked: e.target.checked },
    });
    await refresh();
  } catch (error) {
    e.target.checked = !e.target.checked;
    toast(error.message);
  }
});

document.addEventListener("submit", async (e) => {
  if (
    !["auth-form", "ingredient-form", "grocery-form", "custom-form"].includes(
      e.target.id,
    )
  )
    return;
  e.preventDefault();
  const form = e.target,
    b = form.querySelector("button[type=submit],button:not([type])");
  if (b) b.disabled = true;
  const data = Object.fromEntries(new FormData(form));
  try {
    if (form.id === "custom-form") {
      const product = await api("/ingredients", { method: "POST", body: data });
      await api("/pantry", {
        method: "POST",
        body: { ingredient_id: product.id },
      });
      state.search = "";
      await refresh();
      close();
      toast(`${product.name} ajouté à ton frigo.`);
    }
    if (form.id === "auth-form") {
      state.user = await api("/auth/" + state.auth, {
        method: "POST",
        body: data,
      });
      await refresh();
      close();
      toast("Bienvenue dans ta cuisine, " + state.user.name + " !");
    }
    if (form.id === "ingredient-form") {
      await api("/pantry", {
        method: "POST",
        body: { ingredient_id: form.dataset.id, ...data },
      });
      await refresh();
      close();
      toast("Frigo mis à jour.");
    }
    if (form.id === "grocery-form") {
      await api("/groceries", { method: "POST", body: data });
      await refresh();
      $("#grocery-input")?.focus({ preventScroll: true });
    }
  } catch (error) {
    const target = $("#form-error");
    if (target) target.textContent = error.message;
    else toast(error.message);
    if (b) b.disabled = false;
  }
});

modal.addEventListener("mousedown", (e) => {
  backdropMouseDown = e.target === modal;
});

modal.addEventListener("click", (e) => {
  if (!backdropMouseDown || e.target !== modal) {
    backdropMouseDown = false;
    return;
  }
  backdropMouseDown = false;
  const r = modal.getBoundingClientRect();
  if (
    e.clientX < r.left ||
    e.clientX > r.right ||
    e.clientY < r.top ||
    e.clientY > r.bottom
  )
    close();
});

modal.addEventListener("close", () => {
  stopTimer(true);
  state.openView = "";
  state.openRecipeId = null;
  state.cookRecipeId = null;
  state.cookStep = 0;
});

async function init() {
  try {
    let theme = "light";
    try {
      const saved = localStorage.getItem("frigo-theme");
      theme =
        saved ||
        (matchMedia?.("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light");
    } catch {}
    applyTheme(theme);

    [state.ingredients, state.categories] = await Promise.all([
      api("/ingredients"),
      api("/categories"),
    ]);
    try {
      state.user = await api("/auth/me");
    } catch (error) {
      if (!error.message.includes("Connecte-toi")) throw error;
    }
    if (state.user) await refresh();
    else render();
  } catch (error) {
    syncChrome();
    $("#app").innerHTML = empty(
      "La cuisine est momentanément fermée.",
      error.message,
      "Réessayer",
      "reload",
    );
    document
      .querySelector("[data-action=reload]")
      ?.addEventListener("click", init);
  }
}

function aiPanel() {
  return `<section class="ai-panel"><div><p class="eyebrow">UNE IDÉE RIEN QUE POUR TOI</p><h3>Et si on cuisinait autrement ?</h3><p>Une recette sur mesure pour deux — avec sa photo créée par l’IA — à partir des ingrédients de ton frigo.</p><p class="helper">${state.ai.configured ? `${state.ai.remaining ?? 0} essai${(state.ai.remaining ?? 0) > 1 ? "s" : ""} disponible${(state.ai.remaining ?? 0) > 1 ? "s" : ""} aujourd’hui sur le site · recettes et photos restent enregistrées.` : "La création personnalisée sera active dès qu’une clé Gemini sera configurée. Explore déjà les recettes du carnet !"}</p></div><div class="ai-buttons"><button type="button" class="primary" data-action="generate" ${!state.ai.configured ? "disabled" : ""}>Créer une recette ✦</button>${state.ai.configured ? '<button type="button" class="text-link" data-action="generate" data-fresh="true">Essayer une autre idée ↗</button>' : ""}</div></section>`;
}

function customIngredient(name) {
  open(
    `<div class="dialog-inner">${modalHead("Un produit bien à toi.")}<p class="auth-intro">Le catalogue ne contient pas tout ? Ajoute ton propre ingrédient : il sera disponible dans tes recherches et tes recettes sur mesure.</p><form id="custom-form"><label class="field-label" for="custom-name">Nom du produit</label><input id="custom-name" name="name" required maxlength="80" placeholder="Ex. : Pâte de pistache" value="${escape(name.trim())}"><label class="field-label" for="custom-category">Famille d’ingrédients</label><select id="custom-category" name="category">${state.categories.map((c) => `<option value="${c.id}" ${c.id === (state.category && state.category !== "all" ? state.category : "other") ? "selected" : ""}>${escape(c.name)}</option>`).join("")}</select><p class="error" id="form-error" role="alert"></p><button type="submit" class="primary wide auth-submit">Ajouter à mon frigo →</button></form></div>`,
    { view: "custom" },
  );
  $("#custom-name")?.focus();
}

init();
