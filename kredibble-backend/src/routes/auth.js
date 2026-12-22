import crypto from 'node:crypto';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';

const DUMMY_HASH = '$2a$12$bRWsa/PC32qEk5cFCdQ/n.DrtmNZZeIr7Fc15SfH6SoezqktcAbCO';
import { Router } from 'express';
import { requireAuth, requireAdminOrStaffAuth, signToken, signAdminToken, setAdminCookie, clearAdminCookie, setAdminRefreshCookie, clearAdminRefreshCookie, generateRefreshToken, hashRefreshToken, isStaffAccount, STAFF_APP_SIGN_IN_MESSAGE } from '../middleware/auth.js';
import { resolveStaffRoles } from '../middleware/portal-auth.js';
import { validate } from '../middleware/validate.js';
import { googleSignInSchema, loginSchema, registerSchema, refreshSchema, forgotPasswordSchema,
resetPasswordSchema, changePasswordSchema, deleteAccountSchema } from '../schemas/auth.js';
import { acceptInviteSchema } from '../schemas/accounts.js';
import { ApiError, asyncHandler, itemResponse } from '../utils/http.js';
import { User, StaffMember, RefreshToken, hashRefreshToken as hashRefreshTokenUtil, EmailVerificationCode, PasswordResetCode } from '../models/User.js';
import { computeGrants, getEffectiveToggles } from '../lib/permissions.js';
import { SeekerProfile, HirerAccount } from '../models/Profiles.js';
import { Applicant, EventAttendee, CompanyVerification, VerificationDoc, Opportunity, GrantApplication } from '../models/Platform.js';
import { Channel, ChannelPost, ChannelPostReaction, ChannelPostResponse, CommunityMembership } from '../models/Community.js';
import { Testimonial, Beneficiary } from '../models/AdminPortal.js';
import { AccountInvite } from '../models/AdminPortal.js';
import { ensureAppBeneficiary } from '../lib/app-beneficiaries.js';
import { SavedItem } from '../models/User.js';
import { checkDateOfBirth } from '../lib/age.js';
import { verifyGoogleIdToken } from '../lib/google-auth.js';
import { profileCompletion } from '../lib/profile-completion.js';
import { createVerificationCode, hashVerificationCode, sendVerificationEmail, sendPasswordResetEmail } from '../lib/email.js';
import { env } from '../config/env.js';
import { AUDIT_ACTIONS, AUDIT_RESOURCE_TYPES, auditReq } from '../lib/audit.js';
import { registrationLimiter, passwordResetLimiter, authLimiter,
emailVerificationLimiter, forgotPasswordLimiter, forgotPasswordEmailLimiter, passwordResetAttemptLimiter,
reauthLimiter, strictLimiter } from '../lib/rate-limiters.js';
import { hashInviteToken, inviteTokensMatch } from '../lib/invite-tokens.js';
import logger from '../lib/logger.js';
import { deleteAccount, userDataFilters } from '../lib/account-deletion.js';
import { disconnectUserSockets } from '../socket.js';

export const authRouter = Router();

const isTest = process.env.NODE_ENV === 'test';
if (!isTest) {
  // SEC-024: routed through the shared factory so the brute-force counter is
  // shared across replicas in production, not per-process.
  authRouter.use(authLimiter);
}

const publicUser = (user) => {
  if (!user) return null;
  const userObj = user.toJSON ? user.toJSON() : user;
  const { passwordHash, googleId, _id, __v, refreshTokenHash, tokenVersion, emailNormalized, ...safeUser } = userObj;
  return { id: _id, ...safeUser };
};

/**
 * The account as the app sees it after sign-up, sign-in or "me": the user, their seeker or hirer profile, and how complete that profile is.
 * @param {import('mongoose').Document} user
 * @param {object | null} profile their SeekerProfile or HirerAccount
 */
export const sessionUser = (user, profile) => {
  const finalUser = user.toObject();
  finalUser[user.role] = profile;
  return { ...publicUser(finalUser), profileCompletion: profileCompletion(user, profile) };
};

/** First name, last name and full name from either the new sign-up (first + last) or an older app's single `name`. */
const namesFrom = (body) => {
  if (body.firstName && body.lastName) {
    return { firstName: body.firstName, lastName: body.lastName, name: `${body.firstName} ${body.lastName}` };
  }
  const name = String(body.name).trim();
  const [firstName, ...rest] = name.split(/\s+/);
  return { firstName, lastName: rest.join(' ') || undefined, name };
};

const PUBLIC_ROLES = ['seeker', 'hirer'];

/** SEC-147: what a suspended seeker or hirer is told when they try to sign in or refresh. */
const SUSPENDED_MESSAGE = 'This account is suspended. Contact the Global Opportunity Desk for help.';

/**
 * SEC-147: true when the admin suspended this seeker's or hirer's account (their profile's status).
 * @param {{ _id: unknown, role: string }} user
 * @returns {Promise<boolean>}
 */
const isSuspendedAppAccount = async (user) => {
  if (user.role === 'seeker') return Boolean(await SeekerProfile.exists({ userId: user._id, status: 'suspended' }));
  if (user.role === 'hirer') return Boolean(await HirerAccount.exists({ userId: user._id, status: 'suspended' }));
  return false;
};

/**
 * Normalize email: lowercase and trim
 * SEC-028: Email normalization to prevent case-variant duplicate accounts
 */
const normalizeEmail = (email) => String(email).trim().toLowerCase();

/** Mint a refresh token for this device and the access token to go with it. Saves `user`. */
const issueSession = async (user, req) => {
  const refreshToken = generateRefreshToken();
  const tokenHash = hashRefreshTokenUtil(refreshToken);
  user.refreshTokenHash = tokenHash;
  await user.save();
  await RefreshToken.create({
    userId: user._id,
    tokenHash,
    expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    deviceLabel: req.headers['user-agent'] || 'Unknown Device',
  });
  return { token: signToken(user), refreshToken };
};

/**
 * The seeker or hirer profile of a new account.
 * @param {import('mongoose').Document} user the saved account
 * @param {'seeker' | 'hirer'} role
 * @param {Record<string, any>} details the optional sign-up fields
 */
const createRoleProfile = async (user, role, details) => {
  let profile = null;
  if (role === 'seeker') {
    const seeker = new SeekerProfile({
      userId: user._id,
      profession: details.profession || 'Opportunity Seeker',
      university: details.university,
      country: details.country,
      city: details.city,
      phone: details.phone,
      technicalSkills: Array.isArray(details.technicalSkills)
        ? JSON.stringify(details.technicalSkills)
        : '[]',
    });
    await seeker.save();
    profile = seeker;
    // GOD-T3: the seeker appears in the admin Database as an "App registration". A failure here must not undo a valid
    // registration: it is logged, and migration 003 (run on every deploy, idempotent) creates the missing record.
    try {
      await ensureAppBeneficiary(user, seeker);
    } catch (error) {
      logger.error({ err: error, userId: String(user._id) }, 'Could not add the new seeker to the Database; migration 003 will add it');
    }
  } else if (role === 'hirer') {
    const hirer = new HirerAccount({
      userId: user._id,
      companyName: details.companyName || user.name,
      industry: details.industry || 'Not specified',
      location: details.location || 'Not specified',
      website: details.website,
      companySize: details.companySize,
      companyEmail: details.companyEmail || user.email,
      recruiterName: user.name,
      recruiterRole: details.recruiterRole,
      recruiterEmail: user.email,
      recruiterPhone: details.recruiterPhone,
      recruiterLinkedin: details.recruiterLinkedin,
    });
    await hirer.save();
    profile = hirer;
  }
  return profile;
};

authRouter.post(
  '/register',
  registrationLimiter,
  validate(registerSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const { firstName, lastName, name } = namesFrom(req.body);
    const role = PUBLIC_ROLES.includes(req.body.role) ? req.body.role : 'seeker';

    // SEC-028: Normalize email for case-insensitive uniqueness
    const normalizedEmail = normalizeEmail(email);

    const existing = await User.findOne({ emailNormalized: normalizedEmail });
    if (existing) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.REGISTER,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { reason: 'email_exists', email },
      });
      throw new ApiError(409, 'User already exists');
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const user = new User({
      name,
      firstName,
      lastName,
      // The schema has already checked the date and the minimum age.
      dateOfBirth: req.body.dateOfBirth ? checkDateOfBirth(req.body.dateOfBirth).date : undefined,
      gender: req.body.gender,
      email,
      emailNormalized: normalizedEmail,
      role,
      passwordHash,
    });

    await user.save();

    const profile = await createRoleProfile(user, role, req.body);

    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshTokenUtil(refreshToken);
    user.refreshTokenHash = tokenHash;
    await user.save();
    await RefreshToken.create({
      userId: user._id,
      tokenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      deviceLabel: req.headers['user-agent'] || 'Unknown Device'
    });

    await auditReq(req, {
      action: AUDIT_ACTIONS.REGISTER,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { role },
    });

    res.status(201).json({
      data: { user: sessionUser(user, profile), token: signToken(user), refreshToken },
    });
  }),
);

// "Continue with Google": signs in the account for a verified Google token, or makes one. A first-time person gets
// `needsDetails` back (Google does not say whether they are hiring or how old they are) and sends the same token again with
// both. Creating an account counts against the sign-up limit; signing in does not.
authRouter.post(
  '/google',
  validate(googleSignInSchema),
  (req, res, next) => (req.body.role ? registrationLimiter(req, res, next) : next()),
  asyncHandler(async (req, res) => {
    const google = await verifyGoogleIdToken(req.body.idToken);
    const refuse = async (status, message, reason, userId) => {
      await auditReq(req, {
        action: AUDIT_ACTIONS.LOGIN_FAILURE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: userId,
        outcome: 'failure',
        metadata: { reason, provider: 'google' },
      });
      throw new ApiError(status, message);
    };

    let user = await User.findOne({ googleId: google.googleId }).select('+googleId +refreshTokenHash');
    if (!user) user = await User.findOne({ emailNormalized: google.email }).select('+googleId +refreshTokenHash');

    if (user) {
      // Staff sign in to the dashboard with their password (SEC-161), never to the app.
      if (user.role === 'admin' || (await StaffMember.exists({ userId: user._id }))) {
        await refuse(403, STAFF_APP_SIGN_IN_MESSAGE, 'staff_account_app_sign_in', user._id);
      }
      if (!PUBLIC_ROLES.includes(user.role)) await refuse(401, 'Google sign-in failed. Please try again.', 'user_not_found', user._id);
      if (await isSuspendedAppAccount(user)) await refuse(403, SUSPENDED_MESSAGE, 'account_suspended', user._id);

      if (user.googleId !== google.googleId) {
        // First Google sign-in to an account made with a password.
        if (user.googleId || !google.authoritative) {
          await refuse(409, 'An account with this email already exists. Sign in with your email and password.', 'google_not_linked', user._id);
        }
        // Sign-up does not prove an email address belongs to whoever typed it. If it was never verified, someone else may
        // have made this account to wait for its owner, so their password and sessions end here.
        if (!user.emailVerified) {
          user.passwordHash = undefined;
          await revokeAllSessions(user);
        }
        user.googleId = google.googleId;
        user.emailVerified = true;
      }
    } else {
      const { role, dateOfBirth } = req.body;
      if (!role || !dateOfBirth) {
        return itemResponse(res, {
          needsDetails: true,
          profile: { email: google.email, firstName: google.firstName, lastName: google.lastName },
        });
      }
      const checked = checkDateOfBirth(dateOfBirth);
      if (!checked.ok) throw new ApiError(400, checked.message);

      const name = [google.firstName, google.lastName].filter(Boolean).join(' ') || google.email.split('@')[0];
      user = await User.create({
        name,
        firstName: google.firstName || name,
        lastName: google.lastName || undefined,
        dateOfBirth: checked.date,
        email: google.email,
        emailNormalized: google.email,
        emailVerified: true,
        role,
        googleId: google.googleId,
      });
      await createRoleProfile(user, role, {});
      await auditReq(req, {
        action: AUDIT_ACTIONS.REGISTER,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'success',
        metadata: { role, provider: 'google' },
      });
    }

    const { token, refreshToken } = await issueSession(user, req);
    const profile = user.role === 'hirer'
      ? await HirerAccount.findOne({ userId: user._id })
      : await SeekerProfile.findOne({ userId: user._id });
    await auditReq(req, {
      action: AUDIT_ACTIONS.LOGIN_SUCCESS,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { role: user.role, provider: 'google' },
    });
    return itemResponse(res, { user: sessionUser(user, profile), token, refreshToken });
  }),
);

authRouter.post(
  '/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // SEC-028: Normalize email for case-insensitive lookup
    const normalizedEmail = normalizeEmail(email);

    const user = await User.findOne({ emailNormalized: normalizedEmail }).select('+refreshTokenHash');
      
      // SEC-051: Always run bcrypt to prevent timing attacks for unknown emails
      const hashToCompare = user?.passwordHash || DUMMY_HASH;
      const valid = await bcrypt.compare(password, hashToCompare);

      // SEC-065: an erased account (role 'deleted') is treated as unknown, even if
      // a failed purge left its password hash behind.
      if (!user?.passwordHash || user.role === 'deleted') {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          outcome: 'failure',
          metadata: { reason: 'user_not_found', email },
        });
        throw new ApiError(401, 'Invalid email or password');
      }

      if (!valid) {
        // SEC-025: Increment failed login attempts with progressive backoff
        const maxAttempts = 5;
        const baseLockoutMinutes = 15;
        
        user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
        user.lastFailedLogin = new Date();
        
        if (user.failedLoginAttempts >= maxAttempts) {
          const lockoutMinutes = baseLockoutMinutes * Math.pow(2, user.failedLoginAttempts - maxAttempts);
          user.lockUntil = new Date(Date.now() + lockoutMinutes * 60 * 1000);
          
          await user.save();
  
          await auditReq(req, {
            action: AUDIT_ACTIONS.LOGIN_FAILURE,
            resourceType: AUDIT_RESOURCE_TYPES.USER,
            resourceId: user._id,
            outcome: 'failure',
            metadata: { 
              reason: 'account_locked', 
              failedAttempts: user.failedLoginAttempts,
              lockoutMinutes,
            },
          });
        } else {
          await user.save();
          
          await auditReq(req, {
            action: AUDIT_ACTIONS.LOGIN_FAILURE,
            resourceType: AUDIT_RESOURCE_TYPES.USER,
            resourceId: user._id,
            outcome: 'failure',
            metadata: { 
              reason: 'invalid_password', 
              email, 
              failedAttempts: user.failedLoginAttempts,
              remainingAttempts: maxAttempts - user.failedLoginAttempts,
            },
          });
        }
        
        // SEC-051: Generic error message, no attempt count leaked
        throw new ApiError(401, 'Invalid email or password');
      }

      // SEC-025: Check for account lockout due to failed attempts (only evaluated for valid password)
      if (user.lockUntil && user.lockUntil > new Date()) {
        const remainingMinutes = Math.ceil((user.lockUntil - new Date()) / 60000);
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'account_locked', lockoutMinutes: remainingMinutes },
        });
        throw new ApiError(429, `Account temporarily locked. Try again in ${remainingMinutes} minute(s).`);
      }

    // BE-028: invited/deactivated staff cannot sign in, even with a valid
    // password. Users without a staff record (app users, CLI root admin)
    // are unaffected. Generic message preserves the SEC-051 oracle guard.
    if (user.role === 'admin') {
      const staff = await StaffMember.findOne({ userId: user._id }).select('status').lean();
      if (staff && staff.status !== 'active') {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'staff_inactive', status: staff.status },
        });
        throw new ApiError(401, 'Invalid email or password');
      }
      // SEC-161: an active staffer signs in to the admin dashboard, where their staff roles decide what they may do.
      // An app token would carry role admin, which the general routes read as full admin. Only someone who knew the
      // password gets here, so saying why tells a guesser nothing (as SEC-147 does for suspended accounts).
      if (staff) {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'staff_account_app_sign_in' },
        });
        const error = new ApiError(403, STAFF_APP_SIGN_IN_MESSAGE);
        error.code = 'STAFF_ACCOUNT';
        throw error;
      }
    }

    // SEC-025: Reset failed login attempts on successful login
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastFailedLogin = null;

    let profile = null;
    if (user.role === 'seeker') profile = await SeekerProfile.findOne({ userId: user._id });
    if (user.role === 'hirer') profile = await HirerAccount.findOne({ userId: user._id });

    // SEC-147: an account suspended from the admin can't sign in. Only a caller who knew the password gets this
    // far, so saying why (instead of SEC-051's generic message) tells someone guessing nothing new.
    if (profile?.status === 'suspended') {
      await auditReq(req, {
        action: AUDIT_ACTIONS.LOGIN_FAILURE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'failure',
        metadata: { reason: 'account_suspended', role: user.role },
      });
      throw new ApiError(403, SUSPENDED_MESSAGE);
    }

    const { token, refreshToken } = await issueSession(user, req);

    await auditReq(req, {
      action: AUDIT_ACTIONS.LOGIN_SUCCESS,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { role: user.role },
    });

    res.json({
      data: { user: sessionUser(user, profile), token, refreshToken },
    });
  }),
);

/** SEC-053: a token that was already replaced or revoked came back, so it may be stolen: ends every session of the account. */
const rejectReusedRefreshToken = async (req, userId) => {
  await RefreshToken.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: new Date() } });
  await auditReq(req, {
    action: AUDIT_ACTIONS.REFRESH_TOKEN,
    resourceType: AUDIT_RESOURCE_TYPES.USER,
    resourceId: userId,
    outcome: 'failure',
    metadata: { reason: 'token_reused_revoked_family' },
  });
  throw new ApiError(401, 'Refresh token revoked, please login again');
};

/**
 * SEC-164: the replacement of a token that is used again, when nobody has used that replacement yet; otherwise null. That is what a lost
 * reply looks like: the phone asked for a new session, never received it, and still has the old token. It is accepted once per token.
 *
 * A thief with the old token could take that one retry, but it discards the replacement, so when the owner's phone uses the replacement
 * it did receive, that counts as reuse and ends every session, the thief's included.
 */
const findUnusedReplacement = (tokenDoc) => (tokenDoc.replacedBy && !tokenDoc.retriedAt
  ? RefreshToken.findOne({ tokenHash: tokenDoc.replacedBy, userId: tokenDoc.userId._id, revokedAt: null, replacedBy: null })
  : null);

// SEC-009: rotate refresh token
authRouter.post(
    '/refresh',
    validate(refreshSchema),
    asyncHandler(async (req, res) => {
      const { refreshToken } = req.body;
      const tokenHash = hashRefreshTokenUtil(refreshToken);

      const tokenDoc = await RefreshToken.findOne({ tokenHash }).populate('userId');
      if (!tokenDoc) {
        await auditReq(req, {
          action: AUDIT_ACTIONS.REFRESH_TOKEN,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          outcome: 'failure',
          metadata: { reason: 'invalid_token' },
        });
        throw new ApiError(401, 'Invalid refresh token');
      }

      // SEC-065: a deleted or missing account can't be refreshed back into a session.
      if (!tokenDoc.userId || tokenDoc.userId.role === 'deleted') {
        await auditReq(req, {
          action: AUDIT_ACTIONS.REFRESH_TOKEN,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: tokenDoc.userId?._id,
          outcome: 'failure',
          metadata: { reason: 'account_deleted_or_missing' },
        });
        throw new ApiError(401, 'Invalid refresh token');
      }

      // Reuse detection (token is already replaced/revoked)
      const wasUsedBefore = Boolean(tokenDoc.revokedAt || tokenDoc.replacedBy);
      const lostReplacement = wasUsedBefore ? await findUnusedReplacement(tokenDoc) : null;
      if (wasUsedBefore && !lostReplacement) await rejectReusedRefreshToken(req, tokenDoc.userId._id);

      if (tokenDoc.expiresAt < new Date()) {
        throw new ApiError(401, 'Refresh token expired');
      }

      const user = tokenDoc.userId;

      // SEC-147: suspending deletes the account's refresh tokens; this also covers one rotated in the same moment.
      if (await isSuspendedAppAccount(user)) {
        await auditReq(req, {
          action: AUDIT_ACTIONS.REFRESH_TOKEN,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'account_suspended' },
        });
        throw new ApiError(403, SUSPENDED_MESSAGE);
      }

      // SEC-161: a staff account never gets an app token here either: not from an app session that began before the
      // sign-in refused staff, nor from the admin session's own refresh token (same collection) posted to this route.
      // The token is left as it is, so posting the admin refresh token here does not sign the dashboard out.
      if (await isStaffAccount(user._id, user.role)) {
        await auditReq(req, {
          action: AUDIT_ACTIONS.REFRESH_TOKEN,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'staff_account_app_refresh' },
        });
        throw new ApiError(401, 'Invalid refresh token');
      }

      if (lostReplacement) {
        // Discards the replacement only if it is still unused, so it and the retry can never both continue.
        const { modifiedCount } = await RefreshToken.updateOne(
          { _id: lostReplacement._id, revokedAt: null, replacedBy: null },
          { $set: { revokedAt: new Date() } },
        );
        if (modifiedCount === 0) await rejectReusedRefreshToken(req, user._id);
        tokenDoc.retriedAt = new Date();
      }

      // Rotate: generate new refresh token
      const newRefreshToken = generateRefreshToken();
      const newTokenHash = hashRefreshTokenUtil(newRefreshToken);
      
      tokenDoc.revokedAt = new Date();
      tokenDoc.replacedBy = newTokenHash;
      await tokenDoc.save();
      
      user.refreshTokenHash = newTokenHash;
      await user.save();
      
      await RefreshToken.create({
        userId: user._id,
        tokenHash: newTokenHash,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days TTL
        deviceLabel: req.headers['user-agent'] || 'Unknown Device'
      });
  
      await auditReq(req, {
        action: AUDIT_ACTIONS.REFRESH_TOKEN,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'success',
        metadata: { role: user.role, ...(lostReplacement ? { retriedAfterLostReply: true } : {}) },
      });
  
      res.json({ data: { token: signToken(user), refreshToken: newRefreshToken } });
    }),
  );

  // Admin login — sets httpOnly cookie, returns user only (no token in body)
authRouter.post(
  '/admin/login',
  validate(loginSchema),
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    // SEC-028: Normalize email for case-insensitive lookup
    const normalizedEmail = normalizeEmail(email);

    const user = await User.findOne({ emailNormalized: normalizedEmail });
      
      // SEC-051: Always run bcrypt to prevent timing attacks for unknown emails
      const hashToCompare = user?.passwordHash || DUMMY_HASH;
      const valid = await bcrypt.compare(password, hashToCompare);

      if (!user?.passwordHash || user.role !== 'admin') {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          outcome: 'failure',
          metadata: { reason: 'not_admin_or_not_found', email },
        });
        throw new ApiError(401, 'Invalid admin credentials');
      }

      if (!valid) {
        // SEC-025: Increment failed login attempts with progressive backoff
        const maxAttempts = 5;
        const baseLockoutMinutes = 15;
        
        user.failedLoginAttempts = (user.failedLoginAttempts || 0) + 1;
        user.lastFailedLogin = new Date();
        
        if (user.failedLoginAttempts >= maxAttempts) {
          const lockoutMinutes = baseLockoutMinutes * Math.pow(2, user.failedLoginAttempts - maxAttempts);
          user.lockUntil = new Date(Date.now() + lockoutMinutes * 60 * 1000);
          
          await user.save();
  
          await auditReq(req, {
            action: AUDIT_ACTIONS.LOGIN_FAILURE,
            resourceType: AUDIT_RESOURCE_TYPES.USER,
            resourceId: user._id,
            outcome: 'failure',
            metadata: { 
              reason: 'account_locked', 
              failedAttempts: user.failedLoginAttempts,
              lockoutMinutes,
            },
          });
        } else {
          await user.save();
          
          await auditReq(req, {
            action: AUDIT_ACTIONS.LOGIN_FAILURE,
            resourceType: AUDIT_RESOURCE_TYPES.USER,
            resourceId: user._id,
            outcome: 'failure',
            metadata: { reason: 'invalid_password', email },
          });
        }
        
        throw new ApiError(401, 'Invalid admin credentials');
      }

      // SEC-025: Check for account lockout due to failed attempts (only evaluated for valid password)
      if (user.lockUntil && user.lockUntil > new Date()) {
        const remainingMinutes = Math.ceil((user.lockUntil - new Date()) / 60000);
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'account_locked', lockoutMinutes: remainingMinutes },
        });
        throw new ApiError(429, `Account temporarily locked. Try again in ${remainingMinutes} minute(s).`);
      }

    // Reset failed login attempts on successful login
    if (user.failedLoginAttempts > 0) {
      user.failedLoginAttempts = 0;
      user.lockUntil = null;
    }

    // BE-028: invited/deactivated staff cannot start an admin session, even
    // with a valid password. Generic message, same as a bad password.
    {
      const staff = await StaffMember.findOne({ userId: user._id }).select('status').lean();
      if (staff && staff.status !== 'active') {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGIN_FAILURE,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: user._id,
          outcome: 'failure',
          metadata: { reason: 'staff_inactive', status: staff.status },
        });
        throw new ApiError(401, 'Invalid admin credentials');
      }
    }

    const adminToken = signAdminToken(user);
    setAdminCookie(res, adminToken);

    // Issue refresh token for admin (stored in httpOnly cookie)
    const refreshToken = generateRefreshToken();
    const tokenHash = hashRefreshToken(refreshToken);
    user.refreshTokenHash = tokenHash;
    await user.save();
    await RefreshToken.create({
      userId: user._id,
      tokenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      deviceLabel: req.headers['user-agent'] || 'Unknown Device'
    });

    // Set refresh token as httpOnly cookie (path-scoped to /auth/admin)
    setAdminRefreshCookie(res, refreshToken);

    await auditReq(req, {
      action: AUDIT_ACTIONS.LOGIN_SUCCESS,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { role: 'admin', isAdminLogin: true },
    });

    res.json({ data: { user: publicUser(user) } });
  }),
);

// Admin logout — clears cookies, revokes refresh token
authRouter.post(
  '/admin/logout',
  asyncHandler(async (req, res) => {
    clearAdminCookie(res);
    clearAdminRefreshCookie(res);
    // Revoke refresh token from cookie
    const refreshToken = req.cookies?.kredibble_admin_refresh;
    if (refreshToken) {
      const tokenHash = hashRefreshToken(refreshToken);
      await RefreshToken.findOneAndUpdate(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
    }

    await auditReq(req, {
      action: AUDIT_ACTIONS.LOGOUT,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      outcome: 'success',
      metadata: { isAdminLogout: true },
    });

    res.json({ data: { message: 'Logged out' } });
  }),
);

// SEC-099: User logout — revokes the refresh token (idempotent, 204)
authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const { refreshToken, pushToken } = req.body || {};
    let signedOutUserId = null;
    if (typeof refreshToken === 'string' && refreshToken.trim()) {
      const tokenHash = hashRefreshTokenUtil(refreshToken.trim());
      const revoked = await RefreshToken.findOneAndUpdate(
        { tokenHash, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      signedOutUserId = revoked?.userId ?? null;
    }

    const header = req.get('authorization');
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    let accessPayload = null;
    if (token) {
      try {
        accessPayload = jwt.verify(token, env.jwtSecret);
      } catch {
        // An expired access token is normal at logout; the refresh token identifies the user.
      }
    }
    signedOutUserId ??= accessPayload?.sub ?? null;

    // SEC-138: stop pushing to the phone being signed out. The app sends its own
    // token so another phone on the same account keeps it; older apps send none,
    // and then the account's token is cleared (that phone re-registers on its next launch).
    if (signedOutUserId && mongoose.isValidObjectId(signedOutUserId)) {
      const tokenFilter = typeof pushToken === 'string' && pushToken.trim() ? { pushToken: pushToken.trim() } : {};
      await User.updateOne(
        { _id: signedOutUserId, ...tokenFilter },
        { $unset: { pushToken: '', pushPlatform: '' }, $set: { pushTokenUpdatedAt: new Date() } },
      );
    }

    if (accessPayload) {
      try {
        await auditReq(req, {
          action: AUDIT_ACTIONS.LOGOUT,
          resourceType: AUDIT_RESOURCE_TYPES.USER,
          resourceId: accessPayload.sub,
          outcome: 'success',
          metadata: { isUserLogout: true },
        });
      } catch {
        // Logout still succeeds when the audit write fails.
      }
    }

    res.status(204).end();
  }),
);

// Admin refresh — rotates refresh token from cookie, sets new cookies
authRouter.post(
  '/admin/refresh',
  asyncHandler(async (req, res) => {
    const refreshToken = req.cookies?.kredibble_admin_refresh;
    if (!refreshToken) {
      return res.status(401).json({ error: { message: 'Refresh token required' } });
    }
    const tokenHash = hashRefreshToken(refreshToken);

    const tokenDoc = await RefreshToken.findOne({ tokenHash }).populate('userId');
    if (!tokenDoc) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.REFRESH_TOKEN,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { reason: 'invalid_token', isAdminRefresh: true },
      });
      clearAdminCookie(res);
      clearAdminRefreshCookie(res);
      return res.status(401).json({ error: { message: 'Invalid refresh token' } });
    }

    // Reuse detection
    if (tokenDoc.revokedAt || tokenDoc.replacedBy) {
      await RefreshToken.updateMany(
        { userId: tokenDoc.userId._id, revokedAt: null },
        { $set: { revokedAt: new Date() } }
      );
      
      await auditReq(req, {
        action: AUDIT_ACTIONS.REFRESH_TOKEN,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: tokenDoc.userId._id,
        outcome: 'failure',
        metadata: { reason: 'token_reused_revoked_family', isAdminRefresh: true },
      });
      clearAdminCookie(res);
      clearAdminRefreshCookie(res);
      return res.status(401).json({ error: { message: 'Refresh token revoked, please login again' } });
    }

    if (tokenDoc.expiresAt < new Date()) {
      clearAdminCookie(res);
      clearAdminRefreshCookie(res);
      return res.status(401).json({ error: { message: 'Refresh token expired' } });
    }

    const user = tokenDoc.userId;
    if (!user || user.role !== 'admin' || user.role === 'deleted') {
      clearAdminCookie(res);
      clearAdminRefreshCookie(res);
      return res.status(401).json({ error: { message: 'Invalid admin session' } });
    }

    // Rotate: generate new tokens
    const adminToken = signAdminToken(user);
    const newRefreshToken = generateRefreshToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);
    
    tokenDoc.revokedAt = new Date();
    tokenDoc.replacedBy = newTokenHash;
    await tokenDoc.save();
    
    user.refreshTokenHash = newTokenHash;
    await user.save();
    
    await RefreshToken.create({
      userId: user._id,
      tokenHash: newTokenHash,
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      deviceLabel: req.headers['user-agent'] || 'Unknown Device'
    });

    // Set new cookies
    setAdminCookie(res, adminToken);
    setAdminRefreshCookie(res, newRefreshToken);

    await auditReq(req, {
      action: AUDIT_ACTIONS.REFRESH_TOKEN,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { role: 'admin', isAdminRefresh: true },
    });

    res.json({ data: { user: publicUser(user) } });
  }),
);

// Admin session check — validates admin cookie and returns user
authRouter.get(
  '/admin/me',
  requireAdminOrStaffAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.auth.sub).select('-passwordHash -refreshTokenHash -tokenVersion').lean();
    if (!user || user.role === 'deleted') {
      return res.status(401).json({ error: { message: 'Invalid admin session' } });
    }

    // SEC-131: the same roles the guards enforce, so the UI never shows a
    // screen the API refuses. A suspended or invited staffer has none.
    const { roles, staff } = await resolveStaffRoles(req);
    if (roles.length === 0) {
      return res.status(401).json({ error: { message: 'Invalid admin session' } });
    }

    const toggles = await getEffectiveToggles();
    const screens = computeGrants(roles, toggles);

    res.json({
      data: {
        ...publicUser(user),
        staff: staff
          ? {
              id: staff._id.toString(),
              name: staff.name,
              email: staff.email,
              roles,
              status: staff.status,
            }
          : null,
        roles,
        screens,
      },
    });
  }),
);

// Email verification — send code
authRouter.post(
  '/verification-code/send',
  passwordResetLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new ApiError(400, 'A valid email is required');

    // SEC-028: Use normalized email for consistency
    const normalizedEmail = normalizeEmail(email);

    const code = createVerificationCode();
    await EmailVerificationCode.deleteMany({ email: normalizedEmail });
    await EmailVerificationCode.create({
      email: normalizedEmail,
      codeHash: hashVerificationCode(code),
      expiresAt: new Date(Date.now() + env.emailVerificationCodeTtlMinutes * 60 * 1000),
    });
    await sendVerificationEmail(normalizedEmail, code);

    await auditReq(req, {
      action: AUDIT_ACTIONS.EMAIL_VERIFY,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      outcome: 'success',
      metadata: { step: 'send_code', email: normalizedEmail },
    });

    res.status(202).json({ data: { email, expiresInMinutes: env.emailVerificationCodeTtlMinutes } });
  }),
);

// Email verification — verify code
authRouter.post(
  '/verification-code/verify',
  emailVerificationLimiter,
  asyncHandler(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    const code = String(req.body.code || '');
    const normalizedEmail = normalizeEmail(email);
    
    const record = await EmailVerificationCode.findOneAndUpdate(
      { email: normalizedEmail, expiresAt: { $gt: new Date() } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after', sort: { createdAt: -1 } }
    );
    
    if (!record) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.EMAIL_VERIFY,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { step: 'verify_code', reason: 'not_found_or_expired', email: normalizedEmail },
      });
      throw new ApiError(400, 'Invalid or expired verification code');
    }
    
    if (record.attempts > 5) {
      await EmailVerificationCode.deleteOne({ _id: record._id });
      throw new ApiError(400, 'Too many failed attempts. Please request a new code.');
    }
    
    if (record.codeHash !== hashVerificationCode(code)) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.EMAIL_VERIFY,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { step: 'verify_code', reason: 'invalid_code', email: normalizedEmail, attempts: record.attempts },
      });
      throw new ApiError(400, 'Invalid verification code');
    }
    
    await User.updateOne({ emailNormalized: normalizedEmail }, { emailVerified: true });
    await EmailVerificationCode.deleteMany({ email: normalizedEmail });

    await auditReq(req, {
      action: AUDIT_ACTIONS.EMAIL_VERIFY,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      outcome: 'success',
      metadata: { step: 'verify_code', email: normalizedEmail },
    });

    itemResponse(res, { email: normalizedEmail, verified: true });
  }),
);

const NO_PASSWORD_MESSAGE = 'Your account has no password yet. Sign out, tap "Forgot password?" to set one, then try again.';
const PASSWORD_RESET_TTL_MINUTES = 10;
const PASSWORD_RESET_MAX_ATTEMPTS = 5;

/**
 * Sign out every device: access tokens fail the tokenVersion check and refresh
 * tokens are gone. The caller saves `user`.
 */
export const revokeAllSessions = async (user) => {
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  user.refreshTokenHash = null;
  await RefreshToken.deleteMany({ userId: user._id });
  disconnectUserSockets(user._id);
};

/** Constant-time comparison of two hex digests. */
const hashesMatch = (a, b) => {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && crypto.timingSafeEqual(left, right);
};

// SEC-083: request a reset code. Always 202 with the same body, so the response
// never reveals whether the email is registered. Admin accounts are recovered
// with scripts/create-admin.js, not by email.
authRouter.post(
  '/password/forgot',
  forgotPasswordLimiter,
  forgotPasswordEmailLimiter,
  validate(forgotPasswordSchema),
  asyncHandler(async (req, res) => {
    const user = await User.findOne({
      emailNormalized: normalizeEmail(req.body.email),
      role: { $in: PUBLIC_ROLES },
    });

    if (user) {
      const code = createVerificationCode();
      await PasswordResetCode.deleteMany({ userId: user._id });
      await PasswordResetCode.create({
        userId: user._id,
        codeHash: hashVerificationCode(code),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MINUTES * 60 * 1000),
      });
      // Not awaited: a slower response for registered emails would reveal which ones exist.
      sendPasswordResetEmail(user.email, code, PASSWORD_RESET_TTL_MINUTES).catch((error) => {
        logger.error({ err: error.message, userId: String(user._id) }, 'Password reset email failed');
      });
    }

    await auditReq(req, {
      action: AUDIT_ACTIONS.PASSWORD_RESET_REQUEST,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user?._id,
      outcome: user ? 'success' : 'failure',
      metadata: user ? {} : { reason: 'unknown_email' },
    });

    res.status(202).json({
      data: {
        message: 'If that email is registered, a reset code is on its way.',
        expiresInMinutes: PASSWORD_RESET_TTL_MINUTES,
      },
    });
  }),
);

// SEC-083: set a new password with the emailed code. Every failure gives the
// same message, including the attempt cap, so it can't be used to find accounts.
authRouter.post(
  '/password/reset',
  passwordResetAttemptLimiter,
  validate(resetPasswordSchema),
  asyncHandler(async (req, res) => {
    const { code, newPassword } = req.body;
    const invalidCode = () => new ApiError(400, 'Invalid or expired reset code');

    const user = await User.findOne({
      emailNormalized: normalizeEmail(req.body.email),
      role: { $in: PUBLIC_ROLES },
    });
    if (!user) throw invalidCode();

    const record = await PasswordResetCode.findOneAndUpdate(
      { userId: user._id, expiresAt: { $gt: new Date() } },
      { $inc: { attempts: 1 } },
      { returnDocument: 'after', sort: { createdAt: -1 } },
    );
    if (!record) throw invalidCode();

    if (record.attempts > PASSWORD_RESET_MAX_ATTEMPTS) {
      await PasswordResetCode.deleteMany({ userId: user._id });
      await auditReq(req, {
        action: AUDIT_ACTIONS.PASSWORD_RESET,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'failure',
        metadata: { reason: 'attempt_cap' },
      });
      throw invalidCode();
    }

    if (!hashesMatch(record.codeHash, hashVerificationCode(code))) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.PASSWORD_RESET,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'failure',
        metadata: { reason: 'invalid_code', attempts: record.attempts },
      });
      throw invalidCode();
    }

    // Consume the code before changing anything: of two requests racing with the
    // same code, only the one that deletes it goes on.
    const { deletedCount } = await PasswordResetCode.deleteOne({ _id: record._id });
    if (deletedCount !== 1) throw invalidCode();

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastFailedLogin = null;
    await revokeAllSessions(user);
    await user.save();

    await auditReq(req, {
      action: AUDIT_ACTIONS.PASSWORD_RESET,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
    });

    itemResponse(res, { message: 'Password updated. Sign in with your new password.' });
  }),
);

// BE-028: accept a team invite. Public + strictly rate limited (token
// guessing). Every failure gives the same message so the endpoint cannot be
// used to find accounts or probe tokens. The only place a team password is
// ever received.
authRouter.post(
  '/accept-invite',
  strictLimiter,
  validate(acceptInviteSchema),
  asyncHandler(async (req, res) => {
    const invalidInvite = () => new ApiError(400, 'Invalid or expired invite');
    const { token, password } = req.body;

    const invite = await AccountInvite.findOneAndUpdate(
      { tokenHash: hashInviteToken(token), usedAt: null, expiresAt: { $gt: new Date() } },
      { usedAt: new Date() },
      { new: true },
    ).select('+tokenHash');
    // Constant-time check on top of the indexed hash lookup, so a hash
    // collision or partial-match row can never be consumed by guessing.
    if (!invite || !inviteTokensMatch(hashInviteToken(token), invite.tokenHash)) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.ACCOUNT_ACTIVATE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { reason: 'invalid_token' },
      });
      throw invalidInvite();
    }

    const staff = await StaffMember.findById(invite.staffId);
    if (!staff || staff.status !== 'invited') {
      await auditReq(req, {
        action: AUDIT_ACTIONS.ACCOUNT_ACTIVATE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        outcome: 'failure',
        metadata: { reason: 'not_invited' },
      });
      throw invalidInvite();
    }

    const user = await User.findById(staff.userId);
    if (!user || user.role === 'deleted') throw invalidInvite();

    user.passwordHash = await bcrypt.hash(password, 12);
    user.emailVerified = true;
    user.failedLoginAttempts = 0;
    user.lockUntil = null;
    user.lastFailedLogin = null;
    await revokeAllSessions(user);
    await user.save();

    staff.status = 'active';
    await staff.save();

    await auditReq(req, {
      action: AUDIT_ACTIONS.ACCOUNT_ACTIVATE,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
      metadata: { staffId: String(staff._id) },
    });

    itemResponse(res, { active: true, email: user.email });
  }),
);

// SEC-084: change the password while signed in. Signs out every other device and
// hands this one a fresh session. A wrong current password is 400, not 401: the
// mobile client reads 401 as an expired session and signs the user out.
authRouter.post(
  '/password',
  requireAuth,
  reauthLimiter,
  validate(changePasswordSchema),
  asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.auth.sub);
    if (!user) throw new ApiError(404, 'User not found');
    if (!user.passwordHash) throw new ApiError(400, NO_PASSWORD_MESSAGE);

    if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.PASSWORD_CHANGE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: user._id,
        outcome: 'failure',
        metadata: { reason: 'invalid_current_password' },
      });
      throw new ApiError(400, 'Current password is incorrect');
    }
    if (await bcrypt.compare(newPassword, user.passwordHash)) {
      throw new ApiError(400, 'New password must be different from the current one');
    }

    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await revokeAllSessions(user);
    const session = await issueSession(user, req);

    await auditReq(req, {
      action: AUDIT_ACTIONS.PASSWORD_CHANGE,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: user._id,
      outcome: 'success',
    });

    itemResponse(res, session);
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.auth.sub);
    if (!user) throw new ApiError(404, 'User not found');

    let profile = null;
    if (user.role === 'seeker') profile = await SeekerProfile.findOne({ userId: user._id });
    if (user.role === 'hirer') profile = await HirerAccount.findOne({ userId: user._id });

    itemResponse(res, sessionUser(user, profile));
  }),
);

// SEC-029: GDPR/CCPA Data Export
// Returns a JSON archive of the user's data. Grant applications and reports
// store no user id, so they aren't included yet (SEC-060).
authRouter.get(
  '/me/export',
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.auth.sub;
    const user = await User.findById(userId);
    if (!user) throw new ApiError(404, 'User not found');

    const where = await userDataFilters(user);
    const [
      seekerProfile, hirerAccount, applications, grantApplications, eventBookings, companyVerifications, verificationDocs,
      savedItems, channelMemberships, communityPosts, channels, opportunities, testimonials, sessions, databaseRecords,
      postResponses, postReactions,
    ] = await Promise.all([
      SeekerProfile.findOne(where.seekerProfile).lean(),
      HirerAccount.findOne(where.hirerAccount).lean(),
      Applicant.find(where.applications).lean(),
      GrantApplication.find(where.grantApplications).lean(),
      EventAttendee.find(where.eventBookings).lean(),
      CompanyVerification.find(where.companyVerifications).lean(),
      VerificationDoc.find(where.verificationDocs).lean(),
      SavedItem.find(where.savedItems).lean(),
      CommunityMembership.find(where.channelMemberships).lean(),
      ChannelPost.find(where.communityPosts).lean(),
      Channel.find(where.channels).lean(),
      Opportunity.find(where.opportunities).lean(),
      Testimonial.find(where.testimonials).lean(),
      // Device and dates only: token hashes stay on the server.
      RefreshToken.find(where.sessions).select('deviceLabel createdAt expiresAt revokedAt').lean(),
      // GOD-T3: the desk's Database record for this account (sync bookkeeping stays on the server).
      Beneficiary.find(where.beneficiaries).select('-wordpressSync -phoneNormalized').lean(),
      // GOD-T89: responses written on feed posts, and reactions given.
      ChannelPostResponse.find(where.postResponses).lean(),
      ChannelPostReaction.find(where.postReactions).select('postId emoji createdAt').lean(),
    ]);

    const exportData = {
      user: publicUser(user),
      seekerProfile,
      hirerAccount,
      applications,
      grantApplications,
      eventBookings,
      companyVerifications,
      verificationDocs,
      savedItems,
      channelMemberships,
      communityPosts,
      channels,
      opportunities,
      testimonials,
      sessions,
      databaseRecords,
      postResponses,
      postReactions,
      exportedAt: new Date().toISOString(),
    };

    await auditReq(req, {
      action: AUDIT_ACTIONS.DATA_EXPORT,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: userId,
      outcome: 'success',
      metadata: { exportType: 'full' },
    });

    res.set('Content-Type', 'application/json');
    res.set('Content-Disposition', `attachment; filename="global-opportunity-desk-export-${userId}-${Date.now()}.json"`);
    res.send(JSON.stringify(exportData, null, 2));
  }),
);

// SEC-065: erase the account. Needs the password and a typed confirmation.
// A wrong password is 400, not 401: the mobile client reads 401 as an expired
// session and would sign the user out.
authRouter.delete(
  '/me',
  requireAuth,
  reauthLimiter,
  validate(deleteAccountSchema),
  asyncHandler(async (req, res) => {
    const { password } = req.body;

    const userId = req.auth.sub;
    const user = await User.findById(userId).select('+passwordHash');
    if (!user) throw new ApiError(404, 'User not found');
    if (!user.passwordHash) throw new ApiError(400, NO_PASSWORD_MESSAGE);

    // Admin accounts are removed by another admin, not erased from the app.
    if (user.role === 'admin' || req.auth.role === 'admin') {
      throw new ApiError(403, 'Admin accounts cannot be deleted from the app');
    }

    if (!(await bcrypt.compare(password, user.passwordHash))) {
      await auditReq(req, {
        action: AUDIT_ACTIONS.ACCOUNT_DELETE,
        resourceType: AUDIT_RESOURCE_TYPES.USER,
        resourceId: userId,
        outcome: 'failure',
        metadata: { reason: 'invalid_password' },
      });
      throw new ApiError(400, 'Incorrect password');
    }

    let deletedAt;
    try {
      ({ deletedAt } = await deleteAccount(user));
      disconnectUserSockets(userId);
    } catch (error) {
      disconnectUserSockets(userId);
      // Before access is cut nothing is promised: let it surface as a 500.
      if (!error.accountClosed) throw error;
      logger.error({ err: error.message, userId }, 'Account deletion did not finish');
    }
    const status = deletedAt ? 'completed' : 'pending';

    await auditReq(req, {
      action: AUDIT_ACTIONS.ACCOUNT_DELETE,
      resourceType: AUDIT_RESOURCE_TYPES.USER,
      resourceId: userId,
      outcome: 'success',
      metadata: { reason: 'user_request', status },
    });

    if (status === 'pending') {
      // The hourly completePendingDeletions run finishes the rest.
      return res.status(202).json({
        data: {
          status,
          message: 'Your account is closed. Removing the rest of your data is taking longer than usual and will finish automatically.',
        },
      });
    }
    res.json({ data: { message: 'Your account and personal data have been deleted.', deletedAt, status } });
  }),
);