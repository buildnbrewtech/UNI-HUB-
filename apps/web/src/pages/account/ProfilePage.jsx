import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ALERT_FREQUENCIES,
  CONTACT_WINDOWS,
  FILE_CATEGORIES,
  FURNISHING_PREFERENCES,
  OTP_PURPOSES,
  OWNER_PROVIDER_MODES,
  OWNER_TIMELINES,
  PROPERTY_TYPES,
  ROLES,
  USER_INTENTS,
  VERIFICATION_STATUS,
  validatePreferences,
  validateProfileUpdate,
} from '@uniihub/shared';
import { useAuth } from '../../app/AuthContext.jsx';
import { openPrivateFileUrl } from '../../lib/apiClient.js';
import { filesApi, verificationApi } from '../../lib/coreApi.js';
import { homeDashboardFor, markOnboardingSkipped } from '../../lib/dashboard.js';
import Button from '../../components/Button.jsx';
import ErrorMessage from '../../components/ErrorMessage.jsx';
import FormField from '../../components/FormField.jsx';
import { IconHome, IconMap, IconShield } from '../../components/Icons.jsx';
import OtpVerifyBox from '../../components/OtpVerifyBox.jsx';
import StepIndicator from '../../components/StepIndicator.jsx';

const splitCsv = (text) =>
  String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

const joinCsv = (arr) => (Array.isArray(arr) ? arr.join(', ') : '');
const formatOption = (val) => String(val).replace(/_/g, ' ');

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function TypeTiles({ selected = [], onToggle, error }) {
  return (
    <div className="field">
      <label>Preferred Property Modules / Types</label>
      <div className="select-tile-grid">
        {PROPERTY_TYPES.map((type) => {
          const active = selected.includes(type);
          const IconComp = type === 'plot' ? IconMap : IconHome;
          return (
            <label key={type} className={`select-tile ${active ? 'active' : ''}`}>
              <input
                type="checkbox"
                checked={active}
                onChange={() =>
                  onToggle(active ? selected.filter((t) => t !== type) : [...selected, type])
                }
              />
              <span className="select-tile-head">
                <span className="select-tile-icon">
                  <IconComp size={16} />
                </span>
                <span className="select-tile-check" aria-hidden="true">
                  ✓
                </span>
              </span>
              <strong style={{ textTransform: 'capitalize' }}>{type}</strong>
              <small>
                {type === 'plot'
                  ? 'NA plots & layout parcels'
                  : type === 'commercial'
                    ? 'Shops & office spaces'
                    : `Verified ${type}s`}
              </small>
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
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const isOnboarding = searchParams.get('onboarding') === '1';
  const requestedTab = searchParams.get('tab');
  const showRolePrefs = hasRole(ROLES.USER, ROLES.OWNER, ROLES.BROKER);
  const isProvider = hasRole(ROLES.OWNER, ROLES.BROKER);
  const resolveTabFromQuery = (qTab) => {
    if (isOnboarding) return qTab === 'kyc' && isProvider ? 'kyc' : 'preferences';
    if (qTab === 'kyc') return 'kyc';
    if (qTab === 'preferences' && showRolePrefs) return 'preferences';
    return 'account';
  };
  const [tab, setTab] = useState(() => resolveTabFromQuery(requestedTab));

  useEffect(() => {
    setTab(resolveTabFromQuery(requestedTab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTab, isOnboarding, showRolePrefs]);

  const switchTab = (nextTab) => {
    setTab(nextTab);
    if (!isOnboarding) {
      if (nextTab === 'account') {
        setSearchParams({}, { replace: true });
      } else {
        setSearchParams({ tab: nextTab }, { replace: true });
      }
    }
  };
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
    providerMode: op.providerMode || 'both',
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
      setProfileSaved('Account settings saved.');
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
        providerMode: ownerPrefs.providerMode,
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
        if (isProvider) {
          setTab('kyc');
        } else {
          navigate(homeDashboardFor(updated), { replace: true });
        }
      }
    } catch (err) {
      if (err.details) setPrefErrors(err.details);
      setPrefServerErr(err);
    } finally {
      setSavingPrefs(false);
    }
  };

  const kycStatus = user.identityVerification?.status || VERIFICATION_STATUS.NONE;
  const kycBadgeClass =
    kycStatus === VERIFICATION_STATUS.VERIFIED || kycStatus === 'approved'
      ? 'badge-approved'
      : kycStatus === VERIFICATION_STATUS.REJECTED
        ? 'badge-rejected'
        : 'badge-pending';

  const onboardingSteps = isProvider
    ? ['Account & OTP', 'Provider Profile', 'Identity KYC']
    : ['Account & OTP', 'Search Preferences'];
  const onboardingStepIdx = tab === 'kyc' ? 2 : 1;

  return (
    <div className="stack">
      <div className="page-header">
        <div>
          <h1>
            {isOnboarding
              ? tab === 'kyc'
                ? 'Verify your provider identity (KYC)'
                : isProvider
                  ? 'Complete your provider profile'
                  : 'Tell us about your property preferences'
              : 'Account Settings'}
          </h1>
          <p className="text-muted" style={{ margin: 0 }}>
            {isOnboarding
              ? tab === 'kyc'
                ? 'Upload a government photo ID to get verified faster. You can also submit or resubmit it anytime from Settings.'
                : 'This information personalizes your UniiHub matches, alerts, and workspace.'
              : 'Manage your profile details, role preferences, and private identity KYC.'}
          </p>
        </div>
        {isOnboarding && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              markOnboardingSkipped(user);
              navigate(homeDashboardFor(user));
            }}
          >
            Skip for now →
          </Button>
        )}
      </div>

      {isOnboarding && (
        <StepIndicator
          steps={onboardingSteps}
          currentStep={onboardingStepIdx}
          onStepSelect={(idx) => {
            if (idx === 1) setTab('preferences');
            if (idx === 2 && isProvider && user.preferences?.completedAt) setTab('kyc');
          }}
        />
      )}

      {/* Underlined Settings Tabs (Reference Panel 11) */}
      {!isOnboarding && (
        <div className="tab-bar" role="tablist" aria-label="Account settings tabs">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'account'}
            className={`tab-btn ${tab === 'account' ? 'active' : ''}`}
            onClick={() => switchTab('account')}
          >
            General Profile
          </button>
          {showRolePrefs && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'preferences'}
              className={`tab-btn ${tab === 'preferences' ? 'active' : ''}`}
              onClick={() => switchTab('preferences')}
            >
              Role Preferences
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'kyc'}
            className={`tab-btn ${tab === 'kyc' ? 'active' : ''}`}
            onClick={() => switchTab('kyc')}
          >
            Private Identity KYC
          </button>
        </div>
      )}

      {/* 1. GENERAL PROFILE TWO-COLUMN CARD (Reference Panel 11) */}
      {!isOnboarding && tab === 'account' && (
        <form className="card stack" onSubmit={handleProfileSave} noValidate>
          <ErrorMessage error={profileServerErr} />
          {profileSaved && <div className="alert alert-success">{profileSaved}</div>}

          <div className="settings-two-col">
            <div className="stack-tight">
              <div className="form-grid">
                <FormField
                  label="Full Name"
                  name="name"
                  value={profile.name}
                  onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                  error={profileErrors.name}
                />
                <FormField
                  label="Email Address"
                  name="email"
                  type="email"
                  value={profile.email}
                  onChange={(e) => setProfile({ ...profile, email: e.target.value })}
                  error={profileErrors.email}
                />
                <FormField
                  label="Primary City"
                  name="city"
                  placeholder="Pune, Maharashtra"
                  value={profile.city}
                  onChange={(e) => setProfile({ ...profile, city: e.target.value })}
                  error={profileErrors.city}
                />

                <div className="field">
                  <label>Verified Phone Number</label>
                  {!changingPhone ? (
                    <div className="otp-verified-row">
                      <span>
                        {user.phone ? `+91 ${user.phone}` : 'Not set'}{' '}
                        {user.mobileVerified && (
                          <span className="badge badge-approved">Verified</span>
                        )}
                      </span>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setChangingPhone(true)}
                      >
                        {user.phone ? 'Change' : 'Verify'}
                      </Button>
                    </div>
                  ) : (
                    <div>
                      <OtpVerifyBox
                        purpose={OTP_PURPOSES.CHANGE_PHONE}
                        label="New Mobile Number"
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
                    label="Bio / Agency Note"
                    name="bio"
                    placeholder="Brief introduction about your agency or property profile"
                    value={profile.bio}
                    onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                    error={profileErrors.bio}
                  />
                </div>
              </div>
            </div>

            {/* Right Identity Monogram & Trust Card (Reference Panel 11) */}
            <aside className="settings-avatar-card">
              <span className="settings-big-monogram">{getInitials(user.name)}</span>
              <div>
                <strong>{user.name}</strong>
                <div style={{ marginTop: '0.25rem' }}>
                  {user.roles.map((r) => (
                    <span key={r} className="badge badge-sponsored role-pill">
                      {r}
                    </span>
                  ))}
                </div>
              </div>
              <small className="text-muted">
                KYC Status: <strong style={{ textTransform: 'capitalize' }}>{kycStatus}</strong>
              </small>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTab('kyc')}
              >
                Manage Private KYC
              </Button>
            </aside>
          </div>

          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <Button type="submit" loading={savingProfile} loadingText="Saving…">
              Save Changes
            </Button>
          </div>
        </form>
      )}

      {/* 2. ROLE PREFERENCES & SELECTABLE PROPERTY TILES (Reference Panels 4 & 5) */}
      {showRolePrefs && tab === 'preferences' && (
        <form className="card stack" onSubmit={handlePreferencesSave} noValidate>
          <ErrorMessage error={prefServerErr} />
          {prefSaved && <div className="alert alert-success">{prefSaved}</div>}

          {hasRole(ROLES.USER) && (
            <section className="stack-tight">
              <h3>Buyer / Tenant Match Preferences</h3>
              <TypeTiles
                selected={userPrefs.propertyTypes}
                onToggle={(types) => setUserPrefs({ ...userPrefs, propertyTypes: types })}
                error={prefErrors['user.propertyTypes']}
              />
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
                  label="Preferred Cities (comma-separated)"
                  name="preferredCities"
                  placeholder="Pune, Mumbai"
                  value={userPrefs.citiesCsv}
                  onChange={(e) => setUserPrefs({ ...userPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['user.preferredCities']}
                />
                <FormField
                  label="Preferred Localities (comma-separated)"
                  name="preferredLocalities"
                  placeholder="Baner, Wakad, Kalyani Nagar"
                  value={userPrefs.localitiesCsv}
                  onChange={(e) => setUserPrefs({ ...userPrefs, localitiesCsv: e.target.value })}
                  error={prefErrors['user.preferredLocalities']}
                />
                <FormField
                  label="Minimum Budget (₹)"
                  name="budgetMin"
                  type="number"
                  min="0"
                  value={userPrefs.budgetMin}
                  onChange={(e) => setUserPrefs({ ...userPrefs, budgetMin: e.target.value })}
                  error={prefErrors['user.budgetMin']}
                />
                <FormField
                  label="Maximum Budget (₹)"
                  name="budgetMax"
                  type="number"
                  min="0"
                  value={userPrefs.budgetMax}
                  onChange={(e) => setUserPrefs({ ...userPrefs, budgetMax: e.target.value })}
                  error={prefErrors['user.budgetMax']}
                />
                <FormField
                  as="select"
                  label="New Match Alerts"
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
            <section className="stack-tight">
              <h3>Property Owner / Rental Provider Setup</h3>
              <TypeTiles
                selected={ownerPrefs.propertyTypes}
                onToggle={(types) => setOwnerPrefs({ ...ownerPrefs, propertyTypes: types })}
                error={prefErrors['owner.propertyTypes']}
              />
              <div className="form-grid">
                <FormField
                  as="select"
                  label="Primary Listing Focus"
                  name="providerMode"
                  value={ownerPrefs.providerMode}
                  onChange={(e) => setOwnerPrefs({ ...ownerPrefs, providerMode: e.target.value })}
                  error={prefErrors['owner.providerMode']}
                >
                  {OWNER_PROVIDER_MODES.map((v) => (
                    <option key={v} value={v}>
                      {v === 'rent'
                        ? 'Rental Provider / Landlord (Rentals)'
                        : v === 'sale'
                          ? 'Property Owner (Sale)'
                          : 'Both Sale & Rentals'}
                    </option>
                  ))}
                </FormField>
                <FormField
                  label="Cities Where You Own Property"
                  name="ownerCities"
                  placeholder="Pune, Bengaluru"
                  value={ownerPrefs.citiesCsv}
                  onChange={(e) => setOwnerPrefs({ ...ownerPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['owner.cities']}
                />
                <FormField
                  as="select"
                  label="Selling / Renting Timeline"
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
                  label="Preferred Contact Hours"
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
              </div>
            </section>
          )}

          {hasRole(ROLES.BROKER) && (
            <section className="stack-tight">
              <h3>Agency / Broker Details</h3>
              <div className="form-grid">
                <FormField
                  label="Agency / Firm Name"
                  name="agencyName"
                  placeholder="Skyline Realty Pvt. Ltd."
                  value={brokerPrefs.agencyName}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, agencyName: e.target.value })}
                  error={prefErrors['broker.agencyName']}
                />
                <FormField
                  label="RERA Registration Number (Optional)"
                  name="reraNumber"
                  placeholder="A52100012345"
                  value={brokerPrefs.reraNumber}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, reraNumber: e.target.value })}
                  error={prefErrors['broker.reraNumber']}
                />
                <FormField
                  label="Operating Cities (comma-separated)"
                  name="operatingCities"
                  placeholder="Pune, Mumbai"
                  value={brokerPrefs.citiesCsv}
                  onChange={(e) => setBrokerPrefs({ ...brokerPrefs, citiesCsv: e.target.value })}
                  error={prefErrors['broker.operatingCities']}
                />
                <FormField
                  label="Operating Localities (comma-separated)"
                  name="operatingLocalities"
                  placeholder="Baner, Kharadi, Hinjewadi"
                  value={brokerPrefs.localitiesCsv}
                  onChange={(e) =>
                    setBrokerPrefs({ ...brokerPrefs, localitiesCsv: e.target.value })
                  }
                  error={prefErrors['broker.operatingLocalities']}
                />
                <FormField
                  label="Years of Experience"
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
              </div>
              <TypeTiles
                selected={brokerPrefs.specializations}
                onToggle={(types) => setBrokerPrefs({ ...brokerPrefs, specializations: types })}
                error={prefErrors['broker.specializations']}
              />
            </section>
          )}

          <div className="info-callout">
            <span className="info-callout-dot" aria-hidden="true">
              i
            </span>
            <span>You can update these preferences anytime from Settings.</span>
          </div>

          <div className="form-actions" style={{ justifyContent: 'flex-end' }}>
            <Button type="submit" loading={savingPrefs} loadingText="Saving preferences…">
              {isOnboarding
                ? isProvider
                  ? 'Save & Continue to Identity KYC →'
                  : 'Save & Go to Dashboard →'
                : 'Save Preferences'}
            </Button>
          </div>
        </form>
      )}

      {/* 3. PRIVATE IDENTITY KYC */}
      {(tab === 'kyc' && (!isOnboarding || isProvider)) && (
        <div className="card stack">
          <div className="row-between">
            <div>
              <h2>Identity Verification (Private KYC)</h2>
              <p className="text-muted" style={{ margin: 0 }}>
                Encrypted private storage — accessible only to you and UniiHub Admins via
                short-lived signed links.
              </p>
            </div>
            <span className={`badge ${kycBadgeClass}`}>
              <IconShield size={13} /> {kycStatus}
            </span>
          </div>

          <ErrorMessage error={kycErr} />
          {kycMsg && <div className="alert alert-success">{kycMsg}</div>}

          {kycStatus === VERIFICATION_STATUS.PENDING && (
            <div className="alert alert-info">
              <strong>Pending Admin Review:</strong> Your identity document has been submitted and is
              awaiting verification.
            </div>
          )}

          {kycStatus === VERIFICATION_STATUS.REJECTED && (
            <div className="alert alert-error">
              <strong>Verification Rejected:</strong>{' '}
              {user.identityVerification?.note ||
                'Your previous document could not be verified. Please upload a clear Government Photo ID to resubmit.'}
            </div>
          )}

          {(kycStatus === VERIFICATION_STATUS.VERIFIED || kycStatus === 'approved') && (
            <div className="alert alert-success">
              <strong>Identity Verified:</strong> Your provider KYC has been approved by UniiHub.
            </div>
          )}

          {user.identityVerification?.note && kycStatus !== VERIFICATION_STATUS.REJECTED && (
            <div className="alert alert-info">
              <strong>Admin review note:</strong> {user.identityVerification.note}
            </div>
          )}

          <div className="card-subtle stack-tight">
            <label style={{ fontWeight: 700, fontSize: 'var(--text-sm)' }}>
              {kycStatus === VERIFICATION_STATUS.REJECTED
                ? 'Resubmit Government Photo ID (Aadhaar, PAN, Passport, or Driving Licence · PDF/JPG/PNG/WEBP · Max 10 MB)'
                : 'Upload Government Photo ID (Aadhaar, PAN, Passport, or Driving Licence · PDF/JPG/PNG/WEBP · Max 10 MB)'}
            </label>
            <small className="text-muted">
              {hasRole(ROLES.BROKER)
                ? 'Brokers: Upload your Government Photo ID here. Property authorisation & RERA documents can be attached with each listing or layout request.'
                : 'Owners & Rental Providers: Upload your Government Photo ID here. Property ownership / rental authority documents are uploaded privately per listing.'}
            </small>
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
                    setKycMsg('Your identity document has been submitted. Our team will review it.');
                  } catch (err) {
                    setKycErr(err);
                  } finally {
                    setKycBusy(false);
                  }
                }}
              />
              {user.identityVerification?.documentFile && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={async () => {
                    try {
                      const link = await filesApi.getPrivateLink(
                        user.identityVerification.documentFile,
                      );
                      await openPrivateFileUrl(link.url);
                    } catch (err) {
                      setKycErr(err);
                    }
                  }}
                >
                  Preview My Uploaded ID (Short-Lived Link)
                </Button>
              )}
            </div>
          </div>

          {isOnboarding && (
            <div className="form-actions" style={{ justifyContent: 'space-between' }}>
              <Button type="button" variant="outline" onClick={() => setTab('preferences')}>
                ← Back to Profile
              </Button>
              <Button
                type="button"
                onClick={() => navigate(homeDashboardFor(user), { replace: true })}
              >
                {kycStatus === VERIFICATION_STATUS.NONE
                  ? 'Complete KYC Later & Go to Dashboard →'
                  : 'Go to Provider Dashboard →'}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
