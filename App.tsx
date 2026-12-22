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
}> = ({ label, active, icon, activeIcon, onPress }) => {
  const anim = React.useRef(new Animated.Value(active ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(anim, {
      toValue: active ? 1 : 0,
      useNativeDriver: true,
      friction: 6,
      tension: 120,
    }).start();
  }, [active, anim]);

  const scale = anim.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] });
  const translateY = anim.interpolate({ inputRange: [0, 1], outputRange: [0, -1] });

  return (
    <TouchableOpacity
      style={styles.navItem}
      onPress={onPress}
      activeOpacity={0.85}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Animated.View style={{ alignItems: 'center', transform: [{ scale }, { translateY }] }}>
        <View style={[styles.navIconPill, active && styles.navIconPillActive]}>
          <Ionicons
            name={active ? (activeIcon || icon) : icon}
            size={20}
            color={active ? '#1D4ED8' : '#64748B'}
          />
        </View>
        <Text style={[styles.navLabel, active && styles.navLabelActive]} numberOfLines={1}>
          {label}
        </Text>
      </Animated.View>
    </TouchableOpacity>
  );
};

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

  const handleNavigateTab = (tab: TabType, subTab?: string) => {
    const target = (tab === 'Visits' || tab === 'Schedule') ? 'Schedule' : tab;
    if (tab === 'More' && subTab) {
      setMoreInitialModal(subTab);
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
    mobileApi.unregisterPushToken().catch(() => {});
    cleanUpLegacyRemindersAsync().catch(() => {});
    clearBiometricSession().catch(() => {});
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
                { tab: 'Home' },
                { tab: 'Schedule', sub: 'today' },
                { tab: 'More' },
              ]
            : role === 'executive'
            ? [
                { tab: 'Home' },
                { tab: 'Enquiries' },
                { tab: 'Inventory' },
                { tab: 'Schedule' },
                { tab: 'Meetings' },
                { tab: 'More' },
              ]
            : [
                { tab: 'Home' },
                { tab: 'Enquiries' },
                { tab: 'Inventory' },
                { tab: 'Schedule' },
                { tab: 'More' },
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
            onOpenTasks={() => setTasksModalVisible(true)}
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
          <MoreScreen
            currentUser={currentUser}
            initialModal={moreInitialModal}
            onConsumeInitialModal={() => setMoreInitialModal(null)}
            onNavigateTab={handleNavigateTab}
            onLogout={handleLogout}
            onOpenTasks={() => setTasksModalVisible(true)}
            onOpenNotifications={() => setNotifModalVisible(true)}
            onOpenQuickAction={handleQuickAction}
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

          {/* Profile Circle opening User Profile Details */}
          <TouchableOpacity
            style={styles.profileCircleBtn}
            onPress={() => setProfileModalVisible(true)}
            activeOpacity={0.88}
            accessibilityLabel="User profile"
            accessibilityRole="button"
          >
            <Ionicons name="person" size={15} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Main Content Body (supports Instagram-style swipe between bottom tabs) */}
      <View style={styles.body} {...tabPanResponder.panHandlers}>
        <FadeSlideIn key={`${activeTab}-${visitsInitialTab}`} distance={8} duration={180} style={{ flex: 1 }}>
          {renderActiveScreen()}
        </FadeSlideIn>
      </View>

      {/* Floating Instagram-Style Bottom Tab Bar with Active Zoom & Color */}
      <View style={styles.bottomNav}>
        <FloatingNavTab
          label="Home"
          active={activeTab === 'Home'}
          icon="home-outline"
          activeIcon="home"
          onPress={() => setActiveTab('Home')}
        />

        {currentUser?.role !== 'field_executive' && (
          <FloatingNavTab
            label="Enquiries"
            active={activeTab === 'Enquiries'}
            icon="people-outline"
            activeIcon="people"
            onPress={() => setActiveTab('Enquiries')}
          />
        )}

        {currentUser?.role !== 'field_executive' && (
          <FloatingNavTab
            label="Properties"
            active={activeTab === 'Inventory'}
            icon="business-outline"
            activeIcon="business"
            onPress={() => setActiveTab('Inventory')}
          />
        )}

        <FloatingNavTab
          label={currentUser?.role === 'field_executive' ? 'My Visits' : 'Visits'}
          active={activeTab === 'Schedule' || activeTab === 'Visits'}
          icon="calendar-outline"
          activeIcon="calendar"
          onPress={() => {
            if (currentUser?.role === 'field_executive') setVisitsInitialTab('today');
            setActiveTab('Schedule');
          }}
        />

        {currentUser?.role === 'executive' && (
          <FloatingNavTab
            label="Meetings"
            active={activeTab === 'Meetings'}
            icon="briefcase-outline"
            activeIcon="briefcase"
            onPress={() => setActiveTab('Meetings')}
          />
        )}

        <FloatingNavTab
          label={currentUser?.role === 'field_executive' ? 'Profile' : 'More'}
          active={activeTab === 'More'}
          icon={currentUser?.role === 'field_executive' ? 'person-outline' : 'menu-outline'}
          activeIcon={currentUser?.role === 'field_executive' ? 'person' : 'menu'}
          onPress={() => setActiveTab('More')}
        />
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
      <Modal visible={tasksModalVisible} animationType="slide" onRequestClose={() => { setTargetTaskId(null); setTasksModalVisible(false); }}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <TasksScreen
            userRole={currentUser?.role}
            currentUserId={currentUser?.id || currentUser?._id}
            initialTaskId={targetTaskId || undefined}
            onClearInitialTaskId={() => setTargetTaskId(null)}
            onClose={() => {
              setTargetTaskId(null);
              setTasksModalVisible(false);
            }}
            onNavigateTab={(tab) => {
              setTasksModalVisible(false);
              setActiveTab(tab as TabType);
            }}
          />
        </SafeAreaView>
      </Modal>

      <Modal visible={meetingsModalVisible} animationType="slide" onRequestClose={() => setMeetingsModalVisible(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: '#FFFFFF' }}>
          <MeetingsScreen userRole={currentUser?.role} onClose={() => setMeetingsModalVisible(false)} />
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
                style={{ flex: 1, backgroundColor: '#FEF2F2', borderWidth: 1, borderColor: '#FECACA', borderRadius: 12, paddingVertical: 13, alignItems: 'center' }}
                onPress={() => {
                  setProfileModalVisible(false);
                  mobileApi.logout();
                  handleLogout();
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#DC2626' }}>Sign Out</Text>
              </TouchableOpacity>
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
    paddingBottom: Platform.OS === 'ios' ? 78 : 70,
  },
  bottomNav: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: Platform.OS === 'ios' ? 16 : 10,
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.97)',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    paddingTop: 5,
    paddingBottom: 5,
    paddingHorizontal: 6,
    elevation: 10,
    shadowColor: '#0F172A',
    shadowOpacity: 0.1,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 12,
    zIndex: 100,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navIconPill: {
    paddingHorizontal: 10,
    paddingVertical: 2,
    borderRadius: 12,
    marginBottom: 1,
  },
  navIconPillActive: {
    backgroundColor: '#EFF6FF',
  },
  navLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: '#64748B',
  },
  navLabelActive: {
    color: '#1D4ED8',
    fontWeight: '800',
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
