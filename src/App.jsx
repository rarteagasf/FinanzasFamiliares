import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import Dashboard from './components/Dashboard';
import {
  Wallet,
  PieChart,
  CalendarDays,
  CalendarPlus,
  History,
  Download,
  Upload,
  RotateCcw,
  MessageSquare,
  Bell,
  Calculator,
  PlusCircle,
  WifiOff,
  RefreshCw,
} from 'lucide-react';
import { getInputInfo, getLocalIsoDate, getScrollBehavior } from './utils';
import { useStore } from './store/useStore';
import { useShallow } from 'zustand/react/shallow';
import { Toaster, toast } from 'sonner';
import Modal from './components/ui/Modal';
import ExpenseFormModal from './components/ui/ExpenseFormModal';

const ExpensesList = lazy(() => import('./components/ExpensesList'));
const PlanningView = lazy(() => import('./components/PlanningView'));
const AIChat = lazy(() => import('./components/AIChat'));
const RemindersView = lazy(() => import('./components/RemindersView'));
const CalculatorModal = lazy(() => import('./components/ui/CalculatorModal'));

const getNextMonthName = (currentName) => {
  if (!currentName) return '';
  const monthNames = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const parts = currentName.trim().split(/\s+/);
  if (parts.length < 2) return currentName + ' - Siguiente';

  const currentMonthWord = parts[0];
  const currentYearWord = parts[1];

  const capitalizedWord = currentMonthWord.charAt(0).toUpperCase() + currentMonthWord.slice(1).toLowerCase();
  const idx = monthNames.indexOf(capitalizedWord);
  if (idx === -1) return currentName + ' - Siguiente';

  const nextIdx = (idx + 1) % 12;
  const yearNum = parseInt(currentYearWord, 10);
  const nextYear = nextIdx === 0 ? yearNum + 1 : yearNum;

  return `${monthNames[nextIdx]} ${nextYear}`;
};

function ViewFallback() {
  return (
    <div className="card" style={{ textAlign: 'center', padding: '2.5rem', color: 'var(--text-muted)' }}>
      Cargando vista...
    </div>
  );
}

function App() {
  const {
    activeTab,
    setActiveTab,
    months,
    selectedMonthId,
    fetchInitialData,
    fetchMonthData,
    loading,
    isOffline,
    pendingSyncCount,
    isSyncing,
    flushSyncQueue,
    exportAllData,
    importAllData,
    closeAndCreateMonth,
    revertMonthClose,
    reminders,
    addExpense,
    isCalculatorOpen,
    openCalculator,
    closeCalculator,
    setActiveInputInfo,
  } = useStore(
    useShallow(state => ({
      activeTab: state.activeTab,
      setActiveTab: state.setActiveTab,
      months: state.months,
      selectedMonthId: state.selectedMonthId,
      fetchInitialData: state.fetchInitialData,
      fetchMonthData: state.fetchMonthData,
      loading: state.loading,
      isOffline: state.isOffline,
      pendingSyncCount: state.pendingSyncCount,
      isSyncing: state.isSyncing,
      flushSyncQueue: state.flushSyncQueue,
      exportAllData: state.exportAllData,
      importAllData: state.importAllData,
      closeAndCreateMonth: state.closeAndCreateMonth,
      revertMonthClose: state.revertMonthClose,
      reminders: state.reminders,
      addExpense: state.addExpense,
      isCalculatorOpen: state.isCalculatorOpen,
      openCalculator: state.openCalculator,
      closeCalculator: state.closeCalculator,
      setActiveInputInfo: state.setActiveInputInfo,
    }))
  );

  const fileInputRef = useRef(null);
  const navRef = useRef(null);
  const hasNotifiedOverdueRef = useRef(false);

  const [isCloseMonthModalOpen, setIsCloseMonthModalOpen] = useState(false);
  const [newMonthName, setNewMonthName] = useState('');
  const [closing, setClosing] = useState(false);

  const [isRevertModalOpen, setIsRevertModalOpen] = useState(false);
  const [reverting, setReverting] = useState(false);

  const [isQuickExpenseOpen, setIsQuickExpenseOpen] = useState(false);

  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      if (e.key === 'F2' || (e.altKey && (e.key === 'c' || e.key === 'C'))) {
        e.preventDefault();
        if (isCalculatorOpen) {
          closeCalculator();
        } else {
          openCalculator();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, [isCalculatorOpen, openCalculator, closeCalculator]);

  useEffect(() => {
    const tabTitles = {
      dashboard: 'Resumen',
      expenses: 'Gastos',
      planning: 'Planificación',
      aichat: 'Chat IA',
      reminders: 'Recordatorios',
    };
    document.title = `${tabTitles[activeTab] || 'Resumen'} | Finanzas Familiares`;

    const activeBtn = navRef.current?.querySelector('[aria-current="page"]');
    activeBtn?.scrollIntoView?.({
      block: 'nearest',
      inline: 'nearest',
      behavior: getScrollBehavior(),
    });
  }, [activeTab]);

  useEffect(() => {
    fetchInitialData();
    try {
      if (window.screen?.orientation?.unlock) {
        window.screen.orientation.unlock();
      }
    } catch (err) {
      console.warn('Orientation unlock not supported:', err);
    }

    const handleOnline = async () => {
      const result = await flushSyncQueue();
      if (result?.synced > 0) {
        toast.success(`${result.synced} cambio(s) sincronizado(s) con el servidor`);
      }
    };

    const handleOffline = () => {
      useStore.setState({ isOffline: true });
    };

    const handleWheel = (e) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'number') {
        e.target.blur();
      } else if (document.activeElement && document.activeElement.type === 'number') {
        document.activeElement.blur();
      }
    };

    let focusedElement = null;

    const handleFocusIn = (e) => {
      const el = e.target;

      if (
        el instanceof HTMLInputElement &&
        !el.closest('.calculator-modal-content') &&
        (el.type === 'number' || el.inputMode === 'decimal' || el.inputMode === 'numeric')
      ) {
        const info = getInputInfo(el);
        if (info) {
          setActiveInputInfo(info);
        }

        if (!el.readOnly && !el.disabled) {
          focusedElement = el;
          requestAnimationFrame(() => {
            if (document.activeElement === el) {
              try {
                el.select();
              } catch {
                // Ignore unsupported input types
              }
            }
          });
        }
      }
    };

    const handleMouseUp = (e) => {
      if (focusedElement && e.target === focusedElement) {
        try {
          focusedElement.select();
        } catch {
          // Ignore unsupported input types
        }
        focusedElement = null;
      }
    };

    const handleMouseDown = () => {
      focusedElement = null;
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('wheel', handleWheel, { passive: true });
    window.addEventListener('focusin', handleFocusIn);
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('mousedown', handleMouseDown);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('wheel', handleWheel);
      window.removeEventListener('focusin', handleFocusIn);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('mousedown', handleMouseDown);
    };
  }, [fetchInitialData, flushSyncQueue, setActiveInputInfo]);

  useEffect(() => {
    if (!loading && !hasNotifiedOverdueRef.current) {
      const todayStr = getLocalIsoDate();
      const overdueCount = reminders.filter(r => !r.completado && r.fecha_limite && r.fecha_limite < todayStr).length;
      if (overdueCount > 0) {
        toast.warning(`Tienes ${overdueCount} recordatorio(s) pendiente(s) y vencido(s).`, {
          duration: 6000,
          action: {
            label: 'Ver',
            onClick: () => setActiveTab('reminders')
          }
        });
      }
      hasNotifiedOverdueRef.current = true;
    }
  }, [loading, reminders, setActiveTab]);

  const pendingRemindersCount = reminders ? reminders.filter(r => !r.completado).length : 0;

  const handleSaveQuickExpense = async (preparedData) => {
    const res = await addExpense(preparedData);

    if (res?.savedLocally) {
      toast.info('Gasto guardado localmente (se sincronizará al recuperar red)');
    } else if (!res?.error) {
      toast.success('Gasto registrado correctamente');
    } else {
      toast.error('Error al registrar gasto: ' + (res.error?.message || 'Error en el servidor'));
    }
    setIsQuickExpenseOpen(false);
  };

  const handleManualSync = async () => {
    if (isSyncing) return;
    const result = await flushSyncQueue();
    if (result?.remaining === 0 && result?.synced > 0) {
      toast.success(`${result.synced} cambio(s) sincronizado(s)`);
    } else if (result?.remaining > 0) {
      toast.warning(`Quedan ${result.remaining} cambio(s) pendientes de conexión`);
    }
  };

  const handleMonthChange = (e) => {
    fetchMonthData(e.target.value);
  };

  const handleExport = async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'finanzas-personales.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      await importAllData(data);
      toast.success('Datos importados correctamente');
    } catch (err) {
      toast.error('Error al importar: ' + err.message);
    }
    e.target.value = '';
  };

  const selectedMonth = months.find(m => m.id === selectedMonthId);
  const sortedMonthsDesc = [...months].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const closedMonthToReopen = selectedMonth && selectedMonth.status === 'open'
    ? sortedMonthsDesc.find(m => m.id !== selectedMonth.id && m.status === 'closed')
    : null;

  const openCloseMonthModal = () => {
    if (selectedMonth) {
      setNewMonthName(getNextMonthName(selectedMonth.name));
      setIsCloseMonthModalOpen(true);
    }
  };

  const handleCloseMonth = async (e) => {
    e.preventDefault();
    if (!newMonthName.trim() || !selectedMonthId) return;
    setClosing(true);
    const result = await closeAndCreateMonth(selectedMonthId, newMonthName.trim());
    setClosing(false);
    if (result.success) {
      toast.success(`Cierre de mes procesado. Nuevo mes: ${newMonthName}`);
      setIsCloseMonthModalOpen(false);
    } else {
      toast.error(`Error al cerrar el mes: ${result.error}`);
    }
  };

  const handleRevertClose = async () => {
    if (!selectedMonthId || !closedMonthToReopen) return;
    setReverting(true);
    const result = await revertMonthClose(selectedMonthId, closedMonthToReopen.id);
    setReverting(false);
    if (result.success) {
      toast.success(`Cierre revertido. Se ha reabierto ${closedMonthToReopen.name}`);
      setIsRevertModalOpen(false);
    } else {
      toast.error(`Error al revertir: ${result.error}`);
    }
  };

  if (loading && months.length === 0) {
    return (
      <div className="app-container">
        <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100dvh', color: 'var(--text-main)' }}>
          Cargando datos...
        </div>
      </div>
    );
  }

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link visually-hidden">
        Saltar al contenido principal
      </a>
      <Toaster position="top-right" richColors />
      <header className="app-header">
        <div className="header-top">
          <div className="header-title-wrap">
            <h1 className="app-title">Finanzas Familiares</h1>
            {isOffline && (
              <span className="sync-status-pill offline" title="Trabajando con la caché local del dispositivo">
                <WifiOff size={13} aria-hidden="true" />
                <span>Sin conexión</span>
              </span>
            )}
            {pendingSyncCount > 0 && (
              <button
                type="button"
                className="sync-status-pill pending"
                onClick={handleManualSync}
                disabled={isSyncing}
                title="Pulsar para reintentar sincronización con Supabase"
              >
                <RefreshCw size={13} className={isSyncing ? 'spinner' : ''} aria-hidden="true" />
                <span>
                  {isSyncing ? 'Sincronizando...' : `${pendingSyncCount} pendiente(s)`}
                </span>
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={handleExport} title="Exportar copia JSON" aria-label="Exportar copia JSON">
              <Download size={16} aria-hidden="true" />
            </button>
            <button type="button" className="btn btn-secondary" onClick={() => fileInputRef.current?.click()} title="Importar copia JSON" aria-label="Importar copia JSON">
              <Upload size={16} aria-hidden="true" />
            </button>
            <input ref={fileInputRef} type="file" accept=".json" style={{ display: 'none' }} onChange={handleImport} />
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => openCalculator()}
              title="Calculadora (F2)"
              aria-label="Abrir calculadora"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
            >
              <Calculator size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className="header-bottom">
          <div className="month-selector">
            <History size={16} aria-hidden="true" />
            <select
              className="input"
              aria-label="Seleccionar mes"
              value={selectedMonthId || ''}
              onChange={handleMonthChange}
            >
              {months.map(m => (
                <option key={m.id} value={m.id}>
                  {m.name} {m.status === 'open' ? '(Actual)' : '(Histórico)'}
                </option>
              ))}
            </select>
            {selectedMonth && selectedMonth.status === 'open' && (
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={openCloseMonthModal}
                  style={{ height: '38px', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                >
                  <CalendarPlus size={16} aria-hidden="true" />
                  <span>Cerrar Mes</span>
                </button>
                {closedMonthToReopen && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => setIsRevertModalOpen(true)}
                    style={{ height: '38px', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
                  >
                    <RotateCcw size={16} aria-hidden="true" />
                    <span>Revertir Cierre</span>
                  </button>
                )}
              </div>
            )}
          </div>
          <nav ref={navRef} className="nav-tabs" aria-label="Secciones principales">
            <button
              type="button"
              className={activeTab === 'dashboard' ? 'active' : ''}
              aria-current={activeTab === 'dashboard' ? 'page' : undefined}
              onClick={() => setActiveTab('dashboard')}
            >
              <PieChart size={18} aria-hidden="true" />
              <span>Resumen</span>
            </button>
            <button
              type="button"
              className={activeTab === 'expenses' ? 'active' : ''}
              aria-current={activeTab === 'expenses' ? 'page' : undefined}
              onClick={() => setActiveTab('expenses')}
            >
              <Wallet size={18} aria-hidden="true" />
              <span>Gastos</span>
            </button>
            <button
              type="button"
              className={activeTab === 'planning' ? 'active' : ''}
              aria-current={activeTab === 'planning' ? 'page' : undefined}
              onClick={() => setActiveTab('planning')}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span>Planificación</span>
            </button>
            <button
              type="button"
              className={activeTab === 'aichat' ? 'active' : ''}
              aria-current={activeTab === 'aichat' ? 'page' : undefined}
              onClick={() => setActiveTab('aichat')}
            >
              <MessageSquare size={18} aria-hidden="true" />
              <span>Chat IA</span>
            </button>
            <button
              type="button"
              className={activeTab === 'reminders' ? 'active' : ''}
              aria-current={activeTab === 'reminders' ? 'page' : undefined}
              onClick={() => setActiveTab('reminders')}
              style={
                pendingRemindersCount > 0 && activeTab !== 'reminders'
                  ? { color: 'var(--danger)' }
                  : undefined
              }
            >
              {pendingRemindersCount > 0 ? (
                <span
                  style={{
                    background: activeTab === 'reminders' ? 'white' : 'var(--danger)',
                    color: activeTab === 'reminders' ? 'var(--primary)' : 'white',
                    borderRadius: '9999px',
                    minWidth: '20px',
                    height: '20px',
                    padding: '0 5px',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    lineHeight: 1,
                    flexShrink: 0,
                  }}
                >
                  {pendingRemindersCount}
                </span>
              ) : (
                <Bell size={18} aria-hidden="true" />
              )}
              <span>{pendingRemindersCount === 1 ? 'Recordatorio' : 'Recordatorios'}</span>
            </button>
          </nav>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} style={{ opacity: loading ? 0.5 : 1, transition: 'opacity 0.2s' }}>
        {activeTab === 'dashboard' && <Dashboard />}
        {activeTab !== 'dashboard' && (
          <Suspense fallback={<ViewFallback />}>
            {activeTab === 'expenses' && <ExpensesList />}
            {activeTab === 'planning' && <PlanningView />}
            {activeTab === 'aichat' && <AIChat />}
            {activeTab === 'reminders' && <RemindersView />}
          </Suspense>
        )}
      </main>

      <Modal isOpen={isCloseMonthModalOpen} onClose={() => setIsCloseMonthModalOpen(false)} title={`Cerrar ${selectedMonth?.name}`}>
        <form onSubmit={handleCloseMonth}>
          <p style={{ marginBottom: '1.25rem', color: 'var(--text-main)', fontSize: '0.9rem' }}>
            ¿Estás seguro de que deseas cerrar el mes de <strong>{selectedMonth?.name}</strong> y crear el nuevo mes de facturación?
          </p>

          <div style={{
            background: 'var(--bg-main)',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            marginBottom: '1.25rem',
            fontSize: '0.85rem',
            color: 'var(--text-muted)',
            border: '1px solid var(--border)'
          }}>
            <ul style={{ paddingLeft: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
              <li>Los saldos actuales se traspasarán como saldos iniciales del nuevo mes.</li>
              <li>Se duplicarán únicamente los gastos marcados como <strong>Fijos</strong> (excluyendo puntuales, compras con tarjeta y préstamos liquidados).</li>
              <li>Los estados de pago se resetearán a <strong>Pendiente</strong> (salvo los gastos &quot;No aplica&quot;).</li>
            </ul>
          </div>

          <div className="form-group">
            <label htmlFor="new-month-name">Nombre del Nuevo Mes</label>
            <input
              id="new-month-name"
              type="text"
              className="input"
              value={newMonthName}
              onChange={e => setNewMonthName(e.target.value)}
              required
              disabled={closing}
            />
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', marginTop: '1.5rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsCloseMonthModalOpen(false)} disabled={closing}>
              Cancelar
            </button>
            <button type="submit" className="btn btn-primary" disabled={closing}>
              {closing ? 'Procesando...' : 'Cerrar y Crear Mes'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal isOpen={isRevertModalOpen} onClose={() => setIsRevertModalOpen(false)} title="Revertir Cierre de Mes">
        <div>
          <p style={{ marginBottom: '1.25rem', color: 'var(--text-main)', fontSize: '0.9rem' }}>
            ¿Estás seguro de que deseas eliminar el mes de <strong>{selectedMonth?.name}</strong> y volver a abrir <strong>{closedMonthToReopen?.name}</strong>?
          </p>

          <div style={{
            background: 'var(--btn-danger-bg)',
            color: 'var(--danger)',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            marginBottom: '1.25rem',
            fontSize: '0.85rem',
            border: '1px solid var(--btn-danger-border)',
            fontWeight: 500
          }}>
            Esta acción eliminará todos los gastos y saldos de {selectedMonth?.name} y reabrirá el mes de {closedMonthToReopen?.name}.
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setIsRevertModalOpen(false)} disabled={reverting}>
              Cancelar
            </button>
            <button type="button" className="btn btn-danger" onClick={handleRevertClose} disabled={reverting}>
              {reverting ? 'Revirtiendo...' : 'Sí, revertir y eliminar'}
            </button>
          </div>
        </div>
      </Modal>

      <Suspense fallback={null}>
        {isCalculatorOpen && (
          <CalculatorModal
            isOpen={isCalculatorOpen}
            onClose={closeCalculator}
          />
        )}
      </Suspense>

      <button
        type="button"
        className="fab-quick-expense"
        onClick={() => setIsQuickExpenseOpen(true)}
        title="Registrar nuevo gasto"
        aria-label="Registrar nuevo gasto"
      >
        <PlusCircle size={20} aria-hidden="true" />
        <span>Registrar Gasto</span>
      </button>

      <ExpenseFormModal
        isOpen={isQuickExpenseOpen}
        onClose={() => setIsQuickExpenseOpen(false)}
        onSubmit={handleSaveQuickExpense}
        title="Registrar Nuevo Gasto"
        submitLabel="Guardar Gasto"
        defaultFixed={false}
        closedMonthWarning={
          selectedMonth?.status === 'closed'
            ? `Estás viendo el mes histórico "${selectedMonth.name}". El gasto se registrará dentro de ese mes.`
            : null
        }
      />
    </div>
  );
}

export default App;
