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
} from 'react-native';

const STATUSBAR_HEIGHT = Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 28) : 0;
import { Ionicons } from '@expo/vector-icons';
import { mobileApi } from '../services/api';

interface ActivityLogScreenProps {
  onClose: () => void;
}

const CATEGORIES = [
  { id: '', label: 'All' },
  { id: 'enquiry', label: 'Enquiry' },
  { id: 'properties', label: 'Inventory' },
  { id: 'visits', label: 'Visits' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'users', label: 'Users' },
  { id: 'performance', label: 'Performance' },
  { id: 'admin', label: 'Admin' },
  { id: 'policy', label: '15-Day Policy' },
  { id: 'deletions', label: 'Deletions' },
];

export const ActivityLogScreen: React.FC<ActivityLogScreenProps> = ({ onClose }) => {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');

  // Drill-down: Full Start-to-End Record Timeline
  const [selectedRecord, setSelectedRecord] = useState<{ entityType: string; entityId: string; title: string } | null>(null);
  const [timelineItems, setTimelineItems] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const loadLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await mobileApi.getAuditLogs({
        category: category || undefined,
        search: search.trim() || undefined,
        limit: 150,
      });
      setLogs(res.items || []);
    } catch {
      setLogs([]);
    } finally {
      setLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const openRecordTimeline = async (item: any) => {
    const et = (item.entity_type || '').toLowerCase();
    const eid = item.entity_id || item.details?.deal_id || item.details?.meeting_id || item.details?.visit_id || item.details?.enquiry_id || item.details?.property_id;
    if (!eid) return;

    setSelectedRecord({
      entityType: et || 'record',
      entityId: String(eid),
      title: `${(et || 'Record').toUpperCase()} • ${eid}`,
    });
    setTimelineLoading(true);
    try {
      let items: any[] = [];
      if (et === 'enquiry') {
        const res = await mobileApi.getEnquiryTimeline(String(eid));
        items = (res.events || []).map((e: any) => ({ ...e, created_at: e.created_at || e.timestamp, message: e.description || e.title }));
      } else if (et === 'property') {
        const res = await mobileApi.getPropertyTimeline(String(eid));
        items = res.items || [];
      } else if (et === 'visit') {
        const res = await mobileApi.getVisitTimeline(String(eid));
        items = res.items || [];
      } else if (et === 'meeting') {
        const res = await mobileApi.getMeetingTimeline(String(eid));
        items = res.items || [];
      } else if (et === 'deal') {
        const res = await mobileApi.getDealTimeline(String(eid));
        items = res.items || [];
      } else {
        const res = await mobileApi.getAuditLogs({ entity_type: et || undefined, entity_id: String(eid), limit: 150 });
        items = res.items || [];
      }
      // Sort chronologically from creation -> latest for full start-to-end flow
      items.sort((a, b) => new Date(a.created_at || a.timestamp || 0).getTime() - new Date(b.created_at || b.timestamp || 0).getTime());
      setTimelineItems(items);
    } catch {
      setTimelineItems([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const renderDetailNotes = (details: any) => {
    if (!details) return null;
    const noteFields = [
      details.message,
      details.notes,
      details.remarks,
      details.reason && `Reason: ${details.reason}`,
      details.outcome && `Outcome: ${details.outcome}`,
      details.token_notes && `Token: ${details.token_notes}`,
      details.final_remarks && `Closing: ${details.final_remarks}`,
      details.external_property_source && `External Source: ${details.external_property_source}`,
      details.external_property_id && `External Unit: ${details.external_property_id}`,
      details.external_property_details && `External Details: ${details.external_property_details}`,
    ].filter(Boolean);
    if (noteFields.length === 0) return null;
    return noteFields.join(' • ');
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
          <Text style={styles.headerTitle}>Admin Activity Log</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={loadLogs} style={styles.refreshBtn}>
          <Ionicons name="refresh" size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#64748B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search actor, ID (PROP/ENQ/VIS/MET/DEAL), or action..."
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          onSubmitEditing={loadLogs}
        />
        {search.length > 0 && (
          <TouchableOpacity onPress={() => setSearch('')}>
            <Ionicons name="close-circle" size={16} color="#94A3B8" />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.filterWrap}>
        {CATEGORIES.map((c) => {
          const active = category === c.id;
          return (
            <TouchableOpacity
              key={c.id || 'all'}
              onPress={() => setCategory(c.id)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>{c.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item, idx) => item.id || `${item.entity_id}-${idx}`}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          ListEmptyComponent={<Text style={styles.emptyText}>No activity logs found.</Text>}
          renderItem={({ item }) => {
            const noteText = renderDetailNotes(item.details);
            return (
              <TouchableOpacity style={styles.card} onPress={() => openRecordTimeline(item)} activeOpacity={0.75}>
                <View style={styles.rowBetween}>
                  <Text style={styles.eventText}>{item.event_type}</Text>
                  <Text style={styles.entityPill}>
                    {(item.entity_type || '').toUpperCase()} {item.entity_id || ''}
                  </Text>
                </View>
                <Text style={styles.actorText}>
                  By: {item.actor_name || 'Staff'} ({item.actor_role || 'user'})
                </Text>
                {noteText ? <Text style={styles.noteText}>{noteText}</Text> : null}
                <View style={[styles.rowBetween, { marginTop: 6 }]}>
                  <Text style={styles.timeText}>
                    {item.created_at ? new Date(item.created_at).toLocaleString() : ''}
                  </Text>
                  <Text style={styles.drillText}>View Full Flow →</Text>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Full Start-to-End Record Timeline Modal */}
      <Modal visible={!!selectedRecord} animationType="slide" onRequestClose={() => setSelectedRecord(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setSelectedRecord(null)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>{selectedRecord?.title || 'Record Timeline'}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.subBanner}>
            Start-to-End Chronological Audit Flow (with real actor names & notes)
          </Text>
          {timelineLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              {timelineItems.length === 0 ? (
                <Text style={styles.emptyText}>No timeline events recorded for this item yet.</Text>
              ) : (
                timelineItems.map((ev, idx) => {
                  const notes = renderDetailNotes(ev.details) || ev.notes || ev.remarks || ev.message;
                  return (
                    <View key={idx} style={styles.timelineCard}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.stepBadge}>Step {idx + 1} • {ev.event_type || ev.type || 'Event'}</Text>
                        <Text style={styles.timeText}>
                          {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                        </Text>
                      </View>
                      <Text style={styles.actorText}>
                        Actor: {ev.actor_name || ev.actor || 'Staff'} {ev.actor_role ? `(${ev.actor_role})` : ''}
                      </Text>
                      {notes ? <Text style={styles.noteText}>{notes}</Text> : null}
                    </View>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC', paddingTop: STATUSBAR_HEIGHT },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  refreshBtn: { padding: 6 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    margin: 14,
    marginBottom: 8,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    gap: 8,
  },
  searchInput: { flex: 1, height: 40, fontSize: 13, color: '#0F172A' },
  filterWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    paddingBottom: 8,
    gap: 6,
  },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 99,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  chipActive: { backgroundColor: '#1E293B', borderColor: '#1E293B' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  eventText: { fontSize: 13, fontWeight: '700', color: '#0F172A', flex: 1 },
  entityPill: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  actorText: { fontSize: 12, fontWeight: '600', color: '#334155', marginTop: 4 },
  noteText: { fontSize: 12, color: '#475569', marginTop: 4, lineHeight: 17 },
  timeText: { fontSize: 11, color: '#64748B' },
  drillText: { fontSize: 11, fontWeight: '700', color: '#2563EB' },
  emptyText: { textAlign: 'center', color: '#64748B', marginTop: 40, fontSize: 13 },
  subBanner: {
    fontSize: 12,
    color: '#475569',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#DBEAFE',
  },
  timelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderLeftWidth: 4,
    borderLeftColor: '#2563EB',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepBadge: { fontSize: 12, fontWeight: '700', color: '#1E3A8A' },
});
