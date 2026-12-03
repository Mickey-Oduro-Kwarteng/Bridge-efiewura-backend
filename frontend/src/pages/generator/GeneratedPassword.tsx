/** The password, big, with digits and symbols coloured so it's easy to read out. */
export function GeneratedPassword({ value }: { value: string }) {
  return (
    <p
      aria-live="polite"
      aria-label={`Generated password: ${value}`}
      className="max-w-[880px] font-mono text-2xl leading-[1.35] font-semibold tracking-[1.5px] break-all md:text-[34px]"
    >
      {[...value].map((ch, i) =>
        /[0-9]/.test(ch) ? (
          <span key={i} className="text-brand-bright">
            {ch}
          </span>
        ) : /[^A-Za-z]/.test(ch) ? (
          <span key={i} className="text-[#D6337E]">
            {ch}
          </span>
        ) : (
          ch
        ),
      )}
    </p>
  )
}
