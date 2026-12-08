import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, TextInput, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, KeyRound, School } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import socketService from '../services/socket.service';
import SchoolSelectPicker from '../components/SchoolSelectPicker';

const LOGIN_CATEGORIES = [
  { label: 'Parent', value: 'parent' },
  { label: 'Élève', value: 'student' },
  { label: 'Enseignant', value: 'teacher' },
  { label: 'Directeur', value: 'director' },
  { label: 'Préfet', value: 'prefect' }
];

export default function SchoolLoginScreen({ navigation }: any) {
  const { colors, normalize } = useTheme();
  const [category, setCategory] = useState('');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const selectedCategory = LOGIN_CATEGORIES.find((item) => item.value === category);

  const categoryMatchesSession = (type: string, role: string) => {
    const normalizedRole = role.trim().toLowerCase();
    switch (category) {
      case 'parent':
        return type === 'parent';
      case 'student':
        return type === 'student';
      case 'teacher':
        return type === 'staff' && ['enseignant', 'professeur'].includes(normalizedRole);
      case 'director':
        return type === 'staff' && normalizedRole === 'directeur';
      case 'prefect':
        return type === 'staff' && ['prefet', 'préfet'].includes(normalizedRole);
      default:
        return false;
    }
  };

  const handleLogin = async () => {
    if (!selectedCategory) return Alert.alert('Attention', 'Veuillez sélectionner votre catégorie.');
    if (!code.trim()) return Alert.alert('Attention', 'Veuillez entrer votre code d\'accès unique.');

    setLoading(true);
    try {
      const res = await apiService.loginSchoolByCode(code.trim().toUpperCase());
      if (res.success) {
        if (!categoryMatchesSession(String(res.type || ''), String(res.role || ''))) {
          await apiService.logoutSchoolSession();
          Alert.alert('Catégorie incorrecte', `Ce code ne correspond pas à la catégorie « ${selectedCategory.label} ».`);
          return;
        }
        if (res.schoolSessionToken) await socketService.initializeSchoolSession(res.schoolSessionToken);
        const { type, role, user } = res;
        if (type === 'student') {
          navigation.navigate('StudentDashboard', { user });
        } else if (type === 'parent') {
          navigation.navigate('ParentDashboard', { user });
        } else {
          navigation.navigate('SchoolStaffDashboard', { user, role });
        }
      } else {
        Alert.alert('Erreur d’accès', res.error || 'Code invalide ou erreur de connexion.');
      }
    } catch (e: any) {
      Alert.alert('Erreur d’accès', e.message || 'Code invalide ou erreur de connexion.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <ArrowLeft size={24} color={colors.text.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.content}>
          <View style={[styles.iconContainer, { backgroundColor: colors.primary + '15' }]}>
            <School size={60} color={colors.primary} />
          </View>

          <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(24) }]}>Espace Scolaire</Text>
          <Text style={[styles.subtitle, { color: colors.text.secondary, fontSize: normalize(14) }]}>
            Choisissez votre catégorie, puis saisissez le code fourni par votre établissement.
          </Text>

          <SchoolSelectPicker
            label="Catégorie de connexion"
            value={category}
            options={LOGIN_CATEGORIES}
            onChange={(value) => { setCategory(value); setCode(''); }}
            placeholder="Sélectionner votre profil"
            style={styles.categoryPicker}
          />

          <View style={[styles.inputWrapper, { borderColor: colors.border }]}>
            <KeyRound size={20} color={colors.text.disabled} />
            <TextInput
              style={[styles.input, { color: colors.text.primary, fontSize: normalize(16) }]}
              placeholder={selectedCategory ? `Code ${selectedCategory.label.toLowerCase()}` : 'Sélectionnez une catégorie'}
              placeholderTextColor={colors.text.disabled}
              value={code}
              onChangeText={setCode}
              editable={Boolean(selectedCategory)}
              accessibilityLabel={selectedCategory ? `Code ${selectedCategory.label.toLowerCase()}` : 'Code d’accès'}
              autoCapitalize="characters"
              autoCorrect={false}
            />
          </View>

          <TouchableOpacity
            style={[styles.loginBtn, { backgroundColor: colors.primary }]}
            onPress={handleLogin}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.loginBtnText}>Accéder à mon espace</Text>}
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { padding: 20 },
  content: { flex: 1, padding: 30, alignItems: 'center', justifyContent: 'center' },
  iconContainer: { width: 120, height: 120, borderRadius: 60, justifyContent: 'center', alignItems: 'center', marginBottom: 30 },
  title: { fontWeight: 'bold', marginBottom: 10 },
  subtitle: { textAlign: 'center', marginBottom: 40, lineHeight: 22 },
  categoryPicker: { width: '100%', marginBottom: 18 },
  inputWrapper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 15, paddingHorizontal: 15, height: 60, width: '100%', marginBottom: 25 },
  input: { flex: 1, marginLeft: 12, height: '100%', fontWeight: 'bold', letterSpacing: 1 },
  loginBtn: { height: 60, borderRadius: 15, width: '100%', justifyContent: 'center', alignItems: 'center', elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.2, shadowRadius: 8 },
  loginBtnText: { color: '#fff', fontWeight: 'black', textTransform: 'uppercase', letterSpacing: 1 }
});
