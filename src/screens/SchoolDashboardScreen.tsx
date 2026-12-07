import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  useWindowDimensions,
  Modal,
  Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bell, Calendar, ChevronRight, Users, GraduationCap, BookOpen, DollarSign, Clock, RefreshCw, Menu, X, School, Search, FileText } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import SchoolSideMenu from '../components/SchoolSideMenu';
import SimpleChart from '../components/SimpleChart';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

export default function SchoolDashboardScreen({ navigation, onBack }: any) {
  const { colors, normalize } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const isWide = windowWidth >= 1200;

  const [loading, setLoading] = useState(true);
  const [hasRequest, setHasRequest] = useState(false);
  const [requestStatus, setRequestStatus] = useState<string | null>(null);
  const [dashboardData, setDashboardData] = useState<any>(null);
  const [menuVisible, setMenuVisible] = useState(false);
  const handleBack = () => {
    if (onBack) onBack();
    else navigation.navigate('ChatList', { screen: 'chats' });
  };

  useEffect(() => {
    checkStatus();
  }, []);

  const normalizeSchoolStatus = (status: string | null | undefined) => {
    const value = String(status || '').trim().toLowerCase();
    if (value === 'approuve' || value === 'approuvé') return 'approuve';
    if (value === 'rejete' || value === 'rejeté') return 'rejete';
    if (value === 'en attente' || value === 'en_attente') return 'en_attente';
    return value;
  };

  const checkStatus = async (showLoading = true, showErrors = true) => {
    if (showLoading) setLoading(true);
    try {
      const res: any = await apiService.getSchoolStatus();
      if (res.success && res.hasRequest) {
        const status = normalizeSchoolStatus(res.data?.status);
        setHasRequest(true);
        setRequestStatus(status);

        if (status === 'approuve') {
          const dashRes = await apiService.getSchoolDashboard();
          if (dashRes.success) {
            setDashboardData(dashRes);
          } else {
            if (showErrors) Alert.alert('Tableau de bord', dashRes.error || 'Impossible de charger les données de l’école.');
          }
        }
      } else {
        setHasRequest(false);
        setRequestStatus(null);
        if (!res.success && showErrors) {
          Alert.alert('École', res.error || 'Impossible de vérifier le statut de l’école.');
        }
      }
    } catch (e) {
      console.error('Unable to load school dashboard', e);
      if (showErrors) Alert.alert('Tableau de bord', 'Impossible de charger les données de l’école.');
    } finally {
      if (showLoading) setLoading(false);
    }
  };

  useDashboardLiveRefresh(() => checkStatus(false, false));

  const renderStatCard = (title: string, value: string | number, icon: any, color: string) => (
    <View style={[
      styles.statCard,
      { backgroundColor: colors.surface, borderColor: colors.border },
      isWide && { width: '23%', marginBottom: 0 }
    ]}>
      <View style={[styles.statIcon, { backgroundColor: color + '15' }]}>
        {React.cloneElement(icon, { color, size: normalize(24) })}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.statValue, { color: colors.text.primary, fontSize: normalize(18) }]}>{value}</Text>
        <Text style={[styles.statTitle, { color: colors.text.secondary, fontSize: normalize(12) }]} numberOfLines={1}>{title}</Text>
      </View>
    </View>
  );

  const renderToolCard = (label: string, icon: any, color: string, screen: string, params = {}) => (
    <TouchableOpacity
      key={label}
      style={[styles.menuCard, { backgroundColor: colors.surface, borderColor: colors.border }, isWide && { flex: 1, marginRight: 10 }]}
      onPress={() => navigation.navigate(screen, params)}
    >
      <View style={[styles.menuCardIcon, { backgroundColor: `${color}15` }]}>{React.cloneElement(icon, { size: 22, color })}</View>
      <Text style={[styles.menuText, { color: colors.text.primary }]}>{label}</Text>
      <ChevronRight size={18} color={colors.text.disabled} />
    </TouchableOpacity>
  );

  const renderSchoolLoginButton = () => (
    <TouchableOpacity
      style={[styles.schoolLoginButton, { backgroundColor: colors.surface, borderColor: colors.primary }]}
      accessibilityRole="button"
      accessibilityLabel="Connexion enseignant ou parent"
      onPress={() => navigation.navigate('SchoolLogin')}
    >
      <School size={21} color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text style={[styles.schoolLoginTitle, { color: colors.primary }]}>Connexion enseignant ou parent</Text>
        <Text style={[styles.sectionSubtitle, { color: colors.text.secondary }]}>Accéder avec le code fourni par l’école</Text>
      </View>
      <ChevronRight size={19} color={colors.primary} />
    </TouchableOpacity>
  );

  if (loading) {
    return (
      <View style={[styles.centered, { backgroundColor: colors.background }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!hasRequest) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <TouchableOpacity style={styles.headerButton} onPress={handleBack}>
            <ArrowLeft size={24} color={colors.text.primary} />
          </TouchableOpacity>
          <Image source={require('../../assets/AcemiaLogo.png')} style={[styles.brandLogo, { backgroundColor: `${colors.primary}12` }]} resizeMode="contain" />
          <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(16) }]}>Acemia École</Text>
          <TouchableOpacity style={styles.headerButton} accessibilityLabel="Connexion école" onPress={() => navigation.navigate('SchoolLogin')}>
            <School size={24} color={colors.primary} />
          </TouchableOpacity>
        </View>
        <View style={styles.centeredContent}>
          <View style={[styles.statusIcon, { backgroundColor: colors.primary + '15' }]}>
            <GraduationCap size={42} color={colors.primary} />
          </View>
          <Text style={[styles.mainText, { color: colors.text.primary, fontSize: normalize(20) }]}>Vous n'avez pas d'école</Text>
          <Text style={[styles.subText, { color: colors.text.secondary, fontSize: normalize(14) }]}>
            Créez votre profil de promoteur et enregistrez votre école pour accéder à votre tableau de bord.
          </Text>
          {renderSchoolLoginButton()}
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: colors.primary }]}
            onPress={() => navigation.navigate('SchoolRequest')}
          >
            <GraduationCap size={19} color="#fff" />
            <Text style={styles.actionButtonText}>Créer une École</Text>
            <ChevronRight size={18} color="#fff" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.directoryButton, { borderColor: colors.primary }]}
            onPress={() => navigation.navigate('SchoolDirectory')}
          >
            <Search size={18} color={colors.primary} />
            <Text style={[styles.directoryButtonText, { color: colors.primary }]}>Explorer les écoles du monde</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (requestStatus === 'en_attente') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <TouchableOpacity style={styles.headerButton} onPress={handleBack}>
            <ArrowLeft size={24} color={colors.text.primary} />
          </TouchableOpacity>
          <Image source={require('../../assets/AcemiaLogo.png')} style={[styles.brandLogo, { backgroundColor: `${colors.primary}12` }]} resizeMode="contain" />
          <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(16), flex: 1 }]}>Demande en attente</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centeredContent}>
          <View style={[styles.statusIcon, { backgroundColor: '#FF980015' }]}>
            <Clock size={42} color="#FF9800" />
          </View>
          <Text style={[styles.mainText, { color: colors.text.primary, fontSize: normalize(20) }]}>Demande En Attente</Text>
          <Text style={[styles.subText, { color: colors.text.secondary, fontSize: normalize(14) }]}>
            Votre demande est en cours d'examen par notre équipe administrative. Dès qu'elle sera approuvée, votre tableau de bord complet s'activera ici automatiquement.
          </Text>
          <TouchableOpacity
            style={[styles.refreshButton, { borderColor: colors.primary }]}
            onPress={() => void checkStatus()}
          >
            <RefreshCw size={20} color={colors.primary} style={{ marginRight: 8 }} />
            <Text style={[styles.refreshButtonText, { color: colors.primary }]}>Actualiser le statut</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (requestStatus === 'rejete') {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          <TouchableOpacity style={styles.headerButton} onPress={handleBack}>
            <ArrowLeft size={24} color={colors.text.primary} />
          </TouchableOpacity>
          <Image source={require('../../assets/AcemiaLogo.png')} style={[styles.brandLogo, { backgroundColor: `${colors.primary}12` }]} resizeMode="contain" />
          <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(16), flex: 1 }]}>Demande refusée</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.centeredContent}>
          <View style={[styles.statusIcon, { backgroundColor: colors.danger + '15' }]}>
            <School size={42} color={colors.danger} />
          </View>
          <Text style={[styles.mainText, { color: colors.text.primary, fontSize: normalize(20) }]}>Demande Non Approuvée</Text>
          <Text style={[styles.subText, { color: colors.text.secondary, fontSize: normalize(14) }]}>
            Malheureusement, votre demande de création d'école n'a pas pu être validée par les administrateurs. Veuillez contacter le support pour plus d'informations.
          </Text>
        </View>
      </SafeAreaView>
    );
  }

  const school = dashboardData?.school || {};
  const stats = dashboardData?.stats || {};
  const attendanceTrend = Array.isArray(stats.attendanceTrend) ? stats.attendanceTrend : [];
  const attendanceLabels = attendanceTrend.map((point: any) => String(point.day || '').slice(5).replace('-', '/'));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity style={styles.headerButton} accessibilityLabel="Ouvrir le menu école" onPress={() => setMenuVisible(true)}>
          <Menu size={24} color={colors.text.primary} />
        </TouchableOpacity>
        <Image source={require('../../assets/AcemiaLogo.png')} style={[styles.brandLogo, { backgroundColor: `${colors.primary}12` }]} resizeMode="contain" />
        <View style={{ alignItems: 'flex-start', flex: 1, minWidth: 0, paddingHorizontal: 8 }}>
          <Text style={[styles.brandLabel, { color: colors.primary }]}>Acemia École</Text>
          <Text style={[styles.headerTitle, { color: colors.text.primary, fontSize: normalize(16) }]} numberOfLines={1}>
            {school.school_name || 'Dashboard École'}
          </Text>
          <Text style={{ color: '#4CAF50', fontSize: normalize(10), fontWeight: '800', letterSpacing: 0.6 }}>ÉTABLISSEMENT AGRÉÉ</Text>
        </View>
        <TouchableOpacity style={styles.headerButton} accessibilityLabel="Retour aux discussions" onPress={handleBack}>
          <ArrowLeft size={22} color={colors.text.primary} />
        </TouchableOpacity>
      </View>

      {/* Menu Latéral Custom via Modal pour compatibilité Mobile & Tablettes complète */}
      <Modal
        animationType="slide"
        transparent={true}
        visible={menuVisible}
        onRequestClose={() => setMenuVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.menuDrawerContainer, { width: windowWidth * 0.75, maxWidth: 320 }]}>
            <SchoolSideMenu
              navigation={navigation}
              schoolName={school.school_name}
              onClose={() => setMenuVisible(false)}
            />
            <TouchableOpacity style={styles.closeDrawerButton} onPress={() => setMenuVisible(false)}>
              <X size={24} color="#fff" />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <DashboardLiveBadge />
        {renderSchoolLoginButton()}
        <View style={[styles.welcomePanel, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.welcomeEyebrow, { color: colors.primary }]}>ESPACE PROMOTEUR</Text>
            <Text style={[styles.welcomeTitle, { color: colors.text.primary }]} numberOfLines={2}>Bonjour, {school.school_name || 'votre école'}</Text>
            <Text style={[styles.welcomeSubtitle, { color: colors.text.secondary }]}>Suivez l’activité de votre établissement et accédez rapidement à vos outils.</Text>
          </View>
          <View style={[styles.welcomeIcon, { backgroundColor: colors.primary + '14' }]}>
            <GraduationCap size={28} color={colors.primary} />
          </View>
        </View>
        <View style={[styles.statsGrid, isWide && styles.tabletRow]}>
          {renderStatCard('Élèves', stats.totalStudents || 0, <Users />, colors.primary)}
          {renderStatCard('Enseignants actifs', stats.totalTeachers || 0, <GraduationCap />, '#4CAF50')}
          {renderStatCard('Classes', stats.totalClasses || 0, <BookOpen />, '#2196F3')}
          {renderStatCard('Revenus', stats.monthlyRevenue || '0 $', <DollarSign />, '#FF9800')}
        </View>

        <SimpleChart
          title="Présences enregistrées · 7 derniers jours"
          data={attendanceTrend.map((point: any) => Number(point.total) || 0)}
          labels={attendanceLabels}
          color={colors.primary}
          height={180}
        />
        <SimpleChart
          title="Absences déclarées · 7 derniers jours"
          data={attendanceTrend.map((point: any) => Number(point.absent) || 0)}
          labels={attendanceLabels}
          color={colors.danger}
          height={180}
        />

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>Administration & accès</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.text.secondary }]}>Gérez les comptes et les demandes de votre établissement</Text>
        </View>
        <View style={[styles.menuGrid, isWide && styles.tabletRow]}>
          {renderToolCard('Accès & délégations', <Users />, colors.primary, 'SchoolAccess')}
          {renderToolCard('Communication & annonces', <Bell />, '#E91E63', 'SchoolCommunity', { section: 'announcements' })}
          {renderToolCard('Réunions scolaires', <Calendar />, '#009688', 'SchoolCommunity', { section: 'meetings' })}
          {renderToolCard('Groupes de classe', <Users />, '#795548', 'SchoolCommunity', { section: 'groups' })}
          {renderToolCard('Règlement intérieur', <FileText />, '#607D8B', 'SchoolCommunity', { section: 'regulation' })}
          {renderToolCard('Transferts', <Users />, '#F44336', 'SchoolCommunity', { section: 'transfers' })}
          {renderToolCard('Inscriptions & élèves', <Users />, '#2196F3', 'SchoolStudents')}
          {!!dashboardData?.school?.directory_school_id && (
            renderToolCard('Demandes d’admission', <GraduationCap />, '#009688', 'SchoolAdmissions', { mode: 'inbox' })
          )}
          {renderToolCard('Rapports & analytics', <Clock />, '#FF9800', 'SchoolReports')}
          {renderToolCard('Répertoire mondial', <Search />, colors.primary, 'SchoolDirectory')}
        </View>

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>Pédagogie & résultats</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.text.secondary }]}>Suivez les cours, évaluations et bulletins</Text>
        </View>
        <View style={[styles.menuGrid, isWide && styles.tabletRow]}>
          {renderToolCard('Classes', <GraduationCap />, '#4CAF50', 'SchoolClasses')}
          {renderToolCard('Horaires & cours', <BookOpen />, '#2196F3', 'SchoolSchedule')}
          {renderToolCard('Notes & évaluations', <BookOpen />, '#3F51B5', 'SchoolGrades')}
          {renderToolCard('Bulletins & certificats', <GraduationCap />, '#009688', 'SchoolAcademicDocuments')}
          {renderToolCard('Cahier de préparation', <BookOpen />, '#673AB7', 'SchoolPreparation')}
          {renderToolCard('Présences', <Clock />, '#00BCD4', 'SchoolAttendance')}
          {renderToolCard('Bibliothèque', <BookOpen />, '#795548', 'SchoolLibrary')}
        </View>

        <View style={styles.sectionHeading}>
          <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(18) }]}>Services aux familles</Text>
          <Text style={[styles.sectionSubtitle, { color: colors.text.secondary }]}>Organisez les repas, déplacements et frais scolaires</Text>
        </View>
        <View style={[styles.menuGrid, isWide && styles.tabletRow]}>
          {renderToolCard('Cantine', <DollarSign />, '#FF9800', 'SchoolCanteen')}
          {renderToolCard('Transport scolaire', <School />, '#2196F3', 'SchoolTransport')}
          {renderToolCard('Frais scolaires', <DollarSign />, '#4CAF50', 'SchoolFees')}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  headerButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 14, backgroundColor: '#00000008' },
  brandLogo: { width: 46, height: 46, borderRadius: 14 },
  brandLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  headerTitle: { fontWeight: '800' },
  centeredContent: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 28, width: '100%', maxWidth: 600, alignSelf: 'center' },
  statusIcon: { width: 78, height: 78, borderRadius: 26, justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  mainText: { fontWeight: '900', marginBottom: 10, textAlign: 'center' },
  subText: { textAlign: 'center', marginBottom: 28, lineHeight: 22 },
  actionButton: { minHeight: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 25, paddingVertical: 14, borderRadius: 16, width: '100%', maxWidth: 360, elevation: 2 },
  actionButtonText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  directoryButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, borderWidth: 1, width: '100%', maxWidth: 360, marginTop: 10 },
  directoryButtonText: { fontWeight: '700', fontSize: 14 },
  schoolLoginButton: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, marginBottom: 14, width: '100%', maxWidth: 520, alignSelf: 'center' },
  schoolLoginTitle: { fontSize: 13, fontWeight: '800' },
  refreshButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 12, borderRadius: 14, borderWidth: 1 },
  refreshButtonText: { fontWeight: 'bold' },
  scrollContent: { padding: 20, paddingBottom: 32, width: '100%', maxWidth: 1280, alignSelf: 'center' },
  welcomePanel: { flexDirection: 'row', alignItems: 'center', padding: 20, borderRadius: 22, borderWidth: 1, marginBottom: 20, gap: 12 },
  welcomeEyebrow: { fontSize: 10, fontWeight: '900', letterSpacing: 1.1, marginBottom: 7 },
  welcomeTitle: { fontSize: 20, fontWeight: '900', letterSpacing: -0.5, marginBottom: 6 },
  welcomeSubtitle: { fontSize: 13, lineHeight: 19 },
  welcomeIcon: { width: 54, height: 54, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  statsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18, gap: 8 },
  statCard: {
    width: '48%',
    padding: 14,
    borderRadius: 18,
    marginBottom: 10,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center'
  },
  statIcon: { width: 44, height: 44, borderRadius: 12, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  statValue: { fontWeight: 'bold' },
  statTitle: {},
  sectionHeading: { marginTop: 8, marginBottom: 14 },
  sectionTitle: { fontWeight: '900', marginBottom: 4 },
  sectionSubtitle: { fontSize: 12 },
  menuGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  menuCard: { width: '48%', flexDirection: 'row', padding: 13, borderRadius: 18, borderWidth: 1, alignItems: 'center', minHeight: 78, marginBottom: 10, gap: 8 },
  menuCardIcon: { width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, fontWeight: '700', textAlign: 'left', fontSize: 12 },
  tabletRow: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'nowrap', width: '100%', marginBottom: 20 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', flexDirection: 'row' },
  menuDrawerContainer: { height: '100%', backgroundColor: '#fff', position: 'relative' },
  closeDrawerButton: { position: 'absolute', top: 20, right: -45, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 20, padding: 8 }
});
