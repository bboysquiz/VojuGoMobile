import { Image } from 'expo-image';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  getVehicleTypeLabel,
  type ContractorVehicle,
} from '../model/contractor.types';

const chevron = require('../../../../../assets/contractor-profile/chevron-right.svg');
const camera = require('../../../../../assets/contractor-vehicle/camera.svg');

interface PassportProps {
  vehicle: ContractorVehicle;
  thumbnail?: string;
  onPress?: () => void;
}

function Photo({
  source,
  variant,
}: {
  source?: string;
  variant: 'card' | 'row';
}) {
  const style = variant === 'card' ? styles.passportPhoto : styles.rowPhoto;
  return (
    <View style={style}>
      {source ? (
        <Image
          source={{ uri: source }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          cachePolicy="none"
        />
      ) : (
        <Image source={camera} style={styles.icon} contentFit="contain" />
      )}
    </View>
  );
}

export function EquipmentPassport({
  vehicle,
  thumbnail,
  onPress,
}: PassportProps) {
  const type = getVehicleTypeLabel(vehicle.properties.type ?? '');
  const content = (
    <>
      <Image
        style={StyleSheet.absoluteFill}
        source={require('../../../../../assets/contractor-equipment/passport-background.svg')}
        contentFit="fill"
      />
      <View style={styles.passportText}>
        {vehicle.publication_status === 'published' ? (
          <Text style={styles.confirmed}>Подтверждена</Text>
        ) : null}
        <View style={styles.vehicleTitle}>
          <Text style={styles.type} numberOfLines={2}>
            {type || vehicle.model}
          </Text>
          {type && vehicle.model ? (
            <Text style={styles.model} numberOfLines={2}>
              {vehicle.model}
            </Text>
          ) : null}
        </View>
        {vehicle.license_plate ? (
          <Text style={styles.plate} numberOfLines={1}>
            {vehicle.license_plate}
          </Text>
        ) : null}
      </View>
      <Photo source={thumbnail} variant="card" />
      {onPress ? (
        <View style={styles.circle}>
          <Image source={chevron} style={styles.icon} contentFit="contain" />
        </View>
      ) : null}
    </>
  );

  return onPress ? (
    <Pressable
      style={[styles.passport, styles.carouselCard]}
      accessibilityRole="button"
      onPress={onPress}
    >
      {content}
    </Pressable>
  ) : (
    <View style={styles.passport}>{content}</View>
  );
}

export function EquipmentRow({
  vehicle,
  thumbnail,
  onPress,
  separator,
}: PassportProps & { separator: boolean }) {
  const type = getVehicleTypeLabel(vehicle.properties.type ?? '');
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        separator && styles.separator,
        pressed && styles.rowPressed,
      ]}
    >
      <Photo source={thumbnail} variant="row" />
      <View style={styles.rowText}>
        <Text style={styles.rowType} numberOfLines={1}>
          {type || vehicle.model}
        </Text>
        {type && vehicle.model ? (
          <Text style={styles.rowModel} numberOfLines={1}>
            {vehicle.model}
          </Text>
        ) : null}
        {vehicle.license_plate ? (
          <Text style={styles.rowPlate} numberOfLines={1}>
            {vehicle.license_plate}
          </Text>
        ) : null}
      </View>
      <Image source={chevron} style={styles.icon} contentFit="contain" />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  passport: {
    minHeight: 219,
    borderRadius: 12,
    padding: 16,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    backgroundColor: '#fff7cf',
  },
  carouselCard: { width: 320 },
  passportText: { flex: 1, alignItems: 'flex-start' },
  confirmed: {
    color: '#ffffff',
    backgroundColor: '#1ab26a',
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 4,
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  vehicleTitle: { marginTop: 16, gap: 4 },
  type: {
    fontFamily: 'Roboto_500Medium',
    color: '#191919',
    fontSize: 20,
    lineHeight: 24,
    includeFontPadding: false,
  },
  model: {
    fontFamily: 'Roboto_400Regular',
    color: '#808080',
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
  },
  plate: {
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    color: '#191919',
    fontFamily: 'Roboto_500Medium',
    fontSize: 16,
    lineHeight: 20,
    includeFontPadding: false,
  },
  passportPhoto: {
    width: 80,
    height: 80,
    borderWidth: 4,
    borderColor: '#ffffff',
    borderRadius: 12,
    backgroundColor: '#f3f3f3',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  circle: {
    position: 'absolute',
    width: 48,
    height: 48,
    right: 16,
    bottom: 16,
    borderRadius: 24,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  icon: { width: 24, height: 24 },
  row: {
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    gap: 12,
    backgroundColor: '#ffffff',
  },
  rowPressed: { backgroundColor: '#f3f3f3' },
  separator: { borderTopWidth: 1, borderTopColor: '#c5c4bc' },
  rowPhoto: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: '#f3f3f3',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  rowText: { flex: 1, minWidth: 0, gap: 4 },
  rowType: {
    fontFamily: 'Roboto_500Medium',
    color: '#191919',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  rowModel: {
    fontFamily: 'Roboto_400Regular',
    color: '#808080',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
  rowPlate: {
    fontFamily: 'Roboto_400Regular',
    color: '#191919',
    fontSize: 14,
    lineHeight: 18,
    includeFontPadding: false,
  },
});
