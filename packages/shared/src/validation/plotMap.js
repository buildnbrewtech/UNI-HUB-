import { FACING_DIRECTIONS } from '../constants/property.js';
import {
  ALL_PLOT_AREA_UNITS,
  ALL_PLOT_STATUSES,
  LAYOUT_STATUS,
  MAX_PLOTS_PER_LAYOUT,
  PLOT_AREA_UNITS,
  convertPlotAreaToSqFt,
} from '../constants/plotMap.js';
import { detectContactDetails } from './contactGuard.js';

function isFiniteCoord(lat, lng) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

/**
 * Validates a GeoJSON Polygon: { type: 'Polygon', coordinates: [ [ [lng, lat], ... ] ] }.
 * Requires at least 4 points (3 distinct vertices + closing vertex).
 */
export function validateGeoJsonPolygon(boundary) {
  if (!boundary || typeof boundary !== 'object') {
    return 'Plot boundary GeoJSON Polygon is required';
  }
  if (boundary.type !== 'Polygon' || !Array.isArray(boundary.coordinates)) {
    return 'Plot boundary must be a GeoJSON Polygon';
  }
  const ring = boundary.coordinates[0];
  if (!Array.isArray(ring) || ring.length < 4) {
    return 'Polygon outer ring must contain at least 4 coordinates (closed ring)';
  }
  for (const pt of ring) {
    if (!Array.isArray(pt) || pt.length < 2) {
      return 'Each GeoJSON coordinate must be [lng, lat]';
    }
    const lng = Number(pt[0]);
    const lat = Number(pt[1]);
    if (!isFiniteCoord(lat, lng)) {
      return 'GeoJSON coordinates contain invalid latitude or longitude';
    }
  }
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (Number(first[0]) !== Number(last[0]) || Number(first[1]) !== Number(last[1])) {
    return 'GeoJSON Polygon outer ring must be closed (first and last point must match)';
  }
  return null;
}

export function validateLayoutRequest(input = {}) {
  const errors = {};
  const isDraft = Boolean(input.asDraft || input.isPrivateDraft);
  const title = String(input.title || '').trim();
  const description = String(input.description || '').trim();
  const city = String(input.city || '').trim();
  const locality = String(input.locality || '').trim();
  const exactAddress = String(input.exactAddress || '').trim();
  const developerName = String(input.developerName || '').trim();

  if (title.length < 3 || title.length > 140) {
    errors.title = 'Project / layout title must be 3 to 140 characters';
  } else if (!isDraft && title.length < 4) {
    errors.title = 'Project / layout title must be 4 to 140 characters';
  } else if (detectContactDetails(title)) {
    errors.title = 'Phone numbers, emails, and links are not allowed in the title';
  }

  if (isDraft) {
    if (description && description.length > 4000) {
      errors.description = 'Description must be 4000 characters or fewer';
    } else if (description && detectContactDetails(description)) {
      errors.description = 'Phone numbers, emails, and links are not allowed in the description';
    }
  } else if (description.length < 20 || description.length > 4000) {
    errors.description = 'Description must be 20 to 4000 characters';
  } else if (detectContactDetails(description)) {
    errors.description = 'Phone numbers, emails, and links are not allowed in the description';
  }

  if (developerName) {
    if (developerName.length > 140) {
      errors.developerName = 'Developer name must be 140 characters or fewer';
    } else if (detectContactDetails(developerName)) {
      errors.developerName = 'Phone numbers, emails, and links are not allowed in developer name';
    }
  }

  if (city.length < 2 || city.length > 80) errors.city = 'City is required';
  if (locality.length < 2 || locality.length > 120) errors.locality = 'Locality / area is required';
  if (isDraft) {
    if (exactAddress.length > 300) {
      errors.exactAddress = 'Exact site address must be 300 characters or fewer';
    }
  } else if (exactAddress.length < 8 || exactAddress.length > 300) {
    errors.exactAddress = 'Exact site address is required (kept private until paid unlock)';
  }

  if (
    !input.coordinates ||
    input.coordinates.lat == null ||
    input.coordinates.lng == null ||
    typeof input.coordinates.lat === 'boolean' ||
    typeof input.coordinates.lng === 'boolean' ||
    String(input.coordinates.lat).trim() === '' ||
    String(input.coordinates.lng).trim() === ''
  ) {
    errors.coordinates = 'Site center latitude and longitude are required for satellite plot drawing';
  } else {
    const lat = Number(input.coordinates.lat);
    const lng = Number(input.coordinates.lng);
    if (!isFiniteCoord(lat, lng)) {
      errors.coordinates = 'Valid latitude (-90..90) and longitude (-180..180) are required';
    }
  }

  if (input.totalAreaSqFt !== undefined && input.totalAreaSqFt !== null && input.totalAreaSqFt !== '') {
    const area = Number(input.totalAreaSqFt);
    if (!Number.isFinite(area) || area <= 0) {
      errors.totalAreaSqFt = 'Total layout area must be greater than 0';
    }
  }

  const est = Number(input.estimatedPlots ?? (isDraft ? 10 : NaN));
  if (!Number.isInteger(est) || est < 1 || est > MAX_PLOTS_PER_LAYOUT) {
    errors.estimatedPlots = `Estimated plots must be an integer between 1 and ${MAX_PLOTS_PER_LAYOUT}`;
  }

  if (input.projectBoundary !== undefined && input.projectBoundary !== null) {
    const boundaryErr = validateGeoJsonPolygon(input.projectBoundary);
    if (boundaryErr) errors.projectBoundary = boundaryErr;
  }

  if (input.amenities !== undefined) {
    if (!Array.isArray(input.amenities) || input.amenities.length > 30) {
      errors.amenities = 'Amenities must be an array of at most 30 items';
    } else {
      for (const item of input.amenities) {
        const text = String(item || '').trim();
        if (text.length > 80 || detectContactDetails(text)) {
          errors.amenities = 'Each amenity must be 80 characters or fewer with no contact details';
          break;
        }
      }
    }
  }

  if (!isDraft && input.consentAccepted !== true) {
    errors.consentAccepted =
      'You must consent to sharing contacts & exact site map with buyers after paid layout unlock';
  }

  return errors;
}

export function validateAdminLayoutDecision(input = {}) {
  const errors = {};
  const allowed = [LAYOUT_STATUS.LIVE, LAYOUT_STATUS.REJECTED, LAYOUT_STATUS.ON_HOLD];
  if (!allowed.includes(input.status)) {
    errors.status = `Status must be one of: ${allowed.join(', ')}`;
  }
  if (input.status === LAYOUT_STATUS.REJECTED && String(input.reason || '').trim().length < 5) {
    errors.reason = 'Provide a clear rejection reason (minimum 5 characters)';
  }
  return errors;
}

export function validatePlotInput(input = {}, { partial = false } = {}) {
  const errors = {};

  if (!partial || input.plotNumber !== undefined) {
    const num = String(input.plotNumber || '').trim();
    if (!num || num.length > 30) {
      errors.plotNumber = 'Plot number is required (max 30 characters)';
    }
  }

  if (input.areaUnit !== undefined && !ALL_PLOT_AREA_UNITS.includes(input.areaUnit)) {
    errors.areaUnit = `Area unit must be one of: ${ALL_PLOT_AREA_UNITS.join(', ')}`;
  }

  const hasAreaValue = input.areaValue !== undefined && input.areaValue !== null && input.areaValue !== '';
  if (!partial || input.sizeSqFt !== undefined || hasAreaValue) {
    const unit = input.areaUnit || PLOT_AREA_UNITS.SQ_FT;
    const computedSqFt = hasAreaValue
      ? convertPlotAreaToSqFt(input.areaValue, unit)
      : Number(input.sizeSqFt);
    if (!Number.isFinite(computedSqFt) || computedSqFt <= 0) {
      errors.sizeSqFt = 'Plot size must be greater than 0';
    }
  }

  if (!partial || input.facing !== undefined) {
    if (!FACING_DIRECTIONS.includes(input.facing)) {
      errors.facing = `Facing must be one of: ${FACING_DIRECTIONS.join(', ')}`;
    }
  }

  if (input.dimensions !== undefined && String(input.dimensions).trim().length > 60) {
    errors.dimensions = 'Dimensions must be 60 characters or fewer';
  }

  if (!partial || input.price !== undefined) {
    const price = Number(input.price);
    if (!Number.isFinite(price) || price < 0) {
      errors.price = 'Plot price must be 0 or greater';
    }
  }

  if (input.status !== undefined && !ALL_PLOT_STATUSES.includes(input.status)) {
    errors.status = `Plot status must be one of: ${ALL_PLOT_STATUSES.join(', ')}`;
  }

  if (input.notes !== undefined && input.notes !== '') {
    const notes = String(input.notes).trim();
    if (notes.length > 500) {
      errors.notes = 'Plot notes must be 500 characters or fewer';
    } else if (detectContactDetails(notes)) {
      errors.notes = 'Phone numbers, emails, and links are not allowed in plot notes';
    }
  }

  if (!partial || input.boundary !== undefined) {
    const geoErr = validateGeoJsonPolygon(input.boundary);
    if (geoErr) errors.boundary = geoErr;
  }

  return errors;
}

export function validatePlotHoldRequest(input = {}) {
  const errors = {};
  if (input.note !== undefined && input.note !== '') {
    const note = String(input.note).trim();
    if (note.length > 300) {
      errors.note = 'Hold request note must be 300 characters or fewer';
    } else if (detectContactDetails(note)) {
      errors.note = 'Phone numbers, emails, and links are not allowed in hold notes';
    }
  }
  return errors;
}
