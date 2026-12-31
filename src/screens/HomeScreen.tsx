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
import { FadeSlideIn } from '../components/FadeSlideIn';
import { parseUtcDate, formatTime, formatDateTime } from '../utils/dateUtils';
import { scheduleActivityReminder } from '../services/notifications';
import { ToastHost } from '../components/ToastHost';

const formatLocalDate = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

interface HomeScreenProps {
  currentUser?: any;
  onNavigateTab: (tab: 'Inventory' | 'Enquiries' | 'Schedule' | 'Visits' | 'More', subTab?: string) => void;
  onOpenQuickAction: (action: string) => void;
  onOpenTasks?: (taskId?: string, taskObj?: MobileTask) => void;
  onOpenMeetings?: () => void;
  onOpenProperty?: (propertyId: string, initialTab?: 'specs' | 'owner' | 'followups' | 'verification' | 'timeline') => void;
  onOpenEnquiry?: (enquiryId: string, initialTab?: 'requirements' | 'visits' | 'meetings' | 'notes' | 'timeline') => void;
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  currentUser,
  onNavigateTab,
  onOpenQuickAction,
  onOpenTasks,
  onOpenMeetings,
  onOpenProperty,
  onOpenEnquiry,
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
  const [newEnquiriesCount, setNewEnquiriesCount] = useState(0);
  const [openClaimEnquiriesCount, setOpenClaimEnquiriesCount] = useState(0);
  const [inProgressEnquiriesCount, setInProgressEnquiriesCount] = useState(0);
  const [todayVisits, setTodayVisits] = useState<MobileVisit[]>([]);
  const [todayMeetingsCount, setTodayMeetingsCount] = useState(0);
  const [overdueMeetingsCount, setOverdueMeetingsCount] = useState(0);
  const [fieldOpenPoolCount, setFieldOpenPoolCount] = useState(0);
  const [fieldCompletedCount, setFieldCompletedCount] = useState(0);
  const [todayTasks, setTodayTasks] = useState<MobileTask[]>([]);
  const [previousPendingTasks, setPreviousPendingTasks] = useState<MobileTask[]>([]);
  const [todayFollowups, setTodayFollowups] = useState<MobileFollowUp[]>([]);
  const [overdueFollowups, setOverdueFollowups] = useState<MobileFollowUp[]>([]);
  const [customer360Id, setCustomer360Id] = useState<string | null>(null);
  const hasScheduledInitialRemindersRef = React.useRef(false);

  const fetchDashboardData = async () => {
    try {
      const todayStr = formatLocalDate(new Date());
      const [availPropsRes, negPropsRes, resPropsRes, rentedPropsRes, soldPropsRes, enqRes, visitsRes, allVisitsRes, meetingsRes, followupsRes, todayFollowupsRes, tasksRes, fieldPoolRes, fieldMyRes] = await Promise.all([
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getProperties(undefined, undefined, 'available', undefined, false, 100).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getProperties(undefined, undefined, 'under_negotiation', undefined, false, 100).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getProperties(undefined, undefined, 'reserved', undefined, false, 100).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getProperties(undefined, undefined, 'rented', false, false, 100).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getProperties(undefined, undefined, 'sold', false, false, 100).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [], total: 0 }) : mobileApi.getEnquiries().catch(() => ({ items: [], total: 0 })),
        mobileApi.getVisits({ date: todayStr }).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? Promise.resolve({ items: [] }) : mobileApi.getVisits({ status: 'all' }).catch(() => ({ items: [] })),
        isFieldSales ? Promise.resolve({ items: [] }) : mobileApi.getMeetings().catch(() => ({ items: [] })),
        isFieldSales ? Promise.resolve({ items: [] }) : mobileApi.getFollowUps({ range: 'all', entity_type: 'enquiry' }).catch(() => ({ items: [] })),
        isFieldSales ? Promise.resolve({ items: [] }) : mobileApi.getFollowUps({ range: 'all' }).catch(() => ({ items: [] })),
        mobileApi.getTasks({}).catch(() => ({ items: [], total: 0 })),
        isFieldSales ? mobileApi.getVisits({ open_claims_only: true }).catch(() => ({ items: [], total: 0 })) : Promise.resolve({ items: [], total: 0 }),
        isFieldSales ? mobileApi.getVisits({ my_visits: true }).catch(() => ({ items: [], total: 0 })) : Promise.resolve({ items: [], total: 0 }),
      ]);

      const availItems = availPropsRes.items || [];
      const negItems = negPropsRes.items || [];
      const resItems = resPropsRes.items || [];
      const intAvailCount =
        availItems.filter((p) => !(p as any).is_external).length +
        negItems.filter((p) => !(p as any).is_external).length;
      const extActiveCount =
        availItems.filter((p) => Boolean((p as any).is_external)).length +
        negItems.filter((p) => Boolean((p as any).is_external)).length +
        resItems.filter((p) => Boolean((p as any).is_external)).length;
      const intReservedCount = resItems.filter((p) => !(p as any).is_external).length;
      const rentCount = rentedPropsRes.total || (rentedPropsRes.items || []).filter((p) => !(p as any).is_external).length;
      const soldCount = soldPropsRes.total || (soldPropsRes.items || []).filter((p) => !(p as any).is_external).length;
      setAvailableProps(intAvailCount);
      setRentProps(rentCount);
      setSoldProps(soldCount);
      setTotalProps(intAvailCount + intReservedCount + rentCount + soldCount + extActiveCount);

      if (isFieldSales) {
        setFieldOpenPoolCount(fieldPoolRes.total ?? (fieldPoolRes.items || []).length);
        setFieldCompletedCount(
          (fieldMyRes.items || []).filter((v: any) => String(v.status || '').toLowerCase() === 'completed').length
        );
      }

      const enqItems = enqRes.items || [];
      const restoredAtByEnq: Record<string, number> = {};
      enqItems.forEach((e: any) => {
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
      const enqWithVisits = new Set(
        (allVisitsRes.items || [])
          .filter((v: any) => String(v.status || '').toLowerCase() !== 'cancelled' && v.enquiry_id && isAfterRestore(String(v.enquiry_id).trim(), v))
          .map((v: any) => String(v.enquiry_id).trim())
      );
      const enqWithFollowups = new Set(
        ((followupsRes as any)?.items || [])
          .filter((f: any) => {
            const eid = String(f.enquiry_id || f.entity_id || '').trim();
            return eid && isAfterRestore(eid, f);
          })
          .map((f: any) => String(f.enquiry_id || f.entity_id || '').trim())
      );
      const currentUserId = String(currentUser?.id || currentUser?._id || '').trim();
      const closedStatuses = new Set(['deal_closed', 'fulfilled', 'aborted', 'not_interested', 'cancelled']);
      const isUntouchedNew = (e: any) => {
        const st = String(e.status || 'new').toLowerCase();
        if (closedStatuses.has(st)) return false;
        const eid = String(e.enquiry_id || '').trim();
        return st === 'new' && !enqWithVisits.has(eid) && !enqWithFollowups.has(eid) && !Boolean(e.has_active_meeting);
      };
      const isClaimedOrAssigned = (e: any) =>
        Boolean(e.claimed_by) || Boolean(e.assigned_to) || Boolean(e.responsible_employee_id);
      const isAssignedToMe = (e: any) => {
        const owners = [e.claimed_by, e.assigned_to, e.responsible_employee_id]
          .map((x: any) => String(x || '').trim())
          .filter(Boolean);
        return currentUserId ? owners.includes(currentUserId) : owners.length > 0;
      };
      // New = all unclaimed, non-closed enquiries (must claim first before moving to In Progress)
      // Assigned = claimed/assigned to the logged-in user & untouched (status === 'new', no visit/meeting/followup)
      // In Progress = claimed/assigned enquiries that have been touched (status !== 'new' or has visit/meeting/followup)
      const isInProgressEnq = (e: any) => {
        const st = String(e.status || 'new').toLowerCase();
        if (closedStatuses.has(st)) return false;
        return isClaimedOrAssigned(e) && !isUntouchedNew(e);
      };
      const openCount = enqItems.filter((e: any) => {
        const st = String(e.status || 'new').toLowerCase();
        return !closedStatuses.has(st) && !isClaimedOrAssigned(e);
      }).length;
      const assignedNewCount = enqItems.filter((e: any) => isClaimedOrAssigned(e) && isAssignedToMe(e) && isUntouchedNew(e)).length;
      const inProgCount = enqItems.filter(isInProgressEnq).length;
      setNewEnquiriesCount(assignedNewCount);
      setOpenClaimEnquiriesCount(openCount);
      setInProgressEnquiriesCount(inProgCount);

      // Keep counts for KPI summary tiles (strictly today's local date)
      const activeVisits = (visitsRes.items || []).filter(
        (v) =>
          v.status !== 'completed' &&
          v.status !== 'cancelled' &&
          (!v.scheduled_at || formatLocalDate(parseUtcDate(v.scheduled_at)) === todayStr)
      );
      setTodayVisits(activeVisits);

      const meetingItems = Array.isArray((meetingsRes as any)?.items)
        ? (meetingsRes as any).items
        : Array.isArray(meetingsRes)
          ? (meetingsRes as any)
          : [];
      const activeMeetings = meetingItems.filter((m: any) =>
        ['scheduled', 'rescheduled', 'meeting_followup'].includes(String(m.status || '').toLowerCase())
      );
      const todaysMeetings = activeMeetings.filter(
        (m: any) => m.scheduled_at && formatLocalDate(parseUtcDate(m.scheduled_at)) === todayStr
      );
      setTodayMeetingsCount(todaysMeetings.length);
      setOverdueMeetingsCount(
        activeMeetings.filter((m: any) => m.scheduled_at && parseUtcDate(m.scheduled_at).getTime() < Date.now()).length
      );

      // Split pending tasks into Today's Tasks and Previous Pending Tasks
      const pendingTasks = (tasksRes.items || []).filter((t) => {
        const st = String(t.status || '').trim().toLowerCase();
        return st !== 'completed' && st !== 'done' && st !== 'cancelled' && !t.completed_at;
      });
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

      const myClaimedEnqIds = new Set(
        enqItems
          .filter((e: any) => isAssignedToMe(e))
          .map((e: any) => String(e.enquiry_id || '').trim())
      );
      const pendingReminders = ((todayFollowupsRes as any)?.items || []).filter((f: any) => {
        const st = String(f.status || '').toLowerCase();
        if (st !== 'scheduled' && st !== 'due') return false;
        if (f.completed_at) return false;
        if (currentUserId) {
          const resp = String(f.responsible_employee || '').trim();
          const creator = String(f.created_by || '').trim();
          if (resp !== currentUserId && creator !== currentUserId) return false;
        }
        const isPropFu =
          String(f.entity_type || '').toLowerCase() === 'property' ||
          Boolean(f.property_id) ||
          String(f.enquiry_id || '').toUpperCase().startsWith('PROP') ||
          String(f.customer_id || '').toUpperCase().startsWith('OWNER-');
        if (!isSuperOrAdmin) {
          if (isPropFu) return false;
          const eid = String(f.enquiry_id || '').trim();
          if (eid && !myClaimedEnqIds.has(eid)) return false;
        }
        if (!f.scheduled_at) return false;
        const schedDate = parseUtcDate(f.scheduled_at);
        if (f.created_at) {
          const createdDate = parseUtcDate(f.created_at);
          if (Math.abs(schedDate.getTime() - createdDate.getTime()) <= 30000) return false;
        }
        return true;
      });
      const nowMs = Date.now();
      const activeTodayFollowups = pendingReminders.filter((f: any) => {
        const schedDate = parseUtcDate(f.scheduled_at);
        return formatLocalDate(schedDate) === todayStr && schedDate.getTime() >= nowMs;
      });
      const activeOverdueFollowups = pendingReminders.filter((f: any) => {
        const schedDate = parseUtcDate(f.scheduled_at);
        return schedDate.getTime() < nowMs;
      });
      setTodayFollowups(activeTodayFollowups);
      setOverdueFollowups(activeOverdueFollowups);

      // Schedule local notification reminders once per session (deduplicated by notifications.ts)
      if (!hasScheduledInitialRemindersRef.current) {
        hasScheduledInitialRemindersRef.current = true;
        activeVisits.forEach((v) => {
          scheduleActivityReminder('visit', v.visit_id, v.customer_name, v.scheduled_at, v.property_society);
        });
        activeTodayFollowups.forEach((f: any) => {
          scheduleActivityReminder('followup', f.followup_id || f.id, f.customer_name || 'Follow-up', f.scheduled_at, f.customer_phone);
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
    }, 5000);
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
        {/* Motivating Hero Banner */}
        {(() => {
          const hr = new Date().getHours();
          const greeting =
            hr < 5
              ? 'Good night'
              : hr < 12
                ? 'Good morning'
                : hr < 17
                  ? 'Good afternoon'
                  : hr < 21
                    ? 'Good evening'
                    : 'Good night';
          const quotes = [
            'Every follow-up brings you closer to a closed deal.',
            'Stay consistent today — great results follow.',
            'One great visit can turn a lead into a lifelong client.',
            'Focus on today’s priorities and keep momentum strong.',
            'Small steps every day build big success.',
          ];
          const dailyLine = quotes[new Date().getDate() % quotes.length];
          return (
            <FadeSlideIn delay={0} distance={10}>
              <View
                style={{
                  backgroundColor: '#1E3A8A',
                  borderRadius: 16,
                  padding: 15,
                  marginBottom: 12,
                }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#BFDBFE' }}>
                    {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: '2-digit', month: 'short' })}
                  </Text>
                </View>
                <Text style={{ fontSize: 19, fontWeight: '800', color: '#FFFFFF' }} numberOfLines={1}>
                  {greeting}, {String(userName || 'Agent').toUpperCase()}
                </Text>
                <Text style={{ fontSize: 12.5, color: '#DBEAFE', marginTop: 4, lineHeight: 17 }}>
                  {dailyLine}
                </Text>
              </View>
            </FadeSlideIn>
          );
        })()}

        {/* Compact Live KPI Grid */}
        <FadeSlideIn delay={60} distance={12}>
          {!isFieldSales ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10, marginBottom: 16 }}>
              {/* 1. Enquiries (New + In Progress) */}
              <TouchableOpacity
                style={{ width: '48.5%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'space-between', minHeight: 108 }}
                onPress={() => onNavigateTab('Enquiries')}
                activeOpacity={0.82}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="people" size={15} color="#1D4ED8" />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Enquiries</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                </View>
                <View style={{ flexDirection: 'row', gap: 4, marginTop: 10 }}>
                  <View style={{ flex: 1, backgroundColor: '#EFF6FF', borderRadius: 9, paddingVertical: 6, paddingHorizontal: 2, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#1D4ED8' }}>{openClaimEnquiriesCount}</Text>
                    <Text style={{ fontSize: 8.5, fontWeight: '700', color: '#1E40AF', marginTop: 1 }} numberOfLines={1}>New</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#F0FDFA', borderRadius: 9, paddingVertical: 6, paddingHorizontal: 2, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F766E' }}>{newEnquiriesCount}</Text>
                    <Text style={{ fontSize: 8.5, fontWeight: '700', color: '#115E59', marginTop: 1 }} numberOfLines={1}>Assigned</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#FFFBEB', borderRadius: 9, paddingVertical: 6, paddingHorizontal: 2, alignItems: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#D97706' }}>{inProgressEnquiriesCount}</Text>
                    <Text style={{ fontSize: 8.5, fontWeight: '700', color: '#92400E', marginTop: 1 }} numberOfLines={1}>In Prog</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* 2. Properties (Available / Total Internal) */}
              <TouchableOpacity
                style={{ width: '48.5%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'space-between', minHeight: 108 }}
                onPress={() => onNavigateTab('Inventory')}
                activeOpacity={0.82}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="business" size={15} color="#4338CA" />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Properties</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                </View>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
                  <View style={{ flex: 1, backgroundColor: '#ECFDF5', borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center' }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#059669' }}>{availableProps}</Text>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#065F46', marginTop: 1 }}>Available</Text>
                  </View>
                  <View style={{ flex: 1, backgroundColor: '#EEF2FF', borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, alignItems: 'center' }}>
                    <Text style={{ fontSize: 16, fontWeight: '800', color: '#4338CA' }}>{totalProps}</Text>
                    <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#3730A3', marginTop: 1 }}>Total</Text>
                  </View>
                </View>
              </TouchableOpacity>

              {/* 3. Today's Visits */}
              <TouchableOpacity
                style={{ width: '48.5%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'space-between', minHeight: 102 }}
                onPress={() => onNavigateTab('Visits', 'today')}
                activeOpacity={0.82}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="calendar" size={15} color="#059669" />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Visits</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                </View>
                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: '#059669' }}>{todayVisits.length}</Text>
                  <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#64748B', marginTop: 2 }}>Today&apos;s Visits</Text>
                </View>
              </TouchableOpacity>

              {/* 4. Today's Meetings */}
              <TouchableOpacity
                style={{ width: '48.5%', backgroundColor: '#FFFFFF', borderRadius: 16, padding: 13, borderWidth: 1, borderColor: '#E2E8F0', justifyContent: 'space-between', minHeight: 102 }}
                onPress={() => (onOpenMeetings ? onOpenMeetings() : onNavigateTab('More', 'MEETINGS'))}
                activeOpacity={0.82}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: overdueMeetingsCount > 0 ? '#FEF2F2' : '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="briefcase" size={15} color={overdueMeetingsCount > 0 ? '#DC2626' : '#1D4ED8'} />
                    </View>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>Meetings</Text>
                  </View>
                  {overdueMeetingsCount > 0 ? (
                    <View style={{ backgroundColor: '#FEE2E2', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999 }}>
                      <Text style={{ fontSize: 9.5, fontWeight: '700', color: '#DC2626' }}>{overdueMeetingsCount} due</Text>
                    </View>
                  ) : (
                    <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                  )}
                </View>
                <View style={{ marginTop: 8 }}>
                  <Text style={{ fontSize: 22, fontWeight: '800', color: overdueMeetingsCount > 0 ? '#DC2626' : '#1D4ED8' }}>{todayMeetingsCount}</Text>
                  <Text style={{ fontSize: 10.5, fontWeight: '600', color: '#64748B', marginTop: 2 }}>Today&apos;s Meetings</Text>
                </View>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14 }}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' }}
                onPress={() => onNavigateTab('Visits', 'claim')}
                activeOpacity={0.82}
              >
                <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#FFFBEB', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                  <Ionicons name="hand-left" size={15} color="#D97706" />
                </View>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#D97706' }}>{fieldOpenPoolCount}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginTop: 1 }}>Open Pool</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' }}
                onPress={() => onNavigateTab('Visits', 'today')}
                activeOpacity={0.82}
              >
                <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                  <Ionicons name="calendar" size={15} color="#1D4ED8" />
                </View>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#1D4ED8' }}>{todayVisits.length}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginTop: 1 }}>Today&apos;s Visits</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12, borderWidth: 1, borderColor: '#E2E8F0' }}
                onPress={() => onNavigateTab('Visits', 'completed')}
                activeOpacity={0.82}
              >
                <View style={{ width: 28, height: 28, borderRadius: 9, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }}>
                  <Ionicons name="checkmark-done" size={15} color="#059669" />
                </View>
                <Text style={{ fontSize: 20, fontWeight: '800', color: '#059669' }}>{fieldCompletedCount}</Text>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#64748B', marginTop: 1 }}>Completed</Text>
              </TouchableOpacity>
            </View>
          )}
        </FadeSlideIn>

        {/* Overdue Follow-up Reminders (Shown ONLY when overdue follow-ups exist) */}
        {overdueFollowups.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' }} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Overdue Follow-ups</Text>
              </View>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#FECACA', overflow: 'hidden' }}>
              {overdueFollowups.map((fu: any, idx: number) => {
                const rawPropId = fu.property_id || (String(fu.enquiry_id || '').toUpperCase().startsWith('PROP') ? fu.enquiry_id : '') || (String(fu.customer_id || '').toUpperCase().startsWith('OWNER-') ? String(fu.customer_id).replace(/^OWNER-/i, '') : '');
                const isPropFollowup = Boolean(rawPropId);
                return (
                  <TouchableOpacity
                    key={fu.followup_id || fu.id || idx}
                    onPress={() => {
                      if (isPropFollowup && rawPropId) {
                        if (onOpenProperty) onOpenProperty(String(rawPropId), 'followups');
                        else onNavigateTab('Inventory');
                      } else if (fu.enquiry_id || fu.customer_id) {
                        if (onOpenEnquiry) onOpenEnquiry(String(fu.enquiry_id || fu.customer_id), 'notes');
                        else onNavigateTab('Enquiries');
                      }
                    }}
                    style={{
                      padding: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      borderBottomWidth: idx < overdueFollowups.length - 1 ? 1 : 0,
                      borderBottomColor: '#FEE2E2',
                    }}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: '#DC2626' }}>
                          {isPropFollowup ? `Inventory #${rawPropId}` : `Enquiry #${fu.enquiry_id || fu.customer_id}`}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#991B1B' }}>
                          • {formatDateTime(fu.scheduled_at)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A', marginTop: 2 }} numberOfLines={1}>
                        {fu.customer_name || (isPropFollowup ? 'Property Owner' : 'Client')}
                      </Text>
                      {fu.notes ? (
                        <Text style={{ fontSize: 12, color: '#475569', marginTop: 2 }} numberOfLines={2}>
                          {fu.notes}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Today's Follow-up Reminders (Shown ONLY when follow-ups are due today) */}
        {todayFollowups.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#7C3AED' }} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Today&apos;s Follow-ups</Text>
              </View>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
              {todayFollowups.map((fu: any, idx: number) => {
                const rawPropId = fu.property_id || (String(fu.enquiry_id || '').toUpperCase().startsWith('PROP') ? fu.enquiry_id : '') || (String(fu.customer_id || '').toUpperCase().startsWith('OWNER-') ? String(fu.customer_id).replace(/^OWNER-/i, '') : '');
                const isPropFollowup = Boolean(rawPropId);
                return (
                  <TouchableOpacity
                    key={fu.followup_id || fu.id || idx}
                    onPress={() => {
                      if (isPropFollowup && rawPropId) {
                        if (onOpenProperty) onOpenProperty(String(rawPropId), 'followups');
                        else onNavigateTab('Inventory');
                      } else if (fu.enquiry_id || fu.customer_id) {
                        if (onOpenEnquiry) onOpenEnquiry(String(fu.enquiry_id || fu.customer_id), 'notes');
                        else onNavigateTab('Enquiries');
                      }
                    }}
                    style={{
                      padding: 14,
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      borderBottomWidth: idx < todayFollowups.length - 1 ? 1 : 0,
                      borderBottomColor: '#E2E8F0',
                    }}
                    activeOpacity={0.75}
                  >
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={{ fontSize: 11, fontWeight: '700', color: isPropFollowup ? '#059669' : '#7C3AED' }}>
                          {isPropFollowup ? `Inventory #${rawPropId}` : `Enquiry #${fu.enquiry_id || fu.customer_id}`}
                        </Text>
                        <Text style={{ fontSize: 11, color: '#64748B' }}>
                          • {formatTime(fu.scheduled_at)}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A', marginTop: 2 }} numberOfLines={1}>
                        {fu.customer_name || (isPropFollowup ? 'Property Owner' : 'Client')}
                      </Text>
                      {fu.notes ? (
                        <Text style={{ fontSize: 12, color: '#475569', marginTop: 2 }} numberOfLines={2}>
                          {fu.notes}
                        </Text>
                      ) : null}
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
        )}

        {/* Overdue Tasks (Stitch Hairline-Divided Container) */}
        {previousPendingTasks.length > 0 && (
          <View style={{ marginBottom: 18 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: '#DC2626' }} />
                <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Overdue Tasks</Text>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '700', color: '#DC2626' }}>{previousPendingTasks.length}</Text>
            </View>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
              {previousPendingTasks.map((task, idx) => (
                <TouchableOpacity
                  key={task.task_id || task.id}
                  onPress={() => (onOpenTasks ? onOpenTasks(task.task_id || task.id, task) : onNavigateTab('More'))}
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
                  <Text style={{ fontSize: 13, color: '#64748B' }}>No visits scheduled right now.</Text>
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
            <Text style={{ fontSize: 15, fontWeight: '700', color: '#0F172A' }}>Today&apos;s Tasks</Text>
            <TouchableOpacity onPress={() => (onOpenTasks ? onOpenTasks() : onNavigateTab('More'))}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#2563EB' }}>{todayTasks.length} items · View all →</Text>
            </TouchableOpacity>
          </View>
          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
            {todayTasks.length === 0 ? (
              <View style={{ padding: 18, alignItems: 'center' }}>
                <Text style={{ fontSize: 13, color: '#64748B' }}>No tasks scheduled for today.</Text>
              </View>
            ) : (
              todayTasks.map((task, idx) => (
                <TouchableOpacity
                  key={task.task_id || task.id}
                  onPress={() => (onOpenTasks ? onOpenTasks(task.task_id || task.id, task) : onNavigateTab('More'))}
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

      <ToastHost />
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
    paddingBottom: 105,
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
