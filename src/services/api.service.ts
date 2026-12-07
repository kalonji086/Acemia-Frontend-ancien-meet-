import axios, { AxiosHeaders, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from '../utils/constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import socketService from './socket.service';

// Types
export interface ApiResponse<T = any> {
  success: boolean;
  data?: T;
  error?: string;
  isLocked?: boolean;
  message?: string;
  isContact?: boolean;
  statusCode?: number;
  stats?: Record<string, any>;
  frequentAbsences?: any[];
}

export interface SchoolStudentEnrollmentResponse extends ApiResponse {
  parent?: {
    generated_code?: string;
    created?: boolean;
  };
}

interface SchoolPreparationResponse extends ApiResponse {
  preparations?: any[];
  preparation?: any;
  history?: any[];
}

export interface AvailabilityResponse extends ApiResponse {
  available?: boolean;
}

interface PhoneLookupResult {
  found: boolean;
  user?: {
    id: string;
    full_name: string;
    avatar_url?: string | null;
    username?: string;
    is_verified?: boolean;
  };
  isSelf?: boolean;
}

interface SchoolCodeLoginResponse {
  type: 'staff' | 'student' | 'parent';
  role: string;
  user: any;
  schoolSessionToken: string;
}

interface ApiCacheEntry {
  expiresAt: number;
  data: any;
}

interface ApiCacheRequestConfig {
  __apiCacheKey?: string;
  __apiCacheHit?: boolean;
}

class ApiService {
  private static instance: ApiService;
  public api: AxiosInstance;
  private isRefreshing = false;
  private refreshSubscribers: ((token: string) => void)[] = [];
  private readonly cachePrefix = '@acemia/api-cache:';
  private readonly cacheTtlMs = 30_000;
  private readonly memoryCache = new Map<string, ApiCacheEntry>();

  private constructor() {
    this.api = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000, // 30 secondes pour les connexions lentes
      headers: { 'Content-Type': 'application/json' },
    });

    this.setupInterceptors();
  }

  static getInstance(): ApiService {
    if (!ApiService.instance) ApiService.instance = new ApiService();
    return ApiService.instance;
  }

  private async getAuthToken() {
    if (Platform.OS === 'web') return await AsyncStorage.getItem('auth_token');
    const token = await SecureStore.getItemAsync('auth_token');
    if (token) return token;

    const legacyToken = await AsyncStorage.getItem('auth_token');
    if (legacyToken) {
      await SecureStore.setItemAsync('auth_token', legacyToken);
      await AsyncStorage.removeItem('auth_token');
    }
    return legacyToken;
  }

  private async setAuthToken(t: string) {
    if (Platform.OS === 'web') await AsyncStorage.setItem('auth_token', t);
    else await SecureStore.setItemAsync('auth_token', t);
  }

  private async getRefreshToken() {
    if (Platform.OS === 'web') return await AsyncStorage.getItem('refresh_token');
    const token = await SecureStore.getItemAsync('refresh_token');
    if (token) return token;

    const legacyToken = await AsyncStorage.getItem('refresh_token');
    if (legacyToken) {
      await SecureStore.setItemAsync('refresh_token', legacyToken);
      await AsyncStorage.removeItem('refresh_token');
    }
    return legacyToken;
  }

  private async setRefreshToken(t: string) {
    if (Platform.OS === 'web') await AsyncStorage.setItem('refresh_token', t);
    else await SecureStore.setItemAsync('refresh_token', t);
  }

  private async clearTokens() {
    socketService.disconnect();
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem('auth_token');
      await AsyncStorage.removeItem('refresh_token');
    } else {
      await SecureStore.deleteItemAsync('auth_token');
      await SecureStore.deleteItemAsync('refresh_token');
      await AsyncStorage.multiRemove(['auth_token', 'refresh_token']);
    }
    await AsyncStorage.removeItem('user');
    await AsyncStorage.removeItem('last_app_open');
    await AsyncStorage.removeItem('session_requires_password');
    await this.clearApiCache();
  }

  async hasAuthToken(): Promise<boolean> {
    return Boolean(await this.getAuthToken());
  }

  async expireSessionPreservingUser(): Promise<void> {
    socketService.disconnect();
    if (Platform.OS === 'web') {
      await AsyncStorage.multiRemove(['auth_token', 'refresh_token']);
    } else {
      await SecureStore.deleteItemAsync('auth_token');
      await SecureStore.deleteItemAsync('refresh_token');
      await AsyncStorage.multiRemove(['auth_token', 'refresh_token']);
    }
    await AsyncStorage.removeItem('last_app_open');
    await AsyncStorage.setItem('session_requires_password', 'true');
    await this.clearApiCache();
  }

  private getCacheTtl(url: string): number {
    const path = url.split(/[?#]/, 1)[0];
    if (path === '/check-update') return 5 * 60_000;
    if (path === '/legal') return 60_000;
    return this.cacheTtlMs;
  }

  private async getApiCacheKey(config: InternalAxiosRequestConfig): Promise<string | null> {
    if (config.method?.toLowerCase() !== 'get' || !config.url) return null;

    const path = config.url.split(/[?#]/, 1)[0];
    const uncachedPath = /^\/auth(?:\/|$)|^\/me$|^\/legal$|^\/users\/(?:announcements|badges)$|^\/(chats|messages|statuses)(?:\/|$)|^\/users\/(?:search|check-phone|contacts\/check)(?:\/|$)|^\/market\/(?:chats|conversations)(?:\/|$)|^\/employer\/(?:applications|recent-chats|export)(?:\/|$)|^\/school\/(?:attendance|evaluations|export|portal)(?:\/|$)|^\/admin(?:\/|$)/;
    if (uncachedPath.test(path)) return null;

    try {
      const userString = await AsyncStorage.getItem('user');
      const user = userString ? JSON.parse(userString) : null;
      const userId = user?.id || user?.userId || user?.user_id;
      if (!userId) return null;

      const identity = `${userId}:${config.method}:${config.url}:${JSON.stringify(config.params || {})}`;
      let hash = 2166136261;
      for (let index = 0; index < identity.length; index += 1) {
        hash = Math.imul(hash ^ identity.charCodeAt(index), 16777619);
      }
      return `${this.cachePrefix}${userId}:${(hash >>> 0).toString(36)}`;
    } catch (error) {
      console.warn('API cache: Unable to create cache key', error);
      return null;
    }
  }

  private async readApiCache(key: string): Promise<ApiCacheEntry | null> {
    const memoryEntry = this.memoryCache.get(key);
    if (memoryEntry) {
      if (memoryEntry.expiresAt > Date.now()) return memoryEntry;
      this.memoryCache.delete(key);
    }

    try {
      const storedEntry = await AsyncStorage.getItem(key);
      if (!storedEntry) return null;
      const entry = JSON.parse(storedEntry) as ApiCacheEntry;
      if (typeof entry.expiresAt !== 'number' || entry.expiresAt <= Date.now()) {
        await AsyncStorage.removeItem(key);
        return null;
      }
      this.memoryCache.set(key, entry);
      return entry;
    } catch (error) {
      console.warn('API cache: Unable to read cached response', error);
      return null;
    }
  }

  private async storeApiCache(response: AxiosResponse): Promise<void> {
    const config = response.config as InternalAxiosRequestConfig & ApiCacheRequestConfig;
    if (!config.__apiCacheKey || config.__apiCacheHit || response.status < 200 || response.status >= 300 || response.data?.success === false) return;

    try {
      const serializedData = JSON.stringify(response.data);
      if (serializedData.length > 512_000) return;

      const entry: ApiCacheEntry = {
        expiresAt: Date.now() + this.getCacheTtl(config.url || ''),
        data: response.data,
      };
      this.memoryCache.set(config.__apiCacheKey, entry);
      await AsyncStorage.setItem(config.__apiCacheKey, JSON.stringify(entry));
    } catch (error) {
      console.warn('API cache: Unable to save response', error);
    }
  }

  private async clearApiCache(): Promise<void> {
    this.memoryCache.clear();
    try {
      const keys = await AsyncStorage.getAllKeys();
      const cacheKeys = keys.filter(key => key.startsWith(this.cachePrefix));
      if (cacheKeys.length) await AsyncStorage.multiRemove(cacheKeys);
    } catch (error) {
      console.warn('API cache: Unable to clear cached responses', error);
    }
  }

  private setupInterceptors(): void {
    this.api.interceptors.request.use(async (config) => {
      // Timeout dynamique plus court pour les requêtes non-critiques
      config.timeout = config.timeout || 30000;
      config.timeoutErrorMessage = 'Request timeout - check your connection';
      config.headers['X-Request-ID'] = Date.now().toString(36) + Math.random().toString(36).substr(2);

      const token = await this.getAuthToken();
      if (token) config.headers.Authorization = `Bearer ${token}`;
      if (config.url?.startsWith('/school/') &&
          config.headers['X-School-Session'] === undefined &&
          config.headers['x-school-session'] === undefined) {
        const schoolSessionToken = await AsyncStorage.getItem('school_session_token');
        if (schoolSessionToken) config.headers['X-School-Session'] = schoolSessionToken;
      }
      if (config.method?.toLowerCase() !== 'get') {
        await this.clearApiCache();
      } else {
        const cacheKey = await this.getApiCacheKey(config);
        if (cacheKey) {
          const cachedConfig = config as InternalAxiosRequestConfig & ApiCacheRequestConfig;
          cachedConfig.__apiCacheKey = cacheKey;
          const entry = await this.readApiCache(cacheKey);
          if (entry) {
            cachedConfig.__apiCacheHit = true;
            cachedConfig.adapter = async (requestConfig) => ({
              data: entry.data,
              status: 200,
              statusText: 'OK',
              headers: new AxiosHeaders({ 'X-Api-Cache': 'HIT' }),
              config: requestConfig,
            });
          }
        }
      }
      return config;
    }, (error) => {
      // Gestion d'erreur de requête
      console.error('Request interceptor error:', error);
      return Promise.reject(error);
    });

    this.api.interceptors.response.use(
      async (res) => {
        await this.storeApiCache(res);
        return res;
      },
      async (error) => {
        const originalRequest = error.config;
        if (error.response?.status === 403 && error.response.data?.isLocked) {
          return Promise.reject(error);
        }

        if (!error.response && !originalRequest._retryCount) {
          originalRequest._retryCount = originalRequest._retryCount || 0;
          if (originalRequest._retryCount < 3) {
            originalRequest._retryCount++;
            const delay = 1000 * Math.pow(2, originalRequest._retryCount);
            await new Promise(resolve => setTimeout(resolve, delay));
            return this.api(originalRequest);
          }
        }

        if (error.response?.status === 401 && !originalRequest._retry) {
          if (this.isRefreshing) {
            return new Promise((resolve) => {
              this.refreshSubscribers.push((token: string) => {
                originalRequest.headers.Authorization = `Bearer ${token}`;
                resolve(this.api(originalRequest));
              });
            });
          }
          originalRequest._retry = true;
          this.isRefreshing = true;
          try {
            const rfToken = await this.getRefreshToken();
            if (!rfToken) throw new Error('Session expirée');
            const res = await axios.post(`${API_BASE_URL}/auth/refresh`, { refreshToken: rfToken });
            if (res.data.success) {
              const newToken = res.data.data.token;
              await this.setAuthToken(newToken);
              originalRequest.headers.Authorization = `Bearer ${newToken}`;
              this.refreshSubscribers.forEach((cb) => cb(newToken));
              this.refreshSubscribers = [];
              return this.api(originalRequest);
            } else {
              throw new Error('Refresh failed');
            }
          } catch (e) {
            await this.clearTokens();
            return Promise.reject(e);
          } finally { this.isRefreshing = false; }
        }
        return Promise.reject(error);
      }
    );
  }

  // Auth
  async register(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/register', data);
      if (res.data?.success && res.data.data) {
        if (res.data.data.token) await this.setAuthToken(res.data.data.token);
        if (res.data.data.refreshToken) await this.setRefreshToken(res.data.data.refreshToken);
        if (res.data.data.user) await AsyncStorage.setItem('user', JSON.stringify(res.data.data.user));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async registerWithGoogle(data: {
    idToken: string;
    name: string;
    phone_number: string;
    username?: string;
    gender: string;
    country: string;
    province: string;
    city: string;
    commune?: string;
    birth_date: string;
    device_info?: Record<string, unknown>;
    appVersion?: string;
    accepted_legal_version: string;
    accepted_tos_version: string;
    accepted_privacy_version: string;
  }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/google/register', data);
      if (res.data?.success && res.data.data) {
        if (res.data.data.token) await this.setAuthToken(res.data.data.token);
        if (res.data.data.refreshToken) await this.setRefreshToken(res.data.data.refreshToken);
        if (res.data.data.user) await AsyncStorage.setItem('user', JSON.stringify(res.data.data.user));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async login(credentials: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/login', credentials);
      if (res.data?.success && res.data.data) {
        if (res.data.data.token) await this.setAuthToken(res.data.data.token);
        if (res.data.data.refreshToken) await this.setRefreshToken(res.data.data.refreshToken);
        if (res.data.data.user) await AsyncStorage.setItem('user', JSON.stringify(res.data.data.user));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async loginWithGoogle(credentials: {
    idToken: string;
    device_info?: Record<string, unknown>;
    appVersion?: string;
  }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/google', credentials);
      if (res.data?.success && res.data.data) {
        if (res.data.data.token) await this.setAuthToken(res.data.data.token);
        if (res.data.data.refreshToken) await this.setRefreshToken(res.data.data.refreshToken);
        if (res.data.data.user) await AsyncStorage.setItem('user', JSON.stringify(res.data.data.user));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async logout(): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/logout');
      await this.clearTokens();
      return res.data;
    } catch (e: any) { await this.clearTokens(); return this.handleError(e); }
  }

  async forgotPassword(email: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/forgot-password', { email });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async verifyOTP(email: string, otp: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/verify-otp', { email, otp });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async resetPassword(email: string, otp: string, newPassword: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/auth/reset-password', { email, otp, newPassword });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async checkAvailability(params: any): Promise<AvailabilityResponse> {
    try {
      const res = await this.api.get('/auth/check-availability', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async verifyToken(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/auth/verify');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // User
  async getMe(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/me');
      if (res.data?.success && res.data.data) {
        const localUser = await this.getCurrentUser();
        await AsyncStorage.setItem('user', JSON.stringify({ ...(localUser || {}), ...res.data.data }));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getAnnouncements(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/users/announcements');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updatePushToken(pushToken: string | null): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/users/push-token', { pushToken });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getLocationSharing(): Promise<ApiResponse & { enabled?: boolean }> {
    try {
      const res = await this.api.get('/users/location-sharing');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateLocationSharing(enabled: boolean, location?: { latitude: number; longitude: number; accuracy: number | null }): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/users/location-sharing', {
        enabled,
        ...(location || {}),
      });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateCurrentLocation(location: { latitude: number; longitude: number; accuracy: number | null }): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/users/location', location);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async clearCurrentLocation(): Promise<ApiResponse> {
    try {
      const res = await this.api.delete('/users/location');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getBadges(): Promise<ApiResponse<{ messages: number; notifications?: number; calls: number; status: number }>> {
    try {
      const res = await this.api.get('/users/badges');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getAdminNotifications(limit: number = 50, offset: number = 0): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/admin/notifications', { params: { limit, offset } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markAdminNotificationRead(notificationId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/admin/notifications/${encodeURIComponent(notificationId)}/read`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markAllAdminNotificationsRead(): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/admin/notifications/read-all');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateProfile(userData: any): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/users/profile', userData);
      if (res.data?.success && res.data.data) {
        const localUser = await this.getCurrentUser();
        await AsyncStorage.setItem('user', JSON.stringify({ ...(localUser || {}), ...res.data.data }));
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async searchUsers(query: string, limit: number = 20, onlyContacts: boolean = false): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/users/search', { params: { query, limit, onlyContacts: onlyContacts.toString() } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async searchTalents(search?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/talents', { params: { search } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getUserById(userId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/users/${userId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addContact(peerId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/contacts', { contactId: peerId });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async checkUserByPhone(phone: string): Promise<ApiResponse<PhoneLookupResult>> {
    try {
      const res = await this.api.get(`/users/check-phone/${encodeURIComponent(phone)}`);
      return {
        success: res.data.success,
        data: {
          found: res.data.found,
          user: res.data.user,
          isSelf: res.data.isSelf,
        },
        error: res.data.error,
      };
    } catch (e: any) { return this.handleError(e); }
  }

  async isContact(peerId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/users/contacts/check/${peerId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async syncContacts(phoneNumbers: string[]): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/sync-contacts', { phoneNumbers });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async blockUser(targetId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/block', { targetId });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async reportUser(targetId: string, reason: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/report', { targetId, reason });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/auth/change-password', { currentPassword, newPassword });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updatePrivacySettings(settings: any): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/users/privacy', { privacySettings: settings });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteAccount(password: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/delete-account', { password });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async submitVerification(documentUrl: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/verify', { documentUrl });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async submitAppeal(reason: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/users/appeal', { reason });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Chats
  async getChats(page: number = 1, limit: number = 20, archived: boolean = false): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/chats', { params: { page, limit, archived: archived.toString() } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getChat(chatId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/chats/${chatId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createChat(participantIds: string[], type: 'private' | 'group' = 'private', name?: string, avatarUrl?: string, description?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/chats', { participants: participantIds, type, name, avatarUrl, description });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateChat(chatId: string, data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/chats/${chatId}`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async changeMemberRole(chatId: string, userId: string, role: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/chats/${chatId}/members/${userId}/role`, { role });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addGroupMembers(chatId: string, userIds: string[]): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/chats/${chatId}/members`, { userIds });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async removeGroupMember(chatId: string, userId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/chats/${chatId}/members/${userId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async toggleArchiveChat(chatId: string, archive: boolean = true): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/chats/${chatId}/archive`, { archive });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async archiveChat(chatId: string): Promise<ApiResponse> {
    return this.toggleArchiveChat(chatId, true);
  }

  async toggleFavoriteChat(chatId: string, favorite: boolean = true): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/chats/${chatId}/favorite`, { favorite });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async togglePriorityChat(chatId: string, priority: boolean = true): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/chats/${chatId}/priority`, { priority });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteChat(chatId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/chats/${chatId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMessages(chatId: string, page: number = 1, limit: number = 50): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/messages/${chatId}`, { params: { page, limit } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async sendMessage(chatId: string, content: string, type: string = 'text', fileUrl?: string, metadata?: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/messages', { chat: chatId, content, type, file_url: fileUrl, ...metadata });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markMessagesAsRead(chatId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/messages/${chatId}/read`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteMessage(messageId: string, deleteType: 'everyone' | 'me' = 'everyone'): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/messages/${messageId}?deleteType=${deleteType}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async translateMessage(messageId: string, targetLanguage: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/messages/${messageId}/translate`, { targetLanguage });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async translateVoiceMessage(messageId: string, targetLanguage: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/messages/${messageId}/translate-voice`, { targetLanguage });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async reactToMessage(messageId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/messages/${messageId}/react`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Status
  async getStatuses(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/statuses');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createStatus(data: { content: string, type: 'text' | 'image', mediaUrl?: string | null, backgroundColor?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/statuses', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markStatusAsViewed(statusId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/statuses/${statusId}/view`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getStatusReactions(statusId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/statuses/${statusId}/reactions`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addStatusReaction(statusId: string, data: { content: string, type: 'emoji' | 'comment' | 'like' }): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/statuses/${statusId}/reactions`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Market
  async getMyBusiness(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/my-business');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async registerBusiness(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/register', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketDashboard(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/dashboard');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createMarketPost(data: { title: string, content: string, images?: string[], type?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/posts', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketFeed(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/feed');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketDiscovery(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/discovery');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async toggleMarketLike(postId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/market/posts/${postId}/like`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addMarketComment(postId: string, content: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/market/posts/${postId}/comment`, { content });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketComments(postId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/market/posts/${postId}/comments`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async toggleMarketSubscription(businessId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/market/business/${businessId}/subscribe`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketOrders(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/orders');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createMarketOrder(data: { customerName: string, items: any, totalAmount: number }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/orders', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateMarketOrder(orderId: string, data: { status?: string, trackingNumber?: string, adminNotes?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/market/orders/${orderId}`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketRequests(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/requests');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketInventory(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/inventory');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketInventoryLogs(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/inventory/logs');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateMarketInventory(data: { itemName: string, quantity: number, price?: number, action: 'add' | 'remove' | 'create', reason?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/inventory', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteMarketInventoryItem(itemId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/market/inventory/${itemId}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketChats(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/chats');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createMarketConversation(businessId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/conversations', { businessId });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketMessages(conversationId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/market/conversations/${conversationId}/messages`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async sendMarketMessage(
    conversationId: string,
    content: string,
    type: 'text' | 'image' | 'audio' | 'file' = 'text',
    attachment?: { fileUrl?: string; fileName?: string; fileSize?: number; mimeType?: string; metadata?: Record<string, unknown> }
  ): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/market/conversations/${conversationId}/messages`, {
        content,
        type,
        file_url: attachment?.fileUrl,
        file_name: attachment?.fileName,
        file_size: attachment?.fileSize,
        mime_type: attachment?.mimeType,
        metadata: attachment?.metadata,
      });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async toggleMarketMessageLike(conversationId: string, messageId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/market/conversations/${conversationId}/messages/${messageId}/like`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMarketDocuments(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/market/documents');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async uploadMarketDocument(data: { name: string, fileUrl: string, fileSize?: string, mimeType?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/documents', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createMarketQuote(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/market/quotes', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getBusinessById(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/market/business/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Employer & Jobs
  async submitEmployerRequest(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/employer/request', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getEmployerStatus(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/status');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // School Module
  async submitSchoolRequest(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/request', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolStatus(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/status');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolDashboard(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/dashboard');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolSettings(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/settings');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolSettings(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/school/settings', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolStudents(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/students');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolStudent(data: any): Promise<SchoolStudentEnrollmentResponse> {
    try {
      const res = await this.api.post('/school/students', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolClasses(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/classes');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolClass(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/classes', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteSchoolClass(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/school/classes/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteSchoolStudent(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/school/students/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolAccountRequests(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/account-requests');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolAccountRequest(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/account-requests', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolParents(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/parents');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolParent(data: { fullName: string; phone: string; email?: string; studentId: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/parents', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deactivateSchoolParent(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/school/parents/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolSchedules(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/schedules');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolScheduleTeachers(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/schedules/teachers');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolSchedule(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/schedules', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolFees(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/fees');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolFeeInvoice(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/fees', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Nouvelles fonctionnalités École - Matières
  async getSchoolSubjects(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/subjects');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolSubject(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/subjects', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Nouvelles fonctionnalités École - Évaluations et Notes
  async getSchoolEvaluations(params?: { classId?: string; subjectId?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/evaluations', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolEvaluation(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/evaluations', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolEvaluationGrades(evaluationId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/school/evaluations/${evaluationId}/grades`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolEvaluationGrades(evaluationId: string, data: { grades: any[] }): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/school/evaluations/${evaluationId}/grades`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Nouvelles fonctionnalités École - Présences
  async getSchoolAttendance(params?: { startDate?: string; endDate?: string; classId?: string; studentId?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/attendance', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async recordSchoolAttendance(data: { date: string; records: any[] }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/attendance', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolAttendanceStats(params?: { startDate?: string; endDate?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/attendance/stats', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Nouvelles fonctionnalités École - Ressources
  async getSchoolResources(params?: { classId?: string; subjectId?: string; fileType?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/resources', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addSchoolResource(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/resources', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Nouvelles fonctionnalités École - Rapports
  async getSchoolReports(params: { reportType: string; startDate?: string; endDate?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/reports', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async exportSchoolData(params: { dataType: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/export', { params });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async loginSchoolByCode(code: string): Promise<ApiResponse<SchoolCodeLoginResponse> & Partial<SchoolCodeLoginResponse>> {
    try {
      const res = await this.api.post('/school/login-by-code', { code });
      if (res.data?.success && res.data.schoolSessionToken) {
        await AsyncStorage.setItem('school_session_token', res.data.schoolSessionToken);
      }
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPortalDashboard(studentId?: string): Promise<ApiResponse> {
    try {
      const schoolSessionToken = await AsyncStorage.getItem('school_session_token');
      if (!schoolSessionToken) {
        return { success: false, error: 'Session scolaire absente. Reconnectez-vous avec votre code.' };
      }
      const res = await this.api.get('/school/portal/dashboard', {
        headers: { 'X-School-Session': schoolSessionToken },
        params: studentId ? { studentId } : undefined
      });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  private async getSchoolPrincipalHeaders(useSchoolSession: boolean): Promise<Record<string, string>> {
    if (!useSchoolSession) return { 'X-School-Session': '' };
    const token = await AsyncStorage.getItem('school_session_token');
    return token ? { 'X-School-Session': token } : {};
  }

  async getSchoolCommunity(useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.get('/school/community', { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolGroupMessages(groupId: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.get(`/school/community/groups/${encodeURIComponent(groupId)}/messages`, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async sendSchoolGroupMessage(groupId: string, data: {
    content?: string; attachmentUrl?: string; attachmentName?: string; attachmentType?: string; replyToId?: string
  }, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post(`/school/community/groups/${encodeURIComponent(groupId)}/messages`, data, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markSchoolGroupRead(groupId: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post(`/school/community/groups/${encodeURIComponent(groupId)}/read`, {}, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async toggleSchoolGroupReaction(groupId: string, messageId: string, emoji: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post(
        `/school/community/groups/${encodeURIComponent(groupId)}/messages/${encodeURIComponent(messageId)}/reactions`,
        { emoji },
        { headers }
      )).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async uploadSchoolCommunicationFile(file: any, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const formData = new FormData();
      if (Platform.OS === 'web') {
        const response = await fetch(file.uri);
        const blob = await response.blob();
        formData.append('file', blob, file.name || `school_upload_${Date.now()}`);
      } else {
        formData.append('file', {
          uri: Platform.OS === 'android' ? file.uri : file.uri.replace('file://', ''),
          type: file.mimeType || file.type || 'application/octet-stream',
          name: file.fileName || file.name || `school_upload_${Date.now()}`
        } as any);
      }
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post('/school/community/upload', formData, {
        headers: { ...headers, 'Content-Type': 'multipart/form-data' }
      })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createSchoolAnnouncement(data: {
    title: string; body: string; audience: string; classId?: string
  }, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post('/school/community/announcements', data, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolAnnouncement(id: string, data: {
    title: string; body: string; audience: string; classId?: string
  }, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.put(`/school/community/announcements/${encodeURIComponent(id)}`, data, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markSchoolAnnouncementRead(id: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post(`/school/community/announcements/${encodeURIComponent(id)}/read`, {}, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createSchoolMeeting(data: {
    title: string; description?: string; location?: string; audience: string;
    classId?: string; startsAt: string; endsAt: string
  }, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post('/school/community/meetings', data, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async cancelSchoolMeeting(id: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.delete(`/school/community/meetings/${encodeURIComponent(id)}`, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markSchoolRegulationRead(useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.post('/school/community/regulation/read', {}, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async saveSchoolRegulation(data: { title: string; content: string }): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(false);
      return (await this.api.put('/school/community/regulation', data, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolTransferOptions(useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.get('/school/transfers/options', { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolTransferRequests(useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.get('/school/transfers', { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolTransferDestinationClasses(schoolId: string, useSchoolSession = true): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(useSchoolSession);
      return (await this.api.get(`/school/transfers/schools/${encodeURIComponent(schoolId)}/classes`, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createSchoolTransfer(data: {
    entityType: 'student' | 'staff'; entityId: string; destinationSchoolId: string;
    targetClassId?: string; reason: string
  }): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(true);
      return (await this.api.post('/school/transfers', data, { headers })).data;
    }
    catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolTransfer(id: string, decision: 'approved' | 'rejected', message?: string): Promise<ApiResponse> {
    try {
      const headers = await this.getSchoolPrincipalHeaders(false);
      return (await this.api.put(`/school/transfers/${encodeURIComponent(id)}/review`, { decision, message }, { headers })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolLibrary(): Promise<ApiResponse> {
    try {
      const schoolSessionToken = await AsyncStorage.getItem('school_session_token');
      if (!schoolSessionToken) return { success: false, error: 'Session scolaire absente. Reconnectez-vous avec votre code.' };
      return (await this.api.get('/school/library/mine', {
        headers: { 'X-School-Session': schoolSessionToken }
      })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async requestSchoolLibraryAccess(): Promise<ApiResponse> {
    try {
      const schoolSessionToken = await AsyncStorage.getItem('school_session_token');
      if (!schoolSessionToken) return { success: false, error: 'Session scolaire absente. Reconnectez-vous avec votre code.' };
      return (await this.api.post('/school/library/access-requests', {}, {
        headers: { 'X-School-Session': schoolSessionToken }
      })).data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolLibraryBooks(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/library/books')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async addSchoolLibraryBook(data: {
    title: string; author?: string; description?: string; language?: string; resourceUrl: string; coverUrl?: string
  }): Promise<ApiResponse> {
    try { return (await this.api.post('/school/library/books', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async deactivateSchoolLibraryBook(bookId: string): Promise<ApiResponse> {
    try { return (await this.api.delete(`/school/library/books/${bookId}`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolLibraryAccessRequests(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/library/access-requests')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolLibraryAccessRequest(requestId: string, decision: 'approved' | 'rejected'): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/library/access-requests/${requestId}`, { decision })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolAccessOverview(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/access/overview')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolStaffModules(staffId: string, modules: string[]): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/access/staff/${staffId}/modules`, { modules })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createSchoolDelegation(data: any): Promise<ApiResponse> {
    try { return (await this.api.post('/school/access/tasks', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolDelegations(params?: Record<string, string>): Promise<ApiResponse> {
    try { return (await this.api.get('/school/access/tasks', { params })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolDelegation(taskId: string, data: any): Promise<ApiResponse> {
    try { return (await this.api.patch(`/school/access/tasks/${taskId}`, data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolDelegations(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/access/tasks/mine')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateMySchoolDelegationStatus(taskId: string, status: 'in_progress' | 'completed'): Promise<ApiResponse> {
    try { return (await this.api.patch(`/school/access/tasks/${taskId}/status`, { status })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async scheduleSchoolStaffTermination(staffId: string): Promise<ApiResponse> {
    try { return (await this.api.post(`/school/access/staff/${staffId}/termination`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async cancelSchoolStaffTermination(staffId: string): Promise<ApiResponse> {
    try { return (await this.api.delete(`/school/access/staff/${staffId}/termination`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async confirmSchoolStaffDeletion(staffId: string): Promise<ApiResponse> {
    try { return (await this.api.delete(`/school/access/admin/staff/${staffId}`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getPendingSchoolStaffTerminations(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/access/admin/staff-terminations')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolBulletinConfiguration(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/bulletins/config')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolBulletinConfiguration(data: any): Promise<ApiResponse> {
    try { return (await this.api.put('/school/bulletins/config', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getBulletinEligibleStudents(params?: Record<string, string>): Promise<ApiResponse> {
    try { return (await this.api.get('/school/bulletins/eligible-students', { params })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async generateSchoolBulletin(data: any): Promise<ApiResponse> {
    try { return (await this.api.post('/school/bulletins/generate', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async publishSchoolBulletin(bulletinId: string): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/bulletins/${bulletinId}/publish`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolBulletins(studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.get('/school/bulletins/mine', { params: studentId ? { studentId } : undefined })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async issueSchoolCertificate(data: any): Promise<ApiResponse> {
    try { return (await this.api.post('/school/certificates', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolCertificates(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/certificates')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolCertificates(studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.get('/school/certificates/mine', { params: studentId ? { studentId } : undefined })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getPublishedCanteenMeals(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/canteen/meals')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createCanteenOrder(items: Array<{ menuItemId: string; quantity: number }>, studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.post('/school/canteen/orders', { items, studentId })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMyCanteenOrders(studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.get('/school/canteen/orders/mine', { params: studentId ? { studentId } : undefined })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async submitCanteenPayment(orderId: string, data: { amount: number; transactionReference: string }, studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.post(`/school/canteen/orders/${orderId}/payments`, { ...data, studentId })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getAvailableSchoolTransport(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/transport/available')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createSchoolTransportRequest(serviceId: string, studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.post('/school/transport/requests', { serviceId, studentId })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolTransportRequests(studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.get('/school/transport/requests/mine', { params: studentId ? { studentId } : undefined })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async submitSchoolTransportPayment(requestId: string, data: { amount: number; transactionReference: string }, studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.post(`/school/transport/requests/${requestId}/payments`, { ...data, studentId })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolPaymentDeclarations(studentId?: string): Promise<ApiResponse> {
    try { return (await this.api.get('/school/canteen/payments/mine', { params: studentId ? { studentId } : undefined })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getCanteenMenuItems(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/canteen/menu')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createCanteenMenuItem(data: any): Promise<ApiResponse> {
    try { return (await this.api.post('/school/canteen/menu', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateCanteenMenuItem(menuItemId: string, data: any): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/canteen/menu/${menuItemId}`, data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async publishCanteenMenuItem(menuItemId: string, isPublished: boolean): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/canteen/menu/${menuItemId}/publish`, { isPublished })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolCanteenOrders(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/canteen/orders')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolCanteenOrderStatus(orderId: string, status: string): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/canteen/orders/${orderId}/status`, { status })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolTransportServices(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/transport/services')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createSchoolTransportService(data: any): Promise<ApiResponse> {
    try { return (await this.api.post('/school/transport/services', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolTransportService(serviceId: string, data: any): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/transport/services/${serviceId}`, data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolTransportRequests(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/transport/requests')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolTransportRequestStatus(requestId: string, status: string): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/transport/requests/${requestId}/status`, { status })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPaymentDeclarations(): Promise<ApiResponse> {
    try { return (await this.api.get('/school/payments/declarations')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolPaymentDeclaration(paymentId: string, decision: 'accepted' | 'rejected', decisionNote?: string): Promise<ApiResponse> {
    try { return (await this.api.put(`/school/payments/declarations/${paymentId}/review`, { decision, decisionNote })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPreparations(): Promise<SchoolPreparationResponse> {
    try { return (await this.api.get('/school/preparations')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPreparationReviewInbox(): Promise<SchoolPreparationResponse> {
    try { return (await this.api.get('/school/preparations/review-inbox')).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createSchoolPreparation(data: any): Promise<SchoolPreparationResponse> {
    try { return (await this.api.post('/school/preparations', data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPreparation(preparationId: string): Promise<SchoolPreparationResponse> {
    try { return (await this.api.get(`/school/preparations/${preparationId}`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async updateSchoolPreparation(preparationId: string, data: any): Promise<SchoolPreparationResponse> {
    try { return (await this.api.put(`/school/preparations/${preparationId}/draft`, data)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async createSchoolPreparationRevision(preparationId: string): Promise<SchoolPreparationResponse> {
    try { return (await this.api.post(`/school/preparations/${preparationId}/revisions`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async submitSchoolPreparation(preparationId: string): Promise<SchoolPreparationResponse> {
    try { return (await this.api.post(`/school/preparations/${preparationId}/submit`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolPreparation(preparationId: string, action: 'approve' | 'request_corrections', note: string): Promise<SchoolPreparationResponse> {
    try { return (await this.api.put(`/school/preparations/${preparationId}/review`, { action, note })).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async getSchoolPreparationHistory(preparationId: string): Promise<SchoolPreparationResponse> {
    try { return (await this.api.get(`/school/preparations/${preparationId}/history`)).data; }
    catch (e: any) { return this.handleError(e); }
  }

  async searchSchoolDirectory(location: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/directory/search', { params: { location } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async proposeSchoolDirectoryEntry(data: {
    name: string;
    schoolType?: string;
    country: string;
    city: string;
    address?: string;
    phone?: string;
    website?: string;
  }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/school/directory/proposals', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolDirectoryProposal(proposalId: string, status: 'accepted' | 'rejected'): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/school/directory/proposals/${proposalId}`, { status });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async submitSchoolDirectoryClaim(schoolRef: string, data: {
    fullName: string;
    role: string;
    officialEmail: string;
    phone: string;
    evidence: string;
  }): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/school/directory/${encodeURIComponent(schoolRef)}/claim`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolDirectoryClaimStatus(schoolRef: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/school/directory/${encodeURIComponent(schoolRef)}/claim-status`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async reviewSchoolDirectoryClaim(claimId: string, status: 'accepted' | 'rejected'): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/school/directory/claims/${claimId}`, { status });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async submitSchoolAdmission(schoolRef: string, data: {
    fullName: string;
    email: string;
    phone: string;
    currentLevel: string;
    requestedProgram: string;
    motivation: string;
  }): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/school/directory/${encodeURIComponent(schoolRef)}/admissions`, data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMySchoolAdmissions(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/admissions/mine');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getSchoolAdmissionInbox(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/admissions/inbox');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async decideSchoolAdmission(applicationId: string, status: 'info_requested' | 'accepted' | 'rejected', message?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/school/admissions/${applicationId}/decision`, { status, message });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async respondToSchoolAdmission(applicationId: string, message: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/school/admissions/${applicationId}/respond`, { message });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMyAdmissionNotifications(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/school/admissions/notifications');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async markAdmissionNotificationRead(notificationId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/school/admissions/notifications/${notificationId}/read`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async logoutSchoolSession(): Promise<void> {
    await AsyncStorage.removeItem('school_session_token');
    socketService.disconnectSchoolSession();
  }

  async postJob(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/employer/jobs', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getAllJobs(category?: string, search?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/jobs', { params: { category, search } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getJobById(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/employer/jobs/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async addJobComment(jobId: string, content: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/employer/jobs/${jobId}/comments`, { content });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getJobComments(jobId: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get(`/employer/jobs/${jobId}/comments`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getMyJobs(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/me/jobs');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getEmployerAnalytics(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/analytics');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async exportEmployerData(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/export');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateEmployerSettings(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.put('/employer/settings', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getEmployerSchedules(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/schedules');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async createEmployerSchedule(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/employer/schedules', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async deleteEmployerSchedule(id: string): Promise<ApiResponse> {
    try {
      const res = await this.api.delete(`/employer/schedules/${id}`);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async applyForJob(jobId: string, coverLetter: string, resumeUrl?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.post(`/employer/jobs/${jobId}/apply`, { coverLetter, resumeUrl });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getApplications(jobId?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/applications', { params: { jobId } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async updateApplicationStatus(id: string, status: string): Promise<ApiResponse> {
    try {
      const res = await this.api.put(`/employer/applications/${id}/status`, { status });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getEmployerRecentChats(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/employer/recent-chats');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Admin
  async getModerationFeed(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/admin/moderation/feed');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async moderateContent(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/admin/moderation/action', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getLegalDocs(): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/legal');
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // Helpdesk
  async submitHelpdesk(data: { category: string, reason: string, email?: string }): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/support/helpdesk', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async submitFeedback(data: any): Promise<ApiResponse> {
    try {
      const res = await this.api.post('/support/feedback', data);
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  // General
  async checkUpdate(version: string, userId?: string): Promise<ApiResponse> {
    try {
      const res = await this.api.get('/check-update', { params: { version, userId } });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  async getCurrentUser(): Promise<any> {
    try {
      const userString = await AsyncStorage.getItem('user');
      return userString ? JSON.parse(userString) : null;
    } catch (error) { return null; }
  }

  // Helper pour obtenir les infos de l'appareil de manière sécurisée (Web/Mobile)
  async getDeviceInfo() {
    if (Platform.OS === 'web') {
      const browser = window.navigator.userAgent.match(/(Edg|Chrome|Firefox|Version)\/([\d.]+)/);
      return {
        brand: 'Browser',
        model: browser?.[1] || 'Unknown',
        os: 'Web',
        version: browser?.[2] || 'Unknown'
      };
    }
    const Device = require('expo-device');
    return {
      brand: Device.brand || 'Unknown',
      model: Device.modelName || 'Unknown',
      os: Device.osName || 'Unknown',
      version: Device.osVersion || 'Unknown'
    };
  }

  async uploadFile(file: any, type: string = 'image', chatId?: string): Promise<ApiResponse> {
    try {
      const formData = new FormData();

      // Adaptation pour Expo ImagePicker et DocumentPicker
      const fieldName = chatId
        ? 'file'
        : type === 'audio' ? 'audio' : (type === 'image' ? 'image' : (type === 'video' ? 'video' : (type === 'document' ? 'document' : 'file')));

      if (Platform.OS === 'web') {
        // Sur Web, on doit convertir l'URI en Blob/File
        const response = await fetch(file.uri);
        const blob = await response.blob();
        formData.append(fieldName, blob, file.name || `upload_${Date.now()}`);
      } else {
        formData.append(fieldName, {
          uri: Platform.OS === 'android' ? file.uri : file.uri.replace('file://', ''),
          type: file.mimeType || file.type || (type === 'image' ? 'image/jpeg' : 'application/octet-stream'),
          name: file.fileName || file.name || `upload_${Date.now()}${type === 'image' ? '.jpg' : ''}`
        } as any);
      }

      // Route spécifique ou générique
      const uploadRoute = chatId
        ? `/upload/chat/${encodeURIComponent(chatId)}`
        : (['image', 'audio', 'video', 'document'].includes(type)) ? `/upload/${type}` : '/upload';

      const res = await this.api.post(uploadRoute, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    } catch (e: any) { return this.handleError(e); }
  }

  private handleError(error: any): ApiResponse {
    const errorData = error.response?.data;
    const errorMessage = typeof errorData?.error === 'string'
      ? errorData.error
      : (errorData?.message || errorData?.error?.message || error.message || 'Server error');

    if (error.response) {
      return {
        success: false,
        error: errorMessage,
        statusCode: error.response.status,
        isLocked: errorData?.isLocked === true,
        message: typeof errorData?.message === 'string' ? errorData.message : undefined,
      };
    }
    return { success: false, error: errorMessage, message: 'Erreur réseau' };
  }
}

export default ApiService.getInstance();
