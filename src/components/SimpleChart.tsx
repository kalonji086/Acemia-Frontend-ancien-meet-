import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../context/ThemeContext';

interface SimpleChartProps {
  title: string;
  data: number[];
  labels?: string[];
  color?: string;
  height?: number;
  showStats?: boolean;
}

export default function SimpleChart({ title, data, labels, color, height = 150, showStats = true }: SimpleChartProps) {
  const { colors } = useTheme();
  const chartColor = color || colors.primary;
  const chartData = data.map((value) => Number.isFinite(value) ? Math.max(value, 0) : 0);
  const maxValue = Math.max(...chartData, 1);
  const total = chartData.reduce((sum, value) => sum + value, 0);

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>

      {chartData.length > 0 ? (
        <>
          <View style={[styles.chartContainer, { height }]}>
            {chartData.map((value, index) => {
              const barHeight = (value / maxValue) * (height - 40);
              const label = labels?.[index] || `Jour ${index + 1}`;

              return (
                <View key={`${label}-${index}`} style={styles.barColumn}>
                  <View style={styles.barWrapper}>
                    <View
                      style={[
                        styles.bar,
                        {
                          height: barHeight,
                          backgroundColor: chartColor,
                          opacity: Math.min(0.95, 0.65 + (index * 0.05))
                        }
                      ]}
                    />
                  </View>
                  <Text style={[styles.label, { color: colors.text.secondary }]} numberOfLines={1}>
                    {label}
                  </Text>
                </View>
              );
            })}
          </View>

          {showStats && (
            <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text.primary }]}>
                  {Math.max(...chartData)}
                </Text>
                <Text style={[styles.statLabel, { color: colors.text.secondary }]}>Maximum</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text.primary }]}>
                  {Math.round(total / chartData.length)}
                </Text>
                <Text style={[styles.statLabel, { color: colors.text.secondary }]}>Moyenne</Text>
              </View>
              <View style={styles.statItem}>
                <Text style={[styles.statValue, { color: colors.text.primary }]}>
                  {total}
                </Text>
                <Text style={[styles.statLabel, { color: colors.text.secondary }]}>Total</Text>
              </View>
            </View>
          )}
        </>
      ) : (
        <View style={[styles.emptyState, { borderColor: colors.border }]}>
          <Text style={[styles.emptyText, { color: colors.text.secondary }]}>Aucune donnée disponible pour cette période.</Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 18,
    borderRadius: 22,
    borderWidth: 1,
    marginBottom: 16,
    elevation: 1,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    marginBottom: 14
  },
  chartContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-around',
    paddingHorizontal: 8
  },
  barColumn: {
    alignItems: 'center',
    flex: 1
  },
  barWrapper: {
    height: '100%',
    justifyContent: 'flex-end',
    paddingBottom: 20
  },
  bar: {
    width: 20,
    borderRadius: 6,
    marginHorizontal: 4
  },
  label: {
    fontSize: 10,
    marginTop: 4,
    textAlign: 'center'
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  statItem: {
    alignItems: 'center'
  },
  statValue: {
    fontSize: 18,
    fontWeight: 'bold'
  },
  statLabel: {
    fontSize: 12,
    marginTop: 2
  },
  emptyState: {
    minHeight: 100,
    borderWidth: StyleSheet.hairlineWidth,
    borderStyle: 'dashed',
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center'
  }
});