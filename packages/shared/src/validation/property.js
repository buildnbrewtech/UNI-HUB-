import {
  FACING_DIRECTIONS,
  FURNISHING_TYPES,
  LEAD_KINDS,
  LISTING_TYPES,
  PROPERTY_STATUS,
  PROPERTY_TYPES,
  REPORT_REASONS,
  VISIT_SLOTS,
} from '../constants/property.js';
import { detectContactDetails } from './contactGuard.js';

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';
const isNonNegativeNumber = (v) => !isBlank(v) && Number.isFinite(Number(v)) && Number(v) >= 0;

function isValidDateString(v) {
  if (isBlank(v)) return false;
  const d = new Date(v);
  return !Number.isNaN(d.getTime());
}

/**
 * Validates property create / update payloads.
 * @param {object} input
 * @param {{ partial?: boolean, isDraft?: boolean, requireConsent?: boolean }} options
 */
export function validateProperty(
  input = {},
  { partial = false, isDraft = false, requireConsent = false } = {},
) {
  const errors = {};
  const check = (field) => !partial || input[field] !== undefined;

  if (isDraft) {
    if (isBlank(input.title) || String(input.title).trim().length < 3) {
      errors.title = 'Draft title must be at least 3 characters';
    }
  } else {
    if (check('title')) {
      const len = isBlank(input.title) ? 0 : String(input.title).trim().length;
      if (len < 5 || len > 150) errors.title = 'Title must be between 5 and 150 characters';
    }
    if (check('description')) {
      const len = isBlank(input.description) ? 0 : String(input.description).trim().length;
      if (len < 20 || len > 5000) {
        errors.description = 'Description must be between 20 and 5000 characters';
      }
    }
    if (check('type') && !PROPERTY_TYPES.includes(input.type)) {
      errors.type = `Type must be one of: ${PROPERTY_TYPES.join(', ')}`;
    }
    if (check('listingType') && !LISTING_TYPES.includes(input.listingType)) {
      errors.listingType = `Listing type must be one of: ${LISTING_TYPES.join(', ')}`;
    }
    if (check('price') && !isNonNegativeNumber(input.price)) {
      errors.price = 'Price / rent must be a number of 0 or more';
    }
    if (check('city') && isBlank(input.city)) {
      errors.city = 'City is required';
    }
    if (check('locality') && isBlank(input.locality)) {
      errors.locality = 'Area / locality is required';
    }
    if (check('exactAddress') && isBlank(input.exactAddress)) {
      errors.exactAddress = 'Exact address is required (kept private until paid unlock)';
    }
  }

  // Always enforce contact-detail blocking on public-facing text fields
  for (const textField of ['title', 'description', 'city', 'locality']) {
    if (!isBlank(input[textField])) {
      const violation = detectContactDetails(input[textField]);
      if (violation) errors[textField] = violation;
    }
  }

  // Optional / additional fields
  if (!isBlank(input.type) && !PROPERTY_TYPES.includes(input.type)) {
    errors.type = `Type must be one of: ${PROPERTY_TYPES.join(', ')}`;
  }
  if (!isBlank(input.listingType) && !LISTING_TYPES.includes(input.listingType)) {
    errors.listingType = `Listing type must be one of: ${LISTING_TYPES.join(', ')}`;
  }
  if (!isBlank(input.price) && !isNonNegativeNumber(input.price)) {
    errors.price = 'Price / rent must be a number of 0 or more';
  }
  if (!isBlank(input.deposit) && !isNonNegativeNumber(input.deposit)) {
    errors.deposit = 'Deposit must be a number of 0 or more';
  }
  if (!isBlank(input.furnishing) && !FURNISHING_TYPES.includes(input.furnishing)) {
    errors.furnishing = `Furnishing must be one of: ${FURNISHING_TYPES.join(', ')}`;
  }
  if (!isBlank(input.availableFrom) && !isValidDateString(input.availableFrom)) {
    errors.availableFrom = 'Enter a valid available date';
  }
  if (!isBlank(input.area) && !isNonNegativeNumber(input.area)) {
    errors.area = 'Area must be a number of 0 or more';
  }
  if (!isBlank(input.bedrooms) && !isNonNegativeNumber(input.bedrooms)) {
    errors.bedrooms = 'Bedrooms must be a number of 0 or more';
  }
  if (!isBlank(input.bathrooms) && !isNonNegativeNumber(input.bathrooms)) {
    errors.bathrooms = 'Bathrooms must be a number of 0 or more';
  }
  if (!isBlank(input.facing) && !FACING_DIRECTIONS.includes(input.facing)) {
    errors.facing = `Facing must be one of: ${FACING_DIRECTIONS.join(', ')}`;
  }
  if (input.coordinates !== undefined && input.coordinates !== null) {
    const { lat, lng } = input.coordinates;
    const validLat = Number.isFinite(Number(lat)) && Number(lat) >= -90 && Number(lat) <= 90;
    const validLng = Number.isFinite(Number(lng)) && Number(lng) >= -180 && Number(lng) <= 180;
    if (!validLat || !validLng) {
      errors.coordinates = 'Coordinates must contain valid latitude and longitude';
    }
  }
  for (const idListField of ['photoIds', 'ownershipDocIds']) {
    if (input[idListField] !== undefined && !Array.isArray(input[idListField])) {
      errors[idListField] = `${idListField} must be an array`;
    }
  }
  for (const tagField of ['amenities', 'highlights']) {
    if (input[tagField] !== undefined) {
      if (!Array.isArray(input[tagField]) || input[tagField].length > 30) {
        errors[tagField] = `${tagField} must be an array of at most 30 items`;
      } else {
        for (const item of input[tagField]) {
          const text = String(item || '').trim();
          if (text.length > 80) {
            errors[tagField] = `Each ${tagField} item must be 80 characters or fewer`;
            break;
          }
          const violation = detectContactDetails(text);
          if (violation) {
            errors[tagField] = violation;
            break;
          }
        }
      }
    }
  }

  if (requireConsent && input.consentAccepted !== true) {
    errors.consentAccepted =
      'You must consent to sharing your contact details with paid unlocked buyers';
  }

  return errors;
}

export function validateAdminDecision(input = {}) {
  const errors = {};
  const allowed = [PROPERTY_STATUS.LIVE, PROPERTY_STATUS.REJECTED];
  if (!allowed.includes(input.status)) {
    errors.status = `Status must be one of: ${allowed.join(', ')}`;
  }
  if (input.status === PROPERTY_STATUS.REJECTED && isBlank(input.reason)) {
    errors.reason = 'Provide a rejection reason for the seller';
  }
  return errors;
}

export function validateSellerStatusChange(input = {}) {
  const errors = {};
  const allowed = [
    PROPERTY_STATUS.ON_HOLD,
    PROPERTY_STATUS.LIVE,
    PROPERTY_STATUS.SOLD,
    PROPERTY_STATUS.RENTED,
  ];
  if (!allowed.includes(input.status)) {
    errors.status = `Seller status transition must be one of: ${allowed.join(', ')}`;
  }
  return errors;
}

export function validateLeadInput(input = {}) {
  const errors = {};
  const kind = input.kind || LEAD_KINDS.ENQUIRY;
  if (!Object.values(LEAD_KINDS).includes(kind)) {
    errors.kind = 'Invalid enquiry type';
  }
  if (isBlank(input.message) || String(input.message).trim().length < 5) {
    errors.message = 'Message must be at least 5 characters';
  } else if (String(input.message).trim().length > 1000) {
    errors.message = 'Message must be 1000 characters or fewer';
  } else {
    const violation = detectContactDetails(input.message);
    if (violation) errors.message = violation;
  }

  if (kind === LEAD_KINDS.SITE_VISIT) {
    if (!isValidDateString(input.preferredVisitDate)) {
      errors.preferredVisitDate = 'Choose a valid preferred site visit date';
    }
    if (input.preferredVisitSlot && !VISIT_SLOTS.includes(input.preferredVisitSlot)) {
      errors.preferredVisitSlot = `Visit slot must be one of: ${VISIT_SLOTS.join(', ')}`;
    }
  }
  return errors;
}

export function validateReportInput(input = {}) {
  const errors = {};
  if (!REPORT_REASONS.includes(input.reason)) {
    errors.reason = `Reason must be one of: ${REPORT_REASONS.join(', ')}`;
  }
  if (isBlank(input.details) || String(input.details).trim().length < 10) {
    errors.details = 'Provide at least 10 characters explaining the issue';
  } else if (String(input.details).trim().length > 1000) {
    errors.details = 'Details must be 1000 characters or fewer';
  }
  return errors;
}
