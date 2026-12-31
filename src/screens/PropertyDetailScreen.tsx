import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Linking,
  Modal,
  SafeAreaView,
  Share,
  TextInput,
  Platform,
  StatusBar as RNStatusBar,
  KeyboardAvoidingView,
  Switch,
} from 'react-native';

import { Ionicons } from '@expo/vector-icons';
import { themeTokens, SAFE_TOP_PADDING } from '../theme/tokens';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';

const STATUSBAR_HEIGHT = SAFE_TOP_PADDING;
import { mobileApi, MobileProperty, onDataMutated } from '../services/api';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { formatDateTime, parseUtcDate } from '../utils/dateUtils';
import { formatActivityEvent } from '../utils/activityFormatter';
import { scheduleActivityReminder } from '../services/notifications';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { SkeletonDetail } from '../components/ui/Skeleton';

interface PropertyDetailScreenProps {
  propertyId: string;
  initialProperty?: MobileProperty;
  initialTab?: 'specs' | 'owner' | 'followups' | 'verification' | 'timeline';
  onClose: () => void;
  onScheduleVisit?: (propertyId: string) => void;
  onPropertyUpdated?: (updated: MobileProperty) => void;
  userRole?: string;
}

export const PropertyDetailScreen: React.FC<PropertyDetailScreenProps> = ({
  propertyId,
  initialProperty,
  initialTab,
  onClose,
  onScheduleVisit,
  onPropertyUpdated,
  userRole = 'executive',
}) => {
  const [property, setProperty] = useState<MobileProperty | null>(initialProperty || null);
  const [loading, setLoading] = useState(!initialProperty);
  const [copiedId, setCopiedId] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<'specs' | 'owner' | 'followups' | 'verification' | 'timeline'>(initialTab || 'specs');
  useEffect(() => {
    if (initialTab) setActiveDetailTab(initialTab);
  }, [initialTab]);
  const [ownerReminders, setOwnerReminders] = useState<any[]>([]);
  useLockRootTabSwipe(true);

  // Status Change State
  const [statusModalVisible, setStatusModalVisible] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Log Owner Note / Follow-up State
  const [ownerNoteModalVisible, setOwnerNoteModalVisible] = useState(false);
  const [ownerNoteText, setOwnerNoteText] = useState('');
  const [ownerNoteCategory, setOwnerNoteCategory] = useState('General Note');
  const [ownerNextCallDate, setOwnerNextCallDate] = useState('');
  const [editingNoteIndex, setEditingNoteIndex] = useState<number | null>(null);
  const [savingOwnerNote, setSavingOwnerNote] = useState(false);

  const [propTimeline, setPropTimeline] = useState<any[]>([]);
  const isAdminOrSuper = userRole === 'super_admin' || userRole === 'admin';
  const [driveLinkInput, setDriveLinkInput] = useState((initialProperty as any)?.verification_links?.drive_link || '');
  const [youtubeLinkInput, setYoutubeLinkInput] = useState((initialProperty as any)?.verification_links?.youtube_link || '');
  const [instagramLinkInput, setInstagramLinkInput] = useState((initialProperty as any)?.verification_links?.instagram_link || '');
  const [revertModalVisible, setRevertModalVisible] = useState(false);
  const [revertReason, setRevertReason] = useState('');
  const [reverting, setReverting] = useState(false);
  const [meetingModalVisible, setMeetingModalVisible] = useState(false);
  const [meetingEnquiryId, setMeetingEnquiryId] = useState('');
  const [meetingScheduledAt, setMeetingScheduledAt] = useState('');
  const [meetingNotes, setMeetingNotes] = useState('');
  const [schedulingMeeting, setSchedulingMeeting] = useState(false);

  // Full Inventory Edit State (Admin / Super Admin)
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [editTxType, setEditTxType] = useState<'rent' | 'sale'>('rent');
  const [editPropertyTypes, setEditPropertyTypes] = useState<string[]>([]);
  const [editFloor, setEditFloor] = useState('');
  const [editTower, setEditTower] = useState('');
  const [editFurnishingOpts, setEditFurnishingOpts] = useState<string[]>([]);
  const [editAreaSqft, setEditAreaSqft] = useState('');
  const [editSocietyName, setEditSocietyName] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editExpectedAmount, setEditExpectedAmount] = useState('');
  const [editSecurityDeposit, setEditSecurityDeposit] = useState('');
  const [editMaintenanceMode, setEditMaintenanceMode] = useState<'included' | 'extra'>('included');
  const [editMaintenanceAmount, setEditMaintenanceAmount] = useState('');
  const [editNegotiable, setEditNegotiable] = useState(true);
  const [editOwnerName, setEditOwnerName] = useState('');
  const [editOwnerPhone, setEditOwnerPhone] = useState('');
  const [editAgentName, setEditAgentName] = useState('');
  const [editAgentPhone, setEditAgentPhone] = useState('');
  const [editOwnerBrokerage, setEditOwnerBrokerage] = useState(true);
  const [editNotes, setEditNotes] = useState('');
  const [archiveModalVisible, setArchiveModalVisible] = useState(false);
  const [archiveReason, setArchiveReason] = useState('');

  const openFullEditModal = () => {
    if (!property) return;
    const p: any = property;
    setEditTxType((property.transaction_type as 'rent' | 'sale') || 'rent');
    const existingTypes = Array.isArray(p.property_types) && p.property_types.length > 0
      ? p.property_types
      : property.property_type ? [property.property_type] : [];
    setEditPropertyTypes(existingTypes);
    setEditFloor(p.floor || '');
    setEditTower(p.tower || '');
    const existingFurn = Array.isArray(p.furnishing_options) && p.furnishing_options.length > 0
      ? p.furnishing_options
      : p.furnishing ? [p.furnishing] : [];
    setEditFurnishingOpts(existingFurn);
    setEditAreaSqft(p.area_sqft ? String(p.area_sqft) : '');
    setEditSocietyName(property.society_name || '');
    setEditLocation(property.location || '');
    setEditExpectedAmount(property.expected_amount ? String(property.expected_amount) : '');
    setEditSecurityDeposit(property.security_deposit ? String(property.security_deposit) : '');
    setEditMaintenanceMode(property.maintenance_mode || 'included');
    setEditMaintenanceAmount(property.maintenance_amount ? String(property.maintenance_amount) : '');
    setEditNegotiable(Boolean(property.negotiable));
    setEditOwnerName(property.owner_name || '');
    setEditOwnerPhone(property.owner_phone || '');
    setEditAgentName(property.agent_name || '');
    setEditAgentPhone(property.agent_phone || '');
    setEditOwnerBrokerage(p.owner_giving_brokerage !== false);
    setEditNotes(property.notes || '');
    setEditModalVisible(true);
  };

  const handleSaveFullEdit = async () => {
    if (!property) return;
    if (!editSocietyName.trim() || !editLocation.trim() || !editOwnerName.trim()) {
      showToast('Missing Details', 'Society, Location, and Owner Name are required.', 'error');
      return;
    }
    const amt = Number(editExpectedAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      showToast('Invalid Amount', 'Please enter a valid expected amount.', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      const updated = await mobileApi.updateProperty(property.property_id, {
        transaction_type: editTxType,
        property_type: editPropertyTypes[0] || property.property_type || '2 BHK',
        floor: editFloor.trim() || null,
        tower: editTower.trim() || null,
        furnishing: editFurnishingOpts[0] || (property as any).furnishing || null,
        furnishing_options: editFurnishingOpts,
        area_sqft: editAreaSqft.trim() ? Number(editAreaSqft) : null,
        society_name: editSocietyName.trim(),
        location: editLocation.trim(),
        expected_amount: amt,
        security_deposit: editSecurityDeposit.trim() ? Number(editSecurityDeposit) : null,
        maintenance_mode: editMaintenanceMode,
        maintenance_amount: editMaintenanceMode === 'extra' && editMaintenanceAmount.trim() ? Number(editMaintenanceAmount) : null,
        negotiable: editNegotiable,
        owner_name: editOwnerName.trim(),
        owner_phone: editOwnerPhone.trim(),
        agent_name: editAgentName.trim() || null,
        agent_phone: editAgentPhone.trim() || null,
        owner_giving_brokerage: editOwnerBrokerage,
        notes: editNotes.trim() || null,
      });
      setProperty(updated);
      onPropertyUpdated?.(updated);
      setEditModalVisible(false);
      setStatusMessage('Property details updated.');
      fetchPropertyData();
    } catch (err: any) {
      showToast('Save Error', err.message || 'Could not update property.', 'error');
    } finally {
      setSavingEdit(false);
    }
  };

  const fetchPropertyData = async () => {
    try {
      setLoading(true);
      const res = await mobileApi.getProperty(propertyId);
      setProperty(res);
      const vl = (res as any)?.verification_links || {};
      setDriveLinkInput(vl.drive_link || '');
      setYoutubeLinkInput(vl.youtube_link || '');
      setInstagramLinkInput(vl.instagram_link || '');
      if (onPropertyUpdated) onPropertyUpdated(res);
    } catch (err: any) {
      showToast('Load Error', err.message || 'Could not load property details', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const loadOwnerReminders = () => {
      const pid = String(propertyId || '').toUpperCase();
      mobileApi.getFollowUps({ range: 'all', property_id: pid }).then((fuRes: any) => {
        const items = (fuRes?.items || []).filter((f: any) => {
          const st = String(f.status || '').toLowerCase();
          if (st !== 'scheduled' && st !== 'due') return false;
          return (
            String(f.property_id || '').toUpperCase() === pid ||
            String(f.enquiry_id || '').toUpperCase() === pid ||
            String(f.customer_id || '').toUpperCase() === `OWNER-${pid}`
          );
        });
        items.sort((a: any, b: any) => parseUtcDate(b.created_at || b.scheduled_at).getTime() - parseUtcDate(a.created_at || a.scheduled_at).getTime());
        setOwnerReminders(items.slice(0, 1));
      }).catch(() => { });
    };
    fetchPropertyData();
    mobileApi.getPropertyTimeline(propertyId).then((res: any) => setPropTimeline(res.events || res.items || [])).catch(() => { });
    loadOwnerReminders();
    const unsubMutation = onDataMutated(() => {
      fetchPropertyData();
      loadOwnerReminders();
    });
    return () => unsubMutation();
  }, [propertyId]);

  const handleStatusChange = async (newStatus: string) => {
    if (!property) return;
    if (newStatus === 'archived') {
      setStatusModalVisible(false);
      setArchiveReason((property as any).is_external ? 'Rent out by other broker' : '');
      setArchiveModalVisible(true);
      return;
    }
    try {
      setUpdatingStatus(true);
      const updated = await mobileApi.updateProperty(property.property_id, { status: newStatus as any });
      setProperty(updated);
      if (onPropertyUpdated) onPropertyUpdated(updated);
      setStatusModalVisible(false);
      setStatusMessage(`Status changed to ${newStatus.replace('_', ' ').toUpperCase()}`);
      setTimeout(() => setStatusMessage(null), 3500);
    } catch (err: any) {
      showToast('Update Failed', err.message || 'Could not update status.', 'error');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleCopyId = () => {
    if (!property) return;
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
    showToast('Copied', `Property ID #${property.property_id} copied.`, 'success');
  };

  const handleShareBrochure = async () => {
    if (!property) return;
    const formattedPrice = `₹${(property.expected_amount ?? 0).toLocaleString('en-IN')}${property.transaction_type === 'rent' ? '/month' : ''}`;
    const vLinks = (property as any).verification_links || {};
    const message =
      `🏢 *G² Brothers CRM Property Listing: ${property.property_id}*\n` +
      `• *Configuration:* ${property.property_type} (${property.transaction_type.toUpperCase()})\n` +
      ((property as any).area_sqft ? `• *Built-up Area:* ${(property as any).area_sqft} sq.ft\n` : '') +
      ((property as any).furnishing ? `• *Furnishing:* ${(property as any).furnishing}\n` : '') +
      `• *Society:* ${property.society_name}\n` +
      `• *Location:* ${property.location}\n` +
      `• *Price / Rent:* ${formattedPrice} (${property.negotiable ? 'Negotiable' : 'Fixed'})\n` +
      (property.security_deposit ? `• *Security Deposit:* ₹${property.security_deposit.toLocaleString('en-IN')}\n` : '') +
      `• *Maintenance:* ${property.maintenance_mode === 'included' ? 'Included' : `₹${property.maintenance_amount || 0}/mo extra`}\n` +
      (property.tenant_type ? `• *Tenant Policy:* ${property.tenant_type}\n` : '') +
      (vLinks.drive_link ? `• *Drive Photos:* ${vLinks.drive_link}\n` : '') +
      (vLinks.youtube_link ? `• *YouTube Video:* ${vLinks.youtube_link}\n` : '') +
      (vLinks.instagram_link ? `• *Instagram Reel:* ${vLinks.instagram_link}\n` : '') +
      (property.notes ? `• *Key Highlights:* ${property.notes}\n` : '') +
      `\nFor showings and inquiries, contact G² Brothers CRM.`;

    try {
      await Share.share({ message });
    } catch {
      // ignore
    }
  };

  const handleWhatsAppShare = () => {
    if (!property) return;
    const formattedPrice = `₹${(property.expected_amount ?? 0).toLocaleString('en-IN')}${property.transaction_type === 'rent' ? '/month' : ''}`;
    const text =
      `🏢 *G² Brothers CRM Property Listing: ${property.property_id}*\n` +
      `• *Type:* ${property.property_type} (${property.transaction_type.toUpperCase()})\n` +
      `• *Society:* ${property.society_name}\n` +
      `• *Location:* ${property.location}\n` +
      `• *Price:* ${formattedPrice}\n\n` +
      `Direct Showing & Key Custody managed by G² Brothers CRM.`;

    const targetPhone = property.owner_phone ? property.owner_phone.replace(/\D/g, '') : '';
    const url = targetPhone ? `https://wa.me/${targetPhone}?text=${encodeURIComponent(text)}` : `https://wa.me/?text=${encodeURIComponent(text)}`;
    Linking.openURL(url).catch(() => {
      showToast('Notice', 'Could not open WhatsApp.', 'info');
    });
  };

  const handleCallOwner = () => {
    if (!property?.owner_phone) {
      showToast('Notice', 'No owner phone number provided.', 'info');
      return;
    }
    Linking.openURL(`tel:${property.owner_phone}`)
      .then(() => {
        if (isAdminOrSuper) {
          setTimeout(() => setOwnerNoteModalVisible(true), 400);
        }
      })
      .catch(() => {
        showToast('Notice', 'Could not open phone dialer.', 'info');
      });
  };

  const handleCallAgent = () => {
    if (!property?.agent_phone) {
      showToast('Notice', 'No agent/broker phone number provided.', 'info');
      return;
    }
    Linking.openURL(`tel:${property.agent_phone}`).catch(() => {
      showToast('Notice', 'Could not open phone dialer.', 'info');
    });
  };

  const handleSaveOwnerNote = async () => {
    if (!property) return;
    if (!ownerNoteText.trim()) {
      showToast('Note Required', 'Please enter owner conversation notes or remarks.', 'error');
      return;
    }
    setSavingOwnerNote(true);
    try {
      const updated = editingNoteIndex !== null
        ? await mobileApi.editPropertyNote(property.property_id, editingNoteIndex, {
            notes: ownerNoteText.trim(),
            category: ownerNoteCategory,
            scheduled_call_at: ownerNextCallDate || undefined,
          })
        : await mobileApi.addPropertyNote(property.property_id, {
            notes: ownerNoteText.trim(),
            category: ownerNoteCategory,
            scheduled_call_at: ownerNextCallDate || undefined,
          });
      setProperty(updated);
      if (onPropertyUpdated) onPropertyUpdated(updated);
      if (ownerNextCallDate) {
        scheduleActivityReminder(
          'followup',
          `OWNER-${property.property_id}`,
          property.owner_name || property.society_name || 'Property Owner',
          ownerNextCallDate,
          property.owner_phone
        );
      }
      const wasEdit = editingNoteIndex !== null;
      setOwnerNoteModalVisible(false);
      setEditingNoteIndex(null);
      setOwnerNoteText('');
      setOwnerNextCallDate('');
      setOwnerNoteCategory('General Note');
      showToast(
        wasEdit ? 'Updated' : 'Saved',
        wasEdit
          ? 'Owner follow-up updated.'
          : (ownerNextCallDate ? 'Owner note saved and follow-up scheduled.' : 'Owner note saved.'),
        'success'
      );
    } catch (err: any) {
      showToast('Error', err.message || 'Could not save owner note.', 'error');
    } finally {
      setSavingOwnerNote(false);
    }
  };

  if (loading && !property) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT }}>
        <SkeletonDetail />
      </SafeAreaView>
    );
  }

  if (!property) {
    return (
      <SafeAreaView style={styles.errorContainer}>
        <Ionicons name="alert-circle-outline" size={48} color="#DC2626" />
        <Text style={styles.errorTitle}>Property Not Found</Text>
        <Text style={styles.errorDesc}>Record #{propertyId} could not be loaded.</Text>
        <TouchableOpacity style={styles.backBtnError} onPress={onClose}>
          <Text style={styles.backBtnErrorText}>Back to Inventory</Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const statusColor =
    property.status === 'available'
      ? '#16A34A'
      : property.status === 'rented'
        ? '#2563EB'
        : property.status === 'sold'
          ? '#4F46E5'
          : property.status === 'under_negotiation'
            ? '#D97706'
            : '#6B7280';

  const statusBg =
    property.status === 'available'
      ? '#DCFCE7'
      : property.status === 'rented'
        ? '#DBEAFE'
        : property.status === 'sold'
          ? '#E0E7FF'
          : property.status === 'under_negotiation'
            ? '#FEF3C7'
            : '#F3F4F6';

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Navigation Header */}
      <View style={styles.topBar}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
          <TouchableOpacity
            style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}
            onPress={onClose}
            activeOpacity={0.75}
          >
            <Ionicons name="arrow-back" size={19} color="#0F172A" />
          </TouchableOpacity>

          <View style={{ flex: 1 }}>
            <Text style={styles.topBarTitle} numberOfLines={1}>Property Details</Text>
            <Text style={styles.topBarSubtitle} numberOfLines={1}>#{property.property_id}</Text>
          </View>
        </View>

        <View style={styles.topBarRight}>
          {isAdminOrSuper && (
            <TouchableOpacity
              style={[styles.iconCircleBtn, { backgroundColor: '#EFF6FF' }]}
              onPress={openFullEditModal}
            >
              <Ionicons name="create-outline" size={18} color="#1D4ED8" />
            </TouchableOpacity>
          )}
          {(userRole === 'super_admin' || userRole === 'admin') && (
            <TouchableOpacity
              style={[styles.iconCircleBtn, { backgroundColor: '#FEF2F2' }]}
              onPress={() => {
                Alert.alert('Delete Property', `Permanently delete #${property.property_id}?`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await mobileApi.deleteProperty(property.property_id);
                        onPropertyUpdated?.(property);
                        onClose();
                      } catch (e: any) {
                        showToast('Error', e?.message || 'Could not delete property', 'error');
                      }
                    },
                  },
                ]);
              }}
            >
              <Ionicons name="trash-outline" size={18} color="#DC2626" />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.iconCircleBtn} onPress={handleShareBrochure}>
            <Ionicons name="share-social-outline" size={18} color="#1D4ED8" />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Scroll Content */}
      <ScrollView style={styles.scrollBody} showsVerticalScrollIndicator={false}>
        {/* Status Update Banner */}
        {statusMessage && (
          <View style={styles.statusToastBanner}>
            <Ionicons name="checkmark-circle" size={16} color="#16A34A" />
            <Text style={styles.statusToastText}>{statusMessage}</Text>
          </View>
        )}

        {/* Hero Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroRowTop}>
            <TouchableOpacity style={styles.idBadgeBox} onPress={handleCopyId} activeOpacity={0.8}>
              <Text style={styles.idBadgeText}>#{property.property_id}</Text>
              <Ionicons
                name={copiedId ? 'checkmark-circle' : 'copy-outline'}
                size={14}
                color={copiedId ? '#16A34A' : '#1D4ED8'}
                style={{ marginLeft: 4 }}
              />
            </TouchableOpacity>

            {/* Interactive Status Changer Pill (Owner/Broker | Status | 15D) */}
            <TouchableOpacity
              style={[styles.statusPillBtn, { backgroundColor: statusBg, flexShrink: 1 }]}
              onPress={() => setStatusModalVisible(true)}
              activeOpacity={0.8}
            >
              <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
              <Text style={[styles.statusPillText, { color: statusColor }]} numberOfLines={1}>
                {[
                  (property as any).is_external ? 'Broker' : 'Owner',
                  property.status === 'archived' || property.status === 'unavailable'
                    ? 'Unavailable'
                    : property.status === 'rented' || property.status === 'sold'
                      ? 'Rent Out / Closed'
                      : property.status === 'reserved'
                        ? 'Deal in Progress'
                        : property.status === 'under_negotiation'
                          ? 'Under Negotiation'
                          : 'Available',
                  !(property as any).is_external &&
                  ((property as any).policy_plan === '15_days' || Boolean((property as any).policy_15_day))
                    ? '15D'
                    : null,
                ]
                  .filter(Boolean)
                  .join(' | ')}
              </Text>
              <Ionicons name="chevron-down" size={12} color={statusColor} style={{ marginLeft: 3 }} />
            </TouchableOpacity>
          </View>

          {/* Creation Date & Time Stamp */}
          {property.created_at ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, marginBottom: 8 }}>
              <Ionicons name="time-outline" size={12} color="#64748B" />
              <Text style={{ fontSize: 11, color: '#64748B' }}>
                Added: {formatDateTime(property.created_at)}
                {property.created_by_name ? ` by ${property.created_by_name}` : ''}
              </Text>
            </View>
          ) : null}

          {/* Pricing Row */}
          <View style={styles.pricingSection}>
            <View>
              <Text style={styles.priceSubLabel}>
                {property.transaction_type === 'rent' ? 'Expected Monthly Rent' : 'Expected Selling Price'}
              </Text>
              <View style={styles.priceRow}>
                <Text style={styles.priceValue}>
                  ₹{(property.expected_amount ?? 0).toLocaleString('en-IN')}
                </Text>
                {property.transaction_type === 'rent' && <Text style={styles.priceUnit}>/month</Text>}
                <View style={[styles.negBadge, { backgroundColor: property.negotiable ? '#FEF3C7' : '#F3F4F6' }]}>
                  <Text style={[styles.negBadgeText, { color: property.negotiable ? '#92400E' : '#4B5563' }]}>
                    {property.negotiable ? 'Price Negotiable' : 'Fixed Price'}
                  </Text>
                </View>
              </View>
            </View>

            <View style={styles.transTypeBox}>
              <Text style={styles.transTypeText}>{property.transaction_type === 'rent' ? 'For Rent' : 'For Sale'}</Text>
            </View>
          </View>

          {/* Society & Location */}
          <View style={styles.locationContainer}>
            <View style={styles.locationIconCircle}>
              <Ionicons name="business" size={16} color="#1D4ED8" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.societyName}>
                {property.society_name}
                {(property as any).tower ? ` · Tower - ${(property as any).tower}` : ''}
              </Text>
              <Text style={styles.locationAddress}>{property.location}</Text>
            </View>
          </View>
        </View>

        {/* 4-Tab Bar matching Enquiries Detail */}
        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderBottomWidth: 1,
            borderBottomColor: '#E2E8F0',
            marginBottom: 14,
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6 }}
          >
            {[
              { id: 'specs', label: 'Property Details', icon: 'home-outline' },
              { id: 'owner', label: 'Owner & Agent', icon: 'person-outline' },
              { id: 'followups', label: 'Follow-ups', icon: 'chatbubbles-outline' },
              ...(!(property as any).is_external
                ? [{ id: 'verification', label: 'Documents & Verification', icon: 'shield-checkmark-outline' }]
                : []),
              { id: 'timeline', label: 'Activity History', icon: 'time-outline' },
            ].map((tab) => {
              const active = activeDetailTab === tab.id;
              return (
                <TouchableOpacity
                  key={tab.id}
                  onPress={() => setActiveDetailTab(tab.id as any)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    paddingVertical: 11,
                    paddingHorizontal: 12,
                    borderBottomWidth: 2,
                    borderBottomColor: active ? '#1D4ED8' : 'transparent',
                  }}
                >
                  <Ionicons name={tab.icon as any} size={14} color={active ? '#1D4ED8' : '#64748B'} />
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: active ? '800' : '600',
                      color: active ? '#1D4ED8' : '#64748B',
                    }}
                  >
                    {tab.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>

        {/* TAB CONTENT */}
        <View>
          <FadeSlideIn key={activeDetailTab} distance={8} duration={160}>
            {/* TAB 1: PHYSICAL SPECIFICATIONS & FINANCIAL BREAKDOWN */}
            {activeDetailTab === 'specs' && (
              <>
                <View style={styles.tabContentCard}>
                  <Text style={styles.sectionHeading}>Property Specifications</Text>
                  <View style={styles.specsGrid}>
                    <View style={styles.specItem}>
                      <Ionicons name="home-outline" size={16} color="#1D4ED8" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.specLabel}>BHK / Configuration</Text>
                        <Text style={styles.specValue}>
                          {Array.isArray((property as any).property_types) && (property as any).property_types.length > 0
                            ? (property as any).property_types.join(', ')
                            : property.property_type}
                        </Text>
                      </View>
                    </View>

                    {Boolean((property as any).floor) && (
                      <View style={styles.specItem}>
                        <Ionicons name="layers-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Floor</Text>
                          <Text style={styles.specValue}>{(property as any).floor}</Text>
                        </View>
                      </View>
                    )}

                    {Boolean((property as any).tower) && (
                      <View style={styles.specItem}>
                        <Ionicons name="business-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Tower</Text>
                          <Text style={styles.specValue}>{(property as any).tower}</Text>
                        </View>
                      </View>
                    )}

                    {Boolean((property as any).area_sqft) && (
                      <View style={styles.specItem}>
                        <Ionicons name="resize-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Built-up Area</Text>
                          <Text style={styles.specValue}>{(property as any).area_sqft} sq.ft</Text>
                        </View>
                      </View>
                    )}

                    {( (Array.isArray((property as any).furnishing_options) && (property as any).furnishing_options.length > 0) || Boolean((property as any).furnishing) ) && (
                      <View style={styles.specItem}>
                        <Ionicons name="bed-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Furnishing Status</Text>
                          <Text style={styles.specValue}>
                            {Array.isArray((property as any).furnishing_options) && (property as any).furnishing_options.length > 0
                              ? (property as any).furnishing_options.join(', ')
                              : (property as any).furnishing}
                          </Text>
                        </View>
                      </View>
                    )}

                    {!(property as any).is_external && (
                      <View style={styles.specItem}>
                        <Ionicons name="megaphone-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Added Through</Text>
                          <Text style={styles.specValue}>{(property as any).generated_via || 'Direct'}</Text>
                        </View>
                      </View>
                    )}

                    {!(property as any).is_external && (property as any).generated_via === 'Other' && (property as any).generated_via_other && (
                      <View style={[styles.specItem, { width: '100%' }]}>
                        <Ionicons name="information-circle-outline" size={16} color="#D97706" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Other Source Details</Text>
                          <Text style={styles.specValue}>
                            {(property as any).generated_via_other.name || '—'}
                            {(property as any).generated_via_other.phone ? ` • ${(property as any).generated_via_other.phone}` : ''}
                            {(property as any).generated_via_other.details ? ` — ${(property as any).generated_via_other.details}` : ''}
                          </Text>
                        </View>
                      </View>
                    )}

                    {!(property as any).is_external && (
                      <View style={styles.specItem}>
                        <Ionicons name="cash-outline" size={16} color="#16A34A" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Owner&apos;s Brokerage</Text>
                          <Text style={styles.specValue}>{(property as any).owner_giving_brokerage !== false ? 'Yes' : 'No'}</Text>
                        </View>
                      </View>
                    )}

                    {property.additional_rooms && property.additional_rooms.length > 0 && (
                      <View style={styles.specItem}>
                        <Ionicons name="layers-outline" size={16} color="#1D4ED8" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.specLabel}>Extra Rooms</Text>
                          <Text style={styles.specValue}>{property.additional_rooms.join(', ')}</Text>
                        </View>
                      </View>
                    )}

                    {(property as any).tenant_type && (
                      <View style={styles.specItem}>
                        <Ionicons name="people-outline" size={16} color="#1D4ED8" />
                        <View>
                          <Text style={styles.specLabel}>Preferred Tenant</Text>
                          <Text style={[styles.specValue, { textTransform: 'capitalize' }]}>
                            {String((property as any).tenant_type).replace(/_/g, ' ')}
                          </Text>
                        </View>
                      </View>
                    )}

                    {(property as any).possession_date && (
                      <View style={styles.specItem}>
                        <Ionicons name="calendar-outline" size={16} color="#1D4ED8" />
                        <View>
                          <Text style={styles.specLabel}>Available From</Text>
                          <Text style={styles.specValue}>
                            {new Date((property as any).possession_date).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                          </Text>
                        </View>
                      </View>
                    )}
                  </View>
                </View>

                {/* SECTION 2: RENT & OTHER CHARGES */}
                <View style={styles.tabContentCard}>
                  <Text style={styles.sectionHeading}>Rent & Other Charges</Text>
                  <View style={styles.financialList}>
                    <View style={styles.financialRow}>
                      <Text style={styles.finLabel}>Asking Rate / Price</Text>
                      <Text style={styles.finValBold}>
                        ₹{(property.expected_amount ?? 0).toLocaleString('en-IN')}{property.transaction_type === 'rent' ? ' / mo' : ''}
                      </Text>
                    </View>

                    <View style={styles.financialRow}>
                      <Text style={styles.finLabel}>Society Maintenance</Text>
                      <Text style={styles.finVal}>
                        {property.maintenance_mode === 'included'
                          ? 'Included in Rate'
                          : `₹${(property.maintenance_amount || 0).toLocaleString('en-IN')}/mo Extra`}
                      </Text>
                    </View>

                    <View style={styles.financialRow}>
                      <Text style={styles.finLabel}>Security Deposit</Text>
                      <Text style={styles.finVal}>
                        {property.security_deposit
                          ? `₹${property.security_deposit.toLocaleString('en-IN')}`
                          : 'Not specified'}
                      </Text>
                    </View>

                    <View style={styles.financialRow}>
                      <Text style={styles.finLabel}>Price Negotiation</Text>
                      <Text style={[styles.finVal, { color: property.negotiable ? '#D97706' : '#4B5563' }]}>
                        {property.negotiable ? 'Open to Negotiation' : 'Fixed Price Policy'}
                      </Text>
                    </View>

                    {property.additional_charges && property.additional_charges.length > 0 && (
                      <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F3F4F6' }}>
                        <Text style={[styles.sectionHeading, { marginBottom: 8 }]}>ADDITIONAL / AMENITY CHARGES</Text>
                        {property.additional_charges.map((chg, idx) => (
                          <View key={idx} style={styles.chargeRow}>
                            <Text style={styles.chargeName}>{chg.name}</Text>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text style={{ fontSize: 11, color: '#6B7280', textTransform: 'capitalize' }}>
                                {chg.frequency === 'monthly' ? 'Monthly' : 'One-time'}
                              </Text>
                              <Text style={styles.chargeAmount}>₹{(chg.amount ?? 0).toLocaleString('en-IN')}</Text>
                            </View>
                          </View>
                        ))}
                      </View>
                    )}
                  </View>
                </View>

                {(() => {
                  const additionalNotes = String(property.notes || '')
                    .split(/\n+/)
                    .map((line) =>
                      line
                        .replace(/\s*\|\s*Available From:[^|\n]*/gi, '')
                        .replace(/^Available From:[^|\n]*/gi, '')
                        .trim()
                    )
                    .filter((line) => Boolean(line) && !/^\[[^\]]+\]:\s*/.test(line));
                  if (additionalNotes.length === 0) return null;
                  return (
                    <View style={styles.tabContentCard}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                        <View style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                          <Ionicons name="document-text-outline" size={14} color="#1D4ED8" />
                        </View>
                        <Text style={[styles.sectionHeading, { marginBottom: 0 }]}>ADDITIONAL PROPERTY NOTES</Text>
                      </View>
                      <View style={{ gap: 6 }}>
                        {additionalNotes.map((line, idx) => (
                          <Text key={idx} style={{ fontSize: 13, color: '#334155', lineHeight: 19 }}>
                            {line}
                          </Text>
                        ))}
                      </View>
                    </View>
                  );
                })()}
              </>
            )}

            {/* TAB 2: OWNER, AGENT & FOLLOW-UP LOGS */}
            {activeDetailTab === 'owner' && (() => {
              const isBrokerProp = Boolean((property as any).is_external);
              const hasOwnerInfo = Boolean(property.owner_name?.trim() || property.owner_phone?.trim());
              const hasBrokerInfo = Boolean(property.agent_name?.trim() || property.agent_phone?.trim());
              const showOwnerSection = !isBrokerProp || hasOwnerInfo;
              const showBrokerSection = isBrokerProp && hasBrokerInfo;
              const canSeeOwnerPhone = userRole !== 'field_executive' || Boolean((property as any).allow_owner_mobile ?? true);

              return (
                <View style={styles.tabContentCard}>
                  {showOwnerSection && (
                    <>
                      <Text style={styles.sectionHeading}>OWNER INFORMATION</Text>
                      <View style={[styles.contactCard, { borderRadius: 14, padding: 14, borderColor: '#E2E8F0' }]}>
                        <View style={styles.contactHeaderRow}>
                          <View style={[styles.contactAvatar, { width: 44, height: 44, borderRadius: 12, backgroundColor: '#EFF6FF' }]}>
                            <Text style={[styles.contactAvatarText, { color: '#1D4ED8', fontSize: 17 }]}>
                              {property.owner_name ? property.owner_name.charAt(0).toUpperCase() : 'O'}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text style={[styles.contactName, { fontSize: 15 }]}>{property.owner_name || 'Property Owner'}</Text>
                              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: '#DBEAFE' }}>
                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#1D4ED8' }}>OWNER</Text>
                              </View>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }}>
                              <Ionicons name={canSeeOwnerPhone ? 'call-outline' : 'lock-closed-outline'} size={12} color={canSeeOwnerPhone ? '#475569' : '#94A3B8'} />
                              <Text style={[styles.contactPhone, { marginTop: 0, color: canSeeOwnerPhone ? '#475569' : '#94A3B8' }]}>
                                {canSeeOwnerPhone ? (property.owner_phone || 'No mobile added') : 'Hidden by Admin'}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {canSeeOwnerPhone && Boolean(property.owner_phone) && (
                          <View style={[styles.contactActionsRow, { marginTop: 12, gap: 8 }]}>
                            <TouchableOpacity style={[styles.callContactBtn, { flex: 1, paddingVertical: 10, borderRadius: 10 }]} onPress={handleCallOwner}>
                              <Ionicons name="call" size={14} color="#059669" />
                              <Text style={styles.callContactBtnText}>Call Owner</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    </>
                  )}

                  {showBrokerSection && (
                    <View style={{ marginTop: showOwnerSection ? 16 : 0 }}>
                      <Text style={styles.sectionHeading}>BROKER / AGENT INFORMATION</Text>
                      <View style={[styles.contactCard, { borderRadius: 14, padding: 14, borderColor: '#E2E8F0' }]}>
                        <View style={styles.contactHeaderRow}>
                          <View style={[styles.contactAvatar, { width: 44, height: 44, borderRadius: 12, backgroundColor: '#F3E8FF' }]}>
                            <Text style={[styles.contactAvatarText, { color: '#7C3AED', fontSize: 17 }]}>
                              {property.agent_name ? property.agent_name.charAt(0).toUpperCase() : 'B'}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                              <Text style={[styles.contactName, { fontSize: 15 }]}>{property.agent_name || 'Broker / Agent'}</Text>
                              <View style={{ paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: '#F3E8FF' }}>
                                <Text style={{ fontSize: 9.5, fontWeight: '800', color: '#7C3AED' }}>BROKER</Text>
                              </View>
                            </View>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 3 }}>
                              <Ionicons name="call-outline" size={12} color="#475569" />
                              <Text style={[styles.contactPhone, { marginTop: 0, color: '#475569' }]}>
                                {property.agent_phone || 'No phone provided'}
                              </Text>
                            </View>
                          </View>
                        </View>

                        {Boolean(property.agent_phone) && (
                          <View style={[styles.contactActionsRow, { marginTop: 12, gap: 8 }]}>
                            <TouchableOpacity style={[styles.callContactBtn, { flex: 1, paddingVertical: 10, borderRadius: 10 }]} onPress={handleCallAgent}>
                              <Ionicons name="call" size={14} color="#059669" />
                              <Text style={styles.callContactBtnText}>Call Broker</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    </View>
                  )}
                </View>
              );
            })()}

            {/* TAB 2b: FOLLOW-UPS (Exact match to Enquiry Follow-ups Tab) */}
            {activeDetailTab === 'followups' && (() => {
              const noteEntries = property.notes
                ? String(property.notes)
                    .split(/\n+/)
                    .map((line) => line.trim())
                    .filter((line) => /^\[([^\]]+)\]:\s*(.+)$/.test(line))
                : [];
              const activeRem = ownerReminders[0] || null;
              const activeRemOverdue = activeRem?.scheduled_at
                ? parseUtcDate(activeRem.scheduled_at).getTime() < Date.now()
                : false;
              const totalCount = noteEntries.length > 0 ? noteEntries.length : (activeRem ? 1 : 0);

              return (
                <View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>
                      Follow-up Notes ({totalCount})
                    </Text>
                    {isAdminOrSuper && (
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
                          setEditingNoteIndex(null);
                          setOwnerNoteCategory('General Note');
                          setOwnerNoteText('');
                          setOwnerNextCallDate('');
                          setOwnerNoteModalVisible(true);
                        }}
                        activeOpacity={0.85}
                      >
                        <Ionicons name="add-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={{ color: '#FFFFFF', fontSize: 12.5, fontWeight: '700' }}>Add Follow-up</Text>
                      </TouchableOpacity>
                    )}
                  </View>

                  {totalCount === 0 ? (
                    <View style={{ backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', paddingVertical: 28, paddingHorizontal: 16, alignItems: 'center' }}>
                      <Ionicons name="chatbubbles-outline" size={32} color={themeTokens.colors.textSecondary} />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A', marginTop: 8 }}>No follow-up notes yet</Text>
                      <Text style={{ fontSize: 12, color: '#64748B', marginTop: 4, textAlign: 'center' }}>
                        Tap Add Follow-up above to log your owner call or remarks.
                      </Text>
                    </View>
                  ) : (
                    <View style={{ gap: 10 }}>
                      {noteEntries.length === 0 && activeRem ? (
                        <View
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            padding: 12,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                            <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
                              <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1D4ED8' }} numberOfLines={1}>
                                General Note
                              </Text>
                            </View>
                            <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                              {formatDateTime(activeRem.created_at || activeRem.scheduled_at)}
                            </Text>
                          </View>
                          {activeRem.notes ? (
                            <Text style={[styles.ownerNotesHistoryText, { lineHeight: 19 }]}>
                              {String(activeRem.notes).replace(/^\[(Owner Call|Owner Follow-up|General Note)\]\s*/i, '')}
                            </Text>
                          ) : null}
                          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8, backgroundColor: activeRemOverdue ? '#FEF2F2' : '#F5F3FF', borderWidth: 1, borderColor: activeRemOverdue ? '#FECACA' : '#DDD6FE', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' }}>
                            {activeRemOverdue ? (
                              <View style={{ backgroundColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>OVERDUE</Text>
                              </View>
                            ) : (
                              <Ionicons name="alarm-outline" size={13} color="#7C3AED" />
                            )}
                            <Text style={{ fontSize: 11, fontWeight: '700', color: activeRemOverdue ? '#991B1B' : '#6D28D9' }}>
                              {activeRemOverdue ? `Next was ${formatDateTime(activeRem.scheduled_at)}` : `Next Schedule: ${formatDateTime(activeRem.scheduled_at)}`}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                            <Ionicons name="person-circle-outline" size={14} color="#64748B" />
                            <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }} numberOfLines={1}>
                              Done by {activeRem.responsible_name || 'Team Member'}
                            </Text>
                          </View>
                        </View>
                      ) : null}

                      {noteEntries.map((noteLine, nIdx) => {
                        const m = noteLine.match(/^\[([^\]]+)\]:\s*(.+)$/);
                        const rawHeader = m ? m[1] : '';
                        const catMatch = rawHeader.match(/\(([^)]+)\)\s*$/);
                        const rawCat = catMatch ? catMatch[1].trim() : '';
                        const reasonLabel =
                          rawCat && !['owner call', 'owner follow-up'].includes(rawCat.toLowerCase())
                            ? rawCat
                            : 'General Note';
                        const cleanHeader = rawHeader.replace(/\s*\([^)]+\)\s*$/, '');
                        const headerParts = cleanHeader.split('•').map((s) => s.trim());
                        const dateText = headerParts[0] || '';
                        const authorText = headerParts[1] || 'Team Member';
                        const bodyText = m ? m[2] : noteLine;
                        const showRemOnThisCard = nIdx === 0 && !!activeRem?.scheduled_at;

                        return (
                          <View
                            key={nIdx}
                            style={{
                              backgroundColor: '#FFFFFF',
                              borderRadius: 12,
                              borderWidth: 1,
                              borderColor: '#E2E8F0',
                              padding: 12,
                            }}
                          >
                            {/* Top Row: Reason (Left) + Date & Time & Edit (Right) */}
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8, gap: 8 }}>
                              <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
                                <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#1D4ED8' }} numberOfLines={1}>
                                  {reasonLabel}
                                </Text>
                              </View>
                              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                                {dateText ? (
                                  <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                                    {dateText}
                                  </Text>
                                ) : null}
                                {isAdminOrSuper ? (
                                  <TouchableOpacity
                                    onPress={() => {
                                      setEditingNoteIndex(nIdx);
                                      setOwnerNoteCategory(reasonLabel);
                                      setOwnerNoteText(bodyText);
                                      setOwnerNextCallDate(showRemOnThisCard && activeRem?.scheduled_at ? activeRem.scheduled_at : '');
                                      setOwnerNoteModalVisible(true);
                                    }}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                  >
                                    <Ionicons name="create-outline" size={16} color="#1D4ED8" />
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            </View>

                            {/* Middle: Notes */}
                            <Text style={[styles.ownerNotesHistoryText, { lineHeight: 19 }]}>
                              {bodyText}
                            </Text>

                            {showRemOnThisCard ? (
                              <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8, backgroundColor: activeRemOverdue ? '#FEF2F2' : '#F5F3FF', borderWidth: 1, borderColor: activeRemOverdue ? '#FECACA' : '#DDD6FE', paddingHorizontal: 9, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' }}>
                                {activeRemOverdue ? (
                                  <View style={{ backgroundColor: '#DC2626', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 4 }}>
                                    <Text style={{ fontSize: 10, fontWeight: '800', color: '#FFFFFF' }}>OVERDUE</Text>
                                  </View>
                                ) : (
                                  <Ionicons name="alarm-outline" size={13} color="#7C3AED" />
                                )}
                                <Text style={{ fontSize: 11, fontWeight: '700', color: activeRemOverdue ? '#991B1B' : '#6D28D9' }}>
                                  {activeRemOverdue ? `Next was ${formatDateTime(activeRem.scheduled_at)}` : `Next Schedule: ${formatDateTime(activeRem.scheduled_at)}`}
                                </Text>
                              </View>
                            ) : null}

                            {/* Bottom: Done by whom */}
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                              <Ionicons name="person-circle-outline" size={14} color="#64748B" />
                              <Text style={{ fontSize: 11, fontWeight: '600', color: '#64748B' }} numberOfLines={1}>
                                Done by {authorText}
                              </Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })()}

            {/* TAB 3: VERIFICATION CHECKLIST */}
            {!(property as any).is_external && activeDetailTab === 'verification' && (() => {
              const checklist = (property as any).verification_checklist || {};
              const bothVerified = Boolean(
                (property as any).is_verified &&
                checklist.photos_collected?.checked &&
                checklist.video_collected?.checked
              );
              return (
                <View style={{ gap: 12 }}>
                  <View style={styles.tabContentCard}>
                    <View style={{ padding: 12, backgroundColor: '#F0FDF4', borderRadius: 10, borderWidth: 1, borderColor: '#BBF7D0' }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <Text style={{ fontSize: 12, fontWeight: '800', color: bothVerified ? '#166534' : '#92400E' }}>
                          VERIFICATION {bothVerified ? '• VERIFIED' : '• PENDING'}
                        </Text>
                        {isAdminOrSuper && bothVerified && (
                          <TouchableOpacity
                            onPress={() => {
                              setRevertReason('');
                              setRevertModalVisible(true);
                            }}
                            style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 }}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>Undo Verification</Text>
                          </TouchableOpacity>
                        )}
                      </View>

                      {[
                        { key: 'photos_collected', label: 'Photos Collected' },
                        { key: 'video_collected', label: 'Property Video Collected' },
                      ].map((item) => {
                        const entry = checklist[item.key] || {};
                        return (
                          <TouchableOpacity
                            key={item.key}
                            style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}
                            onPress={async () => {
                              const prevProp = property;
                              const nextChecked = !entry.checked;
                              const nextChecklist = {
                                ...checklist,
                                [item.key]: { ...entry, checked: nextChecked },
                              };
                              const optimisticVerified = Boolean(
                                nextChecklist.photos_collected?.checked &&
                                nextChecklist.video_collected?.checked
                              );
                              const optimisticProp = {
                                ...property,
                                verification_checklist: nextChecklist,
                                is_verified: optimisticVerified,
                              } as any;
                              setProperty(optimisticProp);
                              if (onPropertyUpdated) onPropertyUpdated(optimisticProp);
                              try {
                                const updated = await mobileApi.updatePropertyVerificationChecklist(property.property_id, {
                                  [item.key]: nextChecked,
                                  drive_link: driveLinkInput.trim(),
                                  youtube_link: youtubeLinkInput.trim(),
                                  instagram_link: instagramLinkInput.trim(),
                                });
                                setProperty(updated);
                                if (onPropertyUpdated) onPropertyUpdated(updated);
                                mobileApi.getPropertyTimeline(property.property_id).then((tl: any) => {
                                  if (tl) setPropTimeline(tl.events || tl.items || []);
                                }).catch(() => { });
                              } catch (err: any) {
                                setProperty(prevProp);
                                if (onPropertyUpdated) onPropertyUpdated(prevProp);
                                showToast('Checklist Error', err?.message || 'Could not update verification checklist.', 'error');
                              }
                            }}
                          >
                            <Ionicons
                              name={entry.checked ? 'checkbox' : 'square-outline'}
                              size={18}
                              color={entry.checked ? '#16A34A' : '#64748B'}
                            />
                            <Text style={{ marginLeft: 8, fontSize: 13, color: '#0F172A' }}>
                              {item.label}{entry.by_name ? ` (${entry.by_name})` : ''}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}

                      {userRole !== 'field_executive' && (
                        <View style={{ backgroundColor: '#FFFFFF', padding: 8, borderRadius: 8, borderWidth: 1, borderColor: '#DCFCE7', marginTop: 8, gap: 6 }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>Optional Media Links</Text>
                          <TextInput
                            style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12 }}
                            placeholder="Property Photos / Documents Link (optional)..."
                            value={driveLinkInput}
                            onChangeText={setDriveLinkInput}
                            autoCapitalize="none"
                          />
                          <TextInput
                            style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12 }}
                            placeholder="Property Video Link (optional)..."
                            value={youtubeLinkInput}
                            onChangeText={setYoutubeLinkInput}
                            autoCapitalize="none"
                          />
                          <TextInput
                            style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 6, fontSize: 12 }}
                            placeholder="Instagram Video Link (optional)..."
                            value={instagramLinkInput}
                            onChangeText={setInstagramLinkInput}
                            autoCapitalize="none"
                          />
                        </View>
                      )}
                    </View>
                  </View>

                  {isAdminOrSuper && (
                    <View style={styles.tabContentCard}>
                      <View style={{ padding: 12, backgroundColor: '#EFF6FF', borderRadius: 10, borderWidth: 1, borderColor: '#BFDBFE' }}>
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E40AF' }}>
                              15-DAY GUARANTEE POLICY
                            </Text>
                            <Text style={{ fontSize: 11, color: '#475569', marginTop: 1 }}>
                              {(property as any).policy_plan === '15_days' ? 'Enabled — Priority listing active' : 'Off — Standard listing'}
                            </Text>
                          </View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ fontSize: 11, fontWeight: '800', color: (property as any).policy_plan === '15_days' ? '#1D4ED8' : '#64748B' }}>
                              {(property as any).policy_plan === '15_days' ? 'ON' : 'OFF'}
                            </Text>
                            <Switch
                              value={(property as any).policy_plan === '15_days'}
                              trackColor={{ false: '#CBD5E1', true: '#93C5FD' }}
                              thumbColor={(property as any).policy_plan === '15_days' ? '#1D4ED8' : '#F8FAFC'}
                              onValueChange={async (val) => {
                                const prevProp = property;
                                const nextPlan = val ? '15_days' : 'none';
                                const optimistic = {
                                  ...property,
                                  policy_plan: nextPlan,
                                  policy_agreement_signed: val ? Boolean((property as any).policy_agreement_signed) : false,
                                } as any;
                                setProperty(optimistic);
                                if (onPropertyUpdated) onPropertyUpdated(optimistic);
                                try {
                                  const updated = await mobileApi.updatePropertyPolicy(property.property_id, {
                                    policy_plan: nextPlan,
                                    policy_agreement_signed: val ? Boolean((property as any).policy_agreement_signed) : false,
                                  });
                                  setProperty(updated);
                                  if (onPropertyUpdated) onPropertyUpdated(updated);
                                  showToast('15-Day Policy', val ? '15-Day Policy turned ON.' : '15-Day Policy turned OFF.', 'success');
                                } catch (err: any) {
                                  setProperty(prevProp);
                                  if (onPropertyUpdated) onPropertyUpdated(prevProp);
                                  showToast('Policy Error', err?.message || 'Could not update 15-Day Policy.', 'error');
                                }
                              }}
                            />
                          </View>
                        </View>
                        {(property as any).policy_plan === '15_days' && (
                          <>
                            <TouchableOpacity
                              style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 5 }}
                              onPress={async () => {
                                const nextSigned = !Boolean((property as any).policy_agreement_signed);
                                try {
                                  const updated = await mobileApi.updatePropertyPolicy(property.property_id, {
                                    policy_plan: '15_days',
                                    policy_agreement_signed: nextSigned,
                                  });
                                  setProperty(updated);
                                  if (onPropertyUpdated) onPropertyUpdated(updated);
                                } catch (err: any) {
                                  showToast('Policy Error', err?.message || 'Could not update agreement status.', 'error');
                                }
                              }}
                            >
                              <Ionicons
                                name={(property as any).policy_agreement_signed ? 'checkbox' : 'square-outline'}
                                size={18}
                                color="#1D4ED8"
                              />
                              <Text style={{ marginLeft: 8, fontSize: 12.5, fontWeight: '600', color: '#1D4ED8' }}>
                                Agreement Signed {(property as any).policy_agreement_signed ? '(Top Priority)' : '(Pending)'}
                              </Text>
                            </TouchableOpacity>
                            {[
                              { key: 'posted_listed', label: 'Posted / Listed (15-Day Urgent)' },
                            ].map((todo) => {
                              const entry = checklist[todo.key] || {};
                              return (
                                <TouchableOpacity
                                  key={todo.key}
                                  style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 6 }}
                                  onPress={async () => {
                                    const prevProp = property;
                                    const nextChecked = !entry.checked;
                                    const nextChecklist = {
                                      ...checklist,
                                      [todo.key]: { ...entry, checked: nextChecked },
                                    };
                                    const optimisticProp = {
                                      ...property,
                                      verification_checklist: nextChecklist,
                                      is_verified: Boolean(
                                        nextChecklist.photos_collected?.checked &&
                                        nextChecklist.video_collected?.checked
                                      ),
                                    } as any;
                                    setProperty(optimisticProp);
                                    if (onPropertyUpdated) onPropertyUpdated(optimisticProp);
                                    try {
                                      const updated = await mobileApi.updatePropertyVerificationChecklist(property.property_id, {
                                        [todo.key]: nextChecked,
                                      });
                                      setProperty(updated);
                                      if (onPropertyUpdated) onPropertyUpdated(updated);
                                      mobileApi.getPropertyTimeline(property.property_id).then((tl: any) => {
                                        if (tl) setPropTimeline(tl.events || tl.items || []);
                                      }).catch(() => { });
                                    } catch (err: any) {
                                      setProperty(prevProp);
                                      if (onPropertyUpdated) onPropertyUpdated(prevProp);
                                      showToast('Policy To-Do Error', err?.message || 'Could not update 15-Day Policy item.', 'error');
                                    }
                                  }}
                                >
                                  <Ionicons
                                    name={entry.checked ? 'checkbox' : 'square-outline'}
                                    size={18}
                                    color={entry.checked ? '#1D4ED8' : '#64748B'}
                                  />
                                  <Text style={{ marginLeft: 8, fontSize: 13, color: '#0F172A' }}>
                                    {todo.label}{entry.by_name ? ` (${entry.by_name})` : ''}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })}
                          </>
                        )}
                      </View>
                    </View>
                  )}

                  {isAdminOrSuper && (
                    <View style={styles.tabContentCard}>
                      <TouchableOpacity
                        onPress={async () => {
                          const prevProp = property;
                          const nextVal = !((property as any).allow_owner_mobile ?? true);
                          const optimistic = { ...property, allow_owner_mobile: nextVal } as any;
                          setProperty(optimistic);
                          if (onPropertyUpdated) onPropertyUpdated(optimistic);
                          try {
                            const updated = await mobileApi.updatePropertyMobileVisibility(property.property_id, nextVal);
                            setProperty(updated);
                            if (onPropertyUpdated) onPropertyUpdated(updated);
                            showToast('Visibility Updated', `Owner mobile is now ${nextVal ? 'visible' : 'hidden'} for Field Executives.`, 'success');
                          } catch (err: any) {
                            setProperty(prevProp);
                            if (onPropertyUpdated) onPropertyUpdated(prevProp);
                            showToast('Error', err?.message || 'Could not update mobile visibility', 'error');
                          }
                        }}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}
                        activeOpacity={0.8}
                      >
                        <Ionicons name={((property as any).allow_owner_mobile ?? true) ? 'checkbox' : 'square-outline'} size={20} color="#16A34A" />
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A' }}>
                            Show Owner Mobile to Field Executive
                          </Text>
                          <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                            When unchecked, Field Executives cannot view or call the owner's phone number.
                          </Text>
                        </View>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              );
            })()}

            {/* TAB 4: PROPERTY TIMELINE */}
            {activeDetailTab === 'timeline' && (
              <View style={[styles.tabContentCard, { padding: 14 }]}>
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
                        {propTimeline.length} {propTimeline.length === 1 ? 'update' : 'updates'} recorded
                      </Text>
                    </View>
                  </View>
                </View>
                {propTimeline.length === 0 ? (
                  <View style={{ paddingVertical: 18, alignItems: 'center', gap: 6 }}>
                    <Ionicons name="document-text-outline" size={24} color="#CBD5E1" />
                    <Text style={{ fontSize: 12, color: '#94A3B8', textAlign: 'center' }}>
                      No activity logged for this property yet.
                    </Text>
                  </View>
                ) : (
                  propTimeline.map((ev, idx) => {
                    const evType = String(ev.event_type || '').toLowerCase();
                    const isVisit = evType.startsWith('visit');
                    const isMeeting = evType.startsWith('meeting');
                    const isVerify = evType.includes('verify') || evType.includes('verification');
                    const isDeal = evType.startsWith('deal');
                    const dotColor = isVisit ? '#16A34A' : isMeeting ? '#2563EB' : isVerify ? '#D97706' : isDeal ? '#7C3AED' : '#4338CA';
                    const badgeBg = isVisit ? '#DCFCE7' : isMeeting ? '#DBEAFE' : isVerify ? '#FEF3C7' : isDeal ? '#F3E8FF' : '#EEF2FF';
                    const ts = ev.timestamp || ev.created_at;
                    const formatted = formatActivityEvent(ev);
                    const roleText = ev.actor_role
                      ? String(ev.actor_role).replace(/_/g, ' ').replace(/\b\w/g, (c: string) => c.toUpperCase())
                      : '';
                    return (
                      <View key={ev.id || idx} style={{ flexDirection: 'row', gap: 10 }}>
                        {/* Timeline Rail */}
                        <View style={{ alignItems: 'center', width: 16 }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dotColor, marginTop: 6 }} />
                          {idx < propTimeline.length - 1 && (
                            <View style={{ width: 2, flex: 1, backgroundColor: '#E2E8F0', marginVertical: 4 }} />
                          )}
                        </View>

                        {/* Event Card */}
                        <View
                          style={{
                            flex: 1,
                            padding: 11,
                            backgroundColor: '#F8FAFC',
                            borderWidth: 1,
                            borderColor: '#E2E8F0',
                            borderRadius: 12,
                            marginBottom: 10,
                          }}
                        >
                          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                            <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A', flex: 1 }}>
                              {formatted.title}
                            </Text>
                            <Text style={{ fontSize: 10, color: '#64748B', fontWeight: '500' }}>
                              {ts ? formatDateTime(ts) : ''}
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
                  })
                )}
              </View>
            )}

            <View style={{ height: 100 }} />
          </FadeSlideIn>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Bar */}
      <View style={styles.bottomBar}>
        {property.status !== 'rented' && property.status !== 'sold' && (
          <TouchableOpacity
            style={styles.bottomScheduleBtn}
            onPress={() => {
              if (onScheduleVisit) {
                onClose();
                onScheduleVisit(property.property_id);
              }
            }}
            activeOpacity={0.85}
          >
            <Ionicons name="calendar-outline" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
            <Text style={styles.bottomScheduleBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Schedule Visit</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.bottomWaBtn} onPress={handleWhatsAppShare} activeOpacity={0.85}>
          <Ionicons name="logo-whatsapp" size={16} color="#FFFFFF" style={{ marginRight: 5 }} />
          <Text style={styles.bottomWaBtnText} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.82}>Share Property</Text>
        </TouchableOpacity>
      </View>

      {/* Admin Revert Verification Full-Screen Page */}
      <Modal visible={revertModalVisible} animationType="slide" onRequestClose={() => setRevertModalVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setRevertModalVisible(false)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.modalTitle}>Undo Verification</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <TextInput
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, minHeight: 90, textAlignVertical: 'top', marginBottom: 14, backgroundColor: '#FFFFFF' }}
              placeholder="Mandatory reason to revert verification..."
              value={revertReason}
              onChangeText={setRevertReason}
              multiline
            />
            <TouchableOpacity
              disabled={reverting}
              style={{ backgroundColor: '#DC2626', paddingVertical: 12, borderRadius: 8, alignItems: 'center' }}
              onPress={async () => {
                if (revertReason.trim().length < 3) {
                  showToast('Reason Required', 'Please enter a reason.', 'error');
                  return;
                }
                try {
                  setReverting(true);
                  const updated = await mobileApi.revertPropertyVerification(property.property_id, revertReason.trim());
                  setProperty(updated);
                  if (onPropertyUpdated) onPropertyUpdated(updated);
                  setRevertModalVisible(false);
                  const tl: any = await mobileApi.getPropertyTimeline(property.property_id).catch(() => null);
                  if (tl) setPropTimeline(tl.events || tl.items || []);
                  showToast('Reverted', 'Verification status reset to pending.', 'success');
                } catch (err: any) {
                  showToast('Error', err?.message || 'Failed to revert verification', 'error');
                } finally {
                  setReverting(false);
                }
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{reverting ? 'Reverting...' : 'Confirm Revert'}</Text>
            </TouchableOpacity>
          </ScrollView>
          <ToastHost />
        </SafeAreaView>
      </Modal>

      {/* Schedule Meeting Modal from Inventory Detail */}
      <Modal visible={meetingModalVisible} animationType="slide" onRequestClose={() => setMeetingModalVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
          <View style={styles.modalHeader}>
            <TouchableOpacity onPress={() => setMeetingModalVisible(false)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.modalTitle}>Schedule Meeting — #{property.property_id}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <View style={{ backgroundColor: '#EFF6FF', borderWidth: 1, borderColor: '#BFDBFE', borderRadius: 10, padding: 10, marginBottom: 12 }}>
              <Text style={{ fontSize: 10, fontWeight: '800', color: '#1E40AF' }}>AUTO-SELECTED PROPERTY</Text>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#0F172A', marginTop: 2 }}>
                {property.society_name} • #{property.property_id}
              </Text>
              <Text style={{ fontSize: 11, color: '#475569' }}>{property.location}</Text>
            </View>
            <AutocompleteIdInput
              label="Target Enquiry / Client"
              placeholder="Search enquiry ID, client name, or phone..."
              value={meetingEnquiryId}
              onChangeId={setMeetingEnquiryId}
              entityType="enquiry"
              required
            />
            <DateTimePickerField
              label="Meeting Date & Time"
              value={meetingScheduledAt}
              onChangeValue={setMeetingScheduledAt}
            />
            <TextInput
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, backgroundColor: '#FFFFFF', marginTop: 10, minHeight: 70, textAlignVertical: 'top' }}
              placeholder="Meeting notes / agenda..."
              value={meetingNotes}
              onChangeText={setMeetingNotes}
              multiline
            />
            <TouchableOpacity
              disabled={schedulingMeeting}
              style={{ backgroundColor: '#2563EB', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 16 }}
              onPress={async () => {
                if (!meetingEnquiryId.trim()) {
                  showToast('Required', 'Please select an Enquiry / Client.', 'error');
                  return;
                }
                try {
                  setSchedulingMeeting(true);
                  await mobileApi.scheduleMeeting({
                    enquiry_id: meetingEnquiryId.trim(),
                    property_id: property.property_id,
                    scheduled_at: meetingScheduledAt || new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
                    notes: meetingNotes.trim() || undefined,
                  });
                  setMeetingModalVisible(false);
                  showToast('Scheduled', `Meeting scheduled for ${property.property_id}.`, 'success');
                } catch (err: any) {
                  showToast('Cannot Schedule Meeting', err?.message || 'Could not schedule meeting', 'error');
                } finally {
                  setSchedulingMeeting(false);
                }
              }}
            >
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{schedulingMeeting ? 'Scheduling...' : 'Confirm Meeting'}</Text>
            </TouchableOpacity>
          </ScrollView>
          <ToastHost />
        </SafeAreaView>
      </Modal>

      {/* Interactive Status Changer Full-Screen Page */}
      {statusModalVisible && (
        <Modal visible={statusModalVisible} animationType="slide" onRequestClose={() => setStatusModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: Platform.OS === 'android' ? STATUSBAR_HEIGHT + 8 : 10, paddingBottom: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <TouchableOpacity onPress={() => setStatusModalVisible(false)} style={styles.iconCircleBtn}>
                  <Ionicons name="arrow-back" size={19} color="#0F172A" />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>Update Property Status</Text>
                  <Text style={{ fontSize: 12, color: '#64748B', marginTop: 1 }}>#{property.property_id} • {property.society_name}</Text>
                </View>
              </View>
              <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
                <Text style={styles.formLabel}>Select Live Status</Text>

                <View style={{ gap: 10 }}>
                  {[
                    { id: 'available', label: 'Available', sub: 'Live in active inventory & ready for visits', color: '#16A34A', bg: '#F0FDF4', border: '#86EFAC' },
                    { id: 'under_negotiation', label: 'Under Negotiation', sub: 'Active offer or client discussion underway', color: '#D97706', bg: '#FFFBEB', border: '#FCD34D' },
                    { id: 'reserved', label: 'Deal in Progress', sub: 'Token received & closing pipeline active', color: '#7C3AED', bg: '#F5F3FF', border: '#C4B5FD' },
                    { id: 'rented', label: 'Rent Out / Closed', sub: 'Deal finalized and removed from active pool', color: '#2563EB', bg: '#EFF6FF', border: '#93C5FD' },
                    { id: 'archived', label: 'Unavailable', sub: 'Off market or rented by another broker', color: '#DC2626', bg: '#FEF2F2', border: '#FCA5A5' },
                  ].map((s) => {
                    const selected = property.status === s.id;
                    return (
                      <TouchableOpacity
                        key={s.id}
                        style={[
                          styles.statusOptionRow,
                          selected && { borderColor: s.border, borderWidth: 1.5, backgroundColor: s.bg },
                        ]}
                        disabled={updatingStatus}
                        onPress={() => handleStatusChange(s.id)}
                        activeOpacity={0.8}
                      >
                        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: s.bg, alignItems: 'center', justifyContent: 'center', marginRight: 12, borderWidth: 1, borderColor: s.border }}>
                          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.color }} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.statusOptionText, selected && { fontWeight: '800', color: s.color }]}>
                            {s.label}
                          </Text>
                          <Text style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>{s.sub}</Text>
                        </View>
                        {selected ? (
                          <Ionicons name="checkmark-circle" size={20} color={s.color} />
                        ) : (
                          <Ionicons name="chevron-forward" size={16} color="#CBD5E1" />
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </View>

                {updatingStatus && (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 18 }}>
                    <ActivityIndicator size="small" color="#1D4ED8" />
                    <Text style={{ fontSize: 12.5, fontWeight: '600', color: '#1D4ED8' }}>Saving status change...</Text>
                  </View>
                )}
              </ScrollView>
              <ToastHost />
            </SafeAreaView>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Full-Screen Mark Unavailable / Archive Reason Modal */}
      {archiveModalVisible && (
        <Modal visible={archiveModalVisible} animationType="slide" transparent={false} onRequestClose={() => setArchiveModalVisible(false)}>
          <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingTop: Platform.OS === 'android' ? STATUSBAR_HEIGHT + 8 : 10, paddingBottom: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <TouchableOpacity onPress={() => setArchiveModalVisible(false)} style={styles.iconCircleBtn}>
                  <Ionicons name="arrow-back" size={19} color="#0F172A" />
                </TouchableOpacity>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>Mark Property Unavailable</Text>
                  <Text style={{ fontSize: 12, color: '#64748B', marginTop: 1 }}>#{property.property_id} • Moves to Unavailable</Text>
                </View>
              </View>
              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 12, padding: 12, marginBottom: 16 }}>
                  <Ionicons name="alert-circle" size={20} color="#DC2626" />
                  <Text style={{ flex: 1, fontSize: 12, color: '#991B1B', lineHeight: 17 }}>
                    This property will be removed from your Available list and moved to <Text style={{ fontWeight: '800' }}>Unavailable</Text>.
                  </Text>
                </View>
                <Text style={styles.formLabel}>Reason for Marking Unavailable *</Text>
                <TextInput
                  style={[styles.modalInput, { height: 120, textAlignVertical: 'top', paddingTop: 12, color: '#0F172A' }]}
                  multiline
                  placeholder="e.g. Rented out by another broker, owner decided not to sell..."
                  placeholderTextColor="#475569"
                  value={archiveReason}
                  onChangeText={setArchiveReason}
                />
                <View style={styles.modalActionsRow}>
                  <TouchableOpacity style={[styles.modalCancelBtn, { flex: 1 }]} onPress={() => setArchiveModalVisible(false)}>
                    <Text style={styles.modalCancelBtnText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, { flex: 1.5, backgroundColor: '#DC2626' }]}
                    disabled={updatingStatus}
                    onPress={async () => {
                      if (!archiveReason.trim()) {
                        showToast('Reason Required', 'Please enter why this property is unavailable.', 'error');
                        return;
                      }
                      try {
                        setUpdatingStatus(true);
                        const updated = await mobileApi.archiveProperty(property.property_id, archiveReason.trim());
                        setProperty(updated);
                        if (onPropertyUpdated) onPropertyUpdated(updated);
                        setArchiveModalVisible(false);
                        showToast('Marked Unavailable', 'Property marked unavailable and moved to Unavailable.', 'success');
                      } catch (err: any) {
                        showToast('Error', err?.message || 'Could not update property status.', 'error');
                      } finally {
                        setUpdatingStatus(false);
                      }
                    }}
                  >
                    <Text style={styles.modalSubmitBtnText}>{updatingStatus ? 'Updating...' : 'Confirm Unavailable'}</Text>
                  </TouchableOpacity>
                </View>
              </ScrollView>
            </SafeAreaView>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}
      {/* Modal: Log Owner Conversation & Follow-up */}
      {ownerNoteModalVisible && (
        <Modal visible={ownerNoteModalVisible} animationType="slide" transparent onRequestClose={() => { setOwnerNoteModalVisible(false); setEditingNoteIndex(null); }}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalContent}>
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>{editingNoteIndex !== null ? 'Edit Owner Follow-up' : 'Log Owner Follow-up'}</Text>
                    <Text style={{ fontSize: 11, color: themeTokens.colors.textSecondary, marginTop: 2 }}>
                      Unit #{property.property_id} • Owner: {property.owner_name}
                    </Text>
                  </View>
                  <TouchableOpacity onPress={() => { setOwnerNoteModalVisible(false); setEditingNoteIndex(null); }}>
                    <Ionicons name="close" size={20} color="#374151" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} style={{ maxHeight: 420 }}>
                  {/* Category Chips */}
                  <Text style={styles.formLabel}>Conversation Category</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
                    {[
                      'General Note',
                      'Rent / Price Talk',
                      'Key / Access',
                      'Availability Update',
                      'Repair / Inspection',
                    ].map((cat) => (
                      <TouchableOpacity
                        key={cat}
                        style={[
                          styles.catChip,
                          ownerNoteCategory === cat && styles.catChipActive,
                        ]}
                        onPress={() => setOwnerNoteCategory(cat)}
                      >
                        <Text
                          style={[
                            styles.catChipText,
                            ownerNoteCategory === cat && styles.catChipTextActive,
                          ]}
                        >
                          {cat}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  {/* Note Remarks Textarea */}
                  <Text style={styles.formLabel}>Conversation Notes / Agreement *</Text>
                  <TextInput
                    style={[styles.modalInput, { height: 80, textAlignVertical: 'top' }]}
                    placeholder="e.g. Owner agreed to negotiate rent down to ₹62k for families. Keys with Gate 2 guard."
                    placeholderTextColor={themeTokens.colors.textSecondary}
                    multiline
                    value={ownerNoteText}
                    onChangeText={setOwnerNoteText}
                  />

                  {/* Schedule Next Call with Owner */}
                  <View style={{ marginVertical: 10 }}>
                    <DateTimePickerField
                      label="Next Follow-up Reminder (Optional)"
                      value={ownerNextCallDate}
                      onChangeValue={setOwnerNextCallDate}
                      placeholder="Pick date & time if owner asked to follow up next..."
                      helperText="Optional: set when they want a next follow-up so you get notified."
                    />
                  </View>
                </ScrollView>

                <View style={styles.modalActionsRow}>
                  <TouchableOpacity
                    style={styles.modalCancelBtn}
                    onPress={() => { setOwnerNoteModalVisible(false); setEditingNoteIndex(null); }}
                  >
                    <Text style={styles.modalCancelBtnText} numberOfLines={1}>Cancel</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, savingOwnerNote && { opacity: 0.7 }]}
                    onPress={handleSaveOwnerNote}
                    disabled={savingOwnerNote}
                  >
                    {savingOwnerNote ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                        <Text style={styles.modalSubmitBtnText} numberOfLines={1}>{editingNoteIndex !== null ? 'Update Follow-up' : 'Save Owner Note'}</Text>
                      </View>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
            <ToastHost />
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* Full-Screen Edit Inventory Modal (Admin / Super Admin) */}
      {editModalVisible && (
        <Modal visible={editModalVisible} animationType="slide" onRequestClose={() => setEditModalVisible(false)}>
          <SafeAreaView style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
              <TouchableOpacity onPress={() => setEditModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="arrow-back" size={22} color="#1E293B" />
              </TouchableOpacity>
              <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>Edit Property #{property.property_id}</Text>
              <TouchableOpacity
                onPress={handleSaveFullEdit}
                disabled={savingEdit}
                style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 8, opacity: savingEdit ? 0.6 : 1 }}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>{savingEdit ? 'Saving...' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView style={{ flex: 1, padding: 16 }} keyboardShouldPersistTaps="handled">
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 }}>Transaction Type</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {(['rent', 'sale'] as const).map((tx) => (
                  <TouchableOpacity
                    key={tx}
                    onPress={() => setEditTxType(tx)}
                    style={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: editTxType === tx ? '#1D4ED8' : '#FFFFFF', borderWidth: 1, borderColor: editTxType === tx ? '#1D4ED8' : '#CBD5E1' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: editTxType === tx ? '#FFFFFF' : '#334155', textTransform: 'capitalize' }}>{tx}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 }}>Configuration</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {['1 RK', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '4+ BHK', 'Villa', 'Commercial'].map((cfg) => {
                  const sel = editPropertyTypes[0] === cfg;
                  return (
                    <TouchableOpacity
                      key={cfg}
                      onPress={() => setEditPropertyTypes([cfg])}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: sel ? '#1D4ED8' : '#FFFFFF', borderWidth: 1, borderColor: sel ? '#1D4ED8' : '#CBD5E1' }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: sel ? '#FFFFFF' : '#334155' }}>{cfg}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 }}>Furnishing (Multi-Select)</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {['Raw', 'Semi-Furnished', 'Furnished'].map((f) => {
                  const sel = editFurnishingOpts.includes(f);
                  return (
                    <TouchableOpacity
                      key={f}
                      onPress={() => setEditFurnishingOpts((prev) => sel ? prev.filter((x) => x !== f) : [...prev, f])}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: sel ? '#0F766E' : '#FFFFFF', borderWidth: 1, borderColor: sel ? '#0F766E' : '#CBD5E1' }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '600', color: sel ? '#FFFFFF' : '#334155' }}>{f}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Floor</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editFloor} onChangeText={setEditFloor} placeholder="e.g., 4th Floor, Ground, Top" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Tower</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editTower} onChangeText={setEditTower} placeholder="e.g., A, B1, Tower 3" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Built-up Area (sq.ft)</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editAreaSqft} onChangeText={setEditAreaSqft} keyboardType="numeric" placeholder="e.g., 1250" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Society Name *</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editSocietyName} onChangeText={setEditSocietyName} />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Location *</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editLocation} onChangeText={setEditLocation} />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Expected Amount (₹) *</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editExpectedAmount} onChangeText={setEditExpectedAmount} keyboardType="numeric" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Security Deposit (₹)</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editSecurityDeposit} onChangeText={setEditSecurityDeposit} keyboardType="numeric" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 }}>Maintenance</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                {(['included', 'extra'] as const).map((m) => (
                  <TouchableOpacity
                    key={m}
                    onPress={() => setEditMaintenanceMode(m)}
                    style={{ flex: 1, paddingVertical: 8, borderRadius: 8, alignItems: 'center', backgroundColor: editMaintenanceMode === m ? '#1D4ED8' : '#FFFFFF', borderWidth: 1, borderColor: editMaintenanceMode === m ? '#1D4ED8' : '#CBD5E1' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: editMaintenanceMode === m ? '#FFFFFF' : '#334155', textTransform: 'capitalize' }}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {editMaintenanceMode === 'extra' && (
                <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editMaintenanceAmount} onChangeText={setEditMaintenanceAmount} keyboardType="numeric" placeholder="Maintenance Amount (₹)" />
              )}

              <TouchableOpacity onPress={() => setEditNegotiable(!editNegotiable)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <Ionicons name={editNegotiable ? 'checkbox' : 'square-outline'} size={20} color="#1D4ED8" />
                <Text style={{ fontSize: 13, fontWeight: '600', color: '#1E293B' }}>Price Negotiable</Text>
              </TouchableOpacity>

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Owner Name *</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editOwnerName} onChangeText={setEditOwnerName} />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Owner Phone</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editOwnerPhone} onChangeText={setEditOwnerPhone} keyboardType="phone-pad" />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Agent / Broker Name</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editAgentName} onChangeText={setEditAgentName} />

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Agent / Broker Phone</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, marginBottom: 10 }} value={editAgentPhone} onChangeText={setEditAgentPhone} keyboardType="phone-pad" />

              {!(property as any).is_external && (
                <TouchableOpacity onPress={() => setEditOwnerBrokerage(!editOwnerBrokerage)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <Ionicons name={editOwnerBrokerage ? 'checkbox' : 'square-outline'} size={20} color="#16A34A" />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: '#1E293B' }}>Owner Giving Brokerage</Text>
                </TouchableOpacity>
              )}

              <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 }}>Notes</Text>
              <TextInput style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, minHeight: 80, textAlignVertical: 'top', marginBottom: 24 }} value={editNotes} onChangeText={setEditNotes} multiline />
            </ScrollView>
            <ToastHost />
          </SafeAreaView>
        </Modal>
      )}
      <ToastHost />
    </SafeAreaView>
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
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingTop: STATUSBAR_HEIGHT,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: '#F8FAFC',
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1F2937',
    marginTop: 12,
  },
  errorDesc: {
    fontSize: 13,
    color: '#6B7280',
    textAlign: 'center',
    marginTop: 4,
    marginBottom: 20,
  },
  backBtnError: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    backgroundColor: '#1D4ED8',
    borderRadius: 8,
  },
  backBtnErrorText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingRight: 8,
  },
  backBtnLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
  topBarCenter: {
    alignItems: 'center',
  },
  topBarTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  topBarSubtitle: {
    fontSize: 11,
    fontWeight: '600',
    color: '#1D4ED8',
  },
  topBarRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollBody: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
  },
  statusToastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  statusToastText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#166534',
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 8,
  },
  heroRowTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
  },
  idBadgeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  idBadgeText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.4,
  },
  statusPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    marginRight: 6,
  },
  statusPillText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  pricingSection: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
    paddingTop: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    marginBottom: 12,
  },
  priceSubLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 3,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'wrap',
  },
  priceValue: {
    fontSize: 27,
    fontWeight: '900',
    color: '#0F172A',
    letterSpacing: -0.4,
  },
  priceUnit: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  negBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    marginLeft: 2,
  },
  negBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  transTypeBox: {
    backgroundColor: '#1E3A8A',
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
  },
  transTypeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  locationIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#DBEAFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  societyName: {
    fontSize: 14.5,
    fontWeight: '800',
    color: '#0F172A',
  },
  locationAddress: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  tabsContainer: {
    flexDirection: 'row',
    gap: 8,
    paddingRight: 16,
  },
  tabButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabButtonActive: {
    backgroundColor: '#1D4ED8',
    borderColor: '#1D4ED8',
  },
  tabButtonText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  tabButtonTextActive: {
    color: '#FFFFFF',
  },
  tabContentCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
    elevation: 1,
    shadowColor: '#0F172A',
    shadowOpacity: 0.03,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
  },
  sectionHeading: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.7,
    marginBottom: 12,
  },
  specsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    marginBottom: 14,
  },
  specItem: {
    width: '48.3%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: '#F8FAFC',
    paddingVertical: 11,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  specLabel: {
    fontSize: 10,
    color: '#64748B',
    fontWeight: '600',
  },
  specValue: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
    flexShrink: 1,
  },
  notesSection: {
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 13,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 3.5,
    borderLeftColor: '#1D4ED8',
  },
  notesSectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1E3A8A',
  },
  notesBody: {
    fontSize: 12.5,
    color: '#334155',
    lineHeight: 19,
  },
  financialList: {
    gap: 4,
  },
  financialRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 9,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  finLabel: {
    fontSize: 12.5,
    color: '#64748B',
    fontWeight: '600',
  },
  finVal: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  finValBold: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0F172A',
  },
  chargeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    paddingHorizontal: 8,
    backgroundColor: '#F8FAFC',
    borderRadius: 6,
    marginBottom: 4,
  },
  chargeName: {
    fontSize: 12,
    color: '#4B5563',
  },
  chargeAmount: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1F2937',
  },
  contactCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 14,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  contactHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  contactAvatar: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactAvatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  contactName: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1F2937',
  },
  contactPhone: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 1,
  },
  contactActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  callContactBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#D1FAE5',
    paddingVertical: 8,
    borderRadius: 6,
  },
  callContactBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  waContactBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#25D366',
    paddingVertical: 8,
    borderRadius: 6,
  },
  waContactBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  emptyMatchesBox: {
    alignItems: 'center',
    padding: 24,
  },
  emptyMatchesTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4B5563',
    marginTop: 8,
  },
  emptyMatchesSub: {
    fontSize: 12,
    color: '#9CA3AF',
    textAlign: 'center',
    marginTop: 4,
  },
  matchItemCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  matchHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 6,
  },
  matchCustomerName: {
    fontSize: 13,
    fontWeight: '800',
    color: '#1F2937',
  },
  matchEnquiryId: {
    fontSize: 10,
    color: '#64748B',
  },
  matchBudgetPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 4,
  },
  matchBudgetText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  matchLookingFor: {
    fontSize: 11.5,
    color: '#4B5563',
    marginBottom: 10,
  },
  matchActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  scheduleShowingBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    backgroundColor: '#1D4ED8',
    paddingVertical: 7,
    borderRadius: 6,
  },
  scheduleShowingBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  callMatchBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 6,
    backgroundColor: '#D1FAE5',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  callMatchBtnText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#065F46',
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: Platform.OS === 'ios' ? 20 : 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: -2 },
    shadowRadius: 0,
  },
  bottomScheduleBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#1D4ED8',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  bottomScheduleBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    flexShrink: 1,
  },
  bottomWaBtn: {
    flex: 1,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#25D366',
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  bottomWaBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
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
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingBottom: 10,
    marginBottom: 10,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1F2937',
  },
  statusOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  statusOptionText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  logOwnerNoteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
  },
  logOwnerNoteBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  ownerNotesHistoryCard: {
    marginTop: 12,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 3.5,
    borderLeftColor: '#1D4ED8',
    borderRadius: 12,
    padding: 13,
  },
  ownerNotesHistoryTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#0F172A',
  },
  addOwnerNoteLink: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  ownerNotesHistoryText: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 19,
  },
  formLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 7,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  modalInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    padding: 12,
    fontSize: 13.5,
    color: '#0F172A',
    marginBottom: 10,
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  catChipActive: {
    backgroundColor: '#EFF6FF',
    borderColor: '#2563EB',
  },
  catChipText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: '#475569',
  },
  catChipTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  modalActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 14,
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  modalSubmitBtn: {
    flex: 2,
    minHeight: 46,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
