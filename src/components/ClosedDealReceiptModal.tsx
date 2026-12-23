import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Modal,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Platform,
  Share,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { mobileApi } from '../services/api';
import { ScreenHeader } from './ScreenHeader';
import { showToast } from '../utils/toast';

interface ClosedDealReceiptModalProps {
  visible: boolean;
  deal: any | null;
  onClose: () => void;
}

const G2_LOGO = require('../../assets/logo.png');
const fmtInr = (n: number) => `₹${Math.round(n || 0).toLocaleString('en-IN')}`;

const getLogoDataUri = async (): Promise<string> => {
  try {
    const resolved = Image.resolveAssetSource(G2_LOGO);
    if (!resolved?.uri) return '';
    const resp = await fetch(resolved.uri);
    const blob = await resp.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
};

export const ClosedDealReceiptModal: React.FC<ClosedDealReceiptModalProps> = ({
  visible,
  deal,
  onClose,
}) => {
  const [propDetail, setPropDetail] = useState<any | null>(null);
  const [loadingProp, setLoadingProp] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);

  useEffect(() => {
    if (!visible || !deal) return;
    let mounted = true;
    const pid = String(deal.property_id || '');
    if (pid && pid !== 'OTHER') {
      setLoadingProp(true);
      mobileApi
        .getProperty(pid)
        .then((p) => {
          if (mounted) setPropDetail(p);
        })
        .catch(() => {
          if (mounted) setPropDetail(null);
        })
        .finally(() => {
          if (mounted) setLoadingProp(false);
        });
    } else {
      setPropDetail(null);
    }
    return () => {
      mounted = false;
    };
  }, [visible, deal]);

  if (!deal) return null;

  const finalPrice = Number(deal.final_price ?? deal.deal_amount ?? 0);
  const isSaleTxn = String(deal.transaction_type || 'rent').toLowerCase() === 'sale';
  const agree = deal.agreement_details || {};

  const rSociety = propDetail?.society_name || deal.property_society || deal.property_id || 'Property';
  const rUnit = [propDetail?.flat_number, propDetail?.tower_wing].filter(Boolean).join(' • ');
  const rFloor = propDetail?.floor ? String(propDetail.floor) : '';
  const rAddress = propDetail?.address || propDetail?.location || deal.property_location || '';
  const rBhk = propDetail?.property_type || deal.property_bhk || '';
  const rOwnerName = propDetail?.owner_name || agree.first_party_name || '';
  const rClientName = deal.customer_name || agree.second_party_name || 'Valued Client';
  const tenure = agree.tenure_months ? `${agree.tenure_months} Months` : '11 Months';
  const lockIn = agree.lock_in_months ? `${agree.lock_in_months} Months` : '6 Months';
  const closedDateStr = deal.closed_at || deal.updated_at || deal.created_at
    ? new Date(deal.closed_at || deal.updated_at || deal.created_at).toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const receiptNo = `G2B-${deal.deal_id}`;

  const buildHtml = (logoDataUri: string) => `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; padding: 28px; color: #0F172A; background: #fff; }
    .card { max-width: 680px; margin: 0 auto; border: 2px solid #1E3A8A; border-radius: 14px; padding: 26px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 18px; }
    .brand-wrap { display: flex; align-items: center; gap: 12px; }
    .brand-logo { width: 54px; height: 54px; border-radius: 10px; object-fit: contain; background: #020912; padding: 4px; }
    .brand { font-size: 24px; font-weight: 900; color: #1E3A8A; }
    .subbrand { font-size: 12px; color: #64748B; margin-top: 2px; }
    .meta { text-align: right; font-size: 12px; color: #475569; }
    .badge { display: inline-block; padding: 5px 12px; border-radius: 99px; font-size: 11px; font-weight: 800; background: #DCFCE7; color: #166534; margin-bottom: 14px; }
    .section { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }
    .section-title { font-size: 11px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 8px; }
    .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #E2E8F0; font-size: 13.5px; }
    .row:last-child { border-bottom: none; }
    .label { color: #475569; }
    .val { font-weight: 700; color: #0F172A; text-align: right; }
    .total-row { font-size: 15.5px; font-weight: 900; color: #1E3A8A; }
    .balance-row { font-size: 15px; font-weight: 800; color: #166534; }
    .terms-list { margin: 0; padding-left: 18px; font-size: 12.5px; color: #334155; line-height: 1.65; }
    .footer { text-align: center; margin-top: 20px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 13px; font-weight: 700; color: #1E3A8A; }
    .thanks-sub { font-size: 11px; color: #64748B; margin-top: 4px; font-weight: 400; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand-wrap">
        ${logoDataUri ? `<img class="brand-logo" src="${logoDataUri}" />` : ''}
        <div>
          <div class="brand">G² BROTHERS</div>
          <div class="subbrand">Final &amp; Full Payment Receipt</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Receipt #:</strong> ${receiptNo}</div>
        <div><strong>Date:</strong> ${closedDateStr}</div>
      </div>
    </div>

    <div class="badge">PAID IN FULL — DEAL CLOSED</div>

    <div class="section">
      <div class="section-title">Party &amp; Property Details</div>
      ${rOwnerName ? `<div class="row"><span class="label">1st Party</span><span class="val">${rOwnerName}</span></div>` : ''}
      <div class="row"><span class="label">2nd Party</span><span class="val">${rClientName}</span></div>
      <div class="row"><span class="label">Society Name</span><span class="val">${rSociety}</span></div>
      ${rUnit ? `<div class="row"><span class="label">Flat / Tower / Unit</span><span class="val">${rUnit}${rFloor ? ` (Floor: ${rFloor})` : ''}</span></div>` : (rFloor ? `<div class="row"><span class="label">Floor</span><span class="val">${rFloor}</span></div>` : '')}
      ${rAddress ? `<div class="row"><span class="label">Address</span><span class="val">${rAddress}</span></div>` : ''}
      ${rBhk ? `<div class="row"><span class="label">Configuration</span><span class="val">${rBhk}</span></div>` : ''}
    </div>

    <div class="section">
      <div class="section-title">Payment Summary</div>
      <div class="row total-row"><span class="label">Total Deal Amount</span><span class="val">${fmtInr(finalPrice)}</span></div>
      <div class="row"><span class="label">Full Payment Received</span><span class="val">${fmtInr(finalPrice)}</span></div>
      <div class="row balance-row"><span class="label">Balance Left</span><span class="val">₹0 (Complete)</span></div>
    </div>

    <div class="section">
      <div class="section-title">Agreement Terms &amp; Confirmation</div>
      <ol class="terms-list">
        <li>This final receipt confirms the ${isSaleTxn ? 'Sale' : 'Rent'} agreement for <strong>${rSociety}${rUnit ? `, ${rUnit}` : ''}</strong> between ${rOwnerName || 'the Owner'} (1st Party) and ${rClientName} (2nd Party).</li>
        <li>Agreement Terms: ${tenure} Tenure • ${lockIn} Lock-in Period${agree.start_date ? ` • Effective from ${agree.start_date}` : ''}.</li>
        <li>Total payment of ${fmtInr(finalPrice)} has been received in full with ₹0 balance remaining.</li>
        <li>All KYC documents and signed agreement formalities are completed and verified.</li>
      </ol>
    </div>

    <div class="footer">
      Thanks for using our services!
      <div class="thanks-sub">G² Brothers • Real Estate Advisory &amp; Property Management</div>
    </div>
  </div>
</body>
</html>`;

  const handleSharePdf = async () => {
    setSharingPdf(true);
    try {
      const logoUri = await getLogoDataUri();
      const html = buildHtml(logoUri);
      if (Platform.OS === 'web') {
        await Share.share({
          title: `G² Brothers Final Receipt — ${rClientName}`,
          message: `G² Brothers Final Receipt\nReceipt #: ${receiptNo}\nClient: ${rClientName}\nProperty: ${rSociety}${rUnit ? `, ${rUnit}` : ''}\nFull Payment Received: ${fmtInr(finalPrice)}\nBalance Left: ₹0 (Complete)\nThanks for using our services!`,
        });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: 'Share G² Brothers Final Receipt',
            UTI: 'com.adobe.pdf',
          });
        } else {
          await Share.share({
            title: `G² Brothers Final Receipt — ${rClientName}`,
            message: `G² Brothers Final Receipt\nClient: ${rClientName}\nProperty: ${rSociety}\nFull Payment Received: ${fmtInr(finalPrice)}\nThanks for using our services!`,
          });
        }
      }
    } catch (err: any) {
      showToast('Share Error', err?.message || 'Could not share receipt.', 'error');
    } finally {
      setSharingPdf(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
        <ScreenHeader title="G² Brothers Final Receipt" subtitle={`${deal.deal_id} • Read-Only`} onBack={onClose} />
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }}>
          {loadingProp && (
            <ActivityIndicator size="small" color="#1E3A8A" style={{ marginBottom: 10 }} />
          )}

          <View style={styles.card}>
            <View style={styles.headerRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Image
                  source={G2_LOGO}
                  style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: '#020912' }}
                  resizeMode="contain"
                />
                <View>
                  <Text style={styles.brand}>G² BROTHERS</Text>
                  <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>Final &amp; Full Payment Receipt</Text>
                </View>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155' }}>#{receiptNo}</Text>
                <Text style={{ fontSize: 11, color: '#64748B' }}>{closedDateStr}</Text>
              </View>
            </View>

            <View style={styles.paidBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#166534" />
              <Text style={{ fontSize: 11, fontWeight: '800', color: '#166534' }}>PAID IN FULL — DEAL CLOSED</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>PARTY &amp; PROPERTY DETAILS</Text>
              {rOwnerName ? <View style={styles.row}><Text style={styles.label}>1st Party</Text><Text style={styles.val}>{rOwnerName}</Text></View> : null}
              <View style={styles.row}><Text style={styles.label}>2nd Party</Text><Text style={styles.val}>{rClientName}</Text></View>
              <View style={styles.row}><Text style={styles.label}>Society</Text><Text style={styles.val}>{rSociety}</Text></View>
              {rUnit ? <View style={styles.row}><Text style={styles.label}>Flat / Tower</Text><Text style={styles.val}>{rUnit}{rFloor ? ` (Floor: ${rFloor})` : ''}</Text></View> : (rFloor ? <View style={styles.row}><Text style={styles.label}>Floor</Text><Text style={styles.val}>{rFloor}</Text></View> : null)}
              {rAddress ? <View style={styles.row}><Text style={styles.label}>Address</Text><Text style={styles.val}>{rAddress}</Text></View> : null}
              {rBhk ? <View style={styles.row}><Text style={styles.label}>Configuration</Text><Text style={styles.val}>{rBhk}</Text></View> : null}
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>PAYMENT SUMMARY</Text>
              <View style={styles.row}>
                <Text style={[styles.label, { fontWeight: '800', color: '#1E3A8A' }]}>Total Deal Amount</Text>
                <Text style={[styles.val, { fontSize: 15, color: '#1E3A8A' }]}>{fmtInr(finalPrice)}</Text>
              </View>
              <View style={styles.row}>
                <Text style={styles.label}>Full Payment Received</Text>
                <Text style={[styles.val, { color: '#16A34A' }]}>{fmtInr(finalPrice)}</Text>
              </View>
              <View style={[styles.row, { borderBottomWidth: 0 }]}>
                <Text style={styles.label}>Balance Left</Text>
                <Text style={[styles.val, { color: '#166534' }]}>₹0 (Complete)</Text>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>AGREEMENT SUMMARY</Text>
              <Text style={styles.termText}>• {isSaleTxn ? 'Sale' : 'Rent'} agreement for {rSociety}{rUnit ? `, ${rUnit}` : ''} between {rOwnerName || 'Owner'} (1st Party) and {rClientName} (2nd Party).</Text>
              <Text style={styles.termText}>• Terms: {tenure} Tenure • {lockIn} Lock-in{agree.start_date ? ` • From ${agree.start_date}` : ''}.</Text>
              <Text style={styles.termText}>• Total amount {fmtInr(finalPrice)} received in full with ₹0 balance remaining.</Text>
              <Text style={styles.termText}>• All KYC and agreement formalities completed.</Text>
            </View>

            <View style={{ alignItems: 'center', paddingTop: 10, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
              <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E3A8A' }}>Thanks for using our services!</Text>
              <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>G² Brothers Real Estate</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
            <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
              <Text style={{ color: '#334155', fontWeight: '700', fontSize: 14 }}>Close</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.shareBtn} onPress={handleSharePdf} disabled={sharingPdf}>
              {sharingPdf ? (
                <ActivityIndicator color="#FFFFFF" size="small" />
              ) : (
                <>
                  <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>Share Final Receipt PDF</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 2,
    borderColor: '#1E3A8A',
    padding: 16,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 12,
    marginBottom: 12,
  },
  brand: {
    fontSize: 18,
    fontWeight: '900',
    color: '#1E3A8A',
  },
  paidBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 99,
    marginBottom: 12,
  },
  section: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: '#64748B',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  label: {
    fontSize: 12.5,
    color: '#475569',
  },
  val: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
    flex: 1,
    textAlign: 'right',
  },
  termText: {
    fontSize: 12,
    color: '#334155',
    lineHeight: 18,
    marginBottom: 3,
  },
  closeBtn: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shareBtn: {
    flex: 2,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#1E3A8A',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
