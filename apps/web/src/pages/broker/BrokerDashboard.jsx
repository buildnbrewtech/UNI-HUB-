import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ALL_PROPERTY_STATUSES,
  PAYMENT_PURPOSES,
  PLANS,
  PLAN_TIERS,
  PROPERTY_STATUS,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { leadsApi } from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentCheckoutBox from '../../components/PaymentCheckoutBox.jsx';
import PaymentHistoryPanel from '../../components/PaymentHistoryPanel.jsx';
import { StatusBadge, formatPrice, propertyApi } from '../../modules/property/index.js';

export default function BrokerDashboard({ roleTitle = 'Broker', basePath = '/dashboard/broker' }) {
  const { user } = useAuth();
  const [section, setSection] = useState('listings');
  const [statusFilter, setStatusFilter] = useState('');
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
    if (section !== 'analytics') return;
    setAnalytics(null);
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

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{roleTitle} Workspace</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Hello {user.name}. Reconfirm live listings every 15 days to keep them visible.
          </p>
        </div>
        <Link to={`${basePath}/properties/new`} className="btn">
          + Add Property
        </Link>
      </div>

      {/* Plan & Active Quota Card */}
      {usage && (
        <div className="card stack-tight">
          <div className="row-between">
            <div className="row-actions">
              <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
                {usage.plan.name} Plan
              </span>
              {isPremium && usage.subscription?.expiresAt && (
                <small className="text-muted">
                  Valid until {new Date(usage.subscription.expiresAt).toLocaleDateString()} ·
                  Sponsored priority active
                </small>
              )}
            </div>
            <span>
              <strong>{activeCount}</strong> / <strong>{maxActive}</strong> Active Slots{' '}
              <small className="text-muted">(pending, live &amp; on hold)</small>
            </span>
          </div>

          <div className="usage-meter" role="progressbar" aria-valuenow={activeCount} aria-valuemax={maxActive}>
            <div
              className={`usage-meter-fill ${activeCount >= maxActive ? 'usage-full' : ''}`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {usage.subscription?.isExpired && (
            <div className="alert alert-info">
              Your Premium plan expired on{' '}
              {new Date(usage.subscription.expiresAt).toLocaleDateString()}. Existing listings stay
              active, Sponsored priority is removed, and new active listings are blocked while over{' '}
              {maxActive}.
            </div>
          )}

          {!usage.subscription?.isExpired && activeCount >= maxActive && (
            <small className="text-muted">
              Active limit reached ({activeCount}/{maxActive}). You can still save drafts, mark
              sold/rented listings to free slots, or upgrade to Premium.
            </small>
          )}
        </div>
      )}

      {/* Simple Scrollable Navigation */}
      <div className="tab-bar" role="tablist" aria-label="Seller workspace sections">
        <button
          type="button"
          className={`tab-btn ${section === 'listings' ? 'active' : ''}`}
          onClick={() => setSection('listings')}
        >
          Listings ({items?.length ?? 0})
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
          Plan &amp; Upgrade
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

      {/* 1. LISTINGS */}
      {section === 'listings' && (
        <div className="stack">
          <div className="chip-group" role="group" aria-label="Filter by status">
            <button
              type="button"
              className={`chip ${statusFilter === '' ? 'active' : ''}`}
              onClick={() => setStatusFilter('')}
            >
              All
            </button>
            {ALL_PROPERTY_STATUSES.map((st) => (
              <button
                key={st}
                type="button"
                className={`chip ${statusFilter === st ? 'active' : ''}`}
                onClick={() => setStatusFilter(st)}
              >
                {st.replace(/_/g, ' ')}
                {usage?.statusCounts?.[st] != null ? ` (${usage.statusCounts[st]})` : ''}
              </button>
            ))}
          </div>

          {!items && !error && <Loader cards={3} text="Loading your listings…" />}
          {items?.length === 0 && (
            <EmptyState
              title="No listings in this view"
              description="Add a property or switch status filters above."
              action={
                <Link to={`${basePath}/properties/new`} className="btn">
                  + Add Property
                </Link>
              }
            />
          )}

          {items?.map((p) => (
            <div key={p.id} className="card stack-tight">
              <div className="row-between">
                <div>
                  <div className="row-actions" style={{ marginBottom: '0.25rem' }}>
                    <StatusBadge status={p.status} />
                    {p.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
                    {p.isReapproval && <span className="badge badge-pending">Re-approval</span>}
                    {p.isHiddenByConsent && (
                      <span className="badge badge-draft">Hidden (Consent Withdrawn)</span>
                    )}
                  </div>
                  <h3 style={{ marginBottom: '0.15rem' }}>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                  </h3>
                  <small className="text-muted">
                    {p.locality ? `${p.locality}, ` : ''}
                    {p.city} · {p.type} ·{' '}
                    <strong style={{ color: 'var(--primary-strong)' }}>
                      {formatPrice(p.price, p.listingType)}
                    </strong>
                    {p.area != null ? ` · ${Number(p.area).toLocaleString('en-IN')} sq ft` : ''}
                  </small>
                </div>
              </div>

              {p.rejectionReason && (
                <div className="alert alert-error">
                  <strong>Changes requested by Admin:</strong> {p.rejectionReason}
                </div>
              )}

              {p.expiresAt && p.status === PROPERTY_STATUS.LIVE && (
                <small className="text-muted">
                  15-day confirmation valid until:{' '}
                  <strong>{new Date(p.expiresAt).toLocaleDateString()}</strong>
                </small>
              )}

              <div className="row-actions" style={{ paddingTop: '0.25rem' }}>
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
                  {copiedSlug === p.shareSlug ? '✓ Link Copied' : 'Share Link'}
                </Button>

                {[PROPERTY_STATUS.LIVE, PROPERTY_STATUS.EXPIRED].includes(p.status) &&
                  !p.isHiddenByConsent && (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={busyId === p.id}
                      onClick={() => runListingAction(p.id, () => propertyApi.reconfirm(p.id))}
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
                    Put on Hold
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
                    Resume Live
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
                    Withdraw Consent &amp; Hide
                  </Button>
                )}
              </div>
            </div>
          ))}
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

      {/* 3. PLAN & UPGRADE */}
      {section === 'plan' && (
        <div className="stack">
          <div className="grid grid-2">
            <div className="card stack-tight">
              <div className="row-between">
                <h3>{PLANS.free.name}</h3>
                <strong>₹0</strong>
              </div>
              <ul>
                <li>
                  Up to <strong>{PLANS.free.maxActiveListings}</strong> active listings (pending,
                  live, on hold)
                </li>
                <li>Basic enquiry &amp; site visit inbox</li>
                <li>Standard search placement</li>
              </ul>
              {!isPremium && <span className="badge badge-approved">Current Plan</span>}
            </div>

            <div className="card stack-tight plan-card-premium">
              <div className="row-between">
                <h3>{PLANS.premium.name}</h3>
                <strong style={{ color: 'var(--primary-strong)' }}>
                  ₹{PLANS.premium.priceInr} / {PLANS.premium.durationDays} days
                </strong>
              </div>
              <ul>
                <li>Up to <strong>{PLANS.premium.maxActiveListings}</strong> active listings</li>
                <li><strong>&ldquo;Sponsored&rdquo;</strong> top placement priority</li>
                <li>Listing performance <strong>Analytics</strong></li>
                <li>Full <strong>CRM</strong> pipeline (Coming soon)</li>
                <li>
                  <strong>{PLANS.premium.maxLifetimeLayouts}</strong> plot layout request (max{' '}
                  <strong>{PLANS.premium.maxPlotsPerLayout}</strong> plots) once per account (Coming
                  soon)
                </li>
              </ul>
              {isPremium && (
                <span className="badge badge-sponsored">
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
                : 'Activate UniiHub Premium (30 Days)'
            }
            subtitle={
              isPremium
                ? 'Early renewal adds 30 days onto your current Premium expiry date.'
                : 'Unlock 25 active slots, Sponsored priority, and Seller Analytics immediately on payment capture.'
            }
            buttonLabel={isPremium ? 'Renew Early (+30 Days)' : undefined}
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
                  View Premium Plan
                </Button>
              }
            />
          ) : (
            <>
              <ErrorMessage error={analyticsErr} />
              {!analytics && !analyticsErr && <Loader text="Loading analytics…" />}
              {analytics && (
                <>
                  <div className="grid grid-4">
                    <div className="card stack-tight">
                      <small className="text-muted">Public Views</small>
                      <h2>{analytics.totals.totalViews}</h2>
                    </div>
                    <div className="card stack-tight">
                      <small className="text-muted">Shortlists</small>
                      <h2>{analytics.totals.totalShortlists}</h2>
                    </div>
                    <div className="card stack-tight">
                      <small className="text-muted">Enquiries</small>
                      <h2>{analytics.totals.totalEnquiries}</h2>
                    </div>
                    <div className="card stack-tight">
                      <small className="text-muted">Paid Unlocks</small>
                      <h2 style={{ color: 'var(--primary-strong)' }}>
                        {analytics.totals.totalUnlocks ?? 0}
                      </h2>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="table responsive-table">
                      <thead>
                        <tr>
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
                        {analytics.listings.map((row) => (
                          <tr key={row.id}>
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
