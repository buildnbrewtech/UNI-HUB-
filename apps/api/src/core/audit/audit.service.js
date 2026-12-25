import { ActivityLog } from './audit.model.js';

export const auditService = {
  async record({ actor = null, action, targetType, targetId, summary, metadata = {} }) {
    return ActivityLog.create({
      actor: actor?.id || actor?._id || null,
      actorRoles: actor?.roles || [],
      action,
      targetType,
      targetId: String(targetId),
      summary,
      metadata,
    });
  },

  async list({ action, targetType, limit = 100 } = {}) {
    const filter = {};
    if (action) filter.action = String(action);
    if (targetType) filter.targetType = String(targetType);
    const max = Math.min(200, Math.max(1, Number(limit) || 100));
    return ActivityLog.find(filter)
      .sort({ createdAt: -1 })
      .limit(max)
      .populate('actor', 'name email roles');
  },
};
