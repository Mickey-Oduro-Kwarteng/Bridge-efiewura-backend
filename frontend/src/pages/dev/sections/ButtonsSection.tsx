import { useState } from 'react'
import { ArrowRight, Copy, Eye, Fingerprint, Pencil, Plus, Trash2 } from 'lucide-react'
import { Button, IconButton } from '@/ui'
import { Row, Section } from '../Section'

export function ButtonsSection() {
  const [loading, setLoading] = useState(false)
  const load = () => {
    setLoading(true)
    setTimeout(() => setLoading(false), 1500)
  }
  return (
    <Section
      title="Buttons"
      note="Primary, secondary, ghost, danger and link; three sizes; a loading state."
    >
      <Row>
        <Button>
          <Plus /> Add password
        </Button>
        <Button variant="secondary">
          <Pencil /> Edit
        </Button>
        <Button variant="ghost">Cancel</Button>
        <Button variant="danger">
          <Trash2 /> Move to trash
        </Button>
        <Button variant="link">Can't sign in?</Button>
      </Row>
      <Row>
        <Button size="sm">Small</Button>
        <Button>Medium</Button>
        <Button size="lg">
          Continue <ArrowRight />
        </Button>
        <Button size="lg" loading={loading} onClick={load}>
          {!loading && <Fingerprint />}
          {loading ? 'Checking…' : 'Use Face ID (press me)'}
        </Button>
        <Button disabled>Disabled</Button>
      </Row>
      <Row>
        <IconButton label="Show password">
          <Eye />
        </IconButton>
        <IconButton label="Copy password">
          <Copy />
        </IconButton>
        <div className="rounded-control bg-brand flex gap-1 p-1.5">
          <IconButton tone="onBlue" label="Copy (on blue)">
            <Copy />
          </IconButton>
          <Button variant="onBlue" size="sm">
            On blue
          </Button>
        </div>
      </Row>
    </Section>
  )
}
