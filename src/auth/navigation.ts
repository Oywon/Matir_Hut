import type { UserRole } from '../api/types'
import { demoMarketUrl } from '../demo/districts'

export interface NavItem {
  to: string
  labelKey: string
  roles?: UserRole[]
}

export const PUBLIC_NAV_ITEMS: NavItem[] = [
  { to: '/', labelKey: 'nav.home' },
  { to: demoMarketUrl(), labelKey: 'nav.market' },
  { to: '/public', labelKey: 'nav.publicSummary' },
  { to: '/docs', labelKey: 'nav.docs' },
]

export const ROLE_NAV_ITEMS: Record<UserRole, NavItem[]> = {
  farmer: [
    { to: '/farmer/price', labelKey: 'nav.farmerPrice', roles: ['farmer'] },
    { to: '/farmer/sale', labelKey: 'nav.farmerSale', roles: ['farmer'] },
    { to: '/farmer/bulk', labelKey: 'nav.farmerBulk', roles: ['farmer'] },
    { to: '/farmer/lots', labelKey: 'nav.farmerLots', roles: ['farmer'] },
    { to: '/public', labelKey: 'nav.publicSummary' },
    { to: '/docs', labelKey: 'nav.docs' },
  ],
  buyer: [
    { to: '/buyer/pending', labelKey: 'nav.buyerPending', roles: ['buyer'] },
    { to: '/buyer/lots', labelKey: 'nav.buyerLots', roles: ['buyer'] },
    { to: '/buyer/appeals', labelKey: 'nav.buyerAppeals', roles: ['buyer'] },
    { to: '/public', labelKey: 'nav.publicSummary' },
    { to: '/docs', labelKey: 'nav.docs' },
  ],
  moderator: [
    { to: '/moderator', labelKey: 'nav.moderatorPortal', roles: ['moderator', 'admin'] },
    { to: '/public', labelKey: 'nav.publicSummary' },
    { to: '/docs', labelKey: 'nav.docs' },
  ],
  authority: [
    { to: '/authority', labelKey: 'nav.authorityPortal', roles: ['authority', 'admin'] },
    { to: '/public', labelKey: 'nav.publicSummary' },
    { to: '/docs', labelKey: 'nav.docs' },
  ],
  admin: [
    { to: '/admin', labelKey: 'nav.adminPortal', roles: ['admin'] },
    { to: '/moderator', labelKey: 'nav.moderatorPortal', roles: ['moderator', 'admin'] },
    { to: '/authority', labelKey: 'nav.authorityPortal', roles: ['authority', 'admin'] },
    { to: '/public', labelKey: 'nav.publicSummary' },
    { to: '/docs', labelKey: 'nav.docs' },
  ],
}

export const ROLE_HOME_ROUTES: Record<UserRole, string> = {
  farmer: '/farmer/price',
  buyer: '/buyer/pending',
  moderator: '/moderator',
  authority: '/authority',
  admin: '/admin',
}

export function isKnownRole(role: string | undefined): role is UserRole {
  return (
    role === 'farmer' ||
    role === 'buyer' ||
    role === 'moderator' ||
    role === 'authority' ||
    role === 'admin'
  )
}

export function getHomeRouteForRole(role: string | undefined): string {
  return isKnownRole(role) ? ROLE_HOME_ROUTES[role] : '/public'
}

export function getNavItemsForRole(role: string | undefined): NavItem[] {
  const items = isKnownRole(role) ? ROLE_NAV_ITEMS[role] : PUBLIC_NAV_ITEMS
  return [...items, { to: '/demo', labelKey: 'nav.demo' }]
}
