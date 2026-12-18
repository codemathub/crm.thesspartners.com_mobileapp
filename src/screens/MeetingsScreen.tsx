import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Alert,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerField } from '../components/DateTimePickerModal';
import { mobileApi, onDataMutated } from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';
import { SearchableSelectDropdown } from '../components/SearchableSelectDropdown';
import { formatRoleLabel } from '../utils/terminology';
import { ToastHost } from '../components/ToastHost';
import { showToast } from '../utils/toast';

interface MeetingsScreenProps {
  onClose?: () => void;
  userRole?: string;
}

export const MeetingsScreen: React.FC<MeetingsScreenProps> = ({ onClose, userRole = 'executive' }) => {
  const [meetings, setMeetings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Schedule new meeting
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [enqId, setEnqId] = useState('');
  const [propId, setPropId] = useState('');
  const [notes, setNotes] = useState('');

  // Deal Close modal
  const [dealMeeting, setDealMeeting] = useState<any | null>(null);
  const [ownerAsk, setOwnerAsk] = useState('');
  const [customerSays, setCustomerSays] = useState('');
  const [finalPrice, setFinalPrice] = useState('');
  const [tokenAmount, setTokenAmount] = useState('');
  const [tokenReceived, setTokenReceived] = useState(false);
  const [tokenReceiptShared, setTokenReceiptShared] = useState(false);
  const [followupMeeting, setFollowupMeeting] = useState<any | null>(null);
  const [followupNotes, setFollowupNotes] = useState('');
  const [failMeeting, setFailMeeting] = useState<any | null>(null);
  const [failReason, setFailReason] = useState('');
  const [reschedMeeting, setReschedMeeting] = useState<any | null>(null);
  const [reschedAt, setReschedAt] = useState('');
  const [reschedReason, setReschedReason] = useState('');
  const [notifyMeeting, setNotifyMeeting] = useState<any | null>(null);
  const [notifyNotes, setNotifyNotes] = useState('');
  const [assignMeetingItem, setAssignMeetingItem] = useState<any | null>(null);
  const [assignUserId, setAssignUserId] = useState('');
  const [assignNotes, setAssignNotes] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [staffUsers, setStaffUsers] = useState<any[]>([]);
  const [respUserId, setRespUserId] = useState('');
  const [respUserName, setRespUserName] = useState('');
  const [saving, setSaving] = useState(false);
  const [timelineMeeting, setTimelineMeeting] = useState<any | null>(null);
  const [timelineEvents, setTimelineEvents] = useState<any[]>([]);
  const [timelineLoading, setTimelineLoading] = useState(false);

  const openMeetingTimeline = async (m: any) => {
    setTimelineMeeting(m);
    setTimelineLoading(true);
    try {
      const res = await mobileApi.getMeetingTimeline(m.id);
      setTimelineEvents(res.items || []);
    } catch {
      setTimelineEvents([]);
    } finally {
      setTimelineLoading(false);
    }
  };

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mobileApi.getMeetings(statusFilter !== 'all' ? { status: statusFilter } : {});
      setMeetings(res.items || []);
    } catch (err: any) {
      showToast('Error', err.message || 'Could not load meetings', 'error');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadMeetings();
    const unsubMutation = onDataMutated(() => {
      loadMeetings();
    });
    const timer = setInterval(loadMeetings, 15000);
    mobileApi.getUsers('All').then((r: any) => {
      const list = r?.items || r || [];
      setStaffUsers(list.filter((u: any) =>
        ['super_admin', 'admin', 'executive', 'field_executive'].includes(String(u.role || '').toLowerCase()) &&
        String(u.account_status || 'active').toLowerCase() === 'active'
      ));
    }).catch(() => {});
    return () => {
      unsubMutation();
      clearInterval(timer);
    };
  }, [loadMeetings]);

  const handleSchedule = async () => {
    if (saving) return;
    if (!enqId.trim() || !propId.trim()) {
      showToast('Required', 'Please enter Enquiry ID and Property ID', 'error');
      return;
    }
    setSaving(true);
    try {
      await mobileApi.scheduleMeeting({
        enquiry_id: enqId.trim().toUpperCase(),
        property_id: propId.trim().toUpperCase(),
        scheduled_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
        notes: notes.trim() || undefined,
        responsible_user_id: respUserId || undefined,
        responsible_user_name: respUserName || undefined,
      } as any);
      setScheduleOpen(false);
      setEnqId('');
      setPropId('');
      setNotes('');
      setRespUserId('');
      setRespUserName('');
      loadMeetings();
    } catch (e: any) {
      showToast('Cannot Schedule Meeting', e?.message || 'Failed to schedule meeting.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeal = async () => {
    if (!dealMeeting || !finalPrice.trim()) {
      showToast('Required', 'Please enter Final Price', 'error');
      return;
    }
    try {
      await mobileApi.closeEnquiryDeal(dealMeeting.enquiry_id, {
        property_id: dealMeeting.property_id,
        meeting_id: dealMeeting.id,
        owner_ask: ownerAsk ? Number(ownerAsk) : undefined,
        customer_says: customerSays.trim() || undefined,
        final_price: Number(finalPrice),
        deal_amount: Number(finalPrice),
        token_amount: tokenAmount ? Number(tokenAmount) : undefined,
        token_checklist: {
          token_received: tokenReceived,
          token_receipt_shared: tokenReceiptShared,
        },
      });
      showToast('Moved to Closing Deals', 'Deal moved to Closing Deals.', 'success');
      setDealMeeting(null);
      loadMeetings();
    } catch (err: any) {
      showToast('Error', err.message || 'Could not close deal', 'error');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Meetings</Text>
          <Text style={styles.headerSub}>One active meeting per property and customer</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          {userRole !== 'field_executive' && (
            <TouchableOpacity style={styles.addBtn} onPress={() => setScheduleOpen(true)}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Schedule Meeting</Text>
            </TouchableOpacity>
          )}
          {onClose && (
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#0F172A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.tabWrap}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabBar}>
          {[
            { id: 'all', label: 'All Meetings' },
            { id: 'scheduled', label: 'Active' },
            { id: 'meeting_followup', label: 'Follow-up Required' },
            { id: 'deal_closed', label: 'Successful' },
            { id: 'meeting_fail', label: 'Unsuccessful' },
          ].map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.filterPill, statusFilter === t.id && styles.filterPillActive]}
              onPress={() => setStatusFilter(t.id)}
            >
              <Text style={[styles.filterText, statusFilter === t.id && styles.filterTextActive]} numberOfLines={1}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading ? (
        <ActivityIndicator size="large" color="#1D4ED8" style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={meetings}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 14, paddingBottom: 40 }}
          ListEmptyComponent={<Text style={{ textAlign: 'center', color: '#64748B', marginTop: 40 }}>No meetings found.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.card} activeOpacity={0.85} onPress={() => openMeetingTimeline(item)}>
              <View style={styles.rowBetween}>
                <Text style={styles.idText}>{item.id}</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={styles.statusText}>{item.status?.replace('_', ' ').toUpperCase()}</Text>
                  <TouchableOpacity onPress={() => openMeetingTimeline(item)}>
                    <Ionicons name="time-outline" size={16} color="#2563EB" />
                  </TouchableOpacity>
                  {(userRole === 'super_admin' || userRole === 'admin') && (
                    <TouchableOpacity
                      onPress={() => {
                        Alert.alert('Delete Meeting', `Delete meeting ${item.id}?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: async () => {
                              try {
                                await mobileApi.deleteMeeting(item.id);
                                loadMeetings();
                              } catch (e: any) {
                                showToast('Error', e?.message || 'Failed to delete', 'error');
                              }
                            },
                          },
                        ]);
                      }}
                    >
                      <Ionicons name="trash-outline" size={16} color="#DC2626" />
                    </TouchableOpacity>
                  )}
                </View>
              </View>
              <Text style={styles.nameText}>{item.customer_name || item.enquiry_id}</Text>
              <Text style={styles.subText}>Property: {item.property_label || item.property_id}</Text>
              <Text style={styles.subText}>When: {new Date(item.scheduled_at).toLocaleString()}</Text>
              <Text style={styles.subText}>By: {item.scheduled_by_name}</Text>
              {item.responsible_user_name ? (
                <Text style={styles.subText}>Assigned to: {item.responsible_user_name}</Text>
              ) : null}
              {item.field_notes ? (
                <Text style={[styles.subText, { color: '#1D4ED8', fontWeight: '600', marginTop: 4 }]}>
                  Field Note ({item.field_notified_by_name || 'Field Exec'}): {item.field_notes}
                </Text>
              ) : null}
              {(item.status === 'scheduled' || item.status === 'rescheduled' || item.status === 'meeting_followup') && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                  {userRole !== 'field_executive' ? (
                    <>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#16A34A', flex: 1, minWidth: '45%' }]}
                        onPress={async () => {
                          setDealMeeting(item);
                          setOwnerAsk('');
                          setCustomerSays('');
                          setFinalPrice('');
                          setTokenAmount('');
                          setTokenReceived(false);
                          setTokenReceiptShared(false);
                          if (item.property_id && item.property_id !== 'OTHER') {
                            try {
                              const prop = await mobileApi.getProperty(item.property_id);
                              if (prop?.expected_amount) setOwnerAsk(String(prop.expected_amount));
                            } catch {}
                          }
                        }}
                      >
                        <Text style={styles.actionText}>Meeting Successful</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#2563EB', flex: 1, minWidth: '45%' }]}
                        onPress={() => {
                          setFollowupMeeting(item);
                          setFollowupNotes('');
                        }}
                      >
                        <Text style={styles.actionText}>Follow-up</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#D97706', flex: 1, minWidth: '45%' }]}
                        onPress={() => {
                          setReschedMeeting(item);
                          setReschedAt('');
                          setReschedReason('');
                        }}
                      >
                        <Text style={styles.actionText}>Reschedule</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#0F766E', flex: 1, minWidth: '45%' }]}
                        onPress={() => {
                          setAssignMeetingItem(item);
                          setAssignUserId(item.responsible_user_id || '');
                          setAssignNotes(item.notes || '');
                        }}
                      >
                        <Text style={styles.actionText}>Assign</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.actionBtn, { backgroundColor: '#DC2626', flex: 1, minWidth: '45%' }]}
                        onPress={() => {
                          setFailMeeting(item);
                          setFailReason('');
                        }}
                      >
                        <Text style={styles.actionText}>Meeting Fail</Text>
                      </TouchableOpacity>
                    </>
                  ) : (
                    <TouchableOpacity
                      style={[styles.actionBtn, { backgroundColor: '#2563EB', flex: 1 }]}
                      onPress={() => {
                        setNotifyMeeting(item);
                        setNotifyNotes(item.field_notes || '');
                      }}
                    >
                      <Text style={styles.actionText}>Notify Executive (Write Notes)</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </TouchableOpacity>
          )}
        />
      )}

      <Modal visible={!!followupMeeting} animationType="slide" onRequestClose={() => setFollowupMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFollowupMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Meeting Follow-up</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.subText}>Record what happened in the meeting before progressing.</Text>
            <TextInput
              style={[styles.input, { height: 110, textAlignVertical: 'top', backgroundColor: '#fff' }]}
              placeholder="Mandatory meeting notes (client feedback, negotiation, next steps)..."
              value={followupNotes}
              onChangeText={setFollowupNotes}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setFollowupMeeting(null)}>
                <Text style={[styles.actionText, { color: '#475569' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: '#2563EB' }]}
                onPress={async () => {
                  if (!followupMeeting || followupNotes.trim().length < 3) {
                    showToast('Required', 'Please enter meeting notes.', 'error');
                    return;
                  }
                  try {
                    await mobileApi.completeMeeting(followupMeeting.id, { outcome: 'meeting_followup', notes: followupNotes.trim() });
                    setFollowupMeeting(null);
                    loadMeetings();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Failed to update meeting follow-up', 'error');
                  }
                }}
              >
                <Text style={styles.actionText}>Save Follow-up</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!failMeeting} animationType="slide" onRequestClose={() => setFailMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setFailMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Mark Meeting Unsuccessful</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.subText}>Please enter the reason why this meeting was unsuccessful.</Text>
            <TextInput
              style={[styles.input, { height: 110, textAlignVertical: 'top', backgroundColor: '#fff' }]}
              placeholder="Reason (e.g. Price mismatch, customer chose another property)..."
              value={failReason}
              onChangeText={setFailReason}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setFailMeeting(null)}>
                <Text style={[styles.actionText, { color: '#475569' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: '#DC2626' }]}
                onPress={async () => {
                  if (!failMeeting || failReason.trim().length < 2) {
                    showToast('Reason Required', 'Please enter a reason before marking this meeting as unsuccessful.', 'error');
                    return;
                  }
                  try {
                    await mobileApi.completeMeeting(failMeeting.id, { outcome: 'meeting_fail', reason: failReason.trim() });
                    setFailMeeting(null);
                    setFailReason('');
                    showToast('Meeting Updated', 'Marked as unsuccessful.', 'success');
                    loadMeetings();
                  } catch (e: any) {
                    showToast('Cannot Update Meeting', e?.message || 'Could not update meeting.', 'error');
                  }
                }}
              >
                <Text style={styles.actionText}>Confirm Unsuccessful</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!notifyMeeting} animationType="slide" onRequestClose={() => setNotifyMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setNotifyMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Notify Executive</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <Text style={styles.subText}>
              Write what happened in the meeting. The Executive will receive a notification to complete this meeting and start documentation.
            </Text>
            <TextInput
              style={[styles.input, { height: 130, textAlignVertical: 'top', backgroundColor: '#fff', marginTop: 12 }]}
              placeholder="Write mandatory meeting notes for Executive..."
              value={notifyNotes}
              onChangeText={setNotifyNotes}
              multiline
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setNotifyMeeting(null)}>
                <Text style={[styles.actionText, { color: '#475569' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: '#2563EB' }]}
                disabled={saving}
                onPress={async () => {
                  if (!notifyMeeting || notifyNotes.trim().length < 3) {
                    showToast('Required', 'Please enter meeting notes (at least 3 characters).', 'error');
                    return;
                  }
                  setSaving(true);
                  try {
                    await mobileApi.notifyExecutiveMeeting(notifyMeeting.id, { notes: notifyNotes.trim() });
                    showToast('Notified', 'Executive has been notified to complete this meeting.', 'success');
                    setNotifyMeeting(null);
                    loadMeetings();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Failed to notify executive', 'error');
                  } finally {
                    setSaving(false);
                  }
                }}
              >
                <Text style={styles.actionText}>{saving ? 'Sending...' : 'Send Notes & Notify'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!reschedMeeting} animationType="slide" onRequestClose={() => setReschedMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setReschedMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Reschedule Meeting</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <DateTimePickerField label="New Date & Time *" mode="datetime" value={reschedAt} onChangeValue={setReschedAt} />
            <TextInput
              style={[styles.input, { backgroundColor: '#fff' }]}
              placeholder="Mandatory reschedule reason..."
              value={reschedReason}
              onChangeText={setReschedReason}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 18 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setReschedMeeting(null)}>
                <Text style={[styles.actionText, { color: '#475569' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.actionBtn, { flex: 1, backgroundColor: '#D97706' }]}
                onPress={async () => {
                  if (!reschedMeeting || !reschedAt || !reschedReason.trim()) {
                    showToast('Required', 'New date/time and reason are required.', 'error');
                    return;
                  }
                  try {
                    await mobileApi.rescheduleMeeting(reschedMeeting.id, { scheduled_at: reschedAt, reason: reschedReason.trim() });
                    setReschedMeeting(null);
                    loadMeetings();
                  } catch (e: any) {
                    showToast('Error', e?.message || 'Failed to reschedule meeting', 'error');
                  }
                }}
              >
                <Text style={styles.actionText}>Confirm Reschedule</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={scheduleOpen} animationType="slide" onRequestClose={() => setScheduleOpen(false)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setScheduleOpen(false)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Schedule Meeting</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <AutocompleteIdInput
              label="Target Enquiry / Client"
              placeholder="Search enquiry ID, client, or phone..."
              value={enqId}
              onChangeId={setEnqId}
              entityType="enquiry"
              required
            />
            <AutocompleteIdInput
              label="Property ID"
              placeholder="Search property ID, society, unit..."
              value={propId}
              onChangeId={setPropId}
              entityType="property"
              required
            />
            <TextInput style={styles.input} placeholder="Notes / Location" value={notes} onChangeText={setNotes} />
            {staffUsers.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <SearchableSelectDropdown
                  label="Responsible Person"
                  placeholder="Responsible Person (Self / Default)"
                  clearLabel="Responsible Person (Self / Default)"
                  allowClear
                  value={respUserId}
                  searchPlaceholder="Search person by name..."
                  options={staffUsers.map((u: any) => ({
                    value: String(u.id || u._id),
                    label: `${u.full_name || u.email} (${formatRoleLabel(u.role)})`,
                    subtitle: u.email,
                  }))}
                  onSelect={(val, opt) => {
                    setRespUserId(val);
                    setRespUserName(opt ? opt.label : '');
                  }}
                />
              </View>
            )}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setScheduleOpen(false)}>
                <Text style={{ color: '#0F172A', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#1D4ED8' }, saving && { opacity: 0.6 }]} disabled={saving} onPress={handleSchedule}>
                <Text style={styles.actionText}>{saving ? 'Saving...' : 'Schedule'}</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!dealMeeting} animationType="slide" onRequestClose={() => setDealMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setDealMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Meeting Successful — {dealMeeting?.id}</Text>
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
            <TextInput style={[styles.input, { backgroundColor: '#fff' }]} placeholder="Owner Ask (₹)" keyboardType="numeric" value={ownerAsk} onChangeText={setOwnerAsk} />
            <TextInput style={[styles.input, { backgroundColor: '#fff' }]} placeholder="Customer Says (Offer/Notes)" value={customerSays} onChangeText={setCustomerSays} />
            <TextInput style={[styles.input, { backgroundColor: '#fff' }]} placeholder="Final Price (₹) *" keyboardType="numeric" value={finalPrice} onChangeText={setFinalPrice} />
            <TextInput style={[styles.input, { backgroundColor: '#fff' }]} placeholder="Token Amount (₹)" keyboardType="numeric" value={tokenAmount} onChangeText={setTokenAmount} />
            <View style={{ padding: 14, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: '#2563EB', borderStyle: 'dashed', marginTop: 10, alignItems: 'center' }}>
              <Text style={{ fontWeight: '700', fontSize: 13, color: '#0F172A' }}>Company Payment QR / UPI</Text>
              <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>Verify token payment via G² Brothers QR before ticking</Text>
            </View>
            <View style={styles.switchRow}>
              <Text>Token Payment Received</Text>
              <Switch value={tokenReceived} onValueChange={setTokenReceived} />
            </View>
            <View style={styles.switchRow}>
              <Text>Token Receipt Shared</Text>
              <Switch value={tokenReceiptShared} onValueChange={setTokenReceiptShared} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setDealMeeting(null)}>
                <Text style={{ color: '#0F172A', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#16A34A' }]} onPress={handleConfirmDeal}>
                <Text style={styles.actionText}>Move to Closing Deals</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!timelineMeeting} animationType="slide" onRequestClose={() => setTimelineMeeting(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setTimelineMeeting(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Meeting Timeline — {timelineMeeting?.id}</Text>
            </TouchableOpacity>
          </View>
          {timelineLoading ? (
            <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 40 }} />
          ) : (
            <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
              {timelineMeeting && (
                <View style={[styles.card, { backgroundColor: '#FFFFFF', marginBottom: 14 }]}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.idText}>{timelineMeeting.id}</Text>
                    <Text style={styles.statusText}>{timelineMeeting.status?.replace('_', ' ').toUpperCase()}</Text>
                  </View>
                  <Text style={[styles.nameText, { marginTop: 4 }]}>{timelineMeeting.customer_name || timelineMeeting.enquiry_id}</Text>
                  <Text style={styles.subText}>Property: {timelineMeeting.property_label || timelineMeeting.property_id}</Text>
                  <Text style={styles.subText}>When: {new Date(timelineMeeting.scheduled_at).toLocaleString()}</Text>
                  {timelineMeeting.location ? <Text style={styles.subText}>Location: {timelineMeeting.location}</Text> : null}
                  <Text style={styles.subText}>Scheduled By: {timelineMeeting.scheduled_by_name}</Text>
                  {timelineMeeting.responsible_user_name ? (
                    <Text style={styles.subText}>Responsible: {timelineMeeting.responsible_user_name}</Text>
                  ) : null}
                  {timelineMeeting.notes ? (
                    <Text style={[styles.subText, { color: '#0F172A', marginTop: 6 }]}>Notes: {timelineMeeting.notes}</Text>
                  ) : null}
                  {timelineMeeting.field_notes ? (
                    <Text style={[styles.subText, { color: '#1D4ED8', fontWeight: '600', marginTop: 4 }]}>
                      Field Note ({timelineMeeting.field_notified_by_name || 'Field Exec'}): {timelineMeeting.field_notes}
                    </Text>
                  ) : null}
                  {timelineMeeting.reschedule_reason ? (
                    <Text style={[styles.subText, { color: '#B45309', marginTop: 4 }]}>
                      Reschedule Reason: {timelineMeeting.reschedule_reason}
                    </Text>
                  ) : null}
                  {timelineMeeting.outcome_reason ? (
                    <Text style={[styles.subText, { color: '#DC2626', marginTop: 4 }]}>
                      Outcome Reason: {timelineMeeting.outcome_reason}
                    </Text>
                  ) : null}
                  {(timelineMeeting.token_amount != null || timelineMeeting.token_notes) ? (
                    <Text style={[styles.subText, { color: '#166534', fontWeight: '600', marginTop: 4 }]}>
                      Token: {timelineMeeting.token_amount != null ? `₹${Number(timelineMeeting.token_amount).toLocaleString('en-IN')}` : ''}
                      {timelineMeeting.token_notes ? ` (${timelineMeeting.token_notes})` : ''}
                    </Text>
                  ) : null}
                  {timelineMeeting.completed_by_name ? (
                    <Text style={[styles.subText, { marginTop: 4 }]}>
                      Completed By: {timelineMeeting.completed_by_name}
                      {timelineMeeting.completed_at ? ` • ${new Date(timelineMeeting.completed_at).toLocaleString()}` : ''}
                    </Text>
                  ) : null}
                </View>
              )}

              <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E293B', marginBottom: 8 }}>
                Activity History ({timelineEvents.length})
              </Text>
              {timelineEvents.length === 0 ? (
                <Text style={{ textAlign: 'center', color: '#64748B', marginTop: 20 }}>No timeline events yet.</Text>
              ) : (
                timelineEvents.map((ev, idx) => (
                  <View key={idx} style={[styles.card, { borderLeftWidth: 4, borderLeftColor: '#2563EB' }]}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.idText}>{String(ev.event_type || '').replace(/\./g, ' • ').replace(/_/g, ' ').toUpperCase()}</Text>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>
                        {ev.created_at ? new Date(ev.created_at).toLocaleString() : ''}
                      </Text>
                    </View>
                    <Text style={styles.nameText}>{ev.message}</Text>
                    <Text style={styles.subText}>By: {ev.actor_name || 'Staff'} {ev.actor_role ? `(${formatRoleLabel(ev.actor_role)})` : ''}</Text>
                  </View>
                ))
              )}
            </ScrollView>
          )}
          <ToastHost />
        </View>
      </Modal>

      <Modal visible={!!assignMeetingItem} animationType="slide" onRequestClose={() => setAssignMeetingItem(null)}>
        <View style={styles.container}>
          <View style={styles.header}>
            <TouchableOpacity onPress={() => setAssignMeetingItem(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Ionicons name="arrow-back" size={20} color="#0F172A" />
              <Text style={styles.headerTitle}>Assign Meeting</Text>
            </TouchableOpacity>
          </View>
          {assignMeetingItem && (
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled">
              <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 12, borderWidth: 1, borderColor: '#E2E8F0', gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>{assignMeetingItem.id}</Text>
                <Text style={styles.subText}>Customer: {assignMeetingItem.customer_name || assignMeetingItem.enquiry_id} ({assignMeetingItem.enquiry_id})</Text>
                <Text style={styles.subText}>Property: {assignMeetingItem.property_label || assignMeetingItem.property_id}</Text>
                <Text style={styles.subText}>Scheduled: {new Date(assignMeetingItem.scheduled_at).toLocaleString()}</Text>
                <Text style={styles.subText}>Current Assignee: {assignMeetingItem.responsible_user_name || 'Unassigned'}</Text>
              </View>
              <SearchableSelectDropdown
                label="Assign To *"
                placeholder="Select Executive, Field Executive, or Admin..."
                value={assignUserId}
                searchPlaceholder="Search staff by name or role..."
                options={staffUsers.map((u: any) => ({
                  value: String(u.id || u._id),
                  label: `${u.full_name || u.email} (${formatRoleLabel(u.role)})`,
                  subtitle: u.email,
                }))}
                onSelect={(val) => setAssignUserId(val)}
              />
              <TextInput
                style={[styles.input, { height: 90, textAlignVertical: 'top', backgroundColor: '#fff' }]}
                placeholder="Instructions or notes for the assigned person (optional)..."
                value={assignNotes}
                onChangeText={setAssignNotes}
                multiline
              />
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
                <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setAssignMeetingItem(null)}>
                  <Text style={[styles.actionText, { color: '#475569' }]}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.actionBtn, { flex: 1, backgroundColor: '#0F766E' }, assigning && { opacity: 0.6 }]}
                  disabled={assigning}
                  onPress={async () => {
                    if (!assignUserId) {
                      showToast('Required', 'Please select a staff member to assign.', 'error');
                      return;
                    }
                    setAssigning(true);
                    try {
                      await mobileApi.assignMeeting(assignMeetingItem.id, {
                        responsible_user_id: assignUserId,
                        notes: assignNotes.trim() || undefined,
                      });
                      setAssignMeetingItem(null);
                      showToast('Assigned', 'Meeting assignment updated.', 'success');
                      loadMeetings();
                    } catch (e: any) {
                      showToast('Assignment Failed', e?.message || 'Could not assign meeting', 'error');
                    } finally {
                      setAssigning(false);
                    }
                  }}
                >
                  <Text style={styles.actionText}>{assigning ? 'Assigning...' : 'Confirm Assignment'}</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          )}
          <ToastHost />
        </View>
      </Modal>
      <ToastHost />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A', letterSpacing: -0.3 },
  headerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#2563EB', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  tabWrap: { backgroundColor: '#FFFFFF', paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabBar: { flexDirection: 'row', paddingHorizontal: 12, gap: 8, alignItems: 'center' },
  filterPill: { paddingVertical: 7, paddingHorizontal: 14, borderRadius: 99, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9', borderWidth: 1, borderColor: '#E2E8F0' },
  filterPillActive: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  filterText: { fontSize: 12, fontWeight: '600', color: '#475569' },
  filterTextActive: { color: '#FFFFFF', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 4 },
  idText: { fontWeight: '700', color: '#1D4ED8', fontSize: 13 },
  statusText: { fontWeight: '700', color: '#0F172A', fontSize: 11 },
  nameText: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  subText: { fontSize: 12, color: '#64748B', marginTop: 2 },
  actionBtn: { minHeight: 40, paddingVertical: 9, paddingHorizontal: 10, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  actionText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18, maxHeight: '85%' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, marginTop: 8, fontSize: 13 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
