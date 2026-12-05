import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Check } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

interface SchoolFormStepsProps {
  steps: string[];
  activeStep: number;
}

export default function SchoolFormSteps({ steps, activeStep }: SchoolFormStepsProps) {
  const { colors } = useTheme();
  const progress = steps.length > 1 ? activeStep / (steps.length - 1) : 1;

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={styles.track}>
        <View style={[styles.progress, { backgroundColor: colors.primary, width: `${progress * 100}%` }]} />
      </View>
      <View style={styles.steps}>
        {steps.map((label, index) => {
          const complete = index < activeStep;
          const active = index === activeStep;
          const emphasized = complete || active;
          return (
            <View key={`${label}-${index}`} style={styles.step}>
              <View
                style={[
                  styles.stepNumber,
                  {
                    backgroundColor: emphasized ? colors.primary : colors.background,
                    borderColor: emphasized ? colors.primary : colors.border,
                  },
                ]}
              >
                {complete
                  ? <Check size={13} color="#fff" />
                  : <Text style={[styles.number, { color: emphasized ? '#fff' : colors.text.secondary }]}>{index + 1}</Text>}
              </View>
              <Text
                style={[
                  styles.label,
                  { color: emphasized ? colors.text.primary : colors.text.secondary },
                  active && styles.activeLabel,
                ]}
                numberOfLines={2}
              >
                {label}
              </Text>
            </View>
          );
        })}
      </View>
      <Text style={[styles.progressText, { color: colors.text.secondary }]}>
        Étape {Math.min(activeStep + 1, steps.length)} sur {steps.length}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 10,
    marginBottom: 14,
    overflow: 'hidden',
  },
  track: {
    height: 3,
    backgroundColor: '#94A3B833',
    borderRadius: 2,
    position: 'absolute',
    left: 30,
    right: 30,
    top: 27,
  },
  progress: { height: 3, borderRadius: 2 },
  steps: { flexDirection: 'row', justifyContent: 'space-between' },
  step: { flex: 1, alignItems: 'center', paddingHorizontal: 2 },
  stepNumber: {
    width: 25,
    height: 25,
    borderWidth: 1,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  number: { fontSize: 11, fontWeight: '800' },
  label: { fontSize: 10, textAlign: 'center', marginTop: 6 },
  activeLabel: { fontWeight: '800' },
  progressText: { textAlign: 'center', fontSize: 10, marginTop: 5 },
});
