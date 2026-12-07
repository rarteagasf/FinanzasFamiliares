export const EXPENSE_CATEGORIES = [
  { id: 'vivienda', label: 'Vivienda y Hogar', color: '#4F6367' },
  { id: 'suministros', label: 'Suministros y Telecom.', color: '#3D5961' },
  { id: 'alimentacion', label: 'Alimentación', color: '#4B6F46' },
  { id: 'transporte', label: 'Vehículo y Transporte', color: '#9E6E22' },
  { id: 'financiero', label: 'Préstamos y Tarjetas', color: '#BA5E42' },
  { id: 'suscripciones', label: 'Suscripciones y Digital', color: '#5F7477' },
  { id: 'salud', label: 'Salud y Seguros', color: '#364E55' },
  { id: 'ocio', label: 'Ocio y Familia', color: '#B35B37' },
  { id: 'otros', label: 'Otros / Imprevistos', color: '#7D6B58' },
];

const CATEGORY_IDS = new Set(EXPENSE_CATEGORIES.map(c => c.id));

const TAG_REGEX = /\s*\[(?:loan|card|charge|cat):[^\]]+\]|\s*\[(?:once|fixed)\]/g;

export function getLocalIsoDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getScrollBehavior() {
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 'auto';
  }
  return 'smooth';
}

export function sanitizeSafeUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

let supportsDisplayTransition;
function canTransitionDisplay() {
  if (supportsDisplayTransition !== undefined) return supportsDisplayTransition;
  if (typeof window === 'undefined' || !window.CSS?.supports?.('transition-behavior', 'allow-discrete') || !document.body) {
    return false;
  }
  const probe = document.createElement('div');
  probe.style.cssText = 'transition: display 1s allow-discrete !important; display: block;';
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = 'none';
  supportsDisplayTransition = getComputedStyle(probe).display === 'block';
  probe.remove();
  return supportsDisplayTransition;
}

export function supportsTopLayerExit() {
  if (typeof window === 'undefined') return false;
  return Boolean(window.CSS?.supports?.('overlay', 'auto') && canTransitionDisplay());
}

export async function closeDialogWithFallback(dialog) {
  if (!dialog || !dialog.open) return;
  if (!supportsTopLayerExit()) {
    dialog.setAttribute('data-closing', '');
    const animations = dialog.getAnimations ? dialog.getAnimations({ subtree: true }) : [];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map(a => a.finished)),
        new Promise(r => setTimeout(r, 400)),
      ]);
    }
    if (!dialog.hasAttribute('data-closing')) return;
    dialog.removeAttribute('data-closing');
  }
  if (dialog.open) {
    dialog.close();
  }
}

export function safeUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getCategoryInfo(categoryId) {
  return EXPENSE_CATEGORIES.find(c => c.id === categoryId) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

export function inferExpenseCategory(concept, meta = {}) {
  if (meta.loanId || meta.cardId) {
    return 'financiero';
  }
  const norm = String(concept || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

  if (/(alquiler|comunidad|piso|hipoteca|ibi|basuras|hogar|ikea|ferreteria|mueble)/.test(norm)) {
    return 'vivienda';
  }
  if (/(endesa|luz|gas|agua|o2|telefonica|movistar|vodafone|orange|digi|movil|fibra|internet)/.test(norm)) {
    return 'suministros';
  }
  if (/(mercadona|super|supermercado|lidl|aldi|consum|dia\b|compra|fruta|carniceria|pescaderia|panaderia|alimentacion)/.test(norm)) {
    return 'alimentacion';
  }
  if (/(coche|itv|toyota|tren|renfe|metro|bus|gasolina|repsol|cepsa|taller|linea directa|revision coche|parking|peaje)/.test(norm)) {
    return 'transporte';
  }
  if (/(spotify|hbo|netflix|amazon prime|prime|google one|microsoft|luminar|anylist|apple|icloud|youtube|disney|suscripcion)/.test(norm)) {
    return 'suscripciones';
  }
  if (/(gimnasio|farmacia|medico|clinica|dentista|alianza|seguro vida|seguro medico|salud|optica)/.test(norm)) {
    return 'salud';
  }
  if (/(paga|ropa|zapatos|restaurante|bar|cafe|cine|ocio|regalo|juguete|peluqueria|vacaciones|hotel|viaje)/.test(norm)) {
    return 'ocio';
  }
  if (/(prestamo|visa|mastercard|carrefour|retenido|credito|recibo tarjeta|comision|banco)/.test(norm)) {
    return 'financiero';
  }
  return 'otros';
}

export function parseNum(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const str = String(value).replace(',', '.');
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

export function parseIntNum(value) {
  if (value === '' || value === null || value === undefined) return 0;
  const str = String(value).replace(',', '.');
  const num = parseInt(str, 10);
  return isNaN(num) ? 0 : num;
}

export function normalizeDecimalInput(value) {
  let str = String(value);
  if (str.includes('.') && str.includes(',')) {
    str = str.replace(/\./g, '');
  } else {
    str = str.replace(/\./g, ',');
  }
  const cleaned = str.match(/^-?[0-9,]*/)?.[0] || '';
  const idx = cleaned.indexOf(',');
  if (idx !== -1) {
    return cleaned.substring(0, idx + 1) + cleaned.substring(idx + 1).replace(/,/g, '');
  }
  return cleaned;
}

export function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-');
  if (!year || !month || !day) return dateStr;
  return `${day}/${month}/${year}`;
}

export function formatCurrency(value) {
  const num = Number(value);
  if (isNaN(num)) return '0,00 €';
  const fixed = Math.abs(num).toFixed(2);
  const [intPart, decPart] = fixed.split('.');
  const intFormatted = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sign = num < 0 ? '-' : '';
  return `${sign}${intFormatted},${decPart} €`;
}

export function formatNumber(value, options = {}) {
  const num = Number(value);
  if (isNaN(num)) return '0';
  return num.toLocaleString('es-ES', { minimumFractionDigits: 0, maximumFractionDigits: 2, ...options });
}

export function formatInputDecimal(value) {
  const num = Number(value);
  if (isNaN(num)) return '';
  return num.toFixed(2).replace('.', ',');
}

export function onNumKeyDown(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if ((e.key === 'Delete' && e.location === 3) || e.key === '.') {
    e.preventDefault();
    const input = e.target;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? start;
    input.setRangeText(',', start, end, 'end');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

export function getLinkInfo(concepto) {
  if (!concepto) {
    return {
      concept: '',
      loanId: null,
      cardId: null,
      chargeCardId: null,
      chargeRevolving: false,
      isFixed: true,
      category: 'otros',
      explicitCategory: null,
    };
  }

  const raw = String(concepto);
  const loanMatch = raw.match(/\[loan:([^\]]+)\]/);
  const cardMatch = raw.match(/\[card:([^\]]+)\]/);
  const chargeMatch = raw.match(/\[charge:([^:\]]+)(?::(rev))?\]/);
  const catMatch = raw.match(/\[cat:([^\]]+)\]/);
  const hasOnce = /\[once\]/.test(raw);
  const hasFixed = /\[fixed\]/.test(raw);

  const loanId = loanMatch ? loanMatch[1] : null;
  const cardId = !loanId && cardMatch ? cardMatch[1] : null;
  const chargeCardId = !loanId && !cardId && chargeMatch ? chargeMatch[1] : null;
  const chargeRevolving = Boolean(chargeCardId && chargeMatch?.[2] === 'rev');

  const isFixed = hasOnce ? false : hasFixed ? true : chargeCardId ? false : true;
  const cleanConcept = raw.replace(TAG_REGEX, '').trim();
  const explicitCategory = catMatch && CATEGORY_IDS.has(catMatch[1]) ? catMatch[1] : null;
  const category = explicitCategory || inferExpenseCategory(cleanConcept, { loanId, cardId, chargeCardId });

  return {
    concept: cleanConcept,
    loanId,
    cardId,
    chargeCardId,
    chargeRevolving,
    isFixed,
    category,
    explicitCategory,
  };
}

export const getExpenseMeta = getLinkInfo;

export function setLinkInfo(concept, loanId, cardId, options = {}) {
  const {
    chargeCardId = '',
    chargeRevolving = false,
    isFixed = true,
    category = '',
  } = options;

  let clean = concept ? String(concept).replace(TAG_REGEX, '').trim() : '';

  if (loanId) {
    clean += ` [loan:${loanId}]`;
  } else if (cardId) {
    clean += ` [card:${cardId}]`;
  } else if (chargeCardId) {
    clean += ` [charge:${chargeCardId}${chargeRevolving ? ':rev' : ''}]`;
  }

  if (chargeCardId) {
    if (isFixed === true) {
      clean += ' [fixed]';
    }
  } else if (isFixed === false) {
    clean += ' [once]';
  }

  if (category && CATEGORY_IDS.has(category)) {
    clean += ` [cat:${category}]`;
  }

  return clean.trim();
}

export const serializeExpenseConcept = setLinkInfo;

export function parseCardMeta(card) {
  if (!card) return { name: '', entidad: 'CAIXABANK' };
  const raw = String(card.tarjeta || '');
  const entMatch = raw.match(/\[ent:([^\]]+)\]/);
  const name = raw.replace(/\s*\[ent:[^\]]+\]/g, '').trim();
  let entidad = card.entidad || (entMatch ? entMatch[1].trim() : '');
  if (!entidad) {
    const str = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (str.includes('ing')) entidad = 'ING';
    else if (str.includes('caixa') || str.includes('carrefour')) entidad = 'CAIXABANK';
    else entidad = 'CAIXABANK';
  }
  return { name, entidad };
}

export function getCardName(card) {
  return parseCardMeta(card).name;
}

export function getCardEntity(card) {
  return parseCardMeta(card).entidad;
}

export function serializeCardName(name, entidad) {
  const clean = String(name || '').replace(/\s*\[ent:[^\]]+\]/g, '').trim();
  if (!entidad) return clean;
  return `${clean} [ent:${String(entidad).trim()}]`;
}

export function isEndOfMonthPaymentCard(card) {
  if (!card) return false;
  const cleanName = getCardName(card)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  if (cleanName.includes('credito')) return false;
  return cleanName.includes('contado') || (card.pendiente || 0) === 0 || cleanName.includes('visa');
}

export function getInputInfo(target) {
  if (!target || !(target instanceof HTMLInputElement)) return null;
  let label = '';
  const formGroup = target.closest('.form-group');
  if (formGroup) {
    label = formGroup.querySelector('label')?.textContent || '';
  } else {
    const td = target.closest('td');
    if (td) {
      const colIndex = td.cellIndex;
      const table = td.closest('table');
      const th = table?.querySelectorAll('thead th')?.[colIndex];
      if (th) {
        label = th.textContent || '';
      }
    }
  }
  if (!label) {
    label = target.placeholder || target.getAttribute('aria-label') || target.name || 'Campo numérico';
  }

  return {
    element: target,
    label: label.replace(/[*:]/g, '').trim(),
    value: target.value
  };
}

export function parseReminderForExpense(reminder, entities = [], loans = [], cards = []) {
  if (!reminder) {
    return {
      isFeasible: false,
      dia: new Date().getDate(),
      concepto: '',
      importe: '',
      entidad: entities?.[0]?.name || 'CAIXABANK',
      estado: 'X',
      loanId: '',
      cardId: '',
      chargeCardId: '',
      chargeRevolving: false,
      isFixed: false,
      category: 'otros',
    };
  }

  const rawText = String(reminder.texto || '').replace(TAG_REGEX, '').trim();
  const normalizedText = rawText.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

  const pureIncomeRegex = /^(?:cobrar|ingreso|cobro|recibir|ingresar)\s+(?:la\s+|el\s+)?(?:nomina|sueldo|pension|paro|prestacion|finiquito|devolucion\s+hacienda)\b/i;
  const isPureIncome = pureIncomeRegex.test(normalizedText);
  const isFeasible = !reminder.completado && !isPureIncome;

  const expenseKeywordRegex = /(?:pagar|pago|abonar|comprar|compra|transferencia|recibo|factura|cuota|alquiler|seguro|impuesto|taller|revision|suscripcion|renovar|deuda|tarjeta|prestamo)/i;
  const incomeKeywordRegex = /(?:cobrar|cobro|ingresar|ingreso|recibir|percibir|sueldo|nomina)/i;

  const currencyRegex = /(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|\$|euros?\b)/gi;
  const prepositionAmountRegex = /(?:\b(?:por|de|importe:?|total:?|precio:?|cantidad:?)\s+)(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/gi;
  const decimalNumberRegex = /\b(\d+(?:[.,]\d{1,2}))\b/g;
  const generalNumberRegex = /\b(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\b/g;

  const clauses = rawText.split(/(?:[.;\n]+|\b(?:cuando|si no|luego|despues|después)\b)/i)
    .map(c => c.trim())
    .filter(Boolean);

  let bestAmount = '';
  let bestClauseForConcept = '';

  for (const clause of clauses) {
    const normClause = clause.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    const isExpenseClause = expenseKeywordRegex.test(normClause);
    const isIncomeClause = incomeKeywordRegex.test(normClause);

    const matches = [...clause.matchAll(currencyRegex)];
    if (matches.length > 0) {
      const matchVal = matches[0][1];
      if (isExpenseClause && !isIncomeClause) {
        bestAmount = matchVal;
        bestClauseForConcept = clause;
        break;
      } else if (!isIncomeClause && !bestAmount) {
        bestAmount = matchVal;
        bestClauseForConcept = clause;
      }
    }
  }

  if (!bestAmount) {
    const allMatches = [...rawText.matchAll(currencyRegex)];
    if (allMatches.length > 0) {
      bestAmount = allMatches[allMatches.length - 1][1];
    }
  }

  if (!bestAmount) {
    const prepMatches = [...rawText.matchAll(prepositionAmountRegex)];
    if (prepMatches.length > 0) {
      bestAmount = prepMatches[0][1];
    }
  }

  if (!bestAmount) {
    const decMatches = [...rawText.matchAll(decimalNumberRegex)];
    if (decMatches.length > 0) {
      bestAmount = decMatches[0][1];
    }
  }

  if (!bestAmount) {
    const allNums = [...rawText.matchAll(generalNumberRegex)];
    for (const match of allNums) {
      const val = parseInt(match[1], 10);
      if (!isNaN(val) && (val < 2020 || val > 2035)) {
        bestAmount = match[1];
        break;
      }
    }
  }

  let conceptBase = bestClauseForConcept || rawText;
  conceptBase = conceptBase.split(/\b(?:o llamarlo|o llamar|si no he cobrado|si no cobro|cuando pueda)\b/i)[0].trim();
  conceptBase = conceptBase.replace(/\b(?:por\s+(?:un\s+)?importe(?:\s+de)?|por\s+valor(?:\s+de)?|por\s+la\s+cantidad(?:\s+de)?|presupuesto(?:\s+de)?|importe:?|total:?|precio:?|cantidad:?|por|de)\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|\$|euros?\b)?/gi, ' ');
  conceptBase = conceptBase.replace(/(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|\$|euros?\b)/gi, ' ');

  if (bestAmount) {
    const amountClean = bestAmount.trim();
    const dotVariant = amountClean.replace(',', '.');
    const commaVariant = amountClean.replace('.', ',');
    const escapeRegex = (s) => s.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const pattern = new RegExp(`\\b(?:${escapeRegex(dotVariant)}|${escapeRegex(commaVariant)})\\b`, 'gi');
    conceptBase = conceptBase.replace(pattern, ' ');
  }

  conceptBase = conceptBase.replace(/(?:€|\$|\beuros?\b)/gi, ' ');
  conceptBase = conceptBase.replace(/\b\d+[.,]\d{1,2}\b/g, ' ');
  conceptBase = conceptBase.replace(/^(?:recordatorio|recordar|nota):?\s*/i, '');
  conceptBase = conceptBase.replace(/^(?:tengo que|hay que|toca|debemos|debo|acordarse de|no olvidar)\s+/i, '');
  conceptBase = conceptBase.replace(/^(?:pagar|pago de|pago|abonar|abono de|liquidar|liquidación de|ingresar|hacer transferencia a|transferencia a|transferir a|transferir|comprar|compra de|pedir cita|pedir|solicitar)\s+(?:a|al|a la|el|la|los|las|un|una|unos|unas)?\s*/i, '');
  conceptBase = conceptBase.replace(/^(?:de|del|por|para|a|al)\s+/i, '');
  conceptBase = conceptBase.replace(/\s+(?:de|del|por|para|a|al|con|en)\s*$/i, '');
  conceptBase = conceptBase.replace(/\(\s*\)/g, ' ');
  conceptBase = conceptBase.replace(/\[\s*\]/g, ' ');
  conceptBase = conceptBase.replace(/^[\s,.:;_\-–—/|\\]+|[\s,.:;_\-–—/|\\]+$/g, '');
  conceptBase = conceptBase.replace(/\s{2,}/g, ' ').trim();

  if (!conceptBase || conceptBase.length < 2) {
    conceptBase = 'Gasto recordatorio';
  }

  const finalConcept = conceptBase.charAt(0).toUpperCase() + conceptBase.slice(1);

  let dia = new Date().getDate();
  if (reminder.fecha_limite) {
    const parts = reminder.fecha_limite.split('-');
    if (parts.length === 3) {
      const parsedDay = parseInt(parts[2], 10);
      if (!isNaN(parsedDay) && parsedDay >= 1 && parsedDay <= 31) {
        dia = parsedDay;
      }
    }
  }

  let matchedEntity = entities?.[0]?.name || 'CAIXABANK';
  if (normalizedText.includes('ing')) {
    matchedEntity = 'ING';
  } else if (normalizedText.includes('caixa')) {
    matchedEntity = 'CAIXABANK';
  } else {
    const foundEnt = entities.find(e => normalizedText.includes(e.name.toLowerCase()));
    if (foundEnt) matchedEntity = foundEnt.name;
  }

  let matchedLoanId = '';
  let matchedCardId = '';

  for (const loan of loans) {
    const loanName = loan.entidad.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (loanName && normalizedText.includes(loanName)) {
      matchedLoanId = loan.id;
      break;
    }
  }

  if (!matchedLoanId) {
    for (const card of cards) {
      const cardName = getCardName(card).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      if (cardName && normalizedText.includes(cardName)) {
        matchedCardId = card.id;
        break;
      }
    }
  }

  const category = inferExpenseCategory(finalConcept, { loanId: matchedLoanId, cardId: matchedCardId });

  return {
    isFeasible,
    dia,
    concepto: finalConcept,
    importe: bestAmount ? normalizeDecimalInput(bestAmount) : '',
    entidad: matchedEntity,
    estado: 'X',
    loanId: matchedLoanId,
    cardId: matchedCardId,
    chargeCardId: '',
    chargeRevolving: false,
    isFixed: false,
    category,
  };
}

export function applyValueToInput(inputElement, value) {
  if (!inputElement || !document.body.contains(inputElement)) return false;

  const isTypeNumber = inputElement.type === 'number';
  const formattedValue = isTypeNumber ? String(value) : formatInputDecimal(value);

  const nativeInputValueSetter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    'value'
  )?.set;

  if (nativeInputValueSetter) {
    nativeInputValueSetter.call(inputElement, formattedValue);
  } else {
    inputElement.value = formattedValue;
  }

  inputElement.dispatchEvent(new Event('input', { bubbles: true }));
  inputElement.dispatchEvent(new Event('change', { bubbles: true }));
  return true;
}
