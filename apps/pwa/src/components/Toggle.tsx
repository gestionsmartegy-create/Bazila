interface Props {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label: string;
}

/** Interrupteur 51×31 (design system), accessible. */
export function Toggle({ checked, onChange, disabled, label }: Props) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative h-[31px] w-[51px] shrink-0 rounded-pill transition-colors disabled:opacity-50 ${checked ? 'bg-primary' : 'bg-black/20'}`}
    >
      <span
        className={`absolute left-0 top-[2px] block h-[27px] w-[27px] rounded-pill bg-white shadow transition-transform ${checked ? 'translate-x-[22px]' : 'translate-x-[2px]'}`}
      />
    </button>
  );
}
