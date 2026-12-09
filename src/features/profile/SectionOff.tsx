import { EyeOff } from 'lucide-react'
import { Button, Empty } from '../../components/ui'
import type { Go } from '../../lib/hooks'
import { useProfile } from '../../lib/profile'
import { platform } from '../../platform'
import { OPTIONAL_SECTIONS, sectionPatch, type SectionRoute } from './sections'

/**
 * Shown instead of a section that's turned off (e.g. opened from an old link or a
 * notification): says so, and turns it back on in one tap.
 */
export function SectionOff({ route, go }: { route: SectionRoute; go: Go }) {
  const [, setP] = useProfile()
  const s = OPTIONAL_SECTIONS.find((x) => x.route === route)
  const title = s?.title ?? 'This section'
  return (
    <Empty icon={<EyeOff size={36} />} title={`${title} is turned off`}>
      <p>You can turn it back on any time. Nothing in it was deleted.</p>
      <div className="mt-4 flex justify-center gap-2">
        {s && (
          <Button
            variant="primary"
            size="sm"
            onClick={() => {
              platform.haptic('success')
              void setP(sectionPatch(s.route, true))
            }}
          >
            Turn on {title}
          </Button>
        )}
        <Button size="sm" onClick={() => go('settings', { focus: 'profile' })}>
          Settings
        </Button>
      </div>
    </Empty>
  )
}
