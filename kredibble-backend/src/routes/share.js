import { Router } from 'express';
import mongoose from 'mongoose';
import { Opportunity } from '../models/Platform.js';
import { Ambassador, OpportunityEngagement } from '../models/AdminPortal.js';
import { publicOpportunityFilter } from '../lib/opportunity-visibility.js';
import { shareLinkLimiter } from '../lib/rate-limiters.js';
import { dailyVisitorId, isPreviewRequest, shareDestination } from '../lib/share-links.js';
import { asyncHandler } from '../utils/http.js';
import logger from '../lib/logger.js';

export const shareRouter = Router();

/** Records the click as a website view, credited to the ambassador when there is one. One person counts once a day for a listing. */
const recordClick = async (req, opportunity, ambassador) => {
  const visitorId = dailyVisitorId(req);
  const click = { opportunityId: opportunity._id, event: 'view', visitorId, ...(ambassador ? { ambassadorId: ambassador._id } : {}) };
  if (await OpportunityEngagement.exists(click)) return;
  await OpportunityEngagement.create({ ...click, source: 'website', referralCode: ambassador?.referralCode });
  await Opportunity.updateOne({ _id: opportunity._id }, { $inc: { 'views.website': 1 } });
};

/**
 * GOD-T118: a shared listing's link. Public by design: the people it is sent to have no account. It always forwards somewhere useful, so a
 * wrong code, a removed listing or a click that cannot be recorded never shows an error to the person who tapped the link.
 */
shareRouter.get('/:opportunityId', shareLinkLimiter, asyncHandler(async (req, res) => {
  const { opportunityId } = req.params;
  const opportunity = mongoose.isObjectIdOrHexString(opportunityId)
    ? await Opportunity.findOne({ _id: opportunityId, ...publicOpportunityFilter() }).select('applyUrl applicationUrl wordpressSync.wordpressId').lean()
    : null;
  // `?ref=a&ref=b` arrives as an array and `?ref[$ne]=` as an object; only plain text is a code.
  const code = typeof req.query.ref === 'string' ? req.query.ref.trim().toUpperCase() : '';
  const ambassador = opportunity && code ? await Ambassador.findOne({ referralCode: code }).select('referralCode').lean() : null;

  if (opportunity && !isPreviewRequest(req)) {
    try {
      await recordClick(req, opportunity, ambassador);
    } catch (error) {
      logger.error({ error: error.message, opportunityId }, 'A share link click could not be recorded');
    }
  }

  res.set('Cache-Control', 'no-store');
  res.redirect(302, shareDestination(opportunity, ambassador?.referralCode));
}));
