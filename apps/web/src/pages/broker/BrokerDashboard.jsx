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
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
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
    alert(`Copied shareable link: ${url}`);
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
          <h1>{roleTitle} dashboard</h1>
          <p className="text-muted">
            Hello {user.name}. Live listings must be reconfirmed every 15 days.
          </p>
        </div>
        <Link to={`${basePath}/properties/new`} className="btn">
          + Add property
        </Link>
      </div>

      {usage && (
        <div className="card stack-tight">
          <div className="row-between">
            <div>
              <strong>Current Plan: </strong>
              <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
                {usage.plan.name}
              </span>
              {isPremium && usage.subscription?.expiresAt && (
                <small className="text-muted">
                  {' '}
                  · Valid until {new Date(usage.subscription.expiresAt).toLocaleDateString()}
                </small>
              )}
            </div>
            <span>
              Active listings: <strong>{activeCount}</strong> / <strong>{maxActive}</strong>{' '}
              <small className="text-muted">(pending, live & on hold)</small>
            </span>
          </div>

          <div className="usage-meter">
            <div
              className={`usage-meter-fill ${activeCount >= maxActive ? 'usage-full' : ''}`}
              style={{ width: `${pct}%` }}
            />
          </div>

          {usage.subscription?.isExpired && (
            <div className="alert alert-info">
              Your Premium plan expired on{' '}
              {new Date(usage.subscription.expiresAt).toLocaleDateString()}. Existing listings
              remain active, Sponsored priority has been removed, and new active listings are
              blocked while above {maxActive}.
            </div>
          )}

          {!usage.subscription?.isExpired && activeCount >= maxActive && (
            <small className="text-muted">
              You have reached your active listing limit ({activeCount}/{maxActive}). You can still
              save drafts or mark sold/rented listings to free slots.
            </small>
          )}
        </div>
      )}

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${section === 'listings' ? 'active' : ''}`}
          onClick={() => setSection('listings')}
        >
          My Listings ({items?.length ?? 0})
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
          className={`tab-btn ${section === 'plan' ? 'active' : ''}`}
          onClick={() => setSection('plan')}
        >
          Plan & Usage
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
          className={`tab-btn ${section === 'plotmap' ? 'active' : ''}`}
          onClick={() => setSection('plotmap')}
        >
          Plot Map <span className="badge badge-draft">Coming soon</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'crm' ? 'active' : ''}`}
          onClick={() => setSection('crm')}
        >
          CRM <span className="badge badge-draft">Coming soon</span>
        </button>
        <button
          type="button"
          className={`tab-btn ${section === 'payments' ? 'active' : ''}`}
          onClick={() => setSection('payments')}
        >
          Payments & Receipts
        </button>
      </div>

      <ErrorMessage error={error} />

      {section === 'listings' && (
        <div className="stack">
          <div className="chip-group">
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

          {!items && !error && <Loader />}
          {items?.length === 0 && <p>No listings in this view.</p>}

          {items?.map((p) => (
            <div key={p.id} className="card stack-tight">
              <div className="row-between">
                <div>
                  <h3>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>{' '}
                    {p.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
                  </h3>
                  <small className="text-muted">
                    {p.locality ? `${p.locality}, ` : ''}
                    {p.city} · {p.type} · {formatPrice(p.price, p.listingType)}
                  </small>
                </div>
                <StatusBadge status={p.status} />
              </div>

              {p.rejectionReason && (
                <div className="alert alert-error">
                  <strong>Rejected:</strong> {p.rejectionReason}
                </div>
              )}
              {p.expiresAt && p.status === PROPERTY_STATUS.LIVE && (
                <small className="text-muted">
                  Reconfirm before: {new Date(p.expiresAt).toLocaleDateString()}
                </small>
              )}

              <div className="row-actions">
                <Link
                  to={`${basePath}/properties/${p.id}/edit`}
                  className="btn btn-sm btn-outline"
                >
                  Edit
                </Link>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => copyShare(p.shareSlug)}
                >
                  Share link
                </button>

                {[PROPERTY_STATUS.LIVE, PROPERTY_STATUS.EXPIRED].includes(p.status) &&
                  !p.isHiddenByConsent && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
                      disabled={busyId === p.id}
                      onClick={() => runListingAction(p.id, () => propertyApi.reconfirm(p.id))}
                    >
                      Reconfirm 15d
                    </button>
                  )}

                {p.status === PROPERTY_STATUS.LIVE && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    disabled={busyId === p.id}
                    onClick={() =>
                      runListingAction(p.id, () =>
                        propertyApi.changeSellerStatus(p.id, PROPERTY_STATUS.ON_HOLD),
                      )
                    }
                  >
                    Put on hold
                  </button>
                )}

                {p.status === PROPERTY_STATUS.ON_HOLD && !p.isHiddenByConsent && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    disabled={busyId === p.id}
                    onClick={() =>
                      runListingAction(p.id, () =>
                        propertyApi.changeSellerStatus(p.id, PROPERTY_STATUS.LIVE),
                      )
                    }
                  >
                    Resume live
                  </button>
                )}

                {[PROPERTY_STATUS.LIVE, PROPERTY_STATUS.ON_HOLD].includes(p.status) && (
                  <button
                    type="button"
                    className="btn btn-sm btn-success"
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
                    Mark {p.listingType === 'rent' ? 'rented' : 'sold'}
                  </button>
                )}

                {p.sellerConsent?.accepted && !p.isHiddenByConsent && (
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={busyId === p.id}
                    onClick={() =>
                      runListingAction(p.id, () => propertyApi.withdrawConsent(p.id))
                    }
                  >
                    Withdraw consent & hide
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {section === 'enquiries' && (
        <div className="stack">
          {!leads && <Loader />}
          {leads?.length === 0 && <p>No enquiries received yet.</p>}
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
                  {l.contactUnlocked && <span className="badge badge-approved">Paid Unlock</span>}
                  <span className="badge badge-pending">
                    {l.kind === 'site_visit' ? `Visit: ${l.visitStatus}` : l.stage}
                  </span>
                </div>
              </div>
              <p>{l.message}</p>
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
                  placeholder="Reply (no phone numbers, emails, or links)"
                  value={replyText[l.id] || ''}
                  onChange={(e) => setReplyText({ ...replyText, [l.id]: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={busyId === l.id}
                  onClick={() => respondLead(l.id)}
                >
                  Send reply
                </button>
              </div>
              {l.kind === 'site_visit' && (
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn btn-sm btn-success"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'confirmed')}
                  >
                    Confirm visit
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'completed')}
                  >
                    Mark completed
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    disabled={busyId === l.id}
                    onClick={() => respondLead(l.id, 'declined')}
                  >
                    Decline
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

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
                <li>Basic enquiry & site visit list</li>
                <li>Standard search placement</li>
              </ul>
              {!isPremium && <span className="badge badge-approved">Active plan</span>}
            </div>

            <div className="card stack-tight plan-card-premium">
              <div className="row-between">
                <h3>{PLANS.premium.name}</h3>
                <strong>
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
                ? 'Early renewal stacks 30 additional days onto your current Premium expiry date.'
                : 'Unlock 25 active listings, Sponsored priority, and Seller Analytics immediately after captured payment.'
            }
            buttonLabel={isPremium ? 'Renew Early (+30 Days)' : undefined}
            onCompleted={() => loadListingsAndUsage()}
          />
        </div>
      )}

      {section === 'analytics' && (
        <div className="stack">
          {!isPremium ? (
            <div className="card">
              <h3>Premium Seller Analytics</h3>
              <p className="text-muted">
                Upgrade to Premium (₹{PLANS.premium.priceInr} for {PLANS.premium.durationDays} days)
                to unlock per-listing views, shortlists, enquiries, and site visit conversion stats.
              </p>
            </div>
          ) : (
            <>
              <ErrorMessage error={analyticsErr} />
              {!analytics && !analyticsErr && <Loader />}
              {analytics && (
                <>
                  <div className="grid grid-4">
                    <div className="card">
                      <small className="text-muted">Public Views</small>
                      <h2>{analytics.totals.totalViews}</h2>
                    </div>
                    <div className="card">
                      <small className="text-muted">Shortlists</small>
                      <h2>{analytics.totals.totalShortlists}</h2>
                    </div>
                    <div className="card">
                      <small className="text-muted">Enquiries</small>
                      <h2>{analytics.totals.totalEnquiries}</h2>
                    </div>
                    <div className="card">
                      <small className="text-muted">Site Visit Requests</small>
                      <h2>{analytics.totals.totalSiteVisits}</h2>
                    </div>
                    <div className="card">
                      <small className="text-muted">Paid Contact Unlocks</small>
                      <h2>{analytics.totals.totalUnlocks ?? 0}</h2>
                    </div>
                  </div>

                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th>Listing</th>
                          <th>Status</th>
                          <th>Views</th>
                          <th>Shortlists</th>
                          <th>Enquiries</th>
                          <th>Site Visits</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.listings.map((row) => (
                          <tr key={row.id}>
                            <td>
                              <Link to={`/properties/${row.id}`}>{row.title}</Link>{' '}
                              {row.isSponsored && (
                                <span className="badge badge-sponsored">Sponsored</span>
                              )}
                            </td>
                            <td>
                              <StatusBadge status={row.status} />
                            </td>
                            <td>{row.views}</td>
                            <td>{row.shortlists}</td>
                            <td>{row.enquiries}</td>
                            <td>{row.siteVisits}</td>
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
          <p>
            <strong>Your account eligibility:</strong>{' '}
            {usage?.features?.layoutUsedAt
              ? `Already used on ${new Date(usage.features.layoutUsedAt).toLocaleDateString()}`
              : isPremium
                ? '1 layout request available (feature launching in Plot Map phase)'
                : 'Requires an active Premium plan'}
          </p>
        </div>
      )}

      {section === 'crm' && (
        <div className="card stack-tight">
          <div className="row-between">
            <h3>Seller CRM Workspace</h3>
            <span className="badge badge-pending">Coming soon</span>
          </div>
          <p className="text-muted">
            Manage lead pipeline stages, follow-up notes, reminders, visit calendar, and unlocked
            Call / WhatsApp actions.
          </p>
          <p>
            <strong>Your CRM access:</strong>{' '}
            {isPremium
              ? 'Included with your active Premium plan (workspace launching in CRM phase)'
              : 'Requires an active Premium plan (use the Enquiries tab for your Free enquiry list)'}
          </p>
        </div>
      )}

      {section === 'payments' && <PaymentHistoryPanel />}
    </div>
  );
}
