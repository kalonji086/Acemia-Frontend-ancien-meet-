import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowLeft, Bell, Calendar, Check, ChevronRight, FileText, ImagePlus,
  Mic, Paperclip, Play, RefreshCw, Send, Shield, Users, X
} from 'lucide-react-native';
import type { LucideIcon } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Audio, ResizeMode, Video } from 'expo-av';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import socketService from '../services/socket.service';
import SchoolDatePicker from '../components/SchoolDatePicker';
import SchoolSelectPicker from '../components/SchoolSelectPicker';

type Section = 'announcements' | 'meetings' | 'groups' | 'regulation' | 'transfers';

const SECTION_INFO: Array<{ key: Section; label: string; icon: LucideIcon }> = [
  { key: 'announcements', label: 'Annonces', icon: Bell },
  { key: 'meetings', label: 'Réunions', icon: Calendar },
  { key: 'groups', label: 'Groupes', icon: Users },
  { key: 'regulation', label: 'Règlement', icon: FileText },
  { key: 'transfers', label: 'Transferts', icon: ChevronRight }
];
const TIME_OPTIONS = Array.from({ length: 48 }, (_, index) => {
  const hours = String(Math.floor(index / 2)).padStart(2, '0');
  const minutes = index % 2 ? '30' : '00';
  return { label: `${hours}:${minutes}`, value: `${hours}:${minutes}` };
});

const AUDIENCE_OPTIONS = [
  { label: 'Toute l’école', value: 'all' },
  { label: 'Parents', value: 'parents' },
  { label: 'Élèves', value: 'students' },
  { label: 'Personnel', value: 'staff' },
  { label: 'Une classe', value: 'class' }
];

const formatDate = (value?: string) => {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
};

export default function SchoolCommunityScreen({ route, navigation }: any) {
  const { colors, normalize } = useTheme();
  const audience = route.params?.audience;
  const schoolRole = route.params?.schoolRole;
  const isPromoter = !audience && !schoolRole;
  const useSchoolSession = !isPromoter;
  const modules: string[] | null = route.params?.modules || null;
  const modulesCustomized = Boolean(route.params?.modulesCustomized);
  const sectionFromRoute = route.params?.section as Section | undefined;
  const [section, setSection] = useState<Section>(sectionFromRoute || 'announcements');
  const [data, setData] = useState<any>(null);
  const [transfers, setTransfers] = useState<any[]>([]);
  const [transferOptions, setTransferOptions] = useState<any>({ schools: [], students: [], staff: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [activeGroup, setActiveGroup] = useState<any>(null);
  const [messages, setMessages] = useState<any[]>([]);
  const [messageText, setMessageText] = useState('');
  const [replyTo, setReplyTo] = useState<any>(null);
  const [typing, setTyping] = useState(false);
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementBody, setAnnouncementBody] = useState('');
  const [announcementAudience, setAnnouncementAudience] = useState('all');
  const [announcementClassId, setAnnouncementClassId] = useState('');
  const [meetingTitle, setMeetingTitle] = useState('');
  const [meetingDescription, setMeetingDescription] = useState('');
  const [meetingLocation, setMeetingLocation] = useState('');
  const [meetingAudience, setMeetingAudience] = useState('all');
  const [meetingClassId, setMeetingClassId] = useState('');
  const [meetingDate, setMeetingDate] = useState('');
  const [meetingEndDate, setMeetingEndDate] = useState('');
  const [meetingStartTime, setMeetingStartTime] = useState('09:00');
  const [meetingEndTime, setMeetingEndTime] = useState('10:00');
  const [regulationTitle, setRegulationTitle] = useState('');
  const [regulationContent, setRegulationContent] = useState('');
  const [entityType, setEntityType] = useState<'student' | 'staff'>('student');
  const [entityId, setEntityId] = useState('');
  const [destinationSchoolId, setDestinationSchoolId] = useState('');
  const [destinationClasses, setDestinationClasses] = useState<any[]>([]);
  const [targetClassId, setTargetClassId] = useState('');
  const [transferReason, setTransferReason] = useState('');
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const currentGroupId = activeGroup?.id ? String(activeGroup.id) : '';

  useEffect(() => {
    if (sectionFromRoute) setSection(sectionFromRoute);
  }, [sectionFromRoute]);

  const canAccessModule = useCallback((module: string) => (
    !modulesCustomized || Boolean(modules?.includes(module))
  ), [modules, modulesCustomized]);

  const canUseTransfers = isPromoter || (
    ['directeur', 'prefet'].includes(String(schoolRole || '').toLowerCase()) &&
    canAccessModule('transfers')
  );
  const visibleSections = useMemo(() => SECTION_INFO.filter((item) => {
    if (item.key === 'transfers' && !canUseTransfers) return false;
    if (isPromoter || audience || item.key === 'regulation') return true;
    const moduleBySection: Partial<Record<Section, string>> = {
      announcements: 'announcements',
      meetings: 'meetings',
      groups: 'school-groups',
      transfers: 'transfers'
    };
    const moduleName = moduleBySection[item.key];
    return !moduleName || canAccessModule(moduleName);
  }), [audience, canAccessModule, canUseTransfers, isPromoter]);

  const refresh = useCallback(async (showErrors = true) => {
    const response = await apiService.getSchoolCommunity(useSchoolSession);
    if (!response.success) {
      if (showErrors) Alert.alert('Vie scolaire', response.error || 'Impossible de charger les informations.');
      return;
    }
    const nextData = response.data || {};
    setData(nextData);
    setRegulationTitle(nextData.regulation?.title || '');
    setRegulationContent(nextData.regulation?.content || '');

    if (section === 'transfers' && canUseTransfers) {
      const [requestResponse, optionsResponse] = await Promise.all([
        apiService.getSchoolTransferRequests(useSchoolSession),
        apiService.getSchoolTransferOptions(useSchoolSession)
      ]);
      if (requestResponse.success) setTransfers(Array.isArray(requestResponse.data) ? requestResponse.data : []);
      else if (showErrors) Alert.alert('Transferts', requestResponse.error || 'Impossible de charger les transferts.');
      if (optionsResponse.success) setTransferOptions(optionsResponse.data || { schools: [], students: [], staff: [] });
      else if (showErrors) Alert.alert('Transferts', optionsResponse.error || 'Impossible de charger les profils transférables.');
    }
  }, [canUseTransfers, section, useSchoolSession]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    refresh().catch((error) => {
      console.error('Unable to load school community', error);
      if (active) Alert.alert('Vie scolaire', 'Impossible de charger les informations.');
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, [refresh]);

  useEffect(() => {
    if (!currentGroupId) return;
    let active = true;
    const loadMessages = async () => {
      const response = await apiService.getSchoolGroupMessages(currentGroupId, useSchoolSession);
      if (!active) return;
      if (!response.success) {
        Alert.alert('Groupe de classe', response.error || 'Impossible de charger les messages.');
        return;
      }
      setMessages(response.data?.messages || []);
      const readResponse = await apiService.markSchoolGroupRead(currentGroupId, useSchoolSession);
      if (!readResponse.success) console.warn('Unable to mark school group as read', readResponse.error);
      else void refresh(false);
    };
    void loadMessages();
    socketService.joinSchoolGroup(currentGroupId);
    return () => {
      active = false;
      socketService.leaveSchoolGroup(currentGroupId);
    };
  }, [currentGroupId, refresh, useSchoolSession]);

  useEffect(() => {
    const onContentUpdated = (event: any) => {
      if (event?.type === 'group_message' && String(event.groupId) === currentGroupId) {
        void apiService.getSchoolGroupMessages(currentGroupId, useSchoolSession).then((response) => {
          if (response.success) setMessages(response.data?.messages || []);
        });
      } else {
        void refresh(false).catch((error) => console.warn('School community refresh failed', error));
      }
    };
    const onGroupMessage = (event: any) => {
      if (String(event?.groupId) !== currentGroupId || !event.message) return;
      setMessages((current) => current.some((message) => String(message.id) === String(event.message.id))
        ? current
        : [...current, event.message]);
      void apiService.markSchoolGroupRead(currentGroupId, useSchoolSession).then((response) => {
        if (response.success) void refresh(false);
      });
    };
    const onGroupReaction = (event: any) => {
      if (String(event?.groupId) !== currentGroupId) return;
      void apiService.getSchoolGroupMessages(currentGroupId, useSchoolSession).then((response) => {
        if (response.success) setMessages(response.data?.messages || []);
      });
    };
    const onTransferUpdated = () => {
      void refresh(false).catch((error) => console.warn('Transfer refresh failed', error));
    };
    const onTyping = (event: any) => {
      if (String(event?.groupId) === currentGroupId) setTyping(Boolean(event.active));
    };
    socketService.on('school:content_updated', onContentUpdated);
    socketService.on('school:group_message', onGroupMessage);
    socketService.on('school:group_reaction', onGroupReaction);
    socketService.on('school:transfer_updated', onTransferUpdated);
    socketService.on('school:typing', onTyping);
    return () => {
      socketService.off('school:content_updated', onContentUpdated);
      socketService.off('school:group_message', onGroupMessage);
      socketService.off('school:group_reaction', onGroupReaction);
      socketService.off('school:transfer_updated', onTransferUpdated);
      socketService.off('school:typing', onTyping);
    };
  }, [currentGroupId, refresh, useSchoolSession]);

  useEffect(() => () => {
    if (recordingRef.current) {
      void recordingRef.current.stopAndUnloadAsync().catch((error) => console.warn('Unable to stop school recording', error));
    }
    if (soundRef.current) void soundRef.current.unloadAsync();
  }, []);

  const groups = data?.groups || [];
  const isStudent = data?.actor?.type === 'student' || audience === 'student';
  const isParent = data?.actor?.type === 'parent' || audience === 'parent';
  const classOptions = useMemo(() => {
    if (data?.classes?.length) {
      return data.classes.map((schoolClass: any) => ({
        value: String(schoolClass.id),
        label: schoolClass.name
      }));
    }
    const uniqueClasses = new Map<string, string>();
    groups.forEach((group: any) => {
      if (group.class_id) uniqueClasses.set(String(group.class_id), group.class_name || group.name);
    });
    return Array.from(uniqueClasses, ([value, label]) => ({ value, label }));
  }, [data?.classes, groups]);
  const canManageAnnouncements = Boolean(data?.canManageAnnouncements);
  const canManageMeetings = Boolean(data?.canManageMeetings);

  const chooseGroup = (group: any) => {
    setMessages([]);
    setActiveGroup(group);
    setReplyTo(null);
  };

  const createAnnouncement = async () => {
    if (!announcementTitle.trim() || !announcementBody.trim()) {
      Alert.alert('Annonce', 'Ajoutez un titre et le contenu de l’annonce.');
      return;
    }
    setBusy(true);
    const response = await apiService.createSchoolAnnouncement({
      title: announcementTitle.trim(),
      body: announcementBody.trim(),
      audience: announcementAudience,
      classId: announcementAudience === 'class' ? announcementClassId : undefined
    }, useSchoolSession);
    setBusy(false);
    if (!response.success) return Alert.alert('Annonce', response.error || 'Impossible de publier l’annonce.');
    setAnnouncementTitle('');
    setAnnouncementBody('');
    Alert.alert('Annonce publiée', 'Les personnes concernées la verront dans leur espace.');
    await refresh(false);
  };

  const createMeeting = async () => {
    if (!meetingTitle.trim() || !meetingDate || !meetingEndDate || !/^\d{2}:\d{2}$/.test(meetingStartTime) || !/^\d{2}:\d{2}$/.test(meetingEndTime)) {
      Alert.alert('Réunion', 'Renseignez le titre, les dates et les heures de début et de fin.');
      return;
    }
    const startsAt = new Date(`${meetingDate}T${meetingStartTime}:00`).toISOString();
    const endsAt = new Date(`${meetingEndDate}T${meetingEndTime}:00`).toISOString();
    if (new Date(endsAt) <= new Date(startsAt)) {
      Alert.alert('Réunion', 'La fin doit être postérieure au début.');
      return;
    }
    setBusy(true);
    const response = await apiService.createSchoolMeeting({
      title: meetingTitle.trim(),
      description: meetingDescription.trim() || undefined,
      location: meetingLocation.trim() || undefined,
      audience: meetingAudience,
      classId: meetingAudience === 'class' ? meetingClassId : undefined,
      startsAt,
      endsAt
    }, useSchoolSession);
    setBusy(false);
    if (!response.success) return Alert.alert('Réunion', response.error || 'Impossible de créer la réunion.');
    setMeetingTitle('');
    setMeetingDescription('');
    setMeetingLocation('');
    Alert.alert('Réunion créée', 'La réunion est visible par les profils concernés.');
    await refresh(false);
  };

  const saveRegulation = async () => {
    if (!regulationTitle.trim() || !regulationContent.trim()) {
      Alert.alert('Règlement intérieur', 'Le titre et le texte du règlement sont obligatoires.');
      return;
    }
    setBusy(true);
    const response = await apiService.saveSchoolRegulation({
      title: regulationTitle.trim(),
      content: regulationContent.trim()
    });
    setBusy(false);
    if (!response.success) return Alert.alert('Règlement intérieur', response.error || 'Impossible de publier le règlement.');
    Alert.alert('Règlement publié', 'La nouvelle version est accessible à tous les profils.');
    await refresh(false);
  };

  const markAnnouncementRead = async (item: any) => {
    const response = await apiService.markSchoolAnnouncementRead(String(item.id), useSchoolSession);
    if (!response.success) return Alert.alert('Annonce', response.error || 'Impossible de marquer cette annonce comme lue.');
    await refresh(false);
  };

  const markRegulationRead = async () => {
    const response = await apiService.markSchoolRegulationRead(useSchoolSession);
    if (!response.success) return Alert.alert('Règlement intérieur', response.error || 'Impossible de marquer le règlement comme lu.');
    await refresh(false);
  };

  const sendMessage = async (attachment?: { url: string; name: string; type: string }) => {
    if (!currentGroupId || (!messageText.trim() && !attachment)) return;
    const content = messageText.trim();
    setMessageText('');
    setReplyTo(null);
    const response = await apiService.sendSchoolGroupMessage(currentGroupId, {
      content: content || undefined,
      attachmentUrl: attachment?.url,
      attachmentName: attachment?.name,
      attachmentType: attachment?.type,
      replyToId: replyTo?.id
    }, useSchoolSession);
    if (!response.success) {
      setMessageText(content);
      Alert.alert('Message', response.error || 'Impossible d’envoyer le message.');
      return;
    }
    const sentMessage = response.data;
    if (sentMessage && !messages.some((message) => String(message.id) === String(sentMessage.id))) {
      setMessages((current) => [...current, sentMessage]);
    }
    socketService.sendSchoolTyping(currentGroupId, false);
  };

  const uploadAttachment = async (asset: any, defaultType: string) => {
    if (!currentGroupId) return;
    setBusy(true);
    const file = {
      uri: asset.uri,
      fileName: asset.fileName || asset.name || `school-${Date.now()}`,
      name: asset.name || asset.fileName,
      mimeType: asset.mimeType || (
        defaultType === 'image' ? 'image/jpeg'
          : defaultType === 'video' ? 'video/mp4'
            : defaultType === 'audio' ? 'audio/mp4'
              : 'application/octet-stream'
      ),
      type: asset.mimeType || (
        defaultType === 'image' ? 'image/jpeg'
          : defaultType === 'video' ? 'video/mp4'
            : defaultType === 'audio' ? 'audio/mp4'
              : 'application/octet-stream'
      )
    };
    const upload = await apiService.uploadSchoolCommunicationFile(file, useSchoolSession);
    setBusy(false);
    const fileUrl = upload.data?.fileUrl || upload.data?.url;
    if (!upload.success || !fileUrl) {
      Alert.alert('Pièce jointe', upload.error || 'Le téléversement a échoué.');
      return;
    }
    await sendMessage({
      url: fileUrl,
      name: upload.data?.fileName || file.fileName,
      type: upload.data?.attachmentType || defaultType
    });
  };

  const pickImage = async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Autorisation requise', 'Autorisez l’accès aux photos pour envoyer une image.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images', 'videos'],
      quality: 0.8
    });
    if (!result.canceled && result.assets?.[0]) {
      const asset = result.assets[0];
      await uploadAttachment(asset, asset.type === 'video' ? 'video' : 'image');
    }
  };

  const pickDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
    if (!result.canceled && result.assets?.[0]) await uploadAttachment(result.assets[0], 'document');
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Autorisation du microphone', 'Autorisez le microphone pour enregistrer un message vocal.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      const result = await Audio.Recording.createAsync(Audio.RecordingOptionsPresets.HIGH_QUALITY);
      recordingRef.current = result.recording;
      setRecording(result.recording);
    } catch (error) {
      console.error('Unable to start school voice recording', error);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch((modeError) => {
        console.error('Unable to reset audio mode after recording setup', modeError);
      });
      Alert.alert('Message vocal', 'Impossible de démarrer l’enregistrement.');
    }
  };

  const stopRecording = async () => {
    const activeRecording = recordingRef.current;
    if (!activeRecording) return;
    recordingRef.current = null;
    setRecording(null);
    try {
      await activeRecording.stopAndUnloadAsync();
      const uri = activeRecording.getURI();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      if (!uri) throw new Error('Le fichier audio est introuvable.');
      await uploadAttachment({
        uri,
        fileName: `message-vocal-${Date.now()}.m4a`,
        mimeType: 'audio/mp4'
      }, 'audio');
    } catch (error) {
      console.error('Unable to send school voice message', error);
      Alert.alert('Message vocal', 'Impossible d’envoyer le message vocal.');
    } finally {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    }
  };

  const playAudio = async (url: string) => {
    try {
      if (soundRef.current) {
        await soundRef.current.unloadAsync();
        soundRef.current = null;
      }
      const { sound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true });
      soundRef.current = sound;
    } catch (error) {
      console.error('Unable to play school audio message', error);
      Alert.alert('Message vocal', 'Impossible de lire ce message.');
    }
  };

  const toggleReaction = async (messageId: string, emoji: string) => {
    if (!currentGroupId) return;
    const response = await apiService.toggleSchoolGroupReaction(currentGroupId, messageId, emoji, useSchoolSession);
    if (!response.success) Alert.alert('Réaction', response.error || 'Impossible d’enregistrer la réaction.');
    else {
      const updated = response.data?.reactions;
      if (updated) setMessages((current) => current.map((message) => (
        String(message.id) === messageId ? { ...message, reactions: updated } : message
      )));
    }
  };

  const loadDestinationClasses = async (schoolId: string) => {
    setDestinationSchoolId(schoolId);
    setTargetClassId('');
    setDestinationClasses([]);
    if (!schoolId) return;
    const response = await apiService.getSchoolTransferDestinationClasses(schoolId, useSchoolSession);
    if (response.success) setDestinationClasses(response.data || []);
    else Alert.alert('Transfert', response.error || 'Impossible de charger les classes de destination.');
  };

  const submitTransfer = async () => {
    if (!entityId || !destinationSchoolId || !transferReason.trim()) {
      Alert.alert('Transfert', 'Choisissez le profil et l’école de destination, puis indiquez le motif.');
      return;
    }
    setBusy(true);
    const response = await apiService.createSchoolTransfer({
      entityType,
      entityId,
      destinationSchoolId,
      targetClassId: entityType === 'student' ? targetClassId || undefined : undefined,
      reason: transferReason.trim()
    });
    setBusy(false);
    if (!response.success) return Alert.alert('Transfert', response.error || 'Impossible d’envoyer la demande.');
    setEntityId('');
    setDestinationSchoolId('');
    setDestinationClasses([]);
    setTargetClassId('');
    setTransferReason('');
    Alert.alert('Demande envoyée', 'Le promoteur de votre école doit approuver ce transfert.');
    await refresh(false);
  };

  const reviewTransfer = async (id: string, decision: 'approved' | 'rejected') => {
    const response = await apiService.reviewSchoolTransfer(id, decision);
    if (!response.success) return Alert.alert('Transfert', response.error || 'Impossible de traiter la demande.');
    const codes = response.data?.parentAccessCodes || [];
    const codeMessage = codes.length
      ? `\nCode(s) Parent de l’école d’arrivée : ${codes.map((item: any) => `${item.parentName || 'Parent'} : ${item.generatedCode}`).join(', ')}`
      : '';
    Alert.alert(
      decision === 'approved' ? 'Transfert approuvé' : 'Transfert refusé',
      `${response.data?.review_message || 'La demande a été traitée.'}${codeMessage}`
    );
    await refresh(false);
  };

  const renderCard = (children: React.ReactNode, extraStyle: any = {}, key?: string) => (
    <View key={key} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }, extraStyle]}>
      {children}
    </View>
  );

  const renderField = (label: string, value: string, onChangeText: (text: string) => void, placeholder: string, multiline = false) => (
    <View style={styles.field}>
      <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.text.disabled}
        multiline={multiline}
        textAlignVertical={multiline ? 'top' : 'center'}
        style={[
          styles.input,
          { color: colors.text.primary, backgroundColor: colors.background, borderColor: colors.border },
          multiline && styles.multiline
        ]}
      />
    </View>
  );

  const renderAudiencePickers = (
    value: string,
    onChange: (value: string) => void,
    classId = announcementClassId,
    onClassChange = setAnnouncementClassId
  ) => (
    <>
      <SchoolSelectPicker label="Destinataires" value={value} options={AUDIENCE_OPTIONS} onChange={onChange} />
      {value === 'class' && (
        <SchoolSelectPicker
          label="Classe"
          value={classId}
          options={classOptions}
          onChange={onClassChange}
          placeholder="Choisir la classe"
        />
      )}
    </>
  );

  const renderAnnouncements = () => (
    <>
      {canManageAnnouncements && renderCard(
        <>
          <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Publier une annonce</Text>
          {renderField('Titre', announcementTitle, setAnnouncementTitle, 'Ex. Réunion des parents')}
          {renderAudiencePickers(announcementAudience, setAnnouncementAudience)}
          {renderField('Message', announcementBody, setAnnouncementBody, 'Écrivez les informations à communiquer…', true)}
          <ActionButton label="Publier l’annonce" loading={busy} onPress={createAnnouncement} />
        </>
      )}
      {(data?.announcements || []).map((item: any) => renderCard(
        <>
          <View style={styles.row}>
            <Text style={[styles.cardTitle, { color: colors.text.primary, flex: 1 }]}>{item.title}</Text>
            {item.is_new && <Text style={[styles.newBadge, { color: colors.primary }]}>NOUVEAU</Text>}
          </View>
          <Text style={[styles.bodyText, { color: colors.text.primary }]}>{item.body}</Text>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>{formatDate(item.updated_at)}</Text>
          {!isPromoter && (
            <TouchableOpacity onPress={() => void markAnnouncementRead(item)} style={styles.inlineAction}>
              <Check size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: '700' }}>Marquer comme lu</Text>
            </TouchableOpacity>
          )}
        </>,
        { marginBottom: 10 },
        String(item.id)
      ))}
      {!data?.announcements?.length && <EmptyState text="Aucune annonce pour le moment." />}
    </>
  );

  const renderMeetings = () => (
    <>
      {canManageMeetings && renderCard(
        <>
          <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Planifier une réunion</Text>
          {renderField('Titre', meetingTitle, setMeetingTitle, 'Ex. Réunion pédagogique')}
          {renderAudiencePickers(meetingAudience, setMeetingAudience, meetingClassId, setMeetingClassId)}
          {renderField('Lieu', meetingLocation, setMeetingLocation, 'Salle ou lien de réunion')}
          {renderField('Description', meetingDescription, setMeetingDescription, 'Informations complémentaires', true)}
          <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>Début</Text>
          <View style={styles.dateTimeRow}>
            <SchoolDatePicker label="Date de début" value={meetingDate} onChange={setMeetingDate} style={styles.datePicker} />
            <SchoolSelectPicker label="Heure" value={meetingStartTime} options={TIME_OPTIONS} onChange={setMeetingStartTime} />
          </View>
          <Text style={[styles.fieldLabel, { color: colors.text.secondary }]}>Fin</Text>
          <View style={styles.dateTimeRow}>
            <SchoolDatePicker label="Date de fin" value={meetingEndDate} onChange={setMeetingEndDate} style={styles.datePicker} />
            <SchoolSelectPicker label="Heure" value={meetingEndTime} options={TIME_OPTIONS} onChange={setMeetingEndTime} />
          </View>
          <ActionButton label="Créer la réunion" loading={busy} onPress={createMeeting} />
        </>
      )}
      {(data?.meetings || []).map((meeting: any) => renderCard(
        <>
          <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{meeting.title}</Text>
          <Text style={[styles.bodyText, { color: colors.text.primary }]}>{meeting.description || 'Aucune description.'}</Text>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>
            {formatDate(meeting.starts_at)} — {formatDate(meeting.ends_at)}
          </Text>
          {!!meeting.location && <Text style={[styles.metaText, { color: colors.text.secondary }]}>Lieu : {meeting.location}</Text>}
          {canManageMeetings && (
            <TouchableOpacity style={styles.inlineAction} onPress={async () => {
              const response = await apiService.cancelSchoolMeeting(String(meeting.id), useSchoolSession);
              if (!response.success) Alert.alert('Réunion', response.error || 'Impossible d’annuler la réunion.');
              else await refresh(false);
            }}>
              <X size={16} color={colors.danger} />
              <Text style={{ color: colors.danger, fontWeight: '700' }}>Annuler la réunion</Text>
            </TouchableOpacity>
          )}
        </>,
        { marginBottom: 10 },
        String(meeting.id)
      ))}
      {!data?.meetings?.length && <EmptyState text="Aucune réunion planifiée." />}
    </>
  );

  const renderGroups = () => {
    if (!activeGroup) {
      return (
        <>
          {groups.map((group: any) => (
            <TouchableOpacity
              key={group.id}
              onPress={() => chooseGroup(group)}
              style={[styles.groupRow, { backgroundColor: colors.surface, borderColor: colors.border }]}
            >
              <View style={[styles.groupIcon, { backgroundColor: `${colors.primary}18` }]}><Users size={20} color={colors.primary} /></View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.groupName, { color: colors.text.primary }]}>{group.name}</Text>
                <Text style={[styles.metaText, { color: colors.text.secondary }]}>{group.class_name}</Text>
              </View>
              {Number(group.unread_count) > 0 && <Text style={styles.unreadCount}>{group.unread_count}</Text>}
              <ChevronRight size={18} color={colors.text.disabled} />
            </TouchableOpacity>
          ))}
          {!groups.length && <EmptyState text="Aucun groupe de classe accessible pour ce profil." />}
        </>
      );
    }
    return (
      <>
        <TouchableOpacity onPress={() => setActiveGroup(null)} style={styles.backToGroups}>
          <ArrowLeft size={17} color={colors.primary} />
          <Text style={{ color: colors.primary, fontWeight: '700' }}>Tous les groupes</Text>
          <Text style={[styles.groupName, { color: colors.text.primary, marginLeft: 'auto' }]}>{activeGroup.class_name}</Text>
        </TouchableOpacity>
        <ScrollView style={[styles.messageList, { backgroundColor: colors.background }]} contentContainerStyle={{ padding: 12 }}>
          {messages.map((message: any) => {
            const mine = String(message.sender_id) === String(data?.actor?.id);
            return (
              <View key={message.id} style={[styles.messageBubble, mine ? styles.myMessage : styles.otherMessage, { backgroundColor: mine ? `${colors.primary}1B` : colors.surface, borderColor: colors.border }]}>
                <Text style={[styles.senderName, { color: colors.primary }]}>{message.sender_name || 'Membre'}</Text>
                {!!message.reply_content && (
                  <View style={[styles.replyPreview, { borderLeftColor: colors.primary }]}>
                    <Text style={[styles.metaText, { color: colors.text.secondary }]}>{message.reply_sender_name} : {message.reply_content}</Text>
                  </View>
                )}
                {!!message.content && <Text style={[styles.bodyText, { color: colors.text.primary }]}>{message.content}</Text>}
                {!!message.attachment_url && (
                  message.attachment_type === 'image' ? (
                    <TouchableOpacity onPress={() => void Linking.openURL(message.attachment_url)}>
                      <Image source={{ uri: message.attachment_url }} style={styles.messageImage} resizeMode="cover" />
                    </TouchableOpacity>
                  ) : message.attachment_type === 'video' ? (
                    <Video
                      source={{ uri: message.attachment_url }}
                      style={styles.messageImage}
                      useNativeControls
                      resizeMode={ResizeMode.CONTAIN}
                    />
                  ) : message.attachment_type === 'audio' ? (
                    <TouchableOpacity onPress={() => void playAudio(message.attachment_url)} style={styles.attachmentButton}>
                      <Play size={17} color={colors.primary} /><Text style={{ color: colors.primary }}>Lire le message vocal</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity onPress={() => void Linking.openURL(message.attachment_url)} style={styles.attachmentButton}>
                      <Paperclip size={17} color={colors.primary} /><Text style={{ color: colors.primary, flex: 1 }} numberOfLines={1}>{message.attachment_name || 'Ouvrir le fichier'}</Text>
                    </TouchableOpacity>
                  )
                )}
                <View style={styles.messageFooter}>
                  <Text style={[styles.metaText, { color: colors.text.secondary }]}>{formatDate(message.created_at)}</Text>
                  <TouchableOpacity onPress={() => setReplyTo(message)}><Text style={{ color: colors.primary, fontWeight: '700' }}>Répondre</Text></TouchableOpacity>
                </View>
                <View style={styles.reactionRow}>
                  {['👍', '❤️', '😂'].map((emoji) => {
                    const reaction = (message.reactions || []).find((item: any) => item.emoji === emoji);
                    return (
                      <TouchableOpacity key={emoji} onPress={() => void toggleReaction(String(message.id), emoji)} style={[styles.reactionPill, { borderColor: reaction?.reacted ? colors.primary : colors.border }]}>
                        <Text>{emoji}{reaction?.count ? ` ${reaction.count}` : ''}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            );
          })}
          {typing && <Text style={[styles.metaText, { color: colors.text.secondary }]}>Un membre écrit…</Text>}
        </ScrollView>
        {!!replyTo && (
          <View style={[styles.replyBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.metaText, { color: colors.text.primary, flex: 1 }]} numberOfLines={1}>Réponse à {replyTo.sender_name}</Text>
            <TouchableOpacity onPress={() => setReplyTo(null)}><X size={18} color={colors.text.secondary} /></TouchableOpacity>
          </View>
        )}
        <View style={[styles.composer, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <TouchableOpacity onPress={() => void pickImage()} accessibilityLabel="Joindre une image"><ImagePlus size={21} color={colors.primary} /></TouchableOpacity>
          <TouchableOpacity onPress={() => void pickDocument()} accessibilityLabel="Joindre un fichier"><Paperclip size={21} color={colors.primary} /></TouchableOpacity>
          <TouchableOpacity onPress={() => recording ? void stopRecording() : void startRecording()} accessibilityLabel={recording ? 'Arrêter le message vocal' : 'Enregistrer un message vocal'}>
            <Mic size={21} color={recording ? colors.danger : colors.primary} />
          </TouchableOpacity>
          <TextInput
            value={messageText}
            onChangeText={(text) => {
              setMessageText(text);
              if (currentGroupId) socketService.sendSchoolTyping(currentGroupId, Boolean(text.trim()));
            }}
            placeholder={recording ? 'Enregistrement en cours…' : 'Écrire un message…'}
            placeholderTextColor={colors.text.disabled}
            editable={!recording}
            style={[styles.messageInput, { color: colors.text.primary, backgroundColor: colors.background }]}
          />
          <TouchableOpacity disabled={busy || (!messageText.trim() && !recording)} onPress={() => recording ? void stopRecording() : void sendMessage()} style={[styles.sendButton, { backgroundColor: colors.primary }]}>
            {busy ? <ActivityIndicator size="small" color="#fff" /> : <Send size={18} color="#fff" />}
          </TouchableOpacity>
        </View>
      </>
    );
  };

  const renderRegulation = () => (
    <>
      {isPromoter && renderCard(
        <>
          <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Mettre à jour le règlement</Text>
          {renderField('Titre', regulationTitle, setRegulationTitle, 'Règlement intérieur')}
          {renderField('Contenu', regulationContent, setRegulationContent, 'Rédigez les règles de l’établissement…', true)}
          <ActionButton label="Publier la nouvelle version" loading={busy} onPress={saveRegulation} />
        </>
      )}
      {data?.regulation ? renderCard(
        <>
          <View style={styles.row}>
            <Text style={[styles.cardTitle, { color: colors.text.primary, flex: 1 }]}>{data.regulation.title}</Text>
            {data.regulation.is_new && <Text style={[styles.newBadge, { color: colors.primary }]}>NOUVEAU</Text>}
          </View>
          <Text style={[styles.bodyText, { color: colors.text.primary }]}>{data.regulation.content}</Text>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>Mis à jour le {formatDate(data.regulation.updated_at)}</Text>
          {!isPromoter && <TouchableOpacity onPress={() => void markRegulationRead()} style={styles.inlineAction}>
            <Check size={16} color={colors.primary} /><Text style={{ color: colors.primary, fontWeight: '700' }}>J’ai lu le règlement</Text>
          </TouchableOpacity>}
        </>
      ) : <EmptyState text="Aucun règlement intérieur n’a encore été publié." />}
    </>
  );

  const transferStudents = transferOptions.students || [];
  const transferStaff = transferOptions.staff || [];
  const transferSchools = transferOptions.schools || [];
  const selectableEntities = entityType === 'student' ? transferStudents : transferStaff;

  const renderTransfers = () => (
    <>
      {!isPromoter && (
        <>
          {renderCard(
            <>
              <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Demander un transfert</Text>
              <SchoolSelectPicker
                label="Type de dossier"
                value={entityType}
                options={[{ label: 'Élève', value: 'student' }, { label: 'Personnel scolaire', value: 'staff' }]}
                onChange={(value) => { setEntityType(value as 'student' | 'staff'); setEntityId(''); }}
              />
              <SchoolSelectPicker
                label={entityType === 'student' ? 'Élève à transférer' : 'Membre du personnel'}
                value={entityId}
                options={selectableEntities.map((item: any) => ({
                  value: String(item.id),
                  label: entityType === 'student'
                    ? `${item.full_name}${item.class_name ? ` — ${item.class_name}` : ''}`
                    : `${item.full_name} — ${item.role}`
                }))}
                onChange={setEntityId}
                placeholder="Choisir un profil"
              />
              <SchoolSelectPicker
                label="École de destination"
                value={destinationSchoolId}
                options={transferSchools.map((school: any) => ({
                  value: String(school.id),
                  label: `${school.school_name}${school.school_address ? ` — ${school.school_address}` : ''}`
                }))}
                onChange={(id) => void loadDestinationClasses(id)}
                placeholder="Choisir une école approuvée"
              />
              {entityType === 'student' && destinationSchoolId && (
                <SchoolSelectPicker
                  label="Classe de destination (facultatif)"
                  value={targetClassId}
                  options={destinationClasses.map((item: any) => ({ value: String(item.id), label: item.name }))}
                  onChange={setTargetClassId}
                  placeholder="Choisir une classe"
                />
              )}
              {renderField('Motif du transfert', transferReason, setTransferReason, 'Expliquez le motif…', true)}
              <ActionButton label="Envoyer au promoteur" loading={busy} onPress={submitTransfer} />
              <Text style={[styles.metaText, { color: colors.text.secondary }]}>Le dossier ne sera transféré qu’après approbation du promoteur de l’école actuelle.</Text>
            </>
          )}
        </>
      )}
      {transfers.map((transfer: any) => renderCard(
        <>
          <View style={styles.row}>
            <Text style={[styles.cardTitle, { color: colors.text.primary, flex: 1 }]}>{transfer.entity_name}</Text>
            <Text style={[styles.statusBadge, { color: transfer.status === 'approved' ? '#2E7D32' : transfer.status === 'rejected' ? colors.danger : '#EF6C00' }]}>
              {transfer.status === 'approved' ? 'Approuvé' : transfer.status === 'rejected' ? 'Refusé' : 'En attente'}
            </Text>
          </View>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>
            {transfer.entity_type === 'student' ? 'Élève' : transfer.entity_role || 'Personnel'} · {transfer.source_school_name} → {transfer.destination_school_name}
          </Text>
          <Text style={[styles.bodyText, { color: colors.text.primary }]}>{transfer.reason}</Text>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>Demandé le {formatDate(transfer.requested_at)}</Text>
          {isPromoter && transfer.status === 'pending' && (
            <View style={styles.row}>
              <ActionButton label="Approuver" loading={busy} onPress={() => void reviewTransfer(String(transfer.id), 'approved')} />
              <ActionButton label="Refuser" danger loading={busy} onPress={() => void reviewTransfer(String(transfer.id), 'rejected')} />
            </View>
          )}
          {!!transfer.review_message && <Text style={[styles.metaText, { color: colors.text.secondary }]}>Décision : {transfer.review_message}</Text>}
        </>,
        { marginBottom: 10 },
        String(transfer.id)
      ))}
      {!transfers.length && <EmptyState text="Aucune demande de transfert enregistrée." />}
    </>
  );

  const renderSection = () => {
    if (section === 'announcements') return renderAnnouncements();
    if (section === 'meetings') return renderMeetings();
    if (section === 'groups') return renderGroups();
    if (section === 'regulation') return renderRegulation();
    return renderTransfers();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour">
          <ArrowLeft size={23} color={colors.text.primary} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.headerTitle, { color: colors.text.primary }]}>Vie scolaire</Text>
          <Text style={[styles.metaText, { color: colors.text.secondary }]}>
            {isPromoter ? 'Gestion de l’établissement' : isParent ? 'Espace parent' : isStudent ? 'Espace élève' : 'Espace personnel'}
          </Text>
        </View>
        <TouchableOpacity onPress={() => void refresh()} accessibilityLabel="Actualiser">
          <RefreshCw size={21} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
        {visibleSections.map((item) => (
          <TouchableOpacity
            key={item.key}
            onPress={() => { setSection(item.key); setActiveGroup(null); }}
            style={[styles.tab, { borderColor: section === item.key ? colors.primary : colors.border, backgroundColor: section === item.key ? `${colors.primary}12` : colors.surface }]}
          >
            <item.icon size={16} color={section === item.key ? colors.primary : colors.text.secondary} />
            <Text style={{ color: section === item.key ? colors.primary : colors.text.secondary, fontWeight: '700', fontSize: normalize(12) }}>{item.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
      {loading ? (
        <View style={styles.centered}><ActivityIndicator size="large" color={colors.primary} /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {renderSection()}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function ActionButton({ label, onPress, loading = false, danger = false }: {
  label: string; onPress: () => void; loading?: boolean; danger?: boolean
}) {
  const { colors } = useTheme();
  return (
    <TouchableOpacity disabled={loading} onPress={onPress} style={[styles.actionButton, { backgroundColor: danger ? colors.danger : colors.primary }]}>
      {loading ? <ActivityIndicator size="small" color="#fff" /> : <Text style={styles.actionLabel}>{label}</Text>}
    </TouchableOpacity>
  );
}

function EmptyState({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.emptyState, { borderColor: colors.border }]}>
      <Shield size={22} color={colors.text.disabled} />
      <Text style={{ color: colors.text.secondary, textAlign: 'center' }}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { minHeight: 62, flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  headerTitle: { fontSize: 17, fontWeight: '900' },
  tabs: { gap: 8, paddingVertical: 11, paddingHorizontal: 14 },
  tab: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 7, borderRadius: 18, borderWidth: 1, paddingHorizontal: 13 },
  content: { padding: 14, paddingBottom: 40, gap: 12 },
  card: { borderWidth: 1, borderRadius: 16, padding: 15, marginBottom: 12, gap: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  field: { gap: 5 },
  fieldLabel: { fontSize: 12, fontWeight: '700' },
  input: { minHeight: 45, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9 },
  multiline: { minHeight: 100 },
  bodyText: { fontSize: 14, lineHeight: 21 },
  metaText: { fontSize: 11, lineHeight: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  newBadge: { fontSize: 10, fontWeight: '900', letterSpacing: 0.5 },
  statusBadge: { fontSize: 11, fontWeight: '800' },
  actionButton: { minHeight: 43, borderRadius: 11, paddingHorizontal: 15, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  actionLabel: { color: '#fff', fontWeight: '800', fontSize: 13 },
  inlineAction: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', paddingTop: 4 },
  dateTimeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  datePicker: { flex: 1 },
  groupRow: { minHeight: 70, flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 12 },
  groupIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  groupName: { fontWeight: '800', fontSize: 14 },
  unreadCount: { color: '#fff', backgroundColor: '#E53935', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 12, fontSize: 11, fontWeight: '800' },
  backToGroups: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 8 },
  messageList: { maxHeight: 480, borderRadius: 14 },
  messageBubble: { width: '88%', borderWidth: 1, borderRadius: 14, padding: 11, marginBottom: 10, gap: 6 },
  myMessage: { alignSelf: 'flex-end' },
  otherMessage: { alignSelf: 'flex-start' },
  senderName: { fontSize: 11, fontWeight: '800' },
  replyPreview: { borderLeftWidth: 3, paddingLeft: 8 },
  messageImage: { width: 210, height: 170, borderRadius: 10, marginTop: 3 },
  attachmentButton: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 7 },
  messageFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  reactionRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  reactionPill: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 7, paddingVertical: 3 },
  replyBar: { borderTopWidth: 1, paddingVertical: 8, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center' },
  composer: { minHeight: 57, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 11, borderTopWidth: 1 },
  messageInput: { flex: 1, minHeight: 40, maxHeight: 90, borderRadius: 18, paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 10 : 6 },
  sendButton: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  emptyState: { minHeight: 110, borderWidth: 1, borderStyle: 'dashed', borderRadius: 14, alignItems: 'center', justifyContent: 'center', padding: 20, gap: 9 },
});
