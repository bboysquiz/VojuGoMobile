import { Image } from 'expo-image';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import {
  getContractorVehicle,
  getVehiclePhotos,
  getVehiclePhotoURL,
} from '../api/contractor.api';
import {
  formatVehiclePropertyValue,
  getVehiclePropertyEntries,
  getVehiclePropertyLabel,
  getVehicleTypeLabel,
  type ContractorVehicle,
  type VehiclePhotoSlot,
} from '../model/contractor.types';
import { photoLabels } from '../model/vehicle-editor';
import { CabinetEmailBanner } from '../../components/CabinetEmail';
import { EquipmentPassport } from './EquipmentPassport';
import { VehicleEditorHeader } from './VehicleEditorFields';

const isAndroid = Platform.OS === 'android';
const photoIcon = require('../../../../../assets/contractor-vehicle/camera.svg');

type DetailState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | {
      status: 'ready';
      vehicle: ContractorVehicle;
      photos: Partial<Record<VehiclePhotoSlot, string>>;
    };

function Spec({
  value,
  label,
  compact,
}: {
  value?: string;
  label: string;
  compact?: boolean;
}) {
  return (
    <View style={[styles.spec, compact && styles.specCompact]}>
      {value ? <Text style={styles.specValue}>{value}</Text> : null}
      <Text style={styles.specLabel}>{label}</Text>
    </View>
  );
}

function EquipmentSpecs({ vehicle }: { vehicle: ContractorVehicle }) {
  const properties = getVehiclePropertyEntries(vehicle.properties);
  if (properties.length === 0) return null;

  const crane = vehicle.properties.type === 'crane_truck';
  const compact = properties.length > 1;
  const top = compact ? properties.slice(0, 2) : [];
  const rest = compact ? properties.slice(2) : properties;

  return (
    <View style={styles.panel}>
      <Text style={styles.panelTitle}>
        {crane ? 'Характеристики · манипулятор' : 'Характеристики'}
      </Text>
      <View style={styles.specList}>
        {compact ? (
          <View style={[styles.specPair, isAndroid && styles.specPairAndroid]}>
            {top.map(([name, value]) => (
              <Spec
                key={name}
                compact
                label={getVehiclePropertyLabel(name)}
                value={formatVehiclePropertyValue(name, value)}
              />
            ))}
          </View>
        ) : null}
        {rest.map(([name, value]) => (
          <Spec
            key={name}
            label={getVehiclePropertyLabel(name)}
            value={formatVehiclePropertyValue(name, value)}
          />
        ))}
      </View>
    </View>
  );
}

function DetailPhoto({
  slot,
  uri,
  height,
}: {
  slot: VehiclePhotoSlot;
  uri?: string;
  height: number;
}) {
  return (
    <View
      accessibilityLabel={photoLabels[slot]}
      style={[styles.photo, { height }, !uri && styles.photoEmpty]}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="none"
        />
      ) : (
        <Image source={photoIcon} style={styles.icon} contentFit="contain" />
      )}
      <Text style={uri ? styles.photoLabel : styles.emptyPhotoLabel}>
        {photoLabels[slot]}
      </Text>
    </View>
  );
}

function DetailSkeleton() {
  return (
    <ScrollView
      accessibilityLabel="Загружаем технику"
      style={styles.scroll}
      contentContainerStyle={styles.content}
    >
      <View style={[styles.loadingBlock, { height: 219 }]} />
      <View style={styles.loadingSection}>
        <View style={[styles.loadingBlock, { width: 140, height: 24 }]} />
        <View style={[styles.loadingBlock, { height: 68 }]} />
        <View style={[styles.loadingBlock, { width: 100, height: 14 }]} />
      </View>
      <View style={styles.loadingSection}>
        <View style={[styles.loadingBlock, { width: 160, height: 24 }]} />
        <View style={[styles.loadingBlock, { height: 68 }]} />
      </View>
    </ScrollView>
  );
}

export function ContractorEquipmentDetails() {
  const { vehicleId } = useLocalSearchParams<{ vehicleId: string }>();
  const router = useRouter();
  const [state, setState] = useState<DetailState>({ status: 'loading' });
  const request = useRef<AbortController | null>(null);

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    try {
      const [vehicle, photoList] = await Promise.all([
        getContractorVehicle(vehicleId, controller.signal),
        getVehiclePhotos(vehicleId, controller.signal),
      ]);
      const items = await Promise.all(
        photoList.photos.map(async ({ slot }) => {
          const link = await getVehiclePhotoURL(
            vehicleId,
            slot,
            controller.signal,
          ).catch(() => null);
          return [slot, link?.url] as const;
        }),
      );
      if (!controller.signal.aborted)
        setState({
          status: 'ready',
          vehicle,
          photos: Object.fromEntries(items),
        });
    } catch (error) {
      if (!controller.signal.aborted)
        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Не удалось загрузить технику',
        });
    }
  }, [vehicleId]);

  useFocusEffect(
    useCallback(() => {
      void load();
      return () => request.current?.abort();
    }, [load]),
  );

  const vehicle = state.status === 'ready' ? state.vehicle : undefined;
  const title = vehicle
    ? getVehicleTypeLabel(vehicle.properties.type ?? '') || vehicle.model
    : 'Моя техника';
  const editingUnavailable = vehicle?.publication_status === 'pending_review' ||
    vehicle?.publication_status === 'pending_verification';
  const edit = () =>
    router.navigate({
      pathname: '/cabinet/contractor/vehicles/[vehicleId]/edit',
      params: { vehicleId },
    });
  const back = () =>
    router.canGoBack()
      ? router.back()
      : router.replace('/cabinet/contractor/profile');

  return (
    <View style={styles.screen}>
      <VehicleEditorHeader editing title={title} onClose={back} />
      <CabinetEmailBanner />
      {state.status === 'loading' ? (
        <DetailSkeleton />
      ) : state.status === 'error' ? (
        <View style={styles.content}>
          <Text accessibilityRole="alert" style={styles.specLabel}>
            {state.message}
          </Text>
          <Pressable
            accessibilityRole="button"
            style={styles.editButton}
            onPress={() => {
              setState({ status: 'loading' });
              void load();
            }}
          >
            <Text style={styles.editLabel}>Попробовать ещё раз</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.content}
        >
          <EquipmentPassport
            vehicle={state.vehicle}
            thumbnail={state.photos.front}
          />
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Документы</Text>
            <View style={styles.specList}>
              <Spec
                value={state.vehicle.sts ?? undefined}
                label="Серия и номер СТС"
              />
            </View>
            <Text style={styles.photoTitle}>Фото СТС</Text>
            <View style={styles.photoRow}>
              <DetailPhoto
                slot="sts_front"
                uri={state.photos.sts_front}
                height={120}
              />
              <DetailPhoto
                slot="sts_back"
                uri={state.photos.sts_back}
                height={120}
              />
            </View>
          </View>
          <EquipmentSpecs vehicle={state.vehicle} />
          <View style={styles.panel}>
            <Text style={styles.panelTitle}>Фото техники</Text>
            <View style={styles.photoRow}>
              <DetailPhoto slot="front" uri={state.photos.front} height={112} />
              <DetailPhoto slot="rear" uri={state.photos.rear} height={112} />
            </View>
            <View style={styles.photoRow}>
              <DetailPhoto slot="left" uri={state.photos.left} height={112} />
              <DetailPhoto slot="right" uri={state.photos.right} height={112} />
            </View>
          </View>
          <Text style={styles.specLabel}>
            После изменения техника снова пройдёт проверку
          </Text>
        </ScrollView>
      )}
      {state.status === 'ready' ? (
        <View style={styles.actionBar}>
          <Pressable
            accessibilityRole="button"
            disabled={editingUnavailable}
            style={[
              styles.editButton,
              editingUnavailable && styles.editDisabled,
            ]}
            onPress={edit}
          >
            <Text style={styles.editLabel}>Изменить данные</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#f1f1f1' },
  icon: { width: 24, height: 24 },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 16 },
  loadingBlock: { borderRadius: 12, backgroundColor: '#e3e3e3' },
  loadingSection: {
    borderRadius: 12,
    backgroundColor: '#ffffff',
    padding: 16,
    gap: 12,
  },
  panel: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#c5c4bc',
    borderRadius: 12,
    backgroundColor: '#ffffff',
  },
  panelTitle: {
    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 24,
    color: '#191919',
    includeFontPadding: false,
  },
  spec: {
    minHeight: 68,
    backgroundColor: '#f3f3f3',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
  },
  specCompact: { width: 161, maxWidth: '100%', flexShrink: 1 },
  specValue: {
    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 24,
    color: '#191919',
    includeFontPadding: false,
  },
  specLabel: {
    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,
    color: '#808080',
    includeFontPadding: false,
  },
  specList: { gap: 2, borderRadius: 12, overflow: 'hidden' },
  specPair: { gap: 2, alignItems: 'flex-start' },
  specPairAndroid: { flexDirection: 'row', alignItems: 'stretch', gap: 4 },
  photoTitle: {
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    color: '#191919',
    includeFontPadding: false,
  },
  photoRow: { flexDirection: 'row', gap: 12 },
  photo: {
    flex: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#f3f3f3',
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoEmpty: { gap: 8, backgroundColor: '#f1f1f1' },
  photoLabel: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    backgroundColor: '#ffffff',
    color: '#191919',
    fontFamily: 'Roboto_500Medium',
    fontSize: 12,
    lineHeight: 16,
    includeFontPadding: false,
  },
  emptyPhotoLabel: {
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 18,
    color: '#191919',
    includeFontPadding: false,
  },
  actionBar: {
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#f1f1f1',
  },
  editButton: {
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
  },
  editDisabled: { backgroundColor: '#808080' },
  editLabel: {
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    color: '#ffffff',
    includeFontPadding: false,
  },
});
