import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  Platform,
  StatusBar as RNStatusBar,
  KeyboardAvoidingView,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { themeTokens, SAFE_TOP_PADDING } from '../theme/tokens';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';

const STATUSBAR_HEIGHT = SAFE_TOP_PADDING;
import { mobileApi, MobileCustomer, MobileEnquiry, MobileSociety, onDataMutated } from '../services/api';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { parseUtcDate, formatDateTime } from '../utils/dateUtils';
import { formatActivityEvent } from '../utils/activityFormatter';
import { scheduleActivityReminder } from '../services/notifications';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { SkeletonDetail } from '../components/ui/Skeleton';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';

const safeLocale = (val: any): string => {
  if (val === null || val === undefined || isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
};

interface CustomerDetailScreenProps {
  customerId: string;
  initialTab?: TabMode;
  onClose: () => void;
  onScheduleVisit?: (customer: MobileCustomer, enquiry?: MobileEnquiry) => void;
  userRole?: string;
}

type TabMode = 'requirements' | 'visits' | 'meetings' | 'notes' | 'timeline' | 'matches';

export const CustomerDetailScreen: React.FC<CustomerDetailScreenProps> = ({
  customerId,
  initialTab,
  onClose,
  onScheduleVisit,
  userRole = 'executive',
}) => {
  const [activeTargetId, setActiveTargetId] = useState(customerId);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [otherActiveEnquiries, setOtherActiveEnquiries] = useState<any[]>([]);
  const [meetings, setMeetings] = useState<any[]>([]);
  // Inline Visit Complete / Reschedule states
  const [reschedVisitItem, setReschedVisitItem] = useState<any | null>(null);
  const [reschedVisitDate, setReschedVisitDate] = useState('');
  const [reschedVisitReason, setReschedVisitReason] = useState('');
  const [completeVisitItem, setCompleteVisitItem] = useState<any | null>(null);
  const [completeVisitOutcome, setCompleteVisitOutcome] = useState('Schedule Meeting');
  const [completeVisitRemarks, setCompleteVisitRemarks] = useState('');
  const [completeDirectFinalPrice, setCompleteDirectFinalPrice] = useState('');
  const [completeDirectTokenAmount, setCompleteDirectTokenAmount] = useState('');
  const [savingVisitAction, setSavingVisitAction] = useState(false);
  // Inline Meeting action states
  const [inlineMeetingResched, setInlineMeetingResched] = useState<any | null>(null);
  const [inlineMeetingReschedDate, setInlineMeetingReschedDate] = useState('');
  const [inlineMeetingReschedReason, setInlineMeetingReschedReason] = useState('');
  const [inlineMeetingFail, setInlineMeetingFail] = useState<any | null>(null);
  const [inlineMeetingFailReason, setInlineMeetingFailReason] = useState('');
  const [inlineMeetingDeal, setInlineMeetingDeal] = useState<any | null>(null);
  const [inlineTokenAmount, setInlineTokenAmount] = useState('');
  const [inlineFinalPrice, setInlineFinalPrice] = useState('');
  const [inlineDealNotes, setInlineDealNotes] = useState('');
  const [savingMeetingAction, setSavingMeetingAction] = useState(false);
  const [data, setData] = useState<{
    customer: MobileCustomer;
    enquiries: MobileEnquiry[];
    visits: any[];
    followups: any[];
    matched_properties: any[];
    stats: any;
  } | null>(null);

  const [activeTab, setActiveTab] = useState<TabMode>(initialTab || 'requirements');
  useEffect(() => {
    if (initialTab) setActiveTab(initialTab);
  }, [initialTab]);
  useLockRootTabSwipe(true);

  // User ID -> Full Name map for resolving real human executive names
  const [userMap, setUserMap] = useState<Record<string, string>>({});
  const [fieldExecutives, setFieldExecutives] = useState<any[]>([]);
  const [scheduleVisitMode, setScheduleVisitMode] = useState<'self' | 'assign' | 'open'>('self');
  const [scheduleAssignedTo, setScheduleAssignedTo] = useState<string>('');

  // Selected Enquiry Modal & Timeline (100% parity with EnquiriesScreen)
  const [selectedEnquiry, setSelectedEnquiry] = useState<MobileEnquiry | null>(null);
  const [enquiryTimeline, setEnquiryTimeline] = useState<any[]>([]);
  const [backendTimeline, setBackendTimeline] = useState<any[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineNote, setTimelineNote] = useState('');
  const [savingTimelineNote, setSavingTimelineNote] = useState(false);

  // Close deal & drop abort states
  const [dealPropId, setDealPropId] = useState('');
  const [dealPrice, setDealPrice] = useState('');
  const [dealRemarks, setDealRemarks] = useState('');
  const [closeDealVisible, setCloseDealVisible] = useState(false);
  const [savingDeal, setSavingDeal] = useState(false);

  const [abortReason, setAbortReason] = useState('');
  const [abortVisible, setAbortVisible] = useState(false);
  const [savingAbort, setSavingAbort] = useState(false);

  // Property matches modal states
  const [matchesModalVisible, setMatchesModalVisible] = useState(false);
  const [matchingEnquiry, setMatchingEnquiry] = useState<MobileEnquiry | null>(null);
  const [matchesList, setMatchesList] = useState<any[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  const openEnquiryDetail = async (enq: MobileEnquiry) => {
    setSelectedEnquiry(enq);
    setLoadingTimeline(true);
    try {
      const res = await mobileApi.getEnquiryTimeline(enq.enquiry_id);
      setEnquiryTimeline(res.events || []);
    } catch {
      setEnquiryTimeline([]);
    } finally {
      setLoadingTimeline(false);
    }
  };

  const handleAddTimelineNote = async () => {
    if (!selectedEnquiry || !timelineNote.trim()) return;
    setSavingTimelineNote(true);
    try {
      await mobileApi.createFollowUp({
        enquiry_id: selectedEnquiry.enquiry_id,
        scheduled_at: new Date().toISOString(),
        notes: timelineNote.trim(),
      });
      setTimelineNote('');
      const res = await mobileApi.getEnquiryTimeline(selectedEnquiry.enquiry_id);
      setEnquiryTimeline(res.events || []);
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not add timeline note', 'error');
    } finally {
      setSavingTimelineNote(false);
    }
  };

  const handleConfirmCloseDeal = async () => {
    if (!selectedEnquiry) return;
    if (!dealPropId.trim()) {
      showToast('Required', 'Please enter closed property ID.', 'error');
      return;
    }
    setSavingDeal(true);
    try {
      await mobileApi.closeEnquiryDeal(selectedEnquiry.enquiry_id, {
        property_id: dealPropId.trim().toUpperCase(),
        deal_amount: parseFloat(dealPrice) || undefined,
        final_remarks: dealRemarks.trim() || undefined,
      });
      showToast('Deal Closed!', `Enquiry ${selectedEnquiry.enquiry_id} closed and Property ${dealPropId.trim().toUpperCase()} marked as ${selectedEnquiry.transaction_type === 'rent' ? 'Rented' : 'Sold'}.`, 'success');
      setCloseDealVisible(false);
      setSelectedEnquiry(null);
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not close deal', 'error');
    } finally {
      setSavingDeal(false);
    }
  };

  const handleConfirmAbort = async () => {
    if (!selectedEnquiry) return;
    if (!abortReason.trim()) {
      showToast('Required', 'Please provide a reason to drop this enquiry.', 'error');
      return;
    }
    setSavingAbort(true);
    try {
      await mobileApi.abortEnquiry(selectedEnquiry.enquiry_id, {
        reason: abortReason.trim(),
      });
      showToast('Lead Dropped', `Enquiry ${selectedEnquiry.enquiry_id} has been dropped.`, 'info');
      setAbortVisible(false);
      setSelectedEnquiry(null);
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not drop enquiry', 'error');
    } finally {
      setSavingAbort(false);
    }
  };

  const openMatchesModal = async (enq: MobileEnquiry) => {
    setMatchingEnquiry(enq);
    setMatchesModalVisible(true);
    setLoadingMatches(true);
    try {
      const res = await mobileApi.getEnquiryMatches(enq.enquiry_id);
      setMatchesList(res.matches || []);
    } catch {
      setMatchesList([]);
    } finally {
      setLoadingMatches(false);
    }
  };

  // Follow-up note input state
  const [followupModalVisible, setFollowupModalVisible] = useState(false);
  const [followupCategory, setFollowupCategory] = useState('Client Call');
  const [newNote, setNewNote] = useState('');
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const [editingFollowupId, setEditingFollowupId] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string>('');
  const [statusModalEnquiry, setStatusModalEnquiry] = useState<MobileEnquiry | null>(null);
  const [updatingEnqStatus, setUpdatingEnqStatus] = useState(false);

  // New / Edit Requirement / Enquiry Modal State (Clean live state, zero hardcoded values)
  const [addReqModalVisible, setAddReqModalVisible] = useState(false);
  const [editingEnquiry, setEditingEnquiry] = useState<MobileEnquiry | null>(null);
  const [reqTransType, setReqTransType] = useState<'rent' | 'sale'>('rent');
  const [reqLookingFor, setReqLookingFor] = useState('');
  const [reqConfigurations, setReqConfigurations] = useState<string[]>([]);
  const [reqFurnishingPrefs, setReqFurnishingPrefs] = useState<string[]>([]);
  const [hasWonMeetingOrDeal, setHasWonMeetingOrDeal] = useState(false);
  const [reqSocietyId, setReqSocietyId] = useState('OTHER');
  const [reqSocietyName, setReqSocietyName] = useState('Other');
  const [reqLocation, setReqLocation] = useState('');
  const [reqBudgetMin, setReqBudgetMin] = useState('5000');
  const [reqBudgetMax, setReqBudgetMax] = useState('');
  const [reqTenantPref, setReqTenantPref] = useState('Family Only');
  const [reqLeadSource, setReqLeadSource] = useState('');
  const [reqLeadOtherName, setReqLeadOtherName] = useState('');
  const [reqLeadOtherPhone, setReqLeadOtherPhone] = useState('');
  const [reqLeadOtherDetails, setReqLeadOtherDetails] = useState('');
  const [reqPriority, setReqPriority] = useState<'immediate' | 'urgent' | 'flexible'>('urgent');
  const [reqMoveInDate, setReqMoveInDate] = useState('');
  const [reqNotes, setReqNotes] = useState('');
  const [savingReq, setSavingReq] = useState(false);

  // Societies directory for live society dropdown selector from database
  const [societiesList, setSocietiesList] = useState<MobileSociety[]>([]);
  const [societyModalVisible, setSocietyModalVisible] = useState(false);
  const [societySearch, setSocietySearch] = useState('');

  // Edit Customer Profile Modal State
  const [editProfileVisible, setEditProfileVisible] = useState(false);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAltPhone, setEditAltPhone] = useState('');
  const [editWaPhone, setEditWaPhone] = useState('');
  const [editPriority, setEditPriority] = useState<'immediate' | 'urgent' | 'flexible' | 'hot' | 'warm' | 'cold'>('urgent');
  const [editCustType, setEditCustType] = useState<'tenant' | 'buyer' | 'owner' | 'agent'>('tenant');
  const [savingProfile, setSavingProfile] = useState(false);

  // Schedule Site Visit Modal State
  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);

  // Schedule Meeting Modal State (when Visit Outcome = Interested)
  const [meetingModalVisit, setMeetingModalVisit] = useState<any | null>(null);
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [savingMeeting, setSavingMeeting] = useState(false);
  const [scheduleTargetProp, setScheduleTargetProp] = useState<any>(null);
  const [scheduleSelectedEnquiryId, setScheduleSelectedEnquiryId] = useState('');
  const [scheduleDate, setScheduleDate] = useState('');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [schedulingVisit, setSchedulingVisit] = useState(false);

  const openScheduleVisitModal = (prop?: any, enq?: MobileEnquiry) => {
    if (!prop && onScheduleVisit && data?.customer) {
      onScheduleVisit(data.customer, enq || data.enquiries?.[0]);
      return;
    }
    setScheduleTargetProp(prop || null);
    if (enq) {
      setScheduleSelectedEnquiryId(enq.enquiry_id);
    } else if (data?.enquiries && data.enquiries.length > 0) {
      // Find first non-closed enquiry or fallback
      const activeEnq = data.enquiries.find((e) => !['deal_closed', 'aborted', 'cancelled'].includes(e.status)) || data.enquiries[0];
      setScheduleSelectedEnquiryId(activeEnq.enquiry_id);
    } else {
      setScheduleSelectedEnquiryId('');
    }
    const targetDate = new Date(Date.now() + 2 * 3600 * 1000);
    setScheduleDate(targetDate.toISOString());
    setScheduleNotes(prop ? `Site visit showing for #${prop.property_id} at ${prop.society_name || 'Society'}` : 'Site visit showing');
    setScheduleModalVisible(true);
  };

  const handleConfirmScheduleVisit = async () => {
    if (!scheduleSelectedEnquiryId) {
      showToast('Enquiry Required', 'Please select or add an active requirement.', 'error');
      return;
    }
    if (!scheduleTargetProp?.property_id) {
      showToast('Property Required', 'Target Property ID is required.', 'error');
      return;
    }
    if (!scheduleDate) {
      showToast('Date Required', 'Please select a visit date and time.', 'error');
      return;
    }

    setSchedulingVisit(true);
    try {
      await mobileApi.createVisit({
        enquiry_id: scheduleSelectedEnquiryId,
        property_id: scheduleTargetProp.property_id,
        scheduled_at: scheduleDate,
        notes: scheduleNotes.trim() || undefined,
        visit_mode: scheduleVisitMode,
        assigned_to: scheduleVisitMode === 'assign' ? (scheduleAssignedTo || undefined) : undefined,
      });

      showToast(
        'Visit Scheduled!',
        `Site showing for Unit #${scheduleTargetProp.property_id} (${scheduleTargetProp.society_name || 'Society'}) has been booked.`,
        'success'
      );
      setScheduleModalVisible(false);
      setScheduleTargetProp(null);
      await fetchDossier();
      setActiveTab('timeline');
    } catch (err: any) {
      showToast('Schedule Error', err.message || 'Could not schedule visit.', 'error');
    } finally {
      setSchedulingVisit(false);
    }
  };

  useEffect(() => {
    setActiveTargetId(customerId);
    mobileApi.me().then((u: any) => setCurrentUserId(String(u?._id || u?.id || ''))).catch(() => {});
  }, [customerId]);

  const fetchDossier = async (targetOverride?: string) => {
    const targetId = targetOverride || activeTargetId;
    try {
      setLoading(true);
      setLoadError(null);
      if (String(targetId).toUpperCase().startsWith('ENQ')) {
        let dos: any = null;
        try {
          dos = await mobileApi.getEnquiryDossier(targetId);
        } catch {
          // Fallback for backends not yet updated with /dossier endpoint
          const enq = await mobileApi.getEnquiry(targetId);
          const [vRes, fRes, mRes, tRes] = await Promise.all([
            mobileApi.getVisits({ search: enq.enquiry_id }).catch(() => ({ items: [] })),
            mobileApi.getFollowUps({ enquiry_id: enq.enquiry_id, range: 'all' }).catch(() => ({ items: [] })),
            mobileApi.getEnquiryMatches(enq.enquiry_id).catch(() => ({ matches: [] })),
            mobileApi.getEnquiryTimeline(enq.enquiry_id).catch(() => ({ events: [] })),
          ]);
          dos = {
            enquiry: enq,
            other_active_enquiries: [],
            visits: (vRes.items || []).filter((v: any) => v.enquiry_id === enq.enquiry_id),
            followups: fRes.items || [],
            matched_properties: mRes.matches || [],
            timeline: tRes.events || [],
          };
        }
        const enq = dos.enquiry;
        const adapted: any = {
          customer: {
            customer_id: enq.customer_id || enq.enquiry_id,
            name: enq.customer_name,
            primary_phone: enq.customer_phone,
            alternate_phone: enq.alternate_phone,
            whatsapp_phone: enq.whatsapp_phone,
            customer_type: enq.customer_type,
            priority: enq.priority,
            lead_source: enq.lead_source,
            lead_source_other: enq.lead_source_other,
            notes: enq.notes,
          },
          enquiries: [enq],
          visits: dos.visits || [],
          followups: dos.followups || [],
          matched_properties: dos.matched_properties || [],
          stats: {
            total_enquiries: 1,
            active_enquiries: ['deal_closed', 'aborted', 'not_interested', 'fulfilled', 'closing'].includes(String(enq.status || '').toLowerCase()) ? 0 : 1,
            total_visits: (dos.visits || []).length,
            pending_visits: (dos.visits || []).filter((v: any) => !['completed', 'cancelled'].includes(v.status)).length,
            total_followups: (dos.followups || []).length,
            pending_followups: (dos.followups || []).filter((f: any) => f.status !== 'completed' && f.status !== 'cancelled').length,
            matched_properties_count: (dos.matched_properties || []).length,
          },
        };
        setData(adapted);
        setOtherActiveEnquiries(dos.other_active_enquiries || []);
        setMeetings(dos.meetings || []);
        setHasWonMeetingOrDeal(
          (dos.meetings || []).some((m: any) => m.status === 'deal_closed') ||
          ['closing', 'closing_initiated', 'deal_closed', 'fulfilled', 'aborted'].includes(String(enq.status || '').toLowerCase())
        );
        setBackendTimeline(dos.timeline || []);
        setEditName(enq.customer_name || '');
        setEditAltPhone(enq.alternate_phone || '');
        setEditWaPhone(enq.whatsapp_phone || '');
        setEditPriority((enq.priority as any) || 'urgent');
        setEditCustType((enq.customer_type as any) || 'tenant');
        return;
      }

      const res = await mobileApi.getCustomer360(targetId);
      setData(res);
      setOtherActiveEnquiries([]);
      if (res.enquiries && res.enquiries.length > 0) {
        Promise.all(
          res.enquiries.map((eq: any) =>
            mobileApi.getEnquiryTimeline(eq.enquiry_id).catch(() => ({ events: [] }))
          )
        ).then((results) => {
          const seen = new Set<string>();
          const merged: any[] = [];
          results.forEach((r: any, i: number) => {
            const eqId = res.enquiries[i]?.enquiry_id;
            (r?.events || []).forEach((ev: any) => {
              const key = String(ev.id || `${eqId}-${ev.event_type}-${ev.timestamp}`);
              if (!seen.has(key)) {
                seen.add(key);
                merged.push({ ...ev, enquiry_id: eqId });
              }
            });
          });
          merged.sort((a, b) => new Date(b.timestamp || 0).getTime() - new Date(a.timestamp || 0).getTime());
          setBackendTimeline(merged);
        }).catch(() => { });
      } else {
        setBackendTimeline([]);
      }
      if (res.customer) {
        setEditName(res.customer.name);
        setEditAltPhone(res.customer.alternate_phone || '');
        setEditWaPhone(res.customer.whatsapp_phone || '');
        setEditPriority((res.customer.priority as any) || 'urgent');
        setEditCustType((res.customer.customer_type as any) || 'tenant');
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not load enquiry detail';
      setLoadError(msg);
      showToast('Load Error', msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDossier(activeTargetId);
    const unsubMutation = onDataMutated(() => {
      fetchDossier(activeTargetId);
    });
    // Pre-load societies for society selector
    mobileApi.getSocieties().then((res) => {
      setSocietiesList(Array.isArray(res) ? res : ((res as any).items || []));
    }).catch(() => { });
    // Pre-load all registered users to always resolve real human names (never generic placeholders)
    mobileApi.getUsers().then((users) => {
      const map: Record<string, string> = {};
      users.forEach((u: any) => {
        const name = u.full_name || u.name || u.email;
        if (name && !name.toLowerCase().includes('executive')) {
          if (u.id) map[String(u.id)] = name;
          if (u._id) map[String(u._id)] = name;
          if (u.email) map[String(u.email)] = name;
        }
      });
      setUserMap(map);
      setFieldExecutives(
        users.filter((u: any) =>
          ['field_executive', 'executive'].includes(String(u.role || '').toLowerCase()) &&
          String(u.account_status || 'active').toLowerCase() === 'active'
        )
      );
    }).catch(() => { });
    return () => unsubMutation();
  }, [activeTargetId]);

  const handleCall = () => {
    if (!data?.customer.primary_phone) {
      showToast('Notice', 'No phone number on file for this client.', 'info');
      return;
    }
    Linking.openURL(`tel:${data.customer.primary_phone}`)
      .then(() => {
        if ((userRole || '').toLowerCase() !== 'field_executive') {
          setTimeout(() => setFollowupModalVisible(true), 400);
        }
      })
      .catch(() => {
        showToast('Notice', 'Could not open phone dialer on this device.', 'info');
      });
  };

  const handleWhatsApp = () => {
    if (!data?.customer.primary_phone) {
      showToast('Notice', 'No phone number on file for this client.', 'info');
      return;
    }
    const clean = (data.customer.whatsapp_phone || data.customer.primary_phone).replace(/\D/g, '');
    const num = clean.startsWith('91') ? clean : `91${clean}`;
    Linking.openURL(`https://wa.me/${num}`).catch(() => {
      showToast('Notice', 'Could not open WhatsApp messaging on this device.', 'info');
    });
  };

  const handleSaveFollowupNote = async () => {
    if (!newNote.trim()) {
      showToast('Note Required', 'Please enter follow-up notes.', 'error');
      return;
    }
    setSavingNote(true);
    try {
      const targetEnqId = String(activeTargetId).toUpperCase().startsWith('ENQ')
        ? activeTargetId
        : (data?.enquiries?.[0]?.enquiry_id || '');
      const formattedNote = `[${followupCategory}] ${newNote.trim()}`;
      if (editingFollowupId) {
        await mobileApi.updateFollowUp(editingFollowupId, {
          notes: formattedNote,
          scheduled_at: nextFollowupDate || undefined,
        });
      } else if (targetEnqId) {
        await mobileApi.createFollowUp({
          entity_type: 'enquiry',
          enquiry_id: targetEnqId,
          notes: formattedNote,
          scheduled_at: nextFollowupDate || undefined,
        });
        if (nextFollowupDate) {
          scheduleActivityReminder(
            'followup',
            targetEnqId,
            data?.customer?.name || 'Client',
            nextFollowupDate,
            data?.customer?.primary_phone
          );
        }
      } else {
        await mobileApi.addCustomerFollowup(customerId, {
          notes: formattedNote,
          scheduled_at: nextFollowupDate || undefined,
        });
      }
      const wasEdit = Boolean(editingFollowupId);
      setEditingFollowupId(null);
      setNewNote('');
      setNextFollowupDate('');
      setFollowupCategory('Client Call');
      setFollowupModalVisible(false);
      showToast(wasEdit ? 'Updated' : 'Saved', wasEdit ? 'Follow-up updated.' : (nextFollowupDate ? 'Follow-up saved and reminder set.' : 'Follow-up note added.'), 'success');
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not save follow-up note.', 'error');
    } finally {
      setSavingNote(false);
    }
  };

  const handleCreateRequirement = async () => {
    if (!reqLookingFor.trim()) {
      showToast('Configuration Required', 'Please select or specify unit configuration (e.g. 2 BHK, 3 BHK).', 'error');
      return;
    }
    const bMin = reqBudgetMin.trim() ? parseFloat(reqBudgetMin) : 0;
    const bMax = reqBudgetMax.trim() ? parseFloat(reqBudgetMax) : 0;
    if (isNaN(bMin) || isNaN(bMax) || bMin < 0 || bMax < 0) {
      showToast('Budget Required', 'Please enter valid numbers for minimum and maximum budget.', 'error');
      return;
    }

    setSavingReq(true);
    try {
      let finalNotes = reqNotes.trim();
      if (reqMoveInDate) {
        const moveInStr = new Date(reqMoveInDate).toLocaleDateString('en-IN', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        finalNotes = finalNotes ? `${finalNotes} | Target Move-in: ${moveInStr}` : `Target Move-in: ${moveInStr}`;
      }

      const targetCustId = data?.customer?.customer_id || customerId;

      if (editingEnquiry) {
        const isStandalone = String(activeTargetId).toUpperCase().startsWith('ENQ');
        const isAdminRole = userRole === 'super_admin' || userRole === 'admin';
        const parsedLocTags = reqLocation.split(',').map((s) => s.trim()).filter(Boolean);
        await mobileApi.updateEnquiry(editingEnquiry.enquiry_id, {
          ...(isStandalone ? {
            customer_name: editName.trim() || undefined,
            ...(isAdminRole && editPhone.trim() ? { customer_phone: editPhone.trim() } : {}),
            alternate_phone: editAltPhone.trim() || undefined,
            whatsapp_phone: editWaPhone.trim() || undefined,
            customer_type: editCustType,
          } : {}),
          transaction_type: reqTransType,
          looking_for: reqConfigurations.length > 0 ? reqConfigurations.join(', ') : reqLookingFor.trim(),
          configurations: reqConfigurations.length > 0 ? reqConfigurations : (reqLookingFor.trim() ? [reqLookingFor.trim()] : []),
          furnishing: reqFurnishingPrefs[0] || undefined,
          furnishing_preferences: reqFurnishingPrefs.length > 0 ? reqFurnishingPrefs : undefined,
          preferred_societies: reqSocietyName.trim() && reqSocietyName.trim() !== 'Other' ? [reqSocietyName.trim()] : [],
          preferred_locations: parsedLocTags,
          tenant_type: reqTenantPref,
          priority: reqPriority || 'urgent',
          budget_min: bMin,
          budget_max: bMax,
          move_in_by: reqMoveInDate ? reqMoveInDate.slice(0, 10) : undefined,
          ...(reqLeadSource.trim() ? { lead_source: reqLeadSource.trim() } : {}),
          ...(reqLeadSource.trim() === 'Reference' ? {
            lead_source_other: {
              name: reqLeadOtherName.trim() || undefined,
              phone: reqLeadOtherPhone.trim() || undefined,
              details: reqLeadOtherDetails.trim() || undefined,
            },
          } : { lead_source_other: null }),
          notes: finalNotes || undefined,
        });
        showToast('Enquiry Updated', `Enquiry #${editingEnquiry.enquiry_id} saved.`, 'success');
      } else {
        await mobileApi.createEnquiry({
          customer_id: targetCustId,
          customer_name: data?.customer?.name,
          customer_phone: data?.customer?.primary_phone,
          transaction_type: reqTransType,
          looking_for: reqLookingFor.trim(),
          preferred_societies: reqSocietyName.trim() ? [reqSocietyName.trim()] : undefined,
          preferred_locations: reqLocation.trim() ? [reqLocation.trim()] : undefined,
          tenant_type: reqTenantPref,
          priority: reqPriority || (data?.customer?.priority as any) || 'urgent',
          budget_min: bMin,
          budget_max: bMax,
          move_in_by: reqMoveInDate ? reqMoveInDate.slice(0, 10) : undefined,
          ...(reqLeadSource.trim() ? { lead_source: reqLeadSource.trim() } : {}),
          ...(reqLeadSource.trim() === 'Reference' ? {
            lead_source_other: {
              name: reqLeadOtherName.trim() || undefined,
              phone: reqLeadOtherPhone.trim() || undefined,
              details: reqLeadOtherDetails.trim() || undefined,
            },
          } : {}),
          notes: finalNotes || undefined,
          status: 'new',
        });
        showToast('Requirement Added', 'Customer requirement saved.', 'success');
      }
      setAddReqModalVisible(false);
      setEditingEnquiry(null);
      setReqLookingFor('');
      setReqSocietyId('OTHER');
      setReqSocietyName('Other');
      setReqLocation('');
      setReqBudgetMin('5000');
      setReqBudgetMax('');
      setReqMoveInDate('');
      setReqNotes('');
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to save requirement', 'error');
    } finally {
      setSavingReq(false);
    }
  };

  const openEditRequirementModal = (enq: MobileEnquiry) => {
    setEditingEnquiry(enq);
    setReqTransType((enq.transaction_type as 'rent' | 'sale') || 'rent');
    setReqLookingFor(enq.looking_for || '');
    const cfgs = Array.isArray((enq as any).configurations) && (enq as any).configurations.length > 0
      ? (enq as any).configurations
      : String(enq.looking_for || '').split(',').map((s) => s.trim()).filter(Boolean);
    setReqConfigurations(cfgs);
    const furns = Array.isArray((enq as any).furnishing_preferences) && (enq as any).furnishing_preferences.length > 0
      ? (enq as any).furnishing_preferences
      : ((enq as any).furnishing ? [String((enq as any).furnishing)] : []);
    setReqFurnishingPrefs(furns);
    const firstSoc = enq.preferred_societies?.[0] || '';
    setReqSocietyName(firstSoc || 'Other');
    setReqSocietyId(firstSoc ? firstSoc : 'OTHER');
    setEditName(enq.customer_name || data?.customer?.name || '');
    setEditPhone(enq.customer_phone || data?.customer?.primary_phone || '');
    setReqLocation((enq.preferred_locations || []).join(', '));
    setReqBudgetMin(enq.budget_min != null ? String(enq.budget_min) : '5000');
    setReqBudgetMax(enq.budget_max != null ? String(enq.budget_max) : '');
    setReqTenantPref((enq as any).tenant_type || 'Family');
    setReqPriority(((enq as any).priority as any) || 'urgent');
    setReqMoveInDate((enq as any).move_in_by || '');
    const src = String((enq as any).lead_source || '');
    setReqLeadSource(src.startsWith('Reference (') ? 'Reference' : src);
    const lso = (enq as any).lead_source_other || {};
    setReqLeadOtherName(lso.name || '');
    setReqLeadOtherPhone(lso.phone || '');
    setReqLeadOtherDetails(lso.details || '');
    setReqNotes(enq.notes || '');
    setAddReqModalVisible(true);
  };

  const handleUpdateProfile = async () => {
    if (!editName.trim()) {
      showToast('Name Required', 'Customer name cannot be empty.', 'error');
      return;
    }
    setSavingProfile(true);
    try {
      if (String(activeTargetId).toUpperCase().startsWith('ENQ')) {
        await mobileApi.updateEnquiry(activeTargetId, {
          customer_name: editName.trim(),
          alternate_phone: editAltPhone.trim() || undefined,
          whatsapp_phone: editWaPhone.trim() || undefined,
          priority: editPriority,
          customer_type: editCustType,
        });
      } else {
        await mobileApi.updateCustomer(activeTargetId, {
          name: editName.trim(),
          alternate_phone: editAltPhone.trim() || undefined,
          whatsapp_phone: editWaPhone.trim() || undefined,
          priority: editPriority,
          customer_type: editCustType,
        });
      }
      setEditProfileVisible(false);
      showToast('Updated', 'Customer profile details updated.', 'success');
      fetchDossier();
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to update profile', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  if (loading) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10 }}>
          <TouchableOpacity onPress={onClose} style={{ padding: 6 }}>
            <Ionicons name="arrow-back" size={22} color={themeTokens.colors.textPrimary} />
          </TouchableOpacity>
        </View>
        <SkeletonDetail />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={[styles.loadingContainer, { padding: 24 }]}>
        <TouchableOpacity onPress={onClose} style={{ position: 'absolute', top: 48, left: 16, padding: 8 }}>
          <Ionicons name="arrow-back" size={24} color={themeTokens.colors.textPrimary} />
        </TouchableOpacity>
        <Ionicons name="alert-circle-outline" size={44} color="#DC2626" />
        <Text style={[styles.loadingText, { color: '#0F172A', fontWeight: '700', marginTop: 12, textAlign: 'center' }]}>
          {loadError || 'Could not load enquiry details.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <TouchableOpacity
            onPress={() => fetchDossier(activeTargetId)}
            style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={onClose}
            style={{ backgroundColor: '#E2E8F0', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 10 }}
          >
            <Text style={{ color: '#0F172A', fontWeight: '700', fontSize: 13 }}>Go Back</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  const { customer, enquiries, visits, followups, matched_properties, stats } = data;

  // Build unified chronological historical timeline
  const safeFormatDate = (val: any, fallback = 'Recently') => {
    if (!val) return fallback;
    const d = parseUtcDate(val);
    return isNaN(d.getTime()) ? fallback : d.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
  };

  const timelineEvents: Array<{
    id: string;
    type: 'visit' | 'followup' | 'enquiry';
    date: Date;
    title: string;
    subtitle: string;
    badge: string;
    badgeColor: string;
    details?: string;
  }> = [];

  visits.forEach((v: any) => {
    const rawDate = v.scheduled_at || v.created_at;
    const eventDate = rawDate ? parseUtcDate(rawDate) : new Date();
    timelineEvents.push({
      id: `v-${v.visit_id || v.id}`,
      type: 'visit',
      date: isNaN(eventDate.getTime()) ? new Date() : eventDate,
      title: `Site Visit: ${v.property_society || 'Property'} (${v.property_bhk || ''})`,
      subtitle: `Scheduled for ${safeFormatDate(v.scheduled_at, 'Scheduled Date TBD')}`,
      badge: String(v.status || 'Scheduled').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
      badgeColor: v.status === 'completed' ? '#16A34A' : v.status === 'cancelled' ? '#DC2626' : '#2563EB',
      details: v.outcome ? `Outcome: ${v.outcome}` : v.remarks ? `Remarks: ${v.remarks}` : undefined,
    });
  });

  followups.forEach((f: any) => {
    const rawDate = f.created_at || f.scheduled_at;
    const eventDate = rawDate ? parseUtcDate(rawDate) : new Date();
    const rawRespId = String(f.responsible_user_id || f.created_by || '');
    const mappedResp = rawRespId ? userMap[rawRespId] : null;
    const authorName =
      (f.responsible_name && !f.responsible_name.toLowerCase().includes('executive') && !f.responsible_name.toLowerCase().includes('staff') && !f.responsible_name.match(/^[0-9a-fA-F]{24}$/)) ? f.responsible_name
        : (mappedResp && !mappedResp.toLowerCase().includes('executive') && !mappedResp.toLowerCase().includes('staff')) ? mappedResp
          : (f.creator_name && !f.creator_name.toLowerCase().includes('executive')) ? f.creator_name
            : (Object.values(userMap).find(n => n && !n.toLowerCase().includes('executive') && !n.toLowerCase().includes('staff')))
            || 'Team Member';

    timelineEvents.push({
      id: `f-${f.followup_id || f.id}`,
      type: 'followup',
      date: isNaN(eventDate.getTime()) ? new Date() : eventDate,
      title: `Follow-up Note by ${authorName}`,
      subtitle: safeFormatDate(f.created_at || f.scheduled_at),
      badge: String(f.status || 'Note').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
      badgeColor: f.status === 'completed' ? '#059669' : '#D97706',
      details: f.notes,
    });
  });

  enquiries.forEach((e: any) => {
    const rawDate = e.created_at;
    const eventDate = rawDate ? parseUtcDate(rawDate) : new Date();
    timelineEvents.push({
      id: `e-${e.enquiry_id || e.id}`,
      type: 'enquiry',
      date: isNaN(eventDate.getTime()) ? new Date() : eventDate,
      title: `Requirement Logged: ${e.looking_for}`,
      subtitle: `Budget: ₹${(e.budget_min || 0).toLocaleString('en-IN')} - ₹${(e.budget_max || 0).toLocaleString('en-IN')}`,
      badge: String(e.status || 'New').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()),
      badgeColor: '#4F46E5',
      details: e.notes ? `Notes: ${e.notes}` : undefined,
    });
  });

  timelineEvents.sort((a, b) => b.date.getTime() - a.date.getTime());

  const isEnquiryUnclaimed =
    String(activeTargetId).toUpperCase().startsWith('ENQ') &&
    enquiries.length > 0 &&
    !(enquiries[0] as any).claimed_by &&
    !(enquiries[0] as any).assigned_to &&
    !(enquiries[0] as any).responsible_employee_id;

  return (
    <View style={styles.container}>
      {/* Top Header Bar */}
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={themeTokens.colors.textPrimary} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 8 }}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {customer.name}
          </Text>
          <Text style={styles.headerSubtitle}>
            {customer.customer_type ? (customer.customer_type.charAt(0).toUpperCase() + customer.customer_type.slice(1).toLowerCase()) : 'Tenant'}
            {customer.lead_source ? ` • Source: ${customer.lead_source}` : ''}
          </Text>
        </View>

        {/* Top-Right Status Dropdown Pill (Hidden until claimed) */}
        {!isEnquiryUnclaimed && enquiries.length > 0 && userRole !== 'field_executive' && (() => {
          const primaryEnq = enquiries[0];
          const st = String(primaryEnq.status || 'new').toLowerCase();
          const stLabel =
            st === 'deal_closed' || st === 'fulfilled'
              ? 'Deal Closed'
              : st === 'contacted'
                ? 'In Progress'
                : st === 'follow_up'
                  ? 'Follow-up'
                  : st === 'visit_scheduled'
                    ? 'Visit'
                    : st === 'aborted' || st === 'not_interested'
                      ? 'Aborted'
                      : st === 'meeting_scheduled'
                        ? 'Meeting'
                        : (primaryEnq.status || 'New').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase());
          const stColor =
            st === 'deal_closed' || st === 'fulfilled'
              ? '#16A34A'
              : st === 'aborted' || st === 'not_interested'
                ? '#DC2626'
                : st === 'follow_up'
                  ? '#7C3AED'
                  : st === 'contacted'
                    ? '#D97706'
                    : st === 'new'
                      ? '#0F766E'
                      : '#1D4ED8';
          const stBg =
            st === 'deal_closed' || st === 'fulfilled'
              ? '#DCFCE7'
              : st === 'aborted' || st === 'not_interested'
                ? '#FEE2E2'
                : st === 'follow_up'
                  ? '#F3E8FF'
                  : st === 'contacted'
                    ? '#FEF3C7'
                    : st === 'new'
                      ? '#F0FDFA'
                      : '#EFF6FF';
          const stBorder =
            st === 'deal_closed' || st === 'fulfilled'
              ? '#86EFAC'
              : st === 'aborted' || st === 'not_interested'
                ? '#FECACA'
                : st === 'follow_up'
                  ? '#DDD6FE'
                  : st === 'contacted'
                    ? '#FDE68A'
                    : st === 'new'
                      ? '#99F6E4'
                      : '#BFDBFE';
          return (
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 99,
                backgroundColor: stBg,
                borderWidth: 1,
                borderColor: stBorder,
                marginRight: 6,
              }}
              onPress={() => setStatusModalEnquiry(primaryEnq)}
              activeOpacity={0.8}
            >
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: stColor, marginRight: 5 }} />
              <Text style={{ fontSize: 11, fontWeight: '800', color: stColor }} numberOfLines={1}>
                {stLabel}
              </Text>
              <Ionicons name="chevron-down" size={11} color={stColor} style={{ marginLeft: 3 }} />
            </TouchableOpacity>
          );
        })()}

        {/* Unified Edit Enquiry Button (Hidden on Closed / Aborted / Unclaimed deals) */}
        {!isEnquiryUnclaimed && (userRole === 'super_admin' || userRole === 'admin') && !['deal_closed', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(String(enquiries[0]?.status || '').toLowerCase()) && (
          <TouchableOpacity
            onPress={() => {
              if (String(activeTargetId).toUpperCase().startsWith('ENQ') && enquiries.length > 0) {
                openEditRequirementModal(enquiries[0]);
              } else {
                setEditProfileVisible(true);
              }
            }}
            style={styles.editBtn}
          >
            <Ionicons name="create-outline" size={20} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        )}
      </View>

      {/* Action Bar: Unclaimed enquiries show Claim & Lock ONLY; claimed enquiries show Call, WhatsApp, Schedule Visit */}
      <View style={styles.quickBar}>
        {!isEnquiryUnclaimed && (
          <>
            <TouchableOpacity style={styles.actionCallBtn} onPress={handleCall}>
              <Ionicons name="call" size={16} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>Call</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.actionWaBtn} onPress={handleWhatsApp}>
              <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>WhatsApp</Text>
            </TouchableOpacity>
          </>
        )}

        {isEnquiryUnclaimed && (userRole || '').toLowerCase() !== 'field_executive' && (
          <TouchableOpacity
            style={[styles.actionAddReqBtn, { flex: 1, backgroundColor: '#0284C7' }]}
            onPress={async () => {
              try {
                await mobileApi.claimEnquiry(enquiries[0].enquiry_id);
                showToast('Lead Claimed', `Enquiry #${enquiries[0].enquiry_id} is now locked to you.`, 'success');
                await fetchDossier();
              } catch (err: any) {
                showToast('Cannot Claim', err?.message || 'Could not claim enquiry.', 'error');
              }
            }}
          >
            <Text style={styles.actionBtnText} numberOfLines={1}>Claim &amp; Lock Enquiry</Text>
          </TouchableOpacity>
        )}

        {!isEnquiryUnclaimed && (String(activeTargetId).toUpperCase().startsWith('ENQ') && enquiries.length > 0 ? (
          !hasWonMeetingOrDeal && !['closing', 'deal_closed', 'closing_initiated', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(String(enquiries[0].status || '').toLowerCase()) && !(enquiries[0] as any).has_active_meeting ? (
            <TouchableOpacity
              style={styles.actionAddReqBtn}
              onPress={() => openScheduleVisitModal(undefined, enquiries[0])}
            >
              <Text style={styles.actionBtnText} numberOfLines={1}>Schedule Visit</Text>
            </TouchableOpacity>
          ) : null
        ) : (
          <TouchableOpacity
            style={styles.actionAddReqBtn}
            onPress={() => setAddReqModalVisible(true)}
          >
            <Text style={styles.actionBtnText} numberOfLines={1}>Add Requirement</Text>
          </TouchableOpacity>
        ))}
      </View>

      {isEnquiryUnclaimed && (
        <View style={{ marginHorizontal: 14, marginTop: 10, padding: 11, borderRadius: 10, backgroundColor: '#FFFBEB', borderWidth: 1, borderColor: '#FDE68A', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="lock-closed-outline" size={16} color="#B45309" />
          <Text style={{ flex: 1, fontSize: 12, color: '#92400E', fontWeight: '600' }}>
            Claim this enquiry first to unlock Call, WhatsApp, Follow-ups, Visits, and Activity History.
          </Text>
        </View>
      )}

      {/* Navigation Tabs (Scrollable 5 Tabs; Unclaimed shows Requirements only) */}
      <View style={styles.tabBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabBarScroll}
        >
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'requirements' && styles.activeTabItem]}
            onPress={() => setActiveTab('requirements')}
          >
            <Ionicons
              name="list-outline"
              size={15}
              color={activeTab === 'requirements' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
            />
            <Text style={[styles.tabItemText, activeTab === 'requirements' && styles.activeTabItemText]}>
              Requirements ({enquiries.length})
            </Text>
          </TouchableOpacity>

          {!isEnquiryUnclaimed && (
            <>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'visits' && styles.activeTabItem]}
                onPress={() => setActiveTab('visits')}
              >
                <Ionicons
                  name="walk-outline"
                  size={15}
                  color={activeTab === 'visits' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
                />
                <Text style={[styles.tabItemText, activeTab === 'visits' && styles.activeTabItemText]}>
                  Visits ({visits.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'meetings' && styles.activeTabItem]}
                onPress={() => setActiveTab('meetings')}
              >
                <Ionicons
                  name="people-outline"
                  size={15}
                  color={activeTab === 'meetings' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
                />
                <Text style={[styles.tabItemText, activeTab === 'meetings' && styles.activeTabItemText]}>
                  Meetings ({meetings.length})
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'notes' && styles.activeTabItem]}
                onPress={() => setActiveTab('notes')}
              >
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={15}
                  color={activeTab === 'notes' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
                />
                <Text style={[styles.tabItemText, activeTab === 'notes' && styles.activeTabItemText]}>
                  Follow-up Notes ({followups.length})
                </Text>
              </TouchableOpacity>

              {/* Matches tab disabled per request
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'matches' && styles.activeTabItem]}
            onPress={() => setActiveTab('matches')}
          >
            <Ionicons
              name="home-outline"
              size={15}
              color={activeTab === 'matches' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
            />
            <Text style={[styles.tabItemText, activeTab === 'matches' && styles.activeTabItemText]}>
              Matches ({matched_properties.length})
            </Text>
          </TouchableOpacity>
          */}

              <TouchableOpacity
                style={[styles.tabItem, activeTab === 'timeline' && styles.activeTabItem]}
                onPress={() => setActiveTab('timeline')}
              >
                <Ionicons
                  name="time-outline"
                  size={15}
                  color={activeTab === 'timeline' ? themeTokens.colors.primaryDark : themeTokens.colors.textSecondary}
                />
                <Text style={[styles.tabItemText, activeTab === 'timeline' && styles.activeTabItemText]}>
                  Activity History
                </Text>
              </TouchableOpacity>
            </>
          )}
        </ScrollView>
      </View>

      {/* Main Tab Content */}
      <ScrollView style={styles.content} keyboardShouldPersistTaps="handled">
        <FadeSlideIn key={activeTab} distance={8} duration={160}>
          {/* TAB 1: REQUIREMENTS ("What They Need") */}
          {activeTab === 'requirements' && (
            <View>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {String(activeTargetId).toUpperCase().startsWith('ENQ') ? 'Enquiry Details' : 'Customer Requirements'}
                </Text>
                {!String(activeTargetId).toUpperCase().startsWith('ENQ') && (
                  <TouchableOpacity
                    style={styles.addMiniBtn}
                    onPress={() => {
                      setEditingEnquiry(null);
                      setReqTransType('rent');
                      setReqLookingFor('');
                      setReqSocietyId('OTHER');
                      setReqSocietyName('Other');
                      setReqLocation('');
                      setReqBudgetMin('5000');
                      setReqBudgetMax('');
                      setReqMoveInDate('');
                      setReqNotes('');
                      setAddReqModalVisible(true);
                    }}
                  >
                    <Text style={styles.addMiniBtnText}>Add New Requirement</Text>
                  </TouchableOpacity>
                )}
              </View>

              {enquiries.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="clipboard-outline" size={32} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No requirements logged yet</Text>
                  <Text style={styles.emptyDesc}>Tap &apos;Add Requirement&apos; above to record what this client is looking for.</Text>
                </View>
              ) : (
                enquiries.map((enq) => {
                  const furnishingList = (enq as any).furnishing_preferences?.length > 0
                    ? (enq as any).furnishing_preferences
                    : (enq as any).furnishing_options?.length > 0
                      ? (enq as any).furnishing_options
                      : (enq as any).furnishing
                        ? [(enq as any).furnishing]
                        : [];
                  const moveInRaw = (enq as any).move_in_by || (enq as any).move_in_date;
                  const moveInDate = moveInRaw ? new Date(moveInRaw) : null;
                  const moveInLabel = moveInDate && !isNaN(moveInDate.getTime())
                    ? moveInDate.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : moveInRaw ? String(moveInRaw) : 'Not specified';
                  const resolvedLeadSource = (enq as any).lead_source || customer.lead_source || '';
                  const lso = (enq as any).lead_source_other || (customer as any).lead_source_other;
                  const hasLso = Boolean(lso && (lso.reference_by || lso.source_name || lso.name || lso.phone || lso.details));
                  const resolvedPrimaryPhone = (enq as any).customer_phone || customer.primary_phone || '';
                  const resolvedAltPhone = (enq as any).alternate_phone || customer.alternate_phone || '';
                  const resolvedWaPhone = (enq as any).whatsapp_phone || customer.whatsapp_phone || '';
                  const assignedExecName = (enq as any).claimed_by_name || (enq as any).responsible_employee_name || '';

                  const toCleanList = (val: any): string[] => {
                    if (Array.isArray(val)) return val.map((s) => String(s || '').trim()).filter((s) => s && s.toLowerCase() !== 'other');
                    if (typeof val === 'string') return val.split(',').map((s) => s.trim()).filter((s) => s && s.toLowerCase() !== 'other');
                    return [];
                  };
                  const cleanSocieties = toCleanList((enq as any).preferred_societies ?? (enq as any).preferred_society);
                  const cleanLocations = toCleanList((enq as any).preferred_locations ?? (enq as any).preferred_location);

                  const specItems: { icon: any; label: string; value: string }[] = [
                    { icon: 'bed-outline', label: 'Furnishing', value: furnishingList.length > 0 ? furnishingList.join(', ') : 'Any' },
                    { icon: 'calendar-outline', label: 'Shifting / Move-in Date', value: moveInLabel },
                    { icon: 'people-outline', label: 'Client Type', value: customer.customer_type ? customer.customer_type.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase()) : 'Tenant' },
                    ...(enq.transaction_type?.toLowerCase() !== 'sale' && (enq as any).tenant_type
                      ? [{ icon: 'person-outline' as const, label: 'Tenant Type', value: String((enq as any).tenant_type) }]
                      : []),
                    ...(assignedExecName
                      ? [{ icon: 'person-circle-outline' as const, label: 'Assigned Executive', value: assignedExecName }]
                      : []),
                  ];

                  return (
                  <View
                    key={enq.enquiry_id || enq.id}
                    style={[styles.enquiryCard, { gap: 10 }]}
                  >
                    <View style={styles.enquiryTopRow}>
                      <Text style={styles.enquiryId}>#{enq.enquiry_id}</Text>
                      <Text style={styles.budgetValue}>
                        ₹{(enq.budget_min || 0).toLocaleString('en-IN')} – ₹{(enq.budget_max || 0).toLocaleString('en-IN')}
                        {enq.transaction_type === 'rent' ? '/mo' : ''}
                      </Text>
                    </View>

                    <Text style={styles.enquiryReqText}>
                      {enq.looking_for} ({enq.transaction_type ? enq.transaction_type.toUpperCase() : 'RENT'})
                    </Text>

                    {['aborted', 'not_interested', 'cancelled'].includes(String(enq.status || '').toLowerCase()) && (enq as any).abort_reason ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 10, padding: 10, marginVertical: 4 }}>
                        <Ionicons name="close-circle-outline" size={16} color="#DC2626" />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 10, fontWeight: '800', color: '#DC2626', textTransform: 'uppercase' }}>Abort Reason</Text>
                          <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#991B1B', marginTop: 1 }}>{(enq as any).abort_reason}</Text>
                        </View>
                      </View>
                    ) : null}

                    {/* 2-Column Requirement Grid */}
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
                      {specItems.map((sp) => (
                        <View
                          key={sp.label}
                          style={{
                            width: '48.2%',
                            backgroundColor: '#F8FAFC',
                            borderRadius: 10,
                            padding: 9,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                          }}
                        >
                          <View style={{ width: 26, height: 26, borderRadius: 7, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                            <Ionicons name={sp.icon} size={13} color="#1D4ED8" />
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 10, fontWeight: '600', color: '#64748B' }}>{sp.label}</Text>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }} numberOfLines={2}>{sp.value}</Text>
                          </View>
                        </View>
                      ))}
                    </View>

                    {/* Preferred Society & Preferred Area */}
                    <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                        <Ionicons name="business-outline" size={14} color="#1D4ED8" style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Preferred Society</Text>
                          <Text style={{ fontSize: 12.5, fontWeight: '600', color: cleanSocieties.length > 0 ? '#0F172A' : '#94A3B8', marginTop: 1 }}>
                            {cleanSocieties.length > 0 ? cleanSocieties.join(', ') : 'Any / Not specified'}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                        <Ionicons name="location-outline" size={14} color="#059669" style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Preferred Area</Text>
                          <Text style={{ fontSize: 12.5, fontWeight: '600', color: cleanLocations.length > 0 ? '#0F172A' : '#94A3B8', marginTop: 1 }}>
                            {cleanLocations.length > 0 ? cleanLocations.join(', ') : 'Any / Not specified'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {/* Contact & Lead Source Details */}
                    {(resolvedPrimaryPhone || resolvedAltPhone || resolvedWaPhone || resolvedLeadSource || hasLso || (typeof lso === 'string' && lso.trim())) && (
                      <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 6 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Contact & Lead Source</Text>
                        {resolvedPrimaryPhone ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>Primary Phone</Text>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>{resolvedPrimaryPhone}</Text>
                          </View>
                        ) : null}
                        {resolvedAltPhone ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>Alternate Phone</Text>
                            <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{resolvedAltPhone}</Text>
                          </View>
                        ) : null}
                        {resolvedWaPhone ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>WhatsApp</Text>
                            <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>{resolvedWaPhone}</Text>
                          </View>
                        ) : null}
                        {resolvedLeadSource ? (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>Lead Source</Text>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>{resolvedLeadSource}</Text>
                          </View>
                        ) : null}
                        {hasLso && (
                          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#E2E8F0', gap: 2 }}>
                            {lso.reference_by ? <Text style={{ fontSize: 11.5, color: '#0F172A' }}>Reference By: <Text style={{ fontWeight: '700' }}>{lso.reference_by}</Text></Text> : null}
                            {lso.source_name ? <Text style={{ fontSize: 11.5, color: '#0F172A' }}>Source: <Text style={{ fontWeight: '700' }}>{lso.source_name}</Text></Text> : null}
                            {lso.name ? <Text style={{ fontSize: 11.5, color: '#0F172A' }}>Contact: <Text style={{ fontWeight: '700' }}>{lso.name}</Text></Text> : null}
                            {lso.phone ? <Text style={{ fontSize: 11.5, color: '#0F172A' }}>Phone: <Text style={{ fontWeight: '700' }}>{lso.phone}</Text></Text> : null}
                            {lso.details ? <Text style={{ fontSize: 11.5, color: '#334155' }}>Details: {lso.details}</Text> : null}
                          </View>
                        )}
                        {!hasLso && typeof lso === 'string' && lso.trim() ? (
                          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11.5, color: '#334155' }}>{lso}</Text>
                          </View>
                        ) : null}
                      </View>
                    )}

                    {enq.notes && (
                      <Text style={styles.enquiryNotes}>&quot;{enq.notes}&quot;</Text>
                    )}

                    {/* Creator / Added by details as shown in inventory */}
                    <View style={styles.creatorMetaRow}>
                      <Ionicons name="person-circle-outline" size={13} color="#64748B" />
                      <Text style={styles.creatorMetaText}>
                        Added by <Text style={{ fontWeight: '700', color: '#1E293B' }}>{enq.created_by_name || 'Admin User'}</Text>
                        {enq.created_by_role ? ` (${enq.created_by_role.replace('_', ' ')})` : ''} • {enq.created_at ? formatDateTime(enq.created_at) : 'Earlier'}
                      </Text>
                    </View>

                    {(userRole === 'super_admin' || userRole === 'admin') && !String(activeTargetId).toUpperCase().startsWith('ENQ') && (
                      <View style={[styles.enquiryActionRow, { flexDirection: 'row', gap: 8 }]}>
                        <TouchableOpacity
                          style={[styles.enqScheduleBtn, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', paddingHorizontal: 14 }]}
                          onPress={() => {
                            openEditRequirementModal(enq);
                          }}
                        >
                          <Ionicons name="create-outline" size={13} color="#1D4ED8" />
                          <Text style={[styles.enqScheduleBtnText, { color: '#1D4ED8' }]}>Edit</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                  );
                })
              )}

              {otherActiveEnquiries.length > 0 && (
                <View style={[styles.infoCard, { marginBottom: 12, backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                  <Text style={[styles.infoCardTitle, { color: '#1E40AF', marginBottom: 6 }]}>
                    Other Active Requirements for This Client ({otherActiveEnquiries.length})
                  </Text>
                  <View style={{ gap: 6 }}>
                    {otherActiveEnquiries.map((oe: any) => (
                      <TouchableOpacity
                        key={oe.enquiry_id}
                        disabled={!oe.can_open}
                        onPress={() => {
                          if (oe.can_open) {
                            setActiveTargetId(oe.enquiry_id);
                            setActiveTab('requirements');
                          }
                        }}
                        style={{
                          backgroundColor: '#FFFFFF',
                          borderRadius: 8,
                          padding: 10,
                          borderWidth: 1,
                          borderColor: '#DBEAFE',
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                            #{oe.enquiry_id} • {oe.looking_for} ({String(oe.transaction_type || 'rent').toUpperCase()})
                          </Text>
                          <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                            Budget: ₹{(oe.budget_min || 0).toLocaleString('en-IN')} - ₹{(oe.budget_max || 0).toLocaleString('en-IN')}
                            {oe.claimed_by_name ? ` • ${oe.claimed_by_name}` : ' • Open Pool'}
                          </Text>
                        </View>
                        {oe.can_open ? (
                          <Ionicons name="chevron-forward" size={16} color="#2563EB" />
                        ) : (
                          <Ionicons name="lock-closed-outline" size={14} color="#94A3B8" />
                        )}
                      </TouchableOpacity>
                    ))}
                  </View>
                </View>
              )}

            </View>
          )}

          {/* TAB: VISITS - Full Showing History for this Customer */}
          {activeTab === 'visits' && (
            <View>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Customer Visit History ({visits.length})</Text>
              </View>

              {visits.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="walk-outline" size={36} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No site visits recorded yet</Text>
                  <Text style={styles.emptyDesc}>Use the Schedule Visit button above to book a property visit.</Text>
                </View>
              ) : (
                visits.map((v: any, vIdx: number) => {
                  const schedDate = parseUtcDate(v.scheduled_at || v.created_at);
                  const isCompleted = v.status === 'completed';
                  const isCancelled = v.status === 'cancelled';
                  const rawId = String(v.assigned_to || v.claimed_by || v.created_by || '');
                  const mappedName = rawId ? userMap[rawId] : null;
                  const executiveName =
                    (v.assigned_name && !v.assigned_name.toLowerCase().includes('executive')) ? v.assigned_name
                      : (v.claimed_by_name && !v.claimed_by_name.toLowerCase().includes('executive')) ? v.claimed_by_name
                        : (mappedName && !mappedName.toLowerCase().includes('executive')) ? mappedName
                          : (v.agent_name && !v.agent_name.toLowerCase().includes('executive')) ? v.agent_name
                            : (v.created_by_name && !v.created_by_name.toLowerCase().includes('executive')) ? v.created_by_name
                              : (v.completed_by_name && !v.completed_by_name.toLowerCase().includes('executive')) ? v.completed_by_name
                                : (Object.values(userMap).find(n => n && !n.toLowerCase().includes('executive')))
                                || 'Staff Member';

                  return (
                    <View key={v.visit_id || v.id || vIdx} style={styles.visitHistoryCard}>
                      {/* Header: Property & Status */}
                      <View style={styles.visitCardHeader}>
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.visitPropTitle} numberOfLines={1}>
                            #{v.property_id} • {v.property_society || 'Property Visit'}
                          </Text>
                          {v.property_bhk ? (
                            <Text style={styles.visitPropSubtitle}>{v.property_bhk} Unit</Text>
                          ) : null}
                        </View>
                        <View
                          style={[
                            styles.statusBadge,
                            isCompleted
                              ? { backgroundColor: '#DCFCE7' }
                              : isCancelled
                                ? { backgroundColor: '#FEE2E2' }
                                : { backgroundColor: '#DBEAFE' },
                          ]}
                        >
                          <Text
                            style={[
                              styles.statusBadgeText,
                              isCompleted
                                ? { color: '#15803D' }
                                : isCancelled
                                  ? { color: '#B91C1C' }
                                  : { color: '#1D4ED8' },
                            ]}
                          >
                            {(v.status || 'SCHEDULED').toUpperCase()}
                          </Text>
                        </View>
                      </View>

                      {/* Date & Time in IST */}
                      <View style={styles.visitDateRow}>
                        <Ionicons name="time-outline" size={14} color="#64748B" />
                        <Text style={styles.visitDateText}>
                          {formatDateTime(schedDate)}
                        </Text>
                      </View>

                      {/* Showing In-Charge / Handled By Real Human Name */}
                      <View style={styles.executivePill}>
                        <Ionicons name="person" size={12} color="#1D4ED8" />
                        <Text style={styles.executivePillText}>
                          {isCompleted ? 'Completed by' : 'Showing In-Charge'}: {executiveName}
                        </Text>
                      </View>

                      {/* Outcome Badge if recorded */}
                      {v.outcome ? (
                        <View style={styles.outcomeBox}>
                          <Text style={styles.outcomeBoxText}>Outcome: {v.outcome}</Text>
                        </View>
                      ) : null}

                      {/* Notes & Remarks */}
                      {(v.notes || v.remarks) ? (
                        <View style={styles.visitNotesBox}>
                          <Text style={styles.visitNotesText}>
                            &quot;{v.notes || v.remarks}&quot;
                          </Text>
                        </View>
                      ) : null}

                      {/* Inline State-Driven Visit Actions (Reschedule / Complete / Schedule Meeting) */}
                      {(() => {
                        const linkedEnq = enquiries.find((e) => e.enquiry_id === v.enquiry_id);
                        const isActiveVisit = ['scheduled', 'confirmed', 'rescheduled', 'claimed'].includes(String(v.status || '').toLowerCase());
                        const isClosedOrLocked =
                          !linkedEnq ||
                          hasWonMeetingOrDeal ||
                          ['closing', 'deal_closed', 'closing_initiated', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(
                            String(linkedEnq.status || '').toLowerCase()
                          ) ||
                          Boolean((linkedEnq as any).has_active_meeting);
                        if (isClosedOrLocked) return null;

                        if (isActiveVisit) {
                          return (
                            <View style={[styles.visitCardFooter, { flexDirection: 'row', gap: 8 }]}>
                              <TouchableOpacity
                                style={[styles.visitFooterBtn, { flex: 1, backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}
                                onPress={() => {
                                  setReschedVisitItem(v);
                                  setReschedVisitDate('');
                                  setReschedVisitReason('');
                                }}
                              >
                                <Ionicons name="time-outline" size={13} color="#B45309" />
                                <Text style={[styles.visitFooterBtnText, { color: '#B45309' }]}>Reschedule</Text>
                              </TouchableOpacity>
                              <TouchableOpacity
                                style={[styles.visitFooterBtn, { flex: 1, backgroundColor: '#DCFCE7', borderColor: '#16A34A' }]}
                                onPress={() => {
                                  if (v.scheduled_at && parseUtcDate(v.scheduled_at).getTime() > Date.now()) {
                                    showToast('Too Early', 'You can mark this visit as completed only after its scheduled time.', 'error');
                                    return;
                                  }
                                  setCompleteVisitItem(v);
                                  setCompleteVisitOutcome('Schedule Meeting');
                                  setCompleteVisitRemarks('');
                                  setCompleteDirectFinalPrice('');
                                  setCompleteDirectTokenAmount('');
                                }}
                              >
                                <Ionicons name="checkmark-circle-outline" size={13} color="#15803D" />
                                <Text style={[styles.visitFooterBtnText, { color: '#15803D' }]}>Complete</Text>
                              </TouchableOpacity>
                            </View>
                          );
                        }

                        const outTxt = String(v.outcome || '').toLowerCase();
                        const isInterested =
                          isCompleted &&
                          (outTxt.includes('interested') || outTxt.includes('meeting')) &&
                          !outTxt.includes('not interested');

                        return (
                          <View style={styles.visitCardFooter}>
                            {isInterested ? (
                              <TouchableOpacity
                                style={[styles.visitFooterBtn, { backgroundColor: '#DCFCE7', borderColor: '#16A34A' }]}
                                onPress={() => {
                                  setMeetingModalVisit(v);
                                  setMeetingDate(new Date(Date.now() + 2 * 3600 * 1000).toISOString());
                                  setMeetingNotes(`Meeting after Visit ${v.visit_id}`);
                                }}
                              >
                                <Ionicons name="people" size={14} color="#15803D" />
                                <Text style={[styles.visitFooterBtnText, { color: '#15803D' }]}>Schedule Meeting</Text>
                              </TouchableOpacity>
                            ) : (
                              <TouchableOpacity
                                style={styles.visitFooterBtn}
                                onPress={() => openScheduleVisitModal(undefined, linkedEnq)}
                              >
                                <Ionicons name="repeat" size={13} color={themeTokens.colors.primaryDark} />
                                <Text style={styles.visitFooterBtnText}>Schedule Another Visit</Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        );
                      })()}
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* TAB: MEETINGS - Dedicated Meeting Management inside Enquiry Detail */}
          {activeTab === 'meetings' && (
            <View>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Meetings ({meetings.length})</Text>
              </View>
              {meetings.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="people-outline" size={36} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No meetings scheduled yet</Text>
                  <Text style={styles.emptyDesc}>
                    Complete a site visit with &quot;Interested - Schedule Meeting&quot; outcome to schedule a meeting here.
                  </Text>
                </View>
              ) : (
                <View>
                  {meetings.map((m: any) => {
                    const mId = m.meeting_id || m.id;
                    const isHexId = /^[a-f0-9]{24}$/i.test(String(mId || ''));
                    const mDisplayTitle = !isHexId && mId
                      ? `${mId} • ${m.property_label || m.property_id || 'Meeting'}`
                      : (m.property_label || m.property_id || 'Property Meeting');
                    const mStatus = String(m.status || 'scheduled').toLowerCase();
                    const isActiveM = ['scheduled', 'rescheduled', 'meeting_followup'].includes(mStatus);
                    const isWonM = mStatus === 'deal_closed';
                    const isFailM = mStatus === 'meeting_fail' || mStatus === 'cancelled';
                    const badgeBg = isWonM ? '#DCFCE7' : isFailM ? '#FEE2E2' : '#EFF6FF';
                    const badgeColor = isWonM ? '#166534' : isFailM ? '#991B1B' : '#1D4ED8';
                    const statusLabel = isWonM
                      ? 'Meeting Closed (Deal Closing)'
                      : mStatus === 'meeting_followup'
                        ? 'Follow-up'
                        : mStatus === 'meeting_fail'
                          ? 'Unsuccessful'
                          : mStatus.replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase());

                    return (
                      <View key={mId} style={[styles.visitHistoryCard, { borderLeftWidth: 3, borderLeftColor: badgeColor }]}>
                        <View style={styles.visitCardHeader}>
                          <View style={{ flex: 1, marginRight: 8 }}>
                            <Text style={styles.visitPropTitle} numberOfLines={1}>
                              {mDisplayTitle}
                            </Text>
                            <Text style={styles.visitDateText}>{formatDateTime(m.scheduled_at)}</Text>
                          </View>
                          <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
                            <Text style={{ fontSize: 10, fontWeight: '700', color: badgeColor }}>{statusLabel}</Text>
                          </View>
                        </View>
                        {m.notes ? (
                          <View style={styles.visitNotesBox}>
                            <Text style={styles.visitNotesText}>&quot;{m.notes}&quot;</Text>
                          </View>
                        ) : null}
                        {m.field_notes ? (
                          <Text style={{ fontSize: 11, color: '#1D4ED8', fontWeight: '600', marginTop: 4 }}>
                            Field Note: {m.field_notes}
                          </Text>
                        ) : null}
                        {m.token_amount != null ? (
                          <Text style={{ fontSize: 11, color: '#166534', fontWeight: '700', marginTop: 4 }}>
                            Token Logged: ₹{Number(m.token_amount).toLocaleString('en-IN')}
                          </Text>
                        ) : null}
                        {isActiveM && userRole !== 'field_executive' && (
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                            <TouchableOpacity
                              style={[styles.visitFooterBtn, { flex: 1, minWidth: '45%', backgroundColor: '#DCFCE7', borderColor: '#16A34A' }]}
                              onPress={() => {
                                if (m.scheduled_at && parseUtcDate(m.scheduled_at).getTime() > Date.now()) {
                                  showToast('Too Early', 'You can mark this meeting as completed only after its scheduled time.', 'error');
                                  return;
                                }
                                setInlineMeetingDeal(m);
                                setInlineTokenAmount('');
                                setInlineFinalPrice('');
                                setInlineDealNotes('');
                              }}
                            >
                              <Text style={[styles.visitFooterBtnText, { color: '#15803D' }]}>Meeting Successful</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.visitFooterBtn, { flex: 1, minWidth: '45%', backgroundColor: '#FFFBEB', borderColor: '#FCD34D' }]}
                              onPress={() => {
                                setInlineMeetingResched(m);
                                setInlineMeetingReschedDate('');
                                setInlineMeetingReschedReason('');
                              }}
                            >
                              <Text style={[styles.visitFooterBtnText, { color: '#B45309' }]}>Reschedule</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.visitFooterBtn, { flex: 1, minWidth: '45%', backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                              onPress={() => {
                                if (m.scheduled_at && parseUtcDate(m.scheduled_at).getTime() > Date.now()) {
                                  showToast('Too Early', 'You can mark this meeting as completed only after its scheduled time.', 'error');
                                  return;
                                }
                                setInlineMeetingFail(m);
                                setInlineMeetingFailReason('');
                              }}
                            >
                              <Text style={[styles.visitFooterBtnText, { color: '#DC2626' }]}>Meeting Fail</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* TAB 2: FOLLOW-UP NOTES ("write follow up notes for them") */}
          {activeTab === 'notes' && (
            <View>
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                <Text style={[styles.sectionTitle, { marginBottom: 0 }]}>Follow-up Notes ({followups.length})</Text>
                <TouchableOpacity
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: '#1D4ED8',
                    paddingHorizontal: 14,
                    paddingVertical: 8,
                    borderRadius: 10,
                  }}
                  onPress={() => {
                    setEditingFollowupId(null);
                    setFollowupCategory('Client Call');
                    setNewNote('');
                    setNextFollowupDate('');
                    setFollowupModalVisible(true);
                  }}
                  activeOpacity={0.85}
                >
                  <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>Log Follow-up</Text>
                </TouchableOpacity>
              </View>
              {followups.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="chatbubbles-outline" size={32} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No follow-up notes yet</Text>
                  <Text style={styles.emptyDesc}>Type in the box above to log your first call or meeting notes.</Text>
                </View>
              ) : (
                followups.map((f: any, fIdx: number) => {
                  const rawRespId = String(f.responsible_user_id || f.created_by || '');
                  const mappedResp = rawRespId ? userMap[rawRespId] : null;
                  const authorName =
                    (f.responsible_name && !f.responsible_name.toLowerCase().includes('executive') && !f.responsible_name.toLowerCase().includes('staff') && !f.responsible_name.match(/^[0-9a-fA-F]{24}$/)) ? f.responsible_name
                      : (mappedResp && !mappedResp.toLowerCase().includes('executive') && !mappedResp.toLowerCase().includes('staff')) ? mappedResp
                        : (f.creator_name && !f.creator_name.toLowerCase().includes('executive')) ? f.creator_name
                          : (Object.values(userMap).find(n => n && !n.toLowerCase().includes('executive') && !n.toLowerCase().includes('staff')))
                          || 'Team Member';

                  const catMatch = String(f.notes || '').match(/^\[([^\]]+)\]\s*(.*)$/s);
                  const reasonLabel = catMatch ? catMatch[1].trim() : 'Follow-up Note';
                  const cleanNoteBody = catMatch ? catMatch[2].trim() : String(f.notes || '');

                  return (
                    <View key={f.followup_id || f.id} style={styles.noteItemCard}>
                      {/* Top Row: Reason (Left) + Date & Time (Right) */}
                      <View style={[styles.noteItemHeader, { marginBottom: 8 }]}>
                        <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
                          <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1D4ED8' }} numberOfLines={1}>
                            {reasonLabel}
                          </Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Text style={styles.noteDate}>
                            {formatDateTime(f.created_at || f.scheduled_at)}
                          </Text>
                          {((userRole === 'super_admin' || userRole === 'admin') ||
                            (userRole === 'executive' && (!currentUserId || [f.created_by, f.responsible_employee].map((x) => String(x || '')).includes(currentUserId)))) &&
                          (f.followup_id || f.id) ? (
                            <TouchableOpacity
                              onPress={() => {
                                setEditingFollowupId(f.followup_id || f.id);
                                setFollowupCategory(reasonLabel || 'Client Call');
                                setNewNote(cleanNoteBody);
                                setNextFollowupDate(
                                  ['scheduled', 'due'].includes(String(f.status || '').toLowerCase()) && f.scheduled_at
                                    ? f.scheduled_at
                                    : ''
                                );
                                setFollowupModalVisible(true);
                              }}
                              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                            >
                              <Ionicons name="create-outline" size={16} color="#1D4ED8" />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>

                      {/* Middle: Notes */}
                      <Text style={styles.noteContent}>{cleanNoteBody}</Text>

                      {fIdx === 0 &&
                        f.scheduled_at &&
                        ['scheduled', 'due'].includes(String(f.status || '').toLowerCase()) &&
                        !['closing', 'closing_initiated', 'deal_closed', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(
                          String(enquiries[0]?.status || '').toLowerCase()
                        ) && (() => {
                          const isOverdue = parseUtcDate(f.scheduled_at).getTime() < Date.now();
                          return (
                            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8, backgroundColor: isOverdue ? '#FEF2F2' : '#F5F3FF', borderWidth: 1, borderColor: isOverdue ? '#FECACA' : '#DDD6FE', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' }}>
                              {isOverdue ? (
                                <View style={{ backgroundColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>OVERDUE</Text>
                                </View>
                              ) : (
                                <Ionicons name="alarm-outline" size={13} color="#7C3AED" />
                              )}
                              <Text style={{ fontSize: 11, fontWeight: '700', color: isOverdue ? '#991B1B' : '#6D28D9' }}>
                                {isOverdue ? `Next was ${formatDateTime(f.scheduled_at)}` : `Next Schedule: ${formatDateTime(f.scheduled_at)}`}
                              </Text>
                            </View>
                          );
                        })()}
                      {f.outcome && (
                        <View style={styles.noteOutcomePill}>
                          <Text style={styles.noteOutcomeText}>Outcome: {f.outcome}</Text>
                        </View>
                      )}

                      {/* Bottom: Done by whom */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                        <Ionicons name="person-circle-outline" size={14} color="#64748B" />
                        <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }} numberOfLines={1}>
                          Done by {authorName}
                        </Text>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}

          {/* TAB 3: HISTORICAL TIMELINE (Matches Inventory Activity History) */}
          {activeTab === 'timeline' && (
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="time-outline" size={15} color="#4338CA" />
                  </View>
                  <View>
                    <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                      Activity History
                    </Text>
                    <Text style={{ fontSize: 10.5, color: '#64748B' }}>
                      {backendTimeline.length > 0 ? `${backendTimeline.length} updates recorded` : `${timelineEvents.length} updates recorded`}
                    </Text>
                  </View>
                </View>
              </View>
              {backendTimeline.length > 0 ? (
                <View>
                  {backendTimeline.map((ev, idx) => {
                    const evType = String(ev.event_type || '').toLowerCase();
                    const isVisit = evType.startsWith('visit') || ev.type === 'visit';
                    const isMeeting = evType.startsWith('meeting') || ev.type === 'meeting';
                    const isDeal = evType.startsWith('deal') || ev.type === 'deal';
                    const isFollowup = evType.startsWith('followup') || ev.type === 'followup';
                    const dotColor = isVisit ? '#16A34A' : isMeeting ? '#2563EB' : isDeal ? '#7C3AED' : isFollowup ? '#D97706' : '#4338CA';
                    const badgeBg = isVisit ? '#DCFCE7' : isMeeting ? '#DBEAFE' : isDeal ? '#F3E8FF' : isFollowup ? '#FEF3C7' : '#EEF2FF';
                    const ts = ev.timestamp || ev.created_at;
                    const formatted = formatActivityEvent(ev);
                    return (
                      <View key={ev.id || idx} style={{ flexDirection: 'row', gap: 10 }}>
                        <View style={{ alignItems: 'center', width: 16 }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dotColor, marginTop: 6 }} />
                          {idx < backendTimeline.length - 1 && (
                            <View style={{ width: 2, flex: 1, backgroundColor: '#E2E8F0', marginVertical: 4 }} />
                          )}
                        </View>
                        <View
                          style={{
                            flex: 1,
                            padding: 11,
                            backgroundColor: '#F8FAFC',
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            marginBottom: 10,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A', flex: 1 }}>
                              {formatted.title}
                            </Text>
                            <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '500' }}>
                              {ts ? safeFormatDate(ts, '') : ''}
                            </Text>
                          </View>
                          {formatted.description ? (
                            <Text style={{ fontSize: 12, color: '#334155', marginTop: 4, lineHeight: 17 }}>
                              {formatted.description}
                            </Text>
                          ) : null}
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 7 }}>
                            <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: badgeBg }}>
                              <Text style={{ fontSize: 10, fontWeight: '700', color: dotColor }}>
                                {formatted.actorText}
                              </Text>
                            </View>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : timelineEvents.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="time-outline" size={32} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No activity history recorded</Text>
                </View>
              ) : (
                <View style={styles.timelineContainer}>
                  {timelineEvents.map((ev, idx) => (
                    <View key={ev.id || idx} style={styles.timelineItem}>
                      {/* Left Icon Node */}
                      <View style={styles.timelineNode}>
                        <View
                          style={[
                            styles.timelineCircle,
                            {
                              backgroundColor:
                                ev.type === 'visit' ? '#DBEAFE' : ev.type === 'followup' ? '#FEF3C7' : '#F3E8FF',
                            },
                          ]}
                        >
                          <Ionicons
                            name={
                              ev.type === 'visit'
                                ? 'calendar'
                                : ev.type === 'followup'
                                  ? 'chatbubble'
                                  : 'document-text'
                            }
                            size={14}
                            color={ev.badgeColor}
                          />
                        </View>
                        {idx < timelineEvents.length - 1 && <View style={styles.timelineLine} />}
                      </View>

                      {/* Right Content Box */}
                      <View style={styles.timelineContentBox}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                          <Text style={styles.timelineTitle}>{ev.title}</Text>
                          <View style={[styles.timelineBadge, { backgroundColor: ev.badgeColor }]}>
                            <Text style={styles.timelineBadgeText}>{ev.badge}</Text>
                          </View>
                        </View>
                        <Text style={styles.timelineSubtitle}>{ev.subtitle}</Text>
                        {ev.details && <Text style={styles.timelineDetails}>{ev.details}</Text>}
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>
          )}

          {/* TAB 4: MATCHED PROPERTIES */}
          {activeTab === 'matches' && (
            <View>
              <Text style={styles.sectionTitle}>
                Matched Properties in Active Inventory ({matched_properties.length})
              </Text>
              {matched_properties.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Ionicons name="home-outline" size={32} color={themeTokens.colors.textSecondary} />
                  <Text style={styles.emptyTitle}>No matching units found</Text>
                  <Text style={styles.emptyDesc}>
                    Try expanding budget range or society preferences in requirements.
                  </Text>
                </View>
              ) : (
                matched_properties.map((matchItem: any, idx: number) => {
                  const prop = matchItem.property || matchItem;
                  return (
                    <View key={prop.property_id || idx} style={styles.matchPropCard}>
                      <View style={styles.matchPropHeader}>
                        <Text style={styles.matchPropId}>{prop.property_id}</Text>
                        <View style={styles.scorePill}>
                          <Text style={styles.scorePillText}>{matchItem.match_score || 95}% Match</Text>
                        </View>
                      </View>

                      <Text style={styles.matchPropSociety}>{prop.society_name}</Text>
                      <Text style={styles.matchPropLocation}>
                        {prop.property_type} • {prop.location}
                      </Text>

                      <View style={styles.matchPropPriceRow}>
                        <Text style={styles.matchPropPrice}>
                          ₹{(prop.expected_amount || 0).toLocaleString()}
                          {prop.transaction_type === 'rent' ? '/mo' : ''}
                        </Text>
                        {!hasWonMeetingOrDeal && enquiries.some((e) => !['closing', 'deal_closed', 'closing_initiated', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(String(e.status || '').toLowerCase()) && !(e as any).has_active_meeting) && (
                          <TouchableOpacity
                            style={styles.matchScheduleBtn}
                            onPress={() => openScheduleVisitModal(prop)}
                          >
                            <Ionicons name="calendar-outline" size={14} color="#FFFFFF" />
                            <Text style={styles.matchScheduleBtnText}>Schedule Visit</Text>
                          </TouchableOpacity>
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          )}

          <View style={{ height: 40 }} />
        </FadeSlideIn>
      </ScrollView>

      {/* MODAL 1: ADD REQUIREMENT / WHAT THEY NEED (Full Real Enquiry Form) */}
      <Modal visible={addReqModalVisible} animationType="slide" transparent onRequestClose={() => setAddReqModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { maxHeight: '90%' }]}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>
                    {editingEnquiry
                      ? (String(activeTargetId).toUpperCase().startsWith('ENQ') ? `Edit Enquiry #${editingEnquiry.enquiry_id}` : `Edit Requirement #${editingEnquiry.enquiry_id}`)
                      : 'Add Requirement'}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                    {editingEnquiry ? `Update enquiry details for ${data?.customer?.name || 'Client'}` : `Live enquiry registration for ${data?.customer?.name || 'Client'}`}
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setAddReqModalVisible(false)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {editingEnquiry && String(activeTargetId).toUpperCase().startsWith('ENQ') && (
                  <View style={{ marginBottom: 10, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                    <Text style={styles.formLabel}>Client Full Name *</Text>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Client name"
                      placeholderTextColor={themeTokens.colors.textSecondary}
                      value={editName}
                      onChangeText={setEditName}
                    />
                    {(userRole === 'super_admin' || userRole === 'admin') && (
                      <>
                        <Text style={styles.formLabel}>Primary Mobile Number * (Admin Only)</Text>
                        <TextInput
                          style={styles.modalInput}
                          placeholder="10-digit mobile number"
                          placeholderTextColor={themeTokens.colors.textSecondary}
                          keyboardType="phone-pad"
                          value={editPhone}
                          onChangeText={setEditPhone}
                        />
                      </>
                    )}
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>Alternate Phone</Text>
                        <TextInput
                          style={styles.modalInput}
                          placeholder="Optional"
                          placeholderTextColor={themeTokens.colors.textSecondary}
                          keyboardType="phone-pad"
                          value={editAltPhone}
                          onChangeText={setEditAltPhone}
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>WhatsApp Phone</Text>
                        <TextInput
                          style={styles.modalInput}
                          placeholder="Optional"
                          placeholderTextColor={themeTokens.colors.textSecondary}
                          keyboardType="phone-pad"
                          value={editWaPhone}
                          onChangeText={setEditWaPhone}
                        />
                      </View>
                    </View>
                    <Text style={styles.formLabel}>Client Type</Text>
                    <View style={styles.transRow}>
                      {(['tenant', 'buyer'] as const).map((ct) => (
                        <TouchableOpacity
                          key={ct}
                          style={[styles.transBtn, editCustType === ct && styles.transBtnActive]}
                          onPress={() => setEditCustType(ct)}
                        >
                          <Text style={[styles.transBtnText, editCustType === ct && styles.transBtnTextActive]}>
                            {ct === 'tenant' ? 'Tenant' : 'Buyer'}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                )}

                {/* Transaction Type */}
                <Text style={styles.formLabel}>Transaction Type *</Text>
                <View style={styles.transRow}>
                  <TouchableOpacity
                    style={[styles.transBtn, reqTransType === 'rent' && styles.transBtnActive]}
                    onPress={() => setReqTransType('rent')}
                  >
                    <Text style={[styles.transBtnText, reqTransType === 'rent' && styles.transBtnTextActive]}>
                      For Rent
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.transBtn, reqTransType === 'sale' && styles.transBtnActive]}
                    onPress={() => setReqTransType('sale')}
                  >
                    <Text style={[styles.transBtnText, reqTransType === 'sale' && styles.transBtnTextActive]}>
                      For Sale / Buy
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* BHK / Looking For Chips (Multi-Select) */}
                <Text style={styles.formLabel}>Looking For (BHK — Multi-Select) *</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {['1 RK', '1 BHK', '2 BHK', '2 BHK + Study', '3 BHK', '3 BHK + 3T', '4 BHK', 'Villa', 'Studio', 'Commercial'].map((bhk) => {
                      const isSelected = reqConfigurations.includes(bhk);
                      return (
                        <TouchableOpacity
                          key={bhk}
                          style={[styles.chipOption, isSelected && styles.chipOptionActive]}
                          onPress={() => {
                            setReqConfigurations((prev) => {
                              const next = prev.includes(bhk) ? prev.filter((x) => x !== bhk) : [...prev, bhk];
                              setReqLookingFor(next.join(', '));
                              return next;
                            });
                          }}
                        >
                          <Text style={[styles.chipOptionText, isSelected && styles.chipOptionTextActive]}>
                            {bhk}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <Text style={styles.formLabel}>Furnishing Preferences (Multi-Select)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {['Semi', 'Fully', 'Raw'].map((furn) => {
                    const isSel = reqFurnishingPrefs.includes(furn);
                    return (
                      <TouchableOpacity
                        key={furn}
                        style={[styles.chipOption, isSel && styles.chipOptionActive]}
                        onPress={() =>
                          setReqFurnishingPrefs((prev) =>
                            prev.includes(furn) ? prev.filter((x) => x !== furn) : [...prev, furn]
                          )
                        }
                      >
                        <Text style={[styles.chipOptionText, isSel && styles.chipOptionTextActive]}>
                          {furn}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TextInput
                  style={styles.modalInput}
                  placeholder="Or specify custom unit config (e.g. 3 BHK Penthouse)"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  value={reqLookingFor}
                  onChangeText={setReqLookingFor}
                />

                {/* Preferred Society Selector */}
                <Text style={styles.formLabel}>Preferred Society</Text>
                <TouchableOpacity
                  style={styles.dropdownSelectorBtn}
                  onPress={() => setSocietyModalVisible(true)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons name="business-outline" size={16} color="#1D4ED8" />
                    <Text style={[styles.dropdownSelectorText, !reqSocietyName && { color: '#94A3B8' }]}>
                      {reqSocietyName || 'Tap to choose preferred society...'}
                    </Text>
                  </View>
                  {reqSocietyName ? (
                    <TouchableOpacity
                      onPress={(e) => {
                        e.stopPropagation();
                        setReqSocietyName('');
                        setReqSocietyId('');
                      }}
                    >
                      <Ionicons name="close-circle" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  ) : (
                    <Ionicons name="chevron-down" size={16} color="#94A3B8" />
                  )}
                </TouchableOpacity>

                {/* Preferred Sector / Area */}
                <Text style={styles.formLabel}>Preferred Area Tags (Optional)</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Optional tags separated by comma (e.g. Sector 62, Indirapuram)"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  value={reqLocation}
                  onChangeText={setReqLocation}
                />

                {/* Budget Range */}
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formLabel}>Min Budget (₹) *</Text>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="5000"
                      placeholderTextColor={themeTokens.colors.textSecondary}
                      keyboardType="numeric"
                      value={reqBudgetMin}
                      onChangeText={setReqBudgetMin}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formLabel}>Max Budget (₹) *</Text>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Max amount in ₹"
                      placeholderTextColor={themeTokens.colors.textSecondary}
                      keyboardType="numeric"
                      value={reqBudgetMax}
                      onChangeText={setReqBudgetMax}
                    />
                  </View>
                </View>

                {/* Tenant Preference */}
                <Text style={styles.formLabel}>Tenant Type</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                  {['Family', 'Bachelor', 'Live-in Couple'].map((pref) => (
                    <TouchableOpacity
                      key={pref}
                      style={[styles.chipOption, reqTenantPref === pref && styles.chipOptionActive]}
                      onPress={() => setReqTenantPref(pref)}
                    >
                      <Text style={[styles.chipOptionText, reqTenantPref === pref && styles.chipOptionTextActive]}>
                        {pref}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Lead Priority (Urgency-Based) */}
                <Text style={styles.formLabel}>Requirement Urgency</Text>
                <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                  <TouchableOpacity
                    style={[styles.priorityPillBtn, reqPriority === 'immediate' && styles.priorityPillHotActive]}
                    onPress={() => setReqPriority('immediate')}
                  >
                    <Text style={[styles.priorityPillBtnText, reqPriority === 'immediate' && styles.priorityPillHotTextActive]}>
                      Immediate
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.priorityPillBtn, reqPriority === 'urgent' && styles.priorityPillWarmActive]}
                    onPress={() => setReqPriority('urgent')}
                  >
                    <Text style={[styles.priorityPillBtnText, reqPriority === 'urgent' && styles.priorityPillWarmTextActive]}>
                      Urgent
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.priorityPillBtn, reqPriority === 'flexible' && styles.priorityPillColdActive]}
                    onPress={() => setReqPriority('flexible')}
                  >
                    <Text style={[styles.priorityPillBtnText, reqPriority === 'flexible' && styles.priorityPillColdTextActive]}>
                      Flexible
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Generated Via (Lead Source) */}
                <View style={{ marginBottom: 12 }}>
                  <SearchableSelectDropdown
                    label="Generated Via (Lead Source)"
                    placeholder="Select Generated Via..."
                    value={reqLeadSource}
                    options={[
                      '99acres',
                      'MagicBricks',
                      'NoBroker',
                      'YouTube',
                      'Facebook Marketplace',
                      'Facebook Page',
                      'Insta',
                      'Phone Call',
                      'WhatsApp',
                      'Forum NBH',
                      'Forum MyGate',
                      'Website',
                      'Walk-in',
                      'Reference',
                    ].map((src) => ({ value: src, label: src }))}
                    searchPlaceholder="Search lead source..."
                    onSelect={(src) => {
                      setReqLeadSource(src);
                      if (src !== 'Reference') {
                        setReqLeadOtherName('');
                        setReqLeadOtherPhone('');
                        setReqLeadOtherDetails('');
                      }
                    }}
                  />
                  {reqLeadSource === 'Reference' && (
                    <View style={{ marginTop: 8, padding: 10, backgroundColor: '#F8FAFC', borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Reference Details</Text>
                      <TextInput
                        style={styles.modalInput}
                        placeholder="Reference Name *"
                        placeholderTextColor="#9CA3AF"
                        value={reqLeadOtherName}
                        onChangeText={setReqLeadOtherName}
                      />
                      <TextInput
                        style={styles.modalInput}
                        placeholder="Contact Number"
                        placeholderTextColor="#9CA3AF"
                        keyboardType="phone-pad"
                        value={reqLeadOtherPhone}
                        onChangeText={setReqLeadOtherPhone}
                      />
                      <TextInput
                        style={[styles.modalInput, { height: 60, textAlignVertical: 'top' }]}
                        placeholder="Full Details / Notes"
                        placeholderTextColor="#9CA3AF"
                        multiline
                        value={reqLeadOtherDetails}
                        onChangeText={setReqLeadOtherDetails}
                      />
                    </View>
                  )}
                </View>

                {/* Target Move-In Date */}
                <View style={{ marginBottom: 12 }}>
                  <DateTimePickerField
                    mode="date"
                    label="Shifting / Move-in Date (Optional)"
                    value={reqMoveInDate}
                    onChangeValue={setReqMoveInDate}
                    placeholder="Select shifting / move-in date..."
                  />
                </View>

                {/* Notes */}
                <Text style={styles.formLabel}>Client Notes & Preferences</Text>
                <TextInput
                  style={[styles.modalInput, { height: 70, textAlignVertical: 'top' }]}
                  placeholder="Enter client specifications, furnishing preferences, floor preference..."
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  multiline
                  value={reqNotes}
                  onChangeText={setReqNotes}
                />
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalSubmitBtn, savingReq && { opacity: 0.7 }]}
                onPress={handleCreateRequirement}
                disabled={savingReq}
                activeOpacity={0.88}
              >
                {savingReq ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                    <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                    <Text style={styles.modalSubmitBtnText} numberOfLines={1}>
                      {editingEnquiry ? 'Update Requirement' : 'Save Requirement'}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>
          </View>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>

      {/* Society Selection Modal (Direct Live MongoDB Lookup) */}
      <Modal visible={societyModalVisible} animationType="slide" transparent onRequestClose={() => setSocietyModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { maxHeight: 500 }]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Select Preferred Society</Text>
                <TouchableOpacity onPress={() => setSocietyModalVisible(false)}>
                  <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <TextInput
                style={[styles.modalInput, { marginBottom: 10 }]}
                placeholder="Search live societies..."
                placeholderTextColor={themeTokens.colors.textSecondary}
                value={societySearch}
                onChangeText={setSocietySearch}
              />

              <ScrollView style={{ maxHeight: 340 }}>
                {/* Default Other Society Option */}
                <TouchableOpacity
                  style={{
                    paddingVertical: 12,
                    paddingHorizontal: 12,
                    borderBottomWidth: 1,
                    borderBottomColor: '#F1F5F9',
                    backgroundColor: reqSocietyId === 'OTHER' ? '#EFF6FF' : 'transparent',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                  onPress={() => {
                    setReqSocietyId('OTHER');
                    setReqSocietyName('Other');
                    setSocietyModalVisible(false);
                    setSocietySearch('');
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: reqSocietyId === 'OTHER' ? '#1D4ED8' : '#1E293B' }}>
                      Other
                    </Text>
                    <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Outside Society / Custom Society</Text>
                  </View>
                  {reqSocietyId === 'OTHER' ? (
                    <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />
                  ) : (
                    <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                  )}
                </TouchableOpacity>
                {societiesList
                  .filter((s) => {
                    const sName = s.name || s.society_name || '';
                    const sLoc = s.location || '';
                    return (
                      !societySearch ||
                      sName.toLowerCase().includes(societySearch.toLowerCase()) ||
                      sLoc.toLowerCase().includes(societySearch.toLowerCase())
                    );
                  })
                  .map((soc) => {
                    const sName = soc.name || soc.society_name || '';
                    const sLoc = soc.location || '';
                    return (
                      <TouchableOpacity
                        key={soc.id || soc.society_id}
                        style={{
                          paddingVertical: 12,
                          paddingHorizontal: 12,
                          borderBottomWidth: 1,
                          borderBottomColor: '#F1F5F9',
                          flexDirection: 'row',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                        }}
                        onPress={() => {
                          setReqSocietyId(soc.society_id || soc.id);
                          setReqSocietyName(sName);
                          if (sLoc && !reqLocation) setReqLocation(sLoc);
                          setSocietyModalVisible(false);
                          setSocietySearch('');
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#1E293B' }}>{sName}</Text>
                          {sLoc ? <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>{sLoc}</Text> : null}
                        </View>
                        <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                      </TouchableOpacity>
                    );
                  })}
              </ScrollView>
            </View>
          </View>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 2: EDIT CUSTOMER PROFILE */}
      <Modal visible={editProfileVisible} animationType="slide" transparent onRequestClose={() => setEditProfileVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Edit Client Details</Text>
                <TouchableOpacity onPress={() => setEditProfileVisible(false)}>
                  <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                <Text style={styles.formLabel}>Full Name *</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Full Name"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  value={editName}
                  onChangeText={setEditName}
                />

                <Text style={styles.formLabel}>Alternate Phone</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Secondary contact number"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  keyboardType="phone-pad"
                  value={editAltPhone}
                  onChangeText={setEditAltPhone}
                />

                <Text style={styles.formLabel}>WhatsApp Phone</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="WhatsApp number"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  keyboardType="phone-pad"
                  value={editWaPhone}
                  onChangeText={setEditWaPhone}
                />

                <Text style={styles.formLabel}>Urgency to Onboard</Text>
                <View style={styles.transRow}>
                  {(['immediate', 'urgent', 'flexible'] as const).map((p) => (
                    <TouchableOpacity
                      key={p}
                      style={[styles.transBtn, editPriority === p && styles.transBtnActive]}
                      onPress={() => setEditPriority(p as any)}
                    >
                      <Text style={[styles.transBtnText, editPriority === p && styles.transBtnTextActive]}>
                        {p.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <Text style={styles.formLabel}>Client Type</Text>
                <View style={styles.transRow}>
                  {(['tenant', 'buyer', 'owner', 'agent'] as const).map((ct) => (
                    <TouchableOpacity
                      key={ct}
                      style={[styles.transBtn, editCustType === ct && styles.transBtnActive]}
                      onPress={() => setEditCustType(ct)}
                    >
                      <Text style={[styles.transBtnText, editCustType === ct && styles.transBtnTextActive]}>
                        {ct.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>

              <TouchableOpacity
                style={[styles.modalSubmitBtn, savingProfile && { opacity: 0.7 }]}
                onPress={handleUpdateProfile}
                disabled={savingProfile}
              >
                {savingProfile ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText} numberOfLines={1}>Save Client Details</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL 3: SCHEDULE SITE SHOWING VISIT */}
      <Modal visible={scheduleModalVisible} animationType="slide" transparent onRequestClose={() => setScheduleModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Ionicons name="calendar" size={20} color={themeTokens.colors.primaryDark} />
                  <Text style={styles.modalTitle}>Schedule Site Visit</Text>
                </View>
                <TouchableOpacity onPress={() => setScheduleModalVisible(false)}>
                  <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 440 }} showsVerticalScrollIndicator={false}>
                {/* Selected Property Preview Banner */}
                {scheduleTargetProp && (
                  <View style={styles.schedulePropCard}>
                    <View style={styles.schedulePropHeader}>
                      <Text style={styles.schedulePropId}>#{scheduleTargetProp.property_id}</Text>
                      <View style={styles.schedulePropBadge}>
                        <Text style={styles.schedulePropBadgeText}>
                          {scheduleTargetProp.transaction_type === 'rent' ? 'FOR RENT' : 'FOR SALE'}
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.schedulePropSociety}>{scheduleTargetProp.society_name}</Text>
                    <Text style={styles.schedulePropMeta}>
                      {scheduleTargetProp.bhk || scheduleTargetProp.property_type || 'Residential'} • {scheduleTargetProp.location || 'Prime Location'}
                    </Text>
                    <Text style={styles.schedulePropPrice}>
                      ₹{(scheduleTargetProp.expected_amount || 0).toLocaleString('en-IN')}
                      {scheduleTargetProp.transaction_type === 'rent' ? '/month' : ''}
                    </Text>
                  </View>
                )}

                {/* Customer Info Row */}
                {customer && (
                  <View style={styles.scheduleCustRow}>
                    <Ionicons name="person-circle-outline" size={18} color="#1D4ED8" />
                    <Text style={styles.scheduleCustText}>
                      Client: <Text style={{ fontWeight: '700', color: '#1E293B' }}>{customer.name}</Text> ({customer.primary_phone})
                    </Text>
                  </View>
                )}

                {/* Enquiry / Requirement Selector */}
                <Text style={styles.formLabel}>Target Requirement / Enquiry *</Text>
                {enquiries.length === 0 ? (
                  <View style={styles.noEnqWarningBox}>
                    <Text style={styles.noEnqWarningText}>
                      This customer has no active requirements. Please add a requirement first.
                    </Text>
                  </View>
                ) : enquiries.length === 1 ? (
                  <View style={styles.singleEnqBox}>
                    <Text style={styles.singleEnqId}>#{enquiries[0].enquiry_id}</Text>
                    <Text style={styles.singleEnqReq}>{enquiries[0].looking_for || 'Client Requirement'}</Text>
                  </View>
                ) : (
                  <View style={{ gap: 6, marginBottom: 12 }}>
                    {enquiries.map((e) => (
                      <TouchableOpacity
                        key={e.enquiry_id}
                        style={[
                          styles.enqSelectPill,
                          scheduleSelectedEnquiryId === e.enquiry_id && styles.enqSelectPillActive,
                        ]}
                        onPress={() => setScheduleSelectedEnquiryId(e.enquiry_id)}
                      >
                        <Ionicons
                          name={scheduleSelectedEnquiryId === e.enquiry_id ? 'radio-button-on' : 'radio-button-off'}
                          size={16}
                          color={scheduleSelectedEnquiryId === e.enquiry_id ? '#1D4ED8' : '#94A3B8'}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.enqSelectId, scheduleSelectedEnquiryId === e.enquiry_id && { color: '#1D4ED8' }]}>
                            #{e.enquiry_id} • {e.transaction_type?.toUpperCase()}
                          </Text>
                          <Text style={styles.enqSelectDesc} numberOfLines={1}>
                            {e.looking_for || 'Requirement'}
                          </Text>
                        </View>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}

                {/* Visit Assignment Mode (Self, Field Executive, Open Pool) */}
                <Text style={styles.formLabel}>Visit Assignment *</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                  {[
                    { id: 'self', label: 'Self' },
                    { id: 'assign', label: 'Field Executive' },
                    { id: 'open', label: 'Open Pool' },
                  ].map((opt) => (
                    <TouchableOpacity
                      key={opt.id}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 8,
                        alignItems: 'center',
                        borderWidth: 1,
                        borderColor: scheduleVisitMode === opt.id ? '#1D4ED8' : '#CBD5E1',
                        backgroundColor: scheduleVisitMode === opt.id ? '#EFF6FF' : '#FFFFFF',
                      }}
                      onPress={() => setScheduleVisitMode(opt.id as any)}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: scheduleVisitMode === opt.id ? '#1D4ED8' : '#475569' }}>
                        {opt.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {scheduleVisitMode === 'assign' && (
                  <View style={{ marginBottom: 10 }}>
                    <Text style={styles.formLabel}>Select Field Executive / Staff</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {fieldExecutives.map((u: any) => {
                        const uid = String(u.id || u._id);
                        const active = scheduleAssignedTo === uid;
                        return (
                          <TouchableOpacity
                            key={uid}
                            onPress={() => setScheduleAssignedTo(uid)}
                            style={{
                              paddingHorizontal: 10,
                              paddingVertical: 6,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: active ? '#1D4ED8' : '#CBD5E1',
                              backgroundColor: active ? '#1D4ED8' : '#FFFFFF',
                            }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: active ? '#FFFFFF' : '#334155' }}>
                              {u.full_name || u.email}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {/* Date & Time Picker */}
                <View style={{ marginVertical: 6 }}>
                  <DateTimePickerField
                    label="Showing Date & Time *"
                    value={scheduleDate}
                    onChangeValue={setScheduleDate}
                    placeholder="Select visit date & time..."
                    assigneeId={scheduleVisitMode === 'assign' ? (scheduleAssignedTo || undefined) : undefined}
                    required
                  />
                </View>

                {/* Instructions / Notes */}
                <Text style={styles.formLabel}>Showing Instructions / Notes</Text>
                <TextInput
                  style={[styles.modalInput, { height: 64, textAlignVertical: 'top' }]}
                  placeholder="e.g. Client requested evening showing, wants clubhouse tour"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                  multiline
                  numberOfLines={2}
                  value={scheduleNotes}
                  onChangeText={setScheduleNotes}
                />
              </ScrollView>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#E2E8F0', marginTop: 0 }]}
                  onPress={() => setScheduleModalVisible(false)}
                >
                  <Text style={[styles.modalSubmitBtnText, { color: '#475569' }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.modalSubmitBtn,
                    { flex: 1.5, marginTop: 0 },
                    (schedulingVisit || !scheduleSelectedEnquiryId || !scheduleDate) && { opacity: 0.6 },
                  ]}
                  onPress={handleConfirmScheduleVisit}
                  disabled={schedulingVisit || !scheduleSelectedEnquiryId || !scheduleDate}
                >
                  {schedulingVisit ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Confirm Visit</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>

      {/* Schedule Meeting Modal (when Visit Outcome = Interested) */}
      {meetingModalVisit && (
        <Modal visible={Boolean(meetingModalVisit)} animationType="slide" transparent onRequestClose={() => setMeetingModalVisit(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: '80%' }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Schedule Meeting</Text>
                  <TouchableOpacity onPress={() => setMeetingModalVisit(null)}>
                    <Ionicons name="close" size={22} color="#64748B" />
                  </TouchableOpacity>
                </View>
                <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>
                  Enquiry: #{meetingModalVisit.enquiry_id} • Property: {meetingModalVisit.property_society || meetingModalVisit.property_id || 'OTHER'}
                </Text>
                <DateTimePickerField
                  mode="datetime"
                  label="Meeting Date & Time *"
                  value={meetingDate}
                  onChangeValue={setMeetingDate}
                  placeholder="Select meeting date & time..."
                />
                <Text style={styles.formLabel}>Meeting Notes</Text>
                <TextInput
                  style={[styles.modalInput, { height: 74, textAlignVertical: 'top' }]}
                  placeholder="Agenda, owner availability, negotiation notes..."
                  value={meetingNotes}
                  onChangeText={setMeetingNotes}
                  multiline
                />
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, (savingMeeting || !meetingDate) && { opacity: 0.6 }]}
                  disabled={savingMeeting || !meetingDate}
                  onPress={async () => {
                    if (!meetingDate) return;
                    setSavingMeeting(true);
                    try {
                      await mobileApi.scheduleMeeting({
                        enquiry_id: meetingModalVisit.enquiry_id,
                        property_id: meetingModalVisit.property_id || 'OTHER',
                        scheduled_at: meetingDate,
                        visit_id: meetingModalVisit.visit_id,
                        notes: meetingNotes.trim() || undefined,
                      });
                      setMeetingModalVisit(null);
                      showToast('Success', 'Meeting scheduled successfully.', 'success');
                      await fetchDossier();
                    } catch (e: any) {
                      showToast('Cannot Schedule Meeting', e?.message || 'Failed to schedule meeting.', 'error');
                    } finally {
                      setSavingMeeting(false);
                    }
                  }}
                >
                  {savingMeeting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Confirm Meeting</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* MODAL 4: FULL ENQUIRY DETAIL & TIMELINE MODAL (100% Identical to Enquiries Screen) */}
      {selectedEnquiry && (
        <Modal visible={Boolean(selectedEnquiry)} animationType="slide" transparent onRequestClose={() => setSelectedEnquiry(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: '88%' }]}>
                {/* Header */}
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.modalTitle}>Enquiry #{selectedEnquiry.enquiry_id}</Text>
                      <View
                        style={[
                          styles.badgePillSmall,
                          {
                            backgroundColor:
                              selectedEnquiry.status === 'deal_closed'
                                ? '#D1FAE5'
                                : selectedEnquiry.status === 'aborted'
                                  ? '#FEE2E2'
                                  : '#EEF2FF',
                          },
                        ]}
                      >
                        <Text
                          style={{
                            fontSize: 10,
                            fontWeight: '800',
                            color:
                              selectedEnquiry.status === 'deal_closed'
                                ? '#047857'
                                : selectedEnquiry.status === 'aborted'
                                  ? '#B91C1C'
                                  : '#4338CA',
                          }}
                        >
                          {selectedEnquiry.status === 'meeting_scheduled' && !(selectedEnquiry as any).has_active_meeting
                            ? 'FOLLOW UP'
                            : selectedEnquiry.status.replace('_', ' ').toUpperCase()}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                      Created: {selectedEnquiry.created_at ? formatDateTime(selectedEnquiry.created_at) : 'Earlier'}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedEnquiry(null)}>
                    <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingVertical: 6 }}>
                  {/* Client Contact Quick Action Card */}
                  <View style={{ backgroundColor: '#F8FAFC', padding: 12, borderRadius: 8, borderColor: '#E2E8F0', borderWidth: 1 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B', letterSpacing: 0.5 }}>CLIENT CONTACT</Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                      <View>
                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E293B' }}>{selectedEnquiry.customer_name || customer.name}</Text>
                        <Text style={{ fontSize: 12, color: '#475569' }}>{selectedEnquiry.customer_phone || customer.primary_phone}</Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {(selectedEnquiry.customer_phone || customer.primary_phone) ? (
                          <>
                            <TouchableOpacity
                              style={{ backgroundColor: '#EEF2FF', padding: 6, borderRadius: 6 }}
                              onPress={handleCall}
                            >
                              <Ionicons name="call" size={16} color="#4338CA" />
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={{ backgroundColor: '#DCFCE7', padding: 6, borderRadius: 6 }}
                              onPress={handleWhatsApp}
                            >
                              <Ionicons name="logo-whatsapp" size={16} color="#16A34A" />
                            </TouchableOpacity>
                          </>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {/* Requirement Specifications */}
                  <View style={{ backgroundColor: '#FFFFFF', padding: 12, borderRadius: 8, borderColor: '#E2E8F0', borderWidth: 1, gap: 6 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B', letterSpacing: 0.5 }}>CLIENT PREFERENCES & BUDGET</Text>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: '#64748B' }}>Looking For:</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                        {selectedEnquiry.looking_for} ({selectedEnquiry.transaction_type ? selectedEnquiry.transaction_type.toUpperCase() : 'RENT'})
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: '#64748B' }}>Budget Range:</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                        ₹{safeLocale(selectedEnquiry.budget_min)} - ₹{safeLocale(selectedEnquiry.budget_max)}
                        {selectedEnquiry.transaction_type === 'rent' ? '/mo' : ''}
                      </Text>
                    </View>
                    {selectedEnquiry.preferred_societies && selectedEnquiry.preferred_societies.length > 0 ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#64748B' }}>Preferred Societies:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                          {selectedEnquiry.preferred_societies.join(', ')}
                        </Text>
                      </View>
                    ) : null}
                    {selectedEnquiry.preferred_locations && selectedEnquiry.preferred_locations.length > 0 ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#64748B' }}>Preferred Locations:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                          {selectedEnquiry.preferred_locations.join(', ')}
                        </Text>
                      </View>
                    ) : null}
                    {Array.isArray((selectedEnquiry as any).furnishing_options) && (selectedEnquiry as any).furnishing_options.length > 0 ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#64748B' }}>Furnishing:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                          {(selectedEnquiry as any).furnishing_options.join(', ')}
                        </Text>
                      </View>
                    ) : null}
                    {((selectedEnquiry as any).move_in_by || (selectedEnquiry as any).move_in_date) ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#64748B' }}>Move-In By:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                          {(selectedEnquiry as any).move_in_by || (selectedEnquiry as any).move_in_date}
                        </Text>
                      </View>
                    ) : null}
                    {(selectedEnquiry as any).lead_source ? (
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                        <Text style={{ fontSize: 12, color: '#64748B' }}>Lead Source:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                          {(selectedEnquiry as any).lead_source}
                          {(selectedEnquiry as any).lead_source_other
                            ? ` (${[(selectedEnquiry as any).lead_source_other.name, (selectedEnquiry as any).lead_source_other.phone, (selectedEnquiry as any).lead_source_other.details].filter(Boolean).join(' • ')})`
                            : ''}
                        </Text>
                      </View>
                    ) : null}
                    {selectedEnquiry.notes ? (
                      <View style={{ backgroundColor: '#FFFBEB', padding: 8, borderRadius: 6, marginTop: 4 }}>
                        <Text style={{ fontSize: 10, fontWeight: '700', color: '#B45309' }}>NOTES</Text>
                        <Text style={{ fontSize: 11, color: '#78350F', marginTop: 2 }}>{selectedEnquiry.notes}</Text>
                      </View>
                    ) : null}

                    {/* Who added this requirement with small detail below */}
                    <View style={[styles.creatorMetaRow, { marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }]}>
                      <Ionicons name="person-circle-outline" size={13} color="#64748B" />
                      <Text style={styles.creatorMetaText}>
                        Added by <Text style={{ fontWeight: '700', color: '#1E293B' }}>{selectedEnquiry.created_by_name || 'Admin User'}</Text>
                        {selectedEnquiry.created_by_role ? ` (${selectedEnquiry.created_by_role.replace('_', ' ')})` : ''} • {selectedEnquiry.created_at ? formatDateTime(selectedEnquiry.created_at) : 'Earlier'}
                      </Text>
                    </View>
                  </View>

                  {/* Action Suite Buttons */}
                  {!['closing', 'deal_closed', 'closing_initiated', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(
                    String(selectedEnquiry.status || '').toLowerCase()
                  ) && !(selectedEnquiry as any).has_active_meeting && (
                      <View style={{ gap: 6, marginTop: 4 }}>
                        <TouchableOpacity
                          style={[styles.modalSubmitBtn, { backgroundColor: themeTokens.colors.primaryDark }]}
                          onPress={() => {
                            const enq = selectedEnquiry;
                            setSelectedEnquiry(null);
                            openScheduleVisitModal(undefined, enq);
                          }}
                        >
                          <Text style={styles.modalSubmitBtnText}>Schedule Site Visit</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                </ScrollView>

                <TouchableOpacity style={[styles.modalCancelBtn, { marginTop: 6 }]} onPress={() => setSelectedEnquiry(null)}>
                  <Text style={styles.modalCancelBtnText}>Dismiss</Text>
                </TouchableOpacity>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal: Smart Matches Dialog (Identical to Enquiries Screen) */}
      {matchesModalVisible && (
        <Modal visible={matchesModalVisible} animationType="slide" transparent onRequestClose={() => setMatchesModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Property Matches</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                      Deterministic matcher for #{matchingEnquiry?.enquiry_id}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setMatchesModalVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                {loadingMatches ? (
                  <View style={{ padding: 30, alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={themeTokens.colors.primaryDark} />
                    <Text style={{ fontSize: 12, color: themeTokens.colors.textSecondary, marginTop: 6 }}>
                      Computing rule density matches...
                    </Text>
                  </View>
                ) : (
                  <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false}>
                    {matchesList.length === 0 ? (
                      <Text style={{ padding: 20, textAlign: 'center', color: themeTokens.colors.textSecondary }}>
                        No matching properties currently available in inventory.
                      </Text>
                    ) : (
                      matchesList.map((m: any, idx: number) => {
                        const p = m.property || m;
                        const propId = p.property_id || m.property_id || `PROP-${idx}`;
                        const socName = p.society_name || m.society_name || 'Society Scheduled';
                        const loc = p.location || m.location || 'Service Area';
                        const bhk = p.bhk || p.property_type || m.bhk || 'Residential Unit';
                        const expectedAmount = p.expected_amount !== undefined ? p.expected_amount : (m.expected_amount || 0);
                        const txType = p.transaction_type || m.transaction_type || (matchingEnquiry?.transaction_type || 'rent');
                        const matchScore = m.match_score !== undefined ? m.match_score : 85;
                        const matchReasons = m.match_reasons || [];

                        return (
                          <View key={propId || idx} style={styles.matchCandidateCard}>
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={{ fontSize: 13, fontWeight: '800', color: themeTokens.colors.primaryDark }}>
                                  #{propId}
                                </Text>
                                <Text style={{ fontSize: 12, fontWeight: '600', color: '#1E293B' }}>
                                  • {bhk}
                                </Text>
                              </View>
                              <View style={styles.matchScoreBadge}>
                                <Text style={styles.matchScoreBadgeText}>{matchScore}% Match</Text>
                              </View>
                            </View>

                            <Text style={{ fontSize: 14, fontWeight: '800', color: themeTokens.colors.textPrimary, marginTop: 4 }}>
                              {socName}
                            </Text>
                            <Text style={{ fontSize: 12, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                              {loc} • ₹{safeLocale(expectedAmount)}{txType === 'rent' ? '/mo' : ''}
                            </Text>

                            {matchReasons.length > 0 && (
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
                                {matchReasons.map((r: string, rIdx: number) => (
                                  <View key={rIdx} style={styles.matchTagPill}>
                                    <Text style={styles.matchTagText}>✓ {r}</Text>
                                  </View>
                                ))}
                              </View>
                            )}

                            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E5E7EB' }}>
                              {!hasWonMeetingOrDeal && !['closing', 'deal_closed', 'closing_initiated', 'fulfilled', 'aborted', 'not_interested', 'cancelled'].includes(String(matchingEnquiry?.status || '').toLowerCase()) && !(matchingEnquiry as any)?.has_active_meeting && (
                                <TouchableOpacity
                                  style={{
                                    flex: 1,
                                    backgroundColor: '#4338CA',
                                    paddingVertical: 7,
                                    borderRadius: 6,
                                    alignItems: 'center',
                                    flexDirection: 'row',
                                    justifyContent: 'center',
                                    gap: 4,
                                  }}
                                  onPress={() => {
                                    const enq = matchingEnquiry;
                                    setMatchesModalVisible(false);
                                    openScheduleVisitModal(p, enq || undefined);
                                  }}
                                >
                                  <Ionicons name="calendar-outline" size={13} color="#FFFFFF" />
                                  <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Schedule Visit</Text>
                                </TouchableOpacity>
                              )}

                              {matchingEnquiry?.customer_phone && (
                                <TouchableOpacity
                                  style={{
                                    backgroundColor: '#DCFCE7',
                                    paddingHorizontal: 10,
                                    paddingVertical: 7,
                                    borderRadius: 6,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                  onPress={() => {
                                    const text = encodeURIComponent(
                                      `Hello ${matchingEnquiry.customer_name}! We found a matching property for you:\n\n*${socName}* (${bhk})\n📍 ${loc}\n💰 ₹${safeLocale(expectedAmount)}${txType === 'rent' ? '/month' : ''}\nRef ID: ${propId}\n\nWould you like to schedule a showing visit?`
                                    );
                                    const cleanPhone = matchingEnquiry.customer_phone.replace(/[^0-9]/g, '');
                                    Linking.openURL(`https://wa.me/${cleanPhone}?text=${text}`);
                                  }}
                                >
                                  <Ionicons name="logo-whatsapp" size={15} color="#16A34A" />
                                </TouchableOpacity>
                              )}

                              <TouchableOpacity
                                style={{
                                  backgroundColor: '#ECFDF5',
                                  paddingHorizontal: 8,
                                  paddingVertical: 7,
                                  borderRadius: 6,
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  borderWidth: 1,
                                  borderColor: '#A7F3D0',
                                }}
                                onPress={() => {
                                  setMatchesModalVisible(false);
                                  setSelectedEnquiry(matchingEnquiry);
                                  setDealPropId(propId);
                                  setDealPrice(String(expectedAmount || ''));
                                  setCloseDealVisible(true);
                                }}
                              >
                                <Text style={{ color: '#047857', fontSize: 11, fontWeight: '700' }}>Close Deal</Text>
                              </TouchableOpacity>
                            </View>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>
                )}

                <TouchableOpacity
                  style={styles.closeModalBtn}
                  onPress={() => setMatchesModalVisible(false)}
                >
                  <Text style={styles.closeModalBtnText}>Close Matches</Text>
                </TouchableOpacity>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal: Close Deal Prompt */}
      {closeDealVisible && (
        <Modal visible={closeDealVisible} animationType="fade" transparent onRequestClose={() => setCloseDealVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: 380 }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Close Deal for Enquiry</Text>
                  <TouchableOpacity onPress={() => setCloseDealVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <View style={{ gap: 8, paddingVertical: 10 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Property ID *</Text>
                  <TextInput
                    style={[styles.modalInput, { textTransform: 'uppercase' }]}
                    placeholder="e.g. PROP0001"
                    value={dealPropId}
                    onChangeText={setDealPropId}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Final Closed Amount (₹)</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="e.g. 25000"
                    keyboardType="numeric"
                    value={dealPrice}
                    onChangeText={setDealPrice}
                  />
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Final Remarks</Text>
                  <TextInput
                    style={styles.modalInput}
                    placeholder="Agreement signed, token received..."
                    value={dealRemarks}
                    onChangeText={setDealRemarks}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setCloseDealVisible(false)}>
                    <Text style={styles.modalCancelBtnText} numberOfLines={1}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#059669', flex: 1.5, marginTop: 0 }]}
                    onPress={handleConfirmCloseDeal}
                    disabled={savingDeal}
                  >
                    <Text style={styles.modalSubmitBtnText} numberOfLines={1}>{savingDeal ? 'Saving...' : 'Confirm Deal'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Log / Edit Enquiry Follow-up Modal (Matches Inventory Owner Follow-up UI) */}
      {followupModalVisible && (
        <Modal visible={followupModalVisible} animationType="slide" transparent onRequestClose={() => { setFollowupModalVisible(false); setEditingFollowupId(null); }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>{editingFollowupId ? 'Edit Follow-up' : 'Log Follow-up'}</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                      {String(activeTargetId).toUpperCase().startsWith('ENQ') ? `#${activeTargetId} • ` : ''}Client: {customer.name}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => { setFollowupModalVisible(false); setEditingFollowupId(null); }}>
                    <Ionicons name="close" size={20} color="#374151" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled">
                  <Text style={styles.formLabel}>Conversation Category</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {[
                      'Client Call',
                      'Requirement Update',
                      'Budget / Price Talk',
                      'Visit Discussion',
                      'Callback Requested',
                    ].map((cat) => {
                      const active = followupCategory === cat;
                      return (
                        <TouchableOpacity
                          key={cat}
                          style={{
                            paddingHorizontal: 11,
                            paddingVertical: 6,
                            borderRadius: 99,
                            backgroundColor: active ? '#EFF6FF' : '#F1F5F9',
                            borderWidth: 1,
                            borderColor: active ? '#2563EB' : '#E2E8F0',
                          }}
                          onPress={() => setFollowupCategory(cat)}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: active ? '#1D4ED8' : '#475569' }}>
                            {cat}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>Follow-up Notes *</Text>
                  <TextInput
                    style={[styles.modalInput, { height: 86, textAlignVertical: 'top' }]}
                    placeholder="e.g. Client liked 2 BHK option, wants to discuss rent budget tomorrow."
                    placeholderTextColor={themeTokens.colors.textSecondary}
                    multiline
                    value={newNote}
                    onChangeText={setNewNote}
                  />

                  <View style={{ marginVertical: 10 }}>
                    <DateTimePickerField
                      label="Next Follow-up Reminder (Optional)"
                      value={nextFollowupDate}
                      onChangeValue={setNextFollowupDate}
                      placeholder="Pick date & time if client asked to follow up next..."
                      helperText="Optional: set when they want a next follow-up so you get notified."
                    />
                  </View>
                </ScrollView>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity
                    style={{ flex: 1, paddingVertical: 11, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}
                    onPress={() => { setFollowupModalVisible(false); setEditingFollowupId(null); }}
                  >
                    <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#475569' }} numberOfLines={1}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[{ flex: 1.5, paddingVertical: 11, borderRadius: 10, backgroundColor: '#1D4ED8', alignItems: 'center', justifyContent: 'center' }, savingNote && { opacity: 0.7 }]}
                    onPress={handleSaveFollowupNote}
                    disabled={savingNote}
                  >
                    {savingNote ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={{ fontSize: 13.5, fontWeight: '700', color: '#FFFFFF' }} numberOfLines={1}>{editingFollowupId ? 'Update Follow-up' : 'Save Follow-up'}</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
          <ToastHost />
        </Modal>
      )}

      {statusModalEnquiry && (
        <Modal visible={Boolean(statusModalEnquiry)} animationType="slide" onRequestClose={() => setStatusModalEnquiry(null)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT }}>
            <View style={styles.modalHeader}>
              <TouchableOpacity onPress={() => setStatusModalEnquiry(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="arrow-back" size={20} color="#0F172A" />
                <Text style={styles.modalTitle}>Update Enquiry Status — #{statusModalEnquiry.enquiry_id}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              <Text style={{ fontSize: 12, color: '#6B7280', marginBottom: 12 }}>
                Select new live status for Enquiry #{statusModalEnquiry.enquiry_id}:
              </Text>
              <View style={{ gap: 8 }}>
                {[
                  { id: 'new', label: 'New', color: '#0F766E', bg: '#F0FDFA' },
                  { id: 'contacted', label: 'In Progress', color: '#D97706', bg: '#FEF3C7' },
                  { id: 'follow_up', label: 'Follow-up', color: '#7C3AED', bg: '#F3E8FF' },
                  { id: 'visit_scheduled', label: 'Visit Scheduled', color: '#4338CA', bg: '#E0E7FF' },
                  { id: 'meeting_scheduled', label: 'Meeting Scheduled', color: '#2563EB', bg: '#EFF6FF' },
                  { id: 'deal_closed', label: 'Deal Closed', color: '#16A34A', bg: '#DCFCE7' },
                  { id: 'aborted', label: 'Aborted', color: '#DC2626', bg: '#FEE2E2' },
                ].map((s) => {
                  const curSt = String(statusModalEnquiry.status || 'new').toLowerCase();
                  const isSel = curSt === s.id || (s.id === 'deal_closed' && curSt === 'fulfilled');
                  return (
                    <TouchableOpacity
                      key={s.id}
                      style={[
                        {
                          flexDirection: 'row',
                          alignItems: 'center',
                          gap: 10,
                          padding: 14,
                          borderRadius: 12,
                          backgroundColor: '#FFFFFF',
                          borderWidth: 1,
                          borderColor: '#E2E8F0',
                        },
                        isSel && { borderColor: s.color, borderWidth: 1.5, backgroundColor: s.bg },
                      ]}
                      disabled={updatingEnqStatus}
                      onPress={async () => {
                        const targetEnq = statusModalEnquiry;
                        if (!targetEnq) return;
                        if (s.id === 'aborted') {
                          setStatusModalEnquiry(null);
                          setSelectedEnquiry(targetEnq);
                          setAbortReason('');
                          setAbortVisible(true);
                          return;
                        }
                        if (s.id === 'follow_up') {
                          setStatusModalEnquiry(null);
                          setActiveTargetId(targetEnq.enquiry_id);
                          setActiveTab('notes');
                          setFollowupModalVisible(true);
                          return;
                        }
                        setUpdatingEnqStatus(true);
                        try {
                          await mobileApi.changeEnquiryStatus(targetEnq.enquiry_id, s.id);
                          showToast('Status Updated', `Enquiry #${targetEnq.enquiry_id} changed to ${s.label}.`, 'success');
                          setStatusModalEnquiry(null);
                          await fetchDossier();
                        } catch (err: any) {
                          showToast('Update Failed', err?.message || 'Could not update status.', 'error');
                        } finally {
                          setUpdatingEnqStatus(false);
                        }
                      }}
                    >
                      <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: s.color }} />
                      <Text style={[{ fontSize: 14, fontWeight: '600', color: '#0F172A' }, isSel && { fontWeight: '800', color: s.color }]}>
                        {s.label}
                      </Text>
                      {isSel && (
                        <Ionicons name="checkmark-circle" size={18} color={s.color} style={{ marginLeft: 'auto' }} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
              {updatingEnqStatus && (
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12 }}>
                  <ActivityIndicator size="small" color="#1D4ED8" />
                  <Text style={{ fontSize: 12, color: '#1D4ED8' }}>Saving status change...</Text>
                </View>
              )}
            </ScrollView>
            <ToastHost />
          </View>
        </Modal>
      )}

      {/* Modal: Abort Enquiry Prompt */}
      {abortVisible && (
        <Modal visible={abortVisible} animationType="fade" transparent onRequestClose={() => setAbortVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: 300 }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Drop Lead / Close Enquiry</Text>
                  <TouchableOpacity onPress={() => setAbortVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <View style={{ gap: 8, paddingVertical: 10 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Reason for Dropping *</Text>
                  <TextInput
                    style={[styles.modalInput, { color: '#0F172A' }]}
                    placeholder="Client bought elsewhere / Budget mismatch / Not reachable"
                    placeholderTextColor="#475569"
                    value={abortReason}
                    onChangeText={setAbortReason}
                  />
                </View>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setAbortVisible(false)}>
                    <Text style={styles.modalCancelBtnText} numberOfLines={1}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#DC2626', flex: 1.5, marginTop: 0 }]}
                    onPress={handleConfirmAbort}
                    disabled={savingAbort}
                  >
                    <Text style={styles.modalSubmitBtnText} numberOfLines={1}>{savingAbort ? 'Dropping...' : 'Confirm Drop'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}
      {/* Inline Visit Reschedule Modal */}
      {reschedVisitItem && (
        <Modal visible={Boolean(reschedVisitItem)} animationType="slide" transparent onRequestClose={() => setReschedVisitItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Reschedule Visit</Text>
                  <TouchableOpacity onPress={() => setReschedVisitItem(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <DateTimePickerField
                  label="New Date & Time *"
                  value={reschedVisitDate}
                  onChangeValue={setReschedVisitDate}
                  placeholder="Select new date & time..."
                />
                <Text style={styles.formLabel}>Reason *</Text>
                <TextInput
                  style={[styles.modalInput, { height: 70, textAlignVertical: 'top' }]}
                  placeholder="Why is this visit being rescheduled?"
                  value={reschedVisitReason}
                  onChangeText={setReschedVisitReason}
                  multiline
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setReschedVisitItem(null)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.4, marginTop: 0, backgroundColor: '#D97706' }]}
                    disabled={savingVisitAction}
                    onPress={async () => {
                      if (!reschedVisitDate || reschedVisitReason.trim().length < 3) {
                        showToast('Required', 'Please pick a future date/time and enter a reason (min 3 characters).', 'error');
                        return;
                      }
                      if (new Date(reschedVisitDate).getTime() <= Date.now()) {
                        showToast('Invalid Time', 'Please select a future date and time to reschedule the visit.', 'error');
                        return;
                      }
                      setSavingVisitAction(true);
                      try {
                        await mobileApi.rescheduleVisit(
                          reschedVisitItem.visit_id,
                          reschedVisitDate,
                          reschedVisitReason.trim()
                        );
                        setReschedVisitItem(null);
                        showToast('Rescheduled', 'Visit updated.', 'success');
                        fetchDossier();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not reschedule visit.', 'error');
                      } finally {
                        setSavingVisitAction(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{savingVisitAction ? 'Saving...' : 'Save'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Inline Visit Complete Modal */}
      {completeVisitItem && (
        <Modal visible={Boolean(completeVisitItem)} animationType="slide" transparent onRequestClose={() => setCompleteVisitItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Complete Visit</Text>
                  <TouchableOpacity onPress={() => setCompleteVisitItem(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.formLabel}>Outcome *</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                  {(userRole === 'field_executive'
                    ? ['Schedule Meeting', 'Tell Executive to Close Deal Directly', 'Need Another Option', 'Not Interested']
                    : ['Schedule Meeting', 'Close Deal Directly', 'Need Another Option', 'Not Interested']
                  ).map((opt) => (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.chipOption, completeVisitOutcome === opt && styles.chipOptionActive]}
                      onPress={() => setCompleteVisitOutcome(opt)}
                    >
                      <Text style={[styles.chipOptionText, completeVisitOutcome === opt && styles.chipOptionTextActive]}>{opt}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {completeVisitOutcome === 'Close Deal Directly' && userRole !== 'field_executive' && (
                  <View style={{ backgroundColor: '#F0FDF4', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#86EFAC', marginBottom: 10, gap: 6 }}>
                    <Text style={{ fontSize: 11.5, fontWeight: '800', color: '#166534' }}>Closing Deal Payment Details</Text>
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Final Agreed Price (₹) *"
                      keyboardType="numeric"
                      value={completeDirectFinalPrice}
                      onChangeText={setCompleteDirectFinalPrice}
                    />
                    <TextInput
                      style={styles.modalInput}
                      placeholder="Token / Full Payment (₹) *"
                      keyboardType="numeric"
                      value={completeDirectTokenAmount}
                      onChangeText={setCompleteDirectTokenAmount}
                    />
                  </View>
                )}
                <Text style={styles.formLabel}>Notes / Remarks</Text>
                <TextInput
                  style={[styles.modalInput, { height: 80, textAlignVertical: 'top' }]}
                  placeholder="Enter visit feedback..."
                  value={completeVisitRemarks}
                  onChangeText={setCompleteVisitRemarks}
                  multiline
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setCompleteVisitItem(null)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.4, marginTop: 0, backgroundColor: '#16A34A' }]}
                    disabled={savingVisitAction}
                    onPress={async () => {
                      if (!completeVisitOutcome) {
                        showToast('Outcome Required', 'Please select a visit outcome.', 'error');
                        return;
                      }
                      if (completeVisitRemarks.trim().length < 3) {
                        showToast('Notes Required', 'Please add visit feedback (at least 3 characters).', 'error');
                        return;
                      }
                      if (completeVisitOutcome === 'Close Deal Directly' && userRole !== 'field_executive' && (!completeDirectFinalPrice.trim() || !completeDirectTokenAmount.trim())) {
                        showToast('Payment Required', 'Please enter Final Price and Token / Full Payment amount.', 'error');
                        return;
                      }
                      setSavingVisitAction(true);
                      try {
                        await mobileApi.completeVisit(
                          completeVisitItem.visit_id,
                          completeVisitOutcome,
                          completeVisitRemarks.trim() || undefined
                        );
                        if (completeVisitOutcome === 'Close Deal Directly' && userRole !== 'field_executive') {
                          await mobileApi.closeEnquiryDeal(completeVisitItem.enquiry_id, {
                            property_id: completeVisitItem.property_id || 'OTHER',
                            deal_amount: Number(completeDirectFinalPrice),
                            final_price: Number(completeDirectFinalPrice),
                            token_amount: Number(completeDirectTokenAmount),
                            final_remarks: completeVisitRemarks.trim(),
                          });
                          showToast('Deal Closing Started', 'Moved directly to Closing Deals.', 'success');
                        } else {
                          showToast('Completed', 'Visit marked as completed.', 'success');
                        }
                        setCompleteVisitItem(null);
                        fetchDossier();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not complete visit.', 'error');
                      } finally {
                        setSavingVisitAction(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{savingVisitAction ? 'Saving...' : (completeVisitOutcome === 'Close Deal Directly' && userRole !== 'field_executive' ? 'Move to Closing' : 'Mark Completed')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Inline Meeting Reschedule Modal */}
      {inlineMeetingResched && (
        <Modal visible={Boolean(inlineMeetingResched)} animationType="slide" transparent onRequestClose={() => setInlineMeetingResched(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Reschedule Meeting</Text>
                  <TouchableOpacity onPress={() => setInlineMeetingResched(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <DateTimePickerField
                  label="New Date & Time *"
                  value={inlineMeetingReschedDate}
                  onChangeValue={setInlineMeetingReschedDate}
                  placeholder="Select new meeting date & time..."
                />
                <Text style={styles.formLabel}>Reason *</Text>
                <TextInput
                  style={[styles.modalInput, { height: 70, textAlignVertical: 'top' }]}
                  placeholder="Reason for rescheduling..."
                  value={inlineMeetingReschedReason}
                  onChangeText={setInlineMeetingReschedReason}
                  multiline
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setInlineMeetingResched(null)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.4, marginTop: 0, backgroundColor: '#D97706' }]}
                    disabled={savingMeetingAction}
                    onPress={async () => {
                      if (!inlineMeetingReschedDate || inlineMeetingReschedReason.trim().length < 3) {
                        showToast('Required', 'Please select a future date/time and enter a reason (min 3 characters).', 'error');
                        return;
                      }
                      if (new Date(inlineMeetingReschedDate).getTime() <= Date.now()) {
                        showToast('Invalid Time', 'Please select a future date and time to reschedule the meeting.', 'error');
                        return;
                      }
                      setSavingMeetingAction(true);
                      try {
                        await mobileApi.rescheduleMeeting(inlineMeetingResched.meeting_id || inlineMeetingResched.id, {
                          scheduled_at: inlineMeetingReschedDate,
                          reason: inlineMeetingReschedReason.trim(),
                        });
                        setInlineMeetingResched(null);
                        showToast('Rescheduled', 'Meeting updated.', 'success');
                        fetchDossier();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not reschedule meeting.', 'error');
                      } finally {
                        setSavingMeetingAction(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{savingMeetingAction ? 'Saving...' : 'Confirm'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Inline Meeting Fail Modal */}
      {inlineMeetingFail && (
        <Modal visible={Boolean(inlineMeetingFail)} animationType="slide" transparent onRequestClose={() => setInlineMeetingFail(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Mark Meeting Unsuccessful</Text>
                  <TouchableOpacity onPress={() => setInlineMeetingFail(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.modalInput, { height: 80, textAlignVertical: 'top' }]}
                  placeholder="Enter reason why meeting did not succeed..."
                  value={inlineMeetingFailReason}
                  onChangeText={setInlineMeetingFailReason}
                  multiline
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setInlineMeetingFail(null)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.4, marginTop: 0, backgroundColor: '#DC2626' }]}
                    disabled={savingMeetingAction}
                    onPress={async () => {
                      if (inlineMeetingFailReason.trim().length < 3) {
                        showToast('Reason Required', 'Please enter a reason (at least 3 characters).', 'error');
                        return;
                      }
                      setSavingMeetingAction(true);
                      try {
                        await mobileApi.completeMeeting(inlineMeetingFail.meeting_id || inlineMeetingFail.id, {
                          outcome: 'meeting_fail',
                          reason: inlineMeetingFailReason.trim(),
                        });
                        setInlineMeetingFail(null);
                        showToast('Updated', 'Meeting marked unsuccessful.', 'info');
                        fetchDossier();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not update meeting.', 'error');
                      } finally {
                        setSavingMeetingAction(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{savingMeetingAction ? 'Saving...' : 'Mark Failed'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Inline Meeting Successful / Move to Closing Deal Modal */}
      {inlineMeetingDeal && (
        <Modal visible={Boolean(inlineMeetingDeal)} animationType="slide" transparent onRequestClose={() => setInlineMeetingDeal(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Meeting Successful</Text>
                  <TouchableOpacity onPress={() => setInlineMeetingDeal(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.formLabel}>Final Price (₹) *</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Enter final agreed price"
                  keyboardType="numeric"
                  value={inlineFinalPrice}
                  onChangeText={setInlineFinalPrice}
                />
                <Text style={styles.formLabel}>Token Amount (₹) *</Text>
                <TextInput
                  style={styles.modalInput}
                  placeholder="Enter token amount received"
                  keyboardType="numeric"
                  value={inlineTokenAmount}
                  onChangeText={setInlineTokenAmount}
                />
                <Text style={styles.formLabel}>Closing Notes *</Text>
                <TextInput
                  style={[styles.modalInput, { height: 70, textAlignVertical: 'top' }]}
                  placeholder="Token details / remarks (min 3 characters)..."
                  value={inlineDealNotes}
                  onChangeText={setInlineDealNotes}
                  multiline
                />
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setInlineMeetingDeal(null)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.5, marginTop: 0, backgroundColor: '#16A34A' }]}
                    disabled={savingMeetingAction}
                    onPress={async () => {
                      if (!inlineTokenAmount.trim() || !inlineFinalPrice.trim() || inlineDealNotes.trim().length < 3) {
                        showToast('Required', 'Enter final price, token amount, and notes.', 'error');
                        return;
                      }
                      setSavingMeetingAction(true);
                      try {
                        const mId = inlineMeetingDeal.meeting_id || inlineMeetingDeal.id;
                        await mobileApi.completeMeeting(mId, {
                          outcome: 'deal_closed',
                          token_amount: Number(inlineTokenAmount),
                          notes: inlineDealNotes.trim(),
                        });
                        await mobileApi.closeEnquiryDeal(inlineMeetingDeal.enquiry_id, {
                          property_id: inlineMeetingDeal.property_id || 'OTHER',
                          deal_amount: Number(inlineFinalPrice),
                          final_price: Number(inlineFinalPrice),
                          token_amount: Number(inlineTokenAmount),
                          final_remarks: inlineDealNotes.trim(),
                        });
                        setInlineMeetingDeal(null);
                        showToast('Deal Closing Started', 'Moved to Closing Deals for documentation.', 'success');
                        fetchDossier();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not complete meeting.', 'error');
                      } finally {
                        setSavingMeetingAction(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{savingMeetingAction ? 'Saving...' : 'Move to Closing'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}
      <ToastHost />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    paddingTop: STATUSBAR_HEIGHT,
  },
  loadingContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    paddingTop: STATUSBAR_HEIGHT,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: themeTokens.colors.textSecondary,
    fontWeight: '600',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  backBtn: {
    padding: 6,
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  headerSubtitle: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  editBtn: {
    padding: 8,
  },
  priorityPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
  },
  hotPill: {
    backgroundColor: '#FEE2E2',
  },
  warmPill: {
    backgroundColor: '#FEF3C7',
  },
  priorityText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#991B1B',
  },
  quickBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  actionCallBtn: {
    flex: 1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#16A34A',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  actionWaBtn: {
    flex: 1.1,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#25D366',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  actionAddReqBtn: {
    flex: 1.4,
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: themeTokens.colors.primaryDark,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontSize: 11.5,
    fontWeight: '700',
  },
  kpiRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  kpiCard: {
    flex: 1,
    alignItems: 'center',
    borderRightWidth: 1,
    borderRightColor: themeTokens.colors.softSurface,
    paddingVertical: 4,
  },
  kpiCardActive: {
    backgroundColor: '#EFF6FF',
    borderRadius: 8,
  },
  kpiNumberActive: {
    color: themeTokens.colors.primaryDark,
  },
  kpiLabelActive: {
    color: themeTokens.colors.primaryDark,
    fontWeight: '700',
  },
  kpiNumber: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  kpiLabel: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  tabBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  tabBarScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 4,
  },
  tabItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  activeTabItem: {
    borderBottomColor: themeTokens.colors.primaryDark,
  },
  tabItemText: {
    fontSize: 11,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  activeTabItemText: {
    color: themeTokens.colors.primaryDark,
    fontWeight: '800',
  },
  viewDetailPill: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  viewDetailPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#4338CA',
  },
  visitHistoryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  visitCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  visitPropTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  visitPropSubtitle: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  visitDateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 8,
  },
  visitDateText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  executivePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  executivePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  outcomeBox: {
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 8,
  },
  outcomeBoxText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#15803D',
  },
  visitNotesBox: {
    backgroundColor: '#F8FAFC',
    borderLeftWidth: 3,
    borderLeftColor: '#94A3B8',
    padding: 8,
    borderRadius: 4,
    marginTop: 4,
  },
  visitNotesText: {
    fontSize: 11,
    color: '#334155',
    fontStyle: 'italic',
  },
  visitCardFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 10,
    marginTop: 8,
  },
  visitFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  visitFooterBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  enquiryDossierSection: {
    marginBottom: 12,
  },
  enquiryDossierLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    marginBottom: 4,
  },
  enquiryDossierValue: {
    fontSize: 13,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  enquiryContactBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginTop: 8,
    marginBottom: 12,
  },
  miniCallBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniWaBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#25D366',
    alignItems: 'center',
    justifyContent: 'center',
  },
  enquiryDossierFooter: {
    flexDirection: 'row',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 12,
    marginTop: 6,
  },
  dossierActionBtnPrimary: {
    flex: 1.2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.primaryDark,
    paddingVertical: 10,
    borderRadius: 8,
  },
  dossierActionBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  dossierActionBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  dossierActionBtnSecondaryText: {
    color: themeTokens.colors.primaryDark,
    fontSize: 12,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  addMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  addMiniBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    marginVertical: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
    marginTop: 8,
  },
  emptyDesc: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  enquiryCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  enquiryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  enquiryId: {
    fontSize: 12,
    fontFamily: 'monospace',
    fontWeight: '800',
    color: themeTokens.colors.primaryDark,
  },
  statusBadge: {
    backgroundColor: '#DBEAFE',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1E40AF',
  },
  enquiryReqText: {
    fontSize: 14,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
    marginTop: 6,
  },
  budgetRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 8,
    marginBottom: 2,
  },
  budgetLabel: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
  },
  budgetValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#16A34A',
  },
  societyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
    marginTop: 7,
  },
  societyLabel: {
    fontSize: 11.5,
    color: themeTokens.colors.textSecondary,
    lineHeight: 16,
  },
  societyValue: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
    lineHeight: 16,
  },
  enquiryNotes: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    fontStyle: 'italic',
    marginTop: 6,
  },
  enquiryActionRow: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: themeTokens.colors.softSurface,
  },
  enqScheduleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  enqScheduleBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  infoCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 14,
    marginTop: 12,
  },
  infoCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginBottom: 8,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.softSurface,
  },
  infoKey: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    flexShrink: 0,
  },
  infoVal: {
    flex: 1,
    textAlign: 'right',
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  noteWriterCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 14,
    marginBottom: 16,
  },
  writerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginBottom: 8,
  },
  noteInput: {
    backgroundColor: themeTokens.colors.softSurface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 10,
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
    textAlignVertical: 'top',
    height: 75,
  },
  saveNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.primaryDark,
    borderRadius: 8,
    paddingVertical: 10,
    marginTop: 10,
  },
  saveNoteBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  noteItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 12,
    marginBottom: 8,
  },
  noteItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  noteAuthor: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  noteDate: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
  },
  noteContent: {
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
    lineHeight: 18,
  },
  noteOutcomePill: {
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    alignSelf: 'flex-start',
    marginTop: 6,
  },
  noteOutcomeText: {
    fontSize: 10,
    color: '#15803D',
    fontWeight: '600',
  },
  timelineContainer: {
    marginTop: 10,
  },
  timelineItem: {
    flexDirection: 'row',
    marginBottom: 14,
  },
  timelineNode: {
    alignItems: 'center',
    marginRight: 12,
    width: 24,
  },
  timelineCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timelineLine: {
    flex: 1,
    width: 2,
    backgroundColor: themeTokens.colors.border,
    marginTop: 4,
  },
  timelineContentBox: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 12,
  },
  timelineTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    flex: 1,
  },
  timelineBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 6,
  },
  timelineBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  timelineSubtitle: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  timelineDetails: {
    fontSize: 12,
    color: themeTokens.colors.textPrimary,
    marginTop: 6,
    fontStyle: 'italic',
  },
  matchPropCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 14,
    marginBottom: 10,
  },
  matchPropHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  matchPropId: {
    fontSize: 13,
    fontFamily: 'monospace',
    fontWeight: '800',
    color: themeTokens.colors.primaryDark,
  },
  scorePill: {
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  scorePillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#166534',
  },
  matchPropSociety: {
    fontSize: 14,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginTop: 4,
  },
  matchPropLocation: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  matchPropPriceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: themeTokens.colors.softSurface,
  },
  matchPropPrice: {
    fontSize: 15,
    fontWeight: '800',
    color: '#16A34A',
  },
  matchScheduleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: themeTokens.colors.primaryDark,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  matchScheduleBtnText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 18,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  formLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
    marginBottom: 4,
    marginTop: 8,
  },
  transRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 8,
  },
  transBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    alignItems: 'center',
  },
  transBtnActive: {
    backgroundColor: themeTokens.colors.primaryDark,
    borderColor: themeTokens.colors.primaryDark,
  },
  transBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  transBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalInput: {
    backgroundColor: themeTokens.colors.softSurface,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    padding: 8,
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
    marginBottom: 6,
  },
  modalSubmitBtn: {
    minHeight: 44,
    backgroundColor: themeTokens.colors.primaryDark,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 14,
  },
  modalSubmitBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  schedulePropCard: {
    backgroundColor: '#F5F3FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DDD6FE',
    padding: 12,
    marginBottom: 12,
  },
  schedulePropHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  schedulePropId: {
    fontSize: 13,
    fontWeight: '800',
    color: '#6D28D9',
  },
  schedulePropBadge: {
    backgroundColor: '#EDE9FE',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  schedulePropBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#6D28D9',
  },
  schedulePropSociety: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    marginBottom: 2,
  },
  schedulePropMeta: {
    fontSize: 12,
    color: '#64748B',
    marginBottom: 4,
  },
  schedulePropPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: '#16A34A',
  },
  scheduleCustRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
  },
  scheduleCustText: {
    fontSize: 12,
    color: '#475569',
  },
  noEnqWarningBox: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FECACA',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  noEnqWarningText: {
    fontSize: 12,
    color: '#B91C1C',
  },
  singleEnqBox: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderWidth: 1,
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  singleEnqId: {
    fontSize: 12,
    fontWeight: '800',
    color: themeTokens.colors.primaryDark,
    marginBottom: 2,
  },
  singleEnqReq: {
    fontSize: 12,
    color: '#334155',
  },
  enqSelectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  enqSelectPillActive: {
    borderColor: '#1D4ED8',
    backgroundColor: '#F8FAFC',
  },
  enqSelectId: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
  },
  enqSelectDesc: {
    fontSize: 11,
    color: '#64748B',
  },
  creatorMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 6,
    marginBottom: 4,
  },
  creatorMetaText: {
    fontSize: 11,
    color: '#64748B',
  },
  badgePillSmall: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  modalCancelBtn: {
    minHeight: 44,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#64748B',
  },
  matchCandidateCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 8,
  },
  matchScoreBadge: {
    backgroundColor: '#DEF7EC',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  matchScoreBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#03543F',
  },
  matchTagPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  matchTagText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  closeModalBtn: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  closeModalBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  chipOption: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipOptionActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  chipOptionText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  chipOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  dropdownSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 8,
  },
  dropdownSelectorText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
  },
  priorityPillBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  priorityPillBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
  },
  priorityPillHotActive: {
    backgroundColor: '#FEE2E2',
    borderColor: '#EF4444',
  },
  priorityPillHotTextActive: {
    color: '#B91C1C',
  },
  priorityPillWarmActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  priorityPillWarmTextActive: {
    color: '#B45309',
  },
  priorityPillColdActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#3B82F6',
  },
  priorityPillColdTextActive: {
    color: '#1D4ED8',
  },
});
