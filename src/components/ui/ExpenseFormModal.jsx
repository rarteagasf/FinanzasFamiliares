import { useState, useId, useRef } from 'react';
import { Calculator, AlertTriangle } from 'lucide-react';
import Modal from './Modal';
import { useStore, isLoanMatching, isCardMatching } from '../../store/useStore';
import {
  EXPENSE_CATEGORIES,
  parseIntNum,
  parseNum,
  normalizeDecimalInput,
  onNumKeyDown,
  formatInputDecimal,
  formatCurrency,
  getLinkInfo,
  setLinkInfo,
  getCardName,
  getCardEntity,
  isEndOfMonthPaymentCard,
  inferExpenseCategory,
} from '../../utils';
import { useShallow } from 'zustand/react/shallow';

function getInitialFormData(initialData, entities, loans, cards, defaultFixed) {
  const defaultEntity = entities?.[0]?.name || 'CAIXABANK';
  if (!initialData) {
    return {
      dia: String(new Date().getDate()),
      concepto: '',
      importe: '',
      entidad: defaultEntity,
      estado: 'X',
      associationMode: 'account',
      loanId: '',
      cardId: '',
      chargeCardId: '',
      includeInNextReceipt: true,
      isFixed: defaultFixed,
      category: 'otros',
      categoryManuallySet: false,
    };
  }

  const linkInfo = getLinkInfo(initialData.concepto);
  const rawChargeCardId = initialData.chargeCardId || linkInfo.chargeCardId || '';
  const rawLoanId = initialData.loanId || linkInfo.loanId || '';
  const rawCardId = initialData.cardId || linkInfo.cardId || '';

  let resolvedLoan = rawLoanId ? loans.find(l => l.id === rawLoanId) : null;
  let resolvedCard = rawCardId ? cards.find(c => c.id === rawCardId) : null;
  const resolvedChargeCard = rawChargeCardId ? cards.find(c => c.id === rawChargeCardId) : null;

  if (!resolvedChargeCard && !resolvedLoan && !resolvedCard && initialData.id) {
    resolvedLoan = loans.find(l => isLoanMatching(linkInfo.concept, null, l)) || null;
    if (!resolvedLoan) {
      resolvedCard = cards.find(c => isCardMatching(linkInfo.concept, null, c)) || null;
    }
  }

  let associationMode = 'account';
  if (rawChargeCardId || resolvedChargeCard) {
    associationMode = 'charge';
  } else if (rawCardId || resolvedCard) {
    associationMode = 'card';
  } else if (rawLoanId || resolvedLoan) {
    associationMode = 'loan';
  }

  const isFixed =
    initialData.isFixed !== undefined
      ? initialData.isFixed
      : initialData.id
        ? linkInfo.isFixed
        : defaultFixed;

  const category =
    initialData.category ||
    linkInfo.category ||
    inferExpenseCategory(linkInfo.concept || initialData.concepto, {
      loanId: resolvedLoan?.id || rawLoanId,
      cardId: resolvedCard?.id || rawCardId,
      chargeCardId: resolvedChargeCard?.id || rawChargeCardId,
    });

  return {
    dia: initialData.dia !== undefined ? String(initialData.dia) : String(new Date().getDate()),
    concepto: linkInfo.concept || initialData.concepto || '',
    importe:
      initialData.importe !== undefined && initialData.importe !== ''
        ? typeof initialData.importe === 'number'
          ? formatInputDecimal(initialData.importe)
          : normalizeDecimalInput(initialData.importe)
        : '',
    entidad: initialData.entidad || defaultEntity,
    estado: initialData.estado || 'X',
    associationMode,
    loanId: resolvedLoan?.id || rawLoanId || '',
    cardId: resolvedCard?.id || rawCardId || '',
    chargeCardId: resolvedChargeCard?.id || rawChargeCardId || '',
    includeInNextReceipt: !linkInfo.chargeRevolving,
    isFixed,
    category,
    categoryManuallySet: Boolean(linkInfo.explicitCategory || initialData.id),
  };
}

function ExpenseFormContent({
  initialData,
  onClose,
  onSubmit,
  submitLabel,
  defaultFixed,
  closedMonthWarning,
}) {
  const { entities, loans, cards, openCalculator } = useStore(
    useShallow(state => ({
      entities: state.entities,
      loans: state.loans,
      cards: state.cards,
      openCalculator: state.openCalculator,
    }))
  );

  const [formData, setFormData] = useState(() =>
    getInitialFormData(initialData, entities, loans, cards, defaultFixed)
  );
  const [errors, setErrors] = useState({});
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const baseId = useId();
  const diaRef = useRef(null);
  const conceptoRef = useRef(null);
  const importeRef = useRef(null);
  const assocSelectRef = useRef(null);

  const validateField = (field, data = formData) => {
    if (field === 'dia') {
      const parsedDay = parseIntNum(data.dia);
      return !data.dia || parsedDay < 1 || parsedDay > 31 ? 'Introduce un día válido (1-31).' : '';
    }
    if (field === 'concepto') {
      return !data.concepto.trim() ? 'El concepto es obligatorio.' : '';
    }
    if (field === 'importe') {
      const numericImporte = parseNum(normalizeDecimalInput(data.importe));
      return isNaN(numericImporte) || numericImporte <= 0 ? 'Introduce un importe mayor que 0.' : '';
    }
    return '';
  };

  const handleFieldBlur = (field, label) => {
    const errMsg = validateField(field);
    setErrors(prev => ({ ...prev, [field]: errMsg }));
    if (errMsg) {
      setLiveAnnouncement(`${label}: ${errMsg}`);
    } else {
      setLiveAnnouncement('');
    }
  };

  const handleAssociationModeChange = (mode) => {
    setErrors(prev => ({ ...prev, association: '' }));
    setFormData(prev => {
      const next = {
        ...prev,
        associationMode: mode,
        loanId: mode === 'loan' ? prev.loanId : '',
        cardId: mode === 'card' ? prev.cardId : '',
        chargeCardId: mode === 'charge' ? prev.chargeCardId : '',
      };

      if (mode === 'charge') {
        next.isFixed = false;
        next.estado = 'P';
        if (!prev.categoryManuallySet) {
          next.category = inferExpenseCategory(prev.concepto, { chargeCardId: 'pending' });
        }
      } else if (mode === 'card' || mode === 'loan') {
        if (!prev.categoryManuallySet) {
          next.category = 'financiero';
        }
        if (prev.estado === 'P' && !initialData?.id) {
          next.estado = 'X';
        }
      } else if (!prev.categoryManuallySet) {
        next.category = inferExpenseCategory(prev.concepto, {});
      }

      return next;
    });
  };

  const handleChargeCardChange = (cardId) => {
    setErrors(prev => ({ ...prev, association: '' }));
    const card = cards.find(c => c.id === cardId);
    setFormData(prev => ({
      ...prev,
      chargeCardId: cardId,
      entidad: card ? getCardEntity(card) : prev.entidad,
      includeInNextReceipt: card ? isEndOfMonthPaymentCard(card) : true,
    }));
  };

  const handlePaymentCardChange = (cardId) => {
    setErrors(prev => ({ ...prev, association: '' }));
    const card = cards.find(c => c.id === cardId);
    setFormData(prev => {
      const next = {
        ...prev,
        cardId,
        entidad: card ? getCardEntity(card) : prev.entidad,
      };
      if (card) {
        if (!prev.concepto.trim()) {
          next.concepto = `Recibo ${getCardName(card)}`;
        }
        if (!prev.importe && card.cuota > 0) {
          next.importe = formatInputDecimal(card.cuota);
        }
      }
      return next;
    });
  };

  const handleLoanChange = (loanId) => {
    setErrors(prev => ({ ...prev, association: '' }));
    const loan = loans.find(l => l.id === loanId);
    setFormData(prev => {
      const next = {
        ...prev,
        loanId,
      };
      if (loan) {
        if (!prev.concepto.trim()) {
          next.concepto = `Préstamo ${loan.entidad}`;
        }
        if (!prev.importe && loan.cuota > 0) {
          next.importe = formatInputDecimal(loan.cuota);
        }
      }
      return next;
    });
  };

  const handleConceptChange = (value) => {
    if (errors.concepto) setErrors(prev => ({ ...prev, concepto: '' }));
    setFormData(prev => {
      const next = { ...prev, concepto: value };
      if (!prev.categoryManuallySet) {
        next.category = inferExpenseCategory(value, {
          loanId: prev.associationMode === 'loan' ? prev.loanId : '',
          cardId: prev.associationMode === 'card' ? prev.cardId : '',
          chargeCardId: prev.associationMode === 'charge' ? prev.chargeCardId : '',
        });
      }
      return next;
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;

    const nextErrors = {};
    const parsedDay = parseIntNum(formData.dia);
    if (!formData.dia || parsedDay < 1 || parsedDay > 31) {
      nextErrors.dia = 'Introduce un día válido (1-31).';
    }

    const cleanConcept = formData.concepto.trim();
    if (!cleanConcept) {
      nextErrors.concepto = 'El concepto es obligatorio.';
    }

    const numericImporte = parseNum(normalizeDecimalInput(formData.importe));
    if (isNaN(numericImporte) || numericImporte <= 0) {
      nextErrors.importe = 'Introduce un importe mayor que 0.';
    }

    if (formData.associationMode === 'charge' && !formData.chargeCardId) {
      nextErrors.association = 'Selecciona la tarjeta con la que realizaste la compra.';
    } else if (formData.associationMode === 'card' && !formData.cardId) {
      nextErrors.association = 'Selecciona la tarjeta cuyo recibo estás registrando.';
    } else if (formData.associationMode === 'loan' && !formData.loanId) {
      nextErrors.association = 'Selecciona el préstamo asociado a esta cuota.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      if (nextErrors.dia) diaRef.current?.focus();
      else if (nextErrors.concepto) conceptoRef.current?.focus();
      else if (nextErrors.importe) importeRef.current?.focus();
      else if (nextErrors.association) assocSelectRef.current?.focus();
      return;
    }

    const loanId = formData.associationMode === 'loan' ? formData.loanId : '';
    const cardId = formData.associationMode === 'card' ? formData.cardId : '';
    const chargeCardId = formData.associationMode === 'charge' ? formData.chargeCardId : '';
    const chargeRevolving = chargeCardId ? !formData.includeInNextReceipt : false;

    const finalConcept = setLinkInfo(cleanConcept, loanId, cardId, {
      chargeCardId,
      chargeRevolving,
      isFixed: formData.isFixed,
      category: formData.category,
    });

    const preparedData = {
      dia: parsedDay,
      concepto: finalConcept,
      importe: numericImporte,
      entidad: formData.entidad,
      estado: formData.estado,
      loanId,
      cardId,
      chargeCardId,
      chargeRevolving,
      isFixed: formData.isFixed,
      category: formData.category,
    };

    try {
      setSubmitting(true);
      await onSubmit(preparedData);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate>
      <div role="status" className="visually-hidden">{liveAnnouncement}</div>
      {closedMonthWarning && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.55rem',
            padding: '0.7rem 0.85rem',
            borderRadius: '8px',
            marginBottom: '1rem',
            background: 'var(--badge-warning-bg)',
            color: 'var(--badge-warning-text)',
            border: '1px solid rgba(158, 110, 34, 0.35)',
            fontSize: '0.82rem',
            fontWeight: 500,
          }}
        >
          <AlertTriangle size={16} aria-hidden="true" style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>{closedMonthWarning}</span>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: '0.75rem' }}>
        <div className="form-group">
          <label htmlFor={`${baseId}-dia`}>Día *</label>
          <input
            ref={diaRef}
            id={`${baseId}-dia`}
            name="dia"
            type="number"
            inputMode="numeric"
            enterKeyHint="next"
            className="input"
            value={formData.dia}
            onChange={e => {
              if (errors.dia) setErrors(prev => ({ ...prev, dia: '' }));
              const raw = e.target.value;
              if (raw === '' || /^\d{1,2}$/.test(raw)) {
                setFormData({ ...formData, dia: raw });
              }
            }}
            onBlur={() => handleFieldBlur('dia', 'Día')}
            onWheel={e => e.target.blur()}
            aria-invalid={errors.dia ? 'true' : 'false'}
            aria-describedby={errors.dia ? `${baseId}-dia-err` : undefined}
            min="1"
            max="31"
            required
          />
          {errors.dia && (
            <div id={`${baseId}-dia-err`} className="form-error-msg">
              {errors.dia}
            </div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor={`${baseId}-concepto`}>Concepto *</label>
          <input
            ref={conceptoRef}
            id={`${baseId}-concepto`}
            name="concepto"
            type="text"
            enterKeyHint="next"
            className="input"
            value={formData.concepto}
            onChange={e => handleConceptChange(e.target.value)}
            onBlur={() => handleFieldBlur('concepto', 'Concepto')}
            placeholder="Ej: Mercadona, Farmacia, Cuota coche..."
            aria-invalid={errors.concepto ? 'true' : 'false'}
            aria-describedby={errors.concepto ? `${baseId}-concepto-err` : undefined}
            required
            autoFocus={!formData.concepto}
          />
          {errors.concepto && (
            <div id={`${baseId}-concepto-err`} className="form-error-msg">
              {errors.concepto}
            </div>
          )}
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
        <div className="form-group">
          <label htmlFor={`${baseId}-importe`}>Importe (€) *</label>
          <div style={{ display: 'flex', gap: '0.45rem' }}>
            <input
              ref={importeRef}
              id={`${baseId}-importe`}
              name="importe"
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              className="input"
              value={formData.importe}
              onChange={e => {
                if (errors.importe) setErrors(prev => ({ ...prev, importe: '' }));
                setFormData({ ...formData, importe: normalizeDecimalInput(e.target.value) });
              }}
              onBlur={() => handleFieldBlur('importe', 'Importe')}
              onKeyDown={onNumKeyDown}
              placeholder="0,00"
              aria-invalid={errors.importe ? 'true' : 'false'}
              aria-describedby={errors.importe ? `${baseId}-importe-err` : undefined}
              required
              autoFocus={Boolean(formData.concepto && !formData.importe)}
              style={{ flex: 1 }}
            />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openCalculator(importeRef.current)}
              title="Calcular importe"
              aria-label="Calcular importe"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0 0.7rem', flexShrink: 0 }}
            >
              <Calculator size={18} aria-hidden="true" />
            </button>
          </div>
          {errors.importe && (
            <div id={`${baseId}-importe-err`} className="form-error-msg">
              {errors.importe}
            </div>
          )}
        </div>

        <div className="form-group">
          <label htmlFor={`${baseId}-categoria`}>Categoría</label>
          <select
            id={`${baseId}-categoria`}
            name="category"
            className="input"
            value={formData.category}
            onChange={e =>
              setFormData({
                ...formData,
                category: e.target.value,
                categoryManuallySet: true,
              })
            }
          >
            {EXPENSE_CATEGORIES.map(cat => (
              <option key={cat.id} value={cat.id}>{cat.label}</option>
            ))}
          </select>
        </div>
      </div>

      <fieldset className="form-fieldset">
        <legend>Tipo de gasto (al cerrar mes)</legend>
        <div className="segmented-grid">
          <label className="segmented-option">
            <input
              type="radio"
              name="expenseRecurrence"
              checked={!formData.isFixed}
              onChange={() => setFormData({ ...formData, isFixed: false })}
            />
            <span>Puntual (solo este mes)</span>
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="expenseRecurrence"
              checked={formData.isFixed}
              onChange={() => setFormData({ ...formData, isFixed: true })}
            />
            <span>Fijo (se repite cada mes)</span>
          </label>
        </div>
      </fieldset>

      <fieldset className="form-fieldset">
        <legend>Asociación / Medio de pago</legend>
        <div className="segmented-grid cols-4">
          <label className="segmented-option">
            <input
              type="radio"
              name="associationMode"
              checked={formData.associationMode === 'account'}
              onChange={() => handleAssociationModeChange('account')}
            />
            <span>Cuenta bancaria</span>
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="associationMode"
              checked={formData.associationMode === 'charge'}
              onChange={() => handleAssociationModeChange('charge')}
            />
            <span>Compra con tarjeta</span>
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="associationMode"
              checked={formData.associationMode === 'card'}
              onChange={() => handleAssociationModeChange('card')}
            />
            <span>Recibo de tarjeta</span>
          </label>
          <label className="segmented-option">
            <input
              type="radio"
              name="associationMode"
              checked={formData.associationMode === 'loan'}
              onChange={() => handleAssociationModeChange('loan')}
            />
            <span>Cuota de préstamo</span>
          </label>
        </div>
      </fieldset>

      {formData.associationMode === 'charge' && (
        <div className="association-panel">
          <div className="form-group" style={{ marginBottom: '0.25rem' }}>
            <label htmlFor={`${baseId}-charge-card`}>Tarjeta utilizada *</label>
            <select
              ref={assocSelectRef}
              id={`${baseId}-charge-card`}
              name="chargeCardId"
              className="input"
              value={formData.chargeCardId}
              onChange={e => handleChargeCardChange(e.target.value)}
              aria-invalid={errors.association ? 'true' : 'false'}
              aria-describedby={errors.association ? `${baseId}-assoc-err` : undefined}
            >
              <option value="">Selecciona una tarjeta...</option>
              {cards.map(c => (
                <option key={c.id} value={c.id}>
                  {getCardName(c)} ({getCardEntity(c)} · Disp: {formatCurrency(c.disponible)})
                </option>
              ))}
            </select>
            {errors.association && (
              <div id={`${baseId}-assoc-err`} className="form-error-msg">{errors.association}</div>
            )}
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={formData.includeInNextReceipt}
              onChange={e => setFormData({ ...formData, includeInNextReceipt: e.target.checked })}
            />
            <span>Incluir en el próximo recibo del mes (pago a fin de mes)</span>
          </label>
          <p className="form-hint">
            {formData.includeInNextReceipt
              ? 'Suma al próximo recibo y a la deuda pendiente de la tarjeta sin restarlo hoy de tu cuenta bancaria.'
              : 'Suma a la deuda pendiente (pago aplazado) sin añadirlo al próximo recibo ni restarlo hoy de tu cuenta bancaria.'}
          </p>
        </div>
      )}

      {formData.associationMode === 'card' && (
        <div className="association-panel">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor={`${baseId}-pay-card`}>Tarjeta del recibo *</label>
            <select
              ref={assocSelectRef}
              id={`${baseId}-pay-card`}
              name="cardId"
              className="input"
              value={formData.cardId}
              onChange={e => handlePaymentCardChange(e.target.value)}
              aria-invalid={errors.association ? 'true' : 'false'}
              aria-describedby={errors.association ? `${baseId}-assoc-err` : undefined}
            >
              <option value="">Selecciona una tarjeta...</option>
              {cards.map(c => (
                <option key={c.id} value={c.id}>
                  {getCardName(c)} (Pendiente: {formatCurrency(c.pendiente)})
                </option>
              ))}
            </select>
            {errors.association && (
              <div id={`${baseId}-assoc-err`} className="form-error-msg">{errors.association}</div>
            )}
            <p className="form-hint">
              En estado «Pendiente» figura en Próximos Recibos; al marcarlo como «Pagado» descuenta este importe de la deuda pendiente y del recibo.
            </p>
          </div>
        </div>
      )}

      {formData.associationMode === 'loan' && (
        <div className="association-panel">
          <div className="form-group" style={{ marginBottom: 0 }}>
            <label htmlFor={`${baseId}-loan`}>Préstamo / Crédito *</label>
            <select
              ref={assocSelectRef}
              id={`${baseId}-loan`}
              name="loanId"
              className="input"
              value={formData.loanId}
              onChange={e => handleLoanChange(e.target.value)}
              aria-invalid={errors.association ? 'true' : 'false'}
              aria-describedby={errors.association ? `${baseId}-assoc-err` : undefined}
            >
              <option value="">Selecciona un préstamo...</option>
              {loans.map(l => (
                <option key={l.id} value={l.id}>
                  {l.entidad} (Cuota: {formatCurrency(l.cuota)} · Faltan {l.faltan})
                </option>
              ))}
            </select>
            {errors.association && (
              <div id={`${baseId}-assoc-err`} className="form-error-msg">{errors.association}</div>
            )}
            <p className="form-hint">
              Al marcarlo como «Pagado», descontará 1 cuota pendiente del préstamo.
            </p>
          </div>
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
        <div className="form-group">
          <label htmlFor={`${baseId}-entidad`}>Entidad bancaria</label>
          <select
            id={`${baseId}-entidad`}
            name="entidad"
            className="input"
            value={formData.entidad}
            onChange={e => setFormData({ ...formData, entidad: e.target.value })}
            required
          >
            {entities.map(ent => (
              <option key={ent.id} value={ent.name}>{ent.name}</option>
            ))}
          </select>
        </div>

        <div className="form-group">
          <label htmlFor={`${baseId}-estado`}>Estado</label>
          <select
            id={`${baseId}-estado`}
            name="estado"
            className="input"
            value={formData.estado}
            onChange={e => setFormData({ ...formData, estado: e.target.value })}
          >
            <option value="X">Pendiente</option>
            <option value="P">Pagado</option>
            <option value="-">No aplica</option>
          </select>
        </div>
      </div>

      <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.25rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onClose} disabled={submitting}>
          Cancelar
        </button>
        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting ? 'Guardando...' : submitLabel}
        </button>
      </div>
    </form>
  );
}

export default function ExpenseFormModal({
  isOpen,
  onClose,
  onSubmit,
  initialData = null,
  title = null,
  submitLabel = 'Guardar Gasto',
  defaultFixed = true,
  closedMonthWarning = null,
}) {
  const modalTitle = title || (initialData?.id ? 'Editar Gasto' : 'Nuevo Gasto');
  const formKey = initialData?.id || (initialData?.concepto ? `transfer-${initialData.concepto}` : `new-expense-${defaultFixed ? 'fixed' : 'once'}`);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={modalTitle}>
      {isOpen && (
        <ExpenseFormContent
          key={formKey}
          initialData={initialData}
          onClose={onClose}
          onSubmit={onSubmit}
          submitLabel={submitLabel}
          defaultFixed={defaultFixed}
          closedMonthWarning={closedMonthWarning}
        />
      )}
    </Modal>
  );
}
