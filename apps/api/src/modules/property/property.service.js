import { PROPERTY_STATUS, ROLES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { Property } from './property.model.js';

// Only these fields may be set by a broker. Owner and status are never taken from input.
const EDITABLE_FIELDS = [
  'title',
  'description',
  'type',
  'listingType',
  'price',
  'city',
  'address',
  'area',
  'bedrooms',
  'images',
];

const OWNER_FIELDS = 'name email';

function pickEditable(input) {
  const data = {};
  for (const field of EDITABLE_FIELDS) {
    if (input[field] !== undefined) data[field] = input[field];
  }
  return data;
}

const isAdmin = (user) => Boolean(user?.roles?.includes(ROLES.ADMIN));
const ownerId = (property) => String(property.owner?._id ?? property.owner ?? '');
const isOwner = (user, property) => Boolean(user) && ownerId(property) === user.id;

export const propertyService = {
  async create(user, input) {
    const property = await Property.create({
      ...pickEditable(input),
      owner: user.id,
      status: PROPERTY_STATUS.PENDING, // every new listing needs admin approval
    });
    return property;
  },

  // Public listing: only approved properties, with simple filters + pagination.
  async listPublic({ city, type, listingType, page = 1, limit = 12 } = {}) {
    const filter = { status: PROPERTY_STATUS.APPROVED };
    if (city) filter.city = new RegExp(`^${escapeRegex(String(city))}$`, 'i');
    if (type) filter.type = String(type);
    if (listingType) filter.listingType = String(listingType);

    const pageNum = Math.max(1, Number(page) || 1);
    const pageSize = Math.min(50, Math.max(1, Number(limit) || 12));

    const [items, total] = await Promise.all([
      Property.find(filter)
        .sort({ createdAt: -1 })
        .skip((pageNum - 1) * pageSize)
        .limit(pageSize)
        .populate('owner', OWNER_FIELDS),
      Property.countDocuments(filter),
    ]);
    return { items, total, page: pageNum, pages: Math.ceil(total / pageSize) };
  },

  // Approved listings are public. Pending/rejected are visible only to owner or admin.
  async getById(id, user) {
    const property = await Property.findById(id).populate('owner', OWNER_FIELDS);
    if (!property) throw ApiError.notFound('Property not found');

    const visible =
      property.status === PROPERTY_STATUS.APPROVED || isOwner(user, property) || isAdmin(user);
    if (!visible) throw ApiError.notFound('Property not found');
    return property;
  },

  listByOwner(user) {
    return Property.find({ owner: user.id }).sort({ createdAt: -1 });
  },

  listPending() {
    return Property.find({ status: PROPERTY_STATUS.PENDING })
      .sort({ createdAt: 1 })
      .populate('owner', OWNER_FIELDS);
  },

  // Brokers may edit only their own listings. Admins may edit any listing.
  async update(id, user, input) {
    const property = await Property.findById(id).populate('owner', OWNER_FIELDS);
    if (!property) throw ApiError.notFound('Property not found');
    if (!isOwner(user, property) && !isAdmin(user)) {
      throw ApiError.forbidden('You can only edit your own listings');
    }

    Object.assign(property, pickEditable(input));

    // A broker's change must be reviewed again before it is public.
    if (!isAdmin(user)) {
      property.status = PROPERTY_STATUS.PENDING;
      property.reviewedBy = undefined;
      property.reviewedAt = undefined;
    }
    await property.save();
    return property;
  },

  async setStatus(id, admin, status) {
    const property = await Property.findById(id).populate('owner', OWNER_FIELDS);
    if (!property) throw ApiError.notFound('Property not found');
    property.status = status;
    property.reviewedBy = admin.id;
    property.reviewedAt = new Date();
    await property.save();
    return property;
  },
};

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
