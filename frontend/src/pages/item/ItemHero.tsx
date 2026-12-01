/** The soft header band: logo, name, website, and the two things people do most. */
import { ArrowUpRight, Copy } from 'lucide-react'
import { LogoBars, SiteLogo } from '@/brand'
import type { VaultItemData } from '@/crypto/vault-item'
import { copyToClipboard } from '@/features/clipboard/copy'
import { displayUrl, safeHref } from '@/lib/url'
import { Button, buttonClass } from '@/ui'

export function ItemHero({ data }: { data: VaultItemData }) {
  const href = safeHref(data.url)
  return (
    <section className="border-line relative flex flex-wrap items-center gap-4 overflow-hidden border-b bg-[linear-gradient(180deg,#FFFFFF_0%,#F3F5FF_100%)] px-5 pt-2.5 pb-5 md:mx-6 md:mt-1 md:flex-nowrap md:gap-[22px] md:rounded-[22px] md:border md:border-[#E6E9F4] md:bg-[linear-gradient(120deg,#EEF1FF_0%,#F7F8FF_45%,#FFFFFF_100%)] md:px-7 md:py-[26px]">
      <LogoBars className="pointer-events-none absolute -top-[150px] -right-[70px] hidden w-[380px] opacity-6 md:block" />
      <SiteLogo
        url={data.url}
        title={data.site}
        size="xl"
        className="size-[60px]! rounded-[18px]! text-2xl! shadow-[0_14px_28px_-14px_rgba(2,8,135,0.45),inset_0_0_0_1px_#E6E9F4] md:size-[76px]! md:rounded-[22px]! md:text-[30px]!"
      />
      <div className="relative min-w-0 flex-1">
        <h1 className="font-display truncate text-[26px] leading-[1.08] font-extrabold tracking-[-0.9px] md:text-[34px]">
          {data.site || 'Untitled'}
        </h1>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-muted hover:text-brand mt-[7px] inline-flex max-w-full items-center gap-1.5 text-sm"
          >
            <span className="truncate">{displayUrl(data.url)}</span>
            <ArrowUpRight aria-hidden="true" className="size-3.5 flex-none" />
          </a>
        ) : (
          <span className="text-muted mt-[7px] inline-block text-sm">No website saved</span>
        )}
      </div>
      <div className="relative flex w-full gap-2.5 md:ml-auto md:w-auto">
        {data.password && (
          <Button
            className="flex-1 md:flex-none"
            onClick={() => copyToClipboard(data.password, 'Password')}
          >
            <Copy />
            Copy password
          </Button>
        )}
        {href && (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClass({ variant: 'secondary' }, 'flex-1 md:flex-none')}
          >
            <ArrowUpRight />
            Open website
          </a>
        )}
      </div>
    </section>
  )
}
