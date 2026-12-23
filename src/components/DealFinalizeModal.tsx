import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Share,
  Image,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { ScreenHeader } from './ScreenHeader';
import { ToastHost } from './ToastHost';
import { showToast } from '../utils/toast';
import { triggerHaptic } from '../utils/haptics';
import { mobileApi } from '../services/api';

const G2_LOGO = require('../../assets/logo.png');
const fmtInr = (n: number) => `₹${Math.max(0, Math.round(n)).toLocaleString('en-IN')}`;
const fmtDate = (iso?: string | null) => {
  if (!iso) return new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const d = new Date(iso);
  if (isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
};

async function getLogoDataUri(): Promise<string> {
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
}

const COMPULSORY_DOCS = [
  { key: 'aadhaar_first_party', label: 'Aadhaar Card (1st Party / Owner)' },
  { key: 'aadhaar_second_party', label: 'Aadhaar Card (2nd Party / Client)' },
  { key: 'passport_photo_owner', label: 'Passport Photo (Owner)' },
  { key: 'passport_photo_client', label: 'Passport Photo (Client)' },
  { key: 'family_photo_client', label: 'Family Photo (Client)' },
  { key: 'rent_agreement_signed', label: 'Rent / Sale Agreement Signed' },
  { key: 'police_verification', label: 'Police Verification Submitted' },
];

const OPTIONAL_DOCS = [
  { key: 'pan_first_party', label: 'PAN Card (Owner) — Optional' },
  { key: 'pan_second_party', label: 'PAN Card (Client) — Optional' },
];

interface DealFinalizeModalProps {
  visible: boolean;
  deal: any | null;
  extProp?: any | null;
  onClose: () => void;
  onFinalized: () => void;
}

export const DealFinalizeModal: React.FC<DealFinalizeModalProps> = ({
  visible,
  deal,
  extProp,
  onClose,
  onFinalized,
}) => {
  const [docChecklist, setDocChecklist] = useState<Record<string, boolean>>({});
  const [remainingPaidChecked, setRemainingPaidChecked] = useState(false);

  // Party & Agreement details
  const [firstPartyName, setFirstPartyName] = useState('');
  const [firstPartyPhone, setFirstPartyPhone] = useState('');
  const [secondPartyName, setSecondPartyName] = useState('');
  const [secondPartyPhone, setSecondPartyPhone] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [tenureMonths, setTenureMonths] = useState('11');
  const [lockInMonths, setLockInMonths] = useState('6');
  const [agreementStartDate, setAgreementStartDate] = useState('');
  const [customDetails, setCustomDetails] = useState<{ key: string; value: string }[]>([]);

  // External property owner details
  const [extOwnerName, setExtOwnerName] = useState('');
  const [extOwnerPhone, setExtOwnerPhone] = useState('');

  // QR & Final Receipt Modals
  const [qrVisible, setQrVisible] = useState(false);
  const [qrZoomed, setQrZoomed] = useState(false);
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [closedSummaryVisible, setClosedSummaryVisible] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [saving, setSaving] = useState(false);
  const [propDetail, setPropDetail] = useState<any | null>(null);

  useEffect(() => {
    if (!visible || !deal) return;
    if (deal.property_id && deal.property_id !== 'OTHER') {
      mobileApi.getProperty(deal.property_id).then((p) => {
        setPropDetail(p);
        if (p?.owner_name && !deal.first_party_name) setFirstPartyName(p.owner_name);
        if (p?.owner_phone && !deal.first_party_phone) setFirstPartyPhone(p.owner_phone);
        if (p?.location && !deal.property_location) setPropertyAddress(p.location);
      }).catch(() => setPropDetail(null));
    } else {
      setPropDetail(null);
    }
    const dc = deal.doc_checklist || {};
    setDocChecklist({
      aadhaar_first_party: Boolean(dc.aadhaar_first_party),
      aadhaar_second_party: Boolean(dc.aadhaar_second_party),
      passport_photo_owner: Boolean(dc.passport_photo_owner),
      passport_photo_client: Boolean(dc.passport_photo_client),
      family_photo_client: Boolean(dc.family_photo_client),
      rent_agreement_signed: Boolean(dc.rent_agreement_signed),
      police_verification: Boolean(dc.police_verification),
      pan_first_party: Boolean(dc.pan_first_party),
      pan_second_party: Boolean(dc.pan_second_party),
    });

    const fp = Number(deal.final_price ?? deal.deal_amount ?? 0);
    const tok = Number(deal.token_amount ?? 0);
    const remPrev = Number(deal.final_payment_amount ?? 0);
    const isAlreadyComplete = deal.payment_mode === 'complete' || (fp > 0 && tok + remPrev >= fp);
    setRemainingPaidChecked(isAlreadyComplete);

    setFirstPartyName(deal.first_party_name || extProp?.owner_name || '');
    setFirstPartyPhone(deal.first_party_phone || extProp?.owner_phone || '');
    setSecondPartyName(deal.second_party_name || deal.customer_name || '');
    setSecondPartyPhone(deal.second_party_phone || deal.customer_phone || '');
    setPropertyAddress(deal.property_location || extProp?.location || '');
    setTenureMonths(deal.tenure_months != null ? String(deal.tenure_months) : '11');
    setLockInMonths(deal.lock_in_months != null ? String(deal.lock_in_months) : '6');
    setAgreementStartDate(
      deal.agreement_start_date ? String(deal.agreement_start_date).slice(0, 10) : new Date().toISOString().slice(0, 10)
    );
    const existingCustom: { key: string; value: string }[] = Array.isArray(deal.agreement_details) ? deal.agreement_details : [];
    setCustomDetails(existingCustom.filter((x) => x.key !== 'Owner PAN' && x.key !== 'Client PAN'));
    setExtOwnerName(extProp?.owner_name || deal.first_party_name || '');
    setExtOwnerPhone(extProp?.owner_phone || deal.first_party_phone || '');
    setQrVisible(false);
    setQrZoomed(false);
    setReceiptVisible(false);
    setClosedSummaryVisible(false);
  }, [visible, deal, extProp]);

  if (!deal) return null;

  const finalPrice = Number(deal.final_price ?? deal.deal_amount ?? 0);
  const tokenPaid = Number(deal.token_amount ?? 0);
  const prevFinalPay = Number(deal.final_payment_amount ?? 0);
  const originalBalanceLeft = deal.payment_mode === 'complete' ? 0 : Math.max(0, finalPrice - tokenPaid - prevFinalPay);
  const currentBalanceLeft = remainingPaidChecked ? 0 : originalBalanceLeft;
  const remainingPaymentNow = remainingPaidChecked && originalBalanceLeft > 0 ? originalBalanceLeft : prevFinalPay;
  const totalPaidDisplay = remainingPaidChecked ? finalPrice : Math.min(finalPrice, tokenPaid + prevFinalPay);
  const tokenDateStr = fmtDate(deal.token_date || deal.deal_date || deal.created_at);
  const finalPayDateStr = fmtDate(deal.final_payment_date || new Date().toISOString());

  const toggleDoc = (key: string) => {
    setDocChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const rSociety = propDetail?.society_name || deal.property_society || deal.property_label || deal.property_id;
  const rUnit = propDetail?.unit_number || '';
  const rFloor = propDetail?.floor || '';
  const rLocation = propertyAddress.trim() || propDetail?.location || deal.property_location || '';
  const rBhk = propDetail?.property_type || deal.property_bhk || '';
  const rOwnerName = firstPartyName.trim() || extOwnerName.trim() || propDetail?.owner_name || '';
  const isSaleTxn = String(deal.transaction_type || propDetail?.transaction_type || 'rent').toLowerCase() === 'sale';
  const hasOwnerAlready = Boolean(rOwnerName.length >= 2 && (firstPartyPhone || extOwnerPhone || propDetail?.owner_phone || '').replace(/\D/g, '').length >= 10);

  const buildFinalReceiptHtml = (logoDataUri?: string) => {
    const todayStr = fmtDate(new Date().toISOString());
    const receiptNo = `G2-${deal.deal_id || deal.property_id}-${Date.now().toString().slice(-4)}`;
    const isComplete = currentBalanceLeft === 0;

    return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0F172A; margin: 0; padding: 28px; background: #FFFFFF; }
    .card { border: 2px solid #1E3A8A; border-radius: 14px; padding: 26px; max-width: 680px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #E2E8F0; padding-bottom: 16px; margin-bottom: 18px; }
    .brand-wrap { display: flex; align-items: center; gap: 12px; }
    .brand-logo { width: 54px; height: 54px; border-radius: 10px; object-fit: contain; background: #020912; padding: 4px; }
    .brand { font-size: 24px; font-weight: 900; color: #1E3A8A; }
    .subbrand { font-size: 12px; color: #64748B; margin-top: 2px; }
    .meta { text-align: right; font-size: 12px; color: #475569; }
    .badge { display: inline-block; padding: 5px 12px; border-radius: 99px; font-size: 11px; font-weight: 800; background: ${isComplete ? '#DCFCE7' : '#FEF3C7'}; color: ${isComplete ? '#166534' : '#92400E'}; margin-bottom: 14px; }
    .section { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }
    .section-title { font-size: 11px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 8px; }
    .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #E2E8F0; font-size: 13.5px; }
    .row:last-child { border-bottom: none; }
    .label { color: #475569; }
    .val { font-weight: 700; color: #0F172A; text-align: right; }
    .total-row { font-size: 15.5px; font-weight: 900; color: #1E3A8A; }
    .balance-row { font-size: 15px; font-weight: 800; color: ${isComplete ? '#166534' : '#B45309'}; }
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
          <div class="subbrand">Final Payment Receipt</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Receipt #:</strong> ${receiptNo}</div>
        <div><strong>Date:</strong> ${todayStr}</div>
      </div>
    </div>

    <div class="badge">${isComplete ? 'PAID IN FULL — COMPLETE' : 'BALANCE PENDING'}</div>

    <div class="section">
      <div class="section-title">Party &amp; Property Details</div>
      ${rOwnerName ? `<div class="row"><span class="label">1st Party</span><span class="val">${rOwnerName}</span></div>` : ''}
      <div class="row"><span class="label">2nd Party</span><span class="val">${deal.customer_name || secondPartyName || '2nd Party'}</span></div>
      <div class="row"><span class="label">Society Name</span><span class="val">${rSociety}</span></div>
      ${rUnit ? `<div class="row"><span class="label">Flat / Tower / Unit</span><span class="val">${rUnit}${rFloor ? ` (Floor: ${rFloor})` : ''}</span></div>` : (rFloor ? `<div class="row"><span class="label">Floor</span><span class="val">${rFloor}</span></div>` : '')}
      ${rLocation ? `<div class="row"><span class="label">Address</span><span class="val">${rLocation}</span></div>` : ''}
      ${rBhk ? `<div class="row"><span class="label">Configuration</span><span class="val">${rBhk}</span></div>` : ''}
    </div>

    <div class="section">
      <div class="section-title">Cumulative Payment History</div>
      <div class="row total-row"><span class="label">Total Final Price</span><span class="val">${fmtInr(finalPrice)}</span></div>
      ${tokenPaid > 0 ? `<div class="row"><span class="label">Token Paid (${tokenDateStr})</span><span class="val">${fmtInr(tokenPaid)}</span></div>` : ''}
      ${remainingPaymentNow > 0 ? `<div class="row"><span class="label">Balance Payment (${finalPayDateStr})</span><span class="val">${fmtInr(remainingPaymentNow)}</span></div>` : ''}
      <div class="row"><span class="label">Total Paid</span><span class="val">${fmtInr(totalPaidDisplay)}</span></div>
      <div class="row balance-row"><span class="label">Balance Left</span><span class="val">${isComplete ? '₹0 (Complete)' : fmtInr(currentBalanceLeft)}</span></div>
    </div>

    <div class="section">
      <div class="section-title">Agreement Terms &amp; Final Confirmation</div>
      <ol class="terms-list">
        <li>This final receipt confirms the ${isSaleTxn ? 'Sale' : 'Rent'} agreement for <strong>${rSociety}${rUnit ? `, ${rUnit}` : ''}</strong> between ${rOwnerName || 'the Owner'} (1st Party) and ${deal.customer_name || secondPartyName || 'the Client'} (2nd Party).</li>
        <li>Agreement Terms: ${tenureMonths || '11'} Months Tenure • ${lockInMonths || '6'} Months Lock-in${agreementStartDate ? ` • Effective from ${agreementStartDate}` : ''}.</li>
        <li>${isComplete ? 'Total Final Price has been paid in full with ₹0 balance remaining.' : `Balance of ${fmtInr(currentBalanceLeft)} remains payable prior to final handover.`}</li>
        <li>All KYC documents (Aadhaar &amp; Passport Photos) and signed agreement formalities are completed and verified.</li>
      </ol>
    </div>

    <div class="footer">
      Thanks for using our services!
      <div class="thanks-sub">G² Brothers • Real Estate Advisory &amp; Property Management</div>
    </div>
  </div>
</body>
</html>`;
  };

  const handleShareFinalReceipt = async () => {
    setSharingPdf(true);
    try {
      const logoUri = await getLogoDataUri();
      const html = buildFinalReceiptHtml(logoUri);
      if (Platform.OS === 'web') {
        await Share.share({
          title: `G² Brothers Final Receipt — ${deal.customer_name}`,
          message: `G² Brothers Final Receipt\nClient: ${deal.customer_name}\nProperty: ${deal.property_society || deal.property_id}\nFinal Price: ${fmtInr(finalPrice)}\nToken Paid (${tokenDateStr}): ${fmtInr(tokenPaid)}\nTotal Paid: ${fmtInr(totalPaidDisplay)}\nBalance Left: ${fmtInr(currentBalanceLeft)}\nThanks for using our services!`,
        });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: `Share G² Brothers Final Receipt`,
            UTI: 'com.adobe.pdf',
          });
        }
      }
    } catch (err: any) {
      showToast('Share Error', err?.message || 'Could not share receipt.', 'error');
    } finally {
      setSharingPdf(false);
    }
  };

  const handleFinalize = async () => {
    if (originalBalanceLeft > 0 && !remainingPaidChecked) {
      showToast(
        'Balance Pending',
        `Remaining balance of ${fmtInr(originalBalanceLeft)} must be marked paid before closing this deal.`,
        'error'
      );
      return;
    }

    const missingDocs = COMPULSORY_DOCS.filter((d) => !docChecklist[d.key]).map((d) => d.label);
    if (missingDocs.length > 0) {
      showToast('Documents Required', `Please complete: ${missingDocs[0]}`, 'error');
      return;
    }

    const resolvedOwnerName = firstPartyName.trim() || extOwnerName.trim() || propDetail?.owner_name || '';
    const resolvedOwnerPhone = firstPartyPhone.trim() || extOwnerPhone.trim() || propDetail?.owner_phone || '';
    if (extProp?.is_external) {
      if (resolvedOwnerName.length < 2 || resolvedOwnerPhone.replace(/\D/g, '').length < 10) {
        showToast('Owner Details Required', 'Enter Owner Name and 10-digit Owner Mobile in Agreement Details before closing.', 'error');
        return;
      }
    }

    setSaving(true);
    try {
      if (extProp?.is_external && extProp?.property_id) {
        await mobileApi.updateProperty(extProp.property_id, {
          owner_name: resolvedOwnerName,
          owner_phone: resolvedOwnerPhone,
        });
      }

      const cleanCustomDetails = customDetails
        .map((c) => ({ key: c.key.trim(), value: c.value.trim() }))
        .filter((c) => c.key.length > 0);

      await mobileApi.updateDealChecklist(deal.deal_id, {
        doc_checklist: docChecklist,
        token_checklist: {
          token_received: true,
          token_receipt_shared: Boolean(deal.token_checklist?.token_receipt_shared),
        },
        payment_mode: 'complete',
        balance_left: 0,
        final_payment_amount: remainingPaymentNow > 0 ? remainingPaymentNow : undefined,
        final_payment_date: remainingPaymentNow > 0 ? new Date().toISOString() : undefined,
        first_party_name: firstPartyName.trim() || undefined,
        first_party_phone: firstPartyPhone.trim() || undefined,
        second_party_name: secondPartyName.trim() || undefined,
        second_party_phone: secondPartyPhone.trim() || undefined,
        tenure_months: tenureMonths ? Number(tenureMonths) : undefined,
        lock_in_months: lockInMonths ? Number(lockInMonths) : undefined,
        agreement_start_date: agreementStartDate.trim() ? new Date(agreementStartDate.trim()).toISOString() : undefined,
        agreement_details: cleanCustomDetails,
      });

      await mobileApi.finalizeDeal(deal.deal_id);
      triggerHaptic('success');
      showToast('Deal Closed!', `${deal.deal_id} moved to Closed Deals.`, 'success');
      setClosedSummaryVisible(true);
    } catch (err: any) {
      showToast('Cannot Finalize', err?.message || 'Complete required payment & documents first.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 24}>
        <ScreenHeader
          title="Finalize & Close Deal"
          subtitle={`${deal.deal_id} • ${deal.property_society || deal.property_id || ''}`}
          onBack={onClose}
        />

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
          {/* 1. Payment Balance & Receipt Section */}
          <Text style={styles.sectionTitle}>1. Final Payment &amp; Balance Check</Text>
          <View style={styles.card}>
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>Total Final Price</Text>
              <Text style={[styles.payVal, { color: '#1E3A8A', fontSize: 15 }]}>{fmtInr(finalPrice)}</Text>
            </View>
            <View style={styles.payRow}>
              <Text style={styles.payLabel}>Token Paid ({tokenDateStr})</Text>
              <Text style={[styles.payVal, { color: '#166534' }]}>{fmtInr(tokenPaid)}</Text>
            </View>
            <View style={[styles.payRow, { borderBottomWidth: 0, alignItems: 'center' }]}>
              <Text style={styles.payLabel}>Balance Left</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ backgroundColor: currentBalanceLeft === 0 ? '#DCFCE7' : '#FEE2E2', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 99 }}>
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: currentBalanceLeft === 0 ? '#166534' : '#991B1B' }}>
                    {currentBalanceLeft === 0 ? 'PAID' : 'NOT PAID'}
                  </Text>
                </View>
                <Text style={[styles.payVal, { color: currentBalanceLeft === 0 ? '#166534' : '#DC2626', fontSize: 15 }]}>
                  {currentBalanceLeft === 0 ? '₹0' : fmtInr(currentBalanceLeft)}
                </Text>
              </View>
            </View>

            {originalBalanceLeft > 0 && (
              <TouchableOpacity
                style={[styles.balanceCheckRow, remainingPaidChecked && { backgroundColor: '#DCFCE7', borderColor: '#16A34A' }]}
                onPress={() => setRemainingPaidChecked((p) => !p)}
              >
                <Ionicons
                  name={remainingPaidChecked ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={remainingPaidChecked ? '#16A34A' : '#DC2626'}
                />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: remainingPaidChecked ? '#166534' : '#991B1B' }}>
                    {remainingPaidChecked
                      ? `Remaining Balance Collected (${fmtInr(originalBalanceLeft)})`
                      : `Collect Remaining Balance (${fmtInr(originalBalanceLeft)}) *`}
                  </Text>
                  <Text style={{ fontSize: 11, color: '#64748B' }}>
                    Must be paid off before moving to Closed Deals
                  </Text>
                </View>
              </TouchableOpacity>
            )}

            <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
              <TouchableOpacity style={styles.qrBtn} onPress={() => { setQrZoomed(false); setQrVisible(true); }}>
                <Ionicons name="qr-code-outline" size={16} color="#1D4ED8" />
                <Text style={styles.qrBtnText}>Open QR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[
                  styles.qrBtn,
                  { flex: 1.5, backgroundColor: currentBalanceLeft === 0 ? '#EFF6FF' : '#F1F5F9', borderColor: currentBalanceLeft === 0 ? '#93C5FD' : '#CBD5E1' },
                ]}
                onPress={() => {
                  if (currentBalanceLeft > 0) {
                    showToast('Collect Balance First', 'Please collect the remaining balance before generating and sharing the Final Receipt.', 'error');
                    return;
                  }
                  setReceiptVisible(true);
                }}
              >
                <Ionicons name="receipt-outline" size={16} color={currentBalanceLeft === 0 ? '#1D4ED8' : '#94A3B8'} />
                <Text style={[styles.qrBtnText, currentBalanceLeft > 0 && { color: '#64748B' }]}>Final Receipt (G² Brothers)</Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 2. Documents Checklist */}
          <Text style={styles.sectionTitle}>2. Documents Checklist</Text>
          <View style={styles.card}>
            <Text style={styles.subHeader}>Compulsory Documents (All 7 Required)</Text>
            {COMPULSORY_DOCS.map((doc) => (
              <TouchableOpacity key={doc.key} style={styles.docRow} onPress={() => toggleDoc(doc.key)}>
                <Text style={styles.docLabel}>{doc.label} *</Text>
                <Ionicons
                  name={docChecklist[doc.key] ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={docChecklist[doc.key] ? '#16A34A' : '#94A3B8'}
                />
              </TouchableOpacity>
            ))}

            <Text style={[styles.subHeader, { marginTop: 12 }]}>Optional Documents</Text>
            {OPTIONAL_DOCS.map((doc, idx) => (
              <TouchableOpacity
                key={doc.key}
                style={[styles.docRow, idx === OPTIONAL_DOCS.length - 1 && { borderBottomWidth: 0 }]}
                onPress={() => toggleDoc(doc.key)}
              >
                <Text style={[styles.docLabel, { color: '#475569' }]}>{doc.label}</Text>
                <Ionicons
                  name={docChecklist[doc.key] ? 'checkbox' : 'square-outline'}
                  size={22}
                  color={docChecklist[doc.key] ? '#16A34A' : '#94A3B8'}
                />
              </TouchableOpacity>
            ))}
          </View>

          {/* 3. Agreement Terms & Party Details */}
          <Text style={styles.sectionTitle}>3. Agreement Terms &amp; Party Details</Text>
          <View style={styles.card}>
            {[
              { keyLabel: '1st Party', val: firstPartyName, setter: setFirstPartyName, ph: '1st Party full name' },
              { keyLabel: '1st Party Mobile', val: firstPartyPhone, setter: setFirstPartyPhone, ph: '10-digit mobile', kb: 'phone-pad' as const },
              { keyLabel: '2nd Party', val: secondPartyName, setter: setSecondPartyName, ph: '2nd Party full name' },
              { keyLabel: '2nd Party Mobile', val: secondPartyPhone, setter: setSecondPartyPhone, ph: '10-digit mobile', kb: 'phone-pad' as const },
              { keyLabel: 'Property Address', val: propertyAddress, setter: setPropertyAddress, ph: 'Sector / Society / Landmark' },
              { keyLabel: 'Tenure (Months)', val: tenureMonths, setter: setTenureMonths, ph: '11', kb: 'numeric' as const },
              { keyLabel: 'Lock-in (Months)', val: lockInMonths, setter: setLockInMonths, ph: '6', kb: 'numeric' as const },
              { keyLabel: 'Start Date', val: agreementStartDate, setter: setAgreementStartDate, ph: 'YYYY-MM-DD' },
            ].map((row) => (
              <View key={row.keyLabel} style={styles.kvRow}>
                <View style={styles.kvKeyBox}>
                  <Text style={styles.kvKeyText}>{row.keyLabel}</Text>
                </View>
                <TextInput
                  style={styles.kvValInput}
                  value={row.val}
                  onChangeText={row.setter}
                  placeholder={row.ph}
                  placeholderTextColor="#94A3B8"
                  keyboardType={row.kb || 'default'}
                />
              </View>
            ))}

            {customDetails.map((item, idx) => (
              <View key={idx} style={styles.kvRow}>
                <TextInput
                  style={[styles.kvKeyBox, { borderWidth: 1, borderColor: '#CBD5E1', backgroundColor: '#FFFFFF', color: '#0F172A', fontSize: 12, fontWeight: '700' }]}
                  value={item.key}
                  placeholder="Term (e.g. Deposit)"
                  placeholderTextColor="#94A3B8"
                  onChangeText={(txt) =>
                    setCustomDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, key: txt } : x)))
                  }
                />
                <TextInput
                  style={styles.kvValInput}
                  value={item.value}
                  placeholder="Details / Amount"
                  placeholderTextColor="#94A3B8"
                  onChangeText={(txt) =>
                    setCustomDetails((prev) => prev.map((x, i) => (i === idx ? { ...x, value: txt } : x)))
                  }
                />
                <TouchableOpacity
                  onPress={() => setCustomDetails((prev) => prev.filter((_, i) => i !== idx))}
                  style={{ padding: 6 }}
                >
                  <Ionicons name="trash-outline" size={16} color="#DC2626" />
                </TouchableOpacity>
              </View>
            ))}

            <TouchableOpacity
              style={styles.addKvBtn}
              onPress={() => setCustomDetails((prev) => [...prev, { key: '', value: '' }])}
            >
              <Ionicons name="add-circle-outline" size={16} color="#1D4ED8" />
              <Text style={{ fontSize: 12, fontWeight: '700', color: '#1D4ED8' }}>Add Additional Agreement Term</Text>
            </TouchableOpacity>
          </View>

          {extProp?.is_external && !hasOwnerAlready && (
            <View style={[styles.card, { backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }]}>
              <Text style={{ fontSize: 12.5, fontWeight: '800', color: '#1E40AF', marginBottom: 8 }}>
                Owner Details Required Before Closing
              </Text>
              <View style={styles.kvRow}>
                <View style={styles.kvKeyBox}><Text style={styles.kvKeyText}>1st Party Name *</Text></View>
                <TextInput style={styles.kvValInput} value={extOwnerName} onChangeText={setExtOwnerName} placeholder="Owner full name" />
              </View>
              <View style={styles.kvRow}>
                <View style={styles.kvKeyBox}><Text style={styles.kvKeyText}>Owner Mobile *</Text></View>
                <TextInput style={styles.kvValInput} value={extOwnerPhone} onChangeText={setExtOwnerPhone} keyboardType="phone-pad" placeholder="10-digit mobile" />
              </View>
            </View>
          )}

          {/* Submit */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.submitBtn, saving && { opacity: 0.6 }]}
              disabled={saving}
              onPress={handleFinalize}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>Move to Closed Deals</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Full-Screen Zoomed QR Modal */}
        <Modal visible={qrVisible} animationType="fade" transparent onRequestClose={() => setQrVisible(false)}>
          <View style={styles.qrOverlay}>
            <View style={styles.qrModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>G² Brothers Payment QR</Text>
                <TouchableOpacity onPress={() => setQrVisible(false)} style={{ padding: 4 }}>
                  <Ionicons name="close" size={22} color="#0F172A" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2, alignSelf: 'flex-start' }}>Tap QR box to toggle zoom</Text>
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setQrZoomed((z) => !z)}
                style={[styles.qrGraphicBox, qrZoomed && { transform: [{ scale: 1.25 }], marginVertical: 30 }]}
              >
                <Ionicons name="qr-code" size={180} color="#0F172A" />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A', marginTop: 6 }}>G² BROTHERS • UPI</Text>
                <Text style={{ fontSize: 11, color: '#475569' }}>
                  Balance Payable: {fmtInr(originalBalanceLeft || finalPrice)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ width: '100%', backgroundColor: '#1D4ED8', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 8 }}
                onPress={() => setQrVisible(false)}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Close QR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* Cumulative Final Receipt Modal */}
        <Modal visible={receiptVisible} animationType="slide" transparent={false} onRequestClose={() => setReceiptVisible(false)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
            <ScreenHeader title="G² Brothers Final Receipt" subtitle={deal.deal_id} onBack={() => setReceiptVisible(false)} />
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 36 }}>
              <View style={styles.receiptPaper}>
                <View style={styles.receiptHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Image source={G2_LOGO} style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: '#020912' }} resizeMode="contain" />
                    <View>
                      <Text style={styles.receiptBrand}>G² BROTHERS</Text>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>Final Payment Receipt</Text>
                    </View>
                  </View>
                  <Text style={{ fontSize: 11, color: '#475569', fontWeight: '600' }}>{fmtDate(new Date().toISOString())}</Text>
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>PARTY &amp; PROPERTY DETAILS</Text>
                  {rOwnerName ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>1st Party</Text>
                      <Text style={styles.receiptVal}>{rOwnerName}</Text>
                    </View>
                  ) : null}
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>2nd Party</Text>
                    <Text style={styles.receiptVal}>{deal.customer_name || secondPartyName || '2nd Party'}</Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Society Name</Text>
                    <Text style={styles.receiptVal}>{rSociety}</Text>
                  </View>
                  {rUnit ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Flat / Tower / Unit</Text>
                      <Text style={styles.receiptVal}>{rUnit}{rFloor ? ` (Floor: ${rFloor})` : ''}</Text>
                    </View>
                  ) : rFloor ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Floor</Text>
                      <Text style={styles.receiptVal}>{rFloor}</Text>
                    </View>
                  ) : null}
                  {rLocation ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Address</Text>
                      <Text style={styles.receiptVal}>{rLocation}</Text>
                    </View>
                  ) : null}
                  {rBhk ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Configuration</Text>
                      <Text style={styles.receiptVal}>{rBhk}</Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>CUMULATIVE PAYMENT DETAILS</Text>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Total Final Price</Text>
                    <Text style={[styles.receiptVal, { color: '#1E3A8A', fontSize: 15 }]}>{fmtInr(finalPrice)}</Text>
                  </View>
                  {tokenPaid > 0 && (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Token Paid ({tokenDateStr})</Text>
                      <Text style={[styles.receiptVal, { color: '#166534' }]}>{fmtInr(tokenPaid)}</Text>
                    </View>
                  )}
                  {remainingPaymentNow > 0 && (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Balance Paid ({finalPayDateStr})</Text>
                      <Text style={[styles.receiptVal, { color: '#166534' }]}>{fmtInr(remainingPaymentNow)}</Text>
                    </View>
                  )}
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Total Paid</Text>
                    <Text style={styles.receiptVal}>{fmtInr(totalPaidDisplay)}</Text>
                  </View>
                  <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.receiptLabel}>Balance Left</Text>
                    <Text style={[styles.receiptVal, { color: currentBalanceLeft === 0 ? '#166534' : '#B45309' }]}>
                      {currentBalanceLeft === 0 ? '₹0 (Complete)' : fmtInr(currentBalanceLeft)}
                    </Text>
                  </View>
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>AGREEMENT TERMS &amp; FINAL CONFIRMATION</Text>
                  <Text style={{ fontSize: 11.5, color: '#334155', lineHeight: 18 }}>
                    1. Confirms {isSaleTxn ? 'Sale' : 'Rent'} agreement for {rSociety}{rUnit ? `, ${rUnit}` : ''} between {rOwnerName || 'Owner'} (1st Party) and {deal.customer_name || secondPartyName || 'Client'} (2nd Party).{'\n'}
                    2. Tenure: {tenureMonths || '11'} Months • Lock-in: {lockInMonths || '6'} Months{agreementStartDate ? ` • Start: ${agreementStartDate}` : ''}.{'\n'}
                    3. {currentBalanceLeft === 0 ? 'Total Final Price paid in full with ₹0 balance left.' : `Balance of ${fmtInr(currentBalanceLeft)} remains payable prior to handover.`}{'\n'}
                    4. KYC documents and agreement formalities are verified and complete.
                  </Text>
                </View>

                <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 12, alignItems: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E3A8A' }}>Thanks for using our services!</Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>G² Brothers Real Estate</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.submitBtn, { marginTop: 16, flex: 0 }, sharingPdf && { opacity: 0.6 }]}
                disabled={sharingPdf}
                onPress={handleShareFinalReceipt}
              >
                {sharingPdf ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>Share Final Receipt PDF</Text>
                  </View>
                )}
              </TouchableOpacity>
            </ScrollView>
            <ToastHost />
          </View>
        </Modal>

        {/* Deal Closed Celebration & Summary Modal */}
        <Modal
          visible={closedSummaryVisible}
          animationType="fade"
          transparent
          onRequestClose={() => {
            setClosedSummaryVisible(false);
            onFinalized();
          }}
        >
          <View style={{ flex: 1, backgroundColor: 'rgba(15, 23, 42, 0.72)', justifyContent: 'center', padding: 20 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderRadius: 20, padding: 22, borderWidth: 2, borderColor: '#16A34A' }}>
              <View style={{ alignItems: 'center', marginBottom: 14 }}>
                <View style={{ width: 62, height: 62, borderRadius: 31, backgroundColor: '#DCFCE7', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                  <Ionicons name="trophy" size={32} color="#16A34A" />
                </View>
                <Text style={{ fontSize: 20, fontWeight: '900', color: '#0F172A' }}>Deal Closed!</Text>
                <Text style={{ fontSize: 12.5, color: '#475569', marginTop: 3, textAlign: 'center' }}>
                  {deal.customer_name || 'Client'} • {deal.property_society || deal.property_id}
                </Text>
              </View>

              <View style={{ backgroundColor: '#F8FAFC', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, marginBottom: 16 }}>
                <View style={styles.payRow}>
                  <Text style={styles.payLabel}>Deal Amount</Text>
                  <Text style={[styles.payVal, { color: '#1E3A8A', fontSize: 15 }]}>{fmtInr(finalPrice)}</Text>
                </View>
                <View style={styles.payRow}>
                  <Text style={styles.payLabel}>Commission Earned</Text>
                  <Text style={[styles.payVal, { color: '#7C3AED', fontSize: 15 }]}>
                    {fmtInr(Number(deal.final_commission ?? Math.round(finalPrice * 0.5)))}
                  </Text>
                </View>
                <View style={[styles.payRow, { borderBottomWidth: 0 }]}>
                  <Text style={styles.payLabel}>Total Collected</Text>
                  <Text style={[styles.payVal, { color: '#16A34A', fontSize: 15 }]}>{fmtInr(finalPrice)} (Full)</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.submitBtn, { marginBottom: 10 }, sharingPdf && { opacity: 0.6 }]}
                disabled={sharingPdf}
                onPress={handleShareFinalReceipt}
              >
                {sharingPdf ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>Share Final Receipt PDF</Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={{ height: 44, borderRadius: 12, backgroundColor: '#F1F5F9', alignItems: 'center', justifyContent: 'center' }}
                onPress={() => {
                  setClosedSummaryVisible(false);
                  onFinalized();
                }}
              >
                <Text style={{ fontSize: 14, fontWeight: '700', color: '#334155' }}>Done</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        <ToastHost />
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  sectionTitle: { fontSize: 13, fontWeight: '800', color: '#0F172A', marginBottom: 8, marginTop: 4 },
  subHeader: { fontSize: 11, fontWeight: '800', color: '#64748B', textTransform: 'uppercase', marginBottom: 6 },
  card: { backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0', padding: 14, marginBottom: 14 },
  payRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' },
  payLabel: { fontSize: 12.5, color: '#475569' },
  payVal: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  balanceCheckRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 10,
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    backgroundColor: '#FEF2F2',
  },
  qrBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#93C5FD',
    backgroundColor: '#FFFFFF',
  },
  qrBtnText: { fontSize: 12, fontWeight: '700', color: '#1D4ED8' },
  docRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  docLabel: { fontSize: 13, fontWeight: '600', color: '#1E293B', flex: 1, paddingRight: 8 },
  kvRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  kvKeyBox: {
    width: '40%',
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 10,
    justifyContent: 'center',
  },
  kvKeyText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  kvValInput: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    height: 40,
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  addKvBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#93C5FD',
    backgroundColor: '#EFF6FF',
    marginTop: 4,
  },
  cancelBtn: { flex: 1, backgroundColor: '#E2E8F0', borderRadius: 10, paddingVertical: 13, alignItems: 'center' },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  submitBtn: { flex: 1.6, backgroundColor: '#16A34A', borderRadius: 10, paddingVertical: 13, alignItems: 'center', justifyContent: 'center' },
  submitBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  qrOverlay: { flex: 1, backgroundColor: 'rgba(15,23,42,0.78)', justifyContent: 'center', alignItems: 'center', padding: 20 },
  qrModalCard: { width: '100%', maxWidth: 360, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 20, alignItems: 'center' },
  qrGraphicBox: { alignItems: 'center', justifyContent: 'center', padding: 18, marginVertical: 14, backgroundColor: '#F8FAFC', borderRadius: 14, borderWidth: 1.5, borderColor: '#CBD5E1' },
  receiptPaper: { backgroundColor: '#FFFFFF', borderRadius: 14, borderWidth: 2, borderColor: '#1E3A8A', padding: 18 },
  receiptHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 1.5, borderBottomColor: '#E2E8F0', paddingBottom: 12, marginBottom: 12 },
  receiptBrand: { fontSize: 20, fontWeight: '900', color: '#1E3A8A' },
  receiptBox: { backgroundColor: '#F8FAFC', borderRadius: 10, borderWidth: 1, borderColor: '#E2E8F0', padding: 12, marginBottom: 12 },
  receiptBoxTitle: { fontSize: 10, fontWeight: '800', color: '#64748B', marginBottom: 6, letterSpacing: 0.5 },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 10 },
  receiptLabel: { fontSize: 12, color: '#475569' },
  receiptVal: { fontSize: 12.5, fontWeight: '700', color: '#0F172A', flexShrink: 1, textAlign: 'right' },
});
