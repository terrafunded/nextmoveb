/**
 * An on/off switch built on a checkbox, so it submits with a form and works
 * without script. Pass `checked` and `onChange` to control it from a client component.
 */
export function Switch({
  name,
  labelledBy,
  defaultChecked,
  checked,
  onChange,
  disabled,
}: {
  name?: string;
  labelledBy: string;
  defaultChecked?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="relative inline-flex h-11 w-11 shrink-0 cursor-pointer items-center">
      <input
        type="checkbox"
        role="switch"
        name={name}
        aria-labelledby={labelledBy}
        className="peer sr-only"
        disabled={disabled}
        {...(checked === undefined
          ? { defaultChecked }
          : { checked, onChange: (event) => onChange?.(event.target.checked) })}
      />
      <span
        aria-hidden="true"
        className="h-[26px] w-11 rounded-full bg-line3 transition-colors peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand peer-disabled:opacity-50 after:absolute after:top-3 after:left-[3px] after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-transform after:content-[''] peer-checked:after:translate-x-[18px]"
      />
    </label>
  );
}
