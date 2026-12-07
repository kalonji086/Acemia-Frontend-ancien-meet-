import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity,
  useWindowDimensions, View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BarChart3, BookOpen, Bus, Calendar, ClipboardCheck, DollarSign,
  GraduationCap, Menu, Utensils
} from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import SimpleChart from '../components/SimpleChart';
import PieChart from '../components/PieChart';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import SchoolFamilySideMenu from '../components/SchoolFamilySideMenu';
import useSchoolPortalDashboard from '../hooks/useSchoolPortalDashboard';

type Audience = 'parent' | 'student';

function findNextSchedule(schedules: any[]) {
  const dayNames = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
  const today = new Date();
  const todayName = dayNames[today.getDay()].toLowerCase();
  return schedules
    .map((schedule) => {
      const dayIndex = dayNames.findIndex((day) => day.toLowerCase() === String(schedule.day_of_week || '').toLowerCase());
      if (dayIndex < 0) return null;
      const [hours, minutes] = String(schedule.start_time || '').split(':').map(Number);
      const [endHours, endMinutes] = String(schedule.end_time || '').split(':').map(Number);
      const isToday = String(schedule.day_of_week || '').toLowerCase() === todayName;
      const isUpcomingToday = isToday && (
        hours > today.getHours() ||
        (hours === today.getHours() && minutes > today.getMinutes()) ||
        endHours > today.getHours() ||
        (endHours === today.getHours() && endMinutes > today.getMinutes())
      );
      return { schedule, daysUntil: isToday && !isUpcomingToday ? 7 : (dayIndex - today.getDay() + 7) % 7 };
    })
    .filter(Boolean)
    .sort((a: any, b: any) => a.daysUntil - b.daysUntil ||
      String(a.schedule.start_time).localeCompare(String(b.schedule.start_time)))[0]?.schedule;
}

function FamilyDashboard({ route, navigation, audience }: any & { audience: Audience }) {
  const { colors, normalize } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth > 768;
  const isParent = audience === 'parent';
  const [selectedModule, setSelectedModule] = useState<string | null>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const { loading, portal, summary, loadPortal } = useSchoolPortalDashboard(audience, selectedStudentId || undefined);
  const user = route.params?.user || {};
  const student = portal?.student || user;
  const schedules = portal?.schedules || [];
  const grades = portal?.grades || [];
  const attendanceRecords = portal?.attendance || [];
  const resources = portal?.resources || [];
  const fees = portal?.fees || [];

  const average = useMemo(() => {
    const percentages = grades
      .map((grade: any) => ({ score: Number(grade.score), max: Number(grade.max_score) }))
      .filter((grade: { score: number; max: number }) =>
        Number.isFinite(grade.score) && Number.isFinite(grade.max) && grade.max > 0)
      .map((grade: { score: number; max: number }) => grade.score / grade.max * 100);
    return percentages.length
      ? Math.round(percentages.reduce((sum: number, value: number) => sum + value, 0) / percentages.length)
      : null;
  }, [grades]);

  const recentGrade = grades[0];
  const nextSchedule = findNextSchedule(schedules);
  const unpaidFees = fees.reduce((sum: number, fee: any) =>
    sum + Math.max(0, (Number(fee.amount_due) || 0) - (Number(fee.amount_paid) || 0)), 0);
  const attendanceCounts = attendanceRecords.reduce(
    (counts: { present: number; absent: number; other: number }, item: any) => {
      const status = String(item.status || '').toLowerCase();
      if (status.includes('absent')) counts.absent += 1;
      else if (status.includes('present') || status.includes('présent')) counts.present += 1;
      else counts.other += 1;
      return counts;
    },
    { present: 0, absent: 0, other: 0 }
  );
  const gradeTrend = grades.slice(0, 7).reverse();
  const gradePercentages = gradeTrend.map((grade: any) => {
    const score = Number(grade.score);
    const max = Number(grade.max_score);
    return max > 0 && Number.isFinite(score) ? Math.round((score / max) * 100) : 0;
  });
  const gradeLabels = gradeTrend.map((grade: any) =>
    String(grade.subject_name || grade.title || '').slice(0, 8));
  const attendanceChartData = [
    { label: 'Présences', value: attendanceCounts.present, color: '#16A36A' },
    { label: 'Absences', value: attendanceCounts.absent, color: '#EF4444' },
    { label: 'Autres', value: attendanceCounts.other, color: '#F59E0B' }
  ].filter((item) => item.value > 0);

  const logout = async () => {
    await apiService.logoutSchoolSession();
    navigation.replace('SchoolLogin');
  };
  const selectedItems = selectedModule === 'schedules' ? schedules
    : selectedModule === 'grades' ? grades
      : selectedModule === 'resources' ? resources
        : selectedModule === 'fees' ? fees
          : selectedModule === 'attendance' ? attendanceRecords : [];

  const getItemLabel = (item: any) => {
    if (selectedModule === 'schedules') {
      return `${item.day_of_week} · ${item.start_time}–${item.end_time} · ${item.subject}${item.teacher_name ? ` · ${item.teacher_name}` : ''}`;
    }
    if (selectedModule === 'grades') {
      return `${item.subject_name || item.title} · ${item.score}/${item.max_score}`;
    }
    if (selectedModule === 'resources') {
      return `${item.title}${item.description ? ` · ${item.description}` : ''}`;
    }
    if (selectedModule === 'fees') {
      const remaining = Math.max(0, (Number(item.amount_due) || 0) - (Number(item.amount_paid) || 0));
      return `Échéance ${item.due_date || 'non définie'} · ${remaining} $ restant`;
    }
    return `${item.date} · ${item.status}${item.reason ? ` · ${item.reason}` : ''}`;
  };

  const cardStyle = { backgroundColor: colors.surface, borderColor: colors.border };
  const renderModule = (
    key: string, label: string, metric: string, subtitle: string,
    icon: React.ReactElement<{ color?: string; size?: number }>, color: string, screen?: string
  ) => (
    <TouchableOpacity
      key={key}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${metric}. ${subtitle}`}
      accessibilityState={screen ? undefined : { selected: selectedModule === key }}
      onPress={() => screen
        ? navigation.navigate(screen, {
          audience,
          ...(isParent && student.id ? { studentId: student.id } : {})
        })
        : setSelectedModule(selectedModule === key ? null : key)}
      style={[
        styles.moduleCard,
        { backgroundColor: colors.surface, borderColor: selectedModule === key ? colors.primary : colors.border },
        isTablet && { width: '31%' }
      ]}
    >
      <View style={[styles.moduleIcon, { backgroundColor: `${color}15` }]}>
        {React.cloneElement(icon, { color, size: normalize(22) })}
      </View>
      <Text numberOfLines={1} style={[styles.moduleMetric, { color: colors.text.primary, fontSize: normalize(15) }]}>
        {metric}
      </Text>
      <Text numberOfLines={1} style={[styles.moduleLabel, { color: colors.text.primary, fontSize: normalize(12) }]}>
        {label}
      </Text>
      <Text numberOfLines={1} style={[styles.moduleSubtitle, { color: colors.text.secondary, fontSize: normalize(10) }]}>
        {subtitle}
      </Text>
    </TouchableOpacity>
  );

  if (loading) {
    return <View style={[styles.centered, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>;
  }

  const studentName = student.full_name || user.fullName || 'Élève';
  const parentName = portal?.parent?.full_name || user.fullName || 'Parent';

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          onPress={() => setMenuVisible(true)}
          accessibilityRole="button"
          accessibilityLabel="Ouvrir le menu de navigation"
          style={styles.menuButton}
        >
          <Menu size={24} color={colors.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.schoolName, { color: colors.primary, fontSize: normalize(12) }]}>
            {student.school_name || user.schoolName || 'Établissement scolaire'}
          </Text>
          <Text numberOfLines={1} style={[styles.userName, { color: colors.text.primary, fontSize: normalize(16) }]}>
            {isParent ? parentName : studentName}
          </Text>
        </View>
        <TouchableOpacity
          onPress={() => void loadPortal()}
          accessibilityRole="button"
          accessibilityLabel={isParent ? 'Actualiser le suivi' : 'Actualiser mes données'}
          style={[styles.refreshButton, { borderColor: colors.primary }]}
        >
          <Text style={{ color: colors.primary, fontWeight: '700', fontSize: normalize(12) }}>Actualiser</Text>
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <DashboardLiveBadge />

        {isParent ? (
          <View style={[styles.heroCard, { backgroundColor: colors.primary }]}>
            <Text style={styles.heroEyebrow}>SUIVI SCOLAIRE DE VOTRE ENFANT</Text>
            <Text style={styles.heroTitle}>{studentName}</Text>
            <Text style={styles.heroSubtitle}>
              Classe : {student.class_name || user.className || 'Non définie'}
            </Text>
            <View style={styles.heroDivider} />
            <Text style={styles.heroDetail}>
              {recentGrade
                ? `Dernier résultat : ${recentGrade.score}/${recentGrade.max_score} · ${recentGrade.subject_name || recentGrade.title}`
                : 'Aucune note publiée pour le moment.'}
            </Text>
            <Text style={styles.heroDetail}>
              {nextSchedule
                ? `Prochain cours : ${nextSchedule.subject} · ${nextSchedule.day_of_week} à ${nextSchedule.start_time}`
                : 'Aucun prochain cours renseigné.'}
            </Text>
          </View>
        ) : (
          <View style={[styles.heroCard, { backgroundColor: colors.primary }]}>
            <Text style={styles.heroEyebrow}>MON ESPACE ÉLÈVE</Text>
            <Text style={styles.heroTitle}>Bonjour, {studentName}</Text>
            <Text style={styles.heroSubtitle}>
              {student.class_name || user.className || 'Classe non définie'} · {average === null ? 'Moyenne indisponible' : `Moyenne ${average}%`}
            </Text>
            <View style={styles.progressBarBg}>
              <View style={[styles.progressBarFill, { width: `${Math.min(100, Math.max(0, average || 0))}%` }]} />
            </View>
            <Text style={styles.heroDetail}>
              {recentGrade
                ? `Dernier résultat : ${recentGrade.score}/${recentGrade.max_score} · ${recentGrade.subject_name || recentGrade.title}`
                : 'Tes résultats publiés apparaîtront ici.'}
            </Text>
          </View>
        )}

        {isParent && (portal?.children || []).length > 1 && (
          <View style={styles.childrenSection}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(15) }]}>
              Enfants rattachés
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              {(portal.children || []).map((child: any) => {
                const isSelected = child.id === student.id;
                return (
                  <TouchableOpacity
                    key={child.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isSelected }}
                    onPress={() => setSelectedStudentId(child.id)}
                    style={[
                      styles.childChip,
                      { borderColor: isSelected ? colors.primary : colors.border, backgroundColor: isSelected ? `${colors.primary}15` : colors.surface }
                    ]}
                  >
                    <Text style={{ color: isSelected ? colors.primary : colors.text.primary, fontWeight: '700' }}>
                      {child.full_name}
                    </Text>
                    <Text style={{ color: colors.text.secondary, fontSize: 11 }}>
                      {child.class_name || 'Classe non définie'}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(17) }]}>
          {isParent ? 'Résumé de mon enfant' : 'Ma vie scolaire'}
        </Text>
        <View style={styles.moduleGrid}>
          {renderModule(
            'grades',
            'Notes',
            recentGrade ? `${recentGrade.score}/${recentGrade.max_score}` : (average === null ? '—' : `${average}%`),
            average === null ? 'Aucune note publiée' : `Moyenne ${average}% · ${grades.length} évaluations`,
            <BarChart3 />, '#FF9800'
          )}
          {renderModule(
            'attendance',
            'Présences',
            `${attendanceCounts.present}/${attendanceRecords.length}`,
            `${attendanceCounts.absent} absence(s) récente(s)`,
            <ClipboardCheck />, '#9C27B0'
          )}
          {renderModule(
            'schedules',
            'Horaires',
            nextSchedule?.start_time || `${schedules.length} cours`,
            nextSchedule ? `${nextSchedule.subject} · ${nextSchedule.day_of_week}` : 'Aucun prochain cours',
            <Calendar />, '#2196F3'
          )}
          {renderModule(
            'fees',
            'Frais scolaires',
            `${unpaidFees} $`,
            `${fees.length} frais enregistrés · solde restant`,
            <DollarSign />, '#4CAF50'
          )}
          {renderModule(
            'resources',
            isParent ? 'Ressources de mon enfant' : 'Ressources scolaires',
            `${resources.length}`,
            isParent ? 'Contenus disponibles pour mon enfant' : 'Documents et contenus disponibles',
            <BookOpen />, '#3F51B5'
          )}
          {renderModule(
            'documents',
            'Bulletins & certificats',
            `${summary.bulletins ?? '—'} / ${summary.certificates ?? '—'}`,
            'Bulletins publiés / certificats',
            <GraduationCap />, '#009688', 'SchoolAcademicDocuments'
          )}
          {isParent && renderModule(
            'canteen',
            'Cantine',
            summary.meals === null ? '—' : `${summary.meals} repas`,
            summary.canteenOrders === null ? 'Menu disponible · commandes' : `${summary.canteenOrders} commande(s)`,
            <Utensils />, '#FF9800', 'SchoolCanteen'
          )}
          {isParent && renderModule(
            'transport',
            'Transport',
            summary.transport === null ? '—' : `${summary.transport} service(s)`,
            summary.transportRequests === null ? 'Demandes scolaires' : `${summary.transportRequests} demande(s)`,
            <Bus />, '#2196F3', 'SchoolTransport'
          )}
          {!isParent && renderModule(
            'library',
            'Bibliothèque',
            'Accès sur demande',
            'Demander l’autorisation au promoteur',
            <BookOpen />, '#795548', 'SchoolLibrary'
          )}
        </View>

        <View style={[styles.progressCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(15) }]}>
            {isParent ? 'Progression académique de mon enfant' : 'Ma progression académique'}
          </Text>
          <Text style={{ color: colors.text.secondary, marginBottom: 8 }}>
            {recentGrade
              ? `${recentGrade.subject_name || recentGrade.title} : ${recentGrade.score}/${recentGrade.max_score}`
              : 'Aucune note publiée pour le moment.'}
          </Text>
          <Text style={[styles.averageValue, { color: colors.primary }]}>
            {average === null ? 'Moyenne indisponible' : `Moyenne : ${average}%`}
          </Text>
        </View>

        {gradeTrend.length > 0 ? (
          <SimpleChart
            title={isParent ? 'Résultats récents de mon enfant · %' : 'Mes résultats récents · %'}
            data={gradePercentages}
            labels={gradeLabels}
            color="#7357D9"
            height={180}
            showStats={false}
          />
        ) : (
          <View style={[styles.detailCard, cardStyle]}>
            <Text style={{ color: colors.text.secondary }}>
              Les résultats apparaîtront ici dès la publication des évaluations.
            </Text>
          </View>
        )}
        {attendanceChartData.length > 0 && (
          <PieChart title={isParent ? 'Présences récentes de mon enfant' : 'Mes présences récentes'} data={attendanceChartData} size={132} />
        )}

        {selectedModule && (
          <View style={[styles.detailCard, cardStyle]}>
            <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(15) }]}>
              {selectedModule === 'grades' ? 'Notes publiées'
                : selectedModule === 'attendance' ? 'Présences récentes'
                  : selectedModule === 'schedules' ? 'Horaires de cours'
                    : selectedModule === 'resources' ? 'Ressources scolaires'
                      : 'Frais scolaires'}
            </Text>
            {selectedItems.length ? selectedItems.map((item: any, index: number) => (
              <Text key={item.id || `${selectedModule}-${index}`} style={[styles.detailRow, { color: colors.text.secondary }]}>
                {getItemLabel(item)}
              </Text>
            )) : (
              <Text style={{ color: colors.text.secondary }}>Aucune information disponible pour le moment.</Text>
            )}
          </View>
        )}
      </ScrollView>

      <SchoolFamilySideMenu
        visible={menuVisible}
        audience={audience}
        studentId={isParent ? student.id : undefined}
        onClose={() => setMenuVisible(false)}
        onSelectModule={setSelectedModule}
        navigation={navigation}
        onLogout={() => {
          setMenuVisible(false);
          Alert.alert(
            'Déconnexion',
            'Voulez-vous vraiment vous déconnecter ?',
            [
              { text: 'Annuler', style: 'cancel' },
              { text: 'Se déconnecter', style: 'destructive', onPress: () => void logout() }
            ]
          );
        }}
      />
    </SafeAreaView>
  );
}

export default function StudentDashboard(props: any) {
  return <FamilyDashboard {...props} audience="student" />;
}

export function ParentDashboard(props: any) {
  return <FamilyDashboard {...props} audience="parent" />;
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: {
    minHeight: 68,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  menuButton: { padding: 8, marginRight: 8 },
  schoolName: { fontWeight: 'bold', textTransform: 'uppercase', marginBottom: 2 },
  userName: { fontWeight: '800' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 36 },
  heroCard: { padding: 21, borderRadius: 22, marginBottom: 23 },
  heroEyebrow: { color: '#FFFFFFB8', fontSize: 10, fontWeight: '900', letterSpacing: 1, marginBottom: 8 },
  heroTitle: { color: '#fff', fontSize: 21, fontWeight: '900', marginBottom: 4 },
  heroSubtitle: { color: '#FFFFFFD9', fontSize: 13, fontWeight: '600' },
  heroDivider: { height: StyleSheet.hairlineWidth, backgroundColor: '#FFFFFF55', marginVertical: 13 },
  heroDetail: { color: '#FFFFFFE8', fontSize: 12, marginTop: 7, fontWeight: '600' },
  childrenSection: { marginBottom: 16 },
  childChip: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 9, marginRight: 9, minWidth: 125 },
  progressBarBg: { height: 7, backgroundColor: '#FFFFFF55', borderRadius: 5, marginTop: 14 },
  progressBarFill: { height: '100%', backgroundColor: '#fff', borderRadius: 5 },
  sectionTitle: { fontWeight: 'bold', marginBottom: 13 },
  moduleGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  moduleCard: {
    width: '48%',
    minHeight: 142,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    marginBottom: 13,
    alignItems: 'center',
    justifyContent: 'center'
  },
  moduleIcon: { width: 42, height: 42, borderRadius: 14, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  moduleMetric: { fontWeight: '900', textAlign: 'center', marginBottom: 2 },
  moduleLabel: { fontWeight: '700', textAlign: 'center' },
  moduleSubtitle: { textAlign: 'center', marginTop: 3 },
  progressCard: { marginTop: 7, padding: 18, borderRadius: 18, borderWidth: 1 },
  averageValue: { fontWeight: '900', textAlign: 'right' },
  detailCard: { marginTop: 14, padding: 18, borderRadius: 16, borderWidth: 1 },
  detailRow: { paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#00000018' },
  refreshButton: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 8 }
});
