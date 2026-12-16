import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Modal as RNModal,
  Linking,
  Alert,
  RefreshControl,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import {
  mobileApi,
  MobileNotification,
  MobileTask,
  MobileAnnouncement,
  MobileVisit,
} from '../services/api';

export interface NotificationModalProps {
  visible: boolean;
  onClose: () => void;
  onOpenTasksScreen?: (taskId?: string) => void;
  onOpenEnquiries?: (enquiryId?: string) => void;
  onOpenCustomer?: (customerId: string) => void;
  onOpenProperty?: (propertyId: string) => void;
  onOpenSchedule?: (subTab?: string) => void;
  onOpenMeetings?: () => void;
  onOpenFollowUps?: () => void;
  onUpdateUnreadCount?: (newCount: number) => void;
}

type FilterTab = 'ALL' | 'ANNOUNCEMENTS';

export const NotificationModal: React.FC<NotificationModalProps> = ({
  visible,
  onClose,
  onOpenTasksScreen,
  onOpenEnquiries,
  onOpenCustomer,
  onOpenProperty,
  onOpenSchedule,
  onOpenMeetings,
  onOpenFollowUps,
  onUpdateUnreadCount,
}) => {
  const [activeFilter, setActiveFilter] = useState<FilterTab>('ALL');
  const [notifications, setNotifications] = useState<MobileNotification[]>([]);
  const [tasks, setTasks] = useState<MobileTask[]>([]);
  const [announcements, setAnnouncements] = useState<MobileAnnouncement[]>([]);
  const [todayVisits, setTodayVisits] = useState<MobileVisit[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Local interaction states
  const [acknowledgedTaskIds, setAcknowledgedTaskIds] = useState<string[]>([]);

  const loadData = async () => {
    try {
      const [notifsRes, noticesRes] = await Promise.all([
        mobileApi.getNotifications(true).catch(() => ({ items: [], total: 0, unread_count: 0 })),
        mobileApi.getAnnouncements().catch(() => []),
      ]);
      const notifItems = (notifsRes.items || []).filter(
        (n) => n.entity_type !== 'announcement' && n.notification_type !== 'announcement'
      );
      setNotifications(notifItems);
      setTasks([]);
      const activeNotices = noticesRes || [];
      setAnnouncements(activeNotices);
      setTodayVisits([]);

      const unreadCount = notifItems.filter((n) => !n.is_read).length + activeNotices.length;
      onUpdateUnreadCount?.(unreadCount);
    } catch {
      // offline fallback
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (visible) {
      setLoading(true);
      loadData();
    }
  }, [visible]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleAcknowledgeTask = async (taskId: string) => {
    try {
      await mobileApi.acknowledgeTask(taskId);
      setAcknowledgedTaskIds((prev) => [...prev, taskId]);
      Alert.alert('Task Accepted', `Task #${taskId} is now in progress.`);
    } catch (err: any) {
      Alert.alert('Notice', err.message || 'Could not update task.');
    }
  };

  const handleCallClient = (phone?: string) => {
    if (!phone) {
      Alert.alert('Notice', 'No phone number available for this client.');
      return;
    }
    Linking.openURL(`tel:${phone}`).catch(() => {
      Alert.alert('Notice', 'Phone dialer could not be opened on this device.');
    });
  };

  const handleNavigate = (query?: string) => {
    if (!query) {
      Alert.alert('Notice', 'No address available for navigation.');
      return;
    }
    Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(query)}`).catch(() => {
      Alert.alert('Notice', 'Navigation maps could not be opened.');
    });
  };

  const handleMarkNotifRead = async (item: MobileNotification) => {
    try {
      // 1. Optimistic update
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      const remainingUnread = notifications.filter((n) => !n.is_read && n.id !== item.id).length;
      onUpdateUnreadCount?.(remainingUnread);

      // 2. Persist to MongoDB backend
      await mobileApi.markNotificationRead(item.id);

      // 3. Navigation to target item (check explicit entity_type/notification_type before text hints)
      onClose();
      const entity = String(item.entity_type || '').toLowerCase().trim();
      const notifType = String(item.notification_type || '').toLowerCase().trim();
      const cleanId = String(item.entity_id || '').trim();
      const textHint = `${item.title || ''} ${item.body || ''}`.toLowerCase();

      if (entity === 'meeting' || notifType.includes('meeting')) {
        onOpenMeetings?.();
      } else if (entity === 'followup' || notifType.includes('followup')) {
        if (onOpenFollowUps) onOpenFollowUps();
        else onOpenSchedule?.('followups');
      } else if (entity === 'task' || entity === 'directive' || entity === 'announcement' || notifType.includes('task') || notifType.includes('announcement')) {
        onOpenTasksScreen?.(entity === 'task' || entity === 'directive' ? cleanId || undefined : undefined);
      } else if (entity === 'visit' || notifType.includes('visit')) {
        onOpenSchedule?.(notifType.includes('claim') ? 'claim' : 'today');
      } else if (entity === 'property' || notifType.includes('property')) {
        onOpenProperty?.(cleanId);
      } else if (entity === 'customer' || entity === 'client' || notifType.includes('customer') || notifType.includes('client')) {
        if (onOpenCustomer && cleanId) onOpenCustomer(cleanId);
        else onOpenEnquiries?.();
      } else if (entity === 'enquiry' || entity === 'lead' || entity === 'deal' || notifType.includes('lead') || notifType.includes('enquiry') || notifType.includes('deal')) {
        onOpenEnquiries?.(cleanId);
      } else if (textHint.includes('meeting')) {
        onOpenMeetings?.();
      } else if (textHint.includes('callback') || textHint.includes('follow-up') || textHint.includes('followup')) {
        if (onOpenFollowUps) onOpenFollowUps();
        else onOpenSchedule?.('followups');
      } else if (textHint.includes('visit') || textHint.includes('showing')) {
        onOpenSchedule?.('today');
      } else if (textHint.includes('property') || textHint.includes('unit')) {
        onOpenProperty?.(cleanId);
      } else if (textHint.includes('enquiry') || textHint.includes('lead') || textHint.includes('deal')) {
        onOpenEnquiries?.(cleanId);
      } else {
        onOpenTasksScreen?.();
      }
    } catch {
      // offline fallback
    }
  };

  const handleClearAll = async () => {
    try {
      // 1. Immediately remove all notifications and broadcasts from the tab
      setNotifications([]);
      setAnnouncements([]);
      // 2. Immediately clear the red dot badge in App.tsx
      onUpdateUnreadCount?.(0);
      // 3. Persist to backend database
      await Promise.all([
        mobileApi.markAllNotificationsRead(),
        mobileApi.dismissAllAnnouncements(),
      ]);
    } catch (err) {
      console.warn('Could not mark all notifications read:', err);
    }
  };

  // Count active unread items
  const unreadNotifsCount = notifications.filter((n) => !n.is_read).length;
  const activeAlertsCount = unreadNotifsCount + todayVisits.filter((v) => v.status === 'scheduled').length;

  return (
    <RNModal
      visible={visible}
      animationType="slide"
      transparent={true}
      onRequestClose={onClose}
    >
      <View style={styles.modalOverlay}>
        <SafeAreaView style={styles.modalSheetContainer}>
          {/* Top Drag Handle */}
          <View style={styles.dragHandleBar} />

          {/* Modal Header */}
          <View style={styles.modalHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={styles.headerIconCircle}>
                <Ionicons name="notifications" size={18} color="#FFFFFF" />
              </View>
              <View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Text style={styles.headerTitle}>Notifications</Text>
                  {unreadNotifsCount > 0 && (
                    <View style={styles.countBadge}>
                      <Text style={styles.countBadgeText}>{unreadNotifsCount} New</Text>
                    </View>
                  )}
                </View>
                <Text style={styles.headerSubtitle}>Updates on leads, client visits & assigned tasks</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              {(notifications.length > 0 || announcements.length > 0) && (
                <TouchableOpacity onPress={handleClearAll} style={styles.clearBtn} activeOpacity={0.88}>
                  <Text style={styles.clearBtnText}>Mark all read</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity onPress={onClose} style={styles.closeBtn} activeOpacity={0.88}>
                <Ionicons name="close" size={20} color="#1F2937" />
              </TouchableOpacity>
            </View>
          </View>

          {/* Category Filter Pills */}
          <View style={styles.filterPillsRow}>
            <TouchableOpacity
              style={[styles.filterPill, activeFilter === 'ALL' && styles.filterPillActive]}
              onPress={() => setActiveFilter('ALL')}
            >
              <Text style={[styles.filterPillText, activeFilter === 'ALL' && styles.filterPillTextActive]}>
                All
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterPill, activeFilter === 'ANNOUNCEMENTS' && styles.filterPillActive]}
              onPress={() => setActiveFilter('ANNOUNCEMENTS')}
            >
              <Ionicons
                name="megaphone"
                size={12}
                color={activeFilter === 'ANNOUNCEMENTS' ? '#1D4ED8' : '#6B7280'}
              />
              <Text style={[styles.filterPillText, activeFilter === 'ANNOUNCEMENTS' && styles.filterPillTextActive]}>
                Announcements
              </Text>
            </TouchableOpacity>
          </View>

          {/* Scrollable Alerts List */}
          <ScrollView
            style={styles.alertsScrollView}
            contentContainerStyle={styles.alertsScrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          >
            {loading ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="small" color="#1D4ED8" />
                <Text style={styles.loadingText}>Fetching live notifications...</Text>
              </View>
            ) : (
              <>
                {/* 1. REAL BRANCH ANNOUNCEMENTS */}
                {(activeFilter === 'ALL' || activeFilter === 'ANNOUNCEMENTS') &&
                  announcements.map((a) => (
                    <TouchableOpacity
                      key={a.id}
                      style={styles.alertCard}
                      activeOpacity={0.88}
                      onPress={() => {
                        setAnnouncements((prev) => prev.filter((item) => item.id !== a.id));
                        onUpdateUnreadCount?.(unreadNotifsCount + Math.max(0, announcements.length - 1));
                        mobileApi.dismissAnnouncement(a.id).catch(() => {});
                        onClose();
                        onOpenTasksScreen?.();
                      }}
                    >
                      <View style={styles.cardHeader}>
                        <View style={[styles.cardTypeIcon, { backgroundColor: '#F3E8FF' }]}>
                          <Ionicons name="megaphone" size={14} color="#7C3AED" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.cardCategory}>OFFICE ANNOUNCEMENT</Text>
                            <Text style={styles.cardDot}>•</Text>
                            <Text style={styles.cardTime}>
                              {a.created_at ? new Date(a.created_at).toLocaleDateString([], { month: 'short', day: 'numeric' }) : 'Recent'}
                            </Text>
                          </View>
                          <Text style={styles.cardTitle}>{a.title}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                      </View>
                      <Text style={styles.cardBody}>{a.body}</Text>
                    </TouchableOpacity>
                  ))}

                {/* 4. REAL SERVER NOTIFICATIONS */}
                {notifications
                  .filter((n) => {
                    if (activeFilter === 'ALL') return true;
                    if (activeFilter === 'ANNOUNCEMENTS' && n.notification_type?.includes('announcement')) return true;
                    return false;
                  })
                  .map((item) => (
                    <TouchableOpacity
                      key={item.id}
                      style={[styles.alertCard, !item.is_read && styles.alertCardUnread]}
                      onPress={() => handleMarkNotifRead(item)}
                      activeOpacity={0.88}
                    >
                      <View style={styles.cardHeader}>
                        <View style={[styles.cardTypeIcon, { backgroundColor: '#EFF6FF' }]}>
                          <Ionicons name="notifications" size={14} color="#1D4ED8" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={styles.cardCategory}>
                              {item.notification_type.toUpperCase()}
                            </Text>
                            <Text style={styles.cardDot}>•</Text>
                            <Text style={styles.cardTime}>
                              {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </Text>
                          </View>
                          <Text style={styles.cardTitle}>{item.title}</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={14} color="#94A3B8" />
                      </View>
                      <Text style={styles.cardBody}>{item.body}</Text>
                    </TouchableOpacity>
                  ))}

                {/* EMPTY STATE */}
                {unreadNotifsCount === 0 && announcements.length === 0 && tasks.length === 0 && (
                  <View style={styles.emptyContainer}>
                    <Ionicons name="checkmark-circle-outline" size={48} color="#9CA3AF" />
                    <Text style={styles.emptyTitle}>You're all caught up!</Text>
                    <Text style={styles.emptySubtitle}>
                      No unread notifications or pending action items.
                    </Text>
                  </View>
                )}
              </>
            )}
          </ScrollView>
        </SafeAreaView>
      </View>
    </RNModal>
  );
};

const styles = StyleSheet.create({
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'flex-end',
  },
  modalSheetContainer: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: '#E2E8F0',
    maxHeight: '92%',
    minHeight: '65%',
    shadowColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  dragHandleBar: {
    width: 36,
    height: 4,
    backgroundColor: '#CBD5E1',
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 8,
    marginBottom: 6,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#FFFFFF',
  },
  headerIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#0F172A',
  },
  headerSubtitle: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  countBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  countBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  clearBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  closeBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterPillsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 8,
  },
  filterPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#F1F5F9',
  },
  filterPillActive: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#1D4ED8',
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  filterPillTextActive: {
    color: '#1D4ED8',
    fontWeight: '800',
  },
  alertsScrollView: {
    flex: 1,
  },
  alertsScrollContent: {
    padding: 16,
    gap: 12,
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 13,
    color: '#64748B',
  },
  alertCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  alertCardPriority: {
    borderColor: '#FECACA',
    backgroundColor: '#FFFDFD',
  },
  alertCardUnread: {
    borderLeftWidth: 4,
    borderLeftColor: '#1D4ED8',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 8,
  },
  cardTypeIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardCategory: {
    fontSize: 10,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
  },
  cardDot: {
    fontSize: 10,
    color: '#94A3B8',
  },
  cardTime: {
    fontSize: 11,
    color: '#64748B',
  },
  priorityBadge: {
    backgroundColor: '#FEE2E2',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 4,
    marginLeft: 'auto',
  },
  priorityBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#DC2626',
    letterSpacing: 0.5,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  cardBody: {
    fontSize: 13,
    color: '#475569',
    lineHeight: 18,
    marginBottom: 10,
  },
  slaTimerBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 10,
  },
  slaTimerText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#DC2626',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  primaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  primaryActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  secondaryActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  secondaryActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  callActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#D1FAE5',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  callActionBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#065F46',
  },
  iconOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconOutlineBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  acknowledgedNoticeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
  },
  acknowledgedNoticeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#16A34A',
  },
  emptyContainer: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    maxWidth: 240,
  },
  systemPushNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    marginTop: 8,
    marginBottom: 16,
  },
  systemPushText: {
    flex: 1,
    fontSize: 11,
    color: '#64748B',
    lineHeight: 15,
  },
});
