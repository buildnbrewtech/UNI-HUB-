import { useState } from 'react';
import Button from '../../components/Button.jsx';
import ConfirmDialog from '../../components/ConfirmDialog.jsx';
import { adminDashboardApi } from '../../lib/coreApi.js';

const FEATURE_LABELS = {
  crmAccess: 'Basic CRM',
  advancedCrm: 'Advanced CRM',
  analyticsAccess: 'Listing Analytics',
  advancedAnalytics: 'Advanced Analytics',
  plotLayoutAccess: 'Plot Map Layouts',
  sponsoredPriority: 'Sponsored Priority',
  teamManagement: 'Team Management',
  advancedReporting: 'Advanced Reporting',
};

function labelForFeature(key) {
  return FEATURE_LABELS[key] || key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}

export function AdminPlansConfigPanel({ planConfigs, runAction, busyId }) {
  const [confirmState, setConfirmState] = useState(null);
  const [newPlan, setNewPlan] = useState({
    slug: '',
    name: '',
    description: '',
    monthlyPriceInr: 499,
    annualPriceInr: 4990,
    trialDays: 7,
    billingPeriod: 'monthly',
    durationDays: 30,
    maxActiveListings: 10,
    maxMonthlyLeads: 100,
    maxCustomers: 100,
    maxLifetimeLayouts: 1,
  });

  const handleCreate = (e) => {
    e.preventDefault();
    runAction(
      'create-plan',
      async () => {
        await adminDashboardApi.createPlan({
          slug: newPlan.slug,
          name: newPlan.name,
          description: newPlan.description,
          monthlyPriceInr: Number(newPlan.monthlyPriceInr),
          annualPriceInr: Number(newPlan.annualPriceInr),
          trialDays: Number(newPlan.trialDays),
          billingPeriod: newPlan.billingPeriod,
          durationDays: Number(newPlan.durationDays),
          limits: {
            maxActiveListings: Number(newPlan.maxActiveListings),
            maxMonthlyLeads: Number(newPlan.maxMonthlyLeads),
            maxCustomers: Number(newPlan.maxCustomers),
            maxLifetimeLayouts: Number(newPlan.maxLifetimeLayouts),
          },
        });
        setNewPlan((p) => ({ ...p, slug: '', name: '', description: '' }));
      },
      'Created new plan configuration.',
    );
  };

  return (
    <div className="stack">
      <div className="card stack-tight">
        <h3 style={{ margin: 0 }}>Dynamic Plans &amp; Feature Entitlements</h3>
        <p className="text-muted" style={{ margin: 0 }}>
          Configure pricing, billing periods, numerical limits, and feature toggles without code edits.
        </p>

        {(planConfigs || []).map((plan) => (
          <div key={plan.id} className="card-subtle stack-tight">
            <div className="row-between">
              <div>
                <strong>{plan.name}</strong> (<code>{plan.slug}</code>) · ₹{plan.monthlyPriceInr}/mo
                · ₹{plan.annualPriceInr}/yr · Trial: {plan.trialDays}d
              </div>
              <div className="row-actions">
                <span className={`badge ${plan.isActive ? 'badge-approved' : 'badge-pending'}`}>
                  {plan.isActive ? 'Active' : 'Inactive'}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  type="button"
                  disabled={busyId === plan.id}
                  onClick={() => {
                    if (plan.isActive) {
                      setConfirmState({
                        title: `Deactivate ${plan.name} Plan?`,
                        message: `Existing subscribers keep their data, but new sellers will not be able to select the ${plan.name} Plan until reactivated.`,
                        confirmLabel: 'Deactivate Plan',
                        onConfirm: () => {
                          setConfirmState(null);
                          runAction(
                            plan.id,
                            () => adminDashboardApi.updatePlan(plan.id, { isActive: false }),
                            `${plan.name} Plan has been deactivated.`,
                          );
                        },
                      });
                    } else {
                      runAction(
                        plan.id,
                        () => adminDashboardApi.updatePlan(plan.id, { isActive: true }),
                        `${plan.name} Plan is now active.`,
                      );
                    }
                  }}
                >
                  {plan.isActive ? 'Deactivate' : 'Activate'}
                </Button>
                {!plan.isSystemDefault && (
                  <Button
                    size="sm"
                    variant="danger"
                    type="button"
                    disabled={busyId === plan.id}
                    onClick={() =>
                      setConfirmState({
                        title: `Archive ${plan.name} Plan?`,
                        message: `This will archive the ${plan.name} Plan and remove it from active plan selections.`,
                        confirmLabel: 'Archive Plan',
                        onConfirm: () => {
                          setConfirmState(null);
                          runAction(
                            plan.id,
                            () => adminDashboardApi.archivePlan(plan.id),
                            `${plan.name} Plan has been archived.`,
                          );
                        },
                      })
                    }
                  >
                    Archive
                  </Button>
                )}
              </div>
            </div>

            <div className="specs-strip">
              <div className="spec-cell">
                <span>Max Listings</span>
                <strong>{plan.limits?.maxActiveListings ?? 0}</strong>
              </div>
              <div className="spec-cell">
                <span>Monthly Leads</span>
                <strong>{plan.limits?.maxMonthlyLeads ?? 0}</strong>
              </div>
              <div className="spec-cell">
                <span>Customers</span>
                <strong>{plan.limits?.maxCustomers ?? 0}</strong>
              </div>
              <div className="spec-cell">
                <span>Plot Layouts</span>
                <strong>{plan.limits?.maxLifetimeLayouts ?? 0}</strong>
              </div>
            </div>

            <div className="row-actions" style={{ flexWrap: 'wrap' }}>
              {Object.entries(plan.features || {}).map(([featKey, enabled]) => {
                const readable = labelForFeature(featKey);
                return (
                  <button
                    key={featKey}
                    type="button"
                    className={`chip ${enabled ? 'active' : ''}`}
                    disabled={busyId === plan.id}
                    onClick={() =>
                      runAction(
                        plan.id,
                        () =>
                          adminDashboardApi.updatePlan(plan.id, {
                            features: { [featKey]: !enabled },
                          }),
                        `${readable} ${!enabled ? 'enabled' : 'disabled'} for ${plan.name} Plan.`,
                      )
                    }
                  >
                    {enabled ? '✓ ' : ''}
                    {readable}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title}
        message={confirmState?.message}
        confirmLabel={confirmState?.confirmLabel}
        onConfirm={confirmState?.onConfirm}
        onCancel={() => setConfirmState(null)}
      />

      <form onSubmit={handleCreate} className="card stack-tight">
        <h3 style={{ margin: 0 }}>Create New Plan</h3>
        <div className="form-grid">
          <div className="field">
            <label>Slug</label>
            <input
              required
              placeholder="e.g. growth"
              value={newPlan.slug}
              onChange={(e) => setNewPlan((p) => ({ ...p, slug: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Name</label>
            <input
              required
              placeholder="e.g. Growth Broker"
              value={newPlan.name}
              onChange={(e) => setNewPlan((p) => ({ ...p, name: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Monthly Price (₹)</label>
            <input
              type="number"
              min="0"
              value={newPlan.monthlyPriceInr}
              onChange={(e) => setNewPlan((p) => ({ ...p, monthlyPriceInr: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Annual Price (₹)</label>
            <input
              type="number"
              min="0"
              value={newPlan.annualPriceInr}
              onChange={(e) => setNewPlan((p) => ({ ...p, annualPriceInr: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Max Active Listings</label>
            <input
              type="number"
              min="0"
              value={newPlan.maxActiveListings}
              onChange={(e) => setNewPlan((p) => ({ ...p, maxActiveListings: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Monthly Leads Limit</label>
            <input
              type="number"
              min="0"
              value={newPlan.maxMonthlyLeads}
              onChange={(e) => setNewPlan((p) => ({ ...p, maxMonthlyLeads: e.target.value }))}
            />
          </div>
        </div>
        <div>
          <Button type="submit" size="sm" disabled={busyId === 'create-plan'}>
            Create Plan
          </Button>
        </div>
      </form>
    </div>
  );
}

export function AdminPromotionsPanel({ promotions, runAction, busyId }) {
  const [form, setForm] = useState({
    kind: 'featured_property',
    targetType: 'property',
    targetId: '',
    title: '',
    priceInr: 499,
    durationDays: 14,
  });

  const handleCreate = (e) => {
    e.preventDefault();
    runAction(
      'create-promo',
      async () => {
        await adminDashboardApi.createPromotion(form);
        setForm((f) => ({ ...f, targetId: '', title: '' }));
      },
      'Created promotion campaign.',
    );
  };

  return (
    <div className="stack">
      <form onSubmit={handleCreate} className="card stack-tight">
        <h3 style={{ margin: 0 }}>Create Promotion Campaign</h3>
        <div className="form-grid">
          <div className="field">
            <label>Promotion Kind</label>
            <select
              value={form.kind}
              onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
            >
              <option value="featured_property">Featured Property</option>
              <option value="sponsored_listing">Sponsored Listing</option>
              <option value="featured_broker">Featured Broker Profile</option>
              <option value="featured_project">Featured Project</option>
            </select>
          </div>
          <div className="field">
            <label>Target Type</label>
            <select
              value={form.targetType}
              onChange={(e) => setForm((f) => ({ ...f, targetType: e.target.value }))}
            >
              <option value="property">Property</option>
              <option value="user">Broker / Owner</option>
              <option value="layout">Plot Project</option>
            </select>
          </div>
          <div className="field">
            <label>Target ID</label>
            <input
              required
              placeholder="Mongo ID of property/user/layout"
              value={form.targetId}
              onChange={(e) => setForm((f) => ({ ...f, targetId: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Campaign Title</label>
            <input
              required
              placeholder="e.g. Nagpur Featured Spotlight"
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Price (₹)</label>
            <input
              type="number"
              min="0"
              value={form.priceInr}
              onChange={(e) => setForm((f) => ({ ...f, priceInr: e.target.value }))}
            />
          </div>
          <div className="field">
            <label>Duration (Days)</label>
            <input
              type="number"
              min="1"
              value={form.durationDays}
              onChange={(e) => setForm((f) => ({ ...f, durationDays: e.target.value }))}
            />
          </div>
        </div>
        <div>
          <Button type="submit" size="sm" disabled={busyId === 'create-promo'}>
            Launch Promotion
          </Button>
        </div>
      </form>

      <div className="card stack-tight">
        <h3 style={{ margin: 0 }}>Active &amp; Past Promotions ({promotions?.length ?? 0})</h3>
        {(promotions || []).map((p) => (
          <div key={p.id} className="row-between" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '0.5rem' }}>
            <div>
              <strong>{p.title}</strong> · <code>{p.kind}</code> · ₹{p.priceInr} · Ends{' '}
              {new Date(p.endsAt).toLocaleDateString()}
            </div>
            <div className="row-actions">
              <Button
                size="sm"
                variant="outline"
                type="button"
                disabled={busyId === p.id}
                onClick={() =>
                  runAction(
                    p.id,
                    () => adminDashboardApi.updatePromotion(p.id, { isActive: !p.isActive }),
                    `Promotion ${p.isActive ? 'paused' : 'activated'}.`,
                  )
                }
              >
                {p.isActive ? 'Pause' : 'Activate'}
              </Button>
              <Button
                size="sm"
                variant="danger"
                type="button"
                disabled={busyId === p.id}
                onClick={() =>
                  runAction(
                    p.id,
                    () => adminDashboardApi.deletePromotion(p.id),
                    'Deleted promotion.',
                  )
                }
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
