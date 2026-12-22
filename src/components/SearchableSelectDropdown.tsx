import React, { useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  TextInput,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface DropdownOption {
  value: string;
  label: string;
  subtitle?: string;
}

interface SearchableSelectDropdownProps {
  label?: string;
  placeholder?: string;
  value: string;
  options: DropdownOption[];
  onSelect: (value: string, option?: DropdownOption) => void;
  allowClear?: boolean;
  clearLabel?: string;
  searchPlaceholder?: string;
}

export const SearchableSelectDropdown: React.FC<SearchableSelectDropdownProps> = ({
  label,
  placeholder = 'Select an option...',
  value,
  options,
  onSelect,
  allowClear = false,
  clearLabel = 'Default / None',
  searchPlaceholder = 'Search...',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selectedOption = options.find((o) => o.value === value);
  const filtered = options.filter((o) => {
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      o.label.toLowerCase().includes(q) ||
      (o.subtitle && o.subtitle.toLowerCase().includes(q))
    );
  });

  return (
    <View style={styles.wrapper}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TouchableOpacity
        style={[styles.trigger, open && styles.triggerOpen]}
        onPress={() => setOpen((prev) => !prev)}
        activeOpacity={0.8}
      >
        <Text
          style={[styles.triggerText, !selectedOption && styles.placeholderText]}
          numberOfLines={1}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </Text>
        <Ionicons
          name={open ? 'chevron-up' : 'chevron-down'}
          size={18}
          color="#0F172A"
        />
      </TouchableOpacity>

      {open && (
        <View style={styles.dropdownPanel}>
          <View style={styles.searchRow}>
            <Ionicons name="search" size={15} color="#64748B" />
            <TextInput
              style={styles.searchInput}
              placeholder={searchPlaceholder}
              placeholderTextColor="#94A3B8"
              value={query}
              onChangeText={setQuery}
            />
            {query.length > 0 && (
              <TouchableOpacity onPress={() => setQuery('')}>
                <Ionicons name="close-circle" size={15} color="#94A3B8" />
              </TouchableOpacity>
            )}
          </View>

          <ScrollView style={{ maxHeight: 220 }} nestedScrollEnabled keyboardShouldPersistTaps="handled">
            {allowClear && (
              <TouchableOpacity
                style={[styles.optionRow, !value && styles.optionRowSelected]}
                onPress={() => {
                  onSelect('', undefined);
                  setOpen(false);
                  setQuery('');
                }}
              >
                <Text style={[styles.optionLabel, !value && styles.optionLabelSelected]}>
                  {clearLabel}
                </Text>
                {!value && <Ionicons name="checkmark" size={16} color="#2563EB" />}
              </TouchableOpacity>
            )}
            {filtered.length === 0 ? (
              <Text style={styles.emptyText}>No matching options found</Text>
            ) : (
              filtered.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <TouchableOpacity
                    key={opt.value}
                    style={[styles.optionRow, isSelected && styles.optionRowSelected]}
                    onPress={() => {
                      onSelect(opt.value, opt);
                      setOpen(false);
                      setQuery('');
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.optionLabel, isSelected && styles.optionLabelSelected]}>
                        {opt.label}
                      </Text>
                      {opt.subtitle ? (
                        <Text style={styles.optionSub}>{opt.subtitle}</Text>
                      ) : null}
                    </View>
                    {isSelected && <Ionicons name="checkmark" size={16} color="#2563EB" />}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 10,
    zIndex: 120,
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 5,
  },
  trigger: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
  },
  triggerOpen: {
    borderColor: '#2563EB',
  },
  triggerText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    color: '#0F172A',
  },
  placeholderText: {
    color: '#334155',
  },
  dropdownPanel: {
    marginTop: 4,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    maxHeight: 265,
    overflow: 'hidden',
    zIndex: 999,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    backgroundColor: '#F8FAFC',
    gap: 6,
  },
  searchInput: {
    flex: 1,
    height: 36,
    fontSize: 12,
    color: '#0F172A',
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  optionRowSelected: {
    backgroundColor: '#EFF6FF',
  },
  optionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#0F172A',
  },
  optionLabelSelected: {
    color: '#1D4ED8',
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 1,
  },
  emptyText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    paddingVertical: 14,
  },
});
