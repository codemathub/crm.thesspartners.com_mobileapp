/**
 * Formats raw backend activity / timeline events into simple, plain English
 * for display across Enquiry Detail, Property Detail, and Deal Timeline.
 */
const EVENT_TITLE_MAP: Record<string, string> = {
  'enquiry.created': 'New Enquiry Added',
  'enquiry.updated': 'Enquiry Details Updated',
  'enquiry.followup_added': 'Follow-up Note Added',
  'enquiry.aborted': 'Enquiry Marked as Aborted',
  'visit.scheduled': 'Site Visit Scheduled',
  'visit.rescheduled': 'Site Visit Rescheduled',
  'visit.confirmed': 'Site Visit Confirmed',
  'visit.completed': 'Site Visit Completed',
  'visit.cancelled': 'Site Visit Cancelled',
  'meeting.scheduled': 'Client Meeting Scheduled',
  'meeting.rescheduled': 'Meeting Rescheduled',
  'meeting.completed': 'Meeting Completed',
  'meeting.cancelled': 'Meeting Cancelled',
  'deal.created': 'Deal Started',
  'deal.closing_initiated': 'Deal Closing Started',
  'deal.payment_collected': 'Payment Collected',
  'deal.token_collected': 'Token Amount Collected',
  'deal.finalized': 'Deal Closed & Finalized',
  'deal.closed': 'Deal Closed',
  'deal.aborted': 'Deal Aborted',
  'deal.reopened': 'Deal Reopened',
  'property.created': 'Property Added',
  'property.updated': 'Property Details Updated',
  'property.verified': 'Property Verified',
  'property.status_changed': 'Property Status Updated',
  'property.archived': 'Property Marked Unavailable',
};

const humanizeKey = (raw: string): string =>
  String(raw || '')
    .replace(/\./g, ' - ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

export interface FormattedActivityEvent {
  title: string;
  description: string;
}

export function formatActivityEvent(ev: any): FormattedActivityEvent {
  const rawType = String(ev?.event_type || '').toLowerCase().trim();
  const title = ev?.title || EVENT_TITLE_MAP[rawType] || (rawType ? humanizeKey(rawType) : 'Activity Update');

  const d = ev?.details || {};
  const parts: string[] = [];

  if (ev?.description) {
    parts.push(String(ev.description));
  } else if (ev?.message) {
    parts.push(String(ev.message));
  }

  if (d.property_id && !parts.some((p) => p.includes(d.property_id))) {
    parts.push(`Property: ${d.society_name || d.property_id}`);
  }
  if (d.final_price !== undefined && d.final_price !== null) {
    parts.push(`Final Price: ₹${Number(d.final_price).toLocaleString('en-IN')}`);
  }
  if (d.amount_paid !== undefined && d.amount_paid !== null && Number(d.amount_paid) > 0) {
    parts.push(`Paid: ₹${Number(d.amount_paid).toLocaleString('en-IN')}`);
  }
  if (d.balance_left !== undefined && d.balance_left !== null && Number(d.balance_left) > 0) {
    parts.push(`Balance Left: ₹${Number(d.balance_left).toLocaleString('en-IN')}`);
  }
  if (d.outcome) {
    parts.push(`Outcome: ${humanizeKey(String(d.outcome))}`);
  }
  if (d.notes && !parts.some((p) => p.includes(String(d.notes)))) {
    parts.push(`Note: ${d.notes}`);
  }
  if (d.remarks && !parts.some((p) => p.includes(String(d.remarks)))) {
    parts.push(`Remarks: ${d.remarks}`);
  }
  if (d.reason && !parts.some((p) => p.includes(String(d.reason)))) {
    parts.push(`Reason: ${d.reason}`);
  }
  if (d.reschedule_reason) {
    parts.push(`Reschedule Reason: ${d.reschedule_reason}`);
  }
  if (d.token_notes) {
    parts.push(`Token Note: ${d.token_notes}`);
  }
  if (d.final_remarks) {
    parts.push(`Closing Remarks: ${d.final_remarks}`);
  }

  if (parts.length === 0 && Array.isArray(d.updated_fields) && d.updated_fields.length > 0) {
    const cleanFields = d.updated_fields
      .filter((f: string) => !['updated_at', 'updated_by', 'customer_phone_normalized', 'alternate_phone_normalized', 'whatsapp_phone_normalized'].includes(f))
      .map((f: string) => humanizeKey(f));
    if (cleanFields.length > 0) {
      parts.push(`Updated: ${cleanFields.join(', ')}`);
    }
  }

  return {
    title,
    description: parts.join(' • '),
  };
}
