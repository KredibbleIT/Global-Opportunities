import mongoose from 'mongoose';
import { AuditLog } from '../models/User.js';
export { AuditLog };
import logger from './logger.js';
import crypto from 'node:crypto';

export const AUDIT_ACTIONS = {
  // Auth
  LOGIN_SUCCESS: 'auth.login.success',
  LOGIN_FAILURE: 'auth.login.failure',
  LOGOUT: 'auth.logout',
  REFRESH_TOKEN: 'auth.refresh',
  REGISTER: 'auth.register',
  PASSWORD_CHANGE: 'auth.password.change',
  PASSWORD_RESET_REQUEST: 'auth.password.reset_request',
  PASSWORD_RESET: 'auth.password.reset',
  ROLE_CHANGE: 'auth.role.change',
  EMAIL_VERIFY: 'auth.email.verify',
  SEGMENT_CHANGE: 'user.segment.change',

  // Admin mutations
  ADMIN_VERIFICATION_DECISION: 'admin.verification.decision',
  ADMIN_REPORT_RESOLUTION: 'admin.report.resolution',
  ADMIN_BULK_EXPORT: 'admin.bulk.export',
  ADMIN_DELETE: 'admin.delete',
  ADMIN_USER_UPDATE: 'admin.user.update',
  ADMIN_OPPORTUNITY_MODERATE: 'admin.opportunity.moderate',
  ADMIN_GRANT_DECISION: 'admin.grant.decision',
  AMBASSADOR_REQUEST: 'ambassador.request',
  ADMIN_AMBASSADOR_DECISION: 'admin.ambassador.decision',
  EXPERT_APPLY: 'expert.apply',
  ADMIN_EXPERT_DECISION: 'admin.expert.decision',
  ROLES_PERMISSIONS_UPDATE: 'ROLES_PERMISSIONS_UPDATE',
  TARGETS_UPDATE: 'targets.update',
  THRESHOLDS_UPDATE: 'thresholds.update',
  PARTNER_MOVE: 'partner.move',
  PIPELINE_STAGES_UPDATE: 'pipeline_stages.update',
  AMBASSADOR_CREATE: 'ambassador.create',
  AMBASSADOR_UPDATE: 'ambassador.update',
  AMBASSADOR_DELETE: 'ambassador.delete',
  AMBASSADOR_AMPLIFICATION: 'ambassador.amplification',
  BENEFICIARY_CREATE: 'beneficiary.create',
  BENEFICIARY_UPDATE: 'beneficiary.update',
  BENEFICIARY_DELETE: 'beneficiary.delete',
  BENEFICIARY_VERIFY: 'beneficiary.verify',
  BENEFICIARY_UNDO_VERIFY: 'beneficiary.undo_verify',
  SOCIAL_POST_CREATE: 'social_post.create',
  SOCIAL_POST_UPDATE: 'social_post.update',
  SOCIAL_POST_DELETE: 'social_post.delete',
  TESTIMONIAL_CREATE: 'testimonial.create',
  TESTIMONIAL_MODERATE: 'testimonial.moderate',
  TESTIMONIAL_UPDATE: 'testimonial.update',
  TESTIMONIAL_DELETE: 'testimonial.delete',
  NEWS_CREATE: 'news.create',
  NEWS_UPDATE: 'news.update',
  NEWS_DELETE: 'news.delete',
  OPPORTUNITY_CREATE: 'opportunity.create',
  OPPORTUNITY_UPDATE: 'opportunity.update',
  OPPORTUNITY_DELETE: 'opportunity.delete',
  OPPORTUNITY_PUBLISH: 'opportunity.publish',
  OPPORTUNITY_UNPUBLISH: 'opportunity.unpublish',
  OPPORTUNITY_VET: 'opportunity.vet',
  WEBSITE_AUDIENCE_UPDATE: 'website_audience.update',
  WEBSITE_AUDIENCE_SYNC: 'website_audience.sync',
  WEBSITE_SYNC_EVENT: 'website_sync.event',
  WEBSITE_LISTING_COPY: 'website_sync.listing_copy',
  MONTHLY_REPORT_GENERATE: 'monthly_report.generate',
  SETTINGS_UPDATE: 'settings.update',

  // GDPR/CCPA
  DATA_EXPORT: 'data.export',
  ACCOUNT_DELETE: 'account.delete',

  // Other sensitive operations
  UPLOAD: 'upload.create',
  SAVED_ITEM_TOGGLE: 'saved_item.toggle',
  APPLICATION_SUBMIT: 'application.submit',
  GRANT_APPLY: 'grant.apply',
  EVENT_BOOK: 'event.book',
  ASSISTANT_CHAT: 'assistant.chat',
  ACCOUNT_INVITE: 'account.invite',
  ACCOUNT_INVITE_RESEND: 'account.invite_resend',
  ACCOUNT_ROLE_CHANGE: 'account.role_change',
  ACCOUNT_DEACTIVATE: 'account.deactivate',
  ACCOUNT_REACTIVATE: 'account.reactivate',
  ACCOUNT_ACTIVATE: 'account.activate',
  AMBASSADORS_IMPORT: 'ambassadors.import',
  AMBASSADORS_EXPORT: 'ambassadors.export',
  // BE-030: the Showcase (the names the admin's History dialog already uses).
  SHOWCASE_ADD: 'showcase.add',
  SHOWCASE_EDIT: 'showcase.edit',
  SHOWCASE_SHOW: 'showcase.show',
  SHOWCASE_HIDE: 'showcase.hide',
  SHOWCASE_MOVE: 'showcase.move',
  SHOWCASE_DELETE: 'showcase.delete',
  SHOWCASE_CATEGORY_ADD: 'showcase.category_add',
  SHOWCASE_CATEGORY_EDIT: 'showcase.category_edit',
  SHOWCASE_CATEGORY_MOVE: 'showcase.category_move',
  SHOWCASE_CATEGORY_DELETE: 'showcase.category_delete',
};

export const AUDIT_RESOURCE_TYPES = {
  USER: 'user',
  SETTINGS: 'settings',
  WEBSITE_AUDIENCE: 'website_audience',
  MONTHLY_REPORT: 'monthly_report',
  PARTNER: 'partner',
  AMBASSADOR: 'ambassador',
  BENEFICIARY: 'beneficiary',
  SOCIAL_POST: 'social_post',
  TESTIMONIAL: 'testimonial',
  SEEKER_PROFILE: 'seeker_profile',
  HIRER_ACCOUNT: 'hirer_account',
  OPPORTUNITY: 'opportunity',
  APPLICANT: 'applicant',
  EVENT: 'event',
  GRANT: 'grant',
  GRANT_APPLICATION: 'grant_application',
  COMPANY_VERIFICATION: 'company_verification',
  VERIFICATION_DOC: 'verification_doc',
  COMMUNITY_CHANNEL: 'community_channel',
  COMMUNITY_POST: 'community_post',
  REPORT: 'report',
  NOTIFICATION: 'notification',
  NEWS_ITEM: 'news_item',
  ARTICLE: 'article',
  SAVED_ITEM: 'saved_item',
  EVENT_ATTENDEE: 'event_attendee',
  AMBASSADOR_REQUEST: 'ambassador_request',
  EXPERT: 'expert',
  CHANNEL_MESSAGE: 'channel_message',
  ASSISTANT: 'assistant',
  SHOWCASE_ENTRY: 'showcase_entry',
  SHOWCASE_CATEGORY: 'showcase_category',
};

/**
 * Emit an audit log entry.
 * Never logs tokens, passwords, or PII bodies.
 * @param {Object} params
 * @param {string|ObjectId} params.actorId - User ID (optional for anonymous actions)
 * @param {string} params.actorRole - 'seeker' | 'hirer' | 'admin' | 'anonymous'
 * @param {string} params.action - One of AUDIT_ACTIONS
 * @param {string} [params.resourceType] - One of AUDIT_RESOURCE_TYPES
 * @param {string|ObjectId} [params.resourceId]
 * @param {string} [params.ip]
 * @param {string} [params.userAgent]
 * @param {string} [params.requestId]
 * @param {'success'|'failure'} params.outcome
 * @param {Object} [params.metadata] - Additional context (no secrets)
 */
export async function auditLog(params) {
  try {
    const validResourceId = params.resourceId && mongoose.isValidObjectId(params.resourceId)
      ? params.resourceId
      : null;
    const metadata = { ...(params.metadata || {}) };
    if (params.resourceId && !validResourceId && !metadata.resourceIdentifier) {
      metadata.resourceIdentifier = String(params.resourceId);
    }

    await AuditLog.create({
      actorId: params.actorId || null,
      actorRole: params.actorRole,
      action: params.action,
      resourceType: params.resourceType || null,
      resourceId: validResourceId,
      ip: params.ip || null,
      userAgent: params.userAgent || null,
      requestId: params.requestId || null,
      outcome: params.outcome,
      metadata,
    });
  } catch (error) {
    // Audit logging must never break the main flow
    logger.error({ error: error.message }, 'Audit log failed');
  }
}

/**
 * Middleware to attach request context for audit logging.
 * Adds req.auditContext with ip, userAgent, requestId.
 */
export const auditContext = (req, res, next) => {
  req.auditContext = {
    ip: req.ip || req.headers['x-forwarded-for'] || 'unknown',
    userAgent: req.get('user-agent') || 'unknown',
    requestId: req.id || req.get('x-request-id') || crypto.randomUUID(),
  };
  // Propagate request ID in response headers (SEC-039)
  res.set('X-Request-Id', req.auditContext.requestId);
  next();
};

/**
 * Helper to emit audit from route handlers with auth context.
 * Usage: auditReq(req, { action, resourceType, resourceId, outcome, metadata })
 */
export function auditReq(req, params) {
  const actorId = req.auth?.sub || null;
  const actorRole = req.auth?.role || 'anonymous';
  const { ip, userAgent, requestId } = req.auditContext || {
    ip: req.ip || req.headers['x-forwarded-for'] || 'unknown',
    userAgent: req.get('user-agent') || 'unknown',
    requestId: req.id || req.get('x-request-id') || crypto.randomUUID(),
  };

  return auditLog({
    actorId,
    actorRole,
    ip,
    userAgent,
    requestId,
    ...params,
  });
}