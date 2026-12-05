import { useEffect, useState, type ReactNode } from 'react';
import { Image } from 'expo-image';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { VehiclePhotoSlot } from '../model/contractor.types';
import { photoLabels, VEHICLE_PLATE_MAX_LENGTH, type VehiclePhotoAttachment } from '../model/vehicle-editor';

export const vehicleEditorColors = {
  background: '#f1f1f1',
  white: '#ffffff',
  black: '#000000',
  text: '#191919',
  secondary: '#808080',
  disabled: '#e5e5e5',
  border: '#c5c4bc',
  brand: '#ffdc3c',
  green: '#1ab26a',
  error: '#e0533b',
  errorFill: '#fdd9d3',
  notice: '#fff7cf',
};

const colors = vehicleEditorColors;
const icons = {
  camera: require('../../../../../assets/contractor-vehicle/camera.svg'),
  check: require('../../../../../assets/contractor-vehicle/check.png'),
  alert: require('../../../../../assets/contractor-vehicle/alert.svg'),
  chevron: require('../../../../../assets/contractor-vehicle/chevron.svg'),
  clear: require('../../../../../assets/contractor-vehicle/clear.svg'),
  close: require('../../../../../assets/contractor-vehicle/close.svg'),
  backIos: require('../../../../../assets/contractor-vehicle/back-ios.svg'),
  backAndroid: require('../../../../../assets/contractor-vehicle/back-android.svg'),
};

export function VehicleEditorHeader({
  editing,
  title,
  onClose,
}: {
  editing: boolean;
  title?: string;
  onClose: () => void;
}) {
  const android = Platform.OS === 'android';
  const close = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={editing ? 'Назад' : 'Закрыть'}
      onPress={onClose}
      style={styles.headerAction}
    >
      <Image
        source={
          editing ? (android ? icons.backAndroid : icons.backIos) : icons.close
        }
        style={styles.icon}
      />
    </Pressable>
  );
  return (
    <View style={[styles.header, android && styles.headerAndroid]}>
      {android || editing ? close : <View style={styles.headerAction} />}
      <Text style={[styles.title, !android && styles.center]} numberOfLines={1}>
        {title || 'Новая техника'}
      </Text>
      {!android && (editing ? <View style={styles.headerAction} /> : close)}
    </View>
  );
}

export function VehicleFormProgress({
  completed,
  current,
}: {
  completed: boolean[];
  current: number;
}) {
  return (
    <View style={styles.progress}>
      <View style={styles.progressHeading}>
        <Text style={styles.medium}>Данные для проверки</Text>
        <Text style={styles.medium}>
          {completed.filter(Boolean).length} из 4
        </Text>
      </View>
      <View style={styles.segments}>
        {completed.map((done, index) => (
          <View
            key={index}
            style={[
              styles.segment,
              done ? styles.done : index === current && styles.current,
            ]}
          />
        ))}
      </View>
    </View>
  );
}

export function VehicleStep({
  index,
  title,
  done,
  active,
  invalid,
  children,
}: {
  index: number;
  title: string;
  done: boolean;
  active: boolean;
  invalid: boolean;
  children: ReactNode;
}) {
  return (
    <View
      style={[
        styles.step,
        active && !invalid && styles.activeStep,
        invalid && styles.invalidStep,
      ]}
    >
      <View style={styles.stepHeading}>
        <View
          style={[
            styles.indicator,
            done && styles.done,
            active && styles.current,
            invalid && styles.invalidIndicator,
          ]}
        >
          {done ? (
            <Image source={icons.check} style={styles.icon16} />
          ) : (
            <Text
              style={[
                styles.bodySmall,
                active && styles.primaryText,
                invalid && styles.errorText,
              ]}
            >
              {index}
            </Text>
          )}
        </View>
        <Text style={styles.medium}>{title}</Text>
      </View>
      {children}
    </View>
  );
}

export function VehicleTextField({
  label,
  value,
  hint,
  error,
  disabled,
  onChangeText,
  plate,
}: {
  label: string;
  value: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  onChangeText: (value: string) => void;
  plate?: boolean;
}) {
  return (
    <View style={styles.field}>
      <View style={[styles.fieldSurface, error && styles.errorBorder]}>
        <View style={styles.fieldMain}>
          {!!value && <Text style={styles.caption}>{label}</Text>}
          <TextInput
            accessibilityLabel={label}
            editable={!disabled}
            maxLength={plate ? VEHICLE_PLATE_MAX_LENGTH : undefined}
            value={value}
            placeholder={label}
            placeholderTextColor={colors.secondary}
            onChangeText={onChangeText}
            autoCapitalize={plate ? 'characters' : 'sentences'}
            autoCorrect={!plate}
            style={styles.input}
          />
        </View>
        {!!value && !disabled && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={'Очистить: ' + label}
            hitSlop={8}
            onPress={() => onChangeText('')}
          >
            <Image source={icons.clear} style={styles.icon16} />
          </Pressable>
        )}
      </View>
      {error || hint ? (
        <Text style={[styles.bodySmall, error && styles.errorText]}>
          {error || hint}
        </Text>
      ) : null}
    </View>
  );
}

export function VehicleSelectField({
  label,
  value,
  error,
  disabled,
  onPress,
}: {
  label: string;
  value?: string;
  error?: string;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <View style={styles.field}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityValue={{ text: value }}
        disabled={disabled}
        onPress={onPress}
        style={[styles.fieldSurface, error && styles.errorBorder]}
      >
        <View style={styles.fieldMain}>
          {(value || error) && <Text style={styles.caption}>{label}</Text>}
          <Text style={[styles.body, !value && styles.secondaryText]}>
            {value || (error ? 'Не выбрано' : label)}
          </Text>
        </View>
        <Image source={icons.chevron} style={styles.chevron} />
      </Pressable>
      {!!error && (
        <Text style={[styles.bodySmall, styles.errorText]}>{error}</Text>
      )}
    </View>
  );
}

type GetPreviewUrl = (slot: VehiclePhotoSlot, replacement: boolean, signal: AbortSignal) => Promise<string>;

type PreviewState = {
  uri?: string;
  attempt: 0 | 1;
  status: 'loading' | 'ready' | 'failed';
};

function nextPreviewAttempt(preview: PreviewState): PreviewState {
  return preview.attempt === 0
    ? { attempt: 1, status: 'loading' }
    : { ...preview, status: 'failed' };
}

function VehiclePhotoPreview({ localUri, slot, replacement, getPreviewUrl }: {
  localUri?: string;
  slot: VehiclePhotoSlot;
  replacement: boolean;
  getPreviewUrl: GetPreviewUrl;
}) {
  const [preview, setPreview] = useState<PreviewState>({
    uri: localUri,
    attempt: 0,
    status: 'loading',
  });

  useEffect(() => {
    if (preview.uri || preview.status === 'failed') return;
    const controller = new AbortController();
    void getPreviewUrl(slot, replacement, controller.signal).then(
      (uri) => {
        if (!controller.signal.aborted) setPreview({ ...preview, uri });
      },
      () => {
        if (!controller.signal.aborted) setPreview(nextPreviewAttempt(preview));
      },
    );
    return () => controller.abort();
  }, [getPreviewUrl, preview, replacement, slot]);

  return (
    <>
      {preview.uri && preview.status !== 'failed' && (
        <Image
          key={preview.attempt}
          source={{ uri: preview.uri }}
          cachePolicy="none"
          contentFit="cover"
          style={StyleSheet.absoluteFill}
          onLoad={() => setPreview((current) => current === preview && current.status === 'loading'
            ? { ...current, status: 'ready' }
            : current)}
          onError={() => setPreview((current) => current === preview ? nextPreviewAttempt(current) : current)}
        />
      )}
      {preview.status !== 'ready' && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.previewStatus]}>
          {preview.status === 'loading' ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <Text style={[styles.caption, styles.previewHint]}>
              Превью недоступно
            </Text>
          )}
        </View>
      )}
    </>
  );
}

export function VehiclePhotoTile({
  slot,
  photo,
  replacement,
  getPreviewUrl,
  pending,
  invalid,
  disabled,
  onPress,
}: {
  slot: VehiclePhotoSlot;
  photo?: VehiclePhotoAttachment;
  replacement: boolean;
  getPreviewUrl: GetPreviewUrl;
  pending?: boolean;
  invalid?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const label = photoLabels[slot];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: pending }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.tile,
        slot.startsWith('sts') && styles.stsTile,
        photo && styles.filledTile,
        invalid && styles.invalidTile,
      ]}
    >
      {photo && (
        <VehiclePhotoPreview
          key={photo.id}
          localUri={photo.localUri}
          slot={slot}
          replacement={replacement}
          getPreviewUrl={getPreviewUrl}
        />
      )}
      {pending ? (
        <ActivityIndicator color={colors.text} />
      ) : photo ? (
        !invalid && (
          <View style={styles.photoCheck}>
            <Image source={icons.check} style={styles.icon16} />
          </View>
        )
      ) : (
        <Image
          source={invalid ? icons.alert : icons.camera}
          style={styles.icon}
        />
      )}
      <View style={photo ? styles.photoCaption : undefined}>
        <Text
          style={[
            photo ? styles.caption : styles.bodySmall,
            styles.primaryText,
            invalid && !photo && styles.errorText,
          ]}
        >
          {label}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  header: {
    height: 56,
    paddingHorizontal: 4,
    flexDirection: 'row',
    gap: 4,
    alignItems: 'center',
    backgroundColor: colors.background,
  },
  headerAndroid: { height: 64 },
  headerAction: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    flex: 1,
    color: colors.text,
    fontFamily: 'Roboto_500Medium',
    fontSize: 18,
    lineHeight: 24,
  },
  center: { textAlign: 'center' },
  icon: { width: 24, height: 24 },
  icon16: { width: 16, height: 16 },
  chevron: { width: 24, height: 24, transform: [{ rotate: '90deg' }] },
  progress: {
    padding: 16,
    gap: 12,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  progressHeading: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  segments: { flexDirection: 'row', gap: 8 },
  segment: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: colors.disabled,
  },
  done: { backgroundColor: colors.green, borderColor: colors.green },
  current: { backgroundColor: colors.brand, borderColor: colors.brand },
  step: {
    padding: 16,
    gap: 16,
    borderRadius: 12,
    backgroundColor: colors.white,
  },
  activeStep: { borderWidth: 2, borderColor: colors.brand },
  invalidStep: { borderWidth: 1, borderColor: colors.error },
  stepHeading: { flexDirection: 'row', gap: 12, alignItems: 'center' },
  indicator: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  invalidIndicator: {
    backgroundColor: colors.errorFill,
    borderColor: colors.errorFill,
  },
  field: { gap: 4 },
  fieldSurface: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.background,
  },
  fieldMain: { flex: 1, gap: 4 },
  input: {
    padding: 0,
    minHeight: 20,
    color: colors.text,
    fontFamily: 'Roboto_400Regular',
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
  },
  body: {
    color: colors.text,
    fontFamily: 'Roboto_400Regular',
    fontSize: 16,
    lineHeight: 20,
  },
  medium: {
    color: colors.text,
    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 20,
  },
  bodySmall: {
    color: colors.secondary,
    fontFamily: 'Roboto_400Regular',
    fontSize: 14,
    lineHeight: 18,
  },
  caption: {
    color: colors.secondary,
    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,
  },
  primaryText: { color: colors.text },
  secondaryText: { color: colors.secondary },
  errorBorder: { borderWidth: 1, borderColor: colors.error },
  errorText: { color: colors.error },
  tile: {
    flex: 1,
    minWidth: 0,
    height: 112,
    gap: 8,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.background,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stsTile: { height: 120 },
  filledTile: {
    padding: 8,
    alignItems: 'flex-start',
    justifyContent: 'flex-end',
  },
  invalidTile: {
    borderWidth: 1,
    borderColor: colors.error,
    backgroundColor: colors.errorFill,
  },
  previewStatus: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  previewHint: { textAlign: 'center' },
  photoCheck: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
  },
  photoCaption: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: colors.white,
  },
});
