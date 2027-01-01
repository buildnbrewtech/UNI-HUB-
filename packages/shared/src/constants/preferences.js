export const OTP_PURPOSES = Object.freeze({
  REGISTER: 'register',
  RESET_PASSWORD: 'reset_password',
  CHANGE_PHONE: 'change_phone',
});

export const ALL_OTP_PURPOSES = Object.values(OTP_PURPOSES);

export const USER_INTENTS = ['buy', 'rent', 'both'];
export const OWNER_PROVIDER_MODES = ['sale', 'rent', 'both'];
export const ACCOUNT_PERSONAS = Object.freeze({
  BUYER: 'buyer',
  TENANT: 'tenant',
  OWNER: 'owner',
  LANDLORD: 'landlord',
  BROKER: 'broker',
});
export const ALL_ACCOUNT_PERSONAS = Object.values(ACCOUNT_PERSONAS);
export const FURNISHING_PREFERENCES = ['any', 'unfurnished', 'semi_furnished', 'fully_furnished'];
export const ALERT_FREQUENCIES = ['instant', 'daily', 'off'];
export const OWNER_TIMELINES = ['immediate', 'within_1_month', 'within_3_months', 'exploring'];
export const CONTACT_WINDOWS = ['anytime', 'morning', 'afternoon', 'evening', 'weekends'];
