import { LogoBars } from '@/brand'

/** Sign-in pages' background: soft dots and two slowly drifting copies of the logo's bars. */
export function AuthBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <div
        className="absolute inset-0 bg-[radial-gradient(#C9D0E6_1px,transparent_1.2px)] bg-size-[22px_22px]"
        style={{
          maskImage: 'radial-gradient(60% 55% at 50% 50%, transparent 35%, #000 90%)',
          WebkitMaskImage: 'radial-gradient(60% 55% at 50% 50%, transparent 35%, #000 90%)',
        }}
      />
      <LogoBars className="animate-drift absolute -bottom-[200px] -left-[200px] w-[520px] opacity-95 md:-bottom-[230px] md:-left-[170px] md:w-[760px]" />
      <LogoBars className="animate-drift-flip absolute -top-[200px] -right-[220px] w-[420px] rotate-180 opacity-[0.47] md:-top-[260px] md:-right-[210px] md:w-[640px]" />
    </div>
  )
}
