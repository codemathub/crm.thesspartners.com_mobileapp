import React, { useState, useEffect, useCallback } from 'react';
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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi, MobileFollowUp, onDataMutated } from '../services/api';
import { themeTokens } from '../theme/tokens';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';

const STATUSBAR_HEIGHT = Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 28) : 0;

interface FollowUpsScreenProps {
  userRole: string;
  onClose: () => void;
}

export const FollowUpsScreen: React.FC<FollowUpsScreenProps> = ({ userRole, onClose }) => {
  const isFieldExec = userRole.toLowerCase() === 'field_executive';
  const [scope, setScope] = useState<'enquiry' | 'property'>('enquiry');
  const [range, setRange] = useState<'all' | 'today' | 'overdue' | 'upcoming' | 'completed'>('all');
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

  // Detail & Complete / Next Follow-up
  const [selected, setSelected] = useState<MobileFollowUp | null>(null);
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
      setItems(res.items || []);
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
    return () => unsub();
  }, [loadFollowUps]);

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
      Alert.alert('Required', `Please select ${scope === 'property' ? 'a Property' : 'an Enquiry'} and Date & Time.`);
      return;
    }
    setSaving(true);
    try {
      await mobileApi.createFollowUp({
        entity_type: scope,
        enquiry_id: scope === 'enquiry' ? targetId.trim() : undefined,
        property_id: scope === 'property' ? targetId.trim() : undefined,
        scheduled_at: schedDate,
        notes: notes.trim() || 'Follow-up scheduled',
      });
      setAddOpen(false);
      setTargetId('');
      setSchedDate('');
      setNotes('');
      loadFollowUps();
    } catch (e: any) {
      Alert.alert('Cannot Schedule', e?.message || 'Could not schedule follow-up.');
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async () => {
    if (!selected) return;
    if (!completeRemarks.trim()) {
      Alert.alert('Required', 'Please enter follow-up remarks.');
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
      setSelected(null);
      loadFollowUps();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not complete follow-up.');
    } finally {
      setSaving(false);
    }
  };

  const handleScheduleNext = async () => {
    if (!selected || !nextDate) {
      Alert.alert('Required', 'Please select next follow-up date & time.');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.createFollowUp({
        entity_type: (selected as any).entity_type || scope,
        enquiry_id: selected.enquiry_id || undefined,
        property_id: (selected as any).property_id || undefined,
        scheduled_at: nextDate,
        notes: nextNotes.trim() || `Next follow-up after ${selected.followup_id}`,
      });
      setShowNextForm(false);
      setNextDate('');
      setNextNotes('');
      setSelected(null);
      loadFollowUps();
    } catch (e: any) {
      Alert.alert('Error', e?.message || 'Could not schedule next follow-up.');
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
          <Text style={styles.headerSub}>Customer & Inventory Callbacks</Text>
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
          <Text style={[styles.scopeText, scope === 'property' && styles.scopeTextActive]}>Inventory Follow-ups</Text>
        </TouchableOpacity>
      </View>

      {/* Search */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#64748B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search customer, property, notes..."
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

      {/* Range Pills */}
      <View style={{ height: 48, justifyContent: 'center' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={styles.rangeRow}>
          {[
            { id: 'all', label: 'All' },
            { id: 'today', label: 'Today' },
            { id: 'overdue', label: 'Overdue' },
            { id: 'upcoming', label: 'Upcoming' },
            { id: 'completed', label: 'Completed' },
          ].map((r) => (
            <TouchableOpacity
              key={r.id}
              style={[styles.rangePill, range === r.id && styles.rangePillActive]}
              onPress={() => setRange(r.id as any)}
            >
              <Text style={[styles.rangeText, range === r.id && styles.rangeTextActive]}>{r.label}</Text>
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
          data={items}
          keyExtractor={(item) => item.followup_id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadFollowUps(); }} />}
          contentContainerStyle={{ padding: 14, gap: 10 }}
          ListEmptyComponent={
            <View style={styles.centered}>
              <Ionicons name="call-outline" size={38} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No Follow-ups Found</Text>
              <Text style={styles.emptyDesc}>Schedule a follow-up from here, Enquiry Detail, or Property Detail.</Text>
            </View>
          }
          renderItem={({ item }) => {
            const isDone = item.status === 'completed';
            const isOverdue = !isDone && item.scheduled_at && new Date(item.scheduled_at) < new Date();
            return (
              <TouchableOpacity
                style={styles.card}
                onPress={() => {
                  setSelected(item);
                  setShowCompleteForm(false);
                  setShowNextForm(false);
                }}
              >
                <View style={styles.cardTop}>
                  <Text style={styles.cardTitle} numberOfLines={1}>
                    {scope === 'property' ? ((item as any).property_label || (item as any).property_id || item.customer_name) : (item.customer_name || item.enquiry_id)}
                  </Text>
                  <View style={[styles.badge, isDone ? styles.badgeDone : isOverdue ? styles.badgeOverdue : styles.badgePending]}>
                    <Text style={[styles.badgeText, isDone ? { color: '#15803D' } : isOverdue ? { color: '#B91C1C' } : { color: '#1D4ED8' }]}>
                      {isDone ? 'Completed' : isOverdue ? 'Overdue' : 'Scheduled'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.cardMeta}>
                  {item.scheduled_at ? new Date(item.scheduled_at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}
                  {item.enquiry_id ? ` • ${item.enquiry_id}` : ''}
                  {(item as any).property_id ? ` • ${(item as any).property_id}` : ''}
                </Text>
                {item.notes ? <Text style={styles.cardNotes} numberOfLines={2}>{item.notes}</Text> : null}
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Add Follow-up Modal */}
      <Modal visible={addOpen} animationType="slide" transparent onRequestClose={() => setAddOpen(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Schedule {scope === 'property' ? 'Inventory' : 'Customer'} Follow-up</Text>
              <TouchableOpacity onPress={() => setAddOpen(false)}>
                <Ionicons name="close" size={20} color="#0F172A" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 420 }}>
              <AutocompleteIdInput
                entityType={scope === 'property' ? 'property' : 'enquiry'}
                label={scope === 'property' ? 'Property *' : 'Enquiry *'}
                value={targetId}
                onChangeId={setTargetId}
                placeholder={scope === 'property' ? 'Search property ID or society...' : 'Search enquiry ID or client...'}
              />
              <DateTimePickerField
                label="Follow-up Date & Time *"
                value={schedDate}
                onChangeValue={setSchedDate}
                placeholder="Select date & time..."
              />
              <Text style={styles.label}>Notes</Text>
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                multiline
                value={notes}
                onChangeText={setNotes}
                placeholder="Call agenda or discussion points..."
              />
            </ScrollView>
            <TouchableOpacity style={styles.submitBtn} onPress={handleCreate} disabled={saving}>
              <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Schedule Follow-up'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Follow-up Detail Modal */}
      <Modal visible={!!selected} animationType="slide" transparent onRequestClose={() => setSelected(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalBox}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Follow-up Details</Text>
              <TouchableOpacity onPress={() => setSelected(null)}>
                <Ionicons name="close" size={20} color="#0F172A" />
              </TouchableOpacity>
            </View>
            {selected && (
              <ScrollView style={{ maxHeight: 440 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>{selected.customer_name || (selected as any).property_label || selected.followup_id}</Text>
                <Text style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                  Scheduled: {selected.scheduled_at ? new Date(selected.scheduled_at).toLocaleString() : '—'}
                </Text>
                {selected.notes ? <Text style={{ fontSize: 13, color: '#334155', marginTop: 10 }}>{selected.notes}</Text> : null}
                {selected.outcome ? <Text style={{ fontSize: 12, fontWeight: '700', color: '#15803D', marginTop: 8 }}>Outcome: {selected.outcome}</Text> : null}
                {selected.remarks ? <Text style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>Remarks: {selected.remarks}</Text> : null}

                {showCompleteForm && (
                  <View style={{ marginTop: 14, gap: 8 }}>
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
                    <Text style={styles.label}>Remarks *</Text>
                    <TextInput
                      style={[styles.input, { minHeight: 65, textAlignVertical: 'top' }]}
                      multiline
                      value={completeRemarks}
                      onChangeText={setCompleteRemarks}
                      placeholder="What happened on the call?"
                    />
                    <TouchableOpacity style={styles.submitBtn} onPress={handleComplete} disabled={saving}>
                      <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Save Completion'}</Text>
                    </TouchableOpacity>
                  </View>
                )}

                {showNextForm && (
                  <View style={{ marginTop: 14, gap: 8 }}>
                    <DateTimePickerField
                      label="Next Follow-up Date & Time *"
                      value={nextDate}
                      onChangeValue={setNextDate}
                    />
                    <Text style={styles.label}>Next Notes</Text>
                    <TextInput
                      style={styles.input}
                      value={nextNotes}
                      onChangeText={setNextNotes}
                      placeholder="Notes for next call..."
                    />
                    <TouchableOpacity style={styles.submitBtn} onPress={handleScheduleNext} disabled={saving}>
                      <Text style={styles.submitBtnText}>{saving ? 'Saving...' : 'Confirm Next Follow-up'}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </ScrollView>
            )}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
              {!showCompleteForm && !showNextForm && (
                selected?.status !== 'completed' ? (
                  <TouchableOpacity
                    style={[styles.footerBtn, { flex: 1, backgroundColor: '#16A34A' }]}
                    onPress={() => { setShowCompleteForm(true); setShowNextForm(false); }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }} numberOfLines={1}>Complete Follow-up</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.footerBtn, { flex: 1, backgroundColor: themeTokens.colors.primaryDark }]}
                    onPress={() => {
                      setShowNextForm(true);
                      setShowCompleteForm(false);
                      setNextDate(new Date(Date.now() + 86400000).toISOString());
                    }}
                  >
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 12 }} numberOfLines={1}>Next Follow-up</Text>
                  </TouchableOpacity>
                )
              )}
              <TouchableOpacity
                style={[styles.footerBtn, { flex: (showCompleteForm || showNextForm) ? 1 : undefined, paddingHorizontal: 16, backgroundColor: '#F1F5F9' }]}
                onPress={() => {
                  if (showCompleteForm || showNextForm) {
                    setShowCompleteForm(false);
                    setShowNextForm(false);
                  } else {
                    setSelected(null);
                  }
                }}
              >
                <Text style={{ color: '#334155', fontWeight: '700', fontSize: 12 }} numberOfLines={1}>
                  {showCompleteForm || showNextForm ? 'Back' : 'Close'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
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
  rangePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  rangePillActive: { backgroundColor: '#0F172A', borderColor: '#0F172A' },
  rangeText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  rangeTextActive: { color: '#FFFFFF' },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '800', color: '#0F172A' },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 },
  badgeDone: { backgroundColor: '#DCFCE7' },
  badgeOverdue: { backgroundColor: '#FEE2E2' },
  badgePending: { backgroundColor: '#EFF6FF' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  cardMeta: { fontSize: 12, color: '#64748B', marginTop: 4 },
  cardNotes: { fontSize: 12, color: '#334155', marginTop: 6 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A', marginTop: 10 },
  emptyDesc: { fontSize: 13, color: '#64748B', textAlign: 'center', marginTop: 4 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  modalBox: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 16, maxHeight: '88%' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  modalTitle: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginTop: 10, marginBottom: 4 },
  input: { backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#E2E8F0', borderRadius: 10, padding: 10, fontSize: 13, color: '#0F172A' },
  submitBtn: { backgroundColor: '#1D4ED8', paddingVertical: 12, borderRadius: 10, alignItems: 'center', marginTop: 12 },
  submitBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  footerBtn: { paddingVertical: 11, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
