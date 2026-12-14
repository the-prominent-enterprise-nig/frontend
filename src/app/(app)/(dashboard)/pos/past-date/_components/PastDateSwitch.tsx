'use client'

/** The ON/OFF switch of a permission setting, with its label pill. */
export function PastDateSwitch({
  on,
  disabled,
  onToggle,
}: {
  on: boolean
  disabled?: boolean
  onToggle: () => void
}): React.JSX.Element {
  return (
    <div className="flex items-center gap-3">
      <span
        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
          on ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-600'
        }`}
      >
        {on ? 'ON' : 'OFF'}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Past date"
        disabled={disabled}
        onClick={onToggle}
        className={`relative h-7 w-12 rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
          on ? 'bg-purple-700' : 'bg-gray-300'
        }`}
      >
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
            on ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  )
}
