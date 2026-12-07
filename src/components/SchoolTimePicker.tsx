import React, { useEffect, useState } from 'react';
import { Modal, ScrollView, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { Clock3 } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

interface SchoolTimePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  style?: StyleProp<ViewStyle>;
}

export default function SchoolTimePicker({ label, value, onChange, style }: SchoolTimePickerProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [hour, setHour] = useState('08');
  const [minute, setMinute] = useState('00');

  useEffect(() => {
    if (!visible) return;
    const [savedHour, savedMinute] = value.slice(0, 5).split(':');
    setHour(/^(0\d|1\d|2[0-3])$/.test(savedHour || '') ? savedHour : '08');
    setMinute(/^(0\d|[1-5]\d)$/.test(savedMinute || '') ? savedMinute : '00');
  }, [value, visible]);

  const saveTime = () => {
    onChange(`${hour}:${minute}`);
    setVisible(false);
  };

  const renderChoices = (
    title: string,
    choices: string[],
    selected: string,
    onSelect: (choice: string) => void
  ) => (
    <View style={styles.choiceColumn}>
      <Text style={[styles.sectionTitle, { color: colors.text.secondary }]}>{title}</Text>
      <ScrollView style={[styles.choiceList, { borderColor: colors.border }]} contentContainerStyle={styles.choiceGrid} nestedScrollEnabled>
        {choices.map((choice) => (
          <TouchableOpacity
            key={choice}
            accessibilityRole="button"
            accessibilityState={{ selected: choice === selected }}
            onPress={() => onSelect(choice)}
            style={[styles.choice, { borderColor: colors.border }, choice === selected && { backgroundColor: colors.primary, borderColor: colors.primary }]}
          >
            <Text style={{ color: choice === selected ? '#fff' : colors.text.primary, fontWeight: '700' }}>{choice}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setVisible(true)}
        style={[styles.trigger, { backgroundColor: colors.background, borderColor: colors.border }, style]}
      >
        <Clock3 size={18} color={colors.primary} />
        <Text style={{ color: value ? colors.text.primary : colors.text.disabled, flex: 1 }}>{value ? value.slice(0, 5) : label}</Text>
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <SafeAreaView style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text.primary }]}>{label}</Text>
            <Text style={[styles.preview, { color: colors.primary }]}>{hour}:{minute}</Text>
            <View style={styles.columns}>
              {renderChoices('Heure', Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0')), hour, setHour)}
              {renderChoices('Minutes', Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0')), minute, setMinute)}
            </View>
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => setVisible(false)} style={[styles.actionButton, { borderColor: colors.border }]}>
                <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Annuler</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={saveTime} style={[styles.actionButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Confirmer</Text>
              </TouchableOpacity>
            </View>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { minHeight: 48, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, marginBottom: 12, flexDirection: 'row', alignItems: 'center', gap: 10 },
  overlay: { flex: 1, backgroundColor: '#0008', justifyContent: 'center', alignItems: 'center', padding: 18 },
  dialog: { width: '100%', maxWidth: 380, borderRadius: 18, borderWidth: 1, padding: 18 },
  title: { fontSize: 17, fontWeight: '800', textAlign: 'center' },
  preview: { fontSize: 32, fontWeight: '900', textAlign: 'center', marginVertical: 8 },
  columns: { flexDirection: 'row', gap: 12 },
  choiceColumn: { flex: 1 },
  sectionTitle: { fontSize: 12, fontWeight: '700', textAlign: 'center', marginBottom: 6 },
  choiceList: { maxHeight: 190, borderWidth: 1, borderRadius: 11 },
  choiceGrid: { flexDirection: 'row', flexWrap: 'wrap', padding: 5, gap: 5 },
  choice: { width: '30%', minHeight: 38, borderWidth: 1, borderRadius: 8, justifyContent: 'center', alignItems: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 14 },
  actionButton: { minWidth: 96, minHeight: 42, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }
});
