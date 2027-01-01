import { Router } from 'express';
import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { requireAdminOrStaffAuth } from '../middleware/auth.js';
import { requireAdminScreen, requireScreen, resolveStaffRoles } from '../middleware/portal-auth.js';
import { ambassadorsRouter } from './ambassadors.js';
import { revokeAllSessions } from './auth.js';
import { showcaseAdminRouter } from './showcase.js';
import { pictureJobFor, schedulePictureCopies } from '../lib/ambassador-pictures.js';
import { ApiError, asyncHandler, itemResponse, listResponse, notFound } from '../utils/http.js';
import { Opportunity, CompanyVerification } from '../models/Platform.js';
import { StaffMember, User } from '../models/User.js';
import { Channel, CommunityMembership, Report, ChannelPost } from '../models/Community.js';
import { Notification, NotificationRead } from '../models/Content.js';
import { announceBroadcast } from '../lib/user-notify.js';
import { ADMIN_CHANNEL_IMAGE_FOLDER, assertChannelImage } from '../lib/channel-image.js';
import { settleVisibilitySwitch, switchVisibility } from '../lib/channel-visibility.js';
import { NewsItem, OWN_NEWS_SOURCE } from '../models/Content.js';
import { SeekerProfile, HirerAccount } from '../models/Profiles.js';
import {
  AdminActivity,
  Ambassador,
  AmbassadorRequest,
  AmbassadorAmplification,
  Beneficiary,
  MonthlyTarget,
  OpportunityEngagement,
  Partner,
  Program,
  SocialPost,
  Testimonial,
  RolePermissionConfig,
  PipelineStageConfig,
  DEFAULT_PIPELINE_STAGE_LABELS,
  normalizeEmail,
  normalizePhone,
  CANONICAL_RECORD_SOURCES,
  RECORD_SOURCE_LABELS,
  CANONICAL_SOCIAL_PLATFORMS,
  SOCIAL_PLATFORM_LABELS,
  normalizeSocialPlatform,
  TESTIMONIAL_STATUSES,
  ALLOWED_TESTIMONIAL_TRANSITIONS,
  TESTIMONIAL_ACTIONS_MAP,
  WebsiteMonth,
  MonthlyReport,
  SyncEvent,
  CategoryMap,
} from '../models/AdminPortal.js';
import { deleteFromWordpress, syncToWordpress } from '../lib/wordpress-sync.js';
import { env } from '../config/env.js';
import {
  ROLE_IDS,
  SCREENS,
  getEffectiveToggles,
  computeFullMatrix,
  invalidateTogglesCache,
  normalizeLegacyRole,
} from '../lib/permissions.js';
import {
  getReferenceDataGroups,
  getReferenceDataList,
  updateReferenceDataList,
  reviewReferenceSuggestion,
} from '../lib/reference-data.js';
import { buildTallyReport, fetchWebsiteSnapshot } from '../lib/website-tally.js';
import { taxonomyUpsertSchema, websiteCopySchema } from '../schemas/website-tally.js';
import { copyWebsiteListings, planWebsiteCopy } from '../lib/website-listing-copy.js';
import { auditReq, AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES } from '../lib/audit.js';
import { getTargetsForMonth, getTargetHistory, saveTargetBatch, KPI_KEYS } from '../lib/targets.js';
import { getThresholdsInForce, getThresholdHistory, saveThresholdChange, getCombinedChangeHistory } from '../lib/thresholds.js';
import {
  targetsBatchSchema,
  thresholdsSchema,
  programSchema,
  programUpdateSchema,
  partnerCreateSchema,
  partnerUpdateSchema,
  partnerMoveSchema,
  pipelineStagesSchema,
  ambassadorCreateSchema,
  ambassadorUpdateSchema,
  amplificationCreateSchema,
  beneficiaryCreateSchema,
  beneficiaryUpdateSchema,
  beneficiaryUndoVerifySchema,
  socialPostCreateSchema,
  socialPostUpdateSchema,
  testimonialCreateSchema,
  testimonialModerateSchema,
  testimonialUpdateSchema,
  opportunityCreateSchema,
  opportunityUpdateSchema,
  websiteMonthInputSchema,
  websiteAudienceQuerySchema,
  monthlyReportCreateSchema,
  monthlyReportQuerySchema,
  overviewActivityQuerySchema,
  scorecardQuerySchema,
  kpiQuerySchema,
  kpiTrendQuerySchema,
  integrationUpdateSchema,
  accountProfileUpdateSchema,
  passwordChangeSchema,
  staffInviteSchema,
  staffUpdateSchema,
  accountStatusSchema,
  notificationBroadcastSchema,
  notificationQuerySchema,
  referenceListUpdateSchema,
  referenceSuggestionReviewSchema,
  channelModerateSchema,
  postModerateSchema,
  userSegmentMoveSchema,
  opportunityBulkDeleteSchema,
} from '../schemas/admin.js';
import bcrypt from 'bcryptjs';
import { reauthLimiter } from '../lib/rate-limiters.js';
import {
  getKpiCardsForMonth,
  getKpiPrioritiesForMonth,
  getKpiTrend,
  rankPriorities,
  fetchRawKpiMetrics,
} from '../lib/kpi-engine.js';
import {
  getAllIntegrationsStatus,
  saveIntegrationSettings,
  testIntegrationConnection,
  normalizeIntegrationKind,
} from '../lib/integrations.js';
import {
  SCORE_FROM_DAY,
  isPastMonth,
  isTooEarly,
  buildScorecardPerson,
  teamSummary,
  sortTeamScorecards,
  buildCompositeSeries,
} from '../lib/scorecards.js';
import { syncWebsiteAudienceFromGa4 } from '../lib/ga4-sync.js';
import { validate } from '../middleware/validate.js';
import { postChannelMessage, listChannelMessages, getThread, findPost, setAllowReplies } from '../lib/chat.js';
import { notifyUser } from '../lib/user-notify.js';
import { expertApproveSchema, expertRejectSchema } from '../schemas/experts.js';
import { expertMissing, publicExpert } from '../lib/experts.js';
import { countPushRecipients, pushInBackground, pushNotification } from '../lib/push.js';
import { DESK_OWNER, channelSummaries } from '../lib/channel-summary.js';
import { approvalNotice, rejectionNotice, rejectionReasonLabel } from '../lib/opportunity-rejection.js';
import logger from '../lib/logger.js';
import { emitToAll, evictFromChannelRoom } from '../socket.js';
import { toRequestResponse } from './ambassador.js';
import { moveUserSegment, normalizeSegments, GENERAL_SEGMENT } from '../lib/segments.js';
import { retrySyncEvent } from '../lib/website-sync.js';
import { syncEventQuerySchema, syncEventRetrySchema } from '../schemas/website-sync.js';
import { newsAdminQuerySchema, newsModerateSchema, newsArticleCreateSchema, newsArticleUpdateSchema } from '../schemas/news.js';
import {
  approveAmbassadorRequestSchema, rejectAmbassadorRequestSchema, chatMessageSchema,
  createAdminChannelSchema, addChannelMemberSchema, allowRepliesSchema,
} from '../schemas/ambassador.js';

export const adminApiRouter = Router();
// index.js guards its own /admin mounts with the same check (SEC-132).
export { requireAdminScreen };

// SEC-133: every route's access comes from requireScreen and the BE-001 matrix
// alone (lib/permissions.js). The older per-route role lists disagreed with it.
const configured = (value) => Boolean(value && !value.includes('placeholder'));
const escapedRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pageOptions = (query) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(query.limit, 10) || 25));
  return { page, skip: (page - 1) * limit, limit };
};

const toClientObject = (document) => {
  if (!document) return null;
  const value = document.toJSON ? document.toJSON() : document;
  return { id: value.id || value._id?.toString(), ...value, _id: undefined, __v: undefined };
};

const validId = (id, resource) => {
  if (!mongoose.isValidObjectId(id)) throw notFound(resource);
  return id;
};

const monthBounds = (month) => {
  const value = /^\d{4}-\d{2}$/.test(month || '') ? month : new Date().toISOString().slice(0, 7);
  const start = new Date(`${value}-01T00:00:00.000Z`);
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1);
  return { month: value, start, end };
};

const logActivity = (actorId, action, entityType, document) =>
  AdminActivity.create({ actorId, action, entityType, entityId: document._id, summary: document.title || document.name || document.fullName || document.organizationName });

export const toPartnerClientObject = (document) => {
  if (!document) return null;
  const value = document.toJSON ? document.toJSON({ virtuals: true }) : document;
  const ownerDoc = value.assignedOwnerId;
  const ownerName = ownerDoc && typeof ownerDoc === 'object'
    ? (ownerDoc.name || undefined)
    : undefined;
  const ownerIdStr = ownerDoc && typeof ownerDoc === 'object'
    ? (ownerDoc._id?.toString() || ownerDoc.id)
    : (ownerDoc ? ownerDoc.toString() : undefined);

  const stage = value.stage || 'prospect';
  const isClosed = ['onboard', 'renew'].includes(String(stage).toLowerCase());

  return {
    id: value.id || value._id?.toString(),
    ...value,
    _id: undefined,
    __v: undefined,
    name: value.name || value.organizationName,
    organizationName: value.organizationName || value.name,
    type: value.type || value.partnerType,
    partnerType: value.partnerType || value.type,
    ownerId: ownerIdStr,
    assignedOwnerId: ownerIdStr,
    ownerName,
    stage,
    stageHistory: (value.stageHistory || []).map((entry) => ({
      stage: entry.stage,
      at: entry.at,
      from: entry.from,
      by: entry.by?._id?.toString() || entry.by?.toString() || entry.by,
      byName: entry.byName,
    })),
    closed: isClosed,
    sourcedVia: value.sourcedVia || value.sourcedBy,
    sourcedBy: value.sourcedBy || value.sourcedVia,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
};

export const preparePartner = (data = {}, actorId, existing = {}) => {
  const organizationName = (data.organizationName || data.name || existing.organizationName || '').trim();
  const partnerType = data.partnerType || data.type || existing.partnerType || 'corporate';
  let stage = data.stage || existing.stage || 'prospect';
  if (String(stage).toLowerCase() === 'mou') stage = 'mou';

  const assignedOwnerId = data.assignedOwnerId !== undefined
    ? (data.assignedOwnerId || null)
    : (data.ownerId !== undefined ? (data.ownerId || null) : existing.assignedOwnerId);

  const prepared = {
    organizationName,
    partnerType,
    stage,
    assignedOwnerId,
    country: data.country ?? existing.country,
    sector: data.sector ?? existing.sector,
    contactName: data.contactName ?? existing.contactName,
    contactEmail: data.contactEmail ?? existing.contactEmail,
    contactPhone: data.contactPhone ?? existing.contactPhone,
    provides: data.provides ?? existing.provides,
    sourcedBy: data.sourcedBy ?? data.sourcedVia ?? existing.sourcedBy,
    notes: data.notes ?? existing.notes,
  };

  if (Array.isArray(data.stageHistory) && data.stageHistory.length > 0) {
    prepared.stageHistory = data.stageHistory;
  }

  return prepared;
};

const syncManagedRecord = async (resource, document) => {
  if (resource === 'opportunities' && !document.vetted) {
    document.wordpressSync = {
      ...document.wordpressSync?.toObject?.(),
      status: 'pending',
      lastAttemptAt: new Date(),
      lastError: 'Awaiting opportunity vetting before WordPress publication',
    };
    await document.save();
    return { status: 'pending' };
  }
  const result = await syncToWordpress(resource, document);
  if (resource === 'ambassadors' && result.payload?.referralCode && !document.referralCode) {
    document.referralCode = result.payload.referralCode;
    await document.save();
  }
  return result;
};

const addManagedRoutes = ({
  path,
  Model,
  resource,
  screen,
  prepare = (data) => data,
  transform = toClientObject,
  populate,
  validateCreate,
  validateUpdate,
  filters = [],
  decorateOne,
}) => {
  const viewAuth = [requireAdminOrStaffAuth, requireScreen(screen, 'view')];
  const editAuth = [requireAdminOrStaffAuth, requireScreen(screen, 'edit')];

  adminApiRouter.get(path, ...viewAuth, asyncHandler(async (req, res) => {
    const filter = {};
    for (const key of filters) if (req.query[key]) filter[key] = req.query[key];
    if (req.query.q) {
      filter.$or = ['title', 'organizationName', 'fullName', 'email', 'country'].map((field) => ({ [field]: { $regex: escapedRegex(req.query.q), $options: 'i' } }));
    }
    const { skip, limit, page } = pageOptions(req.query);
    let query = Model.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit);
    if (populate) query = query.populate(populate);
    const [records, total] = await Promise.all([
      query,
      Model.countDocuments(filter),
    ]);
    listResponse(res, records.map(transform), total, page, limit);
  }));

  adminApiRouter.get(`${path}/:id`, ...viewAuth, asyncHandler(async (req, res) => {
    let query = Model.findById(validId(req.params.id, resource));
    if (populate) query = query.populate(populate);
    const record = await query;
    if (!record) throw notFound(resource);
    itemResponse(res, decorateOne ? await decorateOne(record, transform(record)) : transform(record));
  }));

  const postMiddlewares = [...editAuth];
  if (validateCreate) postMiddlewares.push(validateCreate);
  adminApiRouter.post(path, ...postMiddlewares, asyncHandler(async (req, res) => {
    const prepared = prepare(req.body, req.auth.sub);
    const record = new Model({ ...prepared, createdBy: req.auth.sub });
    await record.save();
    if (populate) await record.populate(populate);
    const sync = await syncManagedRecord(resource, record);
    await logActivity(req.auth.sub, 'created', resource, record);
    if (resource === 'ambassadors') {
      await auditReq(req, {
        action: AUDIT_ACTIONS.AMBASSADOR_CREATE,
        resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR,
        resourceId: record._id,
        outcome: 'success',
        metadata: { name: record.fullName, referralCode: record.referralCode },
      });
      if (record.pictureImport?.status === 'pending') schedulePictureCopies([String(record._id)]);
    }
    res.status(201).json({ data: { ...transform(record), sync } });
  }));

  const patchMiddlewares = [...editAuth];
  if (validateUpdate) patchMiddlewares.push(validateUpdate);
  adminApiRouter.patch(`${path}/:id`, ...patchMiddlewares, asyncHandler(async (req, res) => {
    const record = await Model.findById(validId(req.params.id, resource));
    if (!record) throw notFound(resource);
    const prepared = prepare(req.body, req.auth.sub, record);
    Object.assign(record, prepared);
    await record.save();
    if (populate) await record.populate(populate);
    const sync = await syncManagedRecord(resource, record);
    await logActivity(req.auth.sub, 'updated', resource, record);
    if (resource === 'ambassadors') {
      await auditReq(req, {
        action: AUDIT_ACTIONS.AMBASSADOR_UPDATE,
        resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR,
        resourceId: record._id,
        outcome: 'success',
        metadata: { name: record.fullName, status: record.status, tier: record.tier },
      });
      if (record.pictureImport?.status === 'pending') schedulePictureCopies([String(record._id)]);
    }
    itemResponse(res, { ...transform(record), sync });
  }));

  adminApiRouter.post(`${path}/:id/retry-wordpress-sync`, ...editAuth, asyncHandler(async (req, res) => {
    const record = await Model.findById(validId(req.params.id, resource));
    if (!record) throw notFound(resource);
    itemResponse(res, { ...toClientObject(record), sync: await syncManagedRecord(resource, record) });
  }));

  adminApiRouter.delete(`${path}/:id`, ...editAuth, asyncHandler(async (req, res) => {
    const record = await Model.findById(validId(req.params.id, resource));
    if (!record) throw notFound(resource);
    let sync;
    try {
      sync = await deleteFromWordpress(resource, record);
    } catch (error) {
      record.wordpressSync = { ...record.wordpressSync?.toObject?.(), status: 'failed', lastError: error.message, lastAttemptAt: new Date() };
      await record.save();
      throw new ApiError(503, 'WordPress deletion failed. The local record was retained for retry.', { expose: true });
    }
    await record.deleteOne();
    // Programs keep running without the partner; none may point at a partner that no longer exists.
    if (resource === 'partners') await Program.updateMany({ partnerId: record._id }, { $unset: { partnerId: 1 } });
    await logActivity(req.auth.sub, 'deleted', resource, record);
    if (resource === 'ambassadors') {
      await auditReq(req, {
        action: AUDIT_ACTIONS.AMBASSADOR_DELETE,
        resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR,
        resourceId: record._id,
        outcome: 'success',
        metadata: { name: record.fullName },
      });
    }
    res.json({ data: { id: req.params.id, sync } });
  }));
};

const OPPORTUNITY_ALLOWED_FIELDS = [
  'title', 'type', 'company', 'organisation', 'offeringOrganization', 'location', 'description',
  'date', 'workType', 'salary', 'experienceLevels', 'eventDateTime', 'eventAt', 'eventRegion',
  'eventCategory', 'grantBudgetRange', 'grantSector', 'status', 'moderationStatus',
  'vetted', 'vettedById', 'vettedBy', 'vettedOn', 'publishedAt', 'closesAt', 'deadline',
  'url', 'applyUrl', 'applicationUrl', 'applicationLink', 'costLabel', 'durationLabel',
  'format', 'country', 'logoUrl', 'organizationLogo', 'imageUrl', 'coverImage', 'images',
  'writerId', 'assignedWriterId', 'referralOnApply', 'referralCodeOnApply', 'inAppApply', 'category', 'publish',
  'eligibility', 'benefits', 'fundingType', 'level', 'focusArea', 'certificateOffered',
];

export const toOpportunityAdminObject = (record) => {
  if (!record) return null;
  const raw = record.toJSON ? record.toJSON({ virtuals: true }) : record;
  const id = raw.id || raw._id?.toString();
  const rawPublished = raw.publishedAt;
  const publishedAt = rawPublished
    ? (rawPublished instanceof Date ? rawPublished.toISOString() : String(rawPublished))
    : undefined;
  const rawDeadline = raw.closesAt || raw.deadline;
  const closesAt = rawDeadline
    ? (rawDeadline instanceof Date ? rawDeadline.toISOString() : String(rawDeadline))
    : undefined;

  const vettedByDoc = raw.vettedBy;
  const vettedById = vettedByDoc && typeof vettedByDoc === 'object'
    ? (vettedByDoc._id?.toString() || vettedByDoc.id)
    : (vettedByDoc ? String(vettedByDoc) : raw.vettedById);
  const vettedByName = vettedByDoc && typeof vettedByDoc === 'object'
    ? (vettedByDoc.name || vettedByDoc.fullName)
    : undefined;

  const writerDoc = raw.writerId || raw.assignedWriterId;
  const writerId = writerDoc && typeof writerDoc === 'object'
    ? (writerDoc._id?.toString() || writerDoc.id)
    : (writerDoc ? String(writerDoc) : undefined);
  const writerName = writerDoc && typeof writerDoc === 'object'
    ? (writerDoc.name || writerDoc.fullName)
    : undefined;

  const views = raw.views || { website: 0, app: 0 };
  const applications = raw.applications || { website: 0, app: 0 };

  return {
    ...raw,
    id,
    _id: undefined,
    __v: undefined,
    status: raw.status || (raw.moderationStatus === 'published' || raw.moderationStatus === 'approved' ? 'published' : 'draft'),
    moderationStatus: raw.moderationStatus || (raw.status === 'published' ? 'published' : 'pending'),
    vetted: Boolean(raw.vetted),
    vettedBy: vettedById,
    vettedById,
    vettedByName,
    vettedAt: raw.vettedAt ? new Date(raw.vettedAt).toISOString() : undefined,
    vettedOn: raw.vettedOn || (raw.vettedAt ? new Date(raw.vettedAt).toISOString().slice(0, 10) : undefined),
    publishedAt,
    closesAt,
    deadline: closesAt,
    applyUrl: raw.applyUrl || raw.applicationUrl || raw.applicationLink,
    applicationUrl: raw.applyUrl || raw.applicationUrl || raw.applicationLink,
    eventAt: raw.eventAt || raw.eventDateTime,
    eventDateTime: raw.eventAt || raw.eventDateTime,
    writerId,
    assignedWriterId: writerId,
    writerName,
    company: raw.company || raw.offeringOrganization,
    organisation: raw.organisation || raw.company || raw.offeringOrganization,
    logoUrl: raw.logoUrl || raw.organizationLogo,
    organizationLogo: raw.logoUrl || raw.organizationLogo,
    imageUrl: raw.imageUrl || raw.coverImage,
    coverImage: raw.imageUrl || raw.coverImage,
    referralOnApply: Boolean(raw.referralOnApply || raw.referralCodeOnApply),
    referralCodeOnApply: Boolean(raw.referralOnApply || raw.referralCodeOnApply),
    inAppApply: Boolean(raw.inAppApply),
    rejectionReasonLabel: rejectionReasonLabel(raw.rejectionReason) ?? undefined,
    rejectedAt: raw.rejectedAt ? new Date(raw.rejectedAt).toISOString() : undefined,
    views,
    applications,
  };
};

/**
 * SEC-151: the hirer behind a posting, for the review page and the notices about a decision. A posting points at its
 * hirer by HirerAccount id or by the owner's User id (SEC-047), in hirerId or createdBy. A staff-curated
 * listing has no HirerAccount, so it gets null.
 * Verification follows the hirers directory: a verification case decides; without one, the account's own flag.
 * @returns {Promise<null | { accountId: string, userId: string | null, companyName: string, recruiterName?: string,
 *   email?: string, phone?: string, verificationStatus: 'verified' | 'pending' | 'rejected' | 'not_submitted' }>}
 */
const findPostingHirer = async (record) => {
  const ids = [record.hirerId, record.createdBy]
    .map((value) => (value && typeof value === 'object' && value._id ? value._id : value))
    .filter((value) => value && mongoose.isValidObjectId(value))
    .map((value) => new mongoose.Types.ObjectId(String(value)));
  if (ids.length === 0) return null;

  const account = await HirerAccount.findOne({ $or: [{ _id: { $in: ids } }, { userId: { $in: ids } }] })
    .populate('userId', 'name email role')
    .lean();
  if (!account) return null;
  const owner = account.userId && typeof account.userId === 'object' ? account.userId : null;
  const ownerId = owner?._id ?? account.userId ?? null;

  const verificationCase = await CompanyVerification.findOne({ hirerId: { $in: [account._id, ownerId].filter(Boolean) } })
    .select('overallStatus')
    .lean();
  const caseStatus = verificationCase?.overallStatus === 'approved' ? 'verified' : verificationCase?.overallStatus;
  const verificationStatus = ['verified', 'pending', 'rejected'].includes(caseStatus)
    ? caseStatus
    : account.verified ? 'verified' : verificationCase ? 'pending' : 'not_submitted';

  return {
    accountId: String(account._id),
    userId: ownerId ? String(ownerId) : null,
    companyName: account.companyName,
    recruiterName: account.recruiterName || owner?.name || undefined,
    email: account.recruiterEmail || account.companyEmail || owner?.email || undefined,
    phone: account.recruiterPhone || undefined,
    verificationStatus,
  };
};

/** A hirer's posting as the review page reads it: the admin object plus who posted it (SEC-151). */
const toPostingReviewObject = async (record) => ({
  ...toOpportunityAdminObject(record),
  hirer: await findPostingHirer(record),
});

const prepareOpportunity = (data, actorId, existing = {}) => {
  const allowed = {};
  for (const field of OPPORTUNITY_ALLOWED_FIELDS) {
    if (field in data) {
      allowed[field] = data[field];
    }
  }

  const company = allowed.company || allowed.organisation || allowed.offeringOrganization || existing.company;
  const next = {
    ...allowed,
    company,
    offeringOrganization: allowed.offeringOrganization || company,
  };

  // If publish flag is provided
  if (data.publish === true) {
    next.status = 'published';
    next.moderationStatus = 'published';
  } else if (data.publish === false && !next.status) {
    next.status = 'draft';
  }

  // Alias closesAt / deadline
  if (allowed.closesAt && !allowed.deadline) next.deadline = new Date(allowed.closesAt);
  if (allowed.deadline && !allowed.closesAt) next.closesAt = new Date(allowed.deadline);

  // Alias applyUrl / applicationUrl
  if (allowed.applyUrl && !allowed.applicationUrl) next.applicationUrl = allowed.applyUrl;
  if (allowed.applicationUrl && !allowed.applyUrl) next.applyUrl = allowed.applicationUrl;

  // Alias eventAt / eventDateTime
  if (allowed.eventAt && !allowed.eventDateTime) next.eventDateTime = allowed.eventAt;
  if (allowed.eventDateTime && !allowed.eventAt) next.eventAt = allowed.eventDateTime;

  // Alias writerId / assignedWriterId
  if (allowed.writerId && !allowed.assignedWriterId) next.assignedWriterId = allowed.writerId;
  if (allowed.assignedWriterId && !allowed.writerId) next.writerId = allowed.assignedWriterId;

  // Alias images / logos
  if (allowed.logoUrl && !allowed.organizationLogo) next.organizationLogo = allowed.logoUrl;
  if (allowed.organizationLogo && !allowed.logoUrl) next.logoUrl = allowed.organizationLogo;
  if (allowed.imageUrl && !allowed.coverImage) next.coverImage = allowed.imageUrl;
  if (allowed.coverImage && !allowed.imageUrl) next.imageUrl = allowed.coverImage;

  // Rule: A published listing is always vetted
  const isPublishing = next.status === 'published' || next.moderationStatus === 'published' || next.moderationStatus === 'approved';
  if (isPublishing) {
    next.vetted = true;
    if (!existing.vetted && !next.vettedBy) {
      next.vettedBy = allowed.vettedBy || allowed.vettedById || actorId;
      next.vettedAt = new Date();
      next.vettedOn = next.vettedAt.toISOString().slice(0, 10);
    }
    if (!next.publishedAt && !existing.publishedAt) {
      next.publishedAt = new Date();
    }
  }

  if (allowed.vetted === true && !existing.vetted) {
    next.vettedBy = allowed.vettedBy || allowed.vettedById || actorId;
    next.vettedAt = new Date();
    next.vettedOn = next.vettedAt.toISOString().slice(0, 10);
  }

  return next;
};

// SEC-137: moderating a listing (approve, reject) is the queue's job; writing one is listings_curate's. A Moderator holds
// the first through the "moderate" toggle, and Opportunities Officers, Desk Leads and Super Admins hold both.
const MODERATION_FIELDS = new Set(['moderationStatus', 'vetted', 'rejectionReason', 'rejectionNote']);

/**
 * Guards PATCH /opportunities/:id: `opportunities_queue` edit when the body only moderates (moderationStatus, vetted,
 * and a rejection's reason and note), `listings_curate` edit for anything else, an empty body included.
 */
const requireOpportunityPatchScreen = (req, res, next) => {
  const fields = Object.keys(req.body || {});
  const moderationOnly = fields.length > 0 && fields.every((field) => MODERATION_FIELDS.has(field));
  return requireScreen(moderationOnly ? 'opportunities_queue' : 'listings_curate', 'edit')(req, res, next);
};

adminApiRouter.get('/opportunities/counts', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'view'), asyncHandler(async (req, res) => {
  const [unvettedDrafts, drafts, published, pending, vetted, total] = await Promise.all([
    Opportunity.countDocuments({ status: 'draft', vetted: false }),
    Opportunity.countDocuments({ status: 'draft' }),
    Opportunity.countDocuments({ $or: [{ status: 'published' }, { moderationStatus: { $in: ['published', 'approved'] } }] }),
    Opportunity.countDocuments({ moderationStatus: 'pending' }),
    Opportunity.countDocuments({ vetted: true }),
    Opportunity.countDocuments({}),
  ]);
  itemResponse(res, { unvettedDrafts, drafts, published, pending, vetted, total });
}));

adminApiRouter.get('/opportunities', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'view'), asyncHandler(async (req, res) => {
  const filter = {};
  for (const key of ['country', 'type', 'status', 'moderationStatus', 'vetted']) {
    const value = req.query[key];
    if (value === undefined) continue;
    // SEC-061: a filter value is a plain string, never an operator object.
    if (typeof value !== 'string') throw new ApiError(400, 'Invalid query parameters');
    filter[key] = key === 'vetted' ? value === 'true' : value;
  }

  if (req.query.search || req.query.q) {
    const rawSearch = (req.query.search || req.query.q).trim();
    const regex = new RegExp(escapedRegex(rawSearch), 'i');
    filter.$or = [{ title: regex }, { company: regex }, { location: regex }, { offeringOrganization: regex }];
  }

  const { page, skip, limit } = pageOptions(req.query);
  // Real totals, so a client can tell when it has read every page (the admin's Opportunities Queue does).
  const [records, total] = await Promise.all([
    Opportunity.find(filter)
      .populate('vettedBy', 'name fullName email')
      .populate('writerId', 'name fullName email')
      .populate('assignedWriterId', 'name fullName email')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Opportunity.countDocuments(filter),
  ]);
  listResponse(res, records.map(toOpportunityAdminObject), total, page, limit);
}));

adminApiRouter.get('/opportunities/:id', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'view'), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'))
    .populate('vettedBy', 'name fullName email')
    .populate('writerId', 'name fullName email')
    .populate('assignedWriterId', 'name fullName email');
  if (!record) throw notFound('Opportunity');
  itemResponse(res, await toPostingReviewObject(record));
}));

adminApiRouter.post('/opportunities', requireAdminOrStaffAuth, requireScreen('listings_curate', 'edit'), validate(opportunityCreateSchema), asyncHandler(async (req, res) => {
  const prepared = prepareOpportunity(req.body, req.auth.sub);
  const record = new Opportunity({ ...prepared, createdBy: req.auth.sub });
  await record.save();
  const sync = await syncManagedRecord('opportunities', record);
  await logActivity(req.auth.sub, 'created', 'opportunities', record);

  await auditReq(req, {
    action: AUDIT_ACTIONS.OPPORTUNITY_CREATE,
    resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      title: record.title,
      type: record.type,
      status: record.status,
      vetted: record.vetted,
    },
  });

  res.status(201).json({ data: { ...toOpportunityAdminObject(record), sync } });
}));

adminApiRouter.patch('/opportunities/:id', requireAdminOrStaffAuth, requireOpportunityPatchScreen, validate(opportunityUpdateSchema), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!record) throw notFound('Opportunity');
  const wasVetted = record.vetted;
  const wasPublished = record.status === 'published';
  // SEC-151: opportunityUpdateSchema has already required a reason (and a note for "other") with a rejection.
  const rejecting = typeof req.body.moderationStatus === 'string' && req.body.moderationStatus.toLowerCase() === 'rejected';

  const prepared = prepareOpportunity(req.body, req.auth.sub, record);
  Object.assign(record, prepared);
  if (rejecting) {
    record.moderationStatus = 'rejected';
    record.rejectionReason = req.body.rejectionReason;
    record.rejectionNote = req.body.rejectionNote || undefined;
    record.rejectedAt = new Date();
    record.rejectedBy = req.auth.sub;
  }
  await record.save();
  const sync = await syncManagedRecord('opportunities', record);
  await logActivity(req.auth.sub, 'updated', 'opportunities', record);

  // SEC-151: the hirer hears the decision, in the app's list and as a push: why it was turned down, or that it is live (only when it goes
  // live, not on later edits). A failed notice never undoes the decision.
  const approving = !wasPublished && record.status === 'published';
  const hirer = await findPostingHirer(record);
  let hirerNotified = false;
  if ((rejecting || approving) && hirer?.userId) {
    try {
      await notifyUser(hirer.userId, { ...(rejecting ? rejectionNotice(record) : approvalNotice(record)), type: 'opportunity', priority: 'high' });
      hirerNotified = true;
    } catch (error) {
      logger.warn({ err: error, opportunityId: String(record._id) }, 'Posting decided, but the notice to the hirer failed');
    }
  }

  await auditReq(req, {
    action: AUDIT_ACTIONS.OPPORTUNITY_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      title: record.title,
      status: record.status,
      vetted: record.vetted,
      ...(rejecting ? { moderationStatus: 'rejected', rejectionReason: record.rejectionReason } : {}),
      ...(rejecting || approving ? { hirerNotified } : {}),
    },
  });

  if (!wasPublished && record.status === 'published') {
    await auditReq(req, {
      action: AUDIT_ACTIONS.OPPORTUNITY_PUBLISH,
      resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
      resourceId: record._id,
      outcome: 'success',
      metadata: { title: record.title },
    });
  }

  if (!wasVetted && record.vetted) {
    await auditReq(req, {
      action: AUDIT_ACTIONS.OPPORTUNITY_VET,
      resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
      resourceId: record._id,
      outcome: 'success',
      metadata: { title: record.title },
    });
  }

  itemResponse(res, { ...toOpportunityAdminObject(record), hirer, sync });
}));

adminApiRouter.post('/opportunities/:id/unpublish', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'edit'), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!record) throw notFound('Opportunity');

  record.status = 'draft';
  record.moderationStatus = 'pending';
  record.publishedAt = undefined;
  await record.save();
  // The website shows a listing while WordPress has it as published, so it must hear about the draft too: before this,
  // an unpublished listing stayed on the website. A failed push is saved on the record (as for any edit) and reported.
  const sync = await syncManagedRecord('opportunities', record);
  await logActivity(req.auth.sub, 'unpublished', 'opportunities', record);

  await auditReq(req, {
    action: AUDIT_ACTIONS.OPPORTUNITY_UNPUBLISH,
    resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { title: record.title },
  });

  itemResponse(res, { ...toOpportunityAdminObject(record), sync });
}));

adminApiRouter.get('/opportunities/:id/metrics', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'view'), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!record) throw notFound('Opportunity');

  const views = record.views || { website: 0, app: 0 };
  const applications = record.applications || { website: 0, app: 0 };
  itemResponse(res, {
    listingId: record._id.toString(),
    views: {
      website: Number(views.website || 0),
      app: Number(views.app || 0),
    },
    applications: {
      website: Number(applications.website || 0),
      app: Number(applications.app || 0),
    },
  });
}));

adminApiRouter.get('/opportunities/:id/analytics', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'view'), asyncHandler(async (req, res) => {
  const opportunity = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!opportunity) throw notFound('Opportunity');
  const totals = await OpportunityEngagement.aggregate([
    { $match: { opportunityId: opportunity._id } },
    { $group: { _id: { event: '$event', source: '$source' }, count: { $sum: 1 } } },
  ]);
  const analytics = { views: { total: 0, app: 0, website: 0 }, applications: { total: 0, app: 0, website: 0 } };
  for (const item of totals) {
    const key = item._id.event === 'view' ? 'views' : 'applications';
    analytics[key][item._id.source] = item.count;
    analytics[key].total += item.count;
  }
  // If direct views on opportunity are higher, incorporate them
  if (opportunity.views) {
    analytics.views.website = Math.max(analytics.views.website, opportunity.views.website || 0);
    analytics.views.app = Math.max(analytics.views.app, opportunity.views.app || 0);
    analytics.views.total = analytics.views.website + analytics.views.app;
  }
  if (opportunity.applications) {
    analytics.applications.website = Math.max(analytics.applications.website, opportunity.applications.website || 0);
    analytics.applications.app = Math.max(analytics.applications.app, opportunity.applications.app || 0);
    analytics.applications.total = analytics.applications.website + analytics.applications.app;
  }
  itemResponse(res, analytics);
}));

/**
 * Deletes one opportunity: its website copy first, then the record, then the activity and audit entries. When the website refuses,
 * the record is kept (marked failed, for a retry) and a 503 is thrown, so a listing never disappears here while it is still public.
 * Shared by the single delete and the queue's bulk delete (GOD-T103).
 */
const deleteOpportunityRecord = async (req, record) => {
  let sync;
  try {
    sync = await deleteFromWordpress('opportunities', record);
  } catch (error) {
    record.wordpressSync = { ...record.wordpressSync?.toObject?.(), status: 'failed', lastError: error.message, lastAttemptAt: new Date() };
    await record.save();
    throw new ApiError(503, 'WordPress deletion failed. The local record was retained for retry.', { expose: true });
  }
  await record.deleteOne();
  await logActivity(req.auth.sub, 'deleted', 'opportunities', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.OPPORTUNITY_DELETE,
    resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { title: record.title },
  });
  return sync;
};

adminApiRouter.delete('/opportunities/:id', requireAdminOrStaffAuth, requireScreen('listings_curate', 'edit'), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!record) throw notFound('Opportunity');
  const sync = await deleteOpportunityRecord(req, record);
  itemResponse(res, { id: req.params.id, sync });
}));

/**
 * GOD-T103: deletes the opportunities ticked in the admin queue. Each one goes through the same steps as the single delete, one
 * after another; one that cannot be deleted (gone already, or the website refused) is reported and the rest carry on.
 * Answers { deleted: [ids], failed: [{ id, title?, reason }] }.
 */
adminApiRouter.post('/opportunities/bulk-delete', requireAdminOrStaffAuth, requireScreen('listings_curate', 'edit'), validate(opportunityBulkDeleteSchema), asyncHandler(async (req, res) => {
  const ids = [...new Set(req.body.ids.map(String))];
  const deleted = [];
  const failed = [];
  for (const id of ids) {
    const record = await Opportunity.findById(id);
    if (!record) {
      failed.push({ id, reason: 'Not found: it may have been deleted already.' });
      continue;
    }
    try {
      await deleteOpportunityRecord(req, record);
      deleted.push(id);
    } catch (error) {
      failed.push({ id, title: record.title, reason: error.expose ? error.message : 'It could not be deleted.' });
    }
  }
  itemResponse(res, { deleted, failed });
}));

adminApiRouter.post('/opportunities/:id/retry-wordpress-sync', requireAdminOrStaffAuth, requireScreen('opportunities_queue', 'edit'), asyncHandler(async (req, res) => {
  const record = await Opportunity.findById(validId(req.params.id, 'Opportunity'));
  if (!record) throw notFound('Opportunity');
  itemResponse(res, { ...toOpportunityAdminObject(record), sync: await syncManagedRecord('opportunities', record) });
}));

export const toProgramClientObject = (document) => {
  if (!document) return null;
  const value = document.toJSON ? document.toJSON({ virtuals: true }) : document;
  const participantCount = value.participantCount ?? value.participants ?? 0;
  const participantTarget = value.participantTarget ?? value.target ?? 0;
  const warning = (participantTarget > 0 && participantCount > participantTarget)
    ? `Participants (${participantCount}) exceed target (${participantTarget})`
    : undefined;

  const partnerDoc = value.partnerId;
  const partnerName = partnerDoc && typeof partnerDoc === 'object'
    ? (partnerDoc.organizationName || partnerDoc.name || undefined)
    : undefined;
  const partnerIdStr = partnerDoc && typeof partnerDoc === 'object'
    ? (partnerDoc._id?.toString() || partnerDoc.id)
    : (partnerDoc ? partnerDoc.toString() : undefined);

  const client = {
    id: value.id || value._id?.toString(),
    ...value,
    _id: undefined,
    __v: undefined,
    title: value.title || value.name,
    name: value.title || value.name,
    programType: value.programType || value.type,
    type: value.programType || value.type,
    status: value.status,
    participantCount,
    participants: participantCount,
    participantTarget,
    target: participantTarget,
    partnerId: partnerIdStr,
    partnerName,
    deliveredAt: value.deliveredAt ? new Date(value.deliveredAt).toISOString() : undefined,
  };

  if (warning) {
    client.warning = warning;
  }

  return client;
};

export const prepareProgram = (data = {}, actorId, existing = {}) => {
  const title = (data.title || data.name || existing.title || '').trim();
  const programType = data.programType || data.type || existing.programType || 'training';
  const status = data.status || existing.status || 'planned';
  const format = data.format ?? existing.format ?? 'in-person';
  const country = data.country ?? existing.country;
  const location = data.location ?? existing.location;
  const partnerId = data.partnerId !== undefined ? (data.partnerId || null) : existing.partnerId;
  const participantCount = Number.isFinite(Number(data.participantCount ?? data.participants))
    ? Math.max(0, Math.round(Number(data.participantCount ?? data.participants)))
    : (existing.participantCount ?? 0);
  const participantTarget = Number.isFinite(Number(data.participantTarget ?? data.target))
    ? Math.max(0, Math.round(Number(data.participantTarget ?? data.target)))
    : (existing.participantTarget ?? 0);
  const facilitators = Array.isArray(data.facilitators) ? data.facilitators : (existing.facilitators || []);
  const notes = data.notes ?? existing.notes;
  const startAt = data.startAt ? new Date(data.startAt) : existing.startAt;
  const endAt = data.endAt ? new Date(data.endAt) : existing.endAt;

  let deliveredAt = existing.deliveredAt;
  if (status === 'delivered') {
    if (data.deliveredAt) {
      deliveredAt = new Date(data.deliveredAt);
    } else if (!deliveredAt) {
      deliveredAt = endAt || new Date();
    }
  } else {
    deliveredAt = undefined;
  }

  return {
    title,
    programType,
    status,
    format,
    country,
    location,
    partnerId,
    participantCount,
    participantTarget,
    facilitators,
    notes,
    startAt,
    endAt,
    deliveredAt,
  };
};

/**
 * The Overview's "Programs in progress and upcoming" card, which every role
 * sees. SEC-135: under the Overview grant as well as Programs (a Partnerships
 * Officer has no Programs screen), so it sends only the fields the card shows.
 */
adminApiRouter.get('/programs/upcoming', requireAdminOrStaffAuth, requireScreen(['programs', 'overview'], 'view'), asyncHandler(async (req, res) => {
  const records = await Program.find({ status: { $in: ['planned', 'running'] } })
    .populate('partnerId', 'organizationName name')
    .sort({ startAt: 1, createdAt: -1 })
    .limit(5)
    .lean();

  listResponse(res, records.map((program) => ({
    id: String(program._id),
    title: program.title,
    programType: program.programType,
    status: program.status,
    startAt: program.startAt,
    participantCount: program.participantCount ?? 0,
    participantTarget: program.participantTarget ?? 0,
    partnerName: program.partnerId?.organizationName || program.partnerId?.name || null,
  })));
}));

/**
 * SEC-135: the program form's partner choices, under the Programs edit grant
 * (a Training Officer has no Partners screen): id and name only.
 */
adminApiRouter.get('/programs/partner-options', requireAdminOrStaffAuth, requireScreen('programs', 'edit'), asyncHandler(async (req, res) => {
  const partners = await Partner.find().select('organizationName').lean();
  const options = partners
    .map((partner) => ({ id: String(partner._id), name: partner.organizationName }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));
  itemResponse(res, options);
}));

addManagedRoutes({
  path: '/programs',
  Model: Program,
  resource: 'programs',
  screen: 'programs',
  prepare: prepareProgram,
  transform: toProgramClientObject,
  populate: { path: 'partnerId', select: 'organizationName name' },
  validateCreate: validate(programSchema),
  validateUpdate: validate(programUpdateSchema),
  filters: ['status', 'country', 'programType'],
});
export const calculatePipelineHealth = async (monthQuery) => {
  const month = typeof monthQuery === 'string' && /^\d{4}-\d{2}$/.test(monthQuery)
    ? monthQuery
    : new Date().toISOString().slice(0, 7);

  const nowIso = new Date().toISOString().slice(0, 7);
  let todayDate;
  if (month === nowIso) {
    todayDate = new Date();
  } else {
    const [yearStr, monthStr] = month.split('-');
    todayDate = new Date(Date.UTC(Number(yearStr), Number(monthStr), 0, 23, 59, 59));
  }

  const windowStartDate = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() - 6, todayDate.getUTCDate()));
  const windowStart = windowStartDate.toISOString().slice(0, 10);
  const windowEnd = todayDate.toISOString().slice(0, 10);

  const nextMonthDate = new Date(Date.UTC(todayDate.getUTCFullYear(), todayDate.getUTCMonth() + 1, 1));
  const nextMonth = nextMonthDate.toISOString().slice(0, 7);

  const nextMonthTargets = await getTargetsForMonth(nextMonth);
  const targetItem = nextMonthTargets.find((t) => t.kpi === 'partners_onboarded' || t.metric === 'partners_onboarded')
    || nextMonthTargets.find((t) => t.kpi === 'partnersClosed' || t.metric === 'partnersClosed');
  const target = targetItem?.value ?? targetItem?.target ?? 2;

  const allPartners = await Partner.find().lean();
  const openStages = ['prospect', 'outreach', 'proposal', 'mou', 'MOU'];
  const closedStages = ['onboard', 'renew', 'Onboard', 'Renew'];

  const openDeals = allPartners.filter((p) => openStages.includes(p.stage)).length;

  const reachedOutreach = new Set();
  const closedInWindow = new Set();

  for (const p of allPartners) {
    const partnerId = p._id.toString();
    const history = p.stageHistory || [];
    for (const move of history) {
      const moveAt = String(move.at || '').slice(0, 10);
      if (!moveAt || moveAt < windowStart || moveAt > windowEnd) continue;

      if (String(move.stage).toLowerCase() === 'outreach') {
        reachedOutreach.add(partnerId);
      }

      const isToClosed = closedStages.includes(move.stage);
      const isFromClosed = move.from && closedStages.includes(move.from);
      if (isToClosed && !isFromClosed) {
        closedInWindow.add(partnerId);
      }
    }
  }

  const reachedCount = reachedOutreach.size;
  const closedCount = closedInWindow.size;
  const closeRate = reachedCount > 0 ? (closedCount / reachedCount) : null;

  let needed;
  let ratio;
  let status;

  if (target <= 0) {
    needed = 0;
    ratio = null;
    status = 'healthy';
  } else if (closeRate === null) {
    needed = null;
    ratio = null;
    status = 'unknown';
  } else if (closeRate === 0) {
    needed = null;
    ratio = null;
    status = 'critical';
  } else {
    needed = Math.ceil((target * reachedCount) / closedCount);
    ratio = openDeals / needed;
    if (ratio >= 1.0) status = 'healthy';
    else if (ratio >= 0.6) status = 'thin';
    else status = 'critical';
  }

  return {
    openDeals,
    needed,
    ratio,
    status,
    closeRate,
    closedInWindow: closedCount,
    reachedOutreachInWindow: reachedCount,
    target,
    month,
    historicalCloseRate: closeRate ?? 0,
    requiredOpenDeals: needed ?? 0,
  };
};

adminApiRouter.get('/partners/pipeline-health', requireAdminOrStaffAuth, requireScreen('partners', 'view'), asyncHandler(async (req, res) => {
  const health = await calculatePipelineHealth(req.query.month);
  itemResponse(res, health);
}));

adminApiRouter.post('/partners/:id/move', requireAdminOrStaffAuth, requireScreen('partners', 'edit'), validate(partnerMoveSchema), asyncHandler(async (req, res) => {
  const partner = await Partner.findById(validId(req.params.id, 'Partner'));
  if (!partner) throw notFound('Partner');

  let to = req.body.to;
  if (String(to).toLowerCase() === 'mou') to = 'mou';
  const from = partner.stage;

  if (String(from).toLowerCase() === String(to).toLowerCase()) {
    await partner.populate('assignedOwnerId', 'name email');
    return itemResponse(res, { partner: toPartnerClientObject(partner), from, to, closedChange: null });
  }

  const wasClosed = ['onboard', 'renew'].includes(String(from).toLowerCase());
  const nowClosed = ['onboard', 'renew'].includes(String(to).toLowerCase());
  const closedChange = wasClosed === nowClosed ? null : (nowClosed ? 'closed' : 'reopened');

  const callerUser = await User.findById(req.auth.sub).select('name email').lean();
  const callerName = callerUser?.name || req.auth.email || 'Staff';

  const entry = {
    stage: to,
    from,
    at: new Date().toISOString().slice(0, 10),
    by: req.auth.sub,
    byName: callerName,
  };

  partner.stage = to;
  partner.stageHistory.push(entry);
  await partner.save();
  await partner.populate('assignedOwnerId', 'name email');

  await logActivity(req.auth.sub, `moved to ${to}`, 'partners', partner);
  await auditReq(req, {
    action: AUDIT_ACTIONS.PARTNER_MOVE,
    resourceType: AUDIT_RESOURCE_TYPES.PARTNER,
    resourceId: partner._id,
    outcome: 'success',
    metadata: { from, to, closedChange },
  });

  itemResponse(res, {
    partner: toPartnerClientObject(partner),
    from,
    to,
    closedChange,
  });
}));

/**
 * SEC-135: the partner form's owner choices, under the Partners edit grant (a
 * Partnerships Officer has no Team screen): active staff by user id (what a
 * partner stores as its owner), with name and roles only.
 */
adminApiRouter.get('/partners/owner-options', requireAdminOrStaffAuth, requireScreen('partners', 'edit'), asyncHandler(async (req, res) => {
  const staff = await StaffMember.find({ status: 'active', userId: { $ne: null } }).select('userId name roles').sort({ name: 1 }).lean();
  itemResponse(res, staff.map((person) => ({ id: String(person.userId), name: person.name, roles: person.roles ?? [] })));
}));

/** SEC-135: a partner's linked programs for its page, under the Partners grant: the fields the page shows, nothing more. */
const linkedProgramsOf = async (partnerId) => {
  const programs = await Program.find({ partnerId }).sort({ startAt: -1 }).select('title programType status startAt endAt partnerId').lean();
  return programs.map((program) => ({
    id: String(program._id),
    title: program.title,
    programType: program.programType,
    status: program.status,
    startAt: program.startAt,
    endAt: program.endAt,
    partnerId: String(program.partnerId),
  }));
};

addManagedRoutes({
  path: '/partners',
  Model: Partner,
  resource: 'partners',
  screen: 'partners',
  prepare: preparePartner,
  transform: toPartnerClientObject,
  populate: { path: 'assignedOwnerId', select: 'name email' },
  validateCreate: validate(partnerCreateSchema),
  validateUpdate: validate(partnerUpdateSchema),
  filters: ['stage', 'country', 'partnerType', 'closed'],
  decorateOne: async (record, partner) => ({ ...partner, programs: await linkedProgramsOf(record._id) }),
});
export const toAmbassadorClientObject = (doc) => {
  if (!doc) return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = raw._id ? raw._id.toString() : (raw.id ? String(raw.id) : '');
  const fullName = raw.fullName || raw.name || '';
  const profilePhoto = raw.profilePhoto || raw.photoUrl || undefined;
  const linkedUserId = raw.linkedUserId ? raw.linkedUserId.toString() : (raw.linkedSeekerId || undefined);
  const assignedLeadId = raw.assignedLeadId?._id
    ? raw.assignedLeadId._id.toString()
    : (raw.assignedLeadId ? raw.assignedLeadId.toString() : undefined);
  const leadName = raw.assignedLeadId?.name
    || (raw.assignedLeadId?.fullName
      || (raw.assignedLeadId?.firstName ? `${raw.assignedLeadId.firstName} ${raw.assignedLeadId.lastName || ''}`.trim() : undefined));

  let tier = String(raw.tier || 'ambassador').toLowerCase();
  if (tier.includes('senior')) tier = 'senior';
  else if (tier.includes('lead')) tier = 'lead';
  else if (!['ambassador', 'senior', 'lead'].includes(tier)) tier = 'ambassador';

  const joinedAt = raw.joinedAt || (raw.createdAt ? new Date(raw.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
  const dormantSince = raw.dormantSince || undefined;

  return {
    ...raw,
    id,
    _id: id,
    name: fullName,
    fullName,
    email: raw.email || '',
    phone: raw.phone || undefined,
    country: raw.country || '',
    city: raw.city || '',
    campus: raw.campus || '',
    memberType: raw.memberType || 'student',
    description: raw.description || undefined,
    roleTitle: raw.roleTitle || undefined,
    profilePhoto,
    photoUrl: profilePhoto,
    tier,
    status: raw.status || 'applicant',
    assignedLeadId,
    leadName,
    trained: Boolean(raw.trained),
    linkedUserId,
    linkedSeekerId: linkedUserId,
    referralCode: raw.referralCode || '',
    joinedAt,
    dormantSince,
  };
};

export const toAmplificationClientObject = (doc) => {
  if (!doc) return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = raw._id ? raw._id.toString() : (raw.id ? String(raw.id) : '');
  const at = raw.at || (raw.createdAt ? new Date(raw.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
  return {
    ...raw,
    id,
    _id: id,
    ambassadorId: raw.ambassadorId ? raw.ambassadorId.toString() : '',
    channel: raw.channel || '',
    at,
    clicks: Number(raw.clicks) || 0,
    applications: Number(raw.applications) || 0,
    listingId: raw.listingId ? raw.listingId.toString() : undefined,
    note: raw.note || undefined,
  };
};

const prepareAmbassador = (body, authSub, existing = {}) => {
  const isUpdate = Boolean(existing && existing._id);
  const fullName = String(body.fullName ?? body.name ?? existing.fullName ?? '').trim();
  const email = String(body.email ?? existing.email ?? '').trim().toLowerCase();
  const phone = body.phone !== undefined ? String(body.phone || '').trim() : existing.phone;
  const country = body.country !== undefined ? String(body.country || '').trim() : existing.country;
  const city = body.city !== undefined ? String(body.city || '').trim() : existing.city;
  const campus = body.campus !== undefined ? String(body.campus || '').trim() : existing.campus;
  const memberType = body.memberType ?? existing.memberType ?? 'student';
  const description = body.description !== undefined ? String(body.description || '').trim() : existing.description;
  const roleTitle = body.roleTitle !== undefined ? String(body.roleTitle || '').trim() : existing.roleTitle;
  const profilePhoto = body.profilePhoto ?? body.photoUrl ?? existing.profilePhoto;
  // BE-029: the fields the CSV import brings in, editable from the form too.
  const whatsapp = body.whatsapp !== undefined ? String(body.whatsapp || '').trim() : existing.whatsapp;
  const region = body.region !== undefined ? String(body.region || '').trim() : existing.region;
  const pictureSourceUrl = body.pictureSourceUrl !== undefined ? String(body.pictureSourceUrl || '').trim() : existing.pictureSourceUrl;

  let tier = String(body.tier ?? existing.tier ?? 'ambassador').toLowerCase();
  if (tier.includes('senior')) tier = 'senior';
  else if (tier.includes('lead')) tier = 'lead';
  else if (!['ambassador', 'senior', 'lead'].includes(tier)) tier = 'ambassador';

  const status = body.status ?? existing.status ?? 'applicant';
  const assignedLeadId = body.assignedLeadId !== undefined
    ? (body.assignedLeadId ? validId(body.assignedLeadId, 'User') : null)
    : existing.assignedLeadId;
  const linkedUserId = (body.linkedUserId ?? body.linkedSeekerId) !== undefined
    ? ((body.linkedUserId ?? body.linkedSeekerId) ? validId(body.linkedUserId ?? body.linkedSeekerId, 'User') : null)
    : existing.linkedUserId;
  const trained = body.trained !== undefined ? Boolean(body.trained) : Boolean(existing.trained);

  let joinedAt = existing.joinedAt;
  if (!isUpdate) {
    joinedAt = body.joinedAt || new Date().toISOString().slice(0, 10);
  }

  let dormantSince;
  if (status === 'dormant') {
    dormantSince = body.dormantSince || existing.dormantSince || new Date().toISOString().slice(0, 10);
  } else {
    dormantSince = undefined;
  }

  const result = {
    fullName,
    email,
    phone,
    country,
    city,
    campus,
    memberType,
    description,
    roleTitle,
    profilePhoto,
    tier,
    status,
    assignedLeadId,
    linkedUserId,
    trained,
    joinedAt,
    dormantSince,
    whatsapp,
    region,
    pictureSourceUrl,
  };

  // A new picture link starts a fresh copy into our storage (Drive links only; anything else is kept as the source).
  // Clearing the link, or a link we cannot copy, drops any copy still waiting. Saving the same link again after a
  // failed copy (say, once the file is shared) tries once more.
  const retryFailedCopy = body.pictureSourceUrl !== undefined && existing.pictureImport?.status === 'failed';
  if (pictureSourceUrl !== existing.pictureSourceUrl || retryFailedCopy) {
    result.pictureImport = pictureJobFor(pictureSourceUrl);
  }

  if (!isUpdate && body.referralCode) {
    result.referralCode = String(body.referralCode).trim().toUpperCase();
  }

  return result;
};

export const calculateNetworkSummary = async (monthQuery) => {
  const current = new Date().toISOString().slice(0, 7);
  const month = typeof monthQuery === 'string' && /^\d{4}-\d{2}$/.test(monthQuery) ? monthQuery : current;
  const [yearStr, monthStr] = month.split('-');
  const year = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const endOfMonth = `${month}-${String(lastDay).padStart(2, '0')}`;

  const allAmbassadors = await Ambassador.find({});

  const networkAmbassadors = allAmbassadors.filter((a) => {
    const joined = a.joinedAt || (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : '9999-99-99');
    return joined <= endOfMonth;
  });

  const activeAmbassadors = networkAmbassadors.filter((a) => {
    if (a.status === 'applicant') return false;
    const joined = a.joinedAt || (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : '9999-99-99');
    if (joined > endOfMonth) return false;
    if (a.status === 'dormant') {
      return Boolean(a.dormantSince && a.dormantSince > endOfMonth);
    }
    if (a.status === 'active') {
      return !a.dormantSince || a.dormantSince > endOfMonth;
    }
    return false;
  });

  const activeIds = new Set(activeAmbassadors.map((a) => a._id.toString()));

  const logs = await AmbassadorAmplification.find({
    $or: [
      { at: { $regex: `^${month}` } },
      { createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${endOfMonth}T23:59:59.999Z`) } },
    ],
  });

  const sharedAmbassadorIds = new Set();
  for (const log of logs) {
    const logDate = log.at || (log.createdAt ? new Date(log.createdAt).toISOString().slice(0, 10) : '');
    if (logDate.slice(0, 7) === month) {
      sharedAmbassadorIds.add(log.ambassadorId.toString());
    }
  }

  let sharedActive = 0;
  for (const activeId of activeIds) {
    if (sharedAmbassadorIds.has(activeId)) {
      sharedActive++;
    }
  }

  const activeCount = activeAmbassadors.length;
  const activityRate = activeCount > 0 ? sharedActive / activeCount : null;

  return {
    size: networkAmbassadors.length,
    active: activeCount,
    sharedActive,
    activityRate,
    month,
  };
};

export const calculateLeaderboard = async (monthQuery) => {
  const current = new Date().toISOString().slice(0, 7);
  const month = typeof monthQuery === 'string' && /^\d{4}-\d{2}$/.test(monthQuery) ? monthQuery : current;
  const [yearStr, monthStr] = month.split('-');
  const year = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  const lastDay = new Date(Date.UTC(year, m, 0)).getUTCDate();
  const endOfMonth = `${month}-${String(lastDay).padStart(2, '0')}`;

  const allAmbassadors = await Ambassador.find({
    status: { $ne: 'applicant' },
  }).populate('assignedLeadId', 'name fullName firstName lastName email');

  const eligible = allAmbassadors.filter((a) => {
    const joined = a.joinedAt || (a.createdAt ? new Date(a.createdAt).toISOString().slice(0, 10) : '9999-99-99');
    return joined.slice(0, 7) <= month;
  });

  const eligibleIds = eligible.map((a) => a._id);

  const logs = await AmbassadorAmplification.find({
    ambassadorId: { $in: eligibleIds },
    $or: [
      { at: { $regex: `^${month}` } },
      { createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${endOfMonth}T23:59:59.999Z`) } },
    ],
  });

  const sharesMap = new Map();
  const clicksMap = new Map();

  for (const log of logs) {
    const logDate = log.at || (log.createdAt ? new Date(log.createdAt).toISOString().slice(0, 10) : '');
    if (logDate.slice(0, 7) === month) {
      const aid = log.ambassadorId.toString();
      sharesMap.set(aid, (sharesMap.get(aid) || 0) + 1);
      clicksMap.set(aid, (clicksMap.get(aid) || 0) + (log.clicks || 0));
    }
  }

  const engagements = await OpportunityEngagement.find({
    ambassadorId: { $in: eligibleIds },
    event: 'view',
    createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${endOfMonth}T23:59:59.999Z`) },
  });
  const engagementClickMap = new Map();
  for (const eng of engagements) {
    const aid = eng.ambassadorId.toString();
    engagementClickMap.set(aid, (engagementClickMap.get(aid) || 0) + 1);
  }

  const beneficiaries = await Beneficiary.find({
    ambassadorId: { $in: eligibleIds },
    verified: true,
  });

  const signupsMap = new Map();
  for (const b of beneficiaries) {
    const vDate = b.verifiedAt || (b.createdAt ? new Date(b.createdAt).toISOString().slice(0, 10) : '');
    if (vDate.slice(0, 7) === month) {
      const aid = b.ambassadorId.toString();
      signupsMap.set(aid, (signupsMap.get(aid) || 0) + 1);
    }
  }

  const entries = eligible.map((amb) => {
    const aid = amb._id.toString();
    const clientAmb = toAmbassadorClientObject(amb);
    const shares = sharesMap.get(aid) || 0;
    const logClicks = clicksMap.get(aid) || 0;
    const engClicks = engagementClickMap.get(aid) || 0;
    const clicks = logClicks + engClicks;
    const signups = signupsMap.get(aid) || 0;

    return {
      ambassador: clientAmb,
      shares,
      clicks,
      signups,
      sharesLogged: shares,
      distinctReferredClicks: clicks,
      verifiedSignups: signups,
      name: clientAmb.name,
      country: clientAmb.country,
      campus: clientAmb.campus,
      tier: clientAmb.tier,
    };
  });

  entries.sort((a, b) => (
    b.signups - a.signups ||
    b.clicks - a.clicks ||
    b.shares - a.shares ||
    a.ambassador.name.localeCompare(b.ambassador.name)
  ));

  return entries.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));
};

adminApiRouter.get('/network/summary', requireAdminOrStaffAuth, requireScreen('network', 'view'), asyncHandler(async (req, res) => {
  const summary = await calculateNetworkSummary(req.query.month);
  itemResponse(res, summary);
}));

adminApiRouter.get('/leaderboard', requireAdminOrStaffAuth, requireScreen(['leaderboard', 'network'], 'view'), asyncHandler(async (req, res) => {
  const leaderboard = await calculateLeaderboard(req.query.month);
  listResponse(res, leaderboard);
}));

adminApiRouter.get('/ambassadors/:id/detail', requireAdminOrStaffAuth, requireScreen('network', 'view'), asyncHandler(async (req, res) => {
  const ambassador = await Ambassador.findById(validId(req.params.id, 'Ambassador')).populate('assignedLeadId', 'name fullName firstName lastName email');
  if (!ambassador) throw notFound('Ambassador');
  const clientAmb = toAmbassadorClientObject(ambassador);
  const logs = await AmbassadorAmplification.find({ ambassadorId: ambassador._id }).sort({ at: -1, createdAt: -1 });

  const current = new Date().toISOString().slice(0, 7);
  const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month) ? req.query.month : current;

  const thisMonthLogs = logs.filter((log) => {
    const logDate = log.at || (log.createdAt ? new Date(log.createdAt).toISOString().slice(0, 10) : '');
    return logDate.slice(0, 7) === month;
  });

  const verifiedBeneficiaries = await Beneficiary.countDocuments({
    ambassadorId: ambassador._id,
    verified: true,
    $or: [
      { verifiedAt: { $regex: `^${month}` } },
      { createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${month}-31T23:59:59.999Z`) } },
    ],
  });

  const stats = {
    shares: thisMonthLogs.length,
    clicks: thisMonthLogs.reduce((sum, l) => sum + (l.clicks || 0), 0),
    signups: verifiedBeneficiaries,
  };

  // The user account this ambassador also has, by name, so the page can say who it is (id alone means nothing).
  const linked = clientAmb.linkedUserId && mongoose.isValidObjectId(clientAmb.linkedUserId)
    ? await User.findById(clientAmb.linkedUserId).select('name email').lean()
    : null;

  itemResponse(res, {
    ambassador: clientAmb,
    leadName: clientAmb.leadName,
    linkedAccount: linked ? { id: String(linked._id), name: linked.name, email: linked.email } : null,
    logs: logs.map(toAmplificationClientObject),
    stats,
  });
}));

adminApiRouter.get('/ambassadors/:id/amplifications', requireAdminOrStaffAuth, requireScreen('network', 'view'), asyncHandler(async (req, res) => {
  const ambassador = await Ambassador.findById(validId(req.params.id, 'Ambassador'));
  if (!ambassador) throw notFound('Ambassador');
  const logs = await AmbassadorAmplification.find({ ambassadorId: ambassador._id }).sort({ at: -1, createdAt: -1 });
  listResponse(res, logs.map(toAmplificationClientObject));
}));

adminApiRouter.post('/ambassadors/:id/amplifications', requireAdminOrStaffAuth, requireScreen('network', 'edit'), validate(amplificationCreateSchema), asyncHandler(async (req, res) => {
  const ambassador = await Ambassador.findById(validId(req.params.id, 'Ambassador'));
  if (!ambassador) throw notFound('Ambassador');
  const channel = String(req.body.channel || '').trim();
  const at = req.body.at || new Date().toISOString().slice(0, 10);
  const clicks = typeof req.body.clicks === 'number' ? req.body.clicks : 0;
  const applications = typeof req.body.applications === 'number' ? req.body.applications : 0;
  const listingId = req.body.listingId ? validId(req.body.listingId, 'Opportunity') : undefined;

  const amplification = await AmbassadorAmplification.create({
    ambassadorId: ambassador._id,
    channel,
    at,
    clicks,
    applications,
    listingId,
    note: req.body.note,
    loggedBy: req.auth.sub,
  });

  await logActivity(req.auth.sub, 'logged amplification', 'ambassadors', ambassador);
  await auditReq(req, {
    action: AUDIT_ACTIONS.AMBASSADOR_AMPLIFICATION,
    resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR,
    resourceId: ambassador._id,
    outcome: 'success',
    metadata: { channel, clicks, at },
  });

  res.status(201).json({ data: toAmplificationClientObject(amplification) });
}));

// BE-029: CSV import/export (POST /ambassadors/import, /ambassadors/export)
// and GET /ambassadors/history. Each route carries its own Super Admin / Desk
// Lead guard. Mounted before the managed routes, so GET /ambassadors/:id below
// never reads "history" as an id.
adminApiRouter.use('/ambassadors', ambassadorsRouter);

// BE-030: the Showcase. Its routes check the caller's roles per category
// themselves (routes/showcase.js); the app's read is re-exported for index.js.
adminApiRouter.use('/showcase', showcaseAdminRouter);
export { showcaseAppRouter } from './showcase.js';

addManagedRoutes({
  path: '/ambassadors',
  Model: Ambassador,
  resource: 'ambassadors',
  screen: 'network',
  prepare: prepareAmbassador,
  transform: toAmbassadorClientObject,
  populate: { path: 'assignedLeadId', select: 'name fullName firstName lastName email' },
  validateCreate: validate(ambassadorCreateSchema),
  validateUpdate: validate(ambassadorUpdateSchema),
  filters: ['status', 'tier', 'country'],
});

export const toSocialPostClientObject = (doc) => {
  if (!doc) return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = raw._id ? raw._id.toString() : (raw.id ? String(raw.id) : '');
  const platform = raw.platform || 'other';

  const oppDoc = raw.opportunityId || raw.listingId;
  const listingId = oppDoc && typeof oppDoc === 'object'
    ? (oppDoc._id?.toString() || oppDoc.id)
    : (oppDoc ? oppDoc.toString() : undefined);
  const listingTitle = oppDoc && typeof oppDoc === 'object'
    ? (oppDoc.title || oppDoc.name || undefined)
    : undefined;

  let postedAtDate = raw.postedAtDate;
  let postedAtIso;
  if (raw.postedAt) {
    const d = new Date(raw.postedAt);
    if (!Number.isNaN(d.getTime())) {
      postedAtIso = d.toISOString();
      if (!postedAtDate) {
        postedAtDate = postedAtIso.slice(0, 10);
      }
    }
  }

  return {
    id,
    platform,
    title: raw.title || '',
    text: raw.text || raw.title || '',
    url: raw.url || '',
    reach: typeof raw.reach === 'number' ? Math.max(0, Math.round(raw.reach)) : 0,
    engagement: typeof raw.engagement === 'number' ? Math.max(0, Math.round(raw.engagement)) : 0,
    status: raw.status || 'published',
    postedAt: postedAtDate || (postedAtIso ? postedAtIso.slice(0, 10) : ''),
    postedAtIso,
    listingId,
    listingTitle,
    authorId: raw.authorId ? raw.authorId.toString() : (raw.createdBy ? raw.createdBy.toString() : undefined),
    createdBy: raw.createdBy ? raw.createdBy.toString() : (raw.authorId ? raw.authorId.toString() : undefined),
    createdAt: raw.createdAt,
    updatedAt: raw.updatedAt,
  };
};

export const calculateSocialMonthlyTotals = async (monthQuery) => {
  const { month, start, end } = monthBounds(monthQuery);
  const startIsoDate = start.toISOString().slice(0, 10);
  const endIsoDate = end.toISOString().slice(0, 10);

  const posts = await SocialPost.find({
    status: 'published',
    $or: [
      { postedAt: { $gte: start, $lt: end } },
      { postedAtDate: { $gte: startIsoDate, $lt: endIsoDate } },
    ],
  }).populate('opportunityId', 'title name').sort({ postedAt: -1, _id: -1 });

  const targetsList = await getTargetsForMonth(month);
  const targetMap = new Map(targetsList.map((t) => [t.kpi, t.target]));
  const targets = {
    posts: targetMap.get('posts_published') ?? 8,
    reach: targetMap.get('social_reach') ?? 10500,
    engagement: targetMap.get('social_engagement') ?? 800,
  };

  const platformStats = CANONICAL_SOCIAL_PLATFORMS.map((platform) => {
    const mine = posts.filter((p) => (p.platform || '').toLowerCase() === platform);
    const pReach = mine.reduce((sum, p) => sum + (Number(p.reach) || 0), 0);
    const pEngagement = mine.reduce((sum, p) => sum + (Number(p.engagement) || 0), 0);
    return {
      platform,
      label: SOCIAL_PLATFORM_LABELS[platform] || platform,
      posts: mine.length,
      reach: pReach,
      engagement: pEngagement,
    };
  }).filter((row) => row.posts > 0);

  platformStats.sort((a, b) => b.reach - a.reach || b.posts - a.posts || a.label.localeCompare(b.label));

  const totalPosts = platformStats.reduce((sum, r) => sum + r.posts, 0);
  const totalReach = platformStats.reduce((sum, r) => sum + r.reach, 0);
  const totalEngagement = platformStats.reduce((sum, r) => sum + r.engagement, 0);
  const leading = platformStats[0]?.platform ?? null;

  return {
    month,
    posts: totalPosts,
    reach: totalReach,
    engagement: totalEngagement,
    targets,
    platforms: platformStats,
    leading,
    team: {
      posts: totalPosts,
      reach: totalReach,
      engagement: totalEngagement,
    },
  };
};

adminApiRouter.get('/social-posts/monthly-totals', requireAdminOrStaffAuth, requireScreen('social', 'view'), asyncHandler(async (req, res) => {
  const result = await calculateSocialMonthlyTotals(req.query.month);
  itemResponse(res, result);
}));

adminApiRouter.get('/social-posts', requireAdminOrStaffAuth, requireScreen('social', 'view'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.month) {
    const { start, end } = monthBounds(req.query.month);
    const startIsoDate = start.toISOString().slice(0, 10);
    const endIsoDate = end.toISOString().slice(0, 10);
    filter.$or = [
      { postedAt: { $gte: start, $lt: end } },
      { postedAtDate: { $gte: startIsoDate, $lt: endIsoDate } },
    ];
  }
  if (req.query.platform) {
    filter.platform = normalizeSocialPlatform(req.query.platform);
  }
  if (req.query.status) {
    filter.status = req.query.status;
  }
  if (req.query.search || req.query.q) {
    const term = req.query.search || req.query.q;
    filter.title = new RegExp(escapedRegex(term), 'i');
  }

  const { page, skip, limit } = pageOptions(req.query);
  const total = await SocialPost.countDocuments(filter);
  const query = SocialPost.find(filter)
    .populate('opportunityId', 'title name')
    .sort({ postedAt: -1, _id: -1 });

  if (limit) {
    query.skip(skip).limit(limit);
  }

  const posts = await query;
  listResponse(res, posts.map(toSocialPostClientObject), total, page, limit);
}));

adminApiRouter.get('/social-posts/:id', requireAdminOrStaffAuth, requireScreen('social', 'view'), asyncHandler(async (req, res) => {
  const post = await SocialPost.findById(validId(req.params.id, 'SocialPost')).populate('opportunityId', 'title name');
  if (!post) throw notFound('SocialPost');
  itemResponse(res, toSocialPostClientObject(post));
}));

adminApiRouter.post('/social-posts', requireAdminOrStaffAuth, requireScreen('social', 'edit'), validate(socialPostCreateSchema), asyncHandler(async (req, res) => {
  const body = req.body;
  const platform = normalizeSocialPlatform(body.platform);
  const reach = Math.max(0, Math.round(Number(body.reach) || 0));
  const engagement = Math.max(0, Math.round(Number(body.engagement) || 0));
  const postedAtDate = new Date(body.postedAt);
  const listingId = body.listingId || body.opportunityId || undefined;

  const post = new SocialPost({
    platform,
    title: String(body.title).trim(),
    text: body.text ? String(body.text).trim() : String(body.title).trim(),
    url: String(body.url).trim(),
    reach,
    engagement,
    status: body.status || 'published',
    postedAt: postedAtDate,
    postedAtDate: postedAtDate.toISOString().slice(0, 10),
    listingId: listingId || undefined,
    opportunityId: listingId || undefined,
    createdBy: req.auth?.sub,
    authorId: req.auth?.sub,
  });

  await post.save();
  await post.populate('opportunityId', 'title name');

  await auditReq(req, {
    action: AUDIT_ACTIONS.SOCIAL_POST_CREATE,
    resourceType: AUDIT_RESOURCE_TYPES.SOCIAL_POST,
    resourceId: post._id,
    outcome: 'success',
    metadata: {
      platform: post.platform,
      title: post.title,
      postedAt: post.postedAtDate,
      reach: post.reach,
      engagement: post.engagement,
      status: post.status,
    },
  });

  const sync = await syncManagedRecord('social-posts', post);
  const clientObj = toSocialPostClientObject(post);
  res.status(201).json({ data: { ...clientObj, sync } });
}));

adminApiRouter.patch('/social-posts/:id', requireAdminOrStaffAuth, requireScreen('social', 'edit'), validate(socialPostUpdateSchema), asyncHandler(async (req, res) => {
  const post = await SocialPost.findById(validId(req.params.id, 'SocialPost'));
  if (!post) throw notFound('SocialPost');

  const before = {
    platform: post.platform,
    title: post.title,
    reach: post.reach,
    engagement: post.engagement,
    status: post.status,
    postedAt: post.postedAtDate,
  };

  const body = req.body;
  if (body.platform) post.platform = normalizeSocialPlatform(body.platform);
  if (body.title !== undefined) post.title = String(body.title).trim();
  if (body.text !== undefined) post.text = String(body.text).trim();
  if (body.url !== undefined) post.url = String(body.url).trim();
  if (body.reach !== undefined) post.reach = Math.max(0, Math.round(Number(body.reach) || 0));
  if (body.engagement !== undefined) post.engagement = Math.max(0, Math.round(Number(body.engagement) || 0));
  if (body.status !== undefined) post.status = body.status;
  if (body.postedAt !== undefined) {
    const d = new Date(body.postedAt);
    post.postedAt = d;
    post.postedAtDate = d.toISOString().slice(0, 10);
  }
  if (body.listingId !== undefined || body.opportunityId !== undefined) {
    const newListing = body.listingId || body.opportunityId || null;
    post.listingId = newListing;
    post.opportunityId = newListing;
  }

  await post.save();
  await post.populate('opportunityId', 'title name');

  await auditReq(req, {
    action: AUDIT_ACTIONS.SOCIAL_POST_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.SOCIAL_POST,
    resourceId: post._id,
    outcome: 'success',
    metadata: {
      before,
      after: {
        platform: post.platform,
        title: post.title,
        reach: post.reach,
        engagement: post.engagement,
        status: post.status,
        postedAt: post.postedAtDate,
      },
    },
  });

  const sync = await syncManagedRecord('social-posts', post);
  itemResponse(res, { ...toSocialPostClientObject(post), sync });
}));

adminApiRouter.delete('/social-posts/:id', requireAdminOrStaffAuth, requireScreen('social', 'edit'), asyncHandler(async (req, res) => {
  const post = await SocialPost.findById(validId(req.params.id, 'SocialPost'));
  if (!post) throw notFound('SocialPost');

  await post.deleteOne();
  await deleteFromWordpress('social-posts', post._id);

  await auditReq(req, {
    action: AUDIT_ACTIONS.SOCIAL_POST_DELETE,
    resourceType: AUDIT_RESOURCE_TYPES.SOCIAL_POST,
    resourceId: post._id,
    outcome: 'success',
    metadata: {
      platform: post.platform,
      title: post.title,
    },
  });

  itemResponse(res, { id: req.params.id, deleted: true });
}));

adminApiRouter.post('/social-posts/:id/retry-wordpress-sync', requireAdminOrStaffAuth, requireScreen('social', 'edit'), asyncHandler(async (req, res) => {
  const post = await SocialPost.findById(validId(req.params.id, 'SocialPost')).populate('opportunityId', 'title name');
  if (!post) throw notFound('SocialPost');
  itemResponse(res, { ...toSocialPostClientObject(post), sync: await syncManagedRecord('social-posts', post) });
}));

// --- Expert listing ------------------------------------------------------------
// Seekers apply to be shown on the Expert listing (routes/experts.js); an admin with the Seekers screen reviews them here.

const EXPERT_REVIEW_STATUSES = ['pending', 'approved', 'rejected', 'hidden'];

const toExpertRow = (profile, user) => ({
  id: String(profile._id),
  userId: String(profile.userId),
  name: user?.name,
  email: user?.email,
  avatarUrl: user?.avatarUrl,
  profession: profile.profession,
  country: profile.country,
  city: profile.city,
  experienceLevel: profile.experienceLevel,
  verified: Boolean(profile.verified),
  status: profile.expertStatus,
  appliedAt: profile.expertAppliedAt,
  reviewedAt: profile.expertReviewedAt,
  reviewNote: profile.expertReviewNote,
  rating: Math.round((profile.expertRatingAverage || 0) * 10) / 10,
  ratingCount: profile.expertRatingCount || 0,
});

adminApiRouter.get('/experts', requireAdminScreen('seekers'), asyncHandler(async (req, res) => {
  const filter = { expertStatus: { $in: EXPERT_REVIEW_STATUSES } };
  if (EXPERT_REVIEW_STATUSES.includes(req.query.status)) filter.expertStatus = req.query.status;
  if (req.query.q) {
    const pattern = new RegExp(escapedRegex(String(req.query.q).slice(0, 80)), 'i');
    const owners = await User.find({ $or: [{ name: pattern }, { email: pattern }] }).select('_id').limit(500).lean();
    filter.$or = [{ profession: pattern }, { country: pattern }, { userId: { $in: owners.map((owner) => owner._id) } }];
  }
  const { page, skip, limit } = pageOptions(req.query);
  const [rows, total] = await Promise.all([
    SeekerProfile.find(filter).sort({ expertAppliedAt: -1, createdAt: -1 }).skip(skip).limit(limit).lean(),
    SeekerProfile.countDocuments(filter),
  ]);
  const users = await User.find({ _id: { $in: rows.map((row) => row.userId) } }).select('name email avatarUrl').lean();
  const byId = new Map(users.map((user) => [String(user._id), user]));
  listResponse(res, rows.map((row) => toExpertRow(row, byId.get(String(row.userId)))), total, page, limit);
}));

adminApiRouter.get('/experts/:id', requireAdminScreen('seekers'), asyncHandler(async (req, res) => {
  const profile = await SeekerProfile.findById(validId(req.params.id, 'Expert')).lean();
  if (!profile || !EXPERT_REVIEW_STATUSES.includes(profile.expertStatus)) throw notFound('Expert');
  const user = await User.findById(profile.userId).select('name email avatarUrl emailVerified createdAt').lean();
  itemResponse(res, {
    ...toExpertRow(profile, user),
    emailVerified: Boolean(user?.emailVerified),
    joinedAt: user?.createdAt,
    missing: expertMissing(profile),
    // What the public profile will show once approved, exactly as the app builds it.
    preview: publicExpert(profile, user, { includeDetail: true }),
    contactShown: { email: Boolean(profile.expertShowEmail), phone: Boolean(profile.expertShowPhone), website: Boolean(profile.expertShowWebsite) },
  });
}));

/** Moves an expert from one of the `from` statuses to `to`, records who decided, tells the seeker and audits it. */
const decideExpert = async (req, res, { from, to, decision, notice }) => {
  const profile = await SeekerProfile.findById(validId(req.params.id, 'Expert'));
  if (!profile) throw notFound('Expert');
  if (!from.includes(profile.expertStatus)) throw new ApiError(409, `This expert is ${profile.expertStatus}, so it cannot be ${decision}`);
  profile.expertStatus = to;
  profile.expertReviewNote = req.body.note || undefined;
  profile.expertReviewedBy = req.auth.sub;
  profile.expertReviewedAt = new Date();
  await profile.save();
  if (notice) {
    await notifyUser(profile.userId, { title: notice.title, message: notice.message(req.body.note), type: 'system', priority: 'normal' });
  }
  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_EXPERT_DECISION,
    resourceType: AUDIT_RESOURCE_TYPES.EXPERT,
    resourceId: profile._id,
    outcome: 'success',
    metadata: { decision },
  });
  const user = await User.findById(profile.userId).select('name email avatarUrl').lean();
  itemResponse(res, toExpertRow(profile, user));
};

adminApiRouter.post('/experts/:id/approve', requireAdminScreen('seekers'), validate(expertApproveSchema), asyncHandler((req, res) => decideExpert(req, res, {
  from: ['pending'], to: 'approved', decision: 'approved',
  notice: { title: 'You are now on the Expert listing', message: () => 'Your expert profile has been approved. Other people on Global Opportunity Desk can now find you on the Expert listing page.' },
})));

adminApiRouter.post('/experts/:id/reject', requireAdminScreen('seekers'), validate(expertRejectSchema), asyncHandler((req, res) => decideExpert(req, res, {
  from: ['pending'], to: 'rejected', decision: 'rejected',
  notice: { title: 'Expert listing update', message: (note) => `We could not approve your expert profile yet. ${note} You can update your profile and apply again.` },
})));

adminApiRouter.post('/experts/:id/hide', requireAdminScreen('seekers'), validate(expertRejectSchema), asyncHandler((req, res) => decideExpert(req, res, {
  from: ['approved'], to: 'hidden', decision: 'hidden',
  notice: { title: 'Expert listing update', message: (note) => `Your expert profile has been taken off the Expert listing. ${note}` },
})));

adminApiRouter.post('/experts/:id/unhide', requireAdminScreen('seekers'), validate(expertApproveSchema), asyncHandler((req, res) => decideExpert(req, res, {
  from: ['hidden'], to: 'approved', decision: 'restored',
})));

// --- Ambassador applications -------------------------------------------------
// Reviewed by an admin. Approving links the user to the ambassador registry and, optionally, a channel.

adminApiRouter.get('/ambassador-requests', requireAdminScreen('network'), asyncHandler(async (req, res) => {
  const filter = {};
  if (['pending', 'approved', 'rejected'].includes(req.query.status)) filter.status = req.query.status;
  if (['seeker', 'hirer'].includes(req.query.role)) filter.role = req.query.role;
  if (req.query.q) {
    const pattern = new RegExp(escapedRegex(String(req.query.q).slice(0, 80)), 'i');
    filter.$or = [{ name: pattern }, { email: pattern }, { organisation: pattern }, { profession: pattern }];
  }
  const { page, skip, limit } = pageOptions(req.query);
  const [rows, total] = await Promise.all([
    AmbassadorRequest.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    AmbassadorRequest.countDocuments(filter),
  ]);
  listResponse(res, rows.map(toRequestResponse), total, page, limit);
}));

adminApiRouter.get('/ambassador-requests/:id', requireAdminScreen('network'), asyncHandler(async (req, res) => {
  const request = await AmbassadorRequest.findById(validId(req.params.id, 'Ambassador request')).lean();
  if (!request) throw notFound('Ambassador request');
  const [user, seeker, hirer] = await Promise.all([
    User.findById(request.userId).select('name email role emailVerified createdAt avatarUrl').lean(),
    SeekerProfile.findOne({ userId: request.userId }).lean(),
    request.role === 'hirer' ? HirerAccount.findOne({ userId: request.userId }).lean() : null,
  ]);
  const list = (value) => {
    try {
      const parsed = typeof value === 'string' ? JSON.parse(value) : value;
      return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
    } catch {
      return [];
    }
  };
  // The same details the person sees on their own profile, so the reviewer knows who they are approving.
  const profile = request.role === 'hirer'
    ? hirer && {
      kind: 'hirer',
      companyName: hirer.companyName, tagline: hirer.tagline, industry: hirer.industry, companySize: hirer.companySize,
      location: hirer.location, website: hirer.website, companyEmail: hirer.companyEmail, description: hirer.description,
      recruiterName: hirer.recruiterName, recruiterRole: hirer.recruiterRole, recruiterEmail: hirer.recruiterEmail,
      recruiterPhone: hirer.recruiterPhone, recruiterLinkedin: hirer.recruiterLinkedin,
      verified: Boolean(hirer.verified), verification: hirer.verification, postingsCount: hirer.postingsCount || 0,
    }
    : seeker && {
      kind: 'seeker',
      profession: seeker.profession, university: seeker.university, country: seeker.country, city: seeker.city, phone: seeker.phone,
      bio: seeker.bio, professionalSummary: seeker.professionalSummary, experienceLevel: seeker.experienceLevel,
      technicalSkills: list(seeker.technicalSkills), softSkills: list(seeker.softSkills), tools: list(seeker.tools), certifications: list(seeker.certifications),
      rating: seeker.rating || 0, verified: Boolean(seeker.verified), applicationsCount: seeker.applicationsCount || 0,
    };
  itemResponse(res, {
    ...toRequestResponse(request),
    user: user && { id: String(user._id), name: user.name, email: user.email, role: user.role, emailVerified: Boolean(user.emailVerified), joinedAt: user.createdAt, avatarUrl: user.avatarUrl },
    verified: Boolean(seeker?.verified || hirer?.verified),
    profile: profile || null,
  });
}));

adminApiRouter.post('/ambassador-requests/:id/approve', requireAdminScreen('network'), validate(approveAmbassadorRequestSchema), asyncHandler(async (req, res) => {
  const request = await AmbassadorRequest.findById(req.params.id);
  if (!request) throw notFound('Ambassador request');
  if (request.status !== 'pending') throw new ApiError(409, 'This request has already been decided');
  const user = await User.findById(request.userId);
  if (!user || user.role === 'deleted') throw new ApiError(409, 'This user no longer has an active account');

  let channel = null;
  if (req.body.channelId) {
    channel = await Channel.findById(req.body.channelId);
    if (!channel) throw notFound('Channel');
  }

  // Saved through the model (not an upsert) so its save hook issues the GOD-XXXXXX referral code and the joinedAt date,
  // exactly as for an ambassador added from the Network page. Check by linkedUserId OR email so pre-existing ambassador
  // records get linked rather than duplicated.
  const normalizedEmail = user.email ? String(user.email).trim().toLowerCase() : undefined;
  const ambassador = (await Ambassador.findOne({
    $or: [
      { linkedUserId: user._id },
      ...(normalizedEmail ? [{ email: normalizedEmail }] : []),
    ],
  })) || new Ambassador({ linkedUserId: user._id, createdBy: req.auth.sub });
  ambassador.set({
    linkedUserId: user._id,
    fullName: user.name,
    email: normalizedEmail || ambassador.email,
    phone: request.phone || ambassador.phone,
    country: request.country || ambassador.country,
    city: request.city || ambassador.city,
    // The Network registry only knows student, graduate, staff and volunteer; preserve if already set, else map by role.
    memberType: ambassador.memberType || (request.role === 'hirer' ? 'volunteer' : 'student'),
    status: 'onboarding',
  });
  await ambassador.save();

  // BE-023: approval moves the user into the ambassador stakeholder segment
  // (they keep their general-community access too). Audited as user.segment.change.
  await moveUserSegment(user._id, 'ambassador', { req, reason: 'ambassador-approved' });

  if (channel) {
    await CommunityMembership.findOneAndUpdate(
      { channelId: channel._id, userId: user._id },
      { $set: { status: 'active', role: 'member', reviewedBy: req.auth.sub, reviewedAt: new Date() }, $unset: { bannedReason: 1 } },
      { upsert: true, setDefaultsOnInsert: true },
    );
  }

  request.status = 'approved';
  request.reviewNote = req.body.note;
  request.reviewedBy = req.auth.sub;
  request.reviewedAt = new Date();
  request.ambassadorId = ambassador._id;
  if (channel) request.channelId = channel._id;
  await request.save();

  await notifyUser(user._id, {
    title: 'Ambassador request approved',
    message: channel
      ? `Congratulations! Your request to become a Global Opportunity Desk’s ambassador has been approved. Welcome to the team! You have been added to "${channel.name}" in Community, where our team will share next steps.`
      : 'Congratulations! Your request to become a Global Opportunity Desk’s ambassador has been approved. Welcome to the team! Our team will be in touch shortly with next steps.',
    type: 'ambassador',
    priority: 'high',
  });
  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_AMBASSADOR_DECISION,
    resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR_REQUEST,
    resourceId: request._id,
    outcome: 'success',
    metadata: { decision: 'approved', channelId: channel ? String(channel._id) : undefined },
  });
  await logActivity(req.auth.sub, 'approved ambassador request', 'ambassadors', ambassador);
  itemResponse(res, toRequestResponse(request));
}));

adminApiRouter.post('/ambassador-requests/:id/reject', requireAdminScreen('network'), validate(rejectAmbassadorRequestSchema), asyncHandler(async (req, res) => {
  const request = await AmbassadorRequest.findById(req.params.id);
  if (!request) throw notFound('Ambassador request');
  if (request.status !== 'pending') throw new ApiError(409, 'This request has already been decided');
  request.status = 'rejected';
  request.reviewNote = req.body.note;
  request.reviewedBy = req.auth.sub;
  request.reviewedAt = new Date();
  await request.save();

  await notifyUser(request.userId, {
    title: 'Ambassador request update',
    message: 'Thank you for your interest in becoming a Global Opportunity Desk’s ambassador. We have carefully reviewed your request and are unable to approve it at this time. You are welcome to apply again in a few days, and we encourage you to keep contributing to the Global Opportunity Desk community.',
    type: 'ambassador',
  });
  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_AMBASSADOR_DECISION,
    resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR_REQUEST,
    resourceId: request._id,
    outcome: 'success',
    metadata: { decision: 'rejected' },
  });
  itemResponse(res, toRequestResponse(request));
}));

adminApiRouter.post('/ambassador-requests/:id/revoke', requireAdminScreen('network'), validate(rejectAmbassadorRequestSchema), asyncHandler(async (req, res) => {
  const request = await AmbassadorRequest.findById(req.params.id);
  if (!request) throw notFound('Ambassador request');
  if (request.status !== 'approved') throw new ApiError(409, 'Only an approved ambassador can be removed');

  // Take back the ambassador status.
  // Dormant through save(), so the dormantSince date used by the Network totals and leaderboard is recorded.
  for (const ambassador of await Ambassador.find({ linkedUserId: request.userId })) {
    ambassador.status = 'dormant';
    await ambassador.save();
  }

  // Remove the person from every channel an admin created and added them to (the ambassador group, for example).
  // Groups they joined or created themselves are left alone.
  const memberships = await CommunityMembership.find({ userId: request.userId, status: 'active', reviewedBy: { $ne: null } }).populate('channelId', 'name createdBy').lean();
  const creatorIds = [...new Set(memberships.map((m) => m.channelId?.createdBy).filter(Boolean).map(String))];
  const adminIds = new Set((await User.find({ _id: { $in: creatorIds }, role: 'admin' }).select('_id').lean()).map((u) => String(u._id)));
  const removedFrom = [];
  for (const membership of memberships) {
    const channel = membership.channelId;
    const addedByAdminChannel = channel && adminIds.has(String(channel.createdBy));
    if (!addedByAdminChannel && String(channel?._id) !== String(request.channelId)) continue;
    await CommunityMembership.updateOne({ _id: membership._id }, { $set: { status: 'removed', reviewedBy: req.auth.sub, reviewedAt: new Date() } });
    evictFromChannelRoom(channel._id, request.userId);
    removedFrom.push(channel.name);
  }

  request.status = 'rejected';
  request.reviewNote = req.body.note || request.reviewNote;
  request.reviewedBy = req.auth.sub;
  request.reviewedAt = new Date();
  await request.save();

  // BE-023: removal moves the user back to the general segment (audited).
  await moveUserSegment(request.userId, 'general', { req, reason: 'ambassador-revoked' });

  await notifyUser(request.userId, {
    title: 'Ambassador status update',
    message: 'Thank you for your time as a Global Opportunity Desk’s ambassador. Your ambassador status has now ended, and your access to the ambassador group has been removed. We appreciate your contribution and you are welcome to apply again in future.',
    type: 'ambassador',
  });
  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_AMBASSADOR_DECISION,
    resourceType: AUDIT_RESOURCE_TYPES.AMBASSADOR_REQUEST,
    resourceId: request._id,
    outcome: 'success',
    metadata: { decision: 'revoked', removedFrom },
  });
  await logActivity(req.auth.sub, 'removed ambassador', 'ambassadors', { _id: request.ambassadorId || request._id });
  itemResponse(res, { ...toRequestResponse(request), removedFrom });
}));

// --- Admin-managed channels: create, members and group chat ------------------

adminApiRouter.post('/channels', requireAdminScreen('channels'), validate(createAdminChannelSchema), asyncHandler(async (req, res) => {
  const channel = await Channel.create({
    name: req.body.name,
    category: req.body.category,
    bio: req.body.bio,
    avatar: await assertChannelImage(req.body.avatar, ADMIN_CHANNEL_IMAGE_FOLDER),
    visibility: req.body.visibility,
    segments: req.body.segments === undefined ? [GENERAL_SEGMENT] : normalizeSegments(req.body.segments),
    requiresApproval: req.body.visibility === 'private',
    owner: DESK_OWNER,
    createdBy: req.auth.sub,
  });
  await CommunityMembership.create({ channelId: channel._id, userId: req.auth.sub, role: 'admin', status: 'active', reviewedBy: req.auth.sub, reviewedAt: new Date() });
  await auditReq(req, { action: AUDIT_ACTIONS.ADMIN_USER_UPDATE, resourceType: AUDIT_RESOURCE_TYPES.COMMUNITY_CHANNEL, resourceId: channel._id, outcome: 'success', metadata: { created: true } });
  res.status(201).json({ data: toClientObject(channel) });
}));

adminApiRouter.get('/channels/:id/members', requireAdminScreen('channels'), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(validId(req.params.id, 'Channel'));
  if (!channel) throw notFound('Channel');
  const status = ['pending', 'active', 'removed', 'banned'].includes(req.query.status) ? req.query.status : 'active';
  const memberships = await CommunityMembership.find({ channelId: channel._id, status }).populate('userId', 'name email role avatarUrl').lean();
  listResponse(res, memberships.map((m) => ({
    id: String(m._id),
    userId: String(m.userId?._id || m.userId),
    name: m.userId?.name,
    email: m.userId?.email,
    userRole: m.userId?.role,
    role: m.role,
    status: m.status,
    joinedAt: m.createdAt,
  })));
}));

adminApiRouter.post('/channels/:id/members', requireAdminScreen('channels'), validate(addChannelMemberSchema), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(req.params.id);
  if (!channel) throw notFound('Channel');
  const user = await User.findById(req.body.userId).select('name role');
  if (!user || user.role === 'deleted') throw notFound('User');
  const membership = await CommunityMembership.findOneAndUpdate(
    { channelId: channel._id, userId: user._id },
    { $set: { status: 'active', role: 'member', reviewedBy: req.auth.sub, reviewedAt: new Date() }, $unset: { bannedReason: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );
  await notifyUser(user._id, { title: 'Added to a group', message: `You were added to "${channel.name}" in Community.`, type: 'channel' });
  itemResponse(res, toClientObject(membership));
}));

adminApiRouter.delete('/channels/:id/members/:userId', requireAdminScreen('channels'), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(validId(req.params.id, 'Channel'));
  if (!channel) throw notFound('Channel');
  if (String(channel.createdBy) === req.params.userId) throw new ApiError(400, 'The group creator cannot be removed');
  const membership = await CommunityMembership.findOneAndUpdate(
    { channelId: channel._id, userId: validId(req.params.userId, 'User') },
    { $set: { status: 'removed', reviewedBy: req.auth.sub, reviewedAt: new Date() } },
    { new: true },
  );
  if (!membership) throw notFound('Channel member');
  evictFromChannelRoom(channel._id, req.params.userId);
  itemResponse(res, toClientObject(membership));
}));

adminApiRouter.get('/channels/:id/messages', requireAdminScreen('channels'), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(validId(req.params.id, 'Channel'));
  if (!channel) throw notFound('Channel');
  listResponse(res, await listChannelMessages(channel._id, { before: req.query.before, limit: req.query.limit }));
}));

adminApiRouter.get('/channels/:id/messages/:messageId/replies', requireAdminScreen('channels'), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(validId(req.params.id, 'Channel'));
  if (!channel) throw notFound('Channel');
  const thread = await getThread(channel._id, validId(req.params.messageId, 'Message'));
  if (!thread) throw notFound('Message');
  itemResponse(res, thread);
}));

adminApiRouter.post('/channels/:id/messages', requireAdminScreen('channels'), asyncHandler(async (req, res) => {
  const parsed = chatMessageSchema.safeParse({ body: req.body, query: req.query, params: { channelId: req.params.id } });
  if (!parsed.success) throw new ApiError(400, 'Validation failed: ' + parsed.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join(', '));
  const channel = await Channel.findById(parsed.data.params.channelId);
  if (!channel) throw notFound('Channel');
  const sender = await User.findById(req.auth.sub).select('name role');
  if (!sender) throw new ApiError(401, 'Account no longer active');
  const { body, parentId, allowReplies } = parsed.data.body;
  if (parentId && !(await findPost(channel._id, parentId))) throw notFound('Message');
  res.status(201).json({ data: await postChannelMessage({ channel, sender, body, parentId, allowReplies }) });
}));

// Turn replies on or off for a post that is already published.
adminApiRouter.patch('/channels/:id/messages/:messageId', requireAdminScreen('channels'), validate(allowRepliesSchema), asyncHandler(async (req, res) => {
  const channel = await Channel.findById(req.params.id);
  if (!channel) throw notFound('Channel');
  const updated = await setAllowReplies(channel._id, req.params.messageId, req.body.allowReplies);
  if (!updated) throw notFound('Message');
  itemResponse(res, updated);
}));


export const toBeneficiaryClientObject = (doc) => {
  if (!doc) return doc;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = raw._id ? raw._id.toString() : (raw.id ? String(raw.id) : '');
  const name = raw.fullName || raw.name || '';
  const email = raw.email || '';
  const phone = raw.phone || undefined;
  const country = raw.country || '';
  const institution = raw.institution || '';

  let source = raw.source || raw.sourceType || 'organic';
  if (source === 'ambassador-referral') source = 'ambassador';
  else if (source === 'partner-channel') source = 'partner';
  else if (source === 'bulk-import') source = 'import';

  const verified = Boolean(raw.verified);
  const verifiedAt = raw.verifiedAt || undefined;
  const createdAt = raw.createdAt
    ? (typeof raw.createdAt === 'string' ? raw.createdAt.slice(0, 10) : new Date(raw.createdAt).toISOString().slice(0, 10))
    : new Date().toISOString().slice(0, 10);

  const ambassadorId = raw.ambassadorId?._id
    ? raw.ambassadorId._id.toString()
    : (raw.ambassadorId ? raw.ambassadorId.toString() : undefined);
  const ambassadorName = raw.ambassadorId?.fullName || raw.ambassadorId?.name || undefined;

  const listingId = (raw.listingId?._id ? raw.listingId._id.toString() : (raw.listingId ? raw.listingId.toString() : undefined))
    || (raw.opportunityId?._id ? raw.opportunityId._id.toString() : (raw.opportunityId ? raw.opportunityId.toString() : undefined));
  const listingTitle = raw.listingId?.title || raw.opportunityId?.title || undefined;

  const addedById = raw.addedBy?._id
    ? raw.addedBy._id.toString()
    : (raw.addedBy ? raw.addedBy.toString() : undefined);
  const addedByName = raw.addedBy?.name || raw.addedBy?.fullName || undefined;

  return {
    ...raw,
    id,
    _id: id,
    name,
    fullName: name,
    email,
    phone,
    country,
    institution,
    source,
    sourceType: source === 'ambassador' ? 'ambassador-referral'
      : (source === 'partner' ? 'partner-channel'
      : (source === 'import' ? 'bulk-import' : source)),
    verified,
    verifiedAt,
    createdAt,
    ambassadorId,
    ambassadorName,
    listingId,
    opportunityId: listingId,
    listingTitle,
    addedBy: addedById,
    addedById,
    addedByName,
    // GOD-T3: "App registration" or "Manual entry" (records from before the field existed were added by staff).
    origin: raw.origin === 'app' ? 'app' : 'manual',
    userId: raw.userId ? String(raw.userId._id ?? raw.userId) : undefined,
  };
};

export const findDuplicateBeneficiary = async ({ email, phone, country, existingId }) => {
  const normEmail = normalizeEmail(email);
  if (normEmail) {
    const filter = { email: normEmail };
    if (existingId) filter._id = { $ne: existingId };
    const emailMatch = await Beneficiary.findOne(filter).populate('ambassadorId listingId opportunityId addedBy');
    if (emailMatch) {
      return { field: 'email', record: emailMatch };
    }
  }

  const normPhone = normalizePhone(phone, country);
  if (normPhone) {
    const filter = {
      $or: [
        { phoneNormalized: normPhone },
        { phone: (phone || '').trim() },
      ],
    };
    if (existingId) filter._id = { $ne: existingId };
    const phoneMatch = await Beneficiary.findOne(filter).populate('ambassadorId listingId opportunityId addedBy');
    if (phoneMatch) {
      return { field: 'phone', record: phoneMatch };
    }

    const candidates = await Beneficiary.find({
      phone: { $exists: true, $ne: '' },
      ...(existingId ? { _id: { $ne: existingId } } : {}),
    }).select('phone country').lean();

    for (const cand of candidates) {
      if (normalizePhone(cand.phone, cand.country) === normPhone) {
        const fullRecord = await Beneficiary.findById(cand._id).populate('ambassadorId listingId opportunityId addedBy');
        return { field: 'phone', record: fullRecord };
      }
    }
  }

  return null;
};

export const calculateBeneficiaryPace = async (monthQuery) => {
  const current = new Date().toISOString().slice(0, 7);
  const month = typeof monthQuery === 'string' && /^\d{4}-\d{2}$/.test(monthQuery) ? monthQuery : current;
  const [yearStr, monthStr] = month.split('-');
  const year = parseInt(yearStr, 10);
  const m = parseInt(monthStr, 10);
  const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();

  const today = new Date();
  let dayOfMonth;
  if (month === current) {
    dayOfMonth = Math.min(today.getUTCDate(), daysInMonth);
  } else if (month < current) {
    dayOfMonth = daysInMonth;
  } else {
    dayOfMonth = 0;
  }

  const verified = await Beneficiary.countDocuments({
    verified: true,
    $or: [
      { verifiedAt: { $regex: `^${month}` } },
      { verifiedAt: { $exists: false }, createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${month}-${String(daysInMonth).padStart(2, '0')}T23:59:59.999Z`) } },
      { verifiedAt: null, createdAt: { $gte: new Date(`${month}-01T00:00:00.000Z`), $lte: new Date(`${month}-${String(daysInMonth).padStart(2, '0')}T23:59:59.999Z`) } },
    ],
  });

  const targets = await getTargetsForMonth(month);
  const targetItem = targets.find((t) => t.kpi === 'beneficiaries_verified' || t.metric === 'beneficiaries_verified')
    || targets.find((t) => t.kpi === 'beneficiariesVerified' || t.metric === 'beneficiariesVerified');
  const target = targetItem?.value ?? targetItem?.target ?? 15;

  const thresholds = await getThresholdsInForce(month);
  const greenRatio = thresholds.greenRatio ?? (thresholds.green / 100);
  const amberRatio = thresholds.amberRatio ?? (thresholds.amber / 100);

  const pace = daysInMonth > 0 ? (target * dayOfMonth) / daysInMonth : 0;
  const paceRounded = Math.round(pace);

  let status = 'on_pace';
  if (target > 0) {
    if (verified >= pace * greenRatio) {
      status = 'on_pace';
    } else if (verified >= pace * amberRatio) {
      status = 'behind';
    } else {
      status = 'far_behind';
    }
  }

  const scale = Math.max(Math.ceil(pace * 2), 1);
  const redEnd = Math.min(100, ((amberRatio * pace) / scale) * 100);
  const amberEnd = Math.min(100, ((greenRatio * pace) / scale) * 100);

  const PACE_WORDS = { on_pace: 'on pace', behind: 'behind', far_behind: 'far behind' };
  const percent = (ratio) => `${Math.round(ratio * 100)}%`;

  return {
    month,
    verified,
    target,
    pace,
    paceRounded,
    status,
    text: `${verified} of ${target} verified, pro-rated pace ${paceRounded}, ${PACE_WORDS[status]}`,
    hint: `Far behind: below ${percent(amberRatio)} of the pro-rated pace. Behind: ${percent(amberRatio)} to ${percent(greenRatio)}. On pace: ${percent(greenRatio)} and above.`,
    gauge: {
      max: Math.max(scale, verified),
      zones: [
        { key: 'far_behind', percent: redEnd },
        { key: 'behind', percent: Math.max(0, amberEnd - redEnd) },
        { key: 'on_pace', percent: Math.max(0, 100 - amberEnd) },
      ],
      markerAt: Math.min(100, (verified / scale) * 100),
      paceAt: Math.min(100, (pace / scale) * 100),
      capped: pace > 0 && verified > scale ? (verified / pace).toFixed(1) : null,
    },
  };
};

export const calculateBeneficiarySources = async (monthQuery) => {
  const matchFilter = {};
  if (typeof monthQuery === 'string' && /^\d{4}-\d{2}$/.test(monthQuery)) {
    const [yearStr, monthStr] = monthQuery.split('-');
    const year = parseInt(yearStr, 10);
    const m = parseInt(monthStr, 10);
    const daysInMonth = new Date(Date.UTC(year, m, 0)).getUTCDate();
    const start = new Date(`${monthQuery}-01T00:00:00.000Z`);
    const end = new Date(`${monthQuery}-${String(daysInMonth).padStart(2, '0')}T23:59:59.999Z`);
    matchFilter.$or = [
      { createdAtDate: { $regex: `^${monthQuery}` } },
      { createdAt: { $gte: start, $lte: end } },
    ];
  }

  const allRecords = await Beneficiary.find(matchFilter).select('source sourceType').lean();

  const counts = {
    organic: 0,
    ambassador: 0,
    event: 0,
    partner: 0,
    import: 0,
  };

  for (const rec of allRecords) {
    let src = rec.source || rec.sourceType || 'organic';
    if (src === 'ambassador-referral') src = 'ambassador';
    else if (src === 'partner-channel') src = 'partner';
    else if (src === 'bulk-import') src = 'import';
    if (counts[src] !== undefined) {
      counts[src]++;
    } else {
      counts.organic++;
    }
  }

  return CANONICAL_RECORD_SOURCES.map((source) => ({
    source,
    label: RECORD_SOURCE_LABELS[source] || source,
    count: counts[source] || 0,
  }));
};

const prepareBeneficiary = (body, existing = {}) => {
  const fullName = String(body.fullName ?? body.name ?? existing.fullName ?? existing.name ?? '').trim();
  const email = body.email !== undefined ? normalizeEmail(body.email) : (existing.email ? normalizeEmail(existing.email) : undefined);
  const phone = body.phone !== undefined ? String(body.phone || '').trim() : existing.phone;
  const country = body.country !== undefined ? String(body.country || '').trim() : existing.country;
  const institution = body.institution !== undefined ? String(body.institution || '').trim() : existing.institution;

  let source = body.source || body.sourceType || existing.source || existing.sourceType || 'organic';
  if (source === 'ambassador-referral') source = 'ambassador';
  else if (source === 'partner-channel') source = 'partner';
  else if (source === 'bulk-import') source = 'import';

  const ambassadorId = body.ambassadorId !== undefined
    ? (body.ambassadorId ? validId(body.ambassadorId, 'Ambassador') : null)
    : existing.ambassadorId;

  const listingId = (body.listingId ?? body.opportunityId) !== undefined
    ? ((body.listingId ?? body.opportunityId) ? validId(body.listingId ?? body.opportunityId, 'Opportunity') : null)
    : (existing.listingId ?? existing.opportunityId);

  const verified = body.verified !== undefined ? Boolean(body.verified) : Boolean(existing.verified);
  let verifiedAt = body.verifiedAt !== undefined ? body.verifiedAt : existing.verifiedAt;
  if (verified && !verifiedAt) {
    verifiedAt = new Date().toISOString().slice(0, 10);
  } else if (!verified) {
    verifiedAt = undefined;
  }

  const createdAtDate = body.createdAt || existing.createdAtDate || (existing.createdAt ? new Date(existing.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));

  return {
    fullName,
    name: fullName,
    email: email || undefined,
    phone: phone || undefined,
    country: country || undefined,
    institution: institution || undefined,
    source,
    sourceType: source === 'ambassador' ? 'ambassador-referral' : (source === 'partner' ? 'partner-channel' : (source === 'import' ? 'bulk-import' : source)),
    ambassadorId,
    listingId,
    opportunityId: listingId,
    verified,
    verifiedAt,
    createdAtDate,
  };
};

adminApiRouter.get('/beneficiaries', requireAdminOrStaffAuth, requireScreen('database', 'view'), asyncHandler(async (req, res) => {
  // Each filter is one condition and they all apply together ($and). Before GOD-T3 the source, month and search filters each
  // wrote `filter.$or`, so a search silently dropped the source filter.
  const conditions = [];
  if (req.query.source) {
    const s = String(req.query.source);
    const anyOf = [{ source: s }, { sourceType: s }];
    if (s === 'ambassador') anyOf.push({ sourceType: 'ambassador-referral' });
    if (s === 'partner') anyOf.push({ sourceType: 'partner-channel' });
    if (s === 'import') anyOf.push({ sourceType: 'bulk-import' });
    conditions.push({ $or: anyOf });
  } else if (req.query.sourceType) {
    conditions.push({ sourceType: String(req.query.sourceType) });
  }
  // GOD-T3: "App registration" or "Manual entry". Records from before the field existed were all added by staff.
  if (req.query.origin === 'app') conditions.push({ origin: 'app' });
  else if (req.query.origin === 'manual') conditions.push({ origin: { $ne: 'app' } });
  if (req.query.verified !== undefined) {
    conditions.push({ verified: req.query.verified === 'true' || req.query.verified === true });
  }
  if (req.query.month) {
    const month = escapedRegex(req.query.month);
    conditions.push({ $or: [
      { verifiedAt: { $regex: `^${month}` } },
      { createdAtDate: { $regex: `^${month}` } },
    ] });
  }
  if (req.query.q) {
    const term = escapedRegex(req.query.q);
    conditions.push({ $or: [
      { fullName: { $regex: term, $options: 'i' } },
      { email: { $regex: term, $options: 'i' } },
      { phone: { $regex: term, $options: 'i' } },
      { institution: { $regex: term, $options: 'i' } },
    ] });
  }
  const filter = conditions.length > 0 ? { $and: conditions } : {};

  const { page, skip, limit } = pageOptions(req.query);
  const total = await Beneficiary.countDocuments(filter);
  const records = await Beneficiary.find(filter)
    .populate('ambassadorId', 'fullName name campus profilePhoto photoUrl status')
    .populate('listingId', 'title organisation status')
    .populate('opportunityId', 'title organisation status')
    .populate('addedBy', 'name fullName email')
    .sort({ createdAt: -1, _id: -1 })
    .skip(skip)
    .limit(limit);

  listResponse(res, records.map(toBeneficiaryClientObject), total, page, limit);
}));

adminApiRouter.get('/beneficiaries/pace', requireAdminOrStaffAuth, requireScreen('database', 'view'), asyncHandler(async (req, res) => {
  const pace = await calculateBeneficiaryPace(req.query.month);
  itemResponse(res, pace);
}));

adminApiRouter.get('/beneficiaries/sources', requireAdminOrStaffAuth, requireScreen('database', 'view'), asyncHandler(async (req, res) => {
  const sources = await calculateBeneficiarySources(req.query.month);
  listResponse(res, sources);
}));

adminApiRouter.get('/beneficiaries/pending-count', requireAdminOrStaffAuth, requireScreen('database', 'view'), asyncHandler(async (req, res) => {
  const count = await Beneficiary.countDocuments({ verified: false });
  itemResponse(res, { count });
}));

adminApiRouter.get('/beneficiaries/:id', requireAdminOrStaffAuth, requireScreen('database', 'view'), asyncHandler(async (req, res) => {
  const record = await Beneficiary.findById(validId(req.params.id, 'Beneficiary'))
    .populate('ambassadorId', 'fullName name campus profilePhoto photoUrl status')
    .populate('listingId', 'title organisation status')
    .populate('opportunityId', 'title organisation status')
    .populate('addedBy', 'name fullName email');
  if (!record) throw notFound('Beneficiary');
  itemResponse(res, toBeneficiaryClientObject(record));
}));

adminApiRouter.post('/beneficiaries', requireAdminOrStaffAuth, requireScreen('database', 'edit'), validate(beneficiaryCreateSchema), asyncHandler(async (req, res) => {
  const prepared = prepareBeneficiary(req.body);
  const duplicate = await findDuplicateBeneficiary({
    email: prepared.email,
    phone: prepared.phone,
    country: prepared.country,
  });

  if (duplicate) {
    return res.status(409).json({
      error: {
        message: `A record with this ${duplicate.field} already exists`,
        field: duplicate.field,
      },
      field: duplicate.field,
      duplicate: toBeneficiaryClientObject(duplicate.record),
    });
  }

  const record = await Beneficiary.create({ ...prepared, addedBy: req.auth.sub });
  await record.populate('ambassadorId listingId opportunityId addedBy');
  const sync = await syncManagedRecord('beneficiaries', record);
  await logActivity(req.auth.sub, 'created', 'beneficiaries', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.BENEFICIARY_CREATE,
    resourceType: AUDIT_RESOURCE_TYPES.BENEFICIARY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { source: record.source, verified: record.verified },
  });

  res.status(201).json({ data: { ...toBeneficiaryClientObject(record), sync } });
}));

adminApiRouter.patch('/beneficiaries/:id', requireAdminOrStaffAuth, requireScreen('database', 'edit'), validate(beneficiaryUpdateSchema), asyncHandler(async (req, res) => {
  const record = await Beneficiary.findById(validId(req.params.id, 'Beneficiary'));
  if (!record) throw notFound('Beneficiary');

  const prepared = prepareBeneficiary(req.body, record);
  const duplicate = await findDuplicateBeneficiary({
    email: prepared.email,
    phone: prepared.phone,
    country: prepared.country,
    existingId: record._id,
  });

  if (duplicate) {
    return res.status(409).json({
      error: {
        message: `A record with this ${duplicate.field} already exists`,
        field: duplicate.field,
      },
      field: duplicate.field,
      duplicate: toBeneficiaryClientObject(duplicate.record),
    });
  }

  Object.assign(record, prepared);
  await record.save();
  await record.populate('ambassadorId listingId opportunityId addedBy');
  const sync = await syncManagedRecord('beneficiaries', record);
  await logActivity(req.auth.sub, 'updated', 'beneficiaries', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.BENEFICIARY_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.BENEFICIARY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { source: record.source, verified: record.verified },
  });

  itemResponse(res, { ...toBeneficiaryClientObject(record), sync });
}));

adminApiRouter.delete('/beneficiaries/:id', requireAdminOrStaffAuth, requireScreen('database', 'edit'), asyncHandler(async (req, res) => {
  const record = await Beneficiary.findById(validId(req.params.id, 'Beneficiary'));
  if (!record) throw notFound('Beneficiary');

  await Beneficiary.findByIdAndDelete(record._id);
  await logActivity(req.auth.sub, 'deleted', 'beneficiaries', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.BENEFICIARY_DELETE,
    resourceType: AUDIT_RESOURCE_TYPES.BENEFICIARY,
    resourceId: record._id,
    outcome: 'success',
  });

  res.status(200).json({ data: { id: record._id.toString() } });
}));

adminApiRouter.post('/beneficiaries/:id/verify', requireAdminOrStaffAuth, requireScreen('database', 'edit'), asyncHandler(async (req, res) => {
  const record = await Beneficiary.findById(validId(req.params.id, 'Beneficiary')).populate('ambassadorId listingId opportunityId addedBy');
  if (!record) throw notFound('Beneficiary');

  const previousVerified = Boolean(record.verified);
  const previousVerifiedAt = record.verifiedAt;
  const undo = {
    id: record._id.toString(),
    verified: previousVerified,
    verifiedAt: previousVerifiedAt,
  };

  record.verified = true;
  record.verifiedAt = new Date().toISOString().slice(0, 10);
  await record.save();
  await record.populate('ambassadorId listingId opportunityId addedBy');

  const clientRecord = toBeneficiaryClientObject(record);
  await logActivity(req.auth.sub, 'verified', 'beneficiaries', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.BENEFICIARY_VERIFY,
    resourceType: AUDIT_RESOURCE_TYPES.BENEFICIARY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { verifiedAt: record.verifiedAt },
  });

  res.json({
    data: clientRecord,
    record: clientRecord,
    undo,
  });
}));

const handleUndoVerify = async (req, res) => {
  const id = req.params.id || req.body.id;
  if (!id) throw new ApiError(400, 'Beneficiary id is required');
  const record = await Beneficiary.findById(validId(id, 'Beneficiary')).populate('ambassadorId listingId opportunityId addedBy');
  if (!record) throw notFound('Beneficiary');

  record.verified = Boolean(req.body.verified);
  record.verifiedAt = req.body.verifiedAt || undefined;
  await record.save();
  await record.populate('ambassadorId listingId opportunityId addedBy');

  const clientRecord = toBeneficiaryClientObject(record);
  await logActivity(req.auth.sub, 'undo verify', 'beneficiaries', record);
  await auditReq(req, {
    action: AUDIT_ACTIONS.BENEFICIARY_UNDO_VERIFY,
    resourceType: AUDIT_RESOURCE_TYPES.BENEFICIARY,
    resourceId: record._id,
    outcome: 'success',
    metadata: { verified: record.verified, verifiedAt: record.verifiedAt },
  });

  res.json({
    data: clientRecord,
    record: clientRecord,
  });
};

adminApiRouter.post('/beneficiaries/:id/undo-verify', requireAdminOrStaffAuth, requireScreen('database', 'edit'), validate(beneficiaryUndoVerifySchema), asyncHandler(handleUndoVerify));
adminApiRouter.post('/beneficiaries/:id/undo', requireAdminOrStaffAuth, requireScreen('database', 'edit'), validate(beneficiaryUndoVerifySchema), asyncHandler(handleUndoVerify));
adminApiRouter.post('/beneficiaries/undo-verify', requireAdminOrStaffAuth, requireScreen('database', 'edit'), validate(beneficiaryUndoVerifySchema), asyncHandler(handleUndoVerify));

adminApiRouter.post('/beneficiaries/:id/retry-wordpress-sync', requireAdminOrStaffAuth, requireScreen('database', 'edit'), asyncHandler(async (req, res) => {
  const record = await Beneficiary.findById(validId(req.params.id, 'Beneficiary'));
  if (!record) throw notFound('Beneficiary');
  itemResponse(res, { ...toBeneficiaryClientObject(record), sync: await syncManagedRecord('beneficiaries', record) });
}));

// BE-002: GET /targets?month= resolves the 10 KPI targets in force for the requested month
adminApiRouter.get('/targets', requireAdminOrStaffAuth, requireScreen('overview', 'view'), asyncHandler(async (req, res) => {
  const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
    ? req.query.month
    : new Date().toISOString().slice(0, 7);
  const targets = await getTargetsForMonth(month);
  listResponse(res, targets.map(toClientObject));
}));

// BE-002: GET /targets/history returns the append-only TargetChange log, newest first
adminApiRouter.get('/targets/history', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const { history, total } = await getTargetHistory({ limit, skip });
  listResponse(res, history.map(toClientObject), total, page, limit);
}));

// BE-002, BE-003: POST /targets saves a batch of target changes, optionally with thresholds under one effectiveFrom
adminApiRouter.post('/targets', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(targetsBatchSchema), asyncHandler(async (req, res) => {
  const { effectiveFrom, targets = [], thresholds } = req.body;
  const callerUser = await User.findById(req.auth.sub).select('name email').lean();
  const callerName = callerUser?.name || req.auth.email || 'Admin';

  let insertedTargets = [];
  if (targets.length > 0) {
    insertedTargets = await saveTargetBatch({
      targets,
      effectiveFrom,
      changedBy: req.auth.sub,
      changedByName: callerName,
    });

    await auditReq(req, {
      action: AUDIT_ACTIONS.TARGETS_UPDATE,
      resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
      resourceId: insertedTargets[0]?._id,
      outcome: 'success',
      metadata: {
        targetKey: 'targets',
        effectiveFrom,
        changes: insertedTargets.map((row) => ({ kpi: row.kpi, value: row.value, previous: row.previous, seq: row.seq })),
      },
    });
  }

  let insertedThresholds = null;
  if (thresholds) {
    insertedThresholds = await saveThresholdChange({
      green: thresholds.green,
      amber: thresholds.amber,
      effectiveFrom,
      changedBy: req.auth.sub,
      changedByName: callerName,
    });

    await auditReq(req, {
      action: AUDIT_ACTIONS.THRESHOLDS_UPDATE,
      resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
      resourceId: insertedThresholds._id,
      outcome: 'success',
      metadata: {
        effectiveFrom,
        green: thresholds.green,
        amber: thresholds.amber,
        previous: insertedThresholds.previous,
        seq: insertedThresholds.seq,
      },
    });
  }

  res.status(201).json({
    data: {
      saved: insertedTargets.length + (insertedThresholds ? 1 : 0),
      effectiveFrom,
      targets: insertedTargets.map(toClientObject),
      thresholds: insertedThresholds ? toClientObject(insertedThresholds) : undefined,
    },
  });
}));

// BE-003: GET /thresholds?month= resolves status thresholds in force for the month
adminApiRouter.get('/thresholds', requireAdminOrStaffAuth, requireScreen('overview', 'view'), asyncHandler(async (req, res) => {
  const month = typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
    ? req.query.month
    : new Date().toISOString().slice(0, 7);
  const thresholds = await getThresholdsInForce(month);
  itemResponse(res, toClientObject(thresholds));
}));

// BE-003: GET /thresholds/history returns append-only threshold history, newest first
adminApiRouter.get('/thresholds/history', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const { history, total } = await getThresholdHistory({ limit, skip });
  listResponse(res, history.map(toClientObject), total, page, limit);
}));

// BE-003: POST /thresholds saves new status thresholds for a month
adminApiRouter.post('/thresholds', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(thresholdsSchema), asyncHandler(async (req, res) => {
  const { green, amber, effectiveFrom } = req.body;
  const callerUser = await User.findById(req.auth.sub).select('name email').lean();
  const callerName = callerUser?.name || req.auth.email || 'Admin';

  const row = await saveThresholdChange({
    green,
    amber,
    effectiveFrom,
    changedBy: req.auth.sub,
    changedByName: callerName,
  });

  await auditReq(req, {
    action: AUDIT_ACTIONS.THRESHOLDS_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
    resourceId: row._id,
    outcome: 'success',
    metadata: {
      effectiveFrom,
      green,
      amber,
      previous: row.previous,
      seq: row.seq,
    },
  });

  res.status(201).json({
    data: toClientObject(row),
  });
}));

// BE-003: GET /change-history returns targets and thresholds together in ONE list, newest first
adminApiRouter.get('/change-history', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const { history, total } = await getCombinedChangeHistory({ limit, skip });
  listResponse(res, history.map(toClientObject), total, page, limit);
}));

// Legacy PUT /targets/:metric kept for backward compatibility until all callers migrate
adminApiRouter.put('/targets/:metric', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), asyncHandler(async (req, res) => {
  const { month } = monthBounds(req.body.month);
  const target = Number(req.body.target);
  if (!Number.isFinite(target) || target < 0) throw new ApiError(400, 'target must be a non-negative number');
  const greenThreshold = Number.isFinite(Number(req.body.greenThreshold)) ? Number(req.body.greenThreshold) : 1;
  const amberThreshold = Number.isFinite(Number(req.body.amberThreshold)) ? Number(req.body.amberThreshold) : 0.7;
  if (greenThreshold < 0 || amberThreshold < 0 || amberThreshold > greenThreshold) {
    throw new ApiError(400, 'thresholds must be non-negative and amberThreshold cannot exceed greenThreshold');
  }
  const record = await MonthlyTarget.findOneAndUpdate(
    { month, metric: req.params.metric },
    { $set: {
      target,
      unit: req.body.unit || 'count',
      note: req.body.note,
      greenThreshold,
      amberThreshold,
      updatedBy: req.auth.sub,
    } },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  );

  // If this metric matches one of the 10 KPIs and target >= 1, also append to TargetChange to keep history in sync
  if (KPI_KEYS.includes(req.params.metric) && target >= 1) {
    const callerUser = await User.findById(req.auth.sub).select('name email').lean();
    await saveTargetBatch({
      targets: [{ kpi: req.params.metric, value: Math.round(target) }],
      effectiveFrom: month,
      changedBy: req.auth.sub,
      changedByName: callerUser?.name || 'Admin',
    });
  }

  itemResponse(res, toClientObject(record));
}));

const metricStatus = (value, target, thresholds = {}) => {
  if (!target) return 'green';
  const ratio = value / target;
  const green = Number.isFinite(thresholds.greenRatio)
    ? thresholds.greenRatio
    : Number.isFinite(thresholds.greenThreshold)
      ? thresholds.greenThreshold
      : 0.95;
  const amber = Number.isFinite(thresholds.amberRatio)
    ? thresholds.amberRatio
    : Number.isFinite(thresholds.amberThreshold)
      ? thresholds.amberThreshold
      : 0.7;
  return ratio >= green ? 'green' : ratio >= amber ? 'amber' : 'red';
};

const dashboardMetrics = async (month) => fetchRawKpiMetrics(month);

const partnerPipelineHealth = (month) => calculatePipelineHealth(month);



const sixMonthTrend = async (month) => {
  const start = new Date(`${month}-01T00:00:00.000Z`);
  const months = Array.from({ length: 6 }, (_, index) => {
    const date = new Date(start);
    date.setUTCMonth(date.getUTCMonth() - (5 - index));
    return date.toISOString().slice(0, 7);
  });
  return Promise.all(months.map(async (value) => ({ month: value, values: await dashboardMetrics(value) })));
};

const databasePace = async (month, targetsByMetric) => {
  const { start, end } = monthBounds(month);
  const value = await Beneficiary.countDocuments({ createdAt: { $gte: start, $lt: end } });
  const target = targetsByMetric.get('beneficiariesAdded');
  return {
    value,
    target: target?.target || 0,
    unit: target?.unit || 'count',
    attainment: target?.target ? Math.min(100, Math.round((value / target.target) * 100)) : null,
    status: metricStatus(value, target?.target, target),
  };
};

const leaderboardEntries = async (month, limit) => {
  const entries = await calculateLeaderboard(month);
  return limit ? entries.slice(0, limit) : entries;
};

export const scorecardForStaff = async (staff, month, targetsByMetric, options = {}) => {
  const today = options.today || new Date();
  const metricValues = options.metricValues || await dashboardMetrics(month);
  const thresholds = options.thresholds || await getThresholdsInForce(month);
  return buildScorecardPerson({
    staff,
    metricValues,
    targetsByMetric,
    month,
    today,
    thresholds,
    scoreFromDay: options.scoreFromDay || SCORE_FROM_DAY,
  });
};

const handleTeamScorecards = asyncHandler(async (req, res) => {
  const { month } = monthBounds(req.query.month);
  const today = req.query.today ? new Date(req.query.today) : new Date();

  const [staffMembers, metricValues, targets, thresholds] = await Promise.all([
    StaffMember.find({ status: 'active' }).lean(),
    dashboardMetrics(month),
    getTargetsForMonth(month),
    getThresholdsInForce(month),
  ]);
  const targetsByMetric = new Map(targets.map((t) => [t.kpi || t.metric, t]));

  const people = staffMembers.map((staff) =>
    buildScorecardPerson({
      staff,
      metricValues,
      targetsByMetric,
      month,
      today,
      thresholds,
    })
  );

  const sortedPeople = sortTeamScorecards(people);
  const summary = teamSummary(sortedPeople);
  const isPast = isPastMonth(month, today);
  const tooEarly = isTooEarly(month, today);

  itemResponse(res, {
    month,
    isPast,
    notConnected: false,
    tooEarly,
    people: sortedPeople,
    series: null,
    summary,
  });
});

adminApiRouter.get(
  '/scorecards/team',
  requireAdminOrStaffAuth,
  requireScreen('team_scorecard', 'view'),
  validate(scorecardQuerySchema),
  handleTeamScorecards
);

adminApiRouter.get(
  '/scorecards',
  requireAdminOrStaffAuth,
  requireScreen('team_scorecard', 'view'),
  validate(scorecardQuerySchema),
  handleTeamScorecards
);

adminApiRouter.get(
  '/scorecards/me',
  requireAdminOrStaffAuth,
  requireScreen('my_scorecard', 'view'),
  validate(scorecardQuerySchema),
  asyncHandler(async (req, res) => {
    const { month } = monthBounds(req.query.month);
    const today = req.query.today ? new Date(req.query.today) : new Date();

    const staff = await StaffMember.findOne({ userId: req.auth.sub, status: 'active' }).lean();
    let callerPerson;

    const [metricValues, targets, thresholds] = await Promise.all([
      dashboardMetrics(month),
      getTargetsForMonth(month),
      getThresholdsInForce(month),
    ]);
    const targetsByMetric = new Map(targets.map((t) => [t.kpi || t.metric, t]));

    if (staff) {
      callerPerson = buildScorecardPerson({
        staff,
        metricValues,
        targetsByMetric,
        month,
        today,
        thresholds,
      });
    } else if (req.auth.role === 'admin') {
      const user = await User.findById(req.auth.sub).lean();
      callerPerson = buildScorecardPerson({
        staff: {
          id: req.auth.sub,
          name: user?.name || user?.fullName || 'Admin',
          roles: ['super_admin'],
        },
        metricValues,
        targetsByMetric,
        month,
        today,
        thresholds,
      });
    } else {
      throw new ApiError(403, 'An active staff profile is required');
    }

    const series = await buildCompositeSeries(
      callerPerson.roles,
      6,
      month,
      today,
      async (m) => {
        const [mValues, mTargets, mThresholds] = await Promise.all([
          dashboardMetrics(m),
          getTargetsForMonth(m),
          getThresholdsInForce(m),
        ]);
        return {
          metricValues: mValues,
          targetsByMetric: new Map(mTargets.map((t) => [t.kpi || t.metric, t])),
          thresholds: mThresholds,
        };
      }
    );

    const isPast = isPastMonth(month, today);
    const tooEarly = callerPerson.tooEarly;

    itemResponse(res, {
      month,
      isPast,
      notConnected: false,
      tooEarly,
      people: [callerPerson],
      series,
      // Backward compatibility fields
      staff: { id: callerPerson.id, name: callerPerson.name, role: callerPerson.roles.join(', ') },
      score: callerPerson.composite,
      status: callerPerson.status,
      metrics: callerPerson.metrics,
      strongestMetric: callerPerson.highlight?.kind === 'pair' ? callerPerson.highlight.strongest : callerPerson.highlight?.focus || null,
      weakestMetric: callerPerson.highlight?.kind === 'pair' ? callerPerson.highlight.weakest : null,
    });
  })
);


// BE-004: KPI Engine endpoints
adminApiRouter.get(
  '/kpis',
  requireAdminOrStaffAuth,
  requireScreen('overview', 'view'),
  validate(kpiQuerySchema),
  asyncHandler(async (req, res) => {
    const today = req.query.today ? new Date(req.query.today) : new Date();
    const result = await getKpiCardsForMonth(req.query.month, today);
    itemResponse(res, result);
  })
);

adminApiRouter.get(
  '/kpis/priorities',
  requireAdminOrStaffAuth,
  requireScreen('overview', 'view'),
  validate(kpiQuerySchema),
  asyncHandler(async (req, res) => {
    const today = req.query.today ? new Date(req.query.today) : new Date();
    const count = req.query.count ? parseInt(req.query.count, 10) : undefined;
    const result = await getKpiPrioritiesForMonth(req.query.month, today, count);
    itemResponse(res, result);
  })
);

adminApiRouter.get(
  '/kpis/trend',
  requireAdminOrStaffAuth,
  requireScreen('overview', 'view'),
  validate(kpiTrendQuerySchema),
  asyncHandler(async (req, res) => {
    const today = req.query.today ? new Date(req.query.today) : new Date();
    const result = await getKpiTrend(req.query.month, req.query.months, req.query.kpi, today);
    itemResponse(res, result);
  })
);

adminApiRouter.get('/dashboard', requireAdminOrStaffAuth, requireScreen('overview', 'view'), asyncHandler(async (req, res) => {
  const { month, start } = monthBounds(req.query.month);
  const today = req.query.today ? new Date(req.query.today) : new Date();
  const [values, kpiCardsResult, pipeline, upcomingPrograms, activities, trend] = await Promise.all([
    dashboardMetrics(month),
    getKpiCardsForMonth(month, today),
    partnerPipelineHealth(month),
    Program.find({ status: { $in: ['planned', 'running'] }, startAt: { $gte: start } }).sort({ startAt: 1 }).limit(10),
    AdminActivity.find().sort({ createdAt: -1 }).limit(10),
    sixMonthTrend(month),
  ]);
  const kpis = kpiCardsResult.kpis;
  const priorities = rankPriorities(kpis);
  itemResponse(res, {
    month,
    values,
    kpis,
    priorities,
    trend,
    pipeline,
    upcomingPrograms: upcomingPrograms.map(toClientObject),
    recentActivity: activities.map(toClientObject),
  });
}));

adminApiRouter.get('/settings/pipeline-stages', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const config = await PipelineStageConfig.findOne({ key: 'global' });
  const stages = config?.stages
    ? (config.stages.toJSON ? config.stages.toJSON() : { ...config.stages })
    : { ...DEFAULT_PIPELINE_STAGE_LABELS };
  itemResponse(res, stages);
}));

adminApiRouter.put('/settings/pipeline-stages', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(pipelineStagesSchema), asyncHandler(async (req, res) => {
  const body = req.body;
  let stagesToSave;
  if (body.reset === true) {
    stagesToSave = { ...DEFAULT_PIPELINE_STAGE_LABELS };
  } else {
    const incoming = body.stages || body;
    stagesToSave = {
      prospect: incoming.prospect.trim(),
      outreach: incoming.outreach.trim(),
      proposal: incoming.proposal.trim(),
      mou: incoming.mou.trim(),
      onboard: incoming.onboard.trim(),
      renew: incoming.renew.trim(),
    };
  }

  let config = await PipelineStageConfig.findOne({ key: 'global' });
  const previous = config?.stages
    ? (config.stages.toJSON ? config.stages.toJSON() : { ...config.stages })
    : { ...DEFAULT_PIPELINE_STAGE_LABELS };

  if (!config) {
    config = new PipelineStageConfig({ key: 'global', stages: stagesToSave });
  } else {
    config.stages = stagesToSave;
  }
  config.updatedBy = req.auth.sub;
  await config.save();

  await auditReq(req, {
    action: AUDIT_ACTIONS.PIPELINE_STAGES_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
    resourceId: config._id,
    outcome: 'success',
    metadata: { setting: 'pipeline_stages', previous, updated: stagesToSave, reset: Boolean(body.reset) },
  });

  const responseStages = config.stages.toJSON ? config.stages.toJSON() : config.stages;
  itemResponse(res, responseStages);
}));

// BE-016: Integrations settings (write-only credentials, connection tests)
adminApiRouter.get('/settings/integrations', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const integrations = await getAllIntegrationsStatus();
  itemResponse(res, {
    ...integrations,
    openai: { configured: configured(env.openaiApiKey), model: env.openaiModel },
    anthropic: { configured: configured(env.anthropicApiKey), model: env.anthropicModel },
    resend: { configured: configured(env.resendApiKey) && configured(env.resendFromEmail) },
  });
}));

const handleSaveIntegration = asyncHandler(async (req, res) => {
  const { kind } = req.params;
  const { identifier, secret } = req.body;
  const callerUser = await User.findById(req.auth.sub).select('name email').lean();

  const saved = await saveIntegrationSettings({
    kind,
    identifier,
    secret,
    userId: req.auth.sub,
    userName: callerUser?.name || 'Admin',
  });

  await auditReq(req, {
    action: AUDIT_ACTIONS.SETTINGS_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
    outcome: 'success',
    details: {
      kind,
      identifier: identifier !== undefined ? String(identifier).trim() : undefined,
      secret: secret ? `••••${String(secret).trim().slice(-4)}` : (secret === '' ? 'cleared' : undefined),
    },
  });

  itemResponse(res, saved);
});

adminApiRouter.put('/settings/integrations/:kind', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(integrationUpdateSchema), handleSaveIntegration);
adminApiRouter.post('/settings/integrations/:kind', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(integrationUpdateSchema), handleSaveIntegration);

adminApiRouter.post('/settings/integrations/:kind/test', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), asyncHandler(async (req, res) => {
  const { kind } = req.params;
  const result = await testIntegrationConnection(kind);
  itemResponse(res, {
    ...result,
    kind: normalizeIntegrationKind(kind),
  });
}));

// BE-016: My Account & Profile management

// The admin's email alerts. The mobile app's push switch (SEC-138) lives in the
// same sub-document but isn't part of the admin's contract.
const ADMIN_EMAIL_PREFERENCE_DEFAULTS = Object.freeze({ digest: true, verifications: true, reports: true, testimonials: false });

/**
 * Picks the admin's email-alert switches out of a user's notification preferences,
 * filling in defaults for any that were never saved.
 *
 * @param {Record<string, boolean> | undefined} stored
 * @returns {{ digest: boolean, verifications: boolean, reports: boolean, testimonials: boolean }}
 */
const adminEmailPreferences = (stored) => {
  const source = stored?.toObject?.() || stored || {};
  return Object.fromEntries(Object.entries(ADMIN_EMAIL_PREFERENCE_DEFAULTS)
    .map(([key, fallback]) => [key, typeof source[key] === 'boolean' ? source[key] : fallback]));
};

const handleGetAccountProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth.sub).select('name email role notificationPreferences').lean();
  if (!user || user.role === 'deleted') {
    throw notFound('User account not found');
  }

  const staff = await StaffMember.findOne({ userId: req.auth.sub, status: 'active' }).select('roles role joinedDate').lean();

  const profile = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    roles: staff?.roles || (staff?.role ? [staff.role] : [user.role]),
    notificationPreferences: adminEmailPreferences(user.notificationPreferences),
  };
  itemResponse(res, profile);
});

adminApiRouter.get('/settings/account', requireAdminOrStaffAuth, requireScreen('settings', 'view'), handleGetAccountProfile);
adminApiRouter.get('/settings/me', requireAdminOrStaffAuth, requireScreen('settings', 'view'), handleGetAccountProfile);

const handleUpdateAccountProfile = asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth.sub);
  if (!user || user.role === 'deleted') {
    throw notFound('User account not found');
  }

  const { name, notificationPreferences } = req.body;
  if (name !== undefined) {
    user.name = String(name).trim();
    await StaffMember.updateOne({ userId: user._id }, { $set: { name: user.name } });
  }

  if (notificationPreferences !== undefined) {
    const existing = user.notificationPreferences?.toObject?.() || user.notificationPreferences || {};
    user.notificationPreferences = {
      ...existing,
      ...notificationPreferences,
    };
  }

  await user.save();

  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_USER_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: user._id,
    outcome: 'success',
    details: {
      updatedFields: Object.keys(req.body),
    },
  });

  const staff = await StaffMember.findOne({ userId: user._id, status: 'active' }).select('roles role joinedDate').lean();

  const profile = {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    roles: staff?.roles || (staff?.role ? [staff.role] : [user.role]),
    notificationPreferences: adminEmailPreferences(user.notificationPreferences),
  };
  itemResponse(res, profile);
});

adminApiRouter.put('/settings/account', requireAdminOrStaffAuth, requireScreen('settings', 'edit'), validate(accountProfileUpdateSchema), handleUpdateAccountProfile);
adminApiRouter.put('/settings/me', requireAdminOrStaffAuth, requireScreen('settings', 'edit'), validate(accountProfileUpdateSchema), handleUpdateAccountProfile);

// BE-016: Password Change behind authenticated session
const handleChangePassword = asyncHandler(async (req, res) => {
  const user = await User.findById(req.auth.sub);
  if (!user || user.role === 'deleted') {
    throw notFound('User account not found');
  }

  const currentPassword = req.body.currentPassword || req.body.current;
  const newPassword = req.body.newPassword || req.body.next;

  if (!user.passwordHash || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    await auditReq(req, {
      action: AUDIT_ACTIONS.PASSWORD_CHANGE,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      outcome: 'failure',
      reason: 'Incorrect current password',
    });
    throw new ApiError(400, 'Current password is incorrect');
  }

  if (await bcrypt.compare(newPassword, user.passwordHash)) {
    throw new ApiError(400, 'New password must be different from the current one');
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.failedLoginAttempts = 0;
  user.lockUntil = undefined;
  await user.save();

  await auditReq(req, {
    action: AUDIT_ACTIONS.PASSWORD_CHANGE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: user._id,
    outcome: 'success',
    details: { event: 'password_change' },
  });

  itemResponse(res, { success: true, message: 'Password updated successfully' });
});

adminApiRouter.post('/settings/password', requireAdminOrStaffAuth, requireScreen('settings', 'edit'), reauthLimiter, validate(passwordChangeSchema), handleChangePassword);
adminApiRouter.post('/settings/change-password', requireAdminOrStaffAuth, requireScreen('settings', 'edit'), reauthLimiter, validate(passwordChangeSchema), handleChangePassword);

export const toTestimonialAdminObject = (document) => {
  if (!document) return null;
  const value = document.toJSON ? document.toJSON({ virtuals: true }) : document;
  const decider = value.decidedBy || value.moderatedBy;
  const deciderName = decider && typeof decider === 'object' ? (decider.name || decider.fullName) : undefined;
  const deciderId = decider && typeof decider === 'object'
    ? (decider._id?.toString() || decider.id)
    : (decider ? decider.toString() : undefined);

  const rawSubmitted = value.submittedAt || value.createdAt;
  const submittedAt = rawSubmitted
    ? (typeof rawSubmitted === 'string' ? rawSubmitted : new Date(rawSubmitted).toISOString())
    : new Date().toISOString();

  return {
    id: value.id || value._id?.toString(),
    name: value.name,
    author: value.name,
    email: value.email,
    role: value.role || '',
    comment: value.comment,
    quote: value.comment,
    photo: value.photo || null,
    status: value.status || 'pending',
    submittedAt,
    decidedAt: value.decidedAt ? new Date(value.decidedAt).toISOString() : (value.moderatedAt ? new Date(value.moderatedAt).toISOString() : null),
    decidedBy: deciderId || null,
    decidedByName: deciderName || null,
    moderatedAt: value.moderatedAt ? new Date(value.moderatedAt).toISOString() : (value.decidedAt ? new Date(value.decidedAt).toISOString() : null),
    moderatedBy: deciderId || null,
    rejectionReason: value.rejectionReason || undefined,
    createdAt: value.createdAt ? new Date(value.createdAt).toISOString() : submittedAt,
    updatedAt: value.updatedAt ? new Date(value.updatedAt).toISOString() : submittedAt,
  };
};

export const resolveTestimonialTransition = (currentStatus, target) => {
  const norm = String(target || '').trim().toLowerCase();
  const targetStatus = TESTIMONIAL_ACTIONS_MAP[norm] || norm;

  if (!TESTIMONIAL_STATUSES.includes(targetStatus)) {
    throw new ApiError(400, `Invalid status or action: "${target}". Status must be one of: ${TESTIMONIAL_STATUSES.join(', ')}`);
  }

  const allowed = ALLOWED_TESTIMONIAL_TRANSITIONS[currentStatus] || [];
  if (!allowed.includes(targetStatus)) {
    throw new ApiError(400, `Cannot transition testimonial from "${currentStatus}" to "${targetStatus}". Allowed target statuses from "${currentStatus}": ${allowed.join(', ')}`);
  }

  return targetStatus;
};

// BE-022: ingested news moderation. Staff can hide (or re-show) items;
// ingest never flips `hidden`, so a hide decision always wins.
adminApiRouter.get('/news', requireAdminOrStaffAuth, requireScreen('social', 'view'), validate(newsAdminQuerySchema), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.source) filter.source = req.query.source;
  if (req.query.hidden !== undefined) filter.hidden = req.query.hidden === 'true';
  if (req.query.q) {
    const regex = new RegExp(escapedRegex(req.query.q.trim()), 'i');
    filter.$or = [{ title: regex }, { summary: regex }];
  }
  const { page, skip, limit } = pageOptions(req.query);
  const [total, records] = await Promise.all([
    NewsItem.countDocuments(filter),
    NewsItem.find(filter).sort({ publishedAt: -1, _id: -1 }).skip(skip).limit(limit),
  ]);
  listResponse(res, records.map(toClientObject), total, page, limit);
}));

adminApiRouter.get('/news/:id', requireAdminOrStaffAuth, requireScreen('social', 'view'), asyncHandler(async (req, res) => {
  const record = await NewsItem.findById(validId(req.params.id, 'News item'));
  if (!record) throw notFound('News item');
  itemResponse(res, toClientObject(record));
}));

adminApiRouter.patch('/news/:id', requireAdminOrStaffAuth, requireScreen('social', 'edit'), validate(newsModerateSchema), asyncHandler(async (req, res) => {
  const record = await NewsItem.findById(validId(req.params.id, 'News item'));
  if (!record) throw notFound('News item');
  const previous = record.hidden;
  record.hidden = req.body.hidden;
  record.hiddenBy = req.body.hidden ? req.auth.sub : null;
  record.hiddenAt = req.body.hidden ? new Date() : null;
  await record.save();
  await auditReq(req, {
    action: AUDIT_ACTIONS.NEWS_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.NEWS_ITEM,
    resourceId: record._id,
    outcome: 'success',
    metadata: { previous, hidden: record.hidden },
  });
  itemResponse(res, toClientObject(record));
}));

// Articles the desk writes itself: they join the same feed as the imported ones, under "Global Opportunity Desk".
adminApiRouter.post('/news', requireAdminOrStaffAuth, requireScreen('social', 'edit'), validate(newsArticleCreateSchema), asyncHandler(async (req, res) => {
  const record = await NewsItem.create({
    ...req.body,
    imageUrl: req.body.imageUrl || null,
    hiddenBy: req.body.hidden ? req.auth.sub : null,
    hiddenAt: req.body.hidden ? new Date() : null,
    source: OWN_NEWS_SOURCE,
    externalId: `${OWN_NEWS_SOURCE}:${crypto.randomUUID()}`,
    publishedAt: req.body.publishedAt || new Date(),
  });
  await auditReq(req, {
    action: AUDIT_ACTIONS.NEWS_CREATE,
    resourceType: AUDIT_RESOURCE_TYPES.NEWS_ITEM,
    resourceId: record._id,
    outcome: 'success',
    metadata: { title: record.title },
  });
  res.status(201);
  itemResponse(res, toClientObject(record));
}));

// Only the desk's own articles can be edited or deleted; imported ones come from their website and can only be hidden.
const ownNewsItem = async (id) => {
  const record = await NewsItem.findById(validId(id, 'News item'));
  if (!record) throw notFound('News item');
  if (record.source !== OWN_NEWS_SOURCE) throw new ApiError(400, 'Imported articles cannot be changed here. Hide them instead.');
  return record;
};

adminApiRouter.put('/news/:id', requireAdminOrStaffAuth, requireScreen('social', 'edit'), validate(newsArticleUpdateSchema), asyncHandler(async (req, res) => {
  const record = await ownNewsItem(req.params.id);
  const { imageUrl, hidden, ...rest } = req.body;
  record.set(rest);
  if (imageUrl !== undefined) record.imageUrl = imageUrl || null;
  if (hidden !== undefined && hidden !== record.hidden) {
    record.hidden = hidden;
    record.hiddenBy = hidden ? req.auth.sub : null;
    record.hiddenAt = hidden ? new Date() : null;
  }
  await record.save();
  await auditReq(req, {
    action: AUDIT_ACTIONS.NEWS_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.NEWS_ITEM,
    resourceId: record._id,
    outcome: 'success',
    metadata: { fields: Object.keys(req.body) },
  });
  itemResponse(res, toClientObject(record));
}));

adminApiRouter.delete('/news/:id', requireAdminOrStaffAuth, requireScreen('social', 'edit'), asyncHandler(async (req, res) => {
  const record = await ownNewsItem(req.params.id);
  await record.deleteOne();
  await auditReq(req, {
    action: AUDIT_ACTIONS.NEWS_DELETE,
    resourceType: AUDIT_RESOURCE_TYPES.NEWS_ITEM,
    resourceId: record._id,
    outcome: 'success',
    metadata: { title: record.title },
  });
  itemResponse(res, { id: String(record._id), deleted: true });
}));

adminApiRouter.get('/testimonials/pending-count', requireAdminOrStaffAuth, requireScreen('testimonials', 'view'), asyncHandler(async (req, res) => { const count = await Testimonial.countDocuments({ status: 'pending' });
  itemResponse(res, { count });
}));

adminApiRouter.get('/testimonials', requireAdminOrStaffAuth, requireScreen('testimonials', 'view'), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status && TESTIMONIAL_STATUSES.includes(String(req.query.status).toLowerCase())) {
    filter.status = String(req.query.status).toLowerCase();
  }

  if (req.query.search) {
    const regex = new RegExp(escapedRegex(req.query.search.trim()), 'i');
    filter.$or = [{ name: regex }, { email: regex }, { comment: regex }, { role: regex }];
  }

  if (req.query.page || req.query.limit) {
    const { page, skip, limit } = pageOptions(req.query);
    const [total, records] = await Promise.all([
      Testimonial.countDocuments(filter),
      Testimonial.find(filter)
        .populate('decidedBy', 'name fullName email')
        .populate('moderatedBy', 'name fullName email')
        .sort({ submittedAt: -1, createdAt: -1 })
        .skip(skip)
        .limit(limit),
    ]);
    return listResponse(res, records.map(toTestimonialAdminObject), total, page, limit);
  }

  const records = await Testimonial.find(filter)
    .populate('decidedBy', 'name fullName email')
    .populate('moderatedBy', 'name fullName email')
    .sort({ submittedAt: -1, createdAt: -1 });
  listResponse(res, records.map(toTestimonialAdminObject));
}));

adminApiRouter.get('/testimonials/:id', requireAdminOrStaffAuth, requireScreen('testimonials', 'view'), asyncHandler(async (req, res) => {
  const record = await Testimonial.findById(validId(req.params.id, 'Testimonial'))
    .populate('decidedBy', 'name fullName email')
    .populate('moderatedBy', 'name fullName email');
  if (!record) throw notFound('Testimonial');
  itemResponse(res, toTestimonialAdminObject(record));
}));

adminApiRouter.post('/testimonials/:id/moderate', requireAdminOrStaffAuth, requireScreen('testimonials', 'edit'), validate(testimonialModerateSchema), asyncHandler(async (req, res) => {
  const record = await Testimonial.findById(validId(req.params.id, 'Testimonial'));
  if (!record) throw notFound('Testimonial');

  const previousStatus = record.status;
  const target = req.body.action || req.body.status;
  const nextStatus = resolveTestimonialTransition(previousStatus, target);

  const now = new Date();
  record.status = nextStatus;
  record.decidedAt = now;
  record.decidedBy = req.auth.sub;
  record.moderatedAt = now;
  record.moderatedBy = req.auth.sub;
  if (req.body.rejectionReason !== undefined) {
    record.rejectionReason = req.body.rejectionReason;
  }
  await record.save();

  await auditReq(req, {
    action: AUDIT_ACTIONS.TESTIMONIAL_MODERATE,
    resourceType: AUDIT_RESOURCE_TYPES.TESTIMONIAL,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      previousStatus,
      status: nextStatus,
      action: req.body.action,
    },
  });

  await logActivity(req.auth.sub, nextStatus, 'testimonials', record);
  itemResponse(res, toTestimonialAdminObject(record));
}));

adminApiRouter.post('/testimonials', requireAdminOrStaffAuth, requireScreen('testimonials', 'edit'), validate(testimonialCreateSchema), asyncHandler(async (req, res) => {
  const name = String(req.body.name || req.body.author).trim();
  const email = String(req.body.email).trim().toLowerCase();
  const comment = String(req.body.comment || req.body.quote).trim();
  const role = req.body.role ? String(req.body.role).trim() : '';
  const photo = req.body.photo ? String(req.body.photo).trim() : undefined;
  const status = req.body.status || 'pending';
  const submittedAt = req.body.submittedAt ? new Date(req.body.submittedAt) : new Date();

  const record = await Testimonial.create({
    name,
    email,
    comment,
    role,
    photo,
    status,
    submittedAt,
  });

  await auditReq(req, {
    action: AUDIT_ACTIONS.TESTIMONIAL_CREATE,
    resourceType: AUDIT_RESOURCE_TYPES.TESTIMONIAL,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      name,
      email,
      status,
    },
  });

  await logActivity(req.auth.sub, 'created', 'testimonials', record);
  res.status(201).json({ data: toTestimonialAdminObject(record) });
}));

adminApiRouter.patch('/testimonials/:id', requireAdminOrStaffAuth, requireScreen('testimonials', 'edit'), validate(testimonialUpdateSchema), asyncHandler(async (req, res) => {
  const record = await Testimonial.findById(validId(req.params.id, 'Testimonial'));
  if (!record) throw notFound('Testimonial');

  const previousStatus = record.status;
  if (req.body.status || req.body.action) {
    const target = req.body.action || req.body.status;
    const nextStatus = resolveTestimonialTransition(previousStatus, target);
    const now = new Date();
    record.status = nextStatus;
    record.decidedAt = now;
    record.decidedBy = req.auth.sub;
    record.moderatedAt = now;
    record.moderatedBy = req.auth.sub;
  }

  if (req.body.name !== undefined || req.body.author !== undefined) {
    record.name = String(req.body.name || req.body.author).trim();
  }
  if (req.body.email !== undefined) {
    record.email = String(req.body.email).trim().toLowerCase();
  }
  if (req.body.comment !== undefined || req.body.quote !== undefined) {
    record.comment = String(req.body.comment || req.body.quote).trim();
  }
  if (req.body.role !== undefined) {
    record.role = String(req.body.role).trim();
  }
  if (req.body.photo !== undefined) {
    record.photo = req.body.photo ? String(req.body.photo).trim() : null;
  }
  if (req.body.rejectionReason !== undefined) {
    record.rejectionReason = req.body.rejectionReason ? String(req.body.rejectionReason).trim() : undefined;
  }

  await record.save();

  await auditReq(req, {
    action: AUDIT_ACTIONS.TESTIMONIAL_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.TESTIMONIAL,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      status: record.status,
      previousStatus,
    },
  });

  itemResponse(res, toTestimonialAdminObject(record));
}));

adminApiRouter.delete('/testimonials/:id', requireAdminOrStaffAuth, requireScreen('testimonials', 'edit'), asyncHandler(async (req, res) => {
  const record = await Testimonial.findById(validId(req.params.id, 'Testimonial'));
  if (!record) throw notFound('Testimonial');

  await Testimonial.findByIdAndDelete(record._id);

  await auditReq(req, {
    action: AUDIT_ACTIONS.TESTIMONIAL_DELETE,
    resourceType: AUDIT_RESOURCE_TYPES.TESTIMONIAL,
    resourceId: record._id,
    outcome: 'success',
    metadata: {
      name: record.name,
      status: record.status,
    },
  });

  await logActivity(req.auth.sub, 'deleted', 'testimonials', record);
  itemResponse(res, { deleted: true, id: req.params.id });
}));

const formatMonthLabel = (monthStr) => {
  try {
    const [year, month] = monthStr.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, 1));
    return date.toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  } catch {
    return monthStr;
  }
};

const buildPartnerReport = async (month, now = new Date()) => {
  const { start, end } = monthBounds(month);
  const previousDate = new Date(start);
  previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
  const previousMonth = previousDate.toISOString().slice(0, 7);
  const previousBounds = monthBounds(previousMonth);

  const [
    metrics,
    previousMetrics,
    targets,
    pipeline,
    networkSize,
    socialAgg,
    recordsBySource,
    activityCount,
    websiteAudienceDoc,
    previousWebsiteAudienceDoc,
    socialPlatformAgg,
    audienceTrendDocs,
    newAmbassadorsCount,
    prevNewAmbassadorsCount,
  ] = await Promise.all([
    dashboardMetrics(month),
    dashboardMetrics(previousMonth),
    MonthlyTarget.find({ month }),
    partnerPipelineHealth(month),
    Ambassador.countDocuments({ status: 'active' }),
    SocialPost.aggregate([
      { $match: { status: 'published', postedAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, reach: { $sum: '$reach' }, engagement: { $sum: '$engagement' } } },
    ]),
    Beneficiary.aggregate([
      { $match: { createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: '$sourceType', count: { $sum: 1 } } },
    ]),
    AmbassadorAmplification.distinct('ambassadorId', { createdAt: { $gte: start, $lt: end } }),
    WebsiteMonth.findOne({ month }),
    WebsiteMonth.findOne({ month: previousMonth }),
    SocialPost.aggregate([
      {
        $match: {
          status: 'published',
          $or: [
            { postedAt: { $gte: start, $lt: end } },
            { postedAtDate: { $gte: start.toISOString().slice(0, 10), $lt: end.toISOString().slice(0, 10) } },
          ],
        },
      },
      {
        $group: {
          _id: '$platform',
          posts: { $sum: 1 },
          reach: { $sum: '$reach' },
          engagement: { $sum: '$engagement' },
        },
      },
      { $sort: { reach: -1, posts: -1 } },
    ]),
    WebsiteMonth.find({ month: { $lte: month } }).sort({ month: -1 }).limit(6),
    Ambassador.countDocuments({
      status: { $ne: 'applicant' },
      $or: [
        { joinedAt: { $gte: start.toISOString().slice(0, 10), $lt: end.toISOString().slice(0, 10) } },
        { joinedAt: { $gte: start, $lt: end } },
        { createdAt: { $gte: start, $lt: end } },
      ],
    }),
    Ambassador.countDocuments({
      status: { $ne: 'applicant' },
      $or: [
        { joinedAt: { $gte: previousBounds.start.toISOString().slice(0, 10), $lt: previousBounds.end.toISOString().slice(0, 10) } },
        { joinedAt: { $gte: previousBounds.start, $lt: previousBounds.end } },
        { createdAt: { $gte: previousBounds.start, $lt: previousBounds.end } },
      ],
    }),
  ]);

  const targetsByMetric = new Map(targets.map((target) => [target.metric, target]));
  const percentGrowth = (value, prior) => prior ? Math.round(((value - prior) / prior) * 100) : null;

  const nowMonth = now.toISOString().slice(0, 7);
  const isCurrentMonth = month === nowMonth;
  const currentMonthDays = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
  const elapsedDays = isCurrentMonth ? Math.min(now.getUTCDate(), currentMonthDays) : currentMonthDays;

  const prevMonthDays = new Date(Date.UTC(Number(previousMonth.slice(0, 4)), Number(previousMonth.slice(5, 7)), 0)).getUTCDate();
  const prevShare = isCurrentMonth ? Math.min(1, elapsedDays / prevMonthDays) : 1;
  const prevDaysCount = Math.round(prevMonthDays * prevShare);

  const dailyFirstVisitsSum = Math.round((websiteAudienceDoc?.dailyFirstVisits || 0) * elapsedDays);
  const prevDailyFirstVisitsSum = previousWebsiteAudienceDoc ? Math.round((previousWebsiteAudienceDoc.dailyFirstVisits || 0) * prevDaysCount) : null;

  const dailyVisitorsSum = Math.round((websiteAudienceDoc?.dailyVisitors || 0) * elapsedDays);
  const prevDailyVisitorsSum = previousWebsiteAudienceDoc ? Math.round((previousWebsiteAudienceDoc.dailyVisitors || 0) * prevDaysCount) : null;

  const againstLabel = isCurrentMonth ? 'the same period last month, estimated' : formatMonthLabel(previousMonth);

  const computeDelta = (val, prevVal) => {
    if (prevVal === null || prevVal === undefined) return { kind: 'none', text: '—', percent: null };
    if (prevVal === 0) return { kind: 'na', text: 'n/a', percent: null };
    const pct = Math.round(((val - prevVal) / prevVal) * 100);
    const sign = pct > 0 ? '+' : '';
    const kind = pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat';
    return { kind, text: `${sign}${pct}% vs ${againstLabel}`, percent: pct };
  };

  const partnerMetrics = [
    { id: 'website_views', label: 'Website views', description: 'Pages opened across the Desk website', value: metrics.website_views, previous: previousMetrics.website_views !== null ? Math.round(previousMetrics.website_views * prevShare) : null, delta: computeDelta(metrics.website_views, previousMetrics.website_views !== null ? Math.round(previousMetrics.website_views * prevShare) : null) },
    { id: 'daily_first_visits', label: 'Daily first visits (sum)', description: 'Daily counts; returning people can appear again on another day', value: dailyFirstVisitsSum, previous: prevDailyFirstVisitsSum, delta: computeDelta(dailyFirstVisitsSum, prevDailyFirstVisitsSum) },
    { id: 'daily_visitors', label: 'Daily visitors (sum)', description: 'Visitor-days, not unique monthly people; cached page loads may be missed', value: dailyVisitorsSum, previous: prevDailyVisitorsSum, delta: computeDelta(dailyVisitorsSum, prevDailyVisitorsSum) },
    { id: 'social_reach', label: 'Social reach', description: 'People reached across our channels', value: metrics.social_reach, previous: previousMetrics.social_reach !== null ? Math.round(previousMetrics.social_reach * prevShare) : null, delta: computeDelta(metrics.social_reach, previousMetrics.social_reach !== null ? Math.round(previousMetrics.social_reach * prevShare) : null) },
    { id: 'social_engagement', label: 'Social engagement', description: 'Likes, shares, comments and saves', value: metrics.social_engagement, previous: previousMetrics.social_engagement !== null ? Math.round(previousMetrics.social_engagement * prevShare) : null, delta: computeDelta(metrics.social_engagement, previousMetrics.social_engagement !== null ? Math.round(previousMetrics.social_engagement * prevShare) : null) },
    { id: 'posts_published', label: 'Posts published', description: 'Across all social channels', value: metrics.posts_published, previous: Math.round(previousMetrics.posts_published * prevShare), delta: computeDelta(metrics.posts_published, Math.round(previousMetrics.posts_published * prevShare)) },
    { id: 'new_ambassadors', label: 'New ambassadors', description: 'Young people who joined the network', value: newAmbassadorsCount, previous: Math.round(prevNewAmbassadorsCount * prevShare), delta: computeDelta(newAmbassadorsCount, Math.round(prevNewAmbassadorsCount * prevShare)) },
    { id: 'new_partners', label: 'New partners', description: 'Organisations that came on board', value: metrics.partnersClosed, previous: Math.round(previousMetrics.partnersClosed * prevShare), delta: computeDelta(metrics.partnersClosed, Math.round(previousMetrics.partnersClosed * prevShare)) },
    { id: 'opportunities_published', label: 'Opportunities published', description: 'Scholarships, grants and roles shared publicly', value: metrics.opportunitiesPublished, previous: Math.round(previousMetrics.opportunitiesPublished * prevShare), delta: computeDelta(metrics.opportunitiesPublished, Math.round(previousMetrics.opportunitiesPublished * prevShare)) },
    { id: 'programs_organised', label: 'Programs organised', description: 'Trainings, workshops and projects GOD ran', value: metrics.programsDelivered, previous: Math.round(previousMetrics.programsDelivered * prevShare), delta: computeDelta(metrics.programsDelivered, Math.round(previousMetrics.programsDelivered * prevShare)) },
  ];

  const trend = [...audienceTrendDocs].reverse().map((doc) => ({ month: doc.month, value: doc.views }));
  const channels = socialPlatformAgg.map((item) => ({
    channel: item._id,
    platform: item._id,
    posts: item.posts,
    reach: item.reach,
    engagement: item.engagement,
  }));

  return {
    month,
    audience: 'partner',
    audienceTrend: trend,
    trend,
    metrics: partnerMetrics,
    channels,
    kpis: (await getKpiCardsForMonth(month, now)).kpis,
    pipeline,
    databasePace: await databasePace(month, targetsByMetric),
    recordsBySource: recordsBySource.map((item) => ({ sourceType: item._id, count: item.count })),
    ambassadorNetwork: { size: networkSize, activityRate: networkSize ? Math.round((activityCount.length / networkSize) * 100) : 0 },
    social: socialAgg[0] || { reach: 0, engagement: 0 },
    websiteAudience: websiteAudienceDoc ? toClientObject(websiteAudienceDoc) : null,
    monthOverMonthGrowth: {
      opportunitiesPublished: percentGrowth(metrics.opportunitiesPublished, previousMetrics.opportunitiesPublished),
      beneficiariesAdded: percentGrowth(metrics.beneficiariesAdded, previousMetrics.beneficiariesAdded),
      socialReach: percentGrowth(metrics.socialReach, previousMetrics.socialReach),
      websiteViews: percentGrowth(metrics.websiteViews, previousMetrics.websiteViews),
    },
  };
};

const buildTeamReport = async (month, now = new Date()) => {
  const { start, end } = monthBounds(month);
  const previousDate = new Date(start);
  previousDate.setUTCMonth(previousDate.getUTCMonth() - 1);
  const previousMonth = previousDate.toISOString().slice(0, 7);

  const [
    metrics,
    previousMetrics,
    targets,
    pipeline,
    networkSize,
    socialAgg,
    recordsBySource,
    topFive,
    activityCount,
    websiteAudienceDoc,
    socialPlatformAgg,
    staffMembers,
  ] = await Promise.all([
    dashboardMetrics(month),
    dashboardMetrics(previousMonth),
    MonthlyTarget.find({ month }),
    partnerPipelineHealth(month),
    Ambassador.countDocuments({ status: 'active' }),
    SocialPost.aggregate([
      { $match: { status: 'published', postedAt: { $gte: start, $lt: end } } },
      { $group: { _id: null, reach: { $sum: '$reach' }, engagement: { $sum: '$engagement' } } },
    ]),
    Beneficiary.aggregate([
      { $match: { createdAt: { $gte: start, $lt: end } } },
      { $group: { _id: '$sourceType', count: { $sum: 1 } } },
    ]),
    leaderboardEntries(month, 5),
    AmbassadorAmplification.distinct('ambassadorId', { createdAt: { $gte: start, $lt: end } }),
    WebsiteMonth.findOne({ month }),
    SocialPost.aggregate([
      {
        $match: {
          status: 'published',
          $or: [
            { postedAt: { $gte: start, $lt: end } },
            { postedAtDate: { $gte: start.toISOString().slice(0, 10), $lt: end.toISOString().slice(0, 10) } },
          ],
        },
      },
      {
        $group: {
          _id: '$platform',
          posts: { $sum: 1 },
          reach: { $sum: '$reach' },
          engagement: { $sum: '$engagement' },
        },
      },
      { $sort: { reach: -1, posts: -1 } },
    ]),
    StaffMember.find({ status: 'active' }),
  ]);

  const targetsByMetric = new Map(targets.map((target) => [target.metric, target]));
  const percentGrowth = (value, prior) => prior ? Math.round(((value - prior) / prior) * 100) : null;
  const nowMonth = now.toISOString().slice(0, 7);
  const isCurrentMonth = month === nowMonth;
  const tooEarly = isCurrentMonth && now.getUTCDate() < 5;

  const pipelineTarget = targetsByMetric.get('partners_onboarded')?.target || 0;
  const pace = await databasePace(month, targetsByMetric);
  const rawScorecards = await Promise.all(staffMembers.map((staff) => scorecardForStaff(staff, month, targetsByMetric, { metricValues: metrics })));
  const teamScorecards = sortTeamScorecards(rawScorecards);

  return {
    month,
    audience: 'team',
    kpis: (await getKpiCardsForMonth(month, now)).kpis,
    pipeline,
    pipelineTarget,
    pace,
    databasePace: pace,
    sources: recordsBySource.map((item) => ({ sourceType: item._id, count: item.count })),
    recordsBySource: recordsBySource.map((item) => ({ sourceType: item._id, count: item.count })),
    network: {
      size: networkSize,
      active: activityCount.length,
      activityRate: networkSize ? Math.round((activityCount.length / networkSize) * 100) : 0,
    },
    ambassadorNetwork: {
      size: networkSize,
      activityRate: networkSize ? Math.round((activityCount.length / networkSize) * 100) : 0,
    },
    top: topFive,
    topAmbassadors: topFive,
    social: {
      reach: socialAgg[0]?.reach || 0,
      engagement: socialAgg[0]?.engagement || 0,
      posts: metrics.posts_published,
      platforms: socialPlatformAgg.map((item) => ({
        channel: item._id,
        platform: item._id,
        posts: item.posts,
        reach: item.reach,
        engagement: item.engagement,
      })),
    },
    people: teamScorecards,
    teamScorecards,
    tooEarly,
    websiteAudience: websiteAudienceDoc ? toClientObject(websiteAudienceDoc) : null,
    monthOverMonthGrowth: {
      opportunitiesPublished: percentGrowth(metrics.opportunitiesPublished, previousMetrics.opportunitiesPublished),
      beneficiariesAdded: percentGrowth(metrics.beneficiariesAdded, previousMetrics.beneficiariesAdded),
      socialReach: percentGrowth(metrics.socialReach, previousMetrics.socialReach),
      websiteViews: percentGrowth(metrics.websiteViews, previousMetrics.websiteViews),
    },
  };
};

// BE-013: Monthly reports endpoints
adminApiRouter.get('/reports/partner', requireAdminOrStaffAuth, requireScreen('monthly_report', 'view'), asyncHandler(async (req, res) => {
  const { month } = monthBounds(req.query.month);
  const report = await buildPartnerReport(month);
  itemResponse(res, report);
}));

adminApiRouter.get('/reports/team', requireAdminOrStaffAuth, requireScreen('team_scorecard', 'view'), asyncHandler(async (req, res) => {
  const { month } = monthBounds(req.query.month);
  const report = await buildTeamReport(month);
  itemResponse(res, report);
}));

adminApiRouter.get('/reports/monthly', requireAdminOrStaffAuth, requireScreen('monthly_report', 'view'), asyncHandler(async (req, res) => {
  const { month } = monthBounds(req.query.month);
  const audience = req.query.audience === 'partner' ? 'partner' : 'internal';
  if (audience === 'partner') {
    const report = await buildPartnerReport(month);
    return itemResponse(res, report);
  }
  const report = await buildTeamReport(month);
  itemResponse(res, report);
}));

adminApiRouter.post('/monthly-reports', requireAdminOrStaffAuth, requireScreen('monthly_report', 'view'), validate(monthlyReportCreateSchema), asyncHandler(async (req, res) => {
  const { reportMonth, view } = req.body;
  const now = req.body.generatedAt ? new Date(req.body.generatedAt) : new Date();

  const genYear = now.getUTCFullYear();
  const genMonth = now.getUTCMonth();
  const startOfCalendarMonth = new Date(Date.UTC(genYear, genMonth, 1));
  const endOfCalendarMonth = new Date(Date.UTC(genYear, genMonth + 1, 1));

  const existing = await MonthlyReport.findOne({
    reportMonth,
    view,
    generatedAt: { $gte: startOfCalendarMonth, $lt: endOfCalendarMonth },
  });

  if (existing) {
    return itemResponse(res, toClientObject(existing), 200);
  }

  const report = await MonthlyReport.create({
    reportMonth,
    view,
    generatedAt: now,
    generatedBy: req.auth.sub,
    generatedByName: req.auth.name || req.auth.email || 'Admin',
  });

  await auditReq(req, {
    action: AUDIT_ACTIONS.MONTHLY_REPORT_GENERATE,
    resourceType: AUDIT_RESOURCE_TYPES.MONTHLY_REPORT,
    resourceId: report._id,
    outcome: 'success',
    metadata: {
      reportMonth,
      view,
      generatedAt: report.generatedAt.toISOString(),
    },
  });

  res.status(201).json({ data: toClientObject(report) });
}));

adminApiRouter.get('/monthly-reports', requireAdminOrStaffAuth, requireScreen('monthly_report', 'view'), validate(monthlyReportQuerySchema), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.reportMonth) {
    filter.reportMonth = req.query.reportMonth;
  }
  if (req.query.view) {
    filter.view = req.query.view;
  }
  if (req.query.month) {
    const { start, end } = monthBounds(req.query.month);
    filter.generatedAt = { $gte: start, $lt: end };
  }
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 50));
  const records = await MonthlyReport.find(filter).sort({ generatedAt: -1 }).limit(limit);
  listResponse(res, records.map(toClientObject));
}));

// BE-026: inbound website-sync event log (failures visible here) + retry.
adminApiRouter.get('/sync/events', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), validate(syncEventQuerySchema), asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.status = req.query.status;
  if (req.query.resource) filter.resource = req.query.resource;
  const { page, skip, limit } = pageOptions(req.query);
  const [events, total] = await Promise.all([
    SyncEvent.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    SyncEvent.countDocuments(filter),
  ]);
  listResponse(res, events.map(toClientObject), total, page, limit);
}));

adminApiRouter.post('/sync/events/:id/retry', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(syncEventRetrySchema), asyncHandler(async (req, res) => {
  const result = await retrySyncEvent(req.params.id, req.auditContext);
  if (result.noop) {
    return itemResponse(res, { ...toClientObject(result.event), retried: false });
  }
  await auditReq(req, {
    action: AUDIT_ACTIONS.WEBSITE_SYNC_EVENT,
    resourceType: result.event.resource,
    outcome: 'success',
    metadata: { eventId: result.event.eventId, retried: true },
  });
  itemResponse(res, { ...toClientObject(result.event), retried: true });
}));

adminApiRouter.get('/roles-permissions', requireAdminOrStaffAuth, requireScreen('roles_permissions', 'view'), asyncHandler(async (req, res) => {
  const toggles = await getEffectiveToggles();
  const matrix = computeFullMatrix(toggles);
  itemResponse(res, {
    roleIds: ROLE_IDS,
    screens: SCREENS,
    toggles,
    matrix,
  });
}));

adminApiRouter.put('/roles-permissions', requireAdminOrStaffAuth, requireScreen('roles_permissions', 'edit'), asyncHandler(async (req, res) => {
  const { toggles } = req.body;
  if (!toggles || typeof toggles !== 'object') {
    throw new ApiError(400, 'toggles object is required');
  }
  for (const role of ['Moderator', 'Support']) {
    if (!toggles[role] || typeof toggles[role] !== 'object') {
      throw new ApiError(400, `toggles.${role} is required`);
    }
  }

  const previous = await getEffectiveToggles();

  let config = await RolePermissionConfig.findOne({ key: 'global' });
  if (!config) {
    config = new RolePermissionConfig({ key: 'global' });
  }
  config.toggles = toggles;
  config.updatedBy = req.auth.sub;
  await config.save();

  invalidateTogglesCache();

  await auditReq(req, {
    action: AUDIT_ACTIONS.ROLES_PERMISSIONS_UPDATE,
    resourceType: 'roles_permissions',
    resourceId: config._id,
    outcome: 'success',
    metadata: { previous, updated: toggles },
  });

  const matrix = computeFullMatrix(toggles);
  itemResponse(res, { toggles, matrix });
}));

// BE-012: Website audience endpoints
adminApiRouter.get('/website-audience', requireAdminOrStaffAuth, requireScreen(['insights', 'overview', 'monthly_report'], 'view'), validate(websiteAudienceQuerySchema), asyncHandler(async (req, res) => {
  const months = Math.min(36, Math.max(1, Number.parseInt(req.query.months, 10) || 6));
  const order = req.query.order === 'desc' ? 'desc' : 'asc';
  const filter = {};
  if (req.query.month) {
    filter.month = { $lte: req.query.month };
  }
  let records = await WebsiteMonth.find(filter).sort({ month: -1 }).limit(months);
  if (order === 'asc') {
    records = records.reverse();
  }
  listResponse(res, records.map(toClientObject));
}));

adminApiRouter.get('/website-audience/:month', requireAdminOrStaffAuth, requireScreen(['insights', 'overview', 'monthly_report'], 'view'), asyncHandler(async (req, res) => {
  const { month } = req.params;
  if (!/^\d{4}-\d{2}$/.test(month)) {
    throw new ApiError(400, 'Invalid month format (expected YYYY-MM)');
  }
  const record = await WebsiteMonth.findOne({ month });
  if (!record) {
    throw notFound(`Website audience for month ${month}`);
  }
  itemResponse(res, toClientObject(record));
}));

const handleWebsiteMonthSave = async (req, res) => {
  const month = req.params.month || req.body.month;
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    throw new ApiError(400, 'Valid month is required (YYYY-MM)');
  }

  const existing = await WebsiteMonth.findOne({ month });
  const previous = existing ? {
    views: existing.views,
    dailyFirstVisits: existing.dailyFirstVisits,
    dailyVisitors: existing.dailyVisitors,
    channels: existing.channels,
    source: existing.source,
  } : null;

  let staffName = 'Admin';
  if (req.portalStaff?.name) staffName = req.portalStaff.name;
  else if (req.auth?.name) staffName = req.auth.name;

  let document;
  if (existing) {
    if (req.body.views !== undefined) existing.views = req.body.views;
    if (req.body.channels !== undefined) existing.channels = req.body.channels;
    if (req.body.dailyFirstVisits !== undefined) existing.dailyFirstVisits = req.body.dailyFirstVisits;
    if (req.body.dailyVisitors !== undefined) existing.dailyVisitors = req.body.dailyVisitors;
    existing.source = req.body.source || 'manual';
    existing.updatedBy = req.auth.sub;
    existing.updatedByName = staffName;
    document = await existing.save();
  } else {
    document = new WebsiteMonth({
      month,
      views: req.body.views,
      dailyFirstVisits: req.body.dailyFirstVisits,
      dailyVisitors: req.body.dailyVisitors,
      channels: req.body.channels,
      source: req.body.source || 'manual',
      updatedBy: req.auth.sub,
      updatedByName: staffName,
    });
    document = await document.save();
  }

  await auditReq(req, {
    action: AUDIT_ACTIONS.WEBSITE_AUDIENCE_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.WEBSITE_AUDIENCE,
    resourceId: document._id,
    outcome: 'success',
    metadata: {
      month,
      previous,
      updated: {
        views: document.views,
        dailyFirstVisits: document.dailyFirstVisits,
        dailyVisitors: document.dailyVisitors,
        channels: document.channels,
        source: document.source,
      },
    },
  });

  await logActivity(req.auth.sub, existing ? 'updated' : 'created', 'website_audience', {
    _id: document._id,
    title: `Website audience for ${month}`,
  });

  itemResponse(res, toClientObject(document));
};

adminApiRouter.put('/website-audience/:month', requireAdminOrStaffAuth, requireScreen('insights', 'edit'), validate(websiteMonthInputSchema), asyncHandler(handleWebsiteMonthSave));
adminApiRouter.post('/website-audience', requireAdminOrStaffAuth, requireScreen('insights', 'edit'), validate(websiteMonthInputSchema), asyncHandler(handleWebsiteMonthSave));

adminApiRouter.post('/website-audience/sync', requireAdminOrStaffAuth, requireScreen('insights', 'edit'), asyncHandler(async (req, res) => {
  const month = req.body?.month || req.query?.month || new Date().toISOString().slice(0, 7);
  let staffName = 'Admin';
  if (req.portalStaff?.name) staffName = req.portalStaff.name;
  else if (req.auth?.name) staffName = req.auth.name;

  const result = await syncWebsiteAudienceFromGa4(month, req.auth.sub, staffName);

  if (result.status === 'synced') {
    await auditReq(req, {
      action: AUDIT_ACTIONS.WEBSITE_AUDIENCE_SYNC,
      resourceType: AUDIT_RESOURCE_TYPES.WEBSITE_AUDIENCE,
      resourceId: result.document._id,
      outcome: 'success',
      metadata: { month, source: 'ga4', views: result.document.views },
    });

    await logActivity(req.auth.sub, 'synced', 'website_audience', {
      _id: result.document._id,
      title: `GA4 sync for ${month}`,
    });

    return itemResponse(res, {
      status: 'synced',
      month,
      record: toClientObject(result.document),
    });
  }

  itemResponse(res, {
    status: result.status,
    message: result.message,
    month,
  });
}));

// ============================================================================
// BE-014: Overview activity feed and attention counts
// ============================================================================

export async function getAttentionCounts() {
  const [
    pendingVerifications,
    openReports,
    pendingTestimonials,
    unvettedDrafts,
    pendingRecords,
    pendingAmbassadorRequests,
  ] = await Promise.all([
    CompanyVerification.countDocuments({ overallStatus: 'pending' }),
    Report.countDocuments({ status: 'open' }),
    Testimonial.countDocuments({ status: 'pending' }),
    Opportunity.countDocuments({ status: 'draft', vetted: false }),
    Beneficiary.countDocuments({ verified: false }),
    AmbassadorRequest.countDocuments({ status: 'pending' }),
  ]);

  return {
    pendingVerifications,
    openReports,
    pendingTestimonials,
    draftListings: unvettedDrafts,
    unvettedDrafts,
    pendingRecords,
    pendingAmbassadorRequests,
  };
}

const MONTH_NAMES_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatActivityTime(input) {
  if (!input) return 'Not recorded';
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.slice(0, 10))) {
    const parts = input.slice(0, 10).split('-');
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    return `${day} ${MONTH_NAMES_SHORT[month]} ${year}`;
  }
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return String(input);
  return `${d.getUTCDate()} ${MONTH_NAMES_SHORT[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

const STAGE_LABELS_FALLBACK = {
  prospect: 'Prospect',
  outreach: 'Outreach',
  proposal: 'Proposal',
  mou: 'MOU',
  MOU: 'MOU',
  onboard: 'Onboarded',
  renew: 'Renewed',
};

export async function buildOverviewActivity(limit) {
  // 1. Ambassador: joined as an ambassador (at most 2)
  const ambassadors = await Ambassador.find({
    status: { $ne: 'applicant' },
    joinedAt: { $exists: true, $ne: null },
  })
    .sort({ joinedAt: -1, createdAt: -1 })
    .limit(2)
    .lean();

  const ambassadorItems = ambassadors.map((amb) => {
    const at = amb.joinedAt ? String(amb.joinedAt).slice(0, 10) : (amb.createdAt ? new Date(amb.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    return {
      key: `amb-${amb._id}`,
      kind: 'ambassador',
      title: `${amb.fullName || amb.name || 'Ambassador'} joined as an ambassador`,
      description: amb.campus || amb.city || amb.country || 'Ambassador network',
      at,
      time: formatActivityTime(at),
    };
  });

  // 2. Partner: moved to a stage (at most 2)
  const partners = await Partner.find({
    $or: [
      { 'stageHistory.1': { $exists: true } },
      { 'stageHistory.from': { $exists: true } },
    ],
  })
    .sort({ updatedAt: -1 })
    .limit(10)
    .lean();

  const partnerMoves = [];
  for (const partner of partners) {
    const history = Array.isArray(partner.stageHistory) ? partner.stageHistory : [];
    const candidateMoves = history.filter((entry, idx) => idx > 0 || Boolean(entry.from));
    candidateMoves.forEach((entry, idx) => {
      const at = entry.at ? String(entry.at).slice(0, 10) : (partner.updatedAt ? new Date(partner.updatedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
      const stageKey = String(entry.stage || '').toLowerCase();
      const label = STAGE_LABELS_FALLBACK[entry.stage] || STAGE_LABELS_FALLBACK[stageKey] || DEFAULT_PIPELINE_STAGE_LABELS[stageKey] || entry.stage;
      partnerMoves.push({
        key: `par-${partner._id}-${idx}`,
        kind: 'partner',
        title: `${partner.organizationName || partner.name || 'Partner'} moved to ${label}`,
        description: partner.sector || partner.partnerType || 'Partner',
        at,
        time: formatActivityTime(at),
      });
    });
  }
  partnerMoves.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')) || String(a.key).localeCompare(String(b.key)));
  const partnerItems = partnerMoves.slice(0, 2);

  // 3. Listing: published (at most 2)
  const listings = await Opportunity.find({
    status: 'published',
    vetted: true,
    publishedAt: { $exists: true, $ne: null },
  })
    .sort({ publishedAt: -1, createdAt: -1 })
    .limit(2)
    .lean();

  const listingItems = listings.map((listing) => {
    const at = listing.publishedAt ? new Date(listing.publishedAt).toISOString().slice(0, 10) : (listing.createdAt ? new Date(listing.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    return {
      key: `lst-${listing._id}`,
      kind: 'listing',
      title: `${listing.title} was published`,
      description: listing.organization || listing.organisation || listing.location || listing.type || 'Listing',
      at,
      time: formatActivityTime(at),
    };
  });

  // 4. Program: delivered (at most 2)
  const programs = await Program.find({
    status: 'delivered',
    deliveredAt: { $exists: true, $ne: null },
  })
    .sort({ deliveredAt: -1, updatedAt: -1 })
    .limit(2)
    .lean();

  const programItems = programs.map((program) => {
    const at = program.deliveredAt ? new Date(program.deliveredAt).toISOString().slice(0, 10) : (program.updatedAt ? new Date(program.updatedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    return {
      key: `prg-${program._id}`,
      kind: 'program',
      title: `${program.title || program.name} was delivered`,
      description: `${program.participantCount || 0} of ${program.participantTarget || 0} participants`,
      at,
      time: formatActivityTime(at),
    };
  });

  // 5. Record: verified (at most 2)
  const records = await Beneficiary.find({
    verified: true,
    verifiedAt: { $exists: true, $ne: null },
  })
    .sort({ verifiedAt: -1, updatedAt: -1 })
    .limit(2)
    .lean();

  const recordItems = records.map((record) => {
    const at = record.verifiedAt ? new Date(record.verifiedAt).toISOString().slice(0, 10) : (record.updatedAt ? new Date(record.updatedAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10));
    return {
      key: `rec-${record._id}`,
      kind: 'record',
      title: `${record.fullName || record.name} was verified`,
      description: record.institution || record.organization || record.country || 'Database record',
      at,
      time: formatActivityTime(at),
    };
  });

  // 6. Testimonial: approved (at most 2)
  const testimonials = await Testimonial.find({
    status: 'approved',
  })
    .sort({ decidedAt: -1, updatedAt: -1, createdAt: -1 })
    .limit(2)
    .lean();

  const testimonialItems = testimonials.map((testimonial) => {
    const at = testimonial.decidedAt ? new Date(testimonial.decidedAt).toISOString().slice(0, 10) : (testimonial.submittedAt ? new Date(testimonial.submittedAt).toISOString().slice(0, 10) : (testimonial.createdAt ? new Date(testimonial.createdAt).toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10)));
    const authorName = testimonial.author || testimonial.name || 'someone';
    return {
      key: `tes-${testimonial._id}`,
      kind: 'testimonial',
      title: `A testimonial from ${authorName} was approved`,
      description: testimonial.role || testimonial.organization || 'Testimonial',
      at,
      time: formatActivityTime(at),
    };
  });

  // Combine at most 2 of each kind (up to 12 items total)
  const combined = [
    ...ambassadorItems,
    ...partnerItems,
    ...listingItems,
    ...programItems,
    ...recordItems,
    ...testimonialItems,
  ];

  // Sort newest first
  combined.sort((a, b) => {
    const dayCompare = String(b.at || '').slice(0, 10).localeCompare(String(a.at || '').slice(0, 10));
    if (dayCompare !== 0) return dayCompare;
    return String(a.key).localeCompare(String(b.key));
  });

  if (typeof limit === 'number' && limit > 0) {
    return combined.slice(0, limit);
  }

  return combined;
}

adminApiRouter.get('/overview/attention', requireAdminOrStaffAuth, requireScreen('overview', 'view'), asyncHandler(async (req, res) => {
  const counts = await getAttentionCounts();
  itemResponse(res, counts);
}));

adminApiRouter.get('/overview/activity', requireAdminOrStaffAuth, requireScreen('overview', 'view'), validate(overviewActivityQuerySchema), asyncHandler(async (req, res) => {
  const limit = req.query?.limit ? Number.parseInt(req.query.limit, 10) : undefined;
  const activity = await buildOverviewActivity(limit);
  itemResponse(res, activity);
}));

// ============================================================================
// BE-017: Remaining Collections (Staff, Notifications, Reference Data, Channels Moderation)
// ============================================================================

// --- 1. Staff Collection & Invitations --------------------------------------

adminApiRouter.get('/staff', requireAdminOrStaffAuth, requireScreen('team', 'view'), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const filter = {};

  if (req.query.status) {
    filter.status = req.query.status;
  }
  if (req.query.role) {
    filter.$or = [
      { roles: req.query.role },
      { role: new RegExp(escapedRegex(req.query.role), 'i') },
    ];
  }
  const q = req.query.q || req.query.search;
  if (q) {
    const escaped = escapedRegex(q);
    filter.$or = [
      { name: new RegExp(escaped, 'i') },
      { email: new RegExp(escaped, 'i') },
    ];
  }

  const [items, total] = await Promise.all([
    StaffMember.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    StaffMember.countDocuments(filter),
  ]);

  listResponse(res, items.map(toClientObject), total, page, limit);
}));

adminApiRouter.get('/staff/:id', requireAdminOrStaffAuth, requireScreen('team', 'view'), asyncHandler(async (req, res) => {
  let staff = null;
  if (mongoose.isValidObjectId(req.params.id)) {
    staff = await StaffMember.findById(req.params.id);
  }
  if (!staff) {
    staff = await StaffMember.findOne({ $or: [{ email: req.params.id }, { userId: req.params.id }] });
  }
  if (!staff) throw notFound('Staff member');
  itemResponse(res, toClientObject(staff));
}));

/**
 * Finds a staff record by its id, or by email (the Team page links by either).
 * @param {string} idOrEmail
 * @returns {Promise<import('mongoose').Document>} the record (404 when there is none)
 */
const findStaffRecord = async (idOrEmail) => {
  const staff = (mongoose.isValidObjectId(idOrEmail) ? await StaffMember.findById(idOrEmail) : null)
    || await StaffMember.findOne({ email: idOrEmail });
  if (!staff) throw notFound('Staff member');
  return staff;
};

/**
 * SEC-134: a staff record's roles and status decide what its user may do, so
 * adding staff or changing either is a Super Admin decision whatever route
 * makes it (BE-028's rule; `accounts.create` in the admin's matrix). Team edit
 * alone used to be enough, so Admin Support could make themselves Super Admin.
 * Nobody changes their own record, and the last active Super Admin stays one.
 *
 * @param {import('express').Request} req
 * @param {object | null} staff - the record being changed (null when adding one)
 * @param {{ roles?: string[], status?: string }} [next] - the record's roles and status after the change
 */
const assertMayChangeStaffAccess = async (req, staff, next = {}) => {
  const { roles } = await resolveStaffRoles(req);
  if (!roles.includes('super_admin')) {
    throw new ApiError(403, 'Only a Super Admin can add staff or change their roles or access');
  }
  if (!staff) return;
  if (String(staff.userId) === String(req.auth.sub)) {
    throw new ApiError(403, 'You cannot change your own roles or access');
  }
  const isActiveSuperAdmin = staff.status === 'active' && (staff.roles || []).includes('super_admin');
  const staysActiveSuperAdmin = (next.status ?? staff.status) === 'active' && (next.roles ?? staff.roles ?? []).includes('super_admin');
  if (isActiveSuperAdmin && !staysActiveSuperAdmin
    && (await StaffMember.countDocuments({ roles: 'super_admin', status: 'active', _id: { $ne: staff._id } })) === 0) {
    throw new ApiError(403, 'This is the last Super Admin. At least one must stay active.');
  }
};

/** Signs a staff member out everywhere (access tokens, refresh tokens, sockets). */
const revokeStaffSessions = async (staff) => {
  const user = await User.findById(staff.userId);
  if (user && user.role !== 'deleted') {
    await revokeAllSessions(user);
    await user.save();
  }
};

adminApiRouter.post('/staff/invite', requireAdminOrStaffAuth, requireScreen('team', 'edit'), validate(staffInviteSchema), asyncHandler(async (req, res) => {
  await assertMayChangeStaffAccess(req, null);
  const emailNorm = req.body.email.trim().toLowerCase();
  let user = await User.findOne({ emailNormalized: emailNorm, role: { $ne: 'deleted' } });
  if (user && String(user._id) === String(req.auth.sub)) {
    throw new ApiError(403, 'You cannot change your own roles or access');
  }

  if (!user) {
    // SEC-077: without a full name the invite must reference an existing
    // account — fabricating an account from a bare email is rejected (404).
    // With a name (the admin UI requires one) the invite provisions the account.
    if (!req.body.name?.trim()) throw notFound('User');
    const name = req.body.name.trim();
    const randomPassword = crypto.randomBytes(16).toString('hex');
    const passwordHash = await bcrypt.hash(randomPassword, 12);
    user = await User.create({
      name,
      email: req.body.email.trim(),
      emailNormalized: emailNorm,
      role: 'seeker',
      emailVerified: true,
      passwordHash,
    });
  } else if (req.body.name && req.body.name.trim() !== user.name) {
    user.name = req.body.name.trim();
    await user.save();
  }

  if (await StaffMember.exists({ userId: user._id })) {
    throw new ApiError(409, 'That account is already on the staff list');
  }

  const roles = req.body.roles && req.body.roles.length > 0
    ? req.body.roles
    : normalizeLegacyRole(req.body.role);

  const staff = await StaffMember.create({
    userId: user._id,
    name: user.name,
    email: user.email,
    roles,
    role: req.body.role || roles.join(','),
    status: 'active',
    joinedDate: new Date().toISOString().slice(0, 10),
  });

  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_USER_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: user._id,
    outcome: 'success',
    metadata: { staffInvite: true, roles, role: req.body.role || roles.join(',') },
  });

  res.status(201).json({ data: toClientObject(staff) });
}));

// BE-023: move a user between stakeholder segments (audited as
// user.segment.change). Used for manual corrections, e.g. an ambassador
// added straight from the Network page without a request decision.
adminApiRouter.patch('/users/:id/segment', requireAdminOrStaffAuth, requireScreen('team', 'edit'), validate(userSegmentMoveSchema), asyncHandler(async (req, res) => {
  const moved = await moveUserSegment(req.params.id, req.body.segment, {
    req,
    reason: req.body.reason || 'admin-manual-move',
  });
  itemResponse(res, {
    id: String(moved.user._id),
    previous: moved.previous,
    segment: moved.segment,
    changed: moved.changed,
  });
}));

/**
 * PATCH and PUT /admin/staff/:id. Team edit may rename someone; a change to
 * their roles or status goes through assertMayChangeStaffAccess (SEC-134), and
 * a suspension signs them out everywhere.
 */
const updateStaffRecord = asyncHandler(async (req, res) => {
  const staff = await findStaffRecord(req.params.id);
  const previous = toClientObject(staff);

  let nextRoles;
  if (req.body.roles?.length > 0) {
    nextRoles = req.body.roles.slice(0, 2);
  } else if (req.body.role) {
    nextRoles = normalizeLegacyRole(req.body.role);
    if (nextRoles.length === 0) throw new ApiError(400, `Unknown role "${req.body.role}"`);
  }
  if (nextRoles || req.body.status) {
    await assertMayChangeStaffAccess(req, staff, { roles: nextRoles, status: req.body.status });
  }

  if (req.body.name) {
    staff.name = req.body.name.trim();
    await User.findByIdAndUpdate(staff.userId, { name: staff.name });
  }
  if (req.body.status) {
    staff.status = req.body.status;
  }
  if (nextRoles) {
    staff.roles = nextRoles;
    staff.role = req.body.roles?.length > 0 ? nextRoles.join(',') : req.body.role;
  }

  await staff.save();
  if (req.body.status === 'suspended' && previous.status !== 'suspended') {
    await revokeStaffSessions(staff);
  }

  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_USER_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: staff._id,
    outcome: 'success',
    metadata: { staffUpdate: true, previous, updated: toClientObject(staff), updatedFields: Object.keys(req.body) },
  });

  itemResponse(res, toClientObject(staff));
});

adminApiRouter.patch('/staff/:id', requireAdminOrStaffAuth, requireScreen('team', 'edit'), validate(staffUpdateSchema), updateStaffRecord);
adminApiRouter.put('/staff/:id', requireAdminOrStaffAuth, requireScreen('team', 'edit'), validate(staffUpdateSchema), updateStaffRecord);

/**
 * SEC-147: suspend or reinstate an app account from its Seekers or Hirers page.
 *
 * The profile's `status` is what the admin pages show and what POST /auth/login checks. Suspending also signs the
 * person out of every device (revokeAllSessions: access tokens fail the tokenVersion check, refresh tokens are deleted,
 * sockets close); it runs on every suspend, so a record marked suspended before this route existed is signed out too.
 * Reinstating only lifts the block: the person signs in again. Needs edit on the page's screen, which is the matrix's
 * "suspend" permission (Moderator and Support by toggle; Desk Lead and Super Admin always).
 *
 * @param {import('mongoose').Model} Model SeekerProfile or HirerAccount
 * @param {string} resource the noun for "not found" and the audit entry
 */
const changeAccountStatus = (Model, resource) => asyncHandler(async (req, res) => {
  const profile = await Model.findById(validId(req.params.id, resource));
  if (!profile) throw notFound(resource);

  const previous = profile.status || 'active';
  const next = req.body.status;
  if (previous !== next) {
    profile.status = next;
    await profile.save();
  }

  let signedOut = false;
  if (next === 'suspended' && profile.userId) {
    const user = await User.findById(profile.userId);
    if (user && user.role !== 'deleted') {
      await revokeAllSessions(user);
      await user.save();
      signedOut = true;
    }
  }

  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_USER_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: profile.userId || profile._id,
    outcome: 'success',
    metadata: { accountStatus: true, profileType: resource, profileId: String(profile._id), previous, status: next, signedOut },
  });

  itemResponse(res, { id: String(profile._id), status: profile.status });
});

adminApiRouter.patch('/seekers/:id/status', requireAdminOrStaffAuth, requireScreen('seekers', 'edit'), validate(accountStatusSchema), changeAccountStatus(SeekerProfile, 'Seeker'));
adminApiRouter.patch('/hirers/:id/status', requireAdminOrStaffAuth, requireScreen('hirers', 'edit'), validate(accountStatusSchema), changeAccountStatus(HirerAccount, 'Hirer'));

// SEC-134: removing someone deactivates their record and signs them out. The
// record is never deleted: an admin user with no staff record at all counts
// as the root admin, so a deletion would make them Super Admin.
adminApiRouter.delete('/staff/:id', requireAdminOrStaffAuth, requireScreen('team', 'edit'), asyncHandler(async (req, res) => {
  const staff = await findStaffRecord(req.params.id);
  await assertMayChangeStaffAccess(req, staff, { status: 'deactivated' });

  if (staff.status !== 'deactivated') {
    staff.status = 'deactivated';
    await staff.save();
  }
  await revokeStaffSessions(staff);

  await auditReq(req, {
    action: AUDIT_ACTIONS.ADMIN_USER_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: staff.userId,
    outcome: 'success',
    metadata: { staffRemoval: true, email: staff.email, status: 'deactivated' },
  });

  res.json({ data: { id: String(staff._id), removed: true } });
}));

// --- 2. Notifications Collection (Compose, Schedule, History) ---------------

adminApiRouter.get('/notifications', requireAdminOrStaffAuth, requireScreen('notifications', 'view'), validate(notificationQuerySchema), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const filter = { userId: null };

  if (req.query.audience) {
    filter.audience = req.query.audience;
  }
  if (req.query.status) {
    filter.status = req.query.status;
  }
  const q = req.query.q || req.query.search;
  if (q) {
    const escaped = escapedRegex(q);
    filter.$or = [
      { title: new RegExp(escaped, 'i') },
      { message: new RegExp(escaped, 'i') },
    ];
  }

  const [items, total] = await Promise.all([
    Notification.find(filter).sort({ sentAt: -1, createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
  ]);

  listResponse(res, items.map(toClientObject), total, page, limit);
}));

adminApiRouter.get('/notifications/:id', requireAdminOrStaffAuth, requireScreen('notifications', 'view'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Notification');
  const notification = await Notification.findById(req.params.id);
  if (!notification) throw notFound('Notification');
  itemResponse(res, toClientObject(notification));
}));

adminApiRouter.post('/notifications', requireAdminOrStaffAuth, requireScreen('notifications', 'edit'), validate(notificationBroadcastSchema), asyncHandler(async (req, res) => {
  const { title, message, audience, type = 'general', priority = 'normal', scheduledFor } = req.body;

  let isScheduled = false;
  let scheduledDate = null;
  if (scheduledFor) {
    const parsedDate = new Date(scheduledFor);
    if (!isNaN(parsedDate.getTime()) && parsedDate.getTime() > Date.now()) {
      isScheduled = true;
      scheduledDate = parsedDate;
    }
  }

  const notification = await Notification.create({
    title,
    message,
    audience,
    type,
    priority,
    status: isScheduled ? 'scheduled' : 'sent',
    scheduledFor: scheduledDate,
    sentAt: isScheduled ? null : new Date(),
    isActive: true,
    createdBy: req.auth?.sub || null,
    userId: null,
  });

  await auditReq(req, {
    action: 'notification.broadcast',
    resourceType: 'Notification',
    resourceId: notification._id,
    outcome: 'success',
    metadata: { title, audience, isScheduled, scheduledFor: scheduledDate },
  });

  // SEC-138: push to the audience's phones without holding up the response.
  // A scheduled broadcast is pushed by lib/notification-scheduler.js when it is due.
  if (!isScheduled) {
    announceBroadcast(notification);
    pushInBackground(() => pushNotification(notification));
  }

  // GOD-T77: how many phones the push reaches (now, or when a scheduled one is due, as things stand), so the sender sees
  // "no phones" instead of assuming the push went out.
  const push = { enabled: env.pushEnabled, phones: env.pushEnabled ? await countPushRecipients(audience) : 0 };
  res.status(201).json({ data: { ...toClientObject(notification), push } });
}));

adminApiRouter.delete('/notifications/:id', requireAdminOrStaffAuth, requireScreen('notifications', 'edit'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Notification');
  const notification = await Notification.findById(req.params.id);
  if (!notification) throw notFound('Notification');

  await Notification.findByIdAndDelete(notification._id);
  await NotificationRead.deleteMany({ notificationId: notification._id });

  await auditReq(req, {
    action: 'notification.delete',
    resourceType: 'Notification',
    resourceId: notification._id,
    outcome: 'success',
    metadata: { title: notification.title, audience: notification.audience },
  });

  res.json({ data: { id: String(notification._id), removed: true } });
}));

// --- 3. Reference Data Lists Collection -------------------------------------

adminApiRouter.get('/reference-data', requireAdminOrStaffAuth, requireScreen('reference_data', 'view'), asyncHandler(async (req, res) => {
  // GOD-T59: each list carries `pending`, the entries people suggested at registration.
  const groups = await getReferenceDataGroups(req.query.group || null, { includePending: true });
  itemResponse(res, groups);
}));

/**
 * GOD-T59: approve (add to the list) or reject a suggestion from registration.
 * Body: { label, decision: 'approve' | 'reject' }.
 */
adminApiRouter.post('/reference-data/:group/:key/suggestions', requireAdminOrStaffAuth, requireScreen('reference_data', 'edit'), validate(referenceSuggestionReviewSchema), asyncHandler(async (req, res) => {
  const { group, key } = req.params;
  const { label, decision } = req.body;
  const result = await reviewReferenceSuggestion(group, key, label, decision, req.auth?.sub ?? null);
  if (!result) throw notFound(`Reference list "${group}/${key}"`);

  await auditReq(req, {
    action: `reference_data.suggestion_${decision}`,
    resourceType: 'ReferenceDataList',
    resourceId: result.list._id,
    outcome: 'success',
    metadata: { group, key, item: result.item, added: result.added },
  });

  itemResponse(res, { item: result.item, decision, added: result.added, items: result.list.items });
}));

adminApiRouter.get('/reference-data/:group/:key', requireAdminOrStaffAuth, requireScreen('reference_data', 'view'), asyncHandler(async (req, res) => {
  const { group, key } = req.params;
  const list = await getReferenceDataList(group, key);
  if (!list) throw notFound(`Reference list "${group}/${key}"`);

  let items = list.items || [];
  const q = req.query.q || req.query.search;
  if (q) {
    items = items.filter((item) => item.toLowerCase().includes(q.toLowerCase()));
  }

  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = req.query.limit ? Math.min(500, Math.max(1, Number.parseInt(req.query.limit, 10))) : items.length;
  const skip = (page - 1) * limit;
  const paginatedItems = req.query.page || req.query.limit ? items.slice(skip, skip + limit) : items;

  itemResponse(res, {
    group,
    key,
    label: list.label,
    singular: list.singular,
    items: paginatedItems,
    total: items.length,
    page,
    limit,
  });
}));

adminApiRouter.put('/reference-data/:group/:key', requireAdminOrStaffAuth, requireScreen('reference_data', 'edit'), validate(referenceListUpdateSchema), asyncHandler(async (req, res) => {
  const { group, key } = req.params;
  const { items, label, singular } = req.body;

  const previous = await getReferenceDataList(group, key);
  const updated = await updateReferenceDataList(group, key, items, req.auth?.sub, { label, singular });

  await auditReq(req, {
    action: 'reference_data.update',
    resourceType: 'ReferenceDataList',
    resourceId: updated._id,
    outcome: 'success',
    metadata: {
      group,
      key,
      previousCount: previous?.items?.length || 0,
      newCount: updated.items.length,
    },
  });

  itemResponse(res, toClientObject(updated));
}));

// --- BE-021: website category taxonomy + live tally ---------------------------
// The mapping table curates website category names onto app opportunity
// types; the tally compares both sides live (503 when the website is
// unreachable; GOD-T66: not 502, which Cloudflare replaces).

adminApiRouter.get('/sync/taxonomy', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const rows = await CategoryMap.find({}).sort({ websiteCategory: 1 }).lean();
  listResponse(res, rows.map(toClientObject));
}));

adminApiRouter.put('/sync/taxonomy', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(taxonomyUpsertSchema), asyncHandler(async (req, res) => {
  const websiteCategory = String(req.body.websiteCategory).trim();
  const previous = await CategoryMap.findOne({ websiteCategory }).lean();
  const row = await CategoryMap.findOneAndUpdate(
    { websiteCategory },
    {
      $set: {
        ...(req.body.appCategory !== undefined ? { appCategory: req.body.appCategory } : {}),
        ...(req.body.note !== undefined ? { note: req.body.note } : {}),
        updatedBy: req.auth.sub,
      },
    },
    { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true },
  );
  await auditReq(req, {
    action: AUDIT_ACTIONS.SETTINGS_UPDATE,
    resourceType: AUDIT_RESOURCE_TYPES.SETTINGS,
    resourceId: row._id,
    outcome: 'success',
    metadata: {
      setting: 'category_taxonomy',
      websiteCategory,
      previous: previous?.appCategory ?? null,
      appCategory: row.appCategory ?? null,
    },
  });
  itemResponse(res, toClientObject(row));
}));

adminApiRouter.get('/sync/tally', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const { opportunities: websiteOpportunities, categories: websiteCategories } = await fetchWebsiteSnapshot();
  const [appOpportunities, mappings] = await Promise.all([
    Opportunity.find({}).select('title type wordpressSync').lean(),
    CategoryMap.find({}).lean(),
  ]);
  const report = buildTallyReport({ websiteOpportunities, websiteCategories, appOpportunities, mappings });
  itemResponse(res, {
    websiteOpportunities: websiteOpportunities.length,
    appOpportunities: appOpportunities.length,
    report,
  });
}));

/**
 * GOD-T85: what a copy of the website's listings into the app would do now: how many listings the website has, how many
 * are already in the app, which it would copy, and which it skips and why. Reads the website's public pages; writes nothing.
 */
adminApiRouter.get('/sync/website-copy', requireAdminOrStaffAuth, requireScreen('settings_admin', 'view'), asyncHandler(async (req, res) => {
  const { website, inApp, toCopy, skipped } = await planWebsiteCopy();
  itemResponse(res, { website, inApp, toCopy, skipped });
}));

/**
 * GOD-T85: copies the next batch of the website's listings into the app (published and vetted, linked to their website posts;
 * nothing is sent to the website). The admin calls it again until `remaining` is 0.
 */
adminApiRouter.post('/sync/website-copy', requireAdminOrStaffAuth, requireScreen('settings_admin', 'edit'), validate(websiteCopySchema), asyncHandler(async (req, res) => {
  const result = await copyWebsiteListings({ actorId: req.auth.sub, limit: req.body.limit, exclude: req.body.exclude });
  await auditReq(req, {
    action: AUDIT_ACTIONS.WEBSITE_LISTING_COPY,
    resourceType: AUDIT_RESOURCE_TYPES.OPPORTUNITY,
    outcome: 'success',
    metadata: { copied: result.copied.length, failed: result.failed.length, remaining: result.remaining, wordpressIds: result.copied.map((entry) => entry.wordpressId) },
  });
  itemResponse(res, result);
}));

// --- 4. Community Channels Moderation ---------------------------------------

/** Channels as the dashboard reads them: with the real owner and the number of people who follow each (lib/channel-summary.js). */
const toChannelRows = async (channels) => {
  const summaries = await channelSummaries(channels);
  return channels.map((channel) => ({ ...toClientObject(channel), ...summaries.get(String(channel._id)) }));
};

adminApiRouter.get('/community/channels', requireAdminOrStaffAuth, requireScreen('channels', 'view'), asyncHandler(async (req, res) => {
  const { page, skip, limit } = pageOptions(req.query);
  const filter = {};

  if (req.query.status) {
    filter.status = req.query.status;
  }
  if (req.query.category) {
    filter.category = req.query.category;
  }
  if (req.query.visibility) {
    filter.visibility = req.query.visibility;
  }
  const q = req.query.q || req.query.search;
  if (q) {
    const escaped = escapedRegex(q);
    filter.$or = [
      { name: new RegExp(escaped, 'i') },
      { category: new RegExp(escaped, 'i') },
    ];
  }

  const [items, total] = await Promise.all([
    Channel.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit),
    Channel.countDocuments(filter),
  ]);

  listResponse(res, await toChannelRows(items), total, page, limit);
}));

adminApiRouter.get('/community/channels/:id', requireAdminOrStaffAuth, requireScreen('channels', 'view'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Channel');
  const channel = await Channel.findById(req.params.id);
  if (!channel) throw notFound('Channel');
  const [row] = await toChannelRows([channel]);
  itemResponse(res, row);
}));

adminApiRouter.post('/community/channels', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), validate(createAdminChannelSchema), asyncHandler(async (req, res) => {
  const channel = await Channel.create({
    name: req.body.name,
    category: req.body.category || 'General',
    bio: req.body.bio,
    avatar: await assertChannelImage(req.body.avatar, ADMIN_CHANNEL_IMAGE_FOLDER),
    visibility: req.body.visibility,
    segments: req.body.segments === undefined ? [GENERAL_SEGMENT] : normalizeSegments(req.body.segments),
    requiresApproval: req.body.visibility === 'private',
    owner: DESK_OWNER,
    createdBy: req.auth.sub,
  });
  await CommunityMembership.create({ channelId: channel._id, userId: req.auth.sub, role: 'admin', status: 'active', reviewedBy: req.auth.sub, reviewedAt: new Date() });
  await auditReq(req, { action: AUDIT_ACTIONS.ADMIN_USER_UPDATE, resourceType: AUDIT_RESOURCE_TYPES.COMMUNITY_CHANNEL, resourceId: channel._id, outcome: 'success', metadata: { created: true } });
  res.status(201).json({ data: toClientObject(channel) });
}));

adminApiRouter.patch('/community/channels/:id', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), validate(channelModerateSchema), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Channel');
  const channel = await Channel.findById(req.params.id);
  if (!channel) throw notFound('Channel');

  const previousStatus = channel.status;
  if (req.body.status) channel.status = req.body.status;
  if (req.body.name) channel.name = req.body.name.trim();
  if (req.body.bio !== undefined) channel.bio = req.body.bio;
  if (req.body.category) channel.category = req.body.category.trim();
  // A picture uploaded through the dashboard; '' removes it.
  if (req.body.avatar !== undefined) channel.avatar = await assertChannelImage(req.body.avatar, ADMIN_CHANNEL_IMAGE_FOLDER) || '';
  // BE-023: staff can move a channel between stakeholder segments.
  if (req.body.segments !== undefined) channel.segments = normalizeSegments(req.body.segments);
  const visibilitySwitch = switchVisibility(channel, req.body.visibility);

  await channel.save();
  if (visibilitySwitch) await settleVisibilitySwitch(channel, req.auth.sub);

  await auditReq(req, {
    action: 'channel.moderate',
    resourceType: 'Channel',
    resourceId: channel._id,
    outcome: 'success',
    metadata: { previousStatus, newStatus: channel.status, segments: channel.segments, ...(visibilitySwitch ? { visibility: visibilitySwitch } : {}) },
  });

  itemResponse(res, toClientObject(channel));
}));

adminApiRouter.delete('/community/channels/:id', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Channel');
  const channel = await Channel.findById(req.params.id);
  if (!channel) throw notFound('Channel');

  channel.status = 'removed';
  await channel.save();

  // The channel is gone for everyone in the app (lists and direct links answer "not found"). People who have its live chat open are taken out
  // of it now, so nothing more is delivered to them.
  const members = await CommunityMembership.find({ channelId: channel._id, status: 'active' }).select('userId').lean();
  // Tell every connected app now, so the channel leaves their lists and anyone inside it is taken out at once (only the id is sent). This goes
  // first: the eviction below takes the members out of the channel's room.
  emitToAll('channel_removed', { channelId: String(channel._id) });
  for (const member of members) evictFromChannelRoom(channel._id, member.userId);

  await auditReq(req, {
    action: 'channel.remove',
    resourceType: 'Channel',
    resourceId: channel._id,
    outcome: 'success',
    metadata: { name: channel.name, createdBy: channel.createdBy ? String(channel.createdBy) : undefined, members: members.length },
  });

  res.json({ data: { id: String(channel._id), status: 'removed' } });
}));

adminApiRouter.get('/community/channels/:channelId/posts', requireAdminOrStaffAuth, requireScreen('channels', 'view'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.channelId)) throw notFound('Channel');
  const { page, skip, limit } = pageOptions(req.query);

  const filter = { channelId: req.params.channelId };
  const q = req.query.q || req.query.search;
  if (q) {
    const escaped = escapedRegex(q);
    filter.$or = [
      { title: new RegExp(escaped, 'i') },
      { body: new RegExp(escaped, 'i') },
    ];
  }

  const [posts, total] = await Promise.all([
    // Flagged posts first, so a moderator never has to page down to find them.
    ChannelPost.find(filter).sort({ flagged: -1, createdAt: -1, _id: -1 }).skip(skip).limit(limit)
      .populate({ path: 'authorId', select: 'name email avatarUrl' }),
    ChannelPost.countDocuments(filter),
  ]);

  listResponse(res, posts.map(toClientObject), total, page, limit);
}));

adminApiRouter.delete('/community/channels/:channelId/posts/:postId', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.channelId) || !mongoose.isValidObjectId(req.params.postId)) {
    throw notFound('Channel post');
  }
  const post = await ChannelPost.findOne({ _id: req.params.postId, channelId: req.params.channelId });
  if (!post) throw notFound('Channel post');

  await ChannelPost.findByIdAndDelete(post._id);
  await Channel.findByIdAndUpdate(req.params.channelId, { $inc: { postsCount: -1 } });

  await auditReq(req, {
    action: 'channel_post.remove',
    resourceType: 'ChannelPost',
    resourceId: post._id,
    outcome: 'success',
    metadata: { channelId: req.params.channelId, authorId: post.authorId },
  });

  res.json({ data: { id: String(post._id), removed: true } });
}));

adminApiRouter.patch('/community/posts/:id', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), validate(postModerateSchema), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Post');
  const post = await ChannelPost.findById(req.params.id);
  if (!post) throw notFound('Post');

  if (req.body.flagged !== undefined) post.flagged = req.body.flagged;
  await post.save();

  await auditReq(req, {
    action: 'channel_post.moderate',
    resourceType: 'ChannelPost',
    resourceId: post._id,
    outcome: 'success',
    metadata: { flagged: post.flagged },
  });

  itemResponse(res, toClientObject(post));
}));

adminApiRouter.delete('/community/posts/:id', requireAdminOrStaffAuth, requireScreen('channels', 'edit'), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw notFound('Post');
  const post = await ChannelPost.findById(req.params.id);
  if (!post) throw notFound('Post');

  await ChannelPost.findByIdAndDelete(post._id);
  if (post.channelId) {
    await Channel.findByIdAndUpdate(post.channelId, { $inc: { postsCount: -1 } });
  }

  await auditReq(req, {
    action: 'channel_post.remove',
    resourceType: 'ChannelPost',
    resourceId: post._id,
    outcome: 'success',
    metadata: { channelId: post.channelId, authorId: post.authorId },
  });

  res.status(204).send();
}));