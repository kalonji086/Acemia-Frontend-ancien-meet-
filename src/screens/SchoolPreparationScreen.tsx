import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, BookOpenCheck, Clock3, RefreshCw, Send, ShieldCheck } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';
import SchoolDatePicker from '../components/SchoolDatePicker';

const DAY_INDEX: Record<string, number> = {
  dimanche: 0, sunday: 0, lundi: 1, monday: 1, mardi: 2, tuesday: 2,
  mercredi: 3, wednesday: 3, jeudi: 4, thursday: 4, vendredi: 5, friday: 5,
  samedi: 6, saturday: 6
};

const toLocalDateString = (date: Date) => {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};

const nextScheduleDate = (dayOfWeek: unknown) => {
  const parsed = Number(dayOfWeek);
  const key = String(dayOfWeek || '').trim().toLowerCase();
  const targetDay = Number.isInteger(parsed) && parsed >= 0 && parsed <= 6 ? parsed : DAY_INDEX[key];
  if (targetDay === undefined) return '';
  const date = new Date();
  const delta = ((targetDay - date.getDay() + 7) % 7) || 7;
  date.setDate(date.getDate() + delta);
  return toLocalDateString(date);
};

const toMultiline = (value: any) => Array.isArray(value)
  ? value.map((item) => typeof item === 'string' ? item : JSON.stringify(item)).join('\n')
  : value && typeof value === 'object' ? JSON.stringify(value, null, 2) : String(value || '');

const fromMultiline = (value: string) => value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);

export default function SchoolPreparationScreen({ route, navigation }: any) {
  const { colors, normalize } = useTheme();
  const schoolRole = route.params?.schoolRole || 'enseignant';
  const isReviewer = ['directeur', 'prefet'].includes(schoolRole);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schedules, setSchedules] = useState<any[]>([]);
  const [preparations, setPreparations] = useState<any[]>([]);
  const [selectedSchedule, setSelectedSchedule] = useState<any>(null);
  const [selectedPreparation, setSelectedPreparation] = useState<any>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [scheduledDate, setScheduledDate] = useState('');
  const [objectives, setObjectives] = useState('');
  const [materials, setMaterials] = useState('');
  const [lessonSteps, setLessonSteps] = useState('');
  const [assessment, setAssessment] = useState('');
  const [homework, setHomework] = useState('');
  const [reviewNote, setReviewNote] = useState('');

  const loadPreparations = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      if (isReviewer) {
        const response = await apiService.getSchoolPreparationReviewInbox();
        if (!response.success) throw new Error(response.error || 'Impossible de charger les préparations à examiner.');
        setPreparations(response.preparations || []);
      } else {
        const [preparationResponse, scheduleResponse] = await Promise.all([
          apiService.getSchoolPreparations(),
          apiService.getSchoolSchedules()
        ]);
        if (!preparationResponse.success) throw new Error(preparationResponse.error || 'Impossible de charger vos préparations.');
        if (!scheduleResponse.success) throw new Error(scheduleResponse.error || 'Impossible de charger vos horaires.');
        setPreparations(preparationResponse.preparations || []);
        setSchedules(scheduleResponse.data || []);
      }
    } catch (error: any) {
      if (showLoading) Alert.alert('Cahier de préparation', error.message || 'Impossible de charger le cahier.');
      else console.warn('Lesson preparation refresh failed', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [isReviewer]);

  useEffect(() => {
    loadPreparations().catch((error) => {
      console.error('Unable to load lesson preparations', error);
      setLoading(false);
    });
  }, [loadPreparations]);
  useDashboardLiveRefresh(() => loadPreparations(false));

  const futureSchedules = useMemo(() => schedules.map((schedule) => ({
    ...schedule,
    suggestedDate: nextScheduleDate(schedule.day_of_week)
  })), [schedules]);

  const clearForm = () => {
    setSelectedPreparation(null);
    setObjectives('');
    setMaterials('');
    setLessonSteps('');
    setAssessment('');
    setHomework('');
    setReviewNote('');
    setHistory([]);
    if (selectedSchedule) setScheduledDate(nextScheduleDate(selectedSchedule.day_of_week));
  };

  const selectPreparation = async (item: any) => {
    setSelectedPreparation(item);
    if (!isReviewer) {
      setSelectedSchedule(schedules.find((schedule) => schedule.id === item.schedule_id) || {
        id: item.schedule_id,
        day_of_week: item.day_of_week
      });
    }
    setReviewNote('');
    setScheduledDate(String(item.scheduled_date || '').slice(0, 10));
    setObjectives(toMultiline(item.learning_objectives));
    setMaterials(toMultiline(item.materials));
    setLessonSteps(toMultiline(item.lesson_steps));
    setAssessment(toMultiline(item.assessment));
    setHomework(toMultiline(item.homework));
    const historyResponse = await apiService.getSchoolPreparationHistory(item.id);
    if (historyResponse.success) setHistory(historyResponse.history || []);
    else console.warn('Unable to load preparation history', historyResponse.error);
  };

  const formData = () => ({
    scheduleId: selectedSchedule?.id || selectedPreparation?.schedule_id,
    scheduledDate,
    learningObjectives: fromMultiline(objectives),
    materials: fromMultiline(materials),
    lessonSteps: fromMultiline(lessonSteps),
    assessment: fromMultiline(assessment),
    homework: fromMultiline(homework)
  });

  const saveDraft = async () => {
    if (!selectedPreparation && !selectedSchedule) {
      Alert.alert('Cahier de préparation', 'Choisissez un cours de votre horaire.');
      return;
    }
    if (!objectives.trim() || !lessonSteps.trim() || !assessment.trim()) {
      Alert.alert('Cahier de préparation', 'Les objectifs, étapes du cours et évaluations sont obligatoires.');
      return;
    }
    setSaving(true);
    try {
      const response = selectedPreparation
        ? await apiService.updateSchoolPreparation(selectedPreparation.id, {
          ...formData(),
          scheduleId: undefined
        })
        : await apiService.createSchoolPreparation(formData());
      if (!response.success) {
        Alert.alert('Cahier de préparation', response.error || 'Impossible d’enregistrer le brouillon.');
        return;
      }
      setSelectedPreparation(response.preparation);
      await loadPreparations(false);
      Alert.alert('Brouillon enregistré', 'Vous pouvez le modifier avant de le soumettre.');
    } finally {
      setSaving(false);
    }
  };

  const submitPreparation = async () => {
    if (!selectedPreparation?.id) {
      Alert.alert('Cahier de préparation', 'Enregistrez d’abord le brouillon.');
      return;
    }
    setSaving(true);
    try {
      const response = await apiService.submitSchoolPreparation(selectedPreparation.id);
      if (!response.success) {
        Alert.alert('Soumission', response.error || 'Impossible de soumettre la préparation.');
        return;
      }
      setSelectedPreparation(response.preparation);
      await loadPreparations(false);
    } finally {
      setSaving(false);
    }
  };

  const createRevision = async () => {
    if (!selectedPreparation?.id) return;
    setSaving(true);
    try {
      const response = await apiService.createSchoolPreparationRevision(selectedPreparation.id);
      if (!response.success) {
        Alert.alert('Révision', response.error || 'Impossible de créer une révision.');
        return;
      }
      await loadPreparations(false);
      await selectPreparation(response.preparation);
    } finally {
      setSaving(false);
    }
  };

  const reviewPreparation = async (action: 'approve' | 'request_corrections') => {
    if (!selectedPreparation?.id || !reviewNote.trim()) {
      Alert.alert('Examen', 'Une note écrite est requise pour enregistrer la décision.');
      return;
    }
    setSaving(true);
    try {
      const response = await apiService.reviewSchoolPreparation(selectedPreparation.id, action, reviewNote.trim());
      if (!response.success) {
        Alert.alert('Examen', response.error || 'Impossible d’enregistrer la décision.');
        return;
      }
      setSelectedPreparation(response.preparation);
      setReviewNote('');
      await loadPreparations(false);
      await selectPreparation(response.preparation);
    } finally {
      setSaving(false);
    }
  };

  const cardStyle = { backgroundColor: colors.surface, borderColor: colors.border };
  const inputStyle = [styles.input, { color: colors.text.primary, borderColor: colors.border }];
  const field = (label: string, value: string, setValue: (text: string) => void, placeholder: string) => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>{label}</Text>
      <TextInput value={value} onChangeText={setValue} placeholder={placeholder} placeholderTextColor={colors.text.disabled} multiline style={[inputStyle, styles.multiline]} />
    </View>
  );

  if (loading) return <View style={[styles.centered, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.primary} /></View>;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour"><ArrowLeft size={23} color={colors.text.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(18) }]}>Cahier de préparation</Text>
          <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{isReviewer ? 'Examen · Direction / Préfecture' : 'Préparez vos prochains cours'}</Text>
        </View>
        <TouchableOpacity onPress={() => void loadPreparations()} accessibilityRole="button" accessibilityLabel="Actualiser"><RefreshCw size={19} color={colors.primary} /></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <DashboardLiveBadge />
        <View style={[styles.infoBanner, { backgroundColor: `${colors.primary}12`, borderColor: `${colors.primary}35` }]}>
          {isReviewer ? <ShieldCheck size={19} color={colors.primary} /> : <Clock3 size={19} color={colors.primary} />}
          <Text style={[styles.note, { color: colors.text.primary }]}>{isReviewer ? 'Les soumissions et corrections sont historisées. Une note est obligatoire pour chaque décision.' : 'Sélectionnez un horaire futur. Le cahier garde l’historique des soumissions, retours et validations.'}</Text>
        </View>

        {!isReviewer && (!!selectedSchedule || !!selectedPreparation) && (
          <View style={[styles.card, cardStyle]}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Cours à préparer</Text>
            <View style={styles.choiceList}>
              {futureSchedules.map((schedule: any) => (
                <TouchableOpacity
                  key={schedule.id}
                  onPress={() => {
                    setSelectedSchedule(schedule);
                    setSelectedPreparation(null);
                    setScheduledDate(schedule.suggestedDate);
                    setHistory([]);
                  }}
                  style={[styles.scheduleChoice, { borderColor: selectedSchedule?.id === schedule.id ? colors.primary : colors.border, backgroundColor: selectedSchedule?.id === schedule.id ? `${colors.primary}10` : colors.background }]}
                >
                  <BookOpenCheck size={17} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{schedule.subject} · {schedule.class_name}</Text>
                    <Text style={{ color: colors.text.secondary, fontSize: 11 }}>{schedule.day_of_week} · {schedule.start_time}–{schedule.end_time} · {schedule.suggestedDate}</Text>
                  </View>
                </TouchableOpacity>
              ))}
            </View>
            {!!selectedSchedule && (
              <>
                <SchoolDatePicker label="Date du cours" value={scheduledDate} onChange={setScheduledDate} />
                {field('Objectifs pédagogiques *', objectives, setObjectives, 'Un objectif par ligne')}
                {field('Matériel et ressources', materials, setMaterials, 'Un élément par ligne')}
                {field('Étapes du cours *', lessonSteps, setLessonSteps, 'Une étape par ligne')}
                {field('Évaluation *', assessment, setAssessment, 'Décrivez les critères / exercices')}
                {field('Travail à faire', homework, setHomework, 'Un devoir par ligne')}
                <View style={styles.actionRow}>
                  {(!selectedPreparation || ['draft', 'corrections_requested'].includes(selectedPreparation.status)) && (
                    <TouchableOpacity disabled={saving} onPress={() => void saveDraft()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                      <Text style={styles.primaryButtonText}>{saving ? 'Enregistrement…' : selectedPreparation ? 'Enregistrer les corrections' : 'Enregistrer le brouillon'}</Text>
                    </TouchableOpacity>
                  )}
                  {selectedPreparation && ['draft', 'corrections_requested'].includes(selectedPreparation.status) && (
                    <TouchableOpacity disabled={saving} onPress={() => void submitPreparation()} style={[styles.primaryButton, { backgroundColor: colors.success }]}>
                      <Send size={16} color="#fff" /><Text style={styles.primaryButtonText}>Soumettre</Text>
                    </TouchableOpacity>
                  )}
                  {selectedPreparation?.status === 'approved' && (
                    <TouchableOpacity disabled={saving} onPress={() => void createRevision()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                      <Text style={styles.primaryButtonText}>Créer une révision</Text>
                    </TouchableOpacity>
                  )}
                </View>
              </>
            )}
          </View>
        )}

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>{isReviewer ? 'À examiner' : 'Mes préparations'}</Text>
          {!!preparations.length && <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{preparations.length} dossier(s)</Text>}
        </View>
        {preparations.map((preparation) => (
          <TouchableOpacity key={preparation.id} onPress={() => void selectPreparation(preparation)} style={[styles.preparationCard, cardStyle]}>
            <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{preparation.subject} · {preparation.class_name}</Text>
            <Text style={{ color: colors.text.secondary, fontSize: 12 }}>
              {preparation.author_name ? `${preparation.author_name} · ` : ''}{String(preparation.scheduled_date).slice(0, 10)} · {preparation.start_time} · {preparation.status}
            </Text>
            {preparation.revision_of_id ? <Text style={{ color: colors.primary, fontSize: 11 }}>Révision d’une préparation approuvée</Text> : null}
          </TouchableOpacity>
        ))}
        {!preparations.length && <Text style={{ color: colors.text.secondary }}>Aucune préparation dans cette liste pour le moment.</Text>}

        {selectedPreparation && (
          <View style={[styles.card, cardStyle]}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Détail · {selectedPreparation.status}</Text>
            <Text style={[styles.note, { color: colors.text.secondary }]}>Objectifs : {toMultiline(selectedPreparation.learning_objectives)}</Text>
            <Text style={[styles.note, { color: colors.text.secondary }]}>Matériel : {toMultiline(selectedPreparation.materials) || '—'}</Text>
            <Text style={[styles.note, { color: colors.text.secondary }]}>Étapes : {toMultiline(selectedPreparation.lesson_steps)}</Text>
            <Text style={[styles.note, { color: colors.text.secondary }]}>Évaluation : {toMultiline(selectedPreparation.assessment)}</Text>
            <Text style={[styles.note, { color: colors.text.secondary }]}>Devoirs : {toMultiline(selectedPreparation.homework) || '—'}</Text>
            {isReviewer && selectedPreparation.status === 'submitted' && (
              <>
                <TextInput value={reviewNote} onChangeText={setReviewNote} placeholder="Note de correction ou d’approbation (obligatoire)" placeholderTextColor={colors.text.disabled} multiline style={[inputStyle, styles.multiline]} />
                <View style={styles.actionRow}>
                  <TouchableOpacity disabled={saving} onPress={() => void reviewPreparation('approve')} style={[styles.primaryButton, { backgroundColor: colors.success }]}><Text style={styles.primaryButtonText}>Approuver</Text></TouchableOpacity>
                  <TouchableOpacity disabled={saving} onPress={() => void reviewPreparation('request_corrections')} style={[styles.primaryButton, { backgroundColor: colors.warning }]}><Text style={styles.primaryButtonText}>Demander corrections</Text></TouchableOpacity>
                </View>
              </>
            )}
            {history.length > 0 && (
              <View style={styles.history}>
                <Text style={[styles.fieldLabel, { color: colors.text.primary }]}>Historique des actions</Text>
                {history.map((event) => (
                  <View key={event.id} style={[styles.historyRow, { borderLeftColor: colors.primary }]}>
                    <Text style={[styles.note, { color: colors.text.primary }]}>{event.action} · {event.actor_name || event.actor_role} · {new Date(event.created_at).toLocaleString()}</Text>
                    {!!event.note && <Text style={[styles.note, { color: colors.text.secondary }]}>{event.note}</Text>}
                  </View>
                ))}
              </View>
            )}
            <TouchableOpacity onPress={clearForm} style={styles.dismissButton}><Text style={{ color: colors.primary, fontWeight: '700' }}>Fermer le détail</Text></TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontWeight: '800' },
  content: { padding: 16, paddingBottom: 38, gap: 12 },
  infoBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 13 },
  note: { fontSize: 12, lineHeight: 18 },
  card: { borderWidth: 1, borderRadius: 15, padding: 13, gap: 7 },
  sectionHeading: { marginTop: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: { fontSize: 16, fontWeight: '800' },
  choiceList: { gap: 7 },
  scheduleChoice: { flexDirection: 'row', alignItems: 'center', gap: 9, borderWidth: 1, borderRadius: 11, padding: 10 },
  cardTitle: { fontSize: 13, fontWeight: '800' },
  input: { borderWidth: 1, borderRadius: 11, minHeight: 43, paddingHorizontal: 12, marginTop: 3 },
  multiline: { minHeight: 75, textAlignVertical: 'top', paddingTop: 10 },
  field: { marginTop: 6 },
  fieldLabel: { fontSize: 12, fontWeight: '700', marginBottom: 4 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  primaryButton: { flexDirection: 'row', gap: 6, minHeight: 43, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, flexGrow: 1 },
  primaryButtonText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  preparationCard: { borderWidth: 1, borderRadius: 13, padding: 12, gap: 4 },
  history: { marginTop: 9, gap: 8 },
  historyRow: { borderLeftWidth: 2, paddingLeft: 9, paddingVertical: 3 },
  dismissButton: { alignItems: 'center', paddingVertical: 9 }
});
