import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CRM_LEAD_STAGES, CRM_REMINDER_STATUSES, VISIT_SLOTS } from '@uniihub/shared';
import { crmApi } from '../lib/coreApi.js';
import { propertyApi } from '../modules/property/api.js';
import Button from './Button.jsx';
import ConfirmDialog from './ConfirmDialog.jsx';
import EmptyState from './EmptyState.jsx';
import ErrorMessage from './ErrorMessage.jsx';
import FormField from './FormField.jsx';
import { IconPlus } from './Icons.jsx';
import Loader from './Loader.jsx';

const LEAD_SOURCES = [
  { value: 'walk_in', label: 'Walk-in' },
  { value: 'phone_call', label: 'Phone Call' },
  { value: 'referral', label: 'Referral' },
  { value: 'portal', label: 'Property Portal' },
  { value: 'social_media', label: 'Social Media' },
  { value: 'platform_enquiry', label: 'UniiHub Enquiry' },
];

const PAYMENT_REMINDER_STATUSES = [
  { value: 'pending', label: 'Pending' },
  { value: 'reminder_sent', label: 'Reminder Sent' },
  { value: 'partially_paid', label: 'Partially Paid' },
  { value: 'paid', label: 'Paid (Tracked)' },
  { value: 'overdue', label: 'Overdue' },
];

function formatLimit(val) {
  if (val == null || val >= 900000) return 'Unlimited';
  return String(val);
}

function formatStage(s = '') {
  return String(s).replace(/_/g, ' ');
}

export default function CrmWorkspacePanel({ isPremium, onUpgradeClick }) {
  const [subTab, setSubTab] = useState('leads');
  const [leadViewMode, setLeadViewMode] = useState('table'); // 'table' | 'kanban'
  const [overview, setOverview] = useState(null);
  const [leadsData, setLeadsData] = useState(null);
  const [customers, setCustomers] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [paymentReminders, setPaymentReminders] = useState([]);
  const [visits, setVisits] = useState([]);
  const [myProperties, setMyProperties] = useState([]);
  const [crmAnalytics, setCrmAnalytics] = useState(null);

  const [error, setError] = useState(null);
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Filters
  const [leadFilter, setLeadFilter] = useState({ stage: '', q: '', unlockedOnly: false });
  const [customStagesInput, setCustomStagesInput] = useState('');

  // Popups / Modals
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [leadForm, setLeadForm] = useState({
    name: '',
    phone: '',
    email: '',
    propertyId: '',
    requirement: '',
    budget: '',
    leadSource: 'walk_in',
    stage: 'new',
    note: '',
  });

  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [detailNote, setDetailNote] = useState('');
  const [quickFollowupOpen, setQuickFollowupOpen] = useState(false);

  const [custModalOpen, setCustModalOpen] = useState(false);
  const [custForm, setCustForm] = useState({
    name: '',
    phone: '',
    email: '',
    preferredCity: '',
    budgetMax: '',
    note: '',
  });
  const [custNotes, setCustNotes] = useState({});

  const [remModalOpen, setRemModalOpen] = useState(false);
  const [remForm, setRemForm] = useState({ title: '', dueAt: '', note: '', leadId: '' });
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');

  const [payRemModalOpen, setPayRemModalOpen] = useState(false);
  const [payRemForm, setPayRemForm] = useState({
    customerName: '',
    customerId: '',
    purpose: '',
    expectedAmount: '',
    dueDate: '',
    status: 'pending',
    note: '',
  });
  const [deletePayRemId, setDeletePayRemId] = useState('');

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
      crmApi.listPaymentReminders().catch(() => ({ paymentReminders: [] })),
      crmApi.listVisits(),
      propertyApi.listMine().catch(() => []),
    ])
      .then(([ov, ld, cu, rm, prm, vs, props]) => {
        setOverview(ov);
        setLeadsData(ld);
        setCustomers(cu.customers || []);
        setReminders(rm.reminders || []);
        setPaymentReminders(prm.paymentReminders || []);
        setVisits(vs.visits || []);
        setMyProperties(props || []);
        if (ov.customStages?.length && !customStagesInput) {
          setCustomStagesInput(ov.customStages.join(', '));
        }
      })
      .catch(setError);
  }, [leadFilter.stage, leadFilter.q, leadFilter.unlockedOnly, customStagesInput]);

  useEffect(loadAll, [loadAll]);

  useEffect(() => {
    if (subTab === 'reports' && isPremium) {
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
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const leads = leadsData?.items || [];
  const selectedLead = leads.find((l) => l.id === selectedLeadId) || null;
  const sc = overview?.stageCounts || {};

  const nextFollowupForLead = (leadId) => {
    const pending = reminders
      .filter((r) => r.leadId === leadId && r.status === CRM_REMINDER_STATUSES.PENDING)
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    return pending[0] || null;
  };

  const handleCreateLead = async (e) => {
    e.preventDefault();
    const ok = await runAction(
      () =>
        crmApi.createLead({
          ...leadForm,
          budget: leadForm.budget ? Number(leadForm.budget) : undefined,
        }),
      'Lead added successfully.',
    );
    if (ok) {
      setAddLeadOpen(false);
      setLeadForm({
        name: '',
        phone: '',
        email: '',
        propertyId: '',
        requirement: '',
        budget: '',
        leadSource: 'walk_in',
        stage: 'new',
        note: '',
      });
    }
  };

  const handleCreateReminder = async (e) => {
    e.preventDefault();
    const ok = await runAction(
      () => crmApi.createReminder(remForm),
      'Follow-up reminder scheduled successfully.',
    );
    if (ok) {
      setRemModalOpen(false);
      setQuickFollowupOpen(false);
      setRemForm({ title: '', dueAt: '', note: '', leadId: '' });
    }
  };

  const handleCreatePaymentReminder = async (e) => {
    e.preventDefault();
    const ok = await runAction(
      () =>
        crmApi.createPaymentReminder({
          ...payRemForm,
          expectedAmount: Number(payRemForm.expectedAmount),
        }),
      'Manual payment reminder recorded.',
    );
    if (ok) {
      setPayRemModalOpen(false);
      setPayRemForm({
        customerName: '',
        customerId: '',
        purpose: '',
        expectedAmount: '',
        dueDate: '',
        status: 'pending',
        note: '',
      });
    }
  };

  return (
    <div className="stack">
      {/* CRM HEADER (No Add Property button — clean Add Lead action) */}
      <div className="page-header">
        <div>
          <h1>CRM Workspace</h1>
          <p className="text-muted" style={{ margin: 0 }}>
            Manage buyer &amp; tenant leads, customer relationships, follow-ups, site visits, and
            payment schedules.
          </p>
        </div>
        <div className="row-actions">
          <Button type="button" onClick={() => setAddLeadOpen(true)}>
            <IconPlus size={16} />
            Add Lead
          </Button>
        </div>
      </div>

      {/* 6 CRM OVERVIEW KPI CARDS */}
      <div className="kpi-grid" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))' }}>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>Total Leads</small>
            <div className="kpi-value-row">
              <strong>{overview?.usage?.totalLeadsCount ?? leads.length}</strong>
            </div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>New Leads</small>
            <div className="kpi-value-row">
              <strong>{sc.new ?? 0}</strong>
            </div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>Contacted</small>
            <div className="kpi-value-row">
              <strong>{sc.contacted ?? 0}</strong>
            </div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>Interested</small>
            <div className="kpi-value-row">
              <strong>{sc.interested ?? 0}</strong>
            </div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>Site Visits</small>
            <div className="kpi-value-row">
              <strong>{(sc.site_visit_scheduled ?? 0) || visits.length}</strong>
            </div>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-meta">
            <small>Converted</small>
            <div className="kpi-value-row">
              <strong>{sc.converted ?? 0}</strong>
            </div>
          </div>
        </div>
      </div>

      {/* Plan Quota Strip */}
      {overview && (
        <div className="card-subtle row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
          <div className="row-actions" style={{ flexWrap: 'wrap' }}>
            <span className={`badge ${isPremium ? 'badge-sponsored' : 'badge-draft'}`}>
              {isPremium ? 'Premium CRM' : 'Free Basic CRM'}
            </span>
            {overview.usage.overdueRemindersCount > 0 && (
              <span className="badge badge-rejected">
                {overview.usage.overdueRemindersCount} Overdue Follow-up(s)
              </span>
            )}
            <small className="text-muted">
              Monthly Leads: <strong>{overview.usage.monthlyLeadsCount}</strong> /{' '}
              {formatLimit(overview.limits.maxMonthlyLeads)} · Customers:{' '}
              <strong>{overview.usage.customersCount}</strong> /{' '}
              {formatLimit(overview.limits.maxCustomers)} · Active Reminders:{' '}
              <strong>{overview.usage.activeRemindersCount}</strong> /{' '}
              {formatLimit(overview.limits.maxActiveReminders)}
            </small>
          </div>
          {!isPremium && onUpgradeClick && (
            <button type="button" className="link-btn" onClick={onUpgradeClick}>
              Upgrade to Premium →
            </button>
          )}
        </div>
      )}

      {/* 5 CLEAR CRM SECTIONS */}
      <div className="tab-bar" role="tablist" aria-label="CRM sections">
        {[
          { id: 'leads', label: `Leads (${leads.length})` },
          { id: 'customers', label: `Customers (${customers.length})` },
          {
            id: 'followups',
            label: `Follow-ups (${reminders.length + paymentReminders.length})`,
          },
          { id: 'visits', label: `Site Visits (${visits.length})` },
          { id: 'reports', label: 'CRM Reports' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={subTab === t.id}
            className={`tab-btn ${subTab === t.id ? 'active' : ''}`}
            onClick={() => {
              setSubTab(t.id);
              setInfo('');
              setError(null);
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      <ErrorMessage error={error} />
      {info && <div className="alert alert-success">{info}</div>}
      {!overview && !error && <Loader cards={2} text="Loading CRM workspace…" />}

      {/* 1. LEADS TABLE & PIPELINE */}
      {subTab === 'leads' && (
        <div className="stack">
          <div className="card stack-tight">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div className="chip-group">
                <button
                  type="button"
                  className={`chip-btn ${leadViewMode === 'table' ? 'active' : ''}`}
                  onClick={() => setLeadViewMode('table')}
                >
                  Table View
                </button>
                <button
                  type="button"
                  className={`chip-btn ${leadViewMode === 'kanban' ? 'active' : ''}`}
                  onClick={() => setLeadViewMode('kanban')}
                >
                  Kanban Pipeline
                </button>
              </div>

              <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                <input
                  placeholder="Search customer, property, locality…"
                  value={leadFilter.q}
                  onChange={(e) => setLeadFilter((f) => ({ ...f, q: e.target.value }))}
                  style={{ minWidth: '220px' }}
                />
                <select
                  aria-label="Filter by stage"
                  value={leadFilter.stage}
                  onChange={(e) => setLeadFilter((f) => ({ ...f, stage: e.target.value }))}
                >
                  <option value="">All Stages</option>
                  {CRM_LEAD_STAGES.map((s) => (
                    <option key={s} value={s}>
                      {formatStage(s)}
                    </option>
                  ))}
                </select>
                <label className="checkbox-row" style={{ fontSize: 'var(--text-xs)' }}>
                  <input
                    type="checkbox"
                    checked={leadFilter.unlockedOnly}
                    onChange={(e) =>
                      setLeadFilter((f) => ({ ...f, unlockedOnly: e.target.checked }))
                    }
                  />
                  <span>Unlocked contacts only</span>
                </label>
              </div>
            </div>
          </div>

          {leads.length === 0 ? (
            <EmptyState
              title="No CRM leads yet"
              description="Platform property enquiries appear here automatically, or click Add Lead to record a walk-in or phone enquiry."
              action={
                <Button type="button" onClick={() => setAddLeadOpen(true)}>
                  + Add First Lead
                </Button>
              }
            />
          ) : leadViewMode === 'table' ? (
            <div className="table-panel">
              <table className="table">
                <thead>
                  <tr>
                    <th>Customer Name</th>
                    <th>Mobile</th>
                    <th>Interested Property</th>
                    <th>Budget</th>
                    <th>Source</th>
                    <th>Stage</th>
                    <th>Assigned</th>
                    <th>Last Contact</th>
                    <th>Next Follow-up</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {leads.map((lead) => {
                    const nextRem = nextFollowupForLead(lead.id);
                    return (
                      <tr key={lead.id}>
                        <td data-label="Customer">
                          <strong>{lead.buyerContact?.name || lead.buyerAlias}</strong>
                        </td>
                        <td data-label="Mobile">
                          {lead.contactUnlocked && lead.buyerContact?.phone ? (
                            `+91 ${lead.buyerContact.phone}`
                          ) : (
                            <span className="badge badge-draft">Protected</span>
                          )}
                        </td>
                        <td data-label="Property">
                          {lead.property?.title || lead.layout?.title || 'General Requirement'}
                        </td>
                        <td data-label="Budget">
                          {lead.budget
                            ? `₹${Number(lead.budget).toLocaleString('en-IN')}`
                            : lead.property?.price
                              ? `₹${Number(lead.property.price).toLocaleString('en-IN')}`
                              : '—'}
                        </td>
                        <td data-label="Source">{formatStage(lead.leadSource || 'enquiry')}</td>
                        <td data-label="Stage">
                          <select
                            aria-label="Lead stage"
                            value={lead.stage}
                            disabled={busy}
                            onChange={(e) =>
                              runAction(
                                () => crmApi.updateLead(lead.id, { stage: e.target.value }),
                                'Lead stage updated.',
                              )
                            }
                          >
                            {CRM_LEAD_STAGES.map((s) => (
                              <option key={s} value={s}>
                                {formatStage(s)}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td data-label="Assigned">{lead.assignedTo?.name || 'Self'}</td>
                        <td data-label="Last Contact">
                          {new Date(lead.updatedAt || lead.createdAt).toLocaleDateString()}
                        </td>
                        <td data-label="Next Follow-up">
                          {nextRem ? (
                            <span
                              className={`badge ${
                                nextRem.effectiveStatus === 'overdue'
                                  ? 'badge-rejected'
                                  : 'badge-pending'
                              }`}
                            >
                              {new Date(nextRem.dueAt).toLocaleDateString()}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-label="Actions">
                          <div className="row-actions">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setSelectedLeadId(lead.id)}
                            >
                              View
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setRemForm({
                                  title: `Follow up with ${lead.buyerContact?.name || lead.buyerAlias}`,
                                  dueAt: '',
                                  note: '',
                                  leadId: lead.id,
                                });
                                setQuickFollowupOpen(true);
                              }}
                            >
                              Follow-up
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: '0.85rem',
              }}
            >
              {CRM_LEAD_STAGES.map((stage) => {
                const col = leads.filter((l) => l.stage === stage);
                return (
                  <div key={stage} className="card-subtle stack-tight">
                    <div className="row-between">
                      <strong style={{ textTransform: 'capitalize' }}>{formatStage(stage)}</strong>
                      <span className="badge badge-draft">{col.length}</span>
                    </div>
                    {col.map((l) => (
                      <div
                        key={l.id}
                        className="card stack-tight"
                        style={{ padding: '0.75rem', cursor: 'pointer' }}
                        onClick={() => setSelectedLeadId(l.id)}
                      >
                        <strong>{l.buyerContact?.name || l.buyerAlias}</strong>
                        <small className="text-muted">
                          {l.property?.title || l.message?.slice(0, 48)}
                        </small>
                      </div>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 2. CUSTOMERS */}
      {subTab === 'customers' && (
        <div className="stack">
          <div className="row-between">
            <h3 style={{ margin: 0 }}>Customer Directory ({customers.length})</h3>
            <Button type="button" size="sm" onClick={() => setCustModalOpen(true)}>
              + Add Customer
            </Button>
          </div>

          {customers.length === 0 ? (
            <EmptyState
              title="No customers recorded yet"
              description="Platform enquirers and manual leads are deduplicated automatically into customer profiles."
            />
          ) : (
            <div className="table-panel">
              <table className="table">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Contact</th>
                    <th>Source</th>
                    <th>Preferred City</th>
                    <th>Max Budget</th>
                    <th>Quick Note</th>
                  </tr>
                </thead>
                <tbody>
                  {customers.map((c) => (
                    <tr key={c.id}>
                      <td data-label="Name"><strong>{c.name}</strong></td>
                      <td data-label="Contact">
                        {c.contactUnlocked && c.phone ? (
                          `+91 ${c.phone}${c.email ? ` · ${c.email}` : ''}`
                        ) : (
                          <span className="badge badge-draft">Protected until unlock</span>
                        )}
                      </td>
                      <td data-label="Source">{formatStage(c.source)}</td>
                      <td data-label="City">{c.preferredCity || '—'}</td>
                      <td data-label="Budget">
                        {c.budgetMax ? `₹${Number(c.budgetMax).toLocaleString('en-IN')}` : '—'}
                      </td>
                      <td data-label="Note">
                        <div className="row-actions">
                          <input
                            placeholder="Add interaction note…"
                            value={custNotes[c.id] || ''}
                            onChange={(e) =>
                              setCustNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                            }
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy || !(custNotes[c.id] || '').trim()}
                            onClick={async () => {
                              const ok = await runAction(
                                () => crmApi.addCustomerNote(c.id, custNotes[c.id]),
                                'Customer note saved.',
                              );
                              if (ok) setCustNotes((prev) => ({ ...prev, [c.id]: '' }));
                            }}
                          >
                            Save
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 3. FOLLOW-UPS & MANUAL PAYMENT REMINDERS */}
      {subTab === 'followups' && (
        <div className="stack">
          <div className="card stack">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0 }}>Follow-up Reminders</h3>
                <small className="text-muted">
                  Schedule calls, document checks, and buyer callbacks.
                </small>
              </div>
              <Button type="button" size="sm" onClick={() => setRemModalOpen(true)}>
                + Schedule Follow-up
              </Button>
            </div>

            {reminders.length === 0 ? (
              <p className="text-muted" style={{ margin: 0 }}>No follow-up reminders scheduled.</p>
            ) : (
              reminders.map((r) => (
                <div key={r.id} className="card-subtle row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div>
                    <div className="row-actions">
                      <strong>{r.title}</strong>
                      <span
                        className={`badge ${
                          r.effectiveStatus === 'overdue'
                            ? 'badge-rejected'
                            : r.status === 'completed'
                              ? 'badge-approved'
                              : 'badge-pending'
                        }`}
                      >
                        {r.effectiveStatus || r.status}
                      </span>
                    </div>
                    <small className="text-muted">
                      Due: {new Date(r.dueAt).toLocaleString()}
                      {r.leadTitle ? ` · ${r.leadTitle}` : ''}
                      {r.note ? ` — ${r.note}` : ''}
                    </small>
                  </div>
                  <div className="row-actions">
                    {r.status !== CRM_REMINDER_STATUSES.COMPLETED && (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setRescheduleTarget(r);
                            setRescheduleDate(new Date(r.dueAt).toISOString().slice(0, 16));
                          }}
                        >
                          Reschedule
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            runAction(
                              () =>
                                crmApi.updateReminderStatus(r.id, CRM_REMINDER_STATUSES.COMPLETED),
                              'Follow-up marked completed.',
                            )
                          }
                        >
                          Mark Done
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>

          {/* MANUAL PAYMENT REMINDERS (CRM Tracking Only) */}
          <div className="card stack">
            <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0 }}>Manual Payment Reminders (CRM Tracker)</h3>
                <small className="text-muted">
                  CRM tracking only for token, rent deposit, or brokerage follow-ups. Does not
                  modify or verify Razorpay platform payments.
                </small>
              </div>
              <Button type="button" size="sm" variant="outline" onClick={() => setPayRemModalOpen(true)}>
                + Add Payment Reminder
              </Button>
            </div>

            {paymentReminders.length === 0 ? (
              <p className="text-muted" style={{ margin: 0 }}>
                No manual payment reminders recorded yet.
              </p>
            ) : (
              <div className="table-panel">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Customer</th>
                      <th>Purpose</th>
                      <th>Expected Amount</th>
                      <th>Due Date</th>
                      <th>Tracking Status</th>
                      <th>Notes</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paymentReminders.map((pr) => (
                      <tr key={pr.id}>
                        <td data-label="Customer"><strong>{pr.customerName}</strong></td>
                        <td data-label="Purpose">{pr.purpose}</td>
                        <td data-label="Amount">
                          ₹{Number(pr.expectedAmount).toLocaleString('en-IN')}
                        </td>
                        <td data-label="Due Date">
                          {new Date(pr.dueDate).toLocaleDateString()}
                        </td>
                        <td data-label="Status">
                          <select
                            value={pr.status}
                            disabled={busy}
                            onChange={(e) =>
                              runAction(
                                () =>
                                  crmApi.updatePaymentReminder(pr.id, { status: e.target.value }),
                                'Payment tracking status updated.',
                              )
                            }
                          >
                            {PAYMENT_REMINDER_STATUSES.map((st) => (
                              <option key={st.value} value={st.value}>
                                {st.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td data-label="Notes">{pr.note || '—'}</td>
                        <td data-label="Action">
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            onClick={() => setDeletePayRemId(pr.id)}
                          >
                            Remove
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 4. SITE VISITS */}
      {subTab === 'visits' && (
        <div className="stack">
          {visits.length === 0 ? (
            <EmptyState
              title="No site visits scheduled yet"
              description="Buyer site visit requests and visits scheduled from Lead Details appear here."
            />
          ) : (
            visits.map((v) => (
              <div key={v.id} className="card stack-tight">
                <div className="row-between">
                  <div>
                    <strong>{v.property?.title || v.layout?.title || 'Property Visit'}</strong>
                    <div className="text-muted" style={{ fontSize: 'var(--text-xs)' }}>
                      {v.buyerContact?.name || v.buyerAlias} ·{' '}
                      {v.preferredVisitDate
                        ? new Date(v.preferredVisitDate).toLocaleDateString()
                        : 'Date TBD'}{' '}
                      {v.preferredVisitSlot ? `(${v.preferredVisitSlot})` : ''}
                    </div>
                  </div>
                  <span className="badge badge-pending">{v.visitStatus}</span>
                </div>
                <div className="row-actions" style={{ flexWrap: 'wrap' }}>
                  <input
                    type="date"
                    value={visitDates[v.id] || ''}
                    onChange={(e) =>
                      setVisitDates((prev) => ({ ...prev, [v.id]: e.target.value }))
                    }
                  />
                  <select
                    value={visitSlots[v.id] || v.preferredVisitSlot || VISIT_SLOTS[0]}
                    onChange={(e) =>
                      setVisitSlots((prev) => ({ ...prev, [v.id]: e.target.value }))
                    }
                  >
                    {VISIT_SLOTS.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <Button
                    type="button"
                    size="sm"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () =>
                          crmApi.updateVisit(v.id, {
                            visitStatus: 'confirmed',
                            ...(visitDates[v.id] && { preferredVisitDate: visitDates[v.id] }),
                            preferredVisitSlot: visitSlots[v.id] || v.preferredVisitSlot || VISIT_SLOTS[0],
                          }),
                        'Site visit confirmed.',
                      )
                    }
                  >
                    Confirm / Reschedule
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () => crmApi.updateVisit(v.id, { visitStatus: 'completed' }),
                        'Site visit marked completed.',
                      )
                    }
                  >
                    Mark Completed
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="danger"
                    disabled={busy}
                    onClick={() =>
                      runAction(
                        () => crmApi.updateVisit(v.id, { visitStatus: 'cancelled' }),
                        'Site visit cancelled.',
                      )
                    }
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 5. CRM REPORTS */}
      {subTab === 'reports' && (
        <div className="stack">
          {!isPremium ? (
            <EmptyState
              title="CRM Conversion Reports require Premium"
              description="Upgrade to Premium to view funnel conversion rates and stage distribution reports."
              action={
                onUpgradeClick ? (
                  <Button type="button" onClick={onUpgradeClick}>
                    Choose Premium Plan
                  </Button>
                ) : null
              }
            />
          ) : !crmAnalytics ? (
            <Loader text="Loading CRM conversion reports…" />
          ) : (
            <div className="stack">
              <div className="kpi-grid">
                <div className="kpi-card">
                  <div className="kpi-meta">
                    <small>Total Funnel Leads</small>
                    <div className="kpi-value-row"><strong>{crmAnalytics.totalLeads}</strong></div>
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-meta">
                    <small>Converted Deals</small>
                    <div className="kpi-value-row"><strong>{crmAnalytics.convertedLeads}</strong></div>
                  </div>
                </div>
                <div className="kpi-card">
                  <div className="kpi-meta">
                    <small>Conversion Rate</small>
                    <div className="kpi-value-row"><strong>{crmAnalytics.conversionRatePercent}%</strong></div>
                  </div>
                </div>
              </div>

              <div className="card stack-tight">
                <h3 style={{ margin: 0 }}>Leads by Stage</h3>
                <div className="specs-strip">
                  {CRM_LEAD_STAGES.map((st) => (
                    <div key={st} className="spec-cell">
                      <span>{formatStage(st)}</span>
                      <strong>{crmAnalytics.stageBreakdown?.[st] || 0}</strong>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* POPUP A: ADD LEAD MODAL */}
      {addLeadOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Lead">
          <form
            onSubmit={handleCreateLead}
            className="modal-card stack-tight"
            style={{ maxWidth: '580px', width: '94%', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="row-between">
              <h3 style={{ margin: 0 }}>Add New CRM Lead</h3>
              <button type="button" className="link-btn" onClick={() => setAddLeadOpen(false)}>
                ✕
              </button>
            </div>

            <div className="form-grid">
              <FormField
                label="Customer Name *"
                required
                value={leadForm.name}
                onChange={(e) => setLeadForm({ ...leadForm, name: e.target.value })}
                placeholder="Rohit Deshmukh"
              />
              <FormField
                label="10-Digit Mobile Number *"
                required
                value={leadForm.phone}
                onChange={(e) => setLeadForm({ ...leadForm, phone: e.target.value })}
                placeholder="9876543210"
              />
              <FormField
                label="Email (Optional)"
                type="email"
                value={leadForm.email}
                onChange={(e) => setLeadForm({ ...leadForm, email: e.target.value })}
                placeholder="rohit@example.com"
              />
              <FormField
                label="Budget (₹, Optional)"
                type="number"
                min="0"
                value={leadForm.budget}
                onChange={(e) => setLeadForm({ ...leadForm, budget: e.target.value })}
                placeholder="6500000"
              />
              <FormField
                as="select"
                label="Interested Property"
                value={leadForm.propertyId}
                onChange={(e) => setLeadForm({ ...leadForm, propertyId: e.target.value })}
              >
                <option value="">— General Requirement —</option>
                {myProperties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} ({p.locality})
                  </option>
                ))}
              </FormField>
              <FormField
                as="select"
                label="Lead Source"
                value={leadForm.leadSource}
                onChange={(e) => setLeadForm({ ...leadForm, leadSource: e.target.value })}
              >
                {LEAD_SOURCES.filter((s) => s.value !== 'platform_enquiry').map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </FormField>
              <FormField
                as="select"
                label="Initial Stage"
                value={leadForm.stage}
                onChange={(e) => setLeadForm({ ...leadForm, stage: e.target.value })}
              >
                {CRM_LEAD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {formatStage(s)}
                  </option>
                ))}
              </FormField>
            </div>

            <FormField
              as="textarea"
              rows={2}
              label="Customer Requirement *"
              required
              value={leadForm.requirement}
              onChange={(e) => setLeadForm({ ...leadForm, requirement: e.target.value })}
              placeholder="Looking for 3 BHK east-facing flat near metro with covered parking"
            />
            <FormField
              label="Internal Notes (Optional)"
              value={leadForm.note}
              onChange={(e) => setLeadForm({ ...leadForm, note: e.target.value })}
              placeholder="Prefers weekend visit"
            />

            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="outline" onClick={() => setAddLeadOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save Lead
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* POPUP C: LEAD DETAILS MODAL */}
      {selectedLead && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Lead Details">
          <div
            className="modal-card stack"
            style={{ maxWidth: '640px', width: '94%', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="row-between">
              <div>
                <h3 style={{ margin: 0 }}>
                  {selectedLead.buyerContact?.name || selectedLead.buyerAlias}
                </h3>
                <small className="text-muted">
                  Source: {formatStage(selectedLead.leadSource || 'enquiry')} · Created{' '}
                  {new Date(selectedLead.createdAt).toLocaleString()}
                </small>
              </div>
              <button type="button" className="link-btn" onClick={() => setSelectedLeadId('')}>
                ✕
              </button>
            </div>

            <div className="card-subtle stack-tight">
              <div className="row-between" style={{ flexWrap: 'wrap', gap: '0.5rem' }}>
                <div>
                  <strong>Contact Status:</strong>{' '}
                  {selectedLead.contactUnlocked && selectedLead.buyerContact ? (
                    <span>
                      +91 {selectedLead.buyerContact.phone}
                      {selectedLead.buyerContact.email ? ` · ${selectedLead.buyerContact.email}` : ''}
                    </span>
                  ) : (
                    <span className="text-muted">
                      Protected until buyer unlocks contact on UniiHub
                    </span>
                  )}
                </div>
                {selectedLead.contactUnlocked && selectedLead.buyerContact?.callUrl && (
                  <div className="row-actions">
                    <a href={selectedLead.buyerContact.callUrl} className="btn btn-sm btn-outline">
                      Call
                    </a>
                    <a
                      href={selectedLead.buyerContact.whatsappUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-sm"
                    >
                      WhatsApp
                    </a>
                  </div>
                )}
              </div>
              <div>
                <strong>Property / Requirement:</strong>{' '}
                {selectedLead.property ? (
                  <Link to={`/properties/${selectedLead.property.id}`}>
                    {selectedLead.property.title} ({selectedLead.property.locality})
                  </Link>
                ) : (
                  'General Requirement'
                )}
              </div>
              <p style={{ margin: 0 }}>{selectedLead.message}</p>
            </div>

            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>Stage:</label>
              <select
                value={selectedLead.stage}
                disabled={busy}
                onChange={(e) =>
                  runAction(
                    () => crmApi.updateLead(selectedLead.id, { stage: e.target.value }),
                    'Lead stage updated.',
                  )
                }
              >
                {CRM_LEAD_STAGES.map((s) => (
                  <option key={s} value={s}>
                    {formatStage(s)}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => {
                  setRemForm({
                    title: `Follow up with ${selectedLead.buyerContact?.name || selectedLead.buyerAlias}`,
                    dueAt: '',
                    note: '',
                    leadId: selectedLead.id,
                  });
                  setQuickFollowupOpen(true);
                }}
              >
                + Schedule Follow-up
              </Button>
            </div>

            <div className="stack-tight">
              <strong>Notes ({selectedLead.notes?.length || 0})</strong>
              <div className="row-actions">
                <input
                  placeholder="Write a note about this lead…"
                  value={detailNote}
                  onChange={(e) => setDetailNote(e.target.value)}
                  style={{ flex: 1 }}
                />
                <Button
                  type="button"
                  size="sm"
                  disabled={busy || !detailNote.trim()}
                  onClick={async () => {
                    const ok = await runAction(
                      () => crmApi.updateLead(selectedLead.id, { note: detailNote }),
                      'Lead note added.',
                    );
                    if (ok) setDetailNote('');
                  }}
                >
                  Add Note
                </Button>
              </div>
              {(selectedLead.notes || []).map((n) => (
                <div key={n._id || n.createdAt} className="card-subtle">
                  <div>{n.text}</div>
                  <small className="text-muted">{new Date(n.createdAt).toLocaleString()}</small>
                </div>
              ))}
            </div>

            <div className="stack-tight">
              <strong>Activity History</strong>
              {(selectedLead.activities || []).slice(0, 6).map((a, idx) => (
                <small key={a._id || idx} className="text-muted">
                  • {a.summary} ({new Date(a.createdAt).toLocaleString()})
                </small>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* SCHEDULE FOLLOW-UP MODAL */}
      {(remModalOpen || quickFollowupOpen) && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Schedule Follow-up">
          <form onSubmit={handleCreateReminder} className="modal-card stack-tight" style={{ maxWidth: '460px', width: '92%' }}>
            <h3 style={{ margin: 0 }}>Schedule Follow-up Reminder</h3>
            <FormField
              label="Reminder Title *"
              required
              value={remForm.title}
              onChange={(e) => setRemForm({ ...remForm, title: e.target.value })}
              placeholder="Call buyer regarding site visit"
            />
            <FormField
              label="Due Date & Time *"
              type="datetime-local"
              required
              value={remForm.dueAt}
              onChange={(e) => setRemForm({ ...remForm, dueAt: e.target.value })}
            />
            <FormField
              label="Notes (Optional)"
              value={remForm.note}
              onChange={(e) => setRemForm({ ...remForm, note: e.target.value })}
              placeholder="Share brochure & pricing sheet"
            />
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setRemModalOpen(false);
                  setQuickFollowupOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save Reminder
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* RESCHEDULE FOLLOW-UP MODAL */}
      {rescheduleTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Reschedule Reminder">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await runAction(
                () =>
                  crmApi.updateReminderStatus(rescheduleTarget.id, {
                    dueAt: new Date(rescheduleDate).toISOString(),
                  }),
                'Reminder rescheduled.',
              );
              if (ok) setRescheduleTarget(null);
            }}
            className="modal-card stack-tight"
            style={{ maxWidth: '420px', width: '92%' }}
          >
            <h3 style={{ margin: 0 }}>Reschedule: {rescheduleTarget.title}</h3>
            <FormField
              label="New Date & Time *"
              type="datetime-local"
              required
              value={rescheduleDate}
              onChange={(e) => setRescheduleDate(e.target.value)}
            />
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="outline" onClick={() => setRescheduleTarget(null)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Update Time
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* ADD CUSTOMER MODAL */}
      {custModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Customer">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const ok = await runAction(
                () =>
                  crmApi.createCustomer({
                    ...custForm,
                    budgetMax: custForm.budgetMax ? Number(custForm.budgetMax) : undefined,
                  }),
                'Customer profile added.',
              );
              if (ok) {
                setCustModalOpen(false);
                setCustForm({ name: '', phone: '', email: '', preferredCity: '', budgetMax: '', note: '' });
              }
            }}
            className="modal-card stack-tight"
            style={{ maxWidth: '480px', width: '92%' }}
          >
            <h3 style={{ margin: 0 }}>Add Customer Profile</h3>
            <FormField
              label="Full Name *"
              required
              value={custForm.name}
              onChange={(e) => setCustForm({ ...custForm, name: e.target.value })}
            />
            <FormField
              label="10-Digit Mobile *"
              required
              value={custForm.phone}
              onChange={(e) => setCustForm({ ...custForm, phone: e.target.value })}
            />
            <FormField
              label="Email"
              type="email"
              value={custForm.email}
              onChange={(e) => setCustForm({ ...custForm, email: e.target.value })}
            />
            <div className="form-grid">
              <FormField
                label="Preferred City"
                value={custForm.preferredCity}
                onChange={(e) => setCustForm({ ...custForm, preferredCity: e.target.value })}
              />
              <FormField
                label="Max Budget (₹)"
                type="number"
                value={custForm.budgetMax}
                onChange={(e) => setCustForm({ ...custForm, budgetMax: e.target.value })}
              />
            </div>
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="outline" onClick={() => setCustModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save Customer
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* MANUAL PAYMENT REMINDER MODAL */}
      {payRemModalOpen && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Add Payment Reminder">
          <form onSubmit={handleCreatePaymentReminder} className="modal-card stack-tight" style={{ maxWidth: '480px', width: '92%' }}>
            <h3 style={{ margin: 0 }}>Record Manual Payment Reminder</h3>
            <small className="text-muted">
              CRM tracking record only — does not charge customers or alter Razorpay payments.
            </small>
            <FormField
              label="Customer Name *"
              required
              value={payRemForm.customerName}
              onChange={(e) => setPayRemForm({ ...payRemForm, customerName: e.target.value })}
              placeholder="Priya Kulkarni"
            />
            <FormField
              label="Payment Purpose *"
              required
              value={payRemForm.purpose}
              onChange={(e) => setPayRemForm({ ...payRemForm, purpose: e.target.value })}
              placeholder="Booking Token / Rent Security Deposit / Brokerage"
            />
            <div className="form-grid">
              <FormField
                label="Expected Amount (₹) *"
                type="number"
                min="1"
                required
                value={payRemForm.expectedAmount}
                onChange={(e) => setPayRemForm({ ...payRemForm, expectedAmount: e.target.value })}
              />
              <FormField
                label="Due Date *"
                type="date"
                required
                value={payRemForm.dueDate}
                onChange={(e) => setPayRemForm({ ...payRemForm, dueDate: e.target.value })}
              />
            </div>
            <FormField
              as="select"
              label="Status"
              value={payRemForm.status}
              onChange={(e) => setPayRemForm({ ...payRemForm, status: e.target.value })}
            >
              {PAYMENT_REMINDER_STATUSES.map((st) => (
                <option key={st.value} value={st.value}>
                  {st.label}
                </option>
              ))}
            </FormField>
            <FormField
              label="Notes (Optional)"
              value={payRemForm.note}
              onChange={(e) => setPayRemForm({ ...payRemForm, note: e.target.value })}
            />
            <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
              <Button type="button" variant="outline" onClick={() => setPayRemModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                Save Payment Reminder
              </Button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deletePayRemId)}
        title="Remove Manual Payment Reminder?"
        message="This will remove the tracking reminder from your CRM."
        confirmLabel="Remove"
        busy={busy}
        onConfirm={async () => {
          const id = deletePayRemId;
          setDeletePayRemId('');
          await runAction(
            () => crmApi.deletePaymentReminder(id),
            'Manual payment reminder removed.',
          );
        }}
        onCancel={() => setDeletePayRemId('')}
      />
    </div>
  );
}
