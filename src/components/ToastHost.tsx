import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SAFE_TOP_PADDING } from '../theme/tokens';
import { subscribeToast, ToastPayload } from '../utils/toast';

export const ToastHost: React.FC = () => {
  const [toast, setToast] = useState<ToastPayload | null>(null);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const unsub = subscribeToast((payload) => {
      setToast(payload);
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => setToast(null), 3200);
    });
    return () => {
      unsub();
      if (timer) clearTimeout(timer);
    };
  }, []);

  if (!toast) return null;

  const isSuccess = toast.type === 'success';
  const isError = toast.type === 'error';
  const accentColor = isSuccess ? '#16A34A' : isError ? '#DC2626' : '#2563EB';
  const softBg = isSuccess ? '#DCFCE7' : isError ? '#FEE2E2' : '#DBEAFE';
  const iconName = isSuccess ? 'checkmark-circle' : isError ? 'alert-circle' : 'information-circle';

  return (
    <View style={styles.overlay} pointerEvents="box-none">
      <TouchableOpacity
        style={[styles.banner, { borderLeftColor: accentColor }]}
        activeOpacity={0.92}
        onPress={() => setToast(null)}
      >
        <View style={[styles.iconBox, { backgroundColor: softBg }]}>
          <Ionicons name={iconName} size={19} color={accentColor} />
        </View>
        <View style={styles.content}>
          <Text style={styles.title} numberOfLines={1}>{toast.title}</Text>
          {toast.body ? (
            <Text style={styles.body} numberOfLines={3}>{toast.body}</Text>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={() => setToast(null)}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          style={styles.closeBtn}
        >
          <Ionicons name="close" size={16} color="#64748B" />
        </TouchableOpacity>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: SAFE_TOP_PADDING + 8,
    left: 14,
    right: 14,
    zIndex: 9999,
    elevation: 16,
  },
  banner: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderLeftWidth: 4,
    paddingVertical: 11,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 12,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  body: {
    fontSize: 12,
    color: '#475569',
    marginTop: 2,
    lineHeight: 16,
  },
  closeBtn: {
    padding: 4,
  },
});
