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
  Linking,
  Alert,
  KeyboardAvoidingView,
  Platform,
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import { showToast } from '../utils/toast';
import { ScreenHeader } from '../components/ScreenHeader';
import { ToastHost } from '../components/ToastHost';
import { EmptyState } from '../components/ui/EmptyState';
import { SkeletonCardList } from '../components/ui/Skeleton';
import {
  mobileApi,
  MobileProperty,
  MobileSociety,
  MobileMasterOption,
  AutocompleteSuggestion,
  validateMobileNumber,
  onDataMutated,
} from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { PropertyDetailScreen } from './PropertyDetailScreen';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';

interface InventoryScreenProps {
  onAddProperty?: () => void;
  onSelectProperty?: (propertyId: string) => void;
  initialAction?: string;
  onActionHandled?: () => void;
  targetPropertyId?: string;
  targetPropertyTab?: 'specs' | 'owner' | 'followups' | 'verification' | 'timeline';
  onClearTargetPropertyId?: () => void;
  onScheduleVisitForProperty?: (propertyId: string) => void;
  userRole?: string;
  defaultIsExternal?: boolean;
  lockPropertyVia?: boolean;
  forceOpenAddModal?: boolean;
  onCloseAddModal?: () => void;
  onPropertyCreated?: (prop: MobileProperty) => void;
}

export const InventoryScreen: React.FC<InventoryScreenProps> = ({
  initialAction,
  onActionHandled,
  targetPropertyId,
  targetPropertyTab,
  onClearTargetPropertyId,
  onScheduleVisitForProperty,
  userRole,
  defaultIsExternal = false,
  lockPropertyVia = false,
  forceOpenAddModal = false,
  onCloseAddModal,
  onPropertyCreated,
}) => {
  const canModifyInventory = ['super_admin', 'admin'].includes((userRole || '').toLowerCase()) || forceOpenAddModal;
  const [properties, setProperties] = useState<MobileProperty[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'Available' | 'New' | 'Policy15' | 'External' | 'Rented' | 'Archives'>('Available');

  // Live Autocomplete Suggestions
  const [liveSuggestions, setLiveSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [isSearchSuggestionsOpen, setIsSearchSuggestionsOpen] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchDebounceRef = useRef<any>(null);

  // Filter & Sort Modals
  const [filterModalVisible, setFilterModalVisible] = useState(false);
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [sortBy, setSortBy] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [filterBhkList, setFilterBhkList] = useState<string[]>([]);
  const [filterPriceRanges, setFilterPriceRanges] = useState<string[]>([]);
  const [filterFurnishings, setFilterFurnishings] = useState<string[]>([]);

  // Add Property Modal State
  const [addModalVisible, setAddModalVisible] = useState(Boolean(forceOpenAddModal));
  const [societies, setSocieties] = useState<MobileSociety[]>([]);
  const [propertyTypes, setPropertyTypes] = useState<MobileMasterOption[]>([]);
  const [locations, setLocations] = useState<MobileMasterOption[]>([]);

  // Form State
  const [formTransaction, setFormTransaction] = useState<'rent' | 'sale'>('rent');
  const [formPropertyVia, setFormPropertyVia] = useState<'owner' | 'broker'>(defaultIsExternal ? 'broker' : 'owner');
  const [formPropertyType, setFormPropertyType] = useState('3 BHK');
  const [formPropertyTypes, setFormPropertyTypes] = useState<string[]>(['3 BHK']);
  const [formFloor, setFormFloor] = useState('');
  const [formTower, setFormTower] = useState('');
  const [formSocietyId, setFormSocietyId] = useState('');
  const [formSocietyName, setFormSocietyName] = useState('');
  const [formLocation, setFormLocation] = useState('');
  const [formLocationOther, setFormLocationOther] = useState('');
  const [formPrice, setFormPrice] = useState('');
  const [formNegotiable, setFormNegotiable] = useState(true);
  const [formMaintenanceMode, setFormMaintenanceMode] = useState<'included' | 'extra'>('extra');
  const [formMaintenanceAmount, setFormMaintenanceAmount] = useState('');
  const [formSecurityDeposit, setFormSecurityDeposit] = useState('');
  const [formTenantType, setFormTenantType] = useState('Family');
  const [formTenantTypes, setFormTenantTypes] = useState<string[]>(['Family']);
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formOwnerPhone, setFormOwnerPhone] = useState('');
  const [formAgentName, setFormAgentName] = useState('');
  const [formAgentPhone, setFormAgentPhone] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formAvailableDate, setFormAvailableDate] = useState('');
  const [formAreaSqft, setFormAreaSqft] = useState('');
  const [formFurnishing, setFormFurnishing] = useState<'Semi' | 'Fully' | 'Raw'>('Semi');
  const [formFurnishingOptions, setFormFurnishingOptions] = useState<string[]>(['Semi-Furnished']);
  const [formGeneratedVia, setFormGeneratedVia] = useState('Phone Call');
  const [formGeneratedViaOtherName, setFormGeneratedViaOtherName] = useState('');
  const [formGeneratedViaOtherPhone, setFormGeneratedViaOtherPhone] = useState('');
  const [formGeneratedViaOtherDetails, setFormGeneratedViaOtherDetails] = useState('');
  const [formOwnerBrokerage, setFormOwnerBrokerage] = useState(true);
  const [form15DayPolicy, setForm15DayPolicy] = useState(false);
  const [formPolicySigned, setFormPolicySigned] = useState(false);
  const [formAdditionalCharges, setFormAdditionalCharges] = useState<
    Array<{ name: string; amount: string; frequency: 'one_time' | 'monthly' }>
  >([]);
  const [showAddChargeModal, setShowAddChargeModal] = useState(false);
  const [newChargeType, setNewChargeType] = useState<'Move-in' | 'Document' | 'Club Charge' | 'Other'>('Move-in');
  const [chargeDrafts, setChargeDrafts] = useState<{
    'Move-in': { amount: string; frequency: 'one_time' | 'monthly' };
    'Document': { amount: string; frequency: 'one_time' | 'monthly' };
    'Club Charge': { amount: string; frequency: 'one_time' | 'monthly' };
    'Other': { name: string; amount: string; frequency: 'one_time' | 'monthly' };
  }>({
    'Move-in': { amount: '', frequency: 'one_time' },
    'Document': { amount: '', frequency: 'one_time' },
    'Club Charge': { amount: '', frequency: 'monthly' },
    'Other': { name: '', amount: '', frequency: 'one_time' },
  });
  const [societyModalVisible, setSocietyModalVisible] = useState(false);
  const [societySearch, setSocietySearch] = useState('');
  const [addingOtherSociety, setAddingOtherSociety] = useState(false);
  const [newSocietyName, setNewSocietyName] = useState('');
  const [savingNewSociety, setSavingNewSociety] = useState(false);
  const [savingProperty, setSavingProperty] = useState(false);

  // Detail Modal State
  const [detailProperty, setDetailProperty] = useState<MobileProperty | null>(null);
  const [pendingDetailTab, setPendingDetailTab] = useState<'specs' | 'owner' | 'followups' | 'verification' | 'timeline' | undefined>(undefined);
  useLockRootTabSwipe(
    Boolean(detailProperty) || addModalVisible || societyModalVisible || showAddChargeModal || filterModalVisible || sortModalVisible
  );

  useEffect(() => {
    if ((initialAction === 'new' || initialAction === 'ADD_PROPERTY') && canModifyInventory) {
      setAddModalVisible(true);
    }
    if (initialAction && onActionHandled) onActionHandled();
  }, [initialAction, canModifyInventory]);

  useEffect(() => {
    if (targetPropertyId) {
      setPendingDetailTab(targetPropertyTab);
      const targetUpper = targetPropertyId.trim().toUpperCase();
      const found = properties.find((p) => p.property_id.toUpperCase() === targetUpper || p.id === targetPropertyId);
      if (found) {
        setDetailProperty(found);
      } else {
        mobileApi.getProperty(targetPropertyId).then((p) => {
          if (p) setDetailProperty(p);
        }).catch((err) => {
          console.warn('Could not load target property:', err);
        });
      }
      if (onClearTargetPropertyId) onClearTargetPropertyId();
    }
  }, [targetPropertyId]);

  const handleSearchTextChange = (text: string) => {
    setSearchQuery(text);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);

    if (text.trim().length >= 1) {
      setSearchLoading(true);
      searchDebounceRef.current = setTimeout(async () => {
        try {
          const res = await mobileApi.getSuggestions(text.trim(), 'property', 6);
          setLiveSuggestions(res.suggestions || []);
          setIsSearchSuggestionsOpen((res.suggestions || []).length > 0);
        } catch {
          setLiveSuggestions([]);
        } finally {
          setSearchLoading(false);
        }
        fetchPropertiesWithQuery(text.trim());
      }, 250);
    } else {
      setLiveSuggestions([]);
      setIsSearchSuggestionsOpen(false);
      setSearchLoading(false);
      searchDebounceRef.current = setTimeout(() => {
        fetchPropertiesWithQuery('');
      }, 250);
    }
  };

  const fetchPropertiesWithQuery = async (queryText?: string) => {
    try {
      const q = queryText !== undefined ? queryText : searchQuery;
      const isExtFilter = statusFilter === 'External' ? true : (statusFilter === 'Rented' || statusFilter === 'Archives') ? undefined : false;
      const includeArch = statusFilter === 'Archives';
      let items: MobileProperty[] = [];

      if (statusFilter === 'Rented') {
        const [rentRes, soldRes] = await Promise.all([
          mobileApi.getProperties(q.trim() || undefined, undefined, 'rented', undefined, false, 100),
          mobileApi.getProperties(q.trim() || undefined, undefined, 'sold', undefined, false, 100),
        ]);
        const seen = new Set<string>();
        [...(rentRes.items || []), ...(soldRes.items || [])].forEach((p) => {
          if (!seen.has(p.property_id)) {
            seen.add(p.property_id);
            items.push(p);
          }
        });
      } else if (statusFilter === 'Available' || statusFilter === 'External') {
        const [availRes, resRes, negRes] = await Promise.all([
          mobileApi.getProperties(q.trim() || undefined, undefined, 'available', isExtFilter, false, 100),
          mobileApi.getProperties(q.trim() || undefined, undefined, 'reserved', isExtFilter, false, 100),
          mobileApi.getProperties(q.trim() || undefined, undefined, 'under_negotiation', isExtFilter, false, 100),
        ]);
        const seen = new Set<string>();
        [...(availRes.items || []), ...(resRes.items || []), ...(negRes.items || [])].forEach((p) => {
          if (!seen.has(p.property_id)) {
            seen.add(p.property_id);
            items.push(p);
          }
        });
      } else if (statusFilter === 'Policy15') {
        const res = await mobileApi.getProperties(q.trim() || undefined, undefined, 'available', false, false, 100);
        items = res.items || [];
      } else {
        const apiStatus = statusFilter === 'Archives' ? 'archived' : 'available';
        const res = await mobileApi.getProperties(q.trim() || undefined, undefined, apiStatus, isExtFilter, includeArch, 100);
        items = res.items || [];
      }

      if (statusFilter === 'Available') {
        items = items.filter((p: any) => (p.status === 'available' || p.status === 'reserved' || p.status === 'under_negotiation') && !p.is_external);
      } else if (statusFilter === 'New') {
        items = items.filter((p: any) => {
          if (p.status !== 'available' || p.is_external) return false;
          const created = new Date(p.created_at || 0).getTime();
          const updated = new Date(p.updated_at || p.created_at || 0).getTime();
          return !p.is_verified && Math.abs(updated - created) < 10000;
        });
      } else if (statusFilter === 'Policy15') {
        items = items.filter((p: any) => p.status === 'available' && !p.is_external && (p.policy_plan === '15_days' || Boolean(p.policy_15_day) || p.priority_status === 'top_priority'));
      } else if (statusFilter === 'External') {
        items = items.filter((p: any) => (p.status === 'available' || p.status === 'reserved' || p.status === 'under_negotiation') && Boolean(p.is_external));
      } else if (statusFilter === 'Rented') {
        items = items.filter((p: any) => p.status === 'rented' || p.status === 'sold');
      } else if (statusFilter === 'Archives') {
        items = items.filter((p: any) => p.status === 'archived' || p.status === 'unavailable');
      }

      items.sort((a: any, b: any) => {
        if (statusFilter === 'Archives') {
          return new Date(b.archived_at || b.updated_at || b.created_at || 0).getTime() - new Date(a.archived_at || a.updated_at || a.created_at || 0).getTime();
        }
        return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
      });

      // Multi-select extended filters
      if (filterBhkList.length > 0) {
        items = items.filter((p) =>
          filterBhkList.some((b) => (p.property_type || '').toLowerCase().includes(b.toLowerCase()))
        );
      }
      if (filterPriceRanges.length > 0) {
        items = items.filter((p) => {
          const amt = p.expected_amount || 0;
          return filterPriceRanges.some((pr) => {
            if (pr === 'under_25k') return amt < 25000;
            if (pr === '25k_50k') return amt >= 25000 && amt <= 50000;
            if (pr === '50k_1l') return amt > 50000 && amt <= 100000;
            if (pr === 'above_1l') return amt > 100000;
            return true;
          });
        });
      }
      if (filterFurnishings.length > 0) {
        const normFurn = (v: string) => {
          const s = String(v || '').toLowerCase().replace(/[-_\s]+/g, '');
          if (s === 'furnished' || s === 'fullyfurnished') return 'fullyfurnished';
          if (s === 'semifurnished' || s === 'semi') return 'semifurnished';
          return s;
        };
        items = items.filter((p) => {
          const pFurns: string[] = [
            ...(Array.isArray((p as any).furnishing_options) ? (p as any).furnishing_options : []),
            ...((p as any).furnishing ? String((p as any).furnishing).split(',') : []),
          ]
            .map((x: string) => normFurn(x))
            .filter(Boolean);
          return filterFurnishings.some((f) => pFurns.includes(normFurn(f)));
        });
      }

      // Sort (keep 15-Day Policy / Top Priority at top by default for Admin)
      const isTop15 = (p: any) => p.policy_plan === '15_days' || p.priority_status === 'top_priority';
      if (sortBy === 'price_asc') {
        items.sort((a, b) => (a.expected_amount || 0) - (b.expected_amount || 0));
      } else if (sortBy === 'price_desc') {
        items.sort((a, b) => (b.expected_amount || 0) - (a.expected_amount || 0));
      } else if (sortBy === 'newest') {
        items.sort((a, b) => {
          if (canModifyInventory) {
            const aTop = isTop15(a) ? 1 : 0;
            const bTop = isTop15(b) ? 1 : 0;
            if (aTop !== bTop) return bTop - aTop;
          }
          return new Date(b.created_at || '').getTime() - new Date(a.created_at || '').getTime();
        });
      }

      setProperties(items);
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchProperties = () => fetchPropertiesWithQuery();

  const fetchDropdowns = async () => {
    try {
      const [socRes, ptRes, locRes] = await Promise.all([
        mobileApi.getSocieties(),
        mobileApi.getMasterData('property_type'),
        mobileApi.getMasterData('location'),
      ]);
      setSocieties(socRes);
      if (socRes.length > 0) {
        setFormSocietyId(socRes[0].society_id || socRes[0].id);
        setFormSocietyName(socRes[0].name);
      }
      setPropertyTypes(ptRes);
      if (ptRes.length > 0) setFormPropertyType(ptRes[0].value);
      setLocations(locRes);
      if (locRes.length > 0) setFormLocation(locRes[0].value);
    } catch {
      // fallback
    }
  };

  useEffect(() => {
    fetchProperties();
    fetchDropdowns();
  }, [statusFilter, filterBhkList, filterPriceRanges, filterFurnishings, sortBy]);

  const fetchPropertiesRef = React.useRef(fetchProperties);
  fetchPropertiesRef.current = fetchProperties;

  useEffect(() => {
    const unsubMutation = onDataMutated(() => {
      fetchPropertiesRef.current();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchPropertiesRef.current();
    });
    const timer = setInterval(() => {
      fetchPropertiesRef.current();
    }, 5000);
    return () => {
      unsubMutation();
      sub.remove();
      clearInterval(timer);
    };
  }, [statusFilter, filterBhkList, filterPriceRanges, filterFurnishings, sortBy]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchProperties();
  };

  const handleShareWhatsApp = (item: MobileProperty) => {
    const priceStr =
      item.transaction_type === 'rent'
        ? `₹${item.expected_amount.toLocaleString('en-IN')}/month`
        : `₹${(item.expected_amount / 10000000).toFixed(2)} Cr`;
    const text =
      `*Property Ref #${item.property_id}*\n` +
      `*Type:* ${item.property_type} (${item.transaction_type.toUpperCase()})\n` +
      `*Society:* ${item.society_name}, ${item.location}\n` +
      `*Expected Price:* ${priceStr}\n` +
      `*Tenant Preference:* ${item.tenant_type || 'Family / Bachelors'}\n\n` +
      `_Shared via G² Brothers CRM_`;

    Linking.openURL(`whatsapp://send?text=${encodeURIComponent(text)}`).catch(() => {
      showToast('Notice', 'WhatsApp is not installed on this device.', 'info');
    });
  };

  const handleAddChargeItem = () => {
    const toAdd: Array<{ name: string; amount: string; frequency: 'one_time' | 'monthly' }> = [];
    (['Move-in', 'Document', 'Club Charge'] as const).forEach((k) => {
      const amt = chargeDrafts[k].amount.trim();
      if (amt && !isNaN(Number(amt)) && Number(amt) > 0) {
        toAdd.push({ name: k, amount: amt, frequency: chargeDrafts[k].frequency });
      }
    });
    const otherName = chargeDrafts['Other'].name.trim();
    const otherAmt = chargeDrafts['Other'].amount.trim();
    if (otherAmt && !isNaN(Number(otherAmt)) && Number(otherAmt) > 0) {
      if (!otherName) {
        showToast('Other Charge Name', 'Please enter a name for Other charge.', 'error');
        return;
      }
      toAdd.push({ name: otherName, amount: otherAmt, frequency: chargeDrafts['Other'].frequency });
    }
    if (toAdd.length === 0) {
      showToast('Charge Details', 'Please enter an amount for at least one charge.', 'error');
      return;
    }
    setFormAdditionalCharges((prev) => {
      const next = [...prev];
      toAdd.forEach((item) => {
        const idx = next.findIndex((x) => x.name.toLowerCase() === item.name.toLowerCase());
        if (idx >= 0) next[idx] = item;
        else next.push(item);
      });
      return next;
    });
    setNewChargeType('Move-in');
    setChargeDrafts({
      'Move-in': { amount: '', frequency: 'one_time' },
      'Document': { amount: '', frequency: 'one_time' },
      'Club Charge': { amount: '', frequency: 'monthly' },
      'Other': { name: '', amount: '', frequency: 'one_time' },
    });
    setShowAddChargeModal(false);
  };

  const handleRemoveChargeItem = (index: number) => {
    setFormAdditionalCharges(formAdditionalCharges.filter((_, idx) => idx !== index));
  };

  const handleCreateProperty = async () => {
    const cleanPrice = formPrice.trim();
    const cleanOwnerName = formOwnerName.trim();
    const cleanOwnerPhone = formOwnerPhone.trim();
    const cleanAgentName = formAgentName.trim();
    const cleanAgentPhone = formAgentPhone.trim();
    const isExtCreate = formPropertyVia === 'broker';

    if (!cleanPrice) {
      showToast('Required Field', 'Please fill expected price/rent amount.', 'error');
      return;
    }

    if (!isExtCreate) {
      if (!cleanOwnerName || cleanOwnerName.length < 2) {
        showToast('Required Field', 'Property Owner Name is compulsory (min 2 characters).', 'error');
        return;
      }

      const ownerPhoneVal = validateMobileNumber(cleanOwnerPhone, 'Property Owner Mobile Number');
      if (!ownerPhoneVal.valid) {
        showToast('Compulsory Mobile Number', ownerPhoneVal.error, 'error');
        return;
      }
    } else {
      if (!cleanAgentName || cleanAgentName.length < 2) {
        showToast('Required Field', 'Broker Name is compulsory (min 2 characters).', 'error');
        return;
      }
      const brokerPhoneVal = validateMobileNumber(cleanAgentPhone, 'Broker Mobile Number');
      if (!brokerPhoneVal.valid) {
        showToast('Compulsory Mobile Number', brokerPhoneVal.error, 'error');
        return;
      }
      if (cleanOwnerPhone) {
        const ownerPhoneVal = validateMobileNumber(cleanOwnerPhone, 'Property Owner Mobile Number');
        if (!ownerPhoneVal.valid) {
          showToast('Invalid Mobile Number', ownerPhoneVal.error, 'error');
          return;
        }
      }
    }

    setSavingProperty(true);
    try {
      const finalNotes = formNotes.trim();

      const resolvedLocation = formLocation === 'OTHER' ? formLocationOther.trim() : formLocation.trim();
      if (!resolvedLocation) {
        showToast('Location Required', 'Please select or enter a location.', 'error');
        setSavingProperty(false);
        return;
      }

      const payload: any = {
        transaction_type: formTransaction,
        property_type: formPropertyType,
        floor: formFloor.trim() || undefined,
        tower: formTower.trim() || undefined,
        society_id: formSocietyId || (societies[0]?.society_id || 'SOC0001'),
        location: resolvedLocation,
        expected_amount: parseFloat(cleanPrice),
        negotiable: formNegotiable,
        maintenance_mode: formMaintenanceMode,
        owner_name: cleanOwnerName,
        owner_phone: cleanOwnerPhone,
        tenant_type: formTenantTypes.length > 0 ? formTenantTypes.join(', ') : formTenantType,
        area_sqft: formAreaSqft ? parseFloat(formAreaSqft) : undefined,
        furnishing: formFurnishingOptions[0] || formFurnishing,
        furnishing_options: formFurnishingOptions.length > 0 ? formFurnishingOptions : [formFurnishing],
        generated_via: isExtCreate ? undefined : formGeneratedVia,
        generated_via_other: (!isExtCreate && formGeneratedVia === 'Reference') ? {
          name: formGeneratedViaOtherName.trim() || undefined,
          phone: formGeneratedViaOtherPhone.trim() || undefined,
          details: formGeneratedViaOtherDetails.trim() || undefined,
        } : undefined,
        owner_giving_brokerage: isExtCreate ? false : formOwnerBrokerage,
        policy_plan: isExtCreate ? 'none' : (form15DayPolicy ? '15_days' : 'none'),
        policy_agreement_signed: isExtCreate ? false : (form15DayPolicy ? formPolicySigned : false),
        priority_status: isExtCreate ? 'normal' : (form15DayPolicy && formPolicySigned ? 'top_priority' : 'normal'),
        notes: finalNotes || undefined,
      };

      if (formAvailableDate) {
        payload.possession_date = formAvailableDate;
      }

      if (formTransaction === 'rent') {
        if (formMaintenanceMode === 'extra' && formMaintenanceAmount) {
          payload.maintenance_amount = parseFloat(formMaintenanceAmount);
        }
        if (formSecurityDeposit) {
          payload.security_deposit = parseFloat(formSecurityDeposit);
        }
      }

      if (!isExtCreate) {
        // Owner property: do not send agent fields
      } else {
        if (cleanAgentName) payload.agent_name = cleanAgentName;
        if (cleanAgentPhone) payload.agent_phone = cleanAgentPhone;
      }

      if (formAdditionalCharges.length > 0) {
        payload.additional_charges = formAdditionalCharges.map((c) => ({
          name: c.name,
          amount: parseFloat(c.amount) || 0,
          frequency: c.frequency,
        }));
      }

      payload.is_external = isExtCreate;
      if (formLocation === 'OTHER' && resolvedLocation) {
        try {
          await mobileApi.createMasterDataOption('location', resolvedLocation);
        } catch {
          // Ignore if location already exists in master data
        }
        try {
          const refreshedLocs = await mobileApi.getMasterData('location');
          if (Array.isArray(refreshedLocs)) setLocations(refreshedLocs);
        } catch {}
      }
      const createdProp = await mobileApi.createProperty(payload);
      showToast('Property Added', payload.is_external ? 'External property added to inventory.' : 'Property added to inventory.', 'success');
      setAddModalVisible(false);
      if (onPropertyCreated && createdProp) {
        onPropertyCreated(createdProp);
        return;
      }
      if (onCloseAddModal) onCloseAddModal();
      setFormPrice('');
      setFormFloor('');
      setFormLocationOther('');
      setFormOwnerName('');
      setFormOwnerPhone('');
      setFormAgentName('');
      setFormAgentPhone('');
      setFormMaintenanceAmount('');
      setFormSecurityDeposit('');
      setFormAdditionalCharges([]);
      setFormAvailableDate('');
      setFormNotes('');
      if (formLocation === 'OTHER' && resolvedLocation) {
        setLocations((prev) =>
          prev.some((l) => l.value.toLowerCase() === resolvedLocation.toLowerCase())
            ? prev
            : [...prev, { id: resolvedLocation, category: 'location', value: resolvedLocation, is_active: true }]
        );
      }
      fetchProperties();
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to create property.', 'error');
    } finally {
      setSavingProperty(false);
    }
  };

  const formatPrice = (p: MobileProperty) => {
    if (p.transaction_type === 'rent') {
      return `₹${p.expected_amount.toLocaleString('en-IN')}`;
    }
    if (p.expected_amount >= 10000000) {
      return `₹${(p.expected_amount / 10000000).toFixed(2)} Cr`;
    }
    return `₹${(p.expected_amount / 100000).toFixed(2)} L`;
  };

  // Pipeline total calculation
  const totalPipelineValue = properties.reduce((acc, p) => acc + (p.expected_amount || 0), 0);
  const pipelineStr =
    totalPipelineValue >= 10000000
      ? `₹${(totalPipelineValue / 10000000).toFixed(2)} Cr`
      : `₹${(totalPipelineValue / 100000).toFixed(2)} L`;

  const AddFormWrapper: any = forceOpenAddModal ? View : Modal;
  const addFormWrapperProps = forceOpenAddModal
    ? { style: { flex: 1 } }
    : {
        visible: addModalVisible,
        animationType: 'slide' as const,
        transparent: false,
        onRequestClose: () => {
          setAddModalVisible(false);
          if (onCloseAddModal) onCloseAddModal();
        },
      };

  return (
    <View style={styles.container}>
      {!forceOpenAddModal && (
      <>
      {/* Stitch Inventory Header */}
      <View style={styles.headerWrapper}>
        <View style={styles.headerTopRow}>
          <View>
            <Text style={styles.headerTitle}>Properties</Text>
          </View>
          {canModifyInventory && (
            <TouchableOpacity
              style={styles.headerAddBtn}
              onPress={() => setAddModalVisible(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.headerAddBtnText}>Add Property</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Search & Filter Row */}
        <View style={styles.searchHeader}>
          <View style={styles.searchInputBox}>
            <Ionicons name="search" size={16} color={themeTokens.colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search by society, property ID or configuration..."
              value={searchQuery}
              onChangeText={handleSearchTextChange}
              onSubmitEditing={fetchProperties}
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
            style={[styles.iconBtn, (filterBhkList.length > 0 || filterPriceRanges.length > 0 || filterFurnishings.length > 0) && { backgroundColor: '#EFF6FF', borderColor: '#2563EB' }]}
            onPress={() => setFilterModalVisible(true)}
          >
            <Ionicons
              name="options-outline"
              size={18}
              color={(filterBhkList.length > 0 || filterPriceRanges.length > 0 || filterFurnishings.length > 0) ? '#2563EB' : '#020912'}
            />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.iconBtn, sortBy !== 'newest' && { backgroundColor: '#EFF6FF', borderColor: '#2563EB' }]}
            onPress={() => setSortModalVisible(true)}
          >
            <Ionicons
              name="swap-vertical"
              size={18}
              color={sortBy !== 'newest' ? '#2563EB' : '#020912'}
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
          <ScrollView style={{ maxHeight: 200 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
          {liveSuggestions.map((sug) => (
            <TouchableOpacity
              key={sug.id}
              style={styles.liveSuggestionRow}
              onPress={() => {
                setSearchQuery(sug.id);
                setIsSearchSuggestionsOpen(false);
                const matched = properties.find((p) => p.property_id === sug.id);
                if (matched) {
                  setDetailProperty(matched);
                } else {
                  fetchPropertiesWithQuery(sug.id);
                }
              }}
              activeOpacity={0.7}
            >
              <View style={styles.liveSuggestionIconBox}>
                <Ionicons name="home" size={14} color="#1D4ED8" />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                  <Text style={styles.liveSuggestionTitle} numberOfLines={1}>
                    {sug.title}
                  </Text>
                  <View
                    style={[
                      styles.badgePillSmall,
                      { backgroundColor: sug.badge.toUpperCase() === 'AVAILABLE' ? '#DEF7EC' : '#FDE8E8' },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 9,
                        fontWeight: '700',
                        color: sug.badge.toUpperCase() === 'AVAILABLE' ? '#03543F' : '#9B1C1C',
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
          </ScrollView>
        </View>
      )}

      {/* Filter Chips Bar matching Stitch Image 1 */}
      <View style={styles.filterBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {[
            { id: 'Available', label: 'Available' },
            { id: 'External', label: 'External' },
            ...(canModifyInventory ? [{ id: 'Policy15', label: '15-Day Policy' }] : []),
            ...(canModifyInventory ? [{ id: 'Rented', label: 'Rent Out' }] : []),
            ...(canModifyInventory ? [{ id: 'Archives', label: 'Unavailable' }] : []),
          ].map((chip) => (
            <TouchableOpacity
              key={chip.id}
              style={[styles.filterChip, statusFilter === chip.id && styles.filterChipActive]}
              onPress={() => setStatusFilter(chip.id as any)}
            >
              <Text style={[styles.filterChipText, statusFilter === chip.id && styles.filterChipTextActive]}>
                {chip.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Property Cards List */}
      {loading ? (
        <SkeletonCardList count={4} />
      ) : (
        <ScrollView
          contentContainerStyle={styles.cardsScroll}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          <FadeSlideIn distance={8} duration={220}>
          {properties.length === 0 ? (
            <EmptyState
              title="No Properties Found"
              description={
                canModifyInventory
                  ? 'No properties match your active filter. Use the Add Property button to add one.'
                  : 'No properties match your current search or filter.'
              }
              actionLabel={canModifyInventory ? 'Add Property' : undefined}
              onAction={canModifyInventory ? () => setAddModalVisible(true) : undefined}
              iconName="home-outline"
            />
          ) : (
            properties.map((item) => {
              const vc = (item as any).verification_checklist || {};
              const is15Day = (item as any).policy_plan === '15_days' || Boolean((item as any).policy_15_day);
              const photosDone = Boolean(vc.photos_collected?.checked);
              const videoDone = Boolean(vc.video_collected?.checked);
              const listedDone = Boolean(vc.posted_listed?.checked);
              const isVerified = Boolean(photosDone && videoDone);
              const areaStr = (item as any).area_sqft ? `${(item as any).area_sqft} Sq.ft` : null;
              const floorStr = (item as any).floor ? `Floor - ${(item as any).floor}` : null;
              const towerStr = (item as any).tower ? `Tower - ${(item as any).tower}` : null;
              const furnStr = (item as any).furnishing
                ? String((item as any).furnishing).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                : null;
              const specChips = [furnStr, floorStr, towerStr, areaStr, item.location].filter(Boolean) as string[];

              return (
                <TouchableOpacity
                  key={item.property_id}
                  style={[styles.propertyCard, { paddingHorizontal: 13, paddingBottom: 12, paddingTop: 22, marginBottom: 10, overflow: 'hidden', position: 'relative' }]}
                  onPress={() => setDetailProperty(item)}
                  activeOpacity={0.88}
                >
                  {/* Top-Center Phone-Style Notch: Property Status */}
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
                        item.status === 'available'
                          ? '#DCFCE7'
                          : item.status === 'rented' || item.status === 'sold'
                          ? '#EFF6FF'
                          : item.status === 'reserved'
                          ? '#FEF3C7'
                          : '#FEE2E2',
                      borderWidth: 1,
                      borderTopWidth: 0,
                      borderColor:
                        item.status === 'available'
                          ? '#BBF7D0'
                          : item.status === 'rented' || item.status === 'sold'
                          ? '#BFDBFE'
                          : item.status === 'reserved'
                          ? '#FDE68A'
                          : '#FECACA',
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 9.5,
                        fontWeight: '800',
                        color:
                          item.status === 'available'
                            ? '#16A34A'
                            : item.status === 'rented' || item.status === 'sold'
                            ? '#2563EB'
                            : item.status === 'reserved'
                            ? '#B45309'
                            : '#DC2626',
                      }}
                    >
                      {[
                        item.is_external ? 'Broker' : 'Owner',
                        item.status === 'archived' || item.status === 'unavailable'
                          ? 'Unavailable'
                          : item.status === 'rented' || item.status === 'sold'
                          ? 'Rent Out / Closed'
                          : item.status === 'reserved'
                          ? 'Deal in Progress'
                          : item.status === 'under_negotiation'
                          ? 'Under Negotiation'
                          : 'Available',
                        !item.is_external && is15Day ? '15D' : null,
                      ]
                        .filter(Boolean)
                        .join(' | ')}
                    </Text>
                  </View>

                  {/* Row 1: Top-Left #ID | Top-Right Price */}
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Text style={styles.propIdText}>#{item.property_id}</Text>
                    <Text style={styles.priceValue}>{formatPrice(item)}</Text>
                  </View>

                  {/* Row 2: Society Name & Config */}
                  <Text style={[styles.propertyTitle, { marginTop: 6, fontSize: 14, lineHeight: 19 }]} numberOfLines={1}>
                    {item.society_name} · {item.property_type}
                  </Text>

                  {/* Row 3: Scannable Spec Chips */}
                  {specChips.length > 0 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 7 }}>
                      {specChips.map((chip, cIdx) => (
                        <View
                          key={`${chip}-${cIdx}`}
                          style={{
                            backgroundColor: '#F8FAFC',
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 6,
                          }}
                        >
                          <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#475569' }} numberOfLines={1}>
                            {chip}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                  {(item.status === 'archived' || item.status === 'unavailable') && item.unavailable_reason ? (
                    <Text style={{ fontSize: 11, color: '#DC2626', fontWeight: '600', marginTop: 3 }} numberOfLines={2}>
                      Reason: {item.unavailable_reason}
                    </Text>
                  ) : null}

                  {/* Row 4: 15-Day Policy 3-Step Readiness Strip (Internal Only) */}
                  {!item.is_external && canModifyInventory && is15Day && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                      {[
                        { label: 'Photos', done: photosDone },
                        { label: 'Video', done: videoDone },
                        { label: 'Listed', done: listedDone },
                      ].map((step) => (
                        <View
                          key={step.label}
                          style={{
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 4,
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 99,
                            backgroundColor: step.done ? '#DCFCE7' : '#FEF3C7',
                          }}
                        >
                          <Ionicons
                            name={step.done ? 'checkmark-circle' : 'ellipse-outline'}
                            size={12}
                            color={step.done ? '#16A34A' : '#D97706'}
                          />
                          <Text style={{ fontSize: 10, fontWeight: '700', color: step.done ? '#166534' : '#92400E' }}>
                            {step.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {/* Hairline Footer */}
                  <View style={styles.stitchCardFooter}>
                    {item.is_external ? (
                      <View />
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: isVerified ? '#16A34A' : '#D97706',
                          }}
                        />
                        <Text style={styles.verifiedLabel}>
                          {isVerified ? 'Verified' : 'Pending Verification'}
                        </Text>
                      </View>
                    )}

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                      {(item as any).owner_phone ? (
                        <TouchableOpacity
                          onPress={() => Linking.openURL(`tel:${(item as any).owner_phone}`).catch(() => { })}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="call-outline" size={16} color="#16A34A" />
                        </TouchableOpacity>
                      ) : null}
                      <TouchableOpacity
                        onPress={() => handleShareWhatsApp(item)}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="share-social-outline" size={17} color="#64748B" />
                      </TouchableOpacity>
                      <Text style={styles.dossierLinkText}>Details →</Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
          </FadeSlideIn>
        </ScrollView>
      )}

      {/* Full-Screen Property Detail */}
      {detailProperty && (
        <Modal
          visible={Boolean(detailProperty)}
          animationType="slide"
          onRequestClose={() => setDetailProperty(null)}
        >
          <PropertyDetailScreen
            userRole={userRole}
            propertyId={detailProperty.property_id}
            initialProperty={detailProperty}
            initialTab={pendingDetailTab || targetPropertyTab}
            onClose={() => {
              setDetailProperty(null);
              setPendingDetailTab(undefined);
              if (onClearTargetPropertyId) onClearTargetPropertyId();
            }}
            onScheduleVisit={(propId) => {
              setDetailProperty(null);
              if (onClearTargetPropertyId) onClearTargetPropertyId();
              if (onScheduleVisitForProperty) {
                onScheduleVisitForProperty(propId);
              }
            }}
            onPropertyUpdated={(updated) => {
              setProperties((prev) =>
                prev.map((p) => (p.property_id === updated.property_id ? updated : p))
              );
              setDetailProperty(updated);
            }}
          />
        </Modal>
      )}
      </>
      )}

      {/* Full-Screen Add Property Inventory Page */}
      {(forceOpenAddModal || (addModalVisible && canModifyInventory)) && (
        <AddFormWrapper {...addFormWrapperProps}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={{ flex: 1, paddingTop: Platform.OS === 'android' ? 28 : 44 }}>
              <View style={[styles.modalHeader, { paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: themeTokens.colors.border }]}>
                <TouchableOpacity onPress={() => { setAddModalVisible(false); if (onCloseAddModal) onCloseAddModal(); }} style={{ paddingRight: 12, paddingVertical: 4 }}>
                  <Ionicons name="arrow-back" size={22} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>{formPropertyVia === 'broker' ? 'Add Broker Property' : 'Add Property'}</Text>
                  <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary }}>
                    {formPropertyVia === 'broker' ? 'Saved to External Properties' : 'Direct unit provisioning into active portfolio'}
                  </Text>
                </View>
              </View>

              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} showsVerticalScrollIndicator={false}>
                {/* TOP: Property Via Selector */}
                <View style={[styles.formRow, { marginBottom: 14 }]}>
                  <Text style={styles.formLabel}>
                    Property Via *{(lockPropertyVia || (forceOpenAddModal && defaultIsExternal)) ? ' (Locked to Broker)' : ''}
                  </Text>
                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      disabled={Boolean(lockPropertyVia || (forceOpenAddModal && defaultIsExternal))}
                      style={[
                        styles.segmentBtn,
                        formPropertyVia === 'owner' && styles.segmentBtnActive,
                        Boolean(lockPropertyVia || (forceOpenAddModal && defaultIsExternal)) && { opacity: 0.4 },
                      ]}
                      onPress={() => setFormPropertyVia('owner')}
                    >
                      <Text style={[styles.segmentBtnText, formPropertyVia === 'owner' && styles.segmentBtnTextActive]}>
                        Owner
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.segmentBtn, formPropertyVia === 'broker' && styles.segmentBtnActive]}
                      onPress={() => setFormPropertyVia('broker')}
                    >
                      <Text style={[styles.segmentBtnText, formPropertyVia === 'broker' && styles.segmentBtnTextActive]}>
                        Broker
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* SECTION 1: Identification & Classification */}
                <Text style={styles.sectionHeadingText}>1. Identification & Classification</Text>

                <View style={styles.formRow}>
                  <Text style={styles.formLabel}>Transaction Type *</Text>
                  <View style={styles.segmentRow}>
                    <TouchableOpacity
                      style={[styles.segmentBtn, formTransaction === 'rent' && styles.segmentBtnActive]}
                      onPress={() => setFormTransaction('rent')}
                    >
                      <Text style={[styles.segmentBtnText, formTransaction === 'rent' && styles.segmentBtnTextActive]}>
                        For Rent
                      </Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.segmentBtn, formTransaction === 'sale' && styles.segmentBtnActive]}
                      onPress={() => setFormTransaction('sale')}
                    >
                      <Text style={[styles.segmentBtnText, formTransaction === 'sale' && styles.segmentBtnTextActive]}>
                        For Sale
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Configuration / BHK Chips (Single Unit) */}
                <Text style={styles.formLabel}>Property Type / Configuration *</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                  {['1 RK', '1 BHK', '2 BHK', '2 BHK + Study', '3 BHK', '3 BHK + 3T', '3 BHK + Study/Store', '4 BHK', '4+ BHK', 'Villa', 'Studio', 'Commercial Space'].map((bhk) => {
                    const selected = formPropertyType === bhk;
                    return (
                      <TouchableOpacity
                        key={bhk}
                        style={[
                          styles.chipOption,
                          selected && styles.chipOptionActive,
                        ]}
                        onPress={() => setFormPropertyType(bhk)}
                      >
                        <Text
                          style={[
                            styles.chipOptionText,
                            selected && styles.chipOptionTextActive,
                          ]}
                        >
                          {bhk}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Society Selector matching Web */}
                <Text style={styles.formLabel}>Society *</Text>
                <TouchableOpacity
                  style={styles.dropdownSelectorBtn}
                  onPress={() => setSocietyModalVisible(true)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                    <Ionicons name="business-outline" size={16} color="#1D4ED8" />
                    <Text style={styles.dropdownSelectorText}>
                      {formSocietyName || formSocietyId || 'Select Society from Master List'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-down" size={16} color="#9CA3AF" />
                </TouchableOpacity>

                {/* Area / Location (Search & Select from Master Data + Other) */}
                <SearchableSelectDropdown
                  label="Area / Location *"
                  placeholder="Select location..."
                  searchPlaceholder="Search location..."
                  value={formLocation}
                  options={[
                    ...locations.map((loc) => ({
                      value: loc.value,
                      label: loc.value,
                    })),
                    { value: 'OTHER', label: 'Other (Add new location)' },
                  ]}
                  onSelect={(val) => {
                    setFormLocation(val);
                    if (val !== 'OTHER') setFormLocationOther('');
                  }}
                />
                {formLocation === 'OTHER' && (
                  <TextInput
                    style={[styles.formInput, { marginTop: -4, marginBottom: 10 }]}
                    placeholder="Type new location name (auto-saved to Master Data)"
                    value={formLocationOther}
                    onChangeText={setFormLocationOther}
                    placeholderTextColor="#9CA3AF"
                  />
                )}

                {/* SECTION 2: Pricing & Maintenance */}
                <Text style={[styles.sectionHeadingText, { marginTop: 16 }]}>2. Pricing & Maintenance</Text>

                <View style={{ flexDirection: 'row', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formLabel}>
                      {formTransaction === 'rent' ? 'Expected Rent (Monthly) (₹) *' : 'Expected Sale Price (₹) *'}
                    </Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder={formTransaction === 'rent' ? 'e.g. 65000' : 'e.g. 28500000'}
                      value={formPrice}
                      onChangeText={setFormPrice}
                      keyboardType="numeric"
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>

                  {formTransaction === 'rent' && (
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Security Deposit (₹)</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="e.g. 130000"
                        value={formSecurityDeposit}
                        onChangeText={setFormSecurityDeposit}
                        keyboardType="numeric"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  )}
                </View>

                {/* Maintenance Mode for Rent */}
                {formTransaction === 'rent' && (
                  <>
                    <Text style={styles.formLabel}>Maintenance *</Text>
                    <View style={styles.segmentRow}>
                      <TouchableOpacity
                        style={[styles.segmentBtn, formMaintenanceMode === 'included' && styles.segmentBtnActive]}
                        onPress={() => setFormMaintenanceMode('included')}
                      >
                        <Text style={[styles.segmentBtnText, formMaintenanceMode === 'included' && styles.segmentBtnTextActive]}>
                          Included in Rent
                        </Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.segmentBtn, formMaintenanceMode === 'extra' && styles.segmentBtnActive]}
                        onPress={() => setFormMaintenanceMode('extra')}
                      >
                        <Text style={[styles.segmentBtnText, formMaintenanceMode === 'extra' && styles.segmentBtnTextActive]}>
                          Extra Monthly
                        </Text>
                      </TouchableOpacity>
                    </View>

                    {formMaintenanceMode === 'extra' && (
                      <TextInput
                        style={[styles.formInput, { marginTop: 8 }]}
                        placeholder="Monthly maintenance amount (₹) e.g. 5200"
                        value={formMaintenanceAmount}
                        onChangeText={setFormMaintenanceAmount}
                        keyboardType="numeric"
                        placeholderTextColor="#9CA3AF"
                      />
                    )}
                  </>
                )}

                {/* Negotiable Checkbox */}
                <TouchableOpacity
                  style={styles.checkboxRow}
                  onPress={() => setFormNegotiable(!formNegotiable)}
                  activeOpacity={0.8}
                >
                  <Ionicons
                    name={formNegotiable ? 'checkbox' : 'square-outline'}
                    size={18}
                    color="#1D4ED8"
                  />
                  <Text style={styles.checkboxLabel}>Price is Negotiable</Text>
                </TouchableOpacity>

                {/* Additional Charges (Dynamic Manager) */}
                <View style={styles.additionalChargesHeaderRow}>
                  <Text style={styles.formLabel}>Additional Charges (Optional)</Text>
                  <TouchableOpacity
                    style={styles.addChargeSmallBtn}
                    onPress={() => setShowAddChargeModal(true)}
                  >
                    <Text style={styles.addChargeSmallBtnText}>Add Charge</Text>
                  </TouchableOpacity>
                </View>

                {formAdditionalCharges.length > 0 && (
                  <View style={{ gap: 6, marginBottom: 10 }}>
                    {formAdditionalCharges.map((ch, idx) => (
                      <View key={idx} style={styles.chargeItemCard}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.chargeItemName}>{ch.name}</Text>
                          <Text style={styles.chargeItemSub}>
                            ₹{parseFloat(ch.amount).toLocaleString('en-IN')} • {ch.frequency === 'one_time' ? 'One-time' : 'Monthly'}
                          </Text>
                        </View>
                        <TouchableOpacity onPress={() => handleRemoveChargeItem(idx)}>
                          <Ionicons name="trash-outline" size={16} color="#EF4444" />
                        </TouchableOpacity>
                      </View>
                    ))}
                  </View>
                )}

                {/* SECTION 3: Owner & Contact Details */}
                <Text style={[styles.sectionHeadingText, { marginTop: 16 }]}>
                  {formPropertyVia === 'broker' ? '3. Broker & Owner Details' : '3. Owner Details'}
                </Text>

                {formPropertyVia === 'owner' ? (
                  <View style={{ flexDirection: 'row', gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Owner Name *</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="e.g. Rajiv Khanna"
                        value={formOwnerName}
                        onChangeText={setFormOwnerName}
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.formLabel}>Owner Mobile *</Text>
                      <TextInput
                        style={styles.formInput}
                        placeholder="+91 98111 22334"
                        value={formOwnerPhone}
                        onChangeText={setFormOwnerPhone}
                        keyboardType="phone-pad"
                        placeholderTextColor="#9CA3AF"
                      />
                    </View>
                  </View>
                ) : (
                  <>
                    <View style={{ flexDirection: 'row', gap: 10 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>Broker Name *</Text>
                        <TextInput
                          style={styles.formInput}
                          placeholder="e.g. Deepak Realties"
                          value={formAgentName}
                          onChangeText={setFormAgentName}
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>Broker Mobile *</Text>
                        <TextInput
                          style={styles.formInput}
                          placeholder="+91 98222 33445"
                          value={formAgentPhone}
                          onChangeText={setFormAgentPhone}
                          keyboardType="phone-pad"
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                    </View>

                    <View style={{ flexDirection: 'row', gap: 10, marginTop: 2 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>Owner Name (Optional)</Text>
                        <TextInput
                          style={styles.formInput}
                          placeholder="Optional"
                          value={formOwnerName}
                          onChangeText={setFormOwnerName}
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.formLabel}>Owner Mobile (Optional)</Text>
                        <TextInput
                          style={styles.formInput}
                          placeholder="Optional"
                          value={formOwnerPhone}
                          onChangeText={setFormOwnerPhone}
                          keyboardType="phone-pad"
                          placeholderTextColor="#9CA3AF"
                        />
                      </View>
                    </View>
                  </>
                )}

                {/* Floor | Tower | Area in Sqft */}
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formLabel}>Floor</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. 4"
                      keyboardType="number-pad"
                      value={formFloor}
                      onChangeText={(t) => setFormFloor(t.replace(/[^0-9]/g, ''))}
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.formLabel}>Tower</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. T1, A2"
                      value={formTower}
                      onChangeText={setFormTower}
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                  <View style={{ flex: 1.2 }}>
                    <Text style={styles.formLabel}>Area (Sqft)</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="e.g. 1450"
                      keyboardType="numeric"
                      value={formAreaSqft}
                      onChangeText={(t) => setFormAreaSqft(t.replace(/[^0-9.]/g, ''))}
                      placeholderTextColor="#9CA3AF"
                    />
                  </View>
                </View>

                <Text style={styles.formLabel}>Furnishing * (Multi-Select)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                  {(['Raw', 'Furnished', 'Semi-Furnished'] as const).map((f) => {
                    const selected = formFurnishingOptions.includes(f);
                    return (
                      <TouchableOpacity
                        key={f}
                        style={[styles.chipOption, selected && styles.chipOptionActive]}
                        onPress={() => {
                          setFormFurnishingOptions((prev) => {
                            const next = prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f];
                            return next;
                          });
                        }}
                      >
                        <Text style={[styles.chipOptionText, selected && styles.chipOptionTextActive]}>{f}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* Tenant Policy Chips (Multi-Select) */}
                {formTransaction === 'rent' && (
                  <>
                    <Text style={styles.formLabel}>Tenant Policy * (Multi-Select)</Text>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                      {['Family', 'Bachelors', 'Live-in Couple', 'Any'].map((pol) => {
                        const isSel = formTenantTypes.includes(pol);
                        return (
                          <TouchableOpacity
                            key={pol}
                            style={[styles.chipOption, isSel && styles.chipOptionActive]}
                            onPress={() => {
                              setFormTenantTypes((prev) => {
                                if (pol === 'Any') return ['Any'];
                                const withoutAny = prev.filter((x) => x !== 'Any');
                                const exists = withoutAny.includes(pol);
                                if (exists && withoutAny.length === 1) return withoutAny;
                                return exists ? withoutAny.filter((x) => x !== pol) : [...withoutAny, pol];
                              });
                            }}
                          >
                            <Text style={[styles.chipOptionText, isSel && styles.chipOptionTextActive]}>
                              {pol}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </>
                )}

                <View style={{ marginTop: 6, marginBottom: 10 }}>
                  <DateTimePickerField
                    mode="date"
                    label="Available / Possession Date (Optional)"
                    value={formAvailableDate}
                    onChangeValue={setFormAvailableDate}
                    placeholder="Select possession date from calendar..."
                  />
                </View>

                <Text style={styles.formLabel}>Internal Notes / Features</Text>
                <TextInput
                  style={[styles.formInput, { height: 60 }]}
                  placeholder="Corner unit, morning sunlight, key with security gate..."
                  value={formNotes}
                  onChangeText={setFormNotes}
                  multiline
                  placeholderTextColor="#9CA3AF"
                />

                {formPropertyVia === 'owner' && (
                  <>
                    <View style={{ marginBottom: 10 }}>
                      <SearchableSelectDropdown
                        label="Generated Via (Lead Source)"
                        placeholder="Select lead source..."
                        value={formGeneratedVia}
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
                        onSelect={(src) => setFormGeneratedVia(src)}
                      />
                    </View>

                    {formGeneratedVia === 'Reference' && (
                      <View style={{ padding: 10, backgroundColor: '#F8FAFC', borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', gap: 6, marginBottom: 10 }}>
                        <Text style={styles.formLabel}>Reference Details</Text>
                        <TextInput style={styles.formInput} placeholder="Reference Name *" value={formGeneratedViaOtherName} onChangeText={setFormGeneratedViaOtherName} placeholderTextColor="#9CA3AF" />
                        <TextInput style={styles.formInput} placeholder="Contact Number" keyboardType="phone-pad" value={formGeneratedViaOtherPhone} onChangeText={setFormGeneratedViaOtherPhone} placeholderTextColor="#9CA3AF" />
                        <TextInput style={styles.formInput} placeholder="Full Details / Notes" value={formGeneratedViaOtherDetails} onChangeText={setFormGeneratedViaOtherDetails} placeholderTextColor="#9CA3AF" />
                      </View>
                    )}

                    <View style={{ padding: 10, backgroundColor: '#F8FAFC', borderRadius: 8, gap: 8, marginBottom: 14 }}>
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                        onPress={() => {
                          const next = !form15DayPolicy;
                          setForm15DayPolicy(next);
                          if (!next) setFormPolicySigned(false);
                        }}
                      >
                        <Ionicons name={form15DayPolicy ? 'checkbox' : 'square-outline'} size={18} color="#1D4ED8" />
                        <Text style={{ fontSize: 13, fontWeight: '600' }}>15-Day Guarantee Policy</Text>
                      </TouchableOpacity>
                      {form15DayPolicy && (
                        <TouchableOpacity
                          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 18 }}
                          onPress={() => setFormPolicySigned(!formPolicySigned)}
                        >
                          <Ionicons name={formPolicySigned ? 'checkbox' : 'square-outline'} size={18} color="#1D4ED8" />
                          <Text style={{ fontSize: 13, fontWeight: '600', color: '#1D4ED8' }}>Agreement Signed (Top Priority)</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
                        onPress={() => setFormOwnerBrokerage(!formOwnerBrokerage)}
                      >
                        <Ionicons name={formOwnerBrokerage ? 'checkbox' : 'square-outline'} size={18} color="#16A34A" />
                        <Text style={{ fontSize: 13, fontWeight: '600' }}>Owner Giving Brokerage</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )}
              </ScrollView>

              <View style={[styles.modalFooter, { paddingHorizontal: 16, paddingBottom: 16, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: themeTokens.colors.border }]}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => { setAddModalVisible(false); if (onCloseAddModal) onCloseAddModal(); }}
                >
                  <Text style={styles.modalCancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.modalSubmitBtn, savingProperty && { opacity: 0.8 }]}
                  onPress={handleCreateProperty}
                  disabled={savingProperty}
                >
                  {savingProperty ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                      <Text style={styles.modalSubmitBtnText} numberOfLines={1}>
                        {formPropertyVia === 'broker' ? 'Add Broker Property' : 'Add Property Unit'}
                      </Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
          <ToastHost />
        </AddFormWrapper>
      )}

      {/* Modal 3: Society Selector Modal (with Search + Other / Add New Society) */}
      {societyModalVisible && (
        <Modal visible={societyModalVisible} animationType="fade" transparent onRequestClose={() => setSocietyModalVisible(false)}>
          <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalContent, { maxHeight: 480 }]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Select Society</Text>
                <TouchableOpacity onPress={() => { setSocietyModalVisible(false); setAddingOtherSociety(false); }}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>
              <TextInput
                style={[styles.formInput, { marginTop: 8, marginBottom: 6 }]}
                placeholder="Search society..."
                value={societySearch}
                onChangeText={setSocietySearch}
                placeholderTextColor="#9CA3AF"
              />
              <TouchableOpacity
                style={[styles.societyListItem, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE', borderRadius: 8, marginBottom: 6 }]}
                onPress={() => setAddingOtherSociety((prev) => !prev)}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.societyItemTitle, { color: '#1D4ED8', fontWeight: '800' }]}>+ Other (Add New Society)</Text>
                  <Text style={styles.societyItemSub}>Save new society to Master Data & select it</Text>
                </View>
                <Ionicons name={addingOtherSociety ? 'chevron-up' : 'add-circle-outline'} size={18} color="#1D4ED8" />
              </TouchableOpacity>
              {addingOtherSociety && (
                <View style={{ backgroundColor: '#F8FAFC', padding: 10, borderRadius: 10, borderWidth: 1, borderColor: '#CBD5E1', marginBottom: 8, gap: 8 }}>
                  <TextInput
                    style={[styles.formInput, { backgroundColor: '#FFFFFF' }]}
                    placeholder="Enter new society name..."
                    value={newSocietyName}
                    onChangeText={setNewSocietyName}
                    placeholderTextColor="#9CA3AF"
                  />
                  <TouchableOpacity
                    disabled={savingNewSociety}
                    style={{ backgroundColor: '#1D4ED8', borderRadius: 8, paddingVertical: 10, alignItems: 'center', opacity: savingNewSociety ? 0.6 : 1 }}
                    onPress={async () => {
                      const cleanName = newSocietyName.trim();
                      if (cleanName.length < 2) {
                        showToast('Required', 'Please enter a valid society name (min 2 chars).', 'error');
                        return;
                      }
                      setSavingNewSociety(true);
                      try {
                        let createdSoc: MobileSociety | undefined;
                        try {
                          createdSoc = await mobileApi.createSociety(cleanName, (formLocation === 'OTHER' ? formLocationOther : formLocation).trim() || undefined);
                        } catch {
                          // If already exists (409), refresh list and select matching society
                        }
                        const refreshed = await mobileApi.getSocieties();
                        const list = Array.isArray(refreshed) ? refreshed : ((refreshed as any)?.items || []);
                        setSocieties(list);
                        const match = createdSoc || list.find((s: MobileSociety) => (s.name || '').trim().toLowerCase() === cleanName.toLowerCase());
                        if (match) {
                          setFormSocietyId(match.society_id || match.id);
                          setFormSocietyName(match.name);
                        } else {
                          setFormSocietyName(cleanName);
                        }
                        setNewSocietyName('');
                        setAddingOtherSociety(false);
                        setSocietySearch('');
                        setSocietyModalVisible(false);
                        showToast('Society Saved', `"${cleanName}" saved to Master Data.`, 'success');
                      } catch (err: any) {
                        showToast('Error', err?.message || 'Could not save society.', 'error');
                      } finally {
                        setSavingNewSociety(false);
                      }
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>
                      {savingNewSociety ? 'Saving...' : 'Save to Master Data & Select'}
                    </Text>
                  </TouchableOpacity>
                </View>
              )}
              <ScrollView style={{ maxHeight: 240, marginTop: 4 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {societies.filter((s) => !societySearch.trim() || (s.name || '').toLowerCase().includes(societySearch.trim().toLowerCase())).length === 0 ? (
                  <Text style={{ padding: 16, color: '#9CA3AF', textAlign: 'center' }}>
                    No matching societies found. Use "+ Other (Add New Society)" above.
                  </Text>
                ) : (
                  societies
                    .filter((s) => !societySearch.trim() || (s.name || '').toLowerCase().includes(societySearch.trim().toLowerCase()))
                    .map((soc) => (
                      <TouchableOpacity
                        key={soc.id || soc.society_id}
                        style={styles.societyListItem}
                        onPress={() => {
                          setFormSocietyId(soc.society_id || soc.id);
                          setFormSocietyName(soc.name);
                          setSocietySearch('');
                          setAddingOtherSociety(false);
                          setSocietyModalVisible(false);
                        }}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={styles.societyItemTitle}>{soc.name}</Text>
                          <Text style={styles.societyItemSub}>#{soc.society_id}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={16} color="#9CA3AF" />
                      </TouchableOpacity>
                    ))
                )}
              </ScrollView>
            </View>
          </View>
        </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Modal 4: Add Additional Charge Mini-Modal */}
      {showAddChargeModal && (
        <Modal visible={showAddChargeModal} animationType="slide" onRequestClose={() => setShowAddChargeModal(false)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <ScreenHeader title="Add Additional Charge" onBack={() => setShowAddChargeModal(false)} />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.formLabel}>Select Charge Type *</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {(['Move-in', 'Document', 'Club Charge', 'Other'] as const).map((opt) => {
                  const hasVal = Boolean(chargeDrafts[opt].amount.trim());
                  return (
                    <TouchableOpacity
                      key={opt}
                      style={[styles.chipOption, newChargeType === opt && styles.chipOptionActive]}
                      onPress={() => setNewChargeType(opt)}
                    >
                      <Text style={[styles.chipOptionText, newChargeType === opt && styles.chipOptionTextActive]}>
                        {opt}{hasVal ? ' ✓' : ''}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {newChargeType === 'Other' && (
                <>
                  <Text style={styles.formLabel}>Custom Charge Name *</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="e.g. Car Parking, Painting"
                    value={chargeDrafts['Other'].name}
                    onChangeText={(t) =>
                      setChargeDrafts((p) => ({ ...p, Other: { ...p.Other, name: t } }))
                    }
                    placeholderTextColor="#9CA3AF"
                  />
                </>
              )}

              <Text style={styles.formLabel}>{newChargeType} Amount (₹) *</Text>
              <TextInput
                style={styles.formInput}
                placeholder="e.g. 1500"
                value={chargeDrafts[newChargeType].amount}
                onChangeText={(t) =>
                  setChargeDrafts((p) => ({
                    ...p,
                    [newChargeType]: { ...p[newChargeType], amount: t.replace(/[^0-9.]/g, '') },
                  }))
                }
                keyboardType="numeric"
                placeholderTextColor="#9CA3AF"
              />

              <Text style={styles.formLabel}>Frequency</Text>
              <View style={styles.segmentRow}>
                <TouchableOpacity
                  style={[styles.segmentBtn, chargeDrafts[newChargeType].frequency === 'monthly' && styles.segmentBtnActive]}
                  onPress={() =>
                    setChargeDrafts((p) => ({
                      ...p,
                      [newChargeType]: { ...p[newChargeType], frequency: 'monthly' },
                    }))
                  }
                >
                  <Text style={[styles.segmentBtnText, chargeDrafts[newChargeType].frequency === 'monthly' && styles.segmentBtnTextActive]}>
                    Per Month
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.segmentBtn, chargeDrafts[newChargeType].frequency === 'one_time' && styles.segmentBtnActive]}
                  onPress={() =>
                    setChargeDrafts((p) => ({
                      ...p,
                      [newChargeType]: { ...p[newChargeType], frequency: 'one_time' },
                    }))
                  }
                >
                  <Text style={[styles.segmentBtnText, chargeDrafts[newChargeType].frequency === 'one_time' && styles.segmentBtnTextActive]}>
                    One-Time
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 20, alignItems: 'center' }}>
                <TouchableOpacity style={styles.modalCancelBtn} onPress={() => setShowAddChargeModal(false)}>
                  <Text style={styles.modalCancelBtnText} numberOfLines={1}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleAddChargeItem}>
                  <Text style={styles.modalSubmitBtnText} numberOfLines={1}>Add Charge</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Full-Page Filter Inventory Screen */}
      {filterModalVisible && (
        <Modal visible={filterModalVisible} animationType="slide" onRequestClose={() => setFilterModalVisible(false)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
            <ScreenHeader
              title="Filter Inventory"
              subtitle="Multi-select BHK, Budget, Furnishing & Type"
              onBack={() => setFilterModalVisible(false)}
            />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
                {/* 1. BHK / Property Type (Multi-Select) */}
                <Text style={styles.formLabel}>Property Type / Configuration (Multi-Select)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Commercial'].map((bhk) => {
                    const active = filterBhkList.includes(bhk);
                    return (
                      <TouchableOpacity
                        key={bhk}
                        style={[styles.filterModalChip, active && styles.filterModalChipActive]}
                        onPress={() =>
                          setFilterBhkList((prev) => (prev.includes(bhk) ? prev.filter((x) => x !== bhk) : [...prev, bhk]))
                        }
                      >
                        <Text style={[styles.filterModalChipText, active && styles.filterModalChipTextActive]}>{bhk}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 2. Budget / Expected Price Range (Multi-Select) */}
                <Text style={styles.formLabel}>Budget / Price Range (Multi-Select)</Text>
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
                        style={[styles.filterModalChip, active && styles.filterModalChipActive]}
                        onPress={() =>
                          setFilterPriceRanges((prev) => (prev.includes(pr.id) ? prev.filter((x) => x !== pr.id) : [...prev, pr.id]))
                        }
                      >
                        <Text style={[styles.filterModalChipText, active && styles.filterModalChipTextActive]}>{pr.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {/* 3. Furnishing (Multi-Select) */}
                <Text style={styles.formLabel}>Furnishing (Multi-Select)</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                  {['Unfurnished', 'Semi-Furnished', 'Fully Furnished'].map((f) => {
                    const active = filterFurnishings.includes(f);
                    return (
                      <TouchableOpacity
                        key={f}
                        style={[styles.filterModalChip, active && styles.filterModalChipActive]}
                        onPress={() =>
                          setFilterFurnishings((prev) => (prev.includes(f) ? prev.filter((x) => x !== f) : [...prev, f]))
                        }
                      >
                        <Text style={[styles.filterModalChipText, active && styles.filterModalChipTextActive]}>{f}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

              </ScrollView>

              <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingTop: 12, paddingBottom: 24, backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                <TouchableOpacity
                  style={[styles.modalCancelBtn, { flex: 1 }]}
                  onPress={() => {
                    setFilterBhkList([]);
                    setFilterPriceRanges([]);
                    setFilterFurnishings([]);
                    setStatusFilter('Available');
                    setFilterModalVisible(false);
                  }}
                >
                  <Text style={styles.modalCancelBtnText} numberOfLines={1}>Reset All</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { flex: 1.5 }]}
                  onPress={() => {
                    setFilterModalVisible(false);
                    fetchProperties();
                  }}
                >
                  <Text style={styles.modalSubmitBtnText} numberOfLines={1}>Apply Filters</Text>
                </TouchableOpacity>
              </View>
            </View>
        </Modal>
      )}

      {/* Real Sort Modal */}
      {sortModalVisible && (
        <Modal visible={sortModalVisible} animationType="fade" transparent onRequestClose={() => setSortModalVisible(false)}>
          <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={[styles.modalBox, { width: '85%' }]}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Sort Properties</Text>
                <TouchableOpacity onPress={() => setSortModalVisible(false)}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <View style={{ gap: 8, marginVertical: 10 }}>
                {[
                  { id: 'newest', label: 'Newest Added First', icon: 'time-outline' },
                  { id: 'price_asc', label: 'Price: Low to High', icon: 'arrow-up-outline' },
                  { id: 'price_desc', label: 'Price: High to Low', icon: 'arrow-down-outline' },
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
                    <Ionicons name={s.icon as any} size={16} color={sortBy === s.id ? '#1D4ED8' : '#6B7280'} style={{ marginRight: 8 }} />
                    <Text style={[styles.sortOptionText, sortBy === s.id && styles.sortOptionTextActive]}>
                      {s.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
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
  headerWrapper: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    gap: 10,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#0F172A',
    letterSpacing: -0.3,
  },
  headerSub: {
    fontSize: 12,
    fontWeight: '500',
    color: '#64748B',
    marginTop: 2,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#2563EB',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  headerAddBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  searchInputBox: {
    flex: 1,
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
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBar: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingTop: 4,
    paddingBottom: 12,
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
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
  subHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  subHeaderLeft: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  subHeaderRight: {
    fontSize: 11,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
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
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 105,
  },
  propertyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  stitchCardTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  stitchCardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  verifiedLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#0F172A',
  },
  dossierLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#2563EB',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  propIdBox: {
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  propIdText: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.textSecondary,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  transactionBadge: {
    marginLeft: 'auto',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  transactionBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  propertyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginBottom: 4,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  locationText: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    flex: 1,
  },
  pricingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    backgroundColor: '#F9FAFB',
    padding: 10,
    borderRadius: 8,
    marginBottom: 8,
  },
  priceValue: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  pricePeriod: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  maintText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    fontWeight: '600',
  },
  detailsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    marginBottom: 12,
  },
  detailItemText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 10,
  },
  viewDetailsBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D4ED8', // Stitch primary dark slate
    paddingVertical: 8,
    borderRadius: 8,
  },
  viewDetailsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionIconBtn: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: '#EFF6FF', // Soft lavender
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
  ownerContactContainer: {
    backgroundColor: '#F9FAFB',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
  },
  contactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  closeModalBtn: {
    backgroundColor: '#F3F4F6',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 14,
  },
  closeModalBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  formRow: {
    marginBottom: 10,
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
    minHeight: 44,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textSecondary,
  },
  modalSubmitBtn: {
    flex: 1.6,
    minHeight: 44,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  sectionHeadingText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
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
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    marginBottom: 8,
  },
  checkboxLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: themeTokens.colors.textPrimary,
  },
  additionalChargesHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  addChargeSmallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: '#EFF6FF',
  },
  addChargeSmallBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  chargeItemCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#F9FAFB',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  chargeItemName: {
    fontSize: 12,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  chargeItemSub: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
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
  modalBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    elevation: 0,
    alignSelf: 'center',
  },
  liveSuggestionsDropdown: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#1D4ED8',
    borderRadius: 10,
    marginHorizontal: 16,
    marginTop: -4,
    marginBottom: 8,
    maxHeight: 245,
    overflow: 'hidden',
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
  filterModalChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F3F4F6',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  filterModalChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#1D4ED8',
  },
  filterModalChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#4B5563',
  },
  filterModalChipTextActive: {
    color: '#1D4ED8',
    fontWeight: '800',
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
