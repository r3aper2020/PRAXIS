import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions';

initializeApp();
setGlobalOptions({ region: 'us-central1', memory: '256MiB' });

export { inquiry } from './inquiry.js';
export { calWebhook } from './cal.js';
export { sendLeadEmail } from './send.js';
export { followUpDigest } from './digest.js';
export { deleteInquiry } from './delete.js';
export { draftDiscovery, regenerateDiscovery } from './discovery.js';
export { questionnaire, questionnaireLink } from './questionnaire.js';
export { emailReceived } from './received.js';
export { extractAnswers } from './extract.js';
