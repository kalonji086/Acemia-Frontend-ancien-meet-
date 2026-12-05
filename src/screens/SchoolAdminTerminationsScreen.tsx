import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, RefreshCw, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

export default function SchoolAdminTerminationsScreen({ navigation }: any) {
  const { colors, normalize } = useTheme();
  const [terminations, setTerminations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState<string | null>(null);

  const loadTerminations = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const response = await apiService.getPendingSchoolStaffTerminations();
      if (!response.success) {
        if (showLoading) Alert.alert('Suppressions scolaires', response.error || 'Impossible de charger les demandes.');
        else console.warn('School termination refresh failed', response.error);
        return;
      }
      setTerminations(response.data || []);
    } catch (error) {
      if (showLoading) Alert.alert('Suppressions scolaires', 'Impossible de charger les demandes.');
      else console.warn('School termination refresh failed', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadTerminations().catch((error) => {
      console.error('Unable to load platform staff terminations', error);
      setLoading(false);
    });
  }, [loadTerminations]);
  useDashboardLiveRefresh(() => loadTerminations(false));

  const confirmDeletion = (item: any) => {
    if (!item.can_confirm) {
      Alert.alert('Délai non écoulé', 'La confirmation ne sera possible qu’après les 30 jours de révocation.');
      return;
    }
    Alert.alert(
      'Confirmer la suppression du compte ?',
      `${item.full_name} · ${item.school_name}. Le compte sera anonymisé et désactivé ; les données académiques et financières seront conservées.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Confirmer après vérification',
          style: 'destructive',
          onPress: async () => {
            setProcessingId(item.id);
            try {
              const response = await apiService.confirmSchoolStaffDeletion(item.id);
              if (!response.success) {
                Alert.alert('Suppression scolaire', response.error || 'Impossible de confirmer la suppression.');
                return;
              }
              await loadTerminations(false);
              Alert.alert('Confirmation enregistrée', response.message || 'Le compte a été désactivé et anonymisé.');
            } catch (error) {
              console.error('Unable to confirm school staff termination', error);
              Alert.alert('Suppression scolaire', 'Impossible de confirmer la suppression.');
            } finally {
              setProcessingId(null);
            }
          }
        }
      ]
    );
  };

  if (loading) {
    return <View style={[styles.centered, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.primary} /></View>;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour"><ArrowLeft size={23} color={colors.text.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(18) }]}>Suppressions de comptes scolaires</Text>
          <Text style={{ color: colors.text.secondary, fontSize: 12 }}>Réservé à l’administrateur de plateforme</Text>
        </View>
        <TouchableOpacity onPress={() => void loadTerminations()} accessibilityRole="button" accessibilityLabel="Actualiser"><RefreshCw size={19} color={colors.primary} /></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <DashboardLiveBadge />
        <View style={[styles.info, { backgroundColor: `${colors.primary}12`, borderColor: `${colors.primary}35` }]}>
          <ShieldCheck size={20} color={colors.primary} />
          <Text style={[styles.description, { color: colors.text.primary }]}>
            Chaque compte est d’abord révoqué par l’école. La confirmation est bloquée côté serveur avant 30 jours et conserve les dossiers scolaires et financiers.
          </Text>
        </View>
        {terminations.map((item) => (
          <View key={item.id} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.name, { color: colors.text.primary }]}>{item.full_name} · {item.role}</Text>
            <Text style={[styles.description, { color: colors.text.secondary }]}>{item.school_name}</Text>
            <Text style={[styles.description, { color: colors.text.secondary }]}>
              Révocation : {item.termination_requested_at ? new Date(item.termination_requested_at).toLocaleString() : '—'}
            </Text>
            <Text style={[styles.description, { color: item.can_confirm ? colors.success : colors.text.secondary }]}>
              {item.can_confirm
                ? 'Délai écoulé · confirmation autorisée'
                : `Confirmation possible après le ${new Date(item.termination_scheduled_at).toLocaleString()}`}
            </Text>
            <TouchableOpacity
              disabled={!item.can_confirm || processingId === item.id}
              onPress={() => confirmDeletion(item)}
              style={[styles.button, { backgroundColor: item.can_confirm ? colors.danger : colors.border, opacity: processingId === item.id ? 0.65 : 1 }]}
            >
              {processingId === item.id
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.buttonText}>{item.can_confirm ? 'Vérifier et confirmer' : 'En attente des 30 jours'}</Text>}
            </TouchableOpacity>
          </View>
        ))}
        {!terminations.length && <Text style={[styles.description, { color: colors.text.secondary }]}>Aucune suppression différée en attente.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontWeight: '800' },
  content: { padding: 16, paddingBottom: 36, gap: 12 },
  info: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 13 },
  description: { fontSize: 12, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 15, padding: 14, gap: 5 },
  name: { fontSize: 14, fontWeight: '800' },
  button: { minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 7 },
  buttonText: { color: '#fff', fontWeight: '800' }
});
