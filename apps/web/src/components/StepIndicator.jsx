export default function StepIndicator({ steps = [], currentStep = 0, onStepSelect }) {
  return (
    <nav className="stepper" aria-label="Form steps">
      {steps.map((label, idx) => {
        const state = idx === currentStep ? 'active' : idx < currentStep ? 'done' : '';
        return (
          <button
            key={label}
            type="button"
            className={`step-pill ${state}`}
            aria-current={idx === currentStep ? 'step' : undefined}
            onClick={() => onStepSelect?.(idx)}
          >
            <span className="step-num">{idx < currentStep ? '✓' : idx + 1}</span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
