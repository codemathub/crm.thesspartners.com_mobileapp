import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Linking,
  ActivityIndicator,
  RefreshControl,
  Modal,
  AppState,
} from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import { Card } from '../components/ui/Card';
import { Badge } from '../components/ui/Badge';
import { mobileApi, MobileVisit, MobileFollowUp, MobileTask, onDataMutated } from '../services/api';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { parseUtcDate, formatTime, formatDateTime } from '../utils/dateUtils';
import { scheduleActivityReminder } from '../services/notifications';

const formatLocalDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface HomeScreenProps {
  currentUser?: any;
  onNavigateTab: (tab: 'Inventory' | 'Enquiries' | 'Schedule' | 'Visits' | 'More', subTab?: string) => void;
  onOpenQuickAction: (action: string) => void;
  onOpenTasks?: () => void;
  onOpenMeetings?: () => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  currentUser,
  onNavigateTab,
  onOpenQuickAction,
  onOpenTasks,
  onOpenMeetings,
}) => {
  const userName = currentUser?.full_name || 'Agent';
  const userRole = (currentUser?.role || 'executive').toLowerCase();
  const isSuperOrAdmin = userRole === 'super_admin' || userRole === 'admin';
  const isFieldSales = userRole === 'field_executive';
  const initials = userName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const roleLabel =
    userRole === 'super_admin'
      ? 'Super Admin'
      : userRole === 'admin'
        ? 'Admin'
        : isFieldSales
          ? 'Field Executive'
          : 'Executive';
  const roleBg =
    userRole === 'super_admin' ? '#EFF6FF' : userRole === 'admin' ? '#E1EFFE' : isFieldSales ? '#FEF3C7' : '#DEF7EC';
  const roleColor =
    userRole === 'super_admin' ? '#1D4ED8' : userRole === 'admin' ? '#1C64F2' : isFieldSales ? '#92400E' : '#057A55';

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [totalProps, setTotalProps] = useState(0);
  const [availableProps, setAvailableProps] = useState(0);
  const [rentProps, setRentProps] = useState(0);
  const [soldProps, setSoldProps] = useState(0);
  const [totalEnquiries, setTotalEnquiries] = useState(0);
  const [todayVisits, setTodayVisits] = useState<MobileVisit[]>([]);
  const [followups, setFollowups] = useState<MobileFollowUp[]>([]);
  const [overdueFollowupsCount, setOverdueFollowupsCount] = useState(0);
  const [todayTasks, setTodayTasks] = useState<MobileTask[]>([]);
  const [previousPendingTasks, setPreviousPendingTasks] = useState<MobileTask[]>([]);
  const [customer360Id, setCustomer360Id] = useState<string | null>(null);
  const hasScheduledInitialRemindersRef = React.useRef(false);

  const fetchDashboardData = async () => {
    try {
      const todayStr = formatLocalDate(new Date());
      const [propsRes, enqRes, visitsRes, followupsRes, tasksRes] = await Promise.all([
        mobileApi.getProperties(),
        mobileApi.getEnquiries(),
        mobileApi.getVisits({ date: todayStr }),
        mobileApi.getFollowUps({ range: 'all' }),
        mobileApi.getTasks({}),
      ]);

      const props = propsRes.items || [];
      setTotalProps(propsRes.total || props.length);
      setAvailableProps(props.filter((p) => p.status === 'available').length);
      setRentProps(props.filter((p) => p.status === 'rented').length);
      setSoldProps(props.filter((p) => p.status === 'sold').length);

      setTotalEnquiries(enqRes.total || (enqRes.items || []).length);

      // Keep counts for KPI summary tiles (strictly today's local date)
      const activeVisits = (visitsRes.items || []).filter(
        (v) =>
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          (!v.scheduled_at || formatLocalDate(parseUtcDate(v.scheduled_at)) === todayStr)
      );
      setTodayVisits(activeVisits);

      const activeFollowups = (followupsRes.items || []).filter(
        (f) => f.status !== 'completed' && f.status !== 'cancelled'
      );
      setFollowups(activeFollowups);
      setOverdueFollowupsCount(activeFollowups.filter((f) => new Date(f.scheduled_at) < new Date()).length);

      // Split pending tasks into Today's Tasks and Previous Pending Tasks
      const pendingTasks = (tasksRes.items || []).filter(
        (t) => t.status !== 'completed' && t.status !== 'cancelled'
      );
      const startOfToday = new Date();
      startOfToday.setHours(0, 0, 0, 0);
      const endOfToday = new Date();
      endOfToday.setHours(23, 59, 59, 999);

      const todays: MobileTask[] = [];
      const previous: MobileTask[] = [];
      pendingTasks.forEach((t) => {
        const refDate = parseUtcDate(t.due_at || t.created_at);
        if (refDate < startOfToday) {
          previous.push(t);
        } else if (refDate <= endOfToday) {
          todays.push(t);
        } else {
          // Future due date but created today -> include in today's tasks
          const created = parseUtcDate(t.created_at);
          if (created >= startOfToday && created <= endOfToday) {
            todays.push(t);
          }
        }
      });
      setTodayTasks(todays);
      setPreviousPendingTasks(previous);

      // Schedule local notification reminders once per session (deduplicated by notifications.ts)
      if (!hasScheduledInitialRemindersRef.current) {
        hasScheduledInitialRemindersRef.current = true;
        activeVisits.forEach((v) => {
          scheduleActivityReminder('visit', v.visit_id, v.customer_name, v.scheduled_at, v.property_society);
        });
        activeFollowups.forEach((f) => {
          scheduleActivityReminder('followup', f.followup_id, f.customer_name, f.scheduled_at, f.customer_phone);
        });
      }
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const fetchDashboardDataRef = React.useRef(fetchDashboardData);
  fetchDashboardDataRef.current = fetchDashboardData;

  useEffect(() => {
    fetchDashboardDataRef.current();
    const unsubMutation = onDataMutated(() => {
      fetchDashboardDataRef.current();
    });
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchDashboardDataRef.current();
    });
    const timer = setInterval(() => {
      fetchDashboardDataRef.current();
    }, 15000);
    return () => {
      unsubMutation();
      sub.remove();
      clearInterval(timer);
    };
  }, []);

  const onRefresh = () => {
    setRefreshing(true);
    fetchDashboardData();
  };

  return (
    <View style={styles.rootWrapper}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {/* Stitch Header */}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 20, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
              Good morning, {userName}
            </Text>
            <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
              {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })} · {roleLabel}
            </Text>
          </View>
        </View>

        {/* Stitch Morning Briefing & Concise 4-Column Horizontal Status Strip */}
        <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', padding: 16, marginBottom: 16 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', letterSpacing: 0.8 }}>MORNING BRIEFING</Text>
            {isFieldSales && (
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#2563EB' }}>
                Assigned Visits Only
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 13, color: '#0F172A', lineHeight: 19, marginBottom: 14 }}>
            {isFieldSales
              ? `You have ${todayVisits.length} site visits today and ${todayTasks.length} tasks due.`
              : `You have ${totalEnquiries} enquiries in pipeline, ${todayVisits.length} visits today, and ${followups.length} callbacks due.`}
          </Text>

          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12 }}>
            {!isFieldSales && (
              <TouchableOpacity style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: '#E2E8F0' }} onPress={() => onNavigateTab('Enquiries')}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A' }}>{totalEnquiries}</Text>
                <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Enquiries</Text>
              </TouchableOpacity>
            )}
            {!isFieldSales && (
              <TouchableOpacity style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: '#E2E8F0' }} onPress={() => onNavigateTab('Inventory')}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#2563EB' }}>{availableProps}</Text>
                <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Units</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={{ flex: 1, alignItems: 'center', borderRightWidth: !isFieldSales ? 1 : 0, borderRightColor: '#E2E8F0' }} onPress={() => onNavigateTab('Schedule')}>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A' }}>{todayVisits.length}</Text>
              <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Visits</Text>
            </TouchableOpacity>
            {!isFieldSales && (
              <TouchableOpacity style={{ flex: 1, alignItems: 'center' }} onPress={() => onNavigateTab('More', 'FOLLOWUPS')}>
                <Text style={{ fontSize: 18, fontWeight: '800', color: '#D97706' }}>{followups.length}</Text>
                <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Callbacks</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Overdue Tasks (Stitch Hairline-Divided Container) */}
        {previousPendingTasks.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' }} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Overdue tasks</Text>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#DC2626' }}>{previousPendingTasks.length}</Text>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
              {previousPendingTasks.map((task, idx) => (
                <TouchableOpacity
                  key={task.task_id || task.id}
                  onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}
                  style={{
                    padding: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    borderBottomWidth: idx < previousPendingTasks.length - 1 ? 1 : 0,
                    borderBottomColor: '#E2E8F0',
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>{task.title}</Text>
                    <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }} numberOfLines={1}>
                      {task.target_client_name ? `${task.target_client_name} · ` : ''}
                      {task.due_at ? `Due ${formatDateTime(task.due_at)}` : 'Pending'}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#FEE2E2' }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#DC2626' }}>Review</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        )}

        {/* Field Sales: Today's & Upcoming Visits */}
        {isFieldSales && (
          <View style={{ marginBottom: 20 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Today&apos;s &amp; Upcoming Visits</Text>
              <TouchableOpacity onPress={() => onNavigateTab('Schedule', 'today')}>
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>{todayVisits.length} scheduled →</Text>
              </TouchableOpacity>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
              {todayVisits.length === 0 ? (
                <View style={{ padding: 18, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, color: '#64748B' }}>No active visits scheduled right now.</Text>
                </View>
              ) : (
                todayVisits.slice(0, 5).map((v, idx) => (
                  <TouchableOpacity
                    key={v.visit_id}
                    onPress={() => onNavigateTab('Schedule', 'today')}
                    style={{
                      padding: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      borderBottomWidth: idx < Math.min(todayVisits.length, 5) - 1 ? 1 : 0,
                      borderBottomColor: '#E2E8F0',
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>
                        {v.property_society || v.property_id}
                      </Text>
                      <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }} numberOfLines={1}>
                        {v.customer_name} · {v.scheduled_at ? formatDateTime(v.scheduled_at) : 'Scheduled'}
                      </Text>
                    </View>
                    <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: '#EFF6FF' }}>
                      <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>Visit</Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </View>
          </View>
        )}

        {/* Today's Tasks (Stitch Hairline-Divided Container) */}
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Today&apos;s tasks</Text>
            <TouchableOpacity onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>{todayTasks.length} items · View all →</Text>
            </TouchableOpacity>
          </View>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
            {todayTasks.length === 0 ? (
              <View style={{ padding: 18, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: '#64748B' }}>No pending tasks for today.</Text>
              </View>
            ) : (
              todayTasks.map((task, idx) => (
                <TouchableOpacity
                  key={task.task_id || task.id}
                  onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}
                  style={{
                    padding: 14,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    borderBottomWidth: idx < todayTasks.length - 1 ? 1 : 0,
                    borderBottomColor: '#E2E8F0',
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }} numberOfLines={1}>{task.title}</Text>
                    <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2 }} numberOfLines={1}>
                      {task.target_client_name || task.instructions || 'Action item'}
                    </Text>
                  </View>
                  <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#E2E8F0', backgroundColor: '#F8FAFC' }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>Open</Text>
                  </View>
                </TouchableOpacity>
              ))
            )}
          </View>
        </View>
      </ScrollView>

      {/* Customer 360 Panoramic Dossier Modal */}
      {customer360Id && (
        <Modal visible={!!customer360Id} animationType="slide" onRequestClose={() => setCustomer360Id(null)}>
          <CustomerDetailScreen
            customerId={customer360Id}
            userRole={userRole}
            onClose={() => {
              setCustomer360Id(null);
              fetchDashboardData();
            }}
            onScheduleVisit={() => {
              setCustomer360Id(null);
              onNavigateTab('Schedule', 'today');
            }}
          />
        </Modal>
      )}

    </View>
  );
};

const styles = StyleSheet.create({
  rootWrapper: {
    flex: 1,
    backgroundColor: themeTokens.colors.appBackground,
  },
  container: {
    padding: 16,
    paddingBottom: 80,
    backgroundColor: themeTokens.colors.appBackground,
  },
  identityCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginBottom: 14,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  avatarBox: {
    position: 'relative',
    width: 44,
    height: 44,
  },
  avatarCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#EFF6FF',
    borderWidth: 1.5,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeStatusDot: {
    position: 'absolute',
    bottom: -1,
    right: -1,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#16A34A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  greetingTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  adminRolePill: {
    backgroundColor: '#EBEBF7',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  adminRoleText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  syncDotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
  },
  syncDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: themeTokens.colors.success,
  },
  syncText: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
    fontWeight: '600',
  },
  branchSubtext: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 2,
  },
  quickActionPillsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  quickActionPill: {
    flex: 1,
    minHeight: 52,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 2,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quickActionPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
    textAlign: 'center',
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 16,
  },
  kpiTile: {
    width: '48.5%',
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
  },
  kpiTileHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  kpiTileLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: themeTokens.colors.textSecondary,
  },
  kpiTileValue: {
    fontSize: 20,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
    marginTop: 6,
  },
  kpiTileSubval: {
    fontSize: 11,
    fontWeight: '500',
    color: themeTokens.colors.textSecondary,
  },
  kpiTileFooter: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 6,
  },
  kpiFootText: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
    fontWeight: '500',
  },
  overdueMiniPill: {
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
  },
  overdueMiniPillText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#9B1C1C',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  viewScheduleLink: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  emptyCard: {
    padding: 16,
    alignItems: 'center',
    marginBottom: 10,
  },
  emptyCardText: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
  },
  completedCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#BBF7D0',
    padding: 14,
    marginBottom: 10,
  },
  completedCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  completedIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  completedCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: '#166534',
  },
  completedCardSub: {
    fontSize: 11,
    color: '#15803D',
    marginTop: 2,
  },
  visitItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    marginBottom: 8,
  },
  visitItemTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timeTag: {
    backgroundColor: '#EBEBF7',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  timeTagText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  visitItemClient: {
    fontSize: 13,
    fontWeight: '700',
    color: themeTokens.colors.textPrimary,
  },
  visitItemSub: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 1,
  },
  visitItemBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
    paddingTop: 6,
  },
  phoneText: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
  },
  iconActionBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  overdueBadge: {
    backgroundColor: '#FDE8E8',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 4,
  },
  overdueBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#9B1C1C',
  },
  followupItemCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 12,
    marginBottom: 8,
  },
  followupName: {
    fontSize: 13,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  homeReasonPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 5,
    marginTop: 4,
    alignSelf: 'flex-start',
  },
  homeReasonPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#92400E',
  },
  followupEnquiry: {
    fontSize: 11,
    color: themeTokens.colors.textSecondary,
    marginTop: 3,
  },
  followupNotes: {
    fontSize: 11,
    color: themeTokens.colors.textPrimary,
    fontStyle: 'italic',
    marginTop: 4,
  },
  followupCardFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  followupFooterDate: {
    fontSize: 10,
    color: themeTokens.colors.textSecondary,
    fontWeight: '500',
  },
  tapToViewPill: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tapToViewPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: themeTokens.colors.primaryDark,
  },
});
