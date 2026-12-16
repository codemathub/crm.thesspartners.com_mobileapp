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
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { mobileApi } from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { SAFE_TOP_PADDING } from '../theme/tokens';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';

const STATUSBAR_HEIGHT = SAFE_TOP_PADDING;

interface ActivityLogScreenProps {
  onClose: () => void;
}

const CATEGORIES = [
  { id: '', label: 'All Activities' },
  { id: 'properties', label: 'Properties' },
  { id: 'enquiry', label: 'Enquiries' },
  { id: 'visits', label: 'Visits' },
  { id: 'meetings', label: 'Meetings' },
  { id: 'users', label: 'Staff' },
  { id: 'performance', label: 'Performance' },
  { id: 'admin', label: 'Admin Activities' },
  { id: 'policy', label: '15-Day Policy' },
  { id: 'deletions', label: 'Deleted Records' },
];

const formatRole = (role?: string) => {
  if (!role) return 'Staff';
  const r = role.toLowerCase();
  if (r === 'super_admin') return 'Super Admin';
  if (r === 'admin') return 'Admin';
  if (r === 'field_executive') return 'Field Executive';
  if (r === 'executive') return 'Executive';
  return role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const formatEntityLabel = (entityType?: string) => {
  const t = String(entityType || '').toLowerCase();
  if (t === 'property' || t === 'properties') return 'Property';
  if (t === 'enquiry' || t === 'enquiries' || t === 'customer') return 'Enquiry';
  if (t === 'visit' || t === 'visits') return 'Visit';
  if (t === 'meeting' || t === 'meetings') return 'Meeting';
  if (t === 'deal' || t === 'deals') return 'Deal';
  if (t === 'task' || t === 'tasks') return 'Task';
  if (t === 'followup' || t === 'followups') return 'Follow-up';
  if (t === 'user' || t === 'users') return 'Staff';
  if (t === 'announcement') return 'Notice';
  return t ? t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : 'Item';
};

const formatFriendlyTime = (ts?: any) => {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
};

const EVENT_LABELS: Record<string, string> = {
  'auth.login': 'Signed In',
  'auth.password_changed': 'Password Updated',
  'user.created_direct': 'New Staff Account Created',
  'property.created': 'New Property Added',
  'property.updated': 'Property Updated',
  'property.deleted': 'Property Deleted',
  'property.verified': 'Property Verified',
  'property.verification_reverted': 'Verification Reverted',
  'enquiry.created': 'New Enquiry Added',
  'enquiry.updated': 'Enquiry Updated',
  'enquiry.claimed': 'Enquiry Claimed',
  'enquiry.reassigned': 'Enquiry Reassigned',
  'enquiry.status_changed': 'Enquiry Status Updated',
  'enquiry.aborted': 'Enquiry Dropped',
  'visit.created': 'Visit Scheduled',
  'visit.rescheduled': 'Visit Rescheduled',
  'visit.completed': 'Visit Completed',
  'visit.cancelled': 'Visit Cancelled',
  'visit.claimed': 'Visit Claimed',
  'meeting.created': 'Meeting Scheduled',
  'meeting.rescheduled': 'Meeting Rescheduled',
  'meeting.completed': 'Meeting Completed',
  'meeting.deleted': 'Meeting Deleted',
  'followup.created': 'Follow-up Scheduled',
  'followup.completed': 'Follow-up Completed',
  'followup.rescheduled': 'Follow-up Rescheduled',
  'task.created': 'Task Assigned',
  'task.completed': 'Task Completed',
  'task.deleted': 'Task Deleted',
};

const formatEventTitle = (ev: any) => {
  if (ev.action_label) return ev.action_label;
  const raw = String(ev.event_type || ev.type || 'Activity').toLowerCase();
  if (EVENT_LABELS[raw]) return EVENT_LABELS[raw];
  return raw.replace(/\./g, ' • ').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
};

const extractPlainDetails = (item: any): string => {
  const d = item.diff || item.details || {};
  const parts: string[] = [];
  if (item.summary && !String(item.summary).includes('performed')) {
    parts.push(item.summary);
  }
  if (d.message && !parts.includes(d.message)) parts.push(d.message);
  if (item.description && !parts.includes(item.description)) parts.push(item.description);
  if (d.notes) parts.push(`Notes: ${d.notes}`);
  if (item.notes && d.notes !== item.notes) parts.push(`Notes: ${item.notes}`);
  if (d.remarks) parts.push(`Remarks: ${d.remarks}`);
  if (item.remarks && d.remarks !== item.remarks) parts.push(`Remarks: ${item.remarks}`);
  if (d.reason) parts.push(`Reason: ${d.reason}`);
  if (d.reschedule_reason) parts.push(`Reschedule Reason: ${d.reschedule_reason}`);
  if (d.outcome) parts.push(`Outcome: ${d.outcome}`);
  if (d.token_notes) parts.push(`Token: ${d.token_notes}`);
  if (d.final_remarks) parts.push(`Closing: ${d.final_remarks}`);
  if (d.external_property_source) parts.push(`External Source: ${d.external_property_source}`);
  if (d.external_property_id) parts.push(`External Unit: ${d.external_property_id}`);
  if (d.external_property_details) parts.push(`External Details: ${d.external_property_details}`);
  if (d.verification_links && typeof d.verification_links === 'object') {
    const linkList = Object.entries(d.verification_links)
      .filter(([, v]) => Boolean(v))
      .map(([k, v]) => `${k.replace('_link', '').toUpperCase()}: ${v}`);
    if (linkList.length) parts.push(linkList.join(' | '));
  }
  if (parts.length === 0 && item.summary) parts.push(item.summary);
  return parts.join('\n');
};

export const ActivityLogScreen: React.FC<ActivityLogScreenProps> = ({ onClose }) => {
  const [logs, setLogs] = useState<any[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [includeAdmin, setIncludeAdmin] = useState(false);

  // Staff / Users directory for selectors
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');

  // Performance view state
  const [perfUserId, setPerfUserId] = useState('');
  const [perfData, setPerfData] = useState<any | null>(null);
  const [perfLoading, setPerfLoading] = useState(false);
  const [perfSection, setPerfSection] = useState<'visits' | 'enquiries' | 'meetings' | 'deals' | 'other_actions'>('visits');

  // Users view state (Full chronological history from login till now)
  const [selectedUserId, setSelectedUserId] = useState('');
  const [userLogs, setUserLogs] = useState<any[]>([]);
  const [userLogsLoading, setUserLogsLoading] = useState(false);

  // Specific entity selector state (Inventory / Enquiries / Visits / Meetings / Deals)
  const [selectedEntityId, setSelectedEntityId] = useState('');
  const [recordPickerItems, setRecordPickerItems] = useState<any[]>([]);
  const [recordSearch, setRecordSearch] = useState('');

  // 15-Day Policy state
  const [policyProperties, setPolicyProperties] = useState<any[]>([]);
  const [policyLoading, setPolicyLoading] = useState(false);
  const [policyLifecycle, setPolicyLifecycle] = useState<{ property: any; milestones: any[]; events: any[] } | null>(null);
  const [policyLifecycleLoading, setPolicyLifecycleLoading] = useState(false);

  // Full-Screen Start-to-End Story View
  const [selectedRecord, setSelectedRecord] = useState<{ entityType: string; entityId: string; title: string } | null>(null);
  const [timelineItems, setTimelineItems] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  useEffect(() => {
    mobileApi.getUsers().then((res) => setAllUsers(res || [])).catch(() => {});
  }, []);

  const loadLogs = useCallback(async () => {
    if (category === 'performance' || category === 'users' || category === 'policy') return;
    try {
      setLoading(true);
      const entityMap: Record<string, string> = {
        properties: 'property',
        enquiry: 'enquiry',
        visits: 'visit',
        meetings: 'meeting',
        deals: 'deal',
      };
      const res = await mobileApi.getAuditLogs({
        category: category || undefined,
        entity_type: selectedEntityId && entityMap[category] ? entityMap[category] : undefined,
        entity_id: selectedEntityId || undefined,
        search: search.trim() || undefined,
        include_admin: includeAdmin || category === 'admin' || Boolean(selectedEntityId),
        page,
        limit: 25,
      });
      setLogs(res.items || []);
      setTotalCount(res.total || 0);
      setTotalPages(res.pages || Math.max(1, Math.ceil((res.total || 0) / 25)));
    } catch {
      setLogs([]);
      setTotalCount(0);
      setTotalPages(1);
    } finally {
      setLoading(false);
    }
  }, [category, search, includeAdmin, selectedEntityId, page]);

  useEffect(() => {
    setPage(1);
  }, [category, search, includeAdmin, selectedEntityId]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  // Load quick picker records for Visits, Meetings, Deals
  useEffect(() => {
    setSelectedEntityId('');
    setRecordSearch('');
    if (category === 'visits') {
      mobileApi.getVisits({ limit: 50 } as any).then((r) => setRecordPickerItems(r.items || [])).catch(() => setRecordPickerItems([]));
    } else if (category === 'meetings') {
      mobileApi.getMeetings({}).then((r) => setRecordPickerItems(r.items || [])).catch(() => setRecordPickerItems([]));
    } else if (category === 'deals') {
      mobileApi.getDeals({}).then((r) => setRecordPickerItems(r.items || [])).catch(() => setRecordPickerItems([]));
    } else if (category === 'policy') {
      setPolicyLoading(true);
      mobileApi.get15DayPolicyProperties().then((r) => setPolicyProperties(r.items || [])).catch(() => setPolicyProperties([])).finally(() => setPolicyLoading(false));
    }
  }, [category]);

  const loadEmployeePerf = async (uid: string) => {
    setPerfUserId(uid);
    setPerfLoading(true);
    try {
      const res = await mobileApi.getEmployeePerformance(uid);
      setPerfData(res);
    } catch {
      setPerfData(null);
    } finally {
      setPerfLoading(false);
    }
  };

  const loadUserHistory = async (uid: string) => {
    setSelectedUserId(uid);
    setUserLogsLoading(true);
    try {
      const res = await mobileApi.getAuditLogs({ actor_id: uid, include_admin: true, limit: 300 });
      const chronological = [...(res.items || [])].sort(
        (a, b) => new Date(a.timestamp || a.created_at || 0).getTime() - new Date(b.timestamp || b.created_at || 0).getTime()
      );
      setUserLogs(chronological);
    } catch {
      setUserLogs([]);
    } finally {
      setUserLogsLoading(false);
    }
  };

  const open15DayLifecycle = async (propertyId: string) => {
    setPolicyLifecycle({ property: { property_id: propertyId }, milestones: [], events: [] });
    setPolicyLifecycleLoading(true);
    try {
      const res = await mobileApi.get15DayPolicyLifecycle(propertyId);
      setPolicyLifecycle(res);
    } catch {
      setPolicyLifecycle(null);
    } finally {
      setPolicyLifecycleLoading(false);
    }
  };

  const openRecordTimeline = async (entityTypeRaw: string, entityIdRaw: string) => {
    const rawEt = (entityTypeRaw || '').toLowerCase().trim();
    const et =
      rawEt === 'properties' ? 'property'
      : rawEt === 'enquiries' || rawEt === 'customer' ? 'enquiry'
      : rawEt === 'visits' ? 'visit'
      : rawEt === 'meetings' ? 'meeting'
      : rawEt === 'deals' ? 'deal'
      : rawEt;
    const eid = String(entityIdRaw || '').trim();
    if (!eid) return;

    setSelectedRecord({
      entityType: et || 'record',
      entityId: eid,
      title: `${formatEntityLabel(et || 'record')} • ${eid}`,
    });
    setTimelineLoading(true);
    try {
      let items: any[] = [];
      try {
        if (et === 'enquiry') {
          const res = await mobileApi.getEnquiryTimeline(eid);
          items = (res.events || []).map((e: any) => ({ ...e, timestamp: e.created_at || e.timestamp }));
        } else if (et === 'property') {
          const res: any = await mobileApi.getPropertyTimeline(eid);
          items = res.events || res.items || [];
        } else if (et === 'visit') {
          const res = await mobileApi.getVisitTimeline(eid);
          items = res.items || [];
        } else if (et === 'meeting') {
          const res = await mobileApi.getMeetingTimeline(eid);
          items = res.items || [];
        } else if (et === 'deal') {
          const res = await mobileApi.getDealTimeline(eid);
          items = res.items || [];
        }
      } catch {
        items = [];
      }

      if (items.length === 0) {
        const res = await mobileApi.getAuditLogs({ entity_id: eid, include_admin: true, limit: 200 });
        items = res.items || [];
      }

      items.sort(
        (a, b) => new Date(a.timestamp || a.created_at || 0).getTime() - new Date(b.timestamp || b.created_at || 0).getTime()
      );
      setTimelineItems(items);
    } catch {
      setTimelineItems([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const staffOnly = allUsers.filter((u) => ['executive', 'field_executive'].includes(u.role));
  const selectedUserObj = allUsers.find((u) => String(u.id || u._id) === selectedUserId);

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={onClose} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={20} color="#0F172A" />
          <Text style={styles.headerTitle}>Activity History</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => {
            if (category === 'performance' && perfUserId) loadEmployeePerf(perfUserId);
            else if (category === 'users' && selectedUserId) loadUserHistory(selectedUserId);
            else loadLogs();
          }}
          style={styles.refreshBtn}
        >
          <Ionicons name="refresh" size={18} color="#2563EB" />
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBox}>
        <Ionicons name="search" size={16} color="#64748B" />
        <TextInput
          style={styles.searchInput}
          placeholder="Search by staff name, customer, society or ID..."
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

      {/* Plain-Language Category Chips (Sleek Horizontal Bar) */}
      <View style={{ backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', paddingVertical: 8 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterWrap}>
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
        </ScrollView>
      </View>

      {/* Include Admin Actions Optional Toggle */}
      {category !== 'performance' && category !== 'users' && category !== 'policy' && (
        <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <TouchableOpacity
            onPress={() => setIncludeAdmin(!includeAdmin)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Ionicons name={includeAdmin ? 'checkbox' : 'square-outline'} size={17} color="#1D4ED8" />
            <Text style={{ fontSize: 12, fontWeight: '600', color: '#334155' }}>Show Admin Activities</Text>
          </TouchableOpacity>
          {selectedEntityId ? (
            <TouchableOpacity onPress={() => setSelectedEntityId('')}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626' }}>Clear Filter ({selectedEntityId})</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {/* VIEW 1: PERFORMANCE (Search & Select Employee) */}
      {category === 'performance' ? (
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <SearchableSelectDropdown
            label="Select Employee to View Performance"
            placeholder="Select Executive or Field Executive..."
            value={perfUserId}
            searchPlaceholder="Search executive or field staff by name..."
            options={staffOnly.map((u) => ({
              value: String(u.id || u._id),
              label: `${u.full_name} (${formatRole(u.role)})`,
              subtitle: u.email,
            }))}
            onSelect={(val) => {
              if (val) loadEmployeePerf(val);
            }}
          />

          {perfLoading && <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 20 }} />}
          {!perfLoading && perfData?.user && (
            <View>
              <Text style={styles.sectionTitle}>{perfData.user.full_name} — Activity Summary</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
                {[
                  { key: 'visits', label: 'Visits', count: perfData.visits?.total || 0, sub: `${perfData.visits?.completed || 0} Done • ${perfData.visits?.rescheduled || 0} Resched` },
                  { key: 'enquiries', label: 'Enquiries', count: perfData.enquiries?.total || 0, sub: `${perfData.enquiries?.claimed || 0} Claimed` },
                  { key: 'meetings', label: 'Meetings', count: perfData.meetings?.total || 0, sub: `${perfData.meetings?.deal_closed || 0} Success` },
                  { key: 'deals', label: 'Deals', count: perfData.deals?.total || 0, sub: `${perfData.deals?.closed || 0} Closed` },
                  { key: 'other_actions', label: 'Other Actions', count: perfData.other_actions?.total || 0, sub: 'Verify / Tasks' },
                ].map((box) => {
                  const active = perfSection === box.key;
                  return (
                    <TouchableOpacity
                      key={box.key}
                      onPress={() => setPerfSection(box.key as any)}
                      style={[styles.summaryCard, active && { borderColor: '#2563EB', backgroundColor: '#EFF6FF' }]}
                    >
                      <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A' }}>{box.count}</Text>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#1E40AF' }}>{box.label}</Text>
                      <Text style={{ fontSize: 10, color: '#64748B' }}>{box.sub}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {(perfData[perfSection]?.items || []).length === 0 ? (
                <Text style={styles.emptyText}>No {perfSection.replace('_', ' ')} found for this employee.</Text>
              ) : (
                (perfData[perfSection]?.items || []).map((it: any, idx: number) => (
                  <TouchableOpacity
                    key={`${it.id}-${idx}`}
                    style={styles.card}
                    onPress={() => openRecordTimeline(it.entity_type, it.entity_id)}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.eventText}>{it.title || it.id}</Text>
                      <Text style={styles.entityPill}>{formatRole(it.status || it.entity_type)}</Text>
                    </View>
                    {it.subtitle ? <Text style={styles.actorText}>{it.subtitle}</Text> : null}
                    {it.notes ? <Text style={styles.noteText}>{it.notes}</Text> : null}
                    <View style={[styles.rowBetween, { marginTop: 6 }]}>
                      <Text style={styles.timeText}>{it.timestamp ? new Date(it.timestamp).toLocaleString() : ''}</Text>
                      <Text style={styles.drillText}>View Full Story →</Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>
          )}
        </ScrollView>
      ) : category === 'users' ? (
        /* VIEW 2: USERS (Search & Select User -> Full History From Login Till Now) */
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <SearchableSelectDropdown
            label="Select User (Full History From Login Till Now)"
            placeholder="Select User..."
            value={selectedUserId}
            searchPlaceholder="Search user by name or email..."
            options={allUsers.map((u) => ({
              value: String(u.id || u._id),
              label: `${u.full_name} (${formatRole(u.role)})`,
              subtitle: u.email,
            }))}
            onSelect={(val) => {
              if (val) loadUserHistory(val);
            }}
          />

          {selectedUserObj && (
            <View style={[styles.card, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
              <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>{selectedUserObj.full_name}</Text>
              <Text style={{ fontSize: 12, color: '#1E40AF' }}>
                {formatRole(selectedUserObj.role)} • {selectedUserObj.email}
              </Text>
              <Text style={{ fontSize: 11, color: '#475569', marginTop: 2 }}>
                Showing {userLogs.length} chronological actions from first login till now
              </Text>
            </View>
          )}

          {userLogsLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 20 }} />
          ) : selectedUserId && userLogs.length === 0 ? (
            <Text style={styles.emptyText}>No activity recorded for this user yet.</Text>
          ) : (
            userLogs.map((item, idx) => {
              const noteText = extractPlainDetails(item);
              const ts = item.timestamp || item.created_at;
              return (
                <TouchableOpacity
                  key={item.id || idx}
                  style={styles.card}
                  onPress={() => openRecordTimeline(item.entity_type, item.entity_id)}
                >
                  <View style={styles.rowBetween}>
                    <Text style={styles.eventText}>{formatEventTitle(item)}</Text>
                    <Text style={styles.entityPill}>{item.entity_name || `${formatRole(item.entity_type)} #${item.entity_id}`}</Text>
                  </View>
                  {noteText ? <Text style={styles.noteText}>{noteText}</Text> : null}
                  <View style={[styles.rowBetween, { marginTop: 6 }]}>
                    <Text style={styles.timeText}>{ts ? new Date(ts).toLocaleString() : ''}</Text>
                    <Text style={styles.drillText}>View Item Story →</Text>
                  </View>
                </TouchableOpacity>
              );
            })
          )}
        </ScrollView>
      ) : category === 'policy' ? (
        /* VIEW 3: 15-DAY POLICY TAB */
        <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 40 }}>
          <Text style={styles.sectionTitle}>15-Day Guarantee Policy Properties ({policyProperties.length})</Text>
          {policyLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 20 }} />
          ) : policyProperties.length === 0 ? (
            <Text style={styles.emptyText}>No properties enrolled in the 15-Day Policy.</Text>
          ) : (
            policyProperties.map((p) => (
              <TouchableOpacity
                key={p.property_id}
                style={styles.card}
                onPress={() => open15DayLifecycle(p.property_id)}
              >
                <View style={styles.rowBetween}>
                  <Text style={styles.eventText}>
                    {p.society_name || p.location || p.property_id} {p.unit_no ? `• Unit ${p.unit_no}` : ''}
                  </Text>
                  <Text style={[styles.entityPill, { backgroundColor: p.days_remaining <= 3 ? '#FEE2E2' : '#EFF6FF', color: p.days_remaining <= 3 ? '#B91C1C' : '#1D4ED8' }]}>
                    {p.days_remaining}d left ({p.days_elapsed}d elapsed)
                  </Text>
                </View>
                <Text style={styles.actorText}>
                  {p.property_id} • Owner: {p.owner_name || '—'} • {p.is_verified ? 'Verified' : 'Pending Verification'}
                </Text>
                <Text style={styles.noteText}>
                  Policy Task: {p.policy_task_status || 'Not Assigned'}
                  {p.policy_task_assigned_to ? ` • Assigned: ${p.policy_task_assigned_to}` : ''}
                </Text>
                <View style={[styles.rowBetween, { marginTop: 6 }]}>
                  <Text style={styles.timeText}>Started: {p.policy_start_date ? new Date(p.policy_start_date).toLocaleDateString() : '—'}</Text>
                  <Text style={styles.drillText}>View 15-Day Lifecycle →</Text>
                </View>
              </TouchableOpacity>
            ))
          )}
        </ScrollView>
      ) : (
        /* VIEW 4: GENERAL FEED + SPECIFIC SELECTORS FOR INVENTORY / ENQUIRIES / VISITS / MEETINGS / DEALS */
        <View style={{ flex: 1 }}>
          {(category === 'properties' || category === 'enquiry') && (
            <View style={{ paddingHorizontal: 14, paddingBottom: 6 }}>
              <AutocompleteIdInput
                label={category === 'properties' ? 'Select Specific Property (Full History)' : 'Select Specific Enquiry (Full History)'}
                placeholder={category === 'properties' ? 'Search by society, unit, or PROP ID...' : 'Search by customer name, phone, or ENQ ID...'}
                value={selectedEntityId}
                onChangeId={(id) => {
                  setSelectedEntityId(id);
                  if (id) openRecordTimeline(category === 'properties' ? 'property' : 'enquiry', id);
                }}
                entityType={category === 'properties' ? 'property' : 'enquiry'}
              />
            </View>
          )}

          {(category === 'visits' || category === 'meetings' || category === 'deals') && recordPickerItems.length > 0 && (
            <View style={{ paddingHorizontal: 14, paddingBottom: 6 }}>
              <SearchableSelectDropdown
                label={`Select Specific ${category === 'visits' ? 'Visit' : category === 'meetings' ? 'Meeting' : 'Deal'} (Full History)`}
                placeholder={`Search ${category} by ID or customer name...`}
                value={selectedEntityId}
                searchPlaceholder={`Search ${category}...`}
                options={recordPickerItems.map((it) => {
                  const id = String(it.visit_id || it.id || it.deal_id);
                  return {
                    value: id,
                    label: `${id} • ${it.customer_name || 'Record'}`,
                    subtitle: it.property_society || it.property_label || formatRole(it.status || it.deal_stage),
                  };
                })}
                onSelect={(id) => {
                  setSelectedEntityId(id);
                  if (id) {
                    const et = category === 'visits' ? 'visit' : category === 'meetings' ? 'meeting' : 'deal';
                    openRecordTimeline(et, id);
                  }
                }}
              />
            </View>
          )}

          {loading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={logs}
              keyExtractor={(item, idx) => item.id || `${item.entity_id}-${idx}`}
              contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
              ListEmptyComponent={<Text style={styles.emptyText}>No activity logs found.</Text>}
              renderItem={({ item }) => {
                const noteText = extractPlainDetails(item);
                const ts = item.timestamp || item.created_at;
                return (
                  <TouchableOpacity
                    style={styles.card}
                    onPress={() => openRecordTimeline(item.entity_type, item.entity_id)}
                    activeOpacity={0.75}
                  >
                    <View style={styles.rowBetween}>
                      <Text style={styles.eventText} numberOfLines={1}>{formatEventTitle(item)}</Text>
                      <Text style={styles.entityPill} numberOfLines={1}>
                        {item.entity_name || formatEntityLabel(item.entity_type)}
                      </Text>
                    </View>
                    <Text style={styles.actorText}>
                      {item.actor_name || 'Staff'} · {formatRole(item.actor_role)}
                    </Text>
                    {noteText ? <Text style={styles.noteText} numberOfLines={3}>{noteText}</Text> : null}
                    <View style={[styles.rowBetween, { marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: '#F1F5F9' }]}>
                      <Text style={styles.timeText}>{formatFriendlyTime(ts)}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        {item.id && (
                          <TouchableOpacity
                            onPress={(e) => {
                              e.stopPropagation?.();
                              Alert.alert('Delete Log Entry', 'Permanently delete this activity log entry?', [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Delete',
                                  style: 'destructive',
                                  onPress: async () => {
                                    try {
                                      await mobileApi.deleteAuditLog(item.id);
                                      setLogs((prev) => prev.filter((x) => x.id !== item.id));
                                      showToast('Log Deleted', 'Activity log entry removed.', 'success');
                                    } catch (err: any) {
                                      showToast('Error', err?.message || 'Could not delete log entry', 'error');
                                    }
                                  },
                                },
                              ]);
                            }}
                          >
                            <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#DC2626' }}>Delete</Text>
                          </TouchableOpacity>
                        )}
                        <Text style={styles.drillText}>View Full History →</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              }}
              ListFooterComponent={
                totalCount > 0 ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 14, paddingHorizontal: 4 }}>
                    <TouchableOpacity
                      disabled={page <= 1}
                      onPress={() => setPage((p) => Math.max(1, p - 1))}
                      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: page <= 1 ? '#E2E8F0' : '#1D4ED8' }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: page <= 1 ? '#64748B' : '#FFFFFF' }}>Previous</Text>
                    </TouchableOpacity>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>
                      Page {page} of {totalPages} ({totalCount})
                    </Text>
                    <TouchableOpacity
                      disabled={page >= totalPages}
                      onPress={() => setPage((p) => Math.min(totalPages, p + 1))}
                      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, backgroundColor: page >= totalPages ? '#E2E8F0' : '#1D4ED8' }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: page >= totalPages ? '#64748B' : '#FFFFFF' }}>Next</Text>
                    </TouchableOpacity>
                  </View>
                ) : undefined
              }
            />
          )}
        </View>
      )}

      {/* Full-Screen Start-to-End Story View Modal */}
      <Modal visible={!!selectedRecord} animationType="slide" onRequestClose={() => setSelectedRecord(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setSelectedRecord(null)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>{selectedRecord?.title || 'Start-to-End Story'}</Text>
            </TouchableOpacity>
          </View>
          <Text style={styles.subBanner}>
            Complete history from start to now (including Admin actions and notes)
          </Text>
          {timelineLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              {timelineItems.length === 0 ? (
                <Text style={styles.emptyText}>No history recorded for this item yet.</Text>
              ) : (
                timelineItems.map((ev, idx) => {
                  const notes = extractPlainDetails(ev);
                  const ts = ev.timestamp || ev.created_at;
                  return (
                    <View key={idx} style={styles.timelineCard}>
                      <View style={styles.rowBetween}>
                        <Text style={styles.stepBadge}>{idx + 1}. {formatEventTitle(ev)}</Text>
                        <Text style={styles.timeText}>{formatFriendlyTime(ts)}</Text>
                      </View>
                      <Text style={styles.actorText}>
                        {ev.actor_name || ev.actor || 'Staff'} • {formatRole(ev.actor_role)}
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

      {/* Full-Screen 15-Day Policy Lifecycle Modal */}
      <Modal visible={!!policyLifecycle} animationType="slide" onRequestClose={() => setPolicyLifecycle(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setPolicyLifecycle(null)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>
                15-Day Lifecycle • {policyLifecycle?.property?.property_id || ''}
              </Text>
            </TouchableOpacity>
          </View>
          {policyLifecycleLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
              <Text style={styles.sectionTitle}>7-Stage 15-Day Policy Milestones</Text>
              {(policyLifecycle?.milestones || []).map((m) => (
                <View
                  key={m.key}
                  style={[styles.timelineCard, { borderLeftColor: m.completed ? '#16A34A' : '#CBD5E1' }]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={[styles.stepBadge, { color: m.completed ? '#166534' : '#475569' }]}>{m.title}</Text>
                    <Text style={styles.timeText}>{m.timestamp ? new Date(m.timestamp).toLocaleString() : 'Pending'}</Text>
                  </View>
                  <Text style={styles.actorText}>Handled By: {m.actor_name || 'Pending'}</Text>
                  {m.details ? <Text style={styles.noteText}>{m.details}</Text> : null}
                </View>
              ))}

              <Text style={[styles.sectionTitle, { marginTop: 14 }]}>Full Chronological Property Logs</Text>
              {(policyLifecycle?.events || []).map((ev, idx) => (
                <View key={ev.id || idx} style={styles.timelineCard}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.stepBadge}>{formatEventTitle(ev)}</Text>
                    <Text style={styles.timeText}>{ev.timestamp ? new Date(ev.timestamp).toLocaleString() : ''}</Text>
                  </View>
                  <Text style={styles.actorText}>{ev.actor_name} • {formatRole(ev.actor_role)}</Text>
                  {extractPlainDetails(ev) ? <Text style={styles.noteText}>{extractPlainDetails(ev)}</Text> : null}
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </Modal>
      <ToastHost />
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
  selectorInput: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
    marginBottom: 10,
  },
  filterWrap: {
    flexDirection: 'row',
    paddingHorizontal: 14,
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  chipActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  chipText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  chipTextActive: { color: '#FFFFFF', fontWeight: '700' },
  sectionTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  summaryCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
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
    fontSize: 11,
    color: '#1E40AF',
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 16,
    paddingVertical: 8,
    fontWeight: '600',
  },
  timelineCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderLeftWidth: 3,
    borderLeftColor: '#2563EB',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepBadge: { fontSize: 12, fontWeight: '700', color: '#1E3A8A', flex: 1 },
});
