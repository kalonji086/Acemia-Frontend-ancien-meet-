import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useTheme } from '../context/ThemeContext';

interface PieChartData {
  label: string;
  value: number;
  color: string;
}

interface PieChartProps {
  title: string;
  data: PieChartData[];
  size?: number;
}

export default function PieChart({ title, data, size = 120 }: PieChartProps) {
  const { colors } = useTheme();
  const chartData = data.filter((item) => Number.isFinite(item.value) && item.value > 0);
  const total = chartData.reduce((sum, item) => sum + item.value, 0);
  const strokeWidth = size * 0.18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  let accumulatedValue = 0;
  const segments = chartData.map((item) => {
    const segment = {
      ...item,
      percentage: (item.value / total) * 100,
      startOffset: circumference * (accumulatedValue / total)
    };
    accumulatedValue += item.value;
    return segment;
  });

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text style={[styles.title, { color: colors.text.primary }]}>{title}</Text>
      
      {segments.length > 0 ? (
        <View style={styles.chartRow}>
          <View style={[styles.pieContainer, { width: size, height: size }]}>
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
              {segments.map((segment, index) => (
                <Circle
                  key={index}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${circumference * (segment.value / total)} ${circumference}`}
                  strokeDashoffset={-segment.startOffset}
                  rotation={-90}
                  origin={`${size / 2}, ${size / 2}`}
                />
              ))}
            </Svg>
            <View style={[styles.pieCenter, {
              backgroundColor: colors.surface,
              width: size * 0.6,
              height: size * 0.6,
              borderRadius: (size * 0.6) / 2
            }]}>
              <Text style={[styles.centerText, { color: colors.text.primary }]}>{total}</Text>
              <Text style={[styles.centerSubtext, { color: colors.text.secondary }]}>Total</Text>
            </View>
          </View>

          <View style={styles.legend}>
            {segments.map((segment, index) => (
              <View key={index} style={styles.legendItem}>
                <View style={[styles.legendColor, { backgroundColor: segment.color }]} />
                <View style={styles.legendText}>
                  <Text style={[styles.legendLabel, { color: colors.text.primary }]} numberOfLines={1}>
                    {segment.label}
                  </Text>
                  <Text style={[styles.legendValue, { color: colors.text.secondary }]}>
                    {segment.value} ({segment.percentage.toFixed(1)}%)
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </View>
      ) : (
        <Text style={[styles.emptyText, { color: colors.text.secondary }]}>Aucune donnée disponible pour le moment.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 16
  },
  title: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 16
  },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center'
  },
  pieContainer: {
    marginRight: 20
  },
  pieCenter: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center'
  },
  centerText: {
    fontSize: 20,
    fontWeight: 'bold'
  },
  centerSubtext: {
    fontSize: 10,
    marginTop: 2
  },
  legend: {
    flex: 1
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8
  },
  legendColor: {
    width: 12,
    height: 12,
    borderRadius: 6,
    marginRight: 8
  },
  legendText: {
    flex: 1
  },
  legendLabel: {
    fontSize: 12,
    fontWeight: '500'
  },
  legendValue: {
    fontSize: 11,
    marginTop: 1
  },
  emptyText: {
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 28
  }
});