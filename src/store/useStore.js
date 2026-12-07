import { create } from 'zustand';
import { createClient } from '@supabase/supabase-js';
import { getLinkInfo, getInputInfo, getCardEntity, getCardName, isEndOfMonthPaymentCard, safeUuid } from '../utils';
import initialData from '../data/initialData.json';

const normalizeString = (str) => {
  if (!str) return '';
  return str.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
};

export const isLoanMatching = (concept, loanId, loan) => {
  if (loanId) return loanId === loan.id;
  const cleanConcept = normalizeString(concept);
  const cleanEntidad = normalizeString(loan.entidad);
  if (!cleanConcept || !cleanEntidad) return false;
  return cleanConcept === cleanEntidad ||
    (cleanConcept.includes('prestamo') && cleanConcept.includes(cleanEntidad));
};

export const isCardMatching = (concept, cardId, card) => {
  if (cardId) return cardId === card.id;
  const cleanConcept = normalizeString(concept);
  const cleanTarjeta = normalizeString(getCardName(card));
  if (!cleanConcept || !cleanTarjeta) return false;

  if (cleanConcept === cleanTarjeta || cleanConcept.includes(cleanTarjeta) || cleanTarjeta.includes(cleanConcept)) {
    return true;
  }

  if (cleanConcept.includes('visa classic') && cleanTarjeta.includes('visa caixabank')) return true;
  if (cleanConcept.includes('caixabank paym') && cleanTarjeta.includes('visa caixabank')) return true;
  if (cleanConcept.includes('mastercard ing') && cleanTarjeta.includes('visa ing')) return true;

  return false;
};

export function computeDynamicLoans(loans = [], expenses = []) {
  return (loans || []).map(loan => {
    const paidExpenses = (expenses || []).filter(e => {
      if (e.estado !== 'P') return false;
      const meta = getLinkInfo(e.concepto);
      if (meta.chargeCardId || meta.cardId) return false;
      return isLoanMatching(meta.concept, meta.loanId, loan);
    });

    const paidCount = paidExpenses.length;
    const paidAmount = paidExpenses.reduce(
      (sum, e) => sum + (Number(e.importe) || Number(loan.cuota) || 0),
      0
    );

    const hasStoredPendiente =
      loan.pendiente !== null &&
      loan.pendiente !== undefined &&
      loan.pendiente !== '' &&
      !isNaN(Number(loan.pendiente));
    const basePendiente = hasStoredPendiente
      ? Number(loan.pendiente)
      : (loan.faltan || 0) * (loan.cuota || 0);

    if (paidCount > 0) {
      const nextFaltan = Math.max(0, (loan.faltan || 0) - paidCount);
      const nextPendiente = nextFaltan === 0 ? 0 : Math.max(0, basePendiente - paidAmount);
      return {
        ...loan,
        faltan: nextFaltan,
        pendiente: nextPendiente,
        isPaidThisMonth: true,
        paidCount,
        paidAmount,
      };
    }

    return {
      ...loan,
      pendiente: basePendiente,
      isPaidThisMonth: false,
      paidCount: 0,
      paidAmount: 0,
    };
  });
}

export function computeDynamicCards(cards = [], expenses = []) {
  return (cards || []).map(card => {
    const cardIdStr = String(card.id);
    let paidAmount = 0;
    let pendingReceiptAmount = 0;
    let chargedAmount = 0;
    let chargedToReceiptAmount = 0;

    for (const e of expenses || []) {
      const meta = getLinkInfo(e.concepto);
      const amount = Number(e.importe) || 0;

      if (meta.chargeCardId && String(meta.chargeCardId) === cardIdStr) {
        if (e.estado !== '-') {
          chargedAmount += amount;
          if (!meta.chargeRevolving) {
            chargedToReceiptAmount += amount;
          }
        }
        continue;
      }

      if (e.estado === 'P' || e.estado === 'X') {
        const matchesReceipt =
          (meta.cardId && String(meta.cardId) === cardIdStr) ||
          (!meta.chargeCardId && !meta.cardId && !meta.loanId && isCardMatching(meta.concept, null, card));
        if (matchesReceipt) {
          if (e.estado === 'P') {
            paidAmount += amount;
          } else {
            pendingReceiptAmount += amount;
          }
        }
      }
    }

    const basePendiente = Number(card.pendiente) || 0;
    const baseCuota = Number(card.cuota) || 0;
    const credito = Number(card.credito) || 0;

    const baseUnpaidCuota = Math.max(0, baseCuota - paidAmount);
    const nextPendiente = Math.max(0, basePendiente + chargedAmount - paidAmount);
    const effectivePendiente = Math.max(nextPendiente, pendingReceiptAmount);
    const nextDisponible = credito - effectivePendiente;
    const nextCuota = Math.min(Math.max(baseUnpaidCuota, pendingReceiptAmount) + chargedToReceiptAmount, effectivePendiente);

    return {
      ...card,
      cuota: nextCuota,
      pendiente: effectivePendiente,
      disponible: nextDisponible,
      isPaidThisMonth: paidAmount > 0,
      paidAmount,
      pendingReceiptAmount,
      chargedAmount,
      chargedToReceiptAmount,
    };
  });
}

export function computeUnlistedCardReceipts(cards = [], expenses = []) {
  const dynamicCards = computeDynamicCards(cards, expenses);
  return dynamicCards
    .map(card => {
      const cardIdStr = String(card.id);
      const cuota = card.cuota || 0;
      if (cuota <= 0) return null;

      const alreadyCovered = (expenses || [])
        .filter(e => {
          if (e.estado !== 'X') return false;
          const meta = getLinkInfo(e.concepto);
          if (meta.chargeCardId || meta.loanId) return false;
          return (meta.cardId && String(meta.cardId) === cardIdStr) || (!meta.cardId && isCardMatching(meta.concept, null, card));
        })
        .reduce((sum, e) => sum + (Number(e.importe) || 0), 0);

      const remainingReceipt = Math.max(0, cuota - alreadyCovered);
      if (remainingReceipt <= 0) return null;

      return {
        id: `card_receipt_${card.id}`,
        isCardReceipt: true,
        cardId: card.id,
        dia: 1,
        concepto: `Recibo ${getCardName(card)}`,
        importe: remainingReceipt,
        entidad: getCardEntity(card),
        estado: 'X',
      };
    })
    .filter(Boolean);
}

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const familyToken = import.meta.env.VITE_FAMILY_TOKEN;

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: {
    headers: {
      'x-family-token': familyToken || '',
    },
  },
});

const STORAGE_KEY = 'finanzas_cache_v1';
const SYNC_QUEUE_KEY = 'finanzas_sync_queue_v1';

let latestCacheSnapshot = null;
let cacheWriteTimer = null;

const getInitialCache = () => {
  if (latestCacheSnapshot) return latestCacheSnapshot;
  try {
    const cached = localStorage.getItem(STORAGE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (parsed && Array.isArray(parsed.months) && parsed.months.length > 0) {
        latestCacheSnapshot = parsed;
        return parsed;
      }
    }
  } catch (e) {
    console.warn('Error al leer caché local:', e);
  }
  latestCacheSnapshot = initialData;
  return initialData;
};

const buildCacheObject = (state) => {
  const current = getInitialCache();
  const activeId = state.selectedMonthId;
  let updatedExpenses = current.expenses ? [...current.expenses] : [];
  if (activeId && state.expenses) {
    updatedExpenses = updatedExpenses.filter(e => e.month_id !== activeId).concat(state.expenses);
  }
  if (state.prevPendingExpenses && state.prevPendingExpenses.length > 0) {
    state.prevPendingExpenses.forEach(p => {
      const idx = updatedExpenses.findIndex(e => e.id === p.id);
      if (idx !== -1) {
        const { isFromPreviousMonth: _isFromPreviousMonth, originalMonthName: _originalMonthName, ...cleanP } = p;
        updatedExpenses[idx] = cleanP;
      }
    });
  }
  let updatedBalances = current.balances ? [...current.balances] : [];
  if (activeId && state.balances) {
    updatedBalances = updatedBalances.filter(b => b.month_id !== activeId).concat({ ...state.balances, month_id: activeId });
  }
  return {
    ...current,
    months: Array.isArray(state.months) ? state.months : (current.months || []),
    entities: Array.isArray(state.entities) ? state.entities : (current.entities || []),
    loans: Array.isArray(state.loans) ? state.loans : (current.loans || []),
    cards: Array.isArray(state.cards) ? state.cards : (current.cards || []),
    reminders: Array.isArray(state.reminders) ? state.reminders : (current.reminders || []),
    expenses: updatedExpenses,
    balances: updatedBalances,
  };
};

const flushCacheToStorage = () => {
  if (cacheWriteTimer) {
    clearTimeout(cacheWriteTimer);
    cacheWriteTimer = null;
  }
  if (!latestCacheSnapshot) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(latestCacheSnapshot));
  } catch (e) {
    console.warn('Error al guardar en caché local:', e);
  }
};

const saveStoreToCache = (state, immediate = false) => {
  latestCacheSnapshot = buildCacheObject(state);
  if (immediate) {
    flushCacheToStorage();
    return;
  }
  if (cacheWriteTimer) clearTimeout(cacheWriteTimer);
  cacheWriteTimer = setTimeout(() => {
    flushCacheToStorage();
  }, 150);
};

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', flushCacheToStorage);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushCacheToStorage();
  });
}

const readSyncQueue = () => {
  try {
    const raw = localStorage.getItem(SYNC_QUEUE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const writeSyncQueue = (queue) => {
  try {
    localStorage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch (e) {
    console.warn('Error al guardar cola de sincronización:', e);
  }
};

const enqueueSyncOperation = (item) => {
  const queue = readSyncQueue();
  const matchField = item.matchField || 'id';

  if (item.op === 'update') {
    const pendingInsert = queue.find(
      q => q.table === item.table && q.op === 'insert' && (q.recordId === item.recordId || q.payload?.[matchField] === item.recordId)
    );
    if (pendingInsert) {
      pendingInsert.payload = { ...pendingInsert.payload, ...item.payload };
      writeSyncQueue(queue);
      return queue.length;
    }

    const pendingUpdate = queue.find(
      q => q.table === item.table && q.op === 'update' && q.recordId === item.recordId && (q.matchField || 'id') === matchField
    );
    if (pendingUpdate) {
      pendingUpdate.payload = { ...pendingUpdate.payload, ...item.payload };
      writeSyncQueue(queue);
      return queue.length;
    }
  } else if (item.op === 'delete') {
    const hasPendingInsert = queue.some(
      q => q.table === item.table && q.op === 'insert' && q.recordId === item.recordId
    );
    if (hasPendingInsert) {
      const nextQueue = queue.filter(
        q => !(q.table === item.table && q.recordId === item.recordId)
      );
      writeSyncQueue(nextQueue);
      return nextQueue.length;
    }
    const filtered = queue.filter(
      q => !(q.table === item.table && q.op === 'update' && q.recordId === item.recordId)
    );
    filtered.push({ ...item, id: safeUuid(), queuedAt: Date.now() });
    writeSyncQueue(filtered);
    return filtered.length;
  }

  queue.push({ ...item, id: safeUuid(), queuedAt: Date.now() });
  writeSyncQueue(queue);
  return queue.length;
};

let syncPromise = null;

const defaultSeed = getInitialCache();
const defaultActiveMonth = defaultSeed.months?.find(m => m.status === 'open') || defaultSeed.months?.[0];
const defaultExpenses = defaultSeed.expenses?.filter(e => e.month_id === defaultActiveMonth?.id) || [];
const defaultBalance = defaultSeed.balances?.find(b => b.month_id === defaultActiveMonth?.id) || {
  caixabank: 0,
  hucha: 0,
  ing_nomina: 0,
  ing_naranja: 0
};

const initialSortedMonths = [...(defaultSeed.months || [])].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
const initialCurIdx = initialSortedMonths.findIndex(m => m.id === defaultActiveMonth?.id);
let initialPrevPending = [];
if (initialCurIdx > 0) {
  const prevM = initialSortedMonths[initialCurIdx - 1];
  initialPrevPending = (defaultSeed.expenses || [])
    .filter(e => e.month_id === prevM.id && e.estado === 'X')
    .map(e => ({ ...e, isFromPreviousMonth: true, originalMonthName: prevM.name }));
}

export const useStore = create((set, get) => ({
  months: defaultSeed.months || [],
  selectedMonthId: defaultActiveMonth?.id || null,

  entities: defaultSeed.entities || [],
  expenses: defaultExpenses,
  prevPendingExpenses: initialPrevPending,
  loans: defaultSeed.loans || [],
  cards: defaultSeed.cards || [],
  balances: defaultBalance,
  reminders: defaultSeed.reminders || [],

  loading: false,
  isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
  pendingSyncCount: readSyncQueue().length,
  isSyncing: false,
  dataVersion: 1,

  activeTab: 'dashboard',
  setActiveTab: (tab) => set({ activeTab: tab }),
  targetCardId: null,
  targetCardTimestamp: 0,
  navigateToCard: (cardId) => set({ activeTab: 'planning', targetCardId: cardId, targetCardTimestamp: Date.now() }),
  clearTargetCard: () => set({ targetCardId: null }),

  isCalculatorOpen: false,
  activeInputInfo: null,
  openCalculator: (targetElementOrInfo = null) => {
    let inputInfo = null;
    if (targetElementOrInfo) {
      if (targetElementOrInfo instanceof HTMLElement) {
        inputInfo = getInputInfo(targetElementOrInfo);
      } else if (typeof targetElementOrInfo === 'object') {
        inputInfo = targetElementOrInfo;
      }
    } else {
      const activeEl = document.activeElement;
      if (
        activeEl instanceof HTMLInputElement &&
        !activeEl.closest('.calculator-modal-content') &&
        (activeEl.type === 'number' || activeEl.type === 'text' || activeEl.inputMode === 'decimal')
      ) {
        inputInfo = getInputInfo(activeEl);
      } else {
        const prev = get().activeInputInfo;
        if (prev?.element && document.body.contains(prev.element)) {
          inputInfo = prev;
        }
      }
    }
    set({
      isCalculatorOpen: true,
      activeInputInfo: inputInfo || null
    });
  },
  closeCalculator: () => set({ isCalculatorOpen: false }),
  setActiveInputInfo: (info) => set({ activeInputInfo: info }),

  flushSyncQueue: async () => {
    if (syncPromise) return syncPromise;

    syncPromise = (async () => {
      const initialQueue = readSyncQueue();
      if (initialQueue.length === 0) {
        set({
          pendingSyncCount: 0,
          isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
        });
        return { synced: 0, remaining: 0 };
      }

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        set({ isOffline: true, pendingSyncCount: initialQueue.length });
        return { synced: 0, remaining: initialQueue.length };
      }

      set({ isSyncing: true });
      let queue = [...initialQueue];
      let synced = 0;

      try {
        while (queue.length > 0) {
          const item = queue[0];
          let res;

          if (item.op === 'insert') {
            res = await supabase.from(item.table).upsert(item.payload, { onConflict: 'id' });
          } else if (item.op === 'update') {
            res = await supabase
              .from(item.table)
              .update(item.payload)
              .eq(item.matchField || 'id', item.recordId);
          } else if (item.op === 'delete') {
            res = await supabase
              .from(item.table)
              .delete()
              .eq(item.matchField || 'id', item.recordId);
          }

          if (res?.error) {
            throw res.error;
          }

          queue.shift();
          writeSyncQueue(queue);
          synced++;
        }

        set({
          pendingSyncCount: 0,
          isOffline: false,
          isSyncing: false,
        });
        return { synced, remaining: 0 };
      } catch (err) {
        console.warn('Sincronización diferida detenida:', err?.message || err);
        set({
          pendingSyncCount: queue.length,
          isOffline: true,
          isSyncing: false,
        });
        return { synced, remaining: queue.length };
      } finally {
        syncPromise = null;
      }
    })();

    return syncPromise;
  },

  fetchInitialData: async () => {
    set({ loading: true });
    try {
      if (readSyncQueue().length > 0) {
        await get().flushSyncQueue();
        if (readSyncQueue().length > 0) {
          set({ loading: false, isOffline: true });
          return;
        }
      }

      const [
        { data: monthsData, error: monthsError },
        { data: entitiesData },
        { data: loansData },
        { data: cardsData },
        { data: remindersData }
      ] = await Promise.all([
        supabase.from('months').select('*').order('created_at', { ascending: false }),
        supabase.from('entities').select('*'),
        supabase.from('loans').select('*'),
        supabase.from('cards').select('*'),
        supabase.from('reminders').select('*').order('created_at', { ascending: false })
      ]);

      if (monthsError || !monthsData || monthsData.length === 0) {
        console.warn('Supabase no devolvió meses. Manteniendo datos locales.');
        set({ loading: false, isOffline: true });
        return;
      }

      const activeMonth = monthsData?.find(m => m.status === 'open') || monthsData?.[0];

      set(state => ({
        months: monthsData || [],
        entities: entitiesData || [],
        selectedMonthId: activeMonth?.id || null,
        loans: loansData || [],
        cards: cardsData || [],
        reminders: remindersData || [],
        isOffline: false,
        dataVersion: state.dataVersion + 1,
      }));

      if (activeMonth) {
        await get().fetchMonthData(activeMonth.id);
      }

      saveStoreToCache(get(), true);
    } catch (err) {
      console.error('Error fetching initial data:', err);
      set({ isOffline: true });
    } finally {
      set({ loading: false });
    }
  },

  fetchMonthData: async (monthId) => {
    set({ loading: true, selectedMonthId: monthId });

    try {
      const { months } = get();
      const sorted = [...months].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      const currentIndex = sorted.findIndex(m => m.id === monthId);
      const prevMonth = currentIndex > 0 ? sorted[currentIndex - 1] : null;

      if (readSyncQueue().length > 0) {
        await get().flushSyncQueue();
        if (readSyncQueue().length > 0) {
          const cache = getInitialCache();
          const cachedExp = cache.expenses?.filter(e => e.month_id === monthId) || [];
          const cachedBal = cache.balances?.find(b => b.month_id === monthId) || { caixabank: 0, hucha: 0, ing_nomina: 0, ing_naranja: 0 };
          const prevExpensesData = prevMonth
            ? (cache.expenses || [])
                .filter(e => e.month_id === prevMonth.id && e.estado === 'X')
                .map(e => ({ ...e, isFromPreviousMonth: true, originalMonthName: prevMonth.name }))
            : [];

          set({
            expenses: cachedExp,
            prevPendingExpenses: prevExpensesData,
            balances: cachedBal,
            loading: false,
            isOffline: true,
          });
          return;
        }
      }

      const [
        { data: expensesData, error: expError },
        { data: balancesData },
        prevDataRes
      ] = await Promise.all([
        supabase.from('expenses').select('*').eq('month_id', monthId),
        supabase.from('balances').select('*').eq('month_id', monthId).maybeSingle(),
        prevMonth
          ? supabase.from('expenses').select('*').eq('month_id', prevMonth.id).eq('estado', 'X')
          : Promise.resolve({ data: [] })
      ]);

      if (expError || !expensesData) {
        console.warn('Supabase no devolvió gastos para el mes', monthId, '(error o sin conexión). Usando caché.');
        const cache = getInitialCache();
        const cachedExp = cache.expenses?.filter(e => e.month_id === monthId) || [];
        const cachedBal = cache.balances?.find(b => b.month_id === monthId) || { caixabank: 0, hucha: 0, ing_nomina: 0, ing_naranja: 0 };

        let prevExpensesData = [];
        if (prevMonth) {
          prevExpensesData = (cache.expenses || [])
            .filter(e => e.month_id === prevMonth.id && e.estado === 'X')
            .map(e => ({ ...e, isFromPreviousMonth: true, originalMonthName: prevMonth.name }));
        }

        set({
          expenses: cachedExp,
          prevPendingExpenses: prevExpensesData,
          balances: cachedBal,
          loading: false,
          isOffline: true
        });
        return;
      }

      const prevExpensesData = (prevDataRes?.data || []).map(e => ({
        ...e,
        isFromPreviousMonth: true,
        originalMonthName: prevMonth?.name
      }));

      const nextState = {
        expenses: expensesData || [],
        prevPendingExpenses: prevExpensesData,
        balances: balancesData || { caixabank: 0, hucha: 0, ing_nomina: 0, ing_naranja: 0 },
        loading: false,
        isOffline: false
      };
      set(nextState);
      saveStoreToCache({ ...get(), ...nextState }, true);
    } catch (err) {
      console.error('Error in fetchMonthData:', err);
      set({ loading: false, isOffline: true });
    }
  },

  addExpense: async (expense) => {
    const { selectedMonthId } = get();
    const {
      id: providedId,
      created_at: _createdAt,
      loanId: _loanId,
      cardId: _cardId,
      chargeCardId: _chargeCardId,
      chargeRevolving: _chargeRevolving,
      isFixed: _isFixed,
      category: _category,
      ...cleanExpense
    } = expense;

    const recordId = providedId || safeUuid();
    const payload = { ...cleanExpense, id: recordId, month_id: selectedMonthId };
    const localRecord = { ...payload, created_at: new Date().toISOString() };

    set(state => {
      const nextExpenses = [...state.expenses, localRecord];
      saveStoreToCache({ ...state, expenses: nextExpenses });
      return { expenses: nextExpenses, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { data, error } = await supabase.from('expenses').insert(payload).select().single();
      if (!error && data) {
        set(state => {
          const nextExpenses = state.expenses.map(e => e.id === recordId ? data : e);
          saveStoreToCache({ ...state, expenses: nextExpenses });
          return { expenses: nextExpenses, isOffline: false };
        });
        return { data, error: null };
      }
      const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: localRecord, error, savedLocally: true };
    } catch (err) {
      const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: localRecord, error: err, savedLocally: true };
    }
  },

  updateExpense: async (id, updates) => {
    const {
      id: _id,
      created_at: _createdAt,
      month_id: _monthId,
      loanId: _loanId,
      cardId: _cardId,
      chargeCardId: _chargeCardId,
      chargeRevolving: _chargeRevolving,
      isFixed: _isFixed,
      category: _category,
      ...cleanUpdates
    } = updates;

    const prevPendingExp = (get().prevPendingExpenses || []).find(e => e.id === id);

    set(state => {
      const nextExpenses = state.expenses.map(e => e.id === id ? { ...e, ...cleanUpdates } : e);
      const nextPrev = (state.prevPendingExpenses || []).map(e => e.id === id ? { ...e, ...cleanUpdates } : e);
      saveStoreToCache({ ...state, expenses: nextExpenses, prevPendingExpenses: nextPrev });
      return { expenses: nextExpenses, prevPendingExpenses: nextPrev, dataVersion: state.dataVersion + 1 };
    });

    const syncPrevPendingAdjustment = async () => {
      if (!prevPendingExp) return;
      const prevStatus = prevPendingExp.estado;
      const nextStatus = cleanUpdates.estado;
      if (!nextStatus || prevStatus === nextStatus) return;
      if (!((prevStatus === 'X' && nextStatus === 'P') || (prevStatus === 'P' && nextStatus === 'X'))) return;

      const meta = getLinkInfo(cleanUpdates.concepto ?? prevPendingExp.concepto);
      const amount = Number(cleanUpdates.importe ?? prevPendingExp.importe) || 0;
      if (meta.chargeCardId) return;

      if (!meta.loanId) {
        const resolvedCard = get().cards.find(c =>
          meta.cardId ? String(meta.cardId) === String(c.id) : isCardMatching(meta.concept, null, c)
        );
        if (resolvedCard) {
          const delta = nextStatus === 'P' ? -amount : amount;
          const nextPendiente = Math.max(0, (resolvedCard.pendiente || 0) + delta);
          const nextDisponible = (resolvedCard.credito || 0) - nextPendiente;
          const nextCuota = isEndOfMonthPaymentCard(resolvedCard)
            ? Math.min(Math.max(0, (resolvedCard.cuota || 0) + delta), nextPendiente)
            : Math.min(resolvedCard.cuota || 0, nextPendiente);
          await get().updateCard(resolvedCard.id, {
            pendiente: nextPendiente,
            disponible: nextDisponible,
            cuota: nextCuota,
          });
          return;
        }
      }

      if (!meta.cardId) {
        const resolvedLoan = get().loans.find(l => isLoanMatching(meta.concept, meta.loanId, l));
        if (resolvedLoan) {
          const hasStoredPendiente =
            resolvedLoan.pendiente !== null &&
            resolvedLoan.pendiente !== undefined &&
            resolvedLoan.pendiente !== '' &&
            !isNaN(Number(resolvedLoan.pendiente));
          const basePendiente = hasStoredPendiente
            ? Number(resolvedLoan.pendiente)
            : (resolvedLoan.faltan || 0) * (resolvedLoan.cuota || 0);
          const stepAmount = amount || Number(resolvedLoan.cuota) || 0;
          if (nextStatus === 'P') {
            const nextFaltan = Math.max(0, (resolvedLoan.faltan || 0) - 1);
            const nextPendiente = nextFaltan === 0 ? 0 : Math.max(0, basePendiente - stepAmount);
            await get().updateLoan(resolvedLoan.id, { faltan: nextFaltan, pendiente: nextPendiente });
          } else {
            const nextFaltan = (resolvedLoan.faltan || 0) + 1;
            const nextPendiente = basePendiente + stepAmount;
            await get().updateLoan(resolvedLoan.id, { faltan: nextFaltan, pendiente: nextPendiente });
          }
        }
      }
    };

    try {
      const { error } = await supabase.from('expenses').update(cleanUpdates).eq('id', id);
      await syncPrevPendingAdjustment();
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'update', recordId: id, payload: cleanUpdates });
        set({ pendingSyncCount, isOffline: true });
        return { error, savedLocally: true };
      }
      return { success: true };
    } catch (err) {
      await syncPrevPendingAdjustment();
      const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'update', recordId: id, payload: cleanUpdates });
      set({ pendingSyncCount, isOffline: true });
      return { error: err, savedLocally: true };
    }
  },

  deleteExpense: async (id) => {
    set(state => {
      const nextExpenses = state.expenses.filter(e => e.id !== id);
      const nextPrev = (state.prevPendingExpenses || []).filter(e => e.id !== id);
      saveStoreToCache({ ...state, expenses: nextExpenses, prevPendingExpenses: nextPrev });
      return { expenses: nextExpenses, prevPendingExpenses: nextPrev, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { error } = await supabase.from('expenses').delete().eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'delete', recordId: id });
        set({ pendingSyncCount, isOffline: true });
        return { error, savedLocally: true };
      }
      return { error: null, savedLocally: false };
    } catch (err) {
      const pendingSyncCount = enqueueSyncOperation({ table: 'expenses', op: 'delete', recordId: id });
      set({ pendingSyncCount, isOffline: true });
      return { error: err, savedLocally: true };
    }
  },

  resetExpensesState: async (entidad) => {
    const { expenses } = get();
    const prevExpenses = [...expenses];

    const newExpenses = expenses.map((e) => {
      if (entidad === 'ALL' || e.entidad === entidad) {
        return { ...e, estado: e.estado === 'P' ? 'X' : e.estado };
      }
      return e;
    });
    set(state => {
      saveStoreToCache({ ...state, expenses: newExpenses });
      return { expenses: newExpenses, dataVersion: state.dataVersion + 1 };
    });

    const updates = newExpenses.filter(e => e.estado !== prevExpenses.find(p => p.id === e.id)?.estado);
    const idsToReset = updates.map(u => u.id);
    if (idsToReset.length > 0) {
      try {
        const { error } = await supabase.from('expenses').update({ estado: 'X' }).in('id', idsToReset);
        if (error) throw error;
      } catch (err) {
        console.warn('Error al resetear estados en Supabase (encolado offline):', err);
        let count = get().pendingSyncCount;
        for (const id of idsToReset) {
          count = enqueueSyncOperation({ table: 'expenses', op: 'update', recordId: id, payload: { estado: 'X' } });
        }
        set({ pendingSyncCount: count, isOffline: true });
      }
    }
  },

  // CRUD ENTITIES
  addEntity: async (entity) => {
    const recordId = entity.id || safeUuid();
    const payload = { ...entity, id: recordId };
    set(state => {
      const next = [...state.entities, payload];
      saveStoreToCache({ ...state, entities: next });
      return { entities: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { data, error } = await supabase.from('entities').insert(payload).select().single();
      if (!error && data) {
        set(state => {
          const next = state.entities.map(e => e.id === recordId ? data : e);
          saveStoreToCache({ ...state, entities: next });
          return { entities: next };
        });
        return { data, error: null };
      }
      const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: payload, error: null, savedLocally: true };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: payload, error: null, savedLocally: true };
    }
  },

  updateEntity: async (id, updates) => {
    const { id: _id, created_at: _createdAt, ...cleanUpdates } = updates;
    set(state => {
      const next = state.entities.map(e => e.id === id ? { ...e, ...cleanUpdates } : e);
      saveStoreToCache({ ...state, entities: next });
      return { entities: next, dataVersion: state.dataVersion + 1 };
    });
    try {
      const { error } = await supabase.from('entities').update(cleanUpdates).eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'update', recordId: id, payload: cleanUpdates });
        set({ pendingSyncCount, isOffline: true });
        return { error, savedLocally: true };
      }
      return { error: null };
    } catch (err) {
      const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'update', recordId: id, payload: cleanUpdates });
      set({ pendingSyncCount, isOffline: true });
      return { error: err, savedLocally: true };
    }
  },

  deleteEntity: async (id) => {
    set(state => {
      const next = state.entities.filter(e => e.id !== id);
      saveStoreToCache({ ...state, entities: next });
      return { entities: next, dataVersion: state.dataVersion + 1 };
    });
    try {
      const { error } = await supabase.from('entities').delete().eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'delete', recordId: id });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'entities', op: 'delete', recordId: id });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  // CRUD CARDS
  addCard: async (card) => {
    const {
      id: providedId,
      isPaidThisMonth: _isPaidThisMonth,
      paidAmount: _paidAmount,
      chargedAmount: _chargedAmount,
      chargedToReceiptAmount: _chargedToReceiptAmount,
      entidad: _entidad,
      ...cleanCard
    } = card;
    const recordId = providedId || safeUuid();
    const adjustedCard = { ...cleanCard, id: recordId, cuota: Math.min(cleanCard.cuota, cleanCard.pendiente) };

    set(state => {
      const next = [...state.cards, adjustedCard];
      saveStoreToCache({ ...state, cards: next });
      return { cards: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { data, error } = await supabase.from('cards').insert(adjustedCard).select().single();
      if (!error && data) {
        set(state => {
          const next = state.cards.map(c => c.id === recordId ? data : c);
          saveStoreToCache({ ...state, cards: next });
          return { cards: next };
        });
        return { data, error: null };
      }
      const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'insert', recordId, payload: adjustedCard });
      set({ pendingSyncCount, isOffline: true });
      return { data: adjustedCard, error: null, savedLocally: true };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'insert', recordId, payload: adjustedCard });
      set({ pendingSyncCount, isOffline: true });
      return { data: adjustedCard, error: null, savedLocally: true };
    }
  },

  updateCard: async (id, updates) => {
    const prev = get().cards;
    const card = prev.find(c => c.id === id);
    const nextPendiente = updates.pendiente !== undefined ? updates.pendiente : (card ? card.pendiente : 0);
    const nextCuota = updates.cuota !== undefined ? updates.cuota : (card ? card.cuota : 0);
    const adjustedCuota = Math.min(nextCuota, nextPendiente);

    const {
      id: _id,
      created_at: _createdAt,
      isPaidThisMonth: _isPaidThisMonth,
      paidAmount: _paidAmount,
      chargedAmount: _chargedAmount,
      chargedToReceiptAmount: _chargedToReceiptAmount,
      entidad: _entidad,
      ...cleanUpdates
    } = { ...updates, cuota: adjustedCuota };

    set(state => {
      const next = state.cards.map(c => c.id === id ? { ...c, ...cleanUpdates } : c);
      saveStoreToCache({ ...state, cards: next });
      return { cards: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { error } = await supabase.from('cards').update(cleanUpdates).eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'update', recordId: id, payload: cleanUpdates });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'update', recordId: id, payload: cleanUpdates });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  deleteCard: async (id) => {
    set(state => {
      const next = state.cards.filter(c => c.id !== id);
      saveStoreToCache({ ...state, cards: next });
      return { cards: next, dataVersion: state.dataVersion + 1 };
    });
    try {
      const { error } = await supabase.from('cards').delete().eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'delete', recordId: id });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'cards', op: 'delete', recordId: id });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  // CRUD LOANS
  addLoan: async (loan) => {
    const {
      id: providedId,
      isPaidThisMonth: _isPaidThisMonth,
      paidCount: _paidCount,
      paidAmount: _paidAmount,
      ...cleanLoan
    } = loan;
    const recordId = providedId || safeUuid();
    const hasManualPendiente =
      cleanLoan.pendiente !== undefined &&
      cleanLoan.pendiente !== null &&
      cleanLoan.pendiente !== '' &&
      Number.isFinite(Number(cleanLoan.pendiente)) &&
      Number(cleanLoan.pendiente) >= 0;
    const resolvedPendiente = hasManualPendiente
      ? Number(cleanLoan.pendiente)
      : (cleanLoan.faltan || 0) * (cleanLoan.cuota || 0);
    const adjustedLoan = { ...cleanLoan, id: recordId, pendiente: resolvedPendiente };

    set(state => {
      const next = [...state.loans, adjustedLoan];
      saveStoreToCache({ ...state, loans: next });
      return { loans: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { data, error } = await supabase.from('loans').insert(adjustedLoan).select().single();
      if (!error && data) {
        set(state => {
          const next = state.loans.map(l => l.id === recordId ? data : l);
          saveStoreToCache({ ...state, loans: next });
          return { loans: next };
        });
        return { data, error: null };
      }
      const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'insert', recordId, payload: adjustedLoan });
      set({ pendingSyncCount, isOffline: true });
      return { data: adjustedLoan, error: null, savedLocally: true };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'insert', recordId, payload: adjustedLoan });
      set({ pendingSyncCount, isOffline: true });
      return { data: adjustedLoan, error: null, savedLocally: true };
    }
  },

  updateLoan: async (id, updates) => {
    const prev = get().loans;
    const loan = prev.find(l => l.id === id);
    const nextFaltan = updates.faltan !== undefined ? updates.faltan : (loan ? loan.faltan : 0);
    const nextCuota = updates.cuota !== undefined ? updates.cuota : (loan ? loan.cuota : 0);
    const hasManualPendiente =
      updates.pendiente !== undefined &&
      updates.pendiente !== null &&
      updates.pendiente !== '' &&
      Number.isFinite(Number(updates.pendiente)) &&
      Number(updates.pendiente) >= 0;
    const nextPendiente = hasManualPendiente
      ? Number(updates.pendiente)
      : (loan?.pendiente ?? (nextFaltan * nextCuota));

    const {
      id: _id,
      created_at: _createdAt,
      isPaidThisMonth: _isPaidThisMonth,
      paidCount: _paidCount,
      paidAmount: _paidAmount,
      ...cleanUpdates
    } = { ...updates, faltan: nextFaltan, cuota: nextCuota, pendiente: nextPendiente };

    set(state => {
      const next = state.loans.map(l => l.id === id ? { ...l, ...cleanUpdates } : l);
      saveStoreToCache({ ...state, loans: next });
      return { loans: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { error } = await supabase.from('loans').update(cleanUpdates).eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'update', recordId: id, payload: cleanUpdates });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'update', recordId: id, payload: cleanUpdates });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  deleteLoan: async (id) => {
    set(state => {
      const next = state.loans.filter(l => l.id !== id);
      saveStoreToCache({ ...state, loans: next });
      return { loans: next, dataVersion: state.dataVersion + 1 };
    });
    try {
      const { error } = await supabase.from('loans').delete().eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'delete', recordId: id });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'loans', op: 'delete', recordId: id });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  // CRUD REMINDERS
  addReminder: async (reminder) => {
    const recordId = reminder.id || safeUuid();
    const payload = { ...reminder, id: recordId };
    const localRecord = { ...payload, created_at: new Date().toISOString() };

    set(state => {
      const next = [localRecord, ...state.reminders];
      saveStoreToCache({ ...state, reminders: next });
      return { reminders: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { data, error } = await supabase.from('reminders').insert(payload).select().single();
      if (!error && data) {
        set(state => {
          const next = state.reminders.map(r => r.id === recordId ? data : r);
          saveStoreToCache({ ...state, reminders: next });
          return { reminders: next };
        });
        return { data, error: null };
      }
      const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: localRecord, error: null, savedLocally: true };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'insert', recordId, payload });
      set({ pendingSyncCount, isOffline: true });
      return { data: localRecord, error: null, savedLocally: true };
    }
  },

  updateReminder: async (id, updates) => {
    const { id: _id, created_at: _createdAt, ...cleanUpdates } = updates;
    set(state => {
      const next = state.reminders.map(r => r.id === id ? { ...r, ...cleanUpdates } : r);
      saveStoreToCache({ ...state, reminders: next });
      return { reminders: next, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { error } = await supabase.from('reminders').update(cleanUpdates).eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'update', recordId: id, payload: cleanUpdates });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'update', recordId: id, payload: cleanUpdates });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  deleteReminder: async (id) => {
    set(state => {
      const next = state.reminders.filter(r => r.id !== id);
      saveStoreToCache({ ...state, reminders: next });
      return { reminders: next, dataVersion: state.dataVersion + 1 };
    });
    try {
      const { error } = await supabase.from('reminders').delete().eq('id', id);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'delete', recordId: id });
        set({ pendingSyncCount, isOffline: true });
        return { error: null, savedLocally: true };
      }
      return { error: null };
    } catch {
      const pendingSyncCount = enqueueSyncOperation({ table: 'reminders', op: 'delete', recordId: id });
      set({ pendingSyncCount, isOffline: true });
      return { error: null, savedLocally: true };
    }
  },

  updateBalance: async (account, value) => {
    const { balances, selectedMonthId } = get();
    const newBalances = { ...balances, [account]: value };

    set(state => {
      saveStoreToCache({ ...state, balances: newBalances });
      return { balances: newBalances, dataVersion: state.dataVersion + 1 };
    });

    try {
      const { error } = await supabase.from('balances').update({ [account]: value }).eq('month_id', selectedMonthId);
      if (error) {
        const pendingSyncCount = enqueueSyncOperation({
          table: 'balances',
          op: 'update',
          recordId: selectedMonthId,
          matchField: 'month_id',
          payload: { [account]: value },
        });
        set({ pendingSyncCount, isOffline: true });
      }
    } catch {
      const pendingSyncCount = enqueueSyncOperation({
        table: 'balances',
        op: 'update',
        recordId: selectedMonthId,
        matchField: 'month_id',
        payload: { [account]: value },
      });
      set({ pendingSyncCount, isOffline: true });
    }
  },

  closeAndCreateMonth: async (currentMonthId, newMonthName) => {
    set({ loading: true });
    try {
      if (readSyncQueue().length > 0) {
        await get().flushSyncQueue();
        if (readSyncQueue().length > 0) {
          throw new Error('Hay cambios locales sin sincronizar. Conéctate a Internet antes de cerrar el mes.');
        }
      }

      let newMonth;
      const { data: existingMonths } = await supabase
        .from('months')
        .select('*')
        .eq('name', newMonthName);

      if (existingMonths && existingMonths.length > 0) {
        newMonth = existingMonths[0];
      } else {
        const { data: createdMonth, error: newMonthError } = await supabase
          .from('months')
          .insert({ name: newMonthName, status: 'open' })
          .select()
          .single();

        if (newMonthError || !createdMonth) {
          throw new Error('Error al crear el nuevo mes: ' + newMonthError?.message);
        }
        newMonth = createdMonth;
      }

      const { error: closeMonthError } = await supabase
        .from('months')
        .update({ status: 'closed' })
        .neq('id', newMonth.id);

      if (closeMonthError) {
        throw new Error('Error al cerrar los meses anteriores: ' + closeMonthError.message);
      }

      const { data: currentExpenses, error: fetchExpensesError } = await supabase
        .from('expenses')
        .select('*')
        .eq('month_id', currentMonthId);

      if (fetchExpensesError) {
        throw new Error('Error al obtener gastos para clonar: ' + fetchExpensesError.message);
      }

      const { balances } = get();
      const { data: existingTargetBalance } = await supabase
        .from('balances')
        .select('*')
        .eq('month_id', newMonth.id)
        .maybeSingle();

      if (existingTargetBalance) {
        await supabase
          .from('balances')
          .update({
            caixabank: balances.caixabank || 0,
            hucha: balances.hucha || 0,
            ing_nomina: balances.ing_nomina || 0,
            ing_naranja: balances.ing_naranja || 0
          })
          .eq('id', existingTargetBalance.id);
      } else {
        const newBalanceObj = {
          month_id: newMonth.id,
          caixabank: balances.caixabank || 0,
          hucha: balances.hucha || 0,
          ing_nomina: balances.ing_nomina || 0,
          ing_naranja: balances.ing_naranja || 0
        };
        const { error: balanceError } = await supabase
          .from('balances')
          .insert(newBalanceObj);

        if (balanceError) {
          throw new Error('Error al inicializar los saldos: ' + balanceError.message);
        }
      }

      if (currentExpenses && currentExpenses.length > 0) {
        const { loans, cards } = get();

        const loanPaidCounts = {};
        const loanPaidAmounts = {};
        const cardPaidTotals = {};
        const cardChargedTotals = {};
        const cardChargedReceiptTotals = {};

        for (const exp of currentExpenses) {
          const meta = getLinkInfo(exp.concepto);
          const amount = Number(exp.importe) || 0;

          if (meta.chargeCardId && exp.estado !== '-') {
            cardChargedTotals[meta.chargeCardId] = (cardChargedTotals[meta.chargeCardId] || 0) + amount;
            if (!meta.chargeRevolving) {
              cardChargedReceiptTotals[meta.chargeCardId] = (cardChargedReceiptTotals[meta.chargeCardId] || 0) + amount;
            }
          }

          if (exp.estado === 'P') {
            if (!meta.chargeCardId && !meta.cardId) {
              const resolvedLoan = loans.find(l => isLoanMatching(meta.concept, meta.loanId, l));
              if (resolvedLoan) {
                loanPaidCounts[resolvedLoan.id] = (loanPaidCounts[resolvedLoan.id] || 0) + 1;
                loanPaidAmounts[resolvedLoan.id] =
                  (loanPaidAmounts[resolvedLoan.id] || 0) + (amount || Number(resolvedLoan.cuota) || 0);
              }
            }

            if (!meta.chargeCardId && !meta.loanId) {
              const resolvedCard = cards.find(c =>
                meta.cardId ? meta.cardId === c.id : isCardMatching(meta.concept, null, c)
              );
              if (resolvedCard) {
                cardPaidTotals[resolvedCard.id] = (cardPaidTotals[resolvedCard.id] || 0) + amount;
              }
            }
          }
        }

        const finishedLoanIds = new Set();
        for (const loan of loans) {
          const paidCount = loanPaidCounts[loan.id] || 0;
          const paidAmount = loanPaidAmounts[loan.id] || 0;
          const nextFaltan = Math.max(0, (loan.faltan || 0) - paidCount);
          if (nextFaltan <= 0) {
            finishedLoanIds.add(loan.id);
          }
          if (paidCount > 0) {
            const hasStoredPendiente =
              loan.pendiente !== null &&
              loan.pendiente !== undefined &&
              loan.pendiente !== '' &&
              !isNaN(Number(loan.pendiente));
            const basePendiente = hasStoredPendiente
              ? Number(loan.pendiente)
              : (loan.faltan || 0) * (loan.cuota || 0);
            const nextPendiente = nextFaltan === 0 ? 0 : Math.max(0, basePendiente - paidAmount);
            const { error: loanUpdateError } = await supabase
              .from('loans')
              .update({ faltan: nextFaltan, pendiente: nextPendiente })
              .eq('id', loan.id);
            if (loanUpdateError) {
              throw new Error('Error al actualizar préstamo al cerrar mes: ' + loanUpdateError.message);
            }
          }
        }

        for (const card of cards) {
          const paidAmount = cardPaidTotals[card.id] || 0;
          const chargedAmount = cardChargedTotals[card.id] || 0;
          const chargedReceiptAmount = cardChargedReceiptTotals[card.id] || 0;
          if (paidAmount > 0 || chargedAmount > 0) {
            const nextPendiente = Math.max(0, (card.pendiente || 0) + chargedAmount - paidAmount);
            const nextDisponible = (card.credito || 0) - nextPendiente;
            const nextCuota = isEndOfMonthPaymentCard(card)
              ? Math.min(Math.max(0, (card.cuota || 0) - paidAmount) + chargedReceiptAmount, nextPendiente)
              : Math.min((card.cuota || 0) + chargedReceiptAmount, nextPendiente);
            const { error: cardUpdateError } = await supabase
              .from('cards')
              .update({ pendiente: nextPendiente, disponible: nextDisponible, cuota: nextCuota })
              .eq('id', card.id);
            if (cardUpdateError) {
              throw new Error('Error al actualizar tarjeta al cerrar mes: ' + cardUpdateError.message);
            }
          }
        }

        const clonedExpenses = currentExpenses
          .filter(exp => {
            const meta = getLinkInfo(exp.concepto);
            if (!meta.isFixed || meta.chargeCardId) return false;
            if (!meta.cardId) {
              const resolvedLoan = loans.find(l => isLoanMatching(meta.concept, meta.loanId, l));
              if (resolvedLoan && finishedLoanIds.has(resolvedLoan.id)) {
                return false;
              }
            }
            return true;
          })
          .map(exp => ({
            month_id: newMonth.id,
            dia: exp.dia,
            concepto: exp.concepto,
            importe: exp.importe,
            entidad: exp.entidad,
            estado: exp.estado === '-' ? '-' : 'X'
          }));

        if (clonedExpenses.length > 0) {
          const { error: insertExpensesError } = await supabase
            .from('expenses')
            .insert(clonedExpenses);

          if (insertExpensesError) {
            throw new Error('Error al clonar los gastos: ' + insertExpensesError.message);
          }
        }
      }

      await get().fetchInitialData();
      await get().fetchMonthData(newMonth.id);

      return { success: true };
    } catch (err) {
      console.error(err);
      set({ loading: false });
      return { success: false, error: err.message };
    }
  },

  revertMonthClose: async (monthToDeleteId, monthToReopenId) => {
    set({ loading: true });
    try {
      if (readSyncQueue().length > 0) {
        await get().flushSyncQueue();
        if (readSyncQueue().length > 0) {
          throw new Error('Hay cambios locales sin sincronizar. Conéctate a Internet antes de revertir el cierre.');
        }
      }

      const { loans, cards } = get();
      const { data: reopenedMonthExpenses, error: fetchReopenedError } = await supabase
        .from('expenses')
        .select('*')
        .eq('month_id', monthToReopenId);

      if (fetchReopenedError) {
        throw new Error('Error al leer los gastos del mes a reabrir: ' + fetchReopenedError.message);
      }

      const loanPaidCounts = {};
      const loanPaidAmounts = {};
      const cardPaidTotals = {};
      const cardChargedTotals = {};
      const cardChargedReceiptTotals = {};

      for (const exp of (reopenedMonthExpenses || [])) {
        const meta = getLinkInfo(exp.concepto);
        const amount = Number(exp.importe) || 0;

        if (meta.chargeCardId && exp.estado !== '-') {
          cardChargedTotals[meta.chargeCardId] = (cardChargedTotals[meta.chargeCardId] || 0) + amount;
          if (!meta.chargeRevolving) {
            cardChargedReceiptTotals[meta.chargeCardId] = (cardChargedReceiptTotals[meta.chargeCardId] || 0) + amount;
          }
        }

        if (exp.estado === 'P') {
          if (!meta.chargeCardId && !meta.cardId) {
            const resolvedLoan = loans.find(l => isLoanMatching(meta.concept, meta.loanId, l));
            if (resolvedLoan) {
              loanPaidCounts[resolvedLoan.id] = (loanPaidCounts[resolvedLoan.id] || 0) + 1;
              loanPaidAmounts[resolvedLoan.id] =
                (loanPaidAmounts[resolvedLoan.id] || 0) + (amount || Number(resolvedLoan.cuota) || 0);
            }
          }

          if (!meta.chargeCardId && !meta.loanId) {
            const resolvedCard = cards.find(c =>
              meta.cardId ? meta.cardId === c.id : isCardMatching(meta.concept, null, c)
            );
            if (resolvedCard) {
              cardPaidTotals[resolvedCard.id] = (cardPaidTotals[resolvedCard.id] || 0) + amount;
            }
          }
        }
      }

      for (const loan of loans) {
        const paidCount = loanPaidCounts[loan.id] || 0;
        const paidAmount = loanPaidAmounts[loan.id] || 0;
        if (paidCount > 0) {
          const nextFaltan = (loan.faltan || 0) + paidCount;
          const hasStoredPendiente =
            loan.pendiente !== null &&
            loan.pendiente !== undefined &&
            loan.pendiente !== '' &&
            !isNaN(Number(loan.pendiente));
          const basePendiente = hasStoredPendiente
            ? Number(loan.pendiente)
            : (loan.faltan || 0) * (loan.cuota || 0);
          const nextPendiente = basePendiente + paidAmount;
          const { error: loanRevertError } = await supabase
            .from('loans')
            .update({ faltan: nextFaltan, pendiente: nextPendiente })
            .eq('id', loan.id);
          if (loanRevertError) {
            throw new Error('Error al restaurar el préstamo al revertir cierre: ' + loanRevertError.message);
          }
        }
      }

      for (const card of cards) {
        const paidAmount = cardPaidTotals[card.id] || 0;
        const chargedAmount = cardChargedTotals[card.id] || 0;
        const chargedReceiptAmount = cardChargedReceiptTotals[card.id] || 0;
        if (paidAmount > 0 || chargedAmount > 0) {
          const nextPendiente = Math.max(0, (card.pendiente || 0) + paidAmount - chargedAmount);
          const nextDisponible = (card.credito || 0) - nextPendiente;
          const nextCuota = Math.min(Math.max(0, (card.cuota || 0) - chargedReceiptAmount), nextPendiente);
          const { error: cardRevertError } = await supabase
            .from('cards')
            .update({ pendiente: nextPendiente, disponible: nextDisponible, cuota: nextCuota })
            .eq('id', card.id);
          if (cardRevertError) {
            throw new Error('Error al restaurar la tarjeta al revertir cierre: ' + cardRevertError.message);
          }
        }
      }

      const { error: deleteExpensesError } = await supabase
        .from('expenses')
        .delete()
        .eq('month_id', monthToDeleteId);

      if (deleteExpensesError) {
        throw new Error('Error al eliminar los gastos del mes: ' + deleteExpensesError.message);
      }

      const { error: deleteBalancesError } = await supabase
        .from('balances')
        .delete()
        .eq('month_id', monthToDeleteId);

      if (deleteBalancesError) {
        throw new Error('Error al eliminar los saldos del mes: ' + deleteBalancesError.message);
      }

      const { error: deleteMonthError } = await supabase
        .from('months')
        .delete()
        .eq('id', monthToDeleteId);

      if (deleteMonthError) {
        throw new Error('Error al eliminar el registro del mes: ' + deleteMonthError.message);
      }

      const { error: reopenMonthError } = await supabase
        .from('months')
        .update({ status: 'open' })
        .eq('id', monthToReopenId);

      if (reopenMonthError) {
        throw new Error('Error al reabrir el mes anterior: ' + reopenMonthError.message);
      }

      await get().fetchInitialData();
      await get().fetchMonthData(monthToReopenId);

      return { success: true };
    } catch (err) {
      console.error(err);
      set({ loading: false });
      return { success: false, error: err.message };
    }
  },

  getDynamicLoans: () => computeDynamicLoans(get().loans, get().expenses),
  getDynamicCards: () => computeDynamicCards(get().cards, get().expenses),
  getUnlistedCardReceipts: () => computeUnlistedCardReceipts(get().cards, get().expenses),

  exportAllData: async () => {
    const [
      { data: months },
      { data: entities },
      { data: expenses },
      { data: balances },
      { data: loans },
      { data: cards },
      { data: reminders }
    ] = await Promise.all([
      supabase.from('months').select('*'),
      supabase.from('entities').select('*'),
      supabase.from('expenses').select('*'),
      supabase.from('balances').select('*'),
      supabase.from('loans').select('*'),
      supabase.from('cards').select('*'),
      supabase.from('reminders').select('*')
    ]);
    return { months, entities, expenses, balances, loans, cards, reminders };
  },

  importAllData: async (data) => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      throw new Error('El archivo JSON no tiene un formato de copia válido.');
    }

    const { months, entities, expenses, balances, loans, cards, reminders } = data;
    if (!Array.isArray(months) || months.length === 0) {
      throw new Error('La copia debe contener al menos un mes válido.');
    }

    const optionalTables = { entities, expenses, balances, loans, cards, reminders };
    for (const [tableName, rows] of Object.entries(optionalTables)) {
      if (rows !== undefined && !Array.isArray(rows)) {
        throw new Error(`El campo "${tableName}" de la copia no tiene un formato válido.`);
      }
    }

    const deleteOrder = ['expenses', 'balances', 'cards', 'loans', 'reminders', 'months', 'entities'];
    for (const table of deleteOrder) {
      const { error } = await supabase
        .from(table)
        .delete()
        .neq('id', '00000000-0000-0000-0000-000000000000');
      if (error) {
        throw new Error(`Error al limpiar la tabla "${table}": ${error.message}`);
      }
    }

    const insertOrder = [
      ['entities', entities],
      ['months', months],
      ['loans', loans],
      ['cards', cards],
      ['balances', balances],
      ['expenses', expenses],
      ['reminders', reminders],
    ];
    for (const [table, rows] of insertOrder) {
      if (rows?.length) {
        const { error } = await supabase.from(table).insert(rows);
        if (error) {
          throw new Error(`Error al importar la tabla "${table}": ${error.message}`);
        }
      }
    }

    writeSyncQueue([]);
    set({ pendingSyncCount: 0 });
    await get().fetchInitialData();
  },
}));
