/** The Bridge mark: four rising bars (currentColor) and three silver dots. */
export function Mark({ className = 'size-[34px]' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" aria-hidden="true" className={className}>
      <g strokeLinecap="round" strokeWidth={6.5} fill="none" stroke="currentColor">
        <line x1="6" y1="21" x2="17" y2="10" />
        <line x1="8" y1="31" x2="26" y2="13" />
        <line x1="13" y1="37" x2="33" y2="17" />
        <line x1="22" y1="39" x2="38" y2="23" />
      </g>
      <g strokeLinecap="round" strokeWidth={6.5} className="stroke-silver">
        <line x1="21" y1="6" x2="22" y2="5" />
        <line x1="6" y1="40" x2="7" y2="39" />
        <line x1="37" y1="31" x2="38" y2="30" />
      </g>
    </svg>
  )
}
