import { PROPERTY_TYPES, LISTING_TYPES, PROPERTY_STATUS } from '../constants/property.js';

const isBlank = (v) => v === undefined || v === null || String(v).trim() === '';
const isNonNegativeNumber = (v) => !isBlank(v) && Number.isFinite(Number(v)) && Number(v) >= 0;

/**
 * Validates property input.
 * @param {object} input
 * @param {{ partial?: boolean }} options  partial=true for updates (only given fields are checked)
 */
export function validateProperty(input = {}, { partial = false } = {}) {
  const errors = {};
  const check = (field) => !partial || input[field] !== undefined;

  if (check('title') && (isBlank(input.title) || String(input.title).trim().length < 5)) {
    errors.title = 'Title must be at least 5 characters';
  }
  if (check('description') && (isBlank(input.description) || String(input.description).trim().length < 20)) {
    errors.description = 'Description must be at least 20 characters';
  }
  if (check('type') && !PROPERTY_TYPES.includes(input.type)) {
    errors.type = `Type must be one of: ${PROPERTY_TYPES.join(', ')}`;
  }
  if (check('listingType') && !LISTING_TYPES.includes(input.listingType)) {
    errors.listingType = `Listing type must be one of: ${LISTING_TYPES.join(', ')}`;
  }
  if (check('price') && !isNonNegativeNumber(input.price)) {
    errors.price = 'Price must be a number of 0 or more';
  }
  if (check('city') && isBlank(input.city)) {
    errors.city = 'City is required';
  }
  if (check('address') && isBlank(input.address)) {
    errors.address = 'Address is required';
  }
  // Optional numeric fields
  if (!isBlank(input.area) && !isNonNegativeNumber(input.area)) {
    errors.area = 'Area must be a number of 0 or more';
  }
  if (!isBlank(input.bedrooms) && !isNonNegativeNumber(input.bedrooms)) {
    errors.bedrooms = 'Bedrooms must be a number of 0 or more';
  }
  if (input.images !== undefined && !Array.isArray(input.images)) {
    errors.images = 'Images must be a list of URLs';
  }
  return errors;
}

export function validatePropertyStatus(input = {}) {
  const errors = {};
  const allowed = [PROPERTY_STATUS.APPROVED, PROPERTY_STATUS.REJECTED];
  if (!allowed.includes(input.status)) {
    errors.status = `Status must be one of: ${allowed.join(', ')}`;
  }
  return errors;
}
