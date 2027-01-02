import { useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ROLES, hasAdminScope, isAnyAdmin } from '@uniihub/shared';
import { useAuth } from '../app/AuthContext.jsx';
import { primaryPersonaLabel } from '../lib/dashboard.js';
import {
  IconBell,
  IconChart,
  IconCreditCard,
  IconGrid,
  IconHeart,
  IconHome,
  IconKey,
  IconLock,
  IconMap,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShield,
  IconUsers,
  UniiHubLogo,
} from '../components/Icons.jsx';

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function getSidebarSections(user) {
  if (!user) return [];

  if (isAnyAdmin(user)) {
    const canOps = hasAdminScope(user, 'operations');
    const canFinance = hasAdminScope(user, 'finance');
    const canSupport = hasAdminScope(user, 'support');
    const canSuper = hasAdminScope(user, 'super_admin');
    return [
      {
        heading: 'Overview',
        items: [{ to: '/dashboard/admin', label: 'Dashboard', icon: IconGrid, end: true }],
      },
      {
        heading: 'User Management',
        items: [
          { to: '/dashboard/admin/users', label: 'All Users', icon: IconUsers, allowed: canOps },
          { to: '/dashboard/admin/owners', label: 'Property Owners', icon: IconHome, allowed: canOps },
          { to: '/dashboard/admin/brokers', label: 'Brokers', icon: IconShield, allowed: canOps },
          { to: '/dashboard/admin/landlords', label: 'Rental Providers', icon: IconKey, allowed: canOps },
          { to: '/dashboard/admin/buyers', label: 'Buyers', icon: IconUsers, allowed: canOps },
          { to: '/dashboard/admin/tenants', label: 'Tenants', icon: IconUsers, allowed: canOps },
        ].filter((i) => i.allowed),
      },
      {
        heading: 'Property Management',
        items: [
          { to: '/dashboard/admin/properties', label: 'All Properties', icon: IconHome, allowed: canOps },
          { to: '/dashboard/admin/listings', label: 'Pending Approvals', icon: IconShield, allowed: canOps },
          { to: '/dashboard/admin/reports', label: 'Reports & Complaints', icon: IconBell, allowed: canSupport },
          { to: '/dashboard/admin/plotmaps', label: 'Plot Layouts', icon: IconMap, allowed: canOps },
          { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch, allowed: true },
        ].filter((i) => i.allowed),
      },
      {
        heading: 'Business Management',
        items: [
          { to: '/dashboard/admin/plans', label: 'Plans & Subscriptions', icon: IconCreditCard, allowed: canFinance },
          { to: '/dashboard/admin/promotions', label: 'Promotions', icon: IconChart, allowed: canFinance || canOps },
          { to: '/dashboard/admin/payments', label: 'Payments & Refunds', icon: IconCreditCard, allowed: canFinance },
          { to: '/dashboard/admin/analytics', label: 'Revenue Analytics', icon: IconChart, allowed: true },
        ].filter((i) => i.allowed),
      },
      {
        heading: 'Platform Management',
        items: [
          { to: '/dashboard/admin/staff', label: 'Admin Staff & Permissions', icon: IconLock, allowed: canSuper },
          { to: '/dashboard/admin/tickets', label: 'Support Tickets', icon: IconBell, allowed: canSupport },
          { to: '/dashboard/admin/audit', label: 'Activity Logs', icon: IconShield, allowed: true },
          { to: '/dashboard/admin/settings', label: 'Platform Settings', icon: IconSettings, allowed: true },
          { to: '/dashboard/admin/services', label: 'Service Registry', icon: IconGrid, allowed: true },
        ].filter((i) => i.allowed),
      },
    ].filter((sec) => sec.items.length > 0);
  }

  if (user.roles?.includes(ROLES.BROKER)) {
    return [
      {
        heading: 'Overview',
        items: [{ to: '/dashboard/broker', label: 'Dashboard', icon: IconGrid, end: true }],
      },
      {
        heading: 'Property Management',
        items: [
          { to: '/dashboard/broker/properties', label: 'My Properties', icon: IconHome, end: true },
          { to: '/dashboard/broker/properties/new', label: 'Add Property', icon: IconPlus },
          { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch },
          { to: '/dashboard/broker/plot-map', label: 'Plot Map & Layouts', icon: IconMap },
        ],
      },
      {
        heading: 'Business Management',
        items: [
          { to: '/dashboard/broker/enquiries', label: 'Enquiries', icon: IconUsers },
          { to: '/dashboard/broker/crm', label: 'CRM', icon: IconUsers },
          { to: '/dashboard/broker/analytics', label: 'Analytics', icon: IconChart },
        ],
      },
      {
        heading: 'Account',
        items: [
          { to: '/dashboard/profile', label: 'Profile', icon: IconUsers, exactPathOnly: true },
          { to: '/dashboard/profile?tab=kyc', label: 'Identity Verification', icon: IconShield, exactQuery: true },
          { to: '/dashboard/broker/plans', label: 'Choose Plan', icon: IconShield },
          { to: '/dashboard/broker/payments', label: 'Payments & Receipts', icon: IconCreditCard },
          { to: '/dashboard/profile?tab=preferences', label: 'Settings', icon: IconSettings, exactQuery: true },
        ],
      },
    ];
  }

  if (user.roles?.includes(ROLES.OWNER)) {
    const isLandlord = user.preferences?.owner?.providerMode === 'rent';
    if (isLandlord) {
      return [
        {
          heading: 'Overview',
          items: [{ to: '/dashboard/owner', label: 'Dashboard', icon: IconGrid, end: true }],
        },
        {
          heading: 'Rental Management',
          items: [
            { to: '/dashboard/owner/properties', label: 'My Rentals', icon: IconHome, end: true },
            { to: '/dashboard/owner/properties/new', label: 'Add Rental Property', icon: IconPlus },
            { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch },
            { to: '/dashboard/owner/plot-map', label: 'Plot Map', icon: IconMap },
          ],
        },
        {
          heading: 'Business',
          items: [
            { to: '/dashboard/owner/enquiries', label: 'Tenant Enquiries', icon: IconUsers },
            { to: '/dashboard/owner/crm', label: 'CRM', icon: IconUsers },
            { to: '/dashboard/owner/analytics', label: 'Analytics', icon: IconChart },
          ],
        },
        {
          heading: 'Account',
          items: [
            { to: '/dashboard/owner/plans', label: 'Choose Plan', icon: IconShield },
            { to: '/dashboard/owner/payments', label: 'Payments & Receipts', icon: IconCreditCard },
            { to: '/dashboard/profile?tab=kyc', label: 'Verification', icon: IconShield, exactQuery: true },
            { to: '/dashboard/profile', label: 'Settings', icon: IconSettings, exactPathOnly: true },
            { to: '/dashboard/owner/notifications', label: 'Notifications', icon: IconBell },
            { to: '/contact', label: 'Help & Support', icon: IconLock },
          ],
        },
      ];
    }

    return [
      {
        heading: 'Overview',
        items: [{ to: '/dashboard/owner', label: 'Dashboard', icon: IconGrid, end: true }],
      },
      {
        heading: 'Property Management',
        items: [
          { to: '/dashboard/owner/properties', label: 'My Properties', icon: IconHome, end: true },
          { to: '/dashboard/owner/properties/new', label: 'Add Property', icon: IconPlus },
          { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch },
          { to: '/dashboard/owner/plot-map', label: 'Plot Map', icon: IconMap },
        ],
      },
      {
        heading: 'Business',
        items: [
          { to: '/dashboard/owner/enquiries', label: 'Enquiries', icon: IconUsers },
          { to: '/dashboard/owner/crm', label: 'CRM', icon: IconUsers },
          { to: '/dashboard/owner/analytics', label: 'Analytics', icon: IconChart },
        ],
      },
      {
        heading: 'Account',
        items: [
          { to: '/dashboard/owner/plans', label: 'Choose Plan', icon: IconShield },
          { to: '/dashboard/owner/payments', label: 'Payments & Receipts', icon: IconCreditCard },
          { to: '/dashboard/profile?tab=kyc', label: 'Ownership Verification', icon: IconShield, exactQuery: true },
          { to: '/dashboard/profile', label: 'Settings', icon: IconSettings, exactPathOnly: true },
          { to: '/dashboard/owner/notifications', label: 'Notifications', icon: IconBell },
          { to: '/contact', label: 'Help & Support', icon: IconLock },
        ],
      },
    ];
  }

  // Customer: Tenant vs Buyer
  const isTenant = user.preferences?.user?.intent === 'rent';
  return [
    {
      heading: 'Overview',
      items: [{ to: '/dashboard/user', label: 'Dashboard', icon: IconGrid, end: true }],
    },
    {
      heading: 'Discover',
      items: isTenant
        ? [
            { to: '/properties?listingType=rent', label: 'Rent Properties', icon: IconHome },
            { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch },
          ]
        : [
            { to: '/properties?listingType=sale', label: 'Buy Properties', icon: IconHome },
            { to: '/layouts', label: 'Projects', icon: IconMap },
            { to: '/marketplace', label: 'Browse Marketplace', icon: IconSearch },
          ],
    },
    {
      heading: 'My Activity',
      items: [
        { to: '/dashboard/user/shortlist', label: 'Shortlisted Properties', icon: IconHeart },
        { to: '/dashboard/user/enquiries', label: 'My Enquiries', icon: IconUsers },
        { to: '/dashboard/user/unlocks', label: 'Contact Unlocks', icon: IconKey },
        { to: '/dashboard/user/visits', label: 'Site Visits', icon: IconMap },
      ],
    },
    {
      heading: 'Account',
      items: [
        { to: '/dashboard/profile', label: 'My Profile', icon: IconSettings },
        { to: '/dashboard/user/payments', label: 'Payments & Receipts', icon: IconCreditCard },
        { to: '/dashboard/user/notifications', label: 'Notifications', icon: IconBell },
        { to: '/contact', label: 'Help & Support', icon: IconLock },
      ],
    },
  ];
}

function notificationsPathFor(user) {
  if (!user) return '/dashboard/profile';
  if (isAnyAdmin(user)) return '/dashboard/admin/tickets';
  if (user.roles?.includes(ROLES.BROKER)) return '/dashboard/broker/notifications';
  if (user.roles?.includes(ROLES.OWNER)) return '/dashboard/owner/notifications';
  return '/dashboard/user/notifications';
}

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchText, setSearchText] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState({});

  const isAdminPortal = isAnyAdmin(user);
  const sections = getSidebarSections(user);
  const roleSubtitle = primaryPersonaLabel(user);
  const notifPath = notificationsPathFor(user);

  const toggleGroup = (heading) => {
    setCollapsedGroups((prev) => ({ ...prev, [heading]: !prev[heading] }));
  };

  const handleQuickSearch = (e) => {
    e.preventDefault();
    const q = searchText.trim();
    navigate(q ? `/properties?q=${encodeURIComponent(q)}` : '/properties');
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  return (
    <div className={`workspace-app ${collapsed ? 'is-collapsed' : ''} ${isAdminPortal ? 'is-admin-portal' : ''}`}>
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* Left Deep Black Workspace Sidebar (Desktop fixed, Tablet collapsible, Mobile drawer) */}
      <aside
        className={`ws-sidebar ${mobileNavOpen ? 'open' : ''}`}
        aria-label="Workspace navigation"
      >
        <div className="ws-sidebar-top">
          <Link
            to="/"
            className="ws-brand-link"
            onClick={() => setMobileNavOpen(false)}
          >
            <UniiHubLogo size={34} subtitle={roleSubtitle} />
          </Link>
          <button
            type="button"
            className="ws-collapse-btn"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? '»' : '«'}
          </button>
          <button
            type="button"
            className="ws-close-mobile"
            aria-label="Close sidebar"
            onClick={() => setMobileNavOpen(false)}
          >
            ✕
          </button>
        </div>

        <nav className="ws-nav">
          {sections.map((sec, idx) => {
            const isGroupCollapsed = isAdminPortal && !collapsed && Boolean(collapsedGroups[sec.heading]);
            return (
              <div key={sec.heading} className="ws-nav-group">
                {idx > 0 && <div className="ws-nav-divider" />}
                {isAdminPortal ? (
                  <button
                    type="button"
                    className="ws-nav-section ws-nav-section-toggle"
                    aria-expanded={!isGroupCollapsed}
                    onClick={() => toggleGroup(sec.heading)}
                  >
                    <span>{sec.heading}</span>
                    <span className="ws-nav-chevron" aria-hidden="true">
                      {isGroupCollapsed ? '▸' : '▾'}
                    </span>
                  </button>
                ) : (
                  <div className="ws-nav-section">{sec.heading}</div>
                )}
                {!isGroupCollapsed &&
                  sec.items.map((item) => {
                    const IconComp = item.icon;
                    return (
                      <NavLink
                        key={`${item.to}-${item.label}`}
                        to={item.to}
                        end={Boolean(item.end)}
                        title={collapsed ? item.label : undefined}
                        className={({ isActive }) => {
                          let active = isActive;
                          if (item.exactQuery) {
                            active = `${location.pathname}${location.search}` === item.to;
                          } else if (item.exactPathOnly) {
                            active =
                              location.pathname === item.to &&
                              !location.search.includes('tab=kyc') &&
                              !location.search.includes('tab=preferences');
                          }
                          return `ws-nav-link ${active ? 'active' : ''}`;
                        }}
                        onClick={() => setMobileNavOpen(false)}
                      >
                        <span className="ws-nav-icon">
                          <IconComp size={18} />
                        </span>
                        <span className="ws-nav-label">{item.label}</span>
                      </NavLink>
                    );
                  })}
              </div>
            );
          })}
        </nav>

        <div className="ws-sidebar-footer">
          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ width: '100%', marginBottom: '0.55rem' }}
            onClick={handleLogout}
          >
            Log out
          </button>
          <div className="ws-help-box">
            <strong>Need Help?</strong>
            <span>support@uniihub.in</span>
            <small>15-day verified listing desk</small>
          </div>
        </div>
      </aside>

      {mobileNavOpen && (
        <div
          className="ws-backdrop"
          aria-hidden="true"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Right Main Column: Topbar + Light Workspace Content */}
      <div className="ws-main-col">
        <header className="ws-topbar">
          <div className="ws-topbar-left">
            <button
              type="button"
              className="ws-burger"
              aria-label="Open workspace navigation"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
            >
              ☰
            </button>

            <form className="ws-search-form" onSubmit={handleQuickSearch}>
              <span className="ws-search-icon">
                <IconSearch size={16} />
              </span>
              <input
                type="search"
                aria-label="Search verified properties or localities"
                placeholder="Search locality, city, or property…"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
              />
            </form>
          </div>

          <div className="ws-topbar-right">
            <Link
              to={notifPath}
              className="ws-icon-btn"
              title="Notifications"
              aria-label="Notifications"
            >
              <IconBell size={18} />
            </Link>

            {user && (
              <Link to="/dashboard/profile" className="ws-user-chip">
                <span className="ws-avatar" aria-hidden="true">
                  {getInitials(user.name)}
                </span>
                <span className="ws-user-meta">
                  <strong>{user.name}</strong>
                  <small>{roleSubtitle}</small>
                </span>
              </Link>
            )}

            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={handleLogout}
            >
              Log out
            </button>
          </div>
        </header>

        <main id="main-content" className="ws-body">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
