/** Firestore shapes shared by the functions. The admin page reads the same documents. */
import { getFirestore, FieldValue, type Firestore } from 'firebase-admin/firestore';

export const STATUSES = ['new', 'contacted', 'call-booked', 'scoping', 'won', 'lost', 'archived'] as const;
export type Status = (typeof STATUSES)[number];

let db: Firestore | null = null;
export const firestore = () => (db ??= getFirestore());

export const inquiries = () => firestore().collection('inquiries');

/** Won, Lost and Archived requests are closed. */
export const isClosedStatus = (s: string) => s === 'won' || s === 'lost' || s === 'archived';

/** Adds an entry to an inquiry's activity timeline. */
export function activity(inquiryId: string, entry: { type: 'created' | 'status' | 'booking' | 'note' | 'email' | 'followup' | 'discovery' | 'answers' | 'reply'; text: string; by: string; [k: string]: unknown }) {
  return inquiries().doc(inquiryId).collection('activity').add({ ...entry, at: FieldValue.serverTimestamp() });
}

/**
 * Who gets new-inquiry alerts: the configured alert addresses, plus any admin
 * who ticked "Email me new inquiries" (admins/{email} with notify: true).
 */
export async function alertRecipients(configured: string): Promise<string[]> {
  const fixed = configured.split(',').map((e) => e.trim().toLowerCase()).filter((e) => e.includes('@'));
  const snap = await firestore().collection('admins').where('notify', '==', true).get();
  return [...new Set([...fixed, ...snap.docs.map((d) => d.id.toLowerCase()).filter((e) => e.includes('@'))])];
}
