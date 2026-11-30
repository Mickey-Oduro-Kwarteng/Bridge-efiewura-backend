/**
 * Labels in the sidebar fade out quickly when it collapses, and fade back in late (after the
 * width has mostly opened) when it expands. The sidebar <aside> is `group/side` with
 * data-collapsed="true|false".
 */
export const FADE =
  'transition-[opacity,translate] duration-[350ms,450ms] delay-300 ease-soft ' +
  'group-data-[collapsed=true]/side:pointer-events-none group-data-[collapsed=true]/side:-translate-x-1.5 ' +
  'group-data-[collapsed=true]/side:opacity-0 group-data-[collapsed=true]/side:delay-0 ' +
  'group-data-[collapsed=true]/side:duration-[200ms,300ms]'
