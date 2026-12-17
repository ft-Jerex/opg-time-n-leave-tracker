import React, { Children, isValidElement, useState } from "react";
import { Check } from "lucide-react";
import { cn } from "../../lib/utils";

export function Step({ children }) {
  return <div className="w-full">{children}</div>;
}

function StepIndicator({ step, currentStep, title, onClickStep, disableStepIndicators }) {
  const status = currentStep === step ? "active" : currentStep > step ? "complete" : "inactive";
  const clickable = !disableStepIndicators && step < currentStep;

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => clickable && onClickStep(step)}
      aria-current={status === "active" ? "step" : undefined}
      className={cn(
        "group flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-full",
        clickable ? "cursor-pointer" : "cursor-default",
      )}
    >
      <span
        className={cn(
          "grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold transition-all duration-300",
          status === "complete" && "bg-accent text-accent-foreground shadow-sm",
          status === "active" &&
            "bg-accent text-accent-foreground ring-4 ring-accent/25 shadow-sm",
          status === "inactive" &&
            "border border-white/20 bg-white/10 text-neutral-300",
        )}
      >
        {status === "complete" ? <Check className="h-4 w-4 stroke-[2.5]" aria-hidden="true" /> : step}
      </span>
      {title ? (
        <span
          className={cn(
            "hidden text-xs font-semibold tracking-wide transition-colors sm:inline",
            status === "inactive" ? "text-neutral-400" : "text-white",
          )}
        >
          {title}
        </span>
      ) : null}
    </button>
  );
}

function StepConnector({ isComplete }) {
  return (
    <div className="relative mx-2 h-0.5 flex-1 overflow-hidden rounded-full bg-white/15 sm:mx-4" aria-hidden="true">
      <div
        className={cn(
          "h-full rounded-full bg-accent transition-all duration-500 ease-out",
          isComplete ? "w-full" : "w-0",
        )}
      />
    </div>
  );
}

export function Stepper({
  children,
  initialStep = 1,
  step: controlledStep,
  onStepChange = () => {},
  onNextStep,
  onFinalStepCompleted = () => {},
  backButtonText = "Back",
  nextButtonText = "Continue",
  completeButtonText = "Complete",
  disableStepIndicators = false,
  busy = false,
  className,
  contentClassName,
  footerClassName,
}) {
  const [uncontrolledStep, setUncontrolledStep] = useState(initialStep);
  const [direction, setDirection] = useState(1);
  const currentStep = controlledStep ?? uncontrolledStep;

  const stepsArray = Children.toArray(children).filter(isValidElement);
  const totalSteps = stepsArray.length;
  const isLastStep = currentStep === totalSteps;
  const activeElement = stepsArray[currentStep - 1] || null;

  const goToStep = (nextStep) => {
    setDirection(nextStep >= currentStep ? 1 : -1);
    if (controlledStep === undefined) setUncontrolledStep(nextStep);
    onStepChange(nextStep);
  };

  const handleBack = () => {
    if (currentStep > 1 && !busy) goToStep(currentStep - 1);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!isLastStep) {
      if (onNextStep && onNextStep(currentStep) === false) return;
      goToStep(currentStep + 1);
      return;
    }
    await onFinalStepCompleted();
  };

  return (
    <div className={cn("w-full", className)}>
      <div className="flex items-center justify-between" role="navigation" aria-label="Registration steps">
        {stepsArray.map((child, index) => {
          const stepNumber = index + 1;
          const isNotLast = index < totalSteps - 1;
          return (
            <React.Fragment key={stepNumber}>
              <StepIndicator
                step={stepNumber}
                currentStep={currentStep}
                title={child.props?.title}
                disableStepIndicators={disableStepIndicators}
                onClickStep={(target) => goToStep(target)}
              />
              {isNotLast ? <StepConnector isComplete={currentStep > stepNumber} /> : null}
            </React.Fragment>
          );
        })}
      </div>

      <form onSubmit={handleSubmit} noValidate>
        <div
          key={currentStep}
          className={cn(
            "mt-6",
            direction >= 0 ? "stepper-slide-forward" : "stepper-slide-backward",
            contentClassName,
          )}
        >
          {activeElement}
        </div>

        <div
          className={cn(
            "mt-7 flex items-center gap-3",
            currentStep > 1 ? "justify-between" : "justify-end",
            footerClassName,
          )}
        >
          {currentStep > 1 ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleBack}
              className="inline-flex h-11 items-center justify-center rounded-full border border-white/20 bg-white/10 px-6 text-sm font-semibold text-white transition hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
            >
              {backButtonText}
            </button>
          ) : null}

          <button
            type="submit"
            disabled={busy}
            className={cn(
              "inline-flex h-11 items-center justify-center gap-2 rounded-full bg-accent px-7 text-sm font-bold text-accent-foreground shadow-lg shadow-black/25 transition hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-50",
              currentStep === 1 && "w-full sm:w-auto",
            )}
          >
            {isLastStep ? completeButtonText : nextButtonText}
          </button>
        </div>
      </form>
    </div>
  );
}
