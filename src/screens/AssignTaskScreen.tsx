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
  AppState,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { themeTokens } from '../theme/tokens';
import {
  mobileApi,
  MobileTask,
  MobileUser,
  AutocompleteSuggestion,
} from '../services/api';

const STATUSBAR_HEIGHT = Platform.OS === 'android' ? Math.max(RNStatusBar.currentHeight || 0, 38) : 0;

interface AssignTaskScreenProps {
  currentUser?: any;
  onClose?: () => void;
}

export const AssignTaskScreen: React.FC<AssignTaskScreenProps> = ({
  currentUser,
  onClose,
}) => {
  const userRole = (currentUser?.role || '').toLowerCase();
  const currentUserId = String(currentUser?.id || currentUser?._id || '');

  const [tasks, setTasks] = useState<MobileTask[]>([]);
  const [executives, setExecutives] = useState<MobileUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Assign Form Modal
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState<'lead_assignment' | 'site_inspection' | 'key_custody' | 'general_task'>('lead_assignment');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [newTaskDueMins, setNewTaskDueMins] = useState<number>(60);
  const [newTaskClientName, setNewTaskClientName] = useState('');
  const [newTaskClientPhone, setNewTaskClientPhone] = useState('');
  const [newTaskPropertyId, setNewTaskPropertyId] = useState('');
  const [newTaskInstructions, setNewTaskInstructions] = useState('');
  const [submittingAssign, setSubmittingAssign] = useState(false);

  // Search & select states for Client and Property
  const [clientSearch, setClientSearch] = useState('');
  const [clientSuggestions, setClientSuggestions] = useState<AutocompleteSuggestion[]>([]);
  const [propSearch, setPropSearch] = useState('');
  const [propSuggestions, setPropSuggestions] = useState<AutocompleteSuggestion[]>([]);

  // View task details modal
  const [viewingTask, setViewingTask] = useState<MobileTask | null>(null);

  const loadData = async () => {
    try {
      const [tasksRes, usersRes] = await Promise.all([
        mobileApi.getTasks(),
        mobileApi.getUsers(),
      ]);
      const allTasks = tasksRes.items || [];
      // Show tasks assigned by this user (or all team tasks for Super Admin)
      const teamTasks = allTasks.filter((t) =>
        userRole === 'super_admin'
          ? String(t.assigned_to) !== currentUserId
          : String(t.assigned_by) === currentUserId
      );
      setTasks(teamTasks);

      const staff = (usersRes || []).filter(
        (u) => (u as any).is_active !== false && u.role !== 'super_admin'
      );
      setExecutives(staff);
      if (staff.length > 0 && !newTaskAssignee) {
        setNewTaskAssignee(staff[0].id);
      }
    } catch (err: any) {
      console.warn('Failed to load assign task screen:', err.message);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') loadData();
    });
    return () => sub.remove();
  }, []);

  const handleRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  const handleClientSearchChange = async (text: string) => {
    setClientSearch(text);
    setNewTaskClientName(text);
    if (text.trim().length >= 1) {
      try {
        const res = await mobileApi.getSuggestions(text.trim(), 'customer', 6);
        setClientSuggestions(res.suggestions || []);
      } catch {
        setClientSuggestions([]);
      }
    } else {
      setClientSuggestions([]);
    }
  };

  const handlePropSearchChange = async (text: string) => {
    setPropSearch(text);
    setNewTaskPropertyId(text);
    if (text.trim().length >= 1) {
      try {
        const res = await mobileApi.getSuggestions(text.trim(), 'property', 6);
        setPropSuggestions(res.suggestions || []);
      } catch {
        setPropSuggestions([]);
      }
    } else {
      setPropSuggestions([]);
    }
  };

  const resetForm = () => {
    setNewTaskTitle('');
    setNewTaskClientName('');
    setNewTaskClientPhone('');
    setNewTaskPropertyId('');
    setNewTaskInstructions('');
    setClientSearch('');
    setClientSuggestions([]);
    setPropSearch('');
    setPropSuggestions([]);
  };

  const handleCreateTask = async () => {
    if (!newTaskTitle.trim()) {
      Alert.alert('Required', 'Please enter a task title.');
      return;
    }
    if (!newTaskAssignee) {
      Alert.alert('Required', 'Please select an executive to assign this task to.');
      return;
    }
    setSubmittingAssign(true);
    try {
      const created = await mobileApi.createTask({
        title: newTaskTitle.trim(),
        task_type: newTaskType,
        assigned_to: newTaskAssignee,
        priority: newTaskPriority,
        sla_minutes: newTaskDueMins,
        target_client_name: newTaskClientName.trim() || undefined,
        target_client_phone: newTaskClientPhone.trim() || undefined,
        property_id: newTaskPropertyId.trim().toUpperCase() || undefined,
        instructions: newTaskInstructions.trim() || undefined,
      });
      Alert.alert('Task Assigned', `Task #${created.task_id} assigned to ${created.assigned_name || 'Executive'}.`);
      setAssignModalOpen(false);
      resetForm();
      loadData();
    } catch (err: any) {
      Alert.alert('Assign Failed', err.message || 'Could not assign task.');
    } finally {
      setSubmittingAssign(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        {onClose ? (
          <TouchableOpacity onPress={onClose} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={20} color={themeTokens.colors.primaryDark} />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 32 }} />
        )}
        <Text style={styles.topBarTitle}>Assign Task</Text>
        <TouchableOpacity
          style={styles.headerAddBtn}
          onPress={() => setAssignModalOpen(true)}
        >
          <Ionicons name="add" size={16} color="#FFFFFF" />
          <Text style={styles.headerAddBtnText}>New Task</Text>
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollArea}
        contentContainerStyle={styles.scrollContent}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        <View style={styles.infoBanner}>
          <Ionicons name="send" size={16} color="#1D4ED8" />
          <Text style={styles.infoBannerText}>
            Tasks you assign to executives appear here. Your own tasks stay separate in My Tasks.
          </Text>
        </View>

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>TASKS ASSIGNED BY YOU ({tasks.length})</Text>
        </View>

        {loading && !refreshing ? (
          <ActivityIndicator size="small" color={themeTokens.colors.primaryDark} style={{ marginVertical: 24 }} />
        ) : tasks.length === 0 ? (
          <View style={styles.emptyCard}>
            <Ionicons name="send-outline" size={34} color="#9CA3AF" />
            <Text style={styles.emptyTitle}>No Tasks Assigned Yet</Text>
            <Text style={styles.emptySubtitle}>
              Tap &quot;+ New Task&quot; above to assign a task to an executive.
            </Text>
            <TouchableOpacity
              style={styles.emptyAssignBtn}
              onPress={() => setAssignModalOpen(true)}
            >
              <Ionicons name="add" size={16} color="#FFFFFF" />
              <Text style={styles.emptyAssignBtnText}>Assign First Task</Text>
            </TouchableOpacity>
          </View>
        ) : (
          tasks.map((task) => {
            const isDone = task.status === 'completed';
            const isAck = task.status === 'acknowledged';
            return (
              <View key={task.id || task.task_id} style={styles.taskCard}>
                <View style={styles.taskTopRow}>
                  <Ionicons name="person-circle" size={16} color="#1D4ED8" />
                  <Text style={styles.assignedToText} numberOfLines={1}>
                    To: {task.assigned_name || task.assigned_to}
                    {userRole === 'super_admin' && task.assigned_by_name ? ` • By ${task.assigned_by_name}` : ''}
                  </Text>
                  <Text style={styles.timestampText}>
                    {new Date(task.created_at).toLocaleDateString('en-IN', { month: 'short', day: 'numeric' })}
                  </Text>
                </View>

                <Text style={styles.taskTitle} numberOfLines={2}>
                  {task.title}
                </Text>

                <View style={styles.statusRow}>
                  <View
                    style={[
                      styles.statusPill,
                      isDone
                        ? { backgroundColor: '#DEF7EC' }
                        : isAck
                        ? { backgroundColor: '#E0E7FF' }
                        : { backgroundColor: '#FEF3C7' },
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusPillText,
                        isDone
                          ? { color: '#03543F' }
                          : isAck
                          ? { color: '#3730A3' }
                          : { color: '#92400E' },
                      ]}
                    >
                      {task.status.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={styles.timeLimitText}>Due within {task.sla_minutes} mins</Text>
                </View>

                {(task.target_client_name || task.property_id) && (
                  <Text style={styles.metaText} numberOfLines={1}>
                    {task.target_client_name ? `Client: ${task.target_client_name}` : ''}
                    {task.target_client_name && task.property_id ? ' • ' : ''}
                    {task.property_id ? `Property #${task.property_id}` : ''}
                  </Text>
                )}

                {task.instructions ? (
                  <Text style={styles.instructionsText} numberOfLines={2}>
                    {task.instructions}
                  </Text>
                ) : null}

                <TouchableOpacity
                  style={styles.viewDetailsBtn}
                  onPress={() => setViewingTask(task)}
                >
                  <Ionicons name="information-circle-outline" size={16} color="#1D4ED8" />
                  <Text style={styles.viewDetailsBtnText}>View Details</Text>
                </TouchableOpacity>
              </View>
            );
          })
        )}
      </ScrollView>

      {/* Assign New Task Modal */}
      {assignModalOpen && (
        <Modal visible={assignModalOpen} animationType="slide" transparent>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
            <View style={styles.modalOverlay}>
              <View style={styles.modalBox}>
                <View style={styles.modalHeader}>
                  <Text style={styles.modalHeaderTitle}>Assign Task to Executive</Text>
                  <TouchableOpacity onPress={() => setAssignModalOpen(false)}>
                    <Ionicons name="close" size={20} color="#6B7280" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ maxHeight: 460 }}>
                  <View style={{ gap: 10 }}>
                    <Text style={styles.inputLabel}>Task Title *</Text>
                    <TextInput
                      style={[styles.modalTextInput, { minHeight: 42 }]}
                      placeholder="e.g. Follow up with client for 3BHK visit"
                      value={newTaskTitle}
                      onChangeText={setNewTaskTitle}
                    />

                    <Text style={styles.inputLabel}>Assign To Executive *</Text>
                    {executives.length === 0 ? (
                      <Text style={{ fontSize: 12, color: '#DC2626' }}>No active executives found.</Text>
                    ) : (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {executives.map((exec) => {
                          const selected = newTaskAssignee === exec.id;
                          return (
                            <TouchableOpacity
                              key={exec.id}
                              onPress={() => setNewTaskAssignee(exec.id)}
                              style={[
                                styles.chip,
                                selected && styles.chipActive,
                              ]}
                            >
                              <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                                {exec.full_name} ({exec.role.replace('_', ' ')})
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </View>
                    )}

                    <Text style={styles.inputLabel}>Priority</Text>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {(['low', 'medium', 'high', 'urgent'] as const).map((p) => {
                        const selected = newTaskPriority === p;
                        return (
                          <TouchableOpacity
                            key={p}
                            onPress={() => setNewTaskPriority(p)}
                            style={[
                              styles.chip,
                              selected && { borderColor: '#1D4ED8', backgroundColor: '#1D4ED8' },
                            ]}
                          >
                            <Text style={[styles.chipText, { textTransform: 'uppercase' }, selected && { color: '#FFFFFF' }]}>
                              {p}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <Text style={styles.inputLabel}>Task Type</Text>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {[
                        { id: 'lead_assignment', label: 'Lead Follow-up' },
                        { id: 'site_inspection', label: 'Site Visit' },
                        { id: 'key_custody', label: 'Key Handover' },
                        { id: 'general_task', label: 'General Task' },
                      ].map((tt) => {
                        const selected = newTaskType === tt.id;
                        return (
                          <TouchableOpacity
                            key={tt.id}
                            onPress={() => setNewTaskType(tt.id as any)}
                            style={[styles.chip, selected && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                              {tt.label}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <Text style={styles.inputLabel}>Time Limit (Minutes)</Text>
                    <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                      {[15, 30, 60, 120, 240].map((m) => {
                        const selected = newTaskDueMins === m;
                        return (
                          <TouchableOpacity
                            key={m}
                            onPress={() => setNewTaskDueMins(m)}
                            style={[styles.chip, selected && styles.chipActive]}
                          >
                            <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                              {m} mins
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    {/* Client Search & Select */}
                    <Text style={styles.inputLabel}>Client (Search & Select, Optional)</Text>
                    <View style={styles.searchInputRow}>
                      <Ionicons name="search" size={15} color="#64748B" style={{ marginRight: 6 }} />
                      <TextInput
                        style={{ flex: 1, fontSize: 13, paddingVertical: 8 }}
                        placeholder="Search client name or phone..."
                        value={clientSearch}
                        onChangeText={handleClientSearchChange}
                      />
                      {clientSearch.length > 0 && (
                        <TouchableOpacity
                          onPress={() => {
                            setClientSearch('');
                            setNewTaskClientName('');
                            setNewTaskClientPhone('');
                            setClientSuggestions([]);
                          }}
                        >
                          <Ionicons name="close-circle" size={16} color="#94A3B8" />
                        </TouchableOpacity>
                      )}
                    </View>
                    {clientSuggestions.length > 0 && (
                      <View style={styles.suggestionsBox}>
                        {clientSuggestions.map((sug) => (
                          <TouchableOpacity
                            key={sug.id}
                            style={styles.suggestionItem}
                            onPress={() => {
                              const nameOnly = sug.title.split('•')[0].trim();
                              const phoneMatch = sug.subtitle?.match(/(\+?\d[\d\s-]{8,})/);
                              setNewTaskClientName(nameOnly);
                              setClientSearch(nameOnly);
                              if (phoneMatch) setNewTaskClientPhone(phoneMatch[1].trim());
                              setClientSuggestions([]);
                            }}
                          >
                            <Text style={styles.suggestionTitle}>{sug.title}</Text>
                            <Text style={styles.suggestionSub}>{sug.subtitle}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}

                    <Text style={styles.inputLabel}>Client Phone (Optional)</Text>
                    <TextInput
                      style={[styles.modalTextInput, { minHeight: 40 }]}
                      placeholder="Auto-filled on client select or type number"
                      keyboardType="phone-pad"
                      value={newTaskClientPhone}
                      onChangeText={setNewTaskClientPhone}
                    />

                    {/* Property Search & Select */}
                    <Text style={styles.inputLabel}>Property (Search & Select, Optional)</Text>
                    <View style={styles.searchInputRow}>
                      <Ionicons name="search" size={15} color="#64748B" style={{ marginRight: 6 }} />
                      <TextInput
                        style={{ flex: 1, fontSize: 13, paddingVertical: 8 }}
                        placeholder="Search Property ID, society, or location..."
                        value={propSearch}
                        onChangeText={handlePropSearchChange}
                      />
                      {propSearch.length > 0 && (
                        <TouchableOpacity
                          onPress={() => {
                            setPropSearch('');
                            setNewTaskPropertyId('');
                            setPropSuggestions([]);
                          }}
                        >
                          <Ionicons name="close-circle" size={16} color="#94A3B8" />
                        </TouchableOpacity>
                      )}
                    </View>
                    {propSuggestions.length > 0 && (
                      <View style={styles.suggestionsBox}>
                        {propSuggestions.map((sug) => (
                          <TouchableOpacity
                            key={sug.id}
                            style={styles.suggestionItem}
                            onPress={() => {
                              setNewTaskPropertyId(sug.id);
                              setPropSearch(`${sug.id} • ${sug.title}`);
                              setPropSuggestions([]);
                            }}
                          >
                            <Text style={[styles.suggestionTitle, { color: '#1D4ED8' }]}>#{sug.id} — {sug.title}</Text>
                            <Text style={styles.suggestionSub}>{sug.subtitle}</Text>
                          </TouchableOpacity>
                        ))}
                      </View>
                    )}

                    <Text style={styles.inputLabel}>Instructions / Notes (Optional)</Text>
                    <TextInput
                      style={[styles.modalTextInput, { minHeight: 72 }]}
                      placeholder="Specific instructions for the executive..."
                      multiline
                      value={newTaskInstructions}
                      onChangeText={setNewTaskInstructions}
                    />
                  </View>
                </ScrollView>

                <View style={styles.modalFooter}>
                  <TouchableOpacity
                    style={styles.modalCancelBtn}
                    onPress={() => setAssignModalOpen(false)}
                  >
                    <Text style={styles.modalCancelText}>Cancel</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.modalSubmitBtn, submittingAssign && { opacity: 0.7 }]}
                    onPress={handleCreateTask}
                    disabled={submittingAssign}
                  >
                    {submittingAssign ? (
                      <ActivityIndicator size="small" color="#FFFFFF" />
                    ) : (
                      <Text style={styles.modalSubmitText}>Assign Task</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      )}

      {/* View Task Details Modal */}
      {viewingTask && (
        <Modal visible={Boolean(viewingTask)} animationType="fade" transparent>
          <View style={styles.modalOverlay}>
            <View style={styles.modalBox}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalHeaderTitle}>Task #{viewingTask.task_id}</Text>
                <TouchableOpacity onPress={() => setViewingTask(null)}>
                  <Ionicons name="close" size={20} color="#6B7280" />
                </TouchableOpacity>
              </View>
              <ScrollView style={{ maxHeight: 340 }}>
                <Text style={{ fontSize: 15, fontWeight: '800', color: '#1D4ED8', marginBottom: 10 }}>
                  {viewingTask.title}
                </Text>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Assigned To:</Text>
                  <Text style={styles.detailVal}>{viewingTask.assigned_name || viewingTask.assigned_to}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Status:</Text>
                  <Text style={styles.detailVal}>{viewingTask.status.toUpperCase()}</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailKey}>Time Limit:</Text>
                  <Text style={styles.detailVal}>{viewingTask.sla_minutes} Minutes</Text>
                </View>
                {viewingTask.target_client_name && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Client:</Text>
                    <Text style={styles.detailVal}>{viewingTask.target_client_name}</Text>
                  </View>
                )}
                {viewingTask.target_client_phone && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Phone:</Text>
                    <Text style={styles.detailVal}>{viewingTask.target_client_phone}</Text>
                  </View>
                )}
                {viewingTask.property_id && (
                  <View style={styles.detailRow}>
                    <Text style={styles.detailKey}>Property:</Text>
                    <Text style={styles.detailVal}>#{viewingTask.property_id}</Text>
                  </View>
                )}
                {viewingTask.instructions && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.detailKey}>Instructions:</Text>
                    <Text style={[styles.detailVal, { marginTop: 2 }]}>{viewingTask.instructions}</Text>
                  </View>
                )}
                {viewingTask.completion_remarks && (
                  <View style={{ marginTop: 8 }}>
                    <Text style={styles.detailKey}>Completion Notes:</Text>
                    <Text style={[styles.detailVal, { marginTop: 2, color: '#059669' }]}>{viewingTask.completion_remarks}</Text>
                  </View>
                )}
              </ScrollView>
              <TouchableOpacity
                style={[styles.modalSubmitBtn, { flex: 0, marginTop: 10 }]}
                onPress={() => setViewingTask(null)}
              >
                <Text style={styles.modalSubmitText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>
      )}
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
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    padding: 6,
  },
  topBarTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  headerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  headerAddBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 30,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    padding: 10,
    borderRadius: 10,
  },
  infoBannerText: {
    flex: 1,
    fontSize: 12,
    color: '#1E40AF',
    fontWeight: '500',
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#475569',
    letterSpacing: 0.6,
  },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 8,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  emptySubtitle: {
    fontSize: 12,
    color: themeTokens.colors.textSecondary,
    textAlign: 'center',
  },
  emptyAssignBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    marginTop: 6,
  },
  emptyAssignBtnText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  taskCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    gap: 6,
  },
  taskTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  assignedToText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  timestampText: {
    fontSize: 11,
    color: '#64748B',
  },
  taskTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: themeTokens.colors.textPrimary,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  statusPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '800',
  },
  timeLimitText: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
  },
  metaText: {
    fontSize: 12,
    color: '#475569',
  },
  instructionsText: {
    fontSize: 12,
    color: '#64748B',
    fontStyle: 'italic',
  },
  viewDetailsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#EFF6FF',
    marginTop: 4,
  },
  viewDetailsBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1D4ED8',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.35)',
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
    padding: 18,
    maxHeight: '90%',
    gap: 10,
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
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: 8,
    paddingHorizontal: 10,
    backgroundColor: '#FFFFFF',
  },
  suggestionsBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    padding: 6,
    gap: 4,
  },
  suggestionItem: {
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 6,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  suggestionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1E293B',
  },
  suggestionSub: {
    fontSize: 11,
    color: '#64748B',
  },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    backgroundColor: '#FFFFFF',
  },
  chipActive: {
    borderColor: '#1D4ED8',
    backgroundColor: '#EFF6FF',
  },
  chipText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#374151',
  },
  chipTextActive: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  modalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    alignItems: 'center',
  },
  modalCancelBtn: {
    flex: 1,
    minHeight: 44,
    paddingVertical: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D1D5DB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#374151',
  },
  modalSubmitBtn: {
    flex: 1.5,
    minHeight: 44,
    paddingVertical: 11,
    borderRadius: 8,
    backgroundColor: '#1D4ED8',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalSubmitText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  detailKey: {
    fontSize: 12,
    fontWeight: '700',
    color: '#64748B',
  },
  detailVal: {
    fontSize: 12,
    fontWeight: '600',
    color: '#1E293B',
  },
});
