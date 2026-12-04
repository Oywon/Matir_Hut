import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { LotEvent } from '../../api/types'
import i18n from '../../i18n'
import { LotTimeline } from './LotTimeline'

describe('LotTimeline shared read-only component', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('bn')
  })

  it('sorts events chronologically using real timestamps and shows Bangla labels, actor roles, and status transitions', () => {
    const unorderedEvents: LotEvent[] = [
      {
        id: 'evt-late',
        actor_id: 'usr-mod-99',
        actor_role: 'moderator',
        event_type: 'case_opened',
        previous_status: 'disputed',
        new_status: 'disputed',
        occurred_at: '2026-12-02T14:00:00Z',
        previous_hash: 'h2',
        event_hash: 'h3',
      },
      {
        id: 'evt-first',
        actor_id: 'usr-farmer-01',
        event_type: 'submitted',
        payload_json: '{"status":"pending"}',
        occurred_at: '2026-12-01T08:00:00Z',
        previous_hash: '',
        event_hash: 'h1',
      },
      {
        id: 'evt-middle',
        actor_id: 'usr-buyer-01',
        event_type: 'buyer_confirmed',
        payload_json: '{"previous_status":"pending","status":"confirmed"}',
        occurred_at: '2026-12-01T11:30:00Z',
        previous_hash: 'h1',
        event_hash: 'h2',
      },
    ]

    render(
      <LotTimeline
        events={unorderedEvents}
        farmerId="usr-farmer-01"
        buyerId="usr-buyer-01"
      />,
    )

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)

    expect(items[0]).toHaveTextContent('বিক্রির তথ্য জমা দেওয়া হয়েছে')
    expect(items[0]).toHaveTextContent('submitted')
    expect(items[0]).toHaveTextContent('কৃষক')
    expect(items[0]).toHaveTextContent('অপেক্ষমাণ')

    expect(items[1]).toHaveTextContent('ক্রেতা বিক্রির তথ্য নিশ্চিত করেছেন')
    expect(items[1]).toHaveTextContent('buyer_confirmed')
    expect(items[1]).toHaveTextContent('ক্রেতা')
    expect(within(items[1]).getByText('অপেক্ষমাণ')).toBeInTheDocument()
    expect(within(items[1]).getByText('নিশ্চিত')).toBeInTheDocument()

    expect(items[2]).toHaveTextContent('মডারেশন পর্যালোচনা খোলা হয়েছে')
    expect(items[2]).toHaveTextContent('case_opened')
    expect(items[2]).toHaveTextContent('মডারেটর')

    // Read-only: no edit/delete/interactive action buttons inside timeline list
    expect(within(screen.getByRole('list')).queryAllByRole('button')).toHaveLength(0)
    // No raw actor IDs or hashes leaked
    expect(screen.queryByText(/usr-farmer-01|usr-buyer-01|usr-mod-99|event_hash/)).not.toBeInTheDocument()
  })

  it('renders events, actor roles, unknown fallbacks, and missing timestamps in English cleanly', async () => {
    await i18n.changeLanguage('en')

    const mixedEvents: LotEvent[] = [
      {
        id: 'evt-en-1',
        actor_id: 'usr-farmer-01',
        event_type: 'submitted',
        occurred_at: '2026-12-01T08:00:00Z',
        previous_hash: '',
        event_hash: 'he1',
      },
      {
        id: 'evt-en-2',
        actor_id: null,
        event_type: 'expired_unconfirmed',
        payload_json: '{"status":"unconfirmed"}',
        occurred_at: '2026-12-03T08:00:00Z',
        previous_hash: 'he1',
        event_hash: 'he2',
      },
      {
        id: 'evt-en-3',
        actor_id: 'usr-other',
        event_type: 'unmapped_future_event',
        previous_hash: 'he2',
        event_hash: 'he3',
      },
    ]

    render(
      <LotTimeline
        events={mixedEvents}
        farmerId="usr-farmer-01"
        buyerId="usr-buyer-01"
      />,
    )

    expect(screen.getByRole('heading', { name: 'Audit & event timeline' })).toBeInTheDocument()
    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(3)

    expect(items[0]).toHaveTextContent('Sale record submitted')
    expect(items[0]).toHaveTextContent('Farmer')

    expect(items[1]).toHaveTextContent('Marked unconfirmed after pending window')
    expect(items[1]).toHaveTextContent('Automated system')
    expect(items[1]).toHaveTextContent('Unconfirmed')

    expect(items[2]).toHaveTextContent('Unknown event')
    expect(items[2]).toHaveTextContent('unmapped_future_event')
    expect(items[2]).toHaveTextContent('Unknown role')
    expect(items[2]).toHaveTextContent('Timestamp unavailable')
  })

  it('handles empty event list without fabricating events', () => {
    render(<LotTimeline events={[]} />)

    expect(screen.getByText('এখনো কোনো টাইমলাইন ইভেন্ট নেই')).toBeInTheDocument()
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument()
  })

  it('handles minimal contract event with missing optional fields cleanly without inventing transitions', () => {
    const minimalEvent: LotEvent[] = [
      {
        id: 'evt-minimal',
        actor_id: null,
        event_type: 'submitted',
        previous_hash: '',
        event_hash: 'hm1',
      },
    ]

    render(<LotTimeline events={minimalEvent} />)

    const item = screen.getByRole('listitem')
    expect(item).toHaveTextContent('বিক্রির তথ্য জমা দেওয়া হয়েছে')
    expect(item).toHaveTextContent('submitted')
    expect(item).toHaveTextContent('অজানা ভূমিকা')
    expect(item).toHaveTextContent('সময় উল্লেখ নেই')
    expect(item).not.toHaveTextContent('অবস্থার পরিবর্তন')
  })

  it('handles unknown event types, missing/invalid timestamps, unknown actors, and suppresses private metadata', () => {
    const edgeEvents: LotEvent[] = [
      {
        id: 'evt-edge-1',
        actor_id: null,
        event_type: 'custom_external_audit_step',
        payload_json:
          '{"phone":"+8801700000099","address":"House 12","moderator_notes":"internal only"}',
        occurred_at: null,
        previous_hash: '',
        event_hash: 'hx',
      },
      {
        id: 'evt-edge-2',
        actor_id: 'usr-third-party',
        event_type: 'expired_unconfirmed',
        payload_json: '{bad-json',
        occurred_at: 'not-a-timestamp',
        previous_hash: 'hx',
        event_hash: 'hy',
      },
    ]

    render(<LotTimeline events={edgeEvents} farmerId="usr-farmer-01" buyerId="usr-buyer-01" />)

    const items = screen.getAllByRole('listitem')
    expect(items).toHaveLength(2)

    expect(items[0]).toHaveTextContent('অজানা ইভেন্ট')
    expect(items[0]).toHaveTextContent('custom_external_audit_step')
    expect(items[0]).toHaveTextContent('অজানা ভূমিকা')
    expect(items[0]).toHaveTextContent('সময় উল্লেখ নেই')

    expect(items[1]).toHaveTextContent('সময়সীমা শেষে অনিশ্চিত হিসেবে চিহ্নিত')
    expect(items[1]).toHaveTextContent('অজানা ভূমিকা')
    expect(items[1]).toHaveTextContent('সময় উল্লেখ নেই')

    expect(screen.queryByText(/\+8801700000099|House 12|internal only|usr-third-party/)).not.toBeInTheDocument()
  })

  it('renders loading skeleton and error retry action safely', async () => {
    const user = userEvent.setup()
    const onRetry = vi.fn()

    const { rerender } = render(<LotTimeline events={[]} isLoading />)
    expect(screen.getByText('টাইমলাইন লোড হচ্ছে…').closest('[aria-busy="true"]')).toBeInTheDocument()

    rerender(<LotTimeline events={[]} isError onRetry={onRetry} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('টাইমলাইন লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।')

    await user.click(screen.getByRole('button', { name: /আবার চেষ্টা করুন/ }))
    expect(onRetry).toHaveBeenCalledTimes(1)
  })
})
