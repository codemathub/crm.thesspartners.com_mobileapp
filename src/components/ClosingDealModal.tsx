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
import { ToastHost } from './ToastHost';
import { showToast } from '../utils/toast';
import { mobileApi } from '../services/api';

export interface ClosingDealSubmitPayload {
  final_price: number;
  payment_mode: 'complete' | 'token';
  token_amount: number;
  balance_left: number;
  moving_charges: number;
  doc_charges: number;
  final_commission: number;
  notes: string;
  receipt_generated_at?: string;
  receipt_shared_at?: string;
}

interface ClosingDealModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  clientName: string;
  propertyId: string;
  propertyLabel?: string;
  propertyLocation?: string;
  propertyBhk?: string;
  transactionType?: 'rent' | 'sale' | string;
  initialFinalPrice?: number | null;
  initialPaymentMode?: 'complete' | 'token';
  initialTokenAmount?: number | null;
  initialMovingCharges?: number | null;
  initialDocCharges?: number | null;
  initialFinalCommission?: number | null;
  initialNotes?: string;
  submitting?: boolean;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (payload: ClosingDealSubmitPayload) => Promise<void>;
}

const fmtInr = (n: number) => `₹${Math.max(0, Math.round(n)).toLocaleString('en-IN')}`;
const G2_LOGO = require('../../assets/logo.png');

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

export const ClosingDealModal: React.FC<ClosingDealModalProps> = ({
  visible,
  title = 'Closing Deal',
  subtitle,
  clientName,
  propertyId,
  propertyLabel,
  propertyLocation,
  propertyBhk,
  transactionType = 'rent',
  initialFinalPrice,
  initialPaymentMode = 'token',
  initialTokenAmount,
  initialMovingCharges,
  initialDocCharges,
  initialFinalCommission,
  initialNotes = '',
  submitting = false,
  submitLabel,
  onClose,
  onSubmit,
}) => {
  const [finalPrice, setFinalPrice] = useState('');
  const [paymentMode, setPaymentMode] = useState<'complete' | 'token'>(initialPaymentMode);
  const [modeDropdownOpen, setModeDropdownOpen] = useState(false);
  const [tokenAmount, setTokenAmount] = useState('');
  const [movingCharges, setMovingCharges] = useState('');
  const [docCharges, setDocCharges] = useState('');
  const [propertyAddress, setPropertyAddress] = useState('');
  const [finalCommission, setFinalCommission] = useState('');
  const [commissionCustom, setCommissionCustom] = useState(false);
  const [notes, setNotes] = useState('');

  const [qrZoomVisible, setQrZoomVisible] = useState(false);
  const [qrZoomed, setQrZoomed] = useState(false);
  const [receiptVisible, setReceiptVisible] = useState(false);
  const [receiptGeneratedAt, setReceiptGeneratedAt] = useState<string | undefined>(undefined);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [propDetail, setPropDetail] = useState<any | null>(null);

  useEffect(() => {
    if (!visible) return;
    if (propertyId && propertyId !== 'OTHER') {
      mobileApi.getProperty(propertyId).then((p) => {
        setPropDetail(p);
        if (p?.location && !propertyAddress) setPropertyAddress(p.location);
      }).catch(() => setPropDetail(null));
    } else {
      setPropDetail(null);
    }
    const fp = initialFinalPrice != null && initialFinalPrice > 0 ? String(initialFinalPrice) : '';
    setFinalPrice(fp);
    const mode = initialPaymentMode || 'token';
    setPaymentMode(mode);
    setModeDropdownOpen(false);
    if (mode === 'complete' && fp) {
      setTokenAmount(fp);
    } else {
      setTokenAmount(initialTokenAmount != null && initialTokenAmount > 0 ? String(initialTokenAmount) : '');
    }
    setMovingCharges(initialMovingCharges != null && initialMovingCharges > 0 ? String(initialMovingCharges) : '');
    setDocCharges(initialDocCharges != null && initialDocCharges > 0 ? String(initialDocCharges) : '');
    setPropertyAddress(propertyLocation || '');
    if (initialFinalCommission != null) {
      setFinalCommission(String(initialFinalCommission));
      setCommissionCustom(true);
    } else if (fp) {
      setFinalCommission(String(Math.round(Number(fp) * 0.5)));
      setCommissionCustom(false);
    } else {
      setFinalCommission('');
      setCommissionCustom(false);
    }
    setNotes(initialNotes || '');
    setReceiptGeneratedAt(undefined);
    setReceiptVisible(false);
    setQrZoomVisible(false);
    setQrZoomed(false);
  }, [visible, initialFinalPrice, initialPaymentMode, initialTokenAmount, initialMovingCharges, initialDocCharges, initialFinalCommission, initialNotes]);

  const numericFinalPrice = Math.max(0, Number(finalPrice) || 0);
  const numericToken = paymentMode === 'complete' ? numericFinalPrice : Math.max(0, Number(tokenAmount) || 0);
  const numericBalanceLeft = paymentMode === 'complete' ? 0 : Math.max(0, numericFinalPrice - numericToken);
  const numericMoving = Math.max(0, Number(movingCharges) || 0);
  const numericDoc = Math.max(0, Number(docCharges) || 0);
  const numericCommission = Math.max(0, Number(finalCommission) || 0);

  const handleFinalPriceChange = (txt: string) => {
    const clean = txt.replace(/[^0-9.]/g, '');
    setFinalPrice(clean);
    const val = Number(clean) || 0;
    if (!commissionCustom) {
      setFinalCommission(val > 0 ? String(Math.round(val * 0.5)) : '');
    }
    if (paymentMode === 'complete') {
      setTokenAmount(clean);
    }
  };

  const handleSelectMode = (mode: 'complete' | 'token') => {
    setPaymentMode(mode);
    setModeDropdownOpen(false);
    if (mode === 'complete') {
      setTokenAmount(finalPrice);
    } else if (tokenAmount === finalPrice) {
      setTokenAmount('');
    }
  };

  const validateForm = (): boolean => {
    if (numericFinalPrice <= 0) {
      showToast('Final Price Required', 'Please enter a valid Final Price.', 'error');
      return false;
    }
    if (paymentMode === 'token' && numericToken <= 0) {
      showToast('Token Amount Required', 'Please enter the Token Amount received.', 'error');
      return false;
    }
    if (paymentMode === 'token' && numericToken > numericFinalPrice) {
      showToast('Invalid Token', 'Token amount cannot exceed Final Price.', 'error');
      return false;
    }
    return true;
  };

  const rSociety = propDetail?.society_name || propertyLabel || propertyId;
  const rUnit = propDetail?.unit_number || '';
  const rFloor = propDetail?.floor || '';
  const rLocation = propertyAddress.trim() || propDetail?.location || propertyLocation || '';
  const rBhk = propDetail?.property_type || propertyBhk || '';
  const rOwnerName = propDetail?.owner_name || '';
  const isSaleTxn = String(transactionType || propDetail?.transaction_type || 'rent').toLowerCase() === 'sale';

  const buildReceiptHtml = (logoDataUri?: string) => {
    const todayStr = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const receiptNo = `G2-${propertyId || 'DEAL'}-${Date.now().toString().slice(-5)}`;
    const paymentBadge = paymentMode === 'complete' ? 'COMPLETE (FULL PAYMENT)' : 'TOKEN PAYMENT';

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
    .brand { font-size: 24px; font-weight: 900; color: #1E3A8A; letter-spacing: 0.5px; }
    .subbrand { font-size: 12px; color: #64748B; margin-top: 3px; }
    .meta { text-align: right; font-size: 12px; color: #475569; }
    .badge { display: inline-block; padding: 5px 12px; border-radius: 99px; font-size: 11px; font-weight: 800; background: ${paymentMode === 'complete' ? '#DCFCE7' : '#DBEAFE'}; color: ${paymentMode === 'complete' ? '#166534' : '#1E40AF'}; margin-bottom: 14px; }
    .section { background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }
    .section-title { font-size: 11px; font-weight: 800; color: #64748B; text-transform: uppercase; letter-spacing: 0.6px; margin-bottom: 8px; }
    .row { display: flex; justify-content: space-between; padding: 6px 0; border-bottom: 1px dashed #E2E8F0; font-size: 14px; }
    .row:last-child { border-bottom: none; }
    .label { color: #475569; }
    .val { font-weight: 700; color: #0F172A; text-align: right; }
    .total-row { font-size: 16px; font-weight: 900; color: #1E3A8A; padding-top: 8px; }
    .balance-row { font-size: 15px; font-weight: 800; color: ${numericBalanceLeft === 0 ? '#166534' : '#B45309'}; }
    .terms-list { margin: 0; padding-left: 18px; font-size: 12.5px; color: #334155; line-height: 1.65; }
    .footer { text-align: center; margin-top: 22px; padding-top: 14px; border-top: 1px solid #E2E8F0; font-size: 13px; font-weight: 700; color: #1E3A8A; }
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
          <div class="subbrand">Payment Receipt &amp; Confirmation</div>
        </div>
      </div>
      <div class="meta">
        <div><strong>Receipt #:</strong> ${receiptNo}</div>
        <div><strong>Date:</strong> ${todayStr}</div>
      </div>
    </div>

    <div class="badge">${paymentBadge}</div>

    <div class="section">
      <div class="section-title">Client, Owner &amp; Property Details</div>
      <div class="row"><span class="label">Client Name</span><span class="val">${clientName || 'Valued Client'}</span></div>
      ${rOwnerName ? `<div class="row"><span class="label">Owner Name</span><span class="val">${rOwnerName}</span></div>` : ''}
      <div class="row"><span class="label">Society Name</span><span class="val">${rSociety}</span></div>
      ${rUnit ? `<div class="row"><span class="label">Flat / Tower / Unit</span><span class="val">${rUnit}${rFloor ? ` (Floor: ${rFloor})` : ''}</span></div>` : (rFloor ? `<div class="row"><span class="label">Floor</span><span class="val">${rFloor}</span></div>` : '')}
      ${rLocation ? `<div class="row"><span class="label">Address</span><span class="val">${rLocation}</span></div>` : ''}
      ${rBhk ? `<div class="row"><span class="label">Configuration</span><span class="val">${rBhk}</span></div>` : ''}
      <div class="row"><span class="label">Agreement Type</span><span class="val">${isSaleTxn ? 'Sale Agreement' : 'Rent Agreement'}</span></div>
    </div>

    <div class="section">
      <div class="section-title">Payment Breakdown</div>
      <div class="row total-row"><span class="label">Total Final Price</span><span class="val">${fmtInr(numericFinalPrice)}</span></div>
      <div class="row">
        <span class="label">${paymentMode === 'complete' ? 'Payment Status' : 'Token Amount Paid'}</span>
        <span class="val">${paymentMode === 'complete' ? `Complete (${fmtInr(numericFinalPrice)})` : fmtInr(numericToken)}</span>
      </div>
      <div class="row balance-row">
        <span class="label">Balance Left</span>
        <span class="val">${paymentMode === 'complete' ? '₹0 (Complete)' : fmtInr(numericBalanceLeft)}</span>
      </div>
    </div>

    <div class="section">
      <div class="section-title">Agreement Terms &amp; Confirmation</div>
      <ol class="terms-list">
        <li>This receipt confirms the ${isSaleTxn ? 'Sale' : 'Rent'} transaction for <strong>${rSociety}${rUnit ? `, ${rUnit}` : ''}</strong> between ${rOwnerName || 'the Property Owner'} (1st Party) and ${clientName || 'the Client'} (2nd Party).</li>
        <li>${paymentMode === 'complete' ? 'Full agreed payment has been received and marked Complete.' : `Token payment of ${fmtInr(numericToken)} has been received; remaining balance of ${fmtInr(numericBalanceLeft)} is due prior to final agreement &amp; possession.`}</li>
        <li>Standard KYC verification (Aadhaar &amp; Passport Photos) and signed agreement formalities apply before key handover.</li>
        <li>All terms, tenure, and lock-in conditions are governed by the executed ${isSaleTxn ? 'Sale' : 'Rent'} Agreement.</li>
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

  const handleOpenReceipt = () => {
    if (!validateForm()) return;
    setReceiptGeneratedAt(new Date().toISOString());
    setReceiptVisible(true);
  };

  const buildPayload = (sharedAt?: string): ClosingDealSubmitPayload => ({
    final_price: numericFinalPrice,
    payment_mode: paymentMode,
    token_amount: numericToken,
    balance_left: numericBalanceLeft,
    moving_charges: numericMoving,
    doc_charges: numericDoc,
    final_commission: numericCommission,
    notes: notes.trim() || `${paymentMode === 'complete' ? 'Complete payment' : 'Token'} collected (${fmtInr(numericToken)})`,
    receipt_generated_at: receiptGeneratedAt || new Date().toISOString(),
    receipt_shared_at: sharedAt,
  });

  const handleShareReceiptAndProceed = async () => {
    if (!validateForm()) return;
    setSharingPdf(true);
    try {
      const logoUri = await getLogoDataUri();
      const html = buildReceiptHtml(logoUri);
      if (Platform.OS === 'web') {
        await Share.share({
          title: `G² Brothers Receipt — ${clientName}`,
          message: `G² Brothers Receipt\nClient: ${clientName}\nProperty: ${propertyLabel || propertyId}\nFinal Price: ${fmtInr(numericFinalPrice)}\nPaid: ${paymentMode === 'complete' ? 'Complete' : fmtInr(numericToken)}\nBalance Left: ${fmtInr(numericBalanceLeft)}\nThanks for using our services!`,
        });
      } else {
        const { uri } = await Print.printToFileAsync({ html });
        const canShare = await Sharing.isAvailableAsync();
        if (canShare) {
          await Sharing.shareAsync(uri, {
            mimeType: 'application/pdf',
            dialogTitle: `Share G² Brothers Receipt — ${clientName}`,
            UTI: 'com.adobe.pdf',
          });
        } else {
          await Share.share({
            title: `G² Brothers Receipt — ${clientName}`,
            message: `G² Brothers Receipt\nClient: ${clientName}\nProperty: ${propertyLabel || propertyId}\nFinal Price: ${fmtInr(numericFinalPrice)}\nPaid: ${paymentMode === 'complete' ? 'Complete' : fmtInr(numericToken)}\nBalance Left: ${fmtInr(numericBalanceLeft)}\nThanks for using our services!`,
          });
        }
      }
      const sharedTime = new Date().toISOString();
      setReceiptVisible(false);
      await onSubmit(buildPayload(sharedTime));
    } catch (err: any) {
      showToast('Share Error', err?.message || 'Could not share receipt.', 'error');
    } finally {
      setSharingPdf(false);
    }
  };

  const handleCollectSubmit = async () => {
    if (!validateForm()) return;
    await onSubmit(buildPayload(undefined));
  };

  const actionButtonText =
    submitLabel ||
    (paymentMode === 'complete' ? 'Complete Payment & Proceed' : 'Collect Token & Proceed');

  return (
    <Modal visible={visible} animationType="slide" transparent={false} onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: '#F8FAFC' }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={Platform.OS === 'ios' ? 64 : 24}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={{ padding: 4 }}>
            <Ionicons name="arrow-back" size={22} color="#0F172A" />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{title}</Text>
            <Text style={styles.headerSub} numberOfLines={1}>{subtitle || `${clientName} • #${propertyId}`}</Text>
          </View>
        </View>

        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets={true}>
          {/* Summary Banner */}
          <View style={styles.summaryCard}>
            <View style={{ flex: 1 }}>
              <Text style={styles.summaryEyebrow}>DEAL SUMMARY</Text>
              <Text style={styles.summaryClient}>{clientName}</Text>
              <Text style={styles.summaryProp} numberOfLines={2}>
                {propertyLabel || propertyId}{propertyBhk ? ` • ${propertyBhk}` : ''}{propertyLocation ? ` • ${propertyLocation}` : ''}
              </Text>
            </View>
            <TouchableOpacity style={styles.qrChipBtn} onPress={() => { setQrZoomed(false); setQrZoomVisible(true); }}>
              <Ionicons name="qr-code-outline" size={18} color="#1D4ED8" />
              <Text style={styles.qrChipText}>Show QR</Text>
            </TouchableOpacity>
          </View>

          {/* 1. Final Price */}
          <Text style={styles.label}>Final Price (₹) *</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter final agreed price (e.g. 25000)"
            placeholderTextColor="#94A3B8"
            keyboardType="numeric"
            value={finalPrice}
            onChangeText={handleFinalPriceChange}
          />

          {/* 2. Payment Mode Dropdown (Complete vs Token) */}
          <Text style={[styles.label, { marginTop: 12 }]}>Payment Type *</Text>
          <TouchableOpacity
            style={styles.dropdownBtn}
            onPress={() => setModeDropdownOpen((prev) => !prev)}
            activeOpacity={0.8}
          >
            <Text style={styles.dropdownBtnText}>
              {paymentMode === 'complete' ? 'Complete (Full Final Price)' : 'Token (Partial / Custom Amount)'}
            </Text>
            <Ionicons name={modeDropdownOpen ? 'chevron-up' : 'chevron-down'} size={18} color="#0F172A" />
          </TouchableOpacity>

          {modeDropdownOpen && (
            <View style={styles.dropdownMenu}>
              <TouchableOpacity
                style={[styles.dropdownItem, paymentMode === 'complete' && styles.dropdownItemActive]}
                onPress={() => handleSelectMode('complete')}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.dropdownItemTitle, paymentMode === 'complete' && { color: '#1D4ED8' }]}>Complete</Text>
                  <Text style={styles.dropdownItemSub}>Auto-fills full Final Price ({fmtInr(numericFinalPrice)})</Text>
                </View>
                {paymentMode === 'complete' && <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />}
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.dropdownItem, paymentMode === 'token' && styles.dropdownItemActive]}
                onPress={() => handleSelectMode('token')}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.dropdownItemTitle, paymentMode === 'token' && { color: '#1D4ED8' }]}>Token</Text>
                  <Text style={styles.dropdownItemSub}>Enter custom token amount &amp; track Balance Left</Text>
                </View>
                {paymentMode === 'token' && <Ionicons name="checkmark-circle" size={18} color="#1D4ED8" />}
              </TouchableOpacity>
            </View>
          )}

          {/* Paid / Token Amount + Live Balance Left */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>{paymentMode === 'complete' ? 'Paid Amount (₹)' : 'Token Amount (₹) *'}</Text>
              <TextInput
                style={[styles.input, paymentMode === 'complete' && { backgroundColor: '#F1F5F9', color: '#0F172A' }]}
                placeholder="Enter token amount"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                editable={paymentMode === 'token'}
                value={paymentMode === 'complete' ? finalPrice : tokenAmount}
                onChangeText={(t) => setTokenAmount(t.replace(/[^0-9.]/g, ''))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Balance Left</Text>
              <View style={styles.balanceBox}>
                <Text style={[styles.balanceText, { color: numericBalanceLeft === 0 ? '#166534' : '#B45309' }]}>
                  {paymentMode === 'complete' ? 'Complete (₹0)' : fmtInr(numericBalanceLeft)}
                </Text>
              </View>
            </View>
          </View>

          {/* 3. Moving Charges, Doc Charges & Final Commission (50% Auto) */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Moving Charges (₹)</Text>
              <TextInput
                style={styles.input}
                placeholder="0"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                value={movingCharges}
                onChangeText={(t) => setMovingCharges(t.replace(/[^0-9.]/g, ''))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Doc Charges (₹)</Text>
              <TextInput
                style={styles.input}
                placeholder="0"
                placeholderTextColor="#94A3B8"
                keyboardType="numeric"
                value={docCharges}
                onChangeText={(t) => setDocCharges(t.replace(/[^0-9.]/g, ''))}
              />
            </View>
          </View>

          <View style={{ marginTop: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <Text style={styles.label}>Final Commission (50% Auto, Editable) (₹)</Text>
              {commissionCustom && (
                <TouchableOpacity
                  onPress={() => {
                    setCommissionCustom(false);
                    setFinalCommission(numericFinalPrice > 0 ? String(Math.round(numericFinalPrice * 0.5)) : '');
                  }}
                >
                  <Text style={{ fontSize: 11, fontWeight: '700', color: '#1D4ED8' }}>Reset 50%</Text>
                </TouchableOpacity>
              )}
            </View>
            <TextInput
              style={styles.input}
              placeholder="Auto-calculated 50% of Final Price"
              placeholderTextColor="#94A3B8"
              keyboardType="numeric"
              value={finalCommission}
              onChangeText={(t) => {
                setCommissionCustom(true);
                setFinalCommission(t.replace(/[^0-9.]/g, ''));
              }}
            />
          </View>

          {/* Address (shown below Floor on Receipt) */}
          <Text style={[styles.label, { marginTop: 12 }]}>Property Address (Shown on Receipt)</Text>
          <TextInput
            style={styles.input}
            placeholder="Enter property address / sector / landmark"
            placeholderTextColor="#94A3B8"
            value={propertyAddress}
            onChangeText={setPropertyAddress}
          />

          {/* Notes */}
          <Text style={[styles.label, { marginTop: 12 }]}>Closing Notes</Text>
          <TextInput
            style={[styles.input, { height: 80, textAlignVertical: 'top', paddingTop: 10 }]}
            placeholder="Payment reference, remarks..."
            placeholderTextColor="#94A3B8"
            value={notes}
            onChangeText={setNotes}
            multiline
          />

          {/* Action Buttons: Generate Receipt + Collect/Complete */}
          <TouchableOpacity style={styles.receiptBtn} onPress={handleOpenReceipt}>
            <Ionicons name="receipt-outline" size={18} color="#1D4ED8" />
            <Text style={styles.receiptBtnText}>Generate Receipt (G² Brothers)</Text>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
              disabled={submitting}
              onPress={handleCollectSubmit}
            >
              {submitting ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.submitBtnText}>{actionButtonText}</Text>
              )}
            </TouchableOpacity>
          </View>
        </ScrollView>

        {/* Full-Screen Zoomed QR Modal */}
        <Modal visible={qrZoomVisible} animationType="fade" transparent onRequestClose={() => setQrZoomVisible(false)}>
          <View style={styles.qrOverlay}>
            <View style={styles.qrModalCard}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                <Text style={{ fontSize: 16, fontWeight: '800', color: '#0F172A' }}>G² Brothers Payment QR</Text>
                <TouchableOpacity onPress={() => setQrZoomVisible(false)} style={{ padding: 4 }}>
                  <Ionicons name="close" size={22} color="#0F172A" />
                </TouchableOpacity>
              </View>
              <Text style={{ fontSize: 12, color: '#64748B', marginTop: 2, alignSelf: 'flex-start' }}>
                Tap QR box to toggle zoom
              </Text>
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => setQrZoomed((z) => !z)}
                style={[styles.qrGraphicBox, qrZoomed && { transform: [{ scale: 1.25 }], marginVertical: 30 }]}
              >
                <Ionicons name="qr-code" size={180} color="#0F172A" />
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#1E3A8A', marginTop: 6 }}>G² BROTHERS • UPI</Text>
                <Text style={{ fontSize: 11, color: '#475569' }}>
                  Payable: {fmtInr(numericToken || numericFinalPrice)}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={{ width: '100%', backgroundColor: '#1D4ED8', borderRadius: 10, paddingVertical: 12, alignItems: 'center', marginTop: 8 }}
                onPress={() => setQrZoomVisible(false)}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>Close QR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal>

        {/* GE Brother Receipt / Invoice Generator Preview + Share Modal */}
        <Modal visible={receiptVisible} animationType="slide" transparent={false} onRequestClose={() => setReceiptVisible(false)}>
          <View style={{ flex: 1, backgroundColor: '#F8FAFC' }}>
            <View style={styles.header}>
              <TouchableOpacity onPress={() => setReceiptVisible(false)} style={{ padding: 4 }}>
                <Ionicons name="arrow-back" size={22} color="#0F172A" />
              </TouchableOpacity>
              <View style={{ flex: 1 }}>
                <Text style={styles.headerTitle}>G² Brothers Receipt</Text>
                <Text style={styles.headerSub}>Client: {clientName}</Text>
              </View>
            </View>
            <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: 36 }}>
              <View style={styles.receiptPaper}>
                <View style={styles.receiptHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Image
                      source={G2_LOGO}
                      style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: '#020912' }}
                      resizeMode="contain"
                    />
                    <View>
                      <Text style={styles.receiptBrand}>G² BROTHERS</Text>
                      <Text style={{ fontSize: 11, color: '#64748B' }}>Official Payment Receipt</Text>
                    </View>
                  </View>
                  <Text style={{ fontSize: 11, color: '#475569', fontWeight: '600' }}>
                    {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </Text>
                </View>

                <View style={[styles.receiptBadge, { backgroundColor: paymentMode === 'complete' ? '#DCFCE7' : '#DBEAFE' }]}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: paymentMode === 'complete' ? '#166534' : '#1E40AF' }}>
                    {paymentMode === 'complete' ? 'COMPLETE PAYMENT' : 'TOKEN PAYMENT'}
                  </Text>
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>CLIENT, OWNER &amp; PROPERTY</Text>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Client Name</Text>
                    <Text style={styles.receiptVal}>{clientName}</Text>
                  </View>
                  {rOwnerName ? (
                    <View style={styles.receiptRow}>
                      <Text style={styles.receiptLabel}>Owner Name</Text>
                      <Text style={styles.receiptVal}>{rOwnerName}</Text>
                    </View>
                  ) : null}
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
                  <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.receiptLabel}>Agreement Type</Text>
                    <Text style={styles.receiptVal}>{isSaleTxn ? 'Sale Agreement' : 'Rent Agreement'}</Text>
                  </View>
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>PAYMENT SUMMARY</Text>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>Total Final Price</Text>
                    <Text style={[styles.receiptVal, { color: '#1E3A8A', fontSize: 15 }]}>{fmtInr(numericFinalPrice)}</Text>
                  </View>
                  <View style={styles.receiptRow}>
                    <Text style={styles.receiptLabel}>{paymentMode === 'complete' ? 'Paid Status' : 'Token Paid'}</Text>
                    <Text style={[styles.receiptVal, { color: '#166534' }]}>
                      {paymentMode === 'complete' ? `Complete (${fmtInr(numericFinalPrice)})` : fmtInr(numericToken)}
                    </Text>
                  </View>
                  <View style={[styles.receiptRow, { borderBottomWidth: 0 }]}>
                    <Text style={styles.receiptLabel}>Balance Left</Text>
                    <Text style={[styles.receiptVal, { color: numericBalanceLeft === 0 ? '#166534' : '#B45309' }]}>
                      {paymentMode === 'complete' ? '₹0 (Complete)' : fmtInr(numericBalanceLeft)}
                    </Text>
                  </View>
                </View>

                <View style={styles.receiptBox}>
                  <Text style={styles.receiptBoxTitle}>AGREEMENT TERMS &amp; CONFIRMATION</Text>
                  <Text style={{ fontSize: 11.5, color: '#334155', lineHeight: 18 }}>
                    1. Confirms {isSaleTxn ? 'Sale' : 'Rent'} transaction for {rSociety}{rUnit ? `, ${rUnit}` : ''} between {rOwnerName || 'Owner'} (1st Party) and {clientName} (2nd Party).{'\n'}
                    2. {paymentMode === 'complete' ? 'Full agreed payment received and marked Complete.' : `Token of ${fmtInr(numericToken)} received; balance of ${fmtInr(numericBalanceLeft)} due prior to handover.`}{'\n'}
                    3. KYC verification and signed agreement formalities apply prior to possession.{'\n'}
                    4. Governed by the executed {isSaleTxn ? 'Sale' : 'Rent'} Agreement terms.
                  </Text>
                </View>

                <View style={{ borderTopWidth: 1, borderTopColor: '#E2E8F0', paddingTop: 14, alignItems: 'center', marginTop: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: '800', color: '#1E3A8A' }}>Thanks for using our services!</Text>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>G² Brothers Real Estate</Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.submitBtn, { marginTop: 16, backgroundColor: '#16A34A', flex: 0 }, sharingPdf && { opacity: 0.6 }]}
                disabled={sharingPdf}
                onPress={handleShareReceiptAndProceed}
              >
                {sharingPdf ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Ionicons name="share-social-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.submitBtnText}>Share Receipt PDF &amp; Proceed</Text>
                  </View>
                )}
              </TouchableOpacity>
            </ScrollView>
            <ToastHost />
          </View>
        </Modal>

        <ToastHost />
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 48 : 16,
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderColor: '#E2E8F0',
    gap: 10,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  headerSub: { fontSize: 12, color: '#64748B' },
  summaryCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    gap: 10,
  },
  summaryEyebrow: { fontSize: 10, fontWeight: '800', color: '#1E40AF', letterSpacing: 0.5 },
  summaryClient: { fontSize: 15, fontWeight: '800', color: '#0F172A', marginTop: 2 },
  summaryProp: { fontSize: 12, color: '#475569', marginTop: 2 },
  qrChipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#93C5FD',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  qrChipText: { fontSize: 12, fontWeight: '700', color: '#1D4ED8' },
  label: { fontSize: 12, fontWeight: '700', color: '#334155', marginBottom: 4 },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  dropdownBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
  },
  dropdownBtnText: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  dropdownMenu: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    marginTop: 4,
    overflow: 'hidden',
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  dropdownItemActive: { backgroundColor: '#EFF6FF' },
  dropdownItemTitle: { fontSize: 13, fontWeight: '700', color: '#0F172A' },
  dropdownItemSub: { fontSize: 11, color: '#64748B', marginTop: 1 },
  balanceBox: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  balanceText: { fontSize: 14, fontWeight: '800' },
  receiptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 16,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#93C5FD',
  },
  receiptBtnText: { fontSize: 13, fontWeight: '800', color: '#1D4ED8' },
  cancelBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
  },
  cancelBtnText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  submitBtn: {
    flex: 1.6,
    backgroundColor: '#16A34A',
    borderRadius: 10,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { fontSize: 13, fontWeight: '800', color: '#FFFFFF' },
  qrOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  qrModalCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
    alignItems: 'center',
  },
  qrGraphicBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 18,
    marginVertical: 14,
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
  },
  receiptPaper: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 2,
    borderColor: '#1E3A8A',
    padding: 18,
  },
  receiptHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    borderBottomWidth: 1.5,
    borderBottomColor: '#E2E8F0',
    paddingBottom: 12,
    marginBottom: 12,
  },
  receiptBrand: { fontSize: 20, fontWeight: '900', color: '#1E3A8A' },
  receiptBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, marginBottom: 12 },
  receiptBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    padding: 12,
    marginBottom: 12,
  },
  receiptBoxTitle: { fontSize: 10, fontWeight: '800', color: '#64748B', marginBottom: 6, letterSpacing: 0.5 },
  receiptRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 10,
  },
  receiptLabel: { fontSize: 12, color: '#475569' },
  receiptVal: { fontSize: 12.5, fontWeight: '700', color: '#0F172A', flexShrink: 1, textAlign: 'right' },
});
