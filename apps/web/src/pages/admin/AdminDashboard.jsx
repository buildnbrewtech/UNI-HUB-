import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MODERATION_STATUS,
  PLANS,
  PLAN_TIERS,
  PROPERTY_STATUS,
  REPORT_STATUS,
  VERIFICATION_STATUS,
  isPremiumPlanActive,
} from '@uniihub/shared';
import {
  adminUsersApi,
  auditApi,
  filesApi,
  paymentsApi,
  plansApi,
  verificationApi,
} from '../../lib/coreApi.js';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { StatusBadge, formatPrice, propertyApi } from '../../modules/property/index.js';

function defaultThirtyDaysIsoDate() {
  const d = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

export default function AdminDashboard() {
  const [tab, setTab] = useState('listings');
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

  const loadAll = useCallback(() => {
    setError(null);
    Promise.all([
      propertyApi.adminListQueue('pending'),
      verificationApi.adminListIdentity('pending'),
      adminUsersApi.list(),
      plansApi.adminListSellers(),
      paymentsApi.adminListOrders(onlyFlaggedRefunds ? { refundFlagged: 'true' } : {}),
      propertyApi.adminListDuplicates(),
      propertyApi.adminListReports('open'),
      auditApi.list({ limit: 80 }),
    ])
      .then(([q, idQ, u, sel, pay, dup, rep, aud]) => {
        setQueue(q);
        setIdentityQueue(idQ);
        setUsers(u);
        setSellers(sel);
        setPayments(pay);
        setDuplicates(dup);
        setReports(rep);
        setLogs(aud);
      })
      .catch(setError);
  }, [onlyFlaggedRefunds]);

  useEffect(loadAll, [loadAll]);

  const openPrivateDoc = async (fileId) => {
    try {
      const link = await filesApi.getPrivateLink(fileId);
      window.open(link.url, '_blank', 'noopener,noreferrer');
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

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Admin control center</h1>
          <p className="text-muted">
            Verifications, listing approvals, plans, account blocking, duplicates, reports, and
            activity logs.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm btn-outline"
          disabled={busyId === 'sweep'}
          onClick={() =>
            runAction('sweep', async () => {
              const res = await propertyApi.adminExpireSweep();
              setInfo(`15-day expiry sweep complete (${res.expiredCount} expired).`);
            })
          }
        >
          Run 15-day expiry sweep
        </button>
      </div>

      <div className="tab-bar">
        <button
          type="button"
          className={`tab-btn ${tab === 'listings' ? 'active' : ''}`}
          onClick={() => setTab('listings')}
        >
          Listings ({queue?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'verifications' ? 'active' : ''}`}
          onClick={() => setTab('verifications')}
        >
          KYC / Identity ({identityQueue?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'plans' ? 'active' : ''}`}
          onClick={() => setTab('plans')}
        >
          Plans ({sellers?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'payments' ? 'active' : ''}`}
          onClick={() => setTab('payments')}
        >
          Payments & Refunds ({payments?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
          onClick={() => setTab('users')}
        >
          Accounts ({users?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'duplicates' ? 'active' : ''}`}
          onClick={() => setTab('duplicates')}
        >
          Duplicates ({duplicates?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'reports' ? 'active' : ''}`}
          onClick={() => setTab('reports')}
        >
          Reports ({reports?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'audit' ? 'active' : ''}`}
          onClick={() => setTab('audit')}
        >
          Activity Logs
        </button>
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!queue && !error && <Loader />}

      {tab === 'listings' && queue && (
        <div className="stack">
          {queue.length === 0 && <p>No pending listings waiting for review.</p>}
          {queue.map((p) => (
            <div key={p.id} className="card stack-tight">
              <div className="row-between">
                <div>
                  <h3>
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>{' '}
                    {p.isSponsored && <span className="badge badge-sponsored">Sponsored</span>}{' '}
                    {p.isReapproval && <span className="badge badge-pending">Re-approval</span>}
                    {p.duplicateFlagged && (
                      <span className="badge badge-rejected">Potential Duplicate</span>
                    )}
                  </h3>
                  <small className="text-muted">
                    {p.type} · {p.listingType} · {p.locality}, {p.city} ·{' '}
                    {formatPrice(p.price, p.listingType)}
                  </small>
                </div>
                <StatusBadge status={p.status} />
              </div>

              <p className="text-muted">
                Exact address: {p.exactAddress} · Seller: {p.sellerAccount?.name} (
                {p.sellerAccount?.email}, +91 {p.sellerAccount?.phone || 'N/A'}) · Consent:{' '}
                {p.sellerConsent?.accepted
                  ? `Yes (${p.sellerConsent.termsVersion})`
                  : 'Missing'}
              </p>

              {p.changedFields?.length > 0 && (
                <div className="alert alert-info">
                  Changed fields requiring re-approval: <strong>{p.changedFields.join(', ')}</strong>
                </div>
              )}

              <div className="row-actions">
                {p.photos?.map((ph) => (
                  <span key={ph.id} className="chip">
                    <a href={ph.url} target="_blank" rel="noopener noreferrer">
                      Photo: {ph.originalName}
                    </a>{' '}
                    ({ph.moderationStatus})
                    {ph.moderationStatus !== MODERATION_STATUS.REJECTED && (
                      <button
                        type="button"
                        className="link-btn"
                        onClick={() =>
                          runAction(ph.id, () =>
                            filesApi.moderate(ph.id, MODERATION_STATUS.REJECTED, 'Rejected photo'),
                          )
                        }
                      >
                        Reject photo
                      </button>
                    )}
                  </span>
                ))}
                {p.brochure && (
                  <span className="chip">
                    <a href={p.brochure.url} target="_blank" rel="noopener noreferrer">
                      Brochure: {p.brochure.originalName}
                    </a>
                  </span>
                )}
                {p.ownershipDocs?.map((doc) => (
                  <button
                    key={doc.id}
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => openPrivateDoc(doc.id)}
                  >
                    Private Ownership Doc: {doc.originalName}
                  </button>
                ))}
              </div>

              <div className="row-actions">
                <span className="text-muted">
                  Docs check: <strong>{p.verification?.documents?.status || 'none'}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() =>
                    runAction(`${p.id}-doc`, () =>
                      propertyApi.adminVerifyCheck(p.id, {
                        checkType: 'documents',
                        status: VERIFICATION_STATUS.VERIFIED,
                      }),
                    )
                  }
                >
                  Verify Docs
                </button>
                <span className="text-muted">
                  Site visit: <strong>{p.verification?.siteVisit?.status || 'none'}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() =>
                    runAction(`${p.id}-site`, () =>
                      propertyApi.adminVerifyCheck(p.id, {
                        checkType: 'siteVisit',
                        status: VERIFICATION_STATUS.VERIFIED,
                      }),
                    )
                  }
                >
                  Verify Site Visit
                </button>
              </div>

              <div className="otp-row">
                <input
                  placeholder="Rejection reason (required if rejecting)"
                  value={rejectNotes[p.id] || ''}
                  onChange={(e) => setRejectNotes({ ...rejectNotes, [p.id]: e.target.value })}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  disabled={busyId === p.id}
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminDecide(p.id, { status: PROPERTY_STATUS.LIVE }),
                    )
                  }
                >
                  Approve Live
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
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
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'verifications' && identityQueue && (
        <div className="stack">
          {identityQueue.length === 0 && <p>No pending identity documents.</p>}
          {identityQueue.map((u) => (
            <div key={u.id} className="card row-between">
              <div>
                <strong>{u.name}</strong> ({u.email} · +91 {u.phone || 'N/A'}) · Roles:{' '}
                {u.roles.join(', ')}
              </div>
              <div className="row-actions">
                {u.identityVerification?.documentFile && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => openPrivateDoc(u.identityVerification.documentFile)}
                  >
                    Open Private ID Doc
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  onClick={() =>
                    runAction(u.id, () =>
                      verificationApi.adminReviewIdentity(u.id, VERIFICATION_STATUS.VERIFIED),
                    )
                  }
                >
                  Verify ID
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() =>
                    runAction(u.id, () =>
                      verificationApi.adminReviewIdentity(
                        u.id,
                        VERIFICATION_STATUS.REJECTED,
                        'Unreadable document',
                      ),
                    )
                  }
                >
                  Reject ID
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'plans' && sellers && (
        <div className="stack">
          <div className="card row-between">
            <div>
              <strong>Shared Plan Rules (Owners & Brokers):</strong> Free ={' '}
              {PLANS.free.maxActiveListings} active listings · Premium = ₹{PLANS.premium.priceInr} /{' '}
              {PLANS.premium.durationDays}d, {PLANS.premium.maxActiveListings} active listings,
              Sponsored priority, Analytics, CRM, {PLANS.premium.maxLifetimeLayouts} layout (max{' '}
              {PLANS.premium.maxPlotsPerLayout} plots) once/account.
            </div>
          </div>

          {sellers.length === 0 && <p>No owner or broker accounts registered yet.</p>}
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
                      <span className="badge badge-expired">
                        Expired ({new Date(s.plan.expiresAt).toLocaleDateString()}) → Free
                      </span>
                    ) : (
                      <span className="badge badge-draft">Free</span>
                    )}
                  </div>
                </div>

                <div className="filters">
                  <input
                    type="date"
                    value={dateVal}
                    onChange={(e) => setPlanDates({ ...planDates, [s.id]: e.target.value })}
                  />
                  <input
                    placeholder="Admin note (optional)"
                    value={planNotes[s.id] || ''}
                    onChange={(e) => setPlanNotes({ ...planNotes, [s.id]: e.target.value })}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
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
                  </button>
                  {(activePrem || expiredPrem) && (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline"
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
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'users' && users && (
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email / Mobile</th>
                <th>Roles</th>
                <th>Checks</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td>
                  <td>
                    {u.email}
                    <br />
                    <small className="text-muted">{u.phone ? `+91 ${u.phone}` : '—'}</small>
                  </td>
                  <td>{u.roles.join(', ')}</td>
                  <td>
                    Mobile: {u.mobileVerified ? '✓' : '✕'} · ID:{' '}
                    {u.identityVerification?.status || 'none'}
                  </td>
                  <td>
                    {u.isBlocked ? (
                      <span className="badge badge-rejected">Blocked</span>
                    ) : (
                      <span className="badge badge-approved">Active</span>
                    )}
                  </td>
                  <td>
                    <div className="row-actions">
                      <button
                        type="button"
                        className="btn btn-sm btn-outline"
                        onClick={() =>
                          runAction(`${u.id}-mob`, () =>
                            verificationApi.adminReviewMobile(u.id, !u.mobileVerified),
                          )
                        }
                      >
                        {u.mobileVerified ? 'Revoke Mobile' : 'Verify Mobile'}
                      </button>
                      {!u.roles.includes('admin') && (
                        <button
                          type="button"
                          className={`btn btn-sm ${u.isBlocked ? 'btn-success' : 'btn-danger'}`}
                          onClick={() =>
                            runAction(u.id, () =>
                              adminUsersApi.setBlocked(
                                u.id,
                                !u.isBlocked,
                                'Blocked by administrator',
                              ),
                            )
                          }
                        >
                          {u.isBlocked ? 'Unblock' : 'Block'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'duplicates' && duplicates && (
        <div className="stack">
          {duplicates.length === 0 && <p>No duplicate-flagged listings.</p>}
          {duplicates.map((p) => (
            <div key={p.id} className="card row-between">
              <div>
                <strong>{p.title}</strong> — {p.locality}, {p.city} ({p.exactAddress})
              </div>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminResolveDuplicate(p.id, { action: 'clear' }),
                    )
                  }
                >
                  Not a duplicate
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() =>
                    runAction(p.id, () =>
                      propertyApi.adminResolveDuplicate(p.id, {
                        action: 'reject',
                        reason: 'Duplicate property listing',
                      }),
                    )
                  }
                >
                  Reject duplicate
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && reports && (
        <div className="stack">
          {reports.length === 0 && <p>No open fake-listing reports.</p>}
          {reports.map((r) => (
            <div key={r.id} className="card stack-tight">
              <div className="row-between">
                <strong>
                  {r.reason.replace(/_/g, ' ')} — {r.property?.title || 'Deleted listing'}
                </strong>
                <small className="text-muted">Reported by {r.reporter?.email}</small>
              </div>
              <p>{r.details}</p>
              <div className="row-actions">
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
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
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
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
                  Remove listing
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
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
                  Remove & block seller
                </button>
              </div>
            </div>
          ))}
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
          {payments.length === 0 && <p>No matching payment orders.</p>}
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>User</th>
                  <th>Item</th>
                  <th>Total</th>
                  <th>Status / Fulfillment</th>
                  <th>Refund</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((o) => (
                  <tr key={o.id}>
                    <td>{new Date(o.createdAt).toLocaleString()}</td>
                    <td>{o.user?.email || '—'}</td>
                    <td>
                      {o.targetTitle || o.purpose}
                      <br />
                      <small className="text-muted">
                        <code>{o.razorpayOrderId}</code>
                      </small>
                    </td>
                    <td>
                      ₹{o.totalInr.toFixed(2)}
                      {o.gstRatePercent > 0 && (
                        <small className="text-muted"> ({o.gstRatePercent}% GST)</small>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-draft">{o.status}</span>{' '}
                      <small className="text-muted">({o.fulfillmentStatus})</small>
                    </td>
                    <td>
                      {o.refundStatus === 'flagged' ? (
                        <div>
                          <span className="badge badge-rejected">Flagged</span>
                          <br />
                          <small className="text-muted">{o.refundReason}</small>
                        </div>
                      ) : o.refundStatus !== 'none' ? (
                        <span className="badge badge-expired">
                          {o.refundStatus} (₹{o.refundedInr.toFixed(2)})
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>
                      {o.status === 'captured' && o.refundedPaise < o.totalPaise ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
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
                        </button>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'audit' && logs && (
        <div className="table-wrap">
          <table className="table">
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
                  <td>{new Date(log.createdAt).toLocaleString()}</td>
                  <td><code>{log.action}</code></td>
                  <td>{log.actor?.email || 'system'}</td>
                  <td>{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
