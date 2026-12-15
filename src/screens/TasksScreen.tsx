import React, { useState, useEffect } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  Platform,
  StatusBar as RNStatusBar,
  KeyboardAvoidingView,
} from 'react-native';

const STATUSBAR_HEIGHT = Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 38) : 0;
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import {
  mobileApi,
  MobileTask,
  onDataMutated,
} from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { formatRoleLabel } from '../utils/terminology';

interface TasksScreenProps {
  onClose?: () => void;
  onNavigateTab?: (tab: string) => void;
  initialTaskId?: string;
  onClearInitialTaskId?: () => void;
  userRole?: string;
  currentUserId?: string;
}

export const TasksScreen: React.FC<TasksScreenProps> = ({
  onClose,
  onNavigateTab,
  initialTaskId,
  onClearInitialTaskId,
  userRole = 'executive',
  currentUserId,
}) => {
  const isAdminOrSuper = userRole === 'super_admin' || userRole === 'admin';
  const [effectiveUserId, setEffectiveUserId] = useState<string>(currentUserId || '');
  const [activeTab, setActiveTab] = useState<'TASKS'>('TASKS');
  const [tasks, setTasks] = useState<MobileTask[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Admin Create & Assign Task
  const [createOpen, setCreateOpen] = useState(false);
  const [staffUsers, setStaffUsers] = useState<any[]>([]);
  const [staffQuery, setStaffQuery] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState('lead_assignment');
  const [newPriority, setNewPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [newSlaMinutes, setNewSlaMinutes] = useState('30');
  const [newDesc, setNewDesc] = useState('');
  const [newAssigneeId, setNewAssigneeId] = useState('');
  const [newEnquiryId, setNewEnquiryId] = useState('');
  const [newTargetClientName, setNewTargetClientName] = useState('');
  const [newTargetClientPhone, setNewTargetClientPhone] = useState('');
  const [newPropertyId, setNewPropertyId] = useState('');
  const [newMonthlyBudget, setNewMonthlyBudget] = useState('');
  const [newAssetPref, setNewAssetPref] = useState('');
  const [newLockboxTag, setNewLockboxTag] = useState('');
  const [creatingTask, setCreatingTask] = useState(false);
  const [editingTask, setEditingTask] = useState<MobileTask | null>(null);
  const [editTaskTitle, setEditTaskTitle] = useState('');
  const [editTaskInstructions, setEditTaskInstructions] = useState('');
  const [editTaskPriority, setEditTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [savingTaskEdit, setSavingTaskEdit] = useState(false);

  // Complete modal
  const [completingTask, setCompletingTask] = useState<MobileTask | null>(null);
  const [completionRemarks, setCompletionRemarks] = useState('');
  const [submittingComplete, setSubmittingComplete] = useState(false);

  // Detail view modal
  const [viewingTask, setViewingTask] = useState<MobileTask | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [tasksRes, meRes] = await Promise.all([
        mobileApi.getTasks(),
        currentUserId ? Promise.resolve(null) : mobileApi.me().catch(() => null),
      ]);
      if (meRes && (meRes.id || meRes._id)) {
        setEffectiveUserId(String(meRes.id || meRes._id));
      }
      setTasks(tasksRes.items || []);
      if (isAdminOrSuper) {
        mobileApi.getUsers().then((u) => {
          setStaffUsers((u || []).filter((x: any) => ['executive', 'field_executive'].includes(x.role) && x.account_status === 'active'));
        }).catch(() => {});
      }
    } catch (err: any) {
      // In case of error, show friendly warning
      console.warn('Failed to load tasks:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadDataRef = React.useRef(loadData);
  loadDataRef.current = loadData;

  useEffect(() => {
    loadDataRef.current();
    const unsubMutation = onDataMutated(() => {
      loadDataRef.current();
    });
    return () => unsubMutation();
  }, []);

  useEffect(() => {
    if (initialTaskId && tasks.length > 0) {
      const cleanTarget = String(initialTaskId).trim();
      const found = tasks.find(
        (t) => String(t.task_id) === cleanTarget || String(t.id || (t as any)._id) === cleanTarget
      );
      if (found) {
        setActiveTab('TASKS');
        setViewingTask(found);
        onClearInitialTaskId?.();
      }
    }
  }, [initialTaskId, tasks]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleAcknowledge = async (task: MobileTask) => {
    try {
      const updated = await mobileApi.acknowledgeTask(task.task_id);
      Alert.alert('Task Accepted', `Task #${task.task_id} is now in progress.`);
      setTasks((prev) => prev.map((t) => (t.task_id === task.task_id ? updated : t)));
    } catch (err: any) {
      Alert.alert('Acknowledgment Error', err.message);
    }
  };

  const handleConfirmComplete = async () => {
    if (!completingTask) return;
    setSubmittingComplete(true);
    try {
      const updated = await mobileApi.completeTask(completingTask.task_id, completionRemarks.trim() || undefined);
      Alert.alert('Task Completed', `Task #${completingTask.task_id} marked as done.`);
      setTasks((prev) => prev.map((t) => (t.task_id === completingTask.task_id ? updated : t)));
      setCompletingTask(null);
      setCompletionRemarks('');
    } catch (err: any) {
      Alert.alert('Completion Error', err.message);
    } finally {
      setSubmittingComplete(false);
    }
  };

  const pendingTasksCount = tasks.filter((t) => t.status === 'pending' || t.status === 'acknowledged').length;

  const handleCreateTask = async () => {
    if (!newTitle.trim() || !newAssigneeId) {
      Alert.alert('Required', 'Please enter a task title and select an Executive or Field Executive.');
      return;
    }
    setCreatingTask(true);
    try {
      await mobileApi.createTask({
        title: newTitle.trim(),
        task_type: newTaskType,
        priority: newPriority,
        sla_minutes: Number(newSlaMinutes) || 30,
        instructions: newDesc.trim() || undefined,
        assigned_to: newAssigneeId,
        enquiry_id: newEnquiryId.trim() || undefined,
        target_client_name: newTargetClientName.trim() || undefined,
        target_client_phone: newTargetClientPhone.trim() || undefined,
        property_id: newPropertyId.trim() || undefined,
        monthly_budget: newMonthlyBudget.trim() || undefined,
        asset_preference: newAssetPref.trim() || undefined,
        lockbox_tag: newLockboxTag.trim() || undefined,
      } as any);
      setCreateOpen(false);
      setNewTitle('');
      setNewTaskType('lead_assignment');
      setNewPriority('medium');
      setNewSlaMinutes('30');
      setNewDesc('');
      setNewAssigneeId('');
      setNewEnquiryId('');
      setNewTargetClientName('');
      setNewTargetClientPhone('');
      setNewPropertyId('');
      setNewMonthlyBudget('');
      setNewAssetPref('');
      setNewLockboxTag('');
      loadData();
      Alert.alert('Task Assigned', 'Task created and assigned successfully.');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Could not assign task.');
    } finally {
      setCreatingTask(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        {onClose ? (
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
        <Text style={styles.topBarTitle}>{isAdminOrSuper ? 'Tasks & Assign' : 'My Tasks'}</Text>
        {isAdminOrSuper ? (
          <TouchableOpacity
            onPress={() => setCreateOpen(true)}
            style={{ backgroundColor: '#1D4ED8', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>Assign</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
      </View>

      {/* Tasks Summary Bar */}
      <View style={styles.tabsRow}>
        <View style={[styles.tabPill, styles.tabPillActive]}>
          <Text style={[styles.tabPillText, styles.tabPillTextActive]}>
            {isAdminOrSuper ? 'All Assigned Tasks' : 'My Assigned Tasks'}
          </Text>
          <View style={[styles.tabCountBadge, styles.tabCountBadgeActive]}>
            <Text style={[styles.tabCountText, styles.tabCountTextActive]}>
              {pendingTasksCount}
            </Text>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {loading && !refreshing && (
          <ActivityIndicator size="small" color={themeTokens.colors.primaryDark} style={{ marginVertical: 20 }} />
        )}

        {/* TAB CONTENT: TASKS */}
        {activeTab === 'TASKS' && (
          <View style={{ gap: 14 }}>
            {/* Section Header */}
            <View style={styles.sectionHeaderRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Text style={styles.sectionTitle}>ASSIGNED TASKS</Text>
                <View style={styles.liveDot} />
              </View>
              <Text style={styles.slaWatchText}>Assigned Tasks</Text>
            </View>

            {tasks.length === 0 ? (
              <View style={styles.emptyCard}>
                <Ionicons name="checkbox-outline" size={32} color="#9CA3AF" />
                <Text style={styles.emptyTitle}>No Tasks Assigned</Text>
                <Text style={styles.emptySubtitle}>You are all caught up with your assigned tasks.</Text>
              </View>
            ) : (
              tasks.map((task) => {
                const isPending = task.status === 'pending';
                const isAck = task.status === 'acknowledged';
                const isDone = task.status === 'completed';
                const isAssignedToMe = Boolean(effectiveUserId && String(task.assigned_to || '') === String(effectiveUserId));

                return (
                  <View key={task.id} style={styles.directiveCard}>
                    {/* Top Assigned info */}
                    <View style={styles.directiveTopRow}>
                      <Ionicons name="checkbox" size={16} color="#1D4ED8" />
                      <Text style={styles.assignedByText}>
                        Assigned by {task.assigned_by_name || 'Admin'}
                      </Text>
                      <Text style={styles.timestampText}>
                        {new Date(task.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </Text>
                    </View>

                    {/* Headline */}
                    <Text style={styles.directiveTitle} numberOfLines={1}>
                      {task.title}
                    </Text>

                    {/* Status Pill */}
                    <View style={styles.statusSlaRow}>
                      <View
                        style={[
                          styles.statusPill,
                          isDone && { backgroundColor: '#DEF7EC' },
                          isAck && { backgroundColor: '#E0E7FF' },
                        ]}
                      >
                        <View
                          style={[
                            styles.statusDot,
                            isDone && { backgroundColor: '#059669' },
                            isAck && { backgroundColor: '#4338CA' },
                          ]}
                        />
                        <Text
                          style={[
                            styles.statusPillText,
                            isDone && { color: '#03543F' },
                            isAck && { color: '#3730A3' },
                          ]}
                        >
                          {isPending
                            ? 'Pending'
                            : isAck
                            ? 'Accepted'
                            : isDone
                            ? 'Done'
                            : task.status}
                        </Text>
                      </View>
                      {task.assigned_name ? (
                        <Text style={styles.slaLabelText}>
                          For: {task.assigned_name}
                        </Text>
                      ) : null}
                    </View>

                    {/* Target Client & Budget Table */}
                    {(task.target_client_name || task.monthly_budget || task.asset_preference) && (
                      <View style={styles.detailsBox}>
                        <View style={styles.detailsGrid}>
                          {task.target_client_name && (
                            <View style={styles.gridCol}>
                              <Text style={styles.gridLabel}>Target Client</Text>
                              <Text style={styles.gridValue}>{task.target_client_name}</Text>
                            </View>
                          )}
                          {task.monthly_budget && (
                            <View style={styles.gridCol}>
                              <Text style={styles.gridLabel}>Monthly Budget</Text>
                              <Text style={styles.gridValue}>{task.monthly_budget}</Text>
                            </View>
                          )}
                        </View>

                        {task.asset_preference && (
                          <View style={{ marginTop: 8 }}>
                            <Text style={styles.gridLabel}>Asset Preference</Text>
                            <Text style={styles.gridValue}>{task.asset_preference}</Text>
                          </View>
                        )}
                      </View>
                    )}

                    {/* Lockbox Custody Tag if present */}
                    {task.lockbox_tag && (
                      <View style={styles.lockboxRow}>
                        <Ionicons name="key-outline" size={14} color="#1D4ED8" />
                        <Text style={styles.lockboxText}>Lockbox Tag #{task.lockbox_tag}</Text>
                      </View>
                    )}

                    {/* Action Buttons */}
                    <View style={styles.actionButtonsCol}>
                      {isAssignedToMe && isPending && (
                        <TouchableOpacity
                          style={styles.primaryActionButton}
                          onPress={() => handleAcknowledge(task)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="checkmark-circle-outline" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                          <Text style={styles.primaryActionText}>Accept Task</Text>
                        </TouchableOpacity>
                      )}

                      {isAssignedToMe && isAck && (
                        <TouchableOpacity
                          style={[styles.primaryActionButton, { backgroundColor: '#059669' }]}
                          onPress={() => setCompletingTask(task)}
                          activeOpacity={0.8}
                        >
                          <Ionicons name="checkmark-circle" size={17} color="#FFFFFF" style={{ marginRight: 6 }} />
                          <Text style={styles.primaryActionText}>Mark Done</Text>
                        </TouchableOpacity>
                      )}

                      <TouchableOpacity
                        style={styles.secondaryActionButton}
                        onPress={() => setViewingTask(task)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="information-circle-outline" size={17} color="#1D4ED8" style={{ marginRight: 6 }} />
                        <Text style={styles.secondaryActionText}>View Details</Text>
                      </TouchableOpacity>
                      {isAdminOrSuper && (
                        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                          <TouchableOpacity
                            style={[styles.secondaryActionButton, { flex: 1, borderColor: '#BFDBFE', backgroundColor: '#EFF6FF' }]}
                            onPress={() => {
                              setEditingTask(task);
                              setEditTaskTitle(task.title || '');
                              setEditTaskInstructions(task.instructions || '');
                              setEditTaskPriority((task.priority as any) || 'medium');
                            }}
                          >
                            <Ionicons name="create-outline" size={15} color="#1D4ED8" style={{ marginRight: 4 }} />
                            <Text style={styles.secondaryActionText}>Edit</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.secondaryActionButton, { flex: 1, borderColor: '#FECACA', backgroundColor: '#FEF2F2' }]}
                            onPress={() => {
                              Alert.alert('Delete Task', `Delete task "${task.title}"?`, [
                                { text: 'Cancel', style: 'cancel' },
                                {
                                  text: 'Delete',
                                  style: 'destructive',
                                  onPress: async () => {
                                    try {
                                      await mobileApi.deleteTask(task.task_id);
                                      loadData();
                                    } catch (e: any) {
                                      Alert.alert('Error', e?.message || 'Could not delete task');
                                    }
                                  },
                                },
                              ]);
                            }}
                          >
                            <Ionicons name="trash-outline" size={15} color="#DC2626" style={{ marginRight: 4 }} />
                            <Text style={[styles.secondaryActionText, { color: '#DC2626' }]}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </View>
        )}
      </ScrollView>

      {/* MODAL: Edit Task (Admin / Super Admin) */}
      {editingTask && (
        <Modal visible={Boolean(editingTask)} animationType="fade" transparent onRequestClose={() => setEditingTask(null)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalBox}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalHeaderTitle}>Edit Task #{editingTask.task_id}</Text>
                  <TouchableOpacity onPress={() => setEditingTask(null)}>
                    <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                  </TouchableOpacity>
                </View>
                <Text style={styles.inputLabel}>Title *</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 42 }]}
                  value={editTaskTitle}
                  onChangeText={setEditTaskTitle}
                  placeholder="Task title..."
                />
                <Text style={[styles.inputLabel, { marginTop: 10 }]}>Priority</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginBottom: 10 }}>
                  {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setEditTaskPriority(p)}
                      style={{
                        flex: 1,
                        paddingVertical: 6,
                        borderRadius: 6,
                        alignItems: 'center',
                        backgroundColor: editTaskPriority === p ? '#1D4ED8' : '#F1F5F9',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: editTaskPriority === p ? '#FFFFFF' : '#334155', textTransform: 'uppercase' }}>{p}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.inputLabel}>Instructions</Text>
                <TextInput
                  style={styles.modalTextInput}
                  value={editTaskInstructions}
                  onChangeText={setEditTaskInstructions}
                  multiline
                  numberOfLines={3}
                  placeholder="Instructions..."
                />
                <TouchableOpacity
                  style={[styles.primaryActionButton, { marginTop: 12, opacity: savingTaskEdit ? 0.6 : 1 }]}
                  disabled={savingTaskEdit}
                  onPress={async () => {
                    if (!editTaskTitle.trim()) {
                      Alert.alert('Validation Error', 'Title is required.');
                      return;
                    }
                    setSavingTaskEdit(true);
                    try {
                      await mobileApi.updateTask(editingTask.task_id, {
                        title: editTaskTitle.trim(),
                        instructions: editTaskInstructions.trim(),
                        priority: editTaskPriority,
                      });
                      setEditingTask(null);
                      loadData();
                    } catch (e: any) {
                      Alert.alert('Error', e?.message || 'Could not update task');
                    } finally {
                      setSavingTaskEdit(false);
                    }
                  }}
                >
                  <Text style={styles.primaryActionText}>{savingTaskEdit ? 'Saving...' : 'Save Changes'}</Text>
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* MODAL: Complete Task */}
      {completingTask && (
        <Modal visible={Boolean(completingTask)} animationType="fade" transparent onRequestClose={() => setCompletingTask(null)}>
          <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalBox}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalHeaderTitle}>Complete Task #{completingTask.task_id}</Text>
                <TouchableOpacity onPress={() => setCompletingTask(null)}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <Text style={styles.modalTaskTitle}>{completingTask.title}</Text>

              <Text style={styles.inputLabel}>Completion Remarks</Text>
              <TextInput
                style={styles.modalTextInput}
                placeholder="e.g. Physical keys verified in lockbox rack. Lead called and visit confirmed."
                value={completionRemarks}
                onChangeText={setCompletionRemarks}
                multiline
                numberOfLines={3}
              />

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setCompletingTask(null)}
                >
                  <Text style={styles.modalCancelText} numberOfLines={1}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleConfirmComplete}
                  disabled={submittingComplete}
                >
                  {submittingComplete ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitText} numberOfLines={1}>Confirm Completed</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
        </Modal>
      )}

      {/* MODAL: View Lead / Task Details */}
      {viewingTask && (
        <Modal visible={Boolean(viewingTask)} animationType="slide" transparent onRequestClose={() => setViewingTask(null)}>
          <KeyboardAvoidingView style={{flex: 1}} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalOverlay}>
            <View style={styles.modalBox}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalHeaderTitle}>Task Details #{viewingTask.task_id}</Text>
                <TouchableOpacity onPress={() => setViewingTask(null)}>
                  <Ionicons name="close" size={20} color={themeTokens.colors.textPrimary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={{ maxHeight: 360 }}>
                <Text style={styles.modalTaskTitle}>{viewingTask.title}</Text>

                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Type:</Text>
                  <Text style={styles.detailVal}>{viewingTask.task_type}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Status:</Text>
                  <Text style={styles.detailVal}>{viewingTask.status.toUpperCase()}</Text>
                </View>

                {viewingTask.target_client_name && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Target Client:</Text>
                    <Text style={styles.detailVal}>{viewingTask.target_client_name}</Text>
                  </View>
                )}
                {viewingTask.target_client_phone && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Client Phone:</Text>
                    <Text style={styles.detailVal}>{viewingTask.target_client_phone}</Text>
                  </View>
                )}
                {viewingTask.monthly_budget && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Budget:</Text>
                    <Text style={styles.detailVal}>{viewingTask.monthly_budget}</Text>
                  </View>
                )}
                {viewingTask.asset_preference && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Preference:</Text>
                    <Text style={styles.detailVal}>{viewingTask.asset_preference}</Text>
                  </View>
                )}
                {viewingTask.instructions && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.detailKey}>Instructions:</Text>
                    <Text style={styles.detailVal}>{viewingTask.instructions}</Text>
                  </View>
                )}
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={[styles.modalSubmitBtn, { flex: 1 }]}
                  onPress={() => setViewingTask(null)}
                >
                  <Text style={styles.modalSubmitText}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </KeyboardAvoidingView>
        </Modal>
      )}

      {/* FULL-SCREEN: Admin Create & Assign Task */}
      <Modal visible={createOpen} animationType="slide" onRequestClose={() => setCreateOpen(false)}>
        <View style={styles.container}>
          <View style={styles.topBar}>
            <TouchableOpacity onPress={() => setCreateOpen(false)} style={styles.backBtn}>
              <Ionicons name="arrow-back" size={20} color={themeTokens.colors.primaryDark} />
            </TouchableOpacity>
            <Text style={styles.topBarTitle}>Assign New Task</Text>
            <View style={{ width: 32 }} />
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.inputLabel}>Task Title *</Text>
            <TextInput
              style={[styles.modalTextInput, { minHeight: 44, marginBottom: 12 }]}
              placeholder="e.g. Follow up with client or collect keys"
              value={newTitle}
              onChangeText={setNewTitle}
            />
            <Text style={styles.inputLabel}>Task Type</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {[
                { id: 'lead_assignment', label: 'Lead Assignment' },
                { id: 'followup_check', label: 'Follow-up Check' },
                { id: 'lockbox_audit', label: 'Lockbox Audit' },
                { id: 'key_handover', label: 'Key Handover' },
                { id: 'general', label: 'General' },
              ].map((t) => (
                <TouchableOpacity
                  key={t.id}
                  onPress={() => setNewTaskType(t.id)}
                  style={{
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: newTaskType === t.id ? '#1D4ED8' : '#CBD5E1',
                    backgroundColor: newTaskType === t.id ? '#EFF6FF' : '#FFFFFF',
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: newTaskType === t.id ? '#1D4ED8' : '#334155' }}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            <View style={{ flexDirection: 'row', gap: 10, marginBottom: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Priority Level</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {(['low', 'medium', 'high', 'urgent'] as const).map((p) => (
                    <TouchableOpacity
                      key={p}
                      onPress={() => setNewPriority(p)}
                      style={{
                        paddingHorizontal: 8,
                        paddingVertical: 6,
                        borderRadius: 8,
                        borderWidth: 1,
                        borderColor: newPriority === p ? '#1D4ED8' : '#CBD5E1',
                        backgroundColor: newPriority === p ? '#EFF6FF' : '#FFFFFF',
                      }}
                    >
                      <Text style={{ fontSize: 11, fontWeight: '700', color: newPriority === p ? '#1D4ED8' : '#334155' }}>
                        {p.toUpperCase()}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              <View style={{ width: 110 }}>
                <Text style={styles.inputLabel}>Response (Min)</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 40 }]}
                  keyboardType="numeric"
                  value={newSlaMinutes}
                  onChangeText={setNewSlaMinutes}
                  placeholder="30"
                />
              </View>
            </View>

            <SearchableSelectDropdown
              label="Assign To *"
              placeholder="Select Executive or Field Executive..."
              value={newAssigneeId}
              searchPlaceholder="Search by name or email..."
              options={staffUsers.map((u) => ({
                value: String(u.id || u._id),
                label: `${u.full_name} (${formatRoleLabel(u.role)})`,
                subtitle: u.email,
              }))}
              onSelect={(val) => setNewAssigneeId(val)}
            />
            <AutocompleteIdInput
              label="Target Client / Enquiry (Optional)"
              placeholder="Search enquiry or client..."
              value={newEnquiryId}
              onChangeId={(id, suggestion) => {
                setNewEnquiryId(id);
                if (suggestion?.title) setNewTargetClientName(suggestion.title);
                if (id) {
                  mobileApi.getEnquiry(id).then((enq: any) => {
                    if (enq?.customer_name) setNewTargetClientName(enq.customer_name);
                    if (enq?.customer_phone) setNewTargetClientPhone(enq.customer_phone);
                  }).catch(() => {});
                }
              }}
              entityType="enquiry"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Client Name</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 40 }]}
                  placeholder="Client name"
                  value={newTargetClientName}
                  onChangeText={setNewTargetClientName}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Client Phone</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 40 }]}
                  placeholder="Phone number"
                  keyboardType="phone-pad"
                  value={newTargetClientPhone}
                  onChangeText={setNewTargetClientPhone}
                />
              </View>
            </View>

            <AutocompleteIdInput
              label="Property & Asset Reference (Optional)"
              placeholder="Search property ID or society..."
              value={newPropertyId}
              onChangeId={(id, suggestion) => {
                setNewPropertyId(id);
                if (suggestion?.title) setNewAssetPref(suggestion.title);
                if (id) {
                  mobileApi.getProperty(id).then((prop: any) => {
                    if (prop?.expected_amount) setNewMonthlyBudget(`₹${Number(prop.expected_amount).toLocaleString('en-IN')}`);
                    if (prop?.property_type || prop?.society_name) {
                      setNewAssetPref(`${prop.property_type || ''} ${prop.society_name || ''}`.trim());
                    }
                  }).catch(() => {});
                }
              }}
              entityType="property"
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6, marginBottom: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Budget</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 40 }]}
                  placeholder="e.g. ₹28,000/mo"
                  value={newMonthlyBudget}
                  onChangeText={setNewMonthlyBudget}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.inputLabel}>Asset Spec</Text>
                <TextInput
                  style={[styles.modalTextInput, { minHeight: 40 }]}
                  placeholder="e.g. 3 BHK Semi"
                  value={newAssetPref}
                  onChangeText={setNewAssetPref}
                />
              </View>
            </View>

            <Text style={styles.inputLabel}>Lockbox Tag (Optional)</Text>
            <TextInput
              style={[styles.modalTextInput, { minHeight: 40, marginBottom: 10 }]}
              placeholder="e.g. LB-104"
              value={newLockboxTag}
              onChangeText={setNewLockboxTag}
            />
            <Text style={[styles.inputLabel, { marginTop: 10 }]}>Instructions / Details</Text>
            <TextInput
              style={styles.modalTextInput}
              placeholder="Task notes or instructions..."
              value={newDesc}
              onChangeText={setNewDesc}
              multiline
            />
            <TouchableOpacity
              disabled={creatingTask}
              style={[styles.modalSubmitBtn, { marginTop: 16 }]}
              onPress={handleCreateTask}
            >
              <Text style={styles.modalSubmitText}>{creatingTask ? 'Assigning...' : 'Create & Assign Task'}</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8F9FD',
    paddingTop: STATUSBAR_HEIGHT,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFF6FF',
  },
  backBtn: {
    padding: 6,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  tabsRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#EFF6FF',
    gap: 8,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    gap: 6,
  },
  tabPillActive: {
    backgroundColor: '#1D4ED8',
  },
  tabPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#6B7280',
  },
  tabPillTextActive: {
    color: '#FFFFFF',
  },
  tabCountBadge: {
    backgroundColor: '#E5E7EB',
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 10,
  },
  tabCountBadgeActive: {
    backgroundColor: 'rgba(255,255,255,0.25)',
  },
  tabCountText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#4B5563',
  },
  tabCountTextActive: {
    color: '#FFFFFF',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 16,
  },
  // Branch Notice Card matching Stitch Image 8
  branchNoticeCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 8,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  noticeHeaderRow: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
  },
  noticeIconBox: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  noticeKickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  noticeKicker: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  noticeDate: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  noticeHeadline: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginTop: 2,
  },
  noticeBody: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  noticeLinkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 4,
  },
  noticeLinkText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  // Section Header matching Stitch Image 8
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#1D4ED8',
    letterSpacing: 0.5,
  },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
  slaWatchText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#D97706',
  },
  // Operational Directive Card matching Stitch Image 8
  directiveCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 12,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  directiveTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assignedByText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1D4ED8',
    flex: 1,
  },
  timestampText: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  directiveTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#111827',
  },
  statusSlaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 12,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#1D4ED8',
  },
  statusPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  slaLabelText: {
    fontSize: 11,
    color: '#6B7280',
    fontWeight: '500',
  },
  detailsBox: {
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F3F4F6',
  },
  detailsGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  gridCol: {
    flex: 1,
  },
  gridLabel: {
    fontSize: 11,
    color: '#9CA3AF',
    marginBottom: 2,
  },
  gridValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1F2937',
  },
  lockboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EFF6FF',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  lockboxText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  actionButtonsCol: {
    gap: 8,
    marginTop: 4,
  },
  // Dark slate button matching Stitch theme
  primaryActionButton: {
    backgroundColor: '#1D4ED8',
    height: 44,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 0,
    elevation: 0,
  },
  primaryActionText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  // Soft secondary button matching Stitch theme
  secondaryActionButton: {
    backgroundColor: '#EFF6FF',
    height: 42,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryActionText: {
    color: '#1D4ED8',
    fontSize: 13,
    fontWeight: '700',
  },
  // Empty State
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#EFF6FF',
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#4B5563',
    marginTop: 8,
  },
  emptySubtitle: {
    fontSize: 12,
    color: '#9CA3AF',
    marginTop: 2,
    textAlign: 'center',
  },
  // Notification cards
  notificationCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    gap: 4,
  },
  notificationCardUnread: {
    backgroundColor: '#F5F6FB',
    borderColor: '#D4D7E8',
  },
  notifTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  notifTypePill: {
    backgroundColor: '#EFF6FF',
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 10,
  },
  notifTypeText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  notifTime: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  notifTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
  },
  notifBody: {
    fontSize: 12,
    color: '#4B5563',
    lineHeight: 16,
  },
  // Announcement Full Card
  announcementFullCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#EFF6FF',
    borderLeftWidth: 4,
    borderLeftColor: '#1D4ED8',
    gap: 6,
  },
  announcementHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  announcementAudience: {
    fontSize: 10,
    fontWeight: '800',
    color: '#1D4ED8',
  },
  announcementDate: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  announcementTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1F2937',
  },
  announcementBody: {
    fontSize: 13,
    color: '#4B5563',
    lineHeight: 18,
  },
  announcementAuthor: {
    fontSize: 11,
    color: '#9CA3AF',
    marginTop: 4,
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.32)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  modalBox: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 20,
    maxHeight: '88%',
    gap: 12,
    elevation: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#1F2937',
  },
  modalTaskTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#374151',
  },
  modalTextInput: {
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    padding: 10,
    fontSize: 13,
    textAlignVertical: 'top',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
    alignItems: 'center',
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    color: '#64748B',
    fontWeight: '600',
  },
  modalSubmitBtn: {
    flex: 1.6,
    minHeight: 44,
    backgroundColor: '#1D4ED8',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  detailKey: {
    fontSize: 12,
    color: '#6B7280',
    fontWeight: '600',
  },
  detailVal: {
    fontSize: 12,
    color: '#1F2937',
    fontWeight: '700',
    flex: 1,
    textAlign: 'right',
  },
});
