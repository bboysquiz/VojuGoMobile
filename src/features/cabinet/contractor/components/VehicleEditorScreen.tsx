import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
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
  toVehiclePayload,
  validateVehicle,
  VEHICLE_PLATE_MAX_LENGTH,
} from '../model/vehicle-editor';
import {
  VehicleBooleanField,
  vehicleBooleanGroup,
} from './ContractorVehicleForm';
import { useVehicleEditor } from '../model/use-vehicle-editor';
import { CabinetEmailBanner } from '../../components/CabinetEmail';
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

export function VehicleEditorScreen({ vehicleId }: { vehicleId?: string }) {
  const router = useRouter();
  const editor = useVehicleEditor(vehicleId);
  const { form, photos, changeForm, vehicle } = editor;
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [correctedComments, setCorrectedComments] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<VehiclePhotoSlot | null>(null);
  const [photoSource, setPhotoSource] = useState<VehiclePhotoSlot | null>(null);
  const [pendingPicker, setPendingPicker] = useState<boolean | null>(null);
  const [select, setSelect] = useState<{
    title: string;
    options: VehicleOption[];
    visible: boolean;
  } | null>(null);
  const action = useRef(false);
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
  const fieldsLocked = locked || readonly;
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
      if (!readonly && editor.hasUnsavedChanges()) await editor.saveDraft();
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
      const id = approved && vehicle ? vehicle.id : await editor.saveDraft();
      const upload = await uploadVehiclePhoto(id, slot, {
        uri: asset.uri,
        name: asset.fileName ?? 'photo',
        type,
        sizeBytes,
        file: asset.file,
      });
      const attachment = { id: upload.upload_id, localUri: asset.uri };
      if (approved) {
        await editor.refreshReplacement(id, { slot, attachment });
      } else {
        editor.setPhotos((previous) => ({ ...previous, [slot]: attachment }));
      }
      clearField('photos.' + slot);
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : 'Не удалось загрузить фотографию';
      setErrors((previous) => ({ ...previous, ['photos.' + slot]: message }));
    } finally {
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

  async function submit() {
    if (action.current || readonly) return;
    if (Object.keys(validation).length > 0) {
      showErrors(validation);
      return;
    }
    action.current = true;
    setBusy(true);
    setError('');
    try {
      const id = await editor.saveDraft();
      const published = await publishContractorVehicle({
        ...toVehiclePayload(form),
        vehicle_id: id,
      });
      if (published.publication_status === 'draft') {
        setError('Техника сохранена как черновик, но не отправлена на проверку');
        return;
      }
      returnToProfile();
    } catch (cause) {
      const invalid = readVehiclePublishValidation(cause);
      if (invalid)
        showErrors(
          Object.fromEntries(
            invalid.errors.map(({ field, message }) => [field, message]),
          ),
        );
      else
        setError(
          cause instanceof Error
            ? cause.message
            : 'Не удалось отправить технику на проверку',
        );
    } finally {
      action.current = false;
      setBusy(false);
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
    return locked || underReview || Boolean(pendingReviewId) ||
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
        editing={Boolean(vehicleId)}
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
                  value={
                    editor.types.find(
                      (option) => option.value === form.properties.type,
                    )?.label
                  }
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
            {!!(error || editor.saveError) && (
              <Text style={styles.error}>{error || editor.saveError}</Text>
            )}
            {!underReview && (
              <Pressable
                accessibilityRole="button"
                disabled={locked}
                onPress={() => void (approved ? updatePhotoReview() : submit())}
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
});
