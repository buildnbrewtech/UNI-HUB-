export default function StepIndicator({ steps, currentStep, onStepSelect }) {
  return (
    <nav className="dot-stepper" aria-label="Form progress">
      {steps.map((label, idx) => {
        const isDone = idx < currentStep;
        const isActive = idx === currentStep;
        return (
          <div
            key={label}
            className={`dot-step-item ${isActive ? 'active' : ''} ${isDone ? 'done' : ''}`}
          >
            <button
              type="button"
              className="dot-step-btn"
              aria-current={isActive ? 'step' : undefined}
              onClick={() => onStepSelect?.(idx)}
            >
              <span className="dot-step-node" aria-hidden="true">
                {isDone ? '✓' : idx + 1}
              </span>
              <span className="dot-step-label">{label}</span>
            </button>
            {idx < steps.length - 1 && (
              <span
                className={`dot-step-line ${isDone ? 'done' : ''}`}
                aria-hidden="true"
              />
            )}
          </div>
        );
      })}
    </nav>
  );
}
