import { ROLES } from '@uniihub/shared';
import { ApiError } from '../../utils/ApiError.js';
import { User } from '../users/user.model.js';
import { Notification } from './notification.model.js';

function norm(s) {
  return String(s || '').trim().toLowerCase();
}

export function doesPropertyMatchUserPrefs(property, prefs = {}) {
  if (!prefs) return false;

  if (prefs.intent === 'buy' && property.listingType !== 'sale') return false;
  if (prefs.intent === 'rent' && property.listingType !== 'rent') return false;

  if (prefs.preferredCities?.length) {
    const cities = prefs.preferredCities.map(norm);
    if (!cities.includes(norm(property.city))) return false;
  }

  if (prefs.preferredLocalities?.length) {
    const areas = prefs.preferredLocalities.map(norm);
    if (!areas.includes(norm(property.locality))) return false;
  }

  if (prefs.propertyTypes?.length && !prefs.propertyTypes.includes(property.type)) {
    return false;
  }

  if (prefs.budgetMin != null && property.price < prefs.budgetMin) return false;
  if (prefs.budgetMax != null && property.price > prefs.budgetMax) return false;

  if (
    prefs.furnishing &&
    prefs.furnishing !== 'any' &&
    property.furnishing &&
    property.furnishing !== prefs.furnishing
  ) {
    return false;
  }

  return true;
}

export const notificationService = {
  create({ userId, type, title, body, link = '', metadata = {} }) {
    return Notification.create({
      user: userId,
      type,
      title,
      body,
      link,
      metadata,
    });
  },

  async listForUser(userId, { limit = 50 } = {}) {
    const max = Math.min(100, Math.max(1, Number(limit) || 50));
    const [items, unreadCount] = await Promise.all([
      Notification.find({ user: userId }).sort({ createdAt: -1 }).limit(max),
      Notification.countDocuments({ user: userId, readAt: null }),
    ]);
    return { items, unreadCount };
  },

  async markRead(notificationId, userId) {
    const notif = await Notification.findOne({ _id: notificationId, user: userId });
    if (!notif) throw ApiError.notFound('Notification not found');
    if (!notif.readAt) {
      notif.readAt = new Date();
      await notif.save();
    }
    return notif;
  },

  async markAllRead(userId) {
    await Notification.updateMany({ user: userId, readAt: null }, { $set: { readAt: new Date() } });
    return { updated: true };
  },

  async notifyMatchingUsersForLiveProperty(property) {
    const ownerId = String(property.owner?._id ?? property.owner);
    const candidates = await User.find({
      _id: { $ne: ownerId },
      roles: ROLES.USER,
      isActive: true,
      isBlocked: false,
      'preferences.completedAt': { $ne: null },
      'preferences.user.alertFrequency': { $in: ['instant', 'daily'] },
    }).select('_id preferences.user');

    const docs = [];
    for (const candidate of candidates) {
      if (doesPropertyMatchUserPrefs(property, candidate.preferences?.user)) {
        docs.push({
          user: candidate._id,
          type: 'match_alert',
          title: `New matching ${property.type} in ${property.locality}, ${property.city}`,
          body: `${property.title} (for ${property.listingType}) matches your saved preferences.`,
          link: `/properties/${property.id}`,
          metadata: { propertyId: property.id },
        });
      }
    }

    if (docs.length > 0) {
      await Notification.insertMany(docs);
    }
    return docs.length;
  },
};
