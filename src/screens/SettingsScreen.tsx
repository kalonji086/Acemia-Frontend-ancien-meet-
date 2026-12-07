import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Switch,
  ScrollView,
  Image,
  Alert,
  ActivityIndicator,
  StatusBar,
  Modal,
  FlatList,
} from 'react-native';
import {
  Moon, Sun, Palette, Type, Languages, ArrowRightLeft,
  ArrowLeft, ChevronRight, ShieldCheck, FileText, HelpCircle,
  LogOut, CheckCircle, Check, X, ChevronDown, Bell, MapPin
} from 'lucide-react-native';
import apiService from '../services/api.service';
import { SOCKET_URL } from '../utils/constants';
import { useTheme, APP_COLORS } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useUser } from '../context/UserContext';
import { LanguageCode } from '../i18n/translations';
import { useFeedback } from '../components/FeedbackSystem';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import * as Location from 'expo-location';
import { AppState, Linking, Platform, useWindowDimensions } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import EditProfileScreen from './EditProfileScreen';
import SecurityPrivacyScreen from './SecurityPrivacyScreen';
import PrivacyPolicyScreen from './PrivacyPolicyScreen';
import HelpdeskScreen from './HelpdeskScreen';

export default function SettingsScreen({ navigation }: any) {
  const { isDark, colors, toggleTheme, setTheme, primaryColor, setPrimaryColor, fontSizeFactor, setFontSizeFactor, normalize } = useTheme();
  const { language, setLanguage, t, autoTranslate, setAutoTranslate } = useLanguage();
  const {
    user,
    setUser,
    locationSharingEnabled,
    setLocationSharingEnabled,
    loading: userLoading,
  } = useUser();
  const { showFeedbackModal, FeedbackModal } = useFeedback();
  const { width: screenWidth } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [langModalVisible, setLangModalVisible] = useState(false);
  const [colorModalVisible, setColorModalVisible] = useState(false);
  const [appearanceModalVisible, setAppearanceModalVisible] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('profile');
  const [notificationsEnabled, setNotificationsEnabled] = useState(Boolean(user?.push_token));
  const [notificationsLoading, setNotificationsLoading] = useState(false);
  const [locationSharingLoading, setLocationSharingLoading] = useState(false);
  const isTablet = screenWidth > 768;

  useEffect(() => {
    let active = true;
    const refreshNotificationStatus = async () => {
      if (Platform.OS === 'web' || !Device.isDevice) {
        setNotificationsEnabled(false);
        return;
      }

      try {
        const permission = await Notifications.getPermissionsAsync();
        if (active) {
          setNotificationsEnabled(permission.status === 'granted' && Boolean(user?.push_token));
        }
      } catch (error) {
        console.error('Unable to check push notification permission:', error);
        if (active) setNotificationsEnabled(Boolean(user?.push_token));
      }
    };

    void refreshNotificationStatus();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void refreshNotificationStatus();
    });

    return () => {
      active = false;
      subscription.remove();
    };
  }, [user?.id, user?.push_token]);

  const handlePushNotificationsChange = async (enabled: boolean) => {
    if (notificationsLoading) return;

    setNotificationsLoading(true);
    try {
      if (enabled) {
        if (Platform.OS === 'web' || !Device.isDevice) {
          Alert.alert(t('pushNotificationError'), t('pushNotificationsUnsupported'));
          return;
        }

        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: t('notifications'),
            importance: Notifications.AndroidImportance.HIGH,
            vibrationPattern: [0, 250, 250, 250],
            lightColor: '#673AB7',
          });
        }

        let permission = await Notifications.getPermissionsAsync();
        if (permission.status !== 'granted') {
          permission = await Notifications.requestPermissionsAsync();
        }
        if (permission.status !== 'granted') {
          if (!permission.canAskAgain) {
            Alert.alert(
              t('pushNotificationError'),
              t('pushPermissionDenied'),
              [
                { text: t('cancel'), style: 'cancel' },
                {
                  text: 'Paramètres',
                  onPress: async () => {
                    try {
                      await Linking.openSettings();
                    } catch (error) {
                      console.error('Unable to open notification settings:', error);
                      Alert.alert(t('pushNotificationError'), t('pushPermissionDenied'));
                    }
                  },
                },
              ]
            );
          } else {
            Alert.alert(t('pushNotificationError'), t('pushPermissionDenied'));
          }
          return;
        }

        const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
        if (!projectId) {
          throw new Error('EAS project ID is missing from the app configuration.');
        }

        const token = await Notifications.getExpoPushTokenAsync({ projectId });
        const response = await apiService.updatePushToken(token.data);
        if (!response.success) {
          throw new Error(response.error || t('pushNotificationError'));
        }

        await setUser({ ...user, push_token: token.data });
        setNotificationsEnabled(true);
      } else {
        const response = await apiService.updatePushToken(null);
        if (!response.success) {
          throw new Error(response.error || t('pushNotificationError'));
        }

        await setUser({ ...user, push_token: null });
        setNotificationsEnabled(false);
      }
    } catch (error: any) {
      console.error('Unable to update push notification settings:', error);
      Alert.alert(t('pushNotificationError'), error?.message || t('pushNotificationError'));
    } finally {
      setNotificationsLoading(false);
    }
  };

  const enableLocationSharing = async () => {
    if (locationSharingLoading) return;
    setLocationSharingLoading(true);
    try {
      let permission = await Location.getForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        permission = await Location.requestForegroundPermissionsAsync();
      }
      if (permission.status !== 'granted') {
        Alert.alert(
          'Autorisation GPS requise',
          'Le partage reste désactivé tant que vous n’autorisez pas la position pendant l’utilisation de l’application.'
        );
        return;
      }

      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const response = await apiService.updateLocationSharing(true, {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy,
      });
      if (!response.success) {
        throw new Error(response.error || 'Impossible d’activer le partage de position.');
      }
      setLocationSharingEnabled(true);
    } catch (error: any) {
      console.error('Unable to enable location sharing:', error);
      Alert.alert('Partage de position indisponible', error?.message || 'Réessayez plus tard.');
    } finally {
      setLocationSharingLoading(false);
    }
  };

  const handleLocationSharingChange = async (enabled: boolean) => {
    if (locationSharingLoading) return;
    if (enabled) {
      Alert.alert(
        'Partager ma position GPS',
        'L’administrateur principal, chargé de la sécurité, peut consulter votre position précise afin de contribuer à protéger votre compte contre les attaques. Le partage est actif uniquement pendant l’utilisation de l’application et vous pouvez le désactiver à tout moment.',
        [
          { text: t('cancel'), style: 'cancel' },
          { text: 'Continuer', onPress: () => void enableLocationSharing() },
        ]
      );
      return;
    }

    setLocationSharingLoading(true);
    try {
      const response = await apiService.updateLocationSharing(false);
      if (!response.success) {
        throw new Error(response.error || 'Impossible de désactiver le partage de position.');
      }
      setLocationSharingEnabled(false);
    } catch (error: any) {
      console.error('Unable to disable location sharing:', error);
      Alert.alert('Modification impossible', error?.message || 'Réessayez plus tard.');
    } finally {
      setLocationSharingLoading(false);
    }
  };

  const notifyChange = async (message: string) => {
    console.log('Setting changed:', message);
  };

  const getFullUrl = (url: string) => {
    if (!url || url === 'null') return null;
    if (url.startsWith('http') || url.startsWith('file://') || url.startsWith('content://')) return url;

    const baseUrl = SOCKET_URL.endsWith('/') ? SOCKET_URL.slice(0, -1) : SOCKET_URL;
    const path = url.startsWith('/') ? url : `/${url}`;

    return `${baseUrl}${path}`;
  };

  const handleLogout = async () => {
    Alert.alert(
      t('logout'),
      t('logoutConfirm'),
      [
        { text: t('cancel'), style: "cancel" },
        {
          text: t('logout'),
          style: "destructive",
          onPress: async () => {
            await apiService.logout();
            await setUser(null);
            navigation.reset({ index: 0, routes: [{ name: 'Login' }] });
          }
        }
      ]
    );
  };

  const adjustFontSize = (increment: boolean) => {
    const newFactor = increment ? fontSizeFactor + 0.1 : fontSizeFactor - 0.1;
    if (newFactor >= 0.8 && newFactor <= 1.5) {
      setFontSizeFactor(parseFloat(newFactor.toFixed(1)));
      notifyChange("Taille du texte mise à jour !");
    }
  };

  const handleColorChange = (colorId: string) => {
    setPrimaryColor(colorId);
    setColorModalVisible(false);
    notifyChange("Couleur du thème modifiée !");
  };

  const languages = [
    { code: 'fr', name: 'Français', flag: '🇫🇷' },
    { code: 'en', name: 'English', flag: '🇺🇸' },
    { code: 'es', name: 'Español', flag: '🇪🇸' },
    { code: 'de', name: 'Deutsch', flag: '🇩🇪' },
  ];

  const dynamicStyles = createStyles(colors, normalize, fontSizeFactor);

  if (userLoading) {
    return (
      <SafeAreaView edges={['top', 'right', 'bottom', 'left']} style={dynamicStyles.centered}>
        <ActivityIndicator size="large" color={colors.primary} />
      </SafeAreaView>
    );
  }

  const renderDetailPane = () => {
    switch (selectedCategory) {
      case 'profile':
        return <EditProfileScreen navigation={navigation} isComponent={true} />;
      case 'security':
        return <SecurityPrivacyScreen navigation={navigation} isComponent={true} />;
      case 'privacy':
        return <PrivacyPolicyScreen navigation={navigation} isComponent={true} />;
      case 'appearance':
        return renderAppearanceSettings();
      case 'helpdesk':
        return <HelpdeskScreen navigation={navigation} isComponent={true} />;
      default:
        return <EditProfileScreen navigation={navigation} isComponent={true} />;
    }
  };

  const renderAppearanceSettings = () => (
    <View style={{ padding: 20 }}>
      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>{t('appearance')}</Text>
        <View style={dynamicStyles.menuItem}>
          {isDark ? <Moon size={22} color={colors.primary} /> : <Sun size={22} color={colors.primary} />}
          <Text style={dynamicStyles.menuText}>{t('darkMode')}</Text>
          <Switch
            value={isDark}
            onValueChange={toggleTheme}
            trackColor={{ false: colors.border, true: colors.primaryLight }}
            thumbColor={isDark ? colors.primary : '#f4f3f4'}
          />
        </View>

        <TouchableOpacity
          style={dynamicStyles.menuItem}
          onPress={() => {
            setAppearanceModalVisible(false);
            setColorModalVisible(true);
          }}
        >
          <Palette size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>Couleur de l'application</Text>
          <View style={[dynamicStyles.colorPreview, { backgroundColor: colors.primary }]} />
        </TouchableOpacity>

        <View style={[dynamicStyles.menuItem, { flexDirection: 'column', alignItems: 'flex-start' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 10 }}>
            <Type size={22} color={colors.primary} />
            <Text style={dynamicStyles.menuText}>Taille du texte</Text>
          </View>
          <View style={dynamicStyles.fontSizeContainer}>
            <TouchableOpacity
              style={[dynamicStyles.fontBtn, fontSizeFactor <= 0.8 && dynamicStyles.fontBtnDisabled]}
              onPress={() => adjustFontSize(false)}
              disabled={fontSizeFactor <= 0.8}
            >
              <Text style={{ fontSize: 24, color: colors.primary }}>-</Text>
            </TouchableOpacity>

            <View style={dynamicStyles.fontSizePreview}>
              <Text style={{ fontSize: normalize(16), color: colors.text.primary, fontWeight: 'bold' }}>
                {Math.round(fontSizeFactor * 100)}%
              </Text>
            </View>

            <TouchableOpacity
              style={[dynamicStyles.fontBtn, fontSizeFactor >= 1.5 && dynamicStyles.fontBtnDisabled]}
              onPress={() => adjustFontSize(true)}
              disabled={fontSizeFactor >= 1.5}
            >
              <Text style={{ fontSize: 24, color: colors.primary }}>+</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>{t('translation')}</Text>
        <TouchableOpacity
          style={dynamicStyles.menuItem}
          onPress={() => setLangModalVisible(true)}
        >
          <Languages size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>{t('preferredLanguage')}</Text>
          <Text style={dynamicStyles.valueText}>
            {languages.find(l => l.code === language)?.name}
          </Text>
          <ChevronDown size={20} color={colors.text.disabled} />
        </TouchableOpacity>

        <View style={dynamicStyles.menuItem}>
          <ArrowRightLeft size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>{t('autoTranslate')}</Text>
          <Switch
            value={autoTranslate}
            onValueChange={setAutoTranslate}
            trackColor={{ false: colors.border, true: colors.primaryLight }}
            thumbColor={autoTranslate ? colors.primary : '#f4f3f4'}
          />
        </View>
      </View>
    </View>
  );

  const renderMasterPane = () => (
    <View style={{ flex: 1 }}>
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }} showsVerticalScrollIndicator={false}>
      <View style={dynamicStyles.header}>
        {!isTablet && (
          <TouchableOpacity onPress={() => navigation.goBack()} style={dynamicStyles.backButton}>
            <ArrowLeft size={24} color={colors.primary} />
          </TouchableOpacity>
        )}
        <Text style={dynamicStyles.headerTitle}>{t('settings')}</Text>
      </View>

      <TouchableOpacity
        style={[
          dynamicStyles.profileSection,
          isTablet && selectedCategory === 'profile' && { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }
        ]}
        onPress={() => isTablet ? setSelectedCategory('profile') : navigation.navigate('EditProfile')}
      >
        <Image
          source={{ uri: getFullUrl(user?.avatar) || `https://ui-avatars.com/api/?name=${user?.name || 'User'}&background=random` }}
          style={dynamicStyles.profileImage}
        />
        <View style={dynamicStyles.profileInfo}>
          <Text style={dynamicStyles.profileName}>{user?.name || 'Utilisateur'}</Text>
          <Text style={dynamicStyles.profileEmail}>{user?.email || 'N/A'}</Text>
        </View>
        {!isTablet && <ChevronRight size={24} color={colors.text.disabled} />}
      </TouchableOpacity>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>{t('account')}</Text>
        <TouchableOpacity
          style={[
            dynamicStyles.menuItem,
            isTablet && selectedCategory === 'security' && { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }
          ]}
          onPress={() => isTablet ? setSelectedCategory('security') : navigation.navigate('SecurityPrivacy')}
        >
          <ShieldCheck size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>{t('security')}</Text>
          <ChevronRight size={20} color={colors.text.disabled} />
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            dynamicStyles.menuItem,
            isTablet && selectedCategory === 'privacy' && { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }
          ]}
          onPress={() => isTablet ? setSelectedCategory('privacy') : navigation.navigate('PrivacyPolicy')}
        >
          <FileText size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>{t('privacyPolicy')}</Text>
          <ChevronRight size={20} color={colors.text.disabled} />
        </TouchableOpacity>

        <TouchableOpacity
          style={dynamicStyles.menuItem}
          onPress={() => navigation.navigate('TermsOfService')}
        >
          <FileText size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>Conditions d'Utilisation</Text>
          <ChevronRight size={20} color={colors.text.disabled} />
        </TouchableOpacity>
      </View>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>{t('notifications')}</Text>
        <View style={[dynamicStyles.menuItem, dynamicStyles.notificationRow]}>
          <Bell size={22} color={colors.primary} />
          <View style={dynamicStyles.notificationText}>
            <Text style={dynamicStyles.menuText}>{t('pushNotifications')}</Text>
            <Text style={dynamicStyles.notificationDescription}>
              {Platform.OS === 'web'
                ? t('pushNotificationsUnsupported')
                : notificationsEnabled
                  ? 'Activées sur cet appareil.'
                  : t('pushNotificationsDescription')}
            </Text>
          </View>
          {notificationsLoading
            ? <ActivityIndicator size="small" color={colors.primary} />
            : (
              <TouchableOpacity
                accessibilityRole="switch"
                accessibilityLabel={t('pushNotifications')}
                accessibilityState={{ checked: notificationsEnabled, disabled: notificationsLoading }}
                onPress={() => void handlePushNotificationsChange(!notificationsEnabled)}
                style={[
                  dynamicStyles.notificationToggle,
                  { backgroundColor: notificationsEnabled ? colors.primary : colors.background, borderColor: colors.primary },
                ]}
              >
                <Text style={{ color: notificationsEnabled ? '#fff' : colors.primary, fontWeight: '800', fontSize: normalize(12) }}>
                  {notificationsEnabled ? 'Activées' : 'Activer'}
                </Text>
              </TouchableOpacity>
            )}
        </View>
        {user?.is_global_admin && (
          <>
            <TouchableOpacity
              style={dynamicStyles.menuItem}
              onPress={() => navigation.navigate('AdminNotifications')}
            >
              <Bell size={22} color={colors.primary} />
              <Text style={dynamicStyles.menuText}>Boîte de réception Admin</Text>
              <ChevronRight size={20} color={colors.text.disabled} />
            </TouchableOpacity>
            <TouchableOpacity
              style={dynamicStyles.menuItem}
              onPress={() => navigation.navigate('SchoolAdminTerminations')}
            >
              <ShieldCheck size={22} color={colors.primary} />
              <Text style={dynamicStyles.menuText}>Suppressions différées scolaires</Text>
              <ChevronRight size={20} color={colors.text.disabled} />
            </TouchableOpacity>
          </>
        )}
      </View>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>Géolocalisation et sécurité</Text>
        <View style={[dynamicStyles.menuItem, dynamicStyles.notificationRow]}>
          <MapPin size={22} color={colors.primary} />
          <View style={dynamicStyles.notificationText}>
            <Text style={dynamicStyles.menuText}>Partager ma position GPS</Text>
            <Text style={dynamicStyles.notificationDescription}>
              {locationSharingEnabled
                ? 'Partage activé uniquement lorsque l’application est au premier plan.'
                : 'Désactivé. L’activation demande votre accord et l’autorisation GPS.'}
            </Text>
          </View>
          {locationSharingLoading
            ? <ActivityIndicator size="small" color={colors.primary} />
            : (
              <Switch
                accessibilityRole="switch"
                accessibilityLabel="Partager ma position GPS"
                accessibilityState={{ checked: locationSharingEnabled, disabled: locationSharingLoading }}
                value={locationSharingEnabled}
                onValueChange={(enabled) => void handleLocationSharingChange(enabled)}
                disabled={locationSharingLoading}
                trackColor={{ false: colors.border, true: colors.primaryLight }}
                thumbColor={locationSharingEnabled ? colors.primary : '#f4f3f4'}
              />
            )}
        </View>
        <Text style={[dynamicStyles.notificationDescription, { paddingHorizontal: 16, paddingBottom: 8 }]}>
          L’IP de connexion, indépendamment de ce réglage, est accessible à l’administrateur principal pour la sécurité et anonymisée après 30 jours.
        </Text>
      </View>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>{t('appearance')}</Text>
        <TouchableOpacity
          style={[
            dynamicStyles.menuItem,
            isTablet && selectedCategory === 'appearance' && { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }
          ]}
          onPress={() => isTablet ? setSelectedCategory('appearance') : setAppearanceModalVisible(true)}
        >
          <Palette size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>Thème et Apparence</Text>
          <ChevronRight size={20} color={colors.text.disabled} />
        </TouchableOpacity>
      </View>

      <View style={dynamicStyles.section}>
        <Text style={dynamicStyles.sectionTitle}>Support & Aide</Text>
        <TouchableOpacity
          style={[
            dynamicStyles.menuItem,
            isTablet && selectedCategory === 'helpdesk' && { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)' }
          ]}
          onPress={() => isTablet ? setSelectedCategory('helpdesk') : navigation.navigate('Helpdesk')}
        >
          <HelpCircle size={22} color={colors.primary} />
          <Text style={dynamicStyles.menuText}>Centre d'aide</Text>
          <ChevronRight size={20} color={colors.text.disabled} />
        </TouchableOpacity>
      </View>

    </ScrollView>
    <View style={[dynamicStyles.logoutFooter, { paddingBottom: Math.max(insets.bottom, 12) }]}>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('logout')}
        style={dynamicStyles.logoutButton}
        onPress={handleLogout}
      >
        <LogOut size={22} color={colors.danger} />
        <Text style={dynamicStyles.logoutText}>{t('logout')}</Text>
      </TouchableOpacity>
    </View>
    </View>
  );

  if (isTablet) {
    return (
      <SafeAreaView
        edges={['top', 'left', 'right']}
        style={[dynamicStyles.container, { flexDirection: 'row' }]}
      >
        <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={colors.surface} />
        <View style={{ width: 350, flex: 1, borderRightWidth: 1, borderRightColor: colors.divider }}>
          {renderMasterPane()}
        </View>
        <View style={{ flex: 1 }}>
          {renderDetailPane()}
        </View>

        {/* Modals for Tablet */}
        <Modal visible={langModalVisible} transparent animationType="slide" onRequestClose={() => setLangModalVisible(false)}>
          <View style={dynamicStyles.modalOverlay}>
            <View style={dynamicStyles.modalContent}>
              <Text style={dynamicStyles.modalTitle}>{t('preferredLanguage')}</Text>
              <FlatList
                data={languages}
                keyExtractor={(item) => item.code}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={[dynamicStyles.langItem, language === item.code && dynamicStyles.selectedLangItem]}
                    onPress={() => { setLanguage(item.code as LanguageCode); setLangModalVisible(false); notifyChange("Langue modifiée !"); }}
                  >
                    <Text style={dynamicStyles.langFlag}>{item.flag}</Text>
                    <Text style={[dynamicStyles.langName, language === item.code && dynamicStyles.selectedLangText]}>{item.name}</Text>
                    {language === item.code && <CheckCircle size={24} color={colors.primary} />}
                  </TouchableOpacity>
                )}
              />
              <TouchableOpacity style={dynamicStyles.closeBtn} onPress={() => setLangModalVisible(false)}><Text style={dynamicStyles.closeBtnText}>{t('cancel')}</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>

        <Modal visible={colorModalVisible} transparent animationType="slide" onRequestClose={() => setColorModalVisible(false)}>
          <View style={dynamicStyles.modalOverlay}>
            <View style={dynamicStyles.modalContent}>
              <Text style={dynamicStyles.modalTitle}>Couleur du thème</Text>
              <View style={dynamicStyles.colorGrid}>
                {APP_COLORS.map((color) => (
                  <TouchableOpacity
                    key={color.id}
                    style={[dynamicStyles.colorItem, { backgroundColor: color.main }, primaryColor === color.id && dynamicStyles.selectedColorItem]}
                    onPress={() => handleColorChange(color.id)}
                  >
                    {primaryColor === color.id && <Check size={24} color="#fff" />}
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity style={dynamicStyles.closeBtn} onPress={() => setColorModalVisible(false)}><Text style={dynamicStyles.closeBtnText}>{t('cancel')}</Text></TouchableOpacity>
            </View>
          </View>
        </Modal>

        <FeedbackModal />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={dynamicStyles.container}>
      <StatusBar barStyle={isDark ? "light-content" : "dark-content"} backgroundColor={colors.surface} />
      {renderMasterPane()}
      <FeedbackModal />

      {/* Modals for Phone */}
      <Modal visible={langModalVisible} transparent animationType="slide" onRequestClose={() => setLangModalVisible(false)}>
        <View style={dynamicStyles.modalOverlay}>
          <View style={dynamicStyles.modalContent}>
            <Text style={dynamicStyles.modalTitle}>{t('preferredLanguage')}</Text>
            <FlatList
              data={languages}
              keyExtractor={(item) => item.code}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[dynamicStyles.langItem, language === item.code && dynamicStyles.selectedLangItem]}
                  onPress={() => { setLanguage(item.code as LanguageCode); setLangModalVisible(false); notifyChange("Langue modifiée !"); }}
                >
                  <Text style={dynamicStyles.langFlag}>{item.flag}</Text>
                  <Text style={[dynamicStyles.langName, language === item.code && dynamicStyles.selectedLangText]}>{item.name}</Text>
                  {language === item.code && <CheckCircle size={24} color={colors.primary} />}
                </TouchableOpacity>
              )}
            />
            <TouchableOpacity style={dynamicStyles.closeBtn} onPress={() => setLangModalVisible(false)}><Text style={dynamicStyles.closeBtnText}>{t('cancel')}</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      <Modal visible={colorModalVisible} transparent animationType="slide" onRequestClose={() => setColorModalVisible(false)}>
        <View style={dynamicStyles.modalOverlay}>
          <View style={dynamicStyles.modalContent}>
            <Text style={dynamicStyles.modalTitle}>Couleur du thème</Text>
            <View style={dynamicStyles.colorGrid}>
              {APP_COLORS.map((color) => (
                <TouchableOpacity
                  key={color.id}
                  style={[dynamicStyles.colorItem, { backgroundColor: color.main }, primaryColor === color.id && dynamicStyles.selectedColorItem]}
                  onPress={() => handleColorChange(color.id)}
                >
                  {primaryColor === color.id && <Check size={24} color="#fff" />}
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={dynamicStyles.closeBtn} onPress={() => setColorModalVisible(false)}><Text style={dynamicStyles.closeBtnText}>{t('cancel')}</Text></TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal Apparence sur Phone */}
      <Modal visible={appearanceModalVisible} transparent animationType="slide" onRequestClose={() => setAppearanceModalVisible(false)}>
        <View style={dynamicStyles.modalOverlay}>
          <View style={[dynamicStyles.modalContent, { maxHeight: '90%' }]}>
            <View style={{ padding: 20 }}>
              <Text style={dynamicStyles.modalTitle}>{t('appearance')}</Text>
              <TouchableOpacity onPress={() => setAppearanceModalVisible(false)}>
                <X size={24} color={colors.text.primary} />
              </TouchableOpacity>
            </View>
            <ScrollView showsVerticalScrollIndicator={false}>
              {renderAppearanceSettings()}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const createStyles = (colors: any, normalize: any, factor: number) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', padding: 20, backgroundColor: colors.surface, borderBottomWidth: 1, borderBottomColor: colors.border },
  backButton: { marginRight: 20 },
  headerTitle: { fontSize: normalize(20, factor), fontWeight: 'bold', color: colors.text.primary },
  profileSection: { flexDirection: 'row', alignItems: 'center', padding: 20, backgroundColor: colors.surface, marginTop: 10, elevation: 1 },
  profileImage: { width: normalize(60, factor), height: normalize(60, factor), borderRadius: normalize(30, factor) },
  profileInfo: { flex: 1, marginLeft: 15 },
  profileName: { fontSize: normalize(18, factor), fontWeight: 'bold', color: colors.text.primary },
  profileEmail: { fontSize: normalize(13, factor), color: colors.text.secondary },
  profileStatus: { fontSize: normalize(12, factor), color: colors.primary, marginTop: 2 },
  section: { marginTop: 20, backgroundColor: colors.surface, paddingHorizontal: 20, elevation: 1 },
  sectionTitle: { fontSize: normalize(13, factor), fontWeight: 'bold', color: colors.primary, marginTop: 15, marginBottom: 10, textTransform: 'uppercase' },
  menuItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 15, borderBottomWidth: 1, borderBottomColor: colors.divider },
  menuText: { flex: 1, fontSize: normalize(15, factor), color: colors.text.primary, marginLeft: 15 },
  notificationText: { flex: 1, minWidth: 0 },
  notificationDescription: { fontSize: normalize(12, factor), color: colors.text.secondary, marginLeft: 15, marginTop: 3 },
  notificationRow: { gap: 10 },
  notificationToggle: { minWidth: 78, minHeight: 40, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderRadius: 12 },
  valueText: { fontSize: normalize(14, factor), color: colors.text.secondary, marginRight: 10 },
  colorPreview: { width: 24, height: 24, borderRadius: 12, marginRight: 10 },
  fontSizeContainer: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  fontBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.background, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  fontBtnDisabled: { opacity: 0.3 },
  fontSizePreview: { flex: 1, alignItems: 'center' },
  logoutFooter: { paddingHorizontal: 20, paddingTop: 10, backgroundColor: colors.background, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  logoutButton: { minHeight: 52, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, padding: 15, elevation: 1 },
  logoutText: { fontSize: normalize(16, factor), color: colors.danger, fontWeight: 'bold', marginLeft: 10 },
  footer: { alignItems: 'center', padding: 30 },
  version: { fontSize: normalize(12, factor), color: colors.text.disabled },
  copyright: { fontSize: normalize(10, factor), color: colors.text.disabled, marginTop: 5 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalContent: { backgroundColor: colors.surface, borderTopLeftRadius: 25, borderTopRightRadius: 25, padding: 20, maxHeight: '70%' },
  modalTitle: { fontSize: normalize(18, factor), fontWeight: 'bold', color: colors.text.primary, marginBottom: 20, textAlign: 'center' },
  langItem: { flexDirection: 'row', alignItems: 'center', padding: 15, borderRadius: 12, marginBottom: 10 },
  selectedLangItem: { backgroundColor: colors.primaryLight + '20' },
  langFlag: { fontSize: normalize(24, factor), marginRight: 15 },
  langName: { flex: 1, fontSize: normalize(16, factor), color: colors.text.primary },
  selectedLangText: { fontWeight: 'bold', color: colors.primary },
  colorGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginBottom: 20 },
  colorItem: { width: 50, height: 50, borderRadius: 25, margin: 10, justifyContent: 'center', alignItems: 'center' },
  selectedColorItem: { borderWidth: 3, borderColor: '#fff' },
  closeBtn: { marginTop: 10, padding: 15, alignItems: 'center' },
  closeBtnText: { fontSize: normalize(16, factor), color: colors.primary, fontWeight: 'bold' }
});
