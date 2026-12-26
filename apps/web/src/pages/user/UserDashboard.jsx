import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MAX_COMPARE_PROPERTIES } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { leadsApi, notificationsApi } from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import { IconBell, IconHome, IconShield, IconUsers } from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentHistoryPanel from '../../components/PaymentHistoryPanel.jsx';
import { PropertyCard, formatPrice, propertyApi } from '../../modules/property/index.js';

export default function UserDashboard() {
  const { user } = useAuth();
  const [tab, setTab] = useState('matches');
  const [matches, setMatches] = useState(null);
  const [shortlist, setShortlist] = useState(null);
  const [leads, setLeads] = useState(null);
  const [notifs, setNotifs] = useState({ items: [], unreadCount: 0 });
  const [compareIds, setCompareIds] = useState([]);
  const [error, setError] = useState(null);

  const loadAll = useCallback(() => {
    setError(null);
    Promise.all([
      propertyApi.matches(),
      propertyApi.listShortlist(),
      leadsApi.listMine(),
      notificationsApi.list(),
    ])
      .then(([m, s, l, n]) => {
        setMatches(m);
        setShortlist(s);
        setLeads(l);
        setNotifs(n);
      })
      .catch(setError);
  }, []);

  useEffect(loadAll, [loadAll]);

  const toggleCompare = (id) => {
    setCompareIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length < MAX_COMPARE_PROPERTIES
          ? [...prev, id]
          : prev,
    );
  };

  const removeShortlist = async (id) => {
    await propertyApi.removeShortlist(id);
    setShortlist((list) => list.filter((p) => p.id !== id));
  };

  const markAllRead = async () => {
    await notificationsApi.markAllRead();
    loadAll();
  };

  const firstName = (user.name || 'Buyer').split(' ')[0];
  const unlockedCount = leads ? leads.filter((l) => l.contactUnlocked).length : 0;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>Welcome, {firstName}!</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Your verified home matches, shortlisted properties, site visits, and unlocked seller
            contacts.
          </p>
        </div>
        <Link to="/properties" className="btn">
          Browse Verified Homes
        </Link>
      </div>

      {/* 4 Buyer KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <span className="kpi-icon tint-bronze">
            <IconHome size={20} />
          </span>
          <div className="kpi-meta">
            <small>Matched Homes</small>
            <div className="kpi-value-row">
              <strong>{matches?.length ?? 0}</strong>
              <span className="kpi-sub">Preference feed</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-slate">
            <IconShield size={20} />
          </span>
          <div className="kpi-meta">
            <small>Shortlisted</small>
            <div className="kpi-value-row">
              <strong>{shortlist?.length ?? 0}</strong>
              <span className="kpi-sub">Compare up to {MAX_COMPARE_PROPERTIES}</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-olive">
            <IconUsers size={20} />
          </span>
          <div className="kpi-meta">
            <small>Enquiries &amp; Unlocks</small>
            <div className="kpi-value-row">
              <strong>{leads?.length ?? 0}</strong>
              <span className="kpi-sub">{unlockedCount} unlocked</span>
            </div>
          </div>
        </div>

        <div className="kpi-card">
          <span className="kpi-icon tint-sand">
            <IconBell size={20} />
          </span>
          <div className="kpi-meta">
            <small>Match Alerts</small>
            <div className="kpi-value-row">
              <strong>{notifs.unreadCount}</strong>
              <span className="kpi-sub">Unread alerts</span>
            </div>
          </div>
        </div>
      </div>

      <div className="tab-bar" role="tablist" aria-label="Buyer sections">
        <button
          type="button"
          className={`tab-btn ${tab === 'matches' ? 'active' : ''}`}
          onClick={() => setTab('matches')}
        >
          Matches ({matches?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'shortlist' ? 'active' : ''}`}
          onClick={() => setTab('shortlist')}
        >
          Shortlist ({shortlist?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'enquiries' ? 'active' : ''}`}
          onClick={() => setTab('enquiries')}
        >
          Enquiries &amp; Visits ({leads?.length ?? 0})
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'alerts' ? 'active' : ''}`}
          onClick={() => setTab('alerts')}
        >
          Alerts {notifs.unreadCount > 0 ? `(${notifs.unreadCount} new)` : ''}
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'payments' ? 'active' : ''}`}
          onClick={() => setTab('payments')}
        >
          Payments &amp; Receipts
        </button>
      </div>

      {compareIds.length >= 2 && (
        <div className="compare-bar card">
          <span>
            <strong>{compareIds.length}</strong> properties selected to compare
          </span>
          <Link to={`/properties/compare?ids=${compareIds.join(',')}`} className="btn btn-sm">
            Compare now
          </Link>
        </div>
      )}

      <ErrorMessage error={error} />
      {!matches && !error && <Loader cards={3} text="Loading your dashboard…" />}

      {tab === 'matches' && matches && (
        <div className="stack">
          {matches.length === 0 ? (
            <EmptyState
              title="No preference matches yet"
              description="Save your preferred city, budget, and property type to receive tailored matches and instant alerts."
              action={
                <Link to="/dashboard/profile" className="btn">
                  Update Preferences
                </Link>
              }
            />
          ) : (
            <div className="grid grid-3">
              {matches.map((p) => (
                <PropertyCard
                  key={p.id}
                  property={p}
                  compareSelected={compareIds.includes(p.id)}
                  onToggleCompare={toggleCompare}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'shortlist' && shortlist && (
        <div className="stack">
          {shortlist.length === 0 ? (
            <EmptyState
              title="Your shortlist is empty"
              description="Tap Shortlist on any verified property to compare and revisit it easily."
              action={
                <Link to="/properties" className="btn">
                  Browse Properties
                </Link>
              }
            />
          ) : (
            <div className="grid grid-3">
              {shortlist.map((p) => (
                <div key={p.id} className="stack-tight">
                  <PropertyCard
                    property={p}
                    compareSelected={compareIds.includes(p.id)}
                    onToggleCompare={toggleCompare}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => removeShortlist(p.id)}
                  >
                    Remove from shortlist
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'enquiries' && leads && (
        <div className="stack">
          {leads.length === 0 ? (
            <EmptyState
              title="No enquiries or site visit requests yet"
              description="Ask a free question or request a site visit on any live property."
            />
          ) : (
            leads.map((l) => (
              <div key={l.id} className="card stack-tight">
                <div className="row-between">
                  <strong>
                    {l.property ? (
                      <Link to={`/properties/${l.property.id}`}>{l.property.title}</Link>
                    ) : (
                      'Property'
                    )}
                  </strong>
                  <div className="row-actions">
                    {l.contactUnlocked && (
                      <span className="badge badge-approved">✓ Contact Unlocked</span>
                    )}
                    <span className="badge badge-pending">
                      {l.kind === 'site_visit' ? `Visit: ${l.visitStatus}` : 'Enquiry'}
                    </span>
                  </div>
                </div>
                {l.property && (
                  <small className="text-muted">
                    {l.property.locality}, {l.property.city} ·{' '}
                    {formatPrice(l.property.price, l.property.listingType)}
                  </small>
                )}
                <p>{l.message}</p>
                {l.preferredVisitDate && (
                  <small className="text-muted">
                    Requested visit: {new Date(l.preferredVisitDate).toLocaleDateString()}{' '}
                    {l.preferredVisitSlot && `(${l.preferredVisitSlot})`}
                  </small>
                )}
                {l.sellerReply && (
                  <div className="alert alert-info">
                    <strong>Seller reply:</strong> {l.sellerReply}
                  </div>
                )}
                {l.contactUnlocked && l.sellerContact && (
                  <div className="alert alert-success">
                    <strong>Unlocked Seller Contact:</strong> {l.sellerContact.name} ·{' '}
                    {l.sellerContact.phone && `+91 ${l.sellerContact.phone} · `}
                    {l.sellerContact.email}
                    {l.property?.exactAddress && (
                      <div>
                        <strong>Exact Address:</strong> {l.property.exactAddress}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'alerts' && (
        <div className="stack">
          {notifs.unreadCount > 0 && (
            <div>
              <Button variant="outline" size="sm" type="button" onClick={markAllRead}>
                Mark all as read
              </Button>
            </div>
          )}
          {notifs.items.length === 0 ? (
            <EmptyState
              title="No notifications yet"
              description="New match alerts and seller replies will show up here."
            />
          ) : (
            notifs.items.map((n) => (
              <div key={n.id} className={`card stack-tight ${!n.readAt ? 'notif-unread' : ''}`}>
                <div className="row-between">
                  <strong>{n.title}</strong>
                  <small className="text-muted">
                    {new Date(n.createdAt).toLocaleDateString()}
                  </small>
                </div>
                <p style={{ margin: 0 }}>{n.body}</p>
                {n.link && (
                  <div>
                    <Link to={n.link} className="btn btn-sm btn-outline">
                      Open →
                    </Link>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'payments' && <PaymentHistoryPanel />}
    </div>
  );
}
