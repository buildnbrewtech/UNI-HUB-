import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ALERT_FREQUENCIES,
  CONTACT_WINDOWS,
  FILE_CATEGORIES,
  FURNISHING_PREFERENCES,
  OTP_PURPOSES,
  OWNER_TIMELINES,
  PROPERTY_TYPES,
  ROLES,
  USER_INTENTS,
  validatePreferences,
  validateProfileUpdate,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { filesApi, verificationApi } from '../../lib/coreApi.js';
import { homeDashboardFor } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import FormField from '../../components/FormField.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';

const splitCsv = (text) =>
  String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const joinCsv = (arr) => (Array.isArray(arr) ? arr.join(', ') : '');

const formatOption = (val) => String(val).replace(/_/g, ' ');

function TypeCheckboxes({ selected = [], onToggle, error }) {
  return (
    <div className="field">
      <label>Property types</label>
      <div className="chip-group">
        {PROPERTY_TYPES.map((type) => {
          const active = selected.includes(type);
          return (
            <label key={type} className={`chip ${active ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={active}
                onChange={() =>
                  onToggle(active ? selected.filter((t) => t !== type) : [...selected, type])
                }
              />
              {type}
            </label>
          );
        })}
      </div>
      {error && <small className="field-error">{error}</small>}
    </div>
  );
}

export default function ProfilePage() {
  const { user, updateProfile, updatePreferences, refreshUser, hasRole } = useAuth();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const isOnboarding = searchParams.get('onboarding') === '1';
  const showRolePrefs = hasRole(ROLES.USER, ROLES.OWNER, ROLES.BROKER);
  const [activeTab, setActiveTab] = useState(
    isOnboarding || showRolePrefs ? 'preferences' : 'account',
  );
  const [kycBusy, setKycBusy] = useState(false);
  const [kycMsg, setKycMsg] = useState('');
  const [kycErr, setKycErr] = useState(null);

  const [profile, setProfile] = useState({
    name: user.name || '',
    email: user.email || '',
    city: user.city || '',
    bio: user.bio || '',
  });
  const [changingPhone, setChangingPhone] = useState(false);
  const [newPhone, setNewPhone] = useState('');
  const [verifiedNewPhone, setVerifiedNewPhone] = useState({ phone: '', token: '' });
  const [profileErrors, setProfileErrors] = useState({});
  const [profileServerErr, setProfileServerErr] = useState(null);
  const [profileSaved, setProfileSaved] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const up = user.preferences?.user || {};
  const op = user.preferences?.owner || {};
  const bp = user.preferences?.broker || {};

  const [userPrefs, setUserPrefs] = useState({
    intent: up.intent || 'buy',
    citiesCsv: joinCsv(up.preferredCities),
    localitiesCsv: joinCsv(up.preferredLocalities),
    propertyTypes: up.propertyTypes || [],
    budgetMin: up.budgetMin ?? '',
    budgetMax: up.budgetMax ?? '',
    furnishing: up.furnishing || 'any',
    alertFrequency: up.alertFrequency || 'instant',
  });

  const [ownerPrefs, setOwnerPrefs] = useState({
    propertyTypes: op.propertyTypes || [],
    citiesCsv: joinCsv(op.cities),
    timeline: op.timeline || 'immediate',
    preferredContactWindow: op.preferredContactWindow || 'anytime',
  });

  const [brokerPrefs, setBrokerPrefs] = useState({
    agencyName: bp.agencyName || '',
    reraNumber: bp.reraNumber || '',
    citiesCsv: joinCsv(bp.operatingCities),
    localitiesCsv: joinCsv(bp.operatingLocalities),
    specializations: bp.specializations || [],
    experienceYears: bp.experienceYears ?? '',
  });

  const [prefErrors, setPrefErrors] = useState({});
  const [prefServerErr, setPrefServerErr] = useState(null);
  const [prefSaved, setPrefSaved] = useState('');
  const [savingPrefs, setSavingPrefs] = useState(false);

  const handleProfileSave = async (e) => {
    e.preventDefault();
    const payload = {
      name: profile.name.trim(),
      email: profile.email.trim(),
      city: profile.city.trim(),
      bio: profile.bio.trim(),
      ...(changingPhone && verifiedNewPhone.token
        ? { phone: verifiedNewPhone.phone, phoneVerificationToken: verifiedNewPhone.token }
        : {}),
    };
    if (changingPhone && !verifiedNewPhone.token) {
      setProfileErrors({ phone: 'Verify your new mobile number with OTP before saving' });
      return;
    }

    const errs = validateProfileUpdate(payload);
    setProfileErrors(errs);
    if (Object.keys(errs).length) return;

    setSavingProfile(true);
    setProfileServerErr(null);
    setProfileSaved('');
    try {
      await updateProfile(payload);
      setChangingPhone(false);
      setNewPhone('');
      setVerifiedNewPhone({ phone: '', token: '' });
      setProfileSaved('Profile updated.');
    } catch (err) {
      if (err.details) setProfileErrors(err.details);
      setProfileServerErr(err);
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePreferencesSave = async (e) => {
    e.preventDefault();
    const payload = {};
    if (hasRole(ROLES.USER)) {
      payload.user = {
        intent: userPrefs.intent,
        preferredCities: splitCsv(userPrefs.citiesCsv),
        preferredLocalities: splitCsv(userPrefs.localitiesCsv),
        propertyTypes: userPrefs.propertyTypes,
        budgetMin: userPrefs.budgetMin === '' ? null : Number(userPrefs.budgetMin),
        budgetMax: userPrefs.budgetMax === '' ? null : Number(userPrefs.budgetMax),
        furnishing: userPrefs.furnishing,
        alertFrequency: userPrefs.alertFrequency,
      };
    }
    if (hasRole(ROLES.OWNER)) {
      payload.owner = {
        propertyTypes: ownerPrefs.propertyTypes,
        cities: splitCsv(ownerPrefs.citiesCsv),
        timeline: ownerPrefs.timeline,
        preferredContactWindow: ownerPrefs.preferredContactWindow,
      };
    }
    if (hasRole(ROLES.BROKER)) {
      payload.broker = {
        agencyName: brokerPrefs.agencyName.trim(),
        reraNumber: brokerPrefs.reraNumber.trim(),
        operatingCities: splitCsv(brokerPrefs.citiesCsv),
        operatingLocalities: splitCsv(brokerPrefs.localitiesCsv),
        specializations: brokerPrefs.specializations,
        experienceYears:
          brokerPrefs.experienceYears === '' ? null : Number(brokerPrefs.experienceYears),
      };
    }

    const errs = validatePreferences(payload, user.roles);
    setPrefErrors(errs);
    if (Object.keys(errs).length) return;

    setSavingPrefs(true);
    setPrefServerErr(null);
    setPrefSaved('');
    try {
      const updated = await updatePreferences(payload);
      setPrefSaved('Preferences saved.');
      if (isOnboarding) {
        navigate(homeDashboardFor(updated), { replace: true });
      }
    } catch (err) {
      if (err.details) setPrefErrors(err.details);
      setPrefServerErr(err);
    } finally {
      setSavingPrefs(false);
    }
  };

  const kycStatus = user.identityVerification?.status || 'none';
  const kycBadgeClass =
    kycStatus === 'approved'
      ? 'badge-approved'
      : kycStatus === 'rejected'
        ? 'badge-rejected'
        : 'badge-pending';

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>{isOnboarding ? 'Set up your preferences' : 'Profile & preferences'}</h1>
          <p className="text-muted">
            Roles:{' '}
            {user.roles.map((r) => (
              <span key={r} className="badge badge-approved role-pill">
                {r}
              </span>
            ))}
          </p>
        </div>
        {isOnboarding && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate(homeDashboardFor(user))}
          >
            Skip for now
          </Button>
        )}
      </div>

      {!isOnboarding && (
        <div className="tab-bar" role="tablist" aria-label="Profile sections">
          {showRolePrefs && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'preferences'}
              className={`tab-btn ${activeTab === 'preferences' ? 'active' : ''}`}
              onClick={() => setActiveTab('preferences')}
            >
              Role preferences
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'account'}
            className={`tab-btn ${activeTab === 'account' ? 'active' : ''}`}
            onClick={() => setActiveTab('account')}
          >
            Account details
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'kyc'}
            className={`tab-btn ${activeTab === 'kyc' ? 'active' : ''}`}
            onClick={() => setActiveTab('kyc')}
          >
            Private identity KYC
          </button>
        </div>
      )}

      {showRolePrefs && (isOnboarding || activeTab === 'preferences') && (
        <form className="card stack" onSubmit={handlePreferencesSave} noValidate>
          <div>
            <h2>Role preferences</h2>
            <p className="text-muted">
              Used to personalize your matches, alerts, and seller dashboard.
            </p>
          </div>
          <ErrorMessage error={prefServerErr} />
          {prefSaved && <div className="alert alert-success">{prefSaved}</div>}

          {hasRole(ROLES.USER) && (
            <section className="pref-section">
              <h3>Buyer / Tenant preferences</h3>
              <div className="form-grid">
                <FormField
                  as="select"
                  label="Looking to"
                  name="intent"
                  value={userPrefs.intent}
                  onChange={(e) => setUserPrefs({ ...userPrefs, intent: e.target.value })}
                  error={prefErrors['user.intent']}
                >
                  {USER_INTENTS.map((v) => (
                    <option key={v} value={v}>
                      {formatOption(v)}
                    </option>
                  ))}
                </FormField>
                <FormField
                  as="select"
                  label="Furnishing"
                  name="furnishing"
                  value={userPrefs.furnishing}
                  onChange={(e) => setUserPrefs({ ...userPrefs, furnishing: e.target.value })}
                  error={prefErrors['user.furnishing']}
                >
                  {FURNISHING_PREFERENCES.map((v) => (
                    <option key={v} value={v}>
                      {formatOption(v)}
                    </option>
                  ))}
                </FormField>
                <FormField
                  label="Preferred cities (comma-separated)"
                  name="preferredCities"
                  placeholder="Pune, Mumbai"
                  value={userPrefs.citiesCsv}
                  onChange={(e) => setUserPrefs({ ...userPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['user.preferredCities']}
                />
                <FormField
                  label="Preferred areas / localities (comma-separated)"
                  name="preferredLocalities"
                  placeholder="Baner, Wakad"
                  value={userPrefs.localitiesCsv}
                  onChange={(e) => setUserPrefs({ ...userPrefs, localitiesCsv: e.target.value })}
                  error={prefErrors['user.preferredLocalities']}
                />
                <FormField
                  label="Minimum budget (₹)"
                  name="budgetMin"
                  type="number"
                  min="0"
                  value={userPrefs.budgetMin}
                  onChange={(e) => setUserPrefs({ ...userPrefs, budgetMin: e.target.value })}
                  error={prefErrors['user.budgetMin']}
                />
                <FormField
                  label="Maximum budget (₹)"
                  name="budgetMax"
                  type="number"
                  min="0"
                  value={userPrefs.budgetMax}
                  onChange={(e) => setUserPrefs({ ...userPrefs, budgetMax: e.target.value })}
                  error={prefErrors['user.budgetMax']}
                />
                <div className="span-2">
                  <TypeCheckboxes
                    selected={userPrefs.propertyTypes}
                    onToggle={(types) => setUserPrefs({ ...userPrefs, propertyTypes: types })}
                    error={prefErrors['user.propertyTypes']}
                  />
                </div>
                <FormField
                  as="select"
                  label="New match alerts"
                  name="alertFrequency"
                  value={userPrefs.alertFrequency}
                  onChange={(e) => setUserPrefs({ ...userPrefs, alertFrequency: e.target.value })}
                  error={prefErrors['user.alertFrequency']}
                >
                  {ALERT_FREQUENCIES.map((v) => (
                    <option key={v} value={v}>
                      {formatOption(v)}
                    </option>
                  ))}
                </FormField>
              </div>
            </section>
          )}

          {hasRole(ROLES.OWNER) && (
            <section className="pref-section">
              <h3>Property Owner preferences</h3>
              <div className="form-grid">
                <FormField
                  label="Cities where you own property (comma-separated)"
                  name="ownerCities"
                  placeholder="Pune, Bengaluru"
                  value={ownerPrefs.citiesCsv}
                  onChange={(e) => setOwnerPrefs({ ...ownerPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['owner.cities']}
                />
                <FormField
                  as="select"
                  label="Selling / renting timeline"
                  name="timeline"
                  value={ownerPrefs.timeline}
                  onChange={(e) => setOwnerPrefs({ ...ownerPrefs, timeline: e.target.value })}
                  error={prefErrors['owner.timeline']}
                >
                  {OWNER_TIMELINES.map((v) => (
                    <option key={v} value={v}>
                      {formatOption(v)}
                    </option>
                  ))}
                </FormField>
                <FormField
                  as="select"
                  label="Preferred contact hours"
                  name="preferredContactWindow"
                  value={ownerPrefs.preferredContactWindow}
                  onChange={(e) =>
                    setOwnerPrefs({ ...ownerPrefs, preferredContactWindow: e.target.value })
                  }
                  error={prefErrors['owner.preferredContactWindow']}
                >
                  {CONTACT_WINDOWS.map((v) => (
                    <option key={v} value={v}>
                      {formatOption(v)}
                    </option>
                  ))}
                </FormField>
                <div className="span-2">
                  <TypeCheckboxes
                    selected={ownerPrefs.propertyTypes}
                    onToggle={(types) => setOwnerPrefs({ ...ownerPrefs, propertyTypes: types })}
                    error={prefErrors['owner.propertyTypes']}
                  />
                </div>
              </div>
            </section>
          )}

          {hasRole(ROLES.BROKER) && (
            <section className="pref-section">
              <h3>Broker / Agency details & preferences</h3>
              <div className="form-grid">
                <FormField
                  label="Agency / firm name"
                  name="agencyName"
                  value={brokerPrefs.agencyName}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, agencyName: e.target.value })}
                  error={prefErrors['broker.agencyName']}
                />
                <FormField
                  label="RERA registration number (optional)"
                  name="reraNumber"
                  value={brokerPrefs.reraNumber}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, reraNumber: e.target.value })}
                  error={prefErrors['broker.reraNumber']}
                />
                <FormField
                  label="Operating cities (comma-separated)"
                  name="operatingCities"
                  placeholder="Pune, Mumbai"
                  value={brokerPrefs.citiesCsv}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['broker.operatingCities']}
                />
                <FormField
                  label="Operating areas (comma-separated)"
                  name="operatingLocalities"
                  placeholder="Kharadi, Hinjewadi"
                  value={brokerPrefs.localitiesCsv}
                  onChange={(e) =>
                    setBrokerPrefs({ ...brokerPrefs, localitiesCsv: e.target.value })
                  }
                  error={prefErrors['broker.operatingLocalities']}
                />
                <FormField
                  label="Years of experience"
                  name="experienceYears"
                  type="number"
                  min="0"
                  max="80"
                  value={brokerPrefs.experienceYears}
                  onChange={(e) =>
                    setBrokerPrefs({ ...brokerPrefs, experienceYears: e.target.value })
                  }
                  error={prefErrors['broker.experienceYears']}
                />
                <div className="span-2">
                  <TypeCheckboxes
                    selected={brokerPrefs.specializations}
                    onToggle={(types) =>
                      setBrokerPrefs({ ...brokerPrefs, specializations: types })
                    }
                    error={prefErrors['broker.specializations']}
                  />
                </div>
              </div>
            </section>
          )}

          <div className="form-actions">
            <Button
              type="submit"
              loading={savingPrefs}
              loadingText="Saving preferences…"
            >
              {isOnboarding ? 'Save & continue to dashboard' : 'Save preferences'}
            </Button>
          </div>
        </form>
      )}

      {!isOnboarding && activeTab === 'account' && (
        <form className="card stack" onSubmit={handleProfileSave} noValidate>
          <h2>Account details</h2>
          <ErrorMessage error={profileServerErr} />
          {profileSaved && <div className="alert alert-success">{profileSaved}</div>}

          <div className="form-grid">
            <FormField
              label="Full name"
              name="name"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
              error={profileErrors.name}
            />
            <FormField
              label="Email"
              name="email"
              type="email"
              value={profile.email}
              onChange={(e) => setProfile({ ...profile, email: e.target.value })}
              error={profileErrors.email}
            />
            <FormField
              label="City"
              name="city"
              value={profile.city}
              onChange={(e) => setProfile({ ...profile, city: e.target.value })}
              error={profileErrors.city}
            />

            <div className="field">
              <label>Mobile number</label>
              {!changingPhone ? (
                <div className="otp-verified-row">
                  <span>
                    {user.phone ? `+91 ${user.phone}` : 'Not set'}{' '}
                    {user.mobileVerified && <span className="badge badge-approved">Verified</span>}
                  </span>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline"
                    onClick={() => setChangingPhone(true)}
                  >
                    {user.phone ? 'Change mobile' : 'Verify mobile'}
                  </button>
                </div>
              ) : (
                <div>
                  <OtpVerifyBox
                    purpose={OTP_PURPOSES.CHANGE_PHONE}
                    label="New 10-digit mobile number"
                    phone={newPhone}
                    onPhoneChange={(val) => {
                      setNewPhone(val);
                      setVerifiedNewPhone({ phone: '', token: '' });
                    }}
                    verifiedPhone={verifiedNewPhone.phone}
                    onVerified={({ phone, verificationToken }) => {
                      setNewPhone(phone);
                      setVerifiedNewPhone({ phone, token: verificationToken });
                      setProfileErrors((prev) => ({ ...prev, phone: undefined }));
                    }}
                    onResetVerification={() => setVerifiedNewPhone({ phone: '', token: '' })}
                    phoneError={profileErrors.phone}
                  />
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => {
                      setChangingPhone(false);
                      setNewPhone('');
                      setVerifiedNewPhone({ phone: '', token: '' });
                      setProfileErrors((prev) => ({ ...prev, phone: undefined }));
                    }}
                  >
                    Cancel mobile change
                  </button>
                </div>
              )}
            </div>

            <div className="span-2">
              <FormField
                as="textarea"
                rows={3}
                label="Short bio"
                name="bio"
                value={profile.bio}
                onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                error={profileErrors.bio}
              />
            </div>
          </div>

          <div className="form-actions">
            <Button type="submit" loading={savingProfile} loadingText="Saving…">
              Update profile
            </Button>
          </div>
        </form>
      )}

      {!isOnboarding && activeTab === 'kyc' && (
        <div className="card stack">
          <div>
            <h2>Identity verification (Private KYC)</h2>
            <p className="text-muted">
              Stored in private authenticated storage — visible only to you and UniiHub admins via
              short-lived signed links.
            </p>
          </div>
          <ErrorMessage error={kycErr} />
          {kycMsg && <div className="alert alert-success">{kycMsg}</div>}
          <p>
            Status:{' '}
            <span className={`badge ${kycBadgeClass}`}>
              {kycStatus}
            </span>
            {user.identityVerification?.note && (
              <span className="text-muted"> — {user.identityVerification.note}</span>
            )}
          </p>
          <div className="row-actions">
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              disabled={kycBusy}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setKycBusy(true);
                setKycErr(null);
                setKycMsg('');
                try {
                  const uploaded = await filesApi.upload(file, FILE_CATEGORIES.IDENTITY_DOC);
                  await verificationApi.submitIdentity(uploaded.id);
                  await refreshUser();
                  setKycMsg('Identity document uploaded for admin verification.');
                } catch (err) {
                  setKycErr(err);
                } finally {
                  setKycBusy(false);
                }
              }}
            />
            {user.identityVerification?.documentFile && (
              <button
                type="button"
                className="btn btn-sm btn-outline"
                onClick={async () => {
                  try {
                    const link = await filesApi.getPrivateLink(
                      user.identityVerification.documentFile,
                    );
                    window.open(link.url, '_blank', 'noopener,noreferrer');
                  } catch (err) {
                    setKycErr(err);
                  }
                }}
              >
                Preview my uploaded ID (short-lived link)
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
