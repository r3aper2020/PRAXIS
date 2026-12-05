import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions';

initializeApp();
setGlobalOptions({ region: 'us-central1', memory: '256MiB' });

export { inquiry } from './inquiry.js';
export { calWebhook } from './cal.js';
export { sendLeadEmail } from './send.js';
export { followUpDigest } from './digest.js';
export { deleteInquiry } from './delete.js';
export { draftDiscovery, reassessOnAnswers, regenerateDiscovery } from './discovery.js';
export { applyScopeChanges, draftPlan, planWhenReady, proposeOnNewDiscovery, reviseScope } from './plan.js';
export { buildWhenApproved, draftBuild } from './build.js';
export { questionnaire, questionnaireLink } from './questionnaire.js';
export { extractAnswers } from './extract.js';
