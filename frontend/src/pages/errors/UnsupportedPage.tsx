/**
 * The browser can't do passkeys (very old browsers, some in-app browsers like WhatsApp's or
 * Teams'). Nothing else works without Face ID, so say how to get to a browser that can.
 */
import { Link2, MonitorX } from 'lucide-react'
import { copyToClipboard } from '@/features/clipboard/copy'
import { AuthPanel } from '@/layouts'
import { BigIcon, Button } from '@/ui'

export default function UnsupportedPage() {
  return (
    <AuthPanel
      centered
      media={
        <BigIcon tone="bad">
          <MonitorX />
        </BigIcon>
      }
      title="This browser can't use Face ID"
      lead="Efiewura needs a browser that supports passkeys. Open this page in an up-to-date Chrome, Edge, Safari or Firefox."
      footer={<span>Opened from WhatsApp or Teams? Use “Open in browser”.</span>}
    >
      <Button
        size="lg"
        block
        onClick={() => copyToClipboard(window.location.href, 'Link', { secret: false })}
      >
        <Link2 />
        Copy this page's link
      </Button>
    </AuthPanel>
  )
}
