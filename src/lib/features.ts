/**
 * The tax worksheet is off for customers until its accuracy and eligibility
 * checks are met (creator_optimizer docs/SPRINT_0_EXECUTION.md). The API has its
 * own switch, TAX_WORKSHEET_ENABLED, and refuses every tax request while it is
 * off; this one only stops the web app from leading people there.
 */
export const TAX_WORKSHEET_ENABLED: boolean = process.env.NEXT_PUBLIC_TAX_WORKSHEET_ENABLED === "true";
