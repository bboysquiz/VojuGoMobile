import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import {
  publishContractorVehicle,
  readVehiclePublishValidation,
  submitVehiclePhotoChanges,
  uploadVehiclePhoto,
  withdrawVehiclePhotoChanges,
} from '../api/contractor.api';
import { ApiError, isAbortError } from '../../../../shared/api/http';
import {
  createDefaultVehicleProperties,
  type VehiclePhotoSlot,
} from '../model/contractor.types';
import {
  equipmentSlots,
  getBooleanFields,
  getNumberFields,
  hasVehicleBeenApproved,
  photoLabels,
  stsSlots,
  validateVehicle,
  VEHICLE_PLATE_MAX_LENGTH,
} from '../model/vehicle-editor';
import {
  VehicleBooleanField,
  vehicleBooleanGroup,
} from './ContractorVehicleForm';
import { useVehicleEditor } from '../model/use-vehicle-editor';
import { CabinetEmailBanner } from '../../components/CabinetEmail';
import { ProfileConfirmSheet } from '../../components/ProfileSheets';
import { useCabinetEmail } from '../../model/cabinet-email';
import { getVehicleTypeLabel } from '../../model/vehicle';
import {
  vehicleEditorColors as colors,
  VehicleEditorHeader,
  VehicleFormProgress,
  VehiclePhotoTile,
  VehicleSelectField,
  VehicleStep,
  VehicleTextField,
} from './VehicleEditorFields';
import { type VehicleOption, VehicleOptionsSheet } from './VehicleOptionsSheet';

export function VehicleEditorScreen({ vehicleId, draftId }: { vehicleId?: string; draftId?: string }) {
  const { user } = useCabinetEmail();
  return user ? (
    <VehicleEditor key={user.id} accountId={user.id} vehicleId={vehicleId} draftId={draftId} />
  ) : null;
}

function VehicleEditor({ accountId, vehicleId, draftId }: { accountId: string; vehicleId?: string; draftId?: string }) {
  const router = useRouter();
  const editor = useVehicleEditor(accountId, vehicleId, draftId);
  const { form, photos, changeForm, vehicle } = editor;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [correctedComments, setCorrectedComments] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [conflictOpen, setConflictOpen] = useState(false);
  const [confirmCreate, setConfirmCreate] = useState(false);
  const [uploading, setUploading] = useState<VehiclePhotoSlot | null>(null);
  const [photoSource, setPhotoSource] = useState<VehiclePhotoSlot | null>(null);
  const [pendingPicker, setPendingPicker] = useState<boolean | null>(null);
  const [select, setSelect] = useState<{
    title: string;
    options: VehicleOption[];
    visible: boolean;
  } | null>(null);
  const action = useRef(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const allowLeave = usePreventRemove((busy && !submitted) || uploading !== null || Boolean(editor.saveError));
  const scroller = useRef<ScrollViewInstance>(null);
  const sections = useRef<number[]>([]);
  const validation = validateVehicle(form, photos);
  const numberFields = getNumberFields(form.properties.type);
  const booleanFields = getBooleanFields(form.properties.type);
  const approved = hasVehicleBeenApproved(vehicle);
  const underReview = vehicle?.publication_status === 'pending_review' ||
    vehicle?.publication_status === 'pending_verification';
  const readonly = approved || underReview;
  const locked = busy || uploading !== null;
  const fieldsLocked = locked || readonly || submitted;
  const changes = editor.replacement?.changes;
  const pendingReviewId = changes?.submitted_review_id;
  const rejectionReason = approved
    ? changes?.last_rejection_reason
    : vehicle?.publication_rejection_reason;
  const comments = approved ? {} : vehicle?.field_comments ?? {};
  const errorFor = (name: string) => errors[name] ?? (
    correctedComments[name] === comments[name] ? undefined : comments[name]
  );
  const groups = [
    ['license_plate'],
    stsSlots.map((slot) => 'photos.' + slot),
    [
      'properties.type',
      'model',
      ...numberFields.map(({ key }) => 'properties.' + key),
    ],
    equipmentSlots.map((slot) => 'photos.' + slot),
  ];
  const completed = groups.map((group) =>
    group.every((name) => !validation[name]),
  );
  const current = completed.indexOf(false);

  useEffect(() => () => pendingRequest.current?.abort(), []);

  function closeSelect() {
    // Keep the options mounted while the modal slides out.
    setSelect((selection) => selection?.visible ? { ...selection, visible: false } : selection);
  }

  function clearField(name: string) {
    const comment = comments[name];
    if (comment) setCorrectedComments((previous) => ({ ...previous, [name]: comment }));
    setErrors((previous) => {
      const next = { ...previous };
      delete next[name];
      return next;
    });
  }

  function returnToProfile() {
    router.dismissTo('/cabinet/contractor/profile');
  }

  async function close() {
    if (action.current) return;
    action.current = true;
    try {
      if (!readonly && !submitted) editor.saveLocally();
      if (editor.saveError) allowLeave();
      if (vehicleId && router.canGoBack()) router.back();
      else returnToProfile();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : 'Не удалось сохранить черновик',
      );
    } finally {
      action.current = false;
    }
  }

  async function pickPhoto(slot: VehiclePhotoSlot, camera: boolean) {
    if (action.current || photoLocked(slot)) return;
    action.current = true;
    setPhotoSource(null);
    setUploading(slot);
    setError('');
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted)
          throw new Error('Разрешите доступ к камере в настройках телефона');
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        allowsEditing: false,
        exif: false,
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result = camera
        ? await ImagePicker.launchCameraAsync(options)
        : await ImagePicker.launchImageLibraryAsync(options);
      if (result.canceled) return;
      const asset = result.assets[0];
      const nativeFile = Platform.OS !== 'web' ? new File(asset.uri) : null;
      const sizeBytes =
        asset.fileSize ??
        asset.file?.size ??
        nativeFile?.size ?? 0;
      const type = asset.mimeType || asset.file?.type || nativeFile?.type || '';
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(type)) {
        throw new Error('Выберите фотографию в формате JPG, PNG или WebP');
      }
      if (sizeBytes <= 0 || sizeBytes > 10 * 1024 * 1024) {
        throw new Error('Размер фотографии должен быть до 10 МБ');
      }
      const photo = {
        uri: asset.uri,
        name: asset.fileName ?? 'photo',
        type,
        sizeBytes,
        file: asset.file,
      };
      if (approved && vehicle) {
        const controller = new AbortController();
        pendingRequest.current = controller;
        await editor.requireCurrentAccount(controller.signal);
        const upload = await uploadVehiclePhoto(vehicle.id, slot, photo, controller.signal);
        await editor.refreshReplacement(vehicle.id, { slot, attachment: { id: upload.upload_id, localUri: asset.uri } });
      } else if (Platform.OS === 'web') {
        const controller = new AbortController();
        pendingRequest.current = controller;
        await editor.saveWebPhoto(slot, photo, controller.signal);
      } else {
        await editor.addDraftPhoto(slot, photo);
      }
      clearField('photos.' + slot);
    } catch (cause) {
      if (isAbortError(cause)) return;
      const message =
        cause instanceof Error
          ? cause.message
          : 'Не удалось загрузить фотографию';
      setErrors((previous) => ({ ...previous, ['photos.' + slot]: message }));
    } finally {
      pendingRequest.current = null;
      action.current = false;
      setUploading(null);
    }
  }

  function choosePhotoSource(slot: VehiclePhotoSlot, camera: boolean) {
    if (Platform.OS === 'ios') {
      setPendingPicker(camera);
    } else {
      void pickPhoto(slot, camera);
    }
  }

  function showErrors(next: Record<string, string>) {
    setErrors(next);
    const first = groups.findIndex((group) => group.some((name) => next[name]));
    if (first >= 0)
      scroller.current?.scrollTo({ y: sections.current[first] ?? 0 });
  }

  async function submit(publish: boolean) {
    if (action.current || readonly || submitted || editor.conflict) return;
    if (publish && Object.keys(validation).length > 0) {
      showErrors(validation);
      return;
    }
    action.current = true;
    setBusy(true);
    setError('');
    const controller = new AbortController();
    pendingRequest.current = controller;
    const timeout = setTimeout(() => controller.abort(), 120000);
    try {
      const { id, payload, alreadyPublished } = await editor.syncDraft(controller.signal);
      if (publish && !alreadyPublished) {
        editor.checkSession(controller.signal);
        editor.markPublishing();
        const published = await publishContractorVehicle({
          ...payload, vehicle_id: id,
        }, controller.signal);
        if (published.publication_status === 'draft') {
          setError('Техника сохранена как черновик. Отправьте её на проверку ещё раз');
          return;
        }
      }
      setSubmitted(true);
      editor.clearDraft();
      allowLeave();
      returnToProfile();
    } catch (cause) {
      const invalid = readVehiclePublishValidation(cause);
      if (cause instanceof ApiError && cause.code === 'VEHICLE_DRAFT_CONFLICT') {
        setConflictOpen(true);
        return;
      }
      if (invalid) {
        showErrors(
          Object.fromEntries(
            invalid.errors.map(({ field, message }) => [field, message]),
          ),
        );
      } else if (cause instanceof Error && 'photoSlot' in cause) {
        showErrors({ ['photos.' + String(cause.photoSlot)]: cause.message });
        setError('Не удалось отправить фото. Данные черновика сохранены на устройстве');
      } else {
        setError(
          isAbortError(cause) ? 'Сервер не ответил вовремя. Повторите попытку' :
            cause instanceof Error ? cause.message : 'Не удалось отправить технику',
        );
      }
    } finally {
      clearTimeout(timeout);
      pendingRequest.current = null;
      action.current = false;
      setBusy(false);
    }
  }

  function saveSeparateDraft() {
    try {
      editor.saveAsNew();
      setConflictOpen(false);
      setError('');
    } catch {
      setError('Не удалось сохранить отдельный черновик на устройстве');
    }
  }

  function confirmNewServerDraft() {
    try {
      editor.allowNewServerDraft();
      setConfirmCreate(false);
      setError('');
    } catch {
      setError('Не удалось сохранить черновик на устройстве');
    }
  }

  function retryLocalSave() {
    try {
      editor.saveLocally();
      setError('');
    } catch {
      setError('Не удалось сохранить черновик на устройстве');
    }
  }

  async function updatePhotoReview() {
    if (action.current || !vehicle || !changes || underReview) return;
    if (!pendingReviewId && !changes.candidates.length) {
      setError('Добавьте новые фотографии для отправки на проверку');
      return;
    }
    action.current = true;
    setBusy(true);
    setError('');
    try {
      if (pendingReviewId) {
        await withdrawVehiclePhotoChanges(vehicle.id, pendingReviewId);
      } else {
        await submitVehiclePhotoChanges(vehicle.id, changes.revision);
      }
      await editor.refreshReplacement(vehicle.id);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : pendingReviewId
            ? 'Не удалось отозвать фотографии с проверки'
            : 'Не удалось отправить фотографии на проверку',
      );
      await editor.refreshReplacement(vehicle.id).catch(() => undefined);
    } finally {
      action.current = false;
      setBusy(false);
    }
  }

  function photoLocked(slot: VehiclePhotoSlot) {
    return locked || submitted || underReview || Boolean(pendingReviewId) ||
      (approved && slot.startsWith('sts_'));
  }

  function photoRow(slots: readonly VehiclePhotoSlot[]) {
    return (
      <View style={styles.photoRow}>
        {slots.map((slot) => {
          const replacementPhoto = slot === 'sts_front' || slot === 'sts_back'
            ? undefined
            : editor.replacement?.photos[slot];
          return (
            <VehiclePhotoTile
              key={slot}
              slot={slot}
              photo={replacementPhoto ?? photos[slot]}
              replacement={Boolean(replacementPhoto)}
              getPreviewUrl={editor.getPreviewUrl}
              pending={uploading === slot}
              invalid={Boolean(errorFor('photos.' + slot))}
              disabled={photoLocked(slot)}
              onPress={() => setPhotoSource(slot)}
            />
          );
        })}
      </View>
    );
  }

  function photoError(slots: readonly VehiclePhotoSlot[]) {
    return [
      ...new Set(
        slots.map((slot) => errorFor('photos.' + slot)).filter(Boolean),
      ),
    ].map((message) => (
      <Text key={message} style={styles.error}>
        {message}
      </Text>
    ));
  }

  function step(index: number, title: string, content: React.ReactNode) {
    const invalid = groups[index].some((name) => Boolean(errorFor(name)));
    return (
      <View
        onLayout={(event) => {
          sections.current[index] = event.nativeEvent.layout.y;
        }}
      >
        <VehicleStep
          index={index + 1}
          title={title}
          done={completed[index] && !invalid}
          active={index === current}
          invalid={invalid}
        >
          {content}
        </VehicleStep>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <VehicleEditorHeader
        editing={Boolean(vehicleId || draftId)}
        title={vehicle?.model || undefined}
        onClose={() => void close()}
      />
      <CabinetEmailBanner />
      {editor.loading ? (
        <ActivityIndicator color={colors.text} style={styles.loader} />
      ) : editor.loadError ? (
        <View style={styles.content}>
          <Text style={styles.error}>{editor.loadError}</Text>
          <Pressable
            accessibilityRole="button"
            onPress={editor.retry}
            style={styles.button}
          >
            <Text style={styles.buttonText}>Повторить</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <ScrollView
            ref={scroller}
            style={styles.scroll}
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {!!pendingReviewId ? (
              <Text accessibilityLiveRegion="polite" style={styles.notice}>
                Новые фотографии отправлены на проверку. Текущие фотографии остаются в карточке до одобрения.
              </Text>
            ) : !!rejectionReason && (
              <Text style={styles.notice}>
                {rejectionReason}
              </Text>
            )}
            <VehicleFormProgress completed={completed} current={current} />
            {step(
              0,
              'Госномер',
              <VehicleTextField
                label="Госномер"
                plate
                value={form.license_plate}
                hint="Вводим без пробелов"
                error={errorFor('license_plate')}
                disabled={fieldsLocked}
                onChangeText={(license_plate) => {
                  clearField('license_plate');
                  changeForm({
                    ...form,
                    license_plate: license_plate
                      .replace(/\s/g, '')
                      .toUpperCase()
                      .slice(0, VEHICLE_PLATE_MAX_LENGTH),
                  });
                }}
              />,
            )}
            {step(
              1,
              'Фото СТС',
              <>
                <Text style={styles.hint}>
                  Загрузите лицевую и обратную стороны. Все данные должны быть
                  хорошо видны
                </Text>
                {photoRow(stsSlots)}
                {photoError(stsSlots)}
              </>,
            )}
            {step(
              2,
              'Характеристики',
              <>
                <VehicleSelectField
                  label="Тип техники"
                  value={editor.types.find((option) => option.value === form.properties.type)?.label ||
                    getVehicleTypeLabel(form.properties.type) || undefined}
                  error={errorFor('properties.type')}
                    disabled={fieldsLocked}
                  onPress={() =>
                    setSelect({
                      title: 'Тип техники',
                      visible: true,
                      options: editor.types.map(({ label, value }) => ({
                        label,
                        onPress: () => {
                          clearField('properties.type');
                          const properties =
                            createDefaultVehicleProperties(value);
                          for (const field of getNumberFields(value))
                            properties[field.key] = 0;
                          changeForm({ ...form, properties });
                          closeSelect();
                        },
                      })),
                    })
                  }
                />
                <VehicleTextField
                  label="Название техники"
                  hint="Например, КАМАЗ КС-55713"
                  value={form.model}
                  error={errorFor('model')}
                  disabled={fieldsLocked}
                  onChangeText={(model) => {
                    clearField('model');
                    changeForm({ ...form, model });
                  }}
                />
                {numberFields.map((field) => {
                  const name = 'properties.' + field.key;
                  const selected = Number(form.properties[field.key]);
                  return (
                    <VehicleSelectField
                      key={field.key}
                      label={field.label}
                      disabled={fieldsLocked}
                      value={selected ? String(selected) : undefined}
                      error={errorFor(name)}
                      onPress={() =>
                        setSelect({
                          title: field.label,
                          visible: true,
                          options: field.values.map((value) => ({
                            label: String(value),
                            onPress: () => {
                              clearField(name);
                              changeForm({
                                ...form,
                                properties: {
                                  ...form.properties,
                                  [field.key]: value,
                                },
                              });
                              closeSelect();
                            },
                          })),
                        })
                      }
                    />
                  );
                })}
                {booleanFields.length > 0 && (
                  <View style={vehicleBooleanGroup.group}>
                    {booleanFields.map(({ key, label }) => (
                      <VehicleBooleanField
                        key={key}
                        label={label}
                        disabled={fieldsLocked}
                        value={Boolean(form.properties[key])}
                        onChange={(value) => {
                          clearField('properties.' + key);
                          changeForm({
                            ...form,
                            properties: { ...form.properties, [key]: value },
                          });
                        }}
                      />
                    ))}
                  </View>
                )}
              </>,
            )}
            {step(
              3,
              'Фото техники',
              <>
                <Text style={styles.equipmentHint}>
                  Техника целиком с четырёх сторон. Спереди и сзади госномер
                  должен читаться
                </Text>
                {photoRow(equipmentSlots.slice(0, 2))}
                {photoRow(equipmentSlots.slice(2))}
                {photoError(equipmentSlots)}
              </>,
            )}
          </ScrollView>
          <View style={styles.actionBar}>
            {editor.localDraft && !editor.saveError && !submitted && (
              <Text accessibilityLiveRegion="polite" style={styles.hint}>Черновик сохранён на устройстве</Text>
            )}
            {!!(error || editor.saveError) && (
              <Text style={styles.error}>{error || editor.saveError}</Text>
            )}
            {submitted ? (
              <Pressable accessibilityRole="button" onPress={returnToProfile} style={styles.button}>
                <Text style={styles.buttonText}>К моей технике</Text>
              </Pressable>
            ) : !underReview && (
              <Pressable
                accessibilityRole="button"
                disabled={locked || editor.conflict || editor.localDraft?.creationUnconfirmed}
                onPress={() => void (approved ? updatePhotoReview() : submit(true))}
                style={styles.button}
              >
                {busy ? (
                  <ActivityIndicator color={colors.white} />
                ) : (
                  <Text style={styles.buttonText}>
                    {pendingReviewId
                      ? 'Отозвать фотографии с проверки'
                      : rejectionReason
                      ? 'Отправить на проверку ещё раз'
                      : 'Отправить на проверку'}
                  </Text>
                )}
              </Pressable>
            )}
            {editor.localDraft && !readonly && !submitted && !editor.conflict && !editor.localDraft.creationUnconfirmed && (
              <Pressable accessibilityRole="button" disabled={locked} onPress={() => void submit(false)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Отправить черновик на сервер</Text>
              </Pressable>
            )}
            {editor.localDraft?.creationUnconfirmed && !submitted && (
              <>
                <Text accessibilityLiveRegion="polite" style={styles.hint}>
                  Сервер не подтвердил создание черновика. Проверьте раздел «Моя техника».
                </Text>
                <Pressable accessibilityRole="button" disabled={locked} onPress={() => setConfirmCreate(true)} style={styles.secondaryButton}>
                  <Text style={styles.secondaryButtonText}>Разрешить повторное создание</Text>
                </Pressable>
              </>
            )}
            {!!editor.saveError && !submitted && (
              <Pressable accessibilityRole="button" onPress={retryLocalSave} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Повторить сохранение</Text>
              </Pressable>
            )}
            {editor.conflict && !submitted && (
              <Pressable accessibilityRole="button" disabled={locked} onPress={() => setConflictOpen(true)} style={styles.secondaryButton}>
                <Text style={styles.secondaryButtonText}>Сохранить отдельно</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
      {photoSource && (
        <VehicleOptionsSheet
          visible={pendingPicker === null}
          onDismiss={() => {
            if (pendingPicker === null) return;
            setPendingPicker(null);
            void pickPhoto(photoSource, pendingPicker);
          }}
          title={
            photoSource.startsWith('sts')
              ? 'Фото СТС: лицевая и оборотная сторона'
              : photoLabels[photoSource]
          }
          onClose={() => setPhotoSource(null)}
          options={[
            {
              label: 'Выбрать фото из галереи',
              onPress: () => choosePhotoSource(photoSource, false),
            },
            {
              label: 'Сделать фото',
              onPress: () => choosePhotoSource(photoSource, true),
            },
          ]}
        />
      )}
      {select && (
        <VehicleOptionsSheet {...select} animationType="slide" onClose={closeSelect} />
      )}
      {conflictOpen && (
        <ProfileConfirmSheet
          title="Черновик на сервере изменился"
          description="Правки с телефона сохранены. Можно продолжить с ними в отдельном черновике. Понадобится заново добавить фото, которые были только на сервере."
          confirmLabel="Сохранить отдельно"
          error={error}
          busy={false}
          onClose={() => setConflictOpen(false)}
          onConfirm={saveSeparateDraft}
        />
      )}
      {confirmCreate && (
        <ProfileConfirmSheet
          title="Создать черновик повторно?"
          description="Если предыдущая отправка дошла до сервера, появится ещё один черновик. Сначала проверьте раздел «Моя техника»."
          confirmLabel="Разрешить повтор"
          busy={false}
          error={error}
          onClose={() => setConfirmCreate(false)}
          onConfirm={confirmNewServerDraft}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 24, gap: 12 },
  loader: { flex: 1 },
  photoRow: { flexDirection: 'row', gap: 12 },
  hint: {
    color: colors.secondary,
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 18,
  },
  equipmentHint: {
    color: colors.secondary,
    fontFamily: 'Roboto_400Regular',
    fontSize: 16,
    lineHeight: 20,
  },
  photoTitle: {
    color: colors.text,
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
  },
  error: {
    color: colors.error,
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 18,
  },
  notice: {
    padding: 16,
    backgroundColor: colors.notice,
    borderRadius: 12,
    color: colors.text,
    fontFamily: 'Roboto_400Regular',
    fontSize: 16,
    lineHeight: 20,
  },
  actionBar: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  button: {
    minHeight: 56,
    borderRadius: 12,
    backgroundColor: colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    color: colors.white,
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
  },
  secondaryButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  secondaryButtonText: { color: colors.text, fontFamily: 'Roboto_500Medium', fontSize: 14 },
});
