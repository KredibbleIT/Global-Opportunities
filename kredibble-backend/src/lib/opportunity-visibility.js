/** The listings everyone may see, with or without an account: vetted and published. */
export const publicOpportunityFilter = () => ({ vetted: true, moderationStatus: { $in: ['published', 'approved'] } });
