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
import { ArrowLeft, FileText, Printer, RefreshCw } from 'lucide-react-native';
import { countryCodes } from 'react-native-country-codes-picker';
import * as Print from 'expo-print';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';
import SchoolDatePicker from '../components/SchoolDatePicker';
import SchoolSelectPicker from '../components/SchoolSelectPicker';

const countryOptions = countryCodes
  .map((country) => ({
    code: country.code,
    name: country.name.fr || country.name.en || country.code,
    label: `${country.flag} ${country.name.fr || country.name.en || country.code}`
  }))
  .sort((left, right) => left.name.localeCompare(right.name, 'fr'));
const countryPickerOptions = countryOptions.map((country) => ({ label: country.label, value: country.code }));
const countryCodePickerOptions = countryOptions.map((country) => ({
  label: `${country.code} · ${country.name}`,
  value: country.code
}));

const academicYears = () => {
  const firstYear = new Date().getFullYear() - 3;
  return Array.from({ length: 8 }, (_, index) => {
    const year = firstYear + index;
    return { label: `${year}/${year + 1}`, value: `${year}/${year + 1}` };
  });
};

const certificateTypes = [
  'Certificat de scolarité',
  'Certificat d’inscription',
  'Certificat de réussite',
  'Attestation de présence',
  'Certificat de transfert'
].map((value) => ({ label: value, value }));

const gradeScalePresets = [
  { label: 'Sur 20', value: '0:20', minimum: 0, maximum: 20 },
  { label: 'Sur 100', value: '0:100', minimum: 0, maximum: 100 },
  { label: 'Sur 10', value: '0:10', minimum: 0, maximum: 10 }
];

const escapeHtml = (value: unknown) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const documentHtml = (title: string, content: any) => {
  const student = content?.student || {};
  const school = content?.school || {};
  const grades = Array.isArray(content?.grades) ? content.grades : [];
  const attendance = content?.attendance || {};
  const configuration = content?.configuration || {};
  const templateSubtitle = content?.template?.subtitle
    || [configuration.programName, configuration.curriculumName].filter(Boolean).join(' · ');
  const rows = grades.map((grade: any) => `<tr><td>${escapeHtml(grade.subject)}</td><td>${escapeHtml(grade.title)}</td><td>${escapeHtml(grade.score)} / ${escapeHtml(grade.maxScore)}</td><td>${escapeHtml(grade.normalizedPercent)}%</td></tr>`).join('');
  const isBulletin = grades.length > 0 || content?.gradeSummary;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif;color:#172033;padding:32px}h1{color:#3157b7;margin-bottom:4px}
    .muted{color:#667085}.panel{padding:14px;background:#f4f6fb;border-radius:10px;margin:14px 0}
    table{width:100%;border-collapse:collapse;margin-top:18px}td,th{padding:9px;border-bottom:1px solid #dfe3eb;text-align:left}
    .stamp{margin-top:24px;padding-top:12px;border-top:1px solid #dfe3eb;font-size:12px}
  </style></head><body>
    <h1>${escapeHtml(title || content?.title || 'Document scolaire')}</h1>
    <div class="muted">${escapeHtml(school.name)} · ${escapeHtml(configuration.countryName || '')} · ${escapeHtml(configuration.countryCode || '')} · ${escapeHtml(content?.academicYear || '')}</div>
    <div class="muted">${escapeHtml(templateSubtitle)}</div>
    <div class="panel"><strong>${escapeHtml(student.fullName)}</strong><br>
      ${escapeHtml(content?.labels?.course || 'Classe')}: ${escapeHtml(student.className || '')}
      ${student.classLevel ? ` · ${escapeHtml(student.classLevel)}` : ''}
      ${student.birthDate ? `<br>${escapeHtml(student.birthDate)}` : ''}
    </div>
    ${isBulletin ? `<h2>Résultats</h2><table><thead><tr><th>Matière</th><th>Évaluation</th><th>Score</th><th>Pourcentage</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="panel">Moyenne pondérée: ${escapeHtml(content?.gradeSummary?.averagePercent ?? '—')}% · Présences: ${escapeHtml(attendance.present ?? 0)} · Absences: ${escapeHtml(attendance.absent ?? 0)} · Retards: ${escapeHtml(attendance.late ?? 0)}</div>` : `<div class="panel"><strong>${escapeHtml(content?.certificateType || 'Certificat')}</strong><br>${escapeHtml(content?.description || '')}<br>Émis le ${escapeHtml(content?.issuedAt || '')}</div>`}
    <div class="stamp">${escapeHtml(content?.configuration?.standardNotice || '')}<br>${escapeHtml(content?.template?.footer || '')}<br>Référence: ${escapeHtml(content?.verification_reference || content?.verificationReference || '')}</div>
  </body></html>`;
};

const todayIso = () => {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
};
const yearStart = () => `${new Date().getFullYear()}-01-01`;
const yearEnd = () => `${new Date().getFullYear()}-12-31`;

export default function SchoolAcademicDocumentsScreen({ route, navigation }: any) {
  const { colors, normalize } = useTheme();
  const audience = route.params?.audience;
  const schoolRole = route.params?.schoolRole || 'promoter';
  const isFamily = audience === 'parent' || audience === 'student';
  const canPublish = !isFamily && ['promoter', 'directeur'].includes(schoolRole);
  const canIssue = !isFamily && ['promoter', 'directeur'].includes(schoolRole);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [configuration, setConfiguration] = useState<any>(null);
  const [students, setStudents] = useState<any[]>([]);
  const [bulletins, setBulletins] = useState<any[]>([]);
  const [certificates, setCertificates] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [periodStart, setPeriodStart] = useState(yearStart());
  const [periodEnd, setPeriodEnd] = useState(yearEnd());
  const [generatedBulletin, setGeneratedBulletin] = useState<any>(null);
  const [certificateType, setCertificateType] = useState('Certificat de scolarité');
  const [certificateDescription, setCertificateDescription] = useState('');
  const [issuedAt, setIssuedAt] = useState(todayIso());
  const [activeTab, setActiveTab] = useState<'bulletins' | 'certificates'>('bulletins');

  const loadDocuments = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      if (isFamily) {
        const [bulletinResponse, certificateResponse] = await Promise.all([
          apiService.getMySchoolBulletins(route.params?.studentId),
          apiService.getMySchoolCertificates(route.params?.studentId)
        ]);
        if (!bulletinResponse.success) throw new Error(bulletinResponse.error || 'Impossible de charger les bulletins.');
        if (!certificateResponse.success) throw new Error(certificateResponse.error || 'Impossible de charger les certificats.');
        setBulletins(bulletinResponse.data || []);
        setCertificates(certificateResponse.data || []);
      } else {
        const [configResponse, studentResponse, certificateResponse] = await Promise.all([
          apiService.getSchoolBulletinConfiguration(),
          apiService.getBulletinEligibleStudents(),
          apiService.getSchoolCertificates()
        ]);
        if (!configResponse.success) throw new Error(configResponse.error || 'Impossible de charger la configuration.');
        if (!studentResponse.success) throw new Error(studentResponse.error || 'Impossible de charger les élèves.');
        if (!certificateResponse.success) throw new Error(certificateResponse.error || 'Impossible de charger les certificats.');
        setConfiguration(configResponse.data);
        setStudents(studentResponse.data || []);
        setCertificates(certificateResponse.data || []);
      }
    } catch (error: any) {
      if (showLoading) Alert.alert('Documents scolaires', error.message || 'Impossible de charger les documents.');
      else console.warn('School document refresh failed', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [isFamily]);

  useEffect(() => {
    loadDocuments().catch((error) => {
      console.error('Unable to load school documents', error);
      setLoading(false);
    });
  }, [loadDocuments]);
  useDashboardLiveRefresh(() => loadDocuments(false));

  const configFields = useMemo(() => configuration || {}, [configuration]);
  const updateConfigField = (field: string, value: string) => {
    setConfiguration((current: any) => ({ ...current, [field]: value }));
  };

  const selectedCountry = countryOptions.find((country) => country.code === configFields.countryCode);
  const selectedCountryName = selectedCountry?.name || configFields.countryName || '';
  const nationalProgram = selectedCountryName ? `Programme national (${selectedCountryName})` : '';
  const nationalCurriculum = selectedCountryName ? `Référentiel national (${selectedCountryName})` : '';
  const programOptions = selectedCountryName ? [
    { label: nationalProgram, value: nationalProgram },
    { label: 'Enseignement général', value: 'Enseignement général' },
    { label: 'Enseignement technique et professionnel', value: 'Enseignement technique et professionnel' },
    { label: 'Programme bilingue', value: 'Programme bilingue' },
    { label: 'Programme international', value: 'Programme international' }
  ] : [];
  const curriculumOptions = selectedCountryName ? [
    { label: nationalCurriculum, value: nationalCurriculum },
    { label: 'Baccalauréat international (IB)', value: 'Baccalauréat international (IB)' },
    { label: 'Cambridge International', value: 'Cambridge International' },
    { label: 'Programme français', value: 'Programme français' },
    { label: 'Autre référentiel international', value: 'Autre référentiel international' }
  ] : [];
  const years = academicYears();
  const currentGradeScale = configFields.gradeScale || { minimum: 0, maximum: 100, label: 'Score' };
  const currentGradeScaleValue = `${currentGradeScale.minimum}:${currentGradeScale.maximum}`;
  const scaleOptions = gradeScalePresets.some((scale) => scale.value === currentGradeScaleValue)
    ? gradeScalePresets
    : [{ label: `Barème actuel (${currentGradeScale.minimum}–${currentGradeScale.maximum})`, value: currentGradeScaleValue }, ...gradeScalePresets];
  const availableProgramOptions = configFields.programName && !programOptions.some((option) => option.value === configFields.programName)
    ? [{ label: `${configFields.programName} · valeur enregistrée`, value: configFields.programName }, ...programOptions]
    : programOptions;
  const availableCurriculumOptions = configFields.curriculumName && !curriculumOptions.some((option) => option.value === configFields.curriculumName)
    ? [{ label: `${configFields.curriculumName} · valeur enregistrée`, value: configFields.curriculumName }, ...curriculumOptions]
    : curriculumOptions;
  const customCountryOptions = configFields.countryCode && !selectedCountry
    ? [{ label: `${selectedCountryName || configFields.countryCode} · ${configFields.countryCode} (enregistré)`, value: configFields.countryCode }]
    : [];
  const availableCountryOptions = [...customCountryOptions, ...countryPickerOptions];
  const availableCountryCodeOptions = [
    ...(customCountryOptions.length
      ? [{ label: `${configFields.countryCode} · code enregistré`, value: configFields.countryCode }]
      : []),
    ...countryCodePickerOptions
  ];
  const templateTitle = selectedCountryName
    ? `Documents scolaires · ${selectedCountryName}`
    : 'Documents scolaires';
  const templateSubtitle = [configFields.programName, configFields.curriculumName].filter(Boolean).join(' · ');
  const templateFooter = configFields.academicYear ? `Année scolaire ${configFields.academicYear}` : '';

  const selectCountry = (countryCode: string) => {
    const country = countryOptions.find((item) => item.code === countryCode);
    if (!country) {
      setConfiguration((current: any) => ({ ...current, countryCode }));
      return;
    }
    const programName = `Programme national (${country.name})`;
    const curriculumName = `Référentiel national (${country.name})`;
    setConfiguration((current: any) => ({
      ...current,
      countryCode: country.code,
      countryName: country.name,
      programName,
      curriculumName
    }));
  };

  const persistConfiguration = async () => {
    const response = await apiService.updateSchoolBulletinConfiguration({
      countryCode: configFields.countryCode || null,
      countryName: selectedCountryName || null,
      programName: configFields.programName || null,
      curriculumName: configFields.curriculumName || null,
      academicYear: configFields.academicYear || null,
      gradeScale: {
        minimum: Number(currentGradeScale.minimum),
        maximum: Number(currentGradeScale.maximum),
        label: currentGradeScale.label || 'Score'
      },
      labels: configFields.labels,
      template: {
        type: 'country-configurable',
        title: templateTitle,
        subtitle: templateSubtitle,
        footer: templateFooter
      }
    });
    if (!response.success) {
      Alert.alert('Configuration', response.error || 'Impossible d’enregistrer le modèle.');
      return null;
    }
    setConfiguration(response.data);
    return response.data;
  };

  const saveConfiguration = async () => {
    setSaving(true);
    try {
      const saved = await persistConfiguration();
      if (saved) {
        Alert.alert('Configuration enregistrée', 'Le modèle a été actualisé. Les options nationales proposées sont génériques et doivent être vérifiées par l’établissement.');
      }
    } finally {
      setSaving(false);
    }
  };

  const generateBulletin = async () => {
    if (!selectedStudentId || !periodStart || !periodEnd || periodStart > periodEnd) {
      Alert.alert('Bulletin', 'Choisissez un élève et une période valide.');
      return;
    }
    setSaving(true);
    try {
      const savedConfiguration = await persistConfiguration();
      if (!savedConfiguration) return;
      const response = await apiService.generateSchoolBulletin({
        studentId: selectedStudentId,
        period: { startDate: periodStart, endDate: periodEnd },
        academicYear: savedConfiguration.academicYear || undefined
      });
      if (!response.success) {
        Alert.alert('Bulletin', response.error || 'Impossible de générer le bulletin.');
        return;
      }
      setGeneratedBulletin(response.data);
      Alert.alert('Bulletin généré', 'Le document est un brouillon ; publiez-le après vérification.');
    } finally {
      setSaving(false);
    }
  };

  const publishBulletin = async () => {
    if (!generatedBulletin?.id) return;
    setSaving(true);
    try {
      const response = await apiService.publishSchoolBulletin(generatedBulletin.id);
      if (!response.success) {
        Alert.alert('Publication', response.error || 'Impossible de publier le bulletin.');
        return;
      }
      setGeneratedBulletin(response.data);
      Alert.alert('Bulletin publié', 'Il est maintenant disponible dans l’espace Parent/Élève.');
    } finally {
      setSaving(false);
    }
  };

  const issueCertificate = async () => {
    if (!selectedStudentId || !certificateType.trim()) {
      Alert.alert('Certificat', 'Sélectionnez un élève et un type de certificat.');
      return;
    }
    setSaving(true);
    try {
      const savedConfiguration = await persistConfiguration();
      if (!savedConfiguration) return;
      const response = await apiService.issueSchoolCertificate({
        studentId: selectedStudentId,
        certificateType: certificateType.trim(),
        title: certificateType,
        academicYear: savedConfiguration.academicYear || undefined,
        issuedAt,
        description: certificateDescription.trim() || undefined
      });
      if (!response.success) {
        Alert.alert('Certificat', response.error || 'Impossible de délivrer le certificat.');
        return;
      }
      setCertificates((current) => [response.data, ...current]);
      Alert.alert('Certificat délivré', `Référence de vérification : ${response.data.verification_reference}`);
    } finally {
      setSaving(false);
    }
  };

  const printDocument = async (title: string, content: any) => {
    try {
      await Print.printAsync({ html: documentHtml(title, content) });
    } catch (error) {
      console.error('Unable to print school document', error);
      Alert.alert('Impression', 'Impossible d’ouvrir l’aperçu d’impression.');
    }
  };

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
          <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(18) }]}>Bulletins & certificats</Text>
          <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{isFamily ? 'Documents publiés pour votre enfant' : 'Modèles scolaires configurables'}</Text>
        </View>
        <TouchableOpacity onPress={() => void loadDocuments()} accessibilityRole="button" accessibilityLabel="Actualiser">
          <RefreshCw size={19} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        <DashboardLiveBadge />
        {isFamily ? (
          <>
            <View style={styles.tabRow}>
              {(['bulletins', 'certificates'] as const).map((tab) => (
                <TouchableOpacity key={tab} onPress={() => setActiveTab(tab)} style={[styles.tab, { backgroundColor: activeTab === tab ? colors.primary : colors.surface, borderColor: colors.border }]}>
                  <Text style={{ color: activeTab === tab ? '#fff' : colors.text.primary, fontWeight: '700' }}>{tab === 'bulletins' ? 'Bulletins' : 'Certificats'}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {(activeTab === 'bulletins' ? bulletins : certificates).map((document: any) => {
              const content = activeTab === 'certificates'
                ? { ...document.content, verification_reference: document.verification_reference }
                : document.content;
              const title = activeTab === 'bulletins'
                ? `Bulletin · ${document.academic_year} · ${document.period_start} – ${document.period_end}`
                : document.title;
              return (
                <View key={document.id} style={[styles.documentCard, cardStyle]}>
                  <View style={styles.cardHeading}>
                    <FileText size={20} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{title}</Text>
                  </View>
                  <Text style={{ color: colors.text.secondary, fontSize: 12 }}>
                    {activeTab === 'bulletins'
                      ? `Moyenne: ${content?.gradeSummary?.averagePercent ?? '—'}% · Présences: ${content?.attendance?.present ?? 0}`
                      : `${document.certificate_type} · ${document.issued_at} · ${document.verification_reference}`}
                  </Text>
                  <TouchableOpacity style={[styles.outlineButton, { borderColor: colors.primary }]} onPress={() => void printDocument(title, content)}>
                    <Printer size={17} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontWeight: '700' }}>Imprimer / exporter</Text>
                  </TouchableOpacity>
                </View>
              );
            })}
            {!(activeTab === 'bulletins' ? bulletins : certificates).length && (
              <Text style={{ color: colors.text.secondary }}>Aucun document publié pour le moment.</Text>
            )}
          </>
        ) : (
          <>
            <View style={[styles.documentCard, cardStyle]}>
              <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Pays et programme</Text>
              <Text style={[styles.note, { color: colors.text.secondary }]}>Les pays sont sélectionnables dans le catalogue mondial. Les programmes et référentiels proposés sont des modèles génériques, pas une validation des normes officielles de chaque pays.</Text>
              <SchoolSelectPicker
                label="Pays"
                value={configFields.countryCode || ''}
                options={availableCountryOptions}
                onChange={selectCountry}
                placeholder="Choisir un pays"
              />
              <SchoolSelectPicker
                label="Code pays (ISO)"
                value={configFields.countryCode || ''}
                options={availableCountryCodeOptions}
                onChange={selectCountry}
                placeholder="Choisir un code pays"
              />
              <SchoolSelectPicker
                label="Programme scolaire"
                value={configFields.programName || ''}
                options={availableProgramOptions}
                onChange={(value) => updateConfigField('programName', value)}
                placeholder={selectedCountryName ? 'Choisir un programme' : 'Choisir d’abord un pays'}
              />
              <SchoolSelectPicker
                label="Curriculum / référentiel"
                value={configFields.curriculumName || ''}
                options={availableCurriculumOptions}
                onChange={(value) => updateConfigField('curriculumName', value)}
                placeholder={selectedCountryName ? 'Choisir un référentiel' : 'Choisir d’abord un pays'}
              />
              <SchoolSelectPicker
                label="Année scolaire"
                value={configFields.academicYear || ''}
                options={years.some((year) => year.value === configFields.academicYear)
                  ? years
                  : configFields.academicYear
                    ? [{ label: `${configFields.academicYear} · année enregistrée`, value: configFields.academicYear }, ...years]
                    : years}
                onChange={(value) => updateConfigField('academicYear', value)}
                placeholder="Choisir une année scolaire"
              />
              <SchoolSelectPicker
                label="Barème de notation"
                value={currentGradeScaleValue}
                options={scaleOptions.map((scale) => ({ label: scale.label, value: scale.value }))}
                onChange={(value) => {
                  const scale = gradeScalePresets.find((item) => item.value === value);
                  if (scale) {
                    setConfiguration((current: any) => ({
                      ...current,
                      gradeScale: { minimum: scale.minimum, maximum: scale.maximum, label: scale.label }
                    }));
                  }
                }}
              />
              <View style={[styles.preview, { backgroundColor: colors.background, borderColor: colors.border }]}>
                <Text style={[styles.cardTitle, { color: colors.primary }]}>Aperçu du modèle en direct</Text>
                <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{templateTitle}</Text>
                <Text style={[styles.note, { color: colors.text.secondary }]}>
                  {selectedCountryName || 'Pays à sélectionner'}{configFields.countryCode ? ` · ${configFields.countryCode}` : ''}
                </Text>
                <Text style={[styles.note, { color: colors.text.secondary }]}>
                  {templateSubtitle || 'Programme et référentiel à sélectionner'}
                </Text>
                <Text style={[styles.note, { color: colors.text.secondary }]}>
                  {templateFooter || 'Année scolaire à sélectionner'} · Barème {currentGradeScale.minimum}–{currentGradeScale.maximum}
                </Text>
              </View>
              <TouchableOpacity disabled={saving} onPress={() => void saveConfiguration()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Enregistrer le modèle</Text>}
              </TouchableOpacity>
            </View>

            <View style={[styles.documentCard, cardStyle]}>
              <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Générer un bulletin</Text>
              <Text style={[styles.note, { color: colors.text.secondary }]}>Seules les notes publiées et approuvées ainsi que les présences de la période sont intégrées.</Text>
              <SchoolSelectPicker
                label="Élève"
                value={selectedStudentId}
                options={students.map((student: any) => ({
                  label: `${student.full_name || student.first_name} · ${student.class_name || 'Sans classe'}`,
                  value: student.id
                }))}
                onChange={setSelectedStudentId}
                placeholder="Choisir un élève"
              />
              <View style={styles.formRow}>
                <SchoolDatePicker label="Début de période" value={periodStart} onChange={setPeriodStart} style={[styles.input, styles.halfInput]} />
                <SchoolDatePicker label="Fin de période" value={periodEnd} onChange={setPeriodEnd} style={[styles.input, styles.halfInput]} />
              </View>
              <TouchableOpacity disabled={saving} onPress={() => void generateBulletin()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Générer le brouillon</Text>}
              </TouchableOpacity>
              {generatedBulletin && (
                <View style={[styles.preview, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Bulletin {generatedBulletin.status} · moyenne {generatedBulletin.content?.gradeSummary?.averagePercent ?? '—'}%</Text>
                  <TouchableOpacity style={[styles.outlineButton, { borderColor: colors.primary }]} onPress={() => void printDocument('Bulletin scolaire', generatedBulletin.content)}>
                    <Printer size={17} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '700' }}>Aperçu / imprimer</Text>
                  </TouchableOpacity>
                  {canPublish && generatedBulletin.status !== 'published' && (
                    <TouchableOpacity disabled={saving} onPress={() => void publishBulletin()} style={[styles.primaryButton, { backgroundColor: colors.success }]}>
                      <Text style={styles.primaryButtonText}>Publier dans le portail Parent</Text>
                    </TouchableOpacity>
                  )}
                </View>
              )}
            </View>

            {canIssue && (
              <View style={[styles.documentCard, cardStyle]}>
                <Text style={[styles.sectionTitle, { color: colors.text.primary }]}>Délivrer un certificat</Text>
                <SchoolSelectPicker label="Type de certificat" value={certificateType} options={certificateTypes} onChange={setCertificateType} />
                <SchoolDatePicker label="Date d’émission" value={issuedAt} onChange={setIssuedAt} style={[styles.input, { marginBottom: 0 }]} />
                <TextInput value={certificateDescription} onChangeText={setCertificateDescription} placeholder="Détails complémentaires" placeholderTextColor={colors.text.disabled} multiline style={[styles.input, styles.multiline, { color: colors.text.primary, borderColor: colors.border }]} />
                <TouchableOpacity disabled={saving} onPress={() => void issueCertificate()} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                  {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Délivrer et générer une référence</Text>}
                </TouchableOpacity>
              </View>
            )}
            {certificates.map((certificate: any) => (
              <View key={certificate.id} style={[styles.documentCard, cardStyle]}>
                <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{certificate.title}</Text>
                <Text style={[styles.note, { color: colors.text.secondary }]}>{certificate.certificate_type} · {certificate.issued_at} · {certificate.verification_reference}</Text>
                <TouchableOpacity style={[styles.outlineButton, { borderColor: colors.primary }]} onPress={() => void printDocument(certificate.title, { ...certificate.content, verification_reference: certificate.verification_reference })}>
                  <Printer size={17} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '700' }}>Imprimer / exporter</Text>
                </TouchableOpacity>
              </View>
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontWeight: '800' },
  content: { padding: 16, paddingBottom: 36, gap: 13 },
  sectionTitle: { fontSize: 16, fontWeight: '800', marginBottom: 8 },
  documentCard: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 7 },
  note: { fontSize: 12, lineHeight: 18 },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, minHeight: 44, marginTop: 7 },
  multiline: { minHeight: 78, textAlignVertical: 'top', paddingTop: 11 },
  formRow: { flexDirection: 'row', gap: 8 },
  halfInput: { flex: 1 },
  primaryButton: { minHeight: 46, borderRadius: 12, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 12, marginTop: 9 },
  primaryButtonText: { color: '#fff', fontWeight: '800' },
  studentChoices: { gap: 8, paddingVertical: 5 },
  studentChoice: { borderWidth: 1, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 11 },
  preview: { borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 },
  outlineButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 11, minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 8 },
  cardHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { flex: 1, fontSize: 14, fontWeight: '800' },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, minHeight: 42, borderWidth: 1, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }
});
