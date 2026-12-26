import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ALL_PROPERTY_STATUSES,
  PAYMENT_PURPOSES,
  PLANS,
  PLAN_TIERS,
  PROPERTY_STATUS,
  PROPERTY_TYPES,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { leadsApi } from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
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
import { StatusBadge, formatPrice, propertyApi } from '../../modules/property/index.js';

function greetingForHour() {
  const hr = new Date().getHours();
  if (hr < 12) return 'Good Morning';
  if (hr < 17) return 'Good Afternoon';
  return 'Good Evening';
}

export default function BrokerDashboard({ roleTitle = 'Broker', basePath = '/dashboard/broker' }) {
  const { user } = useAuth();
  const [section, setSection] = useState('listings');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [queryText, setQueryText] = useState('');
  const [items, setItems] = useState(null);
  const [leads, setLeads] = useState(null);
  const [usage, setUsage] = useState(null);
  const [analytics, setAnalytics] = useState(null);
  const [analyticsErr, setAnalyticsErr] = useState(null);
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

  const firstName = (user.name || roleTitle).split(' ')[0];
  const todayLabel = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  return (
    <div className="stack">
      {/* Greeting & Quick Action Header (Reference Panel 9) */}
      <div className="page-header">
        <div>
          <h1>
            {greetingForHour()}, {firstName}!
          </h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Here&apos;s what&apos;s happening in your {roleTitle.toLowerCase()} workspace today ·
            15-day verified listing cycle.
          </p>
        </div>
        <div className="row-actions">
          <span className="date-chip">Today · {todayLabel}</span>
          <Link to={`${basePath}/properties/new`} className="btn">
            <IconPlus size={16} />
            Add Property
          </Link>
        </div>
      </div>

      {/* 4 KPI Metric Cards (Reference Panel 9) */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-icon tint-slate">
            <IconHome size={20} />
          </span>
          <div className="kpi-meta">
            <small>Active Slots Used</small>
            <div className="kpi-value-row">
              <strong>
                {activeCount} / {maxActive}
              </strong>
              <span className="kpi-sub">{isPremium ? 'Sponsored' : 'Free Plan'}</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-bronze">
            <IconShield size={20} />
          </span>
          <div className="kpi-meta">
            <small>Live Verified Listings</small>
            <div className="kpi-value-row">
              <strong>{liveCnt}</strong>
              <span className="kpi-sub">{pendingCnt} in review/hold</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-olive">
            <IconUsers size={20} />
          </span>
          <div className="kpi-meta">
            <small>Buyer Enquiries &amp; Visits</small>
            <div className="kpi-value-row">
              <strong>{leads?.length ?? 0}</strong>
              <span className="kpi-sub">Spam-protected</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-sand">
            <IconCreditCard size={20} />
          </span>
          <div className="kpi-meta">
            <small>Paid Contact Unlocks</small>
            <div className="kpi-value-row">
              <strong>{unlockedLeadCount}</strong>
              <span className="kpi-sub">
                {isPremium && analytics ? `${analytics.totals.totalViews} views` : 'Mutual reveal'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Plan Quota Meter + Portfolio Charts Row */}
      {usage && (
        <div className="charts-grid">
          <div className="card stack-tight">
            <div className="row-between">
              <div>
                <h3 style={{ marginBottom: '0.1rem' }}>Plan Quota &amp; Listing Activity</h3>
                <small className="text-muted">
                  Active = pending + live + on hold ({activeCount} of {maxActive} used)
                </small>
              </div>
              <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
                {usage.plan.name} Plan
              </span>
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

            {usage.subscription?.isExpired && (
              <div className="alert alert-info">
                Premium expired on{' '}
                {new Date(usage.subscription.expiresAt).toLocaleDateString()}. Existing listings
                stay active, Sponsored priority is removed, and new active listings are blocked
                while over {maxActive}.
              </div>
            )}

            {/* Mini Bar Chart across Seller's Top Listings */}
            {items && items.length > 0 && (
              <div className="bar-chart-stage" aria-label="Listing activity overview">
                {items.slice(0, 6).map((p, idx) => {
                  const statRow = analytics?.listings?.find((a) => a.id === p.id);
                  const vHeight = Math.min(108, Math.max(18, ((statRow?.views ?? (idx + 1) * 3)) * 12));
                  const eHeight = Math.min(
                    96,
                    Math.max(12, ((statRow?.enquiries ?? (p.status === 'live' ? 2 : 1))) * 22),
                  );
                  return (
                    <div key={p.id} className="bar-group">
                      <div className="bar-pair">
                        <span
                          className="bar-stick views"
                          style={{ height: `${vHeight}px` }}
                          title="Relative visibility"
                        />
                        <span
                          className="bar-stick leads"
                          style={{ height: `${eHeight}px` }}
                          title="Enquiries & unlocks"
                        />
                      </div>
                      <span className="bar-label">{p.locality || p.city || `#${idx + 1}`}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Portfolio by Status Donut Card (Reference Panel 9) */}
          <div className="card stack-tight">
            <h3>Inventory by Status</h3>
            <div className="donut-wrap">
              <svg width="124" height="124" viewBox="0 0 42 42" aria-hidden="true">
                <circle cx="21" cy="21" r="15.915" fill="transparent" stroke="#EFECE2" strokeWidth="5.5" />
                <circle
                  cx="21"
                  cy="21"
                  r="15.915"
                  fill="transparent"
                  stroke="#53644D"
                  strokeWidth="5.5"
                  strokeDasharray={`${(liveCnt / totalPortfolio) * 100} ${100 - (liveCnt / totalPortfolio) * 100}`}
                  strokeDashoffset="25"
                />
                <circle
                  cx="21"
                  cy="21"
                  r="15.915"
                  fill="transparent"
                  stroke="#A96F24"
                  strokeWidth="5.5"
                  strokeDasharray={`${(pendingCnt / totalPortfolio) * 100} ${100 - (pendingCnt / totalPortfolio) * 100}`}
                  strokeDashoffset={`${25 - (liveCnt / totalPortfolio) * 100}`}
                />
                <text
                  x="21"
                  y="20.5"
                  textAnchor="middle"
                  fontSize="7.2"
                  fontWeight="800"
                  fill="#1D1D1B"
                >
                  {items?.length ?? 0}
                </text>
                <text x="21" y="25.5" textAnchor="middle" fontSize="3.3" fill="#535351">
                  Total items
                </text>
              </svg>

              <div className="donut-legend">
                <div className="donut-legend-row">
                  <span>
                    <span className="legend-swatch" style={{ background: '#53644D' }} />
                    Live Verified
                  </span>
                  <strong>{liveCnt}</strong>
                </div>
                <div className="donut-legend-row">
                  <span>
                    <span className="legend-swatch" style={{ background: '#A96F24' }} />
                    Pending / Hold
                  </span>
                  <strong>{pendingCnt}</strong>
                </div>
                <div className="donut-legend-row">
                  <span>
                    <span className="legend-swatch" style={{ background: '#C9BFA9' }} />
                    Drafts
                  </span>
                  <strong>{draftCnt}</strong>
                </div>
                <div className="donut-legend-row">
                  <span>
                    <span className="legend-swatch" style={{ background: '#1D1D1B' }} />
                    Sold / Rented
                  </span>
                  <strong>{closedCnt}</strong>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Underlined Workspace Section Tabs */}
      <div className="tab-bar" role="tablist" aria-label="Seller workspace sections">
        <button
          type="button"
          className={`tab-btn ${section === 'listings' ? 'active' : ''}`}
          onClick={() => setSection('listings')}
        >
          Properties ({items?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'enquiries' ? 'active' : ''}`}
          onClick={() => setSection('enquiries')}
        >
          Enquiries ({leads?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'analytics' ? 'active' : ''}`}
          onClick={() => setSection('analytics')}
        >
          Analytics {!isPremium && '🔒'}
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'plan' ? 'active' : ''}`}
          onClick={() => setSection('plan')}
        >
          Choose Plan
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'payments' ? 'active' : ''}`}
          onClick={() => setSection('payments')}
        >
          Payments &amp; Receipts
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'plotmap' ? 'active' : ''}`}
          onClick={() => setSection('plotmap')}
        >
          Plot Map · Soon
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'crm' ? 'active' : ''}`}
          onClick={() => setSection('crm')}
        >
          CRM · Soon
        </button>
      </div>

      <ErrorMessage error={error} />

      {/* 1. PROPERTIES TABLE PANEL (Reference Panel 10) */}
      {section === 'listings' && (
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
                          <Link to={`/properties/${p.id}`}>
                            <strong>{p.title}</strong>
                          </Link>
                          <div className="row-actions" style={{ marginTop: '0.2rem' }}>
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
      {section === 'plan' && (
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
                <Button type="button" onClick={() => setSection('plan')}>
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

      {/* 5. PLOT MAP (COMING SOON) */}
      {section === 'plotmap' && (
        <div className="card stack-tight">
          <div className="row-between">
            <h3>Interactive Plot Map Layout</h3>
            <span className="badge badge-pending">Coming soon</span>
          </div>
          <p className="text-muted">
            Premium accounts receive {PLANS.premium.maxLifetimeLayouts} layout request (up to{' '}
            {PLANS.premium.maxPlotsPerLayout} plots drawn by UniiHub Admin) once per account.
          </p>
          <p style={{ margin: 0 }}>
            <strong>Your eligibility:</strong>{' '}
            {usage?.features?.layoutUsedAt
              ? `Used on ${new Date(usage.features.layoutUsedAt).toLocaleDateString()}`
              : isPremium
                ? '1 layout request available (launching in Plot Map phase)'
                : 'Requires an active Premium plan'}
          </p>
        </div>
      )}

      {/* 6. CRM (COMING SOON) */}
      {section === 'crm' && (
        <div className="card stack-tight">
          <div className="row-between">
            <h3>Seller CRM Workspace</h3>
            <span className="badge badge-pending">Coming soon</span>
          </div>
          <p className="text-muted">
            Lead pipeline stages, follow-up notes, reminders, visit calendar, and unlocked Call /
            WhatsApp actions.
          </p>
          <p style={{ margin: 0 }}>
            <strong>Your CRM access:</strong>{' '}
            {isPremium
              ? 'Included with your active Premium plan (launching in CRM phase)'
              : 'Requires an active Premium plan (use Enquiries for your Free inbox)'}
          </p>
        </div>
      )}

      {/* 7. PAYMENTS */}
      {section === 'payments' && <PaymentHistoryPanel />}
    </div>
  );
}
