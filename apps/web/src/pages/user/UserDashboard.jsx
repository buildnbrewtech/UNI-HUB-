import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { MAX_COMPARE_PROPERTIES } from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { leadsApi, notificationsApi } from '../../lib/coreApi.js';
import Button from '../../components/Button.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FirstTimeWalkthrough from '../../components/FirstTimeWalkthrough.jsx';
import { IconBell, IconHome, IconShield, IconUsers } from '../../components/Icons.jsx';
import Loader from '../../components/Loader.jsx';
import PaymentHistoryPanel from '../../components/PaymentHistoryPanel.jsx';
import { PropertyCard, formatPrice, propertyApi } from '../../modules/property/index.js';

export default function UserDashboard() {
  const { user } = useAuth();
  const { section: routeSection } = useParams();
  const section = routeSection || 'overview';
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
  const userIntent = user.preferences?.user?.intent || 'both';
  const browseHref =
    userIntent === 'rent'
      ? '/properties?listingType=rent'
      : userIntent === 'buy'
        ? '/properties?listingType=sale'
        : '/properties';
  const browseLabel =
    userIntent === 'rent'
      ? 'Browse Rental Homes'
      : userIntent === 'buy'
        ? 'Browse Homes to Buy'
        : 'Browse Verified Homes';

  const isTenant = userIntent === 'rent';
  const unlockedLeads = leads ? leads.filter((l) => l.contactUnlocked) : [];
  const visitLeads = leads
    ? leads.filter((l) => l.kind === 'site_visit' || l.preferredVisitDate)
    : [];
  let recentlyViewed = [];
  try {
    const raw = localStorage.getItem('uniihub_recently_viewed');
    if (raw) recentlyViewed = JSON.parse(raw);
  } catch {
    recentlyViewed = [];
  }

  const SECTION_META = {
    overview: {
      title: `Welcome, ${firstName}!`,
      sub: isTenant
        ? 'Your verified rental matches, shortlisted homes, site visits, and unlocked landlord contacts.'
        : userIntent === 'buy'
          ? 'Your verified purchase matches, shortlisted properties, site visits, and unlocked seller contacts.'
          : 'Your verified home matches, shortlisted properties, site visits, and unlocked seller contacts.',
    },
    shortlist: {
      title: isTenant ? 'Shortlisted Rentals' : 'Shortlisted Properties',
      sub: `Compare up to ${MAX_COMPARE_PROPERTIES} saved listings side by side.`,
    },
    enquiries: {
      title: 'My Enquiries',
      sub: 'Track your enquiries and seller responses.',
    },
    unlocks: {
      title: 'Contact Unlocks',
      sub: 'Verified seller & landlord contact details unlocked after payment.',
    },
    visits: {
      title: 'Site Visits',
      sub: 'Upcoming and requested property site visits.',
    },
    payments: {
      title: 'Payments & Receipts',
      sub: 'Review your contact unlock payments and download receipts.',
    },
    notifications: {
      title: 'Notifications',
      sub: 'Match alerts, enquiry replies, and visit updates.',
    },
  };
  const pageMeta = SECTION_META[section] || SECTION_META.overview;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{pageMeta.title}</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            {pageMeta.sub}
          </p>
        </div>
        <Link to={browseHref} className="btn">
          {browseLabel}
        </Link>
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

      {section === 'overview' && matches && (
        <div className="stack">
          <FirstTimeWalkthrough
            userId={user?.id}
            title={isTenant ? 'Welcome to Your Tenant Hub' : 'Welcome to Your Buyer Hub'}
            steps={[
              {
                label: 'Set Search Preferences',
                description: 'Save your city, budget, and property type for tailored matches.',
                done: Boolean(user?.preferences?.completedAt),
                to: '/dashboard/profile?tab=preferences',
                cta: 'Set Preferences',
              },
              {
                label: 'Explore Marketplace',
                description: 'Browse verified properties, projects, and interactive plot maps.',
                done: (shortlist?.length ?? 0) > 0,
                to: '/marketplace',
                cta: 'Open Marketplace',
              },
              {
                label: 'Enquire & Unlock Contacts',
                description: 'Send free enquiries or unlock exact location & seller contacts.',
                done: (leads?.length ?? 0) > 0,
                to: '/dashboard/user/enquiries',
                cta: 'View Enquiries',
              },
            ]}
          />
          <div className="kpi-grid">
            <div className="kpi-card">
              <span className="kpi-icon tint-bronze"><IconHome size={20} /></span>
              <div className="kpi-meta">
                <small>{isTenant ? 'Recommended Rentals' : 'Recommended Properties'}</small>
                <div className="kpi-value-row">
                  <strong>{matches.length}</strong>
                  <span className="kpi-sub">Preference feed</span>
                </div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon tint-slate"><IconShield size={20} /></span>
              <div className="kpi-meta">
                <small>{isTenant ? 'Shortlisted Rentals' : 'Shortlisted'}</small>
                <div className="kpi-value-row">
                  <strong>{shortlist?.length ?? 0}</strong>
                  <span className="kpi-sub">Compare up to {MAX_COMPARE_PROPERTIES}</span>
                </div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon tint-olive"><IconUsers size={20} /></span>
              <div className="kpi-meta">
                <small>Enquiries &amp; Unlocks</small>
                <div className="kpi-value-row">
                  <strong>{leads?.length ?? 0}</strong>
                  <span className="kpi-sub">{unlockedCount} unlocked</span>
                </div>
              </div>
            </div>
            <div className="kpi-card">
              <span className="kpi-icon tint-sand"><IconBell size={20} /></span>
              <div className="kpi-meta">
                <small>Match Alerts</small>
                <div className="kpi-value-row">
                  <strong>{notifs.unreadCount}</strong>
                  <span className="kpi-sub">Unread alerts</span>
                </div>
              </div>
            </div>
          </div>

          <div className="stack-tight">
            <div className="row-between">
              <h2 style={{ margin: 0 }}>
                {isTenant ? 'Recommended Rentals' : 'Recommended Properties'}
              </h2>
              <Link to={browseHref} className="btn btn-sm btn-outline">
                Explore all
              </Link>
            </div>
            {matches.length === 0 ? (
              <EmptyState
                title="No preference matches yet"
                description="Save your preferred city, budget, and property type to receive tailored matches."
                action={<Link to="/dashboard/profile" className="btn">Update Preferences</Link>}
              />
            ) : (
              <div className="grid grid-3">
                {matches.slice(0, 3).map((p) => (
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

          <div className="charts-grid">
            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>
                  {isTenant ? 'Shortlisted Rentals' : 'Shortlisted Properties'}
                </h3>
                <Link to="/dashboard/user/shortlist" className="btn btn-sm btn-outline">
                  View all
                </Link>
              </div>
              {!shortlist || shortlist.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>No shortlisted properties yet.</p>
              ) : (
                shortlist.slice(0, 3).map((p) => (
                  <div key={p.id} className="card-subtle row-between">
                    <div>
                      <Link to={`/properties/${p.id}`}><strong>{p.title}</strong></Link>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {p.locality}, {p.city} · {formatPrice(p.price, p.listingType)}
                      </div>
                    </div>
                    <Link to={`/properties/${p.id}`} className="btn btn-sm btn-outline">View</Link>
                  </div>
                ))
              )}
            </div>

            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>Recent Enquiries</h3>
                <Link to="/dashboard/user/enquiries" className="btn btn-sm btn-outline">
                  View all
                </Link>
              </div>
              {!leads || leads.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>No enquiries sent yet.</p>
              ) : (
                leads.slice(0, 3).map((l) => (
                  <div key={l.id} className="card-subtle row-between">
                    <div>
                      <strong>{l.property?.title || l.layout?.title || 'Listing'}</strong>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {l.message?.slice(0, 65)}
                      </div>
                    </div>
                    <span className={`badge ${l.contactUnlocked ? 'badge-approved' : 'badge-pending'}`}>
                      {l.contactUnlocked ? 'Unlocked' : 'Protected'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="charts-grid">
            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>Upcoming Site Visits</h3>
                <Link to="/dashboard/user/visits" className="btn btn-sm btn-outline">
                  View all
                </Link>
              </div>
              {visitLeads.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>No site visits scheduled yet.</p>
              ) : (
                visitLeads.slice(0, 3).map((v) => (
                  <div key={v.id} className="card-subtle row-between">
                    <div>
                      <strong>{v.property?.title || v.layout?.title || 'Property Visit'}</strong>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {v.preferredVisitDate
                          ? new Date(v.preferredVisitDate).toLocaleDateString()
                          : 'Date pending'}
                      </div>
                    </div>
                    <span className="badge badge-pending">{v.visitStatus || 'requested'}</span>
                  </div>
                ))
              )}
            </div>

            <div className="card stack-tight">
              <div className="row-between">
                <h3 style={{ margin: 0 }}>
                  {isTenant ? 'Recently Viewed Rentals' : 'Recently Viewed Properties'}
                </h3>
                <Link to={browseHref} className="btn btn-sm btn-outline">
                  Browse
                </Link>
              </div>
              {recentlyViewed.length === 0 ? (
                <p className="text-muted" style={{ margin: 0 }}>
                  Properties you open will appear here for quick access.
                </p>
              ) : (
                recentlyViewed.slice(0, 3).map((rv) => (
                  <div key={rv.id} className="card-subtle row-between">
                    <div>
                      <Link to={`/properties/${rv.id}`}><strong>{rv.title}</strong></Link>
                      <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                        {rv.locality}, {rv.city}
                      </div>
                    </div>
                    <Link to={`/properties/${rv.id}`} className="btn btn-sm btn-outline">Open</Link>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {section === 'shortlist' && shortlist && (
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

      {section === 'enquiries' && leads && (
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

      {section === 'unlocks' && leads && (
        <div className="stack">
          {unlockedLeads.length === 0 ? (
            <EmptyState
              title="No unlocked contacts yet"
              description="When you pay ₹199 to unlock a verified property or layout, seller contacts and exact location appear here."
              action={<Link to={browseHref} className="btn">Browse Properties</Link>}
            />
          ) : (
            unlockedLeads.map((l) => (
              <div key={l.id} className="card stack-tight">
                <div className="row-between">
                  <Link to={l.property ? `/properties/${l.property.id}` : `/layouts/${l.layout?.id}`}>
                    <strong>{l.property?.title || l.layout?.title || 'Unlocked Listing'}</strong>
                  </Link>
                  <span className="badge badge-approved">Contact Unlocked</span>
                </div>
                {l.sellerContact && (
                  <div className="alert alert-success">
                    <strong>{l.sellerContact.name}</strong> · {l.sellerContact.phone} ·{' '}
                    {l.sellerContact.email}
                    {l.property?.exactAddress && <div>Address: {l.property.exactAddress}</div>}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'visits' && leads && (
        <div className="stack">
          {visitLeads.length === 0 ? (
            <EmptyState
              title="No site visits scheduled yet"
              description="Request a site visit from any property or layout detail page."
              action={<Link to={browseHref} className="btn">Explore Properties</Link>}
            />
          ) : (
            visitLeads.map((l) => (
              <div key={l.id} className="card stack-tight">
                <div className="row-between">
                  <Link to={l.property ? `/properties/${l.property.id}` : `/layouts/${l.layout?.id}`}>
                    <strong>{l.property?.title || l.layout?.title || 'Site Visit'}</strong>
                  </Link>
                  <span className="badge badge-pending">{l.visitStatus || 'requested'}</span>
                </div>
                <div className="text-muted" style={{ fontSize: 'var(--text-sm)' }}>
                  Preferred date:{' '}
                  {l.preferredVisitDate
                    ? new Date(l.preferredVisitDate).toLocaleDateString()
                    : 'Not specified'}{' '}
                  {l.preferredVisitSlot ? `(${l.preferredVisitSlot})` : ''}
                </div>
                {l.sellerReply && (
                  <div className="alert alert-info">
                    <strong>Seller reply:</strong> {l.sellerReply}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {section === 'notifications' && (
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

      {section === 'payments' && <PaymentHistoryPanel />}
    </div>
  );
}
