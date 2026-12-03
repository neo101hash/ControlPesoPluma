(() => {
  'use strict';

  const DB_NAME = 'MounjaroLifeDB';
  const DB_VERSION = 1;

  const STORES = {
    meta: 'meta',
    weights: 'weights',
    measures: 'measures',
    photos: 'photos',
    injections: 'injections',
    foodDays: 'foodDays',
    favoriteMenus: 'favoriteMenus',
    symptoms: 'symptoms',
    activities: 'activities'
  };

  const MEAL_SLOTS = [
    { key: 'breakfast', label: 'Desayuno' },
    { key: 'midmorning', label: 'Media mañana' },
    { key: 'lunch', label: 'Almuerzo' },
    { key: 'snack', label: 'Merienda' },
    { key: 'dinner', label: 'Cena' }
  ];

  const WEEKDAY_NAMES = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
  const INJECTION_SITES = ['Abdomen', 'Muslo', 'Parte superior del brazo'];

  const MOTIVATIONAL_QUOTES = [
    '“La constancia suave transforma tu bienestar día a día.”',
    '“No necesitas perfección; necesitas continuidad y cariño hacia ti.”',
    '“Cada decisión equilibrada suma en tu camino personal.”',
    '“Escuchar a tu cuerpo y respetar tus tiempos también es avanzar.”',
    '“Un paso pequeño hoy construye la calma y confianza de mañana.”'
  ];

  const state = {
    db: null,
    useMemoryFallback: false,
    memoryStore: {
      meta: new Map(),
      weights: [],
      measures: [],
      photos: [],
      injections: [],
      foodDays: new Map(),
      favoriteMenus: [],
      symptoms: [],
      activities: []
    },
    profile: null,
    mounjaroConfig: {
      startDate: todayISO(),
      weekday: 1,
      time: '09:00',
      dose: 2.5,
      frequency: 7,
      pen: '',
      notes: '',
      reminderEnabled: false,
      lastNotifiedKey: ''
    },
    nutritionTargets: {
      calories: 1800,
      protein: 110,
      waterGlasses: 8
    },
    activityGoal: {
      steps: 45000,
      minutes: 150
    },
    weights: [],
    measures: [],
    photos: [],
    injections: [],
    foodDays: {},
    favoriteMenus: [],
    symptoms: [],
    activities: [],

    activeTab: 'home',
    weightRange: '30d',
    calMode: 'week',
    calCursor: new Date(),
    selectedFoodDayKey: getDayKey(new Date()),
    quoteIndex: 0,
    charts: {},
    confirmCallback: null,
    deferredInstallPrompt: null
  };

  /* ==================== UTILIDADES DE FECHA Y FORMATO ==================== */
  function todayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function nowTimeHM() {
    const now = new Date();
    return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }

  function currentMonthYM() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  }

  function getDayKey(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function parseISODate(isoStr) {
    if (!isoStr) return new Date();
    const parts = isoStr.split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  function formatDateES(isoStr) {
    if (!isoStr) return '--';
    const dt = parseISODate(isoStr);
    return dt.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
  }

  function formatNumES(val, decimals = 1) {
    if (val === null || val === undefined || Number.isNaN(Number(val))) return '--';
    return Number(val).toLocaleString('es-ES', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function escapeHTML(str = '') {
    return String(str)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  }

  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(-6px)';
      setTimeout(() => el.remove(), 220);
    }, 2800);
  }

  function refreshIcons() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  function askConfirm(title, message, onAccept) {
    state.confirmCallback = onAccept;
    document.getElementById('confirm-title').textContent = title;
    document.getElementById('confirm-message').textContent = message;
    document.getElementById('modal-confirm').classList.remove('hidden');
  }

  function closeConfirm() {
    state.confirmCallback = null;
    document.getElementById('modal-confirm').classList.add('hidden');
  }

  /* ==================== ALMACENAMIENTO INDEXEDDB ==================== */
  function openDatabase() {
    return new Promise((resolve) => {
      if (!('indexedDB' in window)) {
        state.useMemoryFallback = true;
        resolve(null);
        return;
      }
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (event) => {
          const db = event.target.result;
          if (!db.objectStoreNames.contains(STORES.meta)) db.createObjectStore(STORES.meta, { keyPath: 'key' });
          if (!db.objectStoreNames.contains(STORES.weights)) db.createObjectStore(STORES.weights, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.measures)) db.createObjectStore(STORES.measures, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.photos)) db.createObjectStore(STORES.photos, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.injections)) db.createObjectStore(STORES.injections, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.foodDays)) db.createObjectStore(STORES.foodDays, { keyPath: 'dateKey' });
          if (!db.objectStoreNames.contains(STORES.favoriteMenus)) db.createObjectStore(STORES.favoriteMenus, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.symptoms)) db.createObjectStore(STORES.symptoms, { keyPath: 'id' });
          if (!db.objectStoreNames.contains(STORES.activities)) db.createObjectStore(STORES.activities, { keyPath: 'id' });
        };
        req.onsuccess = () => {
          state.db = req.result;
          resolve(state.db);
        };
        req.onerror = () => {
          state.useMemoryFallback = true;
          const banner = document.getElementById('storage-banner');
          banner.textContent = 'Aviso: IndexedDB no está disponible en este contexto; los datos se mantienen durante la sesión o con copia JSON.';
          banner.classList.remove('hidden');
          resolve(null);
        };
      } catch {
        state.useMemoryFallback = true;
        resolve(null);
      }
    });
  }

  function dbPut(storeName, value) {
    if (state.useMemoryFallback || !state.db) {
      if (storeName === STORES.meta || storeName === STORES.foodDays) {
        const k = storeName === STORES.meta ? value.key : value.dateKey;
        state.memoryStore[storeName].set(k, value);
      } else {
        const arr = state.memoryStore[storeName];
        const idx = arr.findIndex((x) => x.id === value.id);
        if (idx >= 0) arr[idx] = value;
        else arr.push(value);
      }
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.put(value);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  function dbDelete(storeName, key) {
    if (state.useMemoryFallback || !state.db) {
      if (storeName === STORES.meta || storeName === STORES.foodDays) {
        state.memoryStore[storeName].delete(key);
      } else {
        state.memoryStore[storeName] = state.memoryStore[storeName].filter((x) => x.id !== key);
      }
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.delete(key);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  function dbGetAll(storeName) {
    if (state.useMemoryFallback || !state.db) {
      if (storeName === STORES.meta || storeName === STORES.foodDays) {
        return Promise.resolve(Array.from(state.memoryStore[storeName].values()));
      }
      return Promise.resolve([...state.memoryStore[storeName]]);
    }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const request = store.getAll();
      request.onsuccess = () => resolve(request.result || []);
      request.onerror = () => reject(request.error);
    });
  }

  function dbClearStore(storeName) {
    if (state.useMemoryFallback || !state.db) {
      if (storeName === STORES.meta || storeName === STORES.foodDays) {
        state.memoryStore[storeName].clear();
      } else {
        state.memoryStore[storeName] = [];
      }
      return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
      const tx = state.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const request = store.clear();
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  }

  async function loadAllStateFromDB() {
    const [
      metaRows,
      weightRows,
      measureRows,
      photoRows,
      injectionRows,
      foodDayRows,
      favMenuRows,
      symptomRows,
      activityRows
    ] = await Promise.all([
      dbGetAll(STORES.meta),
      dbGetAll(STORES.weights),
      dbGetAll(STORES.measures),
      dbGetAll(STORES.photos),
      dbGetAll(STORES.injections),
      dbGetAll(STORES.foodDays),
      dbGetAll(STORES.favoriteMenus),
      dbGetAll(STORES.symptoms),
      dbGetAll(STORES.activities)
    ]);

    const metaMap = new Map(metaRows.map((item) => [item.key, item.value]));

    if (metaMap.has('theme')) {
      applyTheme(metaMap.get('theme'), false);
    }
    if (metaMap.has('profile')) {
      state.profile = metaMap.get('profile');
    }
    if (metaMap.has('mounjaroConfig')) {
      state.mounjaroConfig = { ...state.mounjaroConfig, ...metaMap.get('mounjaroConfig') };
    }
    if (metaMap.has('nutritionTargets')) {
      state.nutritionTargets = { ...state.nutritionTargets, ...metaMap.get('nutritionTargets') };
    }
    if (metaMap.has('activityGoal')) {
      state.activityGoal = { ...state.activityGoal, ...metaMap.get('activityGoal') };
    }

    state.weights = weightRows.sort((a, b) => a.date.localeCompare(b.date));
    state.measures = measureRows.sort((a, b) => a.date.localeCompare(b.date));
    state.photos = photoRows.sort((a, b) => b.date.localeCompare(a.date));
    state.injections = injectionRows.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    state.favoriteMenus = favMenuRows;
    state.symptoms = symptomRows.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    state.activities = activityRows.sort((a, b) => b.date.localeCompare(a.date));

    const fdObj = {};
    foodDayRows.forEach((row) => {
      fdObj[row.dateKey] = row;
    });
    state.foodDays = fdObj;
  }

  /* ==================== CÁLCULOS MÉTRICOS Y DE TRATAMIENTO ==================== */
  function calculateBMI(weightKg, heightCm) {
    if (!weightKg || !heightCm || heightCm <= 0) return null;
    const hMeters = Number(heightCm) / 100;
    return Number(weightKg) / (hMeters * hMeters);
  }

  function getBMICategory(bmi) {
    if (bmi === null || Number.isNaN(bmi)) return 'Sin calcular';
    if (bmi < 18.5) return 'Bajo peso';
    if (bmi < 25) return 'Peso saludable';
    if (bmi < 30) return 'Sobrepeso';
    return 'Obesidad';
  }

  function getCurrentWeightValue() {
    if (state.weights.length > 0) {
      return Number(state.weights[state.weights.length - 1].weight);
    }
    if (state.profile && state.profile.currentWeight) {
      return Number(state.profile.currentWeight);
    }
    return null;
  }

  function getStartWeightValue() {
    if (state.profile && state.profile.startWeight) {
      return Number(state.profile.startWeight);
    }
    if (state.weights.length > 0) {
      return Number(state.weights[0].weight);
    }
    return null;
  }

  function getGoalWeightValue() {
    if (state.profile && state.profile.goalWeight) {
      return Number(state.profile.goalWeight);
    }
    return null;
  }

  function computeWeightMetrics() {
    const current = getCurrentWeightValue();
    const start = getStartWeightValue();
    const goal = getGoalWeightValue();
    const height = state.profile ? Number(state.profile.height) : null;

    const lostKg = start !== null && current !== null ? start - current : 0;
    const lostPct = start && start > 0 && current !== null ? ((start - current) / start) * 100 : 0;

    let goalPct = 0;
    if (start !== null && current !== null && goal !== null && start !== goal) {
      goalPct = Math.max(0, Math.min(100, ((start - current) / (start - goal)) * 100));
    }

    let weekDiff = null;
    if (state.weights.length >= 2) {
      const latest = state.weights[state.weights.length - 1];
      const latestDate = parseISODate(latest.date);
      const sevenDaysAgo = new Date(latestDate);
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const targetKey = getDayKey(sevenDaysAgo);

      let refEntry = [...state.weights].reverse().find((w) => w.date <= targetKey);
      if (!refEntry) refEntry = state.weights[0];
      if (refEntry && refEntry.id !== latest.id) {
        weekDiff = Number(latest.weight) - Number(refEntry.weight);
      }
    }

    const bmi = calculateBMI(current, height);
    const remainingToGoal = current !== null && goal !== null ? current - goal : null;

    return {
      current,
      start,
      goal,
      lostKg,
      lostPct,
      goalPct,
      weekDiff,
      bmi,
      remainingToGoal
    };
  }

  function getTreatmentDays() {
    const startISO = state.profile?.startDate || state.mounjaroConfig?.startDate;
    if (!startISO) return 0;
    const start = parseISODate(startISO);
    const now = parseISODate(todayISO());
    const diffMs = now.getTime() - start.getTime();
    return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1);
  }

  function getLastInjection() {
    if (!state.injections.length) return null;
    const sorted = [...state.injections].sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    return sorted[0];
  }

  function computeNextScheduledInjectionISO() {
    const cfg = state.mounjaroConfig;
    const freq = Number(cfg.frequency) || 7;
    const last = getLastInjection();
    const today = todayISO();

    if (last) {
      const base = parseISODate(last.date);
      const next = new Date(base);
      next.setDate(next.getDate() + freq);
      return getDayKey(next);
    }

    const targetWeekday = Number(cfg.weekday ?? 1);
    const cursor = parseISODate(cfg.startDate || today);
    const startDay = parseISODate(today);
    const ref = cursor > startDay ? cursor : startDay;

    for (let i = 0; i < 14; i++) {
      const candidate = new Date(ref);
      candidate.setDate(candidate.getDate() + i);
      if (candidate.getDay() === targetWeekday) {
        return getDayKey(candidate);
      }
    }
    return today;
  }

  function getScheduledDatesSet(startDateObj, endDateObj) {
    const scheduled = new Set();
    const cfg = state.mounjaroConfig;
    const freq = Number(cfg.frequency) || 7;
    const targetWeekday = Number(cfg.weekday ?? 1);
    const last = getLastInjection();

    if (last) {
      let d = parseISODate(last.date);
      while (d > startDateObj) {
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - freq);
      }
      while (d <= endDateObj) {
        if (d >= startDateObj) scheduled.add(getDayKey(d));
        d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + freq);
      }
      return scheduled;
    }

    const anchor = parseISODate(cfg.startDate || todayISO());
    const cur = new Date(startDateObj);
    while (cur <= endDateObj) {
      if (cur >= anchor && cur.getDay() === targetWeekday) {
        scheduled.add(getDayKey(cur));
      }
      cur.setDate(cur.getDate() + 1);
    }
    return scheduled;
  }

  /* ==================== TEMA Y NAVEGACIÓN ==================== */
  async function applyTheme(theme, persist = true) {
    const valid = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', valid);
    const btn = document.getElementById('btn-toggle-theme');
    if (btn) {
      btn.innerHTML = valid === 'dark' ? '<i data-lucide="sun"></i>' : '<i data-lucide="moon"></i>';
      refreshIcons();
    }
    if (persist) {
      await dbPut(STORES.meta, { key: 'theme', value: valid });
    }
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-view').forEach((v) => v.classList.remove('active'));
    const targetView = document.getElementById(`view-${tabName}`);
    if (targetView) targetView.classList.add('active');

    document.querySelectorAll('.nav-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tabName);
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
    renderActiveTabCharts();
    refreshIcons();
  }

  function renderActiveTabCharts() {
    if (state.activeTab === 'home') {
      renderHomeWeightChart();
    } else if (state.activeTab === 'weight') {
      renderWeightFilteredChart();
      renderMeasuresChart();
    } else if (state.activeTab === 'health') {
      renderSymptomsChart();
      renderActivityChart();
    } else if (state.activeTab === 'secondary') {
      renderAllStatistics();
    }
  }

  /* ==================== ASISTENTE INICIAL Y PERFIL ==================== */
  function openOnboardingIfNeeded() {
    if (!state.profile) {
      document.getElementById('onb-start-date').value = state.mounjaroConfig.startDate || todayISO();
      document.getElementById('onb-dose').value = state.mounjaroConfig.dose || 2.5;
      document.getElementById('onb-weekday').value = String(state.mounjaroConfig.weekday ?? 1);
      updateOnboardingBMI();
      document.getElementById('modal-onboarding').classList.remove('hidden');
      refreshIcons();
    }
  }

  function updateOnboardingBMI() {
    const w = parseFloat(document.getElementById('onb-current-weight').value);
    const h = parseFloat(document.getElementById('onb-height').value);
    const bmi = calculateBMI(w, h);
    document.getElementById('onb-bmi-preview').textContent = bmi ? `${formatNumES(bmi, 1)} (${getBMICategory(bmi)})` : '--';
  }

  async function handleOnboardingSubmit(e) {
    e.preventDefault();
    const profile = {
      name: document.getElementById('onb-name').value.trim(),
      age: Number(document.getElementById('onb-age').value),
      height: Number(document.getElementById('onb-height').value),
      startWeight: Number(document.getElementById('onb-start-weight').value),
      currentWeight: Number(document.getElementById('onb-current-weight').value),
      goalWeight: Number(document.getElementById('onb-goal-weight').value),
      startDate: document.getElementById('onb-start-date').value,
      medication: document.getElementById('onb-med').value.trim() || 'Mounjaro (tirzepatida)',
      dose: Number(document.getElementById('onb-dose').value),
      weekday: Number(document.getElementById('onb-weekday').value)
    };

    state.profile = profile;
    state.mounjaroConfig = {
      ...state.mounjaroConfig,
      startDate: profile.startDate,
      dose: profile.dose,
      weekday: profile.weekday
    };

    await dbPut(STORES.meta, { key: 'profile', value: profile });
    await dbPut(STORES.meta, { key: 'mounjaroConfig', value: state.mounjaroConfig });

    if (state.weights.length === 0) {
      const initialEntry = {
        id: uid('w'),
        date: profile.startDate,
        weight: profile.currentWeight,
        notes: 'Peso inicial configurado en perfil'
      };
      state.weights.push(initialEntry);
      await dbPut(STORES.weights, initialEntry);
    }

    document.getElementById('modal-onboarding').classList.add('hidden');
    showToast(`¡Bienvenida, ${profile.name}! Tu perfil está listo.`);
    renderAll();
  }

  function populateProfileForm() {
    if (!state.profile) return;
    const p = state.profile;
    document.getElementById('prof-name').value = p.name || '';
    document.getElementById('prof-age').value = p.age || '';
    document.getElementById('prof-height').value = p.height || '';
    document.getElementById('prof-start-weight').value = p.startWeight || '';
    document.getElementById('prof-current-weight').value = getCurrentWeightValue() ?? p.currentWeight ?? '';
    document.getElementById('prof-goal-weight').value = p.goalWeight || '';
    document.getElementById('prof-start-date').value = p.startDate || todayISO();
    document.getElementById('prof-med').value = p.medication || 'Mounjaro (tirzepatida)';
    document.getElementById('prof-dose').value = p.dose ?? state.mounjaroConfig.dose ?? 2.5;
    document.getElementById('prof-weekday').value = String(p.weekday ?? state.mounjaroConfig.weekday ?? 1);

    const bmi = calculateBMI(
      parseFloat(document.getElementById('prof-current-weight').value),
      parseFloat(document.getElementById('prof-height').value)
    );
    document.getElementById('profile-live-bmi').textContent = bmi ? `IMC: ${formatNumES(bmi, 1)}` : 'IMC: --';
  }

  async function handleProfileSubmit(e) {
    e.preventDefault();
    const updated = {
      name: document.getElementById('prof-name').value.trim(),
      age: Number(document.getElementById('prof-age').value),
      height: Number(document.getElementById('prof-height').value),
      startWeight: Number(document.getElementById('prof-start-weight').value),
      currentWeight: Number(document.getElementById('prof-current-weight').value),
      goalWeight: Number(document.getElementById('prof-goal-weight').value),
      startDate: document.getElementById('prof-start-date').value,
      medication: document.getElementById('prof-med').value.trim() || 'Mounjaro (tirzepatida)',
      dose: Number(document.getElementById('prof-dose').value),
      weekday: Number(document.getElementById('prof-weekday').value)
    };

    state.profile = updated;
    state.mounjaroConfig = {
      ...state.mounjaroConfig,
      startDate: updated.startDate,
      dose: updated.dose,
      weekday: updated.weekday
    };

    await dbPut(STORES.meta, { key: 'profile', value: updated });
    await dbPut(STORES.meta, { key: 'mounjaroConfig', value: state.mounjaroConfig });
    showToast('Perfil actualizado correctamente.');
    renderAll();
  }

  /* ==================== PANTALLA DE INICIO ==================== */
  function renderHome() {
    const name = state.profile?.name ? state.profile.name : 'María';
    document.getElementById('hero-greeting').textContent = `¡Hola, ${name}! ❤️ Cada pequeño paso cuenta.`;
    document.getElementById('hero-quote').textContent = MOTIVATIONAL_QUOTES[state.quoteIndex % MOTIVATIONAL_QUOTES.length];

    const m = computeWeightMetrics();
    const circumference = 2 * Math.PI * 50;
    const offset = circumference - (m.goalPct / 100) * circumference;
    document.getElementById('hero-ring-fill').style.strokeDashoffset = String(offset);
    document.getElementById('hero-goal-pct').textContent = `${formatNumES(m.goalPct, 0)}%`;

    const nextDate = computeNextScheduledInjectionISO();
    const lastInj = getLastInjection();
    const daysTreat = getTreatmentDays();

    document.getElementById('hero-next-dose').textContent = `${formatDateES(nextDate)} · ${formatNumES(state.mounjaroConfig.dose, 1)} mg`;
    document.getElementById('hero-last-dose').textContent = lastInj ? `${formatDateES(lastInj.date)} (${formatNumES(lastInj.dose, 1)} mg)` : 'Sin registros';
    document.getElementById('hero-days-treatment').textContent = `${daysTreat} ${daysTreat === 1 ? 'día' : 'días'}`;

    document.getElementById('kpi-current-weight').textContent = m.current !== null ? `${formatNumES(m.current, 1)} kg` : '-- kg';
    document.getElementById('kpi-weight-delta').textContent =
      m.weekDiff === null ? 'Sin comparativa semanal' : `${m.weekDiff <= 0 ? '' : '+'}${formatNumES(m.weekDiff, 1)} kg vs. semana ant.`;

    document.getElementById('kpi-start-weight').textContent = m.start !== null ? `${formatNumES(m.start, 1)} kg` : '-- kg';
    document.getElementById('kpi-goal-weight').textContent = m.goal !== null ? `${formatNumES(m.goal, 1)} kg` : '-- kg';
    document.getElementById('kpi-remaining-weight').textContent =
      m.remainingToGoal !== null ? `${formatNumES(Math.max(0, m.remainingToGoal), 1)} kg restantes` : '-- por recorrer';

    document.getElementById('kpi-lost-weight').textContent = `${m.lostKg >= 0 ? '' : '+'}${formatNumES(m.lostKg, 1)} kg`;
    document.getElementById('kpi-lost-pct').textContent = `${formatNumES(m.lostPct, 1)}% del peso inicial`;

    document.getElementById('kpi-bmi').textContent = m.bmi !== null ? formatNumES(m.bmi, 1) : '--';
    document.getElementById('kpi-bmi-tag').textContent = getBMICategory(m.bmi);

    // Resumen de la semana (últimos 7 días)
    const cutDate = new Date();
    cutDate.setDate(cutDate.getDate() - 6);
    const cutKey = getDayKey(cutDate);

    const weekSteps = state.activities
      .filter((a) => a.date >= cutKey)
      .reduce((acc, a) => acc + (Number(a.steps) || 0), 0);
    const weekInjections = state.injections.filter((i) => i.date >= cutKey).length;
    const todayWater = state.foodDays[todayISO()]?.waterGlasses || 0;

    document.getElementById('kpi-week-summary').textContent = `${weekSteps.toLocaleString('es-ES')} pasos`;
    document.getElementById('kpi-week-detail').textContent = `Hoy: ${todayWater} vasos agua · ${weekInjections} dosis (7d)`;

    renderHomeWeightChart();
  }

  function renderHomeWeightChart() {
    const emptyEl = document.getElementById('home-weight-empty');
    const wrapEl = document.getElementById('home-weight-chart-wrap');
    if (state.weights.length === 0) {
      emptyEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');

    const labels = state.weights.map((w) => formatDateES(w.date));
    const values = state.weights.map((w) => Number(w.weight));

    createOrUpdateLineChart('homeWeight', 'chart-home-weight', labels, [
      {
        label: 'Peso (kg)',
        data: values,
        borderColor: '#d946ef',
        backgroundColor: 'rgba(217, 70, 239, 0.16)',
        fill: true,
        tension: 0.35,
        pointRadius: 4,
        pointBackgroundColor: '#8b5cf6'
      }
    ]);
  }

  /* ==================== CONTROL DE PESO, MEDIDAS Y FOTOS ==================== */
  function renderWeightSection() {
    const m = computeWeightMetrics();
    document.getElementById('w-calc-bmi').textContent = m.bmi !== null ? formatNumES(m.bmi, 1) : '--';
    document.getElementById('w-calc-lost').textContent = `${formatNumES(m.lostKg, 1)} kg`;
    document.getElementById('w-calc-diff').textContent =
      m.weekDiff === null ? '--' : `${m.weekDiff <= 0 ? '' : '+'}${formatNumES(m.weekDiff, 1)} kg`;
    document.getElementById('w-calc-pct').textContent = `${formatNumES(m.lostPct, 1)}%`;
    document.getElementById('w-calc-goal').textContent = `${formatNumES(m.goalPct, 0)}%`;

    const listEl = document.getElementById('weight-history-list');
    if (state.weights.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><i data-lucide="scale"></i><p>No hay registros de peso todavía.</p></div>`;
      refreshIcons();
    } else {
      const desc = [...state.weights].reverse();
      listEl.innerHTML = desc
        .map((item) => {
          const itemBmi = calculateBMI(Number(item.weight), state.profile?.height);
          return `
            <div class="record-item">
              <div class="record-main">
                <div class="record-title">${formatNumES(item.weight, 1)} kg ${itemBmi ? `· IMC ${formatNumES(itemBmi, 1)}` : ''}</div>
                <div class="record-meta">${formatDateES(item.date)}</div>
                ${item.notes ? `<div class="record-note">${escapeHTML(item.notes)}</div>` : ''}
              </div>
              <div class="record-actions">
                <button type="button" class="mini-action-btn" onclick="window.__mounjaroApp.editWeight('${item.id}')" title="Editar">
                  <i data-lucide="pencil"></i>
                </button>
                <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteWeight('${item.id}')" title="Eliminar">
                  <i data-lucide="trash-2"></i>
                </button>
              </div>
            </div>
          `;
        })
        .join('');
      refreshIcons();
    }

    renderWeightFilteredChart();
    renderMeasuresSection();
    renderPhotosSection();
  }

  async function handleWeightSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById('weight-edit-id').value;
    const dateVal = document.getElementById('weight-date').value;
    const weightVal = Number(document.getElementById('weight-value').value);
    const notesVal = document.getElementById('weight-notes').value.trim();

    const record = {
      id: editId || uid('w'),
      date: dateVal,
      weight: weightVal,
      notes: notesVal
    };

    await dbPut(STORES.weights, record);
    state.weights = await dbGetAll(STORES.weights);
    state.weights.sort((a, b) => a.date.localeCompare(b.date));

    if (state.profile) {
      const latest = state.weights[state.weights.length - 1];
      state.profile = { ...state.profile, currentWeight: Number(latest.weight) };
      await dbPut(STORES.meta, { key: 'profile', value: state.profile });
    }

    resetWeightForm();
    showToast(editId ? 'Registro de peso actualizado.' : 'Peso guardado.');
    renderAll();
  }

  function resetWeightForm() {
    document.getElementById('weight-edit-id').value = '';
    document.getElementById('weight-date').value = todayISO();
    document.getElementById('weight-value').value = '';
    document.getElementById('weight-notes').value = '';
    document.getElementById('weight-form-title').textContent = 'Registrar peso';
    document.getElementById('weight-submit-label').textContent = 'Guardar registro de peso';
    document.getElementById('btn-cancel-edit-weight').classList.add('hidden');
  }

  function editWeight(id) {
    const found = state.weights.find((w) => w.id === id);
    if (!found) return;
    document.getElementById('weight-edit-id').value = found.id;
    document.getElementById('weight-date').value = found.date;
    document.getElementById('weight-value').value = found.weight;
    document.getElementById('weight-notes').value = found.notes || '';
    document.getElementById('weight-form-title').textContent = 'Editar registro de peso';
    document.getElementById('weight-submit-label').textContent = 'Actualizar peso';
    document.getElementById('btn-cancel-edit-weight').classList.remove('hidden');
    document.getElementById('form-weight').scrollIntoView({ behavior: 'smooth' });
  }

  function deleteWeight(id) {
    askConfirm('Eliminar peso', '¿Seguro que deseas eliminar este registro de peso?', async () => {
      await dbDelete(STORES.weights, id);
      state.weights = state.weights.filter((w) => w.id !== id);
      showToast('Registro de peso eliminado.');
      renderAll();
    });
  }

  function getFilteredWeights() {
    if (state.weightRange === 'all') return state.weights;
    const daysMap = { '7d': 7, '30d': 30, '90d': 90, '180d': 180, '365d': 365 };
    const days = daysMap[state.weightRange] || 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffKey = getDayKey(cutoff);
    return state.weights.filter((w) => w.date >= cutoffKey);
  }

  function renderWeightFilteredChart() {
    const list = getFilteredWeights();
    const emptyEl = document.getElementById('weight-chart-empty');
    const wrapEl = document.getElementById('weight-chart-wrap');
    if (list.length === 0) {
      emptyEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');

    createOrUpdateLineChart(
      'weightFiltered',
      'chart-weight-filtered',
      list.map((w) => formatDateES(w.date)),
      [
        {
          label: 'Peso (kg)',
          data: list.map((w) => Number(w.weight)),
          borderColor: '#ec4899',
          backgroundColor: 'rgba(236, 72, 153, 0.14)',
          fill: true,
          tension: 0.3,
          pointRadius: 4
        }
      ]
    );
  }

  async function handleMeasuresSubmit(e) {
    e.preventDefault();
    const entry = {
      id: uid('m'),
      date: document.getElementById('measure-date').value,
      waist: valOrNull('measure-waist'),
      hip: valOrNull('measure-hip'),
      chest: valOrNull('measure-chest'),
      arm: valOrNull('measure-arm'),
      thigh: valOrNull('measure-thigh')
    };

    if (
      entry.waist === null &&
      entry.hip === null &&
      entry.chest === null &&
      entry.arm === null &&
      entry.thigh === null
    ) {
      showToast('Introduce al menos una medida en centímetros.');
      return;
    }

    await dbPut(STORES.measures, entry);
    state.measures = await dbGetAll(STORES.measures);
    state.measures.sort((a, b) => a.date.localeCompare(b.date));
    document.getElementById('form-measures').reset();
    document.getElementById('measure-date').value = todayISO();
    showToast('Medidas guardadas.');
    renderMeasuresSection();
  }

  function valOrNull(id) {
    const v = document.getElementById(id).value;
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  }

  function renderMeasuresSection() {
    const listEl = document.getElementById('measures-history-list');
    const emptyChart = document.getElementById('measures-chart-empty');
    const wrapChart = document.getElementById('measures-chart-wrap');

    if (state.measures.length === 0) {
      emptyChart.classList.remove('hidden');
      wrapChart.classList.add('hidden');
      listEl.innerHTML = `<div class="empty-state"><i data-lucide="ruler"></i><p>Sin medidas registradas todavía.</p></div>`;
      refreshIcons();
      return;
    }

    emptyChart.classList.add('hidden');
    wrapChart.classList.remove('hidden');
    renderMeasuresChart();

    listEl.innerHTML = [...state.measures]
      .reverse()
      .map((m) => {
        const parts = [];
        if (m.waist !== null) parts.push(`Cintura: ${m.waist} cm`);
        if (m.hip !== null) parts.push(`Cadera: ${m.hip} cm`);
        if (m.chest !== null) parts.push(`Pecho: ${m.chest} cm`);
        if (m.arm !== null) parts.push(`Brazo: ${m.arm} cm`);
        if (m.thigh !== null) parts.push(`Muslo: ${m.thigh} cm`);
        return `
          <div class="record-item">
            <div class="record-main">
              <div class="record-title">${formatDateES(m.date)}</div>
              <div class="record-note">${parts.join(' · ')}</div>
            </div>
            <div class="record-actions">
              <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteMeasure('${m.id}')" title="Eliminar">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
          </div>
        `;
      })
      .join('');
    refreshIcons();
  }

  function renderMeasuresChart() {
    if (state.measures.length === 0) return;
    const labels = state.measures.map((m) => formatDateES(m.date));
    const datasets = [
      { label: 'Cintura', data: state.measures.map((m) => m.waist), borderColor: '#ec4899', tension: 0.3 },
      { label: 'Cadera', data: state.measures.map((m) => m.hip), borderColor: '#8b5cf6', tension: 0.3 },
      { label: 'Pecho', data: state.measures.map((m) => m.chest), borderColor: '#d946ef', tension: 0.3 },
      { label: 'Brazo', data: state.measures.map((m) => m.arm), borderColor: '#f472b6', tension: 0.3 },
      { label: 'Muslo', data: state.measures.map((m) => m.thigh), borderColor: '#6d28d9', tension: 0.3 }
    ];
    createOrUpdateLineChart('measures', 'chart-measures', labels, datasets);
  }

  async function deleteMeasure(id) {
    askConfirm('Eliminar medida', '¿Eliminar este registro de medidas corporales?', async () => {
      await dbDelete(STORES.measures, id);
      state.measures = state.measures.filter((m) => m.id !== id);
      showToast('Medida eliminada.');
      renderMeasuresSection();
    });
  }

  function compressImageToDataURL(file, maxWidth = 900, quality = 0.78) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const img = new Image();
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = ev.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function handlePhotoSubmit(e) {
    e.preventDefault();
    const fileInput = document.getElementById('photo-file');
    const file = fileInput.files?.[0];
    if (!file) return;

    try {
      const dataUrl = await compressImageToDataURL(file);
      const photoRecord = {
        id: uid('p'),
        stage: document.getElementById('photo-stage').value,
        date: document.getElementById('photo-date').value,
        note: document.getElementById('photo-note').value.trim(),
        dataUrl
      };
      await dbPut(STORES.photos, photoRecord);
      state.photos = await dbGetAll(STORES.photos);
      state.photos.sort((a, b) => b.date.localeCompare(a.date));
      document.getElementById('form-photo').reset();
      document.getElementById('photo-date').value = todayISO();
      showToast('Fotografía guardada localmente.');
      renderPhotosSection();
    } catch {
      showToast('No se pudo procesar la imagen.');
    }
  }

  function renderPhotosSection() {
    const gridEl = document.getElementById('photo-gallery-grid');
    const cmpEmpty = document.getElementById('photo-compare-empty');
    const cmpBox = document.getElementById('photo-compare-box');

    if (state.photos.length === 0) {
      gridEl.innerHTML = `<div class="empty-state" style="grid-column:1/-1"><i data-lucide="camera"></i><p>No hay fotografías guardadas todavía.</p></div>`;
      cmpEmpty.classList.remove('hidden');
      cmpBox.classList.add('hidden');
      refreshIcons();
      return;
    }

    gridEl.innerHTML = state.photos
      .map(
        (p) => `
          <div class="photo-tile">
            <img src="${p.dataUrl}" alt="${escapeHTML(p.stage)} ${escapeHTML(p.date)}" loading="lazy" />
            <div class="photo-tile-body">
              <strong>${escapeHTML(p.stage)} · ${formatDateES(p.date)}</strong>
              ${p.note ? `<span>${escapeHTML(p.note)}</span>` : ''}
              <button type="button" class="btn-ghost btn-sm" onclick="window.__mounjaroApp.deletePhoto('${p.id}')">Eliminar</button>
            </div>
          </div>
        `
      )
      .join('');

    if (state.photos.length >= 2) {
      cmpEmpty.classList.add('hidden');
      cmpBox.classList.remove('hidden');

      const selA = document.getElementById('compare-photo-a');
      const selB = document.getElementById('compare-photo-b');
      const prevA = selA.value;
      const prevB = selB.value;

      const optionsHTML = state.photos
        .map((p) => `<option value="${p.id}">${escapeHTML(p.stage)} (${formatDateES(p.date)})</option>`)
        .join('');
      selA.innerHTML = optionsHTML;
      selB.innerHTML = optionsHTML;

      selA.value = state.photos.some((p) => p.id === prevA) ? prevA : state.photos[state.photos.length - 1].id;
      selB.value = state.photos.some((p) => p.id === prevB) ? prevB : state.photos[0].id;
      updateComparisonPreviews();
    } else {
      cmpEmpty.classList.remove('hidden');
      cmpBox.classList.add('hidden');
    }
  }

  function updateComparisonPreviews() {
    const idA = document.getElementById('compare-photo-a').value;
    const idB = document.getElementById('compare-photo-b').value;
    const pA = state.photos.find((p) => p.id === idA);
    const pB = state.photos.find((p) => p.id === idB);

    if (pA) {
      document.getElementById('compare-preview-a').innerHTML = `
        <img src="${pA.dataUrl}" alt="Foto A" />
        <figcaption>${escapeHTML(pA.stage)} · ${formatDateES(pA.date)}</figcaption>
      `;
    }
    if (pB) {
      document.getElementById('compare-preview-b').innerHTML = `
        <img src="${pB.dataUrl}" alt="Foto B" />
        <figcaption>${escapeHTML(pB.stage)} · ${formatDateES(pB.date)}</figcaption>
      `;
    }
  }

  function deletePhoto(id) {
    askConfirm('Eliminar fotografía', '¿Eliminar esta foto de tu galería local?', async () => {
      await dbDelete(STORES.photos, id);
      state.photos = state.photos.filter((p) => p.id !== id);
      showToast('Fotografía eliminada.');
      renderPhotosSection();
    });
  }

  /* ==================== MOUNJARO (TIRZEPATIDA) ==================== */
  function populateMounjaroConfigForm() {
    const cfg = state.mounjaroConfig;
    document.getElementById('mj-start-date').value = cfg.startDate || todayISO();
    document.getElementById('mj-weekday').value = String(cfg.weekday ?? 1);
    document.getElementById('mj-time').value = cfg.time || '09:00';
    document.getElementById('mj-dose').value = cfg.dose ?? 2.5;
    document.getElementById('mj-frequency').value = String(cfg.frequency ?? 7);
    document.getElementById('mj-pen').value = cfg.pen || '';
    document.getElementById('mj-notes').value = cfg.notes || '';
    document.getElementById('mj-reminder-enabled').checked = Boolean(cfg.reminderEnabled);

    document.getElementById('mounjaro-config-summary').textContent =
      `Dosis prescrita: ${formatNumES(cfg.dose, 1)} mg · ${WEEKDAY_NAMES[Number(cfg.weekday ?? 1)]} a las ${cfg.time || '09:00'}`;
  }

  async function handleMounjaroConfigSubmit(e) {
    e.preventDefault();
    state.mounjaroConfig = {
      ...state.mounjaroConfig,
      startDate: document.getElementById('mj-start-date').value,
      weekday: Number(document.getElementById('mj-weekday').value),
      time: document.getElementById('mj-time').value,
      dose: Number(document.getElementById('mj-dose').value),
      frequency: Number(document.getElementById('mj-frequency').value),
      pen: document.getElementById('mj-pen').value.trim(),
      notes: document.getElementById('mj-notes').value.trim(),
      reminderEnabled: document.getElementById('mj-reminder-enabled').checked
    };

    if (state.profile) {
      state.profile = {
        ...state.profile,
        dose: state.mounjaroConfig.dose,
        weekday: state.mounjaroConfig.weekday,
        startDate: state.mounjaroConfig.startDate
      };
      await dbPut(STORES.meta, { key: 'profile', value: state.profile });
    }

    await dbPut(STORES.meta, { key: 'mounjaroConfig', value: state.mounjaroConfig });
    showToast('Configuración de Mounjaro (tirzepatida) guardada.');
    renderAll();
  }

  function renderMounjaroSection() {
    populateMounjaroConfigForm();

    const last = getLastInjection();
    const subEl = document.getElementById('mounjaro-since-last');
    if (last) {
      const lastDt = new Date(`${last.date}T${last.time || '09:00'}`);
      const diffHours = Math.max(0, Math.floor((Date.now() - lastDt.getTime()) / (1000 * 60 * 60)));
      const days = Math.floor(diffHours / 24);
      const remHours = diffHours % 24;
      subEl.textContent = `Última administración: ${formatDateES(last.date)} a las ${last.time || '--:--'} (hace ${days}d ${remHours}h)`;
    } else {
      subEl.textContent = 'Última administración: sin registrar todavía';
    }

    renderMounjaroCalendar();
    renderInjectionSitesRotation();
    renderInjectionsHistory();
    checkVisualReminderIfDue();
  }

  function renderMounjaroCalendar() {
    const gridEl = document.getElementById('mounjaro-calendar-grid');
    const labelEl = document.getElementById('cal-period-label');
    const todayStr = todayISO();

    const doneMap = new Map();
    state.injections.forEach((inj) => {
      if (!doneMap.has(inj.date)) doneMap.set(inj.date, []);
      doneMap.get(inj.date).push(inj);
    });

    let startRange;
    let endRange;
    let cells = [];

    if (state.calMode === 'week') {
      const base = new Date(state.calCursor);
      const dayOfWeek = base.getDay();
      const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
      startRange = new Date(base.getFullYear(), base.getMonth(), base.getDate() + diffToMonday);
      endRange = new Date(startRange.getFullYear(), startRange.getMonth(), startRange.getDate() + 6);
      labelEl.textContent = `Semana del ${formatDateES(getDayKey(startRange))} al ${formatDateES(getDayKey(endRange))}`;

      const scheduled = getScheduledDatesSet(startRange, endRange);
      for (let i = 0; i < 7; i++) {
        const d = new Date(startRange.getFullYear(), startRange.getMonth(), startRange.getDate() + i);
        cells.push({ dateObj: d, inMonth: true, scheduled });
      }
    } else {
      const y = state.calCursor.getFullYear();
      const m = state.calCursor.getMonth();
      const firstOfMonth = new Date(y, m, 1);
      const lastOfMonth = new Date(y, m + 1, 0);
      const offsetStart = firstOfMonth.getDay() === 0 ? 6 : firstOfMonth.getDay() - 1;
      startRange = new Date(y, m, 1 - offsetStart);
      endRange = new Date(y, m + 1, 6);
      labelEl.textContent = firstOfMonth.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });

      const scheduled = getScheduledDatesSet(startRange, endRange);
      const totalCells = Math.ceil((offsetStart + lastOfMonth.getDate()) / 7) * 7;
      for (let i = 0; i < totalCells; i++) {
        const d = new Date(startRange.getFullYear(), startRange.getMonth(), startRange.getDate() + i);
        cells.push({ dateObj: d, inMonth: d.getMonth() === m, scheduled });
      }
    }

    gridEl.innerHTML = cells
      .map(({ dateObj, inMonth, scheduled }) => {
        const key = getDayKey(dateObj);
        const isToday = key === todayStr;
        const doneList = doneMap.get(key);
        const isPlannedDate = scheduled.has(key);

        let statusClass = '';
        let badgeText = '';

        if (doneList && doneList.length > 0) {
          statusClass = 'is-done';
          badgeText = `${formatNumES(doneList[0].dose, 1)} mg · ${doneList[0].site}`;
        } else if (isPlannedDate && key <= todayStr) {
          statusClass = 'is-pending';
          badgeText = 'Pendiente';
        } else if (isPlannedDate && key > todayStr) {
          statusClass = 'is-planned';
          badgeText = `Prevista (${formatNumES(state.mounjaroConfig.dose, 1)} mg)`;
        }

        const dayLabel = dateObj.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' });
        return `
          <div class="cal-day-cell ${inMonth ? '' : 'muted'} ${isToday ? 'today' : ''} ${statusClass}">
            <span>${escapeHTML(dayLabel)}</span>
            ${badgeText ? `<span class="cal-badge">${escapeHTML(badgeText)}</span>` : ''}
          </div>
        `;
      })
      .join('');
  }

  function renderInjectionSitesRotation() {
    const container = document.getElementById('injection-sites-summary');
    const lastBySite = new Map();

    state.injections.forEach((inj) => {
      if (!lastBySite.has(inj.site)) {
        lastBySite.set(inj.site, inj);
      }
    });

    container.innerHTML = INJECTION_SITES.map((siteName) => {
      const rec = lastBySite.get(siteName);
      return `
        <div class="site-card">
          <strong>${escapeHTML(siteName)}</strong>
          <span>${rec ? `Última vez: ${formatDateES(rec.date)} (${formatNumES(rec.dose, 1)} mg)` : 'Sin registros previos'}</span>
        </div>
      `;
    }).join('');

    INJECTION_SITES.forEach((siteName) => {
      const el = document.getElementById(`site-last-${siteName}`);
      if (el) {
        const rec = lastBySite.get(siteName);
        el.textContent = rec ? `Última: ${formatDateES(rec.date)}` : 'Sin uso previo';
      }
    });
  }

  function renderInjectionsHistory() {
    const listEl = document.getElementById('injections-history-list');
    if (state.injections.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><i data-lucide="syringe"></i><p>No has registrado inyecciones todavía.</p></div>`;
      refreshIcons();
      return;
    }

    listEl.innerHTML = state.injections
      .map(
        (inj) => `
          <div class="record-item">
            <div class="record-main">
              <div class="record-title">Mounjaro (tirzepatida) · ${formatNumES(inj.dose, 1)} mg</div>
              <div class="record-meta">${formatDateES(inj.date)} a las ${escapeHTML(inj.time || '--:--')} · Zona: <strong>${escapeHTML(inj.site)}</strong></div>
              ${inj.symptoms ? `<div class="record-note">Síntomas posteriores: ${escapeHTML(inj.symptoms)}</div>` : ''}
              ${inj.notes ? `<div class="record-note">${escapeHTML(inj.notes)}</div>` : ''}
            </div>
            <div class="record-actions">
              <button type="button" class="mini-action-btn" onclick="window.__mounjaroApp.editInjection('${inj.id}')" title="Editar">
                <i data-lucide="pencil"></i>
              </button>
              <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteInjection('${inj.id}')" title="Eliminar">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
          </div>
        `
      )
      .join('');
    refreshIcons();
  }

  function openInjectionModal(editRecord = null) {
    renderInjectionSitesRotation();
    const modal = document.getElementById('modal-injection');
    if (editRecord) {
      document.getElementById('inj-modal-title').textContent = 'Editar inyección · Mounjaro (tirzepatida)';
      document.getElementById('inj-edit-id').value = editRecord.id;
      document.getElementById('inj-date').value = editRecord.date;
      document.getElementById('inj-time').value = editRecord.time || nowTimeHM();
      document.getElementById('inj-dose').value = editRecord.dose;
      document.getElementById('inj-symptoms').value = editRecord.symptoms || '';
      document.getElementById('inj-notes').value = editRecord.notes || '';
      selectInjectionSite(editRecord.site || 'Abdomen');
    } else {
      document.getElementById('inj-modal-title').textContent = 'Registrar inyección · Mounjaro (tirzepatida)';
      document.getElementById('inj-edit-id').value = '';
      document.getElementById('inj-date').value = todayISO();
      document.getElementById('inj-time').value = nowTimeHM();
      document.getElementById('inj-dose').value = state.mounjaroConfig.dose ?? 2.5;
      document.getElementById('inj-symptoms').value = '';
      document.getElementById('inj-notes').value = '';
      selectInjectionSite(suggestNextSite());
    }
    modal.classList.remove('hidden');
    refreshIcons();
  }

  function suggestNextSite() {
    if (state.injections.length === 0) return 'Abdomen';
    const lastSite = state.injections[0].site;
    const idx = INJECTION_SITES.indexOf(lastSite);
    return INJECTION_SITES[(idx + 1) % INJECTION_SITES.length];
  }

  function selectInjectionSite(siteName) {
    document.getElementById('inj-site').value = siteName;
    document.querySelectorAll('.site-choice').forEach((btn) => {
      btn.classList.toggle('selected', btn.dataset.site === siteName);
    });
  }

  function closeInjectionModal() {
    document.getElementById('modal-injection').classList.add('hidden');
  }

  async function handleInjectionSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById('inj-edit-id').value;
    const record = {
      id: editId || uid('inj'),
      date: document.getElementById('inj-date').value,
      time: document.getElementById('inj-time').value,
      dose: Number(document.getElementById('inj-dose').value),
      site: document.getElementById('inj-site').value || 'Abdomen',
      symptoms: document.getElementById('inj-symptoms').value.trim(),
      notes: document.getElementById('inj-notes').value.trim()
    };

    await dbPut(STORES.injections, record);
    state.injections = await dbGetAll(STORES.injections);
    state.injections.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));

    closeInjectionModal();
    showToast(editId ? 'Inyección actualizada.' : 'Inyección registrada.');
    renderAll();
  }

  function editInjection(id) {
    const found = state.injections.find((i) => i.id === id);
    if (found) openInjectionModal(found);
  }

  function deleteInjection(id) {
    askConfirm('Eliminar inyección', '¿Seguro que deseas eliminar este registro de administración?', async () => {
      await dbDelete(STORES.injections, id);
      state.injections = state.injections.filter((i) => i.id !== id);
      showToast('Inyección eliminada.');
      renderAll();
    });
  }

  function checkVisualReminderIfDue() {
    const cfg = state.mounjaroConfig;
    if (!cfg.reminderEnabled) return;
    const now = new Date();
    const todayStr = todayISO();
    const alreadyDoneToday = state.injections.some((i) => i.date === todayStr);
    if (alreadyDoneToday) return;

    const isScheduledDay = now.getDay() === Number(cfg.weekday);
    const notifKey = `${todayStr}_${cfg.time || '09:00'}`;
    if (isScheduledDay && state.mounjaroConfig.lastNotifiedKey !== notifKey) {
      state.mounjaroConfig.lastNotifiedKey = notifKey;
      dbPut(STORES.meta, { key: 'mounjaroConfig', value: state.mounjaroConfig });
      showToast(`Recordatorio visual: hoy es tu día programado para Mounjaro (${formatNumES(cfg.dose, 1)} mg).`);
    }
  }

  /* ==================== ALIMENTACIÓN Y MENÚ SEMANAL ==================== */
  function ensureFoodDay(dateKey) {
    if (!state.foodDays[dateKey]) {
      state.foodDays[dateKey] = {
        dateKey,
        waterGlasses: 0,
        meals: {
          breakfast: [],
          midmorning: [],
          lunch: [],
          snack: [],
          dinner: []
        }
      };
    }
    return state.foodDays[dateKey];
  }

  function computeDayNutritionTotals(dayObj) {
    let calories = 0;
    let protein = 0;
    let carbs = 0;
    let fat = 0;
    let grams = 0;

    MEAL_SLOTS.forEach((slot) => {
      const list = dayObj.meals?.[slot.key] || [];
      list.forEach((item) => {
        calories += Number(item.calories) || 0;
        protein += Number(item.protein) || 0;
        carbs += Number(item.carbs) || 0;
        fat += Number(item.fat) || 0;
        grams += Number(item.grams) || 0;
      });
    });

    return { calories, protein, carbs, fat, grams };
  }

  function renderFoodSection() {
    document.getElementById('target-calories').value = state.nutritionTargets.calories;
    document.getElementById('target-protein').value = state.nutritionTargets.protein;
    document.getElementById('target-water').value = state.nutritionTargets.waterGlasses;

    renderSevenDaySelector();

    const dayObj = ensureFoodDay(state.selectedFoodDayKey);
    const totals = computeDayNutritionTotals(dayObj);
    const targets = state.nutritionTargets;

    document.getElementById('food-day-totals-label').textContent =
      `Día seleccionado: ${formatDateES(state.selectedFoodDayKey)} · ${formatNumES(totals.grams, 0)} g totales`;

    const calPct = Math.min(100, (totals.calories / Math.max(1, targets.calories)) * 100);
    const proPct = Math.min(100, (totals.protein / Math.max(1, targets.protein)) * 100);
    const carbPct = Math.min(100, (totals.carbs / 250) * 100);
    const fatPct = Math.min(100, (totals.fat / 80) * 100);

    document.getElementById('macro-cal-text').textContent =
      `${formatNumES(totals.calories, 0)} / ${formatNumES(targets.calories, 0)} kcal`;
    document.getElementById('macro-cal-bar').style.width = `${calPct}%`;

    document.getElementById('macro-pro-text').textContent =
      `${formatNumES(totals.protein, 1)} / ${formatNumES(targets.protein, 0)} g`;
    document.getElementById('macro-pro-bar').style.width = `${proPct}%`;

    document.getElementById('macro-carb-text').textContent = `${formatNumES(totals.carbs, 1)} g`;
    document.getElementById('macro-carb-bar').style.width = `${carbPct}%`;

    document.getElementById('macro-fat-text').textContent = `${formatNumES(totals.fat, 1)} g`;
    document.getElementById('macro-fat-bar').style.width = `${fatPct}%`;

    const glasses = Number(dayObj.waterGlasses) || 0;
    const waterGoal = Number(targets.waterGlasses) || 8;
    document.getElementById('water-count-badge').textContent = String(glasses);
    document.getElementById('water-progress-text').textContent =
      `${glasses} de ${waterGoal} vasos (${glasses * 250} ml)`;

    const mealsContainer = document.getElementById('meals-container');
    mealsContainer.innerHTML = MEAL_SLOTS.map((slot) => {
      const items = dayObj.meals?.[slot.key] || [];
      const mCal = items.reduce((s, x) => s + (Number(x.calories) || 0), 0);
      const mPro = items.reduce((s, x) => s + (Number(x.protein) || 0), 0);

      const itemsHTML =
        items.length === 0
          ? `<div class="record-meta">Sin alimentos registrados en ${slot.label.toLowerCase()}.</div>`
          : items
              .map(
                (it) => `
                  <div class="food-row-item">
                    <div>
                      <strong>${escapeHTML(it.name)}</strong>
                      <div class="record-meta">${formatNumES(it.grams, 0)} g · ${formatNumES(it.calories, 0)} kcal · P: ${formatNumES(it.protein, 1)}g · HC: ${formatNumES(it.carbs, 1)}g · G: ${formatNumES(it.fat, 1)}g</div>
                    </div>
                    <div class="record-actions">
                      <button type="button" class="mini-action-btn" onclick="window.__mounjaroApp.editFoodItem('${state.selectedFoodDayKey}','${slot.key}','${it.id}')" title="Editar">
                        <i data-lucide="pencil"></i>
                      </button>
                      <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteFoodItem('${state.selectedFoodDayKey}','${slot.key}','${it.id}')" title="Eliminar">
                        <i data-lucide="trash-2"></i>
                      </button>
                    </div>
                  </div>
                `
              )
              .join('');

      return `
        <div class="meal-block">
          <div class="meal-block-header">
            <div>
              <span class="meal-block-title">${slot.label}</span>
              <div class="meal-block-macros">${formatNumES(mCal, 0)} kcal · ${formatNumES(mPro, 1)} g proteína</div>
            </div>
            <button type="button" class="btn-soft-sm" onclick="window.__mounjaroApp.openFoodModal('${state.selectedFoodDayKey}','${slot.key}')">
              <i data-lucide="plus"></i>
              <span>Añadir</span>
            </button>
          </div>
          ${itemsHTML}
        </div>
      `;
    }).join('');

    renderFavoriteMenus();
    refreshIcons();
  }

  function renderSevenDaySelector() {
    const scroller = document.getElementById('week-days-tabs');
    const now = new Date();
    const dayOfWeek = now.getDay();
    const diffMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffMonday);

    const buttons = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = getDayKey(d);
      const label = `${WEEKDAY_NAMES[d.getDay()].slice(0, 3)} ${d.getDate()}`;
      const active = key === state.selectedFoodDayKey ? 'active' : '';
      buttons.push(`<button type="button" class="day-chip-btn ${active}" data-food-day="${key}">${label}</button>`);
    }
    scroller.innerHTML = buttons.join('');

    scroller.querySelectorAll('.day-chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedFoodDayKey = btn.dataset.foodDay;
        renderFoodSection();
      });
    });
  }

  async function changeWaterGlasses(delta) {
    const dayObj = ensureFoodDay(state.selectedFoodDayKey);
    dayObj.waterGlasses = Math.max(0, (Number(dayObj.waterGlasses) || 0) + delta);
    await dbPut(STORES.foodDays, dayObj);
    renderFoodSection();
  }

  function openFoodModal(dayKey, mealKey, editItem = null) {
    document.getElementById('food-day-key').value = dayKey;
    document.getElementById('food-meal-key').value = mealKey;
    const slotLabel = MEAL_SLOTS.find((m) => m.key === mealKey)?.label || 'Comida';

    if (editItem) {
      document.getElementById('food-modal-title').textContent = `Editar alimento · ${slotLabel}`;
      document.getElementById('food-edit-id').value = editItem.id;
      document.getElementById('food-name').value = editItem.name;
      document.getElementById('food-grams').value = editItem.grams;
      document.getElementById('food-calories').value = editItem.calories;
      document.getElementById('food-protein').value = editItem.protein;
      document.getElementById('food-carbs').value = editItem.carbs;
      document.getElementById('food-fat').value = editItem.fat;
    } else {
      document.getElementById('food-modal-title').textContent = `Añadir a ${slotLabel}`;
      document.getElementById('food-edit-id').value = '';
      document.getElementById('form-food-item').reset();
      document.getElementById('food-day-key').value = dayKey;
      document.getElementById('food-meal-key').value = mealKey;
      document.getElementById('food-grams').value = 150;
    }
    document.getElementById('modal-food').classList.remove('hidden');
    refreshIcons();
  }

  function closeFoodModal() {
    document.getElementById('modal-food').classList.add('hidden');
  }

  async function handleFoodItemSubmit(e) {
    e.preventDefault();
    const dayKey = document.getElementById('food-day-key').value;
    const mealKey = document.getElementById('food-meal-key').value;
    const editId = document.getElementById('food-edit-id').value;

    const dayObj = ensureFoodDay(dayKey);
    if (!dayObj.meals[mealKey]) dayObj.meals[mealKey] = [];

    const itemPayload = {
      id: editId || uid('f'),
      name: document.getElementById('food-name').value.trim(),
      grams: Number(document.getElementById('food-grams').value) || 0,
      calories: Number(document.getElementById('food-calories').value) || 0,
      protein: Number(document.getElementById('food-protein').value) || 0,
      carbs: Number(document.getElementById('food-carbs').value) || 0,
      fat: Number(document.getElementById('food-fat').value) || 0
    };

    if (editId) {
      dayObj.meals[mealKey] = dayObj.meals[mealKey].map((x) => (x.id === editId ? itemPayload : x));
    } else {
      dayObj.meals[mealKey].push(itemPayload);
    }

    await dbPut(STORES.foodDays, dayObj);
    closeFoodModal();
    showToast(editId ? 'Alimento actualizado.' : 'Alimento añadido.');
    renderFoodSection();
  }

  function editFoodItem(dayKey, mealKey, itemId) {
    const dayObj = ensureFoodDay(dayKey);
    const found = (dayObj.meals[mealKey] || []).find((x) => x.id === itemId);
    if (found) openFoodModal(dayKey, mealKey, found);
  }

  function deleteFoodItem(dayKey, mealKey, itemId) {
    askConfirm('Eliminar alimento', '¿Quitar este alimento de la comida?', async () => {
      const dayObj = ensureFoodDay(dayKey);
      dayObj.meals[mealKey] = (dayObj.meals[mealKey] || []).filter((x) => x.id !== itemId);
      await dbPut(STORES.foodDays, dayObj);
      showToast('Alimento eliminado.');
      renderFoodSection();
    });
  }

  async function saveCurrentDayAsFavoriteMenu() {
    const dayObj = ensureFoodDay(state.selectedFoodDayKey);
    const totals = computeDayNutritionTotals(dayObj);
    const fav = {
      id: uid('fav'),
      title: `Menú ${formatDateES(state.selectedFoodDayKey)} (${formatNumES(totals.calories, 0)} kcal · ${formatNumES(totals.protein, 0)}g P)`,
      meals: JSON.parse(JSON.stringify(dayObj.meals))
    };
    await dbPut(STORES.favoriteMenus, fav);
    state.favoriteMenus.push(fav);
    showToast('Menú guardado en favoritos.');
    renderFavoriteMenus();
  }

  function renderFavoriteMenus() {
    const listEl = document.getElementById('favorite-menus-list');
    if (state.favoriteMenus.length === 0) {
      listEl.innerHTML = `<div class="empty-state"><i data-lucide="bookmark"></i><p>Guarda un día del planificador como menú favorito para reutilizarlo.</p></div>`;
      refreshIcons();
      return;
    }

    listEl.innerHTML = state.favoriteMenus
      .map(
        (fav) => `
          <div class="record-item">
            <div class="record-main">
              <div class="record-title">${escapeHTML(fav.title)}</div>
            </div>
            <div class="record-actions">
              <button type="button" class="btn-soft-sm" onclick="window.__mounjaroApp.applyFavoriteMenu('${fav.id}')">Aplicar al día</button>
              <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteFavoriteMenu('${fav.id}')" title="Eliminar">
                <i data-lucide="trash-2"></i>
              </button>
            </div>
          </div>
        `
      )
      .join('');
    refreshIcons();
  }

  async function applyFavoriteMenu(favId) {
    const fav = state.favoriteMenus.find((f) => f.id === favId);
    if (!fav) return;
    const dayObj = ensureFoodDay(state.selectedFoodDayKey);
    dayObj.meals = JSON.parse(JSON.stringify(fav.meals));
    await dbPut(STORES.foodDays, dayObj);
    showToast('Menú favorito aplicado al día seleccionado.');
    renderFoodSection();
  }

  function deleteFavoriteMenu(favId) {
    askConfirm('Eliminar menú favorito', '¿Eliminar este menú favorito guardado?', async () => {
      await dbDelete(STORES.favoriteMenus, favId);
      state.favoriteMenus = state.favoriteMenus.filter((f) => f.id !== favId);
      showToast('Menú favorito eliminado.');
      renderFavoriteMenus();
    });
  }

  function renderShoppingList() {
    const card = document.getElementById('shopping-list-card');
    const itemsEl = document.getElementById('shopping-list-items');
    card.classList.remove('hidden');

    const now = new Date();
    const dayOfWeek = now.getDay();
    const diffMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffMonday);

    const aggregated = new Map();
    for (let i = 0; i < 7; i++) {
      const d = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      const key = getDayKey(d);
      const dayObj = state.foodDays[key];
      if (!dayObj || !dayObj.meals) continue;

      MEAL_SLOTS.forEach((slot) => {
        (dayObj.meals[slot.key] || []).forEach((item) => {
          const cleanName = (item.name || '').trim();
          if (!cleanName) return;
          const normKey = cleanName.toLowerCase();
          const prev = aggregated.get(normKey) || { name: cleanName, grams: 0 };
          prev.grams += Number(item.grams) || 0;
          aggregated.set(normKey, prev);
        });
      });
    }

    if (aggregated.size === 0) {
      itemsEl.innerHTML = `<div class="empty-state"><p>Añade alimentos a los días de la semana para generar tu lista de la compra.</p></div>`;
      return;
    }

    itemsEl.innerHTML = Array.from(aggregated.values())
      .sort((a, b) => a.name.localeCompare(b.name, 'es'))
      .map(
        (entry) => `
          <label class="shopping-item">
            <span class="checkbox-row" style="margin:0">
              <input type="checkbox" />
              <span>${escapeHTML(entry.name)}</span>
            </span>
            <strong>${formatNumES(entry.grams, 0)} g</strong>
          </label>
        `
      )
      .join('');
    card.scrollIntoView({ behavior: 'smooth' });
  }

  /* ==================== SÍNTOMAS Y ACTIVIDAD FÍSICA ==================== */
  async function handleSymptomSubmit(e) {
    e.preventDefault();
    const editId = document.getElementById('symptom-edit-id').value;
    const record = {
      id: editId || uid('s'),
      type: document.getElementById('symptom-type').value,
      intensity: Number(document.getElementById('symptom-intensity').value),
      date: document.getElementById('symptom-date').value,
      time: document.getElementById('symptom-time').value,
      duration: document.getElementById('symptom-duration').value.trim(),
      notes: document.getElementById('symptom-notes').value.trim()
    };

    await dbPut(STORES.symptoms, record);
    state.symptoms = await dbGetAll(STORES.symptoms);
    state.symptoms.sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`));
    resetSymptomForm();
    showToast(editId ? 'Síntoma actualizado.' : 'Síntoma registrado.');
    renderHealthSection();
  }

  function resetSymptomForm() {
    document.getElementById('symptom-edit-id').value = '';
    document.getElementById('symptom-intensity').value = 5;
    document.getElementById('symptom-intensity-label').textContent = '5';
    document.getElementById('symptom-date').value = todayISO();
    document.getElementById('symptom-time').value = nowTimeHM();
    document.getElementById('symptom-duration').value = '';
    document.getElementById('symptom-notes').value = '';
    document.getElementById('symptom-form-title').textContent = 'Registrar síntoma';
    document.getElementById('symptom-submit-label').textContent = 'Guardar registro de síntoma';
    document.getElementById('btn-cancel-edit-symptom').classList.add('hidden');
  }

  function editSymptom(id) {
    const found = state.symptoms.find((s) => s.id === id);
    if (!found) return;
    document.getElementById('symptom-edit-id').value = found.id;
    document.getElementById('symptom-type').value = found.type;
    document.getElementById('symptom-intensity').value = found.intensity;
    document.getElementById('symptom-intensity-label').textContent = String(found.intensity);
    document.getElementById('symptom-date').value = found.date;
    document.getElementById('symptom-time').value = found.time || nowTimeHM();
    document.getElementById('symptom-duration').value = found.duration || '';
    document.getElementById('symptom-notes').value = found.notes || '';
    document.getElementById('symptom-form-title').textContent = 'Editar síntoma';
    document.getElementById('symptom-submit-label').textContent = 'Actualizar síntoma';
    document.getElementById('btn-cancel-edit-symptom').classList.remove('hidden');
  }

  function deleteSymptom(id) {
    askConfirm('Eliminar síntoma', '¿Eliminar este registro de síntoma?', async () => {
      await dbDelete(STORES.symptoms, id);
      state.symptoms = state.symptoms.filter((s) => s.id !== id);
      showToast('Síntoma eliminado.');
      renderHealthSection();
    });
  }

  function renderSymptomsChart() {
    const emptyEl = document.getElementById('symptoms-chart-empty');
    const wrapEl = document.getElementById('symptoms-chart-wrap');
    if (state.symptoms.length === 0) {
      emptyEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');

    const asc = [...state.symptoms].reverse();
    const injectionDates = new Set(state.injections.map((i) => i.date));
    const labels = asc.map((s) => {
      const mark = injectionDates.has(s.date) ? ' [Dosis]' : '';
      return `${formatDateES(s.date)}${mark}`;
    });

    createOrUpdateLineChart('symptoms', 'chart-symptoms', labels, [
      {
        label: 'Intensidad (1–10)',
        data: asc.map((s) => Number(s.intensity)),
        borderColor: '#ec4899',
        backgroundColor: 'rgba(236, 72, 153, 0.16)',
        fill: true,
        tension: 0.25
      }
    ]);
  }

  async function handleActivitySubmit(e) {
    e.preventDefault();
    const entry = {
      id: uid('act'),
      date: document.getElementById('activity-date').value,
      type: document.getElementById('activity-type').value.trim(),
      steps: Number(document.getElementById('activity-steps').value) || 0,
      km: Number(document.getElementById('activity-km').value) || 0,
      minutes: Number(document.getElementById('activity-minutes').value) || 0,
      notes: document.getElementById('activity-notes').value.trim()
    };

    await dbPut(STORES.activities, entry);
    state.activities = await dbGetAll(STORES.activities);
    state.activities.sort((a, b) => b.date.localeCompare(a.date));
    document.getElementById('form-activity').reset();
    document.getElementById('activity-date').value = todayISO();
    showToast('Actividad física registrada.');
    renderHealthSection();
    renderHome();
  }

  function deleteActivity(id) {
    askConfirm('Eliminar actividad', '¿Eliminar este registro de actividad física?', async () => {
      await dbDelete(STORES.activities, id);
      state.activities = state.activities.filter((a) => a.id !== id);
      showToast('Actividad eliminada.');
      renderHealthSection();
      renderHome();
    });
  }

  function renderActivityChart() {
    const emptyEl = document.getElementById('activity-chart-empty');
    const wrapEl = document.getElementById('activity-chart-wrap');
    if (state.activities.length === 0) {
      emptyEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      return;
    }
    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');

    const asc = [...state.activities].reverse();
    createOrUpdateLineChart('activity', 'chart-activity', asc.map((a) => formatDateES(a.date)), [
      {
        label: 'Pasos',
        data: asc.map((a) => Number(a.steps) || 0),
        borderColor: '#8b5cf6',
        backgroundColor: 'rgba(139, 92, 246, 0.14)',
        fill: true,
        tension: 0.3
      },
      {
        label: 'Minutos',
        data: asc.map((a) => Number(a.minutes) || 0),
        borderColor: '#ec4899',
        tension: 0.3
      }
    ]);
  }

  function renderHealthSection() {
    document.getElementById('goal-steps').value = state.activityGoal.steps;
    document.getElementById('goal-minutes').value = state.activityGoal.minutes;

    const cut = new Date();
    cut.setDate(cut.getDate() - 6);
    const cutKey = getDayKey(cut);
    const recent = state.activities.filter((a) => a.date >= cutKey);
    const sumSteps = recent.reduce((acc, a) => acc + (Number(a.steps) || 0), 0);
    const sumMin = recent.reduce((acc, a) => acc + (Number(a.minutes) || 0), 0);
    const sumKm = recent.reduce((acc, a) => acc + (Number(a.km) || 0), 0);

    document.getElementById('activity-week-summary').textContent =
      `Últimos 7 días: ${sumSteps.toLocaleString('es-ES')} pasos · ${formatNumES(sumKm, 1)} km · ${sumMin} min`;

    document.getElementById('act-steps-text').textContent =
      `${sumSteps.toLocaleString('es-ES')} / ${Number(state.activityGoal.steps).toLocaleString('es-ES')} pasos`;
    document.getElementById('act-steps-bar').style.width =
      `${Math.min(100, (sumSteps / Math.max(1, state.activityGoal.steps)) * 100)}%`;

    document.getElementById('act-min-text').textContent =
      `${sumMin} / ${state.activityGoal.minutes} min`;
    document.getElementById('act-min-bar').style.width =
      `${Math.min(100, (sumMin / Math.max(1, state.activityGoal.minutes)) * 100)}%`;

    const symList = document.getElementById('symptoms-history-list');
    if (state.symptoms.length === 0) {
      symList.innerHTML = `<div class="empty-state"><i data-lucide="heart-pulse"></i><p>No has registrado síntomas todavía.</p></div>`;
    } else {
      symList.innerHTML = state.symptoms
        .map(
          (s) => `
            <div class="record-item">
              <div class="record-main">
                <div class="record-title">${escapeHTML(s.type)} · Intensidad ${s.intensity}/10</div>
                <div class="record-meta">${formatDateES(s.date)} ${escapeHTML(s.time || '')} ${s.duration ? `· Duración: ${escapeHTML(s.duration)}` : ''}</div>
                ${s.notes ? `<div class="record-note">${escapeHTML(s.notes)}</div>` : ''}
              </div>
              <div class="record-actions">
                <button type="button" class="mini-action-btn" onclick="window.__mounjaroApp.editSymptom('${s.id}')" title="Editar">
                  <i data-lucide="pencil"></i>
                </button>
                <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteSymptom('${s.id}')" title="Eliminar">
                  <i data-lucide="trash-2"></i>
                </button>
              </div>
            </div>
          `
        )
        .join('');
    }

    const actList = document.getElementById('activity-history-list');
    if (state.activities.length === 0) {
      actList.innerHTML = `<div class="empty-state"><i data-lucide="footprints"></i><p>No hay actividades físicas registradas.</p></div>`;
    } else {
      actList.innerHTML = state.activities
        .map(
          (a) => `
            <div class="record-item">
              <div class="record-main">
                <div class="record-title">${escapeHTML(a.type)}</div>
                <div class="record-meta">${formatDateES(a.date)} · ${Number(a.steps || 0).toLocaleString('es-ES')} pasos · ${formatNumES(a.km || 0, 1)} km · ${a.minutes || 0} min</div>
                ${a.notes ? `<div class="record-note">${escapeHTML(a.notes)}</div>` : ''}
              </div>
              <div class="record-actions">
                <button type="button" class="mini-action-btn del" onclick="window.__mounjaroApp.deleteActivity('${a.id}')" title="Eliminar">
                  <i data-lucide="trash-2"></i>
                </button>
              </div>
            </div>
          `
        )
        .join('');
    }

    renderSymptomsChart();
    renderActivityChart();
    refreshIcons();
  }

  /* ==================== ESTADÍSTICAS, CSV Y PDF ==================== */
  function renderAllStatistics() {
    const wLabels = state.weights.map((w) => formatDateES(w.date));
    const wVals = state.weights.map((w) => Number(w.weight));
    const height = state.profile?.height;
    const startW = getStartWeightValue();

    const bmiVals = state.weights.map((w) => {
      const b = calculateBMI(Number(w.weight), height);
      return b ? Number(b.toFixed(1)) : null;
    });

    const pctVals = state.weights.map((w) => {
      if (!startW || startW <= 0) return 0;
      return Number((((startW - Number(w.weight)) / startW) * 100).toFixed(1));
    });

    createOrUpdateLineChart('statWeight', 'stat-chart-weight', wLabels, [
      { label: 'Peso (kg)', data: wVals, borderColor: '#d946ef', tension: 0.3 }
    ]);
    createOrUpdateLineChart('statBmi', 'stat-chart-bmi', wLabels, [
      { label: 'IMC', data: bmiVals, borderColor: '#8b5cf6', tension: 0.3 }
    ]);
    createOrUpdateLineChart('statPct', 'stat-chart-pct', wLabels, [
      { label: '% Perdido vs. inicio', data: pctVals, borderColor: '#ec4899', tension: 0.3 }
    ]);

    createOrUpdateLineChart(
      'statMeasures',
      'stat-chart-measures',
      state.measures.map((m) => formatDateES(m.date)),
      [
        { label: 'Cintura (cm)', data: state.measures.map((m) => m.waist), borderColor: '#ec4899', tension: 0.3 },
        { label: 'Cadera (cm)', data: state.measures.map((m) => m.hip), borderColor: '#8b5cf6', tension: 0.3 }
      ]
    );

    const injByMonth = new Map();
    state.injections.forEach((inj) => {
      const ym = (inj.date || '').slice(0, 7);
      if (ym) injByMonth.set(ym, (injByMonth.get(ym) || 0) + 1);
    });
    const injMonths = Array.from(injByMonth.keys()).sort();
    createOrUpdateLineChart('statInjections', 'stat-chart-injections', injMonths, [
      { label: 'Inyecciones registradas', data: injMonths.map((k) => injByMonth.get(k)), borderColor: '#6d28d9', tension: 0.25 }
    ]);

    const ascSym = [...state.symptoms].reverse();
    createOrUpdateLineChart('statSymptoms', 'stat-chart-symptoms', ascSym.map((s) => formatDateES(s.date)), [
      { label: 'Intensidad síntoma', data: ascSym.map((s) => Number(s.intensity)), borderColor: '#f43f5e', tension: 0.25 }
    ]);

    const ascAct = [...state.activities].reverse();
    createOrUpdateLineChart('statActivity', 'stat-chart-activity', ascAct.map((a) => formatDateES(a.date)), [
      { label: 'Minutos', data: ascAct.map((a) => Number(a.minutes) || 0), borderColor: '#8b5cf6', tension: 0.3 }
    ]);

    renderMonthlyReportPreview();
  }

  function buildMonthlyReportData(ym) {
    const targetYM = ym || currentMonthYM();
    const weightsM = state.weights.filter((w) => w.date.startsWith(targetYM));
    const injM = state.injections.filter((i) => i.date.startsWith(targetYM));
    const symM = state.symptoms.filter((s) => s.date.startsWith(targetYM));
    const actM = state.activities.filter((a) => a.date.startsWith(targetYM));

    const stepsSum = actM.reduce((s, a) => s + (Number(a.steps) || 0), 0);
    const minSum = actM.reduce((s, a) => s + (Number(a.minutes) || 0), 0);
    const kmSum = actM.reduce((s, a) => s + (Number(a.km) || 0), 0);

    return {
      ym: targetYM,
      weightsCount: weightsM.length,
      firstWeight: weightsM.length ? weightsM[0].weight : null,
      lastWeight: weightsM.length ? weightsM[weightsM.length - 1].weight : null,
      injectionsCount: injM.length,
      symptomsCount: symM.length,
      stepsSum,
      minSum,
      kmSum
    };
  }

  function renderMonthlyReportPreview() {
    const picker = document.getElementById('report-month-picker');
    if (!picker.value) picker.value = currentMonthYM();
    const d = buildMonthlyReportData(picker.value);

    document.getElementById('monthly-report-preview').innerHTML = `
      <strong>Resumen del mes (${escapeHTML(d.ym)}):</strong><br/>
      · Pesos registrados: ${d.weightsCount} ${d.lastWeight !== null ? `(último: ${formatNumES(d.lastWeight, 1)} kg)` : ''}<br/>
      · Inyecciones de Mounjaro (tirzepatida): ${d.injectionsCount}<br/>
      · Síntomas anotados: ${d.symptomsCount}<br/>
      · Actividad física: ${d.stepsSum.toLocaleString('es-ES')} pasos · ${formatNumES(d.kmSum, 1)} km · ${d.minSum} min
    `;
  }

  function generateMonthlyPDFReport() {
    const picker = document.getElementById('report-month-picker');
    const ym = picker.value || currentMonthYM();
    const d = buildMonthlyReportData(ym);
    const m = computeWeightMetrics();
    const userName = state.profile?.name || 'Usuaria';

    const printBox = document.getElementById('printable-report');
    printBox.innerHTML = `
      <h1>Mounjaro Life — Informe Mensual (${escapeHTML(ym)})</h1>
      <p><strong>Nombre:</strong> ${escapeHTML(userName)} · <strong>Medicamento:</strong> Mounjaro (tirzepatida)</p>
      <p><strong>Peso actual:</strong> ${m.current !== null ? `${formatNumES(m.current, 1)} kg` : '--'} · <strong>IMC:</strong> ${m.bmi !== null ? formatNumES(m.bmi, 1) : '--'} · <strong>Kilos perdidos desde inicio:</strong> ${formatNumES(m.lostKg, 1)} kg</p>
      <hr/>
      <h2>Actividad del mes (${escapeHTML(ym)})</h2>
      <ul>
        <li>Registros de peso: ${d.weightsCount}</li>
        <li>Inyecciones registradas: ${d.injectionsCount}</li>
        <li>Registros de síntomas: ${d.symptomsCount}</li>
        <li>Actividad física: ${d.stepsSum.toLocaleString('es-ES')} pasos, ${formatNumES(d.kmSum, 1)} km y ${d.minSum} minutos</li>
      </ul>
      <p style="font-size:12px;color:#555;margin-top:24px;">Informe generado localmente desde Mounjaro Life. No sustituye la valoración médica profesional.</p>
    `;
    window.print();
  }

  function exportAllToCSV() {
    const rows = [['categoria', 'fecha', 'hora', 'titulo_o_valor', 'detalle']];

    state.weights.forEach((w) => {
      rows.push(['peso', w.date, '', `${w.weight} kg`, w.notes || '']);
    });
    state.measures.forEach((m) => {
      rows.push([
        'medidas',
        m.date,
        '',
        `Cintura:${m.waist ?? ''} Cadera:${m.hip ?? ''} Pecho:${m.chest ?? ''}`,
        `Brazo:${m.arm ?? ''} Muslo:${m.thigh ?? ''}`
      ]);
    });
    state.injections.forEach((i) => {
      rows.push(['inyeccion_mounjaro', i.date, i.time || '', `${i.dose} mg (${i.site})`, i.symptoms || i.notes || '']);
    });
    state.symptoms.forEach((s) => {
      rows.push(['sintoma', s.date, s.time || '', `${s.type} (${s.intensity}/10)`, s.notes || s.duration || '']);
    });
    state.activities.forEach((a) => {
      rows.push(['actividad', a.date, '', `${a.type} (${a.minutes || 0} min)`, `${a.steps || 0} pasos · ${a.km || 0} km`]);
    });

    const csvContent = rows
      .map((r) => r.map((cell) => `"${String(cell ?? '').replaceAll('"', '""')}"`).join(','))
      .join('\n');

    downloadBlobFile(csvContent, `mounjaro-life-export-${todayISO()}.csv`, 'text/csv;charset=utf-8;');
    showToast('Archivo CSV descargado.');
  }

  async function exportJSONBackup() {
    const payload = {
      app: 'Mounjaro Life',
      version: DB_VERSION,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      mounjaroConfig: state.mounjaroConfig,
      nutritionTargets: state.nutritionTargets,
      activityGoal: state.activityGoal,
      weights: state.weights,
      measures: state.measures,
      photos: state.photos,
      injections: state.injections,
      foodDays: Object.values(state.foodDays),
      favoriteMenus: state.favoriteMenus,
      symptoms: state.symptoms,
      activities: state.activities
    };

    downloadBlobFile(JSON.stringify(payload, null, 2), `mounjaro-life-backup-${todayISO()}.json`, 'application/json');
    showToast('Copia de seguridad JSON descargada.');
  }

  async function handleImportJSONFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') throw new Error('JSON inválido');

      askConfirm(
        'Restaurar copia JSON',
        'Esto reemplazará los datos actuales en tu dispositivo por los de la copia seleccionada. ¿Continuar?',
        async () => {
          for (const storeName of Object.values(STORES)) {
            await dbClearStore(storeName);
          }

          if (parsed.profile) {
            await dbPut(STORES.meta, { key: 'profile', value: parsed.profile });
          }
          if (parsed.mounjaroConfig) {
            await dbPut(STORES.meta, { key: 'mounjaroConfig', value: parsed.mounjaroConfig });
          }
          if (parsed.nutritionTargets) {
            await dbPut(STORES.meta, { key: 'nutritionTargets', value: parsed.nutritionTargets });
          }
          if (parsed.activityGoal) {
            await dbPut(STORES.meta, { key: 'activityGoal', value: parsed.activityGoal });
          }

          for (const w of parsed.weights || []) await dbPut(STORES.weights, w);
          for (const m of parsed.measures || []) await dbPut(STORES.measures, m);
          for (const p of parsed.photos || []) await dbPut(STORES.photos, p);
          for (const i of parsed.injections || []) await dbPut(STORES.injections, i);
          for (const fd of parsed.foodDays || []) await dbPut(STORES.foodDays, fd);
          for (const fm of parsed.favoriteMenus || []) await dbPut(STORES.favoriteMenus, fm);
          for (const s of parsed.symptoms || []) await dbPut(STORES.symptoms, s);
          for (const a of parsed.activities || []) await dbPut(STORES.activities, a);

          await loadAllStateFromDB();
          renderAll();
          showToast('Copia de seguridad restaurada con éxito.');
        }
      );
    } catch {
      showToast('El archivo JSON no tiene un formato válido.');
    } finally {
      e.target.value = '';
    }
  }

  function handleResetAllData() {
    askConfirm(
      'Borrar todos los datos',
      'Se eliminarán de forma permanente tu perfil, pesos, inyecciones, comidas, síntomas, actividades y fotos locales. ¿Estás segura?',
      async () => {
        for (const storeName of Object.values(STORES)) {
          await dbClearStore(storeName);
        }
        state.profile = null;
        state.weights = [];
        state.measures = [];
        state.photos = [];
        state.injections = [];
        state.foodDays = {};
        state.favoriteMenus = [];
        state.symptoms = [];
        state.activities = [];
        showToast('Todos los datos locales se han borrado.');
        openOnboardingIfNeeded();
        renderAll();
      }
    );
  }

  function downloadBlobFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* ==================== GRÁFICAS CHART.JS ==================== */
  function createOrUpdateLineChart(key, canvasId, labels, datasets) {
    if (typeof Chart === 'undefined') return;
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;

    if (state.charts[key]) {
      state.charts[key].destroy();
    }

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const tickColor = isDark ? '#d8b4fe' : '#6b4c7a';
    const gridColor = isDark ? 'rgba(216, 180, 254, 0.12)' : 'rgba(107, 76, 122, 0.12)';

    state.charts[key] = new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: {
        labels,
        datasets
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: {
            labels: { color: tickColor, font: { family: 'Plus Jakarta Sans', size: 11 } }
          }
        },
        scales: {
          x: {
            ticks: { color: tickColor, maxTicksLimit: 7, font: { size: 10 } },
            grid: { color: gridColor }
          },
          y: {
            ticks: { color: tickColor, font: { size: 10 } },
            grid: { color: gridColor }
          }
        }
      }
    });
  }

  /* ==================== RENDERIZADO GENERAL Y EVENTOS ==================== */
  function renderAll() {
    renderHome();
    renderWeightSection();
    renderMounjaroSection();
    renderFoodSection();
    renderHealthSection();
    populateProfileForm();
    if (state.activeTab === 'secondary') {
      renderAllStatistics();
    }
    refreshIcons();
  }

  function setDefaultDates() {
    const today = todayISO();
    const hm = nowTimeHM();
    document.getElementById('weight-date').value = today;
    document.getElementById('measure-date').value = today;
    document.getElementById('photo-date').value = today;
    document.getElementById('symptom-date').value = today;
    document.getElementById('symptom-time').value = hm;
    document.getElementById('activity-date').value = today;
    document.getElementById('report-month-picker').value = currentMonthYM();
  }

  function bindEvents() {
    // Navegación inferior
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.querySelectorAll('[data-jump-tab]').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.jumpTab));
    });

    // Botón menú secundario (Estadísticas / Perfil / Datos)
    document.getElementById('btn-open-secondary').addEventListener('click', () => {
      switchTab('secondary');
      renderAllStatistics();
    });

    // Tema claro / morado oscuro
    document.getElementById('btn-toggle-theme').addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark', true).then(() => renderActiveTabCharts());
    });

    // Frase motivadora
    document.getElementById('btn-next-quote').addEventListener('click', () => {
      state.quoteIndex = (state.quoteIndex + 1) % MOTIVATIONAL_QUOTES.length;
      renderHome();
    });

    // Onboarding
    document.getElementById('onb-current-weight').addEventListener('input', updateOnboardingBMI);
    document.getElementById('onb-height').addEventListener('input', updateOnboardingBMI);
    document.getElementById('form-onboarding').addEventListener('submit', handleOnboardingSubmit);

    // Subpestañas Mi peso
    document.querySelectorAll('[data-weight-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.weightSub;
        document.querySelectorAll('[data-weight-sub]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.weight-subpanel').forEach((p) => p.classList.toggle('hidden', p.id !== `weight-sub-${target}`));
        renderActiveTabCharts();
        refreshIcons();
      });
    });

    // Filtros de rango en gráfica de peso
    document.querySelectorAll('#weight-range-filters .range-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        document.querySelectorAll('#weight-range-filters .range-pill').forEach((p) => p.classList.remove('active'));
        pill.classList.add('active');
        state.weightRange = pill.dataset.range;
        renderWeightFilteredChart();
      });
    });

    // Formularios peso, medidas y fotos
    document.getElementById('form-weight').addEventListener('submit', handleWeightSubmit);
    document.getElementById('btn-cancel-edit-weight').addEventListener('click', resetWeightForm);
    document.getElementById('form-measures').addEventListener('submit', handleMeasuresSubmit);
    document.getElementById('form-photo').addEventListener('submit', handlePhotoSubmit);
    document.getElementById('compare-photo-a').addEventListener('change', updateComparisonPreviews);
    document.getElementById('compare-photo-b').addEventListener('change', updateComparisonPreviews);

    // Mounjaro: configuración, calendario y modal inyección
    document.getElementById('form-mounjaro-config').addEventListener('submit', handleMounjaroConfigSubmit);
    document.getElementById('btn-open-injection-modal').addEventListener('click', () => openInjectionModal(null));
    document.getElementById('btn-close-injection-modal').addEventListener('click', closeInjectionModal);
    document.getElementById('btn-cancel-injection-modal').addEventListener('click', closeInjectionModal);
    document.getElementById('form-injection').addEventListener('submit', handleInjectionSubmit);

    document.querySelectorAll('.site-choice').forEach((btn) => {
      btn.addEventListener('click', () => selectInjectionSite(btn.dataset.site));
    });

    document.getElementById('btn-cal-week').addEventListener('click', () => {
      state.calMode = 'week';
      document.getElementById('btn-cal-week').classList.add('active');
      document.getElementById('btn-cal-month').classList.remove('active');
      renderMounjaroCalendar();
    });

    document.getElementById('btn-cal-month').addEventListener('click', () => {
      state.calMode = 'month';
      document.getElementById('btn-cal-month').classList.add('active');
      document.getElementById('btn-cal-week').classList.remove('active');
      renderMounjaroCalendar();
    });

    document.getElementById('btn-cal-prev').addEventListener('click', () => {
      if (state.calMode === 'week') {
        state.calCursor.setDate(state.calCursor.getDate() - 7);
      } else {
        state.calCursor.setMonth(state.calCursor.getMonth() - 1);
      }
      renderMounjaroCalendar();
    });

    document.getElementById('btn-cal-next').addEventListener('click', () => {
      if (state.calMode === 'week') {
        state.calCursor.setDate(state.calCursor.getDate() + 7);
      } else {
        state.calCursor.setMonth(state.calCursor.getMonth() + 1);
      }
      renderMounjaroCalendar();
    });

    // Alimentación
    document.getElementById('btn-toggle-targets-form').addEventListener('click', () => {
      document.getElementById('form-nutrition-targets').classList.toggle('hidden');
    });

    document.getElementById('form-nutrition-targets').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.nutritionTargets = {
        calories: Number(document.getElementById('target-calories').value) || 1800,
        protein: Number(document.getElementById('target-protein').value) || 110,
        waterGlasses: Number(document.getElementById('target-water').value) || 8
      };
      await dbPut(STORES.meta, { key: 'nutritionTargets', value: state.nutritionTargets });
      document.getElementById('form-nutrition-targets').classList.add('hidden');
      showToast('Objetivos nutricionales guardados.');
      renderFoodSection();
    });

    document.getElementById('btn-water-plus').addEventListener('click', () => changeWaterGlasses(1));
    document.getElementById('btn-water-minus').addEventListener('click', () => changeWaterGlasses(-1));
    document.getElementById('btn-close-food-modal').addEventListener('click', closeFoodModal);
    document.getElementById('btn-cancel-food-modal').addEventListener('click', closeFoodModal);
    document.getElementById('form-food-item').addEventListener('submit', handleFoodItemSubmit);
    document.getElementById('btn-save-fav-menu').addEventListener('click', saveCurrentDayAsFavoriteMenu);
    document.getElementById('btn-open-shopping').addEventListener('click', renderShoppingList);
    document.getElementById('btn-close-shopping').addEventListener('click', () => {
      document.getElementById('shopping-list-card').classList.add('hidden');
    });

    // Salud: subpestañas, síntomas y actividad física
    document.querySelectorAll('[data-health-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.healthSub;
        document.querySelectorAll('[data-health-sub]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.health-subpanel').forEach((p) => p.classList.toggle('hidden', p.id !== `health-sub-${target}`));
        renderActiveTabCharts();
        refreshIcons();
      });
    });

    document.getElementById('symptom-intensity').addEventListener('input', (e) => {
      document.getElementById('symptom-intensity-label').textContent = e.target.value;
    });
    document.getElementById('form-symptom').addEventListener('submit', handleSymptomSubmit);
    document.getElementById('btn-cancel-edit-symptom').addEventListener('click', resetSymptomForm);

    document.getElementById('btn-toggle-activity-goal').addEventListener('click', () => {
      document.getElementById('form-activity-goal').classList.toggle('hidden');
    });
    document.getElementById('form-activity-goal').addEventListener('submit', async (e) => {
      e.preventDefault();
      state.activityGoal = {
        steps: Number(document.getElementById('goal-steps').value) || 45000,
        minutes: Number(document.getElementById('goal-minutes').value) || 150
      };
      await dbPut(STORES.meta, { key: 'activityGoal', value: state.activityGoal });
      document.getElementById('form-activity-goal').classList.add('hidden');
      showToast('Meta semanal de actividad guardada.');
      renderHealthSection();
    });
    document.getElementById('form-activity').addEventListener('submit', handleActivitySubmit);

    // Secundaria: subpestañas Estadísticas / Perfil / Datos
    document.querySelectorAll('[data-sec-sub]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.secSub;
        document.querySelectorAll('[data-sec-sub]').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.sec-subpanel').forEach((p) => p.classList.toggle('hidden', p.id !== `sec-sub-${target}`));
        if (target === 'stats') renderAllStatistics();
        if (target === 'profile') populateProfileForm();
        refreshIcons();
      });
    });

    document.getElementById('report-month-picker').addEventListener('change', renderMonthlyReportPreview);
    document.getElementById('btn-generate-pdf-report').addEventListener('click', generateMonthlyPDFReport);
    document.getElementById('btn-export-csv').addEventListener('click', exportAllToCSV);
    document.getElementById('form-profile').addEventListener('submit', handleProfileSubmit);
    document.getElementById('btn-export-json').addEventListener('click', exportJSONBackup);
    document.getElementById('input-import-json').addEventListener('change', handleImportJSONFile);
    document.getElementById('btn-reset-all-data').addEventListener('click', handleResetAllData);

    // Modal de confirmación
    document.getElementById('btn-close-confirm').addEventListener('click', closeConfirm);
    document.getElementById('btn-confirm-cancel').addEventListener('click', closeConfirm);
    document.getElementById('btn-confirm-accept').addEventListener('click', async () => {
      const fn = state.confirmCallback;
      closeConfirm();
      if (typeof fn === 'function') await fn();
    });

    // PWA instalación y estado online/offline
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      state.deferredInstallPrompt = e;
      document.getElementById('btn-install-pwa').classList.remove('hidden');
    });

    document.getElementById('btn-install-pwa').addEventListener('click', async () => {
      if (!state.deferredInstallPrompt) return;
      state.deferredInstallPrompt.prompt();
      await state.deferredInstallPrompt.userChoice;
      state.deferredInstallPrompt = null;
      document.getElementById('btn-install-pwa').classList.add('hidden');
    });

    const updateOnlinePill = () => {
      const pill = document.getElementById('offline-status');
      if (pill) {
        pill.textContent = navigator.onLine ? 'Local · Listo' : 'Modo sin conexión';
      }
    };
    window.addEventListener('online', updateOnlinePill);
    window.addEventListener('offline', updateOnlinePill);
    updateOnlinePill();
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  async function init() {
    setDefaultDates();
    bindEvents();
    await openDatabase();
    await loadAllStateFromDB();
    registerServiceWorker();
    renderAll();
    openOnboardingIfNeeded();
    refreshIcons();
  }

  window.__mounjaroApp = {
    editWeight,
    deleteWeight,
    deleteMeasure,
    deletePhoto,
    editInjection,
    deleteInjection,
    openFoodModal,
    editFoodItem,
    deleteFoodItem,
    applyFavoriteMenu,
    deleteFavoriteMenu,
    editSymptom,
    deleteSymptom,
    deleteActivity
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
