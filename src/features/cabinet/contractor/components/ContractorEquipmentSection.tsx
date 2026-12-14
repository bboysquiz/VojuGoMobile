import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  deleteContractorVehicle,
  getContractorVehicles,
  getVehiclePhotos,
  getVehiclePhotoURL,
} from '../api/contractor.api';
import {
  getVehicleTypeLabel,
  type ContractorVehicle,
  type VehiclePhotoSlot,
} from '../model/contractor.types';
import { EquipmentPassport, EquipmentRow } from './EquipmentPassport';
import { ProfileConfirmSheet } from '../../components/ProfileSheets';
import { useCabinetEmail } from '../../model/cabinet-email';
import { runVehicleDraftOperation } from '../model/vehicle-draft-sync';
import {
  deleteVehicleDraft, getDraftPhotoSlots, isVehicleDraftSynced, listVehicleDrafts, readVehicleDraft,
  subscribeToVehicleDrafts, type VehicleDraft,
} from '../model/vehicle-drafts';

interface FleetItem {
  vehicle: ContractorVehicle;
  slots?: VehiclePhotoSlot[];
  thumbnail?: string;
}

type FleetState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: FleetItem[] };

type Layout = 'cards' | 'list';

const assets = {
  add: require('../../../../../assets/contractor-equipment/add.svg'),
  empty: require('../../../../../assets/contractor-equipment/empty.svg'),
  toggleCards: require('../../../../../assets/contractor-equipment/toggle-cards.svg'),
  toggleList: require('../../../../../assets/contractor-equipment/toggle-list.svg'),
};

function wasRejected(vehicle: ContractorVehicle) {
  return (
    vehicle.publication_status === 'draft' &&
    (Boolean(vehicle.publication_rejection_reason?.trim()) ||
      Object.values(vehicle.field_comments ?? {}).some(
        (comment) => comment.trim() !== '',
      ))
  );
}

function underReview({ publication_status }: ContractorVehicle) {
  return (
    publication_status === 'pending_verification' ||
    publication_status === 'pending_review'
  );
}

function draftSteps(vehicle: Pick<FleetItem['vehicle'], 'properties' | 'model' | 'license_plate'>, slots?: VehiclePhotoSlot[]) {
  const { properties } = vehicle;
  const characteristicsComplete =
    Boolean(properties.type) &&
    (properties.type !== 'crane_truck' ||
      [
        properties.side_capacity,
        properties.boom_capacity,
        properties.bed_length,
      ].every((value) => Number(value) > 0)) &&
    (properties.type !== 'dump_truck' || Number(properties.capacity) > 0);

  return [
    Boolean(vehicle.license_plate.trim()),
    Boolean(slots?.includes('sts_front') && slots.includes('sts_back')),
    Boolean(vehicle.model.trim()) && characteristicsComplete,
    Boolean(
      slots &&
      (['front', 'rear', 'left', 'right'] as const).every((slot) =>
        slots.includes(slot),
      ),
    ),
  ];
}

function EquipmentSkeleton() {
  return (
    <View style={styles.stack} accessibilityLabel="Загружаем технику">
      <View style={[styles.skeleton, { width: 180, height: 24 }]} />
      {[0, 1].map((index) => (
        <View key={index} style={styles.skeletonRow}>
          <View style={[styles.skeleton, { width: 90, height: 14 }]} />
          <View style={[styles.skeleton, { width: 200, height: 14 }]} />
        </View>
      ))}
      <View style={[styles.skeleton, { width: 140, height: 24 }]} />
      <View style={styles.skeletonPassport}>
        <View style={[styles.skeleton, { width: 100, height: 14 }]} />
        <View style={[styles.skeleton, { width: 180, height: 24 }]} />
        <View style={[styles.skeleton, { width: 120, height: 14 }]} />
        <View style={[styles.skeleton, { width: 120, height: 28 }]} />
      </View>
    </View>
  );
}

function AddEquipmentButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={styles.addButton}
    >
      <Image
        source={assets.add}
        style={styles.icon}
        tintColor="#000000"
        contentFit="contain"
      />
      <Text style={styles.actionLabel}>Добавить технику</Text>
    </Pressable>
  );
}

function ViewToggle({
  layout,
  onChange,
}: {
  layout: Layout;
  onChange: (layout: Layout) => void;
}) {
  return (
    <View style={styles.toggle}>
      <Image
        source={layout === 'cards' ? assets.toggleCards : assets.toggleList}
        style={styles.toggleImage}
        contentFit="contain"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Карточки"
        accessibilityState={{ selected: layout === 'cards' }}
        onPress={() => onChange('cards')}
        style={styles.toggleButton}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Список"
        accessibilityState={{ selected: layout === 'list' }}
        onPress={() => onChange('list')}
        style={styles.toggleButton}
      />
    </View>
  );
}

export function ContractorEquipmentSection() {
  const router = useRouter();
  const { user, offline, retryConnection } = useCabinetEmail();
  const accountId = user?.id;
  const [layout, setLayout] = useState<Layout>('cards');
  const [state, setState] = useState<FleetState>({ status: 'loading' });
  const [localDrafts, setLocalDrafts] = useState<VehicleDraft[]>([]);
  const [localError, setLocalError] = useState('');
  const request = useRef<AbortController | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ local: VehicleDraft } | { serverId: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if (offline) {
      setState({ status: 'error', message: 'Список техники появится, когда вернётся связь' });
      return;
    }
    const timeout = setTimeout(() => {
      if (controller.signal.aborted) return;
      controller.abort();
      setState({
        status: 'error', message: 'Не удалось загрузить список техники',
      });
    }, 12000);
    try {
      const vehicles = await getContractorVehicles(controller.signal);
      clearTimeout(timeout);
      if (controller.signal.aborted) return;
      setState({
        status: 'ready',
        items: vehicles.map((vehicle) => ({ vehicle })),
      });
      await Promise.all(
        vehicles.map(async (vehicle) => {
          if (underReview(vehicle) || wasRejected(vehicle)) return;

          const photos = await getVehiclePhotos(
            vehicle.id,
            controller.signal,
          ).catch(() => null);
          if (!photos || controller.signal.aborted) return;
          const slots = photos.photos.map((photo) => photo.slot);
          const front =
            vehicle.publication_status === 'published' &&
            slots.includes('front')
              ? await getVehiclePhotoURL(
                  vehicle.id,
                  'front',
                  controller.signal,
                ).catch(() => null)
              : null;
          if (controller.signal.aborted) return;
          setState((current) =>
            current.status === 'ready'
              ? {
                  status: 'ready',
                  items: current.items.map((item) =>
                    item.vehicle.id === vehicle.id
                      ? { vehicle, slots, thumbnail: front?.url }
                      : item,
                  ),
                }
              : current,
          );
        }),
      );
    } catch (error) {
      if (!controller.signal.aborted)
        setState({
          status: 'error',
          message:
            error instanceof Error
              ? error.message
              : 'Не удалось загрузить технику',
        });
    } finally {
      clearTimeout(timeout);
    }
  }, [offline]);

  useFocusEffect(
    useCallback(() => {
      function refreshLocalDrafts() {
        try {
          setLocalDrafts(accountId ? listVehicleDrafts(accountId) : []);
          setLocalError('');
        } catch {
          setLocalError('Не удалось открыть черновики на устройстве');
        }
      }
      refreshLocalDrafts();
      const unsubscribe = subscribeToVehicleDrafts((change) => {
        if (change.accountId === accountId) refreshLocalDrafts();
      });
      void load();
      return () => {
        unsubscribe();
        request.current?.abort();
      };
    }, [accountId, load]),
  );

  const accountDrafts = localDrafts.filter((draft) => draft.accountId === accountId);
  const openDraft = (draftId: string) => router.push({
    pathname: '/cabinet/contractor/vehicles/new', params: { draftId },
  });
  const add = () => router.push('/cabinet/contractor/vehicles/new');
  const edit = (vehicleId: string) =>
    router.navigate({
      pathname: '/cabinet/contractor/vehicles/[vehicleId]/edit',
      params: { vehicleId },
    });
  const details = (vehicleId: string) =>
    router.navigate({
      pathname: '/cabinet/contractor/vehicles/[vehicleId]',
      params: { vehicleId },
    });

  async function deleteDraft() {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError('');
    try {
      if ('local' in deleteTarget) {
        const draft = deleteTarget.local;
        const serverId = isVehicleDraftSynced(draft) ? draft.server?.vehicle.id : undefined;
        await runVehicleDraftOperation(draft, async () => {
          const current = readVehicleDraft(draft.accountId, draft.id);
          if (!current) return;
          if (serverId) {
            await deleteContractorVehicle(serverId);
            setState((previous) => previous.status === 'ready'
              ? { status: 'ready', items: previous.items.filter(({ vehicle }) => vehicle.id !== serverId) }
              : previous);
          }
          deleteVehicleDraft(current);
        });
      } else {
        const { serverId } = deleteTarget;
        await deleteContractorVehicle(serverId);
        setState((current) => current.status === 'ready'
          ? { status: 'ready', items: current.items.filter(({ vehicle }) => vehicle.id !== serverId) }
          : current);
      }
      setDeleteTarget(null);
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : 'Не удалось удалить черновик',
      );
    } finally {
      setDeleting(false);
    }
  }

  const items = state.status === 'ready' ? state.items : [];
  const linkedIds = new Set(accountDrafts.map(({ server }) => server?.vehicle.id));
  const drafts = items.filter(
    ({ vehicle }) => vehicle.publication_status === 'draft' && !wasRejected(vehicle) && !linkedIds.has(vehicle.id),
  );
  const review = items.filter(
    ({ vehicle }) => underReview(vehicle) || wasRejected(vehicle),
  );
  const published = items.filter(
    ({ vehicle }) => vehicle.publication_status === 'published',
  );

  return (
    <View style={styles.stack}>
      {!!localError && <Text accessibilityRole="alert" style={styles.description}>{localError}</Text>}
      {accountDrafts.map((draft) => {
        const title = [draft.form.model.trim(), draft.form.license_plate.trim()].filter(Boolean).join(' · ');
        const steps = draftSteps({ ...draft.form, properties: { ...draft.form.properties,
          type: draft.form.properties.type || undefined } }, getDraftPhotoSlots(draft));
        return (
          <DraftCard key={`local-${draft.id}`} title={title} local={!isVehicleDraftSynced(draft)} steps={steps}
            onResume={() => openDraft(draft.id)} onDelete={() => {
              setDeleteError('');
              setDeleteTarget({ local: draft });
            }} />
        );
      })}
      {drafts.map((item) => {
        return (
          <DraftCard key={item.vehicle.id} title={[item.vehicle.model, item.vehicle.license_plate].filter(Boolean).join(' · ')}
            steps={draftSteps(item.vehicle, item.slots)} onResume={() => edit(item.vehicle.id)} onDelete={() => {
              setDeleteError('');
              setDeleteTarget({ serverId: item.vehicle.id });
            }} />
        );
      })}
      {review.length > 0 ? (
        <>
          <Text style={styles.heading}>Проверка техники</Text>
          <View style={styles.reviewList}>
            {review.map(({ vehicle }) => {
              const rejected = wasRejected(vehicle);
              return (
                <View key={vehicle.id} style={styles.reviewCard}>
                  <Text
                    style={[
                      styles.reviewStatus,
                      rejected && styles.reviewRejected,
                    ]}
                  >
                    {rejected ? 'Не прошла проверку' : 'На проверке'}
                  </Text>
                  <View style={styles.reviewLine}>
                    <Text style={styles.reviewName} numberOfLines={2}>
                      {getVehicleTypeLabel(vehicle.properties.type ?? '') ||
                        vehicle.model}
                      {vehicle.license_plate ? (
                        <Text style={styles.reviewPlate}>
                          {' '}
                          {vehicle.license_plate}
                        </Text>
                      ) : null}
                    </Text>
                    {rejected ? (
                      <Pressable
                        accessibilityRole="button"
                        hitSlop={8}
                        onPress={() => edit(vehicle.id)}
                      >
                        <Text style={styles.reviewLink}>Подробнее</Text>
                      </Pressable>
                    ) : null}
                  </View>
                </View>
              );
            })}
          </View>
        </>
      ) : null}
      <View style={styles.sectionTitle}>
        <Text style={styles.heading}>Моя техника</Text>
        {published.length > 0 ? (
          <ViewToggle layout={layout} onChange={setLayout} />
        ) : null}
      </View>
      {state.status === 'loading' ? (
        <>
          {accountId && <AddEquipmentButton onPress={add} />}
          <EquipmentSkeleton />
        </>
      ) : state.status === 'error' ? (
        <>
          <Text accessibilityRole="alert" style={styles.description}>{state.message}</Text>
          {accountId && <AddEquipmentButton onPress={add} />}
          <Pressable accessibilityRole="button" style={styles.resumeButton} onPress={() => {
            if (offline) {
              retryConnection();
              return;
            }
            setState({ status: 'loading' });
            void load();
          }}>
            <Text style={styles.resumeLabel}>Попробовать ещё раз</Text>
          </Pressable>
        </>
      ) : published.length === 0 ? (
        <View style={styles.empty}>
          <Image
            source={assets.empty}
            style={styles.emptyIcon}
            contentFit="contain"
          />
          <View style={styles.emptyText}>
            <Text style={[styles.actionLabel, styles.center]}>
              Здесь появится ваша техника
            </Text>
            <Text style={[styles.description, styles.center]}>
              Добавьте технику и отправьте её на проверку. После подтверждения
              она появится здесь
            </Text>
          </View>
          <AddEquipmentButton onPress={add} />
        </View>
      ) : (
        <>
          <AddEquipmentButton onPress={add} />
          {layout === 'cards' ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.carousel}
              contentContainerStyle={styles.carouselContent}
            >
              {published.map(({ vehicle, thumbnail }) => (
                <EquipmentPassport
                  key={vehicle.id}
                  vehicle={vehicle}
                  thumbnail={thumbnail}
                  onPress={() => details(vehicle.id)}
                />
              ))}
            </ScrollView>
          ) : (
            <View style={styles.list}>
              {published.map(({ vehicle, thumbnail }, index) => (
                <EquipmentRow
                  key={vehicle.id}
                  vehicle={vehicle}
                  thumbnail={thumbnail}
                  separator={index > 0}
                  onPress={() => details(vehicle.id)}
                />
              ))}
            </View>
          )}
        </>
      )}
      {deleteTarget ? (
        <ProfileConfirmSheet
          title="Удалить черновик?"
          description={'local' in deleteTarget && !isVehicleDraftSynced(deleteTarget.local)
            ? 'Удалить сохранённые на этом устройстве данные и фотографии?'
            : 'Удалить черновик техники вместе с добавленными фотографиями?'}
          confirmLabel={deleting ? 'Удаляем…' : 'Удалить'}
          busy={deleting}
          error={deleteError}
          onClose={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          onConfirm={() => void deleteDraft()}
        />
      ) : null}
    </View>
  );
}

function DraftCard({ title, local, steps, onResume, onDelete }: {
  title: string;
  local?: boolean;
  steps: boolean[];
  onResume: () => void;
  onDelete: () => void;
}) {
  const currentStep = steps.indexOf(false);
  return (
    <View style={styles.draft}>
      <Text style={styles.actionLabel}>{title || 'Вы не закончили добавление техники'}</Text>
      {local && <Text style={styles.description}>Сохранено на устройстве</Text>}
      <View style={styles.progress}>
        <View style={styles.progressLabels}>
          <Text style={styles.actionLabel}>Данные для проверки</Text>
          <Text style={styles.actionLabel}>{steps.filter(Boolean).length} из 4</Text>
        </View>
        <View style={styles.segments}>
          {steps.map((done, index) => (
            <View key={index} style={[styles.segment, done && styles.segmentDone,
              index === currentStep && styles.segmentCurrent]} />
          ))}
        </View>
      </View>
      <Pressable accessibilityRole="button" style={styles.resumeButton} onPress={onResume}>
        <Text style={styles.resumeLabel}>Продолжить заполнение</Text>
      </Pressable>
      <Pressable accessibilityRole="button" hitSlop={8} onPress={onDelete}>
        <Text style={[styles.description, styles.center]}>Удалить черновик</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 24 },
  heading: {
    color: '#191919',
    fontFamily: 'Roboto_500Medium',
    fontSize: 18,
    lineHeight: 24,
    includeFontPadding: false,
  },
  actionLabel: {
    color: '#191919',
    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 24,
    includeFontPadding: false,
  },
  description: {
    color: '#808080',
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  sectionTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addButton: {
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: '#ffdc3c',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  icon: { width: 24, height: 24 },
  toggle: { width: 92, height: 48, flexDirection: 'row' },
  toggleImage: { position: 'absolute', width: 92, height: 49 },
  toggleButton: { width: 46, height: 48 },
  empty: { paddingTop: 32, gap: 20 },
  emptyIcon: { width: 64, height: 64, alignSelf: 'center' },
  emptyText: { gap: 8 },
  center: { textAlign: 'center' },
  reviewList: { gap: 8 },
  reviewCard: {
    backgroundColor: '#ffffff',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    gap: 8,
  },
  reviewStatus: {
    alignSelf: 'flex-start',
    borderRadius: 100,
    backgroundColor: '#e6ecf7',
    color: '#3363bf',
    paddingVertical: 4,
    paddingHorizontal: 8,
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  reviewRejected: { backgroundColor: '#fdd9d3', color: '#e0533b' },
  reviewLine: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    justifyContent: 'space-between',
  },
  reviewName: {
    flexShrink: 1,
    fontFamily: 'Roboto_500Medium',
    color: '#191919',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  reviewPlate: { color: '#808080', fontFamily: 'Roboto_400Regular' },
  reviewLink: {
    color: '#3363bf',
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  draft: { borderRadius: 12, backgroundColor: '#ffffff', gap: 16, padding: 16 },
  progress: { gap: 8 },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    height: 8,
    flex: 1,
    borderRadius: 100,
    backgroundColor: '#e3e3e3',
  },
  segmentDone: { backgroundColor: '#1ab26a' },
  segmentCurrent: { backgroundColor: '#ffdc3c' },
  resumeButton: {
    minHeight: 56,
    backgroundColor: '#000000',
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  resumeLabel: {
    color: '#ffffff',
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  carousel: { marginHorizontal: -16 },
  carouselContent: { paddingHorizontal: 16, gap: 12 },
  list: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#ffffff' },
  skeleton: { borderRadius: 8, backgroundColor: '#e3e3e3', maxWidth: '100%' },
  skeletonRow: {
    padding: 16,
    gap: 8,
    backgroundColor: '#ffffff',
    borderRadius: 12,
  },
  skeletonPassport: {
    width: 320,
    maxWidth: '100%',
    height: 219,
    padding: 16,
    gap: 8,
    backgroundColor: '#ffffff',
    borderRadius: 12,
  },
});
