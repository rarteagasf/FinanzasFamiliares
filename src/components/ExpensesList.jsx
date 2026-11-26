import { useState, useMemo, useDeferredValue, useId } from 'react';
import { useStore, isLoanMatching, isCardMatching, computeUnlistedCardReceipts } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import {
  EXPENSE_CATEGORIES,
  getCategoryInfo,
  parseNum,
  parseIntNum,
  normalizeDecimalInput,
  formatInputDecimal,
  getLinkInfo,
  setLinkInfo,
  getCardName,
  getCardEntity,
  isEndOfMonthPaymentCard,
} from '../utils';
import {
  RefreshCw,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Filter,
  Plus,
  Edit2,
  Trash2,
  Copy,
  Settings,
  Check,
  X as XIcon,
  Search,
} from 'lucide-react';
import CurrencyValue from './ui/CurrencyValue';
import Modal from './ui/Modal';
import ExpenseFormModal from './ui/ExpenseFormModal';
import { toast } from 'sonner';

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

export default function ExpensesList() {
  const {
    expenses,
    prevPendingExpenses = [],
    entities,
    balances,
    loans,
    cards,
    resetExpensesState,
    addExpense,
    updateExpense,
    deleteExpense,
    addEntity,
    deleteEntity,
  } = useStore(
    useShallow(state => ({
      expenses: state.expenses,
      prevPendingExpenses: state.prevPendingExpenses,
      entities: state.entities,
      balances: state.balances,
      loans: state.loans,
      cards: state.cards,
      resetExpensesState: state.resetExpensesState,
      addExpense: state.addExpense,
      updateExpense: state.updateExpense,
      deleteExpense: state.deleteExpense,
      addEntity: state.addEntity,
      deleteEntity: state.deleteEntity,
    }))
  );

  const [sortBy, setSortBy] = useState('dia');
  const [sortOrder, setSortOrder] = useState('asc');
  const [filterEntidad, setFilterEntidad] = useState('ALL');
  const [filterEstado, setFilterEstado] = useState('ALL');
  const [filterCategory, setFilterCategory] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const deferredSearch = useDeferredValue(searchTerm);
  const [sortAnnouncement, setSortAnnouncement] = useState('');

  const [isExpenseModalOpen, setIsExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState(null);

  const [isEntityModalOpen, setIsEntityModalOpen] = useState(false);
  const [newEntityName, setNewEntityName] = useState('');

  const [inlineEditingId, setInlineEditingId] = useState(null);
  const [inlineForm, setInlineForm] = useState({});

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: async () => {} });
  const [confirming, setConfirming] = useState(false);

  const captionId = useId();
  const filterId = useId();

  const handleReset = (entidad) => {
    setConfirmState({
      isOpen: true,
      title: 'Confirmar reinicio de estados',
      message: `¿Estás seguro de reiniciar a "Pendiente" todos los estados de los gastos de "${entidad}"?`,
      onConfirm: async () => {
        await resetExpensesState(entidad);
        toast.success(`Estados de ${entidad} reseteados`);
      }
    });
  };

  const toggleSortColumn = (columnKey, columnLabel) => {
    let nextOrder = 'asc';
    if (sortBy === columnKey) {
      nextOrder = sortOrder === 'asc' ? 'desc' : 'asc';
    }
    setSortBy(columnKey);
    setSortOrder(nextOrder);
    setSortAnnouncement(`Ordenado por ${columnLabel}, ${nextOrder === 'asc' ? 'ascendente' : 'descendente'}`);
  };

  const displayedExpenses = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

    const enriched = expenses.map(e => {
      const meta = getLinkInfo(e.concepto);
      const catInfo = getCategoryInfo(meta.category);
      return { raw: e, meta, catInfo };
    });

    const filtered = enriched.filter(({ raw, meta, catInfo }) => {
      if (filterEntidad !== 'ALL' && raw.entidad !== filterEntidad) return false;
      if (filterEstado !== 'ALL' && raw.estado !== filterEstado) return false;
      if (filterCategory !== 'ALL' && meta.category !== filterCategory) return false;
      if (query) {
        const hay = `${meta.concept} ${raw.entidad} ${catInfo.label}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        if (!hay.includes(query)) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'dia') {
        comparison = (a.raw.dia || 0) - (b.raw.dia || 0);
      } else if (sortBy === 'importe') {
        comparison = (a.raw.importe || 0) - (b.raw.importe || 0);
      } else if (sortBy === 'concepto') {
        comparison = collator.compare(a.meta.concept || '', b.meta.concept || '');
      } else if (sortBy === 'categoria') {
        comparison = collator.compare(a.catInfo.label || '', b.catInfo.label || '');
      } else if (sortBy === 'entidad') {
        comparison = collator.compare(a.raw.entidad || '', b.raw.entidad || '');
      } else if (sortBy === 'estado') {
        comparison = collator.compare(a.raw.estado || '', b.raw.estado || '');
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });

    return filtered;
  }, [expenses, filterEntidad, filterEstado, filterCategory, deferredSearch, sortBy, sortOrder]);

  const getEntityColor = (name) => {
    if (!name) return 'var(--text-muted)';
    const norm = name.trim().toUpperCase();
    if (norm.includes('CAIXA')) return 'var(--caixabank)';
    if (norm.includes('ING')) return 'var(--ing)';
    const ent = entities.find(e => e.name === name);
    return ent ? ent.color : 'var(--text-muted)';
  };

  const openExpenseModal = (expense = null) => {
    setEditingExpense(expense);
    setIsExpenseModalOpen(true);
  };

  const saveExpense = async (saveData) => {
    const cleanConcept = getLinkInfo(saveData.concepto).concept;
    if (editingExpense) {
      setConfirmState({
        isOpen: true,
        title: 'Confirmar actualización',
        message: `¿Estás seguro de guardar los cambios para el gasto "${cleanConcept}"?`,
        onConfirm: async () => {
          const res = await updateExpense(editingExpense.id, saveData);
          if (res?.savedLocally) toast.info('Gasto actualizado en el dispositivo');
          else if (!res?.error) toast.success('Gasto actualizado');
          else toast.error('Error al actualizar: ' + (res.error?.message || 'Error en el servidor'));
          setIsExpenseModalOpen(false);
          setEditingExpense(null);
        }
      });
    } else {
      const res = await addExpense(saveData);
      if (res?.savedLocally) toast.info('Gasto añadido en el dispositivo');
      else if (!res?.error) toast.success('Gasto añadido');
      else toast.error('Error al añadir: ' + (res.error?.message || ''));
      setIsExpenseModalOpen(false);
      setEditingExpense(null);
    }
  };

  const handleDelete = (id) => {
    const expense = expenses.find(e => e.id === id);
    const { concept } = getLinkInfo(expense?.concepto);
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar el gasto "${concept || ''}"?`,
      onConfirm: async () => {
        const res = await deleteExpense(id);
        if (res?.savedLocally) toast.info('Gasto eliminado en el dispositivo');
        else if (!res?.error) toast.success('Gasto eliminado');
        else toast.error('Error al eliminar: ' + (res.error?.message || 'Error en el servidor'));
      }
    });
  };

  const handleDuplicate = async (expense) => {
    const duplicated = { ...expense };
    delete duplicated.id;
    delete duplicated.created_at;
    const res = await addExpense(duplicated);
    if (res?.savedLocally) toast.info('Gasto duplicado en el dispositivo');
    else if (!res?.error) toast.success('Gasto duplicado');
  };

  const handleCreateEntity = async (e) => {
    e.preventDefault();
    if (!newEntityName.trim()) return;
    const { error } = await addEntity({ name: newEntityName.trim(), color: '#94a3b8' });
    if (!error) {
      toast.success('Entidad creada');
      setNewEntityName('');
    } else {
      toast.error('Error al crear entidad');
    }
  };

  const handleDeleteEntity = (id) => {
    const ent = entities.find(e => e.id === id);
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar la entidad "${ent?.name || ''}"?`,
      onConfirm: async () => {
        const { error } = await deleteEntity(id);
        if (!error) toast.success('Entidad eliminada');
        else toast.error('Error al eliminar entidad');
      }
    });
  };

  const startInlineEditing = (expense) => {
    setInlineEditingId(expense.id);
    const linkInfo = getLinkInfo(expense.concepto);
    let resolvedLoan = linkInfo.loanId ? loans.find(l => l.id === linkInfo.loanId) : null;
    let resolvedCard = linkInfo.cardId ? cards.find(c => c.id === linkInfo.cardId) : null;
    const resolvedChargeCard = linkInfo.chargeCardId ? cards.find(c => c.id === linkInfo.chargeCardId) : null;

    if (!resolvedChargeCard && !resolvedLoan && !resolvedCard) {
      resolvedLoan = loans.find(l => isLoanMatching(linkInfo.concept, null, l)) || null;
      if (!resolvedLoan) {
        resolvedCard = cards.find(c => isCardMatching(linkInfo.concept, null, c)) || null;
      }
    }

    let assocValue = '';
    if (resolvedChargeCard) assocValue = `charge:${resolvedChargeCard.id}`;
    else if (resolvedCard) assocValue = `card:${resolvedCard.id}`;
    else if (resolvedLoan) assocValue = `loan:${resolvedLoan.id}`;

    setInlineForm({
      ...expense,
      dia: String(expense.dia ?? 1),
      concepto: linkInfo.concept,
      assocValue,
      chargeRevolving: linkInfo.chargeRevolving,
      isFixed: linkInfo.isFixed,
      category: linkInfo.category,
      importe: formatInputDecimal(expense.importe),
    });
  };

  const cancelInlineEditing = () => {
    setInlineEditingId(null);
    setInlineForm({});
  };

  const saveInlineEditing = () => {
    const cleanConcept = String(inlineForm.concepto || '').trim();
    if (!cleanConcept) {
      toast.error('El concepto no puede estar vacío');
      return;
    }

    let loanId = '';
    let cardId = '';
    let chargeCardId = '';
    if (inlineForm.assocValue?.startsWith('loan:')) {
      loanId = inlineForm.assocValue.slice(5);
    } else if (inlineForm.assocValue?.startsWith('card:')) {
      cardId = inlineForm.assocValue.slice(5);
    } else if (inlineForm.assocValue?.startsWith('charge:')) {
      chargeCardId = inlineForm.assocValue.slice(7);
    }

    const finalConcept = setLinkInfo(cleanConcept, loanId, cardId, {
      chargeCardId,
      chargeRevolving: Boolean(chargeCardId && inlineForm.chargeRevolving),
      isFixed: Boolean(inlineForm.isFixed),
      category: inlineForm.category,
    });

    const saveData = {
      dia: Math.min(31, Math.max(1, parseIntNum(inlineForm.dia) || 1)),
      concepto: finalConcept,
      importe: parseNum(inlineForm.importe),
      entidad: inlineForm.entidad,
      estado: inlineForm.estado,
    };

    setConfirmState({
      isOpen: true,
      title: 'Confirmar edición en línea',
      message: `¿Estás seguro de guardar los cambios del gasto "${cleanConcept}"?`,
      onConfirm: async () => {
        const res = await updateExpense(inlineEditingId, saveData);
        if (res?.savedLocally) {
          toast.info('Guardado en el dispositivo');
          setInlineEditingId(null);
        } else if (!res?.error) {
          toast.success('Guardado');
          setInlineEditingId(null);
        } else {
          toast.error('Error al guardar: ' + (res.error?.message || 'Error en el servidor'));
        }
      }
    });
  };

  const unlistedCardReceipts = useMemo(() => computeUnlistedCardReceipts(cards, expenses), [cards, expenses]);

  const { dispCaixa, dispING } = useMemo(() => {
    const unlistedCaixa = unlistedCardReceipts.filter(r => r.entidad === 'CAIXABANK').reduce((s, r) => s + r.importe, 0);
    const unlistedING = unlistedCardReceipts.filter(r => r.entidad === 'ING').reduce((s, r) => s + r.importe, 0);

    const isAccountPending = (e, entityName) =>
      e.estado === 'X' && e.entidad === entityName && !getLinkInfo(e.concepto).chargeCardId;

    const totCaixa =
      expenses.filter(e => isAccountPending(e, 'CAIXABANK')).reduce((acc, curr) => acc + curr.importe, 0) +
      prevPendingExpenses.filter(e => isAccountPending(e, 'CAIXABANK')).reduce((acc, curr) => acc + curr.importe, 0) +
      unlistedCaixa;

    const totING =
      expenses.filter(e => isAccountPending(e, 'ING')).reduce((acc, curr) => acc + curr.importe, 0) +
      prevPendingExpenses.filter(e => isAccountPending(e, 'ING')).reduce((acc, curr) => acc + curr.importe, 0) +
      unlistedING;

    return {
      dispCaixa: (balances?.caixabank || 0) - totCaixa,
      dispING: (balances?.ing_nomina || 0) - totING,
    };
  }, [expenses, prevPendingExpenses, unlistedCardReceipts, balances]);

  const renderSortIcon = (col) => {
    if (sortBy !== col) return <ArrowUpDown size={13} aria-hidden="true" style={{ opacity: 0.45 }} />;
    return sortOrder === 'asc'
      ? <ArrowUp size={13} aria-hidden="true" />
      : <ArrowDown size={13} aria-hidden="true" />;
  };

  return (
    <div className="expenses-view">
      <div className="balances-summary-bar" style={{
        display: 'flex',
        gap: '1.5rem',
        marginBottom: '1.5rem',
        flexWrap: 'wrap',
        background: 'var(--bg-card)',
        padding: '0.85rem 1.25rem',
        borderRadius: '12px',
        border: '1px solid var(--border)',
        boxShadow: 'var(--shadow-sm)',
        alignItems: 'center',
        justifyContent: 'space-between'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 600, color: 'var(--text-muted)' }}>
          <span>Saldos de Cuentas:</span>
        </div>
        <div style={{ display: 'flex', gap: '1.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: '0.825rem' }}>
            <span style={{ fontWeight: 600, color: 'var(--caixabank)' }}>CaixaBank</span>
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
              <CurrencyValue value={balances?.caixabank || 0} />
              <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: '0.35rem', fontSize: '0.75rem' }}>
                (Disp: <CurrencyValue value={dispCaixa} />)
              </span>
            </span>
          </div>
          <div style={{ width: '1px', height: '22px', background: 'var(--border)' }} />
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: '0.825rem' }}>
            <span style={{ fontWeight: 600, color: 'var(--ing)' }}>ING Nómina</span>
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}>
              <CurrencyValue value={balances?.ing_nomina || 0} />
              <span style={{ fontWeight: 400, color: 'var(--text-muted)', marginLeft: '0.35rem', fontSize: '0.75rem' }}>
                (Disp: <CurrencyValue value={dispING} />)
              </span>
            </span>
          </div>
          <div style={{ width: '1px', height: '22px', background: 'var(--border)' }} />
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: '0.825rem' }}>
            <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>ING Naranja</span>
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}><CurrencyValue value={balances?.ing_naranja || 0} /></span>
          </div>
          <div style={{ width: '1px', height: '22px', background: 'var(--border)' }} />
          <div style={{ display: 'flex', flexDirection: 'column', fontSize: '0.825rem' }}>
            <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>Hucha</span>
            <span style={{ fontWeight: 700, color: 'var(--text-main)' }}><CurrencyValue value={balances?.hucha || 0} /></span>
          </div>
        </div>
      </div>

      <search className="card expenses-toolbar" aria-label="Filtrar y buscar gastos">
        <div className="toolbar-filters">
          <div className="filter-group" style={{ minWidth: '200px' }}>
            <label className="filter-label" htmlFor={`${filterId}-search`}>
              <Search size={14} aria-hidden="true" />
              Buscar
            </label>
            <input
              id={`${filterId}-search`}
              type="search"
              className="input"
              placeholder="Concepto, entidad..."
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
            />
          </div>
          <div className="filter-group">
            <label className="filter-label" htmlFor={`${filterId}-entity`}>
              <Filter size={14} aria-hidden="true" />
              Entidad
            </label>
            <select id={`${filterId}-entity`} className="input" value={filterEntidad} onChange={(e) => setFilterEntidad(e.target.value)}>
              <option value="ALL">Todas</option>
              {entities.map(ent => <option key={ent.id} value={ent.name}>{ent.name}</option>)}
            </select>
          </div>
          <div className="filter-group">
            <label className="filter-label" htmlFor={`${filterId}-state`}>
              <Filter size={14} aria-hidden="true" />
              Estado
            </label>
            <select id={`${filterId}-state`} className="input" value={filterEstado} onChange={(e) => setFilterEstado(e.target.value)}>
              <option value="ALL">Todos</option>
              <option value="P">Pagado</option>
              <option value="X">Pendiente</option>
              <option value="-">No aplica</option>
            </select>
          </div>
          <div className="filter-group">
            <label className="filter-label" htmlFor={`${filterId}-category`}>
              <Filter size={14} aria-hidden="true" />
              Categoría
            </label>
            <select id={`${filterId}-category`} className="input" value={filterCategory} onChange={(e) => setFilterCategory(e.target.value)}>
              <option value="ALL">Todas</option>
              {EXPENSE_CATEGORIES.map(cat => <option key={cat.id} value={cat.id}>{cat.label}</option>)}
            </select>
          </div>
          <div className="filter-group" style={{ display: 'flex', alignItems: 'flex-end', gap: '0.35rem' }}>
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
              <label className="filter-label" htmlFor={`${filterId}-sort`}>
                <ArrowUpDown size={14} aria-hidden="true" />
                Ordenar por
              </label>
              <select id={`${filterId}-sort`} className="input" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
                <option value="dia">Día</option>
                <option value="concepto">Concepto</option>
                <option value="categoria">Categoría</option>
                <option value="importe">Importe</option>
                <option value="entidad">Entidad</option>
                <option value="estado">Estado</option>
              </select>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{
                height: '38px',
                width: '38px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: 0,
                alignSelf: 'flex-end'
              }}
              onClick={() => setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc')}
              title={sortOrder === 'asc' ? 'Orden Ascendente' : 'Orden Descendente'}
              aria-label={sortOrder === 'asc' ? 'Cambiar a orden descendente' : 'Cambiar a orden ascendente'}
            >
              {sortOrder === 'asc' ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
            </button>
          </div>
        </div>
        <div className="toolbar-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setIsEntityModalOpen(true)}>
            <Settings size={16} /> Entidades
          </button>
          {entities.map(ent => (
            <button
              type="button"
              key={ent.id}
              className="btn btn-danger"
              onClick={() => handleReset(ent.name)}
              title={`Resetear estado a Pendiente para ${ent.name}`}
            >
              <RefreshCw size={16} /> Reset {ent.name}
            </button>
          ))}
          <button type="button" className="btn btn-primary" onClick={() => openExpenseModal()}>
            <Plus size={16} /> Añadir
          </button>
        </div>
      </search>

      <div className="card">
        <div role="status" className="visually-hidden">{sortAnnouncement}</div>
        <div className="table-container" role="region" aria-labelledby={captionId} tabIndex={0}>
          <table>
            <caption id={captionId} className="visually-hidden">Lista de gastos del mes</caption>
            <thead>
              <tr>
                <th scope="col" aria-sort={sortBy === 'dia' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort-btn" onClick={() => toggleSortColumn('dia', 'Día')}>
                    <span>Día</span>
                    {renderSortIcon('dia')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === 'concepto' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort-btn" onClick={() => toggleSortColumn('concepto', 'Concepto')}>
                    <span>Concepto</span>
                    {renderSortIcon('concepto')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === 'importe' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort-btn" onClick={() => toggleSortColumn('importe', 'Importe')}>
                    <span>Importe</span>
                    {renderSortIcon('importe')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === 'entidad' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort-btn" onClick={() => toggleSortColumn('entidad', 'Entidad')}>
                    <span>Entidad</span>
                    {renderSortIcon('entidad')}
                  </button>
                </th>
                <th scope="col" aria-sort={sortBy === 'estado' ? (sortOrder === 'asc' ? 'ascending' : 'descending') : undefined}>
                  <button type="button" className="th-sort-btn" onClick={() => toggleSortColumn('estado', 'Estado')}>
                    <span>Estado</span>
                    {renderSortIcon('estado')}
                  </button>
                </th>
                <th scope="col" className="td-actions">Acciones</th>
              </tr>
            </thead>
            <tbody>
              {displayedExpenses.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: 'var(--text-muted)' }}>
                    No hay gastos que coincidan con los filtros seleccionados.
                  </td>
                </tr>
              ) : (
                displayedExpenses.map(({ raw: expense, meta: linkInfo, catInfo }) => {
                  const isEditing = inlineEditingId === expense.id;
                  const linkedLoan = linkInfo.loanId
                    ? loans.find(l => l.id === linkInfo.loanId)
                    : !linkInfo.chargeCardId && !linkInfo.cardId
                      ? loans.find(l => isLoanMatching(linkInfo.concept, null, l))
                      : null;
                  const linkedCard = linkInfo.cardId
                    ? cards.find(c => c.id === linkInfo.cardId)
                    : !linkInfo.chargeCardId && !linkInfo.loanId
                      ? cards.find(c => isCardMatching(linkInfo.concept, null, c))
                      : null;
                  const chargedCard = linkInfo.chargeCardId ? cards.find(c => c.id === linkInfo.chargeCardId) : null;

                  return (
                    <tr key={expense.id} onDoubleClick={() => !isEditing && startInlineEditing(expense)}>
                      {isEditing ? (
                        <>
                          <td>
                            <input
                              type="number"
                              className="input"
                              aria-label="Día"
                              style={{ width: '60px', padding: '0.25rem' }}
                              value={inlineForm.dia}
                              onChange={e => {
                                const raw = e.target.value;
                                if (raw === '' || /^\d{1,2}$/.test(raw)) {
                                  setInlineForm({ ...inlineForm, dia: raw });
                                }
                              }}
                              min="1"
                              max="31"
                              onWheel={e => e.target.blur()}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveInlineEditing();
                                if (e.key === 'Escape') cancelInlineEditing();
                              }}
                            />
                          </td>
                          <td>
                            <input
                              type="text"
                              className="input"
                              aria-label="Concepto"
                              style={{ width: '100%', padding: '0.25rem', marginBottom: '0.35rem' }}
                              value={inlineForm.concepto}
                              onChange={e => setInlineForm({ ...inlineForm, concepto: e.target.value })}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveInlineEditing();
                                if (e.key === 'Escape') cancelInlineEditing();
                              }}
                            />
                            <div style={{ display: 'flex', gap: '0.4rem', fontSize: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
                              <select
                                className="input"
                                aria-label="Categoría"
                                style={{ padding: '0.15rem 0.3rem', fontSize: '0.75rem' }}
                                value={inlineForm.category || 'otros'}
                                onChange={e => setInlineForm({ ...inlineForm, category: e.target.value })}
                              >
                                {EXPENSE_CATEGORIES.map(c => (
                                  <option key={c.id} value={c.id}>{c.label}</option>
                                ))}
                              </select>
                              <select
                                className="input"
                                aria-label="Recurrencia"
                                style={{ padding: '0.15rem 0.3rem', fontSize: '0.75rem' }}
                                value={inlineForm.isFixed ? 'fixed' : 'once'}
                                onChange={e => setInlineForm({ ...inlineForm, isFixed: e.target.value === 'fixed' })}
                              >
                                <option value="fixed">Fijo</option>
                                <option value="once">Puntual</option>
                              </select>
                              <select
                                className="input"
                                aria-label="Asociación"
                                style={{ padding: '0.15rem 0.3rem', fontSize: '0.75rem' }}
                                value={inlineForm.assocValue || ''}
                                onChange={e => {
                                  const val = e.target.value;
                                  const next = { ...inlineForm, assocValue: val };
                                  if (val.startsWith('charge:')) {
                                    const c = cards.find(x => x.id === val.slice(7));
                                    if (c) {
                                      next.entidad = getCardEntity(c);
                                      next.chargeRevolving = !isEndOfMonthPaymentCard(c);
                                    }
                                    next.isFixed = false;
                                  }
                                  setInlineForm(next);
                                }}
                              >
                                <option value="">(Cuenta bancaria)</option>
                                <optgroup label="Compra con tarjeta">
                                  {cards.map(c => (
                                    <option key={`charge-${c.id}`} value={`charge:${c.id}`}>
                                      Cargo {getCardName(c)}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="Recibo de tarjeta">
                                  {cards.map(c => (
                                    <option key={`card-${c.id}`} value={`card:${c.id}`}>
                                      Recibo {getCardName(c)}
                                    </option>
                                  ))}
                                </optgroup>
                                <optgroup label="Cuota de préstamo">
                                  {loans.map(l => (
                                    <option key={`loan-${l.id}`} value={`loan:${l.id}`}>
                                      Préstamo {l.entidad}
                                    </option>
                                  ))}
                                </optgroup>
                              </select>
                              {inlineForm.assocValue?.startsWith('charge:') && (
                                <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', cursor: 'pointer' }}>
                                  <input
                                    type="checkbox"
                                    checked={!inlineForm.chargeRevolving}
                                    onChange={e => setInlineForm({ ...inlineForm, chargeRevolving: !e.target.checked })}
                                  />
                                  <span>Próx. recibo</span>
                                </label>
                              )}
                            </div>
                          </td>
                          <td>
                            <input
                              type="text"
                              inputMode="decimal"
                              className="input"
                              aria-label="Importe"
                              style={{ width: '100px', padding: '0.25rem' }}
                              value={inlineForm.importe}
                              onChange={e => setInlineForm({ ...inlineForm, importe: normalizeDecimalInput(e.target.value) })}
                              onKeyDown={e => {
                                if (e.key === 'Enter' && !e.nativeEvent.isComposing) saveInlineEditing();
                                if (e.key === 'Escape') cancelInlineEditing();
                              }}
                            />
                          </td>
                          <td>
                            <select
                              className="input"
                              aria-label="Entidad"
                              style={{ padding: '0.25rem' }}
                              value={inlineForm.entidad}
                              onChange={e => setInlineForm({ ...inlineForm, entidad: e.target.value })}
                            >
                              {entities.map(ent => <option key={ent.id} value={ent.name}>{ent.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select
                              className="input"
                              aria-label="Estado"
                              style={{ padding: '0.25rem' }}
                              value={inlineForm.estado}
                              onChange={e => setInlineForm({ ...inlineForm, estado: e.target.value })}
                            >
                              <option value="P">Pagado</option>
                              <option value="X">Pendiente</option>
                              <option value="-">No aplica</option>
                            </select>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                              <button type="button" className="btn" style={{ padding: '0.25rem', background: 'transparent' }} onClick={saveInlineEditing} aria-label="Guardar edición">
                                <Check size={16} color="var(--success)" />
                              </button>
                              <button type="button" className="btn" style={{ padding: '0.25rem', background: 'transparent' }} onClick={cancelInlineEditing} aria-label="Cancelar edición">
                                <XIcon size={16} color="var(--danger)" />
                              </button>
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td style={{ fontWeight: 600 }}>{expense.dia}</td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                              <span>{linkInfo.concept}</span>
                              <span
                                className="meta-pill"
                                style={{
                                  background: `${catInfo.color}1F`,
                                  color: catInfo.color,
                                  borderColor: `${catInfo.color}44`,
                                }}
                              >
                                {catInfo.label}
                              </span>
                              {!linkInfo.isFixed && (
                                <span className="meta-pill once">Puntual</span>
                              )}
                              {linkedLoan && (
                                <span className="meta-pill loan" title={`Vinculado a Préstamo: ${linkedLoan.entidad}`}>
                                  Préstamo: {linkedLoan.entidad}
                                </span>
                              )}
                              {linkedCard && (
                                <span className="meta-pill card-receipt" title={`Pago recibo Tarjeta: ${getCardName(linkedCard)}`}>
                                  Recibo: {getCardName(linkedCard)}
                                </span>
                              )}
                              {chargedCard && (
                                <span className="meta-pill card-charge" title={`Compra con tarjeta: ${getCardName(chargedCard)}`}>
                                  Cargo: {getCardName(chargedCard)}{linkInfo.chargeRevolving ? ' (Aplazado)' : ''}
                                </span>
                              )}
                            </div>
                          </td>
                          <td><CurrencyValue value={expense.importe} /></td>
                          <td>
                            <select
                              className="input"
                              aria-label={`Entidad de ${linkInfo.concept}`}
                              style={{ padding: '0.25rem', border: 'none', background: 'transparent', color: getEntityColor(expense.entidad), fontWeight: 600, cursor: 'pointer' }}
                              value={expense.entidad}
                              onChange={(e) => {
                                const newValue = e.target.value;
                                const oldValue = expense.entidad;
                                setConfirmState({
                                  isOpen: true,
                                  title: 'Confirmar cambio de entidad',
                                  message: `¿Estás seguro de cambiar la entidad de "${linkInfo.concept}" de "${oldValue}" a "${newValue}"?`,
                                  onConfirm: async () => {
                                    const res = await updateExpense(expense.id, { entidad: newValue });
                                    if (res?.savedLocally) toast.info('Entidad actualizada en el dispositivo');
                                    else if (!res?.error) toast.success('Entidad actualizada');
                                    else toast.error('Error al cambiar entidad: ' + (res.error?.message || 'Error en el servidor'));
                                  },
                                });
                              }}
                            >
                              {entities.map(ent => <option key={ent.id} value={ent.name}>{ent.name}</option>)}
                            </select>
                          </td>
                          <td>
                            <select
                              className="input"
                              aria-label={`Estado de ${linkInfo.concept}`}
                              style={{
                                padding: '0.25rem 0.5rem',
                                borderRadius: '9999px',
                                background: expense.estado === 'P' ? 'var(--badge-p-bg)' : expense.estado === 'X' ? 'var(--badge-x-bg)' : 'var(--badge-none-bg)',
                                color: expense.estado === 'P' ? 'var(--success)' : expense.estado === 'X' ? 'var(--danger)' : 'var(--text-muted)',
                                fontWeight: 600,
                                border: '1px solid transparent',
                                cursor: 'pointer'
                              }}
                              value={expense.estado}
                              onChange={(e) => {
                                const newValue = e.target.value;
                                const oldValue = expense.estado;
                                const getEstadoLabel = (est) => est === 'P' ? 'Pagado' : est === 'X' ? 'Pendiente' : 'No aplica';
                                setConfirmState({
                                  isOpen: true,
                                  title: 'Confirmar cambio de estado',
                                  message: `¿Estás seguro de cambiar el estado de "${linkInfo.concept}" de "${getEstadoLabel(oldValue)}" a "${getEstadoLabel(newValue)}"?`,
                                  onConfirm: async () => {
                                    const res = await updateExpense(expense.id, { estado: newValue });
                                    if (res?.savedLocally) toast.info('Estado actualizado en el dispositivo');
                                    else if (!res?.error) toast.success('Estado actualizado');
                                    else toast.error('Error al cambiar estado: ' + (res.error?.message || 'Error en el servidor'));
                                  },
                                });
                              }}
                            >
                              <option value="P">Pagado</option>
                              <option value="X">Pendiente</option>
                              <option value="-">No aplica</option>
                            </select>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div style={{ display: 'flex', gap: '0.25rem', justifyContent: 'flex-end' }}>
                              <button type="button" className="btn" style={{ padding: '0.25rem', background: 'transparent' }} title="Editar en Ventana" aria-label="Editar gasto" onClick={() => openExpenseModal(expense)}>
                                <Edit2 size={16} color="var(--text-muted)" />
                              </button>
                              <button type="button" className="btn" style={{ padding: '0.25rem', background: 'transparent' }} title="Duplicar" aria-label="Duplicar gasto" onClick={() => handleDuplicate(expense)}>
                                <Copy size={16} color="var(--text-muted)" />
                              </button>
                              <button type="button" className="btn" style={{ padding: '0.25rem', background: 'transparent' }} title="Eliminar" aria-label="Eliminar gasto" onClick={() => handleDelete(expense.id)}>
                                <Trash2 size={16} color="var(--danger)" />
                              </button>
                            </div>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ExpenseFormModal
        isOpen={isExpenseModalOpen}
        onClose={() => {
          setIsExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        onSubmit={saveExpense}
        initialData={editingExpense}
        defaultFixed={true}
      />

      <Modal isOpen={isEntityModalOpen} onClose={() => setIsEntityModalOpen(false)} title="Gestionar Entidades">
        <div style={{ marginBottom: '1.5rem' }}>
          {entities.map(ent => (
            <div key={ent.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem', borderBottom: '1px solid var(--border)' }}>
              <span style={{ fontWeight: 600, color: ent.color }}>{ent.name}</span>
              <button type="button" className="btn btn-danger" style={{ padding: '0.25rem' }} aria-label={`Eliminar entidad ${ent.name}`} onClick={() => handleDeleteEntity(ent.id)}>
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>
        <form onSubmit={handleCreateEntity} style={{ display: 'flex', gap: '0.5rem' }}>
          <input type="text" className="input" aria-label="Nombre de la nueva entidad" placeholder="Nueva entidad..." value={newEntityName} onChange={e => setNewEntityName(e.target.value)} required />
          <button type="submit" className="btn btn-primary">Añadir</button>
        </form>
      </Modal>

      <Modal
        isOpen={confirmState.isOpen}
        onClose={() => !confirming && setConfirmState(prev => ({ ...prev, isOpen: false }))}
        title={confirmState.title || 'Confirmar Acción'}
      >
        <p style={{ marginBottom: '1.5rem', color: 'var(--text-main)' }}>{confirmState.message}</p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button
            className="btn btn-secondary"
            disabled={confirming}
            onClick={() => setConfirmState(prev => ({ ...prev, isOpen: false }))}
          >
            Cancelar
          </button>
          <button
            className="btn btn-primary"
            disabled={confirming}
            onClick={async () => {
              try {
                setConfirming(true);
                await confirmState.onConfirm();
              } finally {
                setConfirming(false);
                setConfirmState(prev => ({ ...prev, isOpen: false }));
              }
            }}
          >
            {confirming ? 'Procesando...' : 'Confirmar'}
          </button>
        </div>
      </Modal>
    </div>
  );
}
