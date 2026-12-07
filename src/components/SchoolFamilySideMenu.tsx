import React from 'react';
import { Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Bell, BookOpen, Bus, Calendar, ClipboardCheck, DollarSign, FileText, Home, LogOut, Users, Utensils, X } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';

type Audience = 'parent' | 'student';

type Props = {
  visible: boolean;
  audience: Audience;
  onClose: () => void;
  onSelectModule: (module: string | null) => void;
  navigation: any;
  onLogout: () => void;
  studentId?: string;
};

export default function SchoolFamilySideMenu({
  visible, audience, onClose, onSelectModule, navigation, onLogout, studentId
}: Props) {
  const { colors, normalize } = useTheme();
  const isParent = audience === 'parent';
  const items = [
    { label: 'Vue d’ensemble', icon: <Home />, action: () => onSelectModule(null) },
    { label: isParent ? 'Notes de mon enfant' : 'Mes notes', icon: <BookOpen />, module: 'grades' },
    { label: isParent ? 'Horaires de mon enfant' : 'Mon emploi du temps', icon: <Calendar />, module: 'schedules' },
    { label: isParent ? 'Présences de mon enfant' : 'Mes présences', icon: <ClipboardCheck />, module: 'attendance' },
    { label: 'Frais scolaires', icon: <DollarSign />, module: 'fees' },
    { label: isParent ? 'Ressources de mon enfant' : 'Ressources scolaires', icon: <FileText />, module: 'resources' },
    {
      label: 'Annonces de l’école',
      icon: <Bell />,
      action: () => navigation.navigate('SchoolCommunity', { audience, section: 'announcements' })
    },
    {
      label: 'Réunions scolaires',
      icon: <Calendar />,
      action: () => navigation.navigate('SchoolCommunity', { audience, section: 'meetings' })
    },
    {
      label: isParent ? 'Groupes des classes de mes enfants' : 'Groupe de ma classe',
      icon: <Users />,
      action: () => navigation.navigate('SchoolCommunity', { audience, section: 'groups' })
    },
    {
      label: 'Règlement intérieur',
      icon: <FileText />,
      action: () => navigation.navigate('SchoolCommunity', { audience, section: 'regulation' })
    },
    {
      label: 'Bulletins & certificats',
      icon: <FileText />,
      action: () => navigation.navigate('SchoolAcademicDocuments', { audience, studentId })
    },
    ...(isParent ? [
      {
        label: 'Cantine & paiements',
        icon: <Utensils />,
        action: () => navigation.navigate('SchoolCanteen', { audience, studentId })
      },
      {
        label: 'Transport scolaire',
        icon: <Bus />,
        action: () => navigation.navigate('SchoolTransport', { audience, studentId })
      }
    ] : [
      {
        label: 'Bibliothèque',
        icon: <BookOpen />,
        action: () => navigation.navigate('SchoolLibrary', { audience })
      }
    ])
  ];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.drawer, { backgroundColor: colors.surface }]}>
          <View style={[styles.header, { borderBottomColor: colors.border }]}>
            <View>
              <Text style={{ color: colors.primary, fontSize: normalize(12), fontWeight: '800' }}>
                {isParent ? 'ESPACE FAMILLE' : 'ESPACE ÉLÈVE'}
              </Text>
              <Text style={{ color: colors.text.primary, fontSize: normalize(19), fontWeight: '800', marginTop: 4 }}>
                Navigation
              </Text>
            </View>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Fermer le menu">
              <X size={24} color={colors.text.primary} />
            </TouchableOpacity>
          </View>
          <ScrollView contentContainerStyle={styles.menuItems}>
            {items.map((item) => (
              <TouchableOpacity
                key={item.label}
                accessibilityRole="button"
                onPress={() => {
                  if (item.action) item.action();
                  else if (item.module) onSelectModule(item.module);
                  onClose();
                }}
                style={[styles.menuItem, { borderBottomColor: colors.border }]}
              >
                {React.cloneElement(item.icon, { size: 20, color: colors.primary })}
                <Text style={{ color: colors.text.primary, fontSize: normalize(14), fontWeight: '600', flex: 1 }}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
            <TouchableOpacity
              accessibilityRole="button"
              onPress={onLogout}
              style={[styles.menuItem, { borderBottomColor: colors.border }]}
            >
              <LogOut size={20} color={colors.danger} />
              <Text style={{ color: colors.danger, fontSize: normalize(14), fontWeight: '700' }}>Se déconnecter</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
        <TouchableOpacity style={styles.dismissArea} onPress={onClose} accessibilityLabel="Fermer le menu" />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, flexDirection: 'row', backgroundColor: '#00000066' },
  dismissArea: { flex: 1 },
  drawer: { width: '82%', maxWidth: 350, height: '100%', paddingTop: 24 },
  header: {
    paddingHorizontal: 20,
    paddingBottom: 18,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  menuItems: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 28 },
  menuItem: {
    minHeight: 54,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 6
  }
});
