import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ALL_PROPERTY_STATUSES, PROPERTY_STATUS } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { leadsApi } from '../../lib/coreApi.js';
import Loader from '../../components/Loader.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { StatusBadge, formatPrice, propertyApi } from '../../modules/property/index.js';

export default function BrokerDashboard({ roleTitle = 'Broker', basePath = '/dashboard/broker' }) {
  const { user } = useAuth();
  const [section, setSection] = useState('listings');
  const [statusFilter, setStatusFilter] = useState('');
  const [items, setItems] = useState(null);
  const [leads, setLeads] = useState(null);
  const [replyText, setReplyText] = useState({});
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState('');

  const loadListings = useCallback(() => {
    setError(null);
    propertyApi.listMine(statusFilter || undefined).then(setItems).catch(setError);
  }, [statusFilter]);

  const loadLeads = useCallback(() => {
    leadsApi.listReceived().then(setLeads).catch(setError);
  }, []);

  useEffect(loadListings, [loadListings]);
  useEffect(loadLeads, [loadLeads]);

  const runListingAction = async (id, fn) => {
    setBusyId(id);
    setError(null);
    try {
      await fn();
      loadListings();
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
          Enquiries & Site Visits ({leads?.length ?? 0})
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
                    <Link to={`/properties/${p.id}`}>{p.title}</Link>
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
                  {l.buyerAlias} on{' '}
                  {l.property ? (
                    <Link to={`/properties/${l.property.id}`}>{l.property.title}</Link>
                  ) : (
                    'listing'
                  )}
                </strong>
                <span className="badge badge-pending">
                  {l.kind === 'site_visit' ? `Visit: ${l.visitStatus}` : l.stage}
                </span>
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
    </div>
  );
}
