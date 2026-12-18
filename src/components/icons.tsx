import type { SVGProps } from 'react'

const base = {
  width: 16,
  height: 16,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
} as const

type Props = SVGProps<SVGSVGElement>

export function IconSearch(props: Props) {
  return (
    <svg {...base} {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-3.2-3.2" />
    </svg>
  )
}

export function IconPlus(props: Props) {
  return (
    <svg {...base} {...props}>
      <path d="M12 5v14M5 12h14" />
    </svg>
  )
}

export function IconSun(props: Props) {
  return (
    <svg {...base} {...props}>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
    </svg>
  )
}

export function IconMoon(props: Props) {
  return (
    <svg {...base} {...props}>
      <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.5 6.5 0 0 0 9.8 9.8Z" />
    </svg>
  )
}

export function IconPencil(props: Props) {
  return (
    <svg {...base} {...props}>
      <path d="M4 20h4L20 8a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m14.5 5.5 4 4" />
    </svg>
  )
}

export function IconTrash(props: Props) {
  return (
    <svg {...base} {...props}>
      <path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13" />
    </svg>
  )
}

export function IconCalendar(props: Props) {
  return (
    <svg {...base} {...props}>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M8 3.5V6M16 3.5V6M3.5 10h17" />
    </svg>
  )
}

export function IconClose(props: Props) {
  return (
    <svg {...base} {...props}>
      <path d="m6 6 12 12M18 6 6 18" />
    </svg>
  )
}

export function CodeGuardMark(props: Props) {
  return (
    <svg
      width={30}
      height={30}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <defs>
        <linearGradient id="cgShieldGrad" x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="55%" stopColor="#6366f1" />
          <stop offset="100%" stopColor="#a855f7" />
        </linearGradient>
        <linearGradient id="cgCheckGrad" x1="30" y1="42" x2="56" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#10b981" />
          <stop offset="100%" stopColor="#34f5b5" />
        </linearGradient>
      </defs>
      <path
        d="M32 5 54 17.5v29L32 59 10 46.5v-29L32 5Z"
        fill="#0c1229"
        stroke="url(#cgShieldGrad)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <line x1="32" y1="15" x2="32" y2="21" stroke="#e2e8f0" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="32" cy="14" r="2.5" fill="#7dd3fc" />
      <rect x="17" y="29" width="4" height="8" rx="2" fill="#cbd5e1" />
      <rect x="43" y="29" width="4" height="8" rx="2" fill="#cbd5e1" />
      <rect x="20" y="21" width="24" height="20" rx="9" fill="#e2e8f0" />
      <rect x="23.5" y="26" width="17" height="10" rx="5" fill="#0b1126" />
      <circle cx="28" cy="31" r="2.2" fill="#38bdf8" />
      <circle cx="36" cy="31" r="2.2" fill="#38bdf8" />
      <path
        d="m29 44 6.5 6.5L53 31"
        stroke="url(#cgCheckGrad)"
        strokeWidth="5.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
