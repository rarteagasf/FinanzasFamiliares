import { useState, useMemo, useRef, useId } from 'react';
import { useStore, computeDynamicCards, computeUnlistedCardReceipts } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import { ArrowDownCircle, Pencil, Check, Trash2, ExternalLink, PieChart } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  formatCurrency,
  formatInputDecimal,
  normalizeDecimalInput,
  onNumKeyDown,
  parseNum,
  getLinkInfo,
  setLinkInfo,
  getCardName,
  getCardEntity,
} from '../utils';
import CurrencyValue from './ui/CurrencyValue';
import ConfirmDialog from './ui/ConfirmDialog';
import ExpenseFormModal from './ui/ExpenseFormModal';
import { toast } from 'sonner';

export default function Dashboard() {
  const {
    balances,
    expenses,
    prevPendingExpenses = [],
    cards = [],
    entities,
    updateBalance,
    addExpense,
    updateExpense,
    deleteExpense,
    navigateToCard,
  } = useStore(
    useShallow(state => ({
      balances: state.balances,
      expenses: state.expenses,
      prevPendingExpenses: state.prevPendingExpenses,
      cards: state.cards,
      entities: state.entities,
      updateBalance: state.updateBalance,
      addExpense: state.addExpense,
      updateExpense: state.updateExpense,
      deleteExpense: state.deleteExpense,
      navigateToCard: state.navigateToCard,
    }))
  );

  const [editingAccount, setEditingAccount] = useState(null);
  const [editValue, setEditValue] = useState('');
  const skipBlurRef = useRef(false);

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: async () => {} });
  const cardsCaptionId = useId();
  const pendingSectionId = useId();

  const handleMarkAsPaid = (expense) => {
    if (expense.isCardReceipt) {
      const card = cards.find(c => c.id === expense.cardId);
      const cardName = card ? getCardName(card) : expense.concepto;
      setConfirmState({
        isOpen: true,
        title: 'Confirmar pago de recibo',
        message: `¿Estás seguro de registrar como "Pagado" el recibo de "${cardName}" (${formatCurrency(expense.importe)}) en ${expense.entidad}?`,
        onConfirm: async () => {
          const res = await addExpense({
            dia: new Date().getDate(),
            concepto: setLinkInfo(`Recibo ${cardName}`, '', expense.cardId, { isFixed: false, category: 'financiero' }),
            importe: expense.importe,
            entidad: expense.entidad,
            estado: 'P'
          });
          if (res?.savedLocally) {
            toast.info('Recibo de tarjeta registrado como pagado en el dispositivo');
          } else if (!res?.error) {
            toast.success('Recibo de tarjeta registrado como pagado');
          } else {
            toast.error('Error al registrar pago: ' + (res.error?.message || 'Error en el servidor'));
          }
        }
      });
      return;
    }

    const cleanConcept = getLinkInfo(expense.concepto).concept;
    setConfirmState({
      isOpen: true,
      title: 'Confirmar pago',
      message: `¿Estás seguro de marcar como "Pagado" el gasto "${cleanConcept}" (${formatCurrency(expense.importe)})?`,
      onConfirm: async () => {
        const res = await updateExpense(expense.id, { estado: 'P' });
        if (res?.savedLocally) {
          toast.info('Gasto marcado como pagado en el dispositivo');
        } else if (!res?.error) {
          toast.success('Gasto marcado como pagado');
        } else {
          toast.error('Error al actualizar: ' + (res.error?.message || 'Error en el servidor'));
        }
      }
    });
  };

  const handleDeleteExpense = (expense) => {
    const cleanConcept = getLinkInfo(expense.concepto).concept;
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar el gasto "${cleanConcept}" (${formatCurrency(expense.importe)})?`,
      onConfirm: async () => {
        const res = await deleteExpense(expense.id);
        if (res?.savedLocally) {
          toast.info('Gasto eliminado en el dispositivo');
        } else if (!res?.error) {
          toast.success('Gasto eliminado');
        } else {
          toast.error('Error al eliminar: ' + (res.error?.message || 'Error en el servidor'));
        }
      }
    });
  };

  const openExpenseModal = (expense) => {
    setEditingExpense(expense);
    setIsExpenseModalOpen(true);
  };

  const saveExpense = async (saveData) => {
    if (!editingExpense) return;
    const cleanConcept = getLinkInfo(saveData.concepto).concept;

    setConfirmState({
      isOpen: true,
      title: 'Confirmar actualización',
      message: `¿Estás seguro de guardar los cambios para el gasto "${cleanConcept}"?`,
      onConfirm: async () => {
        const res = await updateExpense(editingExpense.id, saveData);
        if (res?.savedLocally) {
          toast.info('Gasto actualizado en el dispositivo');
        } else if (!res?.error) {
          toast.success('Gasto actualizado');
        } else {
          toast.error('Error al actualizar: ' + (res.error?.message || 'Error en el servidor'));
        }
        setIsExpenseModalOpen(false);
        setEditingExpense(null);
      }
    });
  };

  const dynamicCards = useMemo(() => computeDynamicCards(cards, expenses), [cards, expenses]);
  const unlistedCardReceipts = useMemo(() => computeUnlistedCardReceipts(cards, expenses), [cards, expenses]);

  const {
    totalSaldos,
    totalPendienteCaixa,
    totalPendienteING,
    otherEntitiesPending,
    totalGastosPendientes,
    dispCaixa,
    dispING,
    totalDisponible,
  } = useMemo(() => {
    const pendingByEntity = {};

    const addPending = (entityName, amount) => {
      const key = entityName || 'CAIXABANK';
      pendingByEntity[key] = (pendingByEntity[key] || 0) + (Number(amount) || 0);
    };

    for (const e of expenses) {
      if (e.estado !== 'X') continue;
      if (getLinkInfo(e.concepto).chargeCardId) continue;
      addPending(e.entidad, e.importe);
    }

    for (const e of prevPendingExpenses) {
      if (e.estado !== 'X') continue;
      if (getLinkInfo(e.concepto).chargeCardId) continue;
      addPending(e.entidad, e.importe);
    }

    for (const r of unlistedCardReceipts) {
      addPending(r.entidad, r.importe);
    }

    const totPendienteCaixa = pendingByEntity.CAIXABANK || 0;
    const totPendienteING = pendingByEntity.ING || 0;
    const otherEntries = Object.entries(pendingByEntity).filter(
      ([ent, val]) => ent !== 'CAIXABANK' && ent !== 'ING' && val > 0
    );
    const totPendienteOtras = otherEntries.reduce((sum, [, val]) => sum + val, 0);

    const totSaldos =
      (balances.caixabank || 0) +
      (balances.hucha || 0) +
      (balances.ing_nomina || 0) +
      (balances.ing_naranja || 0);

    const totGastosPendientes = totPendienteCaixa + totPendienteING + totPendienteOtras;
    const dCaixa = (balances.caixabank || 0) - totPendienteCaixa;
    const dING = (balances.ing_nomina || 0) - totPendienteING;
    const totDisponible = dCaixa + dING + (balances.ing_naranja || 0) + (balances.hucha || 0) - totPendienteOtras;

    return {
      totalSaldos: totSaldos,
      totalPendienteCaixa: totPendienteCaixa,
      totalPendienteING: totPendienteING,
      otherEntitiesPending: otherEntries,
      totalGastosPendientes: totGastosPendientes,
      dispCaixa: dCaixa,
      dispING: dING,
      totalDisponible: totDisponible,
    };
  }, [balances, expenses, prevPendingExpenses, unlistedCardReceipts]);

  const activeGroups = useMemo(() => {
    const pendingExpenses = [
      ...expenses.filter(e => e.estado === 'X' && !getLinkInfo(e.concepto).chargeCardId),
      ...prevPendingExpenses.filter(e => !getLinkInfo(e.concepto).chargeCardId),
      ...unlistedCardReceipts
    ].sort((a, b) => {
      if (a.isFromPreviousMonth && !b.isFromPreviousMonth) return -1;
      if (!a.isFromPreviousMonth && b.isFromPreviousMonth) return 1;
      return a.dia - b.dia;
    });

    const groupedPendientes = {};
    entities.forEach(ent => { groupedPendientes[ent.name] = []; });

    pendingExpenses.forEach(exp => {
      if (!groupedPendientes[exp.entidad]) groupedPendientes[exp.entidad] = [];
      groupedPendientes[exp.entidad].push(exp);
    });

    return Object.entries(groupedPendientes).filter(([, list]) => list.length > 0);
  }, [expenses, prevPendingExpenses, unlistedCardReceipts, entities]);

  const categoryBreakdown = useMemo(() => {
    const totals = {};
    let grandTotal = 0;

    for (const exp of expenses) {
      if (exp.estado === '-') continue;
      const meta = getLinkInfo(exp.concepto);
      const amount = Number(exp.importe) || 0;
      if (amount <= 0) continue;
      totals[meta.category] = (totals[meta.category] || 0) + amount;
      grandTotal += amount;
    }

    if (grandTotal === 0) return { items: [], grandTotal: 0 };

    const items = EXPENSE_CATEGORIES
      .map(cat => ({
        ...cat,
        amount: totals[cat.id] || 0,
        pct: ((totals[cat.id] || 0) / grandTotal) * 100,
      }))
      .filter(item => item.amount > 0)
      .sort((a, b) => b.amount - a.amount);

    return { items, grandTotal };
  }, [expenses]);

  const commitInlineBalance = (key) => {
    updateBalance(key, parseNum(editValue));
    setEditingAccount(null);
  };

  return (
    <div className="dashboard">
      <div className="grid-3" style={{ marginBottom: '2rem' }}>
        <div className="card">
          <h2 className="card-title">Saldos Totales</h2>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '0.25rem' }}>Total Actual</div>
          <div style={{ fontSize: '2rem', fontWeight: '700', marginBottom: '1.5rem' }}>
            <CurrencyValue value={totalSaldos} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {[
              { key: 'caixabank', label: 'CaixaBank' },
              { key: 'ing_nomina', label: 'ING Nómina' },
              { key: 'ing_naranja', label: 'ING Naranja' },
              { key: 'hucha', label: 'Hucha' },
            ].map(({ key, label }) => (
              <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ color: 'var(--text-muted)' }}>{label}</span>
                {editingAccount === key ? (
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input"
                    aria-label={`Saldo ${label}`}
                    style={{ width: '120px', padding: '0.15rem 0.5rem', textAlign: 'right' }}
                    value={editValue}
                    autoFocus
                    onChange={e => setEditValue(normalizeDecimalInput(e.target.value))}
                    onKeyDown={e => {
                      onNumKeyDown(e);
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                        skipBlurRef.current = true;
                        commitInlineBalance(key);
                      } else if (e.key === 'Escape') {
                        skipBlurRef.current = true;
                        setEditingAccount(null);
                      }
                    }}
                    onBlur={() => {
                      if (skipBlurRef.current) {
                        skipBlurRef.current = false;
                        return;
                      }
                      commitInlineBalance(key);
                    }}
                  />
                ) : (
                  <button
                    type="button"
                    style={{
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.25rem',
                      background: 'transparent',
                      border: 'none',
                      color: 'inherit',
                      font: 'inherit',
                      padding: '0.1rem 0.25rem',
                      borderRadius: '4px',
                    }}
                    onClick={() => {
                      skipBlurRef.current = false;
                      setEditingAccount(key);
                      setEditValue(formatInputDecimal(balances[key] || 0));
                    }}
                    title="Editar saldo"
                  >
                    <CurrencyValue value={balances[key] || 0} />
                    <Pencil size={12} aria-hidden="true" style={{ opacity: 0.55 }} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 className="card-title"><ArrowDownCircle size={24} color="var(--danger)" aria-hidden="true" /> Gastos Pendientes</h2>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '0.25rem' }}>Total Pendiente</div>
          <div style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--danger)', marginBottom: '1.5rem' }}>
            <CurrencyValue value={totalGastosPendientes} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--caixabank)' }}>CaixaBank Pendiente</span>
              <CurrencyValue value={totalPendienteCaixa} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--ing)' }}>ING Pendiente</span>
              <CurrencyValue value={totalPendienteING} />
            </div>
            {otherEntitiesPending.map(([entName, amount]) => (
              <div key={entName} style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>{entName} Pendiente</span>
                <CurrencyValue value={amount} />
              </div>
            ))}
          </div>
        </div>

        <div className="card">
          <h2 className="card-title">Saldo Disponible</h2>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginBottom: '0.25rem' }}>Libre de cargas</div>
          <div style={{ fontSize: '2rem', fontWeight: '700', color: 'var(--success)', marginBottom: '1.5rem' }}>
            <CurrencyValue value={totalDisponible} />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Disponible Caixa</span>
              <CurrencyValue value={dispCaixa} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Disponible ING</span>
              <CurrencyValue value={dispING} />
            </div>
          </div>
        </div>
      </div>

      <div className="card" style={{ marginBottom: '2rem' }}>
        <h2 className="card-title" id={cardsCaptionId}>Próximos Recibos Tarjetas</h2>
        <div className="table-container" role="region" aria-labelledby={cardsCaptionId} tabIndex={0}>
          <table>
            <caption className="visually-hidden">Resumen de próximos recibos y saldo disponible de tarjetas</caption>
            <thead>
              <tr>
                <th scope="col">Tarjeta</th>
                <th scope="col">Próx. Recibo</th>
                <th scope="col">Pendiente</th>
                <th scope="col">Disponible</th>
              </tr>
            </thead>
            <tbody>
              {dynamicCards.map(card => {
                const cardName = getCardName(card);
                const cardEntity = getCardEntity(card);
                return (
                  <tr key={card.id} className="clickable-row">
                    <td style={{ fontWeight: 600 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="table-card-btn"
                          onClick={() => navigateToCard(card.id)}
                          title={`Ver detalle de ${cardName} en Planificación`}
                        >
                          {cardName}
                        </button>
                        <span style={{
                          fontSize: '0.7rem',
                          padding: '0.1rem 0.35rem',
                          borderRadius: '4px',
                          background: cardEntity === 'ING' ? 'var(--ing-bg)' : 'var(--caixabank-bg)',
                          color: cardEntity === 'ING' ? 'var(--ing)' : 'var(--caixabank)',
                          fontWeight: 600
                        }}>
                          {cardEntity}
                        </span>
                      </div>
                    </td>
                    <td><CurrencyValue value={card.cuota} /></td>
                    <td style={{ color: 'var(--danger)' }}><CurrencyValue value={Math.abs(card.pendiente)} /></td>
                    <td style={{ color: 'var(--success)', fontWeight: 600 }}><CurrencyValue value={card.disponible} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {categoryBreakdown.items.length > 0 && (
        <div className="card" style={{ marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 className="card-title" style={{ margin: 0 }}>
              <PieChart size={22} color="var(--primary)" aria-hidden="true" />
              <span>Desglose por Categoría</span>
            </h2>
            <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>
              Total del mes: <CurrencyValue value={categoryBreakdown.grandTotal} />
            </span>
          </div>
          <div className="category-grid">
            {categoryBreakdown.items.map(cat => (
              <div key={cat.id} className="category-row">
                <div className="category-row-header">
                  <span style={{ fontWeight: 600, color: 'var(--text-main)' }}>{cat.label}</span>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    <strong style={{ color: 'var(--text-main)' }}><CurrencyValue value={cat.amount} /></strong> ({cat.pct.toFixed(0)}%)
                  </span>
                </div>
                <div className="category-track" aria-hidden="true">
                  <div
                    className="category-fill"
                    style={{
                      width: `${Math.max(4, cat.pct)}%`,
                      backgroundColor: cat.color,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card">
        <h2 className="card-title"><ArrowDownCircle size={24} color="var(--danger)" aria-hidden="true" /> Desglose Pendientes</h2>

        {activeGroups.length === 0 ? (
          <div style={{ color: 'var(--text-muted)', padding: '1rem 0' }}>No hay gastos pendientes.</div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '2rem' }}>
            {activeGroups.map(([entidadName, lista], groupIdx) => {
              const entidadColor = entities.find(e => e.name === entidadName)?.color || 'var(--text-main)';
              const totalEntidad = lista.reduce((sum, item) => sum + item.importe, 0);
              const groupHeadingId = `${pendingSectionId}-${groupIdx}`;

              return (
                <div key={entidadName} style={{ background: 'var(--bg-main)', borderRadius: '8px', padding: '1rem', border: `1px solid ${entidadColor}30` }}>
                  <h3 id={groupHeadingId} style={{ margin: '0 0 1rem 0', color: entidadColor, fontSize: '1.1rem', display: 'flex', justifyContent: 'space-between' }}>
                    <span>{entidadName}</span>
                    <CurrencyValue value={totalEntidad} />
                  </h3>
                  <div className="table-container" role="region" aria-labelledby={groupHeadingId} tabIndex={0} style={{ margin: 0 }}>
                    <table style={{ fontSize: '0.875rem' }}>
                      <caption className="visually-hidden">Gastos pendientes de {entidadName}</caption>
                      <thead>
                        <tr>
                          <th scope="col" style={{ width: '40px', padding: '0.5rem' }}>Día</th>
                          <th scope="col" style={{ padding: '0.5rem' }}>Concepto</th>
                          <th scope="col" style={{ textAlign: 'right', padding: '0.5rem' }}>Importe</th>
                          <th scope="col" style={{ textAlign: 'center', width: '110px', padding: '0.5rem' }}>Acciones</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lista.map(expense => {
                          const cleanConcept = getLinkInfo(expense.concepto).concept;
                          return (
                            <tr key={expense.id}>
                              <td style={{ padding: '0.5rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                                {expense.isCardReceipt ? (
                                  <span style={{
                                    fontSize: '0.68rem',
                                    padding: '0.1rem 0.35rem',
                                    borderRadius: '4px',
                                    background: 'var(--primary-container)',
                                    color: 'var(--on-primary-container)',
                                    fontWeight: 600
                                  }}>
                                    Tarj.
                                  </span>
                                ) : expense.isFromPreviousMonth ? (
                                  `${expense.dia} (Mes Ant.)`
                                ) : (
                                  expense.dia
                                )}
                              </td>
                              <td style={{ padding: '0.5rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                                  <span>{cleanConcept}</span>
                                  {expense.isCardReceipt && (
                                    <button
                                      type="button"
                                      style={{
                                        background: 'transparent',
                                        border: 'none',
                                        padding: 0,
                                        cursor: 'pointer',
                                        fontSize: '0.72rem',
                                        color: 'var(--text-muted)',
                                        textDecoration: 'underline'
                                      }}
                                      onClick={() => navigateToCard(expense.cardId)}
                                      title="Ver tarjeta en Planificación"
                                    >
                                      (Ver Tarjeta)
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td style={{ padding: '0.5rem', textAlign: 'right', color: 'var(--danger)', fontWeight: 600 }}>
                                <CurrencyValue value={expense.importe} />
                              </td>
                              <td style={{ padding: '0.5rem', textAlign: 'center' }}>
                                <div style={{ display: 'flex', gap: '0.35rem', justifyContent: 'center' }}>
                                  <button
                                    type="button"
                                    className="btn icon-action-btn"
                                    style={{
                                      background: 'var(--badge-p-bg)',
                                      color: 'var(--badge-p-text)',
                                      border: '1px solid var(--badge-p-border)',
                                    }}
                                    title={expense.isCardReceipt ? 'Registrar recibo como Pagado' : 'Marcar como Pagado'}
                                    aria-label={
                                      expense.isCardReceipt
                                        ? `Registrar recibo ${cleanConcept} como pagado`
                                        : `Marcar ${cleanConcept} como pagado`
                                    }
                                    onClick={() => handleMarkAsPaid(expense)}
                                  >
                                    <Check size={14} aria-hidden="true" />
                                  </button>
                                  {expense.isCardReceipt ? (
                                    <button
                                      type="button"
                                      className="btn icon-action-btn"
                                      style={{
                                        background: 'var(--bg-card)',
                                        color: 'var(--text-muted)',
                                        border: '1px solid var(--border)',
                                      }}
                                      title="Gestionar tarjeta en Planificación"
                                      aria-label={`Gestionar tarjeta ${cleanConcept} en Planificación`}
                                      onClick={() => navigateToCard(expense.cardId)}
                                    >
                                      <ExternalLink size={14} aria-hidden="true" />
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        className="btn icon-action-btn"
                                        style={{
                                          background: 'var(--bg-card)',
                                          color: 'var(--text-muted)',
                                          border: '1px solid var(--border)',
                                        }}
                                        title="Editar gasto"
                                        aria-label={`Editar gasto ${cleanConcept}`}
                                        onClick={() => openExpenseModal(expense)}
                                      >
                                        <Pencil size={14} aria-hidden="true" />
                                      </button>
                                      <button
                                        type="button"
                                        className="btn icon-action-btn"
                                        style={{
                                          background: 'var(--btn-danger-bg)',
                                          color: 'var(--danger)',
                                          border: '1px solid var(--btn-danger-border)',
                                        }}
                                        title="Eliminar gasto"
                                        aria-label={`Eliminar gasto ${cleanConcept}`}
                                        onClick={() => handleDeleteExpense(expense)}
                                      >
                                        <Trash2 size={14} aria-hidden="true" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ExpenseFormModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        onSubmit={saveExpense}
        initialData={editingExpense}
        title="Editar Gasto"
      />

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
