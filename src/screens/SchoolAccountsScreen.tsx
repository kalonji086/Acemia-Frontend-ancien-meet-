import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, ActivityIndicator, Alert, useWindowDimensions, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Plus, UserCheck, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import PieChart from '../components/PieChart';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import SchoolFormSteps from '../components/SchoolFormSteps';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

export default function SchoolAccountsScreen({ navigation }: any) {
  const { colors, normalize } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 768;

  const [loading, setLoading] = useState(true);
  const [requests, setRequests] = useState<any[]>([]);

  // Form
  const [showForm, setShowForm] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [formError, setFormError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('enseignant'); // prefet, directeur, enseignant, professeur
  const [phone, setPhone] = useState('');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const res = await apiService.getSchoolAccountRequests();
      if (res.success) setRequests(res.data || []);
      else if (showLoader) Alert.alert('Comptes du personnel', res.error || 'Impossible de charger les demandes.');
    } catch (e) {
      console.error('Unable to load school account requests', e);
      if (showLoader) Alert.alert('Comptes du personnel', 'Impossible de charger les demandes.');
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useDashboardLiveRefresh(() => fetchData(false));

  const accountChartData = requests.length ? [
    { label: 'En attente', value: requests.filter((request) => ['en_attente', 'pending'].includes(String(request.status).toLowerCase())).length, color: '#F59E0B' },
    { label: 'Approuvées', value: requests.filter((request) => ['approuve', 'approved'].includes(String(request.status).toLowerCase())).length, color: '#16A36A' },
    { label: 'Refusées', value: requests.filter((request) => ['refuse', 'rejected'].includes(String(request.status).toLowerCase())).length, color: '#EF4444' },
  ] : [];

  const handleSubmit = async () => {
    if (!fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !role) {
      setFormStep(0);
      setFormError('Saisissez un nom complet et une adresse e-mail valide.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiService.addSchoolAccountRequest({ fullName: fullName.trim(), email: email.trim(), role, phone: phone.trim() });
      if (res.success) {
        Alert.alert('Demande Envoyée', 'La demande de création de compte pour le personnel a été soumise avec succès.');
        setFullName('');
        setEmail('');
        setPhone('');
        setRole('enseignant');
        setFormStep(0);
        setFormError('');
        setShowForm(false);
        await fetchData(false);
      } else {
        Alert.alert('Erreur', res.error || 'Impossible de soumettre la demande.');
      }
    } catch (e) {
      console.error('Unable to create school account request', e);
      Alert.alert('Erreur', 'Impossible de soumettre la demande.');
    } finally {
      setSubmitting(false);
    }
  };

  const advanceAccountForm = () => {
    if (!fullName.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Saisissez un nom complet et une adresse e-mail valide.');
      return;
    }
    setFormError('');
    setFormStep(1);
  };

  if (loading) {
    return (
      <SafeAreaView style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface }]}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <ArrowLeft size={24} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>
          Demandes de Compte
        </Text>
        <TouchableOpacity onPress={() => { setShowForm(!showForm); setFormStep(0); setFormError(''); }}>
          <Plus size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.liveContainer}><DashboardLiveBadge /></View>
      <PieChart title="État des demandes de compte" data={accountChartData} size={110} />

      {showForm && (
        <ScrollView style={[styles.form, { backgroundColor: colors.surface, borderColor: colors.border }, isTablet && styles.tabletForm]} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" contentContainerStyle={{ paddingBottom: 24 }}>
          <Text style={[styles.formTitle, { color: colors.text.primary, fontSize: normalize(16) }]}>Demander un compte Personnel</Text>
          <SchoolFormSteps steps={['Identité & contact', 'Rôle & confirmation']} activeStep={formStep} />
          {formStep === 0 ? (
            <>
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Nom complet *"
                placeholderTextColor={colors.text.disabled}
                value={fullName}
                onChangeText={(value) => { setFullName(value); setFormError(''); }}
              />
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Adresse e-mail *"
                placeholderTextColor={colors.text.disabled}
                keyboardType="email-address"
                autoCapitalize="none"
                value={email}
                onChangeText={(value) => { setEmail(value); setFormError(''); }}
              />
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Téléphone (facultatif)"
                placeholderTextColor={colors.text.disabled}
                keyboardType="phone-pad"
                value={phone}
                onChangeText={setPhone}
              />
              {!!formError && <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text>}
              <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={advanceAccountForm}>
                <Text style={styles.submitBtnText}>Continuer</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: colors.text.secondary }]}>Rôle demandé *</Text>
              <View style={styles.roleRow}>
                {['prefet', 'directeur', 'enseignant', 'professeur'].map((requestedRole) => (
                  <TouchableOpacity
                    key={requestedRole}
                    style={[styles.roleBtn, { borderColor: colors.border }, role === requestedRole && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                    onPress={() => setRole(requestedRole)}
                  >
                    <Text style={{ color: role === requestedRole ? '#fff' : colors.text.primary, fontSize: 11, fontWeight: 'bold' }}>{requestedRole.toUpperCase()}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <Text style={[styles.reviewText, { color: colors.text.secondary }]}>
                Demande pour {fullName.trim()} ({email.trim()}) · {role.toUpperCase()}{phone.trim() ? ` · ${phone.trim()}` : ''}
              </Text>
              {!!formError && <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text>}
              <View style={styles.formActions}>
                <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }]} onPress={() => setFormStep(0)}>
                  <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Retour</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary, flex: 1 }]} onPress={handleSubmit} disabled={submitting}>
                  {submitting ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.submitBtnText}>Envoyer</Text>}
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      )}

      <FlatList
        data={requests}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20 }}
        ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.text.secondary }}>Aucune demande de compte effectuée.</Text>}
        renderItem={({ item }) => (
          <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <UserCheck size={24} color={colors.primary} style={{ marginRight: 15 }} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: colors.text.primary, fontSize: normalize(15) }]}>{item.full_name}</Text>
              <Text style={{ color: colors.text.secondary, fontSize: normalize(12) }}>
                Rôle : {item.role.toUpperCase()} • Code : {item.status === 'approuve' ? item.generated_code : 'En attente d’approbation'}
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: item.status === 'approuve' ? '#4CAF50' : '#FF9800' }]}>
              <Text style={styles.badgeText}>{item.status}</Text>
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 20, borderBottomWidth: 0.5, borderBottomColor: '#ddd' },
  headerTitle: { fontWeight: 'bold' },
  form: { padding: 20, borderBottomWidth: 1, marginHorizontal: 20, marginTop: 15, borderRadius: 12, borderWidth: 1, maxHeight: 380 },
  tabletForm: { maxWidth: 500, alignSelf: 'center', width: '100%' },
  formTitle: { fontWeight: 'bold', marginBottom: 12 },
  input: { height: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, marginBottom: 12 },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', marginBottom: 15, justifyContent: 'space-between' },
  roleBtn: { paddingHorizontal: 10, height: 36, justifyContent: 'center', alignItems: 'center', borderWidth: 0.5, borderColor: '#ccc', borderRadius: 8, marginBottom: 5 },
  submitBtn: { height: 48, borderRadius: 8, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  submitBtnText: { color: '#fff', fontWeight: 'bold' },
  card: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  name: { fontWeight: 'bold' },
  badge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: 'bold' },
  liveContainer: { paddingHorizontal: 20, paddingTop: 10 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 8 },
  formError: { marginBottom: 10, fontSize: 12, fontWeight: '600' },
  reviewText: { marginBottom: 14, lineHeight: 20, fontWeight: '600' },
  formActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  secondaryBtn: { height: 48, minWidth: 90, borderRadius: 8, justifyContent: 'center', alignItems: 'center', borderWidth: 1 }
});
