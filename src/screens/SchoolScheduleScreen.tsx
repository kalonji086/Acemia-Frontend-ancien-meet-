import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, TextInput, ActivityIndicator, Alert, useWindowDimensions, ScrollView } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Plus, Clock, BookOpen } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import SimpleChart from '../components/SimpleChart';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import SchoolFormSteps from '../components/SchoolFormSteps';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

export default function SchoolScheduleScreen({ navigation, route }: any) {
  const { colors, normalize } = useTheme();
  const canManageSchedules = !route?.params?.schoolRole || route.params.schoolRole === 'directeur';
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 768;

  const [loading, setLoading] = useState(true);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [classes, setClasses] = useState<any[]>([]);

  // Form states
  const [showAddForm, setShowAddForm] = useState(false);
  const [formStep, setFormStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [classId, setClassId] = useState('');
  const [dayOfWeek, setDayOfWeek] = useState('Lundi');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [subject, setSubject] = useState('');
  const [teacherName, setTeacherName] = useState('');

  useEffect(() => {
    void fetchData();
  }, []);

  const fetchData = async (showLoader = true) => {
    if (showLoader) setLoading(true);
    try {
      const schRes = await apiService.getSchoolSchedules();
      const clsRes = await apiService.getSchoolClasses();
      if (schRes.success) setSchedules(schRes.data || []);
      else if (showLoader) Alert.alert('Horaires', schRes.error || 'Impossible de charger les horaires.');
      if (clsRes.success) setClasses(clsRes.data || []);
      else if (showLoader) Alert.alert('Classes', clsRes.error || 'Impossible de charger les classes.');
    } catch (e) {
      console.error('Unable to load school schedules', e);
      if (showLoader) Alert.alert('Horaires', 'Impossible de charger les données de l’école.');
    } finally {
      if (showLoader) setLoading(false);
    }
  };

  useDashboardLiveRefresh(() => fetchData(false));

  const scheduleDays = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const scheduleCounts = schedules.length
    ? scheduleDays.map((day) => schedules.filter((item) => item.day_of_week === day).length)
    : [];

  const handleAddSchedule = async () => {
    const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!classId || !subject.trim()) {
      setFormStep(0);
      setFormError('Sélectionnez une classe et saisissez la matière.');
      return;
    }
    if (!timePattern.test(startTime) || !timePattern.test(endTime) || startTime >= endTime) {
      setFormStep(1);
      setFormError('Saisissez des heures valides et une heure de fin après le début.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiService.addSchoolSchedule({ classId, dayOfWeek, startTime, endTime, subject: subject.trim(), teacherName: teacherName.trim() });
      if (res.success) {
        Alert.alert('Succès', 'Cours ajouté à l\'horaire !');
        setSubject('');
        setTeacherName('');
        setClassId('');
        setStartTime('');
        setEndTime('');
        setFormStep(0);
        setFormError('');
        setShowAddForm(false);
        await fetchData(false);
      } else {
        Alert.alert('Erreur', res.error || 'Impossible d’ajouter le cours.');
      }
    } catch (e) {
      console.error('Unable to add school schedule', e);
      Alert.alert('Erreur', 'Impossible d\'ajouter le cours');
    } finally {
      setSubmitting(false);
    }
  };

  const advanceScheduleForm = () => {
    if (!classId || !subject.trim()) {
      setFormError('Sélectionnez une classe et saisissez la matière.');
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
          Horaires & Cours
        </Text>
        {canManageSchedules && (
          <TouchableOpacity onPress={() => { setShowAddForm(!showAddForm); setFormStep(0); setFormError(''); }}>
            <Plus size={24} color={colors.primary} />
          </TouchableOpacity>
        )}
      </View>

      <View style={styles.liveContainer}><DashboardLiveBadge /></View>
      <SimpleChart title="Cours planifiés par jour" data={scheduleCounts} labels={scheduleDays} />

      {canManageSchedules && showAddForm && (
        <ScrollView style={[styles.form, { backgroundColor: colors.surface, borderColor: colors.border }, isTablet && styles.tabletForm]}>
          <Text style={[styles.formTitle, { color: colors.text.primary, fontSize: normalize(16) }]}>Planifier un Cours</Text>
          <SchoolFormSteps steps={['Cours', 'Horaire']} activeStep={formStep} />

          {formStep === 0 ? (
            <>
              <Text style={[styles.label, { color: colors.text.secondary }]}>Classe *</Text>
              {classes.length === 0 ? (
                <Text style={[styles.emptySelection, { color: colors.text.secondary }]}>Créez d’abord une classe avant de planifier un cours.</Text>
              ) : (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectionScroll}>
                  {classes.map((schoolClass) => (
                    <TouchableOpacity
                      key={schoolClass.id}
                      style={[styles.selectionChip, { borderColor: colors.border }, classId === schoolClass.id && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                      onPress={() => { setClassId(schoolClass.id); setFormError(''); }}
                    >
                      <Text style={{ color: classId === schoolClass.id ? '#fff' : colors.text.primary, fontWeight: '700' }}>{schoolClass.name}</Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              )}
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Matière (Ex: Mathématiques)"
                placeholderTextColor={colors.text.disabled}
                value={subject}
                onChangeText={(value) => { setSubject(value); setFormError(''); }}
              />
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Nom de l'enseignant"
                placeholderTextColor={colors.text.disabled}
                value={teacherName}
                onChangeText={setTeacherName}
              />
              <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary }]} onPress={advanceScheduleForm}>
                <Text style={styles.submitBtnText}>Continuer</Text>
              </TouchableOpacity>
            </>
          ) : (
            <>
              <Text style={[styles.label, { color: colors.text.secondary }]}>Jour de cours *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selectionScroll}>
                {scheduleDays.map((day) => (
                  <TouchableOpacity
                    key={day}
                    style={[styles.selectionChip, { borderColor: colors.border }, dayOfWeek === day && { backgroundColor: colors.primary, borderColor: colors.primary }]}
                    onPress={() => setDayOfWeek(day)}
                  >
                    <Text style={{ color: dayOfWeek === day ? '#fff' : colors.text.primary, fontWeight: '700' }}>{day}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Heure de début (08:00)"
                placeholderTextColor={colors.text.disabled}
                value={startTime}
                onChangeText={(value) => { setStartTime(value); setFormError(''); }}
                keyboardType="numbers-and-punctuation"
              />
              <TextInput
                style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                placeholder="Heure de fin (10:00)"
                placeholderTextColor={colors.text.disabled}
                value={endTime}
                onChangeText={(value) => { setEndTime(value); setFormError(''); }}
                keyboardType="numbers-and-punctuation"
              />
              {!!formError && <Text style={[styles.formError, { color: colors.danger }]}>{formError}</Text>}
              <View style={styles.formActions}>
                <TouchableOpacity style={[styles.secondaryBtn, { borderColor: colors.border }]} onPress={() => { setFormStep(0); setFormError(''); }}>
                  <Text style={{ color: colors.text.primary, fontWeight: '700' }}>Retour</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.submitBtn, { backgroundColor: colors.primary, flex: 1 }]} onPress={handleAddSchedule} disabled={submitting}>
                  {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.submitBtnText}>Ajouter le cours</Text>}
                </TouchableOpacity>
              </View>
            </>
          )}
        </ScrollView>
      )}

      <FlatList
        data={schedules}
        keyExtractor={(item) => item.id}
        contentContainerStyle={{ padding: 20 }}
        ListEmptyComponent={<Text style={{ textAlign: 'center', color: colors.text.secondary }}>Aucun cours planifié.</Text>}
        renderItem={({ item }) => (
          <View style={[styles.scheduleCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Clock size={24} color={colors.primary} style={{ marginRight: 15 }} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.subjectName, { color: colors.text.primary, fontSize: normalize(15) }]}>{item.subject}</Text>
              <Text style={{ color: colors.text.secondary, fontSize: normalize(12) }}>
                {item.day_of_week} • {item.start_time} - {item.end_time} • Classe : {item.class_name}
              </Text>
              {item.teacher_name && <Text style={{ color: colors.text.secondary, fontSize: normalize(11) }}>Prof : {item.teacher_name}</Text>}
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
  liveContainer: { paddingHorizontal: 20, paddingTop: 10 },
  formError: { marginBottom: 10, fontSize: 12, fontWeight: '600' },
  formActions: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  secondaryBtn: { height: 48, minWidth: 90, borderRadius: 8, justifyContent: 'center', alignItems: 'center', borderWidth: 1 },
  submitBtn: { height: 48, borderRadius: 8, justifyContent: 'center', alignItems: 'center', marginTop: 10, marginBottom: 20 },
  submitBtnText: { color: '#fff', fontWeight: 'bold' },
  scheduleCard: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, borderWidth: 1, marginBottom: 10 },
  subjectName: { fontWeight: 'bold' }
});
