import React, { useEffect, useMemo, useState } from 'react';
import { Modal, ScrollView, StyleProp, StyleSheet, Text, TouchableOpacity, View, ViewStyle } from 'react-native';
import { CalendarDays, ChevronLeft, ChevronRight } from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../context/ThemeContext';

interface SchoolDatePickerProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  optional?: boolean;
  style?: StyleProp<ViewStyle>;
}

const monthLabels = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
];
const weekDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const formatDate = (date: Date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const parseDate = (value: string) => {
  const [year, month, day] = value.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
    ? date
    : null;
};

export default function SchoolDatePicker({ label, value, onChange, optional = false, style }: SchoolDatePickerProps) {
  const { colors } = useTheme();
  const [visible, setVisible] = useState(false);
  const [displayedMonth, setDisplayedMonth] = useState(() => parseDate(value) || new Date());

  useEffect(() => {
    if (visible) setDisplayedMonth(parseDate(value) || new Date());
  }, [visible, value]);

  const calendarDays = useMemo(() => {
    const year = displayedMonth.getFullYear();
    const month = displayedMonth.getMonth();
    const firstOffset = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    return [...Array(firstOffset).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)];
  }, [displayedMonth]);

  const selectDate = (day: number) => {
    onChange(formatDate(new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), day)));
    setVisible(false);
  };

  const changeMonth = (amount: number) => {
    setDisplayedMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1));
  };

  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={label}
        onPress={() => setVisible(true)}
        style={[styles.trigger, { backgroundColor: colors.background, borderColor: colors.border }, style]}
      >
        <CalendarDays size={18} color={colors.primary} />
        <Text style={{ color: value ? colors.text.primary : colors.text.disabled, flex: 1 }}>
          {value ? value.slice(0, 10) : label}
        </Text>
      </TouchableOpacity>
      <Modal visible={visible} transparent animationType="fade" onRequestClose={() => setVisible(false)}>
        <View style={styles.overlay}>
          <SafeAreaView style={[styles.dialog, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.title, { color: colors.text.primary }]}>{label}</Text>
            <View style={styles.monthHeader}>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mois précédent" onPress={() => changeMonth(-1)} style={styles.iconButton}>
                <ChevronLeft size={22} color={colors.primary} />
              </TouchableOpacity>
              <Text style={[styles.monthLabel, { color: colors.text.primary }]}>
                {monthLabels[displayedMonth.getMonth()]} {displayedMonth.getFullYear()}
              </Text>
              <TouchableOpacity accessibilityRole="button" accessibilityLabel="Mois suivant" onPress={() => changeMonth(1)} style={styles.iconButton}>
                <ChevronRight size={22} color={colors.primary} />
              </TouchableOpacity>
            </View>
            <View style={styles.grid}>
              {weekDays.map((day) => (
                <Text key={day} style={[styles.weekDay, { color: colors.text.secondary }]}>{day}</Text>
              ))}
              {calendarDays.map((day, index) => {
                if (!day) return <View key={`empty-${index}`} style={styles.dayCell} />;
                const isSelected = parseDate(value)?.getTime() === new Date(displayedMonth.getFullYear(), displayedMonth.getMonth(), day).getTime();
                return (
                  <TouchableOpacity
                    key={`${displayedMonth.getFullYear()}-${displayedMonth.getMonth()}-${day}`}
                    accessibilityRole="button"
                    accessibilityLabel={`${day} ${monthLabels[displayedMonth.getMonth()]} ${displayedMonth.getFullYear()}`}
                    onPress={() => selectDate(day)}
                    style={[styles.dayCell, isSelected && { backgroundColor: colors.primary }]}
                  >
                    <Text style={{ color: isSelected ? '#fff' : colors.text.primary, fontWeight: isSelected ? '800' : '500' }}>{day}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.actions}>
              {optional && value ? (
                <TouchableOpacity onPress={() => { onChange(''); setVisible(false); }} style={[styles.actionButton, { borderColor: colors.border }]}>
                  <Text style={{ color: colors.danger, fontWeight: '700' }}>Effacer</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity onPress={() => setVisible(false)} style={[styles.actionButton, { backgroundColor: colors.primary, borderColor: colors.primary }]}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Fermer</Text>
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
  title: { fontSize: 17, fontWeight: '800', textAlign: 'center', marginBottom: 12 },
  monthHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 },
  monthLabel: { fontSize: 15, fontWeight: '700' },
  iconButton: { width: 42, height: 42, justifyContent: 'center', alignItems: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  weekDay: { width: '14.2857%', height: 34, textAlign: 'center', textAlignVertical: 'center', fontSize: 11, fontWeight: '700' },
  dayCell: { width: '14.2857%', height: 42, justifyContent: 'center', alignItems: 'center', borderRadius: 10 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 14 },
  actionButton: { minWidth: 88, minHeight: 42, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, justifyContent: 'center', alignItems: 'center' }
});
