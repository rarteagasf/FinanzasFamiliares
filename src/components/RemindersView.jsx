import { useState, useMemo } from 'react';
import { useStore } from '../store/useStore';
import { useShallow } from 'zustand/react/shallow';
import { Plus, Trash2, Pencil, Calendar, CheckSquare, Square, AlertCircle, Clock, CheckCircle, Receipt } from 'lucide-react';
import { toast } from 'sonner';
import Modal from './ui/Modal';
import ExpenseFormModal from './ui/ExpenseFormModal';
import { parseReminderForExpense, formatCurrency, getLinkInfo } from '../utils';

export default function RemindersView() {
  const {
    reminders,
    addReminder,
    updateReminder,
    deleteReminder,
    addExpense,
    entities,
    loans,
    cards,
  } = useStore(
    useShallow(state => ({
      reminders: state.reminders,
      addReminder: state.addReminder,
      updateReminder: state.updateReminder,
      deleteReminder: state.deleteReminder,
      addExpense: state.addExpense,
      entities: state.entities,
      loans: state.loans,
      cards: state.cards,
    }))
  );

  const [texto, setTexto] = useState('');
  const [fechaLimite, setFechaLimite] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [editingReminder, setEditingReminder] = useState(null);
  const [editSubmitting, setEditSubmitting] = useState(false);

  const [transferReminder, setTransferReminder] = useState(null);
  const [transferInitialData, setTransferInitialData] = useState(null);
  const [isTransferExpenseModalOpen, setIsTransferExpenseModalOpen] = useState(false);
  const [completionPrompt, setCompletionPrompt] = useState({
    isOpen: false,
    reminder: null,
    expenseConcept: '',
    expenseAmount: 0
  });

  const [confirmState, setConfirmState] = useState({ isOpen: false, title: '', message: '', onConfirm: async () => {} });
  const [confirming, setConfirming] = useState(false);

  const [filter, setFilter] = useState('pending');

  const todayStr = new Date().toISOString().split('T')[0];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!texto.trim()) return;

    setSubmitting(true);
    const res = await addReminder({
      texto: texto.trim(),
      fecha_limite: fechaLimite ? fechaLimite : null,
      completado: false
    });
    setSubmitting(false);

    if (res?.savedLocally) {
      toast.info('Recordatorio guardado en el dispositivo');
      setTexto('');
      setFechaLimite('');
    } else if (!res?.error) {
      toast.success('Recordatorio añadido');
      setTexto('');
      setFechaLimite('');
    } else {
      toast.error('Error al añadir: ' + res.error.message);
    }
  };

  const handleEditClick = (reminder) => {
    setEditingReminder({
      id: reminder.id,
      texto: reminder.texto,
      fecha_limite: reminder.fecha_limite || ''
    });
  };

  const handleUpdateSubmit = async (e) => {
    e.preventDefault();
    if (!editingReminder || !editingReminder.texto.trim()) return;

    setEditSubmitting(true);
    const res = await updateReminder(editingReminder.id, {
      texto: editingReminder.texto.trim(),
      fecha_limite: editingReminder.fecha_limite ? editingReminder.fecha_limite : null
    });
    setEditSubmitting(false);

    if (res?.savedLocally) {
      toast.info('Recordatorio actualizado en el dispositivo');
      setEditingReminder(null);
    } else if (!res?.error) {
      toast.success('Recordatorio actualizado');
      setEditingReminder(null);
    } else {
      toast.error('Error al actualizar: ' + res.error.message);
    }
  };

  const handleToggleComplete = async (reminder) => {
    const nextStatus = !reminder.completado;
    const res = await updateReminder(reminder.id, { completado: nextStatus });
    if (!res?.error) {
      if (nextStatus) {
        toast.success('¡Recordatorio completado!');
      }
    } else {
      toast.error('Error al actualizar: ' + res.error.message);
    }
  };

  const handleDelete = (id) => {
    const reminder = reminders.find(r => r.id === id);
    setConfirmState({
      isOpen: true,
      title: 'Confirmar eliminación',
      message: `¿Estás seguro de eliminar el recordatorio "${reminder?.texto || ''}"?`,
      onConfirm: async () => {
        const res = await deleteReminder(id);
        if (res?.savedLocally) {
          toast.info('Recordatorio eliminado localmente');
        } else if (!res?.error) {
          toast.success('Recordatorio eliminado');
        } else {
          toast.error('Error al eliminar: ' + res.error.message);
        }
      }
    });
  };

  const { pendingCount, completedCount } = useMemo(() => {
    let pending = 0;
    let completed = 0;
    for (const r of reminders) {
      if (r.completado) completed++;
      else pending++;
    }
    return { pendingCount: pending, completedCount: completed };
  }, [reminders]);

  const parsedMap = useMemo(() => {
    const map = new Map();
    for (const r of reminders) {
      map.set(r.id, parseReminderForExpense(r, entities, loans, cards));
    }
    return map;
  }, [reminders, entities, loans, cards]);

  const filteredReminders = useMemo(() => {
    return reminders.filter(r => {
      if (filter === 'pending') return !r.completado;
      if (filter === 'completed') return r.completado;
      return true;
    });
  }, [reminders, filter]);

  const handleStartTransfer = (reminder) => {
    const parsed = parsedMap.get(reminder.id) || parseReminderForExpense(reminder, entities, loans, cards);
    setTransferReminder(reminder);
    setTransferInitialData(parsed);
    setIsTransferExpenseModalOpen(true);
  };

  const handleSaveTransferredExpense = async (expenseData) => {
    const res = await addExpense(expenseData);
    setIsTransferExpenseModalOpen(false);

    if (res?.savedLocally) {
      toast.info('Gasto registrado en el dispositivo');
    } else if (!res?.error) {
      toast.success('Gasto registrado correctamente');
    } else {
      toast.error('Error al registrar el gasto: ' + (res.error?.message || 'Error en el servidor'));
      return;
    }

    if (transferReminder) {
      setCompletionPrompt({
        isOpen: true,
        reminder: transferReminder,
        expenseConcept: getLinkInfo(expenseData.concepto).concept,
        expenseAmount: expenseData.importe
      });
    }
  };

  const handleConfirmCompleteReminder = async () => {
    if (completionPrompt.reminder) {
      const res = await updateReminder(completionPrompt.reminder.id, { completado: true });
      if (!res?.error) {
        toast.success('Recordatorio marcado como completado');
      } else {
        toast.error('Error al actualizar recordatorio: ' + res.error.message);
      }
    }
    setCompletionPrompt({ isOpen: false, reminder: null, expenseConcept: '', expenseAmount: 0 });
    setTransferReminder(null);
  };

  const getDueDateStatus = (reminder) => {
    if (reminder.completado || !reminder.fecha_limite) return 'none';
    if (reminder.fecha_limite < todayStr) return 'overdue';
    if (reminder.fecha_limite === todayStr) return 'today';
    return 'future';
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  };

  return (
    <div className="reminders-view" style={{ animation: 'slideUp 0.4s cubic-bezier(0.16, 1, 0.3, 1)' }}>
      <div className="grid-2">
        <div className="card">
          <h2 className="card-title">
            <CheckCircle size={20} color="var(--primary)" />
            <span>Nuevo Recordatorio</span>
          </h2>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-group">
              <label htmlFor="rem-texto">¿Qué quieres recordar?</label>
              <textarea
                id="rem-texto"
                className="input"
                style={{ width: '100%', minHeight: '80px', resize: 'vertical', padding: '0.75rem' }}
                placeholder="Ej. Hacer transferencia a Ricardo por el alquiler..."
                value={texto}
                onChange={e => setTexto(e.target.value)}
                required
                disabled={submitting}
              />
            </div>

            <div className="form-group">
              <label htmlFor="rem-fecha">Fecha límite (Opcional)</label>
              <input
                id="rem-fecha"
                type="date"
                className="input"
                value={fechaLimite}
                onChange={e => setFechaLimite(e.target.value)}
                disabled={submitting}
                style={{ width: '100%' }}
              />
            </div>

            <button type="submit" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center', marginTop: '0.5rem' }} disabled={submitting}>
              <Plus size={18} />
              <span>{submitting ? 'Añadiendo...' : 'Añadir Recordatorio'}</span>
            </button>
          </form>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', minHeight: '400px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 className="card-title" style={{ margin: 0 }}>Mis Recordatorios</h2>
            <div className="nav-tabs" style={{ padding: '0.25rem', borderRadius: '8px' }}>
              <button
                type="button"
                className={filter === 'pending' ? 'active' : ''}
                onClick={() => setFilter('pending')}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                Pendientes ({pendingCount})
              </button>
              <button
                type="button"
                className={filter === 'completed' ? 'active' : ''}
                onClick={() => setFilter('completed')}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                Completados ({completedCount})
              </button>
              <button
                type="button"
                className={filter === 'all' ? 'active' : ''}
                onClick={() => setFilter('all')}
                style={{ padding: '0.35rem 0.75rem', fontSize: '0.8rem' }}
              >
                Todos
              </button>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', maxHeight: '450px', paddingRight: '0.25rem' }}>
            {filteredReminders.length === 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', flex: 1, color: 'var(--text-muted)', textAlign: 'center', padding: '2rem' }}>
                <CheckSquare size={36} style={{ strokeWidth: 1.5, marginBottom: '0.75rem', opacity: 0.5 }} />
                <p style={{ fontSize: '0.9rem' }}>No hay recordatorios en esta lista.</p>
              </div>
            ) : (
              filteredReminders.map(reminder => {
                const status = getDueDateStatus(reminder);
                const isOverdue = status === 'overdue';
                const isDueToday = status === 'today';
                const parsedForExpense = parsedMap.get(reminder.id);
                const canTransfer = Boolean(parsedForExpense?.isFeasible);

                let borderStyle = '1px solid var(--border)';
                let backgroundStyle = 'var(--bg-main)';
                let dateBadgeBg = 'var(--bg-card)';
                let dateBadgeColor = 'var(--text-muted)';
                let dateIcon = <Calendar size={13} />;

                if (isOverdue) {
                  borderStyle = '1px solid rgba(239, 68, 68, 0.3)';
                  backgroundStyle = 'rgba(239, 68, 68, 0.03)';
                  dateBadgeBg = 'rgba(239, 68, 68, 0.1)';
                  dateBadgeColor = 'var(--danger)';
                  dateIcon = <AlertCircle size={13} />;
                } else if (isDueToday) {
                  borderStyle = '1px solid rgba(245, 158, 11, 0.3)';
                  backgroundStyle = 'rgba(245, 158, 11, 0.03)';
                  dateBadgeBg = 'rgba(245, 158, 11, 0.1)';
                  dateBadgeColor = 'var(--warning)';
                  dateIcon = <Clock size={13} />;
                } else if (reminder.completado) {
                  backgroundStyle = 'rgba(16, 185, 129, 0.01)';
                }

                return (
                  <div
                    key={reminder.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.85rem 1rem',
                      borderRadius: '10px',
                      background: backgroundStyle,
                      border: borderStyle,
                      transition: 'all 0.2s ease',
                      boxShadow: 'var(--shadow-sm)'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleComplete(reminder)}
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: reminder.completado ? 'var(--success)' : 'var(--text-muted)',
                        cursor: 'pointer',
                        padding: '0.2rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                      title={reminder.completado ? 'Marcar como pendiente' : 'Marcar como completado'}
                      aria-label={reminder.completado ? 'Marcar como pendiente' : 'Marcar como completado'}
                    >
                      {reminder.completado ? (
                        <CheckSquare size={20} style={{ fill: 'rgba(16, 185, 129, 0.1)' }} />
                      ) : (
                        <Square size={20} />
                      )}
                    </button>

                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
                      <span style={{
                        fontSize: '0.925rem',
                        color: reminder.completado ? 'var(--text-muted)' : 'var(--text-main)',
                        textDecoration: reminder.completado ? 'line-through' : 'none',
                        wordBreak: 'break-word',
                        fontWeight: reminder.completado ? 'normal' : '500',
                        lineHeight: 1.3
                      }}>
                        {reminder.texto}
                      </span>

                      {reminder.fecha_limite && (
                        <div style={{ display: 'flex', alignItems: 'center' }}>
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.25rem',
                            padding: '0.15rem 0.45rem',
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            fontWeight: '600',
                            backgroundColor: dateBadgeBg,
                            color: dateBadgeColor,
                          }}>
                            {dateIcon}
                            <span>
                              {isOverdue ? 'Vencido: ' : isDueToday ? 'Vence hoy: ' : 'Vence: '}
                              {formatDate(reminder.fecha_limite)}
                            </span>
                          </span>
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                      {canTransfer && (
                        <button
                          type="button"
                          className="btn"
                          onClick={() => handleStartTransfer(reminder)}
                          style={{
                            padding: '0.35rem 0.55rem',
                            background: 'rgba(79, 99, 103, 0.12)',
                            border: '1px solid rgba(79, 99, 103, 0.25)',
                            color: 'var(--primary-text)',
                            borderRadius: '6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.35rem',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                          }}
                          title="Trasladar este recordatorio a un gasto"
                        >
                          <Receipt size={14} />
                          <span className="hide-mobile">Pasar a Gasto</span>
                        </button>
                      )}

                      <button
                        type="button"
                        className="btn"
                        onClick={() => handleEditClick(reminder)}
                        style={{
                          padding: '0.35rem',
                          background: 'transparent',
                          color: 'var(--text-muted)',
                          borderRadius: '6px',
                        }}
                        title="Editar recordatorio"
                        aria-label="Editar recordatorio"
                      >
                        <Pencil size={16} />
                      </button>

                      <button
                        type="button"
                        className="btn"
                        onClick={() => handleDelete(reminder.id)}
                        style={{
                          padding: '0.35rem',
                          background: 'transparent',
                          color: 'var(--text-muted)',
                          borderRadius: '6px',
                        }}
                        title="Eliminar recordatorio"
                        aria-label="Eliminar recordatorio"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      <Modal
        isOpen={Boolean(editingReminder)}
        onClose={() => setEditingReminder(null)}
        title="Editar Recordatorio"
      >
        {editingReminder && (
          <form onSubmit={handleUpdateSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div className="form-group">
              <label htmlFor="edit-rem-texto">¿Qué quieres recordar?</label>
              <textarea
                id="edit-rem-texto"
                className="input"
                style={{ width: '100%', minHeight: '80px', resize: 'vertical', padding: '0.75rem' }}
                value={editingReminder.texto}
                onChange={e => setEditingReminder({ ...editingReminder, texto: e.target.value })}
                required
                disabled={editSubmitting}
              />
            </div>

            <div className="form-group">
              <label htmlFor="edit-rem-fecha">Fecha límite (Opcional)</label>
              <input
                id="edit-rem-fecha"
                type="date"
                className="input"
                value={editingReminder.fecha_limite}
                onChange={e => setEditingReminder({ ...editingReminder, fecha_limite: e.target.value })}
                disabled={editSubmitting}
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setEditingReminder(null)}
                disabled={editSubmitting}
              >
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={editSubmitting}>
                {editSubmitting ? 'Guardando...' : 'Guardar Cambios'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        isOpen={confirmState.isOpen}
        onClose={() => !confirming && setConfirmState(prev => ({ ...prev, isOpen: false }))}
        title={confirmState.title || 'Confirmar Acción'}
      >
        <p style={{ marginBottom: '1.5rem', color: 'var(--text-main)' }}>{confirmState.message}</p>
        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
          <button className="btn btn-secondary" disabled={confirming} onClick={() => setConfirmState(prev => ({ ...prev, isOpen: false }))}>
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

      <ExpenseFormModal
        isOpen={isTransferExpenseModalOpen}
        onClose={() => setIsTransferExpenseModalOpen(false)}
        onSubmit={handleSaveTransferredExpense}
        initialData={transferInitialData}
        title="Trasladar Recordatorio a Gasto"
        submitLabel="Registrar Gasto"
        defaultFixed={false}
      />

      <Modal
        isOpen={completionPrompt.isOpen}
        onClose={() => setCompletionPrompt({ isOpen: false, reminder: null, expenseConcept: '', expenseAmount: 0 })}
        title="¿Marcar recordatorio como completado?"
      >
        <div>
          <p style={{ marginBottom: '1rem', color: 'var(--text-main)', fontSize: '0.925rem', lineHeight: 1.5 }}>
            El gasto se ha registrado correctamente en tu lista de gastos:
          </p>
          <div style={{
            background: 'var(--bg-main)',
            border: '1px solid var(--border)',
            borderRadius: '8px',
            padding: '0.75rem 1rem',
            marginBottom: '1.25rem',
            fontSize: '0.875rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
              <span style={{ color: 'var(--text-muted)' }}>Concepto:</span>
              <strong style={{ color: 'var(--text-main)' }}>{completionPrompt.expenseConcept}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Importe:</span>
              <strong style={{ color: 'var(--danger)' }}>{formatCurrency(completionPrompt.expenseAmount)}</strong>
            </div>
          </div>
          <p style={{ marginBottom: '1.25rem', color: 'var(--text-main)', fontSize: '0.9rem' }}>
            ¿Deseas marcar como <strong>completado</strong> el recordatorio <em>&quot;{completionPrompt.reminder?.texto}&quot;</em>?
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setCompletionPrompt({ isOpen: false, reminder: null, expenseConcept: '', expenseAmount: 0 })}
            >
              Mantener pendiente
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleConfirmCompleteReminder}
            >
              Sí, marcar completado
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
