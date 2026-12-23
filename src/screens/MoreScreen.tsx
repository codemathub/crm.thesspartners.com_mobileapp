import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Modal,
  Alert,
  TextInput,
  ActivityIndicator,
  Platform,
  Switch,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import {
  mobileApi,
  MobileUser,
} from '../services/api';
import {
  getBiometricCapabilities,
  isBiometricsEnabled,
  setBiometricsEnabled,
  clearBiometricSession,
  authenticateWithBiometrics,
  BiometricCapabilities,
} from '../services/biometrics';
import { DealsPipelineScreen } from './DealsPipelineScreen';
import { MeetingsScreen } from './MeetingsScreen';
import { ActivityLogScreen } from './ActivityLogScreen';
import { FollowUpsScreen } from './FollowUpsScreen';
import { showToast } from '../utils/toast';
import { useHardwareBack } from '../utils/backStack';
import { FadeSlideIn } from '../components/FadeSlideIn';
import { ScreenHeader } from '../components/ScreenHeader';
import { ToastHost } from '../components/ToastHost';
import { useLockRootTabSwipe } from '../utils/useTabSwipe';

interface MoreScreenProps {
  currentUser?: any;
  initialModal?: string | null;
  onConsumeInitialModal?: () => void;
  onNavigateTab: (tab: 'Inventory' | 'Enquiries' | 'Schedule' | 'Visits' | 'More', subTab?: string) => void;
  onLogout: () => void;
  onOpenTasks?: () => void;
  onOpenNotifications?: () => void;
  onOpenQuickAction?: (action: string) => void;
  onCloseModal?: () => void;
}

export const MoreScreen: React.FC<MoreScreenProps> = ({
  currentUser,
  initialModal,
  onConsumeInitialModal,
  onNavigateTab,
  onLogout,
  onOpenTasks,
  onOpenNotifications,
  onOpenQuickAction,
  onCloseModal,
}) => {
  const [activeModal, setActiveModal] = useState<string | null>(initialModal || null);
  useLockRootTabSwipe(Boolean(activeModal));
  const closeCurrentModal = () => {
    setActiveModal(null);
    setShowAddUserForm(false);
    setUserMsg(null);
    onCloseModal?.();
  };

  useEffect(() => {
    if (initialModal) {
      setActiveModal(initialModal);
      onConsumeInitialModal?.();
    }
  }, [initialModal]);

  const userName = currentUser?.full_name || 'Staff User';
  const userRole = (currentUser?.role || 'executive').toLowerCase();
  const userEmail = currentUser?.email || '';
  const isSuperOrAdmin = userRole === 'super_admin' || userRole === 'admin';

  const initials = userName
    .split(' ')
    .map((n: string) => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const [userSearchQuery, setUserSearchQuery] = useState('');
  // ---------------------------------------------------------------------------
  const [usersList, setUsersList] = useState<MobileUser[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userRoleFilter, setUserRoleFilter] = useState('All');
  const [showAddUserForm, setShowAddUserForm] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newMobile, setNewMobile] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<'executive' | 'field_executive' | 'admin'>('executive');
  const [creatingUser, setCreatingUser] = useState(false);
  const [userMsg, setUserMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Live Tasks & Notifications in fallback modal
  const [liveTasks, setLiveTasks] = useState<any[]>([]);
  const [liveNotices, setLiveNotices] = useState<any[]>([]);
  const [liveNotifs, setLiveNotifs] = useState<any[]>([]);
  const [loadingDirectives, setLoadingDirectives] = useState(false);

  // Visit History Modal State
  const [visitHistoryList, setVisitHistoryList] = useState<any[]>([]);
  const [visitHistorySearch, setVisitHistorySearch] = useState('');
  const [loadingVisitHistory, setLoadingVisitHistory] = useState(false);
  const [selectedVisitHistory, setSelectedVisitHistory] = useState<any | null>(null);

  useHardwareBack(Boolean(activeModal), () => {
    if (activeModal === 'VISIT_HISTORY' && selectedVisitHistory) {
      setSelectedVisitHistory(null);
      return;
    }
    setActiveModal(null);
    setShowAddUserForm(false);
    setUserMsg(null);
  });
  const [visitHistoryTimeline, setVisitHistoryTimeline] = useState<any[]>([]);
  const [loadingVisitTimeline, setLoadingVisitTimeline] = useState(false);

  const loadVisitHistory = async (q = visitHistorySearch) => {
    setLoadingVisitHistory(true);
    try {
      const res = await mobileApi.getVisits({
        tab: 'history',
        search: q.trim() || undefined,
      });
      setVisitHistoryList(res.items || []);
    } catch {
      setVisitHistoryList([]);
    } finally {
      setLoadingVisitHistory(false);
    }
  };

  const openVisitHistoryDetail = async (v: any) => {
    setSelectedVisitHistory(v);
    setLoadingVisitTimeline(true);
    try {
      const res = await mobileApi.getVisitTimeline(v.visit_id);
      setVisitHistoryTimeline(res.items || []);
    } catch {
      setVisitHistoryTimeline([]);
    } finally {
      setLoadingVisitTimeline(false);
    }
  };

  // Biometrics State (Field Executive 7-day FaceID / Fingerprint)
  const [biometrics, setBiometrics] = useState<BiometricCapabilities>({
    isAvailable: false,
    isEnrolled: false,
    biometricType: 'None',
    biometricLabel: 'Biometric Unlock',
  });
  const [bioEnabled, setBioEnabled] = useState(true);

  useEffect(() => {
    loadBiometricSettings();
  }, []);

  const loadBiometricSettings = async () => {
    try {
      const caps = await getBiometricCapabilities();
      setBiometrics(caps);
      const enabled = await isBiometricsEnabled();
      setBioEnabled(enabled);
    } catch (err) {
      console.warn('Biometric settings load error:', err);
    }
  };

  const handleToggleBiometrics = async (val: boolean) => {
    setBioEnabled(val);
    await setBiometricsEnabled(val);
    if (!val) {
      showToast('Biometrics Disabled', 'Face ID / Fingerprint unlock disabled.', 'info');
    } else {
      showToast('Biometrics Enabled', `${biometrics.biometricLabel} is now active.`, 'success');
    }
  };

  const handleResetBiometrics = async () => {
    Alert.alert(
      'Reset Biometric Session',
      'This will clear stored biometric credentials from this device. You will need to log in with your password next time.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Reset Credentials',
          style: 'destructive',
          onPress: async () => {
            await clearBiometricSession();
            setBioEnabled(false);
            showToast('Session Cleared', 'Stored biometric credentials removed.', 'success');
          },
        },
      ]
    );
  };

  const handleTestBiometrics = async () => {
    try {
      const res = await authenticateWithBiometrics(
        `Testing ${biometrics.biometricLabel} hardware response`
      );
      if (res.success) {
        showToast('Verification Successful', `${biometrics.biometricLabel} is working properly.`, 'success');
      } else if (res.error && res.error !== 'Authentication cancelled') {
        showToast('Authentication Test', res.error, 'error');
      }
    } catch (err: any) {
      showToast('Notice', err.message || 'Could not trigger biometric test.', 'info');
    }
  };

  const fetchLiveDirectives = async () => {
    setLoadingDirectives(true);
    try {
      const [tRes, aRes, nRes] = await Promise.all([
        mobileApi.getTasks().catch(() => ({ items: [] })),
        mobileApi.getAnnouncements().catch(() => []),
        mobileApi.getNotifications(true).catch(() => ({ items: [] })),
      ]);
      setLiveTasks(tRes.items || []);
      setLiveNotices(aRes || []);
      setLiveNotifs(nRes.items || []);
    } catch {
      // ignore
    } finally {
      setLoadingDirectives(false);
    }
  };

  // Load appropriate data when a modal is opened
  useEffect(() => {
    if (activeModal === 'USER_MGMT') {
      fetchUsers();
    } else if (activeModal === 'TASKS' || activeModal === 'NOTIFICATIONS') {
      fetchLiveDirectives();
    } else if (activeModal === 'VISIT_HISTORY') {
      loadVisitHistory();
    }
  }, [activeModal]);

  // Refetch when filters change
  useEffect(() => {
    if (activeModal === 'USER_MGMT') {
      fetchUsers();
    }
  }, [userRoleFilter]);

  const fetchUsers = async () => {
    if (!isSuperOrAdmin) return;
    setLoadingUsers(true);
    setUserMsg(null);
    try {
      const data = await mobileApi.getUsers(userRoleFilter);
      setUsersList(data);
    } catch (err: any) {
      setUserMsg({ type: 'err', text: err.message || 'Failed to load staff list' });
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleCreateUser = async () => {
    setUserMsg(null);
    if (!newFullName.trim() || !newEmail.trim() || !newMobile.trim() || !newPassword.trim()) {
      setUserMsg({ type: 'err', text: 'All fields including temporary password are required.' });
      return;
    }
    setCreatingUser(true);
    try {
      const assignedRole = userRole === 'super_admin' ? newRole : (newRole === 'field_executive' ? 'field_executive' : 'executive');
      await mobileApi.createUser({
        full_name: newFullName.trim(),
        email: newEmail.trim(),
        mobile: newMobile.trim(),
        role: assignedRole,
        password: newPassword.trim(),
      });
      setUserMsg({
        type: 'ok',
        text: `${assignedRole === 'admin' ? 'Branch Admin' : 'Field Executive'} account for ${newFullName.trim()} successfully provisioned!`,
      });
      setNewFullName('');
      setNewEmail('');
      setNewMobile('');
      setNewPassword('');
      setNewRole('executive');
      setShowAddUserForm(false);
      fetchUsers();
    } catch (err: any) {
      setUserMsg({ type: 'err', text: err.message || 'Failed to create user account' });
    } finally {
      setCreatingUser(false);
    }
  };

  const handleDeactivate = async (u: MobileUser) => {
    Alert.alert(
      'Deactivate Account',
      `Revoke workspace access for ${u.full_name} (${u.email})?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Deactivate',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileApi.deactivateUser(u.id);
              fetchUsers();
            } catch (err: any) {
              showToast('Error', err.message || 'Failed to deactivate account', 'error');
            }
          },
        },
      ]
    );
  };

  const handleReactivate = async (u: MobileUser) => {
    try {
      await mobileApi.reactivateUser(u.id);
      fetchUsers();
    } catch (err: any) {
      showToast('Error', err.message || 'Failed to reactivate account', 'error');
    }
  };

  const handleDeleteUser = async (u: MobileUser) => {
    Alert.alert(
      'Permanently Delete Account',
      `Are you sure you want to delete ${u.full_name} (${u.email})? All active sessions and credentials will be removed permanently. This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Account',
          style: 'destructive',
          onPress: async () => {
            try {
              await mobileApi.deleteUser(u.id);
              fetchUsers();
              showToast('Account Deleted', `${u.email} permanently removed.`, 'success');
            } catch (err: any) {
              showToast('Error', err.message || 'Failed to delete account', 'error');
            }
          },
        },
      ]
    );
  };

  return (
    <View style={styles.rootWrapper}>
      <ScrollView contentContainerStyle={styles.container}>
        {/* DAILY WORK Section */}
        <FadeSlideIn delay={0} distance={10}>
          <View style={[styles.sectionHeaderRow, { marginTop: 4 }]}>
            <Text style={styles.sectionTitle}>Daily Work</Text>
          </View>

          <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
            {userRole !== 'field_executive' && (
              <TouchableOpacity
                style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 12 }}
                onPress={() => setActiveModal('DEALS')}
                activeOpacity={0.75}
              >
                <View style={[styles.menuIconBox, { backgroundColor: '#DCFCE7', marginBottom: 0, marginRight: 0 }]}>
                  <Ionicons name="checkmark-circle" size={18} color="#166534" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.menuTitle}>Closing & Closed Deals</Text>
                  <Text style={styles.menuSubtitle} numberOfLines={1}>Document checklist & closed deals</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 12 }}
              onPress={() => {
                if (onOpenTasks) onOpenTasks();
                else setActiveModal('TASKS');
              }}
              activeOpacity={0.75}
            >
              <View style={[styles.menuIconBox, { backgroundColor: '#FEF3C7', marginBottom: 0, marginRight: 0 }]}>
                <Ionicons name="checkbox-outline" size={18} color="#B45309" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Tasks</Text>
                <Text style={styles.menuSubtitle} numberOfLines={1}>My tasks & assignments</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </TouchableOpacity>

            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                padding: 14,
                borderBottomWidth: userRole !== 'field_executive' ? 1 : 0,
                borderBottomColor: '#E2E8F0',
                gap: 12,
              }}
              onPress={() => {
                setSelectedVisitHistory(null);
                setActiveModal('VISIT_HISTORY');
              }}
              activeOpacity={0.75}
            >
              <View style={[styles.menuIconBox, { backgroundColor: '#EFF6FF', marginBottom: 0, marginRight: 0 }]}>
                <Ionicons name="calendar-outline" size={18} color="#1D4ED8" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Visit History</Text>
                <Text style={styles.menuSubtitle} numberOfLines={1}>All past visits & details</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
            </TouchableOpacity>

            {/* External Follow-ups temporarily commented out — use Follow-up Notes inside Enquiries
        {userRole !== 'field_executive' && (
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}
            onPress={() => setActiveModal('FOLLOWUPS')}
            activeOpacity={0.75}
          >
            <View style={[styles.menuIconBox, { backgroundColor: '#ECFDF5', marginBottom: 0, marginRight: 0 }]}>
              <Ionicons name="call-outline" size={18} color="#059669" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.menuTitle}>Follow-ups</Text>
              <Text style={styles.menuSubtitle} numberOfLines={1}>Customer and property follow-ups</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
          </TouchableOpacity>
        )}
        */}
          </View>

          {/* ADMIN Section - Strictly for Admins */}
          {isSuperOrAdmin && (
            <FadeSlideIn delay={60} distance={12}>
              <View style={[styles.sectionHeaderRow, { marginTop: 18 }]}>
                <Text style={styles.sectionTitle}>Administration</Text>
              </View>

              <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', overflow: 'hidden' }}>
                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 14, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 12 }}
                  onPress={() => setActiveModal('ACTIVITY_LOG')}
                  activeOpacity={0.75}
                >
                  <View style={[styles.menuIconBox, { backgroundColor: '#F3E8FF', marginBottom: 0, marginRight: 0 }]}>
                    <Ionicons name="time-outline" size={18} color="#7C3AED" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuTitle}>Activity History</Text>
                    <Text style={styles.menuSubtitle} numberOfLines={1}>Track team activities</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>

                <TouchableOpacity
                  style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 12 }}
                  onPress={() => setActiveModal('USER_MGMT')}
                  activeOpacity={0.75}
                >
                  <View style={[styles.menuIconBox, { backgroundColor: '#EFF6FF', marginBottom: 0, marginRight: 0 }]}>
                    <Ionicons name="people-outline" size={18} color="#1D4ED8" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.menuTitle}>Staff Management</Text>
                    <Text style={styles.menuSubtitle} numberOfLines={1}>Manage staff and permissions</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={18} color="#94A3B8" />
                </TouchableOpacity>
              </View>
            </FadeSlideIn>
          )}
        </FadeSlideIn>

        {/* Clean Sign Out Card */}
        <TouchableOpacity
          style={{
            marginTop: 20,
            backgroundColor: '#FEF2F2',
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#FECACA',
            paddingVertical: 13,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
          }}
          onPress={() => {
            Alert.alert('Sign Out', 'Are you sure you want to log out of your account?', [
              { text: 'Cancel', style: 'cancel' },
              {
                text: 'Sign Out',
                style: 'destructive',
                onPress: () => {
                  mobileApi.logout();
                  onLogout();
                },
              },
            ]);
          }}
          activeOpacity={0.75}
        >
          <Ionicons name="log-out-outline" size={18} color="#DC2626" />
          <Text style={{ fontSize: 14, fontWeight: '700', color: '#DC2626' }}>Sign Out</Text>
        </TouchableOpacity>

        {/* Full-Screen Submodule Pages (User Management, Tasks, Notifications) */}
        {['USER_MGMT', 'TASKS', 'NOTIFICATIONS', 'ID_CARD'].includes(activeModal || '') && (
          <Modal
            visible={true}
            animationType="slide"
            onRequestClose={closeCurrentModal}
          >
            <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
              <ScreenHeader
                title={
                  activeModal === 'TASKS'
                    ? 'Assigned Tasks'
                    : activeModal === 'NOTIFICATIONS'
                      ? 'Notifications'
                      : activeModal === 'USER_MGMT'
                        ? 'User Management'
                        : 'My Profile'
                }
                onBack={closeCurrentModal}
              />

              <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 36 }} keyboardShouldPersistTaps="handled">
                {/* -------------------------------------------------------------------
                    1. USER MANAGEMENT SUBMODULE
                ------------------------------------------------------------------- */}
                {activeModal === 'USER_MGMT' && (
                  <View style={{ gap: 12 }}>
                    {userMsg && (
                      <View
                        style={[
                          styles.feedbackBox,
                          userMsg.type === 'ok' ? styles.feedbackBoxOk : styles.feedbackBoxErr,
                        ]}
                      >
                        <Ionicons
                          name={userMsg.type === 'ok' ? 'checkmark-circle' : 'alert-circle'}
                          size={16}
                          color={userMsg.type === 'ok' ? '#03543F' : '#9B1C1C'}
                          style={{ marginRight: 6 }}
                        />
                        <Text
                          style={[
                            styles.feedbackText,
                            userMsg.type === 'ok' ? styles.feedbackTextOk : styles.feedbackTextErr,
                          ]}
                        >
                          {userMsg.text}
                        </Text>
                      </View>
                    )}

                    {!isSuperOrAdmin ? (
                      <View style={styles.taskDirectiveCard}>
                        <Text style={styles.taskKicker}>FIELD EXECUTIVE ACCESS</Text>
                        <Text style={styles.taskHeadline}>{userName}</Text>
                        <Text style={styles.taskBody}>
                          Role: Executive{'\n'}
                          Email: {userEmail}{'\n'}
                          Staff administration and user provisioning requires Admin or Super Admin privileges.
                        </Text>
                      </View>
                    ) : (
                      <>
                        {/* Search Users */}
                        <TextInput
                          style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 10, paddingHorizontal: 12, height: 40, fontSize: 13, backgroundColor: '#FFFFFF', marginBottom: 10 }}
                          placeholder="Search staff by name, email, or role..."
                          value={userSearchQuery}
                          onChangeText={setUserSearchQuery}
                        />
                        {/* Top Action Bar */}
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                            {['All', 'Executive', 'Field_Executive', 'Admin'].map((r) => (
                              <TouchableOpacity
                                key={r}
                                onPress={() => setUserRoleFilter(r)}
                                style={[
                                  styles.filterChip,
                                  userRoleFilter.toLowerCase() === r.toLowerCase() && styles.filterChipActive,
                                ]}
                              >
                                <Text
                                  style={[
                                    styles.filterChipText,
                                    userRoleFilter.toLowerCase() === r.toLowerCase() && styles.filterChipTextActive,
                                  ]}
                                >
                                  {r.replace(/_/g, ' ')}
                                </Text>
                              </TouchableOpacity>
                            ))}
                          </View>

                          <TouchableOpacity
                            style={styles.actionPillBtn}
                            onPress={() => setShowAddUserForm(!showAddUserForm)}
                          >
                            <Text style={styles.actionPillBtnText}>
                              {showAddUserForm ? 'Cancel' : 'Add Staff Member'}
                            </Text>
                          </TouchableOpacity>
                        </View>

                        {/* Inline Add User Form */}
                        {showAddUserForm && (
                          <View style={styles.formCard}>
                            <Text style={styles.formTitle}>
                              Provision Field Executive Account
                            </Text>

                            <TextInput
                              style={styles.modalInput}
                              placeholder="Full Name (e.g. Rahul Sharma)"
                              value={newFullName}
                              onChangeText={setNewFullName}
                              placeholderTextColor="#9CA3AF"
                            />
                            <TextInput
                              style={styles.modalInput}
                              placeholder="Corporate Email (e.g. rahul@g2brothers.com)"
                              value={newEmail}
                              onChangeText={setNewEmail}
                              autoCapitalize="none"
                              keyboardType="email-address"
                              placeholderTextColor="#9CA3AF"
                            />
                            <TextInput
                              style={styles.modalInput}
                              placeholder="Mobile Contact Number"
                              value={newMobile}
                              onChangeText={setNewMobile}
                              keyboardType="phone-pad"
                              placeholderTextColor="#9CA3AF"
                            />
                            <TextInput
                              style={styles.modalInput}
                              placeholder="Initial Temporary Password"
                              value={newPassword}
                              onChangeText={setNewPassword}
                              secureTextEntry
                              placeholderTextColor="#9CA3AF"
                            />

                            {isSuperOrAdmin ? (
                              <View style={{ marginVertical: 6 }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: '#4B5563', marginBottom: 4 }}>
                                  Select Role to Provision:
                                </Text>
                                <View style={{ flexDirection: 'row', gap: 8 }}>
                                  <TouchableOpacity
                                    style={[
                                      styles.roleOption,
                                      newRole === 'executive' && styles.roleOptionActive,
                                      { flex: 1, paddingVertical: 8, alignItems: 'center' },
                                    ]}
                                    onPress={() => setNewRole('executive')}
                                  >
                                    <Text style={newRole === 'executive' ? styles.roleOptionTextActive : styles.roleOptionText}>
                                      Executive
                                    </Text>
                                  </TouchableOpacity>
                                  <TouchableOpacity
                                    style={[
                                      styles.roleOption,
                                      newRole === 'field_executive' && styles.roleOptionActive,
                                      { flex: 1, paddingVertical: 8, alignItems: 'center' },
                                    ]}
                                    onPress={() => setNewRole('field_executive')}
                                  >
                                    <Text style={newRole === 'field_executive' ? styles.roleOptionTextActive : styles.roleOptionText}>
                                      Field Executive
                                    </Text>
                                  </TouchableOpacity>
                                  {userRole === 'super_admin' && (
                                    <TouchableOpacity
                                      style={[
                                        styles.roleOption,
                                        newRole === 'admin' && styles.roleOptionActive,
                                        { flex: 1, paddingVertical: 8, alignItems: 'center' },
                                      ]}
                                      onPress={() => setNewRole('admin')}
                                    >
                                      <Text style={newRole === 'admin' ? styles.roleOptionTextActive : styles.roleOptionText}>
                                        Admin
                                      </Text>
                                    </TouchableOpacity>
                                  )}
                                </View>
                              </View>
                            ) : (
                              <View style={[styles.roleOption, styles.roleOptionActive, { marginVertical: 4, width: '100%' }]}>
                                <Text style={styles.roleOptionTextActive}>
                                  Role: Field Executive (Branch Admin can only create Executive accounts)
                                </Text>
                              </View>
                            )}

                            <TouchableOpacity
                              style={[styles.primaryActionBtn, creatingUser && { opacity: 0.7 }]}
                              onPress={handleCreateUser}
                              disabled={creatingUser}
                            >
                              {creatingUser ? (
                                <ActivityIndicator size="small" color="#FFFFFF" />
                              ) : (
                                <Text style={styles.primaryActionBtnText}>
                                  {userRole === 'super_admin' && newRole === 'admin'
                                    ? 'Create Branch Admin'
                                    : 'Create Field Executive'}
                                </Text>
                              )}
                            </TouchableOpacity>
                          </View>
                        )}

                        {/* User List */}
                        {loadingUsers ? (
                          <ActivityIndicator size="small" color="#1D4ED8" style={{ marginVertical: 20 }} />
                        ) : usersList.length === 0 ? (
                          <Text style={{ textAlign: 'center', color: '#6B7280', marginVertical: 20 }}>
                            No users found for this filter.
                          </Text>
                        ) : (
                          usersList
                            .filter((u) => !userSearchQuery.trim() || `${u.full_name} ${u.email} ${u.role}`.toLowerCase().includes(userSearchQuery.trim().toLowerCase()))
                            .map((u) => {
                              const uInit = u.full_name
                                .split(' ')
                                .map((n) => n[0])
                                .join('')
                                .toUpperCase()
                                .slice(0, 2);
                              const roleColor =
                                u.role === 'super_admin'
                                  ? '#1D4ED8'
                                  : u.role === 'admin'
                                    ? '#1C64F2'
                                    : '#057A55';
                              const roleBg =
                                u.role === 'super_admin'
                                  ? '#EFF6FF'
                                  : u.role === 'admin'
                                    ? '#E1EFFE'
                                    : '#DEF7EC';

                              return (
                                <View key={u.id} style={styles.userItemCard}>
                                  <View style={styles.userItemRow}>
                                    <View style={[styles.avatarCircle, { width: 36, height: 36, borderRadius: 18 }]}>
                                      <Text style={[styles.avatarText, { fontSize: 13 }]}>{uInit}</Text>
                                    </View>
                                    <View style={{ flex: 1 }}>
                                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                        <Text style={styles.userItemName}>{u.full_name}</Text>
                                        <View style={[styles.roleBadge, { backgroundColor: roleBg }]}>
                                          <Text style={[styles.roleBadgeText, { color: roleColor }]}>
                                            {u.role === 'super_admin'
                                              ? 'Super Admin'
                                              : u.role === 'admin'
                                                ? 'Admin'
                                                : u.role === 'field_executive'
                                                  ? 'Field Executive'
                                                  : 'Executive'}
                                          </Text>
                                        </View>
                                      </View>
                                      <Text style={styles.userItemSub}>{u.email} • {u.mobile || 'No phone'}</Text>
                                    </View>

                                    <View
                                      style={[
                                        styles.statusPill,
                                        u.account_status === 'active' ? styles.statusPillActive : styles.statusPillInactive,
                                      ]}
                                    >
                                      <Text
                                        style={[
                                          styles.statusPillText,
                                          u.account_status === 'active' ? styles.statusPillTextActive : styles.statusPillTextInactive,
                                        ]}
                                      >
                                        {u.account_status === 'active' ? 'Active' : 'Inactive'}
                                      </Text>
                                    </View>
                                  </View>

                                  {((userRole === 'super_admin' && u.role !== 'super_admin') ||
                                    (userRole === 'admin' && (u.role === 'executive' || (u.role as string) === 'field_executive'))) ? (
                                    <View style={[styles.userActionRow, { gap: 6 }]}>
                                      {u.account_status === 'active' ? (
                                        <TouchableOpacity
                                          onPress={() => handleDeactivate(u)}
                                          style={styles.userMiniBtn}
                                        >
                                          <Ionicons name="ban-outline" size={12} color="#DC2626" style={{ marginRight: 3 }} />
                                          <Text style={[styles.userMiniBtnText, { color: '#DC2626' }]}>Deactivate Account</Text>
                                        </TouchableOpacity>
                                      ) : (
                                        <TouchableOpacity
                                          onPress={() => handleReactivate(u)}
                                          style={[styles.userMiniBtn, { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }]}
                                        >
                                          <Ionicons name="checkmark-circle-outline" size={12} color="#059669" style={{ marginRight: 3 }} />
                                          <Text style={[styles.userMiniBtnText, { color: '#059669' }]}>Reactivate</Text>
                                        </TouchableOpacity>
                                      )}
                                      <TouchableOpacity
                                        onPress={() => handleDeleteUser(u)}
                                        style={[styles.userMiniBtn, { backgroundColor: '#FEF2F2', borderColor: '#FECACA' }]}
                                      >
                                        <Ionicons name="trash-outline" size={12} color="#DC2626" style={{ marginRight: 3 }} />
                                        <Text style={[styles.userMiniBtnText, { color: '#DC2626' }]}>Delete Account</Text>
                                      </TouchableOpacity>
                                    </View>
                                  ) : null}
                                </View>
                              );
                            })
                        )}
                      </>
                    )}
                  </View>
                )}

                {/* Tasks & Announcements */}
                {activeModal === 'TASKS' && (
                  <View style={{ gap: 10 }}>
                    {liveNotifs.length > 0 && (
                      <TouchableOpacity
                        onPress={async () => {
                          setLiveNotifs([]);
                          setLiveNotices([]);
                          await Promise.all([
                            mobileApi.markAllNotificationsRead().catch(() => { }),
                            mobileApi.dismissAllAnnouncements().catch(() => { }),
                          ]);
                        }}
                        style={{ alignSelf: 'flex-end', backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE' }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Mark all read</Text>
                      </TouchableOpacity>
                    )}
                    {loadingDirectives ? (
                      <View style={{ padding: 24, alignItems: 'center' }}>
                        <ActivityIndicator size="small" color="#1D4ED8" />
                        <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 8 }}>Loading latest tasks and notices...</Text>
                      </View>
                    ) : liveTasks.length === 0 && liveNotices.length === 0 ? (
                      <View style={styles.taskDirectiveCard}>
                        <Text style={styles.taskKicker}>ALL CLEAR • Today</Text>
                        <Text style={styles.taskHeadline}>No Pending Tasks</Text>
                        <Text style={styles.taskBody}>All assigned tasks and lead follow-ups are up to date.</Text>
                      </View>
                    ) : (
                      <>
                        {liveNotices.map((n: any) => (
                          <View key={n.id || n._id} style={styles.taskDirectiveCard}>
                            <Text style={styles.taskKicker}>OFFICE ANNOUNCEMENT • {n.priority ? n.priority.toUpperCase() : 'NORMAL'}</Text>
                            <Text style={styles.taskHeadline}>{n.title}</Text>
                            <Text style={styles.taskBody}>{n.body}</Text>
                          </View>
                        ))}
                        {liveTasks.map((t: any) => (
                          <View key={t.task_id} style={styles.taskDirectiveCard}>
                            <Text style={styles.taskKicker}>ASSIGNED TASK • {t.status ? t.status.toUpperCase() : 'PENDING'}</Text>
                            <Text style={styles.taskHeadline}>{t.title}</Text>
                            <Text style={styles.taskBody}>{t.instructions || 'Direct task instructions recorded in system.'}</Text>
                          </View>
                        ))}
                      </>
                    )}
                  </View>
                )}

                {/* Notifications */}
                {activeModal === 'NOTIFICATIONS' && (
                  <View style={{ gap: 8 }}>
                    {liveNotifs.length > 0 && (
                      <TouchableOpacity
                        onPress={async () => {
                          setLiveNotifs([]);
                          setLiveNotices([]);
                          await Promise.all([
                            mobileApi.markAllNotificationsRead().catch(() => { }),
                            mobileApi.dismissAllAnnouncements().catch(() => { }),
                          ]);
                        }}
                        style={{ alignSelf: 'flex-end', backgroundColor: '#EFF6FF', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: '#BFDBFE' }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Mark all read</Text>
                      </TouchableOpacity>
                    )}
                    {loadingDirectives ? (
                      <View style={{ padding: 24, alignItems: 'center' }}>
                        <ActivityIndicator size="small" color="#1D4ED8" />
                        <Text style={{ fontSize: 12, color: '#6B7280', marginTop: 8 }}>Loading notification center...</Text>
                      </View>
                    ) : liveNotifs.length === 0 ? (
                      <View style={styles.taskDirectiveCard}>
                        <Text style={styles.taskKicker}>NOTIFICATION CENTER • Live</Text>
                        <Text style={styles.taskHeadline}>No Unread Notifications</Text>
                        <Text style={styles.taskBody}>You are completely caught up with lead alerts and scheduling updates.</Text>
                      </View>
                    ) : (
                      liveNotifs.map((n: any) => (
                        <View key={n.id} style={styles.taskDirectiveCard}>
                          <Text style={styles.taskKicker}>{n.notification_type ? n.notification_type.toUpperCase() : 'SYSTEM ALERT'}</Text>
                          <Text style={styles.taskHeadline}>{n.title}</Text>
                          <Text style={styles.taskBody}>{n.body}</Text>
                        </View>
                      ))
                    )}
                  </View>
                )}

                {/* My Profile (Polished Full Detail) */}
                {activeModal === 'ID_CARD' && (
                  <View style={{ gap: 16 }}>
                    <View style={{ alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, borderWidth: 1, borderColor: '#E2E8F0' }}>
                      <View style={{ position: 'relative', marginBottom: 10 }}>
                        <View style={[styles.avatarCircle, { width: 72, height: 72, borderRadius: 36, backgroundColor: '#EFF6FF', borderWidth: 2, borderColor: '#BFDBFE' }]}>
                          <Text style={{ fontSize: 24, fontWeight: '800', color: '#1D4ED8' }}>
                            {(userName || 'U').split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2)}
                          </Text>
                        </View>
                        <View style={{ position: 'absolute', bottom: 2, right: 2, width: 14, height: 14, borderRadius: 7, backgroundColor: '#16A34A', borderWidth: 2, borderColor: '#FFFFFF' }} />
                      </View>
                      <Text style={{ fontSize: 19, fontWeight: '800', color: '#0F172A' }}>{userName}</Text>
                      <Text style={{ fontSize: 12.5, color: '#64748B', marginTop: 2 }}>{userEmail}</Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
                        <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: '#BFDBFE' }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#1D4ED8' }}>
                            {userRole === 'super_admin' ? 'Super Admin' : userRole === 'admin' ? 'Admin' : userRole === 'field_executive' ? 'Field Executive' : 'Executive'}
                          </Text>
                        </View>
                        <View style={{ backgroundColor: '#ECFDF5', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, borderWidth: 1, borderColor: '#A7F3D0' }}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#059669' }}>Final CRM</Text>
                        </View>
                      </View>
                    </View>

                    <View style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: '#E2E8F0', paddingHorizontal: 14, paddingVertical: 4 }}>
                      {[
                        { label: 'Full Name', value: userName },
                        { label: 'Email', value: userEmail || '—' },
                        { label: 'Mobile', value: currentUser?.mobile || '—' },
                        { label: 'Account Status', value: (currentUser?.account_status || 'Active').toUpperCase(), color: '#059669' },
                        {
                          label: 'Last Login',
                          value: currentUser?.last_login_at
                            ? new Date(currentUser.last_login_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
                            : 'Active Session',
                        },
                        {
                          label: 'Member Since',
                          value: currentUser?.created_at
                            ? new Date(currentUser.created_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
                            : '—',
                        },
                      ].map((row, idx, arr) => (
                        <View
                          key={row.label}
                          style={{
                            flexDirection: 'row',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            paddingVertical: 12,
                            borderBottomWidth: idx < arr.length - 1 ? 1 : 0,
                            borderBottomColor: '#F1F5F9',
                          }}
                        >
                          <Text style={{ fontSize: 12.5, color: '#64748B', fontWeight: '600' }}>{row.label}</Text>
                          <Text style={{ fontSize: 13, color: row.color || '#0F172A', fontWeight: '700', maxWidth: '62%' }} numberOfLines={1}>
                            {row.value}
                          </Text>
                        </View>
                      ))}
                    </View>
                  </View>
                )}
                          </ScrollView>
                          <ToastHost />
                        </KeyboardAvoidingView>
                      </Modal>
        )}
                    </ScrollView>

                    <Modal visible={activeModal === 'DEALS'} animationType="slide" onRequestClose={closeCurrentModal}>
                      <DealsPipelineScreen userRole={userRole} onClose={closeCurrentModal} />
                    </Modal>
                    <Modal visible={activeModal === 'MEETINGS'} animationType="slide" onRequestClose={closeCurrentModal}>
                      <MeetingsScreen userRole={userRole} onClose={closeCurrentModal} />
                    </Modal>
                    <Modal visible={activeModal === 'ACTIVITY_LOG'} animationType="slide" onRequestClose={closeCurrentModal}>
                      <ActivityLogScreen onClose={closeCurrentModal} />
                    </Modal>
                    {/* External Follow-ups modal temporarily commented out
      <Modal visible={activeModal === 'FOLLOWUPS'} animationType="slide" onRequestClose={() => setActiveModal(null)}>
        <FollowUpsScreen userRole={userRole} onClose={() => setActiveModal(null)} />
      </Modal>
      */}
                    <Modal
                      visible={activeModal === 'VISIT_HISTORY'}
                      animationType="slide"
                      onRequestClose={() => {
                        if (selectedVisitHistory) setSelectedVisitHistory(null);
                        else closeCurrentModal();
                      }}
                    >
                      <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
                        <ScreenHeader
                          title={selectedVisitHistory ? (selectedVisitHistory.customer_name || 'Visit Details') : 'Property Visit History'}
                          onBack={() => {
                            if (selectedVisitHistory) setSelectedVisitHistory(null);
                            else closeCurrentModal();
                          }}
                          rightAction={
                            !selectedVisitHistory ? (
                              <TouchableOpacity onPress={() => loadVisitHistory()} style={{ padding: 6 }}>
                                <Ionicons name="refresh" size={18} color="#1D4ED8" />
                              </TouchableOpacity>
                            ) : undefined
                          }
                        />

                        {selectedVisitHistory ? (
                          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }}>
                            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 14, borderWidth: 1, borderColor: '#E2E8F0', gap: 6 }}>
                              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                <Text style={{ fontSize: 15, fontWeight: '800', color: '#0F172A' }}>{selectedVisitHistory.customer_name || 'Client'}</Text>
                                <View style={{ backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 99 }}>
                                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#1D4ED8' }}>
                                    {String(selectedVisitHistory.status || '').toUpperCase()}
                                  </Text>
                                </View>
                              </View>
                              <Text style={{ fontSize: 12, color: '#475569' }}>
                                Property: {selectedVisitHistory.property_society || selectedVisitHistory.external_property_label || selectedVisitHistory.property_id}
                              </Text>
                              <Text style={{ fontSize: 12, color: '#475569' }}>
                                Scheduled: {selectedVisitHistory.scheduled_at ? new Date(selectedVisitHistory.scheduled_at).toLocaleString() : '—'}
                              </Text>
                              {selectedVisitHistory.assigned_name && (
                                <Text style={{ fontSize: 12, color: '#475569' }}>Assigned To: {selectedVisitHistory.assigned_name}</Text>
                              )}
                              {selectedVisitHistory.outcome && (
                                <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669' }}>Outcome: {selectedVisitHistory.outcome}</Text>
                              )}
                              {selectedVisitHistory.remarks && (
                                <Text style={{ fontSize: 12, color: '#334155', marginTop: 4 }}>Notes: {selectedVisitHistory.remarks}</Text>
                              )}
                              {selectedVisitHistory.reschedule_reason && (
                                <Text style={{ fontSize: 12, color: '#B45309', marginTop: 2 }}>Reschedule Reason: {selectedVisitHistory.reschedule_reason}</Text>
                              )}
                            </View>

                            <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginTop: 4 }}>VISIT TIMELINE</Text>
                            {loadingVisitTimeline ? (
                              <ActivityIndicator size="small" color="#1D4ED8" style={{ marginTop: 12 }} />
                            ) : visitHistoryTimeline.length === 0 ? (
                              <Text style={{ fontSize: 12, color: '#64748B' }}>No timeline entries recorded for this visit.</Text>
                            ) : (
                              visitHistoryTimeline.map((ev: any, idx: number) => (
                                <View key={ev.id || idx} style={{ backgroundColor: '#FFFFFF', borderRadius: 10, padding: 10, borderLeftWidth: 3, borderLeftColor: '#1D4ED8', borderWidth: 1, borderColor: '#E2E8F0' }}>
                                  <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                                    <Text style={{ fontSize: 12, fontWeight: '700', color: '#0F172A' }}>{ev.title || ev.event_type || 'Update'}</Text>
                                    <Text style={{ fontSize: 10, color: '#64748B' }}>{ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}</Text>
                                  </View>
                                  {ev.message || ev.details?.message ? (
                                    <Text style={{ fontSize: 12, color: '#334155', marginTop: 3 }}>{ev.message || ev.details?.message}</Text>
                                  ) : null}
                                  <Text style={{ fontSize: 10, color: '#64748B', marginTop: 3 }}>
                                    By: {ev.actor_name || 'Staff'}
                                  </Text>
                                </View>
                              ))
                            )}
                          </ScrollView>
                        ) : (
                          <View style={{ flex: 1 }}>
                            <View style={{ padding: 12, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
                              <TextInput
                                style={{ borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, backgroundColor: '#F8FAFC' }}
                                placeholder="Search by customer name, property, visit ID..."
                                value={visitHistorySearch}
                                onChangeText={(t) => {
                                  setVisitHistorySearch(t);
                                  loadVisitHistory(t);
                                }}
                              />
                            </View>
                            {loadingVisitHistory ? (
                              <ActivityIndicator size="large" color="#1D4ED8" style={{ marginTop: 40 }} />
                            ) : (
                              <ScrollView contentContainerStyle={{ padding: 12, gap: 10 }}>
                                {visitHistoryList.length === 0 ? (
                                  <Text style={{ textAlign: 'center', color: '#64748B', marginTop: 30 }}>No past visits found.</Text>
                                ) : (
                                  visitHistoryList.map((v: any) => (
                                    <TouchableOpacity
                                      key={v.visit_id || v.id}
                                      style={{ backgroundColor: '#FFFFFF', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', gap: 4 }}
                                      onPress={() => openVisitHistoryDetail(v)}
                                      activeOpacity={0.8}
                                    >
                                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                                        <Text style={{ fontSize: 14, fontWeight: '800', color: '#0F172A' }}>{v.customer_name || 'Client'}</Text>
                                        <View style={{ backgroundColor: '#F1F5F9', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                                          <Text style={{ fontSize: 10.5, fontWeight: '700', color: '#475569', textTransform: 'capitalize' }}>
                                            {String(v.status || '').replace(/_/g, ' ')}
                                          </Text>
                                        </View>
                                      </View>
                                      <Text style={{ fontSize: 12.5, color: '#334155', fontWeight: '600' }}>
                                        {v.property_society || v.external_property_label || v.property_id}
                                      </Text>
                                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#F1F5F9' }}>
                                        <Text style={{ fontSize: 11.5, color: '#64748B', flex: 1 }} numberOfLines={1}>
                                          {v.scheduled_at
                                            ? new Date(v.scheduled_at).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
                                            : '—'}
                                          {v.outcome ? ` · ${v.outcome}` : ''}
                                        </Text>
                                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
                                          <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Details</Text>
                                          <Ionicons name="chevron-forward" size={14} color="#1D4ED8" />
                                        </View>
                                      </View>
                                    </TouchableOpacity>
                                  ))
                                )}
                              </ScrollView>
                            )}
                          </View>
                        )}
                      </View>
                    </Modal>
                  </View>
                );
};

                const styles = StyleSheet.create({
                  rootWrapper: {
                  flex: 1,
                backgroundColor: '#F7F8FC',
  },
                container: {
                  padding: 16,
                paddingBottom: 105,
                backgroundColor: '#F7F8FC',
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
                marginBottom: 10,
                elevation: 0,
  },
                avatarContainer: {
                  position: 'relative',
  },
                avatarCircle: {
                  width: 44,
                height: 44,
                borderRadius: 22,
                backgroundColor: '#3F4462',
                alignItems: 'center',
                justifyContent: 'center',
  },
                avatarText: {
                  color: '#FFFFFF',
                fontWeight: '800',
                fontSize: 15,
  },
                onlineBadge: {
                  position: 'absolute',
                bottom: -1,
                right: -1,
                width: 10,
                height: 10,
                borderRadius: 5,
                backgroundColor: '#10B981',
                borderWidth: 2,
                borderColor: '#FFFFFF',
  },
                profileName: {
                  fontSize: 16,
                fontWeight: '800',
                color: themeTokens.colors.textPrimary,
  },
                adminBadge: {
                  backgroundColor: '#EBEBF7',
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                adminBadgeText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#1D4ED8',
  },
                branchRow: {
                  flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                marginTop: 2,
  },
                branchText: {
                  fontSize: 11,
                color: themeTokens.colors.textSecondary,
  },
                idBadgeBtn: {
                  padding: 6,
                borderRadius: 8,
                backgroundColor: '#F3F4F6',
  },
                sessionStatusBanner: {
                  backgroundColor: '#EFF6FF',
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                marginBottom: 16,
  },
                sessionStatusText: {
                  fontSize: 11,
                color: themeTokens.colors.primaryDark,
  },
                sessionExpiryText: {
                  fontSize: 11,
                color: themeTokens.colors.textSecondary,
                marginLeft: 'auto',
  },
                sectionHeaderRow: {
                  flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'baseline',
                marginBottom: 8,
  },
                sectionTitle: {
                  fontSize: 11,
                fontWeight: '800',
                color: themeTokens.colors.textSecondary,
                letterSpacing: 0.6,
  },
                sectionSubtitle: {
                  fontSize: 11,
                color: themeTokens.colors.textSecondary,
  },
                adminOnlyBadge: {
                  backgroundColor: '#EBEBF7',
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                adminOnlyBadgeText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#1D4ED8',
  },
                bioPolicyBadge: {
                  backgroundColor: '#DEF7EC',
                paddingHorizontal: 6,
                paddingVertical: 1.5,
                borderRadius: 4,
  },
                bioPolicyBadgeText: {
                  fontSize: 9.5,
                fontWeight: '700',
                color: '#03543F',
  },
                activePill: {
                  backgroundColor: '#DEF7EC',
                paddingHorizontal: 6,
                paddingVertical: 1.5,
                borderRadius: 4,
  },
                activePillText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#03543F',
  },
                menuGroupCard: {
                  backgroundColor: '#FFFFFF',
                borderRadius: 12,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                overflow: 'hidden',
                elevation: 0,
  },
                menuItemRow: {
                  flexDirection: 'row',
                alignItems: 'center',
                padding: 12,
                gap: 12,
                borderBottomWidth: 1,
                borderBottomColor: '#F3F4F6',
  },
                menuIconBox: {
                  width: 36,
                height: 36,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
  },
                menuTitle: {
                  fontSize: 13,
                fontWeight: '700',
                color: themeTokens.colors.textPrimary,
  },
                menuSubtitle: {
                  fontSize: 11,
                color: themeTokens.colors.textSecondary,
                marginTop: 1,
  },
                pendingPill: {
                  backgroundColor: '#EFF6FF',
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                pendingPillText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#1D4ED8',
  },
                newPill: {
                  backgroundColor: '#DEF7EC',
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                newPillText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#03543F',
  },
                dealMtdText: {
                  fontSize: 11,
                fontWeight: '700',
                color: '#059669',
  },
                managePill: {
                  backgroundColor: '#EFF6FF',
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                managePillText: {
                  fontSize: 10,
                fontWeight: '700',
                color: '#1D4ED8',
  },
                signOutBtn: {
                  flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: '#FFFFFF',
                borderWidth: 1,
                borderColor: '#FEE2E2',
                borderRadius: 10,
                paddingVertical: 12,
                marginTop: 20,
  },
                signOutBtnText: {
                  fontSize: 13,
                fontWeight: '700',
                color: '#B91C1C',
  },
                modalOverlay: {
                  flex: 1,
                backgroundColor: 'rgba(15, 23, 42, 0.32)',
                justifyContent: 'center',
                alignItems: 'center',
                padding: 16,
  },
                modalContent: {
                  width: '100%',
                maxWidth: 480,
                maxHeight: '90%',
                backgroundColor: '#FFFFFF',
                borderRadius: 16,
                borderWidth: 1,
                borderColor: '#E2E8F0',
                padding: 18,
                elevation: 0,
                shadowColor: 'transparent',
                shadowOpacity: 0,
  },
                modalHeader: {
                  flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
                borderBottomWidth: 1,
                borderBottomColor: '#E5E7EB',
                paddingBottom: 10,
                marginBottom: 12,
  },
                modalTitle: {
                  fontSize: 16,
                fontWeight: '800',
                color: themeTokens.colors.textPrimary,
  },
                filterChip: {
                  paddingVertical: 5,
                paddingHorizontal: 10,
                borderRadius: 6,
                backgroundColor: '#F3F4F6',
                borderWidth: 1,
                borderColor: '#E5E7EB',
  },
                filterChipActive: {
                  backgroundColor: '#EFF6FF',
                borderColor: '#1D4ED8',
  },
                filterChipText: {
                  fontSize: 11,
                color: '#4B5563',
                fontWeight: '600',
  },
                filterChipTextActive: {
                  color: '#1D4ED8',
                fontWeight: '700',
  },
                actionPillBtn: {
                  flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#1D4ED8',
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 6,
  },
                actionPillBtnText: {
                  fontSize: 11,
                fontWeight: '700',
                color: '#FFFFFF',
  },
                formCard: {
                  backgroundColor: '#F9FAFB',
                borderRadius: 10,
                padding: 12,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                gap: 8,
  },
                formTitle: {
                  fontSize: 12,
                fontWeight: '700',
                color: '#1F2937',
                marginBottom: 4,
  },
                modalInput: {
                  backgroundColor: '#FFFFFF',
                borderWidth: 1,
                borderColor: '#D1D5DB',
                borderRadius: 8,
                paddingHorizontal: 10,
                paddingVertical: 8,
                fontSize: 12,
                color: '#1F2937',
  },
                roleOption: {
                  flex: 1,
                paddingVertical: 8,
                borderRadius: 6,
                borderWidth: 1,
                borderColor: '#D1D5DB',
                backgroundColor: '#FFFFFF',
                alignItems: 'center',
  },
                roleOptionActive: {
                  borderColor: '#1D4ED8',
                backgroundColor: '#EFF6FF',
  },
                roleOptionText: {
                  fontSize: 11,
                color: '#4B5563',
                fontWeight: '600',
  },
                roleOptionTextActive: {
                  color: '#1D4ED8',
                fontWeight: '700',
  },
                primaryActionBtn: {
                  backgroundColor: '#1D4ED8',
                borderRadius: 8,
                paddingVertical: 10,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 4,
  },
                primaryActionBtnText: {
                  color: '#FFFFFF',
                fontSize: 12,
                fontWeight: '700',
  },
                userItemCard: {
                  backgroundColor: '#FFFFFF',
                borderRadius: 10,
                padding: 10,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                gap: 8,
  },
                userItemRow: {
                  flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
  },
                userItemName: {
                  fontSize: 13,
                fontWeight: '700',
                color: '#1F2937',
  },
                userItemSub: {
                  fontSize: 11,
                color: '#6B7280',
                marginTop: 1,
  },
                roleBadge: {
                  paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 4,
  },
                roleBadgeText: {
                  fontSize: 9,
                fontWeight: '700',
  },
                statusPill: {
                  paddingHorizontal: 6,
                paddingVertical: 2,
                borderRadius: 4,
  },
                statusPillActive: {
                  backgroundColor: '#DEF7EC',
  },
                statusPillInactive: {
                  backgroundColor: '#FDE8E8',
  },
                statusPillText: {
                  fontSize: 10,
                fontWeight: '700',
  },
                statusPillTextActive: {
                  color: '#03543F',
  },
                statusPillTextInactive: {
                  color: '#9B1C1C',
  },
                userActionRow: {
                  flexDirection: 'row',
                justifyContent: 'flex-end',
                borderTopWidth: 1,
                borderTopColor: '#F3F4F6',
                paddingTop: 6,
  },
                userMiniBtn: {
                  flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 8,
                paddingVertical: 4,
                borderRadius: 4,
                backgroundColor: '#FEF2F2',
  },
                userMiniBtnText: {
                  fontSize: 10,
                fontWeight: '700',
  },
                subTabRow: {
                  flexDirection: 'row',
                borderBottomWidth: 1,
                borderBottomColor: '#E5E7EB',
                marginBottom: 4,
  },
                subTabBtn: {
                  flex: 1,
                paddingVertical: 8,
                alignItems: 'center',
                borderBottomWidth: 2,
                borderBottomColor: 'transparent',
  },
                subTabBtnActive: {
                  borderBottomColor: '#1D4ED8',
  },
                subTabBtnText: {
                  fontSize: 12,
                fontWeight: '600',
                color: '#6B7280',
  },
                subTabBtnTextActive: {
                  color: '#1D4ED8',
                fontWeight: '700',
  },
                searchInputWrapper: {
                  flex: 1,
                flexDirection: 'row',
                alignItems: 'center',
                backgroundColor: '#F3F4F6',
                borderRadius: 8,
                paddingHorizontal: 10,
                height: 36,
  },
                searchInput: {
                  flex: 1,
                fontSize: 12,
                color: '#1F2937',
                paddingVertical: 0,
  },
                itemRowCard: {
                  flexDirection: 'row',
                alignItems: 'center',
                padding: 10,
                backgroundColor: '#FFFFFF',
                borderRadius: 8,
                borderWidth: 1,
                borderColor: '#E5E7EB',
                gap: 10,
  },
                itemRowTitle: {
                  fontSize: 12,
                fontWeight: '700',
                color: '#1F2937',
  },
                itemRowSub: {
                  fontSize: 10,
                color: '#6B7280',
                marginTop: 1,
  },
                verifiedCheck: {
                  width: 20,
                height: 20,
                borderRadius: 10,
                backgroundColor: '#DEF7EC',
                alignItems: 'center',
                justifyContent: 'center',
  },
                kpiGrid: {
                  flexDirection: 'row',
                flexWrap: 'wrap',
                gap: 8,
  },
                kpiCard: {
                  width: '48%',
                backgroundColor: '#F9FAFB',
                borderRadius: 10,
                padding: 12,
                borderWidth: 1,
                borderColor: '#E5E7EB',
  },
                kpiValue: {
                  fontSize: 20,
                fontWeight: '800',
                color: '#1D4ED8',
  },
                kpiLabel: {
                  fontSize: 11,
                fontWeight: '700',
                color: '#1F2937',
                marginTop: 2,
  },
                kpiSub: {
                  fontSize: 10,
                color: '#6B7280',
                marginTop: 2,
  },
                taskDirectiveCard: {
                  backgroundColor: '#F9FAFB',
                borderRadius: 8,
                padding: 10,
                borderWidth: 1,
                borderColor: '#E5E7EB',
  },
                taskKicker: {
                  fontSize: 10,
                fontWeight: '800',
                color: '#1D4ED8',
                letterSpacing: 0.6,
  },
                taskHeadline: {
                  fontSize: 13,
                fontWeight: '700',
                color: themeTokens.colors.textPrimary,
                marginTop: 2,
  },
                taskBody: {
                  fontSize: 11,
                color: themeTokens.colors.textSecondary,
                lineHeight: 16,
                marginTop: 4,
  },
                feedbackBox: {
                  flexDirection: 'row',
                alignItems: 'center',
                padding: 10,
                borderRadius: 8,
                borderWidth: 1,
  },
                feedbackBoxOk: {
                  backgroundColor: '#DEF7EC',
                borderColor: '#BCF0DA',
  },
                feedbackBoxErr: {
                  backgroundColor: '#FDE8E8',
                borderColor: '#F8B4B4',
  },
                feedbackText: {
                  fontSize: 12,
                fontWeight: '600',
                flex: 1,
  },
                feedbackTextOk: {
                  color: '#03543F',
  },
                feedbackTextErr: {
                  color: '#9B1C1C',
  },
                closeModalBtn: {
                  backgroundColor: '#F3F4F6',
                borderRadius: 8,
                paddingVertical: 10,
                alignItems: 'center',
                marginTop: 12,
  },
                closeModalBtnText: {
                  fontSize: 12,
                fontWeight: '700',
                color: themeTokens.colors.textPrimary,
  },
});
