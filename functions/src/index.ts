import { initializeApp } from 'firebase-admin/app';
import { setGlobalOptions } from 'firebase-functions';

initializeApp();
setGlobalOptions({ region: 'us-central1', memory: '256MiB' });

export { inquiry } from './inquiry.js';
export { calWebhook } from './cal.js';
