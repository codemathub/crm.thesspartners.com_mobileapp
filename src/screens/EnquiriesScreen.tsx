import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Modal,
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
import { EmptyState } from '../components/ui/EmptyState';
import {
  mobileApi,
  MobileEnquiry,
  MobileCustomer,
  MobilePropertyMatchItem,
  MobileSociety,
  AutocompleteSuggestion,
  validateMobileNumber,
  onDataMutated,
} from '../services/api';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { DuplicateCheckModal } from '../components/DuplicateCheckModal';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { formatDateTime } from '../utils/dateUtils';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';

const safeLocale = (val: any): string => {
  if (val === null || val === undefined || isNaN(Number(val))) return '0';
  return Number(val).toLocaleString('en-IN');
};

interface EnquiriesScreenProps {
  onAddEnquiry?: () => void;
  onSelectEnquiry?: (enquiryId: string, propertyId?: string) => void;
  initialAction?: string;
  onActionHandled?: () => void;
  targetCustomerId?: string;
  onClearTargetCustomerId?: () => void;
  targetEnquiryId?: string;
  targetEnquiryTab?: 'requirements' | 'visits' | 'meetings' | 'notes' | 'timeline';
  onClearTargetEnquiryId?: () => void;
  userRole?: string;
  currentUserId?: string;
  onOpenMeetings?: () => void;
}

export const EnquiriesScreen: React.FC<EnquiriesScreenProps> = ({
  onAddEnquiry,
  onSelectEnquiry,
  initialAction,
  onActionHandled,
  targetCustomerId,
  onClearTargetCustomerId,
  targetEnquiryId,
  targetEnquiryTab,
  onClearTargetEnquiryId,
  userRole,
  currentUserId,
  onOpenMeetings,
}) => {
  const canCreateEnquiry = ['super_admin', 'admin'].includes((userRole || '').toLowerCase());
  const [enquiries, setEnquiries] = useState<MobileEnquiry[]>([]);
  const [customers, setCustomers] = useState<MobileCustomer[]>([]);
  const [societies, setSocieties] = useState<MobileSociety[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeChip, setActiveChip] = useState<'All' | 'NewAssigned' | 'Unclaimed' | 'Closed' | 'Aborted'>('All');

  // Live Autocomplete Suggestions
  const [liveSuggestions, setLiveSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [isSearchSuggestionsOpen, setIsSearchSuggestionsOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchDebounceRef = useRef<any>(null);

  // Customer 360 Full Screen & Duplicate Checker State
  const [customer360Id, setCustomer360Id] = useState<string | null>(null);
  const [pendingDetailTab, setPendingDetailTab] = useState<'requirements' | 'visits' | 'meetings' | 'notes' | 'timeline' | undefined>(undefined);
  const [duplicateModalVisible, setDuplicateModalVisible] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<(MobileCustomer & { enquiriesList: MobileEnquiry[] }) | null>(null);
  const [selectedEnquiry, setSelectedEnquiry] = useState<MobileEnquiry | null>(null);
  const [enquiryTimeline, setEnquiryTimeline] = useState<any[]>([]);
  const [loadingTimeline, setLoadingTimeline] = useState(false);
  const [timelineNote, setTimelineNote] = useState('');
  const [savingTimelineNote, setSavingTimelineNote] = useState(false);
  const [closeDealVisible, setCloseDealVisible] = useState(false);
  const [dealPropId, setDealPropId] = useState('');
  const [dealPrice, setDealPrice] = useState('');
  const [dealOwnerAsk, setDealOwnerAsk] = useState('');
  const [dealCustomerSays, setDealCustomerSays] = useState('');
  const [dealRemarks, setDealRemarks] = useState('');
  const [dealConversionType, setDealConversionType] = useState<'direct_property' | 'broker_outer'>('direct_property');
  const [dealTokenAmount, setDealTokenAmount] = useState('');
  const [dealTokenReceived, setDealTokenReceived] = useState(false);
  const [dealTokenReceiptShared, setDealTokenReceiptShared] = useState(false);
  const [savingDeal, setSavingDeal] = useState(false);
  const [meetingModalVisible, setMeetingModalVisible] = useState(false);
  const [enqMeetings, setEnqMeetings] = useState<any[]>([]);
  const [meetingPropId, setMeetingPropId] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [abortVisible, setAbortVisible] = useState(false);
  const [abortReason, setAbortReason] = useState('');
  const [savingAbort, setSavingAbort] = useState(false);

  // Filter & Sort State (matching InventoryScreen parity)
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [filterBhkList, setFilterBhkList] = useState<string[]>([]);
  const [filterPriceRanges, setFilterPriceRanges] = useState<string[]>([]);
  const [filterTransactions, setFilterTransactions] = useState<string[]>([]);
  const [filterFurnishings, setFilterFurnishings] = useState<string[]>([]);
  const [filterPriorities, setFilterPriorities] = useState<string[]>([]);
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'name_asc' | 'name_desc' | 'enquiries_desc' | 'oldest'>('newest');

  // Add Customer / Enquiry Modal State
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [societyModalVisible, setSocietyModalVisible] = useState(false);
  const [societySearch, setSocietySearch] = useState('');
  const [masterLocations, setMasterLocations] = useState<any[]>([]);
  const [locationModalVisible, setLocationModalVisible] = useState(false);
  const [locationSearch, setLocationSearch] = useState('');
  const [preferredLocOther, setPreferredLocOther] = useState('');
  const [preferredSocietyOther, setPreferredSocietyOther] = useState('');
  const [selectedConfigurations, setSelectedConfigurations] = useState<string[]>([]);
  const [selectedFurnishings, setSelectedFurnishings] = useState<string[]>(['Semi-Furnished']);
  const [executivesList, setExecutivesList] = useState<any[]>([]);
  const [assignExecId, setAssignExecId] = useState<string>('');
  const [execSearchQuery, setExecSearchQuery] = useState('');
  const [visitStatsByEnq, setVisitStatsByEnq] = useState<Record<string, { total: number; completed: number; active: number }>>({});
  const [meetingStatsByEnq, setMeetingStatsByEnq] = useState<Record<string, { total: number; completed: number; active: number }>>({});
  const [followupEnqIds, setFollowupEnqIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (canCreateEnquiry) {
      mobileApi.getUsers().then((r: any) => {
        const list = (r?.items || r || []).filter((u: any) => ['executive', 'admin'].includes(u.role) && u.account_status === 'active');
        setExecutivesList(list);
      }).catch(() => { });
    }
  }, [canCreateEnquiry]);

  useEffect(() => {
    if (initialAction === 'new' || initialAction === 'ADD_ENQUIRY') {
      setAddModalVisible(true);
      if (onActionHandled) onActionHandled();
    }
  }, [initialAction]);

  useEffect(() => {
    if (targetCustomerId) {
      setCustomer360Id(targetCustomerId);
    }
  }, [targetCustomerId]);

  useEffect(() => {
    if (targetEnquiryId) {
      setPendingDetailTab(targetEnquiryTab);
      setCustomer360Id(targetEnquiryId);
      if (onClearTargetEnquiryId) onClearTargetEnquiryId();
    }
  }, [targetEnquiryId]);

  // Customer Fields
  const [custName, setCustName] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [custAltPhone, setCustAltPhone] = useState('');
  const [custWaPhone, setCustWaPhone] = useState('');
  const [customerType, setCustomerType] = useState<'tenant' | 'buyer' | 'agent'>('tenant');
  const [custPriority, setCustPriority] = useState<'immediate' | 'urgent' | 'flexible'>('urgent');
  const [leadSource, setLeadSource] = useState('Phone Call');
  const [referralSource, setReferralSource] = useState('');
  const [leadSourceOtherName, setLeadSourceOtherName] = useState('');
  const [leadSourceOtherPhone, setLeadSourceOtherPhone] = useState('');
  const [leadSourceOtherDetails, setLeadSourceOtherDetails] = useState('');
  const [furnishing, setFurnishing] = useState<'Semi' | 'Fully' | 'Raw'>('Semi');

  // Enquiry Fields (Zero hardcoded values, real live user input)
  const [transactionType, setTransactionType] = useState<'rent' | 'sale'>('rent');
  const [lookingFor, setLookingFor] = useState('');
  const [preferredSocietyId, setPreferredSocietyId] = useState('OTHER');
  const [preferredSocietyName, setPreferredSocietyName] = useState('Other');
  const [preferredLoc, setPreferredLoc] = useState('');
  const [preferredLocTags, setPreferredLocTags] = useState<string[]>([]);
  const [customAreaTagInput, setCustomAreaTagInput] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [tenantPreference, setTenantPreference] = useState('Family');
  const [expectedMoveInDate, setExpectedMoveInDate] = useState('');
  const [enqNotes, setEnqNotes] = useState('');
  const [savingEnq, setSavingEnq] = useState(false);

  // Duplicate phone state (Stitch Image 6)
  const [duplicateWarning, setDuplicateWarning] = useState<any | null>(null);
  const [sharedReason, setSharedReason] = useState('');
  const [forceSeparateProfile, setForceSeparateProfile] = useState(false);

  // Matches Modal State (Stitch Image 4)
  const [matchesModalVisible, setMatchesModalVisible] = useState(false);
  const [matchingEnquiry, setMatchingEnquiry] = useState<MobileEnquiry | null>(null);
  const [matchesList, setMatchesList] = useState<MobilePropertyMatchItem[]>([]);
  const [loadingMatches, setLoadingMatches] = useState(false);

  const openMatchesModal = async (enquiry: MobileEnquiry) => {
    setMatchingEnquiry(enquiry);
    setMatchesModalVisible(true);
    setLoadingMatches(true);
    setMatchesList([]);
    try {
      const res = await mobileApi.getEnquiryMatches(enquiry.enquiry_id);
      setMatchesList(res.matches || []);
    } catch (err: any) {
      showToast('Match Engine Error', err.message || 'Could not fetch matching properties.', 'error');
    } finally {
      setLoadingMatches(false);
    }
  };

  const handleSearchTextChange = (text: string) => {
    setSearchQuery(text);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (text.trim().length >= 1) {
      setSearchLoading(true);
      searchDebounceRef.current = setTimeout(async () => {
        try {
          const res = await mobileApi.getSuggestions(text.trim(), 'enquiry', 6);
          setLiveSuggestions(res.suggestions || []);
          setIsSearchSuggestionsOpen((res.suggestions || []).length > 0);
        } catch {
          setLiveSuggestions([]);
        } finally {
          setSearchLoading(false);
        }
        fetchDirectoryWithQuery(text.trim());
      }, 250);
    } else {
      setLiveSuggestions([]);
      setIsSearchSuggestionsOpen(false);
      setSearchLoading(false);
      searchDebounceRef.current = setTimeout(() => {
        fetchDirectoryWithQuery('');
      }, 250);
    }
  };

  const fetchDirectoryWithQuery = async (queryText?: string) => {
    try {
      const q = queryText !== undefined ? queryText : searchQuery;
      const [enqRes, custRes, socRes, locRes, visitsRes, meetingsRes, followupsRes] = await Promise.all([
        mobileApi.getEnquiries(q.trim() || undefined, undefined, false),
        mobileApi.getCustomers(q.trim() || undefined),
        mobileApi.getSocieties(),
        mobileApi.getMasterData('location').catch(() => []),
        mobileApi.getVisits({ status: 'all' }).catch(() => ({ items: [] })),
        mobileApi.getMeetings({ status: 'all' }).catch(() => ({ items: [] })),
        mobileApi.getFollowUps({ range: 'all', entity_type: 'enquiry' }).catch(() => ({ items: [] })),
      ]);
      const restoredAtByEnq: Record<string, number> = {};
      (enqRes.items || []).forEach((e: any) => {
        const eid = String(e.enquiry_id || '').trim();
        if (eid && e.restored_at) {
          const ts = new Date(e.restored_at).getTime();
          if (!isNaN(ts)) restoredAtByEnq[eid] = ts;
        }
      });
      const isAfterRestore = (eid: string, item: any) => {
        const rTs = restoredAtByEnq[eid];
        if (!rTs) return true;
        const itemTs = new Date(item?.created_at || item?.scheduled_at || 0).getTime();
        return !isNaN(itemTs) && itemTs >= rTs;
      };
      const fuIds = new Set<string>();
      (followupsRes?.items || []).forEach((f: any) => {
        const eid = String(f.enquiry_id || f.entity_id || '').trim();
        if (eid && isAfterRestore(eid, f)) fuIds.add(eid);
      });
      setFollowupEnqIds(fuIds);
      const vMap: Record<string, { total: number; completed: number; active: number }> = {};
      (visitsRes?.items || []).forEach((v: any) => {
        const eid = String(v.enquiry_id || '').trim();
        if (!eid || !isAfterRestore(eid, v)) return;
        const st = String(v.status || '').toLowerCase();
        if (st === 'cancelled') return;
        if (!vMap[eid]) vMap[eid] = { total: 0, completed: 0, active: 0 };
        vMap[eid].total += 1;
        if (st === 'completed') vMap[eid].completed += 1;
        else if (['scheduled', 'confirmed', 'rescheduled', 'claimed'].includes(st)) vMap[eid].active += 1;
      });
      const mMap: Record<string, { total: number; completed: number; active: number }> = {};
      (meetingsRes?.items || []).forEach((m: any) => {
        const eid = String(m.enquiry_id || '').trim();
        if (!eid || !isAfterRestore(eid, m)) return;
        const st = String(m.status || '').toLowerCase();
        if (st === 'cancelled') return;
        if (!mMap[eid]) mMap[eid] = { total: 0, completed: 0, active: 0 };
        mMap[eid].total += 1;
        if (['deal_closed', 'completed', 'unsuccessful'].includes(st)) mMap[eid].completed += 1;
        else if (['scheduled', 'rescheduled', 'meeting_followup'].includes(st)) mMap[eid].active += 1;
      });
      setVisitStatsByEnq(vMap);
      setMeetingStatsByEnq(mMap);
      setEnquiries(enqRes.items || []);
      setCustomers(custRes.items || []);
      setSocieties(socRes);
      setMasterLocations(Array.isArray(locRes) ? locRes : []);
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleSelectEnquiryItem = async (enq: MobileEnquiry) => {
    setCustomer360Id(enq.enquiry_id);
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
    } catch (err: any) {
      showToast('Error', err.message || 'Could not save follow-up note.', 'error');
    } finally {
      setSavingTimelineNote(false);
    }
  };

  const handleConfirmCloseDeal = async () => {
    if (!selectedEnquiry) return;
    if (!dealPropId.trim()) {
      showToast('Required', 'Please enter the Property ID being closed.', 'error');
      return;
    }
    setSavingDeal(true);
    try {
      await mobileApi.closeEnquiryDeal(selectedEnquiry.enquiry_id, {
        property_id: dealPropId.trim().toUpperCase(),
        conversion_type: dealConversionType,
        deal_amount: dealPrice ? Number(dealPrice) : undefined,
        owner_ask: dealOwnerAsk ? Number(dealOwnerAsk) : undefined,
        customer_says: dealCustomerSays.trim() || undefined,
        final_price: dealPrice ? Number(dealPrice) : undefined,
        token_amount: dealTokenAmount ? Number(dealTokenAmount) : undefined,
        token_checklist: {
          token_received: dealTokenReceived,
          token_receipt_shared: dealTokenReceiptShared,
        },
        final_remarks: dealRemarks.trim() || undefined,
      });
      Alert.alert('Moved to Closing Deals!', `Enquiry ${selectedEnquiry.enquiry_id} moved to Closing Deals and Property ${dealPropId.trim().toUpperCase()} updated.`);
      setCloseDealVisible(false);
      setSelectedEnquiry(null);
      setDealPropId('');
      setDealPrice('');
      setDealRemarks('');
      fetchDirectory();
    } catch (err: any) {
      showToast('Close Deal Failed', err.message || 'Could not close deal.', 'error');
    } finally {
      setSavingDeal(false);
    }
  };

  const handleConfirmAbort = async () => {
    if (!selectedEnquiry) return;
    if (!abortReason.trim()) {
      showToast('Required', 'Please provide a reason for aborting this enquiry.', 'error');
      return;
    }
    setSavingAbort(true);
    try {
      await mobileApi.abortEnquiry(selectedEnquiry.enquiry_id, {
        reason: abortReason.trim(),
      });
      Alert.alert('Lead Dropped', `Enquiry ${selectedEnquiry.enquiry_id} has been dropped.`);
      setAbortVisible(false);
      setSelectedEnquiry(null);
      setAbortReason('');
      fetchDirectory();
    } catch (err: any) {
      showToast('Drop Failed', err.message || 'Could not drop enquiry.', 'error');
    } finally {
      setSavingAbort(false);
    }
  };

  const fetchDirectory = () => fetchDirectoryWithQuery();
  const fetchDirectoryRef = useRef(fetchDirectory);
  fetchDirectoryRef.current = fetchDirectory;

  useEffect(() => {
    fetchDirectory();
  }, [activeChip]);

  useEffect(() => {
    const unsubMutation = onDataMutated(() => {
      fetchDirectoryRef.current();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchDirectoryRef.current();
    });
    const timer = setInterval(() => {
      fetchDirectoryRef.current();
    }, 5000);
    return () => {
      unsubMutation();
      sub.remove();
      clearInterval(timer);
    };
  }, [activeChip]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDirectory();
  };

  const handlePhoneBlur = async () => {
    if (!custPhone.trim() || custPhone.trim().length < 8) return;
    try {
      const res = await mobileApi.checkEnquiryPhone(custPhone.trim());
      if (res.has_existing && res.matches.length > 0) {
        setDuplicateWarning({ ...res.matches[0], active_count: res.active_count, total_count: res.total_count });
      } else {
        setDuplicateWarning(null);
      }
    } catch {
      // ignore
    }
  };

  const handleCreateCustomerEnquiry = async () => {
    const cleanCustName = custName.trim();
    const cleanCustPhone = custPhone.trim();

    if (!cleanCustName || cleanCustName.length < 2) {
      showToast('Required Field', 'Customer Name is compulsory (min 2 characters).', 'error');
      return;
    }

    const phoneVal = validateMobileNumber(cleanCustPhone, 'Customer Mobile Number');
    if (!phoneVal.valid) {
      showToast('Compulsory Mobile Number', phoneVal.error, 'error');
      return;
    }

    if (custAltPhone.trim()) {
      const altVal = validateMobileNumber(custAltPhone.trim(), 'Alternate Phone');
      if (!altVal.valid) {
        showToast('Invalid Alternate Phone', altVal.error, 'error');
        return;
      }
    }

    setSavingEnq(true);
    try {
      const finalLeadSource = leadSource === 'Reference' && referralSource.trim()
        ? `Reference (${referralSource.trim()})`
        : leadSource;

      let finalEnqNotes = enqNotes.trim();
      if (expectedMoveInDate) {
        const moveInStr = new Date(expectedMoveInDate).toLocaleDateString('en-IN', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        });
        finalEnqNotes = finalEnqNotes ? `${finalEnqNotes} | Target Move-in: ${moveInStr}` : `Target Move-in: ${moveInStr}`;
      }

      const finalLocList = Array.from(
        new Set([
          ...preferredLocTags.map((t) => t.trim()).filter(Boolean),
          ...(preferredLoc && preferredLoc !== 'Other' ? [preferredLoc.trim()] : []),
          ...(preferredLocOther.trim() ? [preferredLocOther.trim()] : []),
        ])
      );
      const finalLoc = finalLocList[0] || '';
      const finalSoc = preferredSocietyId === 'OTHER'
        ? (preferredSocietyOther.trim() || 'Other')
        : preferredSocietyName;
      const finalLookingFor = selectedConfigurations.length > 0
        ? selectedConfigurations.join(', ')
        : lookingFor.trim();
      if (!finalLookingFor) {
        setSavingEnq(false);
        showToast('Configuration Required', 'Please select at least one BHK / configuration or enter what the client is looking for.', 'error');
        return;
      }
      const finalFurnishing = selectedFurnishings.length > 0
        ? selectedFurnishings[0]
        : furnishing;

      if (preferredSocietyId === 'OTHER' && preferredSocietyOther.trim()) {
        try {
          await mobileApi.createSociety(preferredSocietyOther.trim(), finalLoc || undefined);
        } catch {}
        try {
          const refreshedSocs = await mobileApi.getSocieties();
          setSocieties(Array.isArray(refreshedSocs) ? refreshedSocs : ((refreshedSocs as any)?.items || []));
        } catch {}
      }
      const knownLocSet = new Set(masterLocations.map((m: any) => String(m.value || '').trim().toLowerCase()));
      for (const tag of finalLocList) {
        if (!knownLocSet.has(tag.toLowerCase())) {
          try {
            await mobileApi.createMasterDataOption('location', tag);
          } catch {}
        }
      }
      if (finalLocList.length > 0) {
        try {
          const refreshedLocs = await mobileApi.getMasterData('location');
          if (Array.isArray(refreshedLocs)) setMasterLocations(refreshedLocs);
        } catch {}
      }

      // Create standalone enquiry with direct contact & requirement fields
      const createdEnq = await mobileApi.createEnquiry({
        customer_name: cleanCustName,
        customer_phone: cleanCustPhone,
        alternate_phone: custAltPhone.trim() || undefined,
        whatsapp_phone: custWaPhone.trim() || undefined,
        customer_type: customerType === 'buyer' ? 'buyer' : 'tenant',
        transaction_type: transactionType,
        looking_for: finalLookingFor,
        configurations: selectedConfigurations.length > 0 ? selectedConfigurations : (lookingFor.trim() ? [lookingFor.trim()] : []),
        budget_min: budgetMin ? parseFloat(budgetMin) : 0,
        budget_max: budgetMax ? parseFloat(budgetMax) : 0,
        preferred_locations: finalLocList.length > 0 ? finalLocList : undefined,
        preferred_societies: finalSoc ? [finalSoc] : undefined,
        tenant_type: tenantPreference,
        furnishing: finalFurnishing,
        furnishing_preferences: selectedFurnishings.length > 0 ? selectedFurnishings : [furnishing],
        move_in_date: expectedMoveInDate || undefined,
        move_in_by: expectedMoveInDate.trim() || undefined,
        priority: custPriority,
        lead_source: finalLeadSource,
        lead_source_other: leadSource === 'Reference' ? {
          reference_by: referralSource.trim() || undefined,
          name: leadSourceOtherName.trim() || undefined,
          phone: leadSourceOtherPhone.trim() || undefined,
          details: leadSourceOtherDetails.trim() || undefined,
        } as any : undefined,
        responsible_employee_id: assignExecId || undefined,
        notes: finalEnqNotes || undefined,
      });

      if (canCreateEnquiry && assignExecId && createdEnq?.enquiry_id) {
        try {
          await mobileApi.reassignEnquiry(createdEnq.enquiry_id, assignExecId);
        } catch { }
      }

      showToast('Success', `Enquiry #${createdEnq.enquiry_id} registered successfully.`, 'success');
      setAddModalVisible(false);
      setAssignExecId('');
      setCustName('');
      setCustPhone('');
      setCustAltPhone('');
      setCustWaPhone('');
      setLookingFor('');
      setSelectedConfigurations([]);
      setSelectedFurnishings([]);
      setPreferredSocietyId('OTHER');
      setPreferredSocietyName('Other');
      setPreferredSocietyOther('');
      setPreferredLoc('');
      setPreferredLocOther('');
      setPreferredLocTags([]);
      setCustomAreaTagInput('');
      setBudgetMin('');
      setBudgetMax('');
      setTenantPreference('Family');
      setExpectedMoveInDate('');
      setEnqNotes('');
      setLeadSource('Phone Call');
      setReferralSource('');
      setLeadSourceOtherName('');
      setLeadSourceOtherPhone('');
      setLeadSourceOtherDetails('');
      setDuplicateWarning(null);
      setSharedReason('');
      setForceSeparateProfile(false);
      fetchDirectory();
    } catch (err: any) {
      showToast('Registration Failed', err.message || 'Could not create enquiry.', 'error');
    } finally {
      setSavingEnq(false);
    }
  };

  // Group enquiries by customer and apply multi-select filters + sort
  const activeFilterCount =
    filterBhkList.length +
    filterPriceRanges.length +
    filterTransactions.length +
    filterFurnishings.length +
    filterPriorities.length;

  const DEAL_CLOSED_STATUSES = ['closing', 'closing_initiated', 'deal_closed', 'fulfilled'];
  const DEAL_ABORTED_STATUSES = ['aborted', 'not_interested', 'cancelled', 'archived', 'lost'];
  const CLOSED_STATUSES = [...DEAL_CLOSED_STATUSES, ...DEAL_ABORTED_STATUSES];
  const isDealClosedStatus = (st?: string) => DEAL_CLOSED_STATUSES.includes(String(st || '').toLowerCase());
  const isDealAbortedStatus = (st?: string) => DEAL_ABORTED_STATUSES.includes(String(st || '').toLowerCase());
  const isClosedStatus = (st?: string) => CLOSED_STATUSES.includes(String(st || '').toLowerCase());

  const activePhoneCounts = enquiries.reduce((acc: Record<string, number>, e: any) => {
    if (!isClosedStatus(e.status)) {
      const p = String(e.customer_phone_normalized || e.customer_phone || '').replace(/\D/g, '').slice(-10);
      if (p) acc[p] = (acc[p] || 0) + 1;
    }
    return acc;
  }, {});

  const myUserId = String(currentUserId || '').trim();
  const isUntouchedNew = (e: any) => {
    if (isClosedStatus(e.status)) return false;
    const st = String(e.status || 'new').toLowerCase();
    const eid = String(e.enquiry_id || '').trim();
    const hasVisitOrMeeting = (visitStatsByEnq[eid]?.total || 0) > 0 || (meetingStatsByEnq[eid]?.total || 0) > 0 || followupEnqIds.has(eid) || Boolean(e.has_active_meeting);
    return st === 'new' && !hasVisitOrMeeting;
  };
  const isClaimedOrAssigned = (e: any) =>
    Boolean(e.claimed_by) || Boolean(e.assigned_to) || Boolean(e.responsible_employee_id);
  const isAssignedToMe = (e: any) => {
    const owners = [e.claimed_by, e.assigned_to, e.responsible_employee_id]
      .map((x: any) => String(x || '').trim())
      .filter(Boolean);
    return myUserId ? owners.includes(myUserId) : owners.length > 0;
  };
  const isNewAssignedEnq = (e: any) => isClaimedOrAssigned(e) && isAssignedToMe(e) && isUntouchedNew(e);
  const unclaimedCount = enquiries.filter((e: any) => !isClosedStatus(e.status) && !isClaimedOrAssigned(e)).length;
  const newAssignedCount = enquiries.filter(isNewAssignedEnq).length;
  const activeCustomerCount = enquiries.filter((e: any) => !isClosedStatus(e.status) && isClaimedOrAssigned(e) && !isUntouchedNew(e)).length;
  const dealClosedCount = enquiries.filter((e: any) => isDealClosedStatus(e.status)).length;
  const dealAbortedCount = enquiries.filter((e: any) => isDealAbortedStatus(e.status)).length;

  const groupedCustomers = enquiries
    .filter((e: any) => {
      if (activeChip === 'Closed') {
        if (!isDealClosedStatus(e.status)) return false;
      } else if (activeChip === 'Aborted') {
        if (!isDealAbortedStatus(e.status)) return false;
      } else if (activeChip === 'Unclaimed') {
        if (isClosedStatus(e.status) || isClaimedOrAssigned(e)) return false;
      } else if (activeChip === 'NewAssigned') {
        if (!isNewAssignedEnq(e)) return false;
      } else {
        // 'All' (In Progress — claimed/assigned AND touched; unclaimed stays in New until claimed)
        if (isClosedStatus(e.status) || !isClaimedOrAssigned(e) || isUntouchedNew(e)) return false;
      }

      if (filterBhkList.length > 0) {
        const lf = (e.looking_for || '').toLowerCase();
        const cfgs: string[] = Array.isArray(e.configurations) ? e.configurations.map((x: string) => x.toLowerCase()) : [];
        const matchBhk = filterBhkList.some((b) => lf.includes(b.toLowerCase()) || cfgs.some((cf) => cf.includes(b.toLowerCase())));
        if (!matchBhk) return false;
      }
      if (filterPriceRanges.length > 0) {
        const bMin = Number(e.budget_min || 0);
        const bMax = Number(e.budget_max || bMin || 0);
        const matchPrice = filterPriceRanges.some((pr) => {
          if (pr === 'under_25k') return bMin < 25000;
          if (pr === '25k_50k') return bMax >= 25000 && bMin <= 50000;
          if (pr === '50k_1l') return bMax > 50000 && bMin <= 100000;
          if (pr === 'above_1l') return bMax > 100000;
          return true;
        });
        if (!matchPrice) return false;
      }
      if (filterTransactions.length > 0) {
        const tt = (e.transaction_type || 'rent').toLowerCase();
        if (!filterTransactions.includes(tt)) return false;
      }
      if (filterFurnishings.length > 0) {
        const normFurn = (v: string) => {
          const s = String(v || '').toLowerCase().replace(/[-_\s]+/g, '');
          if (s === 'furnished' || s === 'fullyfurnished') return 'fullyfurnished';
          if (s === 'semifurnished' || s === 'semi') return 'semifurnished';
          return s;
        };
        const furnPrefs: string[] = [
          ...(Array.isArray(e.furnishing_preferences) ? e.furnishing_preferences : []),
          ...(Array.isArray(e.furnishing_options) ? e.furnishing_options : []),
          ...(e.furnishing ? String(e.furnishing).split(',') : []),
        ]
          .map((x: string) => normFurn(x))
          .filter(Boolean);
        const matchFurn = filterFurnishings.some((f) => furnPrefs.includes(normFurn(f)));
        if (!matchFurn) return false;
      }
      if (filterPriorities.length > 0) {
        const pr = (e.priority || 'flexible').toLowerCase();
        const normPr = (pr === 'hot' || pr === 'immediate') ? 'immediate' : (pr === 'warm' || pr === 'urgent') ? 'urgent' : 'flexible';
        if (!filterPriorities.includes(normPr)) return false;
      }
      return true;
    })
    .map((e: any) => {
      const pKey = String(e.customer_phone_normalized || e.customer_phone || '').replace(/\D/g, '').slice(-10);
      const otherActiveCount = pKey ? Math.max(0, (activePhoneCounts[pKey] || 0) - (isClosedStatus(e.status) ? 0 : 1)) : 0;
      return {
        id: e.id || e.enquiry_id,
        customer_id: e.enquiry_id,
        name: e.customer_name || 'Unknown',
        primary_phone: e.customer_phone || '',
        customer_type: e.customer_type || 'tenant',
        priority: e.priority || 'urgent',
        created_at: e.created_at,
        enquiriesList: [e],
        _otherActiveCount: otherActiveCount,
        _totalEnquiriesCount: 1,
      };
    });

  if (sortBy === 'name_asc') {
    groupedCustomers.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  } else if (sortBy === 'name_desc') {
    groupedCustomers.sort((a, b) => (b.name || '').localeCompare(a.name || ''));
  } else if (sortBy === 'enquiries_desc') {
    groupedCustomers.sort((a, b) => (b.enquiriesList?.length || 0) - (a.enquiriesList?.length || 0));
  } else if (sortBy === 'oldest') {
    groupedCustomers.sort((a, b) => new Date(a.created_at || '').getTime() - new Date(b.created_at || '').getTime());
  } else {
    // 'newest' default
    groupedCustomers.sort((a, b) => new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime());
  }

  useLockRootTabSwipe(
    addModalVisible ||
      societyModalVisible ||
      locationModalVisible ||
      matchesModalVisible ||
      Boolean(customer360Id) ||
      Boolean(selectedEnquiry) ||
      closeDealVisible ||
      abortVisible ||
      meetingModalVisible ||
      sortModalVisible ||
      filterModalVisible
  );

  return (
    <View style={styles.container}>
      {/* Stitch Enquiries Header (Matches Inventory Header Parity) */}
      <View style={styles.searchHeader}>
        <View style={styles.headerTitleRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>Enquiries</Text>
          </View>
          {canCreateEnquiry && (
            <TouchableOpacity
              style={styles.headerAddBtn}
              onPress={() => setAddModalVisible(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.headerAddBtnText}>Add New Enquiry</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Search & Filter Row matching Inventory */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={[styles.searchInputBox, { flex: 1 }]}>
            <Ionicons name="search" size={16} color={themeTokens.colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by customer name, phone, enquiry ID or society..."
              value={searchQuery}
              onChangeText={handleSearchTextChange}
              onSubmitEditing={fetchDirectory}
              placeholderTextColor="#64748B"
            />
            {searchLoading && <ActivityIndicator size="small" color="#2563EB" style={{ marginRight: 4 }} />}
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => handleSearchTextChange('')}>
                <Ionicons name="close-circle" size={16} color="#64748B" />
              </TouchableOpacity>
            )}
          </View>
          <TouchableOpacity
            style={[
              styles.sortBtn,
              activeFilterCount > 0 && { backgroundColor: '#EFF6FF', borderColor: '#2563EB', borderWidth: 1 },
            ]}
            onPress={() => setFilterModalVisible(true)}
            activeOpacity={0.7}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={activeFilterCount > 0 ? '#2563EB' : themeTokens.colors.textPrimary}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.sortBtn,
              sortBy !== 'newest' && { backgroundColor: '#EFF6FF', borderColor: '#2563EB', borderWidth: 1 },
            ]}
            onPress={() => setSortModalVisible(true)}
            activeOpacity={0.7}
          >
            <Ionicons
              name="swap-vertical"
              size={18}
              color={sortBy !== 'newest' ? '#2563EB' : themeTokens.colors.textPrimary}
            />
          </TouchableOpacity>
        </View>
      </View>

      {/* Live Suggestions Dropdown */}
      {isSearchSuggestionsOpen && liveSuggestions.length > 0 && (
        <View style={styles.liveSuggestionsDropdown}>
          <View style={styles.liveSuggestionsHeader}>
            <Text style={styles.liveSuggestionsHeaderText}>
              QUICK MATCHES ({liveSuggestions.length})
            </Text>
            <TouchableOpacity onPress={() => setIsSearchSuggestionsOpen(false)}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#6366F1' }}>Dismiss</Text>
            </TouchableOpacity>
          </View>
          {liveSuggestions.map((sug) => (
            <TouchableOpacity
              key={`${sug.entity_type}-${sug.id}`}
              style={styles.liveSuggestionRow}
              onPress={() => {
                setSearchQuery(sug.id);
                setIsSearchSuggestionsOpen(false);
                if (sug.entity_type === 'customer') {
                  setCustomer360Id(sug.id);
                } else if (sug.extra?.customer_id) {
                  setCustomer360Id(sug.extra.customer_id);
                } else {
                  fetchDirectoryWithQuery(sug.id);
                }
              }}
              activeOpacity={0.7}
            >
              <View style={styles.liveSuggestionIconBox}>
                <Ionicons name={sug.entity_type === 'customer' ? 'person' : 'search'} size={14} color="#1D4ED8" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={styles.liveSuggestionTitle} numberOfLines={1}>
                    {sug.title}
                  </Text>
                  <View
                    style={[
                      styles.badgePillSmall,
                      { backgroundColor: (sug.badge.toUpperCase() === 'HOT' || sug.badge.toUpperCase() === 'IMMEDIATE') ? '#FDE8E8' : '#EFF6FF' },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '700',
                        color: (sug.badge.toUpperCase() === 'HOT' || sug.badge.toUpperCase() === 'IMMEDIATE') ? '#9B1C1C' : '#1D4ED8',
                      }}
                    >
                      {sug.badge}
                    </Text>
                  </View>
                </View>
                <Text style={styles.liveSuggestionSubtitle} numberOfLines={1}>
                  {sug.subtitle}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* 5 Core Tabs: New, Assigned, In Progress, Deal Closed, Deal Abort */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {[
            { id: 'Unclaimed', label: `New (${unclaimedCount})` },
            { id: 'NewAssigned', label: `Assigned (${newAssignedCount})` },
            { id: 'All', label: `In Progress (${activeCustomerCount})` },
            { id: 'Closed', label: `Deal Closed (${dealClosedCount})` },
            { id: 'Aborted', label: `Deal Abort (${dealAbortedCount})` },
          ].map((chip) => (
            <TouchableOpacity
              key={chip.id}
              style={[
                styles.filterChip,
                { paddingHorizontal: 12, paddingVertical: 6 },
                activeChip === chip.id && styles.filterChipActive,
              ]}
              onPress={() => setActiveChip(chip.id as any)}
            >
              <Text style={[styles.filterChipText, { fontSize: 12 }, activeChip === chip.id && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Customer Directory List */}
      {loading ? (
        <SkeletonCardList count={4} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.cardsScroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <FadeSlideIn distance={8} duration={220}>
          {groupedCustomers.length === 0 ? (
            <EmptyState
              title={
                activeChip === 'Closed'
                  ? 'No closed deals yet'
                  : activeChip === 'Aborted'
                  ? 'No aborted deals'
                  : activeChip === 'Unclaimed'
                  ? 'No new enquiries'
                  : activeChip === 'NewAssigned'
                  ? 'No assigned enquiries'
                  : 'No in-progress enquiries'
              }
              description={
                activeChip === 'All'
                  ? 'Register client requirements using the Add New Enquiry button.'
                  : 'Records in this stage will appear here automatically.'
              }
              iconName="people-outline"
            />
          ) : (
            groupedCustomers.map((cust) => {
              const enq: any = cust.enquiriesList?.[0] || {};
              const livePriority = String(enq.priority || cust.priority || 'flexible').toLowerCase();
              const isImm = livePriority === 'immediate' || livePriority === 'hot';
              const isUrg = livePriority === 'urgent' || livePriority === 'warm';
              const hasFollowup = followupEnqIds.has(String(enq.enquiry_id || '').trim());
              const statusLabel =
                enq.status === 'visit_scheduled'
                  ? 'Visit Scheduled'
                  : (enq.status === 'meeting_scheduled' && enq.has_active_meeting)
                    ? 'Meeting Scheduled'
                    : enq.status === 'meeting_scheduled'
                      ? 'Follow-up Required'
                      : enq.status === 'deal_closed' || enq.status === 'fulfilled'
                        ? 'Deal Closed'
                        : enq.status === 'aborted'
                          ? 'Aborted'
                          : enq.status === 'not_interested'
                            ? 'Not Interested'
                            : enq.status === 'new'
                                ? (hasFollowup ? 'Follow-up' : 'New')
                              : String(enq.status || 'Active').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase());

              const isClosed = enq.status === 'deal_closed' || enq.status === 'fulfilled';
              const isAborted = enq.status === 'aborted' || enq.status === 'not_interested';
              const statusBg = isClosed ? '#DCFCE7' : isAborted ? '#FEE2E2' : '#EFF6FF';
              const statusColor = isClosed ? '#16A34A' : isAborted ? '#DC2626' : '#1D4ED8';

              const fmtBudget = (n: number) => {
                if (!n) return '₹0';
                if (n >= 10000000) return `₹${(n / 10000000).toFixed(n % 10000000 === 0 ? 0 : 1)}Cr`;
                if (n >= 100000) return `₹${(n / 100000).toFixed(n % 100000 === 0 ? 0 : 1)}L`;
                if (n >= 1000) return `₹${Math.round(n / 1000)}k`;
                return `₹${Math.round(n)}`;
              };
              const budgetStr = `${fmtBudget(enq.budget_min || 0)} - ${fmtBudget(enq.budget_max || 0)}`;
              const locList = [
                ...(Array.isArray(enq.preferred_locations) ? enq.preferred_locations : []),
                ...(Array.isArray(enq.preferred_societies) ? enq.preferred_societies : []),
              ].filter((v: string) => v && v !== 'Other');
              const configLine = [
                enq.looking_for || (Array.isArray(enq.configurations) ? enq.configurations.join(', ') : '') || 'Requirement',
                locList.slice(0, 2).join(', '),
              ].filter(Boolean).join(' · ');
              const ownerLabel = enq.claimed_by_name || enq.responsible_employee_name || 'Open Pool';
              const isUnclaimed = !enq.claimed_by && !enq.assigned_to && !isClosed && !isAborted;

              return (
                <TouchableOpacity
                  key={cust.id || cust.customer_id}
                  style={[styles.customerCard, { paddingHorizontal: 13, paddingBottom: 12, paddingTop: 22, marginBottom: 10 }]}
                  onPress={() => setCustomer360Id(cust.customer_id)}
                  activeOpacity={0.88}
                >
                  {/* Top-Center Phone-Style Notch: Priority / Status */}
                  <View
                    style={{
                      position: 'absolute',
                      top: 0,
                      alignSelf: 'center',
                      paddingHorizontal: 12,
                      paddingVertical: 2.5,
                      borderBottomLeftRadius: 10,
                      borderBottomRightRadius: 10,
                      backgroundColor: (isClosed || isAborted) ? statusBg : isImm ? '#FEE2E2' : isUrg ? '#FEF3C7' : '#F1F5F9',
                      borderWidth: 1,
                      borderTopWidth: 0,
                      borderColor: (isClosed || isAborted) ? '#E2E8F0' : isImm ? '#FECACA' : isUrg ? '#FDE68A' : '#E2E8F0',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9.5,
                        fontWeight: '800',
                        color: (isClosed || isAborted) ? statusColor : isImm ? '#B91C1C' : isUrg ? '#B45309' : '#475569',
                      }}
                    >
                      {(isClosed || isAborted) ? statusLabel : isImm ? 'Immediate' : isUrg ? 'Urgent' : 'Flexible'}
                    </Text>
                  </View>

                  {/* Row 1: Top-Left Enquiry ID | Top-Right Budget */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
                      <Text style={styles.enquiryIdText}>#{enq.enquiry_id || cust.customer_id}</Text>
                      {(cust as any)._otherActiveCount > 0 && (
                        <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 99, backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE' }}>
                          <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#1D4ED8' }}>
                            +{(cust as any)._otherActiveCount}
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={{ fontSize: 13.5, fontWeight: '800', color: '#0F172A' }}>{budgetStr}</Text>
                  </View>

                  {/* Row 2: Client Name + Mobile Number */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 8 }}>
                    <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A', flex: 1 }} numberOfLines={1}>
                      {cust.name}
                    </Text>
                    {cust.primary_phone ? (
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#1E3A8A' }} numberOfLines={1}>
                        {cust.primary_phone}
                      </Text>
                    ) : null}
                  </View>

                  {/* Row 3: Requirement Config & Locations */}
                  <Text style={{ fontSize: 12, lineHeight: 16, color: '#475569', fontWeight: '600', marginTop: 4 }} numberOfLines={1}>
                    {configLine}
                  </Text>

                  {/* 6-Step Deal Progress Strip: Enq → Follow-up → Visit → Meeting → Closing → Closed */}
                  {!isAborted && (() => {
                    const eid = String(enq.enquiry_id || '').trim();
                    const vStat = visitStatsByEnq[eid] || { total: 0, completed: 0, active: 0 };
                    const mStat = meetingStatsByEnq[eid] || { total: 0, completed: 0, active: 0 };
                    const hasFu = followupEnqIds.has(eid);
                    const enqSt = String(enq.status || '').toLowerCase();
                    const isClosingSt = enqSt === 'closing' || enqSt === 'closing_initiated';
                    const isClosedSt = enqSt === 'deal_closed' || enqSt === 'fulfilled';

                    const visitState: 'done' | 'active' | 'pending' =
                      vStat.completed > 0 || mStat.total > 0 || enqSt === 'meeting_scheduled' || isClosingSt || isClosedSt
                        ? 'done'
                        : vStat.active > 0 || enqSt === 'visit_scheduled'
                          ? 'active'
                          : 'pending';
                    const followupState: 'done' | 'active' | 'pending' =
                      hasFu || visitState !== 'pending' || mStat.total > 0 || isClosingSt || isClosedSt
                        ? 'done'
                        : enqSt === 'follow_up' || enqSt === 'contacted'
                          ? 'active'
                          : 'pending';
                    const meetingState: 'done' | 'active' | 'pending' =
                      mStat.completed > 0 || isClosingSt || isClosedSt
                        ? 'done'
                        : mStat.active > 0 || enq.has_active_meeting || enqSt === 'meeting_scheduled'
                          ? 'active'
                          : 'pending';
                    const closingState: 'done' | 'active' | 'pending' =
                      isClosedSt ? 'done' : isClosingSt ? 'active' : 'pending';
                    const closedState: 'done' | 'active' | 'pending' =
                      isClosedSt ? 'done' : 'pending';

                    const steps = [
                      { key: 'enq', label: 'Enq', state: 'done' as const },
                      { key: 'followup', label: 'Follow-up', state: followupState },
                      { key: 'visit', label: vStat.total > 1 ? `Visit ×${vStat.total}` : 'Visit', state: visitState },
                      { key: 'meet', label: mStat.total > 1 ? `Meet ×${mStat.total}` : 'Meeting', state: meetingState },
                      { key: 'closing', label: 'Closing', state: closingState },
                      { key: 'closed', label: 'Closed', state: closedState },
                    ];

                    return (
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 5, paddingTop: 5, borderTopWidth: 1, borderTopColor: '#F8FAFC' }}>
                        {steps.map((st, sIdx) => {
                          const isDone = st.state === 'done';
                          const isAct = st.state === 'active';
                          const dotColor = isDone ? '#16A34A' : isAct ? '#1D4ED8' : '#CBD5E1';
                          const nextSt = sIdx < steps.length - 1 ? steps[sIdx + 1] : null;
                          const lineColor =
                            nextSt?.state === 'done'
                              ? '#16A34A'
                              : nextSt?.state === 'active'
                                ? '#1D4ED8'
                                : '#E2E8F0';
                          return (
                            <React.Fragment key={st.key}>
                              <View style={{ alignItems: 'center', minWidth: 34 }}>
                                <View
                                  style={{
                                    width: 15,
                                    height: 15,
                                    borderRadius: 7.5,
                                    backgroundColor: isDone ? '#DCFCE7' : isAct ? '#DBEAFE' : '#F8FAFC',
                                    borderWidth: 1.5,
                                    borderColor: dotColor,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                  }}
                                >
                                  {isDone ? (
                                    <Ionicons name="checkmark" size={9} color="#16A34A" />
                                  ) : isAct ? (
                                    <View style={{ width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: '#1D4ED8' }} />
                                  ) : null}
                                </View>
                                <Text
                                  style={{
                                    fontSize: 8.5,
                                    fontWeight: isDone || isAct ? '700' : '500',
                                    color: isDone ? '#166534' : isAct ? '#1D4ED8' : '#94A3B8',
                                    marginTop: 2,
                                  }}
                                  numberOfLines={1}
                                >
                                  {st.label}
                                </Text>
                              </View>
                              {sIdx < steps.length - 1 && (
                                <View style={{ flex: 1, height: 2, backgroundColor: lineColor, marginBottom: 11, marginHorizontal: -3 }} />
                              )}
                            </React.Fragment>
                          );
                        })}
                      </View>
                    );
                  })()}

                  {/* Abort Reason Callout */}
                  {isAborted && (enq as any).abort_reason ? (
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, marginTop: 5 }}>
                      <Ionicons name="close-circle-outline" size={13} color="#DC2626" />
                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#991B1B', flex: 1 }} numberOfLines={2}>
                        Abort Reason: {(enq as any).abort_reason}
                      </Text>
                    </View>
                  ) : null}

                  {/* Hairline Footer */}
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingTop: 6, marginTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                      <View
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          backgroundColor: isUnclaimed ? '#D97706' : '#16A34A',
                        }}
                      />
                      <Text style={{ fontSize: 11, fontWeight: '600', color: '#475569' }} numberOfLines={1}>
                        {ownerLabel}
                      </Text>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      {isUnclaimed && (userRole || '').toLowerCase() !== 'field_executive' && (
                        <TouchableOpacity
                          style={{ backgroundColor: '#2563EB', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8 }}
                          onPress={async (e) => {
                            e.stopPropagation();
                            try {
                              await mobileApi.claimEnquiry(enq.enquiry_id);
                              showToast('Lead Claimed', `Enquiry #${enq.enquiry_id} moved to Active.`, 'success');
                              setActiveChip('All');
                              fetchDirectory();
                            } catch (err: any) {
                              showToast('Cannot Claim', err?.message || 'Failed to claim lead.', 'error');
                            }
                          }}
                        >
                          <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Claim</Text>
                        </TouchableOpacity>
                      )}
                      {!isUnclaimed && (
                        <>
                          <TouchableOpacity
                            onPress={() => Linking.openURL(`tel:${cust.primary_phone}`).catch(() => { })}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Ionicons name="call-outline" size={17} color={themeTokens.colors.primaryDark} />
                          </TouchableOpacity>
                          <TouchableOpacity
                            onPress={() => Linking.openURL(`https://wa.me/${cust.primary_phone.replace(/\D/g, '')}`).catch(() => { })}
                            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                          >
                            <Ionicons name="logo-whatsapp" size={17} color="#25D366" />
                          </TouchableOpacity>
                        </>
                      )}
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Details →</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
          </FadeSlideIn>
        </ScrollView>
      )}

      {/* Full-Page Add Customer & Enquiry Screen */}
      {addModalVisible && (
        <Modal visible={addModalVisible} animationType="slide" onRequestClose={() => setAddModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader
              title="Register Enquiry"
              subtitle="Direct lead entry & pipeline assignment"
              onBack={() => setAddModalVisible(false)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 24 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                  {/* Non-blocking Repeat Client Banner */}
                  {duplicateWarning && (
                    <View style={[styles.duplicateBanner, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 }}>
                        <Ionicons name="information-circle-outline" size={16} color="#1D4ED8" />
                        <Text style={[styles.duplicateTitle, { color: '#1E40AF' }]}>Repeat Client Phone Detected</Text>
                      </View>
                      <Text style={[styles.duplicateDesc, { color: '#1E3A8A' }]}>
                        {custPhone} has {duplicateWarning.active_count ?? 1} active enquiry ({duplicateWarning.enquiry_id}: {duplicateWarning.looking_for || 'Requirement'}). Creating this will register a separate standalone enquiry.
                      </Text>
                    </View>
                  )}

                  {/* SECTION 1: Client Identification */}
                  <Text style={styles.sectionHeadingText}>1. Contact & Identification</Text>

                  <Text style={styles.formLabel}>Full Name *</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Enter full name"
                    value={custName}
                    onChangeText={setCustName}
                    placeholderTextColor="#9CA3AF"
                  />

                  <Text style={styles.formLabel}>Primary Phone *</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="Enter 10-digit primary phone"
                    value={custPhone}
                    onChangeText={setCustPhone}
                    onBlur={handlePhoneBlur}
                    keyboardType="phone-pad"
                    placeholderTextColor="#9CA3AF"
                  />

                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Alternate Phone</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="Optional alternate phone"
                        value={custAltPhone}
                        onChangeText={setCustAltPhone}
                        keyboardType="phone-pad"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>WhatsApp Phone</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="Optional WhatsApp phone"
                        value={custWaPhone}
                        onChangeText={setCustWaPhone}
                        keyboardType="phone-pad"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  </View>

                  {/* Client Type Chips */}
                  <Text style={styles.formLabel}>Client Type</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                    {(['tenant', 'buyer', 'agent'] as const).map((t) => (
                      <TouchableOpacity
                        key={t}
                        style={[styles.chipOption, customerType === t && styles.chipOptionActive]}
                        onPress={() => setCustomerType(t)}
                      >
                        <Text style={[styles.chipOptionText, customerType === t && styles.chipOptionTextActive]}>
                          {t.toUpperCase()}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {/* Urgency Selector */}
                  <Text style={styles.formLabel}>Urgency to Onboard</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 8 }}>
                    <TouchableOpacity
                      style={[styles.priorityPill, custPriority === 'immediate' && styles.priorityPillHotActive]}
                      onPress={() => setCustPriority('immediate')}
                    >
                      <Text style={[styles.priorityPillText, custPriority === 'immediate' && styles.priorityPillTextActive]}>
                        Immediate
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.priorityPill, custPriority === 'urgent' && styles.priorityPillWarmActive]}
                      onPress={() => setCustPriority('urgent')}
                    >
                      <Text style={[styles.priorityPillText, custPriority === 'urgent' && styles.priorityPillTextActive]}>
                        Urgent
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.priorityPill, custPriority === 'flexible' && styles.priorityPillColdActive]}
                      onPress={() => setCustPriority('flexible')}
                    >
                      <Text style={[styles.priorityPillText, custPriority === 'flexible' && styles.priorityPillTextActive]}>
                        Flexible
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* Lead Source (Generated Via) Dropdown */}
                  <View style={{ marginBottom: 12 }}>
                    <SearchableSelectDropdown
                      label="Generated Via (Lead Source) *"
                      placeholder="Select lead source..."
                      value={leadSource}
                      options={[
                        'Facebook Marketplace',
                        'Facebook Page',
                        'Insta',
                        'Phone Call',
                        'WhatsApp',
                        'Forum NBH',
                        'Forum MyGate',
                        '99acres',
                        'YouTube',
                        'Reference',
                      ].map((src) => ({ value: src, label: src }))}
                      onSelect={(src) => {
                        setLeadSource(src);
                        if (src !== 'Reference') {
                          setReferralSource('');
                          setLeadSourceOtherName('');
                          setLeadSourceOtherPhone('');
                          setLeadSourceOtherDetails('');
                        }
                      }}
                    />
                  </View>

                  {leadSource === 'Reference' && (
                    <View style={{ marginBottom: 12, padding: 10, backgroundColor: '#F8FAFC', borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 8 }}>
                      <Text style={styles.formLabel}>Reference Details</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="Reference By * (e.g. Client, Friend, Broker)"
                        value={referralSource}
                        onChangeText={setReferralSource}
                        placeholderTextColor="#9CA3AF"
                      />
                      <TextInput
                        style={styles.formInput}
                        placeholder="Name"
                        value={leadSourceOtherName}
                        onChangeText={setLeadSourceOtherName}
                        placeholderTextColor="#9CA3AF"
                      />
                      <TextInput
                        style={styles.formInput}
                        placeholder="Contact"
                        keyboardType="phone-pad"
                        value={leadSourceOtherPhone}
                        onChangeText={setLeadSourceOtherPhone}
                        placeholderTextColor="#9CA3AF"
                      />
                      <TextInput
                        style={[styles.formInput, { minHeight: 56, textAlignVertical: 'top' }]}
                        placeholder="Notes"
                        multiline
                        value={leadSourceOtherDetails}
                        onChangeText={setLeadSourceOtherDetails}
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  )}

                  {/* SECTION 2: Enquiry Specifications & Budget */}
                  <Text style={[styles.sectionHeadingText, { marginTop: 12 }]}>2. Requirement & Budget</Text>

                  <Text style={styles.formLabel}>Transaction Type *</Text>
                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      style={[styles.segmentBtn, transactionType === 'rent' && styles.segmentBtnActive]}
                      onPress={() => setTransactionType('rent')}
                    >
                      <Text style={[styles.segmentBtnText, transactionType === 'rent' && styles.segmentBtnTextActive]}>
                        For Rent
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.segmentBtn, transactionType === 'sale' && styles.segmentBtnActive]}
                      onPress={() => setTransactionType('sale')}
                    >
                      <Text style={[styles.segmentBtnText, transactionType === 'sale' && styles.segmentBtnTextActive]}>
                        To Buy
                      </Text>
                    </TouchableOpacity>
                  </View>

                  {/* BHK / Looking For Chips (Multi-Select) */}
                  <Text style={styles.formLabel}>Looking For (Configuration) * (Multi-Select)</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 8 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {['1 RK', '1 BHK', '2 BHK', '2 BHK + Study', '3 BHK', '3 BHK + 3T', '3 BHK + Study/Store', '4 BHK', '4+ BHK', 'Villa', 'Studio', 'Commercial Space'].map((bhk) => {
                        const sel = selectedConfigurations.includes(bhk);
                        return (
                          <TouchableOpacity
                            key={bhk}
                            style={[styles.chipOption, sel && styles.chipOptionActive]}
                            onPress={() => {
                              setSelectedConfigurations((prev) => {
                                const next = prev.includes(bhk) ? prev.filter((x) => x !== bhk) : [...prev, bhk];
                                setLookingFor(next.join(', '));
                                return next;
                              });
                            }}
                          >
                            <Text style={[styles.chipOptionText, sel && styles.chipOptionTextActive]}>
                              {bhk}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </ScrollView>

                  <Text style={styles.formLabel}>Furnishing Preference * (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    {(['Raw', 'Furnished', 'Semi-Furnished'] as const).map((f) => {
                      const sel = selectedFurnishings.includes(f);
                      return (
                        <TouchableOpacity
                          key={f}
                          style={[styles.chipOption, sel && styles.chipOptionActive]}
                          onPress={() => {
                            setSelectedFurnishings((prev) => prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]);
                            setFurnishing(f === 'Furnished' ? 'Fully' : f === 'Raw' ? 'Raw' : 'Semi');
                          }}
                        >
                          <Text style={[styles.chipOptionText, sel && styles.chipOptionTextActive]}>{f}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {/* Preferred Society Selector */}
                  <Text style={styles.formLabel}>Preferred Society (Optional)</Text>
                  <TouchableOpacity
                    style={styles.dropdownSelectorBtn}
                    onPress={() => { setSocietySearch(''); setSocietyModalVisible(true); }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="business-outline" size={16} color="#1D4ED8" />
                      <Text style={styles.dropdownSelectorText}>
                        {preferredSocietyId === 'OTHER' && preferredSocietyOther.trim()
                          ? `Other: ${preferredSocietyOther.trim()}`
                          : (preferredSocietyName || 'Select Society')}
                      </Text>
                    </View>
                    <Ionicons name="chevron-down" size={16} color="#9CA3AF" />
                  </TouchableOpacity>
                  {preferredSocietyId === 'OTHER' && (
                    <TextInput
                      style={[styles.formInput, { marginTop: 6 }]}
                      placeholder="Enter custom society name..."
                      value={preferredSocietyOther}
                      onChangeText={setPreferredSocietyOther}
                      placeholderTextColor="#9CA3AF"
                    />
                  )}

                  {/* Preferred Location */}
                  {canCreateEnquiry && executivesList.length > 0 && (
                    <View style={{ marginBottom: 12 }}>
                      <SearchableSelectDropdown
                        label="Assign Lead To (Admin / Self / Open Pool)"
                        placeholder="Open Pool (Unclaimed)"
                        clearLabel="Open Pool (Unclaimed)"
                        allowClear
                        value={assignExecId}
                        searchPlaceholder="Search executive or admin by name..."
                        options={executivesList.map((ex: any) => ({
                          value: String(ex.id || ex._id),
                          label: `${ex.full_name || ex.email} (${String(ex.role || 'executive').replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())})`,
                          subtitle: ex.email,
                        }))}
                        onSelect={(val) => setAssignExecId(val)}
                      />
                    </View>
                  )}
                  <Text style={styles.formLabel}>Preferred Area (Optional)</Text>
                  {preferredLocTags.length > 0 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {preferredLocTags.map((tag) => (
                        <View key={tag} style={[styles.chipOption, styles.chipOptionActive, { flexDirection: 'row', alignItems: 'center', gap: 5 }]}>
                          <Text style={[styles.chipOptionText, styles.chipOptionTextActive]}>{tag}</Text>
                          <TouchableOpacity onPress={() => setPreferredLocTags((prev) => prev.filter((t) => t !== tag))} hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}>
                            <Ionicons name="close-circle" size={14} color="#1D4ED8" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}
                  <TouchableOpacity
                    style={styles.dropdownSelectorBtn}
                    onPress={() => { setLocationSearch(''); setCustomAreaTagInput(''); setLocationModalVisible(true); }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                      <Ionicons name="location-outline" size={16} color="#1D4ED8" />
                      <Text style={styles.dropdownSelectorText}>
                        {preferredLocTags.length > 0
                          ? `Add / Edit Area Tags (${preferredLocTags.length})`
                          : 'Select or Add Area Tags (Optional)'}
                      </Text>
                    </View>
                    <Ionicons name="chevron-down" size={16} color="#9CA3AF" />
                  </TouchableOpacity>

                  {/* Budget Range */}
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Min Budget (₹) *</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="5000"
                        value={budgetMin}
                        onChangeText={setBudgetMin}
                        keyboardType="numeric"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Max Budget (₹) *</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="70000"
                        value={budgetMax}
                        onChangeText={setBudgetMax}
                        keyboardType="numeric"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  </View>

                  {/* Tenant Type (Only for Rent) */}
                  {transactionType === 'rent' && (
                    <>
                      <Text style={styles.formLabel}>Tenant Type</Text>
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                        {['Family', 'Bachelor', 'Live-in Couple'].map((pref) => (
                          <TouchableOpacity
                            key={pref}
                            style={[styles.chipOption, tenantPreference === pref && styles.chipOptionActive]}
                            onPress={() => setTenantPreference(pref)}
                          >
                            <Text style={[styles.chipOptionText, tenantPreference === pref && styles.chipOptionTextActive]}>
                              {pref}
                            </Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    </>
                  )}

                  {/* SECTION 3: Notes & Action */}
                  <Text style={[styles.sectionHeadingText, { marginTop: 12 }]}>3. Notes & Additional Info</Text>

                  <View style={{ marginBottom: 10 }}>
                    <DateTimePickerField
                      mode="date"
                      label="Shifting / Move-in Date"
                      value={expectedMoveInDate}
                      onChangeValue={setExpectedMoveInDate}
                      placeholder="Select shifting / move-in date from calendar..."
                    />
                  </View>

                  <TextInput
                    style={[styles.formInput, { height: 60 }]}
                    placeholder="Prefers high floor, corner unit, morning sunlight..."
                    value={enqNotes}
                    onChangeText={setEnqNotes}
                    multiline
                    placeholderTextColor="#9CA3AF"
                  />
                </ScrollView>

                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.modalCancelBtn}
                    onPress={() => setAddModalVisible(false)}
                  >
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, savingEnq && { opacity: 0.8 }]}
                    onPress={handleCreateCustomerEnquiry}
                    disabled={savingEnq}
                  >
                    {savingEnq ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.modalSubmitBtnText} numberOfLines={1}>Register Enquiry</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal 2: Society Selector Modal */}
      {societyModalVisible && (
        <Modal visible={societyModalVisible} animationType="fade" transparent onRequestClose={() => setSocietyModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: 400 }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Select Preferred Society</Text>
                  <TouchableOpacity onPress={() => setSocietyModalVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.formInput, { marginTop: 8, marginBottom: 4 }]}
                  placeholder="Search society..."
                  value={societySearch}
                  onChangeText={setSocietySearch}
                  placeholderTextColor="#9CA3AF"
                />
                <ScrollView style={{ maxHeight: 240, marginTop: 4 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {/* Default Other Society Option */}
                  <TouchableOpacity
                    style={[
                      styles.societyListItem,
                      preferredSocietyId === 'OTHER' && { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
                    ]}
                    onPress={() => {
                      setPreferredSocietyId('OTHER');
                      setPreferredSocietyName('Other');
                      setSocietyModalVisible(false);
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.societyItemTitle, preferredSocietyId === 'OTHER' && { color: '#1D4ED8', fontWeight: '800' }]}>
                        Other
                      </Text>
                      <Text style={styles.societyItemSub}>Outside Society / Custom Society</Text>
                    </View>
                    {preferredSocietyId === 'OTHER' ? (
                      <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />
                    ) : (
                      <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
                    )}
                  </TouchableOpacity>

                  {societies
                    .filter((soc) => !societySearch.trim() || (soc.name || '').toLowerCase().includes(societySearch.trim().toLowerCase()))
                    .map((soc) => (
                      <TouchableOpacity
                        key={soc.id || soc.society_id}
                        style={[
                          styles.societyListItem,
                          preferredSocietyId === (soc.society_id || soc.id) && { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
                        ]}
                        onPress={() => {
                          setPreferredSocietyId(soc.society_id || soc.id);
                          setPreferredSocietyName(soc.name);
                          setSocietyModalVisible(false);
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.societyItemTitle, preferredSocietyId === (soc.society_id || soc.id) && { color: '#1D4ED8', fontWeight: '800' }]}>
                            {soc.name}
                          </Text>
                          <Text style={styles.societyItemSub}>#{soc.society_id}</Text>
                        </View>
                        {preferredSocietyId === (soc.society_id || soc.id) ? (
                          <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />
                        ) : (
                          <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
                        )}
                      </TouchableOpacity>
                    ))}
                </ScrollView>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal 2b: Master Data Location Selector Modal */}
      {locationModalVisible && (
        <Modal visible={locationModalVisible} animationType="fade" transparent onRequestClose={() => setLocationModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: 400 }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Preferred Area Tags (Optional)</Text>
                  <TouchableOpacity onPress={() => setLocationModalVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  <TextInput
                    style={[styles.formInput, { flex: 1, marginBottom: 0 }]}
                    placeholder="Type custom area tag..."
                    value={customAreaTagInput}
                    onChangeText={setCustomAreaTagInput}
                    placeholderTextColor="#9CA3AF"
                  />
                  <TouchableOpacity
                    style={{ backgroundColor: '#1D4ED8', borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' }}
                    onPress={() => {
                      const val = customAreaTagInput.trim();
                      if (!val) return;
                      setPreferredLocTags((prev) => prev.some((x) => x.toLowerCase() === val.toLowerCase()) ? prev : [...prev, val]);
                      setCustomAreaTagInput('');
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }}>+ Add Tag</Text>
                  </TouchableOpacity>
                </View>
                <TextInput
                  style={[styles.formInput, { marginTop: 8, marginBottom: 4 }]}
                  placeholder="Search saved area / location..."
                  value={locationSearch}
                  onChangeText={setLocationSearch}
                  placeholderTextColor="#9CA3AF"
                />
                <ScrollView style={{ maxHeight: 220, marginTop: 4 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {masterLocations
                    .filter((loc: any) => !locationSearch.trim() || String(loc.value || '').toLowerCase().includes(locationSearch.trim().toLowerCase()))
                    .map((loc: any) => {
                      const isSelectedTag = preferredLocTags.some((t) => t.toLowerCase() === String(loc.value || '').toLowerCase());
                      return (
                        <TouchableOpacity
                          key={loc.id || loc.value}
                          style={[
                            styles.societyListItem,
                            isSelectedTag && { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' },
                          ]}
                          onPress={() => {
                            setPreferredLocTags((prev) =>
                              isSelectedTag
                                ? prev.filter((t) => t.toLowerCase() !== String(loc.value || '').toLowerCase())
                                : [...prev, loc.value]
                            );
                          }}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.societyItemTitle, isSelectedTag && { color: '#1D4ED8', fontWeight: '800' }]}>
                              {loc.value}
                            </Text>
                          </View>
                          <Ionicons name={isSelectedTag ? 'checkbox' : 'square-outline'} size={18} color={isSelectedTag ? '#1D4ED8' : '#9CA3AF'} />
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal 3: Deterministic Matching Bottom Sheet (Stitch Image 4) */}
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

                            {/* Match Reasons Tags */}
                            {matchReasons.length > 0 && (
                              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
                                {matchReasons.map((r: string, rIdx: number) => (
                                  <View key={rIdx} style={styles.matchTagPill}>
                                    <Text style={styles.matchTagText}>✓ {r}</Text>
                                  </View>
                                ))}
                              </View>
                            )}

                            {/* Quick Action Buttons on Each Matched Unit */}
                            <View style={{ flexDirection: 'row', gap: 6, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#E5E7EB' }}>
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
                                  if (onSelectEnquiry && enq) {
                                    onSelectEnquiry(enq.enquiry_id, propId);
                                  } else {
                                    Alert.alert('Schedule Visit', `Visit booked for Enquiry #${enq?.enquiry_id} on Property #${propId}.`);
                                  }
                                }}
                              >
                                <Ionicons name="calendar-outline" size={13} color="#FFFFFF" />
                                <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                                  Schedule Visit
                                </Text>
                              </TouchableOpacity>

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
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Full Screen Customer 360 & Timeline Dossier */}
      {customer360Id && (
        <Modal visible={!!customer360Id} animationType="slide" onRequestClose={() => setCustomer360Id(null)}>
          <CustomerDetailScreen
            customerId={customer360Id}
            initialTab={pendingDetailTab || targetEnquiryTab}
            userRole={userRole}
            onClose={() => {
              setCustomer360Id(null);
              setPendingDetailTab(undefined);
              if (onClearTargetCustomerId) onClearTargetCustomerId();
              fetchDirectory();
            }}
            onScheduleVisit={(cust, enq) => {
              setCustomer360Id(null);
              if (onClearTargetCustomerId) onClearTargetCustomerId();
              if (onSelectEnquiry && enq) onSelectEnquiry(enq.enquiry_id);
            }}
          />
        </Modal>
      )}

      {/* Standalone Duplicate Lead & Phone Checker Modal */}
      <DuplicateCheckModal
        visible={duplicateModalVisible}
        onClose={() => setDuplicateModalVisible(false)}
        onOpenCustomer={(cid) => {
          setDuplicateModalVisible(false);
          setCustomer360Id(cid);
        }}
        onAddEnquiryToExisting={(cust) => {
          setDuplicateModalVisible(false);
          setCustName(cust.name);
          setCustPhone(cust.primary_phone);
          setCustAltPhone(cust.alternate_phone || '');
          setCustWaPhone(cust.whatsapp_phone || '');
          setDuplicateWarning(cust);
          setAddModalVisible(true);
        }}
      />

      {/* Full-Screen Enquiry Detail & Timeline Page */}
      {selectedEnquiry && (
        <Modal
          visible={Boolean(selectedEnquiry)}
          animationType="slide"
          transparent={false}
          onRequestClose={() => {
            setSelectedEnquiry(null);
            if (onClearTargetEnquiryId) onClearTargetEnquiryId();
          }}
        >
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: Platform.OS === 'android' ? 28 : 44 }}>
              {/* Header */}
              <View
                style={[
                  styles.modalHeader,
                  {
                    paddingHorizontal: 16,
                    paddingVertical: 12,
                    backgroundColor: '#FFFFFF',
                    borderBottomWidth: 1,
                    borderBottomColor: themeTokens.colors.border,
                    marginBottom: 0,
                  },
                ]}
              >
                <TouchableOpacity
                  onPress={() => {
                    setSelectedEnquiry(null);
                    if (onClearTargetEnquiryId) onClearTargetEnquiryId();
                  }}
                  style={{ paddingRight: 12, paddingVertical: 4 }}
                >
                  <Ionicons name="arrow-back" size={24} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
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
                        {selectedEnquiry.status.replace('_', ' ').toUpperCase()}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                    Created: {selectedEnquiry.created_at ? formatDateTime(selectedEnquiry.created_at) : 'Earlier'}
                  </Text>
                </View>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingHorizontal: 16, paddingVertical: 12, paddingBottom: 32 }}>
                {/* Client Contact Quick Action Card */}
                <View style={{ backgroundColor: '#F8FAFC', padding: 12, borderRadius: 8, borderColor: '#E2E8F0', borderWidth: 1 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B', letterSpacing: 0.5 }}>CLIENT CONTACT</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                    <View>
                      <Text style={{ fontSize: 14, fontWeight: '800', color: '#1E293B' }}>{selectedEnquiry.customer_name}</Text>
                      <Text style={{ fontSize: 12, color: '#475569' }}>{selectedEnquiry.customer_phone}</Text>
                    </View>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      {selectedEnquiry.customer_phone ? (
                        <>
                          <TouchableOpacity
                            style={{ backgroundColor: '#EEF2FF', padding: 6, borderRadius: 6 }}
                            onPress={() => Linking.openURL(`tel:${selectedEnquiry.customer_phone}`)}
                          >
                            <Ionicons name="call" size={16} color="#4338CA" />
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={{ backgroundColor: '#DCFCE7', padding: 6, borderRadius: 6 }}
                            onPress={() => {
                              const clean = selectedEnquiry.customer_phone.replace(/[^0-9]/g, '');
                              Linking.openURL(`https://wa.me/${clean}`);
                            }}
                          >
                            <Ionicons name="logo-whatsapp" size={16} color="#16A34A" />
                          </TouchableOpacity>
                        </>
                      ) : null}
                      <TouchableOpacity
                        style={{ backgroundColor: '#4338CA', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 6 }}
                        onPress={() => {
                          const target = selectedEnquiry.customer_id;
                          setSelectedEnquiry(null);
                          if (target) setCustomer360Id(target);
                        }}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>Details</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>

                {/* Requirement Specifications */}
                <View style={{ backgroundColor: '#FFFFFF', padding: 12, borderRadius: 8, borderColor: '#E2E8F0', borderWidth: 1, gap: 6 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#64748B', letterSpacing: 0.5 }}>CLIENT PREFERENCES & BUDGET</Text>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, color: '#64748B' }}>Looking For:</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A', flexShrink: 1, textAlign: 'right' }}>
                      {Array.isArray((selectedEnquiry as any).configurations) && (selectedEnquiry as any).configurations.length > 0
                        ? (selectedEnquiry as any).configurations.join(', ')
                        : selectedEnquiry.looking_for}{' '}
                      ({selectedEnquiry.transaction_type.toUpperCase()})
                      {Array.isArray((selectedEnquiry as any).furnishing_preferences) && (selectedEnquiry as any).furnishing_preferences.length > 0
                        ? ` • ${(selectedEnquiry as any).furnishing_preferences.join(', ')}`
                        : ((selectedEnquiry as any).furnishing ? ` • ${(selectedEnquiry as any).furnishing}` : '')}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, color: '#64748B' }}>Shifting / Move-in Date:</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                      {(selectedEnquiry as any).move_in_by || (selectedEnquiry as any).move_in_date || 'Flexible'}
                    </Text>
                  </View>
                  {((selectedEnquiry as any).lead_source || (selectedEnquiry as any).lead_source_other) && (() => {
                    const lso = (selectedEnquiry as any).lead_source_other || {};
                    const hasOther = Boolean(lso.source_name || lso.name || lso.phone || lso.details);
                    return (
                      <View style={{ gap: 6 }}>
                        {(selectedEnquiry as any).lead_source && (
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                            <Text style={{ fontSize: 12, color: '#64748B' }}>Lead Source:</Text>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A', flexShrink: 1, textAlign: 'right' }}>
                              {(selectedEnquiry as any).lead_source}
                            </Text>
                          </View>
                        )}
                        {hasOther && (
                          <View style={{ backgroundColor: '#F8FAFC', borderRadius: 8, padding: 8, borderWidth: 1, borderColor: '#E2E8F0', gap: 3 }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569' }}>Other Source Details</Text>
                            {lso.source_name ? <Text style={{ fontSize: 12, color: '#0F172A' }}>Source: {lso.source_name}</Text> : null}
                            {lso.name ? <Text style={{ fontSize: 12, color: '#0F172A' }}>Contact Person: {lso.name}</Text> : null}
                            {lso.phone ? <Text style={{ fontSize: 12, color: '#0F172A' }}>Contact Number: {lso.phone}</Text> : null}
                            {lso.details ? <Text style={{ fontSize: 12, color: '#334155' }}>Details: {lso.details}</Text> : null}
                          </View>
                        )}
                      </View>
                    );
                  })()}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ fontSize: 12, color: '#64748B' }}>Budget Range:</Text>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                      ₹{safeLocale(selectedEnquiry.budget_min)} - ₹{safeLocale(selectedEnquiry.budget_max)}
                    </Text>
                  </View>
                  {selectedEnquiry.preferred_locations && selectedEnquiry.preferred_locations.length > 0 && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: '#64748B' }}>Preferred Area:</Text>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                        {selectedEnquiry.preferred_locations.join(', ')}
                      </Text>
                    </View>
                  )}
                  {(selectedEnquiry as any).preferred_societies && (selectedEnquiry as any).preferred_societies.length > 0 && (
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 12, color: '#64748B' }}>Preferred Society:</Text>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155', flex: 1, textAlign: 'right' }}>
                        {(selectedEnquiry as any).preferred_societies.join(', ')}
                      </Text>
                    </View>
                  )}
                  {selectedEnquiry.notes ? (
                    <View style={{ backgroundColor: '#FFFBEB', padding: 8, borderRadius: 6, marginTop: 4 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#B45309' }}>NOTES</Text>
                      <Text style={{ fontSize: 11, color: '#78350F', marginTop: 2 }}>{selectedEnquiry.notes}</Text>
                    </View>
                  ) : null}
                </View>

                {/* Action Suite Buttons */}
                <View style={{ gap: 6, marginTop: 4 }}>
                  {/* Matches disabled per request
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#4338CA' }]}
                    onPress={() => {
                      const enq = selectedEnquiry;
                      setSelectedEnquiry(null);
                      openMatchesModal(enq);
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>✨ View Smart Property Matches</Text>
                  </TouchableOpacity>
                  */}

                  {canCreateEnquiry && (
                    <TouchableOpacity
                      onPress={async () => {
                        try {
                          const nextVal = !((selectedEnquiry as any).allow_customer_mobile ?? true);
                          const updated = await mobileApi.updateEnquiryMobileVisibility(selectedEnquiry.enquiry_id, nextVal);
                          setSelectedEnquiry(updated);
                          setEnquiries((prev) => prev.map((enq: any) => enq.enquiry_id === selectedEnquiry.enquiry_id ? { ...enq, allow_customer_mobile: nextVal } : enq));
                        } catch (err: any) {
                          showToast('Error', err?.message || 'Could not update mobile visibility', 'error');
                        }
                      }}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10, padding: 8, borderRadius: 8, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' }}
                    >
                      <Ionicons name={((selectedEnquiry as any).allow_customer_mobile ?? true) ? 'checkbox' : 'square-outline'} size={18} color="#2563EB" />
                      <Text style={{ fontSize: 12, fontWeight: '600', color: '#0F172A' }}>Show Customer Mobile to Field Staff</Text>
                    </TouchableOpacity>
                  )}

                  {canCreateEnquiry && executivesList.length > 0 && (
                    <View style={{ marginBottom: 10 }}>
                      <Text style={{ fontSize: 11, fontWeight: '700', color: '#475569', marginBottom: 4 }}>
                        Assign / Reassign Executive or Admin
                      </Text>
                      <TextInput
                        style={[styles.formInput, { marginBottom: 6, height: 38 }]}
                        placeholder="Search executive or admin by name/email..."
                        value={execSearchQuery}
                        onChangeText={setExecSearchQuery}
                        placeholderTextColor="#9CA3AF"
                      />
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38 }}>
                        {executivesList
                          .filter((ex: any) => !execSearchQuery.trim() || `${ex.full_name} ${ex.email}`.toLowerCase().includes(execSearchQuery.trim().toLowerCase()))
                          .map((ex: any) => {
                            const eid = String(ex.id || ex._id);
                            const isCurr = (selectedEnquiry as any).claimed_by === eid || (selectedEnquiry as any).assigned_to === eid;
                            return (
                              <TouchableOpacity
                                key={eid}
                                style={[styles.chipOption, isCurr && styles.chipOptionActive, { marginRight: 6 }]}
                                onPress={async () => {
                                  try {
                                    await mobileApi.reassignEnquiry(selectedEnquiry.enquiry_id, eid);
                                    Alert.alert('Assigned', `Lead assigned to ${ex.full_name || ex.email}.`);
                                    fetchDirectory();
                                  } catch (err: any) {
                                    showToast('Error', err?.message || 'Failed to assign lead', 'error');
                                  }
                                }}
                              >
                                <Text style={[styles.chipOptionText, isCurr && styles.chipOptionTextActive]}>
                                  {ex.full_name || ex.email} ({ex.role === 'admin' ? 'Admin' : 'Exec'})
                                </Text>
                              </TouchableOpacity>
                            );
                          })}
                      </ScrollView>
                    </View>
                  )}

                  {(userRole || '').toLowerCase() !== 'field_executive' && !(selectedEnquiry as any).claimed_by && !(selectedEnquiry as any).assigned_to && (
                    <TouchableOpacity
                      style={[styles.modalSubmitBtn, { backgroundColor: '#0284C7' }]}
                      onPress={async () => {
                        try {
                          await mobileApi.claimEnquiry(selectedEnquiry.enquiry_id);
                          showToast('Lead Claimed', 'This enquiry is now locked to you.', 'success');
                          fetchDirectory();
                        } catch (err: any) {
                          showToast('Claim Failed', err.message || 'Could not claim enquiry.', 'error');
                        }
                      }}
                    >
                      <Text style={styles.modalSubmitBtnText}>Claim & Lock Lead</Text>
                    </TouchableOpacity>
                  )}

                  {['visit_completed', 'ready_for_meeting', 'meeting_scheduled'].includes(String(selectedEnquiry.status || '').toLowerCase()) && (
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#0F172A' }]}
                    onPress={async () => {
                      if (onOpenMeetings) {
                        setSelectedEnquiry(null);
                        onOpenMeetings();
                        return;
                      }
                      setMeetingModalVisible(true);
                      try {
                        const res = await mobileApi.getMeetings({ enquiry_id: selectedEnquiry.enquiry_id });
                        setEnqMeetings(res.items || []);
                      } catch {
                        setEnqMeetings([]);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>Schedule / Manage Meetings</Text>
                  </TouchableOpacity>
                  )}
                </View>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal: Close Deal Prompt */}
      {closeDealVisible && (
        <Modal visible={closeDealVisible} animationType="fade" transparent onRequestClose={() => setCloseDealVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={[styles.modalContent, { maxHeight: '85%' }]}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>Close Deal for Enquiry</Text>
                  <TouchableOpacity onPress={() => setCloseDealVisible(false)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <ScrollView>
                  <View style={{ gap: 8, paddingVertical: 10 }}>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Property ID * (or OTHER)</Text>
                    <TextInput
                      style={[styles.formInput, { textTransform: 'uppercase' }]}
                      placeholder="e.g. PROP0001 or OTHER"
                      value={dealPropId}
                      onChangeText={setDealPropId}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Owner Ask (₹)</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="Auto-filled / Owner expected"
                      keyboardType="numeric"
                      value={dealOwnerAsk}
                      onChangeText={setDealOwnerAsk}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Customer Says (Offer / Notes)</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="What customer offered..."
                      value={dealCustomerSays}
                      onChangeText={setDealCustomerSays}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Final Price (₹)</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. 25000"
                      keyboardType="numeric"
                      value={dealPrice}
                      onChangeText={setDealPrice}
                    />
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Token Amount (₹)</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. 5000"
                      keyboardType="numeric"
                      value={dealTokenAmount}
                      onChangeText={setDealTokenAmount}
                    />
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
                      onPress={() => setDealTokenReceived(!dealTokenReceived)}
                    >
                      <Ionicons name={dealTokenReceived ? 'checkbox' : 'square-outline'} size={18} color="#059669" />
                      <Text style={{ fontSize: 12, color: '#0F172A' }}>1. Token Payment Received (QR / UPI)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
                      onPress={() => setDealTokenReceiptShared(!dealTokenReceiptShared)}
                    >
                      <Ionicons name={dealTokenReceiptShared ? 'checkbox' : 'square-outline'} size={18} color="#059669" />
                      <Text style={{ fontSize: 12, color: '#0F172A' }}>2. Token Receipt Shared with Client</Text>
                    </TouchableOpacity>
                    <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Final Remarks</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="Agreement signed, token received..."
                      value={dealRemarks}
                      onChangeText={setDealRemarks}
                    />
                  </View>
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' }}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setCloseDealVisible(false)}>
                    <Text style={styles.modalCancelBtnText} numberOfLines={1}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { backgroundColor: '#059669', flex: 1.5 }]}
                    onPress={handleConfirmCloseDeal}
                    disabled={savingDeal}
                  >
                    <Text style={styles.modalSubmitBtnText} numberOfLines={1}>{savingDeal ? 'Saving...' : 'Confirm Deal'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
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
                    style={[styles.formInput, { color: '#0F172A' }]}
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
                    style={[styles.modalSubmitBtn, { backgroundColor: '#DC2626', flex: 1.5 }]}
                    onPress={handleConfirmAbort}
                    disabled={savingAbort}
                  >
                    <Text style={styles.modalSubmitBtnText} numberOfLines={1}>{savingAbort ? 'Dropping...' : 'Confirm Drop'}</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Meeting Schedule & Outcome Modal */}
      {meetingModalVisible && selectedEnquiry && (
        <Modal
          visible={meetingModalVisible}
          animationType="slide"
          transparent
          onRequestClose={() => setMeetingModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { maxHeight: '85%' }]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Meetings — {selectedEnquiry.enquiry_id}</Text>
                <TouchableOpacity onPress={() => setMeetingModalVisible(false)}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <ScrollView keyboardShouldPersistTaps="handled">
                <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 8, padding: 10, marginBottom: 10 }}>
                  <Text style={{ fontSize: 10, fontWeight: '800', color: '#1E40AF' }}>AUTO-SELECTED ENQUIRY</Text>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 2 }}>
                    {selectedEnquiry.customer_name} • #{selectedEnquiry.enquiry_id}
                  </Text>
                </View>
                <Text style={{ fontSize: 12, fontWeight: '700', marginBottom: 6 }}>Schedule Meeting (1 active per customer & property)</Text>
                <AutocompleteIdInput
                  label="Target Property"
                  placeholder="Search property ID, society, or location..."
                  value={meetingPropId}
                  onChangeId={setMeetingPropId}
                  entityType="property"
                  required
                />
                <View style={{ marginTop: 8 }}>
                  <DateTimePickerField
                    mode="datetime"
                    label="Meeting Date & Time"
                    value={meetingDate}
                    onChangeValue={setMeetingDate}
                    placeholder="Select date & time (or +2 hrs)"
                  />
                </View>
                <TextInput
                  style={[styles.formInput, { marginTop: 8 }]}
                  placeholder="Meeting location / notes"
                  value={meetingNotes}
                  onChangeText={setMeetingNotes}
                />
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { marginTop: 10, backgroundColor: '#1D4ED8' }]}
                  onPress={async () => {
                    if (!meetingPropId.trim()) {
                      showToast('Required', 'Please enter Property ID', 'error');
                      return;
                    }
                    const dt = meetingDate.trim() ? new Date(meetingDate.trim()) : new Date(Date.now() + 2 * 3600 * 1000);
                    try {
                      await mobileApi.scheduleMeeting({
                        enquiry_id: selectedEnquiry.enquiry_id,
                        property_id: meetingPropId.trim().toUpperCase(),
                        scheduled_at: dt.toISOString(),
                        notes: meetingNotes.trim() || undefined,
                      });
                      setMeetingPropId('');
                      setMeetingDate('');
                      setMeetingNotes('');
                      const res = await mobileApi.getMeetings({ enquiry_id: selectedEnquiry.enquiry_id });
                      setEnqMeetings(res.items || []);
                    } catch (err: any) {
                      showToast('Schedule Failed', err.message || 'Could not schedule meeting', 'error');
                    }
                  }}
                >
                  <Text style={styles.modalSubmitBtnText}>Schedule Meeting</Text>
                </TouchableOpacity>

                <Text style={{ fontSize: 12, fontWeight: '700', marginTop: 16, marginBottom: 6 }}>Scheduled Meetings</Text>
                {enqMeetings.map((m) => (
                  <View key={m.id} style={{ padding: 10, borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 8, marginBottom: 8 }}>
                    <Text style={{ fontWeight: '700', fontSize: 13 }}>{m.id} • {m.property_label || m.property_id}</Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>Status: {m.status?.toUpperCase()}</Text>
                    {(m.status === 'scheduled' || m.status === 'rescheduled') && (
                      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
                        <TouchableOpacity
                          style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#16A34A', paddingVertical: 6 }]}
                          onPress={async () => {
                            await mobileApi.completeMeeting(m.id, { outcome: 'deal_closed' });
                            setMeetingModalVisible(false);
                            setDealPropId(m.property_id);
                            setCloseDealVisible(true);
                          }}
                        >
                          <Text style={styles.modalSubmitBtnText}>Closing Deal</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.modalSubmitBtn, { flex: 1, backgroundColor: '#DC2626', paddingVertical: 6 }]}
                          onPress={async () => {
                            await mobileApi.completeMeeting(m.id, { outcome: 'meeting_fail', reason: 'Client did not finalize in meeting' });
                            const res = await mobileApi.getMeetings({ enquiry_id: selectedEnquiry.enquiry_id });
                            setEnqMeetings(res.items || []);
                          }}
                        >
                          <Text style={styles.modalSubmitBtnText}>Meeting Fail</Text>
                        </TouchableOpacity>
                      </View>
                    )}
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        </Modal>
      )}

      {/* Real Customer Directory Sort Modal */}
      {sortModalVisible && (
        <Modal
          visible={sortModalVisible}
          animationType="fade"
          transparent
          onRequestClose={() => setSortModalVisible(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { maxHeight: 440 }]}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>Sort Enquiries</Text>
                  <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                    Order customer leads and pipeline accounts
                  </Text>
                </View>
                <TouchableOpacity onPress={() => setSortModalVisible(false)}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <View style={{ gap: 8, marginVertical: 12 }}>
                {[
                  { id: 'newest', label: 'Newest Added First', icon: 'time-outline' },
                  { id: 'name_asc', label: 'Customer Name (A → Z)', icon: 'text-outline' },
                  { id: 'name_desc', label: 'Customer Name (Z → A)', icon: 'text-outline' },
                  { id: 'enquiries_desc', label: 'Most Active Enquiries', icon: 'document-text-outline' },
                  { id: 'oldest', label: 'Oldest Added First', icon: 'calendar-outline' },
                ].map((s) => (
                  <TouchableOpacity
                    key={s.id}
                    style={[
                      styles.sortOptionRow,
                      sortBy === s.id && styles.sortOptionRowActive,
                    ]}
                    onPress={() => {
                      setSortBy(s.id as any);
                      setSortModalVisible(false);
                    }}
                  >
                    <Ionicons
                      name={s.icon as any}
                      size={16}
                      color={sortBy === s.id ? '#1D4ED8' : '#6B7280'}
                      style={{ marginRight: 8 }}
                    />
                    <Text style={[styles.sortOptionText, sortBy === s.id && styles.sortOptionTextActive]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Full-Page Multi-Select Filter Screen (Matching Inventory Filters) */}
      {filterModalVisible && (
        <Modal visible={filterModalVisible} animationType="slide" onRequestClose={() => setFilterModalVisible(false)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
            <ScreenHeader
              title="Filter Enquiries"
              subtitle="Multi-select BHK, Budget, Furnishing & Urgency"
              onBack={() => setFilterModalVisible(false)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
                  <Text style={styles.formLabel}>Property Type / Configuration (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Commercial'].map((bhk) => {
                      const active = filterBhkList.includes(bhk);
                      return (
                        <TouchableOpacity
                          key={bhk}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterBhkList((prev) => (prev.includes(bhk) ? prev.filter((x) => x !== bhk) : [...prev, bhk]))}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{bhk}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>Budget Range (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {[
                      { id: 'under_25k', label: '< ₹25,000' },
                      { id: '25k_50k', label: '₹25k - ₹50k' },
                      { id: '50k_1l', label: '₹50k - ₹1 Lakh' },
                      { id: 'above_1l', label: '> ₹1 Lakh' },
                    ].map((pr) => {
                      const active = filterPriceRanges.includes(pr.id);
                      return (
                        <TouchableOpacity
                          key={pr.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterPriceRanges((prev) => (prev.includes(pr.id) ? prev.filter((x) => x !== pr.id) : [...prev, pr.id]))}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{pr.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>Transaction Type (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                    {[
                      { id: 'rent', label: 'For Rent' },
                      { id: 'sale', label: 'To Buy' },
                    ].map((tt) => {
                      const active = filterTransactions.includes(tt.id);
                      return (
                        <TouchableOpacity
                          key={tt.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterTransactions((prev) => (prev.includes(tt.id) ? prev.filter((x) => x !== tt.id) : [...prev, tt.id]))}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{tt.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>Furnishing (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {['Unfurnished', 'Semi-Furnished', 'Fully Furnished'].map((f) => {
                      const active = filterFurnishings.includes(f);
                      return (
                        <TouchableOpacity
                          key={f}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterFurnishings((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]))}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{f}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  <Text style={styles.formLabel}>Urgency / Flexibility (Multi-Select)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                    {[
                      { id: 'immediate', label: 'Immediate' },
                      { id: 'urgent', label: 'Urgent' },
                      { id: 'flexible', label: 'Flexible' },
                    ].map((p) => {
                      const active = filterPriorities.includes(p.id);
                      return (
                        <TouchableOpacity
                          key={p.id}
                          style={[styles.filterChip, active && styles.filterChipActive]}
                          onPress={() => setFilterPriorities((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                        >
                          <Text style={[styles.filterChipText, active && styles.filterChipTextActive]}>{p.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </ScrollView>

                <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                  <TouchableOpacity
                    style={[styles.modalCancelBtn, { flex: 1 }]}
                    onPress={() => {
                      setFilterBhkList([]);
                      setFilterPriceRanges([]);
                      setFilterTransactions([]);
                      setFilterFurnishings([]);
                      setFilterPriorities([]);
                      setFilterModalVisible(false);
                    }}
                  >
                    <Text style={styles.modalCancelBtnText}>Reset All</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.5 }]}
                    onPress={() => setFilterModalVisible(false)}
                  >
                    <Text style={styles.modalSubmitBtnText}>Apply Filters</Text>
                  </TouchableOpacity>
                </View>
          </View>
        </Modal>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F7F8FC',
  },
  searchHeader: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  headerTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563EB',
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
  },
  headerAddBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  sortBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchInputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
  },
  filterBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingVertical: 10,
  },
  filterScroll: {
    paddingHorizontal: 14,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#475569',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  urgencyLegendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  urgencyLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: themeTokens.colors.textSecondary,
    letterSpacing: 0.6,
  },
  hotPill: {
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  hotPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9B1C1C',
  },
  warmPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  warmPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
  },
  coldPill: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  coldPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#6B7280',
  },
  centered: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    marginTop: 8,
  },
  cardsScroll: {
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 105,
  },
  customerCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
    overflow: 'hidden',
    position: 'relative',
  },
  cornerUrgencyBadge: {
    position: 'absolute',
    top: 0,
    left: 0,
    paddingHorizontal: 14,
    paddingVertical: 4,
    borderBottomRightRadius: 16,
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  cornerUrgencyText: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  customerHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 8,
  },
  avatarCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#EBEBF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  customerName: {
    fontSize: 15,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  hotBadge: {
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  hotBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#9B1C1C',
  },
  custMetaText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 1,
  },
  dotsBtn: {
    padding: 4,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F9FAFB',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 10,
  },
  phoneText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  whatsappDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 'auto',
    gap: 4,
  },
  whatsappDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#10B981',
  },
  whatsappText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
  enquiriesSubheader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  enqCountText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.6,
  },
  matchScoreText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#059669',
  },
  nestedEnquiriesContainer: {
    gap: 8,
    marginBottom: 12,
  },
  enquiryItemBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    padding: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  enquiryItemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  enquiryIdText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  visitScheduledBadge: {
    backgroundColor: '#EBEBF7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  visitScheduledBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  enquiryReqText: {
    fontSize: 13,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  enquiryBudgetRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  enquiryBudgetText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  enquiryUpdatedText: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
  },
  actionButtonsRow: {
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
    marginTop: 8,
  },
  actionPillBtn: {
    flex: 1,
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    paddingVertical: 7,
    paddingHorizontal: 4,
    borderRadius: 8,
  },
  actionPillBtnText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  moreActionBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fabBtn: {
    position: 'absolute',
    bottom: 20,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 22,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 0,
    elevation: 0,
  },
  fabBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalContent: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 18,
    width: '100%',
    maxWidth: 480,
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
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingBottom: 10,
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  duplicateBanner: {
    backgroundColor: '#FDE8E8',
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F87171',
  },
  duplicateTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9B1C1C',
  },
  duplicateDesc: {
    fontSize: 11,
    color: '#7F1D1D',
    lineHeight: 16,
  },
  duplicateActionBtn: {
    backgroundColor: '#FFFFFF',
    borderRadius: 6,
    padding: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  duplicateActionBtnActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  duplicateActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  duplicateActionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  sectionHeadingText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  formLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    color: themeTokens.colors.textSecondary,
    marginTop: 10,
    marginBottom: 5,
  },
  formInput: {
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    backgroundColor: '#FFFFFF',
    marginBottom: 6,
    color: themeTokens.colors.textPrimary,
  },
  chipOption: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  chipOptionActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  chipOptionText: {
    fontSize: 11,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  chipOptionTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  priorityPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
  },
  priorityPillHotActive: {
    backgroundColor: '#FDE8E8',
    borderColor: '#EF4444',
  },
  priorityPillWarmActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#F59E0B',
  },
  priorityPillColdActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  priorityPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.textSecondary,
  },
  priorityPillTextActive: {
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  dropdownSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
  },
  dropdownSelectorText: {
    fontSize: 13,
    color: themeTokens.colors.textPrimary,
    fontWeight: '600',
  },
  segmentRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 6,
    backgroundColor: '#F3F4F6',
  },
  segmentBtnActive: {
    backgroundColor: '#1D4ED8',
  },
  segmentBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  segmentBtnTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    alignItems: 'center',
  },
  modalCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  modalSubmitBtn: {
    flex: 1.8,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderRadius: 10,
    backgroundColor: themeTokens.colors.primaryDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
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
  societyListItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  societyItemTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  societyItemSub: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  detailSpecBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  detailSpecLabel: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
  },
  detailSpecVal: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  contactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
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
  checkDuplicateHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 8,
  },
  checkDuplicateHeaderBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#991B1B',
  },
  liveSuggestionsDropdown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1D4ED8',
    borderRadius: 10,
    marginHorizontal: 16,
    marginTop: -4,
    marginBottom: 8,
    maxHeight: 240,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0,
    shadowRadius: 0,
    zIndex: 999,
  },
  liveSuggestionsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
  },
  liveSuggestionsHeaderText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  liveSuggestionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  liveSuggestionIconBox: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  liveSuggestionTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1E293B',
    maxWidth: 200,
  },
  liveSuggestionSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  badgePillSmall: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#FFFFFF',
  },
  sortOptionRowActive: {
    borderColor: '#1D4ED8',
    backgroundColor: '#EFF6FF',
  },
  sortOptionText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#374151',
  },
  sortOptionTextActive: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
});
