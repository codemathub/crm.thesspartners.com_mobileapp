import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Switch,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi, onDataMutated } from '../services/api';
import { ClosingDealModal, ClosingDealSubmitPayload } from '../components/ClosingDealModal';
import { ClosedDealReceiptModal } from '../components/ClosedDealReceiptModal';
import { DealFinalizeModal } from '../components/DealFinalizeModal';
import { themeTokens } from '../theme/tokens';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';
import { formatActivityEvent } from '../utils/activityFormatter';

interface DealsPipelineScreenProps {
  onClose?: () => void;
  initialStage?: 'closing' | 'closed';
  userRole?: string;
}

const DOC_LABELS: { key: string; label: string }[] = [
  { key: 'aadhaar_first_party', label: 'Aadhaar Card (1st Party / Owner)' },
  { key: 'aadhaar_second_party', label: 'Aadhaar Card (2nd Party / Client)' },
  { key: 'pan_or_id', label: 'PAN / ID Proof' },
  { key: 'rent_agreement_signed', label: 'Rent / Sale Agreement Signed' },
  { key: 'police_verification', label: 'Police Verification Submitted' },
  { key: 'society_noc_move_in', label: 'Society NOC & Move-in' },
];

export const DealsPipelineScreen: React.FC<DealsPipelineScreenProps> = ({
  onClose,
  initialStage = 'closing',
  userRole = 'executive',
}) => {
  const [stage, setStage] = useState<'closing' | 'closed'>(initialStage);
  const [deals, setDeals] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  // Checklist modal
  const [selectedDeal, setSelectedDeal] = useState<any | null>(null);
  const [timelineDeal, setTimelineDeal] = useState<any | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const openDealTimeline = async (deal: any) => {
    setTimelineDeal(deal);
    setTimelineLoading(true);
    try {
      const res = await mobileApi.getDealTimeline(deal.deal_id);
      setTimelineEvents(res.items || []);
    } catch {
      setTimelineEvents([]);
    } finally {
      setTimelineLoading(false);
    }
  };
  const [docChecklist, setDocChecklist] = useState<Record<string, boolean>>({});
  const [tokenChecklist, setTokenChecklist] = useState<Record<string, boolean>>({});
  const [firstPartyName, setFirstPartyName] = useState('');
  const [secondPartyName, setSecondPartyName] = useState('');
  const [tenureMonths, setTenureMonths] = useState('');
  const [lockInMonths, setLockInMonths] = useState('');
  const [extProp, setExtProp] = useState<any | null>(null);
  const [extOwnerName, setExtOwnerName] = useState('');
  const [extOwnerPhone, setExtOwnerPhone] = useState('');
  const [saving, setSaving] = useState(false);

  // Void Tenure modal
  const [voidDeal, setVoidDeal] = useState<any | null>(null);
  const [voidType, setVoidType] = useState<'before_lock_in' | 'after_lock_in'>('before_lock_in');
  const [voidReason, setVoidReason] = useState('');
  const [abortDeal, setAbortDeal] = useState<any | null>(null);
  const [abortReason, setAbortReason] = useState('');
  const [relogEnquiry, setRelogEnquiry] = useState(true);
  const [editingDeal, setEditingDeal] = useState<any | null>(null);
  const [paymentModalDeal, setPaymentModalDeal] = useState<any | null>(null);
  const [closedReceiptDeal, setClosedReceiptDeal] = useState<any | null>(null);
  const [savingPaymentModal, setSavingPaymentModal] = useState(false);
  const [editDealAmount, setEditDealAmount] = useState('');
  const [editDealNotes, setEditDealNotes] = useState('');

  const loadDeals = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mobileApi.getDeals({ stage, search: search.trim() || undefined });
      setDeals(res.items || []);
    } catch (err: any) {
      showToast('Error', err.message || 'Could not load deals', 'error');
    } finally {
      setLoading(false);
    }
  }, [stage, search]);

  useEffect(() => {
    loadDeals();
    const unsubMutation = onDataMutated(() => {
      loadDeals();
    });
    const timer = setInterval(loadDeals, 15000);
    return () => {
      unsubMutation();
      clearInterval(timer);
    };
  }, [loadDeals]);

  const openChecklist = (deal: any) => {
    setSelectedDeal(deal);
    setDocChecklist({
      aadhaar_first_party: false,
      aadhaar_second_party: false,
      pan_or_id: false,
      rent_agreement_signed: false,
      police_verification: false,
      society_noc_move_in: false,
      ...(deal.doc_checklist || {}),
    });
    setTokenChecklist({
      token_received: false,
      token_receipt_shared: false,
      ...(deal.token_checklist || {}),
    });
    setFirstPartyName(deal.first_party_name || '');
    setSecondPartyName(deal.second_party_name || '');
    setTenureMonths(deal.tenure_months != null ? String(deal.tenure_months) : '11');
    setLockInMonths(deal.lock_in_months != null ? String(deal.lock_in_months) : '6');
    setExtProp(null);
    setExtOwnerName('');
    setExtOwnerPhone('');
    if (deal.property_id && deal.property_id !== 'OTHER') {
      mobileApi.getProperty(deal.property_id)
        .then((p) => {
          setExtProp(p);
          setExtOwnerName(p?.owner_name || '');
          setExtOwnerPhone(p?.owner_phone || '');
        })
        .catch(() => setExtProp(null));
    }
  };

  const handleSaveChecklist = async (finalizeAfter = false) => {
    if (!selectedDeal) return;
    if (finalizeAfter && extProp?.is_external) {
      const cleanO = extOwnerName.trim();
      const cleanP = extOwnerPhone.replace(/\D/g, '');
      if (cleanO.length < 2 || cleanP.length < 10) {
        showToast('Owner Details Required', 'Please enter Owner Name and 10-digit Owner Mobile for this external property before closing.', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      if (extProp?.is_external && extProp?.property_id && extOwnerName.trim() && extOwnerPhone.trim()) {
        await mobileApi.updateProperty(extProp.property_id, {
          owner_name: extOwnerName.trim(),
          owner_phone: extOwnerPhone.trim(),
        });
      }
      await mobileApi.updateDealChecklist(selectedDeal.deal_id, {
        doc_checklist: docChecklist,
        token_checklist: tokenChecklist,
        first_party_name: firstPartyName || undefined,
        second_party_name: secondPartyName || undefined,
        tenure_months: tenureMonths ? Number(tenureMonths) : undefined,
        lock_in_months: lockInMonths ? Number(lockInMonths) : undefined,
      });
      if (finalizeAfter) {
        await mobileApi.finalizeDeal(selectedDeal.deal_id);
        showToast('Deal Closed', `${selectedDeal.deal_id} moved to Closed Deals.`, 'success');
      } else {
        showToast('Saved', 'Checklist progress updated.', 'success');
      }
      setSelectedDeal(null);
      loadDeals();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not update deal', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleVoidTenure = async () => {
    if (!voidDeal || !voidReason.trim()) {
      showToast('Required', 'Please enter a reason for voiding tenure.', 'error');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.voidDealTenure(voidDeal.deal_id, {
        void_type: voidType,
        reason: voidReason.trim(),
        relog_enquiry: relogEnquiry,
      });
      showToast('Tenure Voided', `Property ${voidDeal.property_id} re-opened as Available.`, 'success');
      setVoidDeal(null);
      setVoidReason('');
      loadDeals();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not void tenure', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Closing &amp; Closed Deals</Text>
          <Text style={styles.headerSub}>1. Token ✓ → 2. Closing Docs → 3. Closed Deal</Text>
        </View>
        {onClose && (
          <TouchableOpacity onPress={onClose} style={styles.closeBtn}>
            <Ionicons name="close" size={22} color="#0F172A" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.tabWrap}>
        <View style={styles.tabRow}>
          <TouchableOpacity
            style={[styles.tabBtn, stage === 'closing' && styles.tabBtnActive]}
            onPress={() => setStage('closing')}
          >
            <Text style={[styles.tabText, stage === 'closing' && styles.tabTextActive]}>Closing Deals</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabBtn, stage === 'closed' && styles.tabBtnActive]}
            onPress={() => setStage('closed')}
          >
            <Text style={[styles.tabText, stage === 'closed' && styles.tabTextActive]}>Closed Deals</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#94A3B8" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search deal, customer, property..."
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {loading ? (
        <ActivityIndicator size="large" color={themeTokens.colors.primaryDark} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={deals}
          keyExtractor={(item) => item.deal_id}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No {stage} deals found.</Text>
          }
          renderItem={({ item }) => (
            <TouchableOpacity style={[styles.card, { padding: 11, paddingTop: 15, overflow: 'hidden', position: 'relative' }]} activeOpacity={0.85} onPress={() => openDealTimeline(item)}>
              {/* Top-Center Phone-Style Notch: Deal Stage */}
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  alignSelf: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 2,
                  borderBottomLeftRadius: 9,
                  borderBottomRightRadius: 9,
                  backgroundColor: stage === 'closing' ? '#FEF3C7' : '#DCFCE7',
                  borderWidth: 1,
                  borderTopWidth: 0,
                  borderColor: stage === 'closing' ? '#FDE68A' : '#BBF7D0',
                }}
              >
                <Text style={{ fontSize: 9.5, fontWeight: '800', color: stage === 'closing' ? '#92400E' : '#166534' }}>
                  {stage === 'closing' ? 'CLOSING STAGE' : 'DEAL CLOSED'}
                </Text>
              </View>

              <View style={styles.cardTop}>
                <Text style={styles.dealId}>#{item.deal_id}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {(userRole === 'super_admin' || userRole === 'admin') && (
                    <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                      <TouchableOpacity
                        onPress={() => {
                          setEditingDeal(item);
                          setEditDealAmount(String(item.final_price ?? item.deal_amount ?? ''));
                          setEditDealNotes(item.notes || '');
                        }}
                      >
                        <Ionicons name="create-outline" size={16} color="#1D4ED8" />
                      </TouchableOpacity>
                      <TouchableOpacity
                        onPress={() => {
                          Alert.alert('Delete Deal', `Delete deal ${item.deal_id}?`, [
                            { text: 'Cancel', style: 'cancel' },
                            {
                              text: 'Delete',
                              style: 'destructive',
                              onPress: async () => {
                                try {
                                  await mobileApi.deleteDeal(item.deal_id);
                                  loadDeals();
                                } catch (e: any) {
                                  showToast('Error', e?.message || 'Failed to delete', 'error');
                                }
                              },
                            },
                          ]);
                        }}
                      >
                        <Ionicons name="trash-outline" size={16} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              </View>
              <Text style={styles.customerName}>{item.customer_name}</Text>
              {item.customer_id ? (
                <Text style={[styles.subText, { color: '#1D4ED8', fontWeight: '700' }]}>Customer ID: {item.customer_id}</Text>
              ) : null}
              <Text style={styles.subText}>Property: {item.property_id} • {item.property_society || 'External'}</Text>
              {(() => {
                const finalPrice = Number(item.final_price ?? item.deal_amount ?? 0);
                const paidAmt = stage === 'closed' ? finalPrice : Number(item.total_paid ?? item.token_amount ?? 0);
                const leftAmt = stage === 'closed' ? 0 : Math.max(0, Number(item.balance_left ?? (finalPrice - paidAmt)));
                if (stage === 'closed') {
                  return (
                    <View style={{ marginTop: 6, marginBottom: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#F0FDF4', borderWidth: 1, borderColor: '#BBF7D0', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#166534' }}>Full Payment Received</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#15803D' }}>₹{finalPrice.toLocaleString('en-IN')}</Text>
                    </View>
                  );
                }
                return (
                  <View style={{ marginTop: 6, marginBottom: 4, paddingVertical: 8, paddingHorizontal: 10, borderRadius: 8, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', flexDirection: 'row', justifyContent: 'space-between' }}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Total</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>₹{finalPrice.toLocaleString('en-IN')}</Text>
                    </View>
                    <View style={{ flex: 1, alignItems: 'center' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Paid</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: '#16A34A' }}>₹{paidAmt.toLocaleString('en-IN')}</Text>
                    </View>
                    <View style={{ flex: 1, alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 10, fontWeight: '700', color: '#64748B', textTransform: 'uppercase' }}>Left</Text>
                      <Text style={{ fontSize: 13, fontWeight: '800', color: leftAmt > 0 ? '#D97706' : '#16A34A' }}>₹{leftAmt.toLocaleString('en-IN')}</Text>
                    </View>
                  </View>
                );
              })()}
              {(item.moving_charges != null || item.doc_charges != null || item.final_commission != null) && (
                <Text style={styles.subText}>
                  Moving: ₹{Number(item.moving_charges ?? 0).toLocaleString('en-IN')} • Doc: ₹{Number(item.doc_charges ?? 0).toLocaleString('en-IN')} • Commission: ₹{Number(item.final_commission ?? 0).toLocaleString('en-IN')}
                </Text>
              )}
              {item.abort_request_status === 'pending' && (
                <View style={{ marginTop: 6, padding: 8, borderRadius: 10, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#FDE68A' }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#92400E' }}>
                    Abort Request Pending Admin Approval{item.abort_request_reason ? `: ${item.abort_request_reason}` : ''}
                  </Text>
                  {(userRole === 'admin' || userRole === 'super_admin') && (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
                      <TouchableOpacity
                        style={{ flex: 1, backgroundColor: '#DC2626', paddingVertical: 6, borderRadius: 8, alignItems: 'center' }}
                        onPress={async () => {
                          try {
                            await mobileApi.decideDealAbort(item.deal_id, true);
                            showToast('Approved', `Deal ${item.deal_id} aborted.`, 'success');
                            loadDeals();
                          } catch (e: any) {
                            showToast('Error', e?.message || 'Failed', 'error');
                          }
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>Approve Abort</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={{ flex: 1, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#CBD5E1', paddingVertical: 6, borderRadius: 8, alignItems: 'center' }}
                        onPress={async () => {
                          try {
                            await mobileApi.decideDealAbort(item.deal_id, false);
                            showToast('Rejected', `Abort request rejected for ${item.deal_id}.`, 'info');
                            loadDeals();
                          } catch (e: any) {
                            showToast('Error', e?.message || 'Failed', 'error');
                          }
                        }}
                      >
                        <Text style={{ color: '#0F172A', fontSize: 11, fontWeight: '700' }}>Reject</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>
              )}
              {stage === 'closing' ? (
                <View style={{ gap: 8, marginTop: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0, backgroundColor: '#1D4ED8' }]} onPress={() => setPaymentModalDeal(item)}>
                      <Text style={styles.primaryBtnText} numberOfLines={1}>Payment &amp; Receipt</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]} onPress={() => openChecklist(item)}>
                      <Text style={styles.primaryBtnText} numberOfLines={1}>Docs &amp; Finalize</Text>
                    </TouchableOpacity>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TouchableOpacity
                      style={[styles.warnBtn, { flex: 1, marginTop: 0 }]}
                      onPress={() => {
                        setAbortDeal(item);
                        setAbortReason('');
                      }}
                    >
                      <Text style={styles.warnBtnText} numberOfLines={1}>Abort Deal</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.warnBtn, { flex: 1, marginTop: 0 }]} onPress={() => openDealTimeline(item)}>
                      <Text style={styles.warnBtnText} numberOfLines={1}>Timeline</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0, backgroundColor: '#1D4ED8' }]} onPress={() => setClosedReceiptDeal(item)}>
                    <Text style={styles.primaryBtnText}>Receipt</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={[styles.primaryBtn, { flex: 1, marginTop: 0 }]} onPress={() => openDealTimeline(item)}>
                    <Text style={styles.primaryBtnText}>Timeline</Text>
                  </TouchableOpacity>
                  {(userRole === 'super_admin' || userRole === 'admin') && (
                    <TouchableOpacity style={[styles.warnBtn, { flex: 1, marginTop: 0 }]} onPress={() => setVoidDeal(item)}>
                      <Text style={styles.warnBtnText}>Void Tenure</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}

      {/* Edit Deal Modal (Admin / Super Admin) */}
      <Modal visible={!!editingDeal} animationType="fade" transparent onRequestClose={() => setEditingDeal(null)}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center' }} keyboardShouldPersistTaps="handled">
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 16, gap: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>Edit Deal {editingDeal?.deal_id}</Text>
            <Text style={{ fontSize: 12, fontWeight: '600', color: '#475569' }}>Final Price / Deal Amount (₹)</Text>
            <TextInput
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13 }}
              value={editDealAmount}
              onChangeText={setEditDealAmount}
              keyboardType="numeric"
            />
            <Text style={{ fontSize: 12, fontWeight: '600', color: '#475569' }}>Notes</Text>
            <TextInput
              style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, fontSize: 13, minHeight: 70, textAlignVertical: 'top' }}
              value={editDealNotes}
              onChangeText={setEditDealNotes}
              multiline
            />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
              <TouchableOpacity onPress={() => setEditingDeal(null)} style={{ paddingHorizontal: 12, paddingVertical: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: '#64748B' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 8 }}
                onPress={async () => {
                  if (!editingDeal) return;
                  try {
                    await mobileApi.updateDeal(editingDeal.deal_id, {
                      final_price: editDealAmount ? Number(editDealAmount) : undefined,
                      deal_amount: editDealAmount ? Number(editDealAmount) : undefined,
                      notes: editDealNotes.trim(),
                    });
                    setEditingDeal(null);
                    loadDeals();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Could not update deal', 'error');
                  }
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: '700', color: '#FFFFFF' }}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
          </ScrollView>
        </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Documentation Checklist Modal */}
      <Modal visible={!!timelineDeal} animationType="slide" onRequestClose={() => setTimelineDeal(null)}>
        <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setTimelineDeal(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Deal Timeline — {timelineDeal?.deal_id}</Text>
            </TouchableOpacity>
          </View>
          {timelineLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16 }}>
              {timelineEvents.length === 0 ? (
                <Text style={{ textAlign: 'center', color: '#64748B', marginTop: 30 }}>No timeline events yet.</Text>
              ) : (
                timelineEvents.map((ev, idx) => {
                  const formatted = formatActivityEvent(ev);
                  return (
                    <View key={idx} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#16A34A' }]}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4, gap: 6 }}>
                        <Text style={{ fontWeight: '700', color: '#1D4ED8', fontSize: 12, flex: 1 }}>
                          {formatted.title}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748B' }}>
                          {ev.created_at ? new Date(ev.created_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : ''}
                        </Text>
                      </View>
                      {formatted.description ? (
                        <Text style={{ fontSize: 12.5, fontWeight: '500', color: '#0F172A', lineHeight: 18 }}>{formatted.description}</Text>
                      ) : null}
                      <Text style={{ fontSize: 11, color: '#64748B', marginTop: 4 }}>
                        Updated by {ev.actor_name || 'Admin'}
                      </Text>
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      </Modal>

      <DealFinalizeModal
        visible={Boolean(selectedDeal)}
        deal={selectedDeal}
        extProp={extProp}
        onClose={() => setSelectedDeal(null)}
        onFinalized={() => {
          setSelectedDeal(null);
          loadDeals();
        }}
      />

      {/* Abort Request Full-Screen View */}
      <Modal visible={!!abortDeal} animationType="slide" onRequestClose={() => setAbortDeal(null)}>
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setAbortDeal(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Request Deal Abort — {abortDeal?.deal_id}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
            <Text style={styles.subText}>Routed to Admin for approval. Executives cannot abort directly.</Text>
            <TextInput
              style={[styles.input, { marginTop: 12, backgroundColor: '#fff', height: 100, textAlignVertical: 'top' }]}
              placeholder="Mandatory reason for abort request..."
              value={abortReason}
              onChangeText={setAbortReason}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              <TouchableOpacity style={[styles.tabBtn, { flex: 1, backgroundColor: '#fff' }]} onPress={() => setAbortDeal(null)}>
                <Text>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, { flex: 1, backgroundColor: '#DC2626', borderColor: '#DC2626' }]}
                onPress={async () => {
                  if (!abortDeal || abortReason.trim().length < 3) {
                    showToast('Required', 'Please enter an abort request reason.', 'error');
                    return;
                  }
                  try {
                    await mobileApi.requestDealAbort(abortDeal.deal_id, abortReason.trim());
                    showToast('Sent to Admin', 'Abort request submitted for Admin approval.', 'success');
                    setAbortDeal(null);
                    loadDeals();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Failed to submit abort request', 'error');
                  }
                }}
              >
                <Text style={{ color: '#fff', fontWeight: '700' }}>Submit Request</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>

      {/* Void Tenure Full-Screen View */}
      <Modal visible={!!voidDeal} animationType="slide" onRequestClose={() => setVoidDeal(null)}>
        <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setVoidDeal(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Void Tenure — {voidDeal?.deal_id}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
            <Text style={{ fontSize: 12, color: '#64748B', marginBottom: 10 }}>
              Voiding marks ONLY the linked Inventory back to Available. The Customer Enquiry remains closed/fulfilled.
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, marginVertical: 10 }}>
              <TouchableOpacity
                style={[styles.tabBtn, voidType === 'before_lock_in' && styles.tabBtnActive]}
                onPress={() => setVoidType('before_lock_in')}
              >
                <Text style={[styles.tabText, voidType === 'before_lock_in' && styles.tabTextActive]}>Before Lock-in</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.tabBtn, voidType === 'after_lock_in' && styles.tabBtnActive]}
                onPress={() => setVoidType('after_lock_in')}
              >
                <Text style={[styles.tabText, voidType === 'after_lock_in' && styles.tabTextActive]}>After Lock-in</Text>
              </TouchableOpacity>
            </View>
            <TextInput
              style={[styles.input, { backgroundColor: '#fff', height: 90, textAlignVertical: 'top' }]}
              placeholder="Reason for voiding tenure..."
              value={voidReason}
              onChangeText={setVoidReason}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <TouchableOpacity style={[styles.tabBtn, { flex: 1 }]} onPress={() => setVoidDeal(null)}>
                <Text style={styles.tabText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.primaryBtn, { flex: 1, backgroundColor: '#DC2626', marginTop: 0 }]} onPress={handleVoidTenure}>
                <Text style={styles.primaryBtnText}>Confirm Void</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Modal>
      <ClosedDealReceiptModal
        visible={Boolean(closedReceiptDeal)}
        deal={closedReceiptDeal}
        onClose={() => setClosedReceiptDeal(null)}
      />
      <ClosingDealModal
        visible={Boolean(paymentModalDeal)}
        title={paymentModalDeal?.deal_stage === 'closed' ? `Receipt & Summary — ${paymentModalDeal?.deal_id}` : `Payment & Receipt — ${paymentModalDeal?.deal_id}`}
        subtitle={`${paymentModalDeal?.customer_name || ''} • ${paymentModalDeal?.property_society || paymentModalDeal?.property_id || ''}`}
        clientName={paymentModalDeal?.customer_name || 'Client'}
        propertyId={paymentModalDeal?.property_id || 'OTHER'}
        propertyLabel={paymentModalDeal?.property_society || paymentModalDeal?.property_id}
        propertyLocation={paymentModalDeal?.property_location}
        propertyBhk={paymentModalDeal?.property_bhk}
        transactionType={paymentModalDeal?.transaction_type || 'rent'}
        initialFinalPrice={paymentModalDeal?.final_price ?? paymentModalDeal?.deal_amount ?? null}
        initialPaymentMode={paymentModalDeal?.payment_mode === 'complete' ? 'complete' : 'token'}
        initialTokenAmount={paymentModalDeal?.token_amount ?? null}
        initialMovingCharges={paymentModalDeal?.moving_charges ?? 0}
        initialDocCharges={paymentModalDeal?.doc_charges ?? 0}
        initialFinalCommission={paymentModalDeal?.final_commission ?? null}
        initialNotes={paymentModalDeal?.final_remarks || ''}
        submitting={savingPaymentModal}
        submitLabel={paymentModalDeal?.deal_stage === 'closed' ? 'Update & Save' : 'Save Payment Details'}
        onClose={() => setPaymentModalDeal(null)}
        onSubmit={async (payload: ClosingDealSubmitPayload) => {
          if (!paymentModalDeal) return;
          setSavingPaymentModal(true);
          try {
            await mobileApi.updateDealChecklist(paymentModalDeal.deal_id, {
              final_price: payload.final_price,
              payment_mode: payload.payment_mode,
              token_amount: payload.token_amount,
              balance_left: payload.balance_left,
              moving_charges: payload.moving_charges,
              doc_charges: payload.doc_charges,
              final_commission: payload.final_commission,
              receipt_generated_at: payload.receipt_generated_at,
              receipt_shared_at: payload.receipt_shared_at,
              final_remarks: payload.notes,
              token_checklist: {
                token_received: payload.token_amount > 0,
                token_receipt_shared: Boolean(payload.receipt_shared_at),
              },
            });
            setPaymentModalDeal(null);
            showToast('Saved', `Updated ${paymentModalDeal.deal_id} payment & receipt details.`, 'success');
            loadDeals();
          } catch (e: any) {
            showToast('Error', e?.message || 'Could not update deal.', 'error');
          } finally {
            setSavingPaymentModal(false);
          }
        }}
      />
      <ToastHost />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A', letterSpacing: -0.3 },
  headerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  closeBtn: { padding: 4 },
  tabWrap: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabRow: { flexDirection: 'row', padding: 4, gap: 4, backgroundColor: '#F1F5F9', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  tabBtn: { flex: 1, paddingVertical: 8, borderRadius: 9, alignItems: 'center' },
  tabBtnActive: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  tabText: { fontSize: 13, fontWeight: '600', color: '#64748B' },
  tabTextActive: { color: '#0F172A', fontWeight: '700' },
  searchBox: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F1F5F9', marginHorizontal: 16, marginTop: 12, marginBottom: 4, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  searchInput: { flex: 1, paddingVertical: 9, paddingLeft: 8, fontSize: 13, color: '#0F172A' },
  emptyText: { textAlign: 'center', color: '#64748B', marginTop: 40 },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  dealId: { fontWeight: '700', color: '#1D4ED8', fontSize: 14 },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  customerName: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  subText: { fontSize: 12, color: '#64748B', marginTop: 2 },
  primaryBtn: { marginTop: 10, backgroundColor: '#1D4ED8', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  primaryBtnText: { color: '#fff', fontWeight: '600', fontSize: 13 },
  saveBtn: { marginTop: 14, backgroundColor: '#0F172A', paddingVertical: 10, borderRadius: 8, alignItems: 'center' },
  warnBtn: { marginTop: 10, backgroundColor: '#FFF7ED', borderWidth: 1, borderColor: '#FED7AA', paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
  warnBtnText: { color: '#C2410C', fontWeight: '600', fontSize: 13 },
  sectionLabel: { fontSize: 13, fontWeight: '700', color: '#334155', marginTop: 16, marginBottom: 8 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderBottomWidth: 1, borderColor: '#F1F5F9' },
  switchLabel: { fontSize: 13, color: '#0F172A', flex: 1 },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, marginBottom: 10, fontSize: 13 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18 },
});
