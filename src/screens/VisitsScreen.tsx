import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
  TextInput,
  Alert,
  Linking,
  KeyboardAvoidingView,
  Platform,
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import { ScreenHeader } from '../components/ScreenHeader';
import { ToastHost } from '../components/ToastHost';
import { SkeletonCardList } from '../components/ui/Skeleton';
import { showToast } from '../utils/toast';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { mobileApi, MobileVisit, MobileFollowUp, onDataMutated } from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { formatRoleLabel } from '../utils/terminology';
import { formatActivityEvent } from '../utils/activityFormatter';
import { DateTimePickerField, DateTimePickerModal } from '../components/DateTimePickerModal';
import { parseUtcDate, formatDateTime } from '../utils/dateUtils';
import { scheduleActivityReminder, cancelActivityReminder } from '../services/notifications';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';
import { InventoryScreen } from './InventoryScreen';

const safeLocale = (val: any): string => {
  if (val === null || val === undefined || isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
};

interface VisitsScreenProps {
  initialTab?: 'all' | 'today' | 'upcoming' | 'completed' | 'history' | 'followups' | 'claim';
  initialAction?: string;
  onActionHandled?: () => void;
  onScheduleVisit?: () => void;
  onClaimVisit?: (visitId: string) => void;
  onCompleteVisit?: (visitId: string) => void;
  initialEnquiryId?: string;
  initialPropertyId?: string;
  initialVisitId?: string;
  onClearInitialVisitId?: () => void;
  userRole?: string;
  currentUserId?: string;
}

export const VisitsScreen: React.FC<VisitsScreenProps> = ({
  initialTab = 'today',
  initialAction,
  onActionHandled,
  initialEnquiryId,
  initialPropertyId,
  initialVisitId,
  onClearInitialVisitId,
  userRole = 'executive',
  currentUserId,
}) => {
  const [effectiveUserId, setEffectiveUserId] = useState<string>(currentUserId || '');
  useEffect(() => {
    if (!currentUserId) {
      mobileApi.me().then((u: any) => {
        if (u?.id || u?._id) setEffectiveUserId(String(u.id || u._id));
      }).catch(() => { });
    } else {
      setEffectiveUserId(currentUserId);
    }
  }, [currentUserId]);
  const [activeTab, setActiveTab] = useState<'all' | 'today' | 'upcoming' | 'completed' | 'history' | 'followups' | 'claim'>(initialTab);
  const [historySearch, setHistorySearch] = useState('');
  const [detailVisit, setDetailVisit] = useState<any | null>(null);
  const [detailVisitTimeline, setDetailVisitTimeline] = useState<any[]>([]);
  const isAdminOrSuper = userRole === 'super_admin' || userRole === 'admin';
  const [externalOwnerName, setExternalOwnerName] = useState('');
  const [externalOwnerPhone, setExternalOwnerPhone] = useState('');
  const [externalFurnishing, setExternalFurnishing] = useState<'Semi' | 'Fully' | 'Raw'>('Semi');
  const [allowExternalOwnerMobile, setAllowExternalOwnerMobile] = useState(true);

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  useEffect(() => {
    if (initialAction === 'SCHEDULE_VISIT' && userRole !== 'field_executive') {
      setScheduleModalVisible(true);
    }
    if (initialAction && onActionHandled) onActionHandled();
  }, [initialAction, userRole]);

  useEffect(() => {
    mobileApi.getUsers().then((users) => {
      setFieldAgents((users || []).filter((u: any) =>
        ['field_executive', 'executive', 'admin'].includes(String(u.role || '').toLowerCase()) &&
        String(u.account_status || 'active').toLowerCase() === 'active'
      ));
    }).catch(() => { });
  }, []);

  useEffect(() => {
    if (initialEnquiryId) {
      setEnquiryId(initialEnquiryId);
    }
    if (initialPropertyId) {
      setIsOtherProperty(initialPropertyId === 'OTHER');
      setPropertyId(initialPropertyId);
    }
  }, [initialEnquiryId, initialPropertyId]);

  const [allVisits, setAllVisits] = useState<MobileVisit[]>([]);
  const [visits, setVisits] = useState<MobileVisit[]>([]);
  const [openClaims, setOpenClaims] = useState<MobileVisit[]>([]);
  const [followups, setFollowups] = useState<MobileFollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [todayCount, setTodayCount] = useState(0);
  const [openClaimsCount, setOpenClaimsCount] = useState(0);
  const [followupCount, setFollowupCount] = useState(0);
  const [overdueCount, setOverdueCount] = useState(0);

  // Detailed Follow-up Modal State
  const [selectedFollowupDetail, setSelectedFollowupDetail] = useState<MobileFollowUp | null>(null);
  const [followupHistory, setFollowupHistory] = useState<MobileFollowUp[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Schedule Next Touch Modal
  const [showAddNextTouchModal, setShowAddNextTouchModal] = useState(false);
  const [nextTouchDate, setNextTouchDate] = useState('');
  const [nextTouchNotes, setNextTouchNotes] = useState('');
  const [savingNextTouch, setSavingNextTouch] = useState(false);

  // Complete Followup Modal
  const [completeFollowupModalItem, setCompleteFollowupModalItem] = useState<MobileFollowUp | null>(null);
  const [followupOutcome, setFollowupOutcome] = useState('Client Interested - Requested Callback');
  const [followupScope, setFollowupScope] = useState<'enquiry' | 'property'>('enquiry');
  const [addFollowupModalVisible, setAddFollowupModalVisible] = useState(false);
  const [newFollowupTargetId, setNewFollowupTargetId] = useState('');
  const [newFollowupNotes, setNewFollowupNotes] = useState('');
  const [followupRemarks, setFollowupRemarks] = useState('');
  const [chainNextFollowup, setChainNextFollowup] = useState(false);
  const [nextFollowupDate, setNextFollowupDate] = useState('');
  const [nextFollowupNotes, setNextFollowupNotes] = useState('');

  // Reschedule Followup Modal
  const [rescheduleFollowupModalItem, setRescheduleFollowupModalItem] = useState<MobileFollowUp | null>(null);
  const [followupNewDate, setFollowupNewDate] = useState('');
  const [followupRescheduleReason, setFollowupRescheduleReason] = useState('');

  // Schedule Modal
  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);
  const [enquiryId, setEnquiryId] = useState('');
  const [propertyId, setPropertyId] = useState('');
  const [scheduledDate, setScheduledDate] = useState('');
  const [notes, setNotes] = useState('');
  const [visitMode, setVisitMode] = useState<'self' | 'assign' | 'open'>('self');
  const [assignedFieldAgentId, setAssignedFieldAgentId] = useState('');
  const [agentSearchQuery, setAgentSearchQuery] = useState('');
  const [selectedEnquiryContext, setSelectedEnquiryContext] = useState<any | null>(null);
  const [selectedPropertyContext, setSelectedPropertyContext] = useState<any | null>(null);
  const [fieldAgents, setFieldAgents] = useState<any[]>([]);
  const [isOtherProperty, setIsOtherProperty] = useState(false);
  const [addExternalPropOpen, setAddExternalPropOpen] = useState(false);
  const [externalPropSource, setExternalPropSource] = useState('');
  const [externalPropId, setExternalPropId] = useState('');
  const [externalPropDetails, setExternalPropDetails] = useState('');
  const [savingVisit, setSavingVisit] = useState(false);

  useEffect(() => {
    if (enquiryId && enquiryId.trim().length >= 3) {
      mobileApi.getEnquiry(enquiryId.trim()).then((enq) => setSelectedEnquiryContext(enq)).catch(() => setSelectedEnquiryContext(null));
    } else {
      setSelectedEnquiryContext(null);
    }
  }, [enquiryId]);

  useEffect(() => {
    if (propertyId && propertyId.trim().length >= 3 && propertyId !== 'OTHER') {
      mobileApi.getProperty(propertyId.trim()).then((prop) => setSelectedPropertyContext(prop)).catch(() => setSelectedPropertyContext(null));
    } else {
      setSelectedPropertyContext(null);
    }
  }, [propertyId]);

  // Complete Modal
  const [completeModalItem, setCompleteModalItem] = useState<MobileVisit | null>(null);
  const [outcome, setOutcome] = useState('Schedule Meeting');
  const [dealAmount, setDealAmount] = useState('');
  const [tokenAmountDirect, setTokenAmountDirect] = useState('');
  const [remarks, setRemarks] = useState('');
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // Reschedule Modal
  const [rescheduleModalItem, setRescheduleModalItem] = useState<MobileVisit | null>(null);
  const [newDate, setNewDate] = useState('');
  const [rescheduleReason, setRescheduleReason] = useState('');

  useEffect(() => {
    if (initialVisitId && visits.length > 0) {
      const cleanTarget = String(initialVisitId).trim();
      const found = visits.find(
        (v) => String(v.visit_id) === cleanTarget || String(v.id || (v as any)._id) === cleanTarget
      );
      if (found) {
        setActiveTab('today');
        setCompleteModalItem(found);
        onClearInitialVisitId?.();
      }
    }
  }, [initialVisitId, visits]);

  // Custom Date Filter (Enterprise Calendar Picker)
  const [filterDate, setFilterDate] = useState<string | null>(null);
  const [filterDateModalVisible, setFilterDateModalVisible] = useState(false);
  const [calendarScheduledDates, setCalendarScheduledDates] = useState<Set<string>>(new Set());

  const formatLocalDate = (d: Date): string => {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  const getCalendarDays = () => {
    const days: Date[] = [];
    const now = new Date();
    // Upcoming 14 days starting from today (Day 0 to Day 13)
    for (let i = 0; i < 14; i++) {
      const d = new Date(now);
      d.setDate(now.getDate() + i);
      days.push(d);
    }
    return days;
  };

  const computeFilteredVisits = (
    sourceVisits: MobileVisit[],
    tab: typeof activeTab,
    dateFilter: string | null,
    searchQ: string
  ): MobileVisit[] => {
    const todayStr = formatLocalDate(new Date());
    if (dateFilter) {
      const targetDateStr = dateFilter.includes('T') ? formatLocalDate(parseUtcDate(dateFilter)) : dateFilter;
      return sourceVisits.filter((v) => v.scheduled_at && formatLocalDate(parseUtcDate(v.scheduled_at)) === targetDateStr);
    }
    if (tab === 'today') {
      return sourceVisits.filter(
        (v) =>
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          v.scheduled_at &&
          formatLocalDate(parseUtcDate(v.scheduled_at)) === todayStr
      );
    }
    if (tab === 'upcoming') {
      return sourceVisits.filter(
        (v) =>
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          v.scheduled_at &&
          formatLocalDate(parseUtcDate(v.scheduled_at)) > todayStr
      );
    }
    if (tab === 'completed') {
      return sourceVisits
        .filter((v) => v.status === 'completed')
        .sort((a: any, b: any) => {
          const aTs = new Date(a.completed_at || a.updated_at || a.scheduled_at || 0).getTime();
          const bTs = new Date(b.completed_at || b.updated_at || b.scheduled_at || 0).getTime();
          return bTs - aTs;
        });
    }
    if (tab === 'history') {
      const q = searchQ.trim().toLowerCase();
      if (!q) return sourceVisits;
      return sourceVisits.filter((v) =>
        `${v.visit_id} ${v.customer_name || ''} ${v.enquiry_id || ''} ${v.property_id || ''} ${v.property_society || ''}`
          .toLowerCase()
          .includes(q)
      );
    }
    return sourceVisits;
  };

  useEffect(() => {
    setVisits(computeFilteredVisits(allVisits, activeTab, filterDate, historySearch));
  }, [activeTab, filterDate, historySearch, allVisits]);

  const fetchVisits = async () => {
    try {
      const todayStr = formatLocalDate(new Date());
      const [fullVisitsRes, claimRes] = await Promise.all([
        mobileApi.getVisits(userRole === 'field_executive' ? { status: 'all', my_visits: true } : { status: 'all' }),
        mobileApi.getVisits({ open_claims_only: true }),
      ]);
      const fullList = fullVisitsRes.items || [];
      setAllVisits(fullList);
      setVisits(computeFilteredVisits(fullList, activeTab, filterDate, historySearch));
      setOpenClaims(claimRes.items);
      const todayActiveCount = fullList.filter(
        (v) =>
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          v.scheduled_at &&
          formatLocalDate(parseUtcDate(v.scheduled_at)) === todayStr
      ).length;
      setTodayCount(todayActiveCount);
      setOpenClaimsCount(claimRes.open_claims_count);

      // Track ALL dates that have scheduled visits across the calendar
      const scheduledSet = new Set<string>();
      fullList.forEach((v) => {
        if (v.scheduled_at && v.status !== 'cancelled') {
          scheduledSet.add(formatLocalDate(parseUtcDate(v.scheduled_at)));
        }
      });
      setCalendarScheduledDates(scheduledSet);
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleCompleteFollowup = async () => {
    if (!completeFollowupModalItem) return;
    try {
      await mobileApi.completeFollowUp(completeFollowupModalItem.followup_id, {
        outcome: followupOutcome,
        remarks: followupRemarks.trim() || undefined,
        next_followup_at: chainNextFollowup && nextFollowupDate ? nextFollowupDate : undefined,
        next_followup_notes: chainNextFollowup && nextFollowupNotes ? nextFollowupNotes : undefined,
      });
      // Cancel reminder for this completed callback
      cancelActivityReminder('followup', completeFollowupModalItem.followup_id);
      // If chaining another follow-up, schedule a reminder for the new date
      if (chainNextFollowup && nextFollowupDate) {
        scheduleActivityReminder(
          'followup',
          `${completeFollowupModalItem.followup_id}_next`,
          completeFollowupModalItem.customer_name,
          nextFollowupDate,
          completeFollowupModalItem.customer_phone
        );
      }
      Alert.alert('Follow-up Recorded', `Outcome logged for #${completeFollowupModalItem.followup_id}`);
      setCompleteFollowupModalItem(null);
      setFollowupRemarks('');
      setChainNextFollowup(false);
      fetchVisits();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not complete follow-up.', 'error');
    }
  };

  const handleRescheduleFollowup = async () => {
    if (!rescheduleFollowupModalItem || !followupRescheduleReason.trim()) {
      showToast('Reason Required', 'Please enter a reason for rescheduling.', 'error');
      return;
    }
    try {
      const target = followupNewDate.trim() || new Date(Date.now() + 86400000).toISOString();
      await mobileApi.rescheduleFollowUp(rescheduleFollowupModalItem.followup_id, target, followupRescheduleReason.trim());
      // Update reminder for the new rescheduled time
      scheduleActivityReminder(
        'followup',
        rescheduleFollowupModalItem.followup_id,
        rescheduleFollowupModalItem.customer_name,
        target,
        rescheduleFollowupModalItem.customer_phone
      );
      Alert.alert('Follow-up Rescheduled', `Updated #${rescheduleFollowupModalItem.followup_id}`);
      setRescheduleFollowupModalItem(null);
      setFollowupRescheduleReason('');
      fetchVisits();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not reschedule follow-up.', 'error');
    }
  };

  const openFollowupDetail = async (f: MobileFollowUp) => {
    setSelectedFollowupDetail(f);
    setLoadingHistory(true);
    try {
      const isProp = (f as any).entity_type === 'property' || (Boolean((f as any).property_id) && !f.enquiry_id);
      const res = isProp && (f as any).property_id
        ? await mobileApi.getFollowUps({ entity_type: 'property', property_id: (f as any).property_id, range: 'all' })
        : f.enquiry_id
          ? await mobileApi.getFollowUps({ enquiry_id: f.enquiry_id, range: 'all' })
          : f.customer_id
            ? await mobileApi.getFollowUps({ customer_id: f.customer_id, range: 'all' })
            : { items: [f] };
      setFollowupHistory(res.items && res.items.length > 0 ? res.items : [f]);
    } catch {
      setFollowupHistory([f]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleCreateNextTouch = async () => {
    if (!selectedFollowupDetail || !nextTouchDate.trim() || !nextTouchNotes.trim()) {
      showToast('Missing Date & Notes', 'Please choose a date/time and enter agenda notes.', 'error');
      return;
    }
    setSavingNextTouch(true);
    try {
      const isProp = (selectedFollowupDetail as any).entity_type === 'property' || (Boolean((selectedFollowupDetail as any).property_id) && !selectedFollowupDetail.enquiry_id);
      await mobileApi.createFollowUp({
        entity_type: isProp ? 'property' : 'enquiry',
        enquiry_id: isProp ? undefined : selectedFollowupDetail.enquiry_id,
        property_id: isProp ? (selectedFollowupDetail as any).property_id : undefined,
        scheduled_at: nextTouchDate.trim(),
        notes: nextTouchNotes.trim(),
      });
      Alert.alert('Success', 'Next call follow-up scheduled.');
      setShowAddNextTouchModal(false);
      setNextTouchDate('');
      setNextTouchNotes('');
      openFollowupDetail(selectedFollowupDetail);
      fetchVisits();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not schedule next follow-up.', 'error');
    } finally {
      setSavingNextTouch(false);
    }
  };

  const fetchVisitsRef = React.useRef(fetchVisits);
  fetchVisitsRef.current = fetchVisits;

  useEffect(() => {
    fetchVisits();
    const unsubMutation = onDataMutated(() => {
      fetchVisitsRef.current();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchVisitsRef.current();
    });
    const timer = setInterval(() => {
      fetchVisitsRef.current();
    }, 5000);
    return () => {
      unsubMutation();
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchVisits();
  };

  const handleClaim = async (v: MobileVisit) => {
    try {
      await mobileApi.claimVisit(v.visit_id);
      Alert.alert(
        'Visit Claimed!',
        `You now own this visit for ${v.customer_name}.\nIt has been moved to your active schedule.`,
      );
      setActiveTab('all');
      fetchVisits();
    } catch (err: any) {
      showToast('Claim Failed', err.message || 'Visit was already claimed by another executive.', 'error');
    }
  };

  const handleComplete = async () => {
    if (!completeModalItem) return;
    setSubmittingComplete(true);
    try {
      if (outcome.includes('Not Interested') || outcome.includes('Disliked')) {
        await mobileApi.abortVisitDeal(completeModalItem.visit_id, {
          reason: remarks.trim() || 'Client Disliked / Not Interested after site visit.',
          remarks: remarks.trim() || undefined,
        });
        Alert.alert(
          'Visit Recorded',
          `Visit recorded as Not Interested. Linked enquiry updated.`,
        );
      } else if (outcome === 'Close Deal Directly' && userRole !== 'field_executive') {
        if (!dealAmount.trim() || !tokenAmountDirect.trim() || remarks.trim().length < 3) {
          showToast('Required', 'Please enter Final Price, Token / Full Payment amount, and closing notes (min 3 characters).', 'error');
          setSubmittingComplete(false);
          return;
        }
        await mobileApi.completeVisit(completeModalItem.visit_id, outcome, remarks.trim());
        await mobileApi.closeEnquiryDeal(completeModalItem.enquiry_id, {
          property_id: completeModalItem.property_id || 'OTHER',
          deal_amount: Number(dealAmount),
          final_price: Number(dealAmount),
          token_amount: Number(tokenAmountDirect),
          final_remarks: remarks.trim(),
        });
        Alert.alert('Deal Closing Started', 'Moved directly to Closing Deals for documentation.');
      } else {
        await mobileApi.completeVisit(completeModalItem.visit_id, outcome, remarks.trim() || undefined);
        Alert.alert('Visit Completed', `Visit recorded with outcome: ${outcome}`);
      }
      // Cancel upcoming notification reminders for this completed visit
      cancelActivityReminder('visit', completeModalItem.visit_id);
      setCompleteModalItem(null);
      setOutcome('Schedule Meeting');
      setDealAmount('');
      setTokenAmountDirect('');
      setRemarks('');
      fetchVisits();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not complete visit.', 'error');
    } finally {
      setSubmittingComplete(false);
    }
  };

  const handleReschedule = async () => {
    if (!rescheduleModalItem || !rescheduleReason.trim()) {
      showToast('Reason Required', 'Please enter a reason for rescheduling.', 'error');
      return;
    }
    try {
      const targetDate = newDate.trim() || new Date(Date.now() + 86400000).toISOString();
      await mobileApi.rescheduleVisit(rescheduleModalItem.visit_id, targetDate, rescheduleReason.trim());
      // Re-schedule reminder for the updated visit time
      scheduleActivityReminder(
        'visit',
        rescheduleModalItem.visit_id,
        rescheduleModalItem.customer_name,
        targetDate,
        rescheduleModalItem.property_society
      );
      Alert.alert('Visit Rescheduled', `Visit for ${rescheduleModalItem.customer_name || 'client'} updated to new date/time.`);
      setRescheduleModalItem(null);
      setNewDate('');
      setRescheduleReason('');
      fetchVisits();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not reschedule visit.', 'error');
    }
  };

  const handleScheduleVisit = async () => {
    const targetPropId = propertyId.trim().toUpperCase();
    if (!enquiryId.trim() || !targetPropId) {
      showToast('Missing Details', isOtherProperty ? 'Please search and select an External Property or tap Other to add one.' : 'Please select both Enquiry ID and Property.', 'error');
      return;
    }
    if (visitMode === 'assign' && !assignedFieldAgentId) {
      showToast('Assignee Required', 'Please select a Field Executive or Executive to assign.', 'error');
      return;
    }
    setSavingVisit(true);
    try {
      const visitDate = scheduledDate.trim() || new Date(Date.now() + 7200000).toISOString();
      const created = await mobileApi.createVisit({
        enquiry_id: enquiryId.trim(),
        property_id: targetPropId,
        scheduled_at: visitDate,
        visit_mode: visitMode,
        assigned_to: visitMode === 'assign' ? assignedFieldAgentId : undefined,
        external_property_label: isOtherProperty ? `${externalPropSource.trim()} ${externalPropId.trim()}`.trim() : undefined,
        external_property_source: isOtherProperty ? externalPropSource.trim() : undefined,
        external_property_id: isOtherProperty ? externalPropId.trim() || undefined : undefined,
        external_property_details: isOtherProperty ? externalPropDetails.trim() : undefined,
        external_owner_name: isOtherProperty ? externalOwnerName.trim() || undefined : undefined,
        external_owner_phone: isOtherProperty ? externalOwnerPhone.trim() || undefined : undefined,
        external_furnishing: isOtherProperty ? externalFurnishing : undefined,
        notes: notes.trim() || undefined,
        ...(isAdminOrSuper && isOtherProperty ? { allow_external_owner_mobile: allowExternalOwnerMobile } : {}),
      });
      if (created && (created as any).visit_id) {
        scheduleActivityReminder(
          'visit',
          (created as any).visit_id,
          (created as any).customer_name || 'Client',
          visitDate,
          (created as any).property_society
        );
      }
      showToast('Visit Scheduled', 'Visit scheduled successfully.', 'success');
      setScheduleModalVisible(false);
      setEnquiryId('');
      setPropertyId('');
      setScheduledDate('');
      setNotes('');
      setIsOtherProperty(false);
      setExternalPropSource('');
      setExternalPropId('');
      setExternalPropDetails('');
      setVisitMode('self');
      setActiveTab('all');
      fetchVisits();
    } catch (err: any) {
      showToast('Cannot Schedule Visit', err?.message || 'Could not schedule visit.', 'error');
    } finally {
      setSavingVisit(false);
    }
  };

  const formattedDate = new Date().toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
  });

  useLockRootTabSwipe(
    scheduleModalVisible ||
    Boolean(completeModalItem) ||
    Boolean(detailVisit) ||
    Boolean(rescheduleModalItem) ||
    Boolean(completeFollowupModalItem) ||
    addFollowupModalVisible ||
    Boolean(rescheduleFollowupModalItem) ||
    Boolean(selectedFollowupDetail) ||
    showAddNextTouchModal
  );

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <View style={{ flex: 1, marginRight: 10 }}>
            <Text style={styles.title} numberOfLines={1}>Property Visits</Text>
            <Text style={styles.subtitle} numberOfLines={1}>
              {filterDate
                ? `Filtered: ${new Date(filterDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
                : formattedDate}
            </Text>
          </View>

          {userRole !== 'field_executive' && (
            <TouchableOpacity
              style={styles.scheduleBtn}
              onPress={() => setScheduleModalVisible(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.scheduleBtnText}>Schedule Visit</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Calendly-Style Schedule Browser: Interactive Horizontal Date Ribbon (Upcoming 14 Days) */}
      <View style={styles.dateRibbonContainer}>
        <View style={styles.dateRibbonHeader}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
            <Ionicons name="calendar" size={14} color="#1D4ED8" />
            <Text style={styles.dateRibbonTitle} numberOfLines={1}>Select Date</Text>
            {filterDate && (
              <TouchableOpacity
                style={styles.activeFilterBadge}
                onPress={() => setFilterDate(null)}
                activeOpacity={0.7}
              >
                <Text style={styles.activeFilterBadgeText} numberOfLines={1}>
                  {new Date(filterDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}
                </Text>
                <Ionicons name="close-circle" size={12} color="#DC2626" style={{ marginLeft: 3 }} />
              </TouchableOpacity>
            )}
          </View>

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity
              style={[styles.quickRibbonBtn, !filterDate && styles.quickRibbonBtnActive]}
              onPress={() => setFilterDate(null)}
              activeOpacity={0.8}
            >
              <Text style={[styles.quickRibbonBtnText, !filterDate && styles.quickRibbonBtnTextActive]}>
                All Dates
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.quickRibbonBtn, filterDate === formatLocalDate(new Date()) && styles.quickRibbonBtnActive]}
              onPress={() => setFilterDate(formatLocalDate(new Date()))}
              activeOpacity={0.8}
            >
              <Text style={[styles.quickRibbonBtnText, filterDate === formatLocalDate(new Date()) && styles.quickRibbonBtnTextActive]}>
                Today
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.calendarPickerBtn}
              onPress={() => setFilterDateModalVisible(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="calendar-outline" size={13} color="#1D4ED8" />
              <Text style={styles.calendarPickerBtnText}>Choose Date</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Scrollable Horizontal Date Cards Strip (Upcoming 14 Days from Today) */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.dateRibbonScroll}
        >
          {getCalendarDays().map((day) => {
            const dayStr = formatLocalDate(day);
            const isSelected = filterDate === dayStr;
            const isToday = dayStr === formatLocalDate(new Date());
            const hasScheduledVisits = calendarScheduledDates.has(dayStr);
            const showDot = !isToday && hasScheduledVisits;
            const dayName = day.toLocaleDateString('en-IN', { weekday: 'short' }).toUpperCase();
            const dayNumber = day.getDate();
            const monthName = day.toLocaleDateString('en-IN', { month: 'short' });

            return (
              <TouchableOpacity
                key={dayStr}
                style={[
                  styles.dateRibbonCard,
                  isToday && !isSelected && styles.dateRibbonCardTodayGreen,
                  isSelected && styles.dateRibbonCardSelected,
                ]}
                onPress={() => {
                  if (isSelected) {
                    setFilterDate(null);
                  } else {
                    setFilterDate(dayStr);
                  }
                }}
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.dateRibbonDayName,
                    isToday && !isSelected && styles.dateRibbonTextTodayGreen,
                    isSelected && styles.dateRibbonTextSelected,
                  ]}
                >
                  {dayName}
                </Text>
                <Text
                  style={[
                    styles.dateRibbonDayNum,
                    isToday && !isSelected && styles.dateRibbonNumTodayGreen,
                    isSelected && styles.dateRibbonTextSelected,
                  ]}
                >
                  {dayNumber}
                </Text>
                <Text
                  style={[
                    styles.dateRibbonMonth,
                    isToday && !isSelected && styles.dateRibbonTextTodayGreen,
                    isSelected && styles.dateRibbonTextSelected,
                  ]}
                >
                  {monthName}
                </Text>

                {/* Show under-dot ONLY when visits are scheduled in data; never show on today, blank if no visit */}
                {showDot ? (
                  <View style={[styles.visitScheduleUnderDot, isSelected && { backgroundColor: '#FFFFFF' }]} />
                ) : (
                  <View style={styles.blankDotPlaceholder} />
                )}
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Segmented Filter Bar: 5 Dedicated Horizontal Tabs */}
      <View style={styles.tabBarWrapper}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.segmentedTabBarScroll}
        >
          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'today' && styles.segmentBtnActive]}
            onPress={() => {
              setFilterDate(null);
              setActiveTab('today');
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="time"
              size={13}
              color={activeTab === 'today' ? '#FFFFFF' : '#1D4ED8'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.segmentBtnText, activeTab === 'today' && styles.segmentBtnTextActive]}
              numberOfLines={1}
            >
              Today ({todayCount})
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'upcoming' && styles.segmentBtnActive]}
            onPress={() => {
              setFilterDate(null);
              setActiveTab('upcoming');
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="calendar"
              size={13}
              color={activeTab === 'upcoming' ? '#FFFFFF' : '#1D4ED8'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.segmentBtnText, activeTab === 'upcoming' && styles.segmentBtnTextActive]}
              numberOfLines={1}
            >
              Upcoming
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'completed' && styles.segmentBtnActive]}
            onPress={() => {
              setFilterDate(null);
              setActiveTab('completed');
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="checkmark-circle"
              size={13}
              color={activeTab === 'completed' ? '#FFFFFF' : '#2563EB'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.segmentBtnText, activeTab === 'completed' && styles.segmentBtnTextActive]}
              numberOfLines={1}
            >
              Completed
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.segmentBtn, activeTab === 'claim' && styles.segmentBtnActive]}
            onPress={() => {
              setFilterDate(null);
              setActiveTab('claim');
            }}
            activeOpacity={0.8}
          >
            <Ionicons
              name="flash"
              size={13}
              color={activeTab === 'claim' ? '#FFFFFF' : '#1D4ED8'}
              style={{ marginRight: 4 }}
            />
            <Text
              style={[styles.segmentBtnText, activeTab === 'claim' && styles.segmentBtnTextActive]}
              numberOfLines={1}
            >
              Available Visits {openClaimsCount > 0 ? `(${openClaimsCount})` : ''}
            </Text>
          </TouchableOpacity>
        </ScrollView>
      </View>

      {/* Main Content Area */}
      {loading ? (
        <SkeletonCardList count={4} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {/* Available Sector Leads (Open Claim Pool) */}
          {activeTab === 'claim' && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>Available Visits to Claim</Text>
                <Text style={styles.sectionMeta}>Auto-refreshes live</Text>
              </View>

              {openClaims.length === 0 ? (
                <View style={styles.emptyCard}>
                  <Text style={styles.emptyCardText}>No unclaimed leads currently in sector pool. All visits are assigned directly.</Text>
                </View>
              ) : (
                openClaims.map((claim) => (
                  <View key={claim.visit_id} style={styles.claimCard}>
                    <View style={styles.claimNoticeRow}>
                      <Text style={styles.claimNoticeText}>● UNASSIGNED VISIT IN YOUR SECTOR</Text>
                      <View style={styles.priorityPill}>
                        <Text style={styles.priorityPillText}>Priority Match</Text>
                      </View>
                    </View>

                    <View style={styles.claimDetailsRow}>
                      <View style={styles.propertyIconBox}>
                        <Ionicons name="business" size={20} color={themeTokens.colors.primaryDark} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.claimPropMeta}>
                          Property #{claim.property_id} • {claim.property_society || 'Property'}
                        </Text>
                        <Text style={styles.claimClientName}>Enquiry #{claim.enquiry_id}</Text>
                        <Text style={styles.claimReqText}>
                          Visit #{claim.visit_id} • Claim to view full client &amp; property details
                        </Text>
                      </View>
                    </View>

                    {userRole !== 'super_admin' && userRole !== 'admin' && (
                      <View style={styles.claimFooterRow}>
                        <View style={styles.claimRuleBox}>
                          <Ionicons name="shield-checkmark-outline" size={13} color={themeTokens.colors.textSecondary} />
                          <Text style={styles.claimRuleText}>Claiming assigns visit directly to your schedule</Text>
                        </View>

                        <TouchableOpacity
                          style={styles.claimActionBtn}
                          onPress={() => handleClaim(claim)}
                          activeOpacity={0.85}
                        >
                          <Ionicons name="checkbox-outline" size={15} color="#FFFFFF" style={{ marginRight: 6 }} />
                          <Text style={styles.claimActionBtnText}>Accept Visit</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))
              )}
            </View>
          )}

          {/* Scheduled, Upcoming, Completed & Total History Visits Section */}
          {(filterDate || activeTab === 'all' || activeTab === 'today' || activeTab === 'upcoming' || activeTab === 'completed' || activeTab === 'history') && (
            <View style={styles.sectionBlock}>
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionTitle}>
                  {filterDate
                    ? `Visits on ${new Date(filterDate).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' })}`
                    : activeTab === 'today'
                      ? "Today's Visits"
                      : activeTab === 'upcoming'
                        ? 'Upcoming Visits'
                        : activeTab === 'history'
                          ? 'Total Visit History'
                          : activeTab === 'completed'
                            ? 'Completed Visits'
                            : 'All Scheduled Visits'}
                </Text>
                <Text style={styles.sectionMeta}>{visits.length} visits</Text>
              </View>

              {activeTab === 'history' && (
                <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#fff', borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', paddingHorizontal: 10, marginBottom: 10 }}>
                  <Ionicons name="search" size={16} color="#94A3B8" />
                  <TextInput
                    style={{ flex: 1, paddingVertical: 8, paddingLeft: 8, fontSize: 13 }}
                    placeholder="Search old visits by customer, property, ID..."
                    value={historySearch}
                    onChangeText={setHistorySearch}
                    onSubmitEditing={fetchVisits}
                    returnKeyType="search"
                  />
                  {historySearch.length > 0 && (
                    <TouchableOpacity onPress={() => { setHistorySearch(''); setTimeout(fetchVisits, 50); }}>
                      <Ionicons name="close-circle" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  )}
                </View>
              )}

              {visits.length === 0 ? (
                <EmptyState
                  title={filterDate ? 'No Visits on This Date' : activeTab === 'completed' ? 'No Completed Visits' : 'No Visits Scheduled'}
                  description={
                    filterDate
                      ? `No visits were recorded or scheduled for ${new Date(filterDate).toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'short' })}.`
                      : activeTab === 'completed'
                        ? 'No visits have been marked completed yet.'
                        : userRole === 'field_executive'
                          ? 'No visits assigned to you here. Check available visits to accept one.'
                          : 'No visits scheduled here. You can schedule a new visit or check available visits.'
                  }
                  actionLabel={userRole !== 'field_executive' ? 'Schedule Visit' : undefined}
                  onAction={
                    userRole !== 'field_executive'
                      ? () => {
                        if (filterDate) {
                          setScheduledDate(filterDate);
                        }
                        setScheduleModalVisible(true);
                      }
                      : undefined
                  }
                  iconName={filterDate ? 'calendar-outline' : activeTab === 'completed' ? 'trophy-outline' : 'calendar-outline'}
                />
              ) : (
                visits.map((item) => {
                  const visitDate = parseUtcDate(item.scheduled_at);
                  const timeStr = visitDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
                  const dateStr = visitDate.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
                  const isDealClosed = Boolean(
                    item.outcome && (item.outcome.includes('Deal Closed') || item.outcome.includes('Booked'))
                  );

                  return (
                    <TouchableOpacity
                      key={item.visit_id}
                      style={[styles.visitCard, { padding: 10, paddingTop: 14, marginBottom: 10, overflow: 'hidden', position: 'relative' }]}
                      activeOpacity={1}
                    >
                      {/* Top-Center Phone-Style Notch: Visit Status */}
                      <View
                        style={{
                          position: 'absolute',
                          top: 0,
                          alignSelf: 'center',
                          paddingHorizontal: 12,
                          paddingVertical: 2.5,
                          borderBottomLeftRadius: 10,
                          borderBottomRightRadius: 10,
                          backgroundColor:
                            item.status === 'completed'
                              ? '#DCFCE7'
                              : item.status === 'rescheduled'
                                ? '#FEF3C7'
                                : item.status === 'cancelled'
                                  ? '#FEE2E2'
                                  : '#EFF6FF',
                          borderWidth: 1,
                          borderTopWidth: 0,
                          borderColor:
                            item.status === 'completed'
                              ? '#BBF7D0'
                              : item.status === 'rescheduled'
                                ? '#FDE68A'
                                : item.status === 'cancelled'
                                  ? '#FECACA'
                                  : '#BFDBFE',
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 9.5,
                            fontWeight: '800',
                            color:
                              item.status === 'completed'
                                ? '#16A34A'
                                : item.status === 'rescheduled'
                                  ? '#B45309'
                                  : item.status === 'cancelled'
                                    ? '#DC2626'
                                    : '#1D4ED8',
                          }}
                        >
                          {String(item.status || 'scheduled').toUpperCase()}
                        </Text>
                      </View>

                      {/* Row 1: Top-Left Date & Time | Top-Right Price + Delete */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                        <View style={styles.timePill}>
                          <Text style={styles.timePillText}>{dateStr} • {timeStr}</Text>
                        </View>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          {item.property_amount ? (
                            <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }}>
                              ₹{safeLocale(item.property_amount)}
                            </Text>
                          ) : null}
                          {(userRole === 'super_admin' || userRole === 'admin') && (
                            <TouchableOpacity
                              style={{ padding: 5, borderRadius: 8, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' }}
                              onPress={() => {
                                Alert.alert('Delete Visit', `Delete visit for ${item.customer_name || 'client'}?`, [
                                  { text: 'Cancel', style: 'cancel' },
                                  {
                                    text: 'Delete',
                                    style: 'destructive',
                                    onPress: async () => {
                                      try {
                                        await mobileApi.deleteVisit(item.visit_id);
                                        cancelActivityReminder('visit', item.visit_id);
                                        fetchVisits();
                                      } catch (e: any) {
                                        showToast('Error', e?.message || 'Could not delete visit', 'error');
                                      }
                                    },
                                  },
                                ]);
                              }}
                            >
                              <Ionicons name="trash-outline" size={14} color="#DC2626" />
                            </TouchableOpacity>
                          )}
                        </View>
                      </View>

                      {/* Row 2: Client Name + Quick Call / WhatsApp Icons */}
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <Text style={{ fontSize: 14.5, fontWeight: '800', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                          {item.customer_name}
                        </Text>
                        {Boolean(item.customer_phone) && (
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <TouchableOpacity
                              style={[styles.directCallBtn, { paddingHorizontal: 8, paddingVertical: 4 }]}
                              onPress={() => Linking.openURL(`tel:${item.customer_phone}`).catch(() => { })}
                            >
                              <Ionicons name="call" size={11} color="#FFFFFF" />
                              <Text style={styles.directCallBtnText}>Call</Text>
                            </TouchableOpacity>
                            <TouchableOpacity
                              style={[styles.directWaBtn, { paddingHorizontal: 8, paddingVertical: 4 }]}
                              onPress={() => {
                                const cleanPhone = (item.customer_phone || '').replace(/[^0-9]/g, '');
                                Linking.openURL(`https://wa.me/91${cleanPhone}`).catch(() => { });
                              }}
                            >
                              <Ionicons name="logo-whatsapp" size={11} color="#FFFFFF" />
                              <Text style={styles.directCallBtnText}>WA</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>

                      {/* Row 3: Property Society + Scannable Spec Chips */}
                      <Text style={[styles.propertyCodeTitle, { marginTop: 3 }]} numberOfLines={1}>
                        #{item.property_id} • {item.property_society}
                      </Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 4 }}>
                        {[
                          item.property_bhk || 'Residential',
                          (item as any).unit_number ? `Unit - ${(item as any).unit_number}` : null,
                          (item as any).furnishing ? String((item as any).furnishing).replace(/_/g, ' ') : null,
                          (item as any).area_sqft ? `${(item as any).area_sqft} Sq.ft` : null,
                        ]
                          .filter(Boolean)
                          .map((chip, cIdx) => (
                            <View
                              key={`${chip}-${cIdx}`}
                              style={{
                                backgroundColor: '#F8FAFC',
                                borderWidth: 1,
                                borderColor: '#E2E8F0',
                                paddingHorizontal: 7,
                                paddingVertical: 2,
                                borderRadius: 6,
                              }}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#475569' }} numberOfLines={1}>
                                {chip}
                              </Text>
                            </View>
                          ))}
                      </View>
                      {(item as any).property_id === 'OTHER' && ((item as any).external_property_source || (item as any).external_property_details) && (
                        <Text style={{ fontSize: 11, color: '#92400E', marginTop: 3 }}>
                          External: {(item as any).external_property_source || 'Outside'} {(item as any).external_property_id ? `(${(item as any).external_property_id})` : ''} — {(item as any).external_property_details || ''}
                        </Text>
                      )}
                      {!item.customer_phone && userRole === 'field_executive' && (
                        <Text style={{ fontSize: 11, color: '#64748B', marginTop: 3 }}>Customer Mobile: Hidden by Admin</Text>
                      )}
                      {(item as any).owner_phone && (
                        <Text style={{ fontSize: 11, color: '#0F172A', marginTop: 3 }}>
                          Owner Mobile: {(item as any).owner_phone}
                        </Text>
                      )}
                      {isAdminOrSuper && (item as any).property_id === 'OTHER' && (
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                          <TouchableOpacity
                            onPress={async () => {
                              try {
                                await mobileApi.updateVisitMobileVisibility(item.visit_id, {
                                  allow_external_owner_mobile: !((item as any).allow_external_owner_mobile ?? true),
                                });
                                fetchVisits();
                              } catch (e: any) {
                                showToast('Error', e?.message || 'Could not update visibility', 'error');
                              }
                            }}
                            style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6, backgroundColor: ((item as any).allow_external_owner_mobile ?? true) ? '#DCFCE7' : '#F1F5F9' }}
                          >
                            <Ionicons name={((item as any).allow_external_owner_mobile ?? true) ? 'checkbox' : 'square-outline'} size={14} color={((item as any).allow_external_owner_mobile ?? true) ? '#16A34A' : '#64748B'} />
                            <Text style={{ fontSize: 10, fontWeight: '700', color: '#0F172A' }}>Field: External Owner Mobile</Text>
                          </TouchableOpacity>
                        </View>
                      )}

                      {/* Rescheduled Notice */}
                      {item.status === 'rescheduled' && item.reschedule_reason ? (
                        <View style={styles.rescheduleNoticeBox}>
                          <Ionicons name="repeat" size={13} color="#D97706" />
                          <Text style={styles.rescheduleNoticeText}>
                            Rescheduled: {item.reschedule_reason}
                          </Text>
                        </View>
                      ) : null}

                      {/* Completed Outcome Box */}
                      {item.status === 'completed' ? (
                        <View style={[
                          styles.completedOutcomeBox,
                          isDealClosed ? styles.completedOutcomeDealBox : null
                        ]}>
                          <Ionicons
                            name={isDealClosed ? 'trophy' : 'checkmark-circle'}
                            size={14}
                            color={isDealClosed ? '#16A34A' : '#1D4ED8'}
                          />
                          <View style={{ flex: 1, marginLeft: 6 }}>
                            <Text style={[styles.completedOutcomeTitle, isDealClosed ? { color: '#16A34A' } : null]}>
                              Outcome: {item.outcome || 'Visit Completed'}
                            </Text>
                            {item.remarks ? (
                              <Text style={styles.completedOutcomeRemarks}>{item.remarks}</Text>
                            ) : null}
                          </View>
                        </View>
                      ) : (
                        /* Client Notes Container */
                        <View style={styles.clientNotesBox}>
                          <Ionicons name="reader-outline" size={14} color={themeTokens.colors.primaryDark} style={{ marginRight: 6 }} />
                          <Text style={styles.clientNotesText} numberOfLines={2}>
                            {item.remarks || item.notes || 'Client scheduled for a site visit.'}
                          </Text>
                        </View>
                      )}

                      {/* Action Button Row (State-Based per Visit) */}
                      <View style={styles.actionBtnRow}>
                        {(() => {
                          const enqSt = String((item as any).enquiry_status || '').toLowerCase();
                          const propSt = String((item as any).property_status || '').toLowerCase();
                          const isClosedState = isDealClosed || ['deal_closed', 'fulfilled'].includes(enqSt) || ['rented', 'sold'].includes(propSt);
                          const isClosingState = !isClosedState && ['closing', 'closing_initiated'].includes(enqSt);
                          const isAbortedState = !isClosedState && ['aborted', 'not_interested', 'cancelled'].includes(enqSt);
                          const hasMeetingScheduled = Boolean((item as any).has_active_meeting);
                          const outLower = String(item.outcome || '').toLowerCase();
                          const isNotInterested = outLower.includes('not interested') || outLower.includes('disliked');
                          const isInterestedOutcome = !isNotInterested && (outLower.includes('interested') || outLower.includes('ready') || outLower.includes('schedule meeting') || outLower.includes('close deal'));
                          const isRevisitOutcome = outLower.includes('another') || outLower.includes('revisit');

                          if (isClosedState) {
                            return (
                              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#DCFCE7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                  <Ionicons name="trophy" size={14} color="#16A34A" />
                                  <Text style={{ fontSize: 12, color: '#166534', fontWeight: '700' }}>Deal Closed</Text>
                                </View>
                              </View>
                            );
                          }

                          if (isClosingState) {
                            return (
                              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FEF3C7', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                  <Ionicons name="document-text-outline" size={14} color="#B45309" />
                                  <Text style={{ fontSize: 12, color: '#92400E', fontWeight: '700' }}>Deal Closing in Progress</Text>
                                </View>
                              </View>
                            );
                          }

                          if (isAbortedState || item.status === 'cancelled') {
                            return (
                              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4 }}>
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: '#FEE2E2', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                  <Ionicons name="close-circle-outline" size={14} color="#DC2626" />
                                  <Text style={{ fontSize: 12, color: '#991B1B', fontWeight: '700' }}>
                                    {item.status === 'cancelled' ? 'Visit Cancelled' : 'Enquiry Aborted'}
                                  </Text>
                                </View>
                              </View>
                            );
                          }

                          if (item.status !== 'completed') {
                            return (
                              <>
                                {(userRole !== 'executive' || (effectiveUserId && (String(item.assigned_to || '') === String(effectiveUserId) || ((item as any).assignment_type === 'self' && String((item as any).scheduled_by || '') === String(effectiveUserId))))) && (
                                  <TouchableOpacity
                                    style={styles.primaryActionBtn}
                                    onPress={() => {
                                      setCompleteModalItem(item);
                                      setOutcome('Schedule Meeting');
                                      setTokenAmountDirect('');
                                      setDealAmount(item.property_amount ? String(item.property_amount) : '');
                                      setRemarks('');
                                    }}
                                    activeOpacity={0.85}
                                  >
                                    <Ionicons name="checkmark-circle-outline" size={15} color="#FFFFFF" style={{ marginRight: 5 }} />
                                    <Text style={styles.primaryActionBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Mark as Completed</Text>
                                  </TouchableOpacity>
                                )}

                                <TouchableOpacity
                                  style={styles.secondaryActionBtn}
                                  onPress={() => {
                                    setRescheduleModalItem(item);
                                    setNewDate('');
                                    setRescheduleReason('');
                                  }}
                                  activeOpacity={0.85}
                                >
                                  <Ionicons name="calendar-outline" size={14} color={themeTokens.colors.primaryDark} style={{ marginRight: 4 }} />
                                  <Text style={styles.secondaryActionBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Reschedule Visit</Text>
                                </TouchableOpacity>
                              </>
                            );
                          }

                          return (
                            <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, gap: 6 }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                                <Ionicons name="checkmark-circle-outline" size={16} color="#16A34A" />
                                <Text style={{ fontSize: 12, color: '#16A34A', fontWeight: '700' }}>Concluded</Text>
                              </View>
                              {userRole === 'field_executive' ? (
                                <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE' }}>
                                  <Text style={{ color: '#1D4ED8', fontSize: 11, fontWeight: '700' }}>Admin Notified</Text>
                                </View>
                              ) : hasMeetingScheduled ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE' }}>
                                  <Ionicons name="people-outline" size={13} color="#1D4ED8" />
                                  <Text style={{ color: '#1D4ED8', fontSize: 11, fontWeight: '700' }}>Meeting Scheduled</Text>
                                </View>
                              ) : isInterestedOutcome ? (
                                <TouchableOpacity
                                  style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                  onPress={async () => {
                                    try {
                                      await mobileApi.scheduleMeeting({
                                        enquiry_id: item.enquiry_id,
                                        property_id: item.property_id,
                                        visit_id: item.visit_id,
                                        scheduled_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                                        notes: `Meeting scheduled after visit #${item.visit_id} (${item.outcome})`,
                                      });
                                      Alert.alert('Meeting Scheduled', `Meeting scheduled for ${item.customer_name} on ${item.property_id}!`);
                                      fetchVisits();
                                    } catch (err: any) {
                                      showToast('Meeting Info', err.message || 'Could not schedule meeting', 'error');
                                    }
                                  }}
                                >
                                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Schedule Meeting</Text>
                                </TouchableOpacity>
                              ) : isRevisitOutcome ? (
                                <TouchableOpacity
                                  style={{ backgroundColor: '#D97706', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 }}
                                  onPress={() => {
                                    setEnquiryId(item.enquiry_id);
                                    setScheduleModalVisible(true);
                                  }}
                                >
                                  <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Schedule Another Visit</Text>
                                </TouchableOpacity>
                              ) : isNotInterested ? (
                                <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }}>
                                  <Text style={{ color: '#64748B', fontSize: 11, fontWeight: '700' }}>Not Interested</Text>
                                </View>
                              ) : null}
                            </View>
                          );
                        })()}
                      </View>
                    </TouchableOpacity>
                  );
                })
              )}
            </View>
          )}

        </ScrollView>
      )}

      {/* Full-Screen Schedule Visit Page */}
      <Modal visible={scheduleModalVisible} animationType="slide" transparent={false} onRequestClose={() => setScheduleModalVisible(false)}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={{ flex: 1, paddingTop: Platform.OS === 'android' ? 28 : 44 }}>
            <View style={[styles.modalHeader, { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: themeTokens.colors.border }]}>
              <TouchableOpacity onPress={() => setScheduleModalVisible(false)} style={{ paddingRight: 12, paddingVertical: 4 }}>
                <Ionicons name="arrow-back" size={22} color={themeTokens.colors.textPrimary} />
              </TouchableOpacity>
              <Text style={[styles.modalTitle, { flex: 1 }]}>Schedule Field Visit</Text>
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <AutocompleteIdInput
                label="Target Enquiry / Client"
                placeholder="Search enquiry by name, phone, or ID..."
                value={enquiryId}
                onChangeId={setEnquiryId}
                entityType="enquiry"
                required
                helperText="Type 2-3 characters (e.g. ENQ, 80, Deepak) to select client"
              />

              {selectedEnquiryContext && (
                <View style={{ padding: 10, backgroundColor: '#EFF6FF', borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE', marginBottom: 10, gap: 2 }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: '#1E40AF' }}>CLIENT & EXECUTIVE INFO</Text>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                    {selectedEnquiryContext.customer_name || selectedEnquiryContext.enquiry_id}
                    {' • '}
                    {selectedEnquiryContext.customer_phone || (userRole === 'field_executive' ? 'Hidden by Admin' : 'No phone')}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#334155' }}>
                    Assigned Executive: {selectedEnquiryContext.claimed_by_name || selectedEnquiryContext.assigned_to_name || 'Open Pool'}
                  </Text>
                </View>
              )}

              <Text style={styles.formLabel}>Assignment Mode *</Text>
              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                {[
                  { id: 'self', label: 'Self' },
                  { id: 'assign', label: 'Assign Agent' },
                  { id: 'open', label: 'Open Pool' },
                ].map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.segmentBtn, visitMode === m.id && styles.segmentBtnActive]}
                    onPress={() => setVisitMode(m.id as any)}
                  >
                    <Text style={[styles.segmentBtnText, visitMode === m.id && styles.segmentBtnTextActive]}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {visitMode === 'assign' && (
                <SearchableSelectDropdown
                  label="Select Field Executive / Executive *"
                  placeholder="Select Field Executive / Executive..."
                  value={assignedFieldAgentId}
                  searchPlaceholder="Search by name or email..."
                  options={fieldAgents.map((u) => ({
                    value: String(u.id),
                    label: `${u.full_name} (${formatRoleLabel(u.role)})`,
                    subtitle: u.email,
                  }))}
                  onSelect={(val) => setAssignedFieldAgentId(val)}
                />
              )}

              <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                <TouchableOpacity
                  style={[styles.segmentBtn, !isOtherProperty && styles.segmentBtnActive]}
                  onPress={() => setIsOtherProperty(false)}
                >
                  <Text style={[styles.segmentBtnText, !isOtherProperty && styles.segmentBtnTextActive]}>Internal Property</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segmentBtn, isOtherProperty && styles.segmentBtnActive]}
                  onPress={() => setIsOtherProperty(true)}
                >
                  <Text style={[styles.segmentBtnText, isOtherProperty && styles.segmentBtnTextActive]}>External Property</Text>
                </TouchableOpacity>
              </View>

              {!isOtherProperty ? (
                <>
                  <AutocompleteIdInput
                    label="Property ID"
                    placeholder="Search inventory by society, unit, or ID..."
                    value={propertyId}
                    onChangeId={setPropertyId}
                    entityType="property"
                    externalOnly={false}
                    required
                    helperText="Type 2-3 characters (e.g. AE, 203, ACE) to select property unit"
                  />
                  {selectedPropertyContext && (
                    <View style={{ padding: 10, backgroundColor: '#F0FDF4', borderRadius: 8, borderWidth: 1, borderColor: '#BBF7D0', marginBottom: 10, gap: 2 }}>
                      <Text style={{ fontSize: 11, fontWeight: '800', color: '#166534' }}>INTERNAL PROPERTY & CONTACT INFO</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                        {selectedPropertyContext.society_name || selectedPropertyContext.location} • {selectedPropertyContext.unit_no || selectedPropertyContext.property_id}
                      </Text>
                      <Text style={{ fontSize: 11, color: '#334155' }}>
                        Owner: {selectedPropertyContext.owner_name || '—'} ({selectedPropertyContext.owner_phone || (userRole === 'field_executive' ? 'Hidden by Admin' : '—')})
                      </Text>
                      {selectedPropertyContext.created_by_name ? (
                        <Text style={{ fontSize: 11, color: '#334155' }}>
                          Listed / Handled By: {selectedPropertyContext.created_by_name}
                        </Text>
                      ) : null}
                    </View>
                  )}
                </>
              ) : (
                <View style={{ padding: 10, backgroundColor: '#F8FAFC', borderRadius: 8, gap: 8, marginBottom: 10, borderWidth: 1, borderColor: '#E2E8F0' }}>
                  <AutocompleteIdInput
                    label="Search Existing External Property"
                    placeholder="Search external properties by society, owner, or ID..."
                    value={propertyId}
                    onChangeId={setPropertyId}
                    entityType="property"
                    externalOnly={true}
                  />
                  <TouchableOpacity
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 6,
                      backgroundColor: '#EFF6FF',
                      borderWidth: 1,
                      borderColor: '#BFDBFE',
                      borderRadius: 10,
                      paddingVertical: 10,
                    }}
                    onPress={() => setAddExternalPropOpen(true)}
                  >
                    <Ionicons name="add-circle-outline" size={16} color="#1D4ED8" />
                    <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#1D4ED8' }}>
                      Other — Add New External Property
                    </Text>
                  </TouchableOpacity>
                </View>
              )}

              <DateTimePickerField
                label="Scheduled Date & Showing Time"
                value={scheduledDate}
                onChangeValue={setScheduledDate}
                placeholder="Pick date & showing hour from calendar..."
                required
              />

              <Text style={styles.formLabel}>Visit Instructions & Notes</Text>
              <TextInput
                style={[styles.formInput, { height: 60 }]}
                placeholder="e.g. Client requested evening showing, wants clubhouse tour"
                multiline
                value={notes}
                onChangeText={setNotes}
                placeholderTextColor={themeTokens.colors.textSecondary}
              />
            </ScrollView>

            <View style={[styles.modalFooter, { paddingHorizontal: 16, paddingBottom: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: themeTokens.colors.border }]}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setScheduleModalVisible(false)}
                style={{ flex: 1, marginRight: 8 }}
              />
              <Button
                label={savingVisit ? 'Scheduling...' : 'Schedule Visit'}
                variant="primary"
                onPress={handleScheduleVisit}
                disabled={savingVisit}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Full-Page Complete Visit Screen */}
      {completeModalItem && (
        <Modal visible={true} animationType="slide" onRequestClose={() => setCompleteModalItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader
              title="Complete Site Visit"
              subtitle={completeModalItem.customer_name}
              onBack={() => setCompleteModalItem(null)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              {/* Property Context Card */}
              <View style={styles.modalPropSummaryCard}>
                <Ionicons name="business" size={16} color="#1D4ED8" />
                <Text style={styles.modalPropSummaryText}>
                  #{completeModalItem.property_id} • {completeModalItem.property_society || 'Property'} • ₹{safeLocale(completeModalItem.property_amount)} ({completeModalItem.property_transaction_type?.toUpperCase() || 'RENT'})
                </Text>
              </View>

              {/* Outcome Quick Selection Chips */}
              <Text style={styles.formLabel}>Select Visit Outcome *</Text>
              <View style={styles.outcomeChipsContainer}>
                {[
                  { label: 'Schedule Meeting', value: 'Schedule Meeting', activeColor: '#2563EB', activeBg: '#DBEAFE' },
                  { label: 'Need Another Option', value: 'Need Another Option', activeColor: '#D97706', activeBg: '#FEF3C7' },
                  ...(userRole === 'field_executive'
                    ? [{ label: 'Tell Executive to Close Deal Directly', value: 'Tell Executive to Close Deal Directly', activeColor: '#16A34A', activeBg: '#DCFCE7' }]
                    : [
                      { label: 'Close Deal Directly', value: 'Close Deal Directly', activeColor: '#16A34A', activeBg: '#DCFCE7' },
                      { label: 'Not Interested', value: 'Disliked / Not Interested', activeColor: '#DC2626', activeBg: '#FEE2E2' },
                    ]),
                ].map((chip) => {
                  const isSelected = outcome === chip.value;
                  return (
                    <TouchableOpacity
                      key={chip.value}
                      style={[
                        styles.outcomeChip,
                        isSelected && { backgroundColor: chip.activeBg, borderColor: chip.activeColor, borderWidth: 1.5 },
                      ]}
                      onPress={() => setOutcome(chip.value)}
                      activeOpacity={0.8}
                    >
                      <Text
                        style={[
                          styles.outcomeChipText,
                          isSelected && { color: chip.activeColor, fontWeight: '700' },
                        ]}
                      >
                        {chip.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Dual Deal Sync Banner */}
              {(outcome === 'Close Deal Directly' || outcome.includes('Deal Closed') || outcome.includes('Booked')) && (
                <View style={styles.dualSyncNoticeBox}>
                  <Ionicons name="flash" size={16} color="#16A34A" />
                  <View style={{ flex: 1, marginLeft: 6 }}>
                    <Text style={styles.dualSyncNoticeTitle}>⚡ Dual Deal Sync Activated</Text>
                    <Text style={styles.dualSyncNoticeBody}>
                      Submitting will automatically mark Property #{completeModalItem.property_id} as {completeModalItem.property_transaction_type === 'rent' ? 'RENTED' : 'SOLD'} and Enquiry #{completeModalItem.enquiry_id} as DEAL CLOSED.
                    </Text>
                  </View>
                </View>
              )}

              {/* Deal Amount & Token input for Close Deal Directly */}
              {(outcome === 'Close Deal Directly' || outcome.includes('Deal Closed') || outcome.includes('Booked')) && userRole !== 'field_executive' && (
                <View style={{ marginTop: 8, gap: 8 }}>
                  <View>
                    <Text style={styles.formLabel}>Final Agreed Price (₹) *</Text>
                    <TextInput
                      style={styles.formInput}
                      keyboardType="numeric"
                      placeholder={`e.g. ${completeModalItem.property_amount || 25000}`}
                      value={dealAmount}
                      onChangeText={setDealAmount}
                      placeholderTextColor={themeTokens.colors.textSecondary}
                    />
                  </View>
                  <View>
                    <Text style={styles.formLabel}>Token / Full Payment (₹) *</Text>
                    <TextInput
                      style={styles.formInput}
                      keyboardType="numeric"
                      placeholder="Enter token or full payment amount"
                      value={tokenAmountDirect}
                      onChangeText={setTokenAmountDirect}
                      placeholderTextColor={themeTokens.colors.textSecondary}
                    />
                  </View>
                </View>
              )}

              <Text style={styles.formLabel}>Remarks & Client Feedback</Text>
              <TextInput
                style={[styles.formInput, { height: 70, color: '#0F172A' }]}
                multiline
                value={remarks}
                onChangeText={setRemarks}
                placeholder="Client feedback, terms discussed, advance token..."
                placeholderTextColor="#475569"
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setCompleteModalItem(null)}
                disabled={submittingComplete}
                style={{ flex: 1, marginRight: 8 }}
              />
              <Button
                label={submittingComplete ? 'Saving...' : (outcome.includes('Deal Closed') || outcome.includes('Booked')) ? 'Close & Sync Deal' : 'Complete Visit'}
                variant="primary"
                onPress={handleComplete}
                disabled={submittingComplete}
                style={{ flex: 1 }}
              />
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Full-Page Visit Detail Screen */}
      {detailVisit && (
        <Modal visible={!!detailVisit} animationType="slide" onRequestClose={() => setDetailVisit(null)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
            <ScreenHeader
              title={`Visit #${detailVisit.visit_id}`}
              subtitle={detailVisit.customer_name}
              onBack={() => setDetailVisit(null)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              <View style={{ padding: 12, backgroundColor: '#F8FAFC', borderRadius: 10, gap: 4 }}>
                <Text style={{ fontWeight: '700', fontSize: 14 }}>
                  {detailVisit.customer_name} ({detailVisit.customer_phone || (userRole === 'field_executive' ? 'Hidden by Admin' : '—')})
                </Text>
                <Text style={{ fontSize: 12, color: '#475569' }}>Enquiry: {detailVisit.enquiry_id}</Text>
                <Text style={{ fontSize: 12, color: '#475569' }}>
                  Assigned Executive / Agent: {detailVisit.assigned_name || 'Open Pool'}
                </Text>
                <Text style={{ fontSize: 12, color: '#475569' }}>Property: {detailVisit.property_id} • {detailVisit.property_society}</Text>
                {detailVisit.property_id !== 'OTHER' && (detailVisit.property_owner_name || detailVisit.property_owner_phone) && (
                  <Text style={{ fontSize: 12, color: '#166534' }}>
                    Owner Contact: {detailVisit.property_owner_name || 'Owner'} ({detailVisit.property_owner_phone || (userRole === 'field_executive' ? 'Hidden by Admin' : '—')})
                  </Text>
                )}
                {detailVisit.external_property_source && (
                  <Text style={{ fontSize: 12, color: '#1D4ED8' }}>
                    Outside: {detailVisit.external_property_source} (ID: {detailVisit.external_property_id || '—'}) — {detailVisit.external_property_details}
                  </Text>
                )}
                <Text style={{ fontSize: 12, color: '#475569' }}>Scheduled: {formatDateTime(detailVisit.scheduled_at)}</Text>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>Status: {detailVisit.status?.toUpperCase()}</Text>
                {detailVisit.outcome && <Text style={{ fontSize: 12, color: '#166534' }}>Outcome: {detailVisit.outcome}</Text>}
                {detailVisit.remarks && <Text style={{ fontSize: 12, color: '#334155' }}>Remarks: {detailVisit.remarks}</Text>}
                {detailVisit.reschedule_reason && <Text style={{ fontSize: 12, color: '#92400E' }}>Reschedule: {detailVisit.reschedule_reason}</Text>}
              </View>
              <Text style={{ fontSize: 12, fontWeight: '700', marginTop: 14, marginBottom: 6 }}>Activity Log ({detailVisitTimeline.length})</Text>
              {detailVisitTimeline.map((ev) => {
                const formatted = formatActivityEvent(ev);
                return (
                  <View key={ev.id} style={{ padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC', marginBottom: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>{formatted.title}</Text>
                    {!!formatted.description && (
                      <Text style={{ fontSize: 11, color: '#334155', marginTop: 2, lineHeight: 16 }}>{formatted.description}</Text>
                    )}
                    <Text style={{ fontSize: 10, color: '#64748B', marginTop: 4 }}>
                      {formatted.actorText ? `${formatted.actorText} • ` : ''}{formatDateTime(ev.created_at || ev.timestamp)}
                    </Text>
                  </View>
                );
              })}
            </ScrollView>
            <ToastHost />
          </View>
        </Modal>
      )}

      {/* Full-Page Reschedule Visit Screen */}
      {rescheduleModalItem && (
        <Modal visible={true} animationType="slide" onRequestClose={() => setRescheduleModalItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader
              title="Reschedule Visit"
              subtitle={rescheduleModalItem.customer_name}
              onBack={() => setRescheduleModalItem(null)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <DateTimePickerField
                label="New Date & Showing Time"
                value={newDate}
                onChangeValue={setNewDate}
                placeholder="Pick rescheduled date & clock..."
                required
              />

              <Text style={styles.formLabel}>Quick Reasons</Text>
              <View style={styles.reasonChipsContainer}>
                {[
                  'Visit did not happen / No-show',
                  'Client requested next day',
                  'Client running late / traffic',
                  'Keys / Owner unavailable',
                  'Client requested weekend',
                  'Weather / Rain delay',
                ].map((r) => (
                  <TouchableOpacity
                    key={r}
                    style={[
                      styles.reasonChip,
                      rescheduleReason === r && styles.reasonChipActive,
                    ]}
                    onPress={() => setRescheduleReason(r)}
                    activeOpacity={0.8}
                  >
                    <Text
                      style={[
                        styles.reasonChipText,
                        rescheduleReason === r && styles.reasonChipTextActive,
                      ]}
                    >
                      {r}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.formLabel}>Mandatory Reschedule Reason *</Text>
              <TextInput
                style={styles.formInput}
                placeholder="e.g. Client requested morning slot"
                value={rescheduleReason}
                onChangeText={setRescheduleReason}
                placeholderTextColor={themeTokens.colors.textSecondary}
              />
            </ScrollView>

            <View style={styles.modalFooter}>
              <Button
                label="Cancel"
                variant="outline"
                onPress={() => setRescheduleModalItem(null)}
                style={{ flex: 1, marginRight: 8 }}
              />
              <Button
                label="Confirm Reschedule"
                variant="primary"
                onPress={handleReschedule}
                style={{ flex: 1 }}
              />
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Complete Follow-up Modal */}
      {completeFollowupModalItem && (
        <Modal visible={true} animationType="fade" transparent onRequestClose={() => setCompleteFollowupModalItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Complete Follow-up</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                      #{completeFollowupModalItem.followup_id} • {completeFollowupModalItem.customer_name}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setCompleteFollowupModalItem(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <Text style={styles.formLabel}>Call / Meeting Outcome *</Text>
                <TextInput
                  style={styles.formInput}
                  value={followupOutcome}
                  onChangeText={setFollowupOutcome}
                  placeholder="e.g. Client Requested Callback"
                  placeholderTextColor={themeTokens.colors.textSecondary}
                />

                <Text style={styles.formLabel}>Conversation Remarks</Text>
                <TextInput
                  style={[styles.formInput, { height: 60 }]}
                  placeholder="Client comments, preferences, feedback..."
                  multiline
                  value={followupRemarks}
                  onChangeText={setFollowupRemarks}
                  placeholderTextColor={themeTokens.colors.textSecondary}
                />

                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 10, gap: 8 }}
                  onPress={() => setChainNextFollowup(!chainNextFollowup)}
                >
                  <Ionicons
                    name={chainNextFollowup ? 'checkbox' : 'square-outline'}
                    size={18}
                    color={themeTokens.colors.primaryDark}
                  />
                  <Text style={{ fontSize: 12, fontWeight: '600', color: themeTokens.colors.textPrimary }}>
                    Schedule Next Follow-up in Chain
                  </Text>
                </TouchableOpacity>

                {chainNextFollowup && (
                  <View style={{ gap: 6 }}>
                    <DateTimePickerField
                      label="Next Scheduled Date & Time"
                      value={nextFollowupDate}
                      onChangeValue={setNextFollowupDate}
                      placeholder="Pick next follow-up date..."
                    />
                    <Text style={styles.formLabel}>Next Call Objective</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. Confirm site visit"
                      value={nextFollowupNotes}
                      onChangeText={setNextFollowupNotes}
                      placeholderTextColor={themeTokens.colors.textSecondary}
                    />
                  </View>
                )}

                <View style={styles.modalFooter}>
                  <Button
                    label="Cancel"
                    variant="outline"
                    onPress={() => setCompleteFollowupModalItem(null)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    label="Record Outcome"
                    variant="primary"
                    onPress={handleCompleteFollowup}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Reschedule Follow-up Modal */}
      {addFollowupModalVisible && (
        <Modal visible={true} animationType="fade" transparent onRequestClose={() => setAddFollowupModalVisible(false)}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  Schedule {followupScope === 'property' ? 'Inventory' : 'Customer'} Follow-up
                </Text>
                <TouchableOpacity onPress={() => setAddFollowupModalVisible(false)}>
                  <Ionicons name="close" size={20} color="#0F172A" />
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.formInput}
                placeholder={followupScope === 'property' ? 'Property ID (e.g. PROP00001)' : 'Enquiry ID (e.g. ENQ00001)'}
                value={newFollowupTargetId}
                onChangeText={(t) => setNewFollowupTargetId(t.toUpperCase())}
              />
              <TextInput
                style={[styles.formInput, { height: 70, marginTop: 8 }]}
                placeholder="Full follow-up notes..."
                value={newFollowupNotes}
                onChangeText={setNewFollowupNotes}
                multiline
              />
              <View style={styles.modalFooter}>
                <Button label="Cancel" variant="outline" onPress={() => setAddFollowupModalVisible(false)} style={{ flex: 1, marginRight: 8 }} />
                <Button
                  label="Schedule"
                  variant="primary"
                  onPress={async () => {
                    if (!newFollowupTargetId.trim() || !newFollowupNotes.trim()) {
                      showToast('Required', 'Please enter Target ID and notes.', 'error');
                      return;
                    }
                    try {
                      await mobileApi.createFollowUp({
                        entity_type: followupScope,
                        enquiry_id: followupScope === 'enquiry' ? newFollowupTargetId.trim() : undefined,
                        property_id: followupScope === 'property' ? newFollowupTargetId.trim() : undefined,
                        scheduled_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                        notes: newFollowupNotes.trim(),
                      });
                      setAddFollowupModalVisible(false);
                      setNewFollowupTargetId('');
                      setNewFollowupNotes('');
                      fetchVisits();
                    } catch (err: any) {
                      showToast('Error', err.message || 'Could not schedule follow-up', 'error');
                    }
                  }}
                  style={{ flex: 1 }}
                />
              </View>
            </View>
          </View>
        </Modal>
      )}
      {rescheduleFollowupModalItem && (
        <Modal visible={true} animationType="fade" transparent onRequestClose={() => setRescheduleFollowupModalItem(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Reschedule Follow-up</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                      #{rescheduleFollowupModalItem.followup_id} • {rescheduleFollowupModalItem.customer_name}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setRescheduleFollowupModalItem(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <DateTimePickerField
                  label="New Date & Showing Time"
                  value={followupNewDate}
                  onChangeValue={setFollowupNewDate}
                  placeholder="Pick date & clock..."
                  required
                />

                <Text style={styles.formLabel}>Mandatory Reason *</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. Client requested evening call"
                  value={followupRescheduleReason}
                  onChangeText={setFollowupRescheduleReason}
                  placeholderTextColor={themeTokens.colors.textSecondary}
                />

                <View style={styles.modalFooter}>
                  <Button
                    label="Cancel"
                    variant="outline"
                    onPress={() => setRescheduleFollowupModalItem(null)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    label="Confirm"
                    variant="primary"
                    onPress={handleRescheduleFollowup}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal: Full Follow-up Details & Customer Touch History */}
      {selectedFollowupDetail && (
        <Modal visible={true} animationType="slide" transparent onRequestClose={() => setSelectedFollowupDetail(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: '90%', width: '94%' }]}>
                {/* Header */}
                <View style={styles.modalHeader}>
                  <View>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={styles.modalTitle}>#{selectedFollowupDetail.followup_id}</Text>
                      <Badge
                        label={selectedFollowupDetail.status.toUpperCase()}
                        variant={selectedFollowupDetail.status === 'completed' ? 'success' : selectedFollowupDetail.status === 'due' ? 'danger' : 'primary'}
                      />
                    </View>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                      Follow-up Details
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedFollowupDetail(null)}>
                    <Ionicons name="close" size={22} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <ScrollView style={{ maxHeight: 480 }} showsVerticalScrollIndicator={false}>
                  {/* Section 1: Customer & Communication Card */}
                  <View style={[styles.clientNotesBox, { backgroundColor: '#F8F9FC', padding: 12, borderRadius: 8, marginVertical: 8 }]}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: themeTokens.colors.primaryDark, letterSpacing: 0.6 }}>
                      CUSTOMER IDENTITY
                    </Text>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: themeTokens.colors.textPrimary, marginTop: 2 }}>
                      {selectedFollowupDetail.customer_name || (selectedFollowupDetail as any).property_label || 'Contact'}
                    </Text>
                    <Text style={{ fontSize: 13, color: themeTokens.colors.textSecondary }}>
                      Phone: {selectedFollowupDetail.customer_phone || 'Not provided'}
                    </Text>
                    {selectedFollowupDetail.customer_phone ? (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                        <TouchableOpacity
                          style={[styles.contactPillBtn, { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 8, backgroundColor: '#EFF6FF', borderRadius: 6 }]}
                          onPress={() => Linking.openURL(`tel:${selectedFollowupDetail.customer_phone}`).catch(() => { })}
                        >
                          <Ionicons name="call" size={14} color={themeTokens.colors.primaryDark} />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: themeTokens.colors.primaryDark }}>Call Contact</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.contactPillBtn, { flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 8, backgroundColor: '#E4F3ED', borderRadius: 6 }]}
                          onPress={() => Linking.openURL(`https://wa.me/${(selectedFollowupDetail.customer_phone || '').replace(/\D/g, '')}`).catch(() => { })}
                        >
                          <Ionicons name="logo-whatsapp" size={14} color="#25D366" />
                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#03543F' }}>WhatsApp</Text>
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View>

                  {/* Section 2: Property or Enquiry Context */}
                  <View style={{ padding: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, marginBottom: 10 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: themeTokens.colors.textSecondary, letterSpacing: 0.6 }}>
                      {(selectedFollowupDetail as any).entity_type === 'property' ? 'INVENTORY PROPERTY CONTEXT' : 'ENQUIRY CONTEXT'}
                    </Text>
                    <Text style={{ fontSize: 13, fontWeight: '700', color: themeTokens.colors.primaryDark, marginTop: 2 }}>
                      {(selectedFollowupDetail as any).entity_type === 'property'
                        ? `Property Ref: ${(selectedFollowupDetail as any).property_id || '—'} • ${(selectedFollowupDetail as any).property_label || ''}`
                        : `Enquiry Ref: ${selectedFollowupDetail.enquiry_id || '—'}`}
                    </Text>
                    <Text style={{ fontSize: 12, color: themeTokens.colors.textPrimary, marginTop: 2 }}>
                      {(selectedFollowupDetail as any).entity_type === 'property' ? 'Configuration' : 'Requirement'}: {selectedFollowupDetail.enquiry_requirement || 'General'}
                    </Text>
                    <Text style={{ fontSize: 12, color: themeTokens.colors.textSecondary, marginTop: 4 }}>
                      Assigned Executive: <Text style={{ fontWeight: '700', color: themeTokens.colors.textPrimary }}>{selectedFollowupDetail.responsible_name || 'Staff'}</Text>
                    </Text>
                  </View>

                  {/* Section 3: This Follow-up's Agenda & Outcome */}
                  <View style={{ padding: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', borderRadius: 8, marginBottom: 12 }}>
                    <Text style={{ fontSize: 10, fontWeight: '800', color: themeTokens.colors.textSecondary, letterSpacing: 0.6 }}>
                      FOLLOW-UP SCHEDULE & NOTES
                    </Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
                      <Ionicons name="calendar-outline" size={14} color={themeTokens.colors.primaryDark} />
                      <Text style={{ fontSize: 13, fontWeight: '700', color: themeTokens.colors.textPrimary }}>
                        {formatDateTime(selectedFollowupDetail.scheduled_at)}
                      </Text>
                    </View>

                    <View style={{ marginTop: 8, padding: 8, backgroundColor: '#F9FAFB', borderRadius: 6 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: themeTokens.colors.textSecondary }}>AGENDA / OBJECTIVE:</Text>
                      <Text style={{ fontSize: 12, color: themeTokens.colors.textPrimary, marginTop: 2 }}>
                        {selectedFollowupDetail.notes || 'No specific agenda recorded.'}
                      </Text>
                    </View>

                    {selectedFollowupDetail.status === 'completed' && (
                      <View style={{ marginTop: 8, padding: 8, backgroundColor: '#DEF7EC', borderRadius: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#03543F' }}>COMPLETED OUTCOME:</Text>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#03543F', marginTop: 2 }}>
                          {selectedFollowupDetail.outcome || 'Completed'}
                        </Text>
                        {selectedFollowupDetail.remarks && (
                          <Text style={{ fontSize: 12, color: '#1E429F', marginTop: 4 }}>
                            Remarks: "{selectedFollowupDetail.remarks}"
                          </Text>
                        )}
                      </View>
                    )}

                    {selectedFollowupDetail.reschedule_reason && (
                      <View style={{ marginTop: 8, padding: 8, backgroundColor: '#FEF08A', borderRadius: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#854D0E' }}>RESCHEDULE REASON:</Text>
                        <Text style={{ fontSize: 12, color: '#854D0E', marginTop: 2 }}>
                          {selectedFollowupDetail.reschedule_reason}
                        </Text>
                      </View>
                    )}
                  </View>

                  {/* Section 4: Chronological History Trail for this Customer */}
                  <View style={{ marginBottom: 12 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: '800', color: themeTokens.colors.primaryDark, letterSpacing: 0.5 }}>
                        FOLLOW-UP HISTORY ({followupHistory.length})
                      </Text>
                      {loadingHistory && <ActivityIndicator size="small" color={themeTokens.colors.primaryDark} />}
                    </View>

                    {followupHistory.length === 0 ? (
                      <Text style={{ fontSize: 12, color: themeTokens.colors.textSecondary, fontStyle: 'italic', padding: 8 }}>
                        This is the first recorded follow-up.
                      </Text>
                    ) : (
                      followupHistory.map((h, idx) => {
                        const hDate = parseUtcDate(h.scheduled_at);
                        const isCurrent = h.followup_id === selectedFollowupDetail.followup_id;
                        return (
                          <View
                            key={h.id || h.followup_id}
                            style={{
                              padding: 10,
                              borderRadius: 8,
                              borderWidth: 1,
                              borderColor: isCurrent ? themeTokens.colors.primaryDark : '#E5E7EB',
                              backgroundColor: isCurrent ? '#EFF6FF' : '#FFFFFF',
                              marginBottom: 8,
                            }}
                          >
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                <Text style={{ fontSize: 12, fontWeight: '800', color: themeTokens.colors.textPrimary }}>
                                  Follow-up #{idx + 1} • {h.followup_id}
                                </Text>
                                {isCurrent && (
                                  <Text style={{ fontSize: 10, fontWeight: '700', color: themeTokens.colors.primaryDark, backgroundColor: '#FFFFFF', paddingHorizontal: 4, borderRadius: 4 }}>
                                    Viewing Now
                                  </Text>
                                )}
                              </View>
                              <Badge
                                label={h.status.toUpperCase()}
                                variant={h.status === 'completed' ? 'success' : 'primary'}
                              />
                            </View>
                            <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                              {hDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })} at {hDate.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })} • Executive: {h.responsible_name || 'Agent'}
                            </Text>
                            <Text style={{ fontSize: 12, color: themeTokens.colors.textPrimary, marginTop: 4 }}>
                              Notes: "{h.notes}"
                            </Text>
                            {h.outcome && (
                              <Text style={{ fontSize: 11, fontWeight: '600', color: '#03543F', marginTop: 2 }}>
                                Outcome: {h.outcome} {h.remarks ? `— "${h.remarks}"` : ''}
                              </Text>
                            )}
                          </View>
                        );
                      })
                    )}
                  </View>
                </ScrollView>

                {/* Action Bar Footer */}
                <View style={{ flexDirection: 'row', gap: 8, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E5E7EB' }}>
                  {selectedFollowupDetail.status !== 'completed' && selectedFollowupDetail.status !== 'cancelled' ? (
                    <>
                      <TouchableOpacity
                        style={[styles.primaryActionBtn, { flex: 1 }]}
                        onPress={() => {
                          setCompleteFollowupModalItem(selectedFollowupDetail);
                          setFollowupOutcome('Client Interested - Requested Callback');
                          setFollowupRemarks('');
                          setChainNextFollowup(false);
                        }}
                      >
                        <Ionicons name="checkmark" size={15} color="#FFFFFF" style={{ marginRight: 4 }} />
                        <Text style={styles.primaryActionBtnText}>Complete</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.secondaryActionBtn, { flex: 1 }]}
                        onPress={() => {
                          setRescheduleFollowupModalItem(selectedFollowupDetail);
                          setFollowupNewDate('');
                          setFollowupRescheduleReason('');
                        }}
                      >
                        <Ionicons name="calendar-outline" size={14} color={themeTokens.colors.primaryDark} style={{ marginRight: 4 }} />
                        <Text style={styles.secondaryActionBtnText}>Reschedule</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      style={[styles.primaryActionBtn, { flex: 1, paddingHorizontal: 10, justifyContent: 'center', backgroundColor: themeTokens.colors.primaryDark }]}
                      onPress={() => {
                        setShowAddNextTouchModal(true);
                        setNextTouchDate(new Date(Date.now() + 86400000).toISOString());
                        setNextTouchNotes('');
                      }}
                    >
                      <Text style={styles.primaryActionBtnText} numberOfLines={1}>Next Follow-up</Text>
                    </TouchableOpacity>
                  )}
                  <TouchableOpacity
                    style={[styles.secondaryActionBtn, { paddingHorizontal: 16, justifyContent: 'center' }]}
                    onPress={() => setSelectedFollowupDetail(null)}
                  >
                    <Text style={styles.secondaryActionBtnText} numberOfLines={1}>Close</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal: Schedule Additional Customer Touchpoint */}
      {showAddNextTouchModal && selectedFollowupDetail && (
        <Modal visible={true} animationType="fade" transparent onRequestClose={() => setShowAddNextTouchModal(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View>
                    <Text style={styles.modalTitle}>Schedule Next Follow-up</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                      For {selectedFollowupDetail.customer_name || (selectedFollowupDetail as any).property_label || 'Contact'} ({(selectedFollowupDetail as any).property_id || selectedFollowupDetail.enquiry_id || ''})
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => setShowAddNextTouchModal(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>

                <DateTimePickerField
                  label="Scheduled Date & Time"
                  value={nextTouchDate}
                  onChangeValue={setNextTouchDate}
                  placeholder="Pick appointment date & time..."
                  required
                />

                <Text style={styles.formLabel}>Follow-up Agenda & Instructions *</Text>
                <TextInput
                  style={[styles.formInput, { height: 70 }]}
                  multiline
                  placeholder="e.g. Follow up on counter-offer from owner, confirm site visit"
                  value={nextTouchNotes}
                  onChangeText={setNextTouchNotes}
                  placeholderTextColor={themeTokens.colors.textSecondary}
                />

                <View style={styles.modalFooter}>
                  <Button
                    label="Cancel"
                    variant="outline"
                    onPress={() => setShowAddNextTouchModal(false)}
                    style={{ flex: 1, marginRight: 8 }}
                  />
                  <Button
                    label={savingNextTouch ? 'Saving...' : 'Confirm Follow-up'}
                    variant="primary"
                    onPress={handleCreateNextTouch}
                    disabled={savingNextTouch}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}
      {/* Calendar Filter Modal */}
      <DateTimePickerModal
        visible={filterDateModalVisible}
        mode="date"
        title="Filter Schedule by Date"
        allowPast={true}
        minDate={null}
        value={filterDate || new Date().toISOString()}
        onConfirm={(d: Date) => {
          setFilterDate(formatLocalDate(d));
          setFilterDateModalVisible(false);
        }}
        onClose={() => setFilterDateModalVisible(false)}
      />

      {/* Full-Screen Add External Property (Exact Same Form as Inventory) */}
      {addExternalPropOpen && (
        <Modal visible={addExternalPropOpen} animationType="slide" transparent={false} onRequestClose={() => setAddExternalPropOpen(false)}>
          <InventoryScreen
            userRole={userRole}
            defaultIsExternal={true}
            lockPropertyVia={true}
            forceOpenAddModal={true}
            onCloseAddModal={() => setAddExternalPropOpen(false)}
            onPropertyCreated={(created) => {
              setPropertyId(created.property_id);
              setIsOtherProperty(false);
              setAddExternalPropOpen(false);
              showToast('External Property Selected', `#${created.property_id} added to External Inventory and selected for this visit.`, 'success');
            }}
          />
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: themeTokens.colors.appBackground,
  },
  header: {
    backgroundColor: themeTokens.colors.surface,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  subHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  kicker: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: themeTokens.colors.primaryDark,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: themeTokens.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  titleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  scheduleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: themeTokens.colors.primaryDark,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  scheduleBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  pickDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  pickDatePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  clearDatePill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  clearDatePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  dateRibbonContainer: {
    backgroundColor: '#FFFFFF',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  dateRibbonHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    paddingHorizontal: 14,
  },
  dateRibbonTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E293B',
    letterSpacing: 0.3,
  },
  activeFilterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  activeFilterBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#991B1B',
  },
  quickRibbonBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
  },
  quickRibbonBtnActive: {
    backgroundColor: '#1D4ED8',
  },
  quickRibbonBtnText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  quickRibbonBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  calendarPickerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 4.5,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  calendarPickerBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
    marginLeft: 3,
  },
  dateRibbonScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingVertical: 2,
    paddingHorizontal: 14,
  },
  dateRibbonCard: {
    width: 42,
    paddingVertical: 5,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  dateRibbonCardSelected: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  dateRibbonCardToday: {
    borderColor: '#1D4ED8',
    borderWidth: 1.5,
    backgroundColor: '#EFF6FF',
  },
  dateRibbonCardTodayGreen: {
    borderColor: '#1D4ED8',
    borderWidth: 1.5,
    backgroundColor: '#EFF6FF',
  },
  dateRibbonDayName: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#64748B',
    letterSpacing: 0.4,
  },
  dateRibbonTextTodayGreen: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
  dateRibbonDayNum: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#0F172A',
    marginVertical: 0.5,
  },
  dateRibbonNumTodayGreen: {
    color: '#1D4ED8',
    fontWeight: '900',
  },
  dateRibbonMonth: {
    fontSize: 9.5,
    fontWeight: '600',
    color: '#64748B',
  },
  dateRibbonTextSelected: {
    color: '#FFFFFF',
  },
  todayIndicatorDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#1D4ED8',
    marginTop: 3,
  },
  todayGreenDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: '#16A34A',
    marginTop: 3,
  },
  visitScheduleUnderDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#2563EB',
    marginTop: 3,
  },
  blankDotPlaceholder: {
    width: 4,
    height: 4,
    marginTop: 3,
  },
  tabBarWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingTop: 10,
    paddingBottom: 12,
  },
  segmentedTabBarScroll: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
  },
  segmentedTabBar: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    padding: 4,
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 6,
    borderRadius: 10,
    gap: 4,
  },
  segmentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  segmentBtnActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  segmentBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  segmentBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  assignedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
    marginLeft: 'auto',
  },
  rescheduleNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF3C7',
    padding: 8,
    borderRadius: 6,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  rescheduleNoticeText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#92400E',
    flex: 1,
  },
  completedOutcomeBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F8FAFC',
    padding: 8,
    borderRadius: 6,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#1D4ED8',
  },
  completedOutcomeDealBox: {
    backgroundColor: '#DCFCE7',
    borderLeftColor: '#16A34A',
  },
  completedOutcomeTitle: {
    fontSize: 11.5,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  completedOutcomeRemarks: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  filterBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
    backgroundColor: themeTokens.colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
  },
  tabChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 18,
    backgroundColor: themeTokens.colors.softSurface,
  },
  tabChipActive: {
    backgroundColor: themeTokens.colors.primaryDark,
  },
  tabChipDate: {
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    flexDirection: 'row',
    alignItems: 'center',
  },
  tabChipDateActive: {
    backgroundColor: themeTokens.colors.primaryDark,
    flexDirection: 'row',
    alignItems: 'center',
  },
  activeDateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#C7D2FE',
  },
  activeDateBannerText: {
    fontSize: 12,
    color: '#1D4ED8',
  },
  clearDateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  clearDateBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  callbackCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  callbackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  callbackPillText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  callbackIdText: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  callbackScheduledRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#1D4ED8',
  },
  callbackScheduledText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#334155',
  },
  customerInfoBlock: {
    marginBottom: 8,
  },
  clientAvatarPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EBEBF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  directContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  directCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#10B981',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  directCallBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  directWaBtn: {
    backgroundColor: '#25D366',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callbackReasonBox: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 8,
    borderLeftWidth: 3,
    borderLeftColor: '#F59E0B',
  },
  callbackReasonLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#92400E',
    letterSpacing: 0.4,
  },
  callbackReasonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#78350F',
    marginTop: 2,
  },
  tabText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  tabTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 110,
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    fontSize: 13,
    color: themeTokens.colors.textSecondary,
    marginTop: 10,
  },
  sectionBlock: {
    marginBottom: 20,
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
    flex: 1,
    marginRight: 8,
  },
  sectionMeta: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  emptyCard: {
    padding: 20,
    borderRadius: 10,
    backgroundColor: themeTokens.colors.surface,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    alignItems: 'center',
  },
  emptyCardText: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
  },
  claimCard: {
    backgroundColor: themeTokens.colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 14,
    marginBottom: 12,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  claimNoticeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  claimNoticeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#B45309',
    letterSpacing: 0.6,
  },
  priorityPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  priorityPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
  },
  claimDetailsRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  propertyIconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: themeTokens.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimPropMeta: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  claimClientName: {
    fontSize: 14,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginTop: 1,
  },
  claimReqText: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  claimFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: themeTokens.colors.border,
    paddingTop: 10,
  },
  claimRuleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
  },
  claimRuleText: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
  },
  claimActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: themeTokens.colors.primaryDark,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 8,
  },
  claimActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  visitCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 14,
    marginBottom: 12,
  },
  visitHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  timePill: {
    backgroundColor: themeTokens.colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  timePillText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  assignedText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginLeft: 'auto',
  },
  propertyInfoRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  propertyThumbBox: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: themeTokens.colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  propertyCodeTitle: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
  customerName: {
    fontSize: 14,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
    marginTop: 1,
  },
  customerPhone: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 1,
  },
  clientNotesBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: themeTokens.colors.softSurface,
    padding: 8,
    borderRadius: 6,
    marginBottom: 12,
  },
  clientNotesText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    flex: 1,
  },
  actionBtnRow: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: themeTokens.colors.border,
    paddingTop: 10,
  },
  primaryActionBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeTokens.colors.primaryDark,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  primaryActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  secondaryActionBtn: {
    flex: 1,
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: themeTokens.colors.softSurface,
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  secondaryActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
    flexShrink: 1,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    backgroundColor: themeTokens.colors.surface,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 480,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: themeTokens.colors.border,
    paddingBottom: 8,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  formLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.textSecondary,
    marginTop: 8,
    marginBottom: 4,
  },
  formInput: {
    borderWidth: 1,
    borderColor: themeTokens.colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
    backgroundColor: themeTokens.colors.surface,
  },
  modalFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 16,
  },
  overdueBadge: {
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  overdueBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9B1C1C',
  },
  contactPillBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalPropSummaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    padding: 10,
    borderRadius: 8,
    marginVertical: 10,
  },
  modalPropSummaryText: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
    flex: 1,
  },
  outcomeChipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginVertical: 8,
  },
  outcomeChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  outcomeChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  dualSyncNoticeBox: {
    flexDirection: 'row',
    backgroundColor: '#ECFDF5',
    padding: 10,
    borderRadius: 8,
    marginVertical: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  dualSyncNoticeTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#065F46',
  },
  dualSyncNoticeBody: {
    fontSize: 11,
    color: '#047857',
    marginTop: 2,
    lineHeight: 15,
  },
  reasonChipsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginVertical: 8,
  },
  reasonChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
  },
  reasonChipActive: {
    backgroundColor: '#EEF2FF',
    borderColor: themeTokens.colors.primaryDark,
  },
  reasonChipText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  reasonChipTextActive: {
    color: themeTokens.colors.primaryDark,
    fontWeight: '700',
  },
});
