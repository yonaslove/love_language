/* ============================================================
   💖 Romantic Gift Website — Interactive Logic & Live Customizer
   ============================================================ */

const CUSTOM_CONFIG_KEY = "love_custom_config_v1";
const ADMIN_SESSION_KEY = "love_admin_session_hash";

async function sha256Hex(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  const buf = await window.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function generateShareToken() {
  const bytes = new Uint8Array(14);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function buildShareUrl(token) {
  const base = `${window.location.origin}${window.location.pathname}`.replace(/\/index\.html$/, "/");
  return `${base}?love=${encodeURIComponent(token)}`;
}

function cloneData(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function deepMerge(base, override) {
  if (!override || typeof override !== "object") return base;
  const result = Array.isArray(base) ? [...base] : { ...base };
  Object.keys(override).forEach((key) => {
    const val = override[key];
    if (Array.isArray(val)) {
      result[key] = cloneData(val);
    } else if (val && typeof val === "object" && base[key] && typeof base[key] === "object" && !Array.isArray(base[key])) {
      result[key] = deepMerge(base[key], val);
    } else if (val !== undefined) {
      result[key] = val;
    }
  });
  return result;
}

function applyTokens(text, cfg) {
  return String(text ?? "")
    .replaceAll("{herName}", cfg.herName || "የልቤ ንግሥት")
    .replaceAll("{myName}", cfg.myName || "[የአንተ ስም]");
}

function stripOldDefaultTracks(cfg) {
  if (!Array.isArray(cfg?.musicPlaylist)) return;
  const filtered = cfg.musicPlaylist.filter(
    (t) =>
      !(t?.src === "assets/music2.mp3" && t?.title === "የፍቅር እና የምሽት ዜማ #2") &&
      !(t?.src === "assets/music3.mp3" && t?.title === "የወደፊት ሕልማችን ዜማ #3")
  );
  if (filtered.length > 0) {
    cfg.musicPlaylist = filtered;
  }
}

function compressImageFile(file, maxDim = 760, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Read failed"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => resolve(String(reader.result || ""));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  });
}

document.addEventListener("DOMContentLoaded", async () => {
  if (!window.LOVE_CONFIG) return;

  const DEFAULT_CONFIG = cloneData(window.LOVE_CONFIG);
  let activeCfg = cloneData(DEFAULT_CONFIG);

  const urlParams = new URLSearchParams(window.location.search);
  const urlLoveToken = (urlParams.get("love") || "").trim();

  const privateAccessGate = document.getElementById("privateAccessGate");
  const privateAdminForm = document.getElementById("privateAdminForm");
  const privateAdminInput = document.getElementById("privateAdminInput");
  const privateTogglePwBtn = document.getElementById("privateTogglePwBtn");
  const privateAdminError = document.getElementById("privateAdminError");
  const privateLoginSubmitBtn = document.getElementById("privateLoginSubmitBtn");
  const privateTokenLoading = document.getElementById("privateTokenLoading");
  const privateInvalidToken = document.getElementById("privateInvalidToken");
  const floatingTopControls = document.getElementById("floatingTopControls");
  const openCustomizerBtn = document.getElementById("openCustomizerBtn");
  const copyQuickLinkBtn = document.getElementById("copyQuickLinkBtn");
  const musicWidget = document.getElementById("musicWidget");

  function upgradeLegacyConfig(cfg) {
    const oldSub =
      "ይህ ገጽ ዝም ብሎ የተጻፈ ጽሑፍ አይደለም፤ ፍቅርሽን ስጠይቅሽ በልቤ ያለውን እውነተኛ ስሜት እና አብረን ስለምንኖረው ውብ ወደፊት የማቀርብልሽ ንጹህ ቃሌ ነው።";
    if (cfg.hero?.subtitle === oldSub) {
      cfg.hero.subtitle = DEFAULT_CONFIG.hero.subtitle;
    }
    if (cfg.hero?.ctaText === "የፍቅር ጉዟችንን ጀምሪ ✨") {
      cfg.hero.ctaText = DEFAULT_CONFIG.hero.ctaText;
    }
    if (cfg.hero?.title === "እንኳን ወደ እኛ ዓለም በደህና መጣሽ፣ {herName}! ❤️") {
      cfg.hero.title = DEFAULT_CONFIG.hero.title;
    }
    if (
      cfg.suspenseSubtitle ===
      "ይህ ለአንቺ ብቻ የተዘጋጀ ልዩ የፍቅር መልዕክት ነው። ጊዜው እስኪደርስ ድረስ ተወዳጅ ሙዚቃ እየሰማሽ በትዕግስት ጠብቂ... ❤️"
    ) {
      cfg.suspenseSubtitle = DEFAULT_CONFIG.suspenseSubtitle;
    }
    if (Array.isArray(cfg.suspenseTeasers) && cfg.suspenseTeasers.length <= 4) {
      cfg.suspenseTeasers = cloneData(DEFAULT_CONFIG.suspenseTeasers);
    }
    stripOldDefaultTracks(cfg);
  }

  function loadLocalCachedConfig() {
    try {
      const savedRaw = localStorage.getItem(CUSTOM_CONFIG_KEY);
      if (!savedRaw) return null;
      const parsed = JSON.parse(savedRaw);
      const merged = deepMerge(DEFAULT_CONFIG, parsed);
      upgradeLegacyConfig(merged);
      return merged;
    } catch {
      return null;
    }
  }

  let appStarted = false;

  function startGiftApp({ isAdminMode = false, initialShareToken = "", loadedCloudCfg = null } = {}) {
    if (appStarted) return;
    appStarted = true;

    if (loadedCloudCfg && typeof loadedCloudCfg === "object") {
      activeCfg = deepMerge(DEFAULT_CONFIG, loadedCloudCfg);
      upgradeLegacyConfig(activeCfg);
    } else if (isAdminMode) {
      activeCfg = loadLocalCachedConfig() || cloneData(DEFAULT_CONFIG);
    } else {
      activeCfg = cloneData(DEFAULT_CONFIG);
    }

    if (initialShareToken) {
      activeCfg.shareToken = initialShareToken;
    } else if (!activeCfg.shareToken) {
      activeCfg.shareToken = generateShareToken();
    }

    if (isAdminMode) {
      try {
        localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(activeCfg));
      } catch {
        // Ignore quota
      }
    }

    window.LOVE_CONFIG = activeCfg;
    const getCfg = () => activeCfg;

    if (privateAccessGate) privateAccessGate.classList.add("hidden");
    if (privateTokenLoading) privateTokenLoading.classList.add("hidden");
    if (privateInvalidToken) privateInvalidToken.classList.add("hidden");
    if (floatingTopControls) floatingTopControls.classList.remove("hidden");
    if (musicWidget) musicWidget.classList.remove("hidden");

    const hasAdmin = isAdminMode || Boolean(sessionStorage.getItem(ADMIN_SESSION_KEY));
    if (openCustomizerBtn) openCustomizerBtn.classList.toggle("hidden", !hasAdmin);
    if (copyQuickLinkBtn) copyQuickLinkBtn.classList.toggle("hidden", !hasAdmin);

    document.title = `💖 ${applyTokens(activeCfg.herName, activeCfg)} • ልዩ ስጦታ ✨`;

    initTheme();
    initFloatingHearts();
    populateStaticContent(activeCfg);
    const musicApi = initMusicSystem(activeCfg);
    const suspenseCtrl = initSuspenseGate(activeCfg, musicApi);
    const stepsCtrl = initSequentialSteps(activeCfg, musicApi);
    const proposalCtrl = initProposal(activeCfg);
    initFutureWishes(activeCfg);

    async function saveAndRenderPhoto(idx, dataUrl) {
      if (!activeCfg.memories[idx]) return;
      let finalUrl = dataUrl;

      if (getSbSettings(activeCfg) && dataUrl.startsWith("data:image")) {
        try {
          const res = await fetch(dataUrl);
          const blob = await res.blob();
          const uploadedUrl = await cloudUploadFile(activeCfg, blob, `photos/memory_${idx + 1}.jpg`);
          if (uploadedUrl) finalUrl = uploadedUrl;
        } catch {
          // Fallback to compressed DataURL
        }
      }

      activeCfg.memories[idx].image = finalUrl;
      window.LOVE_CONFIG = activeCfg;
      try {
        localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(activeCfg));
      } catch {
        // Ignore storage quota errors
      }
      const sessHash = sessionStorage.getItem(ADMIN_SESSION_KEY) || "";
      if (sessHash) {
        cloudSaveConfig(activeCfg, sessHash).catch(() => {});
      }
      initTimeline(activeCfg.memories, saveAndRenderPhoto);
      launchConfetti(1);
    }

    const counterCtrl = initLoveCounter(activeCfg.relationshipStartDate);
    initTimeline(activeCfg.memories, saveAndRenderPhoto);
    const letterCtrl = initLoveLetter(getCfg);
    const quotesCtrl = initQuotes(activeCfg.quotes);
    const vibesCtrl = initVibes(activeCfg.vibeMoments);
    const reasonsCtrl = initReasons(activeCfg.reasons);
    initHeartTapper(activeCfg);
    initCoupons(activeCfg.coupons);
    initGameTabs();
    initSpinWheel(activeCfg.wheelPrizes);
    const scratchCtrl = initScratchCards(activeCfg.scratchCards);
    const quizCtrl = initQuiz(activeCfg.quizQuestions);
    initMemoryGame();
    initReplyBox(getCfg);
    initSealedVault(activeCfg);

    function applyLiveConfig(nextCfg) {
      activeCfg = nextCfg;
      window.LOVE_CONFIG = activeCfg;
      document.title = `💖 ${applyTokens(activeCfg.herName, activeCfg)} • ልዩ ስጦታ ✨`;
      populateStaticContent(activeCfg);
      suspenseCtrl.refresh(activeCfg);
      stepsCtrl.refresh(activeCfg);
      musicApi.refresh(activeCfg.musicPlaylist);
      proposalCtrl.refresh(activeCfg);
      counterCtrl.refresh(activeCfg.relationshipStartDate);
      initTimeline(activeCfg.memories, saveAndRenderPhoto);
      letterCtrl.refresh(activeCfg);
      quotesCtrl.refresh(activeCfg.quotes);
      vibesCtrl.refresh(activeCfg.vibeMoments);
      reasonsCtrl.refresh(activeCfg.reasons);
      scratchCtrl.refresh(activeCfg.scratchCards);
      quizCtrl.refresh(activeCfg.quizQuestions);
      initSealedVault(activeCfg);
    }

    const customizerCtrl = initCustomizer(DEFAULT_CONFIG, getCfg, applyLiveConfig, suspenseCtrl);

    if (copyQuickLinkBtn) {
      copyQuickLinkBtn.addEventListener("click", async () => {
        const url = buildShareUrl(getCfg().shareToken || "");
        try {
          await navigator.clipboard.writeText(url);
          const orig = copyQuickLinkBtn.innerHTML;
          copyQuickLinkBtn.innerHTML = "✅ <span>ተቀድቷል!</span>";
          setTimeout(() => {
            copyQuickLinkBtn.innerHTML = orig;
          }, 2200);
        } catch {
          window.prompt("🔗 ይህን ሊንክ ለሷ ላክላት:", url);
        }
      });
    }

    // In Admin mode at "/", immediately open ⚙️ አስተካክል so the owner can get her link & edit right away
    if (isAdminMode && !urlLoveToken) {
      customizerCtrl.openModalDirect();
    }
  }

  // Always allow theme toggle even on the lock screen
  initTheme();

  if (urlLoveToken) {
    // HER VIEW: Verify unique secret link token
    if (privateAccessGate) privateAccessGate.classList.add("hidden");
    if (privateTokenLoading) privateTokenLoading.classList.remove("hidden");

    const localCached = loadLocalCachedConfig();
    let res = { found: false, config: null };
    try {
      res = await cloudFetchByToken(activeCfg, urlLoveToken);
    } catch {
      res = { found: false, config: null };
    }

    if (res.found) {
      startGiftApp({
        isAdminMode: Boolean(sessionStorage.getItem(ADMIN_SESSION_KEY)),
        initialShareToken: urlLoveToken,
        loadedCloudCfg: res.config,
      });
      return;
    }

    if (localCached && localCached.shareToken === urlLoveToken) {
      startGiftApp({
        isAdminMode: Boolean(sessionStorage.getItem(ADMIN_SESSION_KEY)),
        initialShareToken: urlLoveToken,
        loadedCloudCfg: localCached,
      });
      return;
    }

    if (privateTokenLoading) privateTokenLoading.classList.add("hidden");
    if (privateInvalidToken) privateInvalidToken.classList.remove("hidden");
    return;
  }

  // ADMIN VIEW (root "/"): Require Admin Password before exposing anything
  const cachedSessHash = sessionStorage.getItem(ADMIN_SESSION_KEY);
  if (cachedSessHash) {
    const authRes = await adminCloudLogin(activeCfg, cachedSessHash);
    if (authRes.ok) {
      startGiftApp({
        isAdminMode: true,
        initialShareToken: authRes.shareToken,
        loadedCloudCfg: authRes.config,
      });
      return;
    }
    sessionStorage.removeItem(ADMIN_SESSION_KEY);
  }

  if (privateTogglePwBtn && privateAdminInput) {
    privateTogglePwBtn.addEventListener("click", () => {
      privateAdminInput.type = privateAdminInput.type === "password" ? "text" : "password";
    });
  }

  if (privateAdminForm && privateAdminInput) {
    privateAdminInput.focus();
    privateAdminForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      const entered = privateAdminInput.value;
      if (!entered) return;

      if (privateAdminError) privateAdminError.classList.add("hidden");
      if (privateLoginSubmitBtn) {
        privateLoginSubmitBtn.disabled = true;
        privateLoginSubmitBtn.textContent = "⏳ በመፈተሽ ላይ...";
      }

      try {
        const passHash = await sha256Hex(entered);
        const localCached = loadLocalCachedConfig();
        const cfgForAuth = localCached || activeCfg;
        const authRes = await adminCloudLogin(cfgForAuth, passHash);

        if (!authRes.ok) {
          if (privateAdminError) {
            privateAdminError.textContent = "❌ የገባው Password ልክ አይደለም! እባክዎ እንደገና ይሞክሩ።";
            privateAdminError.classList.remove("hidden");
          }
          return;
        }

        sessionStorage.setItem(ADMIN_SESSION_KEY, passHash);
        startGiftApp({
          isAdminMode: true,
          initialShareToken: authRes.shareToken,
          loadedCloudCfg: authRes.config,
        });
      } finally {
        if (privateLoginSubmitBtn) {
          privateLoginSubmitBtn.disabled = false;
          privateLoginSubmitBtn.textContent = "🔓 ግባ (OK)";
        }
      }
    });
  }
});

/* ---------------- Confetti & Lantern Helpers ---------------- */
function launchConfetti(burst = 1) {
  if (typeof window.confetti === "function") {
    const colors = ["#E11D48", "#FB7185", "#FDA4AF", "#D4AF37", "#FFFFFF"];
    for (let i = 0; i < burst; i++) {
      setTimeout(() => {
        window.confetti({
          particleCount: 55,
          spread: 75,
          origin: { y: 0.65 },
          colors,
        });
      }, i * 220);
    }
    return;
  }

  const layer = document.getElementById("confettiLayer");
  if (!layer) return;
  const icons = ["❤️", "💖", "🌹", "✨", "💕"];
  for (let i = 0; i < 28 * burst; i++) {
    const el = document.createElement("span");
    el.className = "petal-confetti";
    el.textContent = icons[i % icons.length];
    el.style.left = `${Math.random() * 100}%`;
    el.style.setProperty("--drift", `${(Math.random() - 0.5) * 140}px`);
    el.style.animationDuration = `${2.2 + Math.random() * 1.8}s`;
    layer.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }
}

function launchWishLanterns(count = 7) {
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const lantern = document.createElement("span");
      lantern.className = "wish-lantern";
      lantern.textContent = i % 2 === 0 ? "🏮" : "✨";
      lantern.style.left = `${8 + Math.random() * 84}%`;
      lantern.style.setProperty("--drift", `${(Math.random() - 0.5) * 120}px`);
      document.body.appendChild(lantern);
      setTimeout(() => lantern.remove(), 5800);
    }, i * 240);
  }
}

/* ---------------- Theme Toggle ---------------- */
function initTheme() {
  const toggleBtn = document.getElementById("themeToggle");
  if (!toggleBtn || toggleBtn.dataset.bound) return;
  toggleBtn.dataset.bound = "1";
  const saved = localStorage.getItem("love_theme") || "light";
  document.documentElement.setAttribute("data-theme", saved);
  toggleBtn.textContent = saved === "dark" ? "☀️" : "🌙";

  toggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("love_theme", next);
    toggleBtn.textContent = next === "dark" ? "☀️" : "🌙";
  });
}

/* ---------------- Floating Hearts ---------------- */
function initFloatingHearts() {
  const container = document.getElementById("floatingHearts");
  if (!container) return;
  const symbols = ["❤️", "💖", "💕", "🌸", "💗"];
  for (let i = 0; i < 18; i++) {
    const span = document.createElement("span");
    span.className = "floating-heart";
    span.textContent = symbols[i % symbols.length];
    span.style.left = `${Math.random() * 96}%`;
    span.style.fontSize = `${0.95 + Math.random() * 1.35}rem`;
    span.style.setProperty("--drift", `${(Math.random() - 0.5) * 80}px`);
    span.style.animationDuration = `${9 + Math.random() * 11}s`;
    span.style.animationDelay = `${-Math.random() * 14}s`;
    container.appendChild(span);
  }
}

/* ---------------- Static Content ---------------- */
function populateStaticContent(cfg) {
  document.getElementById("heroBadge").textContent = applyTokens(cfg.hero.badge, cfg);
  document.getElementById("heroTitle").textContent = applyTokens(cfg.hero.title, cfg);
  document.getElementById("heroSubtitle").textContent = applyTokens(cfg.hero.subtitle, cfg);
  document.getElementById("heroCtaText").textContent = applyTokens(cfg.hero.ctaText, cfg);
  document.getElementById("footerHerName").textContent = cfg.herName;
  document.getElementById("footerMyName").textContent = cfg.myName;
}

/* ---------------- 5-Minute Suspense Countdown Gate ---------------- */
function initSuspenseGate(cfg, musicApi) {
  const gate = document.getElementById("suspenseGate");
  const mainExp = document.getElementById("mainExperience");
  const titleEl = document.getElementById("suspenseTitle");
  const subEl = document.getElementById("suspenseSubtitle");
  const clockEl = document.getElementById("suspenseClock");
  const barEl = document.getElementById("suspenseProgressBar");
  const teaserEl = document.getElementById("suspenseTeaser");
  const unlockBtn = document.getElementById("suspenseUnlockBtn");

  let activeCfg = cfg;
  const storageKey = "love_suspense_unlock_at";
  const skipKey = "love_suspense_skipped";
  let timerId = null;

  function getTotalMs() {
    return Math.max(0, Number(activeCfg.suspenseMinutes ?? 5)) * 60 * 1000;
  }

  titleEl.textContent = activeCfg.suspenseTitle;
  subEl.textContent = activeCfg.suspenseSubtitle;

  let teaserIdx = 0;
  let gateFinished = false;
  const teasers = activeCfg.suspenseTeasers || [];
  if (teasers.length > 0) {
    teaserEl.textContent = applyTokens(teasers[0], activeCfg);
    setInterval(() => {
      if (gateFinished) return;
      const list = activeCfg.suspenseTeasers || [];
      if (list.length === 0) return;
      teaserIdx = (teaserIdx + 1) % list.length;
      teaserEl.classList.add("fading");
      setTimeout(() => {
        if (gateFinished) return;
        teaserEl.textContent = applyTokens(list[teaserIdx], activeCfg);
        teaserEl.classList.remove("fading");
      }, 600);
    }, 12000);
  }

  function enterExperience() {
    gate.classList.add("hidden");
    mainExp.classList.remove("hidden");
    launchConfetti(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  unlockBtn.addEventListener("click", () => {
    // Clear finished countdown so next visit counts 5 minutes again unless skipped by owner
    localStorage.removeItem(storageKey);
    musicApi.play();
    enterExperience();
  });

  function startTimer(resetDeadline = false) {
    if (timerId) clearInterval(timerId);
    gateFinished = false;
    const totalMs = getTotalMs();

    if (resetDeadline) {
      localStorage.removeItem(skipKey);
      localStorage.removeItem(storageKey);
    }

    const isSkipped = localStorage.getItem(skipKey) === "1";
    if (isSkipped || totalMs <= 0) {
      gateFinished = true;
      enterExperience();
      return;
    }

    gate.classList.remove("hidden");
    mainExp.classList.add("hidden");
    unlockBtn.classList.add("hidden");

    let unlockAt = resetDeadline ? 0 : Number(localStorage.getItem(storageKey));
    // If no active future deadline exists (first visit or previous countdown already expired), start a fresh 5-min count
    if (!unlockAt || Number.isNaN(unlockAt) || unlockAt <= Date.now() || unlockAt - Date.now() > totalMs + 2000) {
      unlockAt = Date.now() + totalMs;
      localStorage.setItem(storageKey, String(unlockAt));
    }

    function tick() {
      const remainingMs = Math.max(0, unlockAt - Date.now());
      const remainingSec = Math.ceil(remainingMs / 1000);
      const mins = Math.floor(remainingSec / 60);
      const secs = remainingSec % 60;

      clockEl.textContent = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
      const pct = totalMs > 0 ? Math.min(100, ((totalMs - remainingMs) / totalMs) * 100) : 100;
      barEl.style.width = `${pct.toFixed(2)}%`;

      if (remainingMs <= 0) {
        clearInterval(timerId);
        timerId = null;
        gateFinished = true;
        clockEl.textContent = "00:00";
        barEl.style.width = "100%";
        teaserEl.classList.remove("fading");
        teaserEl.textContent = "💖 የትዕግስትሽ ሰዓት ደርሷል!";
        unlockBtn.classList.remove("hidden");
        launchConfetti(2);
      }
    }

    tick();
    timerId = setInterval(tick, 500);
  }

  startTimer(false);

  return {
    skipNow() {
      if (timerId) {
        clearInterval(timerId);
        timerId = null;
      }
      gateFinished = true;
      localStorage.setItem(skipKey, "1");
      enterExperience();
    },
    restartGate() {
      startTimer(true);
    },
    refresh(nextCfg) {
      activeCfg = nextCfg;
      titleEl.textContent = activeCfg.suspenseTitle;
      subEl.textContent = activeCfg.suspenseSubtitle;
    },
  };
}

/* ---------------- One-by-One Sequential Steps (5-Second Suspense Hiding) ---------------- */
function initSequentialSteps(cfg, musicApi) {
  const steps = Array.from(document.querySelectorAll(".story-step")).sort(
    (a, b) => Number(a.dataset.step) - Number(b.dataset.step)
  );
  const suspenseBox = document.getElementById("sectionSuspense");
  const nextTitleEl = document.getElementById("nextStepPreviewTitle");
  const secEl = document.getElementById("sectionSuspenseSec");
  const barEl = document.getElementById("sectionSuspenseBar");
  const startBtn = document.getElementById("startJourneyBtn");
  const restartBtn = document.getElementById("restartJourneyBtn");

  if (steps.length === 0) return { refresh() {} };

  let waitSeconds = Math.max(0, Number(cfg.sectionSuspenseSeconds ?? 5));
  let currentStep = 0;
  let activeTimer = null;

  function hideAllSteps() {
    steps.forEach((s) => s.classList.add("hidden"));
  }

  function showOnlyStep(index) {
    hideAllSteps();
    suspenseBox.classList.add("hidden");
    currentStep = index;
    steps[index].classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function transitionToStep(targetIndex) {
    if (targetIndex < 0 || targetIndex >= steps.length) return;
    if (activeTimer) {
      clearInterval(activeTimer);
      activeTimer = null;
    }

    hideAllSteps();

    if (waitSeconds <= 0) {
      showOnlyStep(targetIndex);
      launchConfetti(1);
      return;
    }

    const nextTitle = steps[targetIndex].dataset.stepTitle || "ቀጣዩ ክፍል";
    nextTitleEl.textContent = nextTitle;
    suspenseBox.classList.remove("hidden");
    window.scrollTo({ top: 0, behavior: "smooth" });

    const totalMs = waitSeconds * 1000;
    const endAt = Date.now() + totalMs;

    function updateCountdown() {
      const remMs = Math.max(0, endAt - Date.now());
      const remSec = Math.ceil(remMs / 1000);
      secEl.textContent = String(remSec);
      const pct = Math.min(100, ((totalMs - remMs) / totalMs) * 100);
      barEl.style.width = `${pct.toFixed(1)}%`;

      if (remMs <= 0) {
        clearInterval(activeTimer);
        activeTimer = null;
        barEl.style.width = "100%";
        showOnlyStep(targetIndex);
        launchConfetti(1);
      }
    }

    updateCountdown();
    activeTimer = setInterval(updateCountdown, 120);
  }

  showOnlyStep(0);

  // Add a "⬅️ ተመለሺ" Back button to every step nav bar after Step 0
  steps.forEach((stepEl, idx) => {
    if (idx === 0) return;
    const navBar = stepEl.querySelector(".step-nav-bar");
    const counter = navBar?.querySelector(".step-counter");
    if (!navBar || !counter) return;

    const leftGroup = document.createElement("div");
    leftGroup.className = "step-nav-left";

    const backBtn = document.createElement("button");
    backBtn.className = "btn btn-outline btn-sm step-back-btn";
    backBtn.type = "button";
    backBtn.textContent = "⬅️ ተመለሺ";
    backBtn.addEventListener("click", () => {
      if (activeTimer) {
        clearInterval(activeTimer);
        activeTimer = null;
      }
      if (currentStep > 0) {
        showOnlyStep(currentStep - 1);
      }
    });

    leftGroup.appendChild(backBtn);
    leftGroup.appendChild(counter);
    navBar.prepend(leftGroup);
  });

  if (startBtn) {
    startBtn.addEventListener("click", () => {
      musicApi.play();
      transitionToStep(1);
    });
  }

  document.querySelectorAll(".step-next-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (currentStep + 1 < steps.length) {
        transitionToStep(currentStep + 1);
      }
    });
  });

  if (restartBtn) {
    restartBtn.addEventListener("click", () => {
      transitionToStep(0);
    });
  }

  return {
    refresh(nextCfg) {
      waitSeconds = Math.max(0, Number(nextCfg.sectionSuspenseSeconds ?? 5));
    },
  };
}

/* ---------------- Music Stage + Floating Mini Player + Upload ---------------- */
function initMusicSystem(cfg) {
  const audio = document.getElementById("bgAudio");
  const fileInput = document.getElementById("musicFileInput");

  // Gate controls
  const gatePrevBtn = document.getElementById("gatePrevBtn");
  const gatePlayBtn = document.getElementById("gatePlayBtn");
  const gateNextBtn = document.getElementById("gateNextBtn");
  const gateTrackName = document.getElementById("gateTrackName");

  // Floating widget controls
  const widget = document.getElementById("musicWidget");
  const widgetToggleBtn = document.getElementById("musicToggleBtn");
  const widgetPlayIcon = document.getElementById("musicPlayIcon");
  const widgetTitle = document.getElementById("musicTitleText");

  // Stage controls
  const vinylDisc = document.getElementById("vinylDisc");
  const stageEq = document.getElementById("stageEqualizer");
  const stageTitle = document.getElementById("stageTrackTitle");
  const stageArtist = document.getElementById("stageTrackArtist");
  const stagePlayBtn = document.getElementById("stagePlayBtn");
  const prevBtn = document.getElementById("prevTrackBtn");
  const nextBtn = document.getElementById("nextTrackBtn");
  const seekSlider = document.getElementById("seekSlider");
  const volumeSlider = document.getElementById("volumeSlider");
  const currTimeEl = document.getElementById("currentTimeText");
  const durTimeEl = document.getElementById("durationTimeText");
  const playlistEl = document.getElementById("playlistList");

  const tracks = (cfg.musicPlaylist || []).map((t) => ({ ...t, isUserFile: false }));
  let currentIndex = 0;
  let isPlaying = false;
  let usingSynth = false;
  let synthCtx = null;
  let synthTimer = null;
  let noteStep = 0;

  audio.volume = Number(volumeSlider.value || 0.8);

  const melodyHz = [
    261.63, 329.63, 392.0, 493.88,
    220.0, 261.63, 329.63, 392.0,
    174.61, 220.0, 261.63, 329.63,
    196.0, 246.94, 293.66, 392.0,
  ];

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return "0:00";
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2, "0")}`;
  }

  function playSynthNote() {
    if (!synthCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      synthCtx = new AudioCtx();
    }
    if (synthCtx.state === "suspended") synthCtx.resume();

    const osc = synthCtx.createOscillator();
    const gain = synthCtx.createGain();
    const now = synthCtx.currentTime;
    const freq = melodyHz[noteStep % melodyHz.length];
    noteStep += 1;

    osc.type = "sine";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(0.055 * audio.volume, now + 0.08);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(gain);
    gain.connect(synthCtx.destination);
    osc.start(now);
    osc.stop(now + 1.2);
  }

  function startSynth() {
    stopSynth();
    usingSynth = true;
    playSynthNote();
    synthTimer = setInterval(playSynthNote, 650);
  }

  function stopSynth() {
    if (synthTimer) {
      clearInterval(synthTimer);
      synthTimer = null;
    }
    usingSynth = false;
  }

  function updateUI() {
    const track = tracks[currentIndex] || { title: "የፍቅር ዜማ", artist: "❤️" };
    stageTitle.textContent = track.title;
    stageArtist.textContent = usingSynth ? `${track.artist} (Built-in ዜማ)` : track.artist;
    widgetTitle.textContent = track.title;
    gateTrackName.textContent = `🎶 ${track.title}`;

    widget.classList.toggle("playing", isPlaying);
    vinylDisc.classList.toggle("spinning", isPlaying);
    stageEq.classList.toggle("playing", isPlaying);

    widgetPlayIcon.textContent = isPlaying ? "⏸" : "▶";
    stagePlayBtn.textContent = isPlaying ? "⏸ አቁም" : "▶ አጫውት";
    gatePlayBtn.textContent = isPlaying ? "⏸ ሙዚቃ አቁም" : "▶ ሙዚቃ አጫውት";

    playlistEl.querySelectorAll(".playlist-item").forEach((li, idx) => {
      li.classList.toggle("active", idx === currentIndex);
    });
  }

  function renderPlaylist() {
    playlistEl.innerHTML = "";
    tracks.forEach((t, idx) => {
      const li = document.createElement("li");
      li.className = `playlist-item${idx === currentIndex ? " active" : ""}`;
      li.innerHTML = `<span>🎵 ${t.title}</span><small>${t.isUserFile ? "የተጨመረ" : t.artist}</small>`;
      li.addEventListener("click", () => {
        loadTrack(idx, true);
      });
      playlistEl.appendChild(li);
    });
  }

  async function playCurrent() {
    const track = tracks[currentIndex];
    if (!track) return;

    stopSynth();
    if (track.src) {
      try {
        const targetSrc = track.src.startsWith("blob:")
          ? track.src
          : new URL(track.src, window.location.href).href;
        if (audio.src !== targetSrc) {
          audio.src = track.src;
        }
        await audio.play();
        isPlaying = true;
        updateUI();
        return;
      } catch {
        // Fallback if local sample MP3 doesn't exist yet or URL fails
      }
    }

    startSynth();
    isPlaying = true;
    updateUI();
  }

  function pauseCurrent() {
    audio.pause();
    stopSynth();
    isPlaying = false;
    updateUI();
  }

  function loadTrack(idx, autoPlay = false) {
    if (tracks.length === 0) return;
    currentIndex = (idx + tracks.length) % tracks.length;
    const track = tracks[currentIndex];
    audio.src = track.src || "";
    seekSlider.value = "0";
    currTimeEl.textContent = "0:00";
    durTimeEl.textContent = "0:00";
    updateUI();
    if (autoPlay) {
      playCurrent();
    }
  }

  function togglePlay() {
    if (isPlaying) pauseCurrent();
    else playCurrent();
  }

  gatePlayBtn.addEventListener("click", togglePlay);
  if (gatePrevBtn) gatePrevBtn.addEventListener("click", () => loadTrack(currentIndex - 1, true));
  if (gateNextBtn) gateNextBtn.addEventListener("click", () => loadTrack(currentIndex + 1, true));
  widgetToggleBtn.addEventListener("click", togglePlay);
  stagePlayBtn.addEventListener("click", togglePlay);
  prevBtn.addEventListener("click", () => loadTrack(currentIndex - 1, true));
  nextBtn.addEventListener("click", () => loadTrack(currentIndex + 1, true));

  audio.addEventListener("timeupdate", () => {
    if (!audio.duration) return;
    const pct = (audio.currentTime / audio.duration) * 100;
    seekSlider.value = String(pct);
    currTimeEl.textContent = formatTime(audio.currentTime);
    durTimeEl.textContent = formatTime(audio.duration);
  });

  audio.addEventListener("ended", () => {
    loadTrack(currentIndex + 1, true);
  });

  seekSlider.addEventListener("input", () => {
    if (!audio.duration) return;
    audio.currentTime = (Number(seekSlider.value) / 100) * audio.duration;
  });

  volumeSlider.addEventListener("input", () => {
    audio.volume = Number(volumeSlider.value);
  });

  // Allow adding her favorite audio files directly from phone/computer
  fileInput.addEventListener("change", () => {
    const files = Array.from(fileInput.files || []);
    if (files.length === 0) return;

    const firstNewIndex = tracks.length;
    files.forEach((file) => {
      const cleanName = file.name.replace(/\.[^/.]+$/, "");
      tracks.push({
        title: cleanName,
        artist: "የአንቺ ተወዳጅ ሙዚቃ 💖",
        src: URL.createObjectURL(file),
        isUserFile: true,
      });
    });

    renderPlaylist();
    loadTrack(firstNewIndex, true);
    fileInput.value = "";
  });

  renderPlaylist();
  loadTrack(0, false);

  return {
    play: playCurrent,
    pause: pauseCurrent,
    refresh(nextPlaylist) {
      if (!Array.isArray(nextPlaylist) || nextPlaylist.length === 0) return;
      const userAdded = tracks.filter((t) => t.isUserFile);
      tracks.length = 0;
      nextPlaylist.forEach((t) => tracks.push({ ...t, isUserFile: false }));
      userAdded.forEach((t) => tracks.push(t));
      if (currentIndex >= tracks.length) currentIndex = 0;
      renderPlaylist();
      if (!isPlaying) {
        loadTrack(currentIndex, false);
      } else {
        updateUI();
      }
    },
  };
}

/* ---------------- Asking for Her Love (Finale with Hover-Dodging Button) ---------------- */
function initProposal(cfg) {
  let activeCfg = cfg;
  const tagEl = document.getElementById("proposalTag");
  const titleEl = document.getElementById("proposalTitle");
  const subEl = document.getElementById("proposalSubtitle");
  const playground = document.getElementById("proposalPlayground");
  const yesBtn = document.getElementById("proposalYesBtn");
  const dodgeBtn = document.getElementById("proposalThinkBtn");
  const respEl = document.getElementById("proposalResponse");

  let dodgeCount = 0;
  let accepted = false;

  function render() {
    const q = activeCfg.proposalQuestion;
    tagEl.textContent = applyTokens(q.tag, activeCfg);
    titleEl.textContent = applyTokens(q.title, activeCfg);
    subEl.textContent = applyTokens(q.subtitle, activeCfg);
    yesBtn.textContent = applyTokens(q.yesText, activeCfg);

    const texts = q.dodgeTexts && q.dodgeTexts.length ? q.dodgeTexts : [q.thinkText];
    dodgeBtn.textContent = applyTokens(texts[dodgeCount % texts.length], activeCfg);

    const savedChoice = localStorage.getItem("love_proposal_answer");
    if (savedChoice === "yes") {
      accepted = true;
      respEl.textContent = applyTokens(q.yesResponse, activeCfg);
      respEl.classList.remove("hidden");
    }
  }

  function dodgeMove() {
    if (accepted) return;
    const q = activeCfg.proposalQuestion;
    const texts = q.dodgeTexts && q.dodgeTexts.length ? q.dodgeTexts : [q.thinkText];

    dodgeCount += 1;
    dodgeBtn.textContent = applyTokens(texts[dodgeCount % texts.length], activeCfg);

    // Move smoothly within playground bounds without overflowing
    const areaW = Math.min(220, Math.max(110, (playground?.clientWidth || 420) * 0.28));
    const dx = Math.round((Math.random() - 0.5) * 2 * areaW);
    const dy = Math.round((Math.random() - 0.5) * 90);
    dodgeBtn.style.transform = `translate(${dx}px, ${dy}px)`;
  }

  dodgeBtn.addEventListener("mouseenter", dodgeMove);
  dodgeBtn.addEventListener(
    "touchstart",
    (e) => {
      e.preventDefault();
      dodgeMove();
    },
    { passive: false }
  );
  dodgeBtn.addEventListener("click", (e) => {
    e.preventDefault();
    dodgeMove();
  });

  yesBtn.addEventListener("click", () => {
    accepted = true;
    localStorage.setItem("love_proposal_answer", "yes");
    dodgeBtn.style.transform = "translate(0px, 0px)";
    dodgeBtn.classList.add("hidden");
    respEl.textContent = applyTokens(activeCfg.proposalQuestion.yesResponse, activeCfg);
    respEl.classList.remove("hidden");
    launchConfetti(3);
    launchWishLanterns(8);

    notifyOwner(
      activeCfg,
      `💍 ${activeCfg.herName} "አዎ፣ እስማማለሁ! ❤️" አለች!`,
      `የጥያቄው መልስ: ${activeCfg.proposalQuestion.yesText}\n(ከ ${dodgeCount} ሙከራዎች በኋላ አዎ ብላለች!)`
    );
  });

  render();

  return {
    refresh(nextCfg) {
      activeCfg = nextCfg;
      render();
    },
  };
}

/* ---------------- Future Wishes (Locked Mystery Cards + 5s Countdown Each) ---------------- */
function initFutureWishes(cfg) {
  const grid = document.getElementById("wishesGrid");
  const lanternBtn = document.getElementById("sendLanternBtn");
  const wishes = cfg.futureWishes || [];
  const cardWaitSec = Math.max(0, Number(cfg.cardSuspenseSeconds ?? 5));
  let unlockedCount = 0;

  wishes.forEach((w, idx) => {
    const card = document.createElement("article");
    card.className = "wish-card mystery";
    card.setAttribute("role", "button");
    card.setAttribute("tabindex", "0");
    card.innerHTML = `
      <div class="wish-lock-badge">🔒</div>
      <span class="wish-mystery-label">ሚስጥራዊ ምኞት #${idx + 1}</span>
      <span class="wish-mystery-hint">ለመክፈት ንኪው ✨</span>
    `;

    function revealWish() {
      card.classList.remove("mystery", "counting");
      card.classList.add("unlocked");
      card.removeAttribute("role");
      card.innerHTML = `
        <span class="wish-icon">${w.icon}</span>
        <h3>${w.title}</h3>
        <p>${w.text}</p>
      `;
      unlockedCount += 1;
      if (unlockedCount === wishes.length) {
        launchConfetti(2);
      }
    }

    function startUnlockCountdown() {
      if (card.classList.contains("unlocked") || card.classList.contains("counting")) {
        return;
      }

      if (cardWaitSec <= 0) {
        revealWish();
        return;
      }

      card.classList.add("counting");
      card.innerHTML = `
        <span class="wish-mystery-label">⏳ ሚስጥሩ እየተከፈተ ነው...</span>
        <span class="wish-countdown-num">${cardWaitSec}</span>
        <div class="wish-countdown-track"><div class="wish-countdown-fill"></div></div>
      `;

      const numEl = card.querySelector(".wish-countdown-num");
      const fillEl = card.querySelector(".wish-countdown-fill");
      const totalMs = cardWaitSec * 1000;
      const endAt = Date.now() + totalMs;

      const cardTimer = setInterval(() => {
        const remMs = Math.max(0, endAt - Date.now());
        const remSec = Math.ceil(remMs / 1000);
        numEl.textContent = String(remSec);
        fillEl.style.width = `${Math.min(100, ((totalMs - remMs) / totalMs) * 100).toFixed(1)}%`;

        if (remMs <= 0) {
          clearInterval(cardTimer);
          revealWish();
        }
      }, 100);
    }

    card.addEventListener("click", startUnlockCountdown);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        startUnlockCountdown();
      }
    });

    grid.appendChild(card);
  });

  lanternBtn.addEventListener("click", () => {
    launchWishLanterns(9);
    launchConfetti(1);
  });
}

/* ---------------- Relationship Live Counter ---------------- */
function initLoveCounter(startDateStr) {
  let start = new Date(startDateStr);
  const elYears = document.getElementById("cntYears");
  const elMonths = document.getElementById("cntMonths");
  const elDays = document.getElementById("cntDays");
  const elHours = document.getElementById("cntHours");
  const elMinutes = document.getElementById("cntMinutes");
  const elSeconds = document.getElementById("cntSeconds");

  function update() {
    const now = new Date();
    if (Number.isNaN(start.getTime()) || now < start) return;

    let years = now.getFullYear() - start.getFullYear();
    let months = now.getMonth() - start.getMonth();
    let days = now.getDate() - start.getDate();
    let hours = now.getHours() - start.getHours();
    let minutes = now.getMinutes() - start.getMinutes();
    let seconds = now.getSeconds() - start.getSeconds();

    if (seconds < 0) { seconds += 60; minutes -= 1; }
    if (minutes < 0) { minutes += 60; hours -= 1; }
    if (hours < 0) { hours += 24; days -= 1; }
    if (days < 0) {
      const prevMonthDays = new Date(now.getFullYear(), now.getMonth(), 0).getDate();
      days += prevMonthDays;
      months -= 1;
    }
    if (months < 0) { months += 12; years -= 1; }

    elYears.textContent = years;
    elMonths.textContent = months;
    elDays.textContent = days;
    elHours.textContent = String(hours).padStart(2, "0");
    elMinutes.textContent = String(minutes).padStart(2, "0");
    elSeconds.textContent = String(seconds).padStart(2, "0");
  }

  update();
  setInterval(update, 1000);

  return {
    refresh(nextStartDateStr) {
      start = new Date(nextStartDateStr);
      update();
    },
  };
}

/* ---------------- Memory Timeline (Clickable Photo Upload + Display) ---------------- */
function initTimeline(memories, onPhotoSelected) {
  const grid = document.getElementById("timelineGrid");
  if (!grid) return;
  grid.innerHTML = "";

  memories.forEach((item, idx) => {
    const card = document.createElement("article");
    card.className = "polaroid-card";

    const photoWrap = document.createElement("div");
    photoWrap.className = "polaroid-photo clickable";
    photoWrap.title = "ፎቶ ለማስገባት ወይም ለመቀየር እዚህ ይጫኑ";

    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = "image/*";
    fileInput.className = "hidden";

    const actionBadge = document.createElement("span");
    actionBadge.className = "polaroid-upload-badge";
    actionBadge.textContent = "📷 ፎቶ አስገባ";

    const placeholder = document.createElement("div");
    placeholder.className = "polaroid-placeholder";
    placeholder.innerHTML = `<span>${item.emoji || "📸"}</span><small>ፎቶ ለማስገባት ይጫኑ</small>`;

    if (item.image) {
      const img = document.createElement("img");
      img.src = item.image;
      img.alt = item.title;
      img.loading = "lazy";
      actionBadge.textContent = "📷 ቀይር";
      photoWrap.classList.add("has-photo");
      img.addEventListener("error", () => {
        img.remove();
        photoWrap.classList.remove("has-photo");
        actionBadge.textContent = "📷 ፎቶ አስገባ";
        if (!photoWrap.contains(placeholder)) {
          photoWrap.appendChild(placeholder);
        }
      });
      photoWrap.appendChild(img);
    } else {
      photoWrap.appendChild(placeholder);
    }

    photoWrap.appendChild(actionBadge);
    photoWrap.appendChild(fileInput);

    photoWrap.addEventListener("click", () => {
      fileInput.click();
    });

    fileInput.addEventListener("change", async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const dataUrl = await compressImageFile(file);
        if (typeof onPhotoSelected === "function") {
          onPhotoSelected(idx, dataUrl);
        }
      } catch {
        // Ignore invalid image files
      }
      fileInput.value = "";
    });

    const dateEl = document.createElement("span");
    dateEl.className = "polaroid-date";
    dateEl.textContent = item.date;

    const titleEl = document.createElement("h4");
    titleEl.textContent = item.title;

    const capEl = document.createElement("p");
    capEl.textContent = item.caption;

    card.append(photoWrap, dateEl, titleEl, capEl);
    grid.appendChild(card);
  });
}

/* ---------------- Interactive Love Letter (Envelope + Typewriter) ---------------- */
function initLoveLetter(getCfg) {
  const wrapper = document.getElementById("envelopeWrapper");
  const paper = document.getElementById("letterPaper");
  const greetingEl = document.getElementById("letterGreeting");
  const bodyEl = document.getElementById("letterBody");
  const closingEl = document.getElementById("letterClosing");
  const sigEl = document.getElementById("letterSignature");
  const skipBtn = document.getElementById("skipTypewriterBtn");
  const replayBtn = document.getElementById("replayLetterBtn");
  const closeBtn = document.getElementById("closeEnvelopeBtn");

  let runId = 0;

  function renderHeaders(cfg) {
    greetingEl.textContent = applyTokens(cfg.letter.greeting, cfg);
    closingEl.textContent = applyTokens(cfg.letter.closing, cfg);
    sigEl.textContent = cfg.myName;
  }

  function renderFullInstant() {
    const cfg = getCfg();
    runId += 1;
    renderHeaders(cfg);
    bodyEl.innerHTML = "";
    cfg.letter.paragraphs.forEach((text) => {
      const p = document.createElement("p");
      p.textContent = applyTokens(text, cfg);
      bodyEl.appendChild(p);
    });
  }

  async function playTypewriter() {
    const cfg = getCfg();
    runId += 1;
    const myRun = runId;
    renderHeaders(cfg);
    bodyEl.innerHTML = "";

    for (const para of cfg.letter.paragraphs) {
      const p = document.createElement("p");
      bodyEl.appendChild(p);
      for (const ch of Array.from(applyTokens(para, cfg))) {
        if (myRun !== runId) return;
        p.textContent += ch;
        await new Promise((r) => setTimeout(r, 20));
      }
    }
  }

  function openEnvelope() {
    if (!wrapper.classList.contains("opened")) {
      wrapper.classList.add("opened");
      setTimeout(() => {
        wrapper.classList.add("hidden");
        paper.classList.remove("hidden");
        playTypewriter();
      }, 420);
    }
  }

  wrapper.addEventListener("click", openEnvelope);
  wrapper.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      openEnvelope();
    }
  });

  skipBtn.addEventListener("click", renderFullInstant);
  replayBtn.addEventListener("click", playTypewriter);
  closeBtn.addEventListener("click", () => {
    runId += 1;
    paper.classList.add("hidden");
    wrapper.classList.remove("hidden", "opened");
  });

  renderHeaders(getCfg());

  return {
    refresh(nextCfg) {
      renderHeaders(nextCfg);
      if (!paper.classList.contains("hidden")) {
        renderFullInstant();
      }
    },
  };
}

/* ---------------- Love Quotes ---------------- */
function initQuotes(initialQuotes) {
  const textEl = document.getElementById("activeQuoteText");
  const dotsEl = document.getElementById("quoteDots");
  const prevBtn = document.getElementById("prevQuoteBtn");
  const nextBtn = document.getElementById("nextQuoteBtn");

  let quotes = initialQuotes || [];
  let index = 0;

  function renderQuote(i) {
    if (quotes.length === 0) return;
    index = (i + quotes.length) % quotes.length;
    textEl.textContent = quotes[index];

    dotsEl.querySelectorAll(".quote-dot").forEach((dot, dIdx) => {
      dot.classList.toggle("active", dIdx === index);
    });
  }

  function buildList(list) {
    quotes = list && list.length ? list : [""];
    dotsEl.innerHTML = "";
    quotes.forEach((q, i) => {
      const dot = document.createElement("button");
      dot.className = "quote-dot";
      dot.type = "button";
      dot.setAttribute("aria-label", `ጥቅስ ${i + 1}`);
      dot.addEventListener("click", () => renderQuote(i));
      dotsEl.appendChild(dot);
    });
    renderQuote(0);
  }

  prevBtn.addEventListener("click", () => renderQuote(index - 1));
  nextBtn.addEventListener("click", () => renderQuote(index + 1));

  buildList(quotes);

  return {
    refresh(nextQuotes) {
      buildList(nextQuotes);
    },
  };
}

/* ---------------- Poems & Multi-Format Vibe Board (Text / Photo / Voice / Video) ---------------- */
function initVibes(initialVibes) {
  const grid = document.getElementById("vibesGrid");
  const modal = document.getElementById("vibeModal");
  const closeBtn = document.getElementById("closeVibeModalBtn");
  const mTag = document.getElementById("vibeModalTag");
  const mTitle = document.getElementById("vibeModalTitle");
  const mMedia = document.getElementById("vibeModalMedia");
  const mText = document.getElementById("vibeModalText");

  const typeMeta = {
    text: { icon: "✍️", action: "ሙሉ ግጥሙን አንብቢ ✨" },
    photo: { icon: "📸", action: "ፎቶውን በትልቁ እዪ ✨" },
    voice: { icon: "🎙️", action: "ድምፁን ክፈቺ ✨" },
    video: { icon: "🎬", action: "ቪዲዮውን ተመልከቺ ✨" },
  };

  function closeModal() {
    modal.classList.add("hidden");
    mMedia.innerHTML = "";
  }

  if (closeBtn && !closeBtn.dataset.bound) {
    closeBtn.dataset.bound = "1";
    closeBtn.addEventListener("click", closeModal);
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closeModal();
    });
  }

  function toEmbedUrl(url) {
    const ytMatch = String(url || "").match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([a-zA-Z0-9_-]{6,})/);
    if (ytMatch) {
      return `https://www.youtube.com/embed/${ytMatch[1]}`;
    }
    return null;
  }

  function openVibe(item) {
    mTag.textContent = item.tag || typeMeta[item.type]?.icon || "✨";
    mTitle.textContent = item.title || "";
    mText.textContent = item.text || "";
    mMedia.innerHTML = "";

    const url = String(item.mediaUrl || "").trim();
    if (item.type === "photo" && url) {
      const img = document.createElement("img");
      img.src = url;
      img.alt = item.title || "Vibe photo";
      mMedia.appendChild(img);
    } else if (item.type === "voice" && url) {
      const aud = document.createElement("audio");
      aud.controls = true;
      aud.src = url;
      mMedia.appendChild(aud);
    } else if (item.type === "video" && url) {
      const embed = toEmbedUrl(url);
      if (embed) {
        const ifr = document.createElement("iframe");
        ifr.src = embed;
        ifr.width = "100%";
        ifr.height = "300";
        ifr.style.border = "0";
        ifr.style.borderRadius = "14px";
        ifr.allowFullscreen = true;
        mMedia.appendChild(ifr);
      } else {
        const vid = document.createElement("video");
        vid.controls = true;
        vid.playsInline = true;
        vid.src = url;
        mMedia.appendChild(vid);
      }
    }

    modal.classList.remove("hidden");
  }

  function render(list) {
    if (!grid) return;
    grid.innerHTML = "";
    (list || []).forEach((item) => {
      const meta = typeMeta[item.type] || typeMeta.text;
      const card = document.createElement("article");
      card.className = "vibe-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");

      const top = document.createElement("div");
      top.className = "vibe-card-top";
      top.innerHTML = `<span class="vibe-type-tag"></span><span class="vibe-open-pill">${meta.action}</span>`;
      top.querySelector(".vibe-type-tag").textContent = item.tag || `${meta.icon} ${item.type}`;

      const h3 = document.createElement("h3");
      h3.textContent = item.title || "";

      card.append(top, h3);

      if (item.type === "photo" && item.mediaUrl) {
        const img = document.createElement("img");
        img.className = "vibe-thumb";
        img.src = item.mediaUrl;
        img.alt = item.title || "";
        img.addEventListener("error", () => img.remove());
        card.appendChild(img);
      } else if (item.type === "voice" && item.mediaUrl) {
        const aud = document.createElement("audio");
        aud.className = "vibe-inline-audio";
        aud.controls = true;
        aud.src = item.mediaUrl;
        aud.addEventListener("click", (e) => e.stopPropagation());
        card.appendChild(aud);
      }

      if (item.text) {
        const p = document.createElement("p");
        p.className = "vibe-preview-text";
        p.textContent = item.text;
        card.appendChild(p);
      }

      card.addEventListener("click", () => openVibe(item));
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openVibe(item);
        }
      });

      grid.appendChild(card);
    });
  }

  render(initialVibes || []);

  return {
    refresh(nextVibes) {
      render(nextVibes || []);
    },
  };
}

/* ---------------- 10 Reasons Flip Cards ---------------- */
function initReasons(initialReasons) {
  const grid = document.getElementById("reasonsGrid");
  const flipAllBtn = document.getElementById("flipAllReasonsBtn");
  let allFlipped = false;

  function buildCards(reasons) {
    grid.innerHTML = "";
    allFlipped = false;
    flipAllBtn.textContent = "✨ ሁሉንም ካርዶች ግለጪ";

    reasons.forEach((reason, idx) => {
      const card = document.createElement("div");
      card.className = "flip-card";
      card.setAttribute("role", "button");
      card.setAttribute("tabindex", "0");
      card.innerHTML = `
        <div class="flip-card-inner">
          <div class="flip-front">
            <span class="flip-num">#${idx + 1}</span>
            <span class="flip-hint">ለማየት ንኪ ❤️</span>
          </div>
          <div class="flip-back">
            <p></p>
          </div>
        </div>
      `;
      card.querySelector(".flip-back p").textContent = reason;

      const toggle = () => card.classList.toggle("flipped");
      card.addEventListener("click", toggle);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          toggle();
        }
      });

      grid.appendChild(card);
    });
  }

  flipAllBtn.addEventListener("click", () => {
    allFlipped = !allFlipped;
    grid.querySelectorAll(".flip-card").forEach((c) => {
      c.classList.toggle("flipped", allFlipped);
    });
    flipAllBtn.textContent = allFlipped ? "🙈 ሁሉንም መልሺ" : "✨ ሁሉንም ካርዶች ግለጪ";
  });

  buildCards(initialReasons || []);

  return {
    refresh(nextReasons) {
      buildCards(nextReasons || []);
    },
  };
}

/* ---------------- Interactive Heart Tapper ---------------- */
function initHeartTapper(cfg) {
  const btn = document.getElementById("heartTapBtn");
  const textEl = document.getElementById("heartComplimentText");
  const countEl = document.getElementById("heartTapCount");
  const compliments = cfg.heartCompliments || ["❤️"];

  let count = Number(localStorage.getItem("love_heart_taps") || 0);
  countEl.textContent = String(count);

  btn.addEventListener("click", () => {
    count += 1;
    localStorage.setItem("love_heart_taps", String(count));
    countEl.textContent = String(count);
    textEl.textContent = compliments[(count - 1) % compliments.length];
    if (count % 5 === 0) launchConfetti(1);
  });
}

/* ---------------- Love Coupons ---------------- */
function initCoupons(coupons) {
  const grid = document.getElementById("couponsGrid");
  const saved = JSON.parse(localStorage.getItem("love_redeemed_coupons") || "{}");

  coupons.forEach((c) => {
    const isRedeemed = Boolean(saved[c.id]);
    const card = document.createElement("article");
    card.className = `coupon-card${isRedeemed ? " redeemed" : ""}`;
    card.innerHTML = `
      <div>
        <div class="coupon-top">
          <span class="coupon-badge">${c.badge}</span>
          <span class="coupon-emoji">${c.emoji}</span>
        </div>
        <h3>${c.title}</h3>
        <p>${c.description}</p>
      </div>
      <button class="btn btn-sm ${isRedeemed ? "btn-outline" : "btn-primary"}" type="button">
        ${isRedeemed ? "✅ ተጠቅመሽዋል (እንደገና አንሺ)" : "🎟️ ኩፖኑን ተጠቀሚ"}
      </button>
    `;

    const btn = card.querySelector("button");
    btn.addEventListener("click", () => {
      const nextState = !card.classList.contains("redeemed");
      card.classList.toggle("redeemed", nextState);
      saved[c.id] = nextState;
      localStorage.setItem("love_redeemed_coupons", JSON.stringify(saved));

      if (nextState) {
        btn.className = "btn btn-sm btn-outline";
        btn.textContent = "✅ ተጠቅመሽዋል (እንደገና አንሺ)";
        launchConfetti(1);
      } else {
        btn.className = "btn btn-sm btn-primary";
        btn.textContent = "🎟️ ኩፖኑን ተጠቀሚ";
      }
    });

    grid.appendChild(card);
  });
}

/* ---------------- Game Tabs ---------------- */
function initGameTabs() {
  const tabs = document.querySelectorAll(".game-tab");
  const panels = document.querySelectorAll(".game-panel");

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.game;
      tabs.forEach((t) => {
        t.classList.toggle("active", t === tab);
        t.setAttribute("aria-selected", String(t === tab));
      });
      panels.forEach((p) => {
        p.classList.toggle("active", p.id === `game-${target}`);
      });
    });
  });
}

/* ---------------- Game 1: Spin the Wheel ---------------- */
function initSpinWheel(prizes) {
  const canvas = document.getElementById("wheelCanvas");
  const ctx = canvas.getContext("2d");
  const spinBtn1 = document.getElementById("spinWheelBtn");
  const spinBtn2 = document.getElementById("spinWheelBtn2");
  const legend = document.getElementById("wheelLegend");

  const modal = document.getElementById("prizeModal");
  const modalEmoji = document.getElementById("modalPrizeEmoji");
  const modalTitle = document.getElementById("modalPrizeTitle");
  const modalDesc = document.getElementById("modalPrizeDesc");
  const closeModalBtn = document.getElementById("closeModalBtn");
  const claimBtn = document.getElementById("modalClaimBtn");

  prizes.forEach((p) => {
    const li = document.createElement("li");
    li.textContent = `${p.emoji} ${p.label}`;
    legend.appendChild(li);
  });

  const count = prizes.length;
  const arc = (Math.PI * 2) / count;
  let currentAngle = -Math.PI / 2;
  let spinning = false;

  function drawWheel(rotation) {
    const cx = canvas.width / 2;
    const cy = canvas.height / 2;
    const radius = cx - 8;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    prizes.forEach((slice, i) => {
      const startAngle = rotation + i * arc;
      const endAngle = startAngle + arc;

      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, radius, startAngle, endAngle);
      ctx.closePath();
      ctx.fillStyle = slice.color;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#FFFFFF";
      ctx.stroke();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(startAngle + arc / 2);
      ctx.textAlign = "right";
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "600 13px 'Noto Sans Ethiopic', sans-serif";
      ctx.fillText(`${slice.emoji} ${slice.label}`, radius - 18, 5);
      ctx.restore();
    });
  }

  function showPrize(prize) {
    modalEmoji.textContent = prize.emoji;
    modalTitle.textContent = prize.title;
    modalDesc.textContent = prize.description;
    modal.classList.remove("hidden");
    launchConfetti(2);
  }

  function spin() {
    if (spinning) return;
    spinning = true;
    spinBtn1.disabled = true;
    spinBtn2.disabled = true;

    const extraTurns = (5 + Math.random() * 3) * Math.PI * 2;
    const startRot = currentAngle;
    const targetRot = startRot + extraTurns + Math.random() * Math.PI * 2;
    const duration = 4200;
    const startTime = performance.now();

    function frame(now) {
      const t = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      currentAngle = startRot + (targetRot - startRot) * eased;
      drawWheel(currentAngle);

      if (t < 1) {
        requestAnimationFrame(frame);
      } else {
        spinning = false;
        spinBtn1.disabled = false;
        spinBtn2.disabled = false;

        const pointerAngle = -Math.PI / 2;
        const normalized =
          (((pointerAngle - currentAngle) % (Math.PI * 2)) + Math.PI * 2) %
          (Math.PI * 2);
        const winningIndex = Math.floor(normalized / arc) % count;
        showPrize(prizes[winningIndex]);
      }
    }

    requestAnimationFrame(frame);
  }

  drawWheel(currentAngle);
  spinBtn1.addEventListener("click", spin);
  spinBtn2.addEventListener("click", spin);

  const closeModal = () => modal.classList.add("hidden");
  closeModalBtn.addEventListener("click", closeModal);
  claimBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });
}

/* ---------------- Game 2: Gold Scratch Cards (Image 3 Style) ---------------- */
function initScratchCards(initialCards) {
  const grid = document.getElementById("scratchGrid");
  const resetBtn = document.getElementById("resetScratchBtn");
  let cardsData = initialCards || [];

  function buildCards() {
    grid.innerHTML = "";
    cardsData.forEach((item) => {
      const card = document.createElement("div");
      card.className = "scratch-card";

      const reveal = document.createElement("div");
      reveal.className = "scratch-reveal";
      reveal.innerHTML = `<span>${item.emoji || "🎁"}</span><strong></strong><small></small>`;
      reveal.querySelector("strong").textContent = item.title;
      reveal.querySelector("small").textContent = item.text;

      const canvas = document.createElement("canvas");
      canvas.className = "scratch-foil";
      canvas.width = 280;
      canvas.height = 160;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });

      function paintFoil() {
        card.classList.remove("done");
        ctx.globalCompositeOperation = "source-over";
        const grad = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
        grad.addColorStop(0, "#FDE68A");
        grad.addColorStop(0.5, "#D4AF37");
        grad.addColorStop(1, "#B45309");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, canvas.width, canvas.height);

        ctx.fillStyle = "#1F1306";
        ctx.font = "700 15px 'Noto Sans Ethiopic', sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("✨ እዚህ ጋር ፍቀጪው ✨", canvas.width / 2, canvas.height / 2);
      }

      paintFoil();

      let drawing = false;
      let strokes = 0;

      function scratchAt(clientX, clientY) {
        const rect = canvas.getBoundingClientRect();
        const x = ((clientX - rect.left) / rect.width) * canvas.width;
        const y = ((clientY - rect.top) / rect.height) * canvas.height;
        ctx.globalCompositeOperation = "destination-out";
        ctx.beginPath();
        ctx.arc(x, y, 22, 0, Math.PI * 2);
        ctx.fill();

        strokes += 1;
        if (strokes % 10 === 0 && !card.classList.contains("done")) {
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let cleared = 0;
          for (let i = 3; i < pixels.length; i += 16) {
            if (pixels[i] === 0) cleared += 1;
          }
          if (cleared / (pixels.length / 16) >= 0.42) {
            card.classList.add("done");
            launchConfetti(1);
          }
        }
      }

      canvas.addEventListener("pointerdown", (e) => {
        drawing = true;
        canvas.setPointerCapture(e.pointerId);
        scratchAt(e.clientX, e.clientY);
      });
      canvas.addEventListener("pointermove", (e) => {
        if (drawing) scratchAt(e.clientX, e.clientY);
      });
      canvas.addEventListener("pointerup", () => {
        drawing = false;
      });
      canvas.addEventListener("pointercancel", () => {
        drawing = false;
      });

      card.append(reveal, canvas);
      grid.appendChild(card);
    });
  }

  resetBtn.addEventListener("click", buildCards);
  buildCards();

  return {
    refresh(nextCards) {
      cardsData = nextCards || [];
      buildCards();
    },
  };
}

/* ---------------- Game 3: Romantic Quiz ---------------- */
function initQuiz(initialQuestions) {
  const progressLabel = document.getElementById("quizProgressLabel");
  const progressFill = document.getElementById("quizProgressFill");
  const qArea = document.getElementById("quizQuestionArea");
  const qText = document.getElementById("quizQuestionText");
  const optionsEl = document.getElementById("quizOptions");
  const feedbackEl = document.getElementById("quizFeedback");
  const nextBtn = document.getElementById("quizNextBtn");
  const resultArea = document.getElementById("quizResultArea");
  const scoreTitle = document.getElementById("quizScoreTitle");
  const scoreDesc = document.getElementById("quizScoreDesc");
  const restartBtn = document.getElementById("quizRestartBtn");

  let questions = initialQuestions || [];
  let qIndex = 0;
  let score = 0;

  function renderQuestion() {
    if (questions.length === 0) return;
    const q = questions[qIndex];
    progressLabel.textContent = `ጥያቄ ${qIndex + 1} ከ ${questions.length}`;
    progressFill.style.width = `${((qIndex + 1) / questions.length) * 100}%`;

    qText.textContent = q.question;
    optionsEl.innerHTML = "";
    feedbackEl.classList.add("hidden");
    nextBtn.classList.add("hidden");

    q.options.forEach((opt, idx) => {
      const btn = document.createElement("button");
      btn.className = "quiz-option";
      btn.type = "button";
      btn.textContent = opt;
      btn.addEventListener("click", () => handleAnswer(idx, btn));
      optionsEl.appendChild(btn);
    });
  }

  function handleAnswer(chosenIdx, chosenBtn) {
    const q = questions[qIndex];
    const buttons = optionsEl.querySelectorAll(".quiz-option");
    buttons.forEach((b) => (b.disabled = true));

    if (chosenIdx === q.correctIndex) {
      score += 1;
      chosenBtn.classList.add("correct");
      feedbackEl.textContent = `💖 ትክክል ነሽ! ${q.sweetNote}`;
      launchConfetti(1);
    } else {
      chosenBtn.classList.add("wrong");
      if (buttons[q.correctIndex]) buttons[q.correctIndex].classList.add("correct");
      feedbackEl.textContent = `😊 ትንሽ ተሳስተሻል፣ ግን ${q.sweetNote}`;
    }

    feedbackEl.classList.remove("hidden");
    nextBtn.textContent =
      qIndex === questions.length - 1 ? "ውጤትሽን እዪ 🏆" : "ቀጣይ ጥያቄ ➜";
    nextBtn.classList.remove("hidden");
  }

  function showResults() {
    qArea.classList.add("hidden");
    resultArea.classList.remove("hidden");
    scoreTitle.textContent = `ውጤትሽ: ${score} / ${questions.length} ❤️`;
    scoreDesc.textContent =
      score === questions.length
        ? "ዋው! 100% አግኝተሻል — ከማንም በላይ ታውቂኛለሽ የኔ ንግሥት!"
        : "ምንም አይደል የኔ ፍቅር፣ አብረን ስንኖር ከዚህ በላይ በደንብ እንተዋወቃለን!";
    launchConfetti(2);
  }

  nextBtn.addEventListener("click", () => {
    qIndex += 1;
    if (qIndex < questions.length) renderQuestion();
    else showResults();
  });

  restartBtn.addEventListener("click", () => {
    qIndex = 0;
    score = 0;
    resultArea.classList.add("hidden");
    qArea.classList.remove("hidden");
    renderQuestion();
  });

  renderQuestion();

  return {
    refresh(nextQuestions) {
      questions = nextQuestions || [];
      qIndex = 0;
      score = 0;
      resultArea.classList.add("hidden");
      qArea.classList.remove("hidden");
      renderQuestion();
    },
  };
}

/* ---------------- Game 3: Memory Match ---------------- */
function initMemoryGame() {
  const grid = document.getElementById("memoryGrid");
  const movesEl = document.getElementById("memoryMoves");
  const matchesEl = document.getElementById("memoryMatches");
  const winMsg = document.getElementById("memoryWinMsg");
  const restartBtn = document.getElementById("memoryRestartBtn");

  const icons = ["❤️", "💍", "🌹", "💌", "🍫", "✨"];
  let deck = [];
  let flipped = [];
  let matchedCount = 0;
  let moves = 0;
  let locked = false;

  function setup() {
    deck = [...icons, ...icons].sort(() => Math.random() - 0.5);
    flipped = [];
    matchedCount = 0;
    moves = 0;
    locked = false;
    movesEl.textContent = "0";
    matchesEl.textContent = `0 / ${icons.length}`;
    winMsg.classList.add("hidden");
    grid.innerHTML = "";

    deck.forEach((symbol, idx) => {
      const btn = document.createElement("button");
      btn.className = "memory-card";
      btn.type = "button";
      btn.dataset.symbol = symbol;
      btn.dataset.index = String(idx);
      btn.textContent = "❓";
      btn.addEventListener("click", () => flipCard(btn));
      grid.appendChild(btn);
    });
  }

  function flipCard(card) {
    if (locked || card.classList.contains("revealed") || card.classList.contains("matched")) {
      return;
    }

    card.classList.add("revealed");
    card.textContent = card.dataset.symbol;
    flipped.push(card);

    if (flipped.length === 2) {
      moves += 1;
      movesEl.textContent = String(moves);
      const [a, b] = flipped;

      if (a.dataset.symbol === b.dataset.symbol) {
        a.classList.add("matched");
        b.classList.add("matched");
        matchedCount += 1;
        matchesEl.textContent = `${matchedCount} / ${icons.length}`;
        flipped = [];

        if (matchedCount === icons.length) {
          winMsg.classList.remove("hidden");
          launchConfetti(2);
        }
      } else {
        locked = true;
        setTimeout(() => {
          a.classList.remove("revealed");
          b.classList.remove("revealed");
          a.textContent = "❓";
          b.textContent = "❓";
          flipped = [];
          locked = false;
        }, 700);
      }
    }
  }

  restartBtn.addEventListener("click", setup);
  setup();
}

/* ---------------- Supabase Cloud Database & Storage Helpers ---------------- */
function getSbSettings(cfg) {
  const db = cfg?.cloudDatabase || {};
  const url = String(db.supabaseUrl || "").trim().replace(/\/+$/, "");
  const key = String(db.supabaseAnonKey || "").trim();
  if (!url || !key) return null;
  return {
    url,
    key,
    table: db.tableName || "love_site_data",
    responsesTable: db.responsesTable || "love_responses",
    bucket: db.bucketName || "love-media",
  };
}

function sbHeaders(sb, extra = {}) {
  const headers = {
    apikey: sb.key,
    ...extra,
  };
  // Legacy anon JWT keys use Authorization: Bearer; modern sb_publishable_ keys must NOT be sent as Bearer JWTs
  if (!sb.key.startsWith("sb_publishable_")) {
    headers.Authorization = `Bearer ${sb.key}`;
  }
  return headers;
}

let lastCloudError = "";

async function readSbError(res) {
  try {
    const data = await res.json();
    return data?.message || data?.error || data?.hint || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

function isRpcMissing(res, errMsg) {
  return res.status === 404 || String(errMsg || "").includes("PGRST202") || String(errMsg || "").includes("Could not find the function");
}

async function cloudFetchByToken(cfg, token) {
  const sb = getSbSettings(cfg);
  if (!sb || !token) return { found: false, config: null };

  try {
    const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/get_love_site_by_token`, {
      method: "POST",
      headers: sbHeaders(sb, { "Content-Type": "application/json" }),
      body: JSON.stringify({ p_token: token }),
    });
    if (rpcRes.ok) {
      const data = await rpcRes.json();
      if (data === null || data === undefined) {
        return { found: false, config: null };
      }
      return { found: true, config: data };
    }
    const errMsg = await readSbError(rpcRes);
    if (!isRpcMissing(rpcRes, errMsg)) {
      return { found: false, config: null };
    }
  } catch {
    // Fallback below if network or legacy table
  }

  // Fallback for legacy pre-RPC table setup (match exact secret token row)
  try {
    const res = await fetch(`${sb.url}/rest/v1/${sb.table}?id=eq.${encodeURIComponent(token)}&select=config`, {
      headers: sbHeaders(sb),
    });
    if (!res.ok) return { found: false, config: null };
    const rows = await res.json();
    if (rows && rows.length > 0 && rows[0]?.config) {
      return { found: true, config: rows[0].config };
    }
  } catch {
    // Ignore
  }
  return { found: false, config: null };
}

async function adminCloudLogin(cfg, passHash) {
  const sb = getSbSettings(cfg);
  if (sb) {
    try {
      const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/admin_login_love_site`, {
        method: "POST",
        headers: sbHeaders(sb, { "Content-Type": "application/json" }),
        body: JSON.stringify({ p_pass_hash: passHash }),
      });
      if (rpcRes.ok) {
        const data = await rpcRes.json();
        return {
          ok: true,
          shareToken: data?.share_token || "",
          config: data?.config || null,
        };
      }
      const errMsg = await readSbError(rpcRes);
      if (!isRpcMissing(rpcRes, errMsg)) {
        return { ok: false, error: errMsg };
      }
    } catch {
      // Fallback to local hash check if network unreachable
    }
  }

  // Fallback if RPC isn't installed in SQL yet or offline
  const expectedHash = String(cfg?.adminPassHash || "").trim();
  const legacyPin = String(cfg?.adminPin || "").trim();
  const legacyHash = legacyPin ? await sha256Hex(legacyPin) : "";
  const valid =
    (expectedHash && passHash === expectedHash) ||
    (legacyHash && passHash === legacyHash);
  if (!valid) {
    return { ok: false, error: "Invalid password" };
  }

  let legacyCfg = null;
  if (sb) {
    try {
      const legacyId = cfg?.shareToken || "main";
      const res = await fetch(`${sb.url}/rest/v1/${sb.table}?id=eq.${encodeURIComponent(legacyId)}&select=config`, {
        headers: sbHeaders(sb),
      });
      if (res.ok) {
        const rows = await res.json();
        legacyCfg = rows?.[0]?.config || null;
      }
    } catch {
      // Ignore
    }
  }

  return {
    ok: true,
    shareToken: cfg?.shareToken || legacyCfg?.shareToken || generateShareToken(),
    config: legacyCfg,
  };
}

async function cloudSaveConfig(cfg, adminPassHash = "", newPassHash = "") {
  const sb = getSbSettings(cfg);
  if (!sb) return false;

  const shareToken = cfg.shareToken || generateShareToken();
  const passHash = adminPassHash || sessionStorage.getItem(ADMIN_SESSION_KEY) || "";
  const safeCfg = cloneData(cfg);
  safeCfg.shareToken = shareToken;
  if (newPassHash) safeCfg.adminPassHash = newPassHash;
  safeCfg.adminPin = "";

  if (passHash) {
    try {
      const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/admin_save_love_site`, {
        method: "POST",
        headers: sbHeaders(sb, { "Content-Type": "application/json" }),
        body: JSON.stringify({
          p_pass_hash: passHash,
          p_share_token: shareToken,
          p_config: safeCfg,
          p_new_pass_hash: newPassHash || null,
        }),
      });
      if (rpcRes.ok) {
        lastCloudError = "";
        return true;
      }
      const errMsg = await readSbError(rpcRes);
      if (!isRpcMissing(rpcRes, errMsg)) {
        lastCloudError = errMsg;
        return false;
      }
    } catch (err) {
      lastCloudError = err?.message || "Network error";
      return false;
    }
  }

  // Fallback for legacy pre-RPC table setup
  try {
    const res = await fetch(`${sb.url}/rest/v1/${sb.table}`, {
      method: "POST",
      headers: sbHeaders(sb, {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates",
      }),
      body: JSON.stringify({
        id: shareToken,
        config: safeCfg,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!res.ok) {
      lastCloudError = await readSbError(res);
      return false;
    }
    lastCloudError = "";
    return true;
  } catch (err) {
    lastCloudError = err?.message || "Network error";
    return false;
  }
}

async function cloudUploadFile(cfg, fileOrBlob, pathSuffix) {
  const sb = getSbSettings(cfg);
  if (!sb) return null;
  const safePath = `${Date.now()}_${pathSuffix.replace(/[^a-zA-Z0-9._/-]/g, "_")}`;
  try {
    const res = await fetch(`${sb.url}/storage/v1/object/${sb.bucket}/${safePath}`, {
      method: "POST",
      headers: sbHeaders(sb, {
        "x-upsert": "true",
        "Content-Type": fileOrBlob.type || "application/octet-stream",
      }),
      body: fileOrBlob,
    });
    if (!res.ok) {
      lastCloudError = await readSbError(res);
      return null;
    }
    lastCloudError = "";
    return `${sb.url}/storage/v1/object/public/${sb.bucket}/${safePath}`;
  } catch (err) {
    lastCloudError = err?.message || "Network error";
    return null;
  }
}

async function cloudSaveResponse(cfg, eventType, mood, message, meta = {}) {
  const sb = getSbSettings(cfg);
  if (!sb) return false;
  try {
    const res = await fetch(`${sb.url}/rest/v1/${sb.responsesTable}`, {
      method: "POST",
      headers: sbHeaders(sb, { "Content-Type": "application/json" }),
      body: JSON.stringify({
        event_type: eventType,
        mood: mood || "",
        message: message || "",
        meta,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function cloudFetchResponses(cfg, adminPassHash = "") {
  const sb = getSbSettings(cfg);
  if (!sb) return [];
  const passHash = adminPassHash || sessionStorage.getItem(ADMIN_SESSION_KEY) || "";
  if (passHash) {
    const rpcRes = await fetch(`${sb.url}/rest/v1/rpc/admin_fetch_responses`, {
      method: "POST",
      headers: sbHeaders(sb, { "Content-Type": "application/json" }),
      body: JSON.stringify({ p_pass_hash: passHash }),
    });
    if (rpcRes.ok) return await rpcRes.json();
    const errMsg = await readSbError(rpcRes);
    if (!isRpcMissing(rpcRes, errMsg)) {
      throw new Error(errMsg);
    }
  }
  const res = await fetch(
    `${sb.url}/rest/v1/${sb.responsesTable}?select=*&order=created_at.desc&limit=30`,
    { headers: sbHeaders(sb) }
  );
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

/* ---------------- Direct Telegram + Cloud DB Notification Helper ---------------- */
async function notifyOwner(cfg, title, details, meta = {}) {
  const n = cfg?.notifications || {};
  const token = String(n.telegramBotToken || "").trim();
  const chatId = String(n.telegramChatId || "").trim();
  const formUrl = String(n.formspreeUrl || "").trim();

  const text = `${title}\n\n${details}\n\n🕒 ${new Date().toLocaleString()}`;
  let sent = false;

  // 1. Save to Supabase Cloud Database if configured
  const savedDb = await cloudSaveResponse(cfg, title, meta.mood || "", details, meta);
  if (savedDb) sent = true;

  // 2. Send instant Telegram Bot message
  if (token && chatId) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text }),
      });
      if (res.ok) sent = true;
    } catch {
      // Ignore network error
    }
  }

  // 3. Optional Formspree webhook
  if (formUrl) {
    try {
      const res = await fetch(formUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ subject: title, message: text }),
      });
      if (res.ok) sent = true;
    } catch {
      // Ignore network error
    }
  }

  return sent;
}

/* ---------------- Her Reply / Mood Box ---------------- */
function initReplyBox(getCfg) {
  const pills = document.querySelectorAll(".mood-pill");
  const textarea = document.getElementById("herReplyInput");
  const saveBtn = document.getElementById("saveReplyBtn");
  const copyBtn = document.getElementById("copyReplyBtn");
  const statusEl = document.getElementById("replyStatus");

  let selectedMood = localStorage.getItem("love_reply_mood") || "🥰 ልቤ ተነክቷል";
  textarea.value = localStorage.getItem("love_reply_text") || "";

  pills.forEach((pill) => {
    pill.classList.toggle("active", pill.dataset.mood === selectedMood);
    pill.addEventListener("click", () => {
      selectedMood = pill.dataset.mood;
      pills.forEach((p) => p.classList.toggle("active", p === pill));
    });
  });

  function showStatus(msg) {
    statusEl.textContent = msg;
    statusEl.classList.remove("hidden");
  }

  saveBtn.addEventListener("click", async () => {
    const body = textarea.value.trim();
    localStorage.setItem("love_reply_mood", selectedMood);
    localStorage.setItem("love_reply_text", body);
    launchConfetti(1);

    const cfg = getCfg();
    const sent = await notifyOwner(
      cfg,
      `💌 ከ ${cfg.herName} የተላከ መልስ`,
      `ስሜት: ${selectedMood}\nመልዕክት: ${body || "(ጽሑፍ አልተጻፈም)"}`
    );

    if (sent) {
      showStatus("📨 መልዕክትሽ በቀጥታ ወደ ስልኩ ተልኳል! ❤️");
    } else {
      showStatus("✅ ተቀምጧል! (በቀጥታ እንዲላክ Telegram Bot Token በ ⚙️ አስተካክል ውስጥ ያስገቡ ወይም Copy ይጠቀሙ)");
    }
  });

  copyBtn.addEventListener("click", async () => {
    const body = textarea.value.trim() || "(መልዕክት)";
    const formatted = `${selectedMood}\n\n${body}`;
    try {
      await navigator.clipboard.writeText(formatted);
      showStatus("📋 ተቀድቷል! አሁን በቴሌግራም ወይም በዋትስአፕ Paste አድርገሽ ላኪልኝ ❤️");
    } catch {
      showStatus("📝 ጽሑፉን መርጠሽ Copy አድርጊው ❤️");
    }
  });
}

/* ---------------- Sealed Secret Vault (Shows Message Only When Key Is Clicked) ---------------- */
function initSealedVault(cfg) {
  const promptWrap = document.getElementById("vaultKeyPromptWrap");
  const promptEl = document.getElementById("vaultKeyPrompt");
  const keyBtn = document.getElementById("vaultKeyBtn");
  const resultWrap = document.getElementById("vaultSealedResult");
  const msgEl = document.getElementById("vaultLockedMessage");

  if (promptEl && cfg.vaultKeyPrompt) {
    promptEl.textContent = applyTokens(cfg.vaultKeyPrompt, cfg);
  }
  if (keyBtn && cfg.vaultKeyButtonText) {
    keyBtn.textContent = applyTokens(cfg.vaultKeyButtonText, cfg);
  }
  if (msgEl) {
    msgEl.textContent = applyTokens(cfg.vaultLockedMessage, cfg);
  }

  // Always start hidden until the key is clicked
  if (promptWrap) promptWrap.classList.remove("hidden");
  if (resultWrap) resultWrap.classList.add("hidden");

  if (keyBtn && !keyBtn.dataset.bound) {
    keyBtn.dataset.bound = "1";
    keyBtn.addEventListener("click", () => {
      if (promptWrap) promptWrap.classList.add("hidden");
      if (resultWrap) resultWrap.classList.remove("hidden");
    });
  }
}

/* ---------------- Live In-Page Customizer Modal ---------------- */
function initCustomizer(defaultCfg, getCfg, applyLiveConfig, suspenseCtrl) {
  const openBtn = document.getElementById("openCustomizerBtn");
  const modal = document.getElementById("customizerModal");
  const closeBtn = document.getElementById("closeCustomizerBtn");

  const tabs = modal.querySelectorAll(".cust-tab");
  const panels = modal.querySelectorAll(".cust-panel");

  const edHerName = document.getElementById("edHerName");
  const edMyName = document.getElementById("edMyName");
  const edStartDate = document.getElementById("edStartDate");
  const edSuspenseMin = document.getElementById("edSuspenseMin");
  const edSectionSec = document.getElementById("edSectionSec");
  const edTgToken = document.getElementById("edTgToken");
  const edTgChatId = document.getElementById("edTgChatId");
  const edAdminPin = document.getElementById("edAdminPin");
  const edShareLinkInput = document.getElementById("edShareLinkInput");
  const edCopyShareLinkBtn = document.getElementById("edCopyShareLinkBtn");
  const edRegenShareLinkBtn = document.getElementById("edRegenShareLinkBtn");
  const edPreviewSiteBtn = document.getElementById("edPreviewSiteBtn");
  const edShareLinkStatus = document.getElementById("edShareLinkStatus");
  const edSkipGateBtn = document.getElementById("edSkipGateBtn");
  const edRestartGateBtn = document.getElementById("edRestartGateBtn");
  const edTestTgBtn = document.getElementById("edTestTgBtn");

  const edSbUrl = document.getElementById("edSbUrl");
  const edSbKey = document.getElementById("edSbKey");
  const edTestCloudBtn = document.getElementById("edTestCloudBtn");
  const edCopySqlBtn = document.getElementById("edCopySqlBtn");
  const edCloudStatus = document.getElementById("edCloudStatus");
  const edAddMusicBtn = document.getElementById("edAddMusicBtn");
  const edMusicList = document.getElementById("edMusicList");
  const edLoadResponsesBtn = document.getElementById("edLoadResponsesBtn");
  const edResponsesList = document.getElementById("edResponsesList");

  const edHeroTitle = document.getElementById("edHeroTitle");
  const edHeroSubtitle = document.getElementById("edHeroSubtitle");
  const edLetterGreeting = document.getElementById("edLetterGreeting");
  const edLetterClosing = document.getElementById("edLetterClosing");
  const edLetterBody = document.getElementById("edLetterBody");

  const edProposalTitle = document.getElementById("edProposalTitle");
  const edProposalSubtitle = document.getElementById("edProposalSubtitle");
  const edProposalYesResp = document.getElementById("edProposalYesResp");
  const edProposalThinkResp = document.getElementById("edProposalThinkResp");
  const edVaultMessage = document.getElementById("edVaultMessage");

  const edQuotes = document.getElementById("edQuotes");
  const edReasons = document.getElementById("edReasons");
  const edMemoriesList = document.getElementById("edMemoriesList");
  const edQuizList = document.getElementById("edQuizList");
  const edVibesList = document.getElementById("edVibesList");
  const edAddVibeBtn = document.getElementById("edAddVibeBtn");

  const edResetBtn = document.getElementById("edResetBtn");
  const edDownloadBtn = document.getElementById("edDownloadConfigBtn");
  const edSaveApplyBtn = document.getElementById("edSaveApplyBtn");

  let draftMemories = [];
  let draftQuiz = [];
  let draftMusic = [];
  let draftVibes = [];

  function setCloudStatus(msg) {
    if (!edCloudStatus) return;
    edCloudStatus.textContent = msg;
    edCloudStatus.classList.remove("hidden");
  }

  function setShareStatus(msg) {
    if (!edShareLinkStatus) return;
    edShareLinkStatus.textContent = msg;
    edShareLinkStatus.classList.remove("hidden");
  }

  function refreshShareLinkField(cfg) {
    if (!edShareLinkInput) return;
    const tok = cfg?.shareToken || getCfg()?.shareToken || generateShareToken();
    edShareLinkInput.value = buildShareUrl(tok);
  }

  async function persistCustomizerChanges({ closeAfter = false, successNote = "" } = {}) {
    const updated = buildUpdatedConfig();
    if (!updated.shareToken) updated.shareToken = generateShareToken();

    const newPlainPw = edAdminPin ? edAdminPin.value.trim() : "";
    const newPassHash = newPlainPw ? await sha256Hex(newPlainPw) : "";
    const currentSessHash = sessionStorage.getItem(ADMIN_SESSION_KEY) || updated.adminPassHash || "";

    if (newPassHash) {
      updated.adminPassHash = newPassHash;
    }

    if (getSbSettings(updated)) {
      for (let i = 0; i < updated.memories.length; i++) {
        const imgVal = updated.memories[i]?.image || "";
        if (imgVal.startsWith("data:image")) {
          try {
            const res = await fetch(imgVal);
            const blob = await res.blob();
            const url = await cloudUploadFile(updated, blob, `photos/memory_${i + 1}.jpg`);
            if (url) updated.memories[i].image = url;
          } catch {
            // Keep compressed DataURL
          }
        }
      }

      for (let i = 0; i < (updated.vibeMoments || []).length; i++) {
        const mVal = updated.vibeMoments[i]?.mediaUrl || "";
        if (mVal.startsWith("data:")) {
          try {
            const res = await fetch(mVal);
            const blob = await res.blob();
            const ext = blob.type?.split("/")[1]?.split(";")[0] || "bin";
            const url = await cloudUploadFile(updated, blob, `vibes/vibe_${i + 1}.${ext}`);
            if (url) updated.vibeMoments[i].mediaUrl = url;
          } catch {
            // Keep DataURL
          }
        }
      }
    }

    try {
      localStorage.setItem(CUSTOM_CONFIG_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }

    const hasCloud = Boolean(getSbSettings(updated));
    const cloudOk = hasCloud ? await cloudSaveConfig(updated, currentSessHash, newPassHash) : false;

    if (newPassHash && (cloudOk || !hasCloud)) {
      sessionStorage.setItem(ADMIN_SESSION_KEY, newPassHash);
      if (edAdminPin) edAdminPin.value = "";
    }

    applyLiveConfig(updated);
    refreshShareLinkField(updated);

    draftMemories = cloneData(updated.memories || []);
    draftMusic = cloneData(updated.musicPlaylist || []);
    draftVibes = cloneData(updated.vibeMoments || []);
    renderMemoryEditors();
    renderMusicEditors();
    renderVibeEditors();

    if (hasCloud) {
      if (cloudOk) {
        setCloudStatus(
          successNote || "✅ ወደ Cloud Database እና Local ተቀምጧል! ለሷ የሚላከውን ልዩ ሊንክ ከላይ ቅዳ ❤️"
        );
      } else {
        setCloudStatus(
          `⚠️ Local ተቀምጧል፣ Cloud Database ግን አልተቀመጠም (${lastCloudError || "SQL Setup አረጋግጥ"})`
        );
        return false;
      }
    }

    if (closeAfter) {
      closeModal();
      launchConfetti(1);
    }
    return true;
  }

  function renderMusicEditors() {
    if (!edMusicList) return;
    edMusicList.innerHTML = "";
    draftMusic.forEach((trk, idx) => {
      const row = document.createElement("div");
      row.className = "ed-item-row";
      row.innerHTML = `
        <div class="ed-item-row-top">
          <input type="text" data-tfield="title" placeholder="የዘፈኑ ስም" style="flex:1.2; min-width:130px" />
          <input type="text" data-tfield="artist" placeholder="ዘፋኝ / መግለጫ" style="flex:1; min-width:120px" />
          <label class="btn btn-sm btn-outline upload-label">
            🎵 MP3 ጫን
            <input type="file" accept="audio/*" class="hidden" data-tfile="${idx}" />
          </label>
          ${draftMusic.length > 1 ? `<button type="button" class="btn btn-sm btn-ghost" data-tdel="${idx}" title="ዘፈኑን አጥፋ">🗑️</button>` : ""}
        </div>
        <input type="text" data-tfield="src" placeholder="https://... ወይም assets/music${idx + 1}.mp3" />
      `;
      row.querySelector('[data-tfield="title"]').value = trk.title || "";
      row.querySelector('[data-tfield="artist"]').value = trk.artist || "";
      row.querySelector('[data-tfield="src"]').value = trk.src || "";

      row.querySelector('[data-tfield="title"]').addEventListener("input", (e) => {
        draftMusic[idx].title = e.target.value;
      });
      row.querySelector('[data-tfield="artist"]').addEventListener("input", (e) => {
        draftMusic[idx].artist = e.target.value;
      });
      row.querySelector('[data-tfield="src"]').addEventListener("input", (e) => {
        draftMusic[idx].src = e.target.value;
      });

      const delBtn = row.querySelector(`[data-tdel="${idx}"]`);
      if (delBtn) {
        delBtn.addEventListener("click", () => {
          draftMusic.splice(idx, 1);
          renderMusicEditors();
        });
      }

      row.querySelector(`[data-tfile="${idx}"]`).addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const tempCfg = buildUpdatedConfig();
        if (!getSbSettings(tempCfg)) {
          setCloudStatus("⚠️ MP3 ወደ Cloud ለመጫን መጀመሪያ Supabase URL እና Anon Key ያስገቡ!");
          return;
        }
        setCloudStatus(`⏳ "${file.name}" ወደ Cloud Storage በመጫን ላይ...`);
        const publicUrl = await cloudUploadFile(tempCfg, file, `music/${file.name}`);
        if (publicUrl) {
          draftMusic[idx].src = publicUrl;
          if (!draftMusic[idx].title || draftMusic[idx].title.startsWith("የእሷ ተወዳጅ") || draftMusic[idx].title.startsWith("አዲስ ዘፈን") || draftMusic[idx].title.startsWith("የፍቅር") || draftMusic[idx].title.startsWith("የወደፊት")) {
            draftMusic[idx].title = file.name.replace(/\.[^/.]+$/, "");
          }
          await persistCustomizerChanges({
            closeAfter: false,
            successNote: "✅ MP3 ተጭኖ ወደ Cloud Storage እና Database ተቀምጧል! ለሷ ወዲያውኑ ይታያል 🎵",
          });
        } else {
          setCloudStatus(
            `❌ MP3 መጫን አልተሳካም (${lastCloudError || "Supabase 'love-media' Bucket እና Policy አረጋግጥ"})`
          );
        }
      });

      edMusicList.appendChild(row);
    });
  }

  if (edAddMusicBtn) {
    edAddMusicBtn.addEventListener("click", () => {
      draftMusic.push({
        title: `አዲስ ዘፈን #${draftMusic.length + 1}`,
        artist: "የእኔ ምርጫ 💖",
        src: "",
      });
      renderMusicEditors();
    });
  }

  function renderVibeEditors() {
    if (!edVibesList) return;
    edVibesList.innerHTML = "";
    draftVibes.forEach((vb, idx) => {
      const row = document.createElement("div");
      row.className = "ed-item-row";
      row.innerHTML = `
        <div class="ed-item-row-top">
          <select data-vfield="type" aria-label="አይነት">
            <option value="text">✍️ ግጥም / ጽሑፍ</option>
            <option value="photo">📸 ፎቶ</option>
            <option value="voice">🎙️ ድምፅ (Voice)</option>
            <option value="video">🎬 ቪዲዮ</option>
          </select>
          <input type="text" data-vfield="tag" placeholder="ሁኔታ (ምሳሌ: 🌧️ ዝናብ ሲዘንብ)" style="flex:1; min-width:130px" />
          <input type="text" data-vfield="title" placeholder="ርዕስ" style="flex:1.2; min-width:130px" />
          <button type="button" class="btn btn-sm btn-ghost" data-vdel="${idx}" title="አጥፋ">🗑️</button>
        </div>
        <textarea rows="3" data-vfield="text" placeholder="ግጥሙን ወይም መልዕክቱን እዚህ ጻፍ..." style="width:100%; border-radius:8px; border:1px solid var(--border); background:var(--bg); color:var(--text); padding:0.45rem 0.65rem; font-family:inherit; font-size:0.84rem;"></textarea>
        <div class="ed-item-row-top">
          <input type="text" data-vfield="mediaUrl" placeholder="Media URL (ለፎቶ/ድምፅ/ቪዲዮ ወይም YouTube ሊንክ)" style="flex:1; min-width:180px" />
          <label class="btn btn-sm btn-outline upload-label">
            📁 ፋይል ጫን
            <input type="file" accept="image/*,audio/*,video/*" class="hidden" data-vfile="${idx}" />
          </label>
          <button type="button" class="btn btn-sm btn-outline" data-vrec="${idx}">🎙️ ድምፅ ቅዳ</button>
        </div>
        <small class="ed-empty-note" data-vstat="${idx}"></small>
      `;

      row.querySelector('[data-vfield="type"]').value = vb.type || "text";
      row.querySelector('[data-vfield="tag"]').value = vb.tag || "";
      row.querySelector('[data-vfield="title"]').value = vb.title || "";
      row.querySelector('[data-vfield="text"]').value = vb.text || "";
      row.querySelector('[data-vfield="mediaUrl"]').value = vb.mediaUrl || "";

      const statEl = row.querySelector(`[data-vstat="${idx}"]`);

      row.querySelector('[data-vfield="type"]').addEventListener("change", (e) => {
        draftVibes[idx].type = e.target.value;
      });
      row.querySelector('[data-vfield="tag"]').addEventListener("input", (e) => {
        draftVibes[idx].tag = e.target.value;
      });
      row.querySelector('[data-vfield="title"]').addEventListener("input", (e) => {
        draftVibes[idx].title = e.target.value;
      });
      row.querySelector('[data-vfield="text"]').addEventListener("input", (e) => {
        draftVibes[idx].text = e.target.value;
      });
      row.querySelector('[data-vfield="mediaUrl"]').addEventListener("input", (e) => {
        draftVibes[idx].mediaUrl = e.target.value;
      });

      row.querySelector(`[data-vdel="${idx}"]`).addEventListener("click", () => {
        draftVibes.splice(idx, 1);
        renderVibeEditors();
      });

      row.querySelector(`[data-vfile="${idx}"]`).addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const tempCfg = buildUpdatedConfig();

        if (file.type.startsWith("image/") && !getSbSettings(tempCfg)) {
          const compressed = await compressImageFile(file);
          draftVibes[idx].type = "photo";
          draftVibes[idx].mediaUrl = compressed;
          renderVibeEditors();
          return;
        }

        if (!getSbSettings(tempCfg)) {
          statEl.textContent = "⚠️ ድምፅ/ቪዲዮ ለመጫን Cloud DB (Supabase) URL & Key መኖሩን ያረጋግጡ!";
          return;
        }

        statEl.textContent = `⏳ "${file.name}" ወደ Cloud Storage በመጫን ላይ...`;
        let uploadBlob = file;
        if (file.type.startsWith("image/")) {
          try {
            const compressed = await compressImageFile(file);
            uploadBlob = await (await fetch(compressed)).blob();
          } catch {
            uploadBlob = file;
          }
        }
        const url = await cloudUploadFile(tempCfg, uploadBlob, `vibes/${file.name}`);
        if (url) {
          draftVibes[idx].mediaUrl = url;
          if (file.type.startsWith("audio/")) draftVibes[idx].type = "voice";
          else if (file.type.startsWith("video/")) draftVibes[idx].type = "video";
          else if (file.type.startsWith("image/")) draftVibes[idx].type = "photo";
          await persistCustomizerChanges({
            closeAfter: false,
            successNote: "✅ Vibe ፋይል ተጭኖ ወደ Cloud Database ተቀምጧል!",
          });
        } else {
          statEl.textContent = `❌ ፋይሉን መጫን አልተሳካም (${lastCloudError || "Bucket/Policy አረጋግጥ"})።`;
        }
      });

      const recBtn = row.querySelector(`[data-vrec="${idx}"]`);
      let recorder = null;
      let chunks = [];

      recBtn.addEventListener("click", async () => {
        if (recorder && recorder.state === "recording") {
          recorder.stop();
          recBtn.textContent = "⏳ በማዘጋጀት ላይ...";
          return;
        }

        if (!navigator.mediaDevices || !window.MediaRecorder) {
          statEl.textContent = "⚠️ ይህ Browser በቀጥታ ድምፅ መቅዳት አይደግፍም፤ '📁 ፋይል ጫን' ይጠቀሙ።";
          return;
        }

        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          chunks = [];
          recorder = new MediaRecorder(stream);
          recorder.ondataavailable = (ev) => {
            if (ev.data.size > 0) chunks.push(ev.data);
          };
          recorder.onstop = async () => {
            stream.getTracks().forEach((t) => t.stop());
            const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
            const tempCfg = buildUpdatedConfig();
            if (getSbSettings(tempCfg)) {
              statEl.textContent = "⏳ የተቀዳው ድምፅ ወደ Cloud በመጫን ላይ...";
              const url = await cloudUploadFile(tempCfg, blob, `vibes/voice_${idx + 1}.webm`);
              if (url) {
                draftVibes[idx].type = "voice";
                draftVibes[idx].mediaUrl = url;
                await persistCustomizerChanges({
                  closeAfter: false,
                  successNote: "✅ የተቀዳው ድምፅ ወደ Cloud Database ተቀምጧል!",
                });
                return;
              }
            }
            // Fallback to DataURL if small / offline
            const reader = new FileReader();
            reader.onload = () => {
              draftVibes[idx].type = "voice";
              draftVibes[idx].mediaUrl = String(reader.result || "");
              renderVibeEditors();
            };
            reader.readAsDataURL(blob);
          };
          recorder.start();
          recBtn.textContent = "⏹️ መቅዳት አቁም";
          statEl.textContent = "🎙️ እየተቀዳ ነው... ሲጨርሱ 'መቅዳት አቁም' ይጫኑ";
        } catch {
          statEl.textContent = "❌ የማይክሮፎን ፍቃድ አልተሰጠም።";
        }
      });

      edVibesList.appendChild(row);
    });
  }

  if (edAddVibeBtn) {
    edAddVibeBtn.addEventListener("click", () => {
      draftVibes.push({
        type: "text",
        tag: "✍️ ግጥም • አዲስ ስሜት",
        title: "አዲስ ግጥም / Vibe",
        text: "",
        mediaUrl: "",
      });
      renderVibeEditors();
    });
  }

  tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      const name = tab.dataset.ctab;
      tabs.forEach((t) => t.classList.toggle("active", t === tab));
      panels.forEach((p) => p.classList.toggle("active", p.dataset.cpanel === name));
    });
  });

  function renderMemoryEditors() {
    edMemoriesList.innerHTML = "";
    draftMemories.forEach((mem, idx) => {
      const row = document.createElement("div");
      row.className = "ed-item-row";
      row.innerHTML = `
        <div class="ed-item-row-top">
          <input type="text" data-mfield="date" placeholder="ቀን / ምዕራፍ" style="flex:1; min-width:130px" />
          <input type="text" data-mfield="title" placeholder="ርዕስ" style="flex:1.4; min-width:150px" />
          <img class="ed-mem-thumb hidden" alt="ቅድመ እይታ" />
          <label class="btn btn-sm btn-outline upload-label">
            📷 ፎቶ ምረጥ
            <input type="file" accept="image/*" class="hidden" data-mfile="${idx}" />
          </label>
        </div>
        <input type="text" data-mfield="caption" placeholder="አጭር ታሪክ" />
      `;
      row.querySelector('[data-mfield="date"]').value = mem.date || "";
      row.querySelector('[data-mfield="title"]').value = mem.title || "";
      row.querySelector('[data-mfield="caption"]').value = mem.caption || "";

      const thumb = row.querySelector(".ed-mem-thumb");
      if (mem.image && mem.image.startsWith("data:image")) {
        thumb.src = mem.image;
        thumb.classList.remove("hidden");
      }

      row.querySelector('[data-mfield="date"]').addEventListener("input", (e) => {
        draftMemories[idx].date = e.target.value;
      });
      row.querySelector('[data-mfield="title"]').addEventListener("input", (e) => {
        draftMemories[idx].title = e.target.value;
      });
      row.querySelector('[data-mfield="caption"]').addEventListener("input", (e) => {
        draftMemories[idx].caption = e.target.value;
      });

      row.querySelector(`[data-mfile="${idx}"]`).addEventListener("change", async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const compressed = await compressImageFile(file);
          draftMemories[idx].image = compressed;
          thumb.src = compressed;
          thumb.classList.remove("hidden");
        } catch {
          // Ignore invalid image
        }
      });

      edMemoriesList.appendChild(row);
    });
  }

  function renderQuizEditors() {
    edQuizList.innerHTML = "";
    draftQuiz.forEach((q, idx) => {
      const row = document.createElement("div");
      row.className = "ed-item-row";
      row.innerHTML = `
        <input type="text" data-qfield="question" placeholder="ጥያቄ ${idx + 1}" />
        <div class="ed-item-row-top">
          <input type="text" data-qopt="0" placeholder="ሀ)" style="flex:1" />
          <input type="text" data-qopt="1" placeholder="ለ)" style="flex:1" />
          <input type="text" data-qopt="2" placeholder="ሐ)" style="flex:1" />
          <select data-qfield="correct" aria-label="ትክክለኛ መልስ">
            <option value="0">ትክክል: ሀ</option>
            <option value="1">ትክክል: ለ</option>
            <option value="2">ትክክል: ሐ</option>
          </select>
        </div>
      `;
      row.querySelector('[data-qfield="question"]').value = q.question || "";
      row.querySelector('[data-qopt="0"]').value = q.options?.[0] || "";
      row.querySelector('[data-qopt="1"]').value = q.options?.[1] || "";
      row.querySelector('[data-qopt="2"]').value = q.options?.[2] || "";
      row.querySelector('[data-qfield="correct"]').value = String(q.correctIndex ?? 0);

      row.querySelector('[data-qfield="question"]').addEventListener("input", (e) => {
        draftQuiz[idx].question = e.target.value;
      });
      [0, 1, 2].forEach((optIdx) => {
        row.querySelector(`[data-qopt="${optIdx}"]`).addEventListener("input", (e) => {
          draftQuiz[idx].options[optIdx] = e.target.value;
        });
      });
      row.querySelector('[data-qfield="correct"]').addEventListener("change", (e) => {
        draftQuiz[idx].correctIndex = Number(e.target.value);
      });

      edQuizList.appendChild(row);
    });
  }

  function populateForm() {
    const cfg = getCfg();
    refreshShareLinkField(cfg);
    if (edShareLinkStatus) edShareLinkStatus.classList.add("hidden");
    edHerName.value = cfg.herName || "";
    edMyName.value = cfg.myName || "";
    edStartDate.value = (cfg.relationshipStartDate || "").slice(0, 16);
    edSuspenseMin.value = String(cfg.suspenseMinutes ?? 5);
    edSectionSec.value = String(cfg.sectionSuspenseSeconds ?? 5);
    if (edTgToken) edTgToken.value = cfg.notifications?.telegramBotToken || "";
    if (edTgChatId) edTgChatId.value = cfg.notifications?.telegramChatId || "";
    if (edAdminPin) edAdminPin.value = "";
    if (edSbUrl) edSbUrl.value = cfg.cloudDatabase?.supabaseUrl || "";
    if (edSbKey) edSbKey.value = cfg.cloudDatabase?.supabaseAnonKey || "";

    edHeroTitle.value = cfg.hero.title || "";
    edHeroSubtitle.value = cfg.hero.subtitle || "";
    edLetterGreeting.value = cfg.letter.greeting || "";
    edLetterClosing.value = cfg.letter.closing || "";
    edLetterBody.value = (cfg.letter.paragraphs || []).join("\n\n");

    edProposalTitle.value = cfg.proposalQuestion.title || "";
    edProposalSubtitle.value = cfg.proposalQuestion.subtitle || "";
    edProposalYesResp.value = cfg.proposalQuestion.yesResponse || "";
    edProposalThinkResp.value = cfg.proposalQuestion.thinkResponse || "";
    edVaultMessage.value = cfg.vaultLockedMessage || "";

    edQuotes.value = (cfg.quotes || []).join("\n");
    edReasons.value = (cfg.reasons || []).join("\n");

    draftMemories = cloneData(cfg.memories || []);
    draftQuiz = cloneData(cfg.quizQuestions || []);
    draftMusic = cloneData(cfg.musicPlaylist || []);
    draftVibes = cloneData(cfg.vibeMoments || []);
    renderMemoryEditors();
    renderQuizEditors();
    renderMusicEditors();
    renderVibeEditors();
  }

  function buildUpdatedConfig() {
    const next = cloneData(getCfg());
    next.herName = edHerName.value.trim() || "የልቤ ንግሥት";
    next.myName = edMyName.value.trim() || "[የአንተ ስም]";
    if (edStartDate.value) {
      next.relationshipStartDate = edStartDate.value.length === 16 ? `${edStartDate.value}:00` : edStartDate.value;
    }
    next.suspenseMinutes = Math.max(0, Number(edSuspenseMin.value || 0));
    next.sectionSuspenseSeconds = Math.max(0, Number(edSectionSec.value || 0));
    next.notifications = next.notifications || {};
    if (edTgToken) next.notifications.telegramBotToken = edTgToken.value.trim();
    if (edTgChatId) next.notifications.telegramChatId = edTgChatId.value.trim();
    next.adminPin = "";
    next.cloudDatabase = next.cloudDatabase || {};
    if (edSbUrl) next.cloudDatabase.supabaseUrl = edSbUrl.value.trim();
    if (edSbKey) next.cloudDatabase.supabaseAnonKey = edSbKey.value.trim();

    next.hero.title = edHeroTitle.value.trim() || next.hero.title;
    next.hero.subtitle = edHeroSubtitle.value.trim() || next.hero.subtitle;
    next.letter.greeting = edLetterGreeting.value.trim() || next.letter.greeting;
    next.letter.closing = edLetterClosing.value.trim() || next.letter.closing;

    const paras = edLetterBody.value
      .split(/\n\s*\n/)
      .map((p) => p.trim())
      .filter(Boolean);
    if (paras.length > 0) next.letter.paragraphs = paras;

    next.proposalQuestion.title = edProposalTitle.value.trim() || next.proposalQuestion.title;
    next.proposalQuestion.subtitle = edProposalSubtitle.value.trim() || next.proposalQuestion.subtitle;
    next.proposalQuestion.yesResponse = edProposalYesResp.value.trim() || next.proposalQuestion.yesResponse;
    next.proposalQuestion.thinkResponse = edProposalThinkResp.value.trim() || next.proposalQuestion.thinkResponse;
    next.vaultLockedMessage = edVaultMessage.value.trim() || next.vaultLockedMessage;

    const quotesArr = edQuotes.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (quotesArr.length > 0) next.quotes = quotesArr;

    const reasonsArr = edReasons.value.split("\n").map((s) => s.trim()).filter(Boolean);
    if (reasonsArr.length > 0) next.reasons = reasonsArr;

    next.memories = cloneData(draftMemories);
    next.quizQuestions = cloneData(draftQuiz);
    if (draftMusic.length > 0) next.musicPlaylist = cloneData(draftMusic);
    next.vibeMoments = cloneData(draftVibes);
    return next;
  }

  function openModalDirect() {
    populateForm();
    modal.classList.remove("hidden");
  }

  async function openModal() {
    const sessHash = sessionStorage.getItem(ADMIN_SESSION_KEY);
    if (!sessHash) {
      const entered = window.prompt("🔐 የአስተዳዳሪ Password ያስገቡ:");
      if (!entered) return;
      const hash = await sha256Hex(entered);
      const auth = await adminCloudLogin(getCfg(), hash);
      if (!auth.ok) {
        window.alert("❌ የገባው Password ልክ አይደለም!");
        return;
      }
      sessionStorage.setItem(ADMIN_SESSION_KEY, hash);
    }
    openModalDirect();
  }

  function closeModal() {
    modal.classList.add("hidden");
  }

  if (edCopyShareLinkBtn && edShareLinkInput) {
    edCopyShareLinkBtn.addEventListener("click", async () => {
      const url = edShareLinkInput.value || buildShareUrl(getCfg().shareToken || "");
      try {
        await navigator.clipboard.writeText(url);
        setShareStatus("✅ ልዩ ሊንኩ ተቀድቷል! አሁን ለሷ መላክ ትችላለህ ❤️");
      } catch {
        edShareLinkInput.select();
        setShareStatus("📋 ከላይ ያለውን ሊንክ Select አድርገህ Copy በለው።");
      }
    });
  }

  if (edRegenShareLinkBtn) {
    edRegenShareLinkBtn.addEventListener("click", async () => {
      const newToken = generateShareToken();
      getCfg().shareToken = newToken;
      refreshShareLinkField(getCfg());
      setShareStatus("⏳ አዲስ ሚስጥራዊ ሊንክ ወደ Cloud DB በማስቀመጥ ላይ...");
      const ok = await persistCustomizerChanges({
        closeAfter: false,
        successNote: "✅ አዲስ ሊንክ ተፈጥሮ ተቀምጧል! የድሮው ሊንክ ከአሁን በኋላ አይሠራም 🔒",
      });
      if (ok || !getSbSettings(getCfg())) {
        setShareStatus("✅ አዲስ ሊንክ ዝግጁ ነው! ከላይ ቅዳው (የድሮው ሊንክ ተዘግቷል) 🔒");
      }
    });
  }

  if (edPreviewSiteBtn) {
    edPreviewSiteBtn.addEventListener("click", () => {
      closeModal();
    });
  }

  openBtn.addEventListener("click", openModal);
  closeBtn.addEventListener("click", closeModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeModal();
  });

  edSkipGateBtn.addEventListener("click", () => {
    closeModal();
    suspenseCtrl.skipNow();
  });

  edRestartGateBtn.addEventListener("click", () => {
    closeModal();
    suspenseCtrl.restartGate();
  });

  if (edTestTgBtn) {
    edTestTgBtn.addEventListener("click", async () => {
      const updated = buildUpdatedConfig();
      const origText = edTestTgBtn.textContent;
      edTestTgBtn.textContent = "⏳ በመላክ ላይ...";
      const ok = await notifyOwner(
        updated,
        "🔔 የሙከራ መልዕክት (Test)",
        `ሰላም ${updated.myName}! ድረ-ገጹ ከቴሌግራም Bot ጋር በትክክል ተገናኝቷል! ❤️`
      );
      edTestTgBtn.textContent = ok ? "✅ ተልኳል! ቴሌግራምህን እይ" : "❌ አልተላከም (Token/Chat ID አረጋግጥ)";
      setTimeout(() => {
        edTestTgBtn.textContent = origText;
      }, 3500);
    });
  }

  if (edTestCloudBtn) {
    edTestCloudBtn.addEventListener("click", async () => {
      const updated = buildUpdatedConfig();
      if (!getSbSettings(updated)) {
        setCloudStatus("⚠️ መጀመሪያ Supabase Project URL እና Anon Key ያስገቡ!");
        return;
      }
      setCloudStatus("⏳ Supabase ግንኙነት በመፈተሽ ላይ...");
      try {
        const sessHash = sessionStorage.getItem(ADMIN_SESSION_KEY) || updated.adminPassHash || "";
        const auth = await adminCloudLogin(updated, sessHash);
        if (auth.ok) {
          setCloudStatus("✅ Supabase በትክክል ተገናኝቷል! አሁን '☁️ አስቀምጥ' ይጫኑ።");
        } else {
          setCloudStatus(`❌ ግንኙነት / Password ፍተሻ አልተሳካም (${auth.error || "SQL Setup አረጋግጥ"})።`);
        }
      } catch (err) {
        setCloudStatus(`❌ ግንኙነት አልተሳካም (${err.message}) — SQL Setup መፈጸሙን ያረጋግጡ።`);
      }
    });
  }

  if (edCopySqlBtn) {
    edCopySqlBtn.addEventListener("click", async () => {
      try {
        const res = await fetch("supabase_setup.sql");
        const sql = await res.text();
        await navigator.clipboard.writeText(sql);
        setCloudStatus("📋 supabase_setup.sql ተቀድቷል! Supabase SQL Editor ውስጥ Paste አድርገው Run ይበሉ።");
      } catch {
        setCloudStatus("📄 'supabase_setup.sql' ፋይሉን ከአቃፊው ውስጥ ከፍተው ኮፒ ያድርጉ።");
      }
    });
  }

  if (edLoadResponsesBtn && edResponsesList) {
    edLoadResponsesBtn.addEventListener("click", async () => {
      const updated = buildUpdatedConfig();
      if (!getSbSettings(updated)) {
        edResponsesList.innerHTML = `<p class="ed-empty-note">መጀመሪያ Supabase URL እና Anon Key ያስገቡ።</p>`;
        return;
      }
      edResponsesList.innerHTML = `<p class="ed-empty-note">⏳ በማምጣት ላይ...</p>`;
      try {
        const rows = await cloudFetchResponses(updated);
        if (!rows || rows.length === 0) {
          edResponsesList.innerHTML = `<p class="ed-empty-note">እስካሁን የተላከ መልስ የለም።</p>`;
          return;
        }
        edResponsesList.innerHTML = "";
        rows.forEach((r) => {
          const item = document.createElement("div");
          item.className = "ed-response-item";
          const when = r.created_at ? new Date(r.created_at).toLocaleString() : "";
          item.innerHTML = `<strong></strong><p></p><small></small>`;
          item.querySelector("strong").textContent = `${r.event_type} ${r.mood ? `• ${r.mood}` : ""}`;
          item.querySelector("p").textContent = r.message || "";
          item.querySelector("small").textContent = when;
          edResponsesList.appendChild(item);
        });
      } catch {
        edResponsesList.innerHTML = `<p class="ed-empty-note">❌ መልሶችን ማምጣት አልተቻለም።</p>`;
      }
    });
  }

  edSaveApplyBtn.addEventListener("click", async () => {
    const origLabel = edSaveApplyBtn.textContent;
    edSaveApplyBtn.disabled = true;
    edSaveApplyBtn.textContent = "⏳ በማስቀመጥ ላይ...";

    const ok = await persistCustomizerChanges({ closeAfter: true });
    edSaveApplyBtn.disabled = false;
    edSaveApplyBtn.textContent = origLabel;
    if (!ok) {
      // Keep modal open so the user sees the exact Cloud DB status message
    }
  });

  edDownloadBtn.addEventListener("click", () => {
    const updated = buildUpdatedConfig();
    const content =
      "/**\n * 💖 Customized Romantic Gift Config\n */\nwindow.LOVE_CONFIG = " +
      JSON.stringify(updated, null, 2) +
      ";\n";
    const blob = new Blob([content], { type: "application/javascript;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "config.js";
    a.click();
    URL.revokeObjectURL(url);
  });

  edResetBtn.addEventListener("click", () => {
    localStorage.removeItem(CUSTOM_CONFIG_KEY);
    const fresh = cloneData(defaultCfg);
    fresh.shareToken = getCfg().shareToken || generateShareToken();
    applyLiveConfig(fresh);
    populateForm();
  });

  return { openModalDirect };
}
