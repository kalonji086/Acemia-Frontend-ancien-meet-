import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ArrowLeft, Bus, RefreshCw, ShoppingBasket, Utensils } from 'lucide-react-native';
import { useTheme } from '../context/ThemeContext';
import apiService from '../services/api.service';
import DashboardLiveBadge from '../components/DashboardLiveBadge';
import useDashboardLiveRefresh from '../hooks/useDashboardLiveRefresh';
import SchoolDatePicker from '../components/SchoolDatePicker';
import SchoolTimePicker from '../components/SchoolTimePicker';

type ServiceTab = 'canteen' | 'transport';
type PaymentDraft = { amount: string; transactionReference: string };

export default function SchoolServicesScreen({ route, navigation }: any) {
  const { colors, normalize } = useTheme();
  const isParent = route.params?.audience === 'parent';
  const parentStudentId = route.params?.studentId;
  const activeRole = route.params?.schoolRole || 'promoter';
  const initialTab: ServiceTab = route.name === 'SchoolTransport' ? 'transport' : 'canteen';
  const [activeTab, setActiveTab] = useState<ServiceTab>(initialTab);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [paymentAccessAvailable, setPaymentAccessAvailable] = useState(true);
  const [meals, setMeals] = useState<any[]>([]);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [orders, setOrders] = useState<any[]>([]);
  const [services, setServices] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentDrafts, setPaymentDrafts] = useState<Record<string, PaymentDraft>>({});
  const [menuForm, setMenuForm] = useState({ name: '', description: '', category: '', price: '', currencyCode: 'USD', availableOn: '', stockQuantity: '' });
  const [editingMenuId, setEditingMenuId] = useState<string | null>(null);
  const [transportForm, setTransportForm] = useState({ serviceName: '', routeName: '', description: '', vehicleName: '', departureTime: '', fareAmount: '', currencyCode: 'USD', capacity: '20', isAvailable: true });
  const [editingTransportId, setEditingTransportId] = useState<string | null>(null);
  const [decisionNote, setDecisionNote] = useState('');

  const loadServices = useCallback(async (showLoading = true) => {
    if (showLoading) setLoading(true);
    try {
      if (isParent) {
        const [menuResponse, orderResponse, transportResponse, requestResponse, paymentResponse] = await Promise.all([
          apiService.getPublishedCanteenMeals(),
          apiService.getMyCanteenOrders(parentStudentId),
          apiService.getAvailableSchoolTransport(),
          apiService.getMySchoolTransportRequests(parentStudentId),
          apiService.getMySchoolPaymentDeclarations(parentStudentId)
        ]);
        const failed = [menuResponse, orderResponse, transportResponse, requestResponse].find((response) => !response.success);
        if (failed) throw new Error(failed.error || 'Impossible de charger les services scolaires.');
        setMeals(menuResponse.data || []);
        setOrders(orderResponse.data || []);
        setServices(transportResponse.data || []);
        setRequests(requestResponse.data || []);
        setPaymentAccessAvailable(paymentResponse.success);
        setPayments(paymentResponse.success ? paymentResponse.data || [] : []);
      } else if (activeTab === 'canteen') {
        const [menuResponse, orderResponse, paymentResponse] = await Promise.all([
          apiService.getCanteenMenuItems(),
          apiService.getSchoolCanteenOrders(),
          apiService.getSchoolPaymentDeclarations()
        ]);
        if (!menuResponse.success) throw new Error(menuResponse.error || 'Impossible de charger le menu.');
        if (!orderResponse.success) throw new Error(orderResponse.error || 'Impossible de charger les commandes.');
        setMeals(menuResponse.data || []);
        setOrders(orderResponse.data || []);
        setPaymentAccessAvailable(paymentResponse.success);
        setPayments(paymentResponse.success ? paymentResponse.data || [] : []);
      } else {
        const [servicesResponse, requestResponse, paymentResponse] = await Promise.all([
          apiService.getSchoolTransportServices(),
          apiService.getSchoolTransportRequests(),
          apiService.getSchoolPaymentDeclarations()
        ]);
        if (!servicesResponse.success) throw new Error(servicesResponse.error || 'Impossible de charger les véhicules.');
        if (!requestResponse.success) throw new Error(requestResponse.error || 'Impossible de charger les demandes.');
        setServices(servicesResponse.data || []);
        setRequests(requestResponse.data || []);
        setPaymentAccessAvailable(paymentResponse.success);
        setPayments(paymentResponse.success ? paymentResponse.data || [] : []);
      }
    } catch (error: any) {
      if (showLoading) Alert.alert('Services scolaires', error.message || 'Impossible de charger les services.');
      else console.warn('School services refresh failed', error);
    } finally {
      if (showLoading) setLoading(false);
    }
  }, [activeTab, isParent, parentStudentId]);

  useEffect(() => {
    loadServices().catch((error) => {
      console.error('Unable to load school services', error);
      setLoading(false);
    });
  }, [loadServices]);
  useDashboardLiveRefresh(() => loadServices(false));

  const orderTotal = useMemo(() => meals.reduce((sum, item) => sum + (Number(item.price) || 0) * (cart[item.id] || 0), 0), [cart, meals]);
  const cardStyle = { backgroundColor: colors.surface, borderColor: colors.border };
  const getPaymentSummary = (entityId: string, type: 'order' | 'transport', total: number) => {
    const entityPayments = payments.filter((payment) =>
      type === 'order' ? payment.order_id === entityId : payment.transport_request_id === entityId
    );
    const accepted = entityPayments
      .filter((payment) => payment.status === 'accepted')
      .reduce((sum, payment) => sum + (Number(payment.declared_amount) || 0), 0);
    const pending = entityPayments
      .filter((payment) => payment.status === 'pending')
      .reduce((sum, payment) => sum + (Number(payment.declared_amount) || 0), 0);
    return { accepted, pending, remaining: Math.max(0, total - accepted), hasPending: pending > 0 };
  };
  const updatePaymentDraft = (key: string, field: keyof PaymentDraft, value: string) => {
    setPaymentDrafts((previous) => ({
      ...previous,
      [key]: { amount: previous[key]?.amount || '', transactionReference: previous[key]?.transactionReference || '', [field]: value }
    }));
  };

  const createOrder = async () => {
    const items = Object.entries(cart).filter(([, quantity]) => quantity > 0).map(([menuItemId, quantity]) => ({ menuItemId, quantity }));
    if (!items.length) {
      Alert.alert('Cantine', 'Ajoutez au moins un repas à la commande.');
      return;
    }
    setSaving(true);
    try {
      const response = await apiService.createCanteenOrder(items, parentStudentId);
      if (!response.success) {
        Alert.alert('Cantine', response.error || 'Impossible de créer la commande.');
        return;
      }
      setCart({});
      await loadServices(false);
      Alert.alert('Commande envoyée', 'L’école va traiter votre demande. Déclarez le paiement après avoir effectué votre transaction.');
    } finally {
      setSaving(false);
    }
  };

  const requestTransport = async (serviceId: string) => {
    const response = await apiService.createSchoolTransportRequest(serviceId, parentStudentId);
    if (!response.success) {
      Alert.alert('Transport', response.error || 'Impossible d’envoyer la demande.');
      return;
    }
    await loadServices(false);
    Alert.alert('Demande envoyée', 'La demande est en attente de confirmation par l’école.');
  };

  const submitPayment = async (entityId: string, type: 'order' | 'transport') => {
    const key = `${type}:${entityId}`;
    const draft = paymentDrafts[key];
    if (!draft?.amount || !draft.transactionReference.trim() || !Number.isFinite(Number(draft.amount)) || Number(draft.amount) <= 0) {
      Alert.alert('Déclaration de paiement', 'Saisissez un montant valide et la référence de transaction.');
      return;
    }
    const response = type === 'order'
      ? await apiService.submitCanteenPayment(entityId, { amount: Number(draft.amount), transactionReference: draft.transactionReference.trim() }, parentStudentId)
      : await apiService.submitSchoolTransportPayment(entityId, { amount: Number(draft.amount), transactionReference: draft.transactionReference.trim() }, parentStudentId);
    if (!response.success) {
      Alert.alert('Déclaration de paiement', response.error || 'Impossible d’enregistrer la déclaration.');
      return;
    }
    setPaymentDrafts((previous) => ({ ...previous, [key]: { amount: '', transactionReference: '' } }));
    await loadServices(false);
    Alert.alert('Déclaration enregistrée', 'Le paiement reste en attente jusqu’à sa vérification par l’école.');
  };

  const saveMenuItem = async () => {
    if (!menuForm.name.trim() || !menuForm.price || !Number.isFinite(Number(menuForm.price)) || Number(menuForm.price) < 0) {
      Alert.alert('Menu', 'Saisissez un nom et un prix valide.');
      return;
    }
    const data = {
      ...menuForm,
      name: menuForm.name.trim(),
      description: menuForm.description.trim() || undefined,
      category: menuForm.category.trim() || undefined,
      price: Number(menuForm.price),
      availableOn: menuForm.availableOn || undefined,
      stockQuantity: menuForm.stockQuantity ? Number(menuForm.stockQuantity) : null
    };
    setSaving(true);
    try {
      const response = editingMenuId
        ? await apiService.updateCanteenMenuItem(editingMenuId, data)
        : await apiService.createCanteenMenuItem(data);
      if (!response.success) {
        Alert.alert('Menu', response.error || 'Impossible d’enregistrer ce repas.');
        return;
      }
      setEditingMenuId(null);
      setMenuForm({ name: '', description: '', category: '', price: '', currencyCode: 'USD', availableOn: '', stockQuantity: '' });
      await loadServices(false);
    } finally {
      setSaving(false);
    }
  };

  const editMenuItem = (item: any) => {
    setEditingMenuId(item.id);
    setMenuForm({
      name: item.name || '',
      description: item.description || '',
      category: item.category || '',
      price: String(item.price ?? ''),
      currencyCode: item.currency_code || 'USD',
      availableOn: item.available_on ? String(item.available_on).slice(0, 10) : '',
      stockQuantity: item.stock_quantity === null ? '' : String(item.stock_quantity)
    });
  };

  const toggleMenuPublication = async (item: any) => {
    const response = await apiService.publishCanteenMenuItem(item.id, !item.is_published);
    if (!response.success) {
      Alert.alert('Menu', response.error || 'Impossible de modifier la publication.');
      return;
    }
    await loadServices(false);
  };

  const saveTransportService = async () => {
    if (!transportForm.serviceName.trim() || !transportForm.routeName.trim() || !Number.isFinite(Number(transportForm.fareAmount)) || Number(transportForm.fareAmount) < 0 || !Number.isInteger(Number(transportForm.capacity)) || Number(transportForm.capacity) < 1) {
      Alert.alert('Transport', 'Renseignez le service, l’itinéraire, un tarif valide et une capacité positive.');
      return;
    }
    const data = {
      ...transportForm,
      serviceName: transportForm.serviceName.trim(),
      routeName: transportForm.routeName.trim(),
      description: transportForm.description.trim() || undefined,
      vehicleName: transportForm.vehicleName.trim() || undefined,
      departureTime: transportForm.departureTime.trim() || undefined,
      fareAmount: Number(transportForm.fareAmount),
      capacity: Number(transportForm.capacity)
    };
    setSaving(true);
    try {
      const response = editingTransportId
        ? await apiService.updateSchoolTransportService(editingTransportId, data)
        : await apiService.createSchoolTransportService(data);
      if (!response.success) {
        Alert.alert('Transport', response.error || 'Impossible d’enregistrer le service.');
        return;
      }
      setEditingTransportId(null);
      setTransportForm({ serviceName: '', routeName: '', description: '', vehicleName: '', departureTime: '', fareAmount: '', currencyCode: 'USD', capacity: '20', isAvailable: true });
      await loadServices(false);
    } finally {
      setSaving(false);
    }
  };

  const editTransportService = (item: any) => {
    setEditingTransportId(item.id);
    setTransportForm({
      serviceName: item.service_name || '',
      routeName: item.route_name || '',
      description: item.description || '',
      vehicleName: item.vehicle_name || '',
      departureTime: item.departure_time || '',
      fareAmount: String(item.fare_amount ?? ''),
      currencyCode: item.currency_code || 'USD',
      capacity: String(item.capacity ?? 1),
      isAvailable: item.is_available === true
    });
  };

  const updateOrderStatus = async (orderId: string, status: string) => {
    const response = await apiService.updateSchoolCanteenOrderStatus(orderId, status);
    if (!response.success) {
      Alert.alert('Commande', response.error || 'Impossible de mettre à jour la commande.');
      return;
    }
    await loadServices(false);
  };

  const updateTransportStatus = async (requestId: string, status: string) => {
    const response = await apiService.updateSchoolTransportRequestStatus(requestId, status);
    if (!response.success) {
      Alert.alert('Transport', response.error || 'Impossible de mettre à jour la demande.');
      return;
    }
    await loadServices(false);
  };

  const reviewPayment = async (paymentId: string, decision: 'accepted' | 'rejected') => {
    const response = await apiService.reviewSchoolPaymentDeclaration(paymentId, decision, decisionNote.trim() || undefined);
    if (!response.success) {
      Alert.alert('Paiement', response.error || 'Impossible de traiter cette déclaration.');
      return;
    }
    setDecisionNote('');
    await loadServices(false);
    if (decision === 'accepted') Alert.alert('Paiement vérifié', `Reçu : ${response.data?.receipt_number || 'généré'}`);
  };

  const input = (value: string, onChangeText: (text: string) => void, placeholder: string, keyboardType?: any) => (
    <TextInput value={value} onChangeText={onChangeText} placeholder={placeholder} placeholderTextColor={colors.text.disabled} keyboardType={keyboardType} style={[styles.input, { color: colors.text.primary, borderColor: colors.border }]} />
  );
  const section = (title: string, subtitle?: string) => (
    <View style={styles.sectionHeading}>
      <Text style={[styles.sectionTitle, { color: colors.text.primary, fontSize: normalize(17) }]}>{title}</Text>
      {!!subtitle && <Text style={{ color: colors.text.secondary, fontSize: 12, marginTop: 3 }}>{subtitle}</Text>}
    </View>
  );

  if (loading) return <View style={[styles.centered, { backgroundColor: colors.background }]}><ActivityIndicator size="large" color={colors.primary} /></View>;

  const canManagePayments = !isParent && paymentAccessAvailable;
  const relevantPayments = payments.filter((payment) => activeTab === 'canteen' ? Boolean(payment.order_id) : Boolean(payment.transport_request_id));

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Retour"><ArrowLeft size={23} color={colors.text.primary} /></TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.title, { color: colors.text.primary, fontSize: normalize(18) }]}>{activeTab === 'canteen' ? 'Cantine scolaire' : 'Transport scolaire'}</Text>
          <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{isParent ? 'Services disponibles pour votre enfant' : `Gestion · ${activeRole === 'promoter' ? 'Promoteur' : activeRole}`}</Text>
        </View>
        <TouchableOpacity onPress={() => void loadServices()} accessibilityRole="button" accessibilityLabel="Actualiser"><RefreshCw size={19} color={colors.primary} /></TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
        <DashboardLiveBadge />
        <View style={styles.tabRow}>
          <TouchableOpacity onPress={() => setActiveTab('canteen')} style={[styles.tab, { backgroundColor: activeTab === 'canteen' ? colors.primary : colors.surface, borderColor: colors.border }]}>
            <Utensils size={16} color={activeTab === 'canteen' ? '#fff' : colors.primary} /><Text style={{ color: activeTab === 'canteen' ? '#fff' : colors.text.primary, fontWeight: '700' }}>Cantine</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setActiveTab('transport')} style={[styles.tab, { backgroundColor: activeTab === 'transport' ? colors.primary : colors.surface, borderColor: colors.border }]}>
            <Bus size={16} color={activeTab === 'transport' ? '#fff' : colors.primary} /><Text style={{ color: activeTab === 'transport' ? '#fff' : colors.text.primary, fontWeight: '700' }}>Transport</Text>
          </TouchableOpacity>
        </View>

        {activeTab === 'canteen' && (
          <>
            {isParent ? (
              <>
                {section('Menu publié', 'Les disponibilités et stocks sont actualisés automatiquement.')}
                {meals.map((meal) => (
                  <View key={meal.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{meal.name} · {meal.price} {meal.currency_code}</Text>
                    {!!meal.description && <Text style={{ color: colors.text.secondary }}>{meal.description}</Text>}
                    <Text style={{ color: colors.text.secondary, fontSize: 12 }}>{meal.category || 'Repas'} · {meal.available_on || 'Disponible selon le menu'} · Stock {meal.available_quantity ?? 'non limité'}</Text>
                    <View style={styles.quantityRow}>
                      <TouchableOpacity onPress={() => setCart((current) => ({ ...current, [meal.id]: Math.max(0, (current[meal.id] || 0) - 1) }))} style={[styles.quantityButton, { borderColor: colors.border }]}><Text style={{ color: colors.text.primary }}>−</Text></TouchableOpacity>
                      <Text style={[styles.quantity, { color: colors.text.primary }]}>{cart[meal.id] || 0}</Text>
                      <TouchableOpacity onPress={() => setCart((current) => ({ ...current, [meal.id]: Math.min(Number(meal.available_quantity ?? 100), (current[meal.id] || 0) + 1) }))} style={[styles.quantityButton, { borderColor: colors.border }]}><Text style={{ color: colors.text.primary }}>+</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
                {meals.length > 0 && (
                  <View style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Total estimé : {orderTotal.toFixed(2)} {meals.find((meal) => cart[meal.id] > 0)?.currency_code || 'USD'}</Text>
                    <TouchableOpacity onPress={() => void createOrder()} disabled={saving} style={[styles.primaryButton, { backgroundColor: colors.primary }]}>
                      {saving ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryButtonText}>Envoyer la commande</Text>}
                    </TouchableOpacity>
                  </View>
                )}
                {section('Commandes de mon enfant')}
                {orders.map((order) => {
                  const key = `order:${order.id}`;
                  const payment = getPaymentSummary(order.id, 'order', Number(order.total_amount) || 0);
                  return (
                    <View key={order.id} style={[styles.card, cardStyle]}>
                      <Text style={[styles.cardTitle, { color: colors.text.primary }]}>Commande · {order.total_amount} {order.currency_code} · {order.status}</Text>
                      {(order.items || []).map((item: any) => <Text key={item.menuItemId} style={{ color: colors.text.secondary }}>{item.quantity} × {item.name}</Text>)}
                      {payment.accepted > 0 && <Text style={{ color: colors.primary, fontWeight: '700' }}>Paiements vérifiés : {payment.accepted.toFixed(2)} {order.currency_code} · Solde : {payment.remaining.toFixed(2)} {order.currency_code}</Text>}
                      {payment.hasPending && <Text style={{ color: colors.text.secondary }}>Déclaration en attente de vérification : {payment.pending.toFixed(2)} {order.currency_code}</Text>}
                      {!paymentAccessAvailable && <Text style={{ color: colors.text.secondary }}>Le module Paiements n’est pas disponible pour ce compte.</Text>}
                      {paymentAccessAvailable && !payment.hasPending && payment.remaining > 0 ? (
                        <>
                          {input(paymentDrafts[key]?.amount ?? String(payment.remaining), (value) => updatePaymentDraft(key, 'amount', value), 'Montant déclaré', 'decimal-pad')}
                          {input(paymentDrafts[key]?.transactionReference || '', (value) => updatePaymentDraft(key, 'transactionReference', value), 'Référence de transaction')}
                          <TouchableOpacity onPress={() => void submitPayment(order.id, 'order')} style={[styles.outlineButton, { borderColor: colors.primary }]}><Text style={{ color: colors.primary, fontWeight: '700' }}>Déclarer le paiement</Text></TouchableOpacity>
                        </>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : (
              <>
                {section('Créer ou modifier un repas')}
                <View style={[styles.card, cardStyle]}>
                  {input(menuForm.name, (value) => setMenuForm((form) => ({ ...form, name: value })), 'Nom du repas')}
                  {input(menuForm.description, (value) => setMenuForm((form) => ({ ...form, description: value })), 'Description')}
                  {input(menuForm.category, (value) => setMenuForm((form) => ({ ...form, category: value })), 'Catégorie')}
                  <View style={styles.formRow}>
                    {input(menuForm.price, (value) => setMenuForm((form) => ({ ...form, price: value })), 'Prix', 'decimal-pad')}
                    {input(menuForm.currencyCode, (value) => setMenuForm((form) => ({ ...form, currencyCode: value.toUpperCase() })), 'Devise')}
                  </View>
                  <View style={styles.formRow}>
                    <SchoolDatePicker label="Date de disponibilité (facultative)" value={menuForm.availableOn} optional onChange={(value) => setMenuForm((form) => ({ ...form, availableOn: value }))} style={{ flex: 1 }} />
                    {input(menuForm.stockQuantity, (value) => setMenuForm((form) => ({ ...form, stockQuantity: value })), 'Stock (facultatif)', 'number-pad')}
                  </View>
                  <TouchableOpacity onPress={() => void saveMenuItem()} disabled={saving} style={[styles.primaryButton, { backgroundColor: colors.primary }]}><Text style={styles.primaryButtonText}>{editingMenuId ? 'Enregistrer les modifications' : 'Ajouter au menu'}</Text></TouchableOpacity>
                  {!!editingMenuId && <TouchableOpacity onPress={() => { setEditingMenuId(null); setMenuForm({ name: '', description: '', category: '', price: '', currencyCode: 'USD', availableOn: '', stockQuantity: '' }); }}><Text style={{ color: colors.danger, textAlign: 'center', marginTop: 10 }}>Annuler la modification</Text></TouchableOpacity>}
                </View>
                {section('Menu et commandes')}
                {meals.map((meal) => (
                  <View key={meal.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{meal.name} · {meal.price} {meal.currency_code} · {meal.is_published ? 'Publié' : 'Brouillon'}</Text>
                    <View style={styles.actionsRow}>
                      <TouchableOpacity onPress={() => editMenuItem(meal)} style={[styles.outlineButton, { borderColor: colors.primary }]}><Text style={{ color: colors.primary }}>Modifier</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => void toggleMenuPublication(meal)} style={[styles.outlineButton, { borderColor: colors.primary }]}><Text style={{ color: colors.primary }}>{meal.is_published ? 'Dépublier' : 'Publier'}</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
                {orders.map((order) => (
                  <View key={order.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{order.student_name} · {order.total_amount} {order.currency_code} · {order.status}</Text>
                    {(order.items || []).map((item: any) => <Text key={item.menuItemId} style={{ color: colors.text.secondary }}>{item.quantity} × {item.name}</Text>)}
                    <View style={styles.actionsRow}>
                      {(['accepted', 'preparing', 'ready', 'completed', 'rejected'] as const).map((status) => (
                        <TouchableOpacity key={status} onPress={() => void updateOrderStatus(order.id, status)} style={[styles.statusButton, { borderColor: colors.border }]}>
                          <Text style={{ color: colors.text.primary, fontSize: 11 }}>{status}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ))}
              </>
            )}
          </>
        )}

        {activeTab === 'transport' && (
          <>
            {isParent ? (
              <>
                {section('Services disponibles', 'Nombre de places disponibles par véhicule.')}
                {services.map((service) => (
                  <View key={service.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{service.route_name} · {service.service_name}</Text>
                    <Text style={{ color: colors.text.secondary }}>{service.vehicle_name || 'Véhicule scolaire'} · Départ {service.departure_time || 'à confirmer'}</Text>
                    <Text style={{ color: colors.text.secondary }}>{service.available_seats} places · {service.fare_amount} {service.currency_code}</Text>
                    <TouchableOpacity onPress={() => void requestTransport(service.id)} style={[styles.primaryButton, { backgroundColor: colors.primary }]}><Text style={styles.primaryButtonText}>Demander une place</Text></TouchableOpacity>
                  </View>
                ))}
                {section('Demandes de mon enfant')}
                {requests.map((request) => {
                  const key = `transport:${request.id}`;
                  const payment = getPaymentSummary(request.id, 'transport', Number(request.total_amount) || 0);
                  return (
                    <View key={request.id} style={[styles.card, cardStyle]}>
                      <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{request.route_name} · {request.total_amount} {request.currency_code} · {request.status}</Text>
                      {payment.accepted > 0 && <Text style={{ color: colors.primary, fontWeight: '700' }}>Paiements vérifiés : {payment.accepted.toFixed(2)} {request.currency_code} · Solde : {payment.remaining.toFixed(2)} {request.currency_code}</Text>}
                      {payment.hasPending && <Text style={{ color: colors.text.secondary }}>Déclaration en attente de vérification : {payment.pending.toFixed(2)} {request.currency_code}</Text>}
                      {!paymentAccessAvailable && <Text style={{ color: colors.text.secondary }}>Le module Paiements n’est pas disponible pour ce compte.</Text>}
                      {paymentAccessAvailable && !payment.hasPending && payment.remaining > 0 ? (
                        <>
                          {input(paymentDrafts[key]?.amount ?? String(payment.remaining), (value) => updatePaymentDraft(key, 'amount', value), 'Montant déclaré', 'decimal-pad')}
                          {input(paymentDrafts[key]?.transactionReference || '', (value) => updatePaymentDraft(key, 'transactionReference', value), 'Référence de transaction')}
                          <TouchableOpacity onPress={() => void submitPayment(request.id, 'transport')} style={[styles.outlineButton, { borderColor: colors.primary }]}><Text style={{ color: colors.primary, fontWeight: '700' }}>Déclarer le paiement</Text></TouchableOpacity>
                        </>
                      ) : null}
                    </View>
                  );
                })}
              </>
            ) : (
              <>
                {section('Créer ou modifier un service')}
                <View style={[styles.card, cardStyle]}>
                  {input(transportForm.serviceName, (value) => setTransportForm((form) => ({ ...form, serviceName: value })), 'Nom du service / bus')}
                  {input(transportForm.routeName, (value) => setTransportForm((form) => ({ ...form, routeName: value })), 'Itinéraire')}
                  {input(transportForm.description, (value) => setTransportForm((form) => ({ ...form, description: value })), 'Description')}
                  <View style={styles.formRow}>
                    {input(transportForm.vehicleName, (value) => setTransportForm((form) => ({ ...form, vehicleName: value })), 'Véhicule')}
                    <SchoolTimePicker label="Heure de départ" value={transportForm.departureTime} onChange={(value) => setTransportForm((form) => ({ ...form, departureTime: value }))} style={{ flex: 1 }} />
                  </View>
                  <View style={styles.formRow}>
                    {input(transportForm.fareAmount, (value) => setTransportForm((form) => ({ ...form, fareAmount: value })), 'Tarif', 'decimal-pad')}
                    {input(transportForm.currencyCode, (value) => setTransportForm((form) => ({ ...form, currencyCode: value.toUpperCase() })), 'Devise')}
                    {input(transportForm.capacity, (value) => setTransportForm((form) => ({ ...form, capacity: value })), 'Places', 'number-pad')}
                  </View>
                  <TouchableOpacity onPress={() => void saveTransportService()} disabled={saving} style={[styles.primaryButton, { backgroundColor: colors.primary }]}><Text style={styles.primaryButtonText}>{editingTransportId ? 'Enregistrer le service' : 'Ajouter le service'}</Text></TouchableOpacity>
                  {!!editingTransportId && <TouchableOpacity onPress={() => { setEditingTransportId(null); setTransportForm({ serviceName: '', routeName: '', description: '', vehicleName: '', departureTime: '', fareAmount: '', currencyCode: 'USD', capacity: '20', isAvailable: true }); }}><Text style={{ color: colors.danger, textAlign: 'center', marginTop: 10 }}>Annuler la modification</Text></TouchableOpacity>}
                </View>
                {section('Véhicules et demandes')}
                {services.map((service) => (
                  <View key={service.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{service.route_name} · {service.service_name}</Text>
                    <Text style={{ color: colors.text.secondary }}>{service.occupied_seats}/{service.capacity} places réservées · {service.is_available ? 'Disponible' : 'Indisponible'}</Text>
                    <TouchableOpacity onPress={() => editTransportService(service)} style={[styles.outlineButton, { borderColor: colors.primary }]}><Text style={{ color: colors.primary }}>Modifier</Text></TouchableOpacity>
                  </View>
                ))}
                {requests.map((request) => (
                  <View key={request.id} style={[styles.card, cardStyle]}>
                    <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{request.student_name} · {request.route_name} · {request.status}</Text>
                    <View style={styles.actionsRow}>
                      <TouchableOpacity onPress={() => void updateTransportStatus(request.id, 'accepted')} style={[styles.statusButton, { borderColor: colors.success }]}><Text style={{ color: colors.success }}>Accepter</Text></TouchableOpacity>
                      <TouchableOpacity onPress={() => void updateTransportStatus(request.id, 'rejected')} style={[styles.statusButton, { borderColor: colors.danger }]}><Text style={{ color: colors.danger }}>Refuser</Text></TouchableOpacity>
                    </View>
                  </View>
                ))}
              </>
            )}
          </>
        )}

        {!isParent && !paymentAccessAvailable && (
          <Text style={{ color: colors.text.secondary }}>Le menu et les demandes restent disponibles, mais le module Paiements n’est pas attribué : les déclarations ne peuvent pas être vérifiées ici.</Text>
        )}
        {canManagePayments && (
          <>
            {section('Vérification manuelle des paiements', 'Une déclaration n’est pas un paiement confirmé. Vérifiez la transaction avant de décider.')}
            {input(decisionNote, setDecisionNote, 'Note de décision (facultative)')}
            {relevantPayments.map((payment) => (
              <View key={payment.id} style={[styles.card, cardStyle]}>
                <Text style={[styles.cardTitle, { color: colors.text.primary }]}>{payment.student_name} · {payment.declared_amount} {payment.currency_code} · {payment.status}</Text>
                <Text style={{ color: colors.text.secondary }}>Référence : {payment.transaction_reference}</Text>
                {payment.receipt_number ? <Text style={{ color: colors.success, fontWeight: '700' }}>Reçu {payment.receipt_number}</Text> : null}
                {payment.status === 'pending' && (
                  <View style={styles.actionsRow}>
                    <TouchableOpacity onPress={() => void reviewPayment(payment.id, 'accepted')} style={[styles.statusButton, { borderColor: colors.success }]}><Text style={{ color: colors.success }}>Transaction reçue</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => void reviewPayment(payment.id, 'rejected')} style={[styles.statusButton, { borderColor: colors.danger }]}><Text style={{ color: colors.danger }}>Rejeter</Text></TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
            {!relevantPayments.length && <Text style={{ color: colors.text.secondary }}>Aucune déclaration de paiement dans cette catégorie.</Text>}
          </>
        )}
        {isParent && !meals.length && activeTab === 'canteen' && <Text style={{ color: colors.text.secondary }}>Aucun repas publié actuellement.</Text>}
        {isParent && !services.length && activeTab === 'transport' && <Text style={{ color: colors.text.secondary }}>Aucun bus disponible actuellement.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 16, paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth },
  title: { fontWeight: '800' },
  content: { padding: 16, paddingBottom: 38, gap: 12 },
  tabRow: { flexDirection: 'row', gap: 8 },
  tab: { flex: 1, minHeight: 43, borderWidth: 1, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 7 },
  sectionHeading: { marginTop: 7 },
  sectionTitle: { fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 15, padding: 13, gap: 7 },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 11, minHeight: 42, marginTop: 3 },
  formRow: { flexDirection: 'row', gap: 7 },
  primaryButton: { minHeight: 44, borderRadius: 11, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, marginTop: 6 },
  primaryButtonText: { color: '#fff', fontWeight: '800' },
  outlineButton: { borderWidth: 1, borderRadius: 10, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10, marginTop: 4 },
  quantityRow: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 3 },
  quantityButton: { borderWidth: 1, borderRadius: 8, width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  quantity: { fontWeight: '800', minWidth: 20, textAlign: 'center' },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 6 },
  statusButton: { borderWidth: 1, borderRadius: 9, paddingVertical: 7, paddingHorizontal: 9 }
});
