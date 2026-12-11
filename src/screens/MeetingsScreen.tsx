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
import { mobileApi } from '../services/api';
import { AutocompleteIdInput } from '../components/AutocompleteIdInput';

interface MeetingsScreenProps {
  onClose?: () => void;
}

export const MeetingsScreen: React.FC<MeetingsScreenProps> = ({ onClose }) => {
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

  const loadMeetings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await mobileApi.getMeetings(statusFilter !== 'all' ? { status: statusFilter } : {});
      setMeetings(res.items || []);
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not load meetings');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadMeetings();
  }, [loadMeetings]);

  const handleSchedule = async () => {
    if (!enqId.trim() || !propId.trim()) {
      Alert.alert('Required', 'Please enter Enquiry ID and Property ID');
      return;
    }
    try {
      await mobileApi.scheduleMeeting({
        enquiry_id: enqId.trim().toUpperCase(),
        property_id: propId.trim().toUpperCase(),
        scheduled_at: new Date(Date.now() + 2 * 3600 * 1000).toISOString(),
        notes: notes.trim() || undefined,
      });
      setScheduleOpen(false);
      setEnqId('');
      setPropId('');
      setNotes('');
      loadMeetings();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not schedule meeting');
    }
  };

  const handleConfirmDeal = async () => {
    if (!dealMeeting || !finalPrice.trim()) {
      Alert.alert('Required', 'Please enter Final Price');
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
      Alert.alert('Success', 'Moved to Closing Deals!');
      setDealMeeting(null);
      loadMeetings();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not close deal');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.headerTitle}>Meetings</Text>
          <Text style={styles.headerSub}>One active meeting per Property + Customer</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <TouchableOpacity style={styles.addBtn} onPress={() => setScheduleOpen(true)}>
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>Schedule</Text>
          </TouchableOpacity>
          {onClose && (
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#0F172A" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={styles.tabWrap}>
        <View style={styles.tabBar}>
          {[
            { id: 'all', label: 'All' },
            { id: 'scheduled', label: 'Active' },
            { id: 'deal_closed', label: 'Deal Close' },
            { id: 'meeting_fail', label: 'Failed' },
          ].map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.filterPill, statusFilter === t.id && styles.filterPillActive]}
              onPress={() => setStatusFilter(t.id)}
            >
              <Text style={[styles.filterText, statusFilter === t.id && styles.filterTextActive]}>{t.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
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
            <View style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.idText}>{item.id}</Text>
                <Text style={styles.statusText}>{item.status?.replace('_', ' ').toUpperCase()}</Text>
              </View>
              <Text style={styles.nameText}>{item.customer_name || item.enquiry_id}</Text>
              <Text style={styles.subText}>Property: {item.property_label || item.property_id}</Text>
              <Text style={styles.subText}>When: {new Date(item.scheduled_at).toLocaleString()}</Text>
              <Text style={styles.subText}>By: {item.scheduled_by_name}</Text>
              {(item.status === 'scheduled' || item.status === 'rescheduled') && (
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#16A34A', flex: 1 }]}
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
                    <Text style={styles.actionText}>Deal Close</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionBtn, { backgroundColor: '#DC2626', flex: 1 }]}
                    onPress={async () => {
                      await mobileApi.completeMeeting(item.id, { outcome: 'meeting_fail', reason: 'Client declined in meeting' });
                      loadMeetings();
                    }}
                  >
                    <Text style={styles.actionText}>Meeting Fail</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      )}

      <Modal visible={scheduleOpen} transparent animationType="fade">
        <View style={styles.overlay}>
          <View style={styles.modalCard}>
            <Text style={styles.headerTitle}>Schedule Meeting</Text>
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
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setScheduleOpen(false)}>
                <Text style={{ color: '#0F172A', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#1D4ED8' }]} onPress={handleSchedule}>
                <Text style={styles.actionText}>Schedule</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!dealMeeting} transparent animationType="slide">
        <View style={styles.overlay}>
          <ScrollView style={styles.modalCard}>
            <Text style={styles.headerTitle}>Deal Close — {dealMeeting?.id}</Text>
            <TextInput style={styles.input} placeholder="Owner Ask (₹)" keyboardType="numeric" value={ownerAsk} onChangeText={setOwnerAsk} />
            <TextInput style={styles.input} placeholder="Customer Says (Offer/Notes)" value={customerSays} onChangeText={setCustomerSays} />
            <TextInput style={styles.input} placeholder="Final Price (₹) *" keyboardType="numeric" value={finalPrice} onChangeText={setFinalPrice} />
            <TextInput style={styles.input} placeholder="Token Amount (₹)" keyboardType="numeric" value={tokenAmount} onChangeText={setTokenAmount} />
            <View style={{ padding: 10, borderRadius: 8, backgroundColor: '#F8FAFC', borderWidth: 1, borderColor: '#1D4ED8', borderStyle: 'dashed', marginTop: 8, alignItems: 'center' }}>
              <Text style={{ fontWeight: '700', fontSize: 12, color: '#0F172A' }}>Company Payment QR / UPI</Text>
              <Text style={{ fontSize: 11, color: '#64748B' }}>Verify token payment via G² Brothers QR before ticking</Text>
            </View>
            <View style={styles.switchRow}>
              <Text>Token Payment Received</Text>
              <Switch value={tokenReceived} onValueChange={setTokenReceived} />
            </View>
            <View style={styles.switchRow}>
              <Text>Token Receipt Shared</Text>
              <Switch value={tokenReceiptShared} onValueChange={setTokenReceiptShared} />
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#E2E8F0' }]} onPress={() => setDealMeeting(null)}>
                <Text style={{ color: '#0F172A', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, { flex: 1, backgroundColor: '#16A34A' }]} onPress={handleConfirmDeal}>
                <Text style={styles.actionText}>Closing Deals</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16, backgroundColor: '#fff', borderBottomWidth: 1, borderColor: '#E2E8F0' },
  headerTitle: { fontSize: 20, fontWeight: '800', color: '#0F172A', letterSpacing: -0.3 },
  headerSub: { fontSize: 12, color: '#64748B', marginTop: 2 },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#2563EB', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10 },
  tabWrap: { backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' },
  tabBar: { flexDirection: 'row', backgroundColor: '#F1F5F9', padding: 4, borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', gap: 4 },
  filterPill: { flex: 1, paddingVertical: 7, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  filterPillActive: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E2E8F0' },
  filterText: { fontSize: 12, fontWeight: '600', color: '#64748B' },
  filterTextActive: { color: '#0F172A', fontWeight: '700' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: '#E2E8F0' },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  idText: { fontWeight: '700', color: '#1D4ED8', fontSize: 13 },
  statusText: { fontWeight: '700', color: '#0F172A', fontSize: 11 },
  nameText: { fontSize: 15, fontWeight: '600', color: '#0F172A' },
  subText: { fontSize: 12, color: '#64748B', marginTop: 2 },
  actionBtn: { paddingVertical: 9, borderRadius: 8, alignItems: 'center' },
  actionText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  overlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.55)', justifyContent: 'center', padding: 16 },
  modalCard: { backgroundColor: '#fff', borderRadius: 14, padding: 18, maxHeight: '85%' },
  input: { borderWidth: 1, borderColor: '#CBD5E1', borderRadius: 8, padding: 10, marginTop: 8, fontSize: 13 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
