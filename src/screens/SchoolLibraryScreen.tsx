import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator, Alert, Linking, ScrollView, StyleSheet, Text,
  TextInput, TouchableOpacity, View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, BookOpen, ExternalLink, Plus, Trash2 } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';

export default function SchoolLibraryScreen({ route, navigation }: any) {
  const { colors, normalize } = useTheme();
  const audience = route.params?.audience;
  const schoolRole = route.params?.schoolRole;
  const isPromoter = !audience && !schoolRole;
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [books, setBooks] = useState<any[]>([]);
  const [accessGranted, setAccessGranted] = useState(false);
  const [requestStatus, setRequestStatus] = useState<string | null>(null);
  const [form, setForm] = useState({
    title: '', author: '', description: '', language: '', resourceUrl: '', coverUrl: ''
  });

  const loadLibrary = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      if (isPromoter) {
        const response = await apiService.getSchoolLibraryBooks();
        if (!response.success) {
          if (showLoading) Alert.alert('Bibliothèque', response.error || 'Impossible de charger le catalogue.');
          else console.warn('School library refresh failed', response.error);
          return;
        }
        setBooks(response.data || []);
        setAccessGranted(true);
        return;
      }

      const response = await apiService.getMySchoolLibrary();
      if (!response.success) {
        if (showLoading) Alert.alert('Bibliothèque', response.error || 'Impossible de vérifier votre accès.');
        else console.warn('School library access refresh failed', response.error);
        return;
      }
      setAccessGranted(Boolean(response.data?.accessGranted));
      setRequestStatus(response.data?.requestStatus || null);
      setBooks(response.data?.books || []);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [isPromoter]);

  useEffect(() => {
    loadLibrary().catch((error) => {
      console.error('Unable to load school library', error);
      setLoading(false);
    });
  }, [loadLibrary]);
  useDashboardLiveRefresh(() => loadLibrary(false));

  const updateForm = (field: keyof typeof form, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
  };

  const addBook = async () => {
    if (!form.title.trim() || !form.resourceUrl.trim()) {
      Alert.alert('Livre incomplet', 'Le titre et le lien web du livre sont obligatoires.');
      return;
    }
    setSubmitting(true);
    try {
      const response = await apiService.addSchoolLibraryBook({
        title: form.title.trim(),
        author: form.author.trim() || undefined,
        description: form.description.trim() || undefined,
        language: form.language.trim() || undefined,
        resourceUrl: form.resourceUrl.trim(),
        coverUrl: form.coverUrl.trim() || undefined
      });
      if (!response.success) {
        Alert.alert('Bibliothèque', response.error || 'Impossible d’ajouter ce livre.');
        return;
      }
      setForm({ title: '', author: '', description: '', language: '', resourceUrl: '', coverUrl: '' });
      await loadLibrary(false);
    } catch (error) {
      console.error('Unable to add school library book', error);
      Alert.alert('Bibliothèque', 'Une erreur est survenue pendant l’ajout du livre.');
    } finally {
      setSubmitting(false);
    }
  };

  const requestAccess = async () => {
    setSubmitting(true);
    try {
      const response = await apiService.requestSchoolLibraryAccess();
      if (!response.success) {
        Alert.alert('Demande d’accès', response.error || 'Impossible d’envoyer la demande.');
        return;
      }
      setRequestStatus(response.data?.status || 'pending');
      Alert.alert('Demande envoyée', 'Le promoteur doit approuver votre accès à la Bibliothèque.');
    } catch (error) {
      console.error('Unable to request school library access', error);
      Alert.alert('Demande d’accès', 'Une erreur est survenue pendant l’envoi de la demande.');
    } finally {
      setSubmitting(false);
    }
  };

  const removeBook = (book: any) => {
    Alert.alert('Retirer le livre ?', `« ${book.title} » ne sera plus visible dans le catalogue.`, [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Retirer',
        style: 'destructive',
        onPress: async () => {
          const response = await apiService.deactivateSchoolLibraryBook(book.id);
          if (!response.success) {
            Alert.alert('Bibliothèque', response.error || 'Impossible de retirer ce livre.');
            return;
          }
          await loadLibrary(false);
        }
      }
    ]);
  };

  const openBook = async (url: string) => {
    try {
      await Linking.openURL(url);
    } catch (error) {
      console.error('Unable to open library resource', error);
      Alert.alert('Bibliothèque', 'Impossible d’ouvrir ce lien sur cet appareil.');
    }
  };

  const cardStyle = { backgroundColor: colors.surface, borderColor: colors.border };
  if (loading) {
    return <View style={[styles.centered, { backgroundColor: colors.background }]}>
      <ActivityIndicator size="large" color={colors.primary} />
    </View>;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour">
          <ArrowLeft size={24} color={colors.text.primary} />
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(18) }]}>Bibliothèque</Text>
        <BookOpen size={23} color={colors.primary} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <DashboardLiveBadge />
        {isPromoter ? (
          <>
            <Text style={{ color: colors.text.secondary, marginBottom: 15 }}>
              Ajoutez les ouvrages et liens autorisés par votre établissement.
            </Text>
            <View style={[styles.form, cardStyle]}>
              <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(16) }]}>Ajouter un livre</Text>
              {([
                ['title', 'Titre du livre *', 'Ex. Mathématiques, niveau 1'],
                ['author', 'Auteur', 'Nom de l’auteur'],
                ['description', 'Description', 'Résumé ou informations utiles'],
                ['language', 'Langue', 'Français'],
                ['resourceUrl', 'Lien du livre *', 'https://...'],
                ['coverUrl', 'Lien de la couverture (facultatif)', 'https://...']
              ] as const).map(([field, label, placeholder]) => (
                <View key={field}>
                  <Text style={[styles.label, { color: colors.text.secondary }]}>{label}</Text>
                  <TextInput
                    style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]}
                    placeholder={placeholder}
                    placeholderTextColor={colors.text.disabled}
                    value={form[field]}
                    onChangeText={(value) => updateForm(field, value)}
                    autoCapitalize={field.includes('Url') ? 'none' : 'sentences'}
                    multiline={field === 'description'}
                  />
                </View>
              ))}
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void addBook()}
                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
              >
                {submitting ? <ActivityIndicator color="#fff" /> : <><Plus size={18} color="#fff" /><Text style={styles.buttonText}>Ajouter au catalogue</Text></>}
              </TouchableOpacity>
            </View>
          </>
        ) : !accessGranted ? (
          <View style={[styles.accessCard, cardStyle]}>
            <BookOpen size={42} color={colors.primary} />
            <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(17), textAlign: 'center', marginTop: 14 }]}>
              Accès soumis à autorisation
            </Text>
            <Text style={{ color: colors.text.secondary, textAlign: 'center', lineHeight: 21, marginBottom: 16 }}>
              Envoyez une demande au promoteur. Les livres seront accessibles après son approbation.
            </Text>
            {requestStatus === 'pending' && (
              <Text style={{ color: colors.primary, fontWeight: '700', marginBottom: 12 }}>Demande en attente de validation.</Text>
            )}
            {requestStatus !== 'pending' && (
              <TouchableOpacity
                accessibilityRole="button"
                disabled={submitting}
                onPress={() => void requestAccess()}
                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
              >
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Demander l’accès</Text>}
              </TouchableOpacity>
            )}
            {requestStatus === 'rejected' && (
              <Text style={{ color: colors.danger, marginTop: 12 }}>La demande précédente a été refusée; vous pouvez en soumettre une nouvelle.</Text>
            )}
          </View>
        ) : null}

        {(isPromoter || accessGranted) && (
          <>
            <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(16), marginTop: 12 }]}>
              Catalogue ({books.length})
            </Text>
            {books.length === 0 ? (
              <View style={[styles.bookCard, cardStyle]}>
                <Text style={{ color: colors.text.secondary }}>Aucun livre disponible pour le moment.</Text>
              </View>
            ) : books.map((book) => (
              <View key={book.id} style={[styles.bookCard, cardStyle]}>
                <View style={styles.bookHeading}>
                  <BookOpen size={22} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.bookTitle, { color: colors.text.primary }]}>{book.title}</Text>
                    {!!book.author && <Text style={{ color: colors.text.secondary, marginTop: 3 }}>{book.author}</Text>}
                  </View>
                  {isPromoter && book.is_active && (
                    <TouchableOpacity onPress={() => removeBook(book)} accessibilityRole="button" accessibilityLabel={`Retirer ${book.title}`}>
                      <Trash2 size={19} color={colors.danger} />
                    </TouchableOpacity>
                  )}
                </View>
                {!!book.description && <Text style={{ color: colors.text.secondary, marginTop: 10, lineHeight: 20 }}>{book.description}</Text>}
                {!!book.language && <Text style={{ color: colors.text.secondary, marginTop: 7 }}>Langue : {book.language}</Text>}
                <TouchableOpacity onPress={() => void openBook(book.resource_url)} accessibilityRole="button" style={styles.openButton}>
                  <ExternalLink size={16} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: '700' }}>Ouvrir le livre ou la ressource</Text>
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
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 18, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontWeight: '800' },
  content: { padding: 18, paddingBottom: 36 },
  sectionTitle: { fontWeight: '800', marginBottom: 12 },
  form: { padding: 16, borderWidth: 1, borderRadius: 16, marginBottom: 20 },
  label: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
  input: { minHeight: 46, borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 12 },
  primaryButton: { minHeight: 46, paddingHorizontal: 16, borderRadius: 10, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8 },
  buttonText: { color: '#fff', fontWeight: '800' },
  accessCard: { alignItems: 'center', padding: 22, borderWidth: 1, borderRadius: 16, marginBottom: 20 },
  bookCard: { padding: 16, borderWidth: 1, borderRadius: 14, marginBottom: 12 },
  bookHeading: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  bookTitle: { fontSize: 15, fontWeight: '800' },
  openButton: { alignSelf: 'flex-start', marginTop: 13, flexDirection: 'row', alignItems: 'center', gap: 7 }
});
