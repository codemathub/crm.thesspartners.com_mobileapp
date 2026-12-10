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
import { mobileApi, MobileVisit, MobileFollowUp, MobileTask } from '../services/api';
import { CustomerDetailScreen } from './CustomerDetailScreen';
import { parseUtcDate, formatTime, formatDateTime } from '../utils/dateUtils';
import { scheduleActivityReminder } from '../services/notifications';
import { QuickActionFAB } from '../components/QuickActionFAB';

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
      ? 'Field Sales'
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
      const todayStr = new Date().toISOString().split('T')[0];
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

      // Keep counts for KPI summary tiles
      const activeVisits = (visitsRes.items || []).filter(
        (v) => v.status !== 'completed' && v.status !== 'cancelled'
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

  useEffect(() => {
    fetchDashboardData();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') fetchDashboardData();
    });
    return () => sub.remove();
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
        {/* Top Welcome Identity Card */}
        <View style={styles.identityCard}>
          <View style={styles.avatarBox}>
            <View style={styles.avatarCircle}>
              <Ionicons name="person" size={20} color="#1D4ED8" />
            </View>
            <View style={styles.activeStatusDot} />
          </View>
          <View style={{ flex: 1, justifyContent: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={styles.greetingTitle} numberOfLines={1}>Welcome, {userName}</Text>
              <View style={[styles.adminRolePill, { backgroundColor: roleBg }]}>
                <Text style={[styles.adminRoleText, { color: roleColor }]}>{roleLabel}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Quick Action Pill Buttons matching Stitch Image 3 */}
        <View style={styles.quickActionPillsRow}>
          {isSuperOrAdmin && (
            <>
              <TouchableOpacity
                style={styles.quickActionPill}
                onPress={() => onOpenQuickAction('ADD_PROPERTY')}
                activeOpacity={0.9}
              >
                <Ionicons name="home-outline" size={16} color={themeTokens.colors.primaryDark} />
                <Text style={styles.quickActionPillText} numberOfLines={1}>+ Property</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickActionPill}
                onPress={() => onOpenQuickAction('ADD_ENQUIRY')}
                activeOpacity={0.9}
              >
                <Ionicons name="person-add-outline" size={16} color={themeTokens.colors.primaryDark} />
                <Text style={styles.quickActionPillText} numberOfLines={1}>+ Enquiry</Text>
              </TouchableOpacity>
            </>
          )}

          {!isFieldSales && (
            <>
              <TouchableOpacity
                style={styles.quickActionPill}
                onPress={() => onOpenQuickAction('SCHEDULE_VISIT')}
                activeOpacity={0.9}
              >
                <Ionicons name="calendar-outline" size={16} color={themeTokens.colors.primaryDark} />
                <Text style={styles.quickActionPillText} numberOfLines={1}>+ Visit</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickActionPill}
                onPress={() => (onOpenMeetings ? onOpenMeetings() : onNavigateTab('More'))}
                activeOpacity={0.9}
              >
                <Ionicons name="people-outline" size={16} color={themeTokens.colors.primaryDark} />
                <Text style={styles.quickActionPillText} numberOfLines={1}>Meetings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickActionPill}
                onPress={() => onNavigateTab('Schedule', 'followups')}
                activeOpacity={0.9}
              >
                <Ionicons name="call-outline" size={16} color={themeTokens.colors.primaryDark} />
                <Text style={styles.quickActionPillText} numberOfLines={1}>Callbacks</Text>
              </TouchableOpacity>
            </>
          )}
        </View>

        {/* 4 Stat Tiles matching Stitch Image 3 */}
        <View style={styles.kpiGrid}>
          {/* Tile 1: Available Units */}
          <TouchableOpacity
            style={styles.kpiTile}
            onPress={() => onNavigateTab('Inventory')}
            activeOpacity={0.9}
          >
            <View style={styles.kpiTileHeader}>
              <Text style={styles.kpiTileLabel}>Available Units</Text>
              <Ionicons name="business" size={16} color={themeTokens.colors.primaryDark} />
            </View>
            <Text style={styles.kpiTileValue}>
              {availableProps} <Text style={styles.kpiTileSubval}>/ {totalProps} total</Text>
            </Text>
            <View style={styles.kpiTileFooter}>
              <Text style={styles.kpiFootText}>Rent: {rentProps}</Text>
              <Text style={styles.kpiFootText}>Sold: {soldProps}</Text>
            </View>
          </TouchableOpacity>

          {/* Tile 2: Active Enquiries */}
          {!isFieldSales && (
            <TouchableOpacity
              style={styles.kpiTile}
              onPress={() => onNavigateTab('Enquiries')}
              activeOpacity={0.9}
            >
              <View style={styles.kpiTileHeader}>
                <Text style={styles.kpiTileLabel}>Active Enquiries</Text>
                <Ionicons name="chatbubbles" size={16} color={themeTokens.colors.primaryDark} />
              </View>
              <Text style={styles.kpiTileValue}>
                {totalEnquiries} <Text style={styles.kpiTileSubval}>pipeline</Text>
              </Text>
              <View style={styles.kpiTileFooter}>
                <Text style={[styles.kpiFootText, { color: themeTokens.colors.primaryDark, fontWeight: '700' }]}>
                  Active Leads
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {/* Tile 3: Pending Site Visits */}
          <TouchableOpacity
            style={styles.kpiTile}
            onPress={() => onNavigateTab('Schedule')}
            activeOpacity={0.9}
          >
            <View style={styles.kpiTileHeader}>
              <Text style={styles.kpiTileLabel}>Pending Visits</Text>
              <Ionicons name="walk" size={16} color={themeTokens.colors.primaryDark} />
            </View>
            <Text style={styles.kpiTileValue}>
              {todayVisits.length}
              <Text style={styles.kpiTileSubval}>
                {' '}to do today
              </Text>
            </Text>
            <View style={styles.kpiTileFooter}>
              <Text style={[styles.kpiFootText, todayVisits.length === 0 ? { color: '#057A55', fontWeight: '700' } : {}]}>
                {todayVisits.length === 0 ? 'All completed ✓' : `${todayVisits.length} remaining`}
              </Text>
            </View>
          </TouchableOpacity>

          {/* Tile 4: Pending Client Callbacks */}
          {!isFieldSales && (
            <TouchableOpacity
              style={styles.kpiTile}
              onPress={() => onNavigateTab('Schedule', 'followups')}
              activeOpacity={0.9}
            >
              <View style={styles.kpiTileHeader}>
                <Text style={styles.kpiTileLabel}>Pending Callbacks</Text>
                <Ionicons name="call" size={16} color={themeTokens.colors.primaryDark} />
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
                <Text style={styles.kpiTileValue}>{followups.length}</Text>
                {overdueFollowupsCount > 0 && (
                  <View style={styles.overdueMiniPill}>
                    <Text style={styles.overdueMiniPillText}>{overdueFollowupsCount} Overdue</Text>
                  </View>
                )}
              </View>
              <View style={styles.kpiTileFooter}>
                <Text style={[styles.kpiFootText, followups.length === 0 ? { color: '#057A55', fontWeight: '700' } : {}]}>
                  {followups.length === 0 ? 'All completed ✓' : 'Due for attention'}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        </View>

        {/* Today's Tasks Section */}
        <View style={styles.sectionHeaderRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Ionicons name="checkbox-outline" size={16} color={themeTokens.colors.primaryDark} />
            <Text style={styles.sectionTitle}>Today&apos;s Tasks ({todayTasks.length})</Text>
          </View>
          <TouchableOpacity onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}>
            <Text style={styles.viewScheduleLink}>All Tasks →</Text>
          </TouchableOpacity>
        </View>

        {todayTasks.length === 0 ? (
          <View style={styles.completedCard}>
            <View style={styles.completedCardContent}>
              <View style={styles.completedIconCircle}>
                <Ionicons name="checkmark-done" size={20} color="#057A55" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.completedCardTitle}>No pending tasks for today</Text>
                <Text style={styles.completedCardSub}>All tasks scheduled for today are completed!</Text>
              </View>
            </View>
          </View>
        ) : (
          todayTasks.map((task) => {
            const priColor =
              task.priority === 'urgent'
                ? '#DC2626'
                : task.priority === 'high'
                ? '#D97706'
                : task.priority === 'medium'
                ? '#1D4ED8'
                : '#64748B';
            return (
              <TouchableOpacity
                key={task.task_id || task.id}
                style={styles.visitItemCard}
                onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}
                activeOpacity={0.88}
              >
                <View style={styles.visitItemTop}>
                  <View style={[styles.timeTag, { backgroundColor: `${priColor}18` }]}>
                    <Text style={[styles.timeTagText, { color: priColor }]}>
                      {(task.priority || 'MEDIUM').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.visitItemClient} numberOfLines={1}>{task.title}</Text>
                    <Text style={styles.visitItemSub} numberOfLines={1}>
                      {task.target_client_name
                        ? `Client: ${task.target_client_name}`
                        : task.property_id
                        ? `Property #${task.property_id}`
                        : task.task_type?.replace(/_/g, ' ').toUpperCase() || 'TASK'}
                    </Text>
                  </View>
                  <Badge
                    label={task.status.replace(/_/g, ' ').toUpperCase()}
                    variant={task.status === 'in_progress' ? 'primary' : 'warning'}
                  />
                </View>

                {task.instructions ? (
                  <Text style={styles.followupNotes} numberOfLines={2}>
                    {task.instructions}
                  </Text>
                ) : null}

                <View style={styles.visitItemBottom}>
                  <Text style={styles.phoneText}>
                    {task.due_at ? `Due ${formatDateTime(task.due_at)}` : `Assigned ${formatTime(task.created_at)}`}
                  </Text>
                  <View style={styles.tapToViewPill}>
                    <Text style={styles.tapToViewPillText}>Open Tasks →</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          })
        )}

        {/* Previous Pending Tasks Section (Carried-over / Overdue) */}
        {previousPendingTasks.length > 0 && (
          <>
            <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="alert-circle-outline" size={16} color="#DC2626" />
                <Text style={[styles.sectionTitle, { color: '#991B1B' }]}>
                  Previous Pending Tasks ({previousPendingTasks.length})
                </Text>
              </View>
              <TouchableOpacity onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}>
                <Text style={[styles.viewScheduleLink, { color: '#DC2626' }]}>Resolve →</Text>
              </TouchableOpacity>
            </View>

            {previousPendingTasks.map((task) => (
              <TouchableOpacity
                key={task.task_id || task.id}
                style={[styles.followupItemCard, { borderColor: '#FECACA', backgroundColor: '#FFFDFD' }]}
                onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}
                activeOpacity={0.88}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.followupName} numberOfLines={1}>{task.title}</Text>
                  </View>
                  <View style={styles.overdueMiniPill}>
                    <Text style={styles.overdueMiniPillText}>PREVIOUS PENDING</Text>
                  </View>
                </View>

                {task.target_client_name || task.property_id ? (
                  <Text style={styles.followupEnquiry} numberOfLines={1}>
                    {task.target_client_name ? `Client: ${task.target_client_name}` : ''}
                    {task.target_client_name && task.property_id ? ' • ' : ''}
                    {task.property_id ? `Property #${task.property_id}` : ''}
                  </Text>
                ) : null}

                {task.instructions ? (
                  <Text style={styles.followupNotes} numberOfLines={2}>
                    {task.instructions}
                  </Text>
                ) : null}

                <View style={styles.followupCardFooterRow}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Ionicons name="time-outline" size={11} color="#DC2626" />
                    <Text style={[styles.followupFooterDate, { color: '#991B1B' }]}>
                      {task.due_at ? `Due ${formatDateTime(task.due_at)}` : `Created ${formatDateTime(task.created_at)}`}
                    </Text>
                  </View>
                  <View style={[styles.tapToViewPill, { backgroundColor: '#FEE2E2' }]}>
                    <Text style={[styles.tapToViewPillText, { color: '#991B1B' }]}>Complete Task →</Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </>
        )}
      </ScrollView>

      {/* Customer 360 Panoramic Dossier Modal */}
      {customer360Id && (
        <Modal visible={!!customer360Id} animationType="slide">
          <CustomerDetailScreen
            customerId={customer360Id}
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

      {/* Floating Action Button (+ Property, + Enquiry, + Visit) */}
      <QuickActionFAB userRole={userRole} onOpenQuickAction={onOpenQuickAction} bottomOffset={20} />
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
