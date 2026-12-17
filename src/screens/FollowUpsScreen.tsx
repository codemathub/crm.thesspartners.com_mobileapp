import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  Modal,
  ScrollView,
  ActivityIndicator,
  StyleSheet,
  Platform,
  StatusBar as RNStatusBar,
  Alert,
  RefreshControl,
  Linking,
  KeyboardAvoidingView,
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi, MobileFollowUp, onDataMutated } from '../services/api';
import { themeTokens, SAFE_TOP_PADDING } from '../theme/tokens';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { ScreenHeader } from '../components/ScreenHeader';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';

const STATUSBAR_HEIGHT = SAFE_TOP_PADDING;

interface FollowUpsScreenProps {
  userRole: string;
  onClose: () => void;
}

interface GroupedFollowUpCard {
  groupKey: string;
  primary: MobileFollowUp;
  totalCount: number;
  pendingCount: number;
}

export const FollowUpsScreen: React.FC<FollowUpsScreenProps> = ({ userRole, onClose }) => {
  const isFieldExec = userRole.toLowerCase() === 'field_executive';
  const [scope, setScope] = useState<'enquiry' | 'property'>('enquiry');
  const [range, setRange] = useState<'today' | 'overdue' | 'upcoming' | 'completed'>('today');
  const [search, setSearch] = useState('');
  const [items, setItems] = useState<MobileFollowUp[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Add Follow-up Modal
  const [addOpen, setAddOpen] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [schedDate, setSchedDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // History & Detail Modal for one Customer / Property
  const [selected, setSelected] = useState<MobileFollowUp | null>(null);
  const [historyList, setHistoryList] = useState<MobileFollowUp[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [completeOutcome, setCompleteOutcome] = useState('Connected');
  const [completeRemarks, setCompleteRemarks] = useState('');
  const [nextDate, setNextDate] = useState('');
  const [nextNotes, setNextNotes] = useState('');
  const [showCompleteForm, setShowCompleteForm] = useState(false);
  const [showNextForm, setShowNextForm] = useState(false);

  const loadFollowUps = useCallback(async () => {
    if (isFieldExec) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await mobileApi.getFollowUps({
        entity_type: scope,
        range,
        search: search.trim() || undefined,
      });
      const sorted = [...(res.items || [])].sort((a, b) => {
        const aDone = a.status === 'completed' || a.status === 'cancelled' ? 1 : 0;
        const bDone = b.status === 'completed' || b.status === 'cancelled' ? 1 : 0;
        if (aDone !== bDone) return aDone - bDone;
        return new Date(a.scheduled_at || 0).getTime() - new Date(b.scheduled_at || 0).getTime();
      });
      setItems(sorted);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [isFieldExec, scope, range, search]);

  useEffect(() => {
    loadFollowUps();
  }, [loadFollowUps]);

  useEffect(() => {
    const unsub = onDataMutated(() => {
      loadFollowUps();
    });
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadFollowUps();
    });
    const timer = setInterval(() => {
      loadFollowUps();
    }, 12000);
    return () => {
      unsub();
      appSub.remove();
      clearInterval(timer);
    };
  }, [loadFollowUps]);

  const cardRows: GroupedFollowUpCard[] = useMemo(() => {
    return items.map((item) => ({
      groupKey: item.followup_id,
      primary: item,
      totalCount: 1,
      pendingCount: item.status !== 'completed' && item.status !== 'cancelled' ? 1 : 0,
    }));
  }, [items]);

  const openEntityFollowUpHistory = async (item: MobileFollowUp, openCompleteDirectly = false) => {
    setSelected(item);
    setShowCompleteForm(openCompleteDirectly);
    setShowNextForm(false);
    setCompleteRemarks('');
    setLoadingHistory(true);
    try {
      const isProp = (item as any).entity_type === 'property' || scope === 'property';
      const res = isProp && (item as any).property_id
        ? await mobileApi.getFollowUps({ entity_type: 'property', property_id: (item as any).property_id, range: 'all' })
        : item.enquiry_id
          ? await mobileApi.getFollowUps({ enquiry_id: item.enquiry_id, range: 'all' })
          : item.customer_id
            ? await mobileApi.getFollowUps({ customer_id: item.customer_id, range: 'all' })
            : { items: [item] };
      const hist = [...(res.items || [item])].sort(
        (a, b) => new Date(b.scheduled_at || 0).getTime() - new Date(a.scheduled_at || 0).getTime()
      );
      setHistoryList(hist);
    } catch {
      setHistoryList([item]);
    } finally {
      setLoadingHistory(false);
    }
  };

  if (isFieldExec) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color="#0F172A" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Follow-ups</Text>
          <View style={{ width: 32 }} />
        </View>
        <View style={styles.centered}>
          <Ionicons name="lock-closed-outline" size={40} color="#94A3B8" />
          <Text style={styles.emptyTitle}>Access Restricted</Text>
          <Text style={styles.emptyDesc}>Follow-ups are available for Admin and Executive roles only.</Text>
        </View>
      </View>
    );
  }

  const handleCreate = async () => {
    if (!targetId.trim() || !schedDate) {
      showToast('Required', `Please select ${scope === 'property' ? 'a Property' : 'an Enquiry'} and Date & Time.`, 'error');
      return;
    }
    if (!notes.trim() || notes.trim().length < 2) {
      showToast('Notes Required', 'Please enter follow-up notes explaining why you need to call.', 'error');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.createFollowUp({
        entity_type: scope,
        enquiry_id: scope === 'enquiry' ? targetId.trim() : undefined,
        property_id: scope === 'property' ? targetId.trim() : undefined,
        scheduled_at: schedDate,
        notes: notes.trim(),
      });
      setAddOpen(false);
      setTargetId('');
      setSchedDate('');
      setNotes('');
      showToast('Follow-up Scheduled', 'Added to follow-up queue.', 'success');
      loadFollowUps();
    } catch (e: any) {
      loadFollowUps();
      showToast('Cannot Schedule', e?.message || 'Could not schedule follow-up.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!selected) return;
    if (!completeRemarks.trim() || completeRemarks.trim().length < 2) {
      showToast('Remarks Required', 'Please enter what happened on the call.', 'error');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.completeFollowUp(selected.followup_id, {
        outcome: completeOutcome,
        remarks: completeRemarks.trim(),
      });
      setShowCompleteForm(false);
      setCompleteRemarks('');
      showToast('Follow-up Completed', 'Marked as completed.', 'success');
      await openEntityFollowUpHistory({ ...selected, status: 'completed', outcome: completeOutcome, remarks: completeRemarks.trim() }, false);
      loadFollowUps();
    } catch (e: any) {
      loadFollowUps();
      showToast('Error', e?.message || 'Could not complete follow-up.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleScheduleNext = async () => {
    if (!selected || !nextDate) {
      showToast('Required', 'Please select next follow-up date & time.', 'error');
      return;
    }
    if (!nextNotes.trim() || nextNotes.trim().length < 2) {
      showToast('Notes Required', 'Please enter notes for the next follow-up.', 'error');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.createFollowUp({
        entity_type: (selected as any).entity_type || scope,
        enquiry_id: selected.enquiry_id || undefined,
        property_id: (selected as any).property_id || undefined,
        scheduled_at: nextDate,
        notes: nextNotes.trim(),
      });
      setShowNextForm(false);
      setNextDate('');
      setNextNotes('');
      showToast('Next Follow-up Scheduled', 'Follow-up saved.', 'success');
      await openEntityFollowUpHistory(selected, false);
      loadFollowUps();
    } catch (e: any) {
      showToast('Error', e?.message || 'Could not schedule next follow-up.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Follow-ups</Text>
          <Text style={styles.headerSub}>Customer and property follow-ups</Text>
        </View>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={() => {
            setTargetId('');
            setSchedDate(new Date(Date.now() + 3600000).toISOString());
            setNotes('');
            setAddOpen(true);
          }}
        >
          <Text style={styles.addBtnText}>New Follow-up</Text>
        </TouchableOpacity>
      </View>

      {/* Scope Toggle */}
      <View style={styles.scopeRow}>
        <TouchableOpacity
          style={[styles.scopeBtn, scope === 'enquiry' && styles.scopeBtnActive]}
          onPress={() => setScope('enquiry')}
        >
          <Text style={[styles.scopeText, scope === 'enquiry' && styles.scopeTextActive]}>Customer Follow-ups</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.scopeBtn, scope === 'property' && styles.scopeBtnActive]}
          onPress={() => setScope('property')}
        >
          <Text style={[styles.scopeText, scope === 'property' && styles.scopeTextActive]}>Property Follow-ups</Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#64748B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by customer, property or notes..."
          placeholderTextColor="#94A3B8"
          value={search}
          onChangeText={setSearch}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={16} color="#64748B" />
          </TouchableOpacity>
        )}
      </View>

      {/* Range Pills (Today, Overdue, Upcoming, Completed) */}
      <View style={{ backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingVertical: 10, alignItems: 'center' }}
        >
          {[
            { id: 'today', label: 'Today' },
            { id: 'overdue', label: 'Overdue' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'completed', label: 'Completed' },
          ].map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[
                styles.rangePill,
                { paddingHorizontal: 16, paddingVertical: 7, borderRadius: 99 },
                range === r.id && styles.rangePillActive,
              ]}
              onPress={() => setRange(r.id as any)}
            >
              <Text style={[styles.rangeText, range === r.id && styles.rangeTextActive]} numberOfLines={1}>
                {r.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading && items.length === 0 ? (
        <View style={styles.centered}>
          <ActivityIndicator size="large" color={themeTokens.colors.primaryDark} />
        </View>
      ) : (
        <FlatList
          data={cardRows}
          keyExtractor={(row) => row.groupKey}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadFollowUps(); }} />}
          contentContainerStyle={{ padding: 14, gap: 10, paddingBottom: 40 }}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Ionicons name="call-outline" size={38} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Follow-ups Found</Text>
              <Text style={styles.emptyDesc}>Schedule a follow-up from here, Enquiry Detail, or Inventory Detail.</Text>
            </View>
          }
          renderItem={({ item: row }) => {
            const item = row.primary;
            const isDone = item.status === 'completed';
            const isCancelled = item.status === 'cancelled';
            const isOverdue = !isDone && !isCancelled && item.scheduled_at && new Date(item.scheduled_at) < new Date();
            const cleanPhone = (item.customer_phone || '').replace(/\D/g, '');
            const titleText =
              scope === 'property'
                ? ((item as any).property_label || (item as any).property_id || item.customer_name || 'Property')
                : (item.customer_name || item.enquiry_id || 'Customer');

            const subtitleParts = [
              item.enquiry_requirement || null,
              item.customer_phone || null,
            ].filter(Boolean);

            return (
              <TouchableOpacity
                style={styles.card}
                activeOpacity={0.88}
                onPress={() => openEntityFollowUpHistory(item, false)}
              >
                <View style={styles.cardTop}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{titleText}</Text>
                    {subtitleParts.length > 0 ? (
                      <Text style={{ fontSize: 12.5, color: '#475569', marginTop: 2 }} numberOfLines={1}>
                        {subtitleParts.join(' · ')}
                      </Text>
                    ) : null}
                  </View>
                  <View style={[styles.badge, isDone ? styles.badgeDone : isOverdue ? styles.badgeOverdue : styles.badgePending]}>
                    <Text style={[styles.badgeText, isDone ? { color: '#15803D' } : isOverdue ? { color: '#B91C1C' } : { color: '#1D4ED8' }]}>
                      {isDone ? 'Completed' : isOverdue ? 'Overdue' : 'Upcoming'}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 }}>
                  <Ionicons name="time-outline" size={14} color="#1D4ED8" />
                  <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#0F172A' }}>
                    {item.scheduled_at
                      ? new Date(item.scheduled_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </Text>
                  {item.responsible_name ? (
                    <Text style={{ fontSize: 12, color: '#64748B' }} numberOfLines={1}>· {item.responsible_name}</Text>
                  ) : null}
                </View>

                <View style={[styles.notesPreviewBox, { borderLeftWidth: 3, borderLeftColor: isOverdue ? '#EF4444' : isDone ? '#16A34A' : '#1D4ED8' }]}>
                  <Text style={styles.cardNotes} numberOfLines={2}>
                    {item.notes || 'No notes added yet'}
                  </Text>
                </View>

                <View style={[styles.cardFooterRow, { paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    {cleanPhone ? (
                      <>
                        <TouchableOpacity
                          style={styles.iconActionBtn}
                          onPress={(e) => {
                            e?.stopPropagation?.();
                            Linking.openURL(`tel:${cleanPhone}`).catch(() => {});
                          }}
                        >
                          <Ionicons name="call-outline" size={15} color="#15803D" />
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={styles.iconActionBtn}
                          onPress={(e) => {
                            e?.stopPropagation?.();
                            Linking.openURL(`https://wa.me/${cleanPhone}`).catch(() => {});
                          }}
                        >
                          <Ionicons name="logo-whatsapp" size={15} color="#16A34A" />
                        </TouchableOpacity>
                      </>
                    ) : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>
                        {row.totalCount > 1 ? `History (${row.totalCount})` : 'View Details'}
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color="#1D4ED8" />
                    </View>
                  </View>

                  {!isDone && !isCancelled && (
                    <TouchableOpacity
                      style={styles.completeCardBtn}
                      onPress={(e) => {
                        e?.stopPropagation?.();
                        openEntityFollowUpHistory(item, true);
                      }}
                    >
                      <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Mark as Completed</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Full-Page Add Follow-up Screen */}
      <Modal visible={addOpen} animationType="slide" onRequestClose={() => setAddOpen(false)}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <ScreenHeader
            title={`Schedule ${scope === 'property' ? 'Property' : 'Customer'} Follow-up`}
            onBack={() => setAddOpen(false)}
          />
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <AutocompleteIdInput
              entityType={scope === 'property' ? 'property' : 'enquiry'}
              label={scope === 'property' ? 'Property *' : 'Customer / Enquiry *'}
              value={targetId}
              onChangeId={setTargetId}
              placeholder={scope === 'property' ? 'Search property ID or society...' : 'Search customer or enquiry ID...'}
            />
            <DateTimePickerField
              label="Follow-up Date & Time *"
              value={schedDate}
              onChangeValue={setSchedDate}
              placeholder="Select date & time..."
            />
            <Text style={styles.label}>Notes * (Compulsory)</Text>
            <TextInput
              style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]}
              multiline
              value={notes}
              onChangeText={setNotes}
              placeholder="Why are you calling? (Required)"
            />
            <TouchableOpacity style={[styles.submitBtn, { marginTop: 18 }]} onPress={handleCreate} disabled={saving}>
              <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Schedule Follow-up'}</Text>
            </TouchableOpacity>
          </ScrollView>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>

      {/* Customer / Property Full Follow-up History & Actions Modal */}
      <Modal visible={!!selected} animationType="slide" onRequestClose={() => setSelected(null)}>
        <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setSelected(null)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
            </TouchableOpacity>
            <View style={{ flex: 1 }}>
              <Text style={styles.headerTitle} numberOfLines={1}>
                {scope === 'property'
                  ? ((selected as any)?.property_label || (selected as any)?.property_id || 'Property Follow-ups')
                  : (selected?.customer_name || selected?.enquiry_id || 'Enquiry Follow-ups')}
              </Text>
              <Text style={styles.headerSub}>
                {selected?.customer_phone || ''} {selected?.enquiry_id ? `• ${selected.enquiry_id}` : ''} {(selected as any)?.property_id ? `• ${(selected as any).property_id}` : ''}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.addBtn}
              onPress={() => {
                setShowNextForm(true);
                setShowCompleteForm(false);
                setNextDate(new Date(Date.now() + 86400000).toISOString());
                setNextNotes('');
              }}
            >
              <Text style={styles.addBtnText}>Schedule New</Text>
            </TouchableOpacity>
          </View>

          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12 }} keyboardShouldPersistTaps="handled">
            {showCompleteForm && selected && (
              <View style={styles.actionPanel}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>Complete Follow-up</Text>
                  <TouchableOpacity onPress={() => setShowCompleteForm(false)}>
                    <Ionicons name="close" size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>
                <Text style={styles.label}>Outcome</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {['Connected', 'Callback Requested', 'Not Reachable', 'Interested', 'Not Interested'].map((o) => (
                    <TouchableOpacity
                      key={o}
                      style={[styles.rangePill, completeOutcome === o && styles.rangePillActive]}
                      onPress={() => setCompleteOutcome(o)}
                    >
                      <Text style={[styles.rangeText, completeOutcome === o && styles.rangeTextActive]}>{o}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Remarks * (Compulsory)</Text>
                <TextInput
                  style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  multiline
                  value={completeRemarks}
                  onChangeText={setCompleteRemarks}
                  placeholder="What happened on the call?"
                />
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: '#16A34A' }]} onPress={handleComplete} disabled={saving}>
                  <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Save Completion'}</Text>
                </TouchableOpacity>
              </View>
            )}

            {showNextForm && selected && (
              <View style={styles.actionPanel}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>Schedule Follow-up</Text>
                  <TouchableOpacity onPress={() => setShowNextForm(false)}>
                    <Ionicons name="close" size={18} color="#64748B" />
                  </TouchableOpacity>
                </View>
                <DateTimePickerField
                  label="Date & Time *"
                  value={nextDate}
                  onChangeValue={setNextDate}
                />
                <Text style={styles.label}>Notes * (Compulsory)</Text>
                <TextInput
                  style={[styles.input, { minHeight: 70, textAlignVertical: 'top' }]}
                  multiline
                  value={nextNotes}
                  onChangeText={setNextNotes}
                  placeholder="Call agenda or notes (Required)..."
                />
                <TouchableOpacity style={styles.submitBtn} onPress={handleScheduleNext} disabled={saving}>
                  <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Confirm Follow-up'}</Text>
                </TouchableOpacity>
              </View>
            )}

            <Text style={{ fontSize: 13, fontWeight: '800', color: '#334155', marginTop: 4 }}>
              All Follow-ups Till Now ({historyList.length})
            </Text>

            {loadingHistory ? (
              <ActivityIndicator size="small" color="#1D4ED8" style={{ marginTop: 16 }} />
            ) : (
              historyList.map((h) => {
                const hDone = h.status === 'completed';
                const hCancelled = h.status === 'cancelled';
                return (
                  <View key={h.followup_id} style={styles.card}>
                    <View style={styles.cardTop}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>
                        {h.scheduled_at ? new Date(h.scheduled_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}
                      </Text>
                      <View style={[styles.badge, hDone ? styles.badgeDone : hCancelled ? styles.badgeOverdue : styles.badgePending]}>
                        <Text style={[styles.badgeText, hDone ? { color: '#15803D' } : hCancelled ? { color: '#B91C1C' } : { color: '#1D4ED8' }]}>
                          {hDone ? 'Completed' : hCancelled ? 'Cancelled' : 'Scheduled'}
                        </Text>
                      </View>
                    </View>
                    <Text style={{ fontSize: 13, color: '#1E293B', marginTop: 6 }}>{h.notes || '—'}</Text>
                    {h.outcome ? <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D', marginTop: 6 }}>Outcome: {h.outcome}</Text> : null}
                    {h.remarks ? <Text style={{ fontSize: 12, color: '#334155', marginTop: 2 }}>Remarks: {h.remarks}</Text> : null}
                    {h.responsible_name ? <Text style={{ fontSize: 11, color: '#64748B', marginTop: 6 }}>Handled by: {h.responsible_name}</Text> : null}
                    {!hDone && !hCancelled && (
                      <TouchableOpacity
                        style={[styles.completeCardBtn, { alignSelf: 'flex-end', marginTop: 8 }]}
                        onPress={() => {
                          setSelected(h);
                          setShowCompleteForm(true);
                          setShowNextForm(false);
                        }}
                      >
                        <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Mark as Completed</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                );
              })
            )}
          </ScrollView>
          <ToastHost />
        </KeyboardAvoidingView>
      </Modal>
      <ToastHost />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 14, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 10 },
  backBtn: { padding: 4 },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 11, color: '#64748B' },
  addBtn: { backgroundColor: '#1D4ED8', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8 },
  addBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  scopeRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 12 },
  scopeBtn: { flex: 1, paddingVertical: 9, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0', alignItems: 'center' },
  scopeBtnActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  scopeText: { fontSize: 12, fontWeight: '700', color: '#475569' },
  scopeTextActive: { color: '#FFFFFF' },
  searchBox: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFFFF', marginHorizontal: 14, marginTop: 10, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0' },
  searchInput: { flex: 1, fontSize: 13, color: '#0F172A', paddingVertical: 0 },
  rangeRow: { paddingHorizontal: 14, paddingVertical: 8, gap: 8, alignItems: 'center' },
  rangePill: { paddingHorizontal: 14, paddingVertical: 7, borderRadius: 999, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0' },
  rangePillActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  rangeText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  rangeTextActive: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: '#0F172A' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  badgeDone: { backgroundColor: '#DCFCE7' },
  badgeOverdue: { backgroundColor: '#FEE2E2' },
  badgePending: { backgroundColor: '#EFF6FF' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  metaChip: { fontSize: 11, color: '#475569', backgroundColor: '#F1F5F9', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, overflow: 'hidden' },
  notesPreviewBox: { backgroundColor: '#F8FAFC', borderRadius: 8, padding: 9, marginTop: 8, borderWidth: 1, borderColor: '#E2E8F0' },
  cardNotes: { fontSize: 12, color: '#334155', lineHeight: 17 },
  cardFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: '#F1F5F9' },
  iconActionBtn: { width: 30, height: 30, borderRadius: 8, backgroundColor: '#F0FDF4', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#BBF7D0' },
  completeCardBtn: { backgroundColor: '#16A34A', paddingHorizontal: 14, paddingVertical: 8, minHeight: 36, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  emptyDesc: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, maxHeight: '88%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  actionPanel: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#BFDBFE' },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, fontSize: 13, color: '#0F172A' },
  submitBtn: { backgroundColor: '#1D4ED8', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 12 },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
