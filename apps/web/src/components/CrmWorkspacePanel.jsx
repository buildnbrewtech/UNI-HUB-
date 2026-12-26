import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CRM_LEAD_STAGES, CRM_REMINDER_STATUSES, VISIT_SLOTS } from '@uniihub/shared';
import { crmApi } from '../lib/coreApi.js';
import Button from './Button.jsx';
import EmptyState from './EmptyState.jsx';
import ErrorMessage from './ErrorMessage.jsx';
import Loader from './Loader.jsx';

export default function CrmWorkspacePanel({ isPremium, onUpgradeClick }) {
  const [subTab, setSubTab] = useState('leads');
  const [overview, setOverview] = useState(null);
  const [leadsData, setLeadsData] = useState(null);
  const [customers, setCustomers] = useState(null);
  const [reminders, setReminders] = useState(null);
  const [visits, setVisits] = useState(null);
  const [crmAnalytics, setCrmAnalytics] = useState(null);
  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const [leadFilter, setLeadFilter] = useState({ stage: '', q: '', unlockedOnly: false });
  const [leadNotes, setLeadNotes] = useState({});
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [customStagesInput, setCustomStagesInput] = useState('');

  const [custForm, setCustForm] = useState({ name: '', phone: '', email: '', preferredCity: '' });
  const [custNotes, setCustNotes] = useState({});

  const [remForm, setRemForm] = useState({ title: '', dueAt: '', note: '', leadId: '' });
  const [visitDates, setVisitDates] = useState({});
  const [visitSlots, setVisitSlots] = useState({});

  const loadAll = useCallback(() => {
    setError(null);
    Promise.all([
      crmApi.overview(),
      crmApi.listLeads({
        ...(leadFilter.stage ? { stage: leadFilter.stage } : {}),
        ...(leadFilter.q.trim() ? { q: leadFilter.q.trim() } : {}),
        ...(leadFilter.unlockedOnly ? { unlockedOnly: 'true' } : {}),
      }),
      crmApi.listCustomers(),
      crmApi.listReminders(),
      crmApi.listVisits(),
    ])
      .then(([ov, ld, cu, rm, vs]) => {
        setOverview(ov);
        setLeadsData(ld);
        setCustomers(cu.customers || []);
        setReminders(rm.reminders || []);
        setVisits(vs.visits || []);
        if (ov.customStages?.length && !customStagesInput) {
          setCustomStagesInput(ov.customStages.join(', '));
        }
      })
      .catch(setError);
  }, [leadFilter.stage, leadFilter.q, leadFilter.unlockedOnly, customStagesInput]);

  useEffect(loadAll, [loadAll]);

  useEffect(() => {
    if (subTab === 'analytics' && isPremium) {
      crmApi.analytics().then(setCrmAnalytics).catch(setError);
    }
  }, [subTab, isPremium]);

  const runAction = async (fn, msg = '') => {
    setBusy(true);
    setError(null);
    setInfo('');
    try {
      await fn();
      if (msg) setInfo(msg);
      loadAll();
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  };

  const selectedLead = leadsData?.items?.find((l) => l.id === selectedLeadId) || null;

  return (
    <div className="stack">
      {/* Free vs Premium CRM Quota Summary */}
      {overview && (
        <div className="card stack-tight">
          <div className="row-between">
            <div className="row-actions">
              <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
                {isPremium ? 'Premium CRM (Unlimited)' : 'Free Basic CRM'}
              </span>
              {overview.usage.overdueRemindersCount > 0 && (
                <span className="badge badge-rejected">
                  {overview.usage.overdueRemindersCount} Overdue Follow-up(s)
                </span>
              )}
            </div>
            <small className="text-muted">
              Monthly Leads: <strong>{overview.usage.monthlyLeadsCount}</strong>
              {overview.limits.maxMonthlyLeads != null ? ` / ${overview.limits.maxMonthlyLeads}` : ' (∞)'}{' '}
              · Customers: <strong>{overview.usage.customersCount}</strong>
              {overview.limits.maxCustomers != null ? ` / ${overview.limits.maxCustomers}` : ' (∞)'}{' '}
              · Reminders: <strong>{overview.usage.activeRemindersCount}</strong>
              {overview.limits.maxActiveReminders != null
                ? ` / ${overview.limits.maxActiveReminders}`
                : ' (∞)'}
            </small>
          </div>
          {!isPremium && onUpgradeClick && (
            <div className="row-between" style={{ fontSize: 'var(--text-xs)' }}>
              <span className="text-muted">
                Upgrade to Premium for unlimited leads/customers, custom stages, team assignment,
                and conversion analytics.
              </span>
              <button type="button" className="link-btn" onClick={onUpgradeClick}>
                Upgrade to Premium →
              </button>
            </div>
          )}
        </div>
      )}

      {/* CRM Sub-navigation */}
      <div className="chip-group" role="tablist" aria-label="CRM sections">
        <button
          type="button"
          className={`chip ${subTab === 'leads' ? 'active' : ''}`}
          onClick={() => setSubTab('leads')}
        >
          Leads ({leadsData?.items?.length ?? 0})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'customers' ? 'active' : ''}`}
          onClick={() => setSubTab('customers')}
        >
          Customers ({customers?.length ?? 0})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'reminders' ? 'active' : ''}`}
          onClick={() => setSubTab('reminders')}
        >
          Follow-ups ({reminders?.length ?? 0})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'visits' ? 'active' : ''}`}
          onClick={() => setSubTab('visits')}
        >
          Visit Calendar ({visits?.length ?? 0})
        </button>
        <button
          type="button"
          className={`chip ${subTab === 'analytics' ? 'active' : ''}`}
          onClick={() => setSubTab('analytics')}
        >
          CRM Reports {!isPremium && '🔒'}
        </button>
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!leadsData && !error && <Loader cards={2} text="Loading CRM workspace…" />}

      {/* 1. LEADS PIPELINE */}
      {subTab === 'leads' && leadsData && (
        <div className="stack">
          <div className="card stack-tight">
            <div className="filters-grid">
              <input
                type="search"
                placeholder="Search buyer, property, locality…"
                value={leadFilter.q}
                onChange={(e) => setLeadFilter({ ...leadFilter, q: e.target.value })}
              />
              <select
                value={leadFilter.stage}
                onChange={(e) => setLeadFilter({ ...leadFilter, stage: e.target.value })}
              >
                <option value="">All stages</option>
                {CRM_LEAD_STAGES.map((st) => (
                  <option key={st} value={st}>
                    {st.replace(/_/g, ' ')}
                  </option>
                ))}
              </select>
              <label className="compare-check">
                <input
                  type="checkbox"
                  checked={leadFilter.unlockedOnly}
                  onChange={(e) =>
                    setLeadFilter({ ...leadFilter, unlockedOnly: e.target.checked })
                  }
                />
                Unlocked contacts only
              </label>
            </div>

            {isPremium && (
              <div className="otp-row" style={{ marginTop: '0.35rem' }}>
                <input
                  placeholder="Premium custom stages (comma-separated, e.g. Loan Check, Token Paid)"
                  value={customStagesInput}
                  onChange={(e) => setCustomStagesInput(e.target.value)}
                />
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(
                      () =>
                        crmApi.setCustomStages(
                          customStagesInput
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean),
                        ),
                      'Custom CRM stages saved.',
                    )
                  }
                >
                  Save Custom Stages
                </Button>
              </div>
            )}
          </div>

          {leadsData.items.length === 0 ? (
            <EmptyState
              title="No CRM leads match your filters"
              description="Property, layout, and plot enquiries are captured here automatically."
            />
          ) : (
            leadsData.items.map((l) => (
              <div key={l.id} className="card stack-tight">
                <div className="row-between">
                  <div>
                    <strong>
                      {l.contactUnlocked && l.buyerContact
                        ? l.buyerContact.name
                        : l.buyerAlias}
                    </strong>{' '}
                    on{' '}
                    {l.property ? (
                      <Link to={`/properties/${l.property.id}`}>{l.property.title}</Link>
                    ) : l.layout ? (
                      <Link to={`/layouts/${l.layout.id}`}>
                        {l.layout.title}
                        {l.plotNumber ? ` (Plot ${l.plotNumber})` : ''}
                      </Link>
                    ) : (
                      'Listing'
                    )}
                  </div>
                  <div className="row-actions">
                    {l.contactUnlocked ? (
                      <span className="badge badge-approved">✓ Unlocked</span>
                    ) : (
                      <span className="badge badge-draft">Contact Protected</span>
                    )}
                    <select
                      aria-label="Lead stage"
                      value={l.stage}
                      disabled={busy}
                      onChange={(e) =>
                        runAction(
                          () => crmApi.updateLead(l.id, { stage: e.target.value }),
                          'Lead stage updated.',
                        )
                      }
                      style={{ minHeight: '34px', padding: '0.2rem 0.5rem' }}
                    >
                      {CRM_LEAD_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st.replace(/_/g, ' ')}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <p style={{ margin: 0 }}>{l.message}</p>

                {/* Call & WhatsApp strictly after unlock */}
                {l.contactUnlocked && l.buyerContact && (
                  <div className="row-actions">
                    {l.buyerContact.callUrl && (
                      <a href={l.buyerContact.callUrl} className="btn btn-sm">
                        Call +91 {l.buyerContact.phone}
                      </a>
                    )}
                    {l.buyerContact.whatsappUrl && (
                      <a
                        href={l.buyerContact.whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-sm btn-success"
                      >
                        WhatsApp
                      </a>
                    )}
                    <small className="text-muted">{l.buyerContact.email}</small>
                  </div>
                )}

                <div className="otp-row">
                  <input
                    placeholder="Add internal CRM note…"
                    value={leadNotes[l.id] || ''}
                    onChange={(e) => setLeadNotes({ ...leadNotes, [l.id]: e.target.value })}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    disabled={busy || !leadNotes[l.id]?.trim()}
                    onClick={() =>
                      runAction(async () => {
                        await crmApi.updateLead(l.id, { note: leadNotes[l.id] });
                        setLeadNotes((prev) => ({ ...prev, [l.id]: '' }));
                      }, 'Note added.')
                    }
                  >
                    Add Note
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => setSelectedLeadId(selectedLeadId === l.id ? '' : l.id)}
                  >
                    {selectedLeadId === l.id ? 'Hide History' : 'Activity'}
                  </Button>
                </div>

                {selectedLead?.id === l.id && (
                  <div className="card-subtle stack-tight">
                    <strong style={{ fontSize: 'var(--text-xs)' }}>Activity History</strong>
                    {l.activities.map((a, idx) => (
                      <small key={a._id || idx} className="text-muted">
                        • {a.summary} ({new Date(a.createdAt).toLocaleString()})
                      </small>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 2. CUSTOMERS */}
      {subTab === 'customers' && customers && (
        <div className="stack">
          <form
            className="card stack-tight"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(async () => {
                await crmApi.createCustomer(custForm);
                setCustForm({ name: '', phone: '', email: '', preferredCity: '' });
              }, 'Customer added.');
            }}
          >
            <h3 style={{ margin: 0 }}>Add Customer (Duplicate Phone Prevented)</h3>
            <div className="filters-grid">
              <input
                required
                placeholder="Customer Name"
                value={custForm.name}
                onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
              />
              <input
                placeholder="10-digit Mobile (optional)"
                value={custForm.phone}
                onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
              />
              <input
                type="email"
                placeholder="Email (optional)"
                value={custForm.email}
                onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
              />
              <input
                placeholder="Preferred City"
                value={custForm.preferredCity}
                onChange={(e) => setCustForm({ ...custForm, preferredCity: e.target.value })}
              />
              <Button type="submit" disabled={busy}>
                Save Customer
              </Button>
            </div>
          </form>

          {customers.length === 0 ? (
            <EmptyState title="No customers yet" />
          ) : (
            customers.map((c) => (
              <div key={c.id} className="card stack-tight">
                <div className="row-between">
                  <div>
                    <strong>{c.name}</strong>{' '}
                    <span className="role-tag">{c.source.replace(/_/g, ' ')}</span>
                  </div>
                  <div className="row-actions">
                    {c.contactUnlocked ? (
                      <>
                        {c.callUrl && (
                          <a href={c.callUrl} className="btn btn-sm">
                            Call +91 {c.phone}
                          </a>
                        )}
                        {c.whatsappUrl && (
                          <a
                            href={c.whatsappUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-sm btn-success"
                          >
                            WhatsApp
                          </a>
                        )}
                      </>
                    ) : (
                      <span className="badge badge-draft">Contact Protected</span>
                    )}
                  </div>
                </div>
                {c.linkedProperties?.length > 0 && (
                  <small className="text-muted">
                    Linked listings: {c.linkedProperties.map((p) => p.title).join(', ')}
                  </small>
                )}
                <div className="otp-row">
                  <input
                    placeholder="Add customer note…"
                    value={custNotes[c.id] || ''}
                    onChange={(e) => setCustNotes({ ...custNotes, [c.id]: e.target.value })}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    disabled={busy || !custNotes[c.id]?.trim()}
                    onClick={() =>
                      runAction(async () => {
                        await crmApi.addCustomerNote(c.id, custNotes[c.id]);
                        setCustNotes((prev) => ({ ...prev, [c.id]: '' }));
                      }, 'Customer note saved.')
                    }
                  >
                    Save Note
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 3. FOLLOW-UPS & REMINDERS */}
      {subTab === 'reminders' && reminders && (
        <div className="stack">
          <form
            className="card stack-tight"
            onSubmit={(e) => {
              e.preventDefault();
              runAction(async () => {
                await crmApi.createReminder(remForm);
                setRemForm({ title: '', dueAt: '', note: '', leadId: '' });
              }, 'Follow-up reminder created.');
            }}
          >
            <h3 style={{ margin: 0 }}>Create Follow-Up Reminder</h3>
            <div className="filters-grid">
              <input
                required
                placeholder="Reminder title (e.g. Call after loan sanction)"
                value={remForm.title}
                onChange={(e) => setRemForm({ ...remForm, title: e.target.value })}
              />
              <input
                required
                type="datetime-local"
                value={remForm.dueAt}
                onChange={(e) => setRemForm({ ...remForm, dueAt: e.target.value })}
              />
              <input
                placeholder="Note (optional)"
                value={remForm.note}
                onChange={(e) => setRemForm({ ...remForm, note: e.target.value })}
              />
              <Button type="submit" disabled={busy}>
                Add Reminder
              </Button>
            </div>
          </form>

          {reminders.length === 0 ? (
            <EmptyState title="No follow-up reminders" />
          ) : (
            reminders.map((r) => (
              <div key={r.id} className="card row-between">
                <div>
                  <div className="row-actions" style={{ marginBottom: '0.2rem' }}>
                    <span
                      className={`badge ${
                        r.effectiveStatus === CRM_REMINDER_STATUSES.OVERDUE
                          ? 'badge-rejected'
                          : r.effectiveStatus === CRM_REMINDER_STATUSES.COMPLETED
                            ? 'badge-approved'
                            : 'badge-pending'
                      }`}
                    >
                      {r.effectiveStatus}
                    </span>
                    <strong>{r.title}</strong>
                  </div>
                  <small className="text-muted">
                    Due: {new Date(r.dueAt).toLocaleString()}
                    {r.note ? ` · ${r.note}` : ''}
                  </small>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    runAction(() =>
                      crmApi.updateReminderStatus(
                        r.id,
                        r.status === CRM_REMINDER_STATUSES.COMPLETED
                          ? CRM_REMINDER_STATUSES.PENDING
                          : CRM_REMINDER_STATUSES.COMPLETED,
                      ),
                    )
                  }
                >
                  {r.status === CRM_REMINDER_STATUSES.COMPLETED ? 'Reopen' : 'Mark Done'}
                </Button>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. SITE VISIT CALENDAR */}
      {subTab === 'visits' && visits && (
        <div className="stack">
          {visits.length === 0 ? (
            <EmptyState
              title="No scheduled site visits"
              description="Site visit requests from buyers will appear in this calendar."
            />
          ) : (
            visits.map((v) => (
              <div key={v.id} className="card stack-tight">
                <div className="row-between">
                  <div>
                    <strong>
                      {v.contactUnlocked && v.buyerContact ? v.buyerContact.name : v.buyerAlias}
                    </strong>{' '}
                    — {v.property?.title || v.layout?.title}
                  </div>
                  <span className="badge badge-sponsored">{v.visitStatus}</span>
                </div>
                <small className="text-muted">
                  Date:{' '}
                  {v.preferredVisitDate
                    ? new Date(v.preferredVisitDate).toLocaleDateString()
                    : 'Not scheduled'}{' '}
                  {v.preferredVisitSlot ? `(${v.preferredVisitSlot})` : ''}
                </small>
                <div className="filters-grid">
                  <input
                    type="date"
                    value={
                      visitDates[v.id] ??
                      (v.preferredVisitDate ? v.preferredVisitDate.slice(0, 10) : '')
                    }
                    onChange={(e) => setVisitDates({ ...visitDates, [v.id]: e.target.value })}
                  />
                  <select
                    value={visitSlots[v.id] ?? v.preferredVisitSlot ?? VISIT_SLOTS[0]}
                    onChange={(e) => setVisitSlots({ ...visitSlots, [v.id]: e.target.value })}
                  >
                    {VISIT_SLOTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <div className="row-actions">
                    <Button
                      variant="success"
                      size="sm"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () =>
                            crmApi.updateVisit(v.id, {
                              visitStatus: 'confirmed',
                              preferredVisitDate: visitDates[v.id],
                              preferredVisitSlot: visitSlots[v.id],
                            }),
                          'Visit confirmed.',
                        )
                      }
                    >
                      Confirm
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () =>
                            crmApi.updateVisit(v.id, {
                              visitStatus: 'rescheduled',
                              preferredVisitDate: visitDates[v.id],
                              preferredVisitSlot: visitSlots[v.id],
                            }),
                          'Visit rescheduled.',
                        )
                      }
                    >
                      Reschedule
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runAction(
                          () => crmApi.updateVisit(v.id, { visitStatus: 'cancelled' }),
                          'Visit cancelled.',
                        )
                      }
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 5. PREMIUM CRM ANALYTICS */}
      {subTab === 'analytics' && (
        <div className="stack">
          {!isPremium ? (
            <EmptyState
              title="Advanced CRM Reports require Premium"
              description="Upgrade to Premium for stage-by-stage conversion funnel analytics, custom stages, and team assignment."
              action={
                onUpgradeClick && (
                  <Button type="button" onClick={onUpgradeClick}>
                    Upgrade to Premium
                  </Button>
                )
              }
            />
          ) : (
            crmAnalytics && (
              <div className="card stack-tight">
                <h3>Lead Conversion Funnel</h3>
                <p>
                  Total Leads: <strong>{crmAnalytics.totalLeads}</strong> · Converted:{' '}
                  <strong>{crmAnalytics.convertedLeads}</strong> · Conversion Rate:{' '}
                  <strong style={{ color: 'var(--primary-strong)' }}>
                    {crmAnalytics.conversionRatePercent}%
                  </strong>
                </p>
                <div className="chip-group">
                  {Object.entries(crmAnalytics.stageBreakdown || {}).map(([st, cnt]) => (
                    <span key={st} className="chip">
                      {st.replace(/_/g, ' ')}: <strong>{cnt}</strong>
                    </span>
                  ))}
                </div>
              </div>
            )
          )}
        </div>
      )}
    </div>
  );
}
