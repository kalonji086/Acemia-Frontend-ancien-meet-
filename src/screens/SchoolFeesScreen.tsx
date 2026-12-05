import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, ActivityIndicator, Alert, useWindowDimensions, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Plus, DollarSign } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import PieChart from '../components/PieChart';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import SchoolFormSteps from '../components/SchoolFormSteps';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

const isValidDateInput = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsedDate = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsedDate.getTime()) && parsedDate.toISOString().slice(0, 10) === value;
};

export default function SchoolFeesScreen({ navigation }: any) {
  const { colors, normalize } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 768;

  const [loading, setLoading] = useState(true);
  const [fees, setFees] = useState<any[]>([]);
  const [students, setStudents] = useState<any[]>([]);

  // Form states
  const [showAddForm, setShowAddForm] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [studentId, setStudentId] = useState('');
  const [amountDue, setAmountDue] = useState('');
  const [amountPaid, setAmountPaid] = useState('');
  const [dueDate, setDueDate] = useState('');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const feesRes = await apiService.getSchoolFees();
      const studRes = await apiService.getSchoolStudents();
      if (feesRes.success) setFees(feesRes.data || []);
      else if (showLoader) Alert.alert('Frais scolaires', feesRes.error || 'Impossible de charger les frais.');
      if (studRes.success) setStudents(studRes.data || []);
      else if (showLoader) Alert.alert('Élèves', studRes.error || 'Impossible de charger les élèves.');
    } catch (e) {
      console.error('Unable to load school fees', e);
      if (showLoader) Alert.alert('Frais scolaires', 'Impossible de charger les données de l’école.');
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useDashboardLiveRefresh(() => fetchData(false));

  const feeChartData = fees.length ? [
    { label: 'Payé', value: fees.reduce((sum, fee) => sum + (Number(fee.amount_paid) || 0), 0), color: '#16A36A' },
    { label: 'Solde restant', value: fees.reduce((sum, fee) => sum + Math.max((Number(fee.amount_due) || 0) - (Number(fee.amount_paid) || 0), 0), 0), color: '#F59E0B' },
  ] : [];

  const handleAddInvoice = async () => {
    if (!studentId || !amountDue.trim()) {
      setFormStep(0);
      setFormError('Sélectionnez un élève et saisissez le montant dû.');
      return;
    }
    const due = Number(amountDue);
    const paid = Number(amountPaid || '0');
    if (!Number.isFinite(due) || due <= 0 || !Number.isFinite(paid) || paid < 0 || paid > due) {
      setFormStep(1);
      setFormError('Vérifiez les montants : le paiement doit être compris entre zéro et le montant dû.');
      return;
    }
    if (dueDate.trim() && !isValidDateInput(dueDate.trim())) {
      setFormStep(1);
      setFormError('La date limite doit respecter le format AAAA-MM-JJ.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiService.addSchoolFeeInvoice({
        studentId,
        amountDue: due,
        amountPaid: paid,
        dueDate,
        status: paid >= due ? 'paye' : (paid > 0 ? 'partiel' : 'non_paye')
      });
      if (res.success) {
        Alert.alert('Succès', 'Facturation scolaire enregistrée !');
        setStudentId('');
        setAmountDue('');
        setAmountPaid('');
        setDueDate('');
        setFormStep(0);
        setFormError('');
        setShowAddForm(false);
        await fetchData(false);
      } else {
        Alert.alert('Erreur', res.error || 'Impossible d’enregistrer les frais.');
      }
    } catch (e) {
      console.error('Unable to add school fee', e);
      Alert.alert('Erreur', 'Impossible d\'enregistrer les frais');
    } finally {
      setSubmitting(false);
    }
  };

  const advanceFeeForm = () => {
    if (!studentId || !amountDue.trim() || !Number.isFinite(Number(amountDue)) || Number(amountDue) <= 0) {
      setFormError('Sélectionnez un élève et saisissez un montant dû valide.');
      return;
    }
    if (dueDate.trim() && !isValidDateInput(dueDate.trim())) {
      setFormError('La date limite doit respecter le format AAAA-MM-JJ.');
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
          Frais Scolaires
        </Text>
        <TouchableOpacity onPress={() => { setShowAddForm(!showAddForm); setFormStep(0); setFormError(''); }}>
          <Plus size={24} color={colors.primary} />
        </TouchableOpacity>
      </View>

      <View style={styles.liveContainer}><DashboardLiveBadge /></View>
      <PieChart title="État réel des frais scolaires ($)" data={feeChartData} size={110} />

      {showAddForm && (
        <ScrollView style={[styles.form, { backgroundColor: colors.surface, borderColor: colors.border }, isTablet && styles.tabletForm]}>
          <Text style={[styles.formTitle, { color: colors.text.primary, fontSize: normalize(16) }]}>Enregistrer un Paiement / Frais</Text>
          <SchoolFormSteps steps={['Élève & montant', 'Paiement & validation']} activeStep={formStep} />

          {formStep === 0 ? (
            <>
              <Text style={[styles.label, { color: colors.text.secondary }]}>Élève *</Text>
              {students.length === 0 ? (
                <Text style={[styles.emptySelection, { color: colors.text.secondary }]}>Inscrivez d’abord un élève avant d’enregistrer des frais.</Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectionScroll}>
                  {students.map((student) => (
                    <TouchableOpacity
                      key={student.id}
                      style={[styles.selectionChip, { borderColor: colors.border }, studentId === student.id && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                      onPress={() => { setStudentId(student.id); setFormError(''); }}
                    >
                      <Text style={{ color: studentId === student.id ? '#fff' : colors.text.primary, fontWeight: '700' }}>{student.full_name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Montant total dû ($)"
                placeholderTextColor={colors.text.disabled}
                keyboardType="decimal-pad"
                value={amountDue}
                onChangeText={(value) => { setAmountDue(value); setFormError(''); }}
              />
              <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={advanceFeeForm}>
                <Text style={styles.submitBtnText}>Continuer</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.summary, { color: colors.text.secondary }]}>
                Montant dû : {Number(amountDue || 0).toLocaleString('fr-FR')} $ · Solde après paiement : {Math.max(Number(amountDue || 0) - Number(amountPaid || 0), 0).toLocaleString('fr-FR')} $
              </Text>
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Montant payé ($)"
                placeholderTextColor={colors.text.disabled}
                keyboardType="decimal-pad"
                value={amountPaid}
                onChangeText={(value) => { setAmountPaid(value); setFormError(''); }}
              />
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Date limite (AAAA-MM-JJ, facultative)"
                placeholderTextColor={colors.text.disabled}
                value={dueDate}
                onChangeText={(value) => { setDueDate(value); setFormError(''); }}
              />
              {!!formError && <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text>}
              <View style={styles.formActions}>
                <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }]} onPress={() => { setFormStep(0); setFormError(''); }}>
                  <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Retour</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary, flex: 1 }]} onPress={handleAddInvoice} disabled={submitting}>
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Enregistrer</Text>}
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      )}

      <FlatList
        data={fees}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20 }}
        ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.text.secondary }}>Aucun historique de paiement disponible.</Text>}
        renderItem={({ item }) => (
          <View style={[styles.feeCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <DollarSign size={24} color={colors.primary} style={{ marginRight: 15 }} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.studentName, { color: colors.text.primary, fontSize: normalize(15) }]}>{item.student_name}</Text>
              <Text style={{ color: colors.text.secondary, fontSize: normalize(12) }}>
                Payé : {item.amount_paid} $ / Dû : {item.amount_due} $
              </Text>
            </View>
            <View style={[styles.statusBadge, { backgroundColor: item.status === 'paye' ? '#4CAF50' : '#FF9800' }]}>
              <Text style={styles.statusText}>{item.status}</Text>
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
  form: { padding: 20, borderBottomWidth: 1, marginHorizontal: 20, marginTop: 15, borderRadius: 12, borderWidth: 1, maxHeight: 350 },
  tabletForm: { maxWidth: 500, alignSelf: 'center', width: '100%' },
  formTitle: { fontWeight: 'bold', marginBottom: 12 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 7 },
  selectionScroll: { marginBottom: 14 },
  selectionChip: { borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 8, marginRight: 8 },
  emptySelection: { marginBottom: 14, lineHeight: 18 },
  input: { height: 48, borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, marginBottom: 12 },
  submitBtn: { height: 48, borderRadius: 8, justifyContent: 'center', alignItems: 'center', marginTop: 10, marginBottom: 20 },
  submitBtnText: { color: '#fff', fontWeight: 'bold' },
  feeCard: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  studentName: { fontWeight: 'bold' },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 },
  statusText: { color: '#fff', fontSize: 11, fontWeight: 'bold', textTransform: 'uppercase', textAlign: 'center' },
  liveContainer: { paddingHorizontal: 20, paddingTop: 10 },
  summary: { lineHeight: 20, marginBottom: 12, fontWeight: '700' },
  formError: { marginBottom: 10, fontSize: 12, fontWeight: '600' },
  formActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  secondaryBtn: { height: 48, minWidth: 90, borderRadius: 8, justifyContent: 'center', alignItems: 'center', borderWidth: 1 }
});
