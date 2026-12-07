import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  ImageBackground,
  KeyboardAvoidingView,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import {
  ArrowLeft,
  Camera,
  Check,
  CheckCheck,
  Clock,
  Download,
  Heart,
  Mic,
  MoreVertical,
  Paperclip,
  Pause,
  Play,
  Send,
  Image as ImageIcon,
  Smile,
  Square,
  X,
} from 'lucide-react-native';
import { Audio } from 'expo-av';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import apiService from '../services/api.service';
import socketService from '../services/socket.service';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';
import { useUser } from '../context/UserContext';
import { API_BASE_URL } from '../utils/constants';
import { PRESET_WALLPAPERS } from '../utils/wallpapers';

const formatFileSize = (size?: number | string | null) => {
  if (size === null || size === undefined || size === '') return null;
  const raw = typeof size === 'string' ? Number(size) : size;
  if (!Number.isFinite(raw) || raw <= 0) return null;
  if (raw < 1024) return `${raw} B`;
  if (raw < 1024 * 1024) return `${(raw / 1024).toFixed(1)} KB`;
  return `${(raw / (1024 * 1024)).toFixed(1)} MB`;
};

const STICKER_CATEGORIES = {
  Réactions: ['😀', '😃', '😄', '😁', '😆', '😅', '😂', '🤣', '🥹', '😊', '😇', '🙂', '🙃', '😉', '😍', '🥰', '😘', '😋', '😎', '🤩', '🥳', '😏', '😌', '🤗', '🤭', '🫣', '🤔', '🫡', '🤐', '🤨', '😴', '🤯', '😱', '😭', '😤', '🥺', '😬', '🤪', '🤓', '🫠'],
  Cœurs: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '🤎', '🩷', '🩵', '🩶', '💖', '💗', '💓', '💞', '💕', '💘', '💝', '💟', '❣️', '❤️‍🔥', '❤️‍🩹', '💌', '💋', '💑', '🫶', '🤟', '💐', '🌹'],
  Animaux: ['🐶', '🐱', '🐭', '🐹', '🐰', '🦊', '🐻', '🐼', '🐨', '🐯', '🦁', '🐸', '🐵', '🙈', '🙉', '🙊', '🐣', '🐥', '🦄', '🐝', '🦋', '🐢', '🐬', '🐳', '🦖', '🐙', '🦀', '🐧', '🦉', '🐾'],
  Fête: ['🎉', '🎊', '🎈', '🎁', '🎂', '🎆', '🎇', '✨', '🌟', '⭐', '💫', '🔥', '💥', '⚡', '🏆', '🥇', '👏', '🙌', '🤝', '🙏', '💪', '👍', '👎', '👌', '✌️', '🤞', '👋', '💯', '✅', '🚀'],
};

const formatDuration = (seconds: number) => {
  if (!seconds || Number.isNaN(seconds)) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs.toString().padStart(2, '0')}`;
};

const safeDate = (value?: string | number | Date | null) => {
  if (!value) return new Date();
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? new Date() : date;
};

const normalizeSender = (item: any) => {
  const senderRaw = item?.sender || item?.user || item?.author || item?.message?.sender || {};
  const senderId = senderRaw?.id ?? item?.sender_id ?? item?.user_id ?? item?.author_id ?? item?.message?.sender_id ?? null;
  const senderName = senderRaw?.full_name || senderRaw?.fullName || senderRaw?.name || item?.sender_name || item?.user_name || item?.message?.sender_name || '';
  const senderAvatar = senderRaw?.avatar_url || senderRaw?.avatarUrl || senderRaw?.avatar || item?.sender_avatar || item?.avatar_url || item?.message?.sender_avatar || null;

  return {
    id: senderId,
    full_name: senderName,
    avatar_url: senderAvatar,
    name: senderName,
    avatar: senderAvatar,
  };
};

const dedupePayload = (item: any) => {
  const raw = item?.message && item?.chatId ? item.message : item;
  const media = {
    ...(item?.media_metadata || {}),
    ...(raw?.media_metadata || {}),
    ...(item?.file_metadata || {}),
    ...(raw?.file_metadata || {}),
    ...(item?.metadata || {}),
    ...(raw?.metadata || {}),
    ...(item?.media || {}),
    ...(raw?.media || {}),
    ...(item?.attachment || {}),
    ...(raw?.attachment || {}),
    ...(item?.file || {}),
    ...(raw?.file || {}),
  };
  const fileUrl = raw?.localUri || raw?.file_url || raw?.fileUrl || raw?.media_file_url || raw?.media_url || raw?.mediaUrl || raw?.url ||
    raw?.file?.url || raw?.file?.file_url || raw?.file?.fileUrl || raw?.attachment?.url ||
    media?.url || media?.file_url || media?.fileUrl || media?.media_file_url || media?.media_url || media?.mediaUrl || media?.localUri || media?.path ||
    item?.file_url || item?.fileUrl || item?.media_file_url || item?.media_url || item?.mediaUrl || item?.url || null;
  const mimeType = raw?.mime_type || raw?.mimeType || raw?.file_mime_type || raw?.fileMimeType ||
    media?.mime_type || media?.mimeType || media?.file_mime_type || media?.fileMimeType || '';
  const fileName = raw?.file_name || raw?.fileName || raw?.filename || raw?.name || raw?.attachment_name ||
    media?.file_name || media?.fileName || media?.filename || media?.name || media?.attachment_name ||
    item?.file_name || item?.fileName || item?.filename || '';
  const fileSize = raw?.file_size ?? raw?.size ?? raw?.fileSize ??
    media?.file_size ?? media?.size ?? media?.size_bytes ?? item?.file_size ?? item?.fileSize ?? null;
  const sender = normalizeSender(raw);
  const createdAt = raw?.created_at || raw?.createdAt || item?.created_at || item?.createdAt || new Date().toISOString();
  const messageType = (raw?.type || raw?.message_type || raw?.messageType || raw?.media_type || '').toLowerCase();

  const mediaHint = `${fileName || ''} ${String(fileUrl || '').split(/[?#]/, 1)[0]}`.toLowerCase();
  const normalizedMimeType = String(mimeType).toLowerCase();
  const typeAliases: Record<string, string> = {
    photo: 'image',
    picture: 'image',
    image_message: 'image',
    document: 'file',
    attachment: 'file',
    document_message: 'file',
    audio_message: 'audio',
    voice: 'audio',
    video_message: 'video',
  };
  const inferredType = /audio\//i.test(normalizedMimeType) || /\.(mp3|m4a|aac|wav|ogg)$/i.test(mediaHint)
    ? 'audio'
    : /image\//i.test(normalizedMimeType) || /\.(jpg|jpeg|png|gif|webp|heic|heif)$/i.test(mediaHint)
      ? 'image'
      : /video\//i.test(normalizedMimeType) || /\.(mp4|mov|webm|m4v)$/i.test(mediaHint)
        ? 'video'
        : typeAliases[messageType] || (messageType && messageType !== 'text' ? messageType : (fileUrl || mimeType || fileName ? 'file' : 'text'));

  const hasFileLikeContent = ['image', 'audio', 'video', 'file'].includes(inferredType);
  const fallbackName = fileName || (hasFileLikeContent ? raw?.content || item?.content || 'Document' : '');

  return {
    ...item,
    ...raw,
    id: raw?.id ?? item?.id ?? raw?.message_id ?? item?.message_id ?? `${raw?.chat_id ?? raw?.chatId ?? item?.chat_id ?? item?.chatId ?? 'msg'}-${safeDate(createdAt).getTime()}`,
    chat_id: raw?.chat_id ?? raw?.chatId ?? item?.chat_id ?? item?.chatId ?? null,
    chatId: raw?.chatId ?? raw?.chat_id ?? item?.chatId ?? item?.chat_id ?? null,
    sender_id: sender.id ?? raw?.sender_id ?? raw?.user_id ?? raw?.author_id ?? item?.sender_id ?? item?.user_id ?? item?.author_id ?? null,
    user_id: sender.id ?? raw?.user_id ?? raw?.sender_id ?? raw?.author_id ?? item?.user_id ?? item?.sender_id ?? item?.author_id ?? null,
    sender,
    content: typeof raw?.content === 'string' ? raw.content : (inferredType === 'text' ? '' : fallbackName),
    file_url: fileUrl,
    fileUrl,
    media_url: fileUrl,
    url: fileUrl,
    file_name: fallbackName,
    filename: fallbackName,
    mime_type: mimeType,
    mimeType,
    file_size: fileSize,
    size: fileSize,
    type: inferredType,
    created_at: createdAt,
    createdAt,
    metadata: media,
    file_metadata: raw?.file_metadata || media,
  };
};

const getFileExtension = (mimeType?: string, fileName?: string) => {
  if (mimeType) {
    const type = String(mimeType).split('/')[1] || '';
    if (type) return type.toUpperCase();
  }

  const name = (fileName || '').split('.').pop();
  if (name) return name.toUpperCase();
  return 'FILE';
};

const getFullUrl = (value?: string | null) => {
  if (!value) return null;
  if (/^[a-z][a-z\d+.-]*:/i.test(value)) return value;
  const baseUrl = API_BASE_URL.replace(/\/api\/?$/, '').replace(/\/$/, '');
  return `${baseUrl}/${value.replace(/^\/+/, '')}`;
};

const MessageItem = React.memo((props: any) => {
  const {
    item,
    isMe,
    isGroup,
    sender,
    themeColors,
    isDark,
    getFullUrl: resolveUrl,
    handleMessageLongPress,
    onRetrySend,
    playAudio,
    playingId,
    playbackStatus,
    downloadFile,
    downloadProgress,
    t,
    chatColor,
    styles,
    downloadedFiles,
    currentUser,
    onLike,
    maxMediaWidth = 260,
    maxMessageWidth = 320,
  } = props;

  const normalized = dedupePayload(item);
  const replyTo = normalized.metadata?.reply_to;
  const [imageAspectRatio, setImageAspectRatio] = useState(1);
  const imageWidth = Math.min(maxMediaWidth, 260 * Math.min(imageAspectRatio, 1));
  const imageHeight = Math.min(260, imageWidth / imageAspectRatio);
  const mediaUrl = normalized.localUri || normalized.file_url || normalized.fileUrl || normalized.media_url || normalized.url || normalized.file?.url || normalized.file?.file_url || null;
  const mediaName = normalized.file_name || normalized.filename || normalized.name || (normalized.type === 'text' ? '' : normalized.content) || 'Document';
  const mimeType = normalized.mime_type || normalized.mimeType || normalized.file?.mime_type || normalized.file?.mimeType || normalized.metadata?.mimeType || normalized.metadata?.mime_type || '';
  const mediaSize = normalized.file_size || normalized.size || normalized.file?.size || normalized.file?.file_size || normalized.metadata?.size || normalized.metadata?.file_size || null;
  const messageType = normalized.type || (mimeType.startsWith('image/') ? 'image' : mimeType.startsWith('audio/') ? 'audio' : mimeType.startsWith('video/') ? 'video' : mediaUrl ? 'file' : 'text');
  const isAudioMessage = messageType === 'audio' || /\.(m4a|mp3|aac|wav|ogg)$/i.test(mediaName || mediaUrl || '') || /audio\//i.test(mimeType);
  const isImageMessage = messageType === 'image' || /\.(jpg|jpeg|png|gif|webp|heic|heif)$/i.test(mediaName || mediaUrl || '') || /image\//i.test(mimeType);
  const isVideoMessage = messageType === 'video' || /\.(mp4|mov|webm|m4v)$/i.test(mediaName || mediaUrl || '') || /video\//i.test(mimeType);
  const isFileMessage = messageType === 'file' && (Boolean(mediaUrl) || Boolean(normalized.file_name || normalized.filename || normalized.name));
  const isDeleted = Boolean(normalized.content && normalized.content.includes('Ce message a été supprimé'));
  const isSending = normalized.status === 'sending';
  const hasSendFailed = normalized.status === 'failed';
  const likes = Array.isArray(normalized.likes) ? normalized.likes : [];
  const isLikedByCurrentUser = likes.some((userId: string | number) => String(userId) === String(currentUser?.id));

  const bubbleStyle = useMemo(() => [
    styles.bubble,
    isMe ? { backgroundColor: chatColor || themeColors.primary, borderBottomRightRadius: 4 } : { backgroundColor: themeColors.surface, borderBottomLeftRadius: 4 },
    isDeleted && { backgroundColor: isDark ? '#222' : '#f0f0f0', borderWidth: 1, borderStyle: 'dashed', borderColor: '#ccc' },
    isSending && { opacity: 0.72 },
    hasSendFailed && { borderWidth: 1, borderColor: '#ef4444' },
  ], [chatColor, hasSendFailed, isDark, isDeleted, isMe, isSending, styles.bubble, themeColors.primary, themeColors.surface]);

  const renderAudioWaveform = () => {
    const currentId = normalized.id;
    const isPlaying = playingId === currentId && Boolean(playbackStatus[currentId]?.isPlaying);
    const positionMs = playbackStatus[currentId]?.positionMillis || 0;
    const durationMs = playbackStatus[currentId]?.durationMillis || 0;
    const progress = durationMs ? Math.min(Math.max(positionMs / durationMs, 0), 1) : 0;
    const audioDuration = normalized.metadata?.duration || normalized.file_metadata?.duration || (durationMs ? durationMs / 1000 : 0);
    const displayTime = isPlaying ? formatDuration(positionMs / 1000) : formatDuration(audioDuration);
    const waveformHeights = [8, 14, 10, 18, 12, 20, 9, 15, 22, 12, 17, 8, 19, 11, 15, 23, 10, 16, 7, 20, 13, 18, 9, 14, 21, 11, 17, 8, 19, 12, 15, 10];

    return (
      <View style={styles.whatsappAudioContainer}>
        {!isMe && sender?.avatar_url && (
          <Image source={{ uri: resolveUrl(sender.avatar_url) || undefined }} style={styles.audioAvatar} />
        )}

        <TouchableOpacity style={[styles.playButtonCircle, { backgroundColor: isMe ? '#fff' : themeColors.primary }]} onPress={() => playAudio(normalized)}>
          {isPlaying ? (
            <Pause size={18} fill={isMe ? themeColors.primary : '#fff'} color={isMe ? themeColors.primary : '#fff'} />
          ) : (
            <Play size={18} fill={isMe ? themeColors.primary : '#fff'} color={isMe ? themeColors.primary : '#fff'} style={{ marginLeft: 2 }} />
          )}
        </TouchableOpacity>

        <View style={styles.audioWaveformContainer}>
          <View style={styles.waveformTrack}>
            {waveformHeights.map((height, index) => (
              <View
                key={index}
                style={[
                  styles.waveformBar,
                  {
                    height,
                    backgroundColor: index / waveformHeights.length <= progress
                      ? (isMe ? 'rgba(255,255,255,0.88)' : themeColors.primary)
                      : (isMe ? 'rgba(255,255,255,0.35)' : 'rgba(107,114,128,0.42)'),
                  },
                ]}
              />
            ))}
          </View>
          <View style={styles.audioInfoRow}>
            <Text style={[styles.audioTime, { color: isMe ? 'rgba(255,255,255,0.82)' : '#6b7280' }]}>{displayTime}</Text>
            <Mic size={10} color={isMe ? 'rgba(255,255,255,0.5)' : '#7b7b7b'} />
          </View>
        </View>
      </View>
    );
  };

  const renderDocumentBubble = () => {
    const metaText = isSending
      ? 'Sending...'
      : downloadProgress[normalized.id] === -1
        ? 'Retry'
        : typeof downloadProgress[normalized.id] === 'number'
          ? `Downloading ${Math.round(downloadProgress[normalized.id] * 100)}%`
          : `${getFileExtension(mimeType, mediaName)}${mediaSize ? ` • ${formatFileSize(mediaSize)}` : ''}`;

    const actionText = isSending ? 'Envoi...' : downloadProgress[normalized.id] === -1 ? 'Réessayer' : typeof downloadProgress[normalized.id] === 'number' ? 'Téléchargement...' : 'Appuyer pour télécharger / partager';

    return (
      <TouchableOpacity
        style={styles.fileMsg}
        onPress={() => downloadFile(normalized)}
        disabled={(typeof downloadProgress[normalized.id] === 'number' && downloadProgress[normalized.id] >= 0) || isSending}
        activeOpacity={0.85}
      >
        <View style={[styles.fileIcon, { backgroundColor: isMe ? 'rgba(255,255,255,0.18)' : `${themeColors.primary}20` }]}>
          {isSending ? (
            <ActivityIndicator size="small" color={isMe ? '#fff' : themeColors.primary} />
          ) : downloadProgress[normalized.id] === -1 ? (
            <Text style={{ color: '#f44336', fontSize: 12, fontWeight: '700' }}>!</Text>
          ) : typeof downloadProgress[normalized.id] === 'number' ? (
            <ActivityIndicator size="small" color={isMe ? '#fff' : themeColors.primary} />
          ) : (
            <Paperclip size={19} color={isMe ? '#fff' : themeColors.primary} />
          )}
        </View>

        <View style={styles.fileInfo}>
          <Text style={[styles.fileName, { color: isMe ? '#fff' : themeColors.text.primary }]} numberOfLines={1}>
            {mediaName}
          </Text>
          <Text style={[styles.fileSize, { color: isMe ? 'rgba(255,255,255,0.78)' : '#667085' }]} numberOfLines={2}>
            {metaText}
          </Text>
          <Text style={[styles.fileAction, { color: isMe ? 'rgba(255,255,255,0.82)' : themeColors.primary }]}>
            {actionText}
          </Text>
        </View>

        {!isSending && (
          <Download size={16} color={isMe ? 'rgba(255,255,255,0.8)' : '#64748b'} />
        )}
      </TouchableOpacity>
    );
  };

  const renderVideoBubble = () => {
    return (
      <TouchableOpacity onPress={() => downloadFile(normalized)} style={[styles.videoContainer, { width: maxMediaWidth }]} activeOpacity={0.9}>
        <View style={styles.videoThumbnail} />
        <View style={styles.videoOverlay}>
          <View style={styles.videoPlayButton}><Play size={18} color="#fff" fill="#fff" /></View>
        </View>
        <View style={styles.videoMeta}>
          <Text style={styles.videoMetaText} numberOfLines={1}>{mediaName}</Text>
          <Text style={styles.videoMetaSubText}>{mediaSize ? formatFileSize(mediaSize) : 'Vidéo'}</Text>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={[styles.messageRow, isMe ? { justifyContent: 'flex-end' } : { justifyContent: 'flex-start' }]}>
      {!isMe && (
        <Image
          source={{ uri: resolveUrl(sender?.avatar_url || sender?.avatar) || `https://ui-avatars.com/api/?name=${encodeURIComponent(sender?.full_name || sender?.name || 'User')}&background=random` }}
          style={styles.msgAvatar}
          resizeMode="cover"
        />
      )}

      <View style={{ maxWidth: maxMessageWidth }}>
        {!isMe && isGroup && sender && (
          <Text style={[styles.senderName, { color: themeColors.primary }]}>
            {sender.full_name || sender.name || 'Utilisateur'}
          </Text>
        )}

        <TouchableOpacity
          activeOpacity={0.82}
          onPress={() => { if (hasSendFailed) onRetrySend(normalized); }}
          onLongPress={() => handleMessageLongPress(normalized)}
          disabled={isDeleted}
          style={bubbleStyle}
        >
          {normalized.metadata?.forwarded_from && (
            <Text style={[styles.forwardedLabel, { color: isMe ? 'rgba(255,255,255,0.78)' : themeColors.text.secondary }]}>
              Transféré · {normalized.metadata.forwarded_from.sender_name || 'Acemia'}
            </Text>
          )}
          {!isDeleted && replyTo && (
            <View style={[styles.replyPreview, { borderLeftColor: isMe ? 'rgba(255,255,255,0.8)' : themeColors.primary, backgroundColor: isMe ? 'rgba(255,255,255,0.16)' : isDark ? '#111827' : '#f3f0fa' }]}>
              <Text style={[styles.replyPreviewAuthor, { color: isMe ? '#fff' : themeColors.primary }]} numberOfLines={1}>
                {replyTo.sender_name || 'Message'}
              </Text>
              <Text style={[styles.replyPreviewText, { color: isMe ? '#fff' : themeColors.text.primary }]} numberOfLines={2}>
                {replyTo.content || replyTo.file_name || 'Pièce jointe'}
              </Text>
            </View>
          )}
          {isDeleted ? (
            <Text style={[styles.msgText, styles.deletedMessageText]}>
              {t?.('messageRemoved') || 'Ce message a été supprimé'}
            </Text>
          ) : isAudioMessage ? (
            renderAudioWaveform()
          ) : isImageMessage ? (
            <View style={styles.imageContainer}>
              <Image
                source={{ uri: getFullUrl(downloadedFiles[normalized.id] || normalized.localUri || mediaUrl) || undefined }}
                style={[styles.imageMsg, { width: imageWidth, height: imageHeight }]}
                resizeMode="contain"
                onLoad={({ nativeEvent }) => {
                  const { width, height } = nativeEvent.source;
                  if (width > 0 && height > 0) setImageAspectRatio(width / height);
                }}
              />

              {!normalized.localUri && !downloadedFiles[normalized.id] && (
                <TouchableOpacity style={styles.downloadOverlay} onPress={() => downloadFile(normalized)}>
                  {typeof downloadProgress[normalized.id] === 'number' && downloadProgress[normalized.id] >= 0 ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Download size={18} color="#fff" />
                  )}
                </TouchableOpacity>
              )}
            </View>
          ) : isVideoMessage ? (
            renderVideoBubble()
          ) : isFileMessage ? (
            renderDocumentBubble()
          ) : (
            <Text style={[styles.msgText, { color: isMe ? '#fff' : isDark ? '#fff' : '#171717' }]}>
              {normalized.translatedText || normalized.content || ''}
            </Text>
          )}

          <View style={styles.msgFooter}>
            {!isDeleted && !isSending && (
              <TouchableOpacity
                style={styles.likeButton}
                onPress={() => onLike(normalized)}
                accessibilityRole="button"
                accessibilityLabel={isLikedByCurrentUser ? 'Retirer le j’aime' : 'Aimer le message'}
              >
                <Heart size={13} color={isLikedByCurrentUser ? '#ef4444' : isMe ? 'rgba(255,255,255,0.8)' : '#667085'} fill={isLikedByCurrentUser ? '#ef4444' : 'transparent'} />
                {likes.length > 0 && (
                  <Text style={[styles.likesCount, { color: isMe ? 'rgba(255,255,255,0.8)' : '#667085' }]}>{likes.length}</Text>
                )}
              </TouchableOpacity>
            )}
            <Text style={[styles.timeText, { color: isMe ? 'rgba(255,255,255,0.75)' : '#667085' }]}>
              {safeDate(normalized.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </Text>
            {hasSendFailed && <Text style={styles.sendFailedText}> • Échec — toucher pour réessayer</Text>}
            {isMe && (
              <View style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 4 }}>
                {isSending ? (
                  <Clock size={10} color="rgba(255,255,255,0.55)" />
                ) : hasSendFailed ? (
                  <Text style={styles.sendFailedText}>!</Text>
                ) : normalized.status === 'read' || normalized.status === 'delivered' ? (
                  <CheckCheck size={13} color={normalized.status === 'read' ? '#34B7F1' : 'rgba(255,255,255,0.65)'} />
                ) : (
                  <Check size={13} color="rgba(255,255,255,0.65)" />
                )}
              </View>
            )}
          </View>
        </TouchableOpacity>
      </View>
    </View>
  );
});

const createStyles = (colors: any, normalize: any, isDark: boolean, isCompact: boolean) => StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: colors.background },
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: normalize(14),
    paddingVertical: normalize(12),
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  headerTitle: { fontSize: normalize(18), fontWeight: '700', color: colors.text.primary },
  headerSubtitle: { fontSize: normalize(11), color: colors.text.secondary, marginTop: 2 },
  headerStatusRow: { flexDirection: 'row', alignItems: 'center' },
  presenceDot: { width: 7, height: 7, borderRadius: 4, marginRight: 5 },
  headerActions: { flexDirection: 'row', alignItems: 'center' },
  headerBtn: { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginLeft: 4 },
  avatar: { width: normalize(40), height: normalize(40), borderRadius: normalize(20), backgroundColor: '#E2E8F0', marginRight: normalize(10) },
  body: { flex: 1 },
  wallpaper: { opacity: isDark ? 0.1 : 0.16 },
  messagesList: { paddingHorizontal: 10, paddingTop: 8, paddingBottom: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  messageRow: { flexDirection: 'row', marginVertical: 6 },
  dateDivider: { alignSelf: 'center', marginVertical: 10, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, backgroundColor: isDark ? 'rgba(40,50,48,0.92)' : 'rgba(255,255,255,0.88)', elevation: 1 },
  dateDividerText: { color: colors.text.secondary, fontSize: normalize(11), fontWeight: '600' },
  bubble: { maxWidth: '100%', borderRadius: 18, paddingHorizontal: 12, paddingVertical: 10, overflow: 'hidden' },
  msgText: { fontSize: normalize(15), lineHeight: normalize(22) },
  replyPreview: { borderLeftWidth: 3, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 6, marginBottom: 8 },
  replyPreviewAuthor: { fontSize: normalize(11), fontWeight: '800', marginBottom: 2 },
  replyPreviewText: { fontSize: normalize(12), lineHeight: normalize(17) },
  forwardedLabel: { fontSize: normalize(10), fontStyle: 'italic', marginBottom: 5 },
  deletedMessageText: { fontStyle: 'italic', color: '#999' },
  sendFailedText: { fontSize: 10, fontWeight: '700', color: '#ffb4ab' },
  msgFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', marginTop: 6 },
  likeButton: { flexDirection: 'row', alignItems: 'center', marginRight: 7, minWidth: 18, minHeight: 18, justifyContent: 'center' },
  likesCount: { fontSize: 10, fontWeight: '700', marginLeft: 3 },
  timeText: { fontSize: 11, fontWeight: '500' },
  senderName: { fontSize: 10, fontWeight: '700', marginBottom: 4, marginLeft: 6 },
  msgAvatar: { width: normalize(28), height: normalize(28), borderRadius: normalize(14), marginRight: 8, alignSelf: 'flex-end', backgroundColor: '#e5e7eb' },
  imageContainer: { maxWidth: '100%', borderRadius: 12, overflow: 'hidden', backgroundColor: '#e5e7eb' },
  imageMsg: { borderRadius: 12 },
  downloadOverlay: { position: 'absolute', right: 8, bottom: 8, width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(0,0,0,0.36)', alignItems: 'center', justifyContent: 'center' },
  fileMsg: { flexDirection: 'row', alignItems: 'center', minWidth: isCompact ? 0 : 210, maxWidth: 260, padding: 10 },
  fileIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginRight: 10 },
  fileInfo: { flex: 1, paddingRight: 6 },
  fileName: { fontSize: normalize(14), fontWeight: '700' },
  fileSize: { marginTop: 3, fontSize: normalize(11), lineHeight: normalize(16) },
  fileAction: { marginTop: 4, fontSize: normalize(11), fontWeight: '700' },
  videoContainer: { width: 220, maxWidth: '100%', borderRadius: 12, overflow: 'hidden', backgroundColor: '#e5e7eb' },
  videoThumbnail: { width: '100%', height: 180, backgroundColor: '#d1d5db' },
  videoOverlay: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' },
  videoPlayButton: { width: 38, height: 38, borderRadius: 19, backgroundColor: 'rgba(0,0,0,0.38)', alignItems: 'center', justifyContent: 'center' },
  videoMeta: { paddingHorizontal: 10, paddingVertical: 8, backgroundColor: 'rgba(17,24,39,0.12)' },
  videoMetaText: { fontSize: normalize(12), color: '#fff', fontWeight: '600' },
  videoMetaSubText: { fontSize: normalize(10), color: 'rgba(255,255,255,0.75)', marginTop: 2 },
  whatsappAudioContainer: { flexDirection: 'row', alignItems: 'center', minWidth: isCompact ? 0 : 200, maxWidth: 260 },
  audioAvatar: { width: 24, height: 24, borderRadius: 12, marginRight: 8, backgroundColor: '#e5e7eb' },
  playButtonCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', marginRight: 8 },
  audioWaveformContainer: { flex: 1, minWidth: isCompact ? 48 : 120 },
  waveformTrack: { height: 24, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', overflow: 'hidden' },
  waveformBar: { width: 2, borderRadius: 1, marginHorizontal: 1 },
  audioInfoRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 5 },
  audioTime: { fontSize: 11, fontWeight: '600' },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: isCompact ? 6 : 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.surface,
  },
  inputBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 22,
    backgroundColor: isDark ? '#1f2937' : '#f3f4f6',
    paddingHorizontal: 14,
    paddingRight: 12,
    minHeight: normalize(44),
    marginRight: 8,
  },
  textInput: { flex: 1, maxHeight: normalize(120), fontSize: normalize(15), color: colors.text.primary, paddingVertical: 10, textAlignVertical: 'top' },
  iconButton: { minWidth: 44, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginHorizontal: 1 },
  inlineIconButton: { width: 30, height: 40, alignItems: 'center', justifyContent: 'center', marginRight: 4 },
  quickActionTray: { flexDirection: 'row', justifyContent: 'space-around', paddingHorizontal: 10, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth },
  quickAction: { alignItems: 'center', justifyContent: 'center', minWidth: 78, minHeight: 72 },
  quickActionIcon: { width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  quickActionLabel: { fontSize: normalize(11), fontWeight: '600', marginTop: 5 },
  stickerPanel: { maxHeight: 250, borderTopWidth: StyleSheet.hairlineWidth, flexShrink: 0 },
  stickerPanelHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingTop: 10, paddingBottom: 6 },
  stickerPanelTitle: { fontSize: normalize(13), fontWeight: '800' },
  stickerCategoryRow: { minHeight: 48, alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, gap: 8 },
  stickerCategory: { minHeight: 36, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 7, borderRadius: 18, borderWidth: 1 },
  stickerCategoryText: { fontSize: normalize(12), fontWeight: '800' },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-start', paddingHorizontal: 8, paddingBottom: 8 },
  stickerOption: { width: '12.5%', minWidth: 38, height: 42, alignItems: 'center', justifyContent: 'center' },
  stickerText: { fontSize: 25 },
  replyComposer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 14, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  replyComposerText: { flex: 1, fontSize: normalize(12), fontWeight: '600', lineHeight: normalize(18) },
  forwardChatRow: { flexDirection: 'row', alignItems: 'center', minHeight: 58, gap: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  forwardChatAvatar: { width: 38, height: 38, borderRadius: 19, backgroundColor: colors.border },
  forwardChatName: { flex: 1, fontSize: normalize(14), fontWeight: '700', color: colors.text.primary },
  recordingButton: { backgroundColor: '#d93025' },
  recordingTime: { color: '#d93025', fontSize: normalize(12), fontWeight: '700', marginHorizontal: 4 },
  sendButton: { width: normalize(46), height: normalize(46), borderRadius: normalize(23), backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  actionSheetOverlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  actionSheet: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 24, borderTopLeftRadius: 22, borderTopRightRadius: 22, backgroundColor: colors.surface },
  actionSheetTitle: { paddingVertical: 10, fontSize: normalize(14), fontWeight: '700', color: colors.text.secondary, textAlign: 'center' },
  actionSheetButton: { minHeight: 48, justifyContent: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  actionSheetButtonText: { fontSize: normalize(16), fontWeight: '600', color: colors.text.primary, textAlign: 'center' },
  destructiveAction: { color: '#dc2626' },
  wallpaperGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', paddingVertical: 8 },
  wallpaperOption: { width: '31%', aspectRatio: 1, borderRadius: 12, overflow: 'hidden', marginBottom: 12, borderWidth: 2, borderColor: 'transparent' },
  wallpaperOptionSelected: { borderColor: colors.primary },
  wallpaperPreview: { width: '100%', height: '100%' },
  wallpaperLabel: { position: 'absolute', right: 0, bottom: 0, left: 0, paddingVertical: 3, backgroundColor: 'rgba(0,0,0,0.5)', color: '#fff', fontSize: normalize(10), fontWeight: '700', textAlign: 'center' },
});

export default function ChatScreen({ navigation, route }: any) {
  const { colors, isDark, normalize } = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const { t } = useLanguage();
  const { user: currentUser } = useUser();
  const insets = useSafeAreaInsets();
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const chatId = route?.params?.chatId || route?.params?.id;
  const styles = createStyles(colors, normalize, isDark, windowWidth < 380);
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [playbackStatus, setPlaybackStatus] = useState<Record<string, any>>({});
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number | undefined>>({});
  const [downloadedFiles, setDownloadedFiles] = useState<Record<string, string>>({});
  const [chatInfo, setChatInfo] = useState<any>(null);
  const [isChatFavorite, setIsChatFavorite] = useState(false);
  const [selectedMessage, setSelectedMessage] = useState<any>(null);
  const [replyMessage, setReplyMessage] = useState<any>(null);
  const [messageToForward, setMessageToForward] = useState<any>(null);
  const [forwardChats, setForwardChats] = useState<any[]>([]);
  const [isLoadingForwardChats, setIsLoadingForwardChats] = useState(false);
  const [forwardingChatId, setForwardingChatId] = useState<string | null>(null);
  const [isWallpaperPickerOpen, setIsWallpaperPickerOpen] = useState(false);
  const [isAttachmentMenuOpen, setIsAttachmentMenuOpen] = useState(false);
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [stickerCategory, setStickerCategory] = useState<keyof typeof STICKER_CATEGORIES>('Réactions');
  const [wallpaperId, setWallpaperId] = useState('default');
  const [customWallpaperUri, setCustomWallpaperUri] = useState<string | null>(null);
  const [sound, setSound] = useState<Audio.Sound | null>(null);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [recording, setRecording] = useState<Audio.Recording | null>(null);
  const [recordingDuration, setRecordingDuration] = useState(0);
  const [peerStatus, setPeerStatus] = useState(route?.params?.peerStatus || 'offline');
  const [peerLastSeen, setPeerLastSeen] = useState(route?.params?.peerLastSeen || null);
  const [typingUserId, setTypingUserId] = useState<string | null>(null);
  const flatListRef = useRef<FlatList>(null);
  const messageInputRef = useRef<TextInput>(null);
  const recordingRef = useRef<Audio.Recording | null>(null);
  const messagesRef = useRef(messages);
  const pendingMessageActionsRef = useRef(new Set<string>());
  const confirmedDeletesRef = useRef(new Set<string>());
  const confirmedReactionsRef = useRef(new Set<string>());
  const pendingMediaCountRef = useRef(0);
  const localTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const remoteTypingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLocallyTypingRef = useRef(false);
  const typingUserIdRef = useRef<string | null>(null);
  messagesRef.current = messages;

  const currentChatName = route?.params?.name || chatInfo?.name || 'Conversation';
  const currentChatAvatar = route?.params?.avatar || chatInfo?.avatar_url || chatInfo?.avatar || null;
  const isGroupChat = Boolean(route?.params?.isGroup || chatInfo?.type === 'group');
  const peerUser = chatInfo?.participants?.find((participant: any) => (
    String(participant.id) === String(route?.params?.peerUserId)
  )) || chatInfo?.participants?.find((participant: any) => (
    String(participant.id) !== String(currentUser?.id)
  ));
  const peerUserId = route?.params?.peerUserId || peerUser?.id;
  const isPeerOnline = Boolean(peerStatus && String(peerStatus).toLowerCase() !== 'offline');
  const typingParticipant = chatInfo?.participants?.find((participant: any) => (
    String(participant.id) === String(typingUserId)
  ));
  const headerSubtitle = typingUserId
    ? (isGroupChat && typingParticipant?.full_name
      ? `${typingParticipant.full_name} ${t('typing')}`
      : t('someoneTyping'))
    : isGroupChat
      ? `${chatInfo?.participants?.length || 0} participants`
      : isPeerOnline
        ? t('online')
        : peerLastSeen && !Number.isNaN(new Date(peerLastSeen).getTime())
          ? t('offlineSince').replace('{time}', safeDate(peerLastSeen).toLocaleString([], {
              day: '2-digit',
              month: '2-digit',
              hour: '2-digit',
              minute: '2-digit',
            }))
          : t('offline');
  const wallpaperStorageKey = `chat-wallpaper:${currentUser?.id || 'guest'}:${chatId || 'unknown'}`;
  const selectedWallpaper = PRESET_WALLPAPERS.find((wallpaper) => wallpaper.id === wallpaperId) || PRESET_WALLPAPERS[0];
  const wallpaperSource = customWallpaperUri ? { uri: customWallpaperUri } : selectedWallpaper.image;

  const stopTypingIndicator = useCallback(() => {
    if (localTypingTimeoutRef.current) {
      clearTimeout(localTypingTimeoutRef.current);
      localTypingTimeoutRef.current = null;
    }
    if (isLocallyTypingRef.current && chatId) {
      socketService.stopTyping(String(chatId));
      isLocallyTypingRef.current = false;
    }
  }, [chatId]);

  const handleInputChange = useCallback((value: string) => {
    setInput(value);
    if (!chatId) return;
    if (!value.trim()) {
      stopTypingIndicator();
      return;
    }

    if (!isLocallyTypingRef.current) {
      socketService.startTyping(String(chatId));
      isLocallyTypingRef.current = true;
    }
    if (localTypingTimeoutRef.current) clearTimeout(localTypingTimeoutRef.current);
    localTypingTimeoutRef.current = setTimeout(() => {
      socketService.stopTyping(String(chatId));
      isLocallyTypingRef.current = false;
      localTypingTimeoutRef.current = null;
    }, 1400);
  }, [chatId, stopTypingIndicator]);

  const loadMessages = useCallback(async () => {
    if (!chatId) return;
    setIsLoading(true);
    try {
      const res = await apiService.getMessages(chatId, 1, 50);
      const nextItems = Array.isArray(res?.data) ? res.data.map((item: any) => dedupePayload(item)) : [];
      setMessages(nextItems);
      const readRes = await apiService.markMessagesAsRead(chatId);
      if (!readRes.success) {
        console.error('Unable to mark the opened chat as read:', readRes.error);
      }
    } catch (error) {
      console.error('Error fetching messages', error);
    } finally {
      setIsLoading(false);
    }
  }, [chatId]);

  useEffect(() => {
    if (chatId) loadMessages();
  }, [chatId, loadMessages]);

  useEffect(() => {
    const showSubscription = Keyboard.addListener('keyboardDidShow', () => setIsKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener('keyboardDidHide', () => setIsKeyboardVisible(false));

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!chatId) return;

    const loadChatInfo = async () => {
      const res = await apiService.getChat(chatId);
      if (!res?.success) {
        console.error('Error fetching chat details', res?.error);
        return;
      }
      setChatInfo(res.data);
      setIsChatFavorite(Boolean(res.data?.is_favorite));
    };

    loadChatInfo().catch((error) => {
      console.error('Error fetching chat details', error);
    });
  }, [chatId]);

  useEffect(() => {
    if (!chatId) return;
    let isActive = true;
    setWallpaperId('default');
    setCustomWallpaperUri(null);

    const loadWallpaper = async () => {
      try {
        const savedValue = await AsyncStorage.getItem(wallpaperStorageKey);
        if (!savedValue || !isActive) return;
        const savedWallpaper = JSON.parse(savedValue);
        if (typeof savedWallpaper?.wallpaperId === 'string') {
          setWallpaperId(savedWallpaper.wallpaperId);
        }
        if (typeof savedWallpaper?.customWallpaperUri === 'string') {
          setCustomWallpaperUri(savedWallpaper.customWallpaperUri);
        }
      } catch (error) {
        console.error('Unable to load chat wallpaper', error);
      }
    };

    loadWallpaper();
    return () => {
      isActive = false;
    };
  }, [chatId, wallpaperStorageKey]);

  useEffect(() => {
    if (!chatId) return;

    const onNewMessage = (payload: any) => {
      const incoming = payload?.message ?? payload;
      const incomingChatId = incoming?.chat_id ?? incoming?.chatId ?? payload?.chatId;
      if (!incoming || String(incomingChatId) !== String(chatId)) return;
      const next = dedupePayload(incoming);
      const clientMessageId = next.metadata?.client_message_id;
      setMessages((prev) => {
        const optimisticIndex = clientMessageId
          ? prev.findIndex((message) => message.metadata?.client_message_id === clientMessageId)
          : -1;
        if (optimisticIndex >= 0) {
          return prev.map((message, index) => index === optimisticIndex ? next : message);
        }
        const existingIndex = prev.findIndex((message) => String(message.id) === String(next.id));
        if (existingIndex >= 0) {
          return prev.map((message, index) => index === existingIndex ? next : message);
        }
        return [...prev, next];
      });

      const senderId = incoming.sender_id || incoming.user_id || incoming.author_id;
      if (senderId && String(senderId) !== String(currentUser?.id)) {
        void apiService.markMessagesAsRead(chatId).then(response => {
          if (!response.success) {
            console.error('Unable to mark the incoming message as read:', response.error);
          }
        }).catch(error => {
          console.error('Unable to mark the incoming message as read:', error);
        });
      }
    };

    socketService.on('new_message', onNewMessage);
    return () => socketService.off('new_message', onNewMessage);
  }, [chatId, currentUser?.id]);

  useEffect(() => {
    const onMessageDeleted = (payload: any) => {
      if (String(payload?.chatId ?? payload?.chat_id) !== String(chatId) || !payload?.messageId) return;
      const messageId = String(payload.messageId);
      if (pendingMessageActionsRef.current.has(`delete:${messageId}`)) {
        confirmedDeletesRef.current.add(messageId);
      }
      const deletedMessage = payload.message ? dedupePayload(payload.message) : null;
      setMessages((prev) => prev.map((message) => (
        String(message.id) === messageId
          ? deletedMessage || {
              ...message,
              content: '🚫 Ce message a été supprimé',
              type: 'text',
              file_url: null,
              media_url: null,
              metadata: {},
            }
          : message
      )));
    };

    socketService.on('message_deleted', onMessageDeleted);
    return () => socketService.off('message_deleted', onMessageDeleted);
  }, [chatId]);

  useEffect(() => {
    const onReaction = (payload: any) => {
      if (!payload?.messageId || !Array.isArray(payload.likes)) return;
      const messageId = String(payload.messageId);
      if (pendingMessageActionsRef.current.has(`like:${messageId}`)) {
        confirmedReactionsRef.current.add(messageId);
      }
      setMessages((prev) => prev.map((message) => (
        String(message.id) === messageId
          ? { ...message, likes: payload.likes }
          : message
      )));
    };

    socketService.on('message_reaction', onReaction);
    return () => socketService.off('message_reaction', onReaction);
  }, []);

  useEffect(() => {
    return () => {
      if (sound) {
        sound.unloadAsync().catch(() => {});
      }
    };
  }, [sound]);

  useEffect(() => {
    return () => {
      if (recordingRef.current) {
        recordingRef.current.stopAndUnloadAsync().catch((error) => {
          console.error('Voice recording cleanup failed', error);
        });
      }
    };
  }, []);

  const shareMessage = useCallback(async (item: any) => {
    const normalized = dedupePayload(item);
    const fileUrl = getFullUrl(normalized.file_url || normalized.media_url || normalized.localUri);
    const message = normalized.content || normalized.file_name || 'Message';
    try {
      if (Platform.OS === 'web') {
        const sharedText = [message, fileUrl].filter(Boolean).join('\n');
        if (typeof navigator.share === 'function') {
          await navigator.share({ text: sharedText });
          return;
        }
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(sharedText);
          Alert.alert('Transfert', 'Le message a été copié dans le presse-papiers.');
          return;
        }
        throw new Error('Web sharing is not available.');
      }

      await Share.share({
        message,
        ...(fileUrl ? { url: fileUrl } : {}),
      });
    } catch (error) {
      console.error('Message share failed', error);
      Alert.alert('Transfert', 'Impossible de transférer ce message.');
    }
  }, []);

  const openForwardPicker = useCallback(async (item: any) => {
    setMessageToForward(dedupePayload(item));
    setIsLoadingForwardChats(true);
    try {
      const response = await apiService.getChats(1, 100, false);
      if (!response?.success || !Array.isArray(response.data)) {
        throw new Error(response?.error || 'Impossible de charger vos conversations.');
      }
      setForwardChats(response.data.filter((chat: any) => String(chat.id) !== String(chatId)));
    } catch (error: any) {
      console.error('Unable to load chats for message forwarding:', error);
      setMessageToForward(null);
      Alert.alert('Transférer', error?.message || 'Impossible de charger vos conversations.');
    } finally {
      setIsLoadingForwardChats(false);
    }
  }, [chatId]);

  const forwardMessageToChat = useCallback(async (targetChat: any) => {
    if (!messageToForward || forwardingChatId) return;
    const source = dedupePayload(messageToForward);
    const mediaUrl = source.file_url || source.media_url || source.localUri;
    const isMedia = ['image', 'audio', 'video', 'file'].includes(source.type);
    if (isMedia && !mediaUrl) {
      Alert.alert('Transférer', 'Le fichier de ce message n’est plus disponible.');
      return;
    }

    setForwardingChatId(String(targetChat.id));
    setMessageToForward(null);
    setSelectedMessage(null);
    try {
      const clientMessageId = `${currentUser?.id || 'user'}-forward-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const response = await apiService.sendMessage(
        String(targetChat.id),
        source.content || source.file_name || 'Pièce jointe',
        source.type || 'text',
        mediaUrl ? getFullUrl(mediaUrl) || mediaUrl : undefined,
        {
          ...(isMedia ? {
            mimeType: source.mime_type || source.mimeType || 'application/octet-stream',
            fileName: source.file_name || source.filename || source.content || 'Fichier',
            fileSize: source.file_size || source.size || undefined,
          } : {}),
          client_message_id: clientMessageId,
          forwarded_from: {
            message_id: String(source.id),
            sender_name: source.sender?.full_name || source.sender_name || 'Utilisateur Acemia',
          },
        },
      );
      if (!response?.success) {
        throw new Error(response?.error || 'Le transfert du message a échoué.');
      }
    } catch (error: any) {
      console.error('Message forwarding failed:', error);
      Alert.alert('Transférer', error?.message || 'Impossible de transférer ce message.');
    } finally {
      setForwardingChatId(null);
    }
  }, [currentUser?.id, forwardingChatId, messageToForward]);

  const startReply = useCallback((item: any) => {
    const message = dedupePayload(item);
    setReplyMessage({
      id: String(message.id),
      content: message.content || message.file_name || 'Pièce jointe',
      file_name: message.file_name,
      sender_name: message.sender?.full_name || message.sender_name || 'Message',
    });
    setIsEmojiPickerOpen(false);
    setIsAttachmentMenuOpen(false);
    setSelectedMessage(null);
    requestAnimationFrame(() => messageInputRef.current?.focus());
  }, []);

  const toggleChatFavorite = useCallback(async () => {
    if (!chatId) return;
    const nextFavorite = !isChatFavorite;
    const res = await apiService.toggleFavoriteChat(chatId, nextFavorite);
    if (!res?.success) {
      Alert.alert('Favoris', res?.error || 'Impossible de modifier les favoris.');
      return;
    }
    setIsChatFavorite(nextFavorite);
  }, [chatId, isChatFavorite]);

  const deleteMessage = useCallback(async (item: any, deleteType: 'everyone' | 'me') => {
    const normalized = dedupePayload(item);
    const messageId = String(normalized.id);
    const actionKey = `delete:${messageId}`;
    if (pendingMessageActionsRef.current.has(actionKey)) return;

    const originalIndex = messagesRef.current.findIndex((message) => String(message.id) === messageId);
    if (originalIndex < 0) return;
    const originalMessage = messagesRef.current[originalIndex];
    const deletedMessage = {
      ...normalized,
      content: 'Ce message a été supprimé',
      type: 'text',
      file_url: null,
      fileUrl: null,
      media_url: null,
      mediaUrl: null,
      media_file_url: null,
      localUri: null,
      url: null,
      file: null,
      attachment: null,
      file_name: '',
      fileName: '',
      filename: '',
      mime_type: '',
      mimeType: '',
      file_size: null,
      size: null,
      metadata: {},
      file_metadata: {},
    };

    pendingMessageActionsRef.current.add(actionKey);
    confirmedDeletesRef.current.delete(messageId);
    setMessages((prev) => deleteType === 'me'
      ? prev.filter((message) => String(message.id) !== messageId)
      : prev.map((message) => String(message.id) === messageId ? deletedMessage : message));

    try {
      const res = await apiService.deleteMessage(messageId, deleteType);
      if (!res?.success) {
        throw new Error(res?.error || 'Impossible de supprimer ce message.');
      }
    } catch (error: any) {
      if (confirmedDeletesRef.current.has(messageId)) return;
      console.error('Message deletion failed:', error);
      setMessages((prev) => {
        const existingIndex = prev.findIndex((message) => String(message.id) === messageId);
        if (existingIndex >= 0) {
          return prev.map((message) => String(message.id) === messageId ? originalMessage : message);
        }
        const restored = [...prev];
        restored.splice(Math.min(originalIndex, restored.length), 0, originalMessage);
        return restored;
      });
      Alert.alert('Suppression', error?.message || 'Impossible de supprimer ce message.');
    } finally {
      pendingMessageActionsRef.current.delete(actionKey);
      confirmedDeletesRef.current.delete(messageId);
    }
  }, []);

  const likeMessage = useCallback(async (item: any) => {
    const normalized = dedupePayload(item);
    const messageId = String(normalized.id);
    const actionKey = `like:${messageId}`;
    const userId = currentUser?.id;
    if (!userId || pendingMessageActionsRef.current.has(actionKey)) return;

    const currentMessage = messagesRef.current.find((message) => String(message.id) === messageId);
    if (!currentMessage) return;
    const previousLikes = Array.isArray(currentMessage.likes) ? currentMessage.likes : [];
    const isLiked = previousLikes.some((like: string | number) => String(like) === String(userId));
    const optimisticLikes = isLiked
      ? previousLikes.filter((like: string | number) => String(like) !== String(userId))
      : [...previousLikes, userId];

    pendingMessageActionsRef.current.add(actionKey);
    confirmedReactionsRef.current.delete(messageId);
    setMessages((prev) => prev.map((message) => (
      String(message.id) === messageId ? { ...message, likes: optimisticLikes } : message
    )));

    try {
      const res = await apiService.reactToMessage(messageId);
      if (!res?.success || !Array.isArray(res.data?.likes)) {
        throw new Error(res?.error || 'Impossible de modifier le j’aime de ce message.');
      }
      setMessages((prev) => prev.map((message) => (
        String(message.id) === messageId ? { ...message, likes: res.data.likes } : message
      )));
    } catch (error: any) {
      if (confirmedReactionsRef.current.has(messageId)) return;
      console.error('Message reaction failed:', error);
      setMessages((prev) => prev.map((message) => (
        String(message.id) === messageId ? { ...message, likes: previousLikes } : message
      )));
      Alert.alert('J’aime', error?.message || 'Impossible de modifier le j’aime de ce message.');
    } finally {
      pendingMessageActionsRef.current.delete(actionKey);
      confirmedReactionsRef.current.delete(messageId);
    }
  }, [currentUser?.id]);

  const handleMessageLongPress = useCallback((item: any) => {
    const normalized = dedupePayload(item);
    setSelectedMessage(normalized);
  }, []);

  const playAudio = useCallback(async (item: any) => {
    const normalized = dedupePayload(item);
    const url = getFullUrl(normalized.file_url || normalized.media_url || normalized.localUri);
    if (!url) return;

    try {
      if (sound && playingId === normalized.id) {
        const status = await sound.getStatusAsync();
        if (status.isLoaded && status.isPlaying) {
          await sound.pauseAsync();
          setPlayingId(null);
          setPlaybackStatus((prev) => ({ ...prev, [normalized.id]: { ...prev[normalized.id], isPlaying: false, positionMillis: status.positionMillis || 0, durationMillis: status.durationMillis || prev[normalized.id]?.durationMillis || 0 } }));
          return;
        }
      }

      if (sound) {
        await sound.unloadAsync();
      }

      const { sound: nextSound } = await Audio.Sound.createAsync({ uri: url }, { shouldPlay: true }, (status) => {
        if (status.isLoaded) {
          setPlaybackStatus((prev) => ({
            ...prev,
            [normalized.id]: {
              isPlaying: status.isPlaying,
              positionMillis: status.positionMillis || 0,
              durationMillis: status.durationMillis || prev[normalized.id]?.durationMillis || 0,
            },
          }));
        }
      });

      setSound(nextSound);
      setPlayingId(normalized.id);
      setPlaybackStatus((prev) => ({ ...prev, [normalized.id]: { isPlaying: true, positionMillis: 0, durationMillis: prev[normalized.id]?.durationMillis || 0 } }));
      await nextSound.playAsync();
    } catch (error) {
      console.error('Audio playback error', error);
      Alert.alert('Audio', 'Unable to play this audio file.');
    }
  }, [playingId, sound]);

  const downloadFile = useCallback(async (item: any) => {
    const normalized = dedupePayload(item);
    const targetUrl = getFullUrl(normalized.file_url || normalized.media_url || normalized.localUri);
    if (!targetUrl) return;

    const existingLocal = downloadedFiles[normalized.id];
    if (existingLocal) {
      await Sharing.shareAsync(existingLocal, { mimeType: normalized.mime_type || '*/*', UTI: normalized.mime_type || undefined });
      return;
    }

    if (downloadProgress[normalized.id] !== undefined && downloadProgress[normalized.id] !== -1) return;

    setDownloadProgress((prev) => ({ ...prev, [normalized.id]: 0 }));

    try {
      const safeName = `${encodeURIComponent(String(normalized.id))}-${encodeURIComponent(normalized.file_name || 'file')}`;
      const fileUri = `${FileSystem.cacheDirectory || FileSystem.documentDirectory}${safeName}`;
      const result = await FileSystem.downloadAsync(targetUrl, fileUri);
      setDownloadedFiles((prev) => ({ ...prev, [normalized.id]: result.uri }));
      setDownloadProgress((prev) => ({ ...prev, [normalized.id]: 1 }));

      if (Platform.OS !== 'web') {
        await Sharing.shareAsync(result.uri, { mimeType: normalized.mime_type || '*/*', UTI: normalized.mime_type || undefined });
      } else {
        await Share.share({ url: result.uri, message: normalized.file_name || 'Shared file' });
      }
      setDownloadProgress((prev) => {
        const next = { ...prev };
        delete next[normalized.id];
        return next;
      });
    } catch (error) {
      console.error('Download error', error);
      setDownloadProgress((prev) => ({ ...prev, [normalized.id]: -1 }));
      Alert.alert('Download failed', 'Unable to download the file for this message.');
    }
  }, [downloadProgress, downloadedFiles]);

  const submitTextMessage = useCallback(async (content: string, clientMessageId: string, optimisticId: string, replyTo?: any) => {
    try {
      const res = await apiService.sendMessage(chatId, content, 'text', undefined, {
        client_message_id: clientMessageId,
        ...(replyTo ? { reply_to: replyTo } : {}),
      });
      if (!res?.success || !res.data) {
        throw new Error(res?.error || 'Le message n’a pas pu être envoyé.');
      }

      const savedMessage = dedupePayload(res.data);
      setMessages((prev) => {
        const pendingIndex = prev.findIndex((message) => String(message.id) === optimisticId);
        if (pendingIndex >= 0) {
          return prev.map((message, index) => index === pendingIndex ? savedMessage : message);
        }
        return prev.map((message) => (
          String(message.id) === String(savedMessage.id) ? savedMessage : message
        ));
      });
    } catch (error: any) {
      console.error('Send message error', error);
      const alreadyDelivered = messagesRef.current.some((message) => (
        message.metadata?.client_message_id === clientMessageId && String(message.id) !== optimisticId
      ));
      if (alreadyDelivered) return;

      setMessages((prev) => prev.map((message) => (
        String(message.id) === optimisticId ? { ...message, status: 'failed' } : message
      )));
      Alert.alert('Échec de l’envoi', error?.message || 'Touchez le message pour réessayer.');
    }
  }, [chatId]);

  const uploadAndSendMediaMessage = useCallback(async (
    asset: any,
    uploadType: 'image' | 'audio' | 'document',
    messageType: 'image' | 'audio' | 'file',
    content: string,
    metadata: Record<string, any> = {},
    pending?: { clientMessageId?: string; optimisticId?: string },
  ) => {
    if (!chatId || !asset?.uri) {
      throw new Error('Le fichier sélectionné n’est plus disponible.');
    }

    const clientMessageId = pending?.clientMessageId ||
      `${currentUser?.id || 'user'}-media-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticId = pending?.optimisticId || `pending-${clientMessageId}`;
    const fileName = asset.name || asset.fileName || `fichier-${Date.now()}`;
    const mimeType = asset.mimeType || asset.type || (
      messageType === 'image' ? 'image/jpeg' : messageType === 'audio' ? 'audio/mp4' : 'application/octet-stream'
    );
    const fileSize = asset.fileSize ?? asset.size ?? null;
    const optimisticMessage = dedupePayload({
      id: optimisticId,
      chat_id: String(chatId),
      sender_id: currentUser?.id,
      sender: {
        id: currentUser?.id,
        full_name: currentUser?.full_name || 'Moi',
        avatar_url: currentUser?.avatar_url || null,
      },
      content,
      type: messageType,
      file_url: asset.uri,
      localUri: asset.uri,
      file_name: fileName,
      file_size: fileSize,
      mime_type: mimeType,
      status: 'sending',
      created_at: new Date().toISOString(),
      metadata: {
        ...metadata,
        client_message_id: clientMessageId,
        fileName,
        fileSize,
        mimeType,
      },
    });

    pendingMediaCountRef.current += 1;
    setIsSending(true);
    setMessages((prev) => {
      const existingIndex = prev.findIndex((message) => (
        String(message.id) === optimisticId ||
        message.metadata?.client_message_id === clientMessageId
      ));
      if (existingIndex >= 0) {
        return prev.map((message, index) => index === existingIndex ? optimisticMessage : message);
      }
      return [...prev, optimisticMessage];
    });
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));

    try {
      const uploadRes = await apiService.uploadFile({
        uri: asset.uri,
        name: fileName,
        fileName,
        type: mimeType,
        mimeType,
        fileSize,
      }, uploadType, String(chatId));
      const uploadedFileUrl = uploadRes.data?.fileUrl || uploadRes.data?.url;
      if (!uploadRes?.success || !uploadedFileUrl) {
        throw new Error(uploadRes?.error || 'Le fichier n’a pas pu être téléversé.');
      }

      const uploadedFileName = uploadRes.data?.fileName || fileName;
      const uploadedMimeType = uploadRes.data?.mimeType || mimeType;
      const uploadedFileSize = uploadRes.data?.fileSize ?? fileSize;
      const sendRes = await apiService.sendMessage(
        String(chatId),
        content,
        messageType,
        uploadedFileUrl,
        {
          ...metadata,
          client_message_id: clientMessageId,
          fileName: uploadedFileName,
          fileSize: uploadedFileSize,
          mimeType: uploadedMimeType,
        },
      );
      if (!sendRes?.success || !sendRes.data) {
        throw new Error(sendRes?.error || 'Le message n’a pas pu être envoyé.');
      }

      const savedMessage = dedupePayload({
        ...sendRes.data,
        chat_id: String(chatId),
        localUri: asset.uri,
        file_url: sendRes.data.file_url || uploadedFileUrl,
        file_name: sendRes.data.file_name || uploadedFileName,
        file_size: sendRes.data.file_size ?? uploadedFileSize,
        mime_type: sendRes.data.mime_type || uploadedMimeType,
        sender: sendRes.data.sender || optimisticMessage.sender,
        sender_name: sendRes.data.sender_name || optimisticMessage.sender.full_name,
        sender_avatar: sendRes.data.sender_avatar || optimisticMessage.sender.avatar_url,
        metadata: {
          ...metadata,
          ...(sendRes.data.metadata || {}),
          client_message_id: clientMessageId,
          fileName: uploadedFileName,
          fileSize: uploadedFileSize,
          mimeType: uploadedMimeType,
        },
        status: sendRes.data.status || 'sent',
      });

      setMessages((prev) => {
        const existingIndex = prev.findIndex((message) => (
          String(message.id) === optimisticId ||
          message.metadata?.client_message_id === clientMessageId ||
          String(message.id) === String(savedMessage.id)
        ));
        if (existingIndex >= 0) {
          return prev.map((message, index) => index === existingIndex ? savedMessage : message);
        }
        return [...prev, savedMessage];
      });
    } catch (error) {
      const wasDelivered = messagesRef.current.some((message) => (
        message.metadata?.client_message_id === clientMessageId &&
        String(message.id) !== optimisticId
      ));
      if (!wasDelivered) {
        setMessages((prev) => prev.map((message) => (
          String(message.id) === optimisticId ? { ...message, status: 'failed' } : message
        )));
      }
      throw error;
    } finally {
      pendingMediaCountRef.current = Math.max(0, pendingMediaCountRef.current - 1);
      setIsSending(pendingMediaCountRef.current > 0);
    }
  }, [chatId, currentUser?.avatar_url, currentUser?.full_name, currentUser?.id]);

  const sendMessage = useCallback(() => {
    if (!chatId || !input.trim()) return;
    stopTypingIndicator();
    const content = input.trim();
    const clientMessageId = `${currentUser?.id || 'user'}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimisticId = `pending-${clientMessageId}`;
    const optimisticMessage = {
      id: optimisticId,
      chat_id: chatId,
      sender_id: currentUser?.id,
      sender: {
        id: currentUser?.id,
        full_name: currentUser?.full_name || 'Moi',
        avatar_url: currentUser?.avatar_url || null,
      },
      content,
      type: 'text',
      status: 'sending',
      created_at: new Date().toISOString(),
      metadata: {
        client_message_id: clientMessageId,
        ...(replyMessage ? { reply_to: replyMessage } : {}),
      },
    };

    setInput('');
    setReplyMessage(null);
    setMessages((prev) => [...prev, optimisticMessage]);
    requestAnimationFrame(() => flatListRef.current?.scrollToEnd({ animated: true }));

    void submitTextMessage(content, clientMessageId, optimisticId, replyMessage);
  }, [chatId, currentUser?.avatar_url, currentUser?.full_name, currentUser?.id, input, replyMessage, stopTypingIndicator, submitTextMessage]);

  const retryMessage = useCallback((item: any) => {
    const normalized = dedupePayload(item);
    const clientMessageId = normalized.metadata?.client_message_id;
    const optimisticId = String(normalized.id);
    if (!clientMessageId || !chatId) return;

    if (normalized.type === 'text') {
      setMessages((prev) => prev.map((message) => (
        String(message.id) === optimisticId ? { ...message, status: 'sending' } : message
      )));
      void submitTextMessage(normalized.content, clientMessageId, optimisticId, normalized.metadata?.reply_to);
      return;
    }

    if (!normalized.localUri) {
      Alert.alert('Échec de l’envoi', 'Le fichier temporaire n’est plus disponible. Sélectionnez-le à nouveau.');
      return;
    }

    const uploadType = normalized.type === 'image' ? 'image' : normalized.type === 'audio' ? 'audio' : 'document';
    const fallbackMimeType = normalized.type === 'image'
      ? 'image/jpeg'
      : normalized.type === 'audio'
        ? 'audio/mp4'
        : 'application/octet-stream';
    void uploadAndSendMediaMessage(
      {
        uri: normalized.localUri,
        name: normalized.file_name || normalized.content,
        mimeType: normalized.mime_type || fallbackMimeType,
        size: normalized.file_size,
      },
      uploadType,
      normalized.type,
      normalized.content,
      normalized.metadata,
      { clientMessageId, optimisticId },
    ).catch((error: any) => {
      console.error('Media message retry failed:', error);
      Alert.alert('Échec de l’envoi', error?.message || 'Touchez le message pour réessayer.');
    });
  }, [chatId, submitTextMessage, uploadAndSendMediaMessage]);

  useEffect(() => {
    if (!chatId) return;
    const joinChat = () => socketService.joinChat(String(chatId));
    socketService.on('authenticated', joinChat);
    if (socketService.isSocketAuthenticated()) joinChat();

    return () => {
      socketService.off('authenticated', joinChat);
      socketService.leaveChat(String(chatId));
      stopTypingIndicator();
    };
  }, [chatId, stopTypingIndicator]);

  useEffect(() => {
    if (!peerUserId || isGroupChat) return;
    const onUserStatusChanged = (payload: any) => {
      if (String(payload?.userId) !== String(peerUserId)) return;
      setPeerStatus(payload.status || 'offline');
      setPeerLastSeen(payload.lastSeen || null);
    };

    socketService.on('user_status_changed', onUserStatusChanged);
    return () => socketService.off('user_status_changed', onUserStatusChanged);
  }, [isGroupChat, peerUserId]);

  useEffect(() => {
    if (!chatId) return;
    const matchesChat = (payload: any) => String(payload?.chatId ?? payload?.chat_id) === String(chatId);
    const onUserTyping = (payload: any) => {
      if (!matchesChat(payload) || !payload?.userId || String(payload.userId) === String(currentUser?.id)) return;
      const nextTypingUserId = String(payload.userId);
      typingUserIdRef.current = nextTypingUserId;
      setTypingUserId(nextTypingUserId);
      if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
      remoteTypingTimeoutRef.current = setTimeout(() => {
        typingUserIdRef.current = null;
        setTypingUserId(null);
        remoteTypingTimeoutRef.current = null;
      }, 5000);
    };
    const onUserStoppedTyping = (payload: any) => {
      if (!matchesChat(payload)) return;
      if (payload?.userId && String(payload.userId) !== typingUserIdRef.current) return;
      if (remoteTypingTimeoutRef.current) {
        clearTimeout(remoteTypingTimeoutRef.current);
        remoteTypingTimeoutRef.current = null;
      }
      typingUserIdRef.current = null;
      setTypingUserId(null);
    };

    socketService.on('user_typing', onUserTyping);
    socketService.on('user_stopped_typing', onUserStoppedTyping);
    return () => {
      socketService.off('user_typing', onUserTyping);
      socketService.off('user_stopped_typing', onUserStoppedTyping);
      if (remoteTypingTimeoutRef.current) clearTimeout(remoteTypingTimeoutRef.current);
    };
  }, [chatId, currentUser?.id]);

  useEffect(() => {
    if (!peerUser) return;
    setPeerStatus(peerUser.status || 'offline');
    setPeerLastSeen(peerUser.last_seen || null);
  }, [peerUser?.id, peerUser?.last_seen, peerUser?.status]);

  const startVoiceRecording = useCallback(async () => {
    if (Platform.OS === 'web') {
      Alert.alert('Messages vocaux', 'L’enregistrement vocal est disponible dans l’application mobile.');
      return;
    }

    try {
      const permission = await Audio.requestPermissionsAsync();
      if (!permission.granted) {
        Alert.alert('Autorisation du micro', 'Autorisez l’accès au microphone pour enregistrer un message vocal.');
        return;
      }

      await Audio.setAudioModeAsync({
        allowsRecordingIOS: true,
        playsInSilentModeIOS: true,
      });

      setRecordingDuration(0);
      const result = await Audio.Recording.createAsync(
        Audio.RecordingOptionsPresets.HIGH_QUALITY,
        (status) => {
          if (status.isRecording) setRecordingDuration(status.durationMillis || 0);
        }
      );
      recordingRef.current = result.recording;
      setRecording(result.recording);
    } catch (error) {
      console.error('Voice recording start failed', error);
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch((modeError) => {
        console.error('Unable to reset audio mode after recording setup', modeError);
      });
      Alert.alert('Échec de l’enregistrement', 'Impossible de démarrer l’enregistrement vocal.');
    }
  }, []);

  const stopVoiceRecording = useCallback(async () => {
    if (!recording || !chatId) return;
    const activeRecording = recording;
    recordingRef.current = null;
    setRecording(null);

    try {
      await activeRecording.stopAndUnloadAsync();
      const uri = activeRecording.getURI();
      const status = await activeRecording.getStatusAsync();
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false });

      if (!uri) throw new Error('The recording file was not created.');

      const durationMillis = status.durationMillis || recordingDuration;
      await uploadAndSendMediaMessage({
        uri,
        name: `voice-${Date.now()}.m4a`,
        mimeType: 'audio/mp4',
      }, 'audio', 'audio', 'Message vocal', {
        duration: Math.round(durationMillis / 1000),
      });
    } catch (error: any) {
      console.error('Voice message send failed', error);
      Alert.alert('Message vocal', error.message || 'Impossible d’envoyer le message vocal.');
    } finally {
      await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch((error) => {
        console.error('Unable to reset audio mode', error);
      });
      setRecordingDuration(0);
    }
  }, [chatId, recording, recordingDuration, uploadAndSendMediaMessage]);

  const sendImage = useCallback(async (selected: ImagePicker.ImagePickerAsset) => {
    if (!chatId) return;
    try {
      const photoName = selected.fileName || `photo-${Date.now()}.jpg`;
      await uploadAndSendMediaMessage({
        uri: selected.uri,
        name: photoName,
        fileName: photoName,
        mimeType: selected.mimeType || 'image/jpeg',
        fileSize: selected.fileSize,
      }, 'image', 'image', photoName);
    } catch (error: any) {
      console.error('Photo send failed', error);
      Alert.alert('Échec de l’envoi', error?.message || 'Impossible d’envoyer la photo.');
    }
  }, [chatId, uploadAndSendMediaMessage]);

  const pickImage = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Autorisation requise', 'Autorisez l’accès à la galerie pour envoyer une photo.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.72,
    });
    if (!result.canceled && result.assets?.[0]) {
      await sendImage(result.assets[0]);
    }
  }, [sendImage]);

  const takePhoto = useCallback(async () => {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Autorisation requise', 'Autorisez l’accès à la caméra pour prendre une photo.');
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.72,
    });
    if (!result.canceled && result.assets?.[0]) {
      await sendImage(result.assets[0]);
    }
  }, [sendImage]);

  const saveWallpaper = useCallback(async (nextWallpaperId: string, nextCustomUri: string | null) => {
    try {
      await AsyncStorage.setItem(wallpaperStorageKey, JSON.stringify({
        wallpaperId: nextWallpaperId,
        customWallpaperUri: nextCustomUri,
      }));
      setWallpaperId(nextWallpaperId);
      setCustomWallpaperUri(nextCustomUri);
      setIsWallpaperPickerOpen(false);
    } catch (error) {
      console.error('Unable to save chat wallpaper', error);
      Alert.alert('Fond d’écran', 'Impossible d’enregistrer ce fond d’écran.');
    }
  }, [wallpaperStorageKey]);

  const pickCustomWallpaper = useCallback(async () => {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) {
      Alert.alert('Autorisation requise', 'Autorisez l’accès à la galerie pour choisir un fond d’écran.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });
    if (!result.canceled && result.assets?.[0]) {
      await saveWallpaper('custom', result.assets[0].uri);
    }
  }, [saveWallpaper]);

  const pickDocument = useCallback(async () => {
    const result = await DocumentPicker.getDocumentAsync({ multiple: false });
    if (result.canceled || !result.assets?.[0] || !chatId) return;
    const selected = result.assets[0];
    try {
      await uploadAndSendMediaMessage({
        uri: selected.uri,
        name: selected.name,
        mimeType: selected.mimeType || 'application/octet-stream',
        size: selected.size,
      }, 'document', 'file', selected.name);
    } catch (error: any) {
      console.error('Document send failed', error);
      Alert.alert('Échec de l’envoi', error?.message || 'Impossible d’envoyer le document sélectionné.');
    }
  }, [chatId, uploadAndSendMediaMessage]);

  const renderItem = ({ item, index }: { item: any; index: number }) => {
    const normalizedItem = dedupePayload(item);
    const previousItem = index > 0 ? dedupePayload(messages[index - 1]) : null;
    const messageDate = safeDate(normalizedItem.created_at);
    const previousDate = previousItem ? safeDate(previousItem.created_at) : null;
    const isNewDay = !previousDate || messageDate.toDateString() !== previousDate.toDateString();
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    const dateLabel = messageDate.toDateString() === today.toDateString()
      ? 'Aujourd’hui'
      : messageDate.toDateString() === yesterday.toDateString()
        ? 'Hier'
        : messageDate.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
    const isIncoming = String(normalizedItem.sender_id || normalizedItem.user_id || normalizedItem.author_id) !== String(currentUser?.id);
    const maxMediaWidth = Math.max(100, Math.min(260, windowWidth - 48 - (isIncoming ? 36 : 0)));
    const maxMessageWidth = Math.max(0, Math.min(windowWidth - 36 - (isIncoming ? 36 : 0), windowWidth * 0.86));
    const messageSender = normalizedItem.sender || normalizedItem.user || null;
    const senderProfile = chatInfo?.participants?.find((participant: any) => (
      String(participant.id) === String(normalizedItem.sender_id || normalizedItem.user_id || messageSender?.id)
    ));
    const sender = {
      ...(senderProfile || {}),
      ...(messageSender || {}),
      avatar_url: messageSender?.avatar_url || messageSender?.avatar || senderProfile?.avatar_url,
      full_name: messageSender?.full_name || messageSender?.name || senderProfile?.full_name,
    };
    return (
      <>
        {isNewDay && (
          <View style={styles.dateDivider}>
            <Text style={styles.dateDividerText}>{dateLabel}</Text>
          </View>
        )}
        <MessageItem
          item={normalizedItem}
          maxMediaWidth={maxMediaWidth}
          maxMessageWidth={maxMessageWidth}
          isMe={String(normalizedItem.sender_id || normalizedItem.user_id || normalizedItem.author_id) === String(currentUser?.id)}
          isGroup={isGroupChat}
          sender={sender}
          currentUser={currentUser}
          themeColors={colors}
          isDark={isDark}
          getFullUrl={getFullUrl}
          handleMessageLongPress={handleMessageLongPress}
          onRetrySend={retryMessage}
          playAudio={playAudio}
          playingId={playingId}
          playbackStatus={playbackStatus}
          downloadFile={downloadFile}
          downloadProgress={downloadProgress}
          downloadedFiles={downloadedFiles}
          t={t}
          onTranslate={() => Promise.resolve()}
          onLike={likeMessage}
          chatColor={colors.primary}
          styles={styles}
        />
      </>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <View style={[styles.header, { paddingTop: 8 }]}>
        <View style={styles.headerLeft}>
          <TouchableOpacity style={styles.headerBtn} onPress={() => navigation?.goBack?.()}>
            <ArrowLeft size={20} color={colors.text.primary} />
          </TouchableOpacity>
          {currentChatAvatar ? (
            <Image source={{ uri: getFullUrl(currentChatAvatar) || undefined }} style={styles.avatar} resizeMode="cover" />
          ) : (
            <View style={styles.avatar} />
          )}
          <View style={{ flex: 1 }}>
            <Text style={styles.headerTitle}>{currentChatName}</Text>
            <View style={styles.headerStatusRow}>
              {!isGroupChat && !typingUserId && (
                <View style={[styles.presenceDot, { backgroundColor: isPeerOnline ? '#22c55e' : '#9ca3af' }]} />
              )}
              <Text style={[styles.headerSubtitle, typingUserId && { color: colors.primary }]}>{headerSubtitle}</Text>
            </View>
          </View>
        </View>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={takePhoto}
            accessibilityRole="button"
            accessibilityLabel="Prendre une photo"
          >
            <Camera size={18} color={colors.text.primary} />
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.headerBtn}
            onPress={() => setIsWallpaperPickerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Personnaliser la conversation"
          >
            <MoreVertical size={18} color={colors.text.primary} />
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={0}
      >
        <ImageBackground source={wallpaperSource} style={styles.body} imageStyle={styles.wallpaper}>
          {isLoading && messages.length === 0 ? (
            <View style={styles.center}><ActivityIndicator size="small" color={colors.primary} /></View>
          ) : (
            <FlatList
              ref={flatListRef}
              data={messages}
              keyExtractor={(item) => String(item.id)}
              renderItem={renderItem}
              contentContainerStyle={styles.messagesList}
              onContentSizeChange={() => flatListRef.current?.scrollToEnd({ animated: false })}
            />
          )}
        </ImageBackground>

        {isAttachmentMenuOpen && (
          <View style={[styles.quickActionTray, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
            <TouchableOpacity
              style={styles.quickAction}
              onPress={() => { setIsAttachmentMenuOpen(false); pickImage(); }}
              accessibilityRole="button"
              accessibilityLabel="Choisir une photo"
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#dceeff' }]}><ImageIcon size={20} color="#1683d8" /></View>
              <Text style={[styles.quickActionLabel, { color: colors.text.primary }]}>Galerie</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.quickAction}
              onPress={() => { setIsAttachmentMenuOpen(false); pickDocument(); }}
              accessibilityRole="button"
              accessibilityLabel="Joindre un document"
            >
              <View style={[styles.quickActionIcon, { backgroundColor: '#e8e4ff' }]}><Paperclip size={20} color="#6658c8" /></View>
              <Text style={[styles.quickActionLabel, { color: colors.text.primary }]}>Document</Text>
            </TouchableOpacity>
          </View>
        )}
        {isEmojiPickerOpen && (
          <View style={[styles.stickerPanel, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
            <View style={styles.stickerPanelHeader}>
              <Text style={[styles.stickerPanelTitle, { color: colors.text.primary }]}>Autocollants et emojis</Text>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.stickerCategoryRow}>
              {(Object.keys(STICKER_CATEGORIES) as Array<keyof typeof STICKER_CATEGORIES>).map((category) => {
                const selected = stickerCategory === category;
                return (
                  <TouchableOpacity
                    key={category}
                    style={[
                      styles.stickerCategory,
                      {
                        backgroundColor: selected ? colors.primary : colors.surface,
                        borderColor: selected ? colors.primary : colors.border,
                      },
                    ]}
                    onPress={() => setStickerCategory(category)}
                    accessibilityRole="button"
                    accessibilityLabel={`Catégorie ${category}`}
                    accessibilityState={{ selected }}
                  >
                    <Text style={[styles.stickerCategoryText, { color: selected ? '#fff' : colors.text.primary }]}>{category}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            <ScrollView keyboardShouldPersistTaps="always" showsVerticalScrollIndicator={false}>
              <View style={styles.stickerGrid}>
                {STICKER_CATEGORIES[stickerCategory].map((sticker, index) => (
                  <TouchableOpacity
                    key={`${sticker}-${index}`}
                    style={styles.stickerOption}
                    onPress={() => handleInputChange(`${input}${sticker}`)}
                    accessibilityRole="button"
                    accessibilityLabel={`Ajouter ${sticker} au message`}
                  >
                    <Text style={styles.stickerText}>{sticker}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </ScrollView>
          </View>
        )}
        {replyMessage && (
          <View style={[styles.replyComposer, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
            <View style={{ flex: 1, borderLeftWidth: 3, borderLeftColor: colors.primary, paddingLeft: 9 }}>
              <Text style={[styles.replyComposerText, { color: colors.primary }]} numberOfLines={1}>
                Réponse à {replyMessage.sender_name}
              </Text>
              <Text style={[styles.replyComposerText, { color: colors.text.secondary }]} numberOfLines={1}>
                {replyMessage.content}
              </Text>
            </View>
            <TouchableOpacity
              onPress={() => setReplyMessage(null)}
              accessibilityRole="button"
              accessibilityLabel="Annuler la réponse"
              style={styles.iconButton}
            >
              <X size={18} color={colors.text.secondary} />
            </TouchableOpacity>
          </View>
        )}
        <View style={[styles.composer, { paddingBottom: isKeyboardVisible ? 8 : Math.max(insets.bottom, 8) }]}>
          <TouchableOpacity
            style={styles.iconButton}
            onPress={() => { setIsAttachmentMenuOpen((open) => !open); setIsEmojiPickerOpen(false); }}
            accessibilityRole="button"
            accessibilityLabel={isAttachmentMenuOpen ? 'Fermer les pièces jointes' : 'Ajouter une pièce jointe'}
          >
            <Paperclip size={19} color={colors.primary} />
          </TouchableOpacity>

          <View style={styles.inputBox}>
            <TouchableOpacity
              style={styles.inlineIconButton}
              onPress={() => {
                const opening = !isEmojiPickerOpen;
                setIsEmojiPickerOpen(opening);
                setIsAttachmentMenuOpen(false);
                if (opening && isKeyboardVisible) Keyboard.dismiss();
              }}
              accessibilityRole="button"
              accessibilityLabel={isEmojiPickerOpen ? 'Fermer les autocollants' : 'Choisir un autocollant ou un emoji'}
            >
              <Smile size={19} color={isEmojiPickerOpen ? colors.primary : colors.text.secondary} />
            </TouchableOpacity>
            <TextInput
              ref={messageInputRef}
              value={input}
              onChangeText={handleInputChange}
              placeholder="Message"
              placeholderTextColor={colors.text.secondary}
              style={styles.textInput}
              multiline
              scrollEnabled
              blurOnSubmit={false}
              onFocus={() => {
                setIsEmojiPickerOpen(false);
                setIsAttachmentMenuOpen(false);
              }}
            />
            {recording ? (
              <Text style={styles.recordingTime}>{formatDuration(recordingDuration / 1000)}</Text>
            ) : null}
            <TouchableOpacity
              style={[styles.iconButton, recording && styles.recordingButton]}
              onPress={recording ? stopVoiceRecording : startVoiceRecording}
              disabled={isSending}
              accessibilityRole="button"
              accessibilityLabel={recording ? 'Arrêter et envoyer le message vocal' : 'Enregistrer un message vocal'}
            >
              {recording ? <Square size={16} color="#fff" fill="#fff" /> : <Mic size={18} color={colors.primary} />}
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.sendButton} onPress={sendMessage} disabled={!input.trim()}>
            <Send size={18} color="#fff" />
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>

      <Modal
        transparent
        visible={Boolean(selectedMessage)}
        animationType="fade"
        onRequestClose={() => setSelectedMessage(null)}
      >
        <Pressable style={styles.actionSheetOverlay} onPress={() => setSelectedMessage(null)}>
          <View style={styles.actionSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.actionSheetTitle}>Actions du message</Text>
            <TouchableOpacity
              style={styles.actionSheetButton}
              onPress={() => {
                const item = selectedMessage;
                startReply(item);
              }}
            >
              <Text style={styles.actionSheetButtonText}>Répondre</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionSheetButton}
              onPress={() => {
                const item = selectedMessage;
                setSelectedMessage(null);
                void openForwardPicker(item);
              }}
            >
              <Text style={styles.actionSheetButtonText}>Transférer vers une conversation</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionSheetButton}
              onPress={() => {
                const item = selectedMessage;
                setSelectedMessage(null);
                void shareMessage(item);
              }}
            >
              <Text style={styles.actionSheetButtonText}>Partager hors d’Acemia</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.actionSheetButton}
              onPress={() => {
                setSelectedMessage(null);
                toggleChatFavorite();
              }}
            >
              <Text style={styles.actionSheetButtonText}>{isChatFavorite ? 'Retirer des favoris' : 'Mettre en favoris'}</Text>
            </TouchableOpacity>
            {selectedMessage && String(selectedMessage.sender_id || selectedMessage.user_id || selectedMessage.author_id) === String(currentUser?.id) && (
              <TouchableOpacity
                style={styles.actionSheetButton}
                onPress={() => {
                  const item = selectedMessage;
                  setSelectedMessage(null);
                  deleteMessage(item, 'everyone');
                }}
              >
                <Text style={[styles.actionSheetButtonText, styles.destructiveAction]}>Supprimer pour tous</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.actionSheetButton}
              onPress={() => {
                const item = selectedMessage;
                setSelectedMessage(null);
                deleteMessage(item, 'me');
              }}
            >
              <Text style={[styles.actionSheetButtonText, styles.destructiveAction]}>Supprimer pour moi</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionSheetButton} onPress={() => setSelectedMessage(null)}>
              <Text style={styles.actionSheetButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      <Modal
        transparent
        visible={Boolean(messageToForward)}
        animationType="slide"
        onRequestClose={() => setMessageToForward(null)}
      >
        <Pressable style={styles.actionSheetOverlay} onPress={() => setMessageToForward(null)}>
          <View style={[styles.actionSheet, { maxHeight: '80%' }]} onStartShouldSetResponder={() => true}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={styles.actionSheetTitle}>Transférer vers…</Text>
              <TouchableOpacity onPress={() => setMessageToForward(null)} style={styles.iconButton} accessibilityLabel="Fermer">
                <X size={18} color={colors.text.secondary} />
              </TouchableOpacity>
            </View>
            {messageToForward && (
              <Text style={{ color: colors.text.secondary, fontSize: normalize(12), marginBottom: 8 }} numberOfLines={2}>
                {messageToForward.content || messageToForward.file_name || 'Pièce jointe'}
              </Text>
            )}
            {isLoadingForwardChats ? (
              <ActivityIndicator style={{ padding: 24 }} color={colors.primary} />
            ) : forwardChats.length ? (
              <FlatList
                data={forwardChats}
                keyExtractor={chat => String(chat.id)}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item: chat }) => {
                  const name = chat.type === 'group'
                    ? chat.name || 'Groupe'
                    : chat.other_user?.full_name || chat.name || 'Discussion';
                  const avatar = chat.type === 'group' ? chat.avatar_url : chat.other_user?.avatar_url;
                  const isForwarding = forwardingChatId === String(chat.id);
                  return (
                    <TouchableOpacity
                      style={styles.forwardChatRow}
                      disabled={Boolean(forwardingChatId)}
                      onPress={() => void forwardMessageToChat(chat)}
                      accessibilityRole="button"
                      accessibilityLabel={`Transférer vers ${name}`}
                    >
                      {avatar ? (
                        <Image source={{ uri: getFullUrl(avatar) || undefined }} style={styles.forwardChatAvatar} />
                      ) : (
                        <View style={[styles.forwardChatAvatar, { alignItems: 'center', justifyContent: 'center', backgroundColor: `${colors.primary}18` }]}>
                          <Text style={{ color: colors.primary, fontWeight: '800' }}>{name.slice(0, 1).toUpperCase()}</Text>
                        </View>
                      )}
                      <Text style={styles.forwardChatName} numberOfLines={1}>{name}</Text>
                      {isForwarding && <ActivityIndicator size="small" color={colors.primary} />}
                    </TouchableOpacity>
                  );
                }}
              />
            ) : (
              <Text style={{ padding: 20, color: colors.text.secondary, textAlign: 'center' }}>
                Aucune autre conversation disponible.
              </Text>
            )}
          </View>
        </Pressable>
      </Modal>

      <Modal
        transparent
        visible={isWallpaperPickerOpen}
        animationType="slide"
        onRequestClose={() => setIsWallpaperPickerOpen(false)}
      >
        <Pressable style={styles.actionSheetOverlay} onPress={() => setIsWallpaperPickerOpen(false)}>
          <View style={styles.actionSheet} onStartShouldSetResponder={() => true}>
            <Text style={styles.actionSheetTitle}>Personnaliser le fond d’écran</Text>
            <View style={styles.wallpaperGrid}>
              {PRESET_WALLPAPERS.map((wallpaper) => (
                <TouchableOpacity
                  key={wallpaper.id}
                  style={[styles.wallpaperOption, !customWallpaperUri && wallpaperId === wallpaper.id && styles.wallpaperOptionSelected]}
                  onPress={() => saveWallpaper(wallpaper.id, null)}
                  accessibilityRole="button"
                  accessibilityLabel={`Fond d’écran ${wallpaper.name}`}
                >
                  <Image source={wallpaper.image} style={styles.wallpaperPreview} />
                  <Text style={styles.wallpaperLabel}>{wallpaper.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity style={styles.actionSheetButton} onPress={pickCustomWallpaper}>
              <Text style={styles.actionSheetButtonText}>Choisir une photo personnalisée</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.actionSheetButton} onPress={() => setIsWallpaperPickerOpen(false)}>
              <Text style={styles.actionSheetButtonText}>Annuler</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}
