import { useState } from 'react';
import { VERIFICATION_STATUS } from '@uniihub/shared';
import Button from '../../components/Button.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import EmptyState from '../../components/EmptyState.jsx';
import { adminDashboardApi, adminUsersApi, verificationApi } from '../../lib/coreApi.js';

export function AdminUsersPanel({ users, runAction, busyId }) {
  const [confirmState, setConfirmState] = useState(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [editForm, setEditForm] = useState({ name: '', city: '', bio: '' });
  const [detailErr, setDetailErr] = useState('');

  const filtered = (users || []).filter((u) => {
    if (roleFilter !== 'all' && !u.roles.includes(roleFilter)) return false;
    if (statusFilter === 'active' && (u.isBlocked || !u.isActive)) return false;
    if (statusFilter === 'suspended' && !u.isBlocked && u.isActive) return false;
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      return (
        u.name?.toLowerCase().includes(q) ||
        u.email?.toLowerCase().includes(q) ||
        u.phone?.includes(q) ||
        u.city?.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const openDetails = async (userId) => {
    setDetailErr('');
    try {
      const res = await adminDashboardApi.getUserDetails(userId);
      setSelectedDetails(res);
      setEditForm({
        name: res.user.name || '',
        city: res.user.city || '',
        bio: res.user.bio || '',
      });
    } catch (err) {
      setDetailErr(err.message || 'Could not load user profile');
    }
  };

  return (
    <div className="stack">
      <div className="table-panel">
        <div className="table-toolbar">
          <div className="table-toolbar-filters">
            <input
              placeholder="Search name, email, phone, city…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">All Roles</option>
              <option value="user">Buyer / Tenant</option>
              <option value="owner">Owner</option>
              <option value="broker">Broker</option>
            </select>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended / Inactive</option>
            </select>
          </div>
          <small className="text-muted">{filtered.length} accounts</small>
        </div>

        <div className="table-wrap">
          <table className="table responsive-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email &amp; Phone</th>
                <th>Roles</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((u) => (
                <tr key={u.id}>
                  <td data-label="Name">
                    <strong>{u.name}</strong>
                    {u.city && <small className="text-muted" style={{ display: 'block' }}>{u.city}</small>}
                  </td>
                  <td data-label="Contact">
                    {u.email}
                    {u.phone && <small className="text-muted" style={{ display: 'block' }}>{u.phone}</small>}
                  </td>
                  <td data-label="Roles">{u.roles.join(', ')}</td>
                  <td data-label="Status">
                    {u.isBlocked ? (
                      <span className="badge badge-rejected">Suspended</span>
                    ) : !u.isActive ? (
                      <span className="badge badge-pending">Inactive</span>
                    ) : (
                      <span className="badge badge-approved">Active</span>
                    )}
                  </td>
                  <td data-label="Actions">
                    <div className="row-actions">
                      <Button size="sm" variant="outline" type="button" onClick={() => openDetails(u.id)}>
                        Profile
                      </Button>
                      {u.isBlocked ? (
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() =>
                            runAction(
                              u.id,
                              () => adminUsersApi.setBlocked(u.id, false, ''),
                              `Reactivated ${u.email}.`,
                            )
                          }
                        >
                          Reactivate
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="danger"
                          type="button"
                          disabled={busyId === u.id}
                          onClick={() =>
                            runAction(
                              u.id,
                              () => adminUsersApi.setBlocked(u.id, true, 'Suspended by administrator'),
                              `Suspended ${u.email}.`,
                            )
                          }
                        >
                          Suspend
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detailErr && <div className="alert alert-error">{detailErr}</div>}

      {selectedDetails && (
        <div className="card stack-tight">
          <div className="row-between">
            <h3 style={{ margin: 0 }}>User Profile: {selectedDetails.user.name}</h3>
            <Button size="sm" variant="outline" type="button" onClick={() => setSelectedDetails(null)}>
              Close
            </Button>
          </div>
          <div className="specs-strip">
            <div className="spec-cell">
              <span>Registered</span>
              <strong>{new Date(selectedDetails.user.createdAt).toLocaleDateString()}</strong>
            </div>
            <div className="spec-cell">
              <span>Properties</span>
              <strong>{selectedDetails.properties.length}</strong>
            </div>
            <div className="spec-cell">
              <span>Enquiries</span>
              <strong>{selectedDetails.enquiriesCount}</strong>
            </div>
            <div className="spec-cell">
              <span>Reports Filed</span>
              <strong>{selectedDetails.reports.length}</strong>
            </div>
          </div>
          <div className="form-grid">
            <div className="field">
              <label>Name</label>
              <input
                value={editForm.name}
                onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="field">
              <label>City</label>
              <input
                value={editForm.city}
                onChange={(e) => setEditForm((f) => ({ ...f, city: e.target.value }))}
              />
            </div>
          </div>
          <div className="row-actions">
            <Button
              size="sm"
              type="button"
              disabled={busyId === selectedDetails.user.id}
              onClick={() =>
                runAction(
                  selectedDetails.user.id,
                  async () => {
                    await adminDashboardApi.updateUser(selectedDetails.user.id, editForm);
                    await openDetails(selectedDetails.user.id);
                  },
                  'Updated user profile.',
                )
              }
            >
              Save Profile Changes
            </Button>
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => {
                const nextActive = !selectedDetails.user.isActive;
                const doToggle = () => {
                  setConfirmState(null);
                  runAction(
                    selectedDetails.user.id,
                    async () => {
                      await adminDashboardApi.updateUser(selectedDetails.user.id, {
                        isActive: nextActive,
                      });
                      await openDetails(selectedDetails.user.id);
                    },
                    nextActive
                      ? `${selectedDetails.user.name}'s account has been reactivated.`
                      : `${selectedDetails.user.name}'s account has been deactivated.`,
                  );
                };
                if (!nextActive) {
                  setConfirmState({
                    title: `Deactivate ${selectedDetails.user.name}?`,
                    message:
                      'Deactivating this account will prevent the user from signing in until reactivated.',
                    confirmLabel: 'Deactivate Account',
                    onConfirm: doToggle,
                  });
                } else {
                  doToggle();
                }
              }}
            >
              {selectedDetails.user.isActive ? 'Deactivate Account' : 'Activate Account'}
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}

export function AdminProvidersPanel({
  providers,
  identityQueue,
  openPrivateDoc,
  rejectNotes,
  setRejectNotes,
  runAction,
  busyId,
}) {
  const [roleFilter, setRoleFilter] = useState('all');
  const [verFilter, setVerFilter] = useState('all');
  const [docRequestNotes, setDocRequestNotes] = useState({});

  const filtered = (providers || []).filter((p) => {
    if (roleFilter !== 'all' && !p.roles.includes(roleFilter)) return false;
    if (verFilter !== 'all' && (p.identityVerification?.status || 'none') !== verFilter) {
      return false;
    }
    return true;
  });

  return (
    <div className="stack">
      <div className="card stack-tight">
        <div className="row-between">
          <h3 style={{ margin: 0 }}>Pending KYC &amp; Identity Queue ({identityQueue?.length ?? 0})</h3>
          <small className="text-muted">Premium plans never auto-verify identity.</small>
        </div>
        {!identityQueue || identityQueue.length === 0 ? (
          <EmptyState title="No pending identity documents" description="All submitted provider KYC docs have been reviewed." />
        ) : (
          identityQueue.map((u) => (
            <div key={u.id} className="card-subtle stack-tight">
              <div className="row-between">
                <div>
                  <strong>{u.name}</strong> ({u.roles.join(', ')}) — {u.email}
                </div>
                {u.identityVerification?.documentFile && (
                  <Button
                    size="sm"
                    variant="outline"
                    type="button"
                    onClick={() => openPrivateDoc(u.identityVerification.documentFile)}
                  >
                    View Private KYC Doc ↗
                  </Button>
                )}
              </div>
              <div className="row-actions">
                <input
                  placeholder="Rejection / additional docs note"
                  value={rejectNotes[u.id] || ''}
                  onChange={(e) => setRejectNotes((n) => ({ ...n, [u.id]: e.target.value }))}
                  style={{ flex: 1, minHeight: '36px', padding: '0.3rem 0.6rem' }}
                />
                <Button
                  size="sm"
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() =>
                    runAction(
                      u.id,
                      () =>
                        verificationApi.adminReviewIdentity(u.id, {
                          status: VERIFICATION_STATUS.VERIFIED,
                        }),
                      `Verified ${u.name}.`,
                    )
                  }
                >
                  Approve KYC
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  type="button"
                  disabled={busyId === u.id}
                  onClick={() =>
                    runAction(
                      u.id,
                      () =>
                        verificationApi.adminReviewIdentity(u.id, {
                          status: VERIFICATION_STATUS.REJECTED,
                          note: rejectNotes[u.id] || 'Document unclear',
                        }),
                      `Rejected KYC for ${u.name}.`,
                    )
                  }
                >
                  Reject
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="table-panel">
        <div className="table-toolbar">
          <div className="table-toolbar-filters">
            <strong>All Brokers &amp; Owners</strong>
            <select value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)}>
              <option value="all">Brokers &amp; Owners</option>
              <option value="broker">Brokers Only</option>
              <option value="owner">Owners Only</option>
            </select>
            <select value={verFilter} onChange={(e) => setVerFilter(e.target.value)}>
              <option value="all">All KYC Statuses</option>
              <option value="verified">Verified</option>
              <option value="pending">Pending</option>
              <option value="rejected">Rejected</option>
              <option value="none">Not Submitted</option>
            </select>
          </div>
          <small className="text-muted">{filtered.length} providers</small>
        </div>

        <div className="table-wrap">
          <table className="table responsive-table">
            <thead>
              <tr>
                <th>Provider</th>
                <th>Role &amp; Plan</th>
                <th>KYC Status</th>
                <th>Request Additional Docs</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr key={p.id}>
                  <td data-label="Provider">
                    <strong>{p.name}</strong>
                    <small className="text-muted" style={{ display: 'block' }}>{p.email}</small>
                  </td>
                  <td data-label="Role & Plan">
                    {p.roles.join(', ')} · {p.plan?.tier || 'free'}
                  </td>
                  <td data-label="KYC">{p.identityVerification?.status || 'none'}</td>
                  <td data-label="Request Docs">
                    <div className="row-actions">
                      <input
                        placeholder="e.g. Clear PAN / RERA copy"
                        value={docRequestNotes[p.id] || ''}
                        onChange={(e) =>
                          setDocRequestNotes((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        style={{ minHeight: '34px', padding: '0.25rem 0.5rem' }}
                      />
                      <Button
                        size="sm"
                        variant="outline"
                        type="button"
                        disabled={busyId === p.id || !(docRequestNotes[p.id] || '').trim()}
                        onClick={() =>
                          runAction(
                            p.id,
                            () =>
                              adminDashboardApi.requestAdditionalDocs(
                                p.id,
                                docRequestNotes[p.id],
                              ),
                            `Requested additional documents from ${p.email}.`,
                          )
                        }
                      >
                        Request Docs
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
