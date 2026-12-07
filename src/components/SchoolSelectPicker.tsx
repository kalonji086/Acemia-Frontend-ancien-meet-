import React, { useMemo, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle
} from 'react-native';
import { ChevronDown } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

export interface SchoolSelectOption {
  label: string;
  value: string;
}

interface SchoolSelectPickerProps {
  label: string;
  value: string;
  options: SchoolSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  style?: StyleProp<ViewStyle>;
}

export default function SchoolSelectPicker({
  label,
  value,
  options,
  onChange,
  placeholder = 'Sélectionner',
  style
}: SchoolSelectPickerProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [search, setSearch] = useState('');
  const selectedOption = options.find((option) => option.value === value);
  const filteredOptions = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? options.filter((option) => option.label.toLocaleLowerCase().includes(query))
      : options;
  }, [options, search]);

  const closePicker = () => {
    setVisible(false);
    setSearch('');
  };

  return (
    <>
      <View style={style}>
        <Text style={[styles.label, { color: colors.text.secondary }]}>{label}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ expanded: visible }}
          onPress={() => setVisible(true)}
          style={[styles.trigger, { backgroundColor: colors.background, borderColor: colors.border }]}
        >
          <Text numberOfLines={1} style={{ color: selectedOption ? colors.text.primary : colors.text.disabled, flex: 1 }}>
            {selectedOption?.label || placeholder}
          </Text>
          <ChevronDown size={18} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={closePicker}>
        <View style={styles.overlay}>
          <SafeAreaView style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text.primary }]}>{label}</Text>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Rechercher"
              placeholderTextColor={colors.text.disabled}
              accessibilityLabel={`Rechercher ${label.toLocaleLowerCase()}`}
              style={[styles.searchInput, { color: colors.text.primary, backgroundColor: colors.background, borderColor: colors.border }]}
            />
            <ScrollView
              keyboardShouldPersistTaps="handled"
              style={[styles.options, { borderColor: colors.border }]}
            >
              {filteredOptions.map((option) => {
                const selected = option.value === value;
                return (
                  <TouchableOpacity
                    key={option.value}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    onPress={() => {
                      onChange(option.value);
                      closePicker();
                    }}
                    style={[
                      styles.option,
                      { borderBottomColor: colors.border },
                      selected && { backgroundColor: `${colors.primary}15` }
                    ]}
                  >
                    <Text style={{ color: selected ? colors.primary : colors.text.primary, fontWeight: selected ? '800' : '500' }}>
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
              {!filteredOptions.length && (
                <Text style={[styles.empty, { color: colors.text.secondary }]}>Aucun résultat.</Text>
              )}
            </ScrollView>
            <TouchableOpacity onPress={closePicker} style={[styles.closeButton, { borderColor: colors.border }]}>
              <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Fermer</Text>
            </TouchableOpacity>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  label: { fontSize: 12, fontWeight: '700', marginBottom: 6 },
  trigger: { minHeight: 46, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'center', alignItems: 'center', padding: 18 },
  dialog: { width: '100%', maxWidth: 420, maxHeight: '85%', borderRadius: 16, borderWidth: 1, padding: 16 },
  title: { fontSize: 17, fontWeight: '800', textAlign: 'center', marginBottom: 10 },
  searchInput: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginBottom: 10 },
  options: { borderWidth: 1, borderRadius: 10 },
  option: { minHeight: 46, justifyContent: 'center', paddingHorizontal: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  empty: { padding: 16, textAlign: 'center' },
  closeButton: { minHeight: 42, borderWidth: 1, borderRadius: 10, justifyContent: 'center', alignItems: 'center', marginTop: 10 }
});
