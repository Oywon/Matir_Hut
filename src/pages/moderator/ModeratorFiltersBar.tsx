import type { AlertLevel } from '../../components'
import { Button, Card, CardHeader, SelectField } from '../../components'
import { MODERATOR_REGIONS } from './mockModeratorData'
import { UPAZILA_LABELS_BN } from './moderatorApi'
import type { AppealFilter, QueueAgeBand, QueueFilters } from './types'

type ModeratorFiltersBarProps = {
  filters: QueueFilters
  onChange: (next: QueueFilters) => void
  onReset: () => void
}

export function ModeratorFiltersBar({
  filters,
  onChange,
  onReset,
}: ModeratorFiltersBarProps) {
  return (
    <Card>
      <CardHeader
        title="সতর্কতা ও মামলার ফিল্টার"
        subtitle="স্তর, সময়কাল, এলাকা ও আপিল অবস্থা অনুযায়ী বাছাই করুন"
      />
      <div className="sh-mod-filters">
        <SelectField
          label="সতর্কতার স্তর"
          value={filters.level}
          onChange={(e) =>
            onChange({ ...filters, level: e.target.value as AlertLevel | 'all' })
          }
        >
          <option value="all">সব স্তর</option>
          <option value="red">লাল (উর্ধ্বতন পর্যালোচনা)</option>
          <option value="orange">কমলা (অস্বাভাবিক ধারা)</option>
          <option value="yellow">হলুদ (নজরদারি)</option>
          <option value="green">সবুজ (স্বাভাবিক)</option>
        </SelectField>

        <SelectField
          label="বয়স / সময়কাল"
          value={filters.ageBand}
          onChange={(e) =>
            onChange({ ...filters, ageBand: e.target.value as QueueAgeBand })
          }
        >
          <option value="all">সব সময়</option>
          <option value="0-24h">০–২৪ ঘণ্টা</option>
          <option value="1-3d">১–৩ দিন</option>
          <option value="4-7d">৪–৭ দিন</option>
          <option value="7d+">৭+ দিন</option>
        </SelectField>

        <SelectField
          label="এলাকা (উপজেলা)"
          value={filters.region}
          onChange={(e) => onChange({ ...filters, region: e.target.value })}
        >
          <option value="all">সব এলাকা</option>
          {MODERATOR_REGIONS.map((region) => (
            <option key={region} value={region}>
              {UPAZILA_LABELS_BN[region] ?? region}
            </option>
          ))}
        </SelectField>

        <SelectField
          label="আপিল অবস্থা"
          value={filters.appealFilter}
          onChange={(e) =>
            onChange({ ...filters, appealFilter: e.target.value as AppealFilter })
          }
        >
          <option value="all">সব আইটেম</option>
          <option value="pending_appeal">অপেক্ষমাণ আপিল</option>
        </SelectField>

        <Button variant="outline" size="md" onClick={onReset}>
          রিসেট
        </Button>
      </div>
    </Card>
  )
}
