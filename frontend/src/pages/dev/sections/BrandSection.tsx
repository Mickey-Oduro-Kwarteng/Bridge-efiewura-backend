import { Logo, LogoBars, SiteLogo } from '@/brand'
import { Row, Section } from '../Section'

const SAMPLES = [
  { title: 'GitHub', url: 'github.com' },
  { title: 'Figma', url: 'figma.com' },
  { title: 'Mailchimp', url: 'login.mailchimp.com' },
  { title: 'Payroll (Sage)', url: 'sage.com' },
  { title: 'Gmail', url: 'mail.google.com' },
  { title: 'BluePOS merchant admin', url: 'admin.bluepos.internal' },
  { title: 'Office Wi-Fi', url: '' },
  { title: 'AWS console', url: 'aws.amazon.com' },
  { title: 'Slack', url: 'slack.com' },
]

export function BrandSection() {
  return (
    <Section
      title="Brand"
      note="Logo, the logo-bar artwork, and site logos. Site logos are bundled and matched from the URL; nothing is fetched."
    >
      <Row>
        <Logo />
        <div className="rounded-control bg-brand px-4 py-3">
          <Logo tone="white" />
        </div>
      </Row>
      <div className="rounded-tile bg-field relative h-40 overflow-hidden">
        <LogoBars className="absolute -bottom-24 -left-10 w-80" />
        <LogoBars className="absolute -top-28 -right-16 w-72 rotate-180 opacity-50" />
      </div>
      <Row>
        {SAMPLES.map((s) => (
          <span
            key={s.title}
            className="text-muted grid w-20 justify-items-center gap-1.5 text-center text-[11.5px]"
          >
            <SiteLogo url={s.url} title={s.title} />
            {s.title}
          </span>
        ))}
      </Row>
      <Row>
        <SiteLogo url="github.com" title="GitHub" size="lg" />
        <SiteLogo url="" title="Office Wi-Fi" size="lg" />
        <SiteLogo url="github.com" title="GitHub" size="xl" />
      </Row>
    </Section>
  )
}
