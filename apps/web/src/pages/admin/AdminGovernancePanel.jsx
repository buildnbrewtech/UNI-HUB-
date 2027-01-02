import { useState } from 'react';
import { ADMIN_ROLES, ROLES } from '@uniihub/shared';
import Button from '../../components/Button.jsx';
import { adminDashboardApi } from '../../lib/coreApi.js';

export function AdminSupportTicketsPanel({ tickets, runAction, busyId }) {
  const [form, setForm] = useState({
    category: 'user_complaint',
    subject: '',
    description: '',
    priority: 'medium',
  });
  const [noteText, setNoteText] = useState({});

  const createTicket = (e) => {
    e.preventDefault();
    runAction(
      'create-ticket',
      async () => {
        await adminDashboardApi.createTicket(form);
        setForm((f) => ({ ...f, subject: '', description: '' }));
      },
      'Created support case.',
    );
  };

  return (
    <div className="stack">
      <form onSubmit={createTicket} className="card stack-tight">
        <h3 style={{ margin: 0 }}>Log Support / Complaint Case</h3>
        <div className="form-grid">
          <div className="field">
            <label>Category</label>
            <select
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
            >
              <option value="user_complaint">User Complaint</option>
              <option value="broker_complaint">Broker Complaint</option>
              <option value="listing_report">Reported Property</option>
              <option value="payment_issue">Payment Issue</option>
              <option value="other">Other</option>
            </select>
          </div>
          <div className="field">
            <label>Priority</label>
            <select
              value={form.priority}
              onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </div>
        </div>
        <div className="field">
          <label>Subject</label>
          <input
            required
            value={form.subject}
            onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
          />
        </div>
        <div className="field">
          <label>Description</label>
          <textarea
            rows={2}
            required
            value={form.description}
            onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
          />
        </div>
        <div>
          <Button size="sm" type="submit" disabled={busyId === 'create-ticket'}>
            Create Case
          </Button>
        </div>
      </form>

      {(tickets || []).map((t) => (
        <div key={t.id} className="card stack-tight">
          <div className="row-between">
            <div>
              <strong>{t.subject}</strong> · <span className="role-tag">{t.category}</span> ·{' '}
              <span className="badge badge-pending">{t.status}</span>
            </div>
            <div className="row-actions">
              <Button
                size="sm"
                variant="outline"
                type="button"
                onClick={() =>
                  runAction(
                    t.id,
                    () => adminDashboardApi.updateTicket(t.id, { status: 'in_progress' }),
                    'Marked in progress.',
                  )
                }
              >
                In Progress
              </Button>
              <Button
                size="sm"
                type="button"
                onClick={() =>
                  runAction(
                    t.id,
                    () => adminDashboardApi.updateTicket(t.id, { status: 'resolved' }),
                    'Marked resolved.',
                  )
                }
              >
                Resolve
              </Button>
            </div>
          </div>
          <p className="text-muted" style={{ margin: 0 }}>{t.description}</p>
          {t.internalNotes?.length > 0 && (
            <div className="card-subtle stack-tight">
              <small><strong>Internal Notes:</strong></small>
              {t.internalNotes.map((n, idx) => (
                <small key={idx}>
                  {n.authorEmail || 'Admin'}: {n.note}
                </small>
              ))}
            </div>
          )}
          <div className="row-actions">
            <input
              placeholder="Add internal note…"
              value={noteText[t.id] || ''}
              onChange={(e) => setNoteText((p) => ({ ...p, [t.id]: e.target.value }))}
              style={{ flex: 1, minHeight: '34px', padding: '0.25rem 0.6rem' }}
            />
            <Button
              size="sm"
              variant="outline"
              type="button"
              disabled={!(noteText[t.id] || '').trim()}
              onClick={() =>
                runAction(
                  t.id,
                  async () => {
                    await adminDashboardApi.addTicketNote(t.id, noteText[t.id]);
                    setNoteText((p) => ({ ...p, [t.id]: '' }));
                  },
                  'Added internal note.',
                )
              }
            >
              Add Note
            </Button>
          </div>
        </div>
      ))}
    </div>
  );
}

export function AdminStaffGovernancePanel({ staff, runAction, busyId }) {
  const [roleMap, setRoleMap] = useState({});
  const [newStaff, setNewStaff] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
  });

  const createStaff = (e) => {
    e.preventDefault();
    runAction(
      'create-staff',
      async () => {
        await adminDashboardApi.createStaff(newStaff);
        setNewStaff({
          name: '',
          email: '',
          phone: '',
          password: '',
          adminRole: ADMIN_ROLES.OPERATIONS_ADMIN,
        });
      },
      'Created new admin staff account.',
    );
  };

  return (
    <div className="stack">
      <form onSubmit={createStaff} className="card stack-tight">
        <h3 style={{ margin: 0 }}>Create Admin Staff Account</h3>
        <div className="form-grid">
          <div className="field">
            <label>Full Name</label>
            <input
              required
              value={newStaff.name}
              onChange={(e) => setNewStaff((s) => ({ ...s, name: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Email</label>
            <input
              type="email"
              required
              value={newStaff.email}
              onChange={(e) => setNewStaff((s) => ({ ...s, email: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Password (8+ chars)</label>
            <input
              type="password"
              required
              minLength={8}
              value={newStaff.password}
              onChange={(e) => setNewStaff((s) => ({ ...s, password: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Admin Role</label>
            <select
              value={newStaff.adminRole}
              onChange={(e) => setNewStaff((s) => ({ ...s, adminRole: e.target.value }))}
            >
              <option value={ADMIN_ROLES.OPERATIONS_ADMIN}>Operations Admin</option>
              <option value={ADMIN_ROLES.FINANCE_ADMIN}>Finance Admin</option>
              <option value={ADMIN_ROLES.SUPPORT_ADMIN}>Support Admin</option>
              <option value={ADMIN_ROLES.SERVICE_ADMIN}>Service Admin</option>
              <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
            </select>
          </div>
        </div>
        <div>
          <Button size="sm" type="submit" disabled={busyId === 'create-staff'}>
            Create Staff Account
          </Button>
        </div>
      </form>

      <div className="table-panel">
        <div className="table-toolbar">
          <strong>Admin Staff Accounts</strong>
          <small className="text-muted">{(staff || []).length} staff</small>
        </div>
        <div className="table-wrap">
          <table className="table responsive-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th>Roles</th>
              <th>Assign Role</th>
            </tr>
          </thead>
          <tbody>
            {(staff || []).map((st) => {
              const chosen = roleMap[st.id] || st.roles[0];
              return (
                <tr key={st.id}>
                  <td data-label="Name">{st.name}</td>
                  <td data-label="Email">{st.email}</td>
                  <td data-label="Roles">{st.roles.join(', ')}</td>
                  <td data-label="Assign">
                    <div className="row-actions">
                      <select
                        value={chosen}
                        onChange={(e) => setRoleMap((p) => ({ ...p, [st.id]: e.target.value }))}
                      >
                        <option value={ROLES.SUPER_ADMIN}>Super Admin</option>
                        <option value={ADMIN_ROLES.OPERATIONS_ADMIN}>Operations Admin</option>
                        <option value={ADMIN_ROLES.FINANCE_ADMIN}>Finance Admin</option>
                        <option value={ADMIN_ROLES.SUPPORT_ADMIN}>Support Admin</option>
                        <option value={ADMIN_ROLES.SERVICE_ADMIN}>Service Admin</option>
                        <option value="none">Revoke Admin</option>
                      </select>
                      <Button
                        size="sm"
                        type="button"
                        disabled={busyId === st.id}
                        onClick={() =>
                          runAction(
                            st.id,
                            () => adminDashboardApi.assignRole(st.id, chosen),
                            `Updated role for ${st.email}.`,
                          )
                        }
                      >
                        Save
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

export function AdminSettingsServicesPanel({ settings, services, integrations, canSuper, runAction }) {
  const [form, setForm] = useState({
    contactUnlockPriceInr: settings?.contactUnlockPriceInr ?? 199,
    gstRatePercent: settings?.gstRatePercent ?? 0,
    plotHoldHours: settings?.plotHoldHours ?? 24,
    reconfirmIntervalDays: settings?.reconfirmIntervalDays ?? 15,
    promotionDefaultDays: settings?.promotionDefaultDays ?? 14,
    promotionDefaultPriceInr: settings?.promotionDefaultPriceInr ?? 499,
    notificationsEnabled: settings?.notificationsEnabled ?? true,
  });

  return (
    <div className="stack">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          runAction('save-settings', () => adminDashboardApi.updateSettings(form), 'Saved platform settings.');
        }}
        className="card stack-tight"
      >
        <h2 style={{ margin: 0 }}>Platform Operational Settings</h2>
        <div className="form-grid">
          <div className="field">
            <label>Contact Unlock Price (₹)</label>
            <input
              type="number"
              min="0"
              disabled={!canSuper}
              value={form.contactUnlockPriceInr}
              onChange={(e) => setForm((f) => ({ ...f, contactUnlockPriceInr: Number(e.target.value) }))}
            />
          </div>
          <div className="field">
            <label>GST Rate (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              disabled={!canSuper}
              value={form.gstRatePercent}
              onChange={(e) => setForm((f) => ({ ...f, gstRatePercent: Number(e.target.value) }))}
            />
          </div>
          <div className="field">
            <label>Plot Hold Duration (Hours)</label>
            <input
              type="number"
              min="1"
              disabled={!canSuper}
              value={form.plotHoldHours}
              onChange={(e) => setForm((f) => ({ ...f, plotHoldHours: Number(e.target.value) }))}
            />
          </div>
          <div className="field">
            <label>Reconfirm Interval (Days)</label>
            <input
              type="number"
              min="1"
              disabled={!canSuper}
              value={form.reconfirmIntervalDays}
              onChange={(e) => setForm((f) => ({ ...f, reconfirmIntervalDays: Number(e.target.value) }))}
            />
          </div>
        </div>
        {canSuper && (
          <div>
            <Button size="sm" type="submit">
              Save Settings
            </Button>
          </div>
        )}
      </form>

      <div className="card stack-tight">
        <h3 style={{ margin: 0 }}>Central Service Registry (Future Scalability)</h3>
        <div className="table-wrap">
          <table className="table responsive-table">
            <thead>
              <tr>
                <th>Service</th>
                <th>Key</th>
                <th>Status</th>
                <th>Visibility</th>
              </tr>
            </thead>
            <tbody>
              {(services || []).map((svc) => (
                <tr key={svc.key}>
                  <td data-label="Service">
                    <strong>{svc.name}</strong>
                    <small className="text-muted" style={{ display: 'block' }}>{svc.description}</small>
                  </td>
                  <td data-label="Key"><code>{svc.key}</code></td>
                  <td data-label="Status">
                    <span className={`badge ${svc.status === 'active' ? 'badge-approved' : 'badge-pending'}`}>
                      {svc.status}
                    </span>
                  </td>
                  <td data-label="Visibility">{svc.isVisible ? 'Public' : 'Hidden'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {integrations && (
        <div className="card stack-tight">
          <h3 style={{ margin: 0 }}>External Integrations Status</h3>
          <div className="specs-strip">
            {Object.entries(integrations).map(([k, enabled]) => (
              <div key={k} className="spec-cell">
                <span>{k}</span>
                <strong>{enabled ? 'Configured' : 'Fallback / Pending'}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
