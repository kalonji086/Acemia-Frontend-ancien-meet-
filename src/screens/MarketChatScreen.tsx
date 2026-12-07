import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Linking,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Camera,
  FileText,
  Heart,
  Image as ImageIcon,
  Mic,
  Pause,
  Paperclip,
  Play,
  Send,
  Square,
} from 'lucide-react-native';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';

import { useTheme } from '../context/ThemeContext';
import { useUser } from '../context/UserContext';
import apiService from '../services/api.service';
import socketService from '../services/socket.service';
import { API_BASE_URL } from '../utils/constants';

type MarketMessage = {
  id: string;
  conversation_id: string;
  sender_id: string;
  full_name?: string;
  avatar_url?: string | null;
  content: string;
  type?: 'text' | 'image' | 'audio' | 'file';
  file_url?: string | null;
  file_name?: string | null;
  file_size?: number | null;
  mime_type?: string | null;
  metadata?: Record<string, any>;
  likes?: string[];
  created_at: string;
  status?: 'sending' | 'sent' | 'failed';
  localUri?: string;
};

const resolveUrl = (value?: string | null) => {
  if (!value) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return value;
  const baseUrl = API_BASE_URL.replace(/\/api\/?$/, '').replace(/\/$/, '');
  return `${baseUrl}/${value.replace(/^\/+/, '')}`;
};

const formatSize = (value?: number | null) => {
  if (!value || value <= 0) return '';
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
};

const makeLocalMessage = (
  conversationId: string,
  user: any,
  values: Partial<MarketMessage> & { content: string; type: MarketMessage['type'] },
): MarketMessage => ({
  id: `pending-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  conversation_id: conversationId,
  sender_id: String(user?.id || ''),
  full_name: user?.full_name || user?.name || 'Vous',
  avatar_url: user?.avatar_url || user?.avatar || null,
  created_at: new Date().toISOString(),
  likes: [],
  status: 'sending',
  ...values,
});

export default function MarketChatScreen({ route, navigation }: any) {
  const { conversationId, name } = route.params;
  const { colors, isDark } = useTheme();
  const { user } = useUser();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState<MarketMessage[]>([]);
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [showAttachments, setShowAttachments] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingMillis, setRecordingMillis] = useState(0);
  const [playingMessageId, setPlayingMessageId] = useState<string | null>(null);
  const listRef = useRef<FlatList<MarketMessage>>(null);
  const soundRef = useRef<Audio.Sound | null>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);

  const addOrReplaceMessage = useCallback((message: MarketMessage) => {
    setMessages((current) => {
      const index = current.findIndex((item) => item.id === message.id);
      if (index >= 0) return current.map((item, itemIndex) => itemIndex === index ? { ...item, ...message } : item);
      return [...current, message];
    });
  }, []);

  const loadMessages = useCallback(async (showLoader = false) => {
    if (showLoader) setLoading(true);
    try {
      const response = await apiService.getMarketMessages(conversationId);
      if (response.success && Array.isArray(response.data)) {
        setMessages((current) => {
          const serverMessages = response.data as MarketMessage[];
          const serverIds = new Set(serverMessages.map((message) => String(message.id)));
          const pendingMessages = current.filter((message) =>
            (message.status === 'sending' || message.status === 'failed') && !serverIds.has(String(message.id))
          );
          return [...serverMessages, ...pendingMessages];
        });
      }
    } catch (error) {
      console.error('Market messages refresh failed', error);
    } finally {
      if (showLoader) setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    void loadMessages(true);
  }, [loadMessages]);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    const onNewMessage = (event: any) => {
      if (String(event?.conversationId) !== String(conversationId) || !event?.message) return;
      addOrReplaceMessage({ ...event.message, status: 'sent' });
    };
    const onReaction = (event: any) => {
      if (String(event?.conversationId) !== String(conversationId)) return;
      setMessages((current) => current.map((message) =>
        String(message.id) === String(event.messageId) ? { ...message, likes: event.likes || [] } : message
      ));
    };
    socketService.on('market:new_message', onNewMessage);
    socketService.on('market:message_reaction', onReaction);
    return () => {
      socketService.off('market:new_message', onNewMessage);
      socketService.off('market:message_reaction', onReaction);
    };
  }, [addOrReplaceMessage, conversationId]);

  useEffect(() => {
    const poll = setInterval(() => {
      if (AppState.currentState === 'active') void loadMessages(false);
    }, 5000);
    return () => clearInterval(poll);
  }, [loadMessages]);

  useEffect(() => () => {
    const activeRecording = recordingRef.current;
    if (activeRecording) void activeRecording.stopAndUnloadAsync();
    if (soundRef.current) void soundRef.current.unloadAsync();
  }, []);

  const sendText = async () => {
    const value = content.trim();
    if (!value || sending) return;
    setSending(true);
    setContent('');
    const optimistic = makeLocalMessage(conversationId, user, { content: value, type: 'text' });
    addOrReplaceMessage(optimistic);
    try {
      const response = await apiService.sendMarketMessage(conversationId, value);
      if (!response.success || !response.data) throw new Error(response.error || 'Le message n’a pas pu être envoyé.');
      setMessages((current) => current.map((message) =>
        message.id === optimistic.id ? { ...response.data, status: 'sent' } : message
      ));
    } catch (error: any) {
      setMessages((current) => current.map((message) =>
        message.id === optimistic.id ? { ...message, status: 'failed' } : message
      ));
      Alert.alert('Message Market', error.message || 'Impossible d’envoyer le message.');
    } finally {
      setSending(false);
    }
  };

  const uploadAndSend = async (
    file: { uri: string; name: string; mimeType: string; size?: number },
    type: 'image' | 'audio' | 'file',
    metadata: Record<string, any> = {},
  ) => {
    setUploading(true);
    setShowAttachments(false);
    const messageContent = type === 'image' ? 'Photo' : type === 'audio' ? 'Message vocal' : file.name;
    const optimistic = makeLocalMessage(conversationId, user, {
      content: messageContent,
      type,
      localUri: file.uri,
      file_name: file.name,
      file_size: file.size || null,
      mime_type: file.mimeType,
      metadata,
    });
    addOrReplaceMessage(optimistic);

    try {
      const uploadType = type === 'file' ? 'document' : type;
      const uploadResponse = await apiService.uploadFile({
        uri: file.uri,
        name: file.name,
        fileName: file.name,
        type: file.mimeType,
        mimeType: file.mimeType,
        fileSize: file.size,
      }, uploadType);
      const uploadedUrl = uploadResponse.data?.fileUrl || uploadResponse.data?.url;
      if (!uploadResponse.success || !uploadedUrl) {
        throw new Error(uploadResponse.error || 'Le fichier n’a pas pu être téléversé.');
      }
      const uploadedName = uploadResponse.data?.fileName || file.name;
      const uploadedMime = uploadResponse.data?.mimeType || file.mimeType;
      const uploadedSize = uploadResponse.data?.fileSize ?? file.size;
      const response = await apiService.sendMarketMessage(
        conversationId,
        messageContent,
        type,
        {
          fileUrl: uploadedUrl,
          fileName: uploadedName,
          fileSize: uploadedSize,
          mimeType: uploadedMime,
          metadata,
        },
      );
      if (!response.success || !response.data) throw new Error(response.error || 'Le message n’a pas pu être envoyé.');
      setMessages((current) => current.map((message) =>
        message.id === optimistic.id
          ? { ...response.data, localUri: file.uri, status: 'sent' }
          : message
      ));
    } catch (error: any) {
      setMessages((current) => current.map((message) =>
        message.id === optimistic.id ? { ...message, status: 'failed' } : message
      ));
      Alert.alert('Pièce jointe Market', error.message || 'Impossible d’envoyer le fichier.');
    } finally {
      setUploading(false);
    }
  };

  const chooseImage = async (fromCamera: boolean) => {
    const permission = fromCamera
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Autorisation requise', fromCamera
        ? 'Autorisez l’accès à la caméra pour prendre une photo.'
        : 'Autorisez l’accès à vos photos pour partager une image.');
      return;
    }
    const result = fromCamera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.72 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 0.72 });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    await uploadAndSend({
      uri: asset.uri,
      name: asset.fileName || `photo-${Date.now()}.jpg`,
      mimeType: asset.mimeType || 'image/jpeg',
      size: asset.fileSize,
    }, 'image');
  };

  const chooseDocument = async () => {
    const result = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true });
    if (result.canceled || !result.assets[0]) return;
    const file = result.assets[0];
    await uploadAndSend({
      uri: file.uri,
      name: file.name || `document-${Date.now()}`,
      mimeType: file.mimeType || 'application/octet-stream',
      size: file.size,
    }, 'file');
  };

  const startRecording = async () => {
    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Autorisation du micro', 'Autorisez l’accès au microphone pour enregistrer un message vocal.');
        return;
      }
      await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
      setRecordingMillis(0);
      const result = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
        (status) => {
          if (status.isRecording) setRecordingMillis(status.durationMillis || 0);
        },
      );
      recordingRef.current = result.recording;
      setRecording(result.recording);
    } catch (error) {
      console.error('Market voice recording start failed', error);
      Alert.alert('Enregistrement vocal', 'Impossible de démarrer l’enregistrement.');
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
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
      const status = await activeRecording.getStatusAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
      if (!uri) throw new Error('Le fichier vocal n’a pas été créé.');
      await uploadAndSend({
        uri,
        name: `voice-${Date.now()}.m4a`,
        mimeType: 'audio/mp4',
      }, 'audio', { duration: Math.round((status.durationMillis || recordingMillis) / 1000) });
    } catch (error: any) {
      console.error('Market voice recording failed', error);
      Alert.alert('Message vocal', error.message || 'Impossible d’envoyer le message vocal.');
    } finally {
      setRecordingMillis(0);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
    }
  };

  const toggleLike = async (message: MarketMessage) => {
    if (message.id.startsWith('pending-') || message.status !== 'sent') return;
    const userId = String(user?.id || '');
    const originalLikes = message.likes || [];
    const nextLikes = originalLikes.includes(userId)
      ? originalLikes.filter((id) => id !== userId)
      : [...originalLikes, userId];
    setMessages((current) => current.map((item) =>
      item.id === message.id ? { ...item, likes: nextLikes } : item
    ));
    const response = await apiService.toggleMarketMessageLike(conversationId, message.id);
    if (response.success && Array.isArray(response.data?.likes)) {
      setMessages((current) => current.map((item) =>
        item.id === message.id ? { ...item, likes: response.data.likes } : item
      ));
    } else {
      setMessages((current) => current.map((item) =>
        item.id === message.id ? { ...item, likes: originalLikes } : item
      ));
      Alert.alert('Réaction', response.error || 'Impossible de mettre à jour le j’aime.');
    }
  };

  const playAudio = async (message: MarketMessage) => {
    const uri = resolveUrl(message.file_url);
    if (!uri) return;
    try {
      if (playingMessageId === message.id && soundRef.current) {
        const status = await soundRef.current.getStatusAsync();
        if (status.isLoaded && status.isPlaying) {
          await soundRef.current.pauseAsync();
          setPlayingMessageId(null);
          return;
        }
        await soundRef.current.playAsync();
        setPlayingMessageId(message.id);
        return;
      }
      if (soundRef.current) await soundRef.current.unloadAsync();
      const result = await Audio.Sound.createAsync(
        { uri },
        { shouldPlay: true },
        (status) => {
          if (status.isLoaded && status.didJustFinish) {
            setPlayingMessageId(null);
            soundRef.current = null;
          }
        },
      );
      soundRef.current = result.sound;
      setPlayingMessageId(message.id);
    } catch (error) {
      console.error('Market voice playback failed', error);
      Alert.alert('Message vocal', 'Impossible de lire ce message vocal.');
      setPlayingMessageId(null);
    }
  };

  const renderMessage = ({ item }: { item: MarketMessage }) => {
    const isMe = String(item.sender_id) === String(user?.id);
    const liked = (item.likes || []).some((id) => String(id) === String(user?.id));
    const bubbleColor = isMe ? colors.primary : colors.surface;
    const textColor = isMe ? '#fff' : colors.text.primary;
    const mediaUrl = item.localUri || resolveUrl(item.file_url);

    return (
      <View style={[styles.messageRow, { justifyContent: isMe ? 'flex-end' : 'flex-start' }]}>
        {!isMe && (
          item.avatar_url ? (
            <Image source={{ uri: resolveUrl(item.avatar_url) || item.avatar_url }} style={styles.avatar} />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: colors.primary }]}>
              <Text style={styles.avatarLetter}>{(item.full_name || 'U').charAt(0).toUpperCase()}</Text>
            </View>
          )
        )}
        <View style={[styles.messageColumn, { alignItems: isMe ? 'flex-end' : 'flex-start' }]}>
          <View style={[
            styles.bubble,
            { backgroundColor: bubbleColor, borderColor: isMe ? colors.primary : colors.border },
            isMe ? styles.ownBubble : styles.otherBubble,
          ]}>
            {!isMe && <Text style={[styles.sender, { color: colors.primary }]} numberOfLines={1}>{item.full_name || 'Utilisateur'}</Text>}
            {item.type === 'image' && mediaUrl ? (
              <Image source={{ uri: mediaUrl }} style={styles.imageMessage} resizeMode="cover" />
            ) : item.type === 'audio' ? (
              <TouchableOpacity style={styles.audioMessage} onPress={() => void playAudio(item)}>
                {playingMessageId === item.id ? <Pause size={20} color={textColor} /> : <Play size={20} color={textColor} />}
                <View style={styles.audioInfo}>
                  <Text style={[styles.mediaTitle, { color: textColor }]}>Message vocal</Text>
                  <Text style={[styles.mediaDetail, { color: isMe ? 'rgba(255,255,255,0.75)' : colors.text.secondary }]}>
                    {item.metadata?.duration ? `${item.metadata.duration} s` : item.file_name || 'Audio'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : item.type === 'file' ? (
              <TouchableOpacity
                style={styles.fileMessage}
                onPress={() => mediaUrl && void Linking.openURL(mediaUrl)}
                disabled={!mediaUrl}
              >
                <FileText size={22} color={textColor} />
                <View style={styles.fileInfo}>
                  <Text style={[styles.mediaTitle, { color: textColor }]} numberOfLines={2}>{item.file_name || item.content}</Text>
                  <Text style={[styles.mediaDetail, { color: isMe ? 'rgba(255,255,255,0.75)' : colors.text.secondary }]}>
                    {formatSize(item.file_size) || item.mime_type || 'Document'}
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <Text style={[styles.messageText, { color: textColor }]}>{item.content}</Text>
            )}
            <View style={styles.messageFooter}>
              {item.status === 'failed' && <Text style={styles.failedText}>Échec</Text>}
              <Text style={[styles.time, { color: isMe ? 'rgba(255,255,255,0.7)' : colors.text.secondary }]}>
                {new Date(item.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </Text>
              {item.status === 'sending' && <ActivityIndicator size={10} color={textColor} />}
            </View>
          </View>
          {item.status === 'sent' && (
            <TouchableOpacity
              style={styles.likeButton}
              onPress={() => void toggleLike(item)}
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Retirer le j’aime' : 'Aimer le message'}
            >
              <Heart size={15} color={liked ? '#ef4444' : colors.text.secondary} fill={liked ? '#ef4444' : 'transparent'} />
              {!!item.likes?.length && <Text style={[styles.likeCount, { color: colors.text.secondary }]}>{item.likes.length}</Text>}
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  const canSend = Boolean(content.trim()) && !sending;

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={[styles.container, { backgroundColor: colors.background }]}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} backgroundColor={colors.surface} />
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton} accessibilityLabel="Retour">
          <ArrowLeft size={23} color={colors.text.primary} />
        </TouchableOpacity>
        <View style={styles.headerText}>
          <Text style={[styles.title, { color: colors.text.primary }]} numberOfLines={1}>{name || 'Discussion Market'}</Text>
          <Text style={[styles.subtitle, { color: colors.primary }]}>Discussion Market</Text>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {loading ? (
          <View style={styles.centered}><ActivityIndicator color={colors.primary} /></View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => String(item.id)}
            contentContainerStyle={styles.messages}
            renderItem={renderMessage}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
            ListEmptyComponent={(
              <Text style={[styles.empty, { color: colors.text.secondary }]}>
                Commencez cette discussion commerciale.
              </Text>
            )}
            keyboardShouldPersistTaps="handled"
          />
        )}

        {showAttachments && (
          <View style={[styles.attachmentMenu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <TouchableOpacity style={styles.attachmentOption} onPress={() => void chooseImage(true)}>
              <Camera size={19} color={colors.primary} />
              <Text style={[styles.attachmentLabel, { color: colors.text.primary }]}>Caméra</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachmentOption} onPress={() => void chooseImage(false)}>
              <ImageIcon size={19} color={colors.primary} />
              <Text style={[styles.attachmentLabel, { color: colors.text.primary }]}>Galerie</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.attachmentOption} onPress={() => void chooseDocument()}>
              <FileText size={19} color={colors.primary} />
              <Text style={[styles.attachmentLabel, { color: colors.text.primary }]}>Document</Text>
            </TouchableOpacity>
          </View>
        )}

        <View style={[
          styles.composer,
          {
            borderTopColor: colors.border,
            backgroundColor: colors.surface,
            paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8),
          },
        ]}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => setShowAttachments((visible) => !visible)}
            disabled={uploading}
            accessibilityLabel="Ajouter une pièce jointe"
          >
            <Paperclip size={21} color={colors.text.secondary} />
          </TouchableOpacity>
          {recording ? (
            <View style={[styles.recordingIndicator, { borderColor: colors.border }]}>
              <View style={styles.recordingDot} />
              <Text style={[styles.recordingText, { color: colors.text.primary }]}>
                Enregistrement · {Math.floor(recordingMillis / 1000)} s
              </Text>
            </View>
          ) : (
            <TextInput
              value={content}
              onChangeText={setContent}
              placeholder="Écrire un message commercial…"
              placeholderTextColor={colors.text.disabled}
              style={[styles.input, { color: colors.text.primary, backgroundColor: colors.background, borderColor: colors.border }]}
              multiline
              maxLength={4000}
              textAlignVertical="center"
              editable={!uploading}
            />
          )}
          {canSend ? (
            <TouchableOpacity onPress={() => void sendText()} style={[styles.sendButton, { backgroundColor: colors.primary }]}>
              <Send size={19} color="#fff" />
            </TouchableOpacity>
          ) : recording ? (
            <TouchableOpacity onPress={() => void stopRecording()} style={[styles.sendButton, { backgroundColor: '#dc2626' }]}>
              <Square size={17} color="#fff" fill="#fff" />
            </TouchableOpacity>
          ) : uploading ? (
            <View style={[styles.sendButton, { backgroundColor: colors.primary }]}><ActivityIndicator size="small" color="#fff" /></View>
          ) : (
            <TouchableOpacity onPress={() => void startRecording()} style={[styles.sendButton, { backgroundColor: colors.primary }]} accessibilityLabel="Enregistrer un message vocal">
              <Mic size={20} color="#fff" />
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  flex: { flex: 1 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', minHeight: 62, paddingHorizontal: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  backButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: 6 },
  headerText: { flex: 1 },
  title: { fontSize: 17, fontWeight: '800' },
  subtitle: { marginTop: 2, fontSize: 12, fontWeight: '700' },
  messages: { flexGrow: 1, paddingHorizontal: 12, paddingVertical: 14, gap: 12 },
  messageRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  messageColumn: { maxWidth: '84%' },
  avatar: { width: 28, height: 28, borderRadius: 14, marginBottom: 21 },
  avatarFallback: { width: 28, height: 28, borderRadius: 14, marginBottom: 21, alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { color: '#fff', fontSize: 12, fontWeight: '800' },
  bubble: { maxWidth: '100%', minWidth: 90, paddingHorizontal: 11, paddingTop: 9, paddingBottom: 6, borderWidth: 1, borderRadius: 17 },
  ownBubble: { borderBottomRightRadius: 5 },
  otherBubble: { borderBottomLeftRadius: 5 },
  sender: { fontSize: 11, fontWeight: '800', marginBottom: 5 },
  messageText: { fontSize: 15, lineHeight: 21 },
  imageMessage: { width: 230, height: 230, borderRadius: 10, backgroundColor: 'rgba(0,0,0,0.08)' },
  audioMessage: { flexDirection: 'row', alignItems: 'center', minWidth: 170, gap: 10, paddingVertical: 3 },
  audioInfo: { flex: 1 },
  mediaTitle: { fontSize: 14, fontWeight: '700' },
  mediaDetail: { marginTop: 2, fontSize: 11 },
  fileMessage: { flexDirection: 'row', alignItems: 'center', minWidth: 190, maxWidth: 240, gap: 9, paddingVertical: 3 },
  fileInfo: { flex: 1 },
  messageFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, minHeight: 15, marginTop: 3 },
  time: { fontSize: 10 },
  failedText: { color: '#fecaca', fontSize: 10, fontWeight: '700' },
  likeButton: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 25, paddingHorizontal: 5 },
  likeCount: { fontSize: 11, fontWeight: '600' },
  empty: { textAlign: 'center', paddingTop: 30, fontSize: 14 },
  attachmentMenu: { flexDirection: 'row', justifyContent: 'space-around', marginHorizontal: 12, marginBottom: 8, paddingVertical: 12, borderWidth: 1, borderRadius: 15 },
  attachmentOption: { alignItems: 'center', gap: 5, minWidth: 70 },
  attachmentLabel: { fontSize: 11, fontWeight: '600' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, paddingHorizontal: 9, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth },
  iconButton: { width: 38, height: 44, alignItems: 'center', justifyContent: 'center' },
  input: { flex: 1, minHeight: 42, maxHeight: 112, borderWidth: 1, borderRadius: 19, paddingHorizontal: 13, paddingTop: 10, paddingBottom: 9, fontSize: 15 },
  sendButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', marginBottom: 1 },
  recordingIndicator: { flex: 1, minHeight: 42, borderWidth: 1, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13 },
  recordingDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#ef4444' },
  recordingText: { fontSize: 14, fontWeight: '600' },
});
