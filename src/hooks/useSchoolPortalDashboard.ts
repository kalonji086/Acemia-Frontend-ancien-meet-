import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import apiService from '../services/api.service';
import useDashboardLiveRefresh from './useDashboardLiveRefresh';

type Audience = 'parent' | 'student';
type ApiResult = { success?: boolean; data?: any[]; error?: string } | null;

const loadOptionalListCount = async (
  label: string,
  request: () => Promise<ApiResult>
): Promise<number | null> => {
  try {
    const response = await request();
    if (!response?.success) {
      console.warn(`Unable to load ${label}`, response?.error || 'Request failed');
      return null;
    }
    return Array.isArray(response.data) ? response.data.length : 0;
  } catch (error) {
    console.error(`Unable to load ${label}`, error);
    return null;
  }
};

export default function useSchoolPortalDashboard(audience: Audience, studentId?: string) {
  const [loading, setLoading] = useState(true);
  const [portal, setPortal] = useState<any>(null);
  const [summary, setSummary] = useState({
    bulletins: null as number | null,
    certificates: null as number | null,
    meals: null as number | null,
    transport: null as number | null,
    canteenOrders: null as number | null,
    transportRequests: null as number | null
  });

  const loadPortal = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      const response = await apiService.getSchoolPortalDashboard(studentId);
      if (!response.success) {
        if (showLoading) {
          Alert.alert(
            audience === 'parent' ? 'Espace Parent' : 'Espace Élève',
            response.error || 'Impossible de charger vos données scolaires.'
          );
        } else {
          console.warn('School portal refresh failed', response.error);
        }
        return;
      }

      setPortal(response.data);
      const optionalRequests: Promise<number | null>[] = [
        loadOptionalListCount('school bulletins', () => apiService.getMySchoolBulletins(studentId)),
        loadOptionalListCount('school certificates', () => apiService.getMySchoolCertificates(studentId))
      ];
      if (audience === 'parent') {
        optionalRequests.push(
          loadOptionalListCount('published canteen meals', () => apiService.getPublishedCanteenMeals()),
          loadOptionalListCount('available school transport', () => apiService.getAvailableSchoolTransport()),
          loadOptionalListCount('canteen orders', () => apiService.getMyCanteenOrders(studentId)),
          loadOptionalListCount('school transport requests', () => apiService.getMySchoolTransportRequests(studentId))
        );
      }
      const [bulletins, certificates, meals = null, transport = null, canteenOrders = null, transportRequests = null] =
        await Promise.all(optionalRequests);
      setSummary({ bulletins, certificates, meals, transport, canteenOrders, transportRequests });
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [audience, studentId]);

  useEffect(() => {
    loadPortal().catch((error) => {
      console.error('Unable to load school portal', error);
      setLoading(false);
    });
  }, [loadPortal]);

  useDashboardLiveRefresh(() => loadPortal(false));

  return { loading, portal, summary, loadPortal };
}
