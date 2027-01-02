import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ADMIN_ROLES,
  MAX_PLOTS_PER_LAYOUT,
  MODERATION_STATUS,
  PLANS,
  PLAN_TIERS,
  PROPERTY_STATUS,
  REPORT_STATUS,
  ROLES,
  VERIFICATION_STATUS,
  hasAdminScope,
  isPremiumPlanActive,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { openPrivateFileUrl, resolveApiUrl } from '../../lib/apiClient.js';
import {
  adminDashboardApi,
  adminUsersApi,
  auditApi,
  filesApi,
  paymentsApi,
  plansApi,
  verificationApi,
} from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { IconCreditCard, IconHome, IconShield, IconUsers } from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import {
  AdminPlotMapPanel,
  StatusBadge,
  formatPrice,
  propertyApi,
} from '../../modules/property/index.js';
import { AdminFinanceAnalyticsPanel } from './AdminFinanceAnalyticsPanel.jsx';
import {
  AdminSettingsServicesPanel,
  AdminStaffGovernancePanel,
  AdminSupportTicketsPanel,
} from './AdminGovernancePanel.jsx';
import { AdminPlansConfigPanel, AdminPromotionsPanel } from './AdminPlansPromotionsPanel.jsx';
import { AdminProvidersPanel, AdminUsersPanel } from './AdminUsersProvidersPanel.jsx';

function defaultThirtyDaysIsoDate() {
  const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export default function AdminDashboard() {
  const { user } = useAuth();
  const { section: routeSection } = useParams();
  const tab = routeSection || 'overview';
  const [overview, setOverview] = useState(null);
  const [allProperties, setAllProperties] = useState(null);
  const [staff, setStaff] = useState(null);
  const [providers, setProviders] = useState(null);
  const [planConfigs, setPlanConfigs] = useState(null);
  const [promotions, setPromotions] = useState(null);
  const [tickets, setTickets] = useState(null);
  const [financeSummary, setFinanceSummary] = useState(null);
  const [servicesList, setServicesList] = useState(null);
  const [queue, setQueue] = useState(null);
  const [identityQueue, setIdentityQueue] = useState(null);
  const [users, setUsers] = useState(null);
  const [sellers, setSellers] = useState(null);
  const [payments, setPayments] = useState(null);
  const [onlyFlaggedRefunds, setOnlyFlaggedRefunds] = useState(false);
  const [duplicates, setDuplicates] = useState(null);
  const [reports, setReports] = useState(null);
  const [logs, setLogs] = useState(null);
  const [rejectNotes, setRejectNotes] = useState({});
  const [planDates, setPlanDates] = useState({});
  const [planNotes, setPlanNotes] = useState({});
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busyId, setBusyId] = useState('');

  const canOps = hasAdminScope(user, 'operations');
  const canFinance = hasAdminScope(user, 'finance');
  const canSupport = hasAdminScope(user, 'support');
  const canSuper = hasAdminScope(user, 'super_admin');

  const loadAll = useCallback(() => {
    setError(null);
    Promise.all([
      adminDashboardApi.overview(),
      canOps ? propertyApi.adminListQueue('pending') : Promise.resolve(null),
      canOps ? verificationApi.adminListIdentity('pending') : Promise.resolve(null),
      canOps ? adminUsersApi.list() : Promise.resolve(null),
      canFinance ? plansApi.adminListSellers() : Promise.resolve(null),
      canFinance
        ? paymentsApi.adminListOrders(onlyFlaggedRefunds ? { refundFlagged: 'true' } : {})
        : Promise.resolve(null),
      canOps ? propertyApi.adminListDuplicates() : Promise.resolve(null),
      canSupport ? propertyApi.adminListReports('open') : Promise.resolve(null),
      auditApi.list({ limit: 80 }),
      canSuper ? adminDashboardApi.listStaff() : Promise.resolve(null),
      canOps ? adminDashboardApi.listProviders() : Promise.resolve(null),
      canFinance ? adminDashboardApi.listPlans() : Promise.resolve(null),
      adminDashboardApi.listPromotions(),
      canSupport ? adminDashboardApi.listTickets() : Promise.resolve(null),
      canFinance ? adminDashboardApi.financeSummary() : Promise.resolve(null),
      adminDashboardApi.listServices(),
    ])
      .then(([ov, q, idQ, u, sel, pay, dup, rep, aud, st, prov, pCfg, promo, tkt, fin, svcs]) => {
        setOverview(ov);
        setQueue(q);
        setIdentityQueue(idQ);
        setUsers(u);
        setSellers(sel);
        setPayments(pay);
        setDuplicates(dup);
        setReports(rep);
        setLogs(aud);
        setStaff(st);
        setProviders(prov);
        setPlanConfigs(pCfg);
        setPromotions(promo);
        setTickets(tkt);
        setFinanceSummary(fin);
        setServicesList(svcs);
      })
      .catch(setError);
  }, [onlyFlaggedRefunds, canOps, canFinance, canSupport, canSuper]);

  useEffect(loadAll, [loadAll]);

  useEffect(() => {
    setInfo('');
    setError(null);
  }, [tab]);

  useEffect(() => {
    if (tab !== 'properties' || !canOps) return;
    propertyApi.adminListQueue('all').then(setAllProperties).catch(setError);
  }, [tab, canOps]);

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      await openPrivateFileUrl(link.url);
    } catch (err) {
      setError(err);
    }
  };

  const runAction = async (key, fn, message = '') => {
    setBusyId(key);
    setError(null);
    setInfo('');
    try {
      await fn();
      if (message) setInfo(message);
      loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusyId('');
    }
  };

  const SECTION_TITLES = {
    overview: 'Admin Control Center',
    users: 'All Users',
    owners: 'Property Owners',
    brokers: 'Verified Brokers',
    landlords: 'Rental Providers / Landlords',
    buyers: 'Buyers',
    tenants: 'Tenants',
    properties: 'All Properties',
    listings: 'Pending Approvals',
    reports: 'Reports & Complaints',
    plotmaps: 'Plot Layouts',
    plans: 'Plans & Subscriptions',
    promotions: 'Promotions',
    payments: 'Payments & Refunds',
    analytics: 'Revenue Analytics',
    staff: 'Admin Staff & Permissions',
    tickets: 'Support Tickets',
    audit: 'Activity Logs',
    settings: 'Platform Settings',
    services: 'Service Registry',
  };

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{SECTION_TITLES[tab] || 'Central UniiHub Admin Dashboard'}</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Property operations, verification, finance, support, and platform governance.
          </p>
        </div>
        {canOps && (
          <Button
            variant="outline"
            size="sm"
            type="button"
            disabled={busyId === 'sweep'}
            onClick={() =>
              runAction('sweep', async () => {
                const res = await propertyApi.adminExpireSweep();
                setInfo(`15-day expiry sweep complete (${res.expiredCount} expired).`);
              })
            }
          >
            Run 15-Day Expiry Sweep
          </Button>
        )}
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!overview && !error && <Loader cards={2} text="Loading admin statistics…" />}

      {tab === 'overview' && overview && (() => {
        const totalProps = Math.max(1, overview.propertyStatistics.totalProperties);
        const totalProvs = Math.max(
          1,
          overview.providerStatistics.totalBrokers + overview.providerStatistics.totalOwners,
        );
        const totalSubs = Math.max(
          1,
          overview.businessStatistics.activeFreeSubscriptions +
            overview.businessStatistics.activePremiumSubscriptions,
        );
        const grossPlusRefund = Math.max(
          1,
          overview.businessStatistics.totalSuccessfulCollectionsInr,
        );
        return (
            <div className="stack">
              {/* Executive Hero KPI Row */}
              <div className="admin-hero-kpi-grid">
                <div className="admin-hero-kpi">
                  <div className="admin-hero-kpi-top">
                    <span className="admin-hero-kpi-label">Total Users</span>
                    <span className="admin-hero-kpi-icon"><IconUsers size={18} /></span>
                  </div>
                  <div className="admin-hero-kpi-value">
                    {overview.userStatistics.totalUsers.toLocaleString('en-IN')}
                  </div>
                  <div className="admin-hero-kpi-sub">
                    <strong>{overview.userStatistics.newRegistrations}</strong> new in last 7 days ·{' '}
                    {overview.userStatistics.activeUsers} active
                  </div>
                </div>

                <div className="admin-hero-kpi">
                  <div className="admin-hero-kpi-top">
                    <span className="admin-hero-kpi-label">Verified Providers</span>
                    <span className="admin-hero-kpi-icon"><IconShield size={18} /></span>
                  </div>
                  <div className="admin-hero-kpi-value">
                    {overview.providerStatistics.verifiedProviders.toLocaleString('en-IN')}
                  </div>
                  <div className="admin-hero-kpi-sub">
                    <strong>{overview.providerStatistics.pendingVerification}</strong> pending KYC ·{' '}
                    {overview.providerStatistics.totalBrokers} brokers
                  </div>
                </div>

                <div className="admin-hero-kpi">
                  <div className="admin-hero-kpi-top">
                    <span className="admin-hero-kpi-label">Active Listings</span>
                    <span className="admin-hero-kpi-icon"><IconHome size={18} /></span>
                  </div>
                  <div className="admin-hero-kpi-value">
                    {overview.propertyStatistics.activeListings.toLocaleString('en-IN')}
                  </div>
                  <div className="admin-hero-kpi-sub">
                    <strong>{overview.propertyStatistics.pendingApprovals}</strong> awaiting approval ·{' '}
                    {overview.propertyStatistics.projectsAndLayouts} layouts
                  </div>
                </div>

                <div className="admin-hero-kpi">
                  <div className="admin-hero-kpi-top">
                    <span className="admin-hero-kpi-label">Total Collections</span>
                    <span className="admin-hero-kpi-icon"><IconCreditCard size={18} /></span>
                  </div>
                  <div className="admin-hero-kpi-value">
                    ₹{overview.businessStatistics.totalSuccessfulCollectionsInr.toLocaleString('en-IN')}
                  </div>
                  <div className="admin-hero-kpi-sub">
                    <strong>{overview.businessStatistics.activePremiumSubscriptions}</strong> premium plans ·{' '}
                    {overview.businessStatistics.refundsCount} refunds
                  </div>
                </div>
              </div>

              {/* Platform Distribution & Health Visuals */}
              <div className="grid grid-2">
                <div className="card stack-tight">
                  <div className="row-between">
                    <h3 style={{ margin: 0 }}>Listing &amp; Moderation Breakdown</h3>
                    <span className="badge badge-draft">
                      {overview.propertyStatistics.totalProperties} Total
                    </span>
                  </div>
                  <div className="admin-bar-list">
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Active / Live Listings</span>
                        <strong>{overview.propertyStatistics.activeListings}</strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-success"
                          style={{
                            width: `${Math.min(100, Math.round((overview.propertyStatistics.activeListings / totalProps) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Pending Approvals</span>
                        <strong>{overview.propertyStatistics.pendingApprovals}</strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill"
                          style={{
                            width: `${Math.min(100, Math.round((overview.propertyStatistics.pendingApprovals / totalProps) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Rejected Listings</span>
                        <strong>{overview.propertyStatistics.rejectedListings}</strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-danger"
                          style={{
                            width: `${Math.min(100, Math.round((overview.propertyStatistics.rejectedListings / totalProps) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Buy vs Rent Mix</span>
                        <strong>
                          {overview.propertyStatistics.buyListings} /{' '}
                          {overview.propertyStatistics.rentListings}
                        </strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-dark"
                          style={{
                            width: `${Math.min(
                              100,
                              Math.round(
                                (overview.propertyStatistics.buyListings /
                                  Math.max(
                                    1,
                                    overview.propertyStatistics.buyListings +
                                      overview.propertyStatistics.rentListings,
                                  )) *
                                  100,
                              ),
                            )}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="card stack-tight">
                  <div className="row-between">
                    <h3 style={{ margin: 0 }}>Verification &amp; Subscription Mix</h3>
                    <span className="badge badge-approved">Property Active</span>
                  </div>
                  <div className="admin-bar-list">
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Verified Providers</span>
                        <strong>
                          {overview.providerStatistics.verifiedProviders} /{' '}
                          {overview.providerStatistics.totalBrokers +
                            overview.providerStatistics.totalOwners}
                        </strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-success"
                          style={{
                            width: `${Math.min(100, Math.round((overview.providerStatistics.verifiedProviders / totalProvs) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Pending KYC Reviews</span>
                        <strong>{overview.providerStatistics.pendingVerification}</strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill"
                          style={{
                            width: `${Math.min(100, Math.round((overview.providerStatistics.pendingVerification / totalProvs) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Premium vs Free Subscriptions</span>
                        <strong>
                          {overview.businessStatistics.activePremiumSubscriptions} /{' '}
                          {overview.businessStatistics.activeFreeSubscriptions}
                        </strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-dark"
                          style={{
                            width: `${Math.min(100, Math.round((overview.businessStatistics.activePremiumSubscriptions / totalSubs) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                    <div className="admin-bar-row">
                      <div className="admin-bar-meta">
                        <span>Refunds vs Collections</span>
                        <strong>
                          ₹{overview.businessStatistics.totalRefundedInr.toLocaleString('en-IN')}
                        </strong>
                      </div>
                      <div className="admin-bar-track">
                        <div
                          className="admin-bar-fill is-danger"
                          style={{
                            width: `${Math.min(100, Math.round((overview.businessStatistics.totalRefundedInr / grossPlusRefund) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Service-Ready Architecture Banner */}
              <div className="card stack-tight">
                <div className="row-between">
                  <h3 style={{ margin: 0 }}>Platform Services</h3>
                  <span className="badge badge-approved">Property Active</span>
                </div>
                <div className="admin-stat-grid">
                  {overview.services.map((svc) => (
                    <div key={svc.key} className="admin-stat-box">
                      <small>{svc.name}</small>
                      <strong style={{ fontSize: '1rem' }}>
                        {svc.status === 'active' ? 'Active' : 'Planned (Future)'}
                      </strong>
                      {svc.status === 'active' && (
                        <small style={{ textTransform: 'none' }}>
                          {svc.activeListings} live · {svc.projectsAndLayouts} layouts
                        </small>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {/* User Statistics */}
              <div className="stack-tight">
                <h3 className="admin-section-title">User Statistics</h3>
                <div className="admin-stat-grid">
                  <div className="admin-stat-box">
                    <small>Total Users</small>
                    <strong>{overview.userStatistics.totalUsers}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Active Users</small>
                    <strong>{overview.userStatistics.activeUsers}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Suspended Users</small>
                    <strong>{overview.userStatistics.suspendedUsers}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>New Registrations (7d)</small>
                    <strong>{overview.userStatistics.newRegistrations}</strong>
                  </div>
                </div>
              </div>

              {/* Provider Statistics */}
              <div className="stack-tight">
                <h3 className="admin-section-title">Provider Statistics (Brokers &amp; Owners)</h3>
                <div className="admin-stat-grid">
                  <div className="admin-stat-box">
                    <small>Total Brokers</small>
                    <strong>{overview.providerStatistics.totalBrokers}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Total Owners</small>
                    <strong>{overview.providerStatistics.totalOwners}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Verified Providers</small>
                    <strong>{overview.providerStatistics.verifiedProviders}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Pending Verification</small>
                    <strong>{overview.providerStatistics.pendingVerification}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Rejected / Suspended</small>
                    <strong>{overview.providerStatistics.rejectedOrSuspendedProviders}</strong>
                  </div>
                </div>
              </div>

              {/* Property Statistics */}
              <div className="stack-tight">
                <h3 className="admin-section-title">Property Statistics</h3>
                <div className="admin-stat-grid">
                  <div className="admin-stat-box">
                    <small>Total Properties</small>
                    <strong>{overview.propertyStatistics.totalProperties}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Active Listings</small>
                    <strong>{overview.propertyStatistics.activeListings}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Pending Approvals</small>
                    <strong>{overview.propertyStatistics.pendingApprovals}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Rejected Listings</small>
                    <strong>{overview.propertyStatistics.rejectedListings}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Buy / Rent</small>
                    <strong>
                      {overview.propertyStatistics.buyListings} /{' '}
                      {overview.propertyStatistics.rentListings}
                    </strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Projects &amp; Layouts</small>
                    <strong>{overview.propertyStatistics.projectsAndLayouts}</strong>
                  </div>
                </div>
              </div>

              {/* Business Statistics */}
              <div className="stack-tight">
                <h3 className="admin-section-title">Business &amp; Payment Statistics</h3>
                <div className="admin-stat-grid">
                  <div className="admin-stat-box">
                    <small>Active Free Plans</small>
                    <strong>{overview.businessStatistics.activeFreeSubscriptions}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Active Premium Plans</small>
                    <strong>{overview.businessStatistics.activePremiumSubscriptions}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Contact Unlocks</small>
                    <strong>{overview.businessStatistics.contactUnlockTransactions}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Subscriptions Paid</small>
                    <strong>{overview.businessStatistics.subscriptionTransactions}</strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Total Collections</small>
                    <strong>
                      ₹{overview.businessStatistics.totalSuccessfulCollectionsInr.toLocaleString('en-IN')}
                    </strong>
                  </div>
                  <div className="admin-stat-box">
                    <small>Refunds ({overview.businessStatistics.refundsCount})</small>
                    <strong>
                      ₹{overview.businessStatistics.totalRefundedInr.toLocaleString('en-IN')}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Recent Activity Feeds */}
              <div className="grid grid-2">
                <div className="card stack-tight">
                  <h3 style={{ margin: 0 }}>Recent Registrations</h3>
                  {overview.recentActivity.recentRegistrations.length === 0 ? (
                    <p className="text-muted">No users yet.</p>
                  ) : (
                    overview.recentActivity.recentRegistrations.map((u) => (
                      <div key={u._id} className="admin-feed-row">
                        <span>
                          <strong>{u.name}</strong> <small className="text-muted">({u.roles.join(', ')})</small>
                        </span>
                        <small className="text-muted">{new Date(u.createdAt).toLocaleDateString()}</small>
                      </div>
                    ))
                  )}
                </div>

                <div className="card stack-tight">
                  <h3 style={{ margin: 0 }}>Recent Property Submissions</h3>
                  {overview.recentActivity.recentPropertySubmissions.length === 0 ? (
                    <p className="text-muted">No properties yet.</p>
                  ) : (
                    overview.recentActivity.recentPropertySubmissions.map((p) => (
                      <div key={p._id} className="admin-feed-row">
                        <span>
                          <strong>{p.title}</strong> <small className="text-muted">({p.city})</small>
                        </span>
                        <StatusBadge status={p.status} />
                      </div>
                    ))
                  )}
                </div>

                <div className="card stack-tight">
                  <h3 style={{ margin: 0 }}>Recent Provider Verifications</h3>
                  {overview.recentActivity.recentProviderVerifications.length === 0 ? (
                    <p className="text-muted">No verification submissions yet.</p>
                  ) : (
                    overview.recentActivity.recentProviderVerifications.map((v) => (
                      <div key={v._id} className="admin-feed-row">
                        <span>
                          <strong>{v.name}</strong> <small className="text-muted">({v.email})</small>
                        </span>
                        <span className="badge badge-pending">{v.identityVerification?.status}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="card stack-tight">
                  <h3 style={{ margin: 0 }}>Recent Admin Activity</h3>
                  {overview.recentActivity.recentAdminActivities.length === 0 ? (
                    <p className="text-muted">No audit entries yet.</p>
                  ) : (
                    overview.recentActivity.recentAdminActivities.slice(0, 5).map((a) => (
                      <div key={a._id} className="admin-feed-row">
                        <span>
                          <code>{a.action}</code> · {a.summary}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
        );
      })()}

          {tab === 'limits' && (
            <AdminPlansConfigPanel planConfigs={planConfigs} runAction={runAction} busyId={busyId} />
          )}

          {tab === 'promotions' && (
            <AdminPromotionsPanel promotions={promotions} runAction={runAction} busyId={busyId} />
          )}

          {tab === 'staff' && canSuper && (
            <AdminStaffGovernancePanel staff={staff} runAction={runAction} busyId={busyId} />
          )}

          {tab === 'tickets' && canSupport && (
            <AdminSupportTicketsPanel tickets={tickets} runAction={runAction} busyId={busyId} />
          )}

          {tab === 'analytics' && overview && (
            <AdminFinanceAnalyticsPanel
              overview={overview}
              financeSummary={financeSummary}
              setFinanceSummary={setFinanceSummary}
            />
          )}

          {(tab === 'settings' || tab === 'services') && overview && (
            <AdminSettingsServicesPanel
              settings={overview.platformStatus?.settings}
              services={servicesList || overview.services}
              integrations={overview.platformStatus?.integrations}
              canSuper={canSuper}
              runAction={runAction}
            />
          )}

      {tab === 'properties' && (
        <div className="stack">
          {!allProperties ? (
            <Loader cards={2} text="Loading all properties…" />
          ) : allProperties.length === 0 ? (
            <EmptyState title="No properties in database" />
          ) : (
            <div className="table-panel">
              <div className="table-toolbar">
                <strong>All Properties</strong>
                <small className="text-muted">{allProperties.length} listings</small>
              </div>
              <div className="table-wrap">
                <table className="table responsive-table">
                  <thead>
                    <tr>
                      <th>Title</th>
                      <th>Locality / City</th>
                      <th>Type</th>
                      <th>Price</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {allProperties.map((p) => (
                      <tr key={p.id}>
                        <td data-label="Title"><strong>{p.title}</strong></td>
                        <td data-label="Location">{p.locality}, {p.city}</td>
                        <td data-label="Type">{p.type} · {p.listingType}</td>
                        <td data-label="Price">{formatPrice(p.price, p.listingType)}</td>
                        <td data-label="Status"><StatusBadge status={p.status} /></td>
                        <td data-label="Action">
                          <Link to={`/properties/${p.id}`} className="btn btn-sm btn-outline">View</Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'listings' && queue && (
        <div className="stack">
          {queue.length === 0 && (
            <EmptyState
              title="All caught up"
              description="No pending listings waiting for moderation."
            />
          )}
          {queue.map((p) => (
            <div key={p.id} className="card stack-tight">
              <div className="row-between">
                <div>
                  <div className="row-actions" style={{ marginBottom: '0.25rem' }}>
                    <StatusBadge status={p.status} />
                    {p.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}
                    {p.isReapproval && <span className="badge badge-pending">Re-approval</span>}
                    {p.duplicateFlagged && (
                      <span className="badge badge-pending">Potential Duplicate</span>
                    )}
                  </div>
                  <h3>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
                  </h3>
                  <small className="text-muted">
                    {p.type} · {p.listingType} · {p.locality}, {p.city} ·{' '}
                    <strong>{formatPrice(p.price, p.listingType)}</strong>
                  </small>
                </div>
              </div>

              <p className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                Exact address: <strong>{p.exactAddress}</strong> · Seller: {p.sellerAccount?.name} (
                {p.sellerAccount?.email}, +91 {p.sellerAccount?.phone || 'N/A'}) · Consent:{' '}
                {p.sellerConsent?.accepted
                  ? `Recorded (${p.sellerConsent.termsVersion})`
                  : 'Missing'}
              </p>

              {p.changedFields?.length > 0 && (
                <div className="alert alert-info">
                  Changed fields requiring re-approval: <strong>{p.changedFields.join(', ')}</strong>
                </div>
              )}

              <div className="row-actions" style={{ flexWrap: 'wrap', alignItems: 'center' }}>
                {p.photos?.map((ph) => (
                  <div
                    key={ph.id}
                    className="card-subtle stack-tight"
                    style={{ padding: '0.35rem', width: '132px' }}
                  >
                    <a href={resolveApiUrl(ph.url)} target="_blank" rel="noopener noreferrer">
                      <img
                        src={resolveApiUrl(ph.url)}
                        alt={ph.originalName}
                        loading="lazy"
                        style={{
                          width: '100%',
                          height: '76px',
                          objectFit: 'cover',
                          borderRadius: '6px',
                          display: 'block',
                        }}
                      />
                    </a>
                    <small
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        fontSize: '0.68rem',
                      }}
                      title={ph.originalName}
                    >
                      {ph.originalName} ({ph.moderationStatus})
                    </small>
                    {ph.moderationStatus !== MODERATION_STATUS.REJECTED && (
                      <button
                        type="button"
                        className="link-btn"
                        style={{ fontSize: '0.7rem', alignSelf: 'flex-start' }}
                        onClick={() =>
                          runAction(ph.id, () =>
                            filesApi.moderate(ph.id, MODERATION_STATUS.REJECTED, 'Rejected photo'),
                          )
                        }
                      >
                        Reject Photo
                      </button>
                    )}
                  </div>
                ))}
                {p.brochure && (
                  <span className="chip">
                    <a href={resolveApiUrl(p.brochure.url)} target="_blank" rel="noopener noreferrer">
                      Brochure: {p.brochure.originalName}
                    </a>
                  </span>
                )}
                {p.ownershipDocs?.map((doc) => (
                  <Button
                    key={doc.id}
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => openPrivateDoc(doc.id)}
                  >
                    Private Ownership Doc: {doc.originalName}
                  </Button>
                ))}
              </div>

              <div className="row-actions">
                <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                  Docs check: <strong>{p.verification?.documents?.status || 'none'}</strong>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(`${p.id}-doc`, () =>
                      propertyApi.adminVerifyCheck(p.id, {
                        checkType: 'documents',
                        status: VERIFICATION_STATUS.VERIFIED,
                      }),
                    )
                  }
                >
                  ✓ Verify Docs
                </Button>
                <span className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                  Site visit: <strong>{p.verification?.siteVisit?.status || 'none'}</strong>
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(`${p.id}-site`, () =>
                      propertyApi.adminVerifyCheck(p.id, {
                        checkType: 'siteVisit',
                        status: VERIFICATION_STATUS.VERIFIED,
                      }),
                    )
                  }
                >
                  ✓ Verify Site Visit
                </Button>
              </div>

              <div className="otp-row">
                <input
                  aria-label="Rejection reason"
                  placeholder="Rejection reason (required if rejecting)"
                  value={rejectNotes[p.id] || ''}
                  onChange={(e) => setRejectNotes({ ...rejectNotes, [p.id]: e.target.value })}
                />
                <Button
                  variant="success"
                  size="sm"
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminDecide(p.id, { status: PROPERTY_STATUS.LIVE }),
                    )
                  }
                >
                  Approve Live
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  type="button"
                  disabled={busyId === p.id}
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminDecide(p.id, {
                        status: PROPERTY_STATUS.REJECTED,
                        reason: rejectNotes[p.id] || '',
                      }),
                    )
                  }
                >
                  Reject
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'plotmaps' && <AdminPlotMapPanel />}

      {(tab === 'verifications' || tab === 'owners' || tab === 'brokers' || tab === 'landlords') && (
        <AdminProvidersPanel
          providers={
            tab === 'owners'
              ? (providers || []).filter(
                  (p) => p.roles?.includes(ROLES.OWNER) && p.preferences?.owner?.providerMode !== 'rent',
                )
              : tab === 'brokers'
                ? (providers || []).filter((p) => p.roles?.includes(ROLES.BROKER))
                : tab === 'landlords'
                  ? (providers || []).filter(
                      (p) =>
                        p.roles?.includes(ROLES.OWNER) && p.preferences?.owner?.providerMode === 'rent',
                    )
                  : providers
          }
          identityQueue={identityQueue}
          openPrivateDoc={openPrivateDoc}
          rejectNotes={rejectNotes}
          setRejectNotes={setRejectNotes}
          runAction={runAction}
          busyId={busyId}
        />
      )}

      {tab === 'plans' && (
        <div className="stack">
          <AdminPlansConfigPanel planConfigs={planConfigs} runAction={runAction} busyId={busyId} />
          {sellers && (
        <div className="stack">
          <div className="card-subtle">
            <strong>Shared Plan Config (Owners &amp; Brokers):</strong> Free ={' '}
            {PLANS.free.maxActiveListings} active listings · Premium = ₹{PLANS.premium.priceInr} /{' '}
            {PLANS.premium.durationDays}d, {PLANS.premium.maxActiveListings} active listings,
            Sponsored priority, Analytics, CRM, {PLANS.premium.maxLifetimeLayouts} layout (max{' '}
            {PLANS.premium.maxPlotsPerLayout} plots) once/account.
          </div>

          {sellers.length === 0 && <EmptyState title="No owner or broker accounts yet" />}
          {sellers.map((s) => {
            const activePrem = isPremiumPlanActive(s.plan);
            const expiredPrem = s.plan?.tier === PLAN_TIERS.PREMIUM && !activePrem;
            const dateVal = planDates[s.id] || defaultThirtyDaysIsoDate();

            return (
              <div key={s.id} className="card stack-tight">
                <div className="row-between">
                  <div>
                    <strong>{s.name}</strong> ({s.email} · {s.roles.join(', ')})
                  </div>
                  <div>
                    {activePrem ? (
                      <span className="badge badge-sponsored">
                        Premium until {new Date(s.plan.expiresAt).toLocaleDateString()}
                      </span>
                    ) : expiredPrem ? (
                      <span className="badge badge-draft">
                        Expired ({new Date(s.plan.expiresAt).toLocaleDateString()}) → Free
                      </span>
                    ) : (
                      <span className="badge badge-draft">Free</span>
                    )}
                  </div>
                </div>

                <div className="filters-grid">
                  <input
                    type="date"
                    aria-label="Premium expiry date"
                    value={dateVal}
                    onChange={(e) => setPlanDates({ ...planDates, [s.id]: e.target.value })}
                  />
                  <input
                    aria-label="Admin plan note"
                    placeholder="Admin note (optional)"
                    value={planNotes[s.id] || ''}
                    onChange={(e) => setPlanNotes({ ...planNotes, [s.id]: e.target.value })}
                  />
                  <div className="row-actions">
                    <Button
                      size="sm"
                      type="button"
                      disabled={busyId === `plan-${s.id}`}
                      onClick={() =>
                        runAction(
                          `plan-${s.id}`,
                          () =>
                            plansApi.adminAssignPlan(s.id, {
                              tier: PLAN_TIERS.PREMIUM,
                              expiresAt: new Date(`${dateVal}T23:59:59.999Z`).toISOString(),
                              note: planNotes[s.id] || '',
                            }),
                          `Assigned Premium to ${s.email}.`,
                        )
                      }
                    >
                      Assign Premium
                    </Button>
                    {(activePrem || expiredPrem) && (
                      <Button
                        variant="outline"
                        size="sm"
                        type="button"
                        disabled={busyId === `plan-${s.id}`}
                        onClick={() =>
                          runAction(
                            `plan-${s.id}`,
                            () =>
                              plansApi.adminAssignPlan(s.id, {
                                tier: PLAN_TIERS.FREE,
                                note: planNotes[s.id] || 'Reverted to Free by admin',
                              }),
                            `Set ${s.email} to Free plan.`,
                          )
                        }
                      >
                        Set Free
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
          )}
        </div>
      )}

      {tab === 'payments' && payments && (
        <div className="stack">
          <div className="row-between">
            <label className="compare-check">
              <input
                type="checkbox"
                checked={onlyFlaggedRefunds}
                onChange={(e) => setOnlyFlaggedRefunds(e.target.checked)}
              />
              Show only payments flagged for refund
            </label>
          </div>

          {payments.length === 0 ? (
            <EmptyState title="No matching payment records" />
          ) : (
            <div className="table-wrap">
              <table className="table responsive-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>User</th>
                    <th>Item</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Refund</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((o) => (
                    <tr key={o.id}>
                      <td data-label="Date">{new Date(o.createdAt).toLocaleDateString()}</td>
                      <td data-label="User">{o.user?.email || '—'}</td>
                      <td data-label="Item">
                        {o.targetTitle || o.purpose}
                        <br />
                        <small className="text-muted">
                          <code>{o.razorpayOrderId}</code>
                        </small>
                      </td>
                      <td data-label="Total">
                        <strong>₹{o.totalInr.toFixed(2)}</strong>
                        {o.gstRatePercent > 0 && (
                          <small className="text-muted"> ({o.gstRatePercent}% GST)</small>
                        )}
                      </td>
                      <td data-label="Status">
                        <span className="badge badge-draft">{o.status}</span>{' '}
                        <small className="text-muted">({o.fulfillmentStatus})</small>
                      </td>
                      <td data-label="Refund">
                        {o.refundStatus === 'flagged' ? (
                          <div>
                            <span className="badge badge-pending">Refund Flagged</span>
                            <br />
                            <small className="text-muted">{o.refundReason}</small>
                          </div>
                        ) : o.refundStatus !== 'none' ? (
                          <span className="badge badge-draft">
                            {o.refundStatus} (₹{o.refundedInr.toFixed(2)})
                          </span>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td data-label="Action">
                        {o.status === 'captured' && o.refundedPaise < o.totalPaise ? (
                          <Button
                            variant="danger"
                            size="sm"
                            type="button"
                            disabled={busyId === `rfnd-${o.id}`}
                            onClick={() =>
                              runAction(
                                `rfnd-${o.id}`,
                                () =>
                                  paymentsApi.adminRefundOrder(o.id, {
                                    reason:
                                      o.refundReason || 'Full refund processed by UniiHub Admin',
                                  }),
                                `Processed full refund on ${o.razorpayOrderId}.`,
                              )
                            }
                          >
                            Full Refund
                          </Button>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {(tab === 'users' || tab === 'buyers' || tab === 'tenants') && (
        <AdminUsersPanel
          users={
            tab === 'buyers'
              ? (users || []).filter(
                  (u) => u.roles?.includes(ROLES.USER) && u.preferences?.user?.intent !== 'rent',
                )
              : tab === 'tenants'
                ? (users || []).filter(
                    (u) => u.roles?.includes(ROLES.USER) && u.preferences?.user?.intent === 'rent',
                  )
                : users
          }
          runAction={runAction}
          busyId={busyId}
        />
      )}

      {tab === 'duplicates' && duplicates && (
        <div className="stack">
          {duplicates.length === 0 && (
            <EmptyState title="No duplicate-flagged listings" />
          )}
          {duplicates.map((p) => (
            <div key={p.id} className="card row-between">
              <div>
                <strong>{p.title}</strong> — {p.locality}, {p.city} ({p.exactAddress})
              </div>
              <div className="row-actions">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminResolveDuplicate(p.id, { action: 'clear' }),
                    )
                  }
                >
                  Not a Duplicate
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminResolveDuplicate(p.id, {
                        action: 'reject',
                        reason: 'Duplicate property listing',
                      }),
                    )
                  }
                >
                  Reject Duplicate
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && (
        <div className="stack">
          <AdminSupportTicketsPanel tickets={tickets} runAction={runAction} busyId={busyId} />
          {reports && reports.length === 0 && (
            <EmptyState title="No open listing reports" />
          )}
          {reports &&
            reports.map((r) => (
            <div key={r.id} className="card stack-tight">
              <div className="row-between">
                <strong>
                  {r.reason.replace(/_/g, ' ')} — {r.property?.title || 'Deleted listing'}
                </strong>
                <small className="text-muted">Reported by {r.reporter?.email}</small>
              </div>
              <p style={{ margin: 0 }}>{r.details}</p>
              <div className="row-actions">
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(r.id, () =>
                      propertyApi.adminResolveReport(r.id, {
                        status: REPORT_STATUS.DISMISSED,
                        note: 'Reviewed and dismissed',
                      }),
                    )
                  }
                >
                  Dismiss
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(r.id, () =>
                      propertyApi.adminResolveReport(r.id, {
                        status: REPORT_STATUS.RESOLVED,
                        rejectListing: true,
                        note: 'Listing removed after report review',
                      }),
                    )
                  }
                >
                  Remove Listing
                </Button>
                <Button
                  variant="danger"
                  size="sm"
                  type="button"
                  onClick={() =>
                    runAction(r.id, () =>
                      propertyApi.adminResolveReport(r.id, {
                        status: REPORT_STATUS.RESOLVED,
                        rejectListing: true,
                        blockSeller: true,
                        note: 'Listing removed and seller blocked for fraud',
                      }),
                    )
                  }
                >
                  Remove &amp; Block Seller
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'audit' && logs && (
        <div className="table-wrap">
          <table className="table responsive-table">
            <thead>
              <tr>
                <th>Time</th>
                <th>Action</th>
                <th>Actor</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((log) => (
                <tr key={log.id}>
                  <td data-label="Time">{new Date(log.createdAt).toLocaleString()}</td>
                  <td data-label="Action">
                    <code>{log.action}</code>
                  </td>
                  <td data-label="Actor">{log.actor?.email || 'system'}</td>
                  <td data-label="Summary">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
