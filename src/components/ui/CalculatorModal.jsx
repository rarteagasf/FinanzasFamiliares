import { useState, useEffect, useCallback, useRef, useId } from 'react';
import { Calculator, Copy, CornerDownLeft, Download, X, Delete, Check } from 'lucide-react';
import { parseNum, normalizeDecimalInput, applyValueToInput, closeDialogWithFallback } from '../../utils';
import { useStore } from '../../store/useStore';

const formatDisplayNum = (num) => {
  if (num === null || num === undefined || isNaN(num)) return '0';
  const rounded = Math.round(num * 1e8) / 1e8;
  return rounded.toString().replace('.', ',');
};

const executeOp = (a, b, op) => {
  switch (op) {
    case '+': return Math.round((a + b) * 1e8) / 1e8;
    case '-': return Math.round((a - b) * 1e8) / 1e8;
    case '*': return Math.round((a * b) * 1e8) / 1e8;
    case '/': return b === 0 ? 0 : Math.round((a / b) * 1e8) / 1e8;
    default: return b;
  }
};

const getOpSymbol = (op) => {
  switch (op) {
    case '+': return '+';
    case '-': return '−';
    case '*': return '×';
    case '/': return '÷';
    default: return '';
  }
};

function CalculatorContent({ onClose, activeInputInfo, titleId }) {
  const getInitialDisplay = () => {
    if (activeInputInfo?.element && document.body.contains(activeInputInfo.element)) {
      const val = parseNum(normalizeDecimalInput(activeInputInfo.element.value));
      if (val !== 0) return formatDisplayNum(val);
    }
    return '0';
  };

  const initialVal = getInitialDisplay();
  const [display, setDisplay] = useState(initialVal);
  const [prevValue, setPrevValue] = useState(null);
  const [operation, setOperation] = useState(null);
  const [equation, setEquation] = useState('');
  const [waitingForOperand, setWaitingForOperand] = useState(initialVal !== '0');
  const [hasCalculated, setHasCalculated] = useState(false);
  const [copied, setCopied] = useState(false);
  const [statusNote, setStatusNote] = useState('');

  const handleClear = useCallback(() => {
    setDisplay('0');
    setPrevValue(null);
    setOperation(null);
    setEquation('');
    setWaitingForOperand(false);
    setHasCalculated(false);
    setStatusNote('');
  }, []);

  const handleDigit = useCallback((digit) => {
    if (waitingForOperand || hasCalculated) {
      setDisplay(digit);
      setWaitingForOperand(false);
      setHasCalculated(false);
    } else {
      setDisplay(prev => (prev === '0' ? digit : prev + digit));
    }
  }, [waitingForOperand, hasCalculated]);

  const handleDecimal = useCallback(() => {
    if (waitingForOperand || hasCalculated) {
      setDisplay('0,');
      setWaitingForOperand(false);
      setHasCalculated(false);
      return;
    }
    if (!display.includes(',')) {
      setDisplay(prev => prev + ',');
    }
  }, [display, waitingForOperand, hasCalculated]);

  const handleToggleSign = useCallback(() => {
    if (display === '0') return;
    if (display.startsWith('-')) {
      setDisplay(display.slice(1));
    } else {
      setDisplay('-' + display);
    }
  }, [display]);

  const handleBackspace = useCallback(() => {
    if (hasCalculated) {
      handleClear();
      return;
    }
    if (waitingForOperand) return;
    setDisplay(prev => {
      if (prev.length <= 1 || (prev.length === 2 && prev.startsWith('-'))) {
        return '0';
      }
      return prev.slice(0, -1);
    });
  }, [hasCalculated, waitingForOperand, handleClear]);

  const handleOperator = useCallback((nextOp) => {
    const currentNum = parseNum(normalizeDecimalInput(display));

    if (prevValue === null) {
      setPrevValue(currentNum);
      setEquation(`${formatDisplayNum(currentNum)} ${getOpSymbol(nextOp)}`);
    } else if (operation && !waitingForOperand) {
      const result = executeOp(prevValue, currentNum, operation);
      setPrevValue(result);
      setDisplay(formatDisplayNum(result));
      setEquation(`${formatDisplayNum(result)} ${getOpSymbol(nextOp)}`);
    } else {
      setEquation(`${formatDisplayNum(prevValue)} ${getOpSymbol(nextOp)}`);
    }

    setOperation(nextOp);
    setWaitingForOperand(true);
    setHasCalculated(false);
  }, [display, prevValue, operation, waitingForOperand]);

  const handlePercentage = useCallback(() => {
    const currentNum = parseNum(normalizeDecimalInput(display));
    let percentVal;
    if (prevValue !== null) {
      percentVal = (prevValue * currentNum) / 100;
    } else {
      percentVal = currentNum / 100;
    }
    setDisplay(formatDisplayNum(percentVal));
    setHasCalculated(false);
  }, [display, prevValue]);

  const handleEquals = useCallback(() => {
    if (prevValue === null || !operation) return;
    const currentNum = parseNum(normalizeDecimalInput(display));
    const result = executeOp(prevValue, currentNum, operation);

    setEquation(`${formatDisplayNum(prevValue)} ${getOpSymbol(operation)} ${formatDisplayNum(currentNum)} =`);
    setDisplay(formatDisplayNum(result));
    setPrevValue(null);
    setOperation(null);
    setWaitingForOperand(false);
    setHasCalculated(true);
  }, [prevValue, operation, display]);

  const handleApplyToActiveInput = useCallback(() => {
    if (!activeInputInfo?.element || !document.body.contains(activeInputInfo.element)) {
      setStatusNote('No hay un campo numérico enfocado');
      return;
    }
    const currentNum = parseNum(normalizeDecimalInput(display));
    const success = applyValueToInput(activeInputInfo.element, currentNum);
    if (success) {
      onClose();
    } else {
      setStatusNote('No se pudo insertar en el campo');
    }
  }, [activeInputInfo, display, onClose]);

  const handleLoadFromActiveInput = () => {
    if (!activeInputInfo?.element || !document.body.contains(activeInputInfo.element)) {
      setStatusNote('No se detecta ningún campo activo');
      return;
    }
    const val = parseNum(normalizeDecimalInput(activeInputInfo.element.value));
    setDisplay(formatDisplayNum(val));
    setPrevValue(null);
    setOperation(null);
    setEquation('');
    setWaitingForOperand(false);
    setHasCalculated(false);
    setStatusNote(`Valor cargado desde "${activeInputInfo.label}"`);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(display)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      })
      .catch(() => setStatusNote('Error al copiar al portapapeles'));
  };

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }

      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        handleDigit(e.key);
      } else if (e.key === '.' || e.key === ',') {
        e.preventDefault();
        handleDecimal();
      } else if (e.key === '+' || e.key === '-') {
        e.preventDefault();
        handleOperator(e.key);
      } else if (e.key === '*') {
        e.preventDefault();
        handleOperator('*');
      } else if (e.key === '/') {
        e.preventDefault();
        handleOperator('/');
      } else if (e.key === '%') {
        e.preventDefault();
        handlePercentage();
      } else if (e.key === 'Enter' || e.key === '=') {
        e.preventDefault();
        if (e.key === 'Enter' && hasCalculated && activeInputInfo?.element) {
          handleApplyToActiveInput();
        } else {
          handleEquals();
        }
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key.toLowerCase() === 'c') {
        e.preventDefault();
        handleClear();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleDigit, handleDecimal, handleOperator, handlePercentage, handleEquals, handleBackspace, handleClear, handleApplyToActiveInput, hasCalculated, activeInputInfo]);

  const isInputAvailable = activeInputInfo?.element && document.body.contains(activeInputInfo.element);

  return (
    <div
      className="modal-content calculator-modal-content"
      style={{
        padding: '1.25rem',
      }}
      onClick={e => e.stopPropagation()}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
        <h1 id={titleId} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600, color: 'var(--text-main)', fontSize: '1.1rem', margin: 0 }}>
          <Calculator size={20} color="var(--primary)" aria-hidden="true" />
          <span>Calculadora</span>
        </h1>
        <button
          type="button"
          className="modal-close"
          onClick={onClose}
          aria-label="Cerrar calculadora"
        >
          <X size={20} aria-hidden="true" />
        </button>
      </div>

      <div style={{
        background: 'var(--bg-main)',
        border: '1px solid var(--border)',
        borderRadius: '8px',
        padding: '0.5rem 0.75rem',
        marginBottom: '0.75rem',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '0.5rem',
        fontSize: '0.8rem'
      }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ color: 'var(--text-muted)', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Campo detectado
          </div>
          <div style={{
            color: isInputAvailable ? 'var(--text-main)' : 'var(--text-muted)',
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
          }}>
            {isInputAvailable ? activeInputInfo.label : 'Ninguno (selecciona un campo)'}
          </div>
        </div>
        {isInputAvailable && (
          <div style={{ display: 'flex', gap: '0.25rem' }}>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              onClick={handleLoadFromActiveInput}
              title="Cargar valor del campo a la calculadora"
            >
              <Download size={13} aria-hidden="true" />
              <span>Cargar</span>
            </button>
            <button
              type="button"
              className="btn btn-primary"
              style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.25rem' }}
              onClick={handleApplyToActiveInput}
              title="Insertar resultado en el campo"
            >
              <CornerDownLeft size={13} aria-hidden="true" />
              <span>Insertar</span>
            </button>
          </div>
        )}
      </div>

      {statusNote && (
        <div role="status" style={{ fontSize: '0.75rem', color: 'var(--primary-text)', marginBottom: '0.5rem', textAlign: 'center', fontWeight: 500 }}>
          {statusNote}
        </div>
      )}

      <div style={{
        background: 'var(--bg-main)',
        border: '1px solid var(--border)',
        borderRadius: '12px',
        padding: '0.75rem 1rem',
        marginBottom: '1rem',
        textAlign: 'right',
        boxShadow: 'inset 0 2px 4px rgba(0, 0, 0, 0.1)'
      }}>
        <div style={{
          minHeight: '1.25rem',
          fontSize: '0.85rem',
          color: 'var(--text-muted)',
          fontFamily: 'monospace',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap'
        }}>
          {equation || '\u00A0'}
        </div>
        <div style={{
          fontSize: display.length > 10 ? '1.5rem' : '2rem',
          fontWeight: 700,
          color: 'var(--text-main)',
          fontFamily: 'monospace',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
          lineHeight: 1.2
        }}>
          {display}
        </div>
      </div>

      <div style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 1fr)',
        gap: '0.5rem',
        marginBottom: '0.75rem'
      }}>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 700, color: 'var(--danger)', fontSize: '0.95rem' }} onClick={handleClear} aria-label="Borrar todo">
          AC
        </button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center' }} onClick={handleBackspace} title="Borrar último dígito" aria-label="Borrar último dígito">
          <Delete size={18} aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 600, fontSize: '1rem' }} onClick={handlePercentage} aria-label="Porcentaje">
          %
        </button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 600, fontSize: '1.25rem', background: 'var(--border)' }} onClick={() => handleOperator('/')} aria-label="Dividir">
          ÷
        </button>

        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('7')}>7</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('8')}>8</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('9')}>9</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 600, fontSize: '1.1rem', background: 'var(--border)' }} onClick={() => handleOperator('*')} aria-label="Multiplicar">×</button>

        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('4')}>4</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('5')}>5</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('6')}>6</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 600, fontSize: '1.25rem', background: 'var(--border)' }} onClick={() => handleOperator('-')} aria-label="Restar">−</button>

        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('1')}>1</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('2')}>2</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('3')}>3</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontWeight: 600, fontSize: '1.25rem', background: 'var(--border)' }} onClick={() => handleOperator('+')} aria-label="Sumar">+</button>

        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '0.95rem' }} onClick={handleToggleSign} aria-label="Cambiar signo">±</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem' }} onClick={() => handleDigit('0')}>0</button>
        <button type="button" className="btn btn-secondary" style={{ height: '44px', justifyContent: 'center', fontSize: '1.1rem', fontWeight: 700 }} onClick={handleDecimal} aria-label="Coma decimal">,</button>
        <button type="button" className="btn btn-primary" style={{ height: '44px', justifyContent: 'center', fontWeight: 700, fontSize: '1.25rem' }} onClick={handleEquals} aria-label="Calcular resultado">=</button>
      </div>

      <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border)' }}>
        <button
          type="button"
          className="btn btn-secondary"
          style={{ flex: 1, justifyContent: 'center', fontSize: '0.85rem' }}
          onClick={handleCopy}
          title="Copiar resultado al portapapeles"
        >
          {copied ? <Check size={15} color="var(--success)" aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          <span>{copied ? 'Copiado' : 'Copiar'}</span>
        </button>
        {isInputAvailable && (
          <button
            type="button"
            className="btn btn-primary"
            style={{ flex: 2, justifyContent: 'center', fontSize: '0.85rem' }}
            onClick={handleApplyToActiveInput}
          >
            <CornerDownLeft size={15} aria-hidden="true" />
            <span>Insertar en campo</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default function CalculatorModal({ isOpen, onClose, activeInputInfo: propActiveInputInfo }) {
  const storeActiveInputInfo = useStore(state => state.activeInputInfo);
  const activeInputInfo = propActiveInputInfo || storeActiveInputInfo;
  const dialogRef = useRef(null);
  const pressedOutsideRef = useRef(false);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen) {
      dialog.removeAttribute('data-closing');
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      closeDialogWithFallback(dialog);
    }
  }, [isOpen]);

  const isOutside = (e, dialog) => {
    const rect = dialog.getBoundingClientRect();
    return (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    );
  };

  const handleDialogCancel = (e) => {
    if (!dialogRef.current) return;
    e.preventDefault();
    closeDialogWithFallback(dialogRef.current);
  };

  const handleDialogClose = () => {
    if (dialogRef.current) {
      dialogRef.current.returnValue = '';
      dialogRef.current.removeAttribute('data-closing');
    }
    if (isOpen) {
      onClose?.();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog calculator-dialog"
      closedby="any"
      aria-labelledby={titleId}
      onCancel={handleDialogCancel}
      onClose={handleDialogClose}
      onPointerDown={(e) => {
        if (!dialogRef.current || 'closedBy' in HTMLDialogElement.prototype) return;
        pressedOutsideRef.current = isOutside(e, dialogRef.current);
      }}
      onPointerUp={(e) => {
        if (!dialogRef.current || 'closedBy' in HTMLDialogElement.prototype) return;
        if (pressedOutsideRef.current && isOutside(e, dialogRef.current)) {
          closeDialogWithFallback(dialogRef.current);
        }
        pressedOutsideRef.current = false;
      }}
    >
      {isOpen && (
        <CalculatorContent
          onClose={() => closeDialogWithFallback(dialogRef.current)}
          activeInputInfo={activeInputInfo}
          titleId={titleId}
        />
      )}
    </dialog>
  );
}
