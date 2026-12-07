import { useState, useEffect, useMemo, useId, useRef } from 'react';
import { useStore, computeDynamicLoans, computeDynamicCards } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import {
  parseNum,
  parseIntNum,
  normalizeDecimalInput,
  onNumKeyDown,
  formatNumber,
  formatInputDecimal,
  formatShortDate,
  getCardEntity,
  getCardName,
  serializeCardName,
  getScrollBehavior,
} from '../utils';
import { Plus, Edit2, Trash2, Check, X as XIcon } from 'lucide-react';
import CurrencyValue from './ui/CurrencyValue';
import Modal from './ui/Modal';
import ConfirmDialog from './ui/ConfirmDialog';
import { toast } from 'sonner';

export default function PlanningView() {
  const {
    loans,
    cards,
    expenses,
    entities,
    addLoan,
    updateLoan,
    deleteLoan,
    addCard,
    updateCard,
    deleteCard,
    targetCardId,
    targetCardTimestamp,
    clearTargetCard,
  } = useStore(
    useShallow(state => ({
      loans: state.loans,
      cards: state.cards,
      expenses: state.expenses,
      entities: state.entities,
      addLoan: state.addLoan,
      updateLoan: state.updateLoan,
      deleteLoan: state.deleteLoan,
      addCard: state.addCard,
      updateCard: state.updateCard,
      deleteCard: state.deleteCard,
      targetCardId: state.targetCardId,
      targetCardTimestamp: state.targetCardTimestamp,
      clearTargetCard: state.clearTargetCard,
    }))
  );

  useEffect(() => {
    if (targetCardId) {
      const scrollTimer = setTimeout(() => {
        const el = document.getElementById(`card-row-${targetCardId}`);
        if (el) {
          el.scrollIntoView({ behavior: getScrollBehavior(), block: 'center' });
        }
      }, 100);

      const clearTimer = setTimeout(() => {
        clearTargetCard();
      }, 3000);

      return () => {
        clearTimeout(scrollTimer);
        clearTimeout(clearTimer);
      };
    }
  }, [targetCardId, targetCardTimestamp, clearTargetCard]);

  const [isLoanModalOpen, setIsLoanModalOpen] = useState(false);
  const [isCardModalOpen, setIsCardModalOpen] = useState(false);

  const [loanForm, setLoanForm] = useState({
    entidad: '',
    capital_inicial: '',
    total_a_pagar: '',
    fecha_inicial: '',
    fecha_final: '',
    cuotas: '',
    interes: '0,00',
    cuota: '',
    faltan: '',
    pendiente: '',
  });

  const [cardForm, setCardForm] = useState({
    tarjeta: '',
    entidad: entities?.[0]?.name || 'CAIXABANK',
    credito: '',
    cuota: '',
    pendiente: '0,00',
    disponible: '',
  });

  const [editingLoanId, setEditingLoanId] = useState(null);
  const [inlineLoanForm, setInlineLoanForm] = useState({});

  const [editingCardId, setEditingCardId] = useState(null);
  const [inlineCardForm, setInlineCardForm] = useState({});
  const [isCuotaManuallyEdited, setIsCuotaManuallyEdited] = useState(false);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: async () => {} });
  const [loanErrors, setLoanErrors] = useState({});
  const [cardErrors, setCardErrors] = useState({});

  const loanModalId = useId();
  const cardModalId = useId();
  const loansHeadingId = useId();
  const cardsHeadingId = useId();

  const loanEntidadRef = useRef(null);
  const loanCapRef = useRef(null);
  const loanTotRef = useRef(null);
  const loanCuotasRef = useRef(null);
  const loanCuotaRef = useRef(null);
  const loanFaltanRef = useRef(null);
  const loanPendRef = useRef(null);

  const cardNameRef = useRef(null);
  const cardCreditoRef = useRef(null);
  const cardPendRef = useRef(null);
  const cardDispRef = useRef(null);
  const cardCuotaRef = useRef(null);

  const dynamicLoans = useMemo(() => computeDynamicLoans(loans, expenses), [loans, expenses]);
  const dynamicCards = useMemo(() => computeDynamicCards(cards, expenses), [cards, expenses]);

  const totalPrestamosCapital = dynamicLoans.reduce((acc, curr) => acc + curr.capital_inicial, 0);
  const totalPrestamosTotal = dynamicLoans.reduce((acc, curr) => acc + (curr.total_a_pagar || 0), 0);
  const totalPrestamosCuota = dynamicLoans.reduce((acc, curr) => acc + curr.cuota, 0);
  const totalPrestamosPendiente = dynamicLoans.reduce((acc, curr) => acc + curr.pendiente, 0);

  const totalTarjetasCredito = dynamicCards.reduce((acc, curr) => acc + curr.credito, 0);
  const totalTarjetasCuota = dynamicCards.reduce((acc, curr) => acc + curr.cuota, 0);
  const totalTarjetasPendiente = dynamicCards.reduce((acc, curr) => acc + Math.abs(curr.pendiente), 0);
  const totalTarjetasDisponible = dynamicCards.reduce((acc, curr) => acc + curr.disponible, 0);

  // --- LOANS ADD ---
  const openLoanModal = () => {
    setLoanErrors({});
    setLoanForm({
      entidad: '',
      capital_inicial: '',
      total_a_pagar: '',
      fecha_inicial: '',
      fecha_final: '',
      cuotas: '',
      interes: '0,00',
      cuota: '',
      faltan: '',
      pendiente: '',
    });
    setIsLoanModalOpen(true);
  };

  const saveNewLoan = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!loanForm.entidad.trim()) errs.entidad = 'La entidad es obligatoria.';
    if (loanForm.capital_inicial === '' || parseNum(loanForm.capital_inicial) < 0) errs.capital_inicial = 'Introduce un capital válido.';
    if (loanForm.total_a_pagar === '' || parseNum(loanForm.total_a_pagar) < 0) errs.total_a_pagar = 'Introduce un total válido.';
    if (loanForm.cuotas === '' || parseIntNum(loanForm.cuotas) < 1) errs.cuotas = 'Introduce al menos 1 cuota.';
    if (loanForm.cuota === '' || parseNum(loanForm.cuota) < 0) errs.cuota = 'Introduce una cuota válida.';
    if (loanForm.faltan === '' || parseIntNum(loanForm.faltan) < 0) errs.faltan = 'Introduce las cuotas restantes.';
    if (loanForm.pendiente !== '' && parseNum(loanForm.pendiente) < 0) errs.pendiente = 'El capital pendiente no puede ser negativo.';

    if (Object.keys(errs).length > 0) {
      setLoanErrors(errs);
      if (errs.entidad) loanEntidadRef.current?.focus();
      else if (errs.capital_inicial) loanCapRef.current?.focus();
      else if (errs.total_a_pagar) loanTotRef.current?.focus();
      else if (errs.cuotas) loanCuotasRef.current?.focus();
      else if (errs.cuota) loanCuotaRef.current?.focus();
      else if (errs.faltan) loanFaltanRef.current?.focus();
      else if (errs.pendiente) loanPendRef.current?.focus();
      return;
    }

    const faltanNum = parseIntNum(loanForm.faltan);
    const cuotaNum = parseNum(loanForm.cuota);
    const hasManualPendiente = loanForm.pendiente.trim() !== '';

    const payload = {
      entidad: loanForm.entidad.trim(),
      capital_inicial: parseNum(loanForm.capital_inicial),
      total_a_pagar: parseNum(loanForm.total_a_pagar),
      fecha_inicial: loanForm.fecha_inicial || null,
      fecha_final: loanForm.fecha_final || null,
      cuotas: parseIntNum(loanForm.cuotas),
      interes: parseNum(loanForm.interes),
      cuota: cuotaNum,
      faltan: faltanNum,
      pendiente: hasManualPendiente ? parseNum(loanForm.pendiente) : faltanNum * cuotaNum,
    };
    const res = await addLoan(payload);
    if (res?.savedLocally) toast.info('Préstamo guardado localmente');
    else if (!res?.error) toast.success('Préstamo añadido');
    else toast.error('Error al añadir');
    setIsLoanModalOpen(false);
  };

  const handleLoanDelete = (id) => {
    const loan = loans.find(l => l.id === id);
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar el préstamo "${loan?.entidad || ''}"?`,
      onConfirm: async () => {
        const res = await deleteLoan(id);
        if (res?.savedLocally) toast.info('Préstamo eliminado localmente');
        else if (!res?.error) toast.success('Préstamo eliminado');
        else toast.error('Error al eliminar préstamo');
      }
    });
  };

  // --- LOANS INLINE EDITING ---
  const startLoanEdit = (loan) => {
    setEditingLoanId(loan.id);
    setInlineLoanForm({
      ...loan,
      capital_inicial: formatInputDecimal(loan.capital_inicial),
      total_a_pagar: formatInputDecimal(loan.total_a_pagar || 0),
      interes: formatInputDecimal(loan.interes || 0),
      cuota: formatInputDecimal(loan.cuota),
      pendiente: formatInputDecimal(loan.pendiente),
    });
  };

  const saveInlineLoan = async () => {
    const dynamicLoan = dynamicLoans.find(l => l.id === editingLoanId);
    let faltanVal = parseIntNum(inlineLoanForm.faltan);
    let pendienteVal = parseNum(inlineLoanForm.pendiente);

    if (dynamicLoan && dynamicLoan.isPaidThisMonth) {
      faltanVal = faltanVal + (dynamicLoan.paidCount || 1);
      pendienteVal = pendienteVal + (dynamicLoan.paidAmount || (dynamicLoan.paidCount || 1) * dynamicLoan.cuota);
    }

    const saveData = {
      ...inlineLoanForm,
      cuotas: parseIntNum(inlineLoanForm.cuotas),
      faltan: faltanVal,
      capital_inicial: parseNum(inlineLoanForm.capital_inicial),
      total_a_pagar: parseNum(inlineLoanForm.total_a_pagar),
      interes: parseNum(inlineLoanForm.interes),
      cuota: parseNum(inlineLoanForm.cuota),
      pendiente: pendienteVal,
    };
    const res = await updateLoan(editingLoanId, saveData);
    if (res?.savedLocally) {
      toast.info('Préstamo guardado localmente');
      setEditingLoanId(null);
    } else if (!res?.error) {
      toast.success('Guardado');
      setEditingLoanId(null);
    } else {
      toast.error('Error al guardar');
    }
  };

  // --- CARDS ADD ---
  const openCardModal = () => {
    setCardErrors({});
    setCardForm({
      tarjeta: '',
      entidad: entities?.[0]?.name || 'CAIXABANK',
      credito: '',
      cuota: '0,00',
      pendiente: '0,00',
      disponible: '',
    });
    setIsCardModalOpen(true);
  };

  const handleNewCardChange = (field, value) => {
    if (cardErrors[field] || cardErrors.pendiente || cardErrors.disponible) {
      setCardErrors(prev => ({ ...prev, [field]: '', pendiente: '', disponible: '' }));
    }
    const cleaned = normalizeDecimalInput(value);
    const numVal = parseNum(cleaned);
    const next = { ...cardForm, [field]: cleaned };
    const creditoVal = field === 'credito' ? numVal : parseNum(cardForm.credito);
    const pendienteVal = field === 'pendiente' ? numVal : parseNum(cardForm.pendiente);

    if (field === 'credito') {
      next.disponible = formatInputDecimal(numVal - pendienteVal);
    } else if (field === 'pendiente') {
      next.disponible = formatInputDecimal(creditoVal - numVal);
      if (parseNum(cardForm.cuota) === 0) next.cuota = cleaned;
    } else if (field === 'disponible') {
      next.pendiente = formatInputDecimal(Math.max(0, creditoVal - numVal));
    }
    setCardForm(next);
  };

  const saveNewCard = async (e) => {
    e.preventDefault();
    const errs = {};
    if (!cardForm.tarjeta.trim()) errs.tarjeta = 'El nombre es obligatorio.';
    if (cardForm.credito === '' || parseNum(cardForm.credito) < 0) errs.credito = 'Introduce un crédito válido.';
    if (cardForm.pendiente === '' || parseNum(cardForm.pendiente) < 0) errs.pendiente = 'Introduce un pendiente válido.';
    if (cardForm.disponible === '') errs.disponible = 'Introduce el saldo disponible.';
    if (cardForm.cuota === '' || parseNum(cardForm.cuota) < 0) errs.cuota = 'Introduce una cuota válida.';

    if (Object.keys(errs).length > 0) {
      setCardErrors(errs);
      if (errs.tarjeta) cardNameRef.current?.focus();
      else if (errs.credito) cardCreditoRef.current?.focus();
      else if (errs.pendiente) cardPendRef.current?.focus();
      else if (errs.disponible) cardDispRef.current?.focus();
      else if (errs.cuota) cardCuotaRef.current?.focus();
      return;
    }

    const saveForm = {
      tarjeta: serializeCardName(cardForm.tarjeta, cardForm.entidad),
      credito: parseNum(cardForm.credito),
      pendiente: Math.abs(parseNum(cardForm.pendiente)),
      disponible: parseNum(cardForm.disponible),
      cuota: parseNum(cardForm.cuota),
    };
    const res = await addCard(saveForm);
    if (res?.savedLocally) toast.info('Tarjeta guardada localmente');
    else if (!res?.error) toast.success('Tarjeta añadida');
    else toast.error('Error al añadir');
    setIsCardModalOpen(false);
  };

  const handleCardDelete = (id) => {
    const card = cards.find(c => c.id === id);
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar la tarjeta "${getCardName(card)}"?`,
      onConfirm: async () => {
        const res = await deleteCard(id);
        if (res?.savedLocally) toast.info('Tarjeta eliminada localmente');
        else if (!res?.error) toast.success('Tarjeta eliminada');
        else toast.error('Error al eliminar tarjeta');
      }
    });
  };

  const isCarrefourContado = (name) => {
    if (!name) return false;
    const norm = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    return norm.includes('carrefour') && norm.includes('contado');
  };

  const cancelCardEdit = () => {
    setEditingCardId(null);
    setIsCuotaManuallyEdited(false);
  };

  // --- CARDS INLINE EDITING ---
  const startCardEdit = (card) => {
    setEditingCardId(card.id);
    setIsCuotaManuallyEdited(false);
    const cleanName = getCardName(card);
    const entity = getCardEntity(card);
    const pendFormatted = formatInputDecimal(Math.abs(card.pendiente));
    const isCarrefour = isCarrefourContado(cleanName);
    const initialCuota = (isCarrefour && (!card.cuota || card.cuota === 0))
      ? pendFormatted
      : formatInputDecimal(card.cuota);

    setInlineCardForm({
      ...card,
      tarjeta: cleanName,
      entidad: entity,
      pendiente: pendFormatted,
      credito: formatInputDecimal(card.credito),
      cuota: initialCuota,
      disponible: formatInputDecimal(card.disponible),
    });
  };

  const handleInlineCardChange = (field, value) => {
    const cleaned = normalizeDecimalInput(value);
    const numVal = parseNum(cleaned);
    const newForm = { ...inlineCardForm, [field]: cleaned };

    let cuotaEdited = isCuotaManuallyEdited;
    if (field === 'cuota') {
      cuotaEdited = true;
      setIsCuotaManuallyEdited(true);
    }

    const creditoVal = field === 'credito' ? numVal : parseNum(inlineCardForm.credito);
    const pendienteVal = field === 'pendiente' ? numVal : parseNum(inlineCardForm.pendiente);

    if (field === 'credito') {
      newForm.disponible = formatInputDecimal(numVal - pendienteVal);
    } else if (field === 'pendiente') {
      newForm.disponible = formatInputDecimal(creditoVal - numVal);
      if (isCarrefourContado(inlineCardForm.tarjeta) && !cuotaEdited) {
        newForm.cuota = cleaned;
      }
    } else if (field === 'disponible') {
      const calcPendiente = creditoVal - numVal;
      newForm.pendiente = formatInputDecimal(calcPendiente);
      if (isCarrefourContado(inlineCardForm.tarjeta) && !cuotaEdited) {
        newForm.cuota = formatInputDecimal(calcPendiente);
      }
    }
    setInlineCardForm(newForm);
  };

  const saveInlineCard = async () => {
    const rawCard = cards.find(c => c.id === editingCardId);
    const dynamicCard = dynamicCards.find(c => c.id === editingCardId);
    const creditoVal = parseNum(inlineCardForm.credito);
    let pendienteVal = Math.abs(parseNum(inlineCardForm.pendiente));
    let disponibleVal = parseNum(inlineCardForm.disponible);
    let cuotaVal = parseNum(inlineCardForm.cuota);

    if (dynamicCard) {
      pendienteVal = Math.max(0, pendienteVal + (dynamicCard.paidAmount || 0) - (dynamicCard.chargedAmount || 0));
      disponibleVal = creditoVal - pendienteVal;
      const appliedPaidToCuota = Math.min(dynamicCard.paidAmount || 0, Number(rawCard?.cuota) || 0);
      cuotaVal = Math.max(0, cuotaVal + appliedPaidToCuota - (dynamicCard.chargedToReceiptAmount || 0));
    }

    const saveForm = {
      ...inlineCardForm,
      tarjeta: serializeCardName(inlineCardForm.tarjeta, inlineCardForm.entidad),
      credito: creditoVal,
      pendiente: pendienteVal,
      cuota: cuotaVal,
      disponible: disponibleVal,
    };
    const res = await updateCard(editingCardId, saveForm);
    if (res?.savedLocally) {
      toast.info('Tarjeta guardada localmente');
      cancelCardEdit();
    } else if (!res?.error) {
      toast.success('Guardado');
      cancelCardEdit();
    } else {
      toast.error('Error al guardar');
    }
  };

  return (
    <div className="planning-view">
      {/* Préstamos */}
      <div className="card" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h2 id={loansHeadingId} className="card-title" style={{ margin: 0 }}>Préstamos</h2>
          <button type="button" className="btn btn-primary" onClick={openLoanModal}>
            <Plus size={16} aria-hidden="true" /> Añadir Préstamo
          </button>
        </div>
        <div className="table-container" role="region" aria-labelledby={loansHeadingId} tabIndex={0}>
          <table>
            <caption className="visually-hidden">Lista de préstamos y cuotas pendientes</caption>
            <thead>
              <tr>
                <th scope="col">Entidad</th>
                <th scope="col">Cap. Inicial</th>
                <th scope="col">Total a Pagar</th>
                <th scope="col">Inicio</th>
                <th scope="col">Fin</th>
                <th scope="col">Cuotas</th>
                <th scope="col">Interés</th>
                <th scope="col">Cuota</th>
                <th scope="col">Faltan</th>
                <th scope="col">Pendiente</th>
                <th scope="col" className="td-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {dynamicLoans.map(loan => {
                const isEditing = editingLoanId === loan.id;
                const onLoanKey = (e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveInlineLoan();
                  if (e.key === 'Escape') setEditingLoanId(null);
                };
                const onLoanDecKey = (e) => {
                  onNumKeyDown(e);
                  onLoanKey(e);
                };
                return (
                  <tr key={loan.id} onDoubleClick={() => !isEditing && startLoanEdit(loan)}>
                    {isEditing ? (
                      <>
                        <td><input type="text" aria-label="Entidad del préstamo" className="input" style={{ width: '100%', padding: '0.25rem' }} value={inlineLoanForm.entidad} onChange={e => setInlineLoanForm({ ...inlineLoanForm, entidad: e.target.value })} onKeyDown={onLoanKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Capital inicial" className="input" style={{ width: '80px', padding: '0.25rem' }} value={inlineLoanForm.capital_inicial} onChange={e => setInlineLoanForm({ ...inlineLoanForm, capital_inicial: normalizeDecimalInput(e.target.value) })} onKeyDown={onLoanDecKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Total a pagar" className="input" style={{ width: '80px', padding: '0.25rem' }} value={inlineLoanForm.total_a_pagar} onChange={e => setInlineLoanForm({ ...inlineLoanForm, total_a_pagar: normalizeDecimalInput(e.target.value) })} onKeyDown={onLoanDecKey} /></td>
                        <td><input type="date" aria-label="Fecha inicial" className="input" style={{ width: '110px', padding: '0.25rem' }} value={inlineLoanForm.fecha_inicial || ''} onChange={e => setInlineLoanForm({ ...inlineLoanForm, fecha_inicial: e.target.value })} onKeyDown={onLoanKey} /></td>
                        <td><input type="date" aria-label="Fecha final" className="input" style={{ width: '110px', padding: '0.25rem' }} value={inlineLoanForm.fecha_final || ''} onChange={e => setInlineLoanForm({ ...inlineLoanForm, fecha_final: e.target.value })} onKeyDown={onLoanKey} /></td>
                        <td><input type="number" aria-label="Cuotas totales" className="input" style={{ width: '50px', padding: '0.25rem' }} value={inlineLoanForm.cuotas} onChange={e => setInlineLoanForm({ ...inlineLoanForm, cuotas: parseIntNum(e.target.value) })} onWheel={e => e.target.blur()} onKeyDown={onLoanKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Interés" className="input" style={{ width: '50px', padding: '0.25rem' }} value={inlineLoanForm.interes} onChange={e => setInlineLoanForm({ ...inlineLoanForm, interes: normalizeDecimalInput(e.target.value) })} onKeyDown={onLoanDecKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Cuota" className="input" style={{ width: '70px', padding: '0.25rem' }} value={inlineLoanForm.cuota} onChange={e => setInlineLoanForm({ ...inlineLoanForm, cuota: normalizeDecimalInput(e.target.value) })} onKeyDown={onLoanDecKey} /></td>
                        <td><input type="number" aria-label="Cuotas que faltan" className="input" style={{ width: '50px', padding: '0.25rem' }} value={inlineLoanForm.faltan} onChange={e => setInlineLoanForm({ ...inlineLoanForm, faltan: parseIntNum(e.target.value) })} onWheel={e => e.target.blur()} onKeyDown={onLoanKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Pendiente" className="input" style={{ width: '80px', padding: '0.25rem' }} value={inlineLoanForm.pendiente} onChange={e => setInlineLoanForm({ ...inlineLoanForm, pendiente: normalizeDecimalInput(e.target.value) })} onKeyDown={onLoanDecKey} /></td>
                        <td className="td-actions">
                          <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} onClick={saveInlineLoan} aria-label={`Guardar préstamo ${loan.entidad}`}><Check size={16} color="var(--success)" aria-hidden="true" /></button>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} onClick={() => setEditingLoanId(null)} aria-label={`Cancelar edición de ${loan.entidad}`}><XIcon size={16} color="var(--danger)" aria-hidden="true" /></button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="fw-600">{loan.entidad}</td>
                        <td><CurrencyValue value={loan.capital_inicial} /></td>
                        <td><CurrencyValue value={loan.total_a_pagar || 0} /></td>
                        <td>{formatShortDate(loan.fecha_inicial)}</td>
                        <td>{formatShortDate(loan.fecha_final)}</td>
                        <td>{formatNumber(loan.cuotas)}</td>
                        <td>{formatNumber(loan.interes || 0, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}%</td>
                        <td><CurrencyValue value={loan.cuota} /></td>
                        <td>{formatNumber(loan.faltan)}</td>
                        <td className="fw-600"><CurrencyValue value={loan.pendiente} /></td>
                        <td className="td-actions">
                          <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} title="Editar préstamo" aria-label={`Editar préstamo ${loan.entidad}`} onClick={() => startLoanEdit(loan)}>
                              <Edit2 size={16} color="var(--text-muted)" aria-hidden="true" />
                            </button>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} title="Eliminar préstamo" aria-label={`Eliminar préstamo ${loan.entidad}`} onClick={() => handleLoanDelete(loan.id)}>
                              <Trash2 size={16} color="var(--danger)" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              <tr style={{ background: 'var(--table-total-bg)', fontWeight: 700 }}>
                <td>TOTAL</td>
                <td><CurrencyValue value={totalPrestamosCapital} /></td>
                <td><CurrencyValue value={totalPrestamosTotal} /></td>
                <td></td>
                <td></td>
                <td></td>
                <td></td>
                <td><CurrencyValue value={totalPrestamosCuota} /></td>
                <td></td>
                <td><CurrencyValue value={totalPrestamosPendiente} /></td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Tarjetas */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', gap: '0.75rem', flexWrap: 'wrap' }}>
          <h2 id={cardsHeadingId} className="card-title" style={{ margin: 0 }}>Tarjetas</h2>
          <button type="button" className="btn btn-primary" onClick={openCardModal}>
            <Plus size={16} aria-hidden="true" /> Añadir Tarjeta
          </button>
        </div>
        <div className="table-container" role="region" aria-labelledby={cardsHeadingId} tabIndex={0}>
          <table>
            <caption className="visually-hidden">Lista de tarjetas de crédito y saldos disponibles</caption>
            <thead>
              <tr>
                <th scope="col">Tarjeta</th>
                <th scope="col">Crédito</th>
                <th scope="col">Próx. Recibo (Cuota)</th>
                <th scope="col">Pendiente</th>
                <th scope="col">Disponible</th>
                <th scope="col" className="td-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {dynamicCards.map(card => {
                const isEditing = editingCardId === card.id;
                const isHighlighted = targetCardId === card.id;
                const cleanName = getCardName(card);
                const entityName = getCardEntity(card);
                const onCardKey = (e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveInlineCard();
                  if (e.key === 'Escape') cancelCardEdit();
                };
                const onCardDecKey = (e) => {
                  onNumKeyDown(e);
                  onCardKey(e);
                };

                return (
                  <tr
                    key={card.id}
                    id={`card-row-${card.id}`}
                    className={isHighlighted ? 'row-highlighted' : ''}
                    onDoubleClick={() => !isEditing && startCardEdit(card)}
                  >
                    {isEditing ? (
                      <>
                        <td>
                          <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                            <input
                              type="text"
                              aria-label="Nombre de tarjeta"
                              className="input"
                              style={{ flex: 1, minWidth: '110px', padding: '0.25rem' }}
                              value={inlineCardForm.tarjeta}
                              onChange={e => setInlineCardForm({ ...inlineCardForm, tarjeta: e.target.value })}
                              onKeyDown={onCardKey}
                            />
                            <select
                              className="input"
                              aria-label="Entidad de tarjeta"
                              style={{ padding: '0.25rem' }}
                              value={inlineCardForm.entidad || 'CAIXABANK'}
                              onChange={e => setInlineCardForm({ ...inlineCardForm, entidad: e.target.value })}
                            >
                              {entities.map(ent => <option key={ent.id} value={ent.name}>{ent.name}</option>)}
                            </select>
                          </div>
                        </td>
                        <td><input type="text" inputMode="decimal" aria-label="Crédito" className="input" style={{ width: '100px', padding: '0.25rem' }} value={inlineCardForm.credito} onChange={e => handleInlineCardChange('credito', e.target.value)} onKeyDown={onCardDecKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Próximo recibo" className="input" style={{ width: '100px', padding: '0.25rem' }} value={inlineCardForm.cuota} onChange={e => handleInlineCardChange('cuota', e.target.value)} onKeyDown={onCardDecKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Pendiente" className="input" style={{ width: '100px', padding: '0.25rem', color: 'var(--danger)' }} value={inlineCardForm.pendiente} onChange={e => handleInlineCardChange('pendiente', e.target.value)} onKeyDown={onCardDecKey} /></td>
                        <td><input type="text" inputMode="decimal" aria-label="Disponible" className="input" style={{ width: '100px', padding: '0.25rem', color: 'var(--success)' }} value={inlineCardForm.disponible} onChange={e => handleInlineCardChange('disponible', e.target.value)} onKeyDown={onCardDecKey} /></td>
                        <td className="td-actions">
                          <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} onClick={saveInlineCard} aria-label={`Guardar tarjeta ${cleanName}`}><Check size={16} color="var(--success)" aria-hidden="true" /></button>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} onClick={cancelCardEdit} aria-label={`Cancelar edición de ${cleanName}`}><XIcon size={16} color="var(--danger)" aria-hidden="true" /></button>
                          </div>
                        </td>
                      </>
                    ) : (
                      <>
                        <td style={{ fontWeight: 600 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span>{cleanName}</span>
                            <span style={{
                              fontSize: '0.7rem',
                              padding: '0.1rem 0.4rem',
                              borderRadius: '4px',
                              background: entityName === 'ING' ? 'var(--ing-bg)' : 'var(--caixabank-bg)',
                              color: entityName === 'ING' ? 'var(--ing)' : 'var(--caixabank)',
                              fontWeight: 500
                            }}>
                              {entityName}
                            </span>
                          </div>
                        </td>
                        <td><CurrencyValue value={card.credito} /></td>
                        <td><CurrencyValue value={card.cuota} /></td>
                        <td style={{ color: 'var(--danger)', fontWeight: 600 }}><CurrencyValue value={Math.abs(card.pendiente)} /></td>
                        <td style={{ color: 'var(--success)', fontWeight: 600 }}><CurrencyValue value={card.disponible} /></td>
                        <td className="td-actions">
                          <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} title="Editar tarjeta" aria-label={`Editar tarjeta ${cleanName}`} onClick={() => startCardEdit(card)}>
                              <Edit2 size={16} color="var(--text-muted)" aria-hidden="true" />
                            </button>
                            <button type="button" className="btn icon-action-btn" style={{ background: 'transparent' }} title="Eliminar tarjeta" aria-label={`Eliminar tarjeta ${cleanName}`} onClick={() => handleCardDelete(card.id)}>
                              <Trash2 size={16} color="var(--danger)" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </>
                    )}
                  </tr>
                );
              })}
              <tr style={{ background: 'var(--table-total-bg)', fontWeight: 700 }}>
                <td>TOTAL</td>
                <td><CurrencyValue value={totalTarjetasCredito} /></td>
                <td><CurrencyValue value={totalTarjetasCuota} /></td>
                <td style={{ color: 'var(--danger)' }}><CurrencyValue value={totalTarjetasPendiente} /></td>
                <td style={{ color: 'var(--success)' }}><CurrencyValue value={totalTarjetasDisponible} /></td>
                <td></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Nuevo Préstamo */}
      <Modal isOpen={isLoanModalOpen} onClose={() => setIsLoanModalOpen(false)} title="Nuevo Préstamo">
        <form onSubmit={saveNewLoan} noValidate>
          <div className="form-group">
            <label htmlFor={`${loanModalId}-entidad`}>Entidad / Concepto *</label>
            <input
              ref={loanEntidadRef}
              id={`${loanModalId}-entidad`}
              type="text"
              className="input"
              value={loanForm.entidad}
              onChange={e => {
                if (loanErrors.entidad) setLoanErrors(prev => ({ ...prev, entidad: '' }));
                setLoanForm({ ...loanForm, entidad: e.target.value });
              }}
              aria-invalid={loanErrors.entidad ? 'true' : 'false'}
              aria-describedby={loanErrors.entidad ? `${loanModalId}-entidad-err` : undefined}
              required
            />
            {loanErrors.entidad && <div id={`${loanModalId}-entidad-err`} className="form-error-msg">{loanErrors.entidad}</div>}
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-cap`}>Capital Inicial *</label>
              <input
                ref={loanCapRef}
                id={`${loanModalId}-cap`}
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={loanForm.capital_inicial}
                onChange={e => {
                  if (loanErrors.capital_inicial) setLoanErrors(prev => ({ ...prev, capital_inicial: '' }));
                  setLoanForm({ ...loanForm, capital_inicial: normalizeDecimalInput(e.target.value) });
                }}
                onKeyDown={onNumKeyDown}
                aria-invalid={loanErrors.capital_inicial ? 'true' : 'false'}
                aria-describedby={loanErrors.capital_inicial ? `${loanModalId}-cap-err` : undefined}
                required
              />
              {loanErrors.capital_inicial && <div id={`${loanModalId}-cap-err`} className="form-error-msg">{loanErrors.capital_inicial}</div>}
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-tot`}>Total a Pagar *</label>
              <input
                ref={loanTotRef}
                id={`${loanModalId}-tot`}
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={loanForm.total_a_pagar}
                onChange={e => {
                  if (loanErrors.total_a_pagar) setLoanErrors(prev => ({ ...prev, total_a_pagar: '' }));
                  setLoanForm({ ...loanForm, total_a_pagar: normalizeDecimalInput(e.target.value) });
                }}
                onKeyDown={onNumKeyDown}
                aria-invalid={loanErrors.total_a_pagar ? 'true' : 'false'}
                aria-describedby={loanErrors.total_a_pagar ? `${loanModalId}-tot-err` : undefined}
                required
              />
              {loanErrors.total_a_pagar && <div id={`${loanModalId}-tot-err`} className="form-error-msg">{loanErrors.total_a_pagar}</div>}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-fini`}>Fecha Inicial</label>
              <input id={`${loanModalId}-fini`} type="date" className="input" value={loanForm.fecha_inicial} onChange={e => setLoanForm({ ...loanForm, fecha_inicial: e.target.value })} />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-ffin`}>Fecha Final</label>
              <input id={`${loanModalId}-ffin`} type="date" className="input" value={loanForm.fecha_final} onChange={e => setLoanForm({ ...loanForm, fecha_final: e.target.value })} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-cuotas`}>Cuotas Totales *</label>
              <input
                ref={loanCuotasRef}
                id={`${loanModalId}-cuotas`}
                type="number"
                className="input"
                value={loanForm.cuotas}
                onChange={e => {
                  if (loanErrors.cuotas) setLoanErrors(prev => ({ ...prev, cuotas: '' }));
                  setLoanForm({ ...loanForm, cuotas: e.target.value });
                }}
                onWheel={e => e.target.blur()}
                aria-invalid={loanErrors.cuotas ? 'true' : 'false'}
                aria-describedby={loanErrors.cuotas ? `${loanModalId}-cuotas-err` : undefined}
                required
              />
              {loanErrors.cuotas && <div id={`${loanModalId}-cuotas-err`} className="form-error-msg">{loanErrors.cuotas}</div>}
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-int`}>Interés (%)</label>
              <input id={`${loanModalId}-int`} type="text" inputMode="decimal" className="input" placeholder="0,00" value={loanForm.interes} onChange={e => setLoanForm({ ...loanForm, interes: normalizeDecimalInput(e.target.value) })} onKeyDown={onNumKeyDown} />
            </div>
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-cuota`}>Cuota Mensual *</label>
              <input
                ref={loanCuotaRef}
                id={`${loanModalId}-cuota`}
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={loanForm.cuota}
                onChange={e => {
                  if (loanErrors.cuota) setLoanErrors(prev => ({ ...prev, cuota: '' }));
                  setLoanForm({ ...loanForm, cuota: normalizeDecimalInput(e.target.value) });
                }}
                onKeyDown={onNumKeyDown}
                aria-invalid={loanErrors.cuota ? 'true' : 'false'}
                aria-describedby={loanErrors.cuota ? `${loanModalId}-cuota-err` : undefined}
                required
              />
              {loanErrors.cuota && <div id={`${loanModalId}-cuota-err`} className="form-error-msg">{loanErrors.cuota}</div>}
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${loanModalId}-faltan`}>Faltan *</label>
              <input
                ref={loanFaltanRef}
                id={`${loanModalId}-faltan`}
                type="number"
                className="input"
                value={loanForm.faltan}
                onChange={e => {
                  if (loanErrors.faltan) setLoanErrors(prev => ({ ...prev, faltan: '' }));
                  setLoanForm({ ...loanForm, faltan: e.target.value });
                }}
                onWheel={e => e.target.blur()}
                aria-invalid={loanErrors.faltan ? 'true' : 'false'}
                aria-describedby={loanErrors.faltan ? `${loanModalId}-faltan-err` : undefined}
                required
              />
              {loanErrors.faltan && <div id={`${loanModalId}-faltan-err`} className="form-error-msg">{loanErrors.faltan}</div>}
            </div>
          </div>
          <div className="form-group">
            <label htmlFor={`${loanModalId}-pend`}>Capital Pendiente</label>
            <input
              ref={loanPendRef}
              id={`${loanModalId}-pend`}
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="Automático (Faltan × Cuota) si se deja vacío"
              value={loanForm.pendiente}
              onChange={e => {
                if (loanErrors.pendiente) setLoanErrors(prev => ({ ...prev, pendiente: '' }));
                setLoanForm({ ...loanForm, pendiente: normalizeDecimalInput(e.target.value) });
              }}
              onKeyDown={onNumKeyDown}
              aria-invalid={loanErrors.pendiente ? 'true' : 'false'}
              aria-describedby={loanErrors.pendiente ? `${loanModalId}-pend-err` : undefined}
            />
            {loanErrors.pendiente && <div id={`${loanModalId}-pend-err`} className="form-error-msg">{loanErrors.pendiente}</div>}
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: '1rem' }}>Crear Préstamo</button>
        </form>
      </Modal>

      {/* Modal Nueva Tarjeta */}
      <Modal isOpen={isCardModalOpen} onClose={() => setIsCardModalOpen(false)} title="Nueva Tarjeta">
        <form onSubmit={saveNewCard} noValidate>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 140px', gap: '0.75rem' }}>
            <div className="form-group">
              <label htmlFor={`${cardModalId}-name`}>Nombre Tarjeta *</label>
              <input
                ref={cardNameRef}
                id={`${cardModalId}-name`}
                type="text"
                className="input"
                value={cardForm.tarjeta}
                onChange={e => {
                  if (cardErrors.tarjeta) setCardErrors(prev => ({ ...prev, tarjeta: '' }));
                  setCardForm({ ...cardForm, tarjeta: e.target.value });
                }}
                aria-invalid={cardErrors.tarjeta ? 'true' : 'false'}
                aria-describedby={cardErrors.tarjeta ? `${cardModalId}-name-err` : undefined}
                required
              />
              {cardErrors.tarjeta && <div id={`${cardModalId}-name-err`} className="form-error-msg">{cardErrors.tarjeta}</div>}
            </div>
            <div className="form-group">
              <label htmlFor={`${cardModalId}-entidad`}>Entidad</label>
              <select id={`${cardModalId}-entidad`} className="input" value={cardForm.entidad} onChange={e => setCardForm({ ...cardForm, entidad: e.target.value })}>
                {entities.map(ent => <option key={ent.id} value={ent.name}>{ent.name}</option>)}
              </select>
            </div>
          </div>
          <div className="form-group">
            <label htmlFor={`${cardModalId}-credito`}>Crédito Total *</label>
            <input
              ref={cardCreditoRef}
              id={`${cardModalId}-credito`}
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="0,00"
              value={cardForm.credito}
              onChange={e => handleNewCardChange('credito', e.target.value)}
              onKeyDown={onNumKeyDown}
              aria-invalid={cardErrors.credito ? 'true' : 'false'}
              aria-describedby={cardErrors.credito ? `${cardModalId}-credito-err` : undefined}
              required
            />
            {cardErrors.credito && <div id={`${cardModalId}-credito-err`} className="form-error-msg">{cardErrors.credito}</div>}
          </div>
          <div style={{ display: 'flex', gap: '1rem' }}>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${cardModalId}-pend`}>Pendiente (Ocupado) *</label>
              <input
                ref={cardPendRef}
                id={`${cardModalId}-pend`}
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={cardForm.pendiente}
                onChange={e => handleNewCardChange('pendiente', e.target.value)}
                onKeyDown={onNumKeyDown}
                aria-invalid={cardErrors.pendiente ? 'true' : 'false'}
                aria-describedby={cardErrors.pendiente ? `${cardModalId}-pend-err` : undefined}
                required
              />
              {cardErrors.pendiente && <div id={`${cardModalId}-pend-err`} className="form-error-msg">{cardErrors.pendiente}</div>}
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label htmlFor={`${cardModalId}-disp`}>Disponible *</label>
              <input
                ref={cardDispRef}
                id={`${cardModalId}-disp`}
                type="text"
                inputMode="decimal"
                className="input"
                placeholder="0,00"
                value={cardForm.disponible}
                onChange={e => handleNewCardChange('disponible', e.target.value)}
                onKeyDown={onNumKeyDown}
                aria-invalid={cardErrors.disponible ? 'true' : 'false'}
                aria-describedby={cardErrors.disponible ? `${cardModalId}-disp-err` : undefined}
                required
              />
              {cardErrors.disponible && <div id={`${cardModalId}-disp-err`} className="form-error-msg">{cardErrors.disponible}</div>}
            </div>
          </div>
          <div className="form-group">
            <label htmlFor={`${cardModalId}-cuota`}>Próximo Recibo (Cuota) *</label>
            <input
              ref={cardCuotaRef}
              id={`${cardModalId}-cuota`}
              type="text"
              inputMode="decimal"
              className="input"
              placeholder="0,00"
              value={cardForm.cuota}
              onChange={e => handleNewCardChange('cuota', e.target.value)}
              onKeyDown={onNumKeyDown}
              aria-invalid={cardErrors.cuota ? 'true' : 'false'}
              aria-describedby={cardErrors.cuota ? `${cardModalId}-cuota-err` : undefined}
              required
            />
            {cardErrors.cuota && <div id={`${cardModalId}-cuota-err`} className="form-error-msg">{cardErrors.cuota}</div>}
          </div>
          <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: '1rem' }}>Crear Tarjeta</button>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={confirmState.isOpen}
        onClose={() => setConfirmState(prev => ({ ...prev, isOpen: false }))}
        title={confirmState.title}
        message={confirmState.message}
        onConfirm={confirmState.onConfirm}
      />
    </div>
  );
}
