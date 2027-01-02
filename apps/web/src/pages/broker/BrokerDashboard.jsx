import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ALL_PROPERTY_STATUSES,
  PAYMENT_PURPOSES,
  PLANS,
  PLAN_TIERS,
  PROPERTY_STATUS,
  PROPERTY_TYPES,
  VERIFICATION_STATUS,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { resolveApiUrl } from '../../lib/apiClient.js';
import { leadsApi, notificationsApi } from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import CrmWorkspacePanel from '../../components/CrmWorkspacePanel.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FirstTimeWalkthrough from '../../components/FirstTimeWalkthrough.jsx';
import {
  IconChart,
  IconCreditCard,
  IconHome,
  IconPlus,
  IconShield,
  IconUsers,
} from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentCheckoutBox from '../../components/PaymentCheckoutBox.jsx';
import PaymentHistoryPanel from '../../components/PaymentHistoryPanel.jsx';
import {
  SellerLayoutSection,
  StatusBadge,
  formatPrice,
  propertyApi,
} from '../../modules/property/index.js';

function greetingForHour() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export default function BrokerDashboard({ roleTitle = 'Broker', basePath = '/dashboard/broker' }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { section: routeSection } = useParams();
  const section = routeSection || 'overview';
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [queryText, setQueryText] = useState('');
  const [items, setItems] = useState(null);
  const [leads, setLeads] = useState(null);
  const [usage, setUsage] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsErr, setAnalyticsErr] = useState(null);
  const [notifs, setNotifs] = useState({ items: [], unreadCount: 0 });
  const [replyText, setReplyText] = useState({});
  const [copiedSlug, setCopiedSlug] = useState('');
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState('');

  const loadListingsAndUsage = useCallback(() => {
    setError(null);
    Promise.all([
      propertyApi.listMine(statusFilter || undefined),
      propertyApi.sellerPlanUsage(),
    ])
      .then(([list, planData]) => {
        setItems(list);
        setUsage(planData);
      })
      .catch(setError);
  }, [statusFilter]);

  const loadLeads = useCallback(() => {
    leadsApi.listReceived().then(setLeads).catch(setError);
  }, []);

  useEffect(loadListingsAndUsage, [loadListingsAndUsage]);
  useEffect(loadLeads, [loadLeads]);

  useEffect(() => {
    if (!usage || usage.effectiveTier !== PLAN_TIERS.PREMIUM) return;
    propertyApi.sellerAnalytics().then(setAnalytics).catch(() => {});
  }, [usage]);

  useEffect(() => {
    if (section !== 'analytics') return;
    setAnalyticsErr(null);
    propertyApi.sellerAnalytics().then(setAnalytics).catch(setAnalyticsErr);
  }, [section]);

  useEffect(() => {
    if (section !== 'notifications') return;
    notificationsApi.list().then(setNotifs).catch(setError);
  }, [section]);

  const markAllNotifsRead = async () => {
    await notificationsApi.markAllRead();
    const fresh = await notificationsApi.list();
    setNotifs(fresh);
  };

  const runListingAction = async (id, fn) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      loadListingsAndUsage();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId('');
    }
  };

  const copyShare = async (slug) => {
    const url = `${window.location.origin}/s/${slug}`;
    await navigator.clipboard?.writeText(url);
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(''), 2000);
  };

  const respondLead = async (leadId, visitStatus) => {
    setBusyId(leadId);
    setError(null);
    try {
      await leadsApi.respond(leadId, {
        ...(replyText[leadId] ? { sellerReply: replyText[leadId] } : {}),
        ...(visitStatus ? { visitStatus } : {}),
      });
      setReplyText((prev) => ({ ...prev, [leadId]: '' }));
      loadLeads();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId('');
    }
  };

  const activeCount = usage?.usage?.activeListingsCount ?? 0;
  const maxActive = usage?.usage?.maxActiveListings ?? PLANS[PLAN_TIERS.FREE].maxActiveListings;
  const pct = Math.min(100, Math.round((activeCount / Math.max(1, maxActive)) * 100));
  const isPremium = usage?.effectiveTier === PLAN_TIERS.PREMIUM;

  const filteredItems = useMemo(() => {
    if (!items) return null;
    return items.filter((p) => {
      if (typeFilter && p.type !== typeFilter) return false;
      if (queryText.trim()) {
        const q = queryText.trim().toLowerCase();
        const hay = `${p.title} ${p.locality || ''} ${p.city || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, typeFilter, queryText]);

  const statusCounts = usage?.statusCounts || {};
  const liveCnt = statusCounts.live || 0;
  const pendingCnt = (statusCounts.pending || 0) + (statusCounts.on_hold || 0);
  const draftCnt = statusCounts.draft || 0;
  const closedCnt = (statusCounts.sold || 0) + (statusCounts.rented || 0);
  const totalPortfolio = Math.max(1, liveCnt + pendingCnt + draftCnt + closedCnt);
  const unlockedLeadCount =
    analytics?.totals?.totalUnlocks ??
    (leads ? leads.filter((l) => l.contactUnlocked).length : 0);

  const isLandlord = roleTitle === 'Owner' && user?.preferences?.owner?.providerMode === 'rent';
  const effectiveRoleTitle = isLandlord ? 'Rental Provider' : roleTitle;
  const firstName = (user.name || effectiveRoleTitle).split(' ')[0];
  const kycStatus = user?.identityVerification?.status || VERIFICATION_STATUS.NONE;
  const kycDismissKey = user?.id ? `uniihub_kyc_banner_dismissed_${user.id}_${kycStatus}` : '';
  const [kycBannerDismissed, setKycBannerDismissed] = useState(() => {
    try {
      return kycDismissKey ? localStorage.getItem(kycDismissKey) === '1' : false;
    } catch {
      return false;
    }
  });
  const walkthroughDismissed = (() => {
    try {
      return user?.id ? localStorage.getItem(`uniihub_walkthrough_dismissed_${user.id}`) === '1' : true;
    } catch {
      return true;
    }
  })();
  const dismissKycBanner = () => {
    try {
      if (kycDismissKey) localStorage.setItem(kycDismissKey, '1');
    } catch {
      // ignore storage errors
    }
    setKycBannerDismissed(true);
  };
  const rentedCnt = statusCounts.rented || 0;
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const SECTION_META = {
    overview: {
      title: `${greetingForHour()}, ${firstName}!`,
      sub: `Here's your ${effectiveRoleTitle.toLowerCase()} overview · 15-day verified listing cycle.`,
    },
    properties: {
      title: isLandlord ? 'My Rentals' : 'My Properties',
      sub: 'Manage your listings, submit for admin approval, or update availability.',
    },
    enquiries: {
      title: isLandlord ? 'Tenant Enquiries' : 'Buyer Enquiries',
      sub: 'Respond to enquiries and manage site visit requests.',
    },
    analytics: {
      title: 'Listing Analytics',
      sub: 'Track views, shortlists, enquiries, and contact unlocks.',
    },
    plans: {
      title: 'Choose Plan',
      sub: 'Compare Free and Premium entitlements and manage your subscription.',
    },
    payments: {
      title: 'Payments & Receipts',
      sub: 'View your subscription transactions and downloadable receipts.',
    },
    'plot-map': {
      title: 'Plot Map & Layouts',
      sub: 'Submit and manage interactive plot layouts.',
    },
    crm: {
      title: 'CRM Workspace',
      sub: 'Manage leads, customer profiles, follow-up reminders, and site visits.',
    },
    notifications: {
      title: 'Notifications',
      sub: 'Verification updates, listing approvals, and new enquiry alerts.',
    },
  };
  const pageMeta = SECTION_META[section] || SECTION_META.overview;

  return (
    <div className="stack">
      {section !== 'crm' && (
        <div className="page-header">
          <div>
            <h1>{pageMeta.title}</h1>
            <p className="text-muted" style={{ margin: 0 }}>
              {pageMeta.sub}
            </p>
          </div>
          <div className="row-actions">
            <span className="date-chip">Today · {todayLabel}</span>
            <Link to={`${basePath}/properties/new`} className="btn">
              <IconPlus size={16} />
              {isLandlord ? 'Add Rental Property' : 'Add Property'}
            </Link>
          </div>
        </div>
      )}

      <ErrorMessage error={error} />

      {section === 'overview' && (
        <div className="stack">
          <FirstTimeWalkthrough
            userId={user?.id}
            title={`Welcome to your ${effectiveRoleTitle} Dashboard`}
            steps={[
              {
                label: 'Complete Profile',
                description: 'Keep your city, operating areas, and contact hours up to date.',
                done: Boolean(user?.preferences?.completedAt),
                to: '/dashboard/profile?tab=preferences',
                cta: 'Open Profile',
              },
              {
                label: 'Complete KYC Verification',
                description: 'Upload your Government Photo ID for faster listing approvals.',
                done: kycStatus === VERIFICATION_STATUS.VERIFIED || kycStatus === VERIFICATION_STATUS.PENDING,
                to: '/dashboard/profile?tab=kyc',
                cta: 'Upload ID',
              },
              {
                label: isLandlord ? 'Add Your First Rental' : 'Add Your First Property',
                description: 'Publish a verified listing or submit a plot mapping request.',
                done: (items?.length ?? 0) > 0,
                to: `${basePath}/properties/new`,
                cta: 'Add Property',
              },
            ]}
          />
          {kycStatus === VERIFICATION_STATUS.NONE && walkthroughDismissed && !kycBannerDismissed && (
            <div className="alert alert-info row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>
                <strong>Identity KYC optional reminder:</strong> Upload your Government Photo ID
                anytime to unlock a Verified badge.
              </span>
              <div className="row-actions">
                <Link to="/dashboard/profile?tab=kyc" className="btn btn-sm btn-outline">
                  Complete KYC
                </Link>
                <Button variant="outline" size="sm" type="button" onClick={dismissKycBanner}>
                  Dismiss
                </Button>
              </div>
            </div>
          )}
          {kycStatus === VERIFICATION_STATUS.PENDING && !kycBannerDismissed && (
            <div className="alert alert-info row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>
                <strong>Identity KYC Pending Review:</strong> Your verification document is under
                admin review.
              </span>
              <div className="row-actions">
                <Link to="/dashboard/profile?tab=kyc" className="btn btn-sm btn-outline">
                  View Status
                </Link>
                <Button variant="outline" size="sm" type="button" onClick={dismissKycBanner}>
                  Hide
                </Button>
              </div>
            </div>
          )}
          {kycStatus === VERIFICATION_STATUS.REJECTED && (
            <div className="alert alert-error row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <span>
                <strong>Identity KYC Rejected:</strong>{' '}
                {user?.identityVerification?.note || 'Please upload a clear Government Photo ID.'}
              </span>
              <Link to="/dashboard/profile?tab=kyc" className="btn btn-sm">
                Resubmit KYC
              </Link>
            </div>
          )}

          {/* Role-Specific Overview Summary Cards */}
          <div className="kpi-grid">
            {isLandlord ? (
              <>
                <div className="kpi-card">
                  <span className="kpi-icon tint-slate"><IconHome size={20} /></span>
                  <div className="kpi-meta">
                    <small>Total Rental Listings</small>
                    <div className="kpi-value-row">
                      <strong>{items?.length ?? 0}</strong>
                      <span className="kpi-sub">{activeCount}/{maxActive} slots</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-olive"><IconShield size={20} /></span>
                  <div className="kpi-meta">
                    <small>Available Properties</small>
                    <div className="kpi-value-row">
                      <strong>{liveCnt}</strong>
                      <span className="kpi-sub">Live for rent</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-bronze"><IconHome size={20} /></span>
                  <div className="kpi-meta">
                    <small>Rented Properties</small>
                    <div className="kpi-value-row">
                      <strong>{rentedCnt}</strong>
                      <span className="kpi-sub">{pendingCnt} pending</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-sand"><IconUsers size={20} /></span>
                  <div className="kpi-meta">
                    <small>Tenant Enquiries</small>
                    <div className="kpi-value-row">
                      <strong>{leads?.length ?? 0}</strong>
                      <span className="kpi-sub">{unlockedLeadCount} unlocked</span>
                    </div>
                  </div>
                </div>
              </>
            ) : roleTitle === 'Owner' ? (
              <>
                <div className="kpi-card">
                  <span className="kpi-icon tint-slate"><IconHome size={20} /></span>
                  <div className="kpi-meta">
                    <small>Total Properties</small>
                    <div className="kpi-value-row">
                      <strong>{items?.length ?? 0}</strong>
                      <span className="kpi-sub">{draftCnt} drafts</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-olive"><IconShield size={20} /></span>
                  <div className="kpi-meta">
                    <small>Active Listings</small>
                    <div className="kpi-value-row">
                      <strong>{liveCnt}</strong>
                      <span className="kpi-sub">{activeCount}/{maxActive} slots</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-bronze"><IconHome size={20} /></span>
                  <div className="kpi-meta">
                    <small>Pending Approvals</small>
                    <div className="kpi-value-row">
                      <strong>{pendingCnt}</strong>
                      <span className="kpi-sub">In review / hold</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-sand"><IconUsers size={20} /></span>
                  <div className="kpi-meta">
                    <small>Buyer Enquiries</small>
                    <div className="kpi-value-row">
                      <strong>{leads?.length ?? 0}</strong>
                      <span className="kpi-sub">{unlockedLeadCount} unlocked</span>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <>
                <div className="kpi-card">
                  <span className="kpi-icon tint-slate"><IconHome size={20} /></span>
                  <div className="kpi-meta">
                    <small>Active Listings</small>
                    <div className="kpi-value-row">
                      <strong>{liveCnt}</strong>
                      <span className="kpi-sub">{activeCount}/{maxActive} slots</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-bronze"><IconShield size={20} /></span>
                  <div className="kpi-meta">
                    <small>Pending Approvals</small>
                    <div className="kpi-value-row">
                      <strong>{pendingCnt}</strong>
                      <span className="kpi-sub">In review / hold</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-olive"><IconUsers size={20} /></span>
                  <div className="kpi-meta">
                    <small>Buyer Enquiries</small>
                    <div className="kpi-value-row">
                      <strong>{leads?.length ?? 0}</strong>
                      <span className="kpi-sub">Spam-protected</span>
                    </div>
                  </div>
                </div>
                <div className="kpi-card">
                  <span className="kpi-icon tint-sand"><IconCreditCard size={20} /></span>
                  <div className="kpi-meta">
                    <small>Paid Contact Unlocks</small>
                    <div className="kpi-value-row">
                      <strong>{unlockedLeadCount}</strong>
                      <span className="kpi-sub">Mutual reveal</span>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Below Cards: Recent Enquiries + Recent Property Activity */}
          <div className="charts-grid">
            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>Recent Enquiries</h3>
                <Link to={`${basePath}/enquiries`} className="btn btn-sm btn-outline">
                  View all
                </Link>
              </div>
              {!leads ? (
                <Loader cards={1} />
              ) : leads.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>No enquiries received yet.</p>
              ) : (
                leads.slice(0, 4).map((l) => (
                  <div key={l.id} className="card-subtle row-between">
                    <div>
                      <strong>{l.property?.title || l.layout?.title || 'Listing'}</strong>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {l.message?.slice(0, 72)}
                      </div>
                    </div>
                    <span className={`badge ${l.contactUnlocked ? 'badge-approved' : 'badge-pending'}`}>
                      {l.contactUnlocked ? 'Unlocked' : 'Protected'}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>Recent Property Activity</h3>
                <Link to={`${basePath}/properties`} className="btn btn-sm btn-outline">
                  View all
                </Link>
              </div>
              {!items ? (
                <Loader cards={1} />
              ) : items.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>No properties added yet.</p>
              ) : (
                items.slice(0, 4).map((p) => (
                  <div key={p.id} className="card-subtle row-between">
                    <div>
                      <strong>{p.title}</strong>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {p.locality}, {p.city} · {formatPrice(p.price, p.listingType)}
                      </div>
                    </div>
                    <StatusBadge status={p.status} />
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Plan Usage */}
          {usage && (
            <div className="card stack-tight">
              <div className="row-between">
                <div>
                  <h3 style={{ marginBottom: '0.1rem' }}>Plan Usage</h3>
                  <small className="text-muted">
                    Active = pending + live + on hold ({activeCount} of {maxActive} slots used)
                  </small>
                </div>
                <div className="row-actions">
                  <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
                    {usage.plan.name} Plan
                  </span>
                  <Link to={`${basePath}/plans`} className="btn btn-sm btn-outline">
                    Manage Plan
                  </Link>
                </div>
              </div>
              <div
                className="usage-meter"
                role="progressbar"
                aria-valuenow={activeCount}
                aria-valuemax={maxActive}
              >
                <div
                  className={`usage-meter-fill ${activeCount >= maxActive ? 'usage-full' : ''}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              {isPremium && usage.subscription?.expiresAt && (
                <small className="text-muted">
                  Premium valid until{' '}
                  <strong>{new Date(usage.subscription.expiresAt).toLocaleDateString()}</strong> ·
                  &ldquo;Sponsored&rdquo; priority active on all live listings.
                </small>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1. PROPERTIES TABLE PANEL */}
      {section === 'properties' && (
        <div className="table-panel">
          <div className="table-toolbar">
            <div className="table-toolbar-filters">
              <select
                aria-label="Filter by status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="">All Statuses</option>
                {ALL_PROPERTY_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                    {usage?.statusCounts?.[st] != null ? ` (${usage.statusCounts[st]})` : ''}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter by property type"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="">All Categories</option>
                {PROPERTY_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t.charAt(0).toUpperCase() + t.slice(1)}
                  </option>
                ))}
              </select>

              <input
                type="search"
                aria-label="Search my listings"
                placeholder="Search title or locality…"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
              />
            </div>

            <Link to={`${basePath}/properties/new`} className="btn btn-sm">
              + Add Property
            </Link>
          </div>

          {!filteredItems && !error && (
            <div style={{ padding: '1.25rem' }}>
              <Loader cards={2} text="Loading your properties…" />
            </div>
          )}

          {filteredItems?.length === 0 && (
            <div style={{ padding: '1.25rem' }}>
              <EmptyState
                title="No properties match this filter"
                description="Add a verified property or switch the status/category filters above."
                action={
                  <Link to={`${basePath}/properties/new`} className="btn">
                    + Add Property
                  </Link>
                }
              />
            </div>
          )}

          {filteredItems && filteredItems.length > 0 && (
            <>
              <div className="table-wrap">
                <table className="table responsive-table">
                  <thead>
                    <tr>
                      <th>#</th>
                      <th>Property</th>
                      <th>Type</th>
                      <th>Locality</th>
                      <th>Price &amp; Area</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredItems.map((p, idx) => (
                      <tr key={p.id}>
                        <td data-label="#">{idx + 1}</td>
                        <td data-label="Property">
                          <div className="row-actions" style={{ alignItems: 'center', gap: '0.65rem' }}>
                            {p.photos?.[0]?.url && (
                              <Link to={`/properties/${p.id}`} style={{ flexShrink: 0 }}>
                                <img
                                  src={resolveApiUrl(p.photos[0].url)}
                                  alt={p.title}
                                  loading="lazy"
                                  style={{
                                    width: '56px',
                                    height: '42px',
                                    objectFit: 'cover',
                                    borderRadius: '6px',
                                    border: '1px solid var(--border)',
                                    display: 'block',
                                  }}
                                />
                              </Link>
                            )}
                            <div>
                              <Link to={`/properties/${p.id}`}>
                                <strong>{p.title}</strong>
                              </Link>
                              <div className="row-actions" style={{ marginTop: '0.2rem', flexWrap: 'wrap' }}>
                                {p.photos?.length > 0 && (
                                  <span className="badge badge-draft">
                                    {p.photos.length} Photo{p.photos.length > 1 ? 's' : ''}
                                  </span>
                                )}
                                {p.ownershipDocs?.length > 0 && (
                                  <span className="badge badge-draft">
                                    {p.ownershipDocs.length} Doc{p.ownershipDocs.length > 1 ? 's' : ''}
                                  </span>
                                )}
                                {p.isSponsored && (
                                  <span className="badge badge-sponsored">Sponsored</span>
                                )}
                                {p.isReapproval && (
                                  <span className="badge badge-pending">Re-approval</span>
                                )}
                                {p.isHiddenByConsent && (
                                  <span className="badge badge-draft">Consent Withdrawn</span>
                                )}
                              </div>
                              {p.rejectionReason && (
                                <small style={{ color: 'var(--danger)', display: 'block' }}>
                                  Admin note: {p.rejectionReason}
                                </small>
                              )}
                            </div>
                          </div>
                        </td>
                        <td data-label="Type" style={{ textTransform: 'capitalize' }}>
                          {p.type} · {p.listingType}
                        </td>
                        <td data-label="Locality">
                          {p.locality ? `${p.locality}, ` : ''}
                          {p.city || '—'}
                          {p.expiresAt && p.status === PROPERTY_STATUS.LIVE && (
                            <small className="text-muted" style={{ display: 'block' }}>
                              Valid to {new Date(p.expiresAt).toLocaleDateString()}
                            </small>
                          )}
                        </td>
                        <td data-label="Price & Area">
                          <strong style={{ color: 'var(--primary-strong)' }}>
                            {p.price != null ? formatPrice(p.price, p.listingType) : 'Draft'}
                          </strong>
                          {p.area != null && (
                            <small className="text-muted" style={{ display: 'block' }}>
                              {Number(p.area).toLocaleString('en-IN')} sq ft
                            </small>
                          )}
                        </td>
                        <td data-label="Status">
                          <StatusBadge status={p.status} />
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <Link
                              to={`${basePath}/properties/${p.id}/edit`}
                              className="btn btn-sm btn-outline"
                            >
                              Edit
                            </Link>
                            {[PROPERTY_STATUS.DRAFT, PROPERTY_STATUS.REJECTED].includes(p.status) && (
                              <Button
                                size="sm"
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() =>
                                  runListingAction(p.id, () =>
                                    propertyApi.update(p.id, { submit: true }),
                                  )
                                }
                              >
                                Submit
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              type="button"
                              onClick={() => copyShare(p.shareSlug)}
                            >
                              {copiedSlug === p.shareSlug ? '✓ Copied' : 'Share'}
                            </Button>

                            {[PROPERTY_STATUS.LIVE, PROPERTY_STATUS.EXPIRED].includes(p.status) &&
                              !p.isHiddenByConsent && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  type="button"
                                  disabled={busyId === p.id}
                                  onClick={() =>
                                    runListingAction(p.id, () => propertyApi.reconfirm(p.id))
                                  }
                                >
                                  Reconfirm 15d
                                </Button>
                              )}

                            {p.status === PROPERTY_STATUS.LIVE && (
                              <Button
                                variant="outline"
                                size="sm"
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() =>
                                  runListingAction(p.id, () =>
                                    propertyApi.changeSellerStatus(p.id, PROPERTY_STATUS.ON_HOLD),
                                  )
                                }
                              >
                                Hold
                              </Button>
                            )}

                            {p.status === PROPERTY_STATUS.ON_HOLD && !p.isHiddenByConsent && (
                              <Button
                                variant="outline"
                                size="sm"
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() =>
                                  runListingAction(p.id, () =>
                                    propertyApi.changeSellerStatus(p.id, PROPERTY_STATUS.LIVE),
                                  )
                                }
                              >
                                Resume
                              </Button>
                            )}

                            {[PROPERTY_STATUS.LIVE, PROPERTY_STATUS.ON_HOLD].includes(p.status) && (
                              <Button
                                variant="success"
                                size="sm"
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() =>
                                  runListingAction(p.id, () =>
                                    propertyApi.changeSellerStatus(
                                      p.id,
                                      p.listingType === 'rent'
                                        ? PROPERTY_STATUS.RENTED
                                        : PROPERTY_STATUS.SOLD,
                                    ),
                                  )
                                }
                              >
                                Mark {p.listingType === 'rent' ? 'Rented' : 'Sold'}
                              </Button>
                            )}

                            {p.sellerConsent?.accepted && !p.isHiddenByConsent && (
                              <Button
                                variant="danger"
                                size="sm"
                                type="button"
                                disabled={busyId === p.id}
                                onClick={() =>
                                  runListingAction(p.id, () => propertyApi.withdrawConsent(p.id))
                                }
                              >
                                Withdraw Consent
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-footer">
                <span>
                  Showing 1 to {filteredItems.length} of {items.length} properties
                </span>
                <span>Reconfirm live listings every 15 days</span>
              </div>
            </>
          )}
        </div>
      )}

      {/* 2. ENQUIRIES */}
      {section === 'enquiries' && (
        <div className="stack">
          {!leads && <Loader text="Loading enquiries…" />}
          {leads?.length === 0 && (
            <EmptyState
              title="No enquiries received yet"
              description="Buyer questions, site visit requests, and paid contact unlocks will appear here."
            />
          )}
          {leads?.map((l) => (
            <div key={l.id} className="card stack-tight">
              <div className="row-between">
                <strong>
                  {l.contactUnlocked && l.buyerContact
                    ? `${l.buyerContact.name} (+91 ${l.buyerContact.phone || 'N/A'} · ${l.buyerContact.email})`
                    : l.buyerAlias}{' '}
                  on{' '}
                  {l.property ? (
                    <Link to={`/properties/${l.property.id}`}>{l.property.title}</Link>
                  ) : (
                    'listing'
                  )}
                </strong>
                <div className="row-actions">
                  {l.contactUnlocked && (
                    <span className="badge badge-approved">✓ Paid Unlock</span>
                  )}
                  <span className="badge badge-pending">
                    {l.kind === 'site_visit' ? `Visit: ${l.visitStatus}` : l.stage}
                  </span>
                </div>
              </div>
              <p style={{ margin: 0 }}>{l.message}</p>
              {l.preferredVisitDate && (
                <small className="text-muted">
                  Requested visit: {new Date(l.preferredVisitDate).toLocaleDateString()}{' '}
                  {l.preferredVisitSlot && `(${l.preferredVisitSlot})`}
                </small>
              )}
              {l.sellerReply && (
                <small className="text-muted">Your last reply: {l.sellerReply}</small>
              )}
              <div className="otp-row">
                <input
                  aria-label="Reply to enquiry"
                  placeholder="Write a reply (no phone numbers, emails, or external links)"
                  value={replyText[l.id] || ''}
                  onChange={(e) => setReplyText({ ...replyText, [l.id]: e.target.value })}
                />
                <Button
                  size="sm"
                  type="button"
                  disabled={busyId === l.id}
                  onClick={() => respondLead(l.id)}
                >
                  Send Reply
                </Button>
              </div>
              {l.kind === 'site_visit' && (
                <div className="row-actions">
                  <Button
                    variant="success"
                    size="sm"
                    type="button"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'confirmed')}
                  >
                    Confirm Visit
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'completed')}
                  >
                    Mark Completed
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    type="button"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'declined')}
                  >
                    Decline
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* 3. CHOOSE PLAN & RAZORPAY CHECKOUT (Reference Panels 3 & 6) */}
      {section === 'plans' && (
        <div className="stack">
          <div style={{ textAlign: 'center', maxWidth: '540px', margin: '0 auto' }}>
            <h2>Choose Your Seller Plan</h2>
            <p className="text-muted" style={{ fontSize: 'var(--text-sm)', margin: 0 }}>
              Simple and transparent pricing shared across direct owners and verified brokers.
            </p>
          </div>

          <div className="pricing-cards-grid">
            <div className="pricing-card">
              <div>
                <div className="pricing-head">
                  <h3>{PLANS.free.name}</h3>
                  <small className="text-muted">For individual sellers</small>
                  <div className="pricing-amount">₹0</div>
                  <small className="text-muted">/ month</small>
                </div>
                <ul className="pricing-feature-list" style={{ marginTop: '1rem' }}>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>
                      Up to <strong>{PLANS.free.maxActiveListings}</strong> active listings
                    </span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Basic enquiry &amp; site visit inbox</span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Standard search placement</span>
                  </li>
                </ul>
              </div>
              {!isPremium ? (
                <span className="badge badge-approved" style={{ alignSelf: 'center' }}>
                  Current Active Plan
                </span>
              ) : (
                <span className="text-muted" style={{ textAlign: 'center', fontSize: 'var(--text-xs)' }}>
                  Included base tier
                </span>
              )}
            </div>

            <div className="pricing-card featured">
              <span className="pricing-popular-ribbon">Most Popular</span>
              <div>
                <div className="pricing-head">
                  <h3>{PLANS.premium.name}</h3>
                  <small className="text-muted">For growing owners &amp; agencies</small>
                  <div className="pricing-amount">₹{PLANS.premium.priceInr}</div>
                  <small className="text-muted">/ {PLANS.premium.durationDays} days</small>
                </div>
                <ul className="pricing-feature-list" style={{ marginTop: '1rem' }}>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>
                      Up to <strong>{PLANS.premium.maxActiveListings}</strong> active listings
                    </span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>
                      <strong>&ldquo;Sponsored&rdquo;</strong> priority badge &amp; top placement
                    </span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Per-listing Performance &amp; Unlock Analytics</span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>Full Seller CRM Pipeline (Coming soon)</span>
                  </li>
                  <li>
                    <span className="pricing-check">✓</span>
                    <span>
                      {PLANS.premium.maxLifetimeLayouts} Plot Layout (max{' '}
                      {PLANS.premium.maxPlotsPerLayout} plots, once/account)
                    </span>
                  </li>
                </ul>
              </div>
              {isPremium && (
                <span className="badge badge-sponsored" style={{ alignSelf: 'center' }}>
                  Active until {new Date(usage.subscription.expiresAt).toLocaleDateString()}
                </span>
              )}
            </div>
          </div>

          <PaymentCheckoutBox
            purpose={PAYMENT_PURPOSES.PREMIUM_PLAN}
            title={
              isPremium
                ? 'Renew Premium Early (+30 Days Added)'
                : 'Complete Your Payment — UniiHub Premium'
            }
            subtitle={
              isPremium
                ? 'Early renewal adds 30 days onto your current Premium expiry date.'
                : 'Secure and powered by Razorpay · instant 25-slot & Sponsored activation on capture.'
            }
            buttonLabel={isPremium ? 'Renew Early · Pay ₹999' : 'Pay ₹999'}
            onCompleted={() => loadListingsAndUsage()}
          />
        </div>
      )}

      {/* 4. ANALYTICS */}
      {section === 'analytics' && (
        <div className="stack">
          {!isPremium ? (
            <EmptyState
              title="Seller Analytics is a Premium feature"
              description={`Upgrade to Premium (₹${PLANS.premium.priceInr} for ${PLANS.premium.durationDays} days) to track per-listing views, shortlists, enquiries, site visits, and paid unlocks.`}
              action={
                <Button type="button" onClick={() => navigate(`${basePath}/plans`)}>
                  Choose Premium Plan
                </Button>
              }
            />
          ) : (
            <>
              <ErrorMessage error={analyticsErr} />
              {!analytics && !analyticsErr && <Loader text="Loading analytics…" />}
              {analytics && (
                <>
                  <div className="kpi-grid">
                    <div className="kpi-card">
                      <span className="kpi-icon tint-slate">
                        <IconChart size={20} />
                      </span>
                      <div className="kpi-meta">
                        <small>Public Views</small>
                        <div className="kpi-value-row">
                          <strong>{analytics.totals.totalViews}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-icon tint-bronze">
                        <IconHome size={20} />
                      </span>
                      <div className="kpi-meta">
                        <small>Shortlists</small>
                        <div className="kpi-value-row">
                          <strong>{analytics.totals.totalShortlists}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-icon tint-olive">
                        <IconUsers size={20} />
                      </span>
                      <div className="kpi-meta">
                        <small>Enquiries</small>
                        <div className="kpi-value-row">
                          <strong>{analytics.totals.totalEnquiries}</strong>
                        </div>
                      </div>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-icon tint-sand">
                        <IconCreditCard size={20} />
                      </span>
                      <div className="kpi-meta">
                        <small>Paid Unlocks</small>
                        <div className="kpi-value-row">
                          <strong>{analytics.totals.totalUnlocks ?? 0}</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="table-panel">
                    <div className="table-wrap">
                      <table className="table responsive-table">
                        <thead>
                          <tr>
                            <th>#</th>
                            <th>Listing</th>
                            <th>Status</th>
                            <th>Views</th>
                            <th>Shortlists</th>
                            <th>Enquiries</th>
                            <th>Visits</th>
                            <th>Paid Unlocks</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.listings.map((row, idx) => (
                            <tr key={row.id}>
                              <td data-label="#">{idx + 1}</td>
                              <td data-label="Listing">
                                <Link to={`/properties/${row.id}`}>{row.title}</Link>{' '}
                                {row.isSponsored && (
                                  <span className="badge badge-sponsored">Sponsored</span>
                                )}
                              </td>
                              <td data-label="Status">
                                <StatusBadge status={row.status} />
                              </td>
                              <td data-label="Views">{row.views}</td>
                              <td data-label="Shortlists">{row.shortlists}</td>
                              <td data-label="Enquiries">{row.enquiries}</td>
                              <td data-label="Visits">{row.siteVisits}</td>
                              <td data-label="Paid Unlocks">
                                <strong>{row.unlocks ?? 0}</strong>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </>
              )}
            </>
          )}
        </div>
      )}

      {/* 5. PLOT MAP */}
      {section === 'plot-map' && (
        <SellerLayoutSection
          isPremium={isPremium}
          layoutUsedAt={usage?.features?.layoutUsedAt}
          onRefreshParent={loadListingsAndUsage}
        />
      )}

      {/* 6. CRM */}
      {section === 'crm' && (
        <CrmWorkspacePanel
          isPremium={isPremium}
          onUpgradeClick={() => navigate(`${basePath}/plans`)}
        />
      )}

      {/* 7. PAYMENTS */}
      {section === 'payments' && <PaymentHistoryPanel />}

      {/* 8. NOTIFICATIONS */}
      {section === 'notifications' && (
        <div className="stack">
          <div className="row-between">
            <h2 style={{ margin: 0 }}>Notifications ({notifs.unreadCount} unread)</h2>
            {notifs.unreadCount > 0 && (
              <Button variant="outline" size="sm" onClick={markAllNotifsRead}>
                Mark all read
              </Button>
            )}
          </div>
          {notifs.items.length === 0 ? (
            <EmptyState title="No notifications yet" />
          ) : (
            notifs.items.map((n) => (
              <div
                key={n.id}
                className="card stack-tight"
                style={{
                  borderLeft: n.readAt ? '1px solid var(--border)' : '4px solid var(--primary)',
                }}
              >
                <div className="row-between">
                  <strong>{n.title}</strong>
                  <small className="text-muted">{new Date(n.createdAt).toLocaleString()}</small>
                </div>
                <p style={{ margin: 0 }}>{n.body}</p>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
