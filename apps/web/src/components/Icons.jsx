/**
 * UniiHub custom geometric brand mark + crisp inline SVG icons (zero external libraries).
 */
export function UniiHubLogo({ size = 34, lightText = false, subtitle = '' }) {
  return (
    <span className="uh-brand-lockup">
      <svg
        width={size}
        height={size}
        viewBox="0 0 36 36"
        fill="none"
        aria-hidden="true"
        className="uh-logo-svg"
      >
        <rect width="36" height="36" rx="9" fill="#8F5C1A" />
        <path
          d="M18 6.5L28.5 12.6V24.4L18 30.5L7.5 24.4V12.6L18 6.5Z"
          fill="#A96F24"
          stroke="#F0DAB8"
          strokeWidth="1.6"
        />
        <path
          d="M18 11L24.5 15V23.5H20.2V18.6H15.8V23.5H11.5V15L18 11Z"
          fill="#FDFCF7"
        />
        <path d="M7.8 18.5H11.5M24.5 18.5H28.2" stroke="#F0DAB8" strokeWidth="1.4" />
      </svg>
      <span className="uh-brand-words">
        <span className={`uh-brand-title ${lightText ? 'is-light' : ''}`}>UniiHub</span>
        {subtitle && (
          <span className={`uh-brand-sub ${lightText ? 'is-light' : ''}`}>{subtitle}</span>
        )}
      </span>
    </span>
  );
}

export function IconShield({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3L19 6V11.5C19 16.2 15.9 20.3 12 21.5C8.1 20.3 5 16.2 5 11.5V6L12 3Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
      <path
        d="M9 12.2L11.1 14.3L15.2 10.2"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconHome({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M3.5 10.8L12 4L20.5 10.8V19.5C20.5 20.1 20.1 20.5 19.5 20.5H14.5V14.5H9.5V20.5H4.5C3.9 20.5 3.5 20.1 3.5 19.5V10.8Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconGrid({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.5" y="3.5" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.8" />
      <rect x="3.5" y="13.5" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.8" />
      <rect x="13.5" y="13.5" width="7" height="7" rx="1.6" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function IconMap({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M9 4.5L3.5 6.8V19.5L9 17.2L15 19.5L20.5 17.2V4.5L15 6.8L9 4.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M9 4.5V17.2M15 6.8V19.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

export function IconLock({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="5" y="10.5" width="14" height="10" rx="2.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M8 10.5V7.5C8 5.3 9.8 3.5 12 3.5C14.2 3.5 16 5.3 16 7.5V10.5"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconSearch({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="11" cy="11" r="6.8" stroke="currentColor" strokeWidth="1.9" />
      <path d="M16.2 16.2L20.5 20.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
    </svg>
  );
}

export function IconBell({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M18 15.5V10.5C18 7.2 15.3 4.5 12 4.5C8.7 4.5 6 7.2 6 10.5V15.5L4.2 17.3H19.8L18 15.5Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      <path d="M10 19.5C10.5 20.4 11.2 20.8 12 20.8C12.8 20.8 13.5 20.4 14 19.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconChart({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 19.5H20" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="6" y="11" width="3" height="6.5" rx="0.8" fill="currentColor" />
      <rect x="11" y="7" width="3" height="10.5" rx="0.8" fill="currentColor" />
      <rect x="16" y="4.5" width="3" height="13" rx="0.8" fill="currentColor" />
    </svg>
  );
}

export function IconSettings({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 3.5V5.5M12 18.5V20.5M3.5 12H5.5M18.5 12H20.5M5.9 5.9L7.4 7.4M16.6 16.6L18.1 18.1M18.1 5.9L16.6 7.4M7.4 16.6L5.9 18.1"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconUsers({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9.5" cy="8.5" r="3.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.8 19C4.5 15.9 6.7 14.2 9.5 14.2C12.3 14.2 14.5 15.9 15.2 19" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="16.5" cy="9.5" r="2.3" stroke="currentColor" strokeWidth="1.6" />
      <path d="M16.5 14.5C18.6 14.7 20.1 16.1 20.6 18.6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

export function IconPlus({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 5V19M5 12H19" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" />
    </svg>
  );
}

export function IconCreditCard({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.2" stroke="currentColor" strokeWidth="1.8" />
      <path d="M3.5 10H20.5M7.5 14.5H11.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconCheckCircle({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9.5" fill="currentColor" fillOpacity="0.16" stroke="currentColor" strokeWidth="1.7" />
      <path d="M8.3 12.2L10.8 14.7L15.8 9.6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconKey({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="8" cy="14" r="4" stroke="currentColor" strokeWidth="1.8" />
      <path d="M11 11L19.5 3.5M16.5 6.2L19 8.7M14 8.7L16.2 10.9" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export function IconMapPin({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 21C15.5 17.2 18.5 13.8 18.5 10C18.5 6.4 15.6 3.5 12 3.5C8.4 3.5 5.5 6.4 5.5 10C5.5 13.8 8.5 17.2 12 21Z"
        stroke="currentColor"
        strokeWidth="1.8"
      />
      <circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function IconHeart({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 20.3L4.9 13.5C3.1 11.7 3.1 8.8 4.9 7C6.6 5.3 9.4 5.4 11.1 7.1L12 8L12.9 7.1C14.6 5.4 17.4 5.3 19.1 7C20.9 8.8 20.9 11.7 19.1 13.5L12 20.3Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}
