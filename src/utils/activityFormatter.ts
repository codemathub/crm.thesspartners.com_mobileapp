import { formatDateTime } from './dateUtils';

/**
 * Formats raw backend activity / timeline events into simple, plain English
 * for display across Enquiry Detail, Property Detail, and Deal Timeline.
 */
const EVENT_TITLE_MAP: Record<string, string> = {
  'enquiry.created': 'New Enquiry Added',
  'enquiry.updated': 'Enquiry Details Updated',
  'enquiry.deal_checklist_updated': 'Deal Closed Verification Updated',
  'enquiry.claimed': 'Enquiry Claimed',
  'enquiry.assigned': 'Enquiry Assigned',
  'enquiry.status_changed': 'Enquiry Status Updated',
  'enquiry.reopened': 'Enquiry Reopened',
  'enquiry.followup_added': 'Follow-up Note Added',
  'enquiry.aborted': 'Enquiry Marked as Aborted',
  'enquiry.restored': 'Enquiry Reopened',
  'enquiry.deleted': 'Enquiry Deleted',
  'enquiry.mobile_visibility_updated': 'Client Phone Visibility Updated',
  'visit.scheduled': 'Site Visit Scheduled',
  'visit.rescheduled': 'Site Visit Rescheduled',
  'visit.confirmed': 'Site Visit Confirmed',
  'visit.claimed': 'Site Visit Claimed',
  'visit.completed': 'Site Visit Completed',
  'visit.cancelled': 'Site Visit Cancelled',
  'meeting.scheduled': 'Client Meeting Scheduled',
  'meeting.rescheduled': 'Meeting Rescheduled',
  'meeting.assigned': 'Meeting Assigned',
  'meeting.completed': 'Meeting Completed',
  'meeting.cancelled': 'Meeting Cancelled',
  'followup.created': 'Follow-up Added',
  'followup.completed': 'Follow-up Completed',
  'followup.overdue_completed': 'Overdue Follow-up Completed',
  'followup.reminder_completed': 'Scheduled Follow-up Completed',
  'followup.rescheduled': 'Follow-up Rescheduled',
  'task.created': 'Task Created',
  'task.completed': 'Task Completed',
  'task.deleted': 'Task Deleted',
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
  'property.verification_reverted': 'Property Verification Reverted',
  'property.verification_checklist_updated': 'Verification Checklist Updated',
  'property.owner_note_added': 'Owner Follow-up Note Added',
  'property.mobile_visibility_updated': 'Owner Phone Visibility Updated',
  'property.status_changed': 'Property Status Updated',
  'property.archived': 'Property Marked Unavailable',
  'property.note_added': 'Owner Follow-up Note Added',
  'policy.updated': '15-Day Policy Updated',
};

const humanizeKey = (raw: string): string =>
  String(raw || '')
    .replace(/\./g, ' - ')
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();

const STATUS_DISPLAY: Record<string, string> = {
  new: 'New',
  contacted: 'In Progress',
  follow_up: 'Follow-up',
  visit_scheduled: 'Visit Scheduled',
  meeting_scheduled: 'Meeting Scheduled',
  closing: 'Closing',
  closing_initiated: 'Closing',
  deal_closed: 'Deal Closed',
  fulfilled: 'Deal Closed',
  aborted: 'Aborted',
  not_interested: 'Aborted',
  cancelled: 'Aborted',
  available: 'Available',
  rented: 'Rent Out',
  sold: 'Sold',
  archived: 'Unavailable',
  unavailable: 'Unavailable',
  under_negotiation: 'Under Negotiation',
};

const FIELD_LABELS: Record<string, string> = {
  expected_amount: 'Expected Price',
  security_deposit: 'Security Deposit',
  maintenance_charges: 'Maintenance',
  transaction_type: 'Type',
  property_type: 'Configuration',
  property_types: 'Configurations',
  furnishing: 'Furnishing',
  furnishing_options: 'Furnishing',
  floor: 'Floor',
  area_sqft: 'Area (sq.ft)',
  society_name: 'Society',
  location: 'Location',
  owner_name: 'Owner Name',
  owner_phone: 'Owner Phone',
  agent_name: 'Agent Name',
  agent_phone: 'Agent Phone',
  looking_for: 'Looking For',
  budget_min: 'Min Budget',
  budget_max: 'Max Budget',
  preferred_locations: 'Preferred Locations',
  status: 'Status',
  policy_plan: 'Policy Plan',
  policy_agreement_signed: 'Agreement Signed',
  allow_owner_mobile: 'Show Owner Mobile',
  allow_customer_mobile: 'Show Client Mobile',
  photos_collected: 'Photos Collected',
  video_collected: 'Property Video Collected',
  posted_listed: 'Posted & Listed',
  notes: 'Notes',
};

const formatValue = (key: string, val: any): string => {
  if (val === null || val === undefined || val === '') return 'None';
  if (typeof val === 'boolean') return val ? 'Yes' : 'No';
  if (Array.isArray(val)) return val.length ? val.join(', ') : 'None';
  const lowKey = key.toLowerCase();
  if (['expected_amount', 'security_deposit', 'maintenance_charges', 'budget_min', 'budget_max', 'final_price', 'deal_amount', 'token_amount'].includes(lowKey) && !isNaN(Number(val))) {
    return `₹${Number(val).toLocaleString('en-IN')}`;
  }
  const lowVal = String(val).toLowerCase().trim();
  if (lowKey.includes('status') && STATUS_DISPLAY[lowVal]) return STATUS_DISPLAY[lowVal];
  if (lowVal === '15_days') return '15-Day Policy';
  if (lowVal === 'none') return 'None';
  return String(val);
};

export interface FormattedActivityEvent {
  title: string;
  description: string;
  actorText: string;
}

export function formatActivityEvent(ev: any): FormattedActivityEvent {
  const rawType = String(ev?.event_type || '').toLowerCase().trim();
  const title = ev?.title || EVENT_TITLE_MAP[rawType] || (rawType ? humanizeKey(rawType) : 'Activity Update');

  const actorName = ev?.actor_name || 'System';
  const actorRole = ev?.actor_role ? humanizeKey(String(ev.actor_role)) : '';
  const actorText = actorRole ? `Done by ${actorName} (${actorRole})` : `Done by ${actorName}`;

  const d = ev?.details || ev?.diff || {};
  const parts: string[] = [];

  if (ev?.description) {
    parts.push(String(ev.description));
  } else if (ev?.message) {
    parts.push(String(ev.message));
  }

  const prevSt = d.previous_status || d.old_status;
  const nextSt = d.new_status || d.restored_status || (prevSt ? d.status : undefined);
  if (prevSt && nextSt) {
    parts.push(`Status: ${formatValue('status', prevSt)} → ${formatValue('status', nextSt)}`);
  } else if (d.status && !parts.some((p) => p.toLowerCase().includes('status'))) {
    parts.push(`Status: ${formatValue('status', d.status)}`);
  }

  if (d.changes && typeof d.changes === 'object' && !Array.isArray(d.changes)) {
    const changeItems = Object.entries(d.changes)
      .filter(([k]) => !['updated_at', 'updated_by'].includes(k))
      .map(([k, v]: [string, any]) => {
        const label = FIELD_LABELS[k] || humanizeKey(k);
        if (v && typeof v === 'object' && ('old' in v || 'new' in v || 'from' in v || 'to' in v)) {
          const fromVal = 'old' in v ? v.old : v.from;
          const toVal = 'new' in v ? v.new : v.to;
          return `${label}: ${formatValue(k, fromVal)} → ${formatValue(k, toVal)}`;
        }
        return `${label}: ${formatValue(k, v)}`;
      });
    if (changeItems.length > 0) {
      parts.push(changeItems.join(' • '));
    }
  }

  if (d.assigned_to_name || d.responsible_user_name) {
    parts.push(`Assigned To: ${d.assigned_to_name || d.responsible_user_name}`);
  }
  if (d.due_at || d.completed_at) {
    const dueStr = d.due_at ? formatDateTime(d.due_at) : null;
    const doneStr = d.completed_at ? formatDateTime(d.completed_at) : null;
    if (dueStr && doneStr) {
      parts.push(`Was Due: ${dueStr} • Done On: ${doneStr}`);
    } else if (dueStr) {
      parts.push(`Due Date: ${dueStr}`);
    } else if (doneStr) {
      parts.push(`Done On: ${doneStr}`);
    }
  }
  if ((d.scheduled_at || d.new_scheduled_at) && !rawType.includes('followup')) {
    parts.push(`Scheduled For: ${formatDateTime(d.new_scheduled_at || d.scheduled_at)}`);
  }
  const contextParts: string[] = [];
  if (d.visit_id) {
    contextParts.push(`Visit #${d.visit_id}`);
  }
  if (d.meeting_id) {
    contextParts.push(`Meeting #${d.meeting_id}`);
  }
  if (d.enquiry_id) {
    const cust = d.customer_name ? ` • ${d.customer_name}` : '';
    contextParts.push(`With Enquiry #${d.enquiry_id}${cust}`);
  }
  if (d.property_id) {
    const propName = d.society_name || d.property_label ? ` • ${d.society_name || d.property_label}` : '';
    contextParts.push(`With Property #${d.property_id}${propName}`);
  }
  if (contextParts.length > 0) {
    parts.unshift(contextParts.join(' — '));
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
  if (d.policy_plan) {
    parts.push(`Policy: ${formatValue('policy_plan', d.policy_plan)}${d.policy_agreement_signed !== undefined ? ` (Agreement: ${d.policy_agreement_signed ? 'Signed' : 'Pending'})` : ''}`);
  }

  if (parts.length === 0 && Array.isArray(d.updated_fields) && d.updated_fields.length > 0) {
    const cleanFields = d.updated_fields
      .filter((f: string) => !['updated_at', 'updated_by', 'customer_phone_normalized', 'alternate_phone_normalized', 'whatsapp_phone_normalized'].includes(f))
      .map((f: string) => FIELD_LABELS[f] || humanizeKey(f));
    if (cleanFields.length > 0) {
      parts.push(`Updated: ${cleanFields.join(', ')}`);
    }
  }

  return {
    title,
    description: parts.join('\n'),
    actorText,
  };
}
