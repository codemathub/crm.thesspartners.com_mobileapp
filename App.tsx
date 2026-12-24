import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  SafeAreaView,
  TouchableOpacity,
  Modal,
  Platform,
  Image,
  BackHandler,
  PanResponder,
  StatusBar as RNStatusBar,
  Animated,
  Alert,
  Pressable,
  ScrollView,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

const ANDROID_STATUSBAR_HEIGHT = Platform.OS === 'android'
  ? Math.max(RNStatusBar.currentHeight || 0, (Constants as any)?.statusBarHeight || 0, 38)
  : 0;
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from './src/theme/tokens';
import { subscribeToast } from './src/utils/toast';
import { runTopBackHandler } from './src/utils/backStack';
import { isRootTabSwipeLocked } from './src/utils/useTabSwipe';
import { FadeSlideIn } from './src/components/FadeSlideIn';
import { LoginScreen } from './src/screens/LoginScreen';
import { ForcePasswordScreen } from './src/screens/ForcePasswordScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { InventoryScreen } from './src/screens/InventoryScreen';
import { EnquiriesScreen } from './src/screens/EnquiriesScreen';
import { VisitsScreen } from './src/screens/VisitsScreen';
import { TasksScreen } from './src/screens/TasksScreen';
import { MoreScreen } from './src/screens/MoreScreen';
import { MeetingsScreen } from './src/screens/MeetingsScreen';
import { SearchModal } from './src/components/SearchModal';
import { NotificationModal } from './src/components/NotificationModal';
import {
  registerForPushNotificationsAsync,
  ensureNotificationChannelAsync,
  displayLocalNotification,
  setNotificationResponseHandler,
  cleanUpLegacyRemindersAsync,
} from './src/services/notifications';
import { mobileApi, onDataMutated, setSessionExpiredHandler } from './src/services/api';
import { clearBiometricSession } from './src/services/biometrics';

export type TabType = 'Home' | 'Inventory' | 'Enquiries' | 'Schedule' | 'Visits' | 'Meetings' | 'More';

// Global notification deduplication cache across screen transitions
const globalSeenNotifIds = new Set<string>();
let globalInitialSyncDone = false;

const FloatingNavTab: React.FC<{
  label: string;
  active: boolean;
  icon: any;
  activeIcon?: any;
  onPress: () => void;
}> = ({ label, active, icon, activeIcon, onPress }) => (
  <TouchableOpacity
    style={styles.navItem}
    onPress={onPress}
    activeOpacity={0.85}
    accessibilityRole="tab"
    accessibilityState={{ selected: active }}
  >
    <View style={active ? styles.navActiveSquircle : styles.navInactiveWrap}>
      <Ionicons
        name={active ? (activeIcon || icon) : icon}
        size={active ? 22 : 21}
        color={active ? '#FFFFFF' : '#334155'}
      />
      <Text style={[styles.navLabel, active && styles.navLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  </TouchableOpacity>
);

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<TabType>('Home');
  const [visitsInitialTab, setVisitsInitialTab] = useState<'today' | 'followups' | 'claim' | 'all' | 'history'>('today');
  const [searchModalVisible, setSearchModalVisible] = useState(false);
  const [notifModalVisible, setNotifModalVisible] = useState(false);
  const [tasksModalVisible, setTasksModalVisible] = useState(false);
  const [meetingsModalVisible, setMeetingsModalVisible] = useState(false);
  const [profileModalVisible, setProfileModalVisible] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const drawerSlideAnim = React.useRef(new Animated.Value(300)).current;

  useEffect(() => {
    if (moreMenuOpen) {
      drawerSlideAnim.setValue(300);
      Animated.timing(drawerSlideAnim, {
        toValue: 0,
        duration: 220,
        useNativeDriver: true,
      }).start();
    }
  }, [moreMenuOpen, drawerSlideAnim]);

  const closeBurgerDrawer = (afterClose?: () => void) => {
    Animated.timing(drawerSlideAnim, {
      toValue: 300,
      duration: 180,
      useNativeDriver: true,
    }).start(() => {
      setMoreMenuOpen(false);
      if (afterClose) afterClose();
    });
  };
  const [inventoryAction, setInventoryAction] = useState<string | null>(null);
  const [enquiryAction, setEnquiryAction] = useState<string | null>(null);
  const [visitAction, setVisitAction] = useState<string | null>(null);
  const [targetPropertyId, setTargetPropertyId] = useState<string | null>(null);
  const [targetCustomerId, setTargetCustomerId] = useState<string | null>(null);
  const [targetEnquiryId, setTargetEnquiryId] = useState<string | null>(null);
  const [targetVisitEnquiryId, setTargetVisitEnquiryId] = useState<string | null>(null);
  const [targetVisitPropertyId, setTargetVisitPropertyId] = useState<string | null>(null);
  const [targetVisitId, setTargetVisitId] = useState<string | null>(null);
  const [targetTaskId, setTargetTaskId] = useState<string | null>(null);
  const [targetTaskObj, setTargetTaskObj] = useState<any | null>(null);

  // Live Notification Synchronization & Heads-up Pop-up
  const [unreadNotifCount, setUnreadNotifCount] = useState(0);
  const [inAppToast, setInAppToast] = useState<{
    id: string;
    title: string;
    body: string;
    entity_type?: string;
    entity_id?: string;
    notification_type?: string;
    toastType?: 'success' | 'error' | 'info';
  } | null>(null);

  useEffect(() => {
    let timer: any;
    const unsub = subscribeToast((t) => {
      setInAppToast({
        id: `local-${t.id}`,
        title: t.title,
        body: t.body || '',
        toastType: t.type || 'info',
      });
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setInAppToast(null), 3200);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);
  const [pinnedAnnouncement, setPinnedAnnouncement] = useState<{
    id: string;
    title: string;
    body: string;
    created_by_name?: string;
  } | null>(null);
  const [dismissedAnnouncementIds, setDismissedAnnouncementIds] = useState<string[]>([]);
  const dismissedAnnouncementIdsRef = React.useRef<Set<string>>(new Set());

  const [moreInitialModal, setMoreInitialModal] = useState<string | null>(null);
  const [moreOverlayModal, setMoreOverlayModal] = useState<string | null>(null);

  const handleNavigateTab = (tab: TabType, subTab?: string) => {
    const target = (tab === 'Visits' || tab === 'Schedule') ? 'Schedule' : tab;
    if (tab === 'More' && subTab) {
      setMoreOverlayModal(subTab);
      return;
    } else if (tab === 'Visits' || tab === 'Schedule') {
      if (subTab === 'followups' || subTab === 'callbacks') {
        setMoreInitialModal('FOLLOWUPS');
        setActiveTab('More');
        return;
      } else if (subTab === 'claim') {
        setVisitsInitialTab('claim');
      } else if (subTab === 'history') {
        setVisitsInitialTab('history');
      } else if (subTab === 'all') {
        setVisitsInitialTab('all');
      } else {
        setVisitsInitialTab('today');
      }
    }
    setActiveTab(target);
  };

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (runTopBackHandler()) {
        return true;
      }
      if (searchModalVisible) {
        setSearchModalVisible(false);
        return true;
      }
      if (notifModalVisible) {
        setNotifModalVisible(false);
        return true;
      }
      if (tasksModalVisible) {
        setTasksModalVisible(false);
        return true;
      }
      if (meetingsModalVisible) {
        setMeetingsModalVisible(false);
        return true;
      }
      if (profileModalVisible) {
        setProfileModalVisible(false);
        return true;
      }
      if (activeTab !== 'Home') {
        setActiveTab('Home');
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [activeTab, searchModalVisible, notifModalVisible, tasksModalVisible, meetingsModalVisible, profileModalVisible]);

  /**
   * Unified notification click navigator:
   * Directs user to the exact target screen, visit, client, property, or task
   */
  const navigateToNotificationTarget = React.useCallback(
    (payload: {
      entity_type?: string;
      entity_id?: string;
      notification_type?: string;
      type?: string;
      id?: string;
      phone?: string;
      location?: string;
      title?: string;
      body?: string;
    }) => {
      if (!payload || typeof payload !== 'object') return;
      try {
        // Dismiss any open popups or toasts
        setNotifModalVisible(false);
        setSearchModalVisible(false);
        setInAppToast(null);

        const rawEntity = String(payload.entity_type || payload.type || '').toLowerCase().trim();
        const rawNotifType = String(payload.notification_type || '').toLowerCase().trim();
        const cleanId = String(payload.entity_id || payload.id || '').trim();
        const textHint = `${payload.title || ''} ${payload.body || ''}`.toLowerCase();
        const isFieldExec = currentUser?.role === 'field_executive';

        // 0. Meetings
        if (rawEntity === 'meeting' || rawNotifType.includes('meeting')) {
          setMeetingsModalVisible(true);
          return;
        }

        // 0b. Tasks / Directives / Announcements (check before generic textHint)
        if (
          rawEntity === 'task' ||
          rawEntity === 'directive' ||
          rawEntity === 'announcement' ||
          rawNotifType.includes('task') ||
          rawNotifType.includes('announcement')
        ) {
          if (cleanId && (rawEntity === 'task' || rawEntity === 'directive')) {
            setTargetTaskId(cleanId);
          }
          setTasksModalVisible(true);
          return;
        }

        // 1. Visits / Follow-ups
        if (
          rawEntity === 'visit' ||
          rawEntity === 'followup' ||
          rawEntity === 'showing' ||
          rawNotifType.includes('visit') ||
          rawNotifType.includes('followup')
        ) {
          if (cleanId) setTargetVisitId(cleanId);
          if ((rawEntity === 'followup' || rawNotifType.includes('followup')) && !isFieldExec) {
            handleNavigateTab('More', 'FOLLOWUPS');
          } else if (rawNotifType.includes('claim')) {
            handleNavigateTab('Visits', 'claim');
          } else {
            handleNavigateTab('Visits', 'today');
          }
          return;
        }

        // 2. Property / Inventory Unit
        if (
          rawEntity === 'property' ||
          rawEntity === 'inventory' ||
          rawEntity === 'unit' ||
          rawNotifType.includes('property')
        ) {
          if (isFieldExec) {
            handleNavigateTab('Visits', 'today');
            return;
          }
          if (cleanId) setTargetPropertyId(cleanId);
          setActiveTab('Inventory');
          return;
        }

        // 3. Customer / Client Profile
        if (
          rawEntity === 'customer' ||
          rawEntity === 'client' ||
          rawEntity === 'profile' ||
          rawNotifType.includes('customer') ||
          rawNotifType.includes('client')
        ) {
          if (isFieldExec) {
            handleNavigateTab('Visits', 'today');
            return;
          }
          if (cleanId) setTargetCustomerId(cleanId);
          setActiveTab('Enquiries');
          return;
        }

        // 4. Enquiry / Lead / Deal
        if (
          rawEntity === 'enquiry' ||
          rawEntity === 'lead' ||
          rawEntity === 'deal' ||
          rawNotifType.includes('lead') ||
          rawNotifType.includes('enquiry') ||
          rawNotifType.includes('deal')
        ) {
          if (isFieldExec) {
            handleNavigateTab('Visits', 'today');
            return;
          }
          if (cleanId) setTargetEnquiryId(cleanId);
          setActiveTab('Enquiries');
          return;
        }

        // Fallback text-hint matching
        if (textHint.includes('meeting')) {
          setMeetingsModalVisible(true);
        } else if ((textHint.includes('callback') || textHint.includes('follow-up') || textHint.includes('followup')) && !isFieldExec) {
          handleNavigateTab('More', 'FOLLOWUPS');
        } else if (textHint.includes('visit') || textHint.includes('showing')) {
          handleNavigateTab('Visits', 'today');
        } else if ((textHint.includes('property') || textHint.includes('inventory') || textHint.includes('unit')) && !isFieldExec) {
          if (cleanId) setTargetPropertyId(cleanId);
          setActiveTab('Inventory');
        } else if ((textHint.includes('enquiry') || textHint.includes('lead') || textHint.includes('deal')) && !isFieldExec) {
          if (cleanId) setTargetEnquiryId(cleanId);
          setActiveTab('Enquiries');
        } else if (textHint.includes('task') || textHint.includes('directive') || textHint.includes('announcement')) {
          setTasksModalVisible(true);
        } else {
          setActiveTab('Home');
        }
      } catch (err) {
        console.warn('Notification navigation error:', err);
        setActiveTab('Home');
      }
    },
    []
  );

  // Native notification response listener (when tapping OS status bar / lockscreen banners)
  React.useEffect(() => {
    setNotificationResponseHandler((payload) => {
      navigateToNotificationTarget(payload);
    });

    // Check cold-start notification click
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (response) {
          const data = (response.notification.request.content.data || {}) as any;
          navigateToNotificationTarget({
            ...data,
            title: response.notification.request.content.title || undefined,
            body: response.notification.request.content.body || undefined,
          });
        }
      })
      .catch(() => { });

    return () => {
      setNotificationResponseHandler(null);
    };
  }, [navigateToNotificationTarget]);

  React.useEffect(() => {
    if (!isLoggedIn) return;

    ensureNotificationChannelAsync().catch(() => { });
    registerForPushNotificationsAsync().catch(() => { });

    const syncNotifications = async () => {
      try {
        const res = await mobileApi.getNotifications(true);
        const unreadItems = res.items || [];
        setUnreadNotifCount(unreadItems.length);
        if (unreadItems.length === 0) {
          setInAppToast(null);
        }

        if (!globalInitialSyncDone) {
          unreadItems.forEach((n) => {
            const notifId = String(n.id || (n as any)._id || '');
            if (notifId) globalSeenNotifIds.add(notifId);
          });
          globalInitialSyncDone = true;
          return;
        }

        const newItems = unreadItems.filter((n) => {
          const notifId = String(n.id || (n as any)._id || '');
          return notifId && !globalSeenNotifIds.has(notifId);
        });

        if (newItems.length > 0) {
          newItems.forEach((n) => {
            const notifId = String(n.id || (n as any)._id || '');
            if (notifId) globalSeenNotifIds.add(notifId);
          });

          // Pop up native phone notification bar alert & vibration (not in-app toast)
          const latest = newItems[0];
          await displayLocalNotification(latest.title, latest.body, {
            id: latest.id,
            entity_type: latest.entity_type,
            entity_id: latest.entity_id,
            notification_type: latest.notification_type,
            title: latest.title,
            body: latest.body,
          });
        }
      } catch {
        // silent on network error
      }
    };

    syncNotifications();
    const unsubMutation = onDataMutated(() => {
      syncNotifications();
    });
    const interval = setInterval(syncNotifications, 10000);
    return () => {
      unsubMutation();
      clearInterval(interval);
    };
  }, [isLoggedIn]);

  React.useEffect(() => {
    if (inAppToast) {
      const timer = setTimeout(() => {
        setInAppToast(null);
      }, 5000);
      return () => clearTimeout(timer);
    }
  }, [inAppToast]);

  const handleLoginSuccess = (user: any) => {
    setCurrentUser(user);
    setIsLoggedIn(true);
    setActiveTab('Home');
    registerForPushNotificationsAsync().catch((err) =>
      console.log('Push registration caught:', err)
    );
  };

  const handleLogout = React.useCallback(() => {
    mobileApi.unregisterPushToken().catch(() => { });
    cleanUpLegacyRemindersAsync().catch(() => { });
    clearBiometricSession().catch(() => { });
    globalSeenNotifIds.clear();
    globalInitialSyncDone = false;
    setUnreadNotifCount(0);
    setInAppToast(null);
    setCurrentUser(null);
    setIsLoggedIn(false);
  }, []);

  React.useEffect(() => {
    setSessionExpiredHandler(() => {
      handleLogout();
      setInAppToast({
        id: `session-expired-${Date.now()}`,
        title: 'Session Expired',
        body: 'Your session has expired. Please sign in again.',
        toastType: 'error',
      });
    });
    return () => setSessionExpiredHandler(null);
  }, [handleLogout]);

  // Instagram-style horizontal swipe between visible bottom-bar tabs
  const swipeStateRef = React.useRef<{
    role: string;
    activeTab: TabType;
    visitsInitialTab: string;
    blocked: boolean;
  }>({
    role: 'executive',
    activeTab: 'Home',
    visitsInitialTab: 'today',
    blocked: false,
  });
  swipeStateRef.current = {
    role: currentUser?.role || 'executive',
    activeTab,
    visitsInitialTab,
    blocked: searchModalVisible || notifModalVisible || tasksModalVisible || meetingsModalVisible || profileModalVisible,
  };

  const tabPanResponder = React.useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_evt, gesture) => {
        if (swipeStateRef.current.blocked || isRootTabSwipeLocked()) return false;
        return Math.abs(gesture.dx) > 48 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2.2;
      },
      onPanResponderRelease: (_evt, gesture) => {
        const { role, activeTab: curTab, visitsInitialTab: vTab, blocked } = swipeStateRef.current;
        if (blocked || isRootTabSwipeLocked()) return;
        if (Math.abs(gesture.dx) < 54 && Math.abs(gesture.vx) < 0.35) return;

        const tabs: { tab: TabType; sub?: 'today' | 'history' }[] =
          role === 'field_executive'
            ? [
              { tab: 'Schedule', sub: 'today' },
              { tab: 'Home' },
            ]
            : [
              { tab: 'Enquiries' },
              { tab: 'Home' },
              { tab: 'Inventory' },
            ];

        const curIdx = tabs.findIndex((t) => {
          if (t.sub) return (curTab === 'Schedule' || curTab === 'Visits') && vTab === t.sub;
          if (t.tab === 'Schedule') return curTab === 'Schedule' || curTab === 'Visits';
          return curTab === t.tab;
        });
        if (curIdx === -1) return;

        const nextIdx = gesture.dx < 0 ? curIdx + 1 : curIdx - 1;
        if (nextIdx < 0 || nextIdx >= tabs.length) return;
        const target = tabs[nextIdx];
        if (target.sub) setVisitsInitialTab(target.sub);
        setActiveTab(target.tab);
      },
    })
  ).current;

  const handleQuickAction = (action: string) => {
    switch (action) {
      case 'ADD_PROPERTY':
        setInventoryAction('ADD_PROPERTY');
        setActiveTab('Inventory');
        break;
      case 'ADD_ENQUIRY':
        setEnquiryAction('ADD_ENQUIRY');
        setActiveTab('Enquiries');
        break;
      case 'SCHEDULE_VISIT':
        setVisitAction('SCHEDULE_VISIT');
        setVisitsInitialTab('today');
        setActiveTab('Visits');
        break;
    }
  };

  const [isInitialLaunch, setIsInitialLaunch] = useState(true);

  if (!isLoggedIn) {
    return (
      <LoginScreen
        initialSplash={isInitialLaunch}
        onLoginSuccess={(user) => {
          setIsInitialLaunch(false);
          handleLoginSuccess(user);
        }}
      />
    );
  }

  if (currentUser?.must_change_password && currentUser?.role !== 'super_admin') {
    return (
      <ForcePasswordScreen
        user={currentUser}
        onPasswordUpdated={(updated) => {
          setCurrentUser(updated);
          setInAppToast({
            id: `pwd-${Date.now()}`,
            title: 'Password Saved',
            body: 'Your new password is ready to use.',
            toastType: 'success',
          });
        }}
        onSignOut={() => {
          mobileApi.logout();
          handleLogout();
        }}
      />
    );
  }

  const renderActiveScreen = () => {
    switch (activeTab) {
      case 'Home':
        return (
          <HomeScreen
            currentUser={currentUser}
            onNavigateTab={handleNavigateTab}
            onOpenQuickAction={handleQuickAction}
            onOpenTasks={(taskId?: string, taskObj?: any) => {
              if (taskId) setTargetTaskId(taskId);
              if (taskObj) setTargetTaskObj(taskObj);
              setTasksModalVisible(true);
            }}
            onOpenMeetings={() => setMeetingsModalVisible(true)}
          />
        );
      case 'Inventory':
        return (
          <InventoryScreen
            initialAction={inventoryAction || undefined}
            onActionHandled={() => setInventoryAction(null)}
            userRole={currentUser?.role}
            targetPropertyId={targetPropertyId || undefined}
            onClearTargetPropertyId={() => setTargetPropertyId(null)}
            onScheduleVisitForProperty={(propId) => {
              setTargetVisitEnquiryId(null);
              setTargetVisitPropertyId(propId);
              setVisitsInitialTab('today');
              setVisitAction('SCHEDULE_VISIT');
              setActiveTab('Visits');
            }}
          />
        );
      case 'Enquiries':
        return (
          <EnquiriesScreen
            initialAction={enquiryAction || undefined}
            onActionHandled={() => setEnquiryAction(null)}
            userRole={currentUser?.role}
            currentUserId={currentUser?.id || currentUser?._id}
            onOpenMeetings={() => setMeetingsModalVisible(true)}
            targetCustomerId={targetCustomerId || undefined}
            onClearTargetCustomerId={() => setTargetCustomerId(null)}
            targetEnquiryId={targetEnquiryId || undefined}
            onClearTargetEnquiryId={() => setTargetEnquiryId(null)}
            onSelectEnquiry={(enqId, propId) => {
              setTargetVisitEnquiryId(enqId);
              setTargetVisitPropertyId(propId || null);
              setVisitsInitialTab('today');
              setVisitAction('SCHEDULE_VISIT');
              setActiveTab('Visits');
            }}
          />
        );
      case 'Schedule':
      case 'Visits':
        return (
          <VisitsScreen
            userRole={currentUser?.role}
            currentUserId={currentUser?.id || currentUser?._id}
            initialTab={visitsInitialTab}
            initialAction={visitAction || undefined}
            onActionHandled={() => {
              setVisitAction(null);
              setTargetVisitEnquiryId(null);
              setTargetVisitPropertyId(null);
            }}
            initialEnquiryId={targetVisitEnquiryId || undefined}
            initialPropertyId={targetVisitPropertyId || undefined}
            initialVisitId={targetVisitId || undefined}
            onClearInitialVisitId={() => setTargetVisitId(null)}
          />
        );
      case 'Meetings':
        return <MeetingsScreen userRole={currentUser?.role} />;
      case 'More':
        return (
          <HomeScreen
            currentUser={currentUser}
            onNavigateTab={handleNavigateTab}
            onOpenQuickAction={handleQuickAction}
            onOpenTasks={(taskId?: string, taskObj?: any) => {
              if (taskId) setTargetTaskId(taskId);
              if (taskObj) setTargetTaskObj(taskObj);
              setTasksModalVisible(true);
            }}
            onOpenMeetings={() => setMeetingsModalVisible(true)}
          />
        );
    }
  };

  const initials = (currentUser?.full_name || 'Admin')
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />

      {/* Floating In-App Heads-Up Notification Banner */}
      {inAppToast && (
        <TouchableOpacity
          style={styles.toastBanner}
          activeOpacity={0.92}
          onPress={() => {
            const toast = inAppToast;
            setInAppToast(null);
            navigateToNotificationTarget(toast);
          }}
        >
          <View
            style={[
              styles.toastIconBox,
              inAppToast.toastType === 'success' && { backgroundColor: '#16A34A' },
              inAppToast.toastType === 'error' && { backgroundColor: '#DC2626' },
            ]}
          >
            <Ionicons
              name={
                inAppToast.toastType === 'success'
                  ? 'checkmark-circle'
                  : inAppToast.toastType === 'error'
                    ? 'alert-circle'
                    : 'notifications'
              }
              size={16}
              color="#FFFFFF"
            />
          </View>
          <View style={styles.toastContent}>
            <Text style={styles.toastTitle} numberOfLines={1}>{inAppToast.title}</Text>
            <Text style={styles.toastBody} numberOfLines={2}>{inAppToast.body}</Text>
          </View>
          <TouchableOpacity
            style={styles.toastCloseBtn}
            onPress={() => setInAppToast(null)}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={16} color="#FFFFFF" />
          </TouchableOpacity>
        </TouchableOpacity>
      )}

      {/* Top Header matching G² Brothers Reference */}
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <Image
            source={require('./assets/g2-tile.png')}
            style={styles.brandTileImg}
            resizeMode="contain"
          />
          <View style={styles.brandDivider} />
          <View style={styles.brandTextColumn}>
            <View style={styles.brandTitleRow}>
              <Text style={styles.brandTitleText}>G</Text>
              <Text style={styles.brandSuperscriptText}>2</Text>
              <Text style={styles.brandTitleText}> BROTHERS</Text>
            </View>
            <Text style={styles.brandTaglineText}>BUILDING VALUE | CREATING LEGACY</Text>
          </View>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerCircleBtn}
            onPress={() => setSearchModalVisible(true)}
            activeOpacity={0.88}
            accessibilityLabel="Search properties and customers"
            accessibilityRole="button"
          >
            <Ionicons name="search-outline" size={17} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerCircleBtn}
            onPress={() => setNotifModalVisible(true)}
            activeOpacity={0.88}
            accessibilityLabel="Notifications"
            accessibilityRole="button"
          >
            {unreadNotifCount > 0 && <View style={styles.badgeDot} />}
            <Ionicons name="notifications-outline" size={17} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>

          {/* Burger Menu Icon (opens Slide-Over Drawer with all features) */}
          <TouchableOpacity
            style={styles.profileCircleBtn}
            onPress={() => setMoreMenuOpen((prev) => !prev)}
            activeOpacity={0.88}
            accessibilityLabel="More menu"
            accessibilityRole="button"
          >
            <Ionicons name={moreMenuOpen ? 'close' : 'menu-outline'} size={18} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Body (supports Instagram-style swipe between bottom tabs) */}
      <View style={styles.body} {...tabPanResponder.panHandlers}>
        <FadeSlideIn key={`${activeTab}-${visitsInitialTab}`} distance={8} duration={180} style={{ flex: 1 }}>
          {renderActiveScreen()}
        </FadeSlideIn>
      </View>

      {/* Floating Bottom Tab Bar: Unified 3-Tab Layout (Enquiries | Home | Inventory, or Visits | Home | Tasks for Field Exec) */}
      <View style={styles.bottomNav}>
        {currentUser?.role === 'field_executive' ? (
          <>
            <FloatingNavTab
              label="My Visits"
              active={activeTab === 'Schedule' || activeTab === 'Visits'}
              icon="calendar-outline"
              activeIcon="calendar"
              onPress={() => {
                setVisitsInitialTab('today');
                setActiveTab('Schedule');
              }}
            />

            <FloatingNavTab
              label="Home"
              active={activeTab === 'Home'}
              icon="home-outline"
              activeIcon="home"
              onPress={() => setActiveTab('Home')}
            />

            <FloatingNavTab
              label="Tasks"
              active={tasksModalVisible}
              icon="checkbox-outline"
              activeIcon="checkbox"
              onPress={() => setTasksModalVisible(true)}
            />
          </>
        ) : (
          <>
            <FloatingNavTab
              label="Enquiries"
              active={activeTab === 'Enquiries'}
              icon="people-outline"
              activeIcon="people"
              onPress={() => setActiveTab('Enquiries')}
            />

            <FloatingNavTab
              label="Home"
              active={activeTab === 'Home'}
              icon="home-outline"
              activeIcon="home"
              onPress={() => setActiveTab('Home')}
            />

            <FloatingNavTab
              label="Inventory"
              active={activeTab === 'Inventory'}
              icon="business-outline"
              activeIcon="business"
              onPress={() => setActiveTab('Inventory')}
            />
          </>
        )}
      </View>

      {/* Global Search and Notification Modals */}
      <SearchModal
        visible={searchModalVisible}
        onClose={() => setSearchModalVisible(false)}
        onSelectResult={(type, id) => {
          setSearchModalVisible(false);
          const normType = String(type || '').toLowerCase();
          const cleanId = String(id || '').trim();
          if (!cleanId) return;
          if (normType === 'property') {
            setTargetPropertyId(cleanId);
            setActiveTab('Inventory');
          } else if (normType === 'customer') {
            setTargetCustomerId(cleanId);
            setActiveTab('Enquiries');
          } else if (normType === 'enquiry') {
            setTargetEnquiryId(cleanId);
            setActiveTab('Enquiries');
          }
        }}
      />

      <NotificationModal
        visible={notifModalVisible}
        onClose={() => setNotifModalVisible(false)}
        onUpdateUnreadCount={(count) => {
          setUnreadNotifCount(count);
          if (count === 0) setPinnedAnnouncement(null);
        }}
        onOpenTasksScreen={(taskId) => {
          setNotifModalVisible(false);
          if (taskId) setTargetTaskId(taskId);
          setTasksModalVisible(true);
        }}
        onOpenEnquiries={(enqId) => {
          setNotifModalVisible(false);
          if (enqId) setTargetEnquiryId(enqId);
          setActiveTab('Enquiries');
        }}
        onOpenCustomer={(custId) => {
          setNotifModalVisible(false);
          if (custId) setTargetCustomerId(custId);
          setActiveTab('Enquiries');
        }}
        onOpenProperty={(propId) => {
          setNotifModalVisible(false);
          if (propId) setTargetPropertyId(propId);
          setActiveTab('Inventory');
        }}
        onOpenSchedule={(subTab) => {
          setNotifModalVisible(false);
          handleNavigateTab('Visits', subTab);
        }}
        onOpenMeetings={() => {
          setNotifModalVisible(false);
          setMeetingsModalVisible(true);
        }}
        onOpenFollowUps={() => {
          setNotifModalVisible(false);
          handleNavigateTab('More', 'FOLLOWUPS');
        }}
      />

      {/* Operational Directives & Assigned Tasks Screen matching Stitch Image 8 */}
      {tasksModalVisible && (
      <Modal visible={tasksModalVisible} animationType="slide" onRequestClose={() => { setTargetTaskId(null); setTargetTaskObj(null); setTasksModalVisible(false); }}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <TasksScreen
            userRole={currentUser?.role}
            currentUserId={currentUser?.id || currentUser?._id}
            initialTaskId={targetTaskId || undefined}
            initialTask={targetTaskObj}
            onClearInitialTaskId={() => { setTargetTaskId(null); setTargetTaskObj(null); }}
            onClose={() => {
              setTargetTaskId(null);
              setTargetTaskObj(null);
              setTasksModalVisible(false);
            }}
            onNavigateTab={(tab) => {
              setTasksModalVisible(false);
              setActiveTab(tab as TabType);
            }}
          />
        </SafeAreaView>
      </Modal>
      )}
          {/* Direct Overlay Modal for Burger Drawer Submodules (never opens full-screen More page) */}
      {moreOverlayModal && (
        <View style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
          <MoreScreen
            currentUser={currentUser}
            initialModal={moreOverlayModal}
            onCloseModal={() => setMoreOverlayModal(null)}
            onNavigateTab={handleNavigateTab}
            onLogout={handleLogout}
            onOpenTasks={() => setTasksModalVisible(true)}
            onOpenNotifications={() => setNotifModalVisible(true)}
            onOpenQuickAction={handleQuickAction}
          />
        </View>
      )}

      <Modal visible={meetingsModalVisible} animationType="slide" onRequestClose={() => setMeetingsModalVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <MeetingsScreen userRole={currentUser?.role} onClose={() => setMeetingsModalVisible(false)} />
          {/* Direct Overlay Modal for Burger Drawer Submodules (never opens full-screen More page) */}
      {moreOverlayModal && (
        <View style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
          <MoreScreen
            currentUser={currentUser}
            initialModal={moreOverlayModal}
            onCloseModal={() => setMoreOverlayModal(null)}
            onNavigateTab={handleNavigateTab}
            onLogout={handleLogout}
            onOpenTasks={() => setTasksModalVisible(true)}
            onOpenNotifications={() => setNotifModalVisible(true)}
            onOpenQuickAction={handleQuickAction}
          />
        </View>
      )}
    </SafeAreaView>
      </Modal>

      {/* User Profile Details Modal */}
      <Modal
        visible={profileModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setProfileModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.45)', justifyContent: 'flex-end' }}>
          <View style={{ backgroundColor: '#FFFFFF', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 20, paddingBottom: 28 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <Text style={{ fontSize: 17, fontWeight: '800', color: '#0F172A' }}>My Profile</Text>
              <TouchableOpacity onPress={() => setProfileModalVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="close" size={22} color="#475569" />
              </TouchableOpacity>
            </View>

            <View style={{ alignItems: 'center', marginBottom: 18 }}>
              <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#BFDBFE', marginBottom: 10 }}>
                <Ionicons name="person" size={30} color="#1D4ED8" />
              </View>
              <Text style={{ fontSize: 18, fontWeight: '800', color: '#0F172A' }}>
                {currentUser?.full_name || 'Staff User'}
              </Text>
              <View style={{ marginTop: 6, backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999 }}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                  {currentUser?.role === 'super_admin'
                    ? 'Super Admin'
                    : currentUser?.role === 'admin'
                      ? 'Admin'
                      : currentUser?.role === 'field_executive'
                        ? 'Field Executive'
                        : 'Executive'}
                </Text>
              </View>
            </View>

            <View style={{ backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 14, paddingVertical: 6, marginBottom: 18 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>Email</Text>
                <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '700' }}>{currentUser?.email || '—'}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>Mobile</Text>
                <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '700' }}>{currentUser?.mobile || '—'}</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>Account Status</Text>
                <Text style={{ fontSize: 13, color: '#059669', fontWeight: '700', textTransform: 'capitalize' }}>
                  {currentUser?.account_status || 'Active'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>Last Login</Text>
                <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '700' }}>
                  {currentUser?.last_login_at
                    ? new Date(currentUser.last_login_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                    : 'Just now'}
                </Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10 }}>
                <Text style={{ fontSize: 13, color: '#64748B', fontWeight: '600' }}>Member Since</Text>
                <Text style={{ fontSize: 13, color: '#0F172A', fontWeight: '700' }}>
                  {currentUser?.created_at
                    ? new Date(currentUser.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                    : '—'}
                </Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity
                style={{ flex: 1, backgroundColor: '#1D4ED8', borderRadius: 12, paddingVertical: 13, alignItems: 'center' }}
                onPress={() => setProfileModalVisible(false)}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#FFFFFF' }}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Right-Side Slide-Over Burger Drawer Menu (All Final Features) */}
      <Modal
        visible={moreMenuOpen}
        transparent
        animationType="none"
        onRequestClose={() => closeBurgerDrawer()}
      >
        <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end' }}>
          <Pressable
            style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(15, 23, 42, 0.45)' }]}
            onPress={() => closeBurgerDrawer()}
          />
          <Animated.View
            style={{
              width: 280,
              height: '100%',
              backgroundColor: '#FFFFFF',
              paddingTop: ANDROID_STATUSBAR_HEIGHT + 14,
              paddingBottom: Platform.OS === 'ios' ? 28 : 18,
              justifyContent: 'space-between',
              shadowColor: '#0F172A',
              shadowOffset: { width: -6, height: 0 },
              shadowOpacity: 0.18,
              shadowRadius: 20,
              elevation: 18,
              transform: [{ translateX: drawerSlideAnim }],
            }}
          >
            <View style={{ flex: 1 }}>
              {/* Drawer Header */}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingBottom: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: '#EFF6FF', borderWidth: 1.5, borderColor: '#BFDBFE', alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#1D4ED8' }}>{initials}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }} numberOfLines={1}>
                      {currentUser?.full_name || 'Staff'}
                    </Text>
                    <Text style={{ fontSize: 11.5, fontWeight: '600', color: '#64748B', marginTop: 1 }}>
                      {String(currentUser?.role || 'executive').replace('_', ' ').toUpperCase()}
                    </Text>
                  </View>
                </View>
                <TouchableOpacity onPress={() => closeBurgerDrawer()} style={{ padding: 6 }}>
                  <Ionicons name="close" size={22} color="#475569" />
                </TouchableOpacity>
              </View>

              {/* Drawer Menu Items */}
              <ScrollView contentContainerStyle={{ padding: 14, gap: 6 }} showsVerticalScrollIndicator={false}>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                  onPress={() => closeBurgerDrawer(() => setProfileModalVisible(true))}
                  activeOpacity={0.75}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#EFF6FF', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="person-outline" size={18} color="#1D4ED8" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Profile</Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>Account details &amp; role</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                  onPress={() => closeBurgerDrawer(() => {
                    setVisitsInitialTab('today');
                    setActiveTab('Schedule');
                  })}
                  activeOpacity={0.75}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#ECFDF5', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="calendar-outline" size={18} color="#059669" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Visits</Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>Schedule &amp; manage visits</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>

                {currentUser?.role !== 'field_executive' && (
                  <TouchableOpacity
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                    onPress={() => closeBurgerDrawer(() => {
                      setMoreOverlayModal('DEALS');
                    })}
                    activeOpacity={0.75}
                  >
                    <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center' }}>
                      <Ionicons name="checkmark-circle-outline" size={18} color="#166534" />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Closing &amp; Closed</Text>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>Deals &amp; receipts</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                  onPress={() => closeBurgerDrawer(() => setTasksModalVisible(true))}
                  activeOpacity={0.75}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#FEF3C7', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="checkbox-outline" size={18} color="#B45309" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Tasks</Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>Assigned directives</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                  onPress={() => closeBurgerDrawer(() => {
                    setMoreOverlayModal('VISIT_HISTORY');
                  })}
                  activeOpacity={0.75}
                >
                  <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name="time-outline" size={18} color="#475569" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Visit History</Text>
                    <Text style={{ fontSize: 11, color: '#64748B' }}>All past visits</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                </TouchableOpacity>

                {['super_admin', 'admin'].includes(String(currentUser?.role || '').toLowerCase()) && (
                  <>
                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                      onPress={() => closeBurgerDrawer(() => {
                        setMoreOverlayModal('ACTIVITY_LOG');
                      })}
                      activeOpacity={0.75}
                    >
                      <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#F3E8FF', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="pulse-outline" size={18} color="#7C3AED" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Activity History</Text>
                        <Text style={{ fontSize: 11, color: '#64748B' }}>Track team activities</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, backgroundColor: '#F8FAFC' }}
                      onPress={() => closeBurgerDrawer(() => {
                        setMoreOverlayModal('USER_MGMT');
                      })}
                      activeOpacity={0.75}
                    >
                      <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}>
                        <Ionicons name="people-outline" size={18} color="#4338CA" />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontSize: 14, fontWeight: '700', color: '#0F172A' }}>Staff Management</Text>
                        <Text style={{ fontSize: 11, color: '#64748B' }}>Manage staff &amp; roles</Text>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  </>
                )}
              </ScrollView>
            </View>

            {/* Drawer Footer: Sign Out */}
            <View style={{ paddingHorizontal: 16, paddingTop: 12, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 13, borderRadius: 12, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA' }}
                onPress={() => closeBurgerDrawer(() => {
                  Alert.alert('Sign Out', 'Are you sure you want to log out of your account?', [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Sign Out',
                      style: 'destructive',
                      onPress: () => {
                        mobileApi.logout();
                        handleLogout();
                      },
                    },
                  ]);
                })}
                activeOpacity={0.75}
              >
                <Ionicons name="log-out-outline" size={18} color="#DC2626" />
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#DC2626' }}>Sign Out</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>
        </View>
      </Modal>
      {/* Direct Overlay Modal for Burger Drawer Submodules (never opens full-screen More page) */}
      {moreOverlayModal && (
        <View style={{ position: 'absolute', width: 0, height: 0, overflow: 'hidden' }}>
          <MoreScreen
            currentUser={currentUser}
            initialModal={moreOverlayModal}
            onCloseModal={() => setMoreOverlayModal(null)}
            onNavigateTab={handleNavigateTab}
            onLogout={handleLogout}
            onOpenTasks={() => setTasksModalVisible(true)}
            onOpenNotifications={() => setNotifModalVisible(true)}
            onOpenQuickAction={handleQuickAction}
          />
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    paddingTop: ANDROID_STATUSBAR_HEIGHT,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  brandTileImg: {
    width: 40,
    height: 40,
    borderRadius: 8,
  },
  brandDivider: {
    width: 1.5,
    height: 28,
    backgroundColor: '#CBD5E1',
    marginHorizontal: 10,
  },
  brandTextColumn: {
    justifyContent: 'center',
  },
  brandTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  brandTitleText: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0A192F',
    letterSpacing: 0.8,
    lineHeight: 19,
  },
  brandSuperscriptText: {
    fontSize: 10,
    fontWeight: '900',
    color: '#0A192F',
    lineHeight: 14,
    marginTop: -1,
  },
  brandTaglineText: {
    fontSize: 7.8,
    fontWeight: '800',
    color: '#D49B28',
    letterSpacing: 0.8,
    marginTop: 2,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF', // Sapphire soft tint
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  badgeDot: {
    position: 'absolute',
    top: 6,
    right: 7,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#EF4444',
  },
  profileCircleBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: {
    flex: 1,
    paddingBottom: Platform.OS === 'ios' ? 76 : 62,
  },
  bottomNav: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: Platform.OS === 'ios' ? 76 : 60,
    paddingBottom: Platform.OS === 'ios' ? 14 : 4,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    elevation: 14,
    shadowColor: '#0F172A',
    shadowOpacity: 0.08,
    shadowOffset: { width: 0, height: -4 },
    shadowRadius: 12,
    overflow: 'visible',
    zIndex: 100,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  navInactiveWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 2,
  },
  navActiveSquircle: {
    width: 68,
    height: 62,
    borderRadius: 20,
    backgroundColor: '#4338CA',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -20,
    gap: 2,
    elevation: 10,
    shadowColor: '#4338CA',
    shadowOpacity: 0.35,
    shadowOffset: { width: 0, height: 6 },
    shadowRadius: 10,
  },
  navLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#334155',
    letterSpacing: 0.15,
  },
  navLabelActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  toastBanner: {
    position: 'absolute',
    top: ANDROID_STATUSBAR_HEIGHT + 55,
    left: 14,
    right: 14,
    backgroundColor: '#1E293B',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#334155',
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 9999,
    elevation: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  toastIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#2563EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastContent: {
    flex: 1,
  },
  toastTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  toastBody: {
    fontSize: 12,
    color: '#E2E8F0',
    lineHeight: 16,
  },
  toastCloseBtn: {
    padding: 4,
  },
});
