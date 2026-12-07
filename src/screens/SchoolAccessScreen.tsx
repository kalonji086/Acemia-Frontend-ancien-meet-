import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, RefreshCw, Shield, UserCheck, Users } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';
import SchoolDatePicker from '../components/SchoolDatePicker';
import SchoolSelectPicker from '../components/SchoolSelectPicker';

const ROLE_LABELS: Record<string, string> = {
  directeur: 'Direction',
  prefet: 'Préfecture',
  enseignant: 'Enseignants',
  professeur: 'Professeurs'
};

const MODULE_LABELS: Record<string, string> = {
  students: 'Élèves',
  classes: 'Classes',
  schedules: 'Horaires & cours',
  fees: 'Frais scolaires',
  'account-requests': 'Comptes du personnel',
  parents: 'Comptes parents',
  subjects: 'Matières',
  evaluations: 'Notes & évaluations',
  attendance: 'Présences',
  resources: 'Ressources',
  reports: 'Rapports & statistiques',
  export: 'Export des données',
  admissions: 'Admissions',
  documents: 'Bulletins & certificats',
  canteen: 'Cantine',
  transport: 'Transport scolaire',
  payments: 'Vérification des paiements',
  preparations: 'Cahier de préparation',
  'access-tasks': 'Tâches déléguées',
  announcements: 'Annonces & communication',
  meetings: 'Réunions scolaires',
  'school-groups': 'Groupes de classe',
  transfers: 'Transferts d’élèves et personnel'
};

export default function SchoolAccessScreen({ navigation }: any) {
  const { colors, normalize } = useTheme();
  const [overview, setOverview] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [savingStaffId, setSavingStaffId] = useState<string | null>(null);
  const [moduleDrafts, setModuleDrafts] = useState<Record<string, string[]>>({});
  const [libraryRequests, setLibraryRequests] = useState<any[]>([]);
  const [reviewingLibraryRequestId, setReviewingLibraryRequestId] = useState<string | null>(null);
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [selectedStaffId, setSelectedStaffId] = useState('');

  const loadOverview = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const response = await apiService.getSchoolAccessOverview();
      if (!response.success) {
        if (showLoading) Alert.alert('Accès de l’école', response.error || 'Impossible de charger les accès.');
        else console.warn('School access refresh failed', response.error);
        return;
      }
      setOverview(response.data);
      setModuleDrafts({});
      const libraryResponse = await apiService.getSchoolLibraryAccessRequests();
      if (libraryResponse.success) {
        setLibraryRequests(libraryResponse.data || []);
      } else {
        console.warn('Unable to load school library access requests', libraryResponse.error);
      }
    } finally {
      if (showLoading) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview().catch((error) => {
      console.error('Unable to load school access overview', error);
      setLoading(false);
    });
  }, [loadOverview]);
  useDashboardLiveRefresh(() => loadOverview(false));

  const staffGroups = overview?.staffByRole || {};
  const allStaff = useMemo(
    () => Object.values(staffGroups).flat() as any[],
    [staffGroups]
  );
  const activeStaff = useMemo(
    () => allStaff.filter((staff) =>
      staff.is_active !== false
      && ['approuve', 'approuvé'].includes(String(staff.status || '').toLowerCase())
    ),
    [allStaff]
  );
  const staffOptions = useMemo(
    () => activeStaff.map((staff) => ({
      label: `${staff.full_name} · ${ROLE_LABELS[staff.role] || staff.role}`,
      value: staff.id
    })),
    [activeStaff]
  );
  const moduleAllowlist: string[] = overview?.moduleAllowlist || [];

  useEffect(() => {
    if (selectedStaffId && !activeStaff.some((staff) => staff.id === selectedStaffId)) {
      setSelectedStaffId('');
    }
  }, [activeStaff, selectedStaffId]);

  const toggleModule = (staffId: string, moduleName: string, currentModules: string[]) => {
    const modules = moduleDrafts[staffId] || currentModules;
    setModuleDrafts((previous) => ({
      ...previous,
      [staffId]: modules.includes(moduleName)
        ? modules.filter((value) => value !== moduleName)
        : [...modules, moduleName]
    }));
  };

  const saveModules = async (staff: any) => {
    const modules = moduleDrafts[staff.id];
    if (!modules) return;
    setSavingStaffId(staff.id);
    try {
      const response = await apiService.updateSchoolStaffModules(staff.id, modules);
      if (!response.success) {
        Alert.alert('Accès', response.error || 'Impossible d’enregistrer les modules.');
        return;
      }
      setModuleDrafts((previous) => {
        const next = { ...previous };
        delete next[staff.id];
        return next;
      });
      await loadOverview(false);
      Alert.alert('Accès mis à jour', 'Les nouveaux droits sont appliqués aux prochaines requêtes.');
    } finally {
      setSavingStaffId(null);
    }
  };

  const createDelegation = async () => {
    if (!activeStaff.some((staff) => staff.id === selectedStaffId) || !taskTitle.trim()) {
      Alert.alert('Délégation', 'Choisissez un membre actif et saisissez un titre.');
      return;
    }
    if (dueAt && !/^\d{4}-\d{2}-\d{2}$/.test(dueAt)) {
      Alert.alert('Délégation', 'La date limite doit respecter le format AAAA-MM-JJ.');
      return;
    }
    const response = await apiService.createSchoolDelegation({
      staffId: selectedStaffId,
      title: taskTitle.trim(),
      description: taskDescription.trim() || null,
      dueAt: dueAt ? `${dueAt}T23:59:59.000Z` : null
    });
    if (!response.success) {
      Alert.alert('Délégation', response.error || 'Impossible de déléguer cette tâche.');
      return;
    }
    setTaskTitle('');
    setTaskDescription('');
    setDueAt('');
    await loadOverview(false);
    Alert.alert('Tâche déléguée', 'Le membre du personnel peut suivre la tâche dans son espace.');
  };

  const updateTask = async (task: any, status: string) => {
    const response = await apiService.updateSchoolDelegation(task.id, { status });
    if (!response.success) {
      Alert.alert('Délégation', response.error || 'Impossible de mettre à jour la tâche.');
      return;
    }
    await loadOverview(false);
  };

  const reviewLibraryRequest = async (request: any, decision: 'approved' | 'rejected') => {
    setReviewingLibraryRequestId(request.id);
    try {
      const response = await apiService.reviewSchoolLibraryAccessRequest(request.id, decision);
      if (!response.success) {
        Alert.alert('Bibliothèque', response.error || 'Impossible de traiter cette demande.');
        return;
      }
      await loadOverview(false);
    } finally {
      setReviewingLibraryRequestId(null);
    }
  };

  const terminateStaff = (staff: any) => {
    Alert.alert(
      'Révoquer l’accès et programmer la suppression ?',
      `${staff.full_name} ne pourra plus se connecter immédiatement. Les dossiers scolaires seront conservés et la suppression attendra 30 jours puis la confirmation d’un administrateur de plateforme.`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Programmer',
          style: 'destructive',
          onPress: async () => {
            const response = await apiService.scheduleSchoolStaffTermination(staff.id);
            if (!response.success) {
              Alert.alert('Accès', response.error || 'Impossible de programmer la suppression.');
              return;
            }
            await loadOverview(false);
          }
        }
      ]
    );
  };

  const cancelTermination = async (staff: any) => {
    const response = await apiService.cancelSchoolStaffTermination(staff.id);
    if (!response.success) {
      Alert.alert('Accès', response.error || 'Impossible d’annuler la suppression.');
      return;
    }
    await loadOverview(false);
  };

  const sectionTitle = (title: string, subtitle?: string) => (
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>{title}</Text>
      {!!subtitle && <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{subtitle}</Text>}
    </View>
  );

  const cardStyle = { backgroundColor: colors.surface, borderColor: colors.border };
  if (loading) {
    return <View style={[styles.centered, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.primary} /></View>;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour">
          <ArrowLeft size={23} color={colors.text.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>Accès & délégations</Text>
          <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{overview?.school?.name || 'Administration du personnel'}</Text>
        </View>
        <TouchableOpacity onPress={() => void loadOverview()} accessibilityRole="button" accessibilityLabel="Actualiser">
          <RefreshCw size={19} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <DashboardLiveBadge />
        <View style={[styles.infoBanner, { backgroundColor: `${colors.primary}12`, borderColor: `${colors.primary}35` }]}>
          <Shield size={20} color={colors.primary} />
          <Text style={[styles.infoText, { color: colors.text.primary }]}>
            Les droits sont contrôlés par le serveur. La révocation désactive immédiatement la connexion ; les dossiers scolaires et financiers sont conservés.
          </Text>
        </View>

        {sectionTitle('Personnel par fonction', 'Consultez les classes, élèves et accès de chaque membre.')}
        {Object.entries(staffGroups).map(([role, staffList]: [string, any]) => (
          <View key={role} style={[styles.groupCard, cardStyle]}>
            <View style={styles.groupTitleRow}>
              <UserCheck size={19} color={colors.primary} />
              <Text style={[styles.groupTitle, { color: colors.text.primary }]}>{ROLE_LABELS[role] || role}</Text>
              <Text style={[styles.countBadge, { color: colors.primary, backgroundColor: `${colors.primary}15` }]}>{staffList.length}</Text>
            </View>
            {staffList.length === 0 ? (
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>Aucun compte dans cette catégorie.</Text>
            ) : staffList.map((staff: any) => {
              const isActive = staff.is_active !== false && ['approuve', 'approuvé'].includes(String(staff.status || '').toLowerCase());
              const currentModules: string[] = staff.moduleAssignment?.customized ? staff.moduleAssignment.modules || [] : [];
              const selectedModules = moduleDrafts[staff.id] || currentModules;
              const hasDraft = Object.prototype.hasOwnProperty.call(moduleDrafts, staff.id);
              return (
                <View key={staff.id} style={[styles.staffCard, { borderTopColor: colors.border }]}>
                  <Text style={[styles.staffName, { color: colors.text.primary }]}>{staff.full_name}</Text>
                  <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{staff.email} · {staff.phone || 'Téléphone non renseigné'}</Text>
                  <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                    {staff.availableData?.studentCount || 0} élèves · {(staff.availableData?.assignedClasses || []).map((item: any) => item.name).join(', ') || 'Aucune classe attribuée'}
                  </Text>
                  {staff.termination_scheduled_at ? (
                    <View style={styles.terminationRow}>
                      <Text style={[styles.statusText, { color: colors.danger }]}>
                        Accès révoqué · confirmation Admin après le {new Date(staff.termination_scheduled_at).toLocaleDateString()}
                      </Text>
                      {!staff.termination_confirmed_at && (
                        <TouchableOpacity onPress={() => void cancelTermination(staff)} style={[styles.smallButton, { borderColor: colors.primary }]}>
                          <Text style={{ color: colors.primary, fontWeight: '700' }}>Annuler</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  ) : (
                    <View style={styles.terminationRow}>
                      <Text style={[styles.statusText, { color: isActive ? colors.success : colors.text.secondary }]}>{isActive ? 'Compte actif' : 'Compte inactif'}</Text>
                      {isActive && (
                        <TouchableOpacity onPress={() => terminateStaff(staff)} style={[styles.smallButton, { borderColor: colors.danger }]}>
                          <Text style={{ color: colors.danger, fontWeight: '700' }}>Fin de travail</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                  <Text style={[styles.moduleHeading, { color: colors.text.primary }]}>Modules autorisés</Text>
                  {!staff.moduleAssignment?.customized && (
                    <Text style={[styles.hint, { color: colors.text.secondary }]}>Droits habituels du rôle. Enregistrer une sélection crée une liste restrictive.</Text>
                  )}
                  <View style={styles.moduleGrid}>
                    {moduleAllowlist.map((moduleName) => (
                      <View key={moduleName} style={[styles.moduleChoice, { borderColor: colors.border }]}>
                        <Text style={[styles.moduleText, { color: colors.text.primary }]}>{MODULE_LABELS[moduleName] || moduleName}</Text>
                        <Switch
                          value={selectedModules.includes(moduleName)}
                          onValueChange={() => toggleModule(staff.id, moduleName, currentModules)}
                          accessibilityLabel={`${MODULE_LABELS[moduleName] || moduleName} pour ${staff.full_name}`}
                        />
                      </View>
                    ))}
                  </View>
                  {hasDraft && (
                    <TouchableOpacity
                      onPress={() => void saveModules(staff)}
                      disabled={savingStaffId === staff.id}
                      style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                    >
                      {savingStaffId === staff.id ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Enregistrer les accès</Text>}
                    </TouchableOpacity>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        {sectionTitle('Demandes d’accès à la Bibliothèque', 'Approuvez les demandes des élèves et du personnel scolaire.')}
        {libraryRequests.length === 0 ? (
          <View style={[styles.taskCard, cardStyle]}>
            <Text style={[styles.subtitle, { color: colors.text.secondary }]}>Aucune demande d’accès pour le moment.</Text>
          </View>
        ) : libraryRequests.map((request: any) => (
          <View key={request.id} style={[styles.taskCard, cardStyle]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.staffName, { color: colors.text.primary }]}>{request.full_name || 'Compte scolaire'}</Text>
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                {request.principal_type === 'student' ? 'Élève' : (ROLE_LABELS[request.principal_role] || request.principal_role)}
                {request.class_name ? ` · ${request.class_name}` : ''}
              </Text>
              <Text style={[styles.statusText, { color: request.status === 'approved' ? colors.success : request.status === 'rejected' ? colors.danger : colors.primary }]}>
                {request.status === 'approved' ? 'Accès attribué' : request.status === 'rejected' ? 'Demande refusée' : 'En attente'}
              </Text>
            </View>
            {request.status === 'pending' && (
              <View style={{ gap: 7 }}>
                <TouchableOpacity
                  onPress={() => void reviewLibraryRequest(request, 'approved')}
                  disabled={reviewingLibraryRequestId === request.id}
                  style={[styles.smallButton, { borderColor: colors.success }]}
                >
                  <Text style={{ color: colors.success, fontWeight: '700' }}>
                    {reviewingLibraryRequestId === request.id ? '...' : 'Attribuer'}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => void reviewLibraryRequest(request, 'rejected')}
                  disabled={reviewingLibraryRequestId === request.id}
                  style={[styles.smallButton, { borderColor: colors.danger }]}
                >
                  <Text style={{ color: colors.danger, fontWeight: '700' }}>Refuser</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        ))}

        {sectionTitle('Déléguer une tâche', 'Les collaborateurs peuvent suivre et mettre à jour leur avancement.')}
        <View style={[styles.formCard, cardStyle]}>
          <SchoolSelectPicker
            label="Attribuer à"
            value={selectedStaffId}
            options={staffOptions}
            onChange={setSelectedStaffId}
            placeholder={activeStaff.length ? 'Choisir un membre actif' : 'Aucun membre actif disponible'}
          />
          <TextInput value={taskTitle} onChangeText={setTaskTitle} placeholder="Titre de la tâche" placeholderTextColor={colors.text.disabled} style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]} />
          <TextInput value={taskDescription} onChangeText={setTaskDescription} placeholder="Consignes (facultatif)" placeholderTextColor={colors.text.disabled} multiline style={[styles.input, styles.multiline, { color: colors.text.primary, borderColor: colors.border }]} />
          <SchoolDatePicker label="Date limite (facultative)" value={dueAt} optional onChange={setDueAt} />
          <TouchableOpacity onPress={() => void createDelegation()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
            <Text style={styles.primaryButtonText}>Déléguer la tâche</Text>
          </TouchableOpacity>
        </View>

        {sectionTitle('Suivi des tâches', 'État actualisé automatiquement.')}
        {(overview?.taskDelegations || []).map((task: any) => (
          <View key={task.id} style={[styles.taskCard, cardStyle]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.staffName, { color: colors.text.primary }]}>{task.title}</Text>
              <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{task.staff_name || 'Personnel'} · {task.due_at ? new Date(task.due_at).toLocaleDateString() : 'Sans échéance'}</Text>
              {task.description ? <Text style={[styles.subtitle, { color: colors.text.secondary }]}>{task.description}</Text> : null}
            </View>
            <Text style={[styles.statusText, { color: colors.primary }]}>{task.status}</Text>
          </View>
        ))}

        {sectionTitle('Élèves par classe', 'Données scolaires et financières de votre établissement.')}
        {(overview?.studentsByClass || []).map((group: any) => (
          <View key={group.classId || 'unassigned'} style={[styles.groupCard, cardStyle]}>
            <View style={styles.groupTitleRow}>
              <Users size={18} color={colors.primary} />
              <Text style={[styles.groupTitle, { color: colors.text.primary }]}>{group.className}</Text>
              <Text style={[styles.countBadge, { color: colors.primary, backgroundColor: `${colors.primary}15` }]}>{group.students.length}</Text>
            </View>
            {group.students.map((student: any) => (
              <View key={student.id} style={[styles.studentRow, { borderTopColor: colors.border }]}>
                <Text style={[styles.staffName, { color: colors.text.primary }]}>{student.full_name || `${student.first_name || ''} ${student.last_name || ''}`.trim()}</Text>
                <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                  {student.gender || 'Genre non renseigné'} · Né(e) le {student.birth_date || '—'} · Présences {student.attendance_count} · Notes {student.grade_count}
                </Text>
                <Text style={[styles.subtitle, { color: colors.text.secondary }]}>
                  Frais : {Number(student.amount_paid || 0).toLocaleString()} / {Number(student.amount_due || 0).toLocaleString()}
                </Text>
              </View>
            ))}
          </View>
        ))}
        {!overview?.studentsByClass?.length && <Text style={[styles.subtitle, { color: colors.text.secondary }]}>Aucun élève enregistré.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTitle: { fontWeight: '800' },
  subtitle: { fontSize: 12, lineHeight: 18, marginTop: 3 },
  content: { padding: 16, paddingBottom: 36, gap: 14 },
  infoBanner: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1, borderRadius: 14 },
  infoText: { flex: 1, fontSize: 12, lineHeight: 18 },
  sectionHeading: { marginTop: 8, marginBottom: 2 },
  sectionTitle: { fontWeight: '800' },
  groupCard: { borderWidth: 1, borderRadius: 16, padding: 14, marginBottom: 4 },
  groupTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 10 },
  groupTitle: { flex: 1, fontSize: 15, fontWeight: '800' },
  countBadge: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 3, fontSize: 12, fontWeight: '800' },
  staffCard: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12, marginTop: 10 },
  staffName: { fontSize: 14, fontWeight: '700' },
  statusText: { fontSize: 11, fontWeight: '700' },
  terminationRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 8 },
  smallButton: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 6 },
  moduleHeading: { fontSize: 13, fontWeight: '800', marginTop: 13, marginBottom: 4 },
  hint: { fontSize: 11, lineHeight: 16, marginBottom: 5 },
  moduleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  moduleChoice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderRadius: 11, paddingLeft: 10, paddingRight: 4, minHeight: 42, width: '48%' },
  moduleText: { fontSize: 11, flex: 1, marginRight: 3 },
  primaryButton: { minHeight: 45, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 15, marginTop: 10 },
  primaryButtonText: { color: '#fff', fontWeight: '800' },
  formCard: { borderWidth: 1, borderRadius: 16, padding: 14 },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 6 },
  choiceChip: { borderWidth: 1, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10 },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, minHeight: 44, marginTop: 8 },
  multiline: { minHeight: 82, textAlignVertical: 'top', paddingTop: 11 },
  taskCard: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 13 },
  studentRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, marginTop: 8 }
});
