import { Pressable, StyleSheet, Text, View } from 'react-native';

interface BooleanFieldProps {
  label: string;
  value: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}

export function VehicleBooleanField({
  label,
  value,
  disabled = false,
  onChange,
}: BooleanFieldProps) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={[styles.booleanField, disabled && styles.disabled]}
    >
      <Text style={styles.booleanLabel}>{label}</Text>

      <View style={[styles.booleanTrack, value && styles.booleanTrackChecked]}>
        <View
          style={[styles.booleanThumb, value && styles.booleanThumbChecked]}
        />
      </View>
    </Pressable>
  );
}

export const vehicleBooleanGroup = {
  group: {
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: '#c5c4bc',
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
};

const styles = StyleSheet.create({
  disabled: { opacity: 0.6 },
  booleanField: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    justifyContent: 'space-between',
  },

  booleanLabel: {
    flex: 1,
    color: '#191919',
    fontFamily: 'Roboto_400Regular',
    fontSize: 15,
  },

  booleanTrack: {
    width: 48,
    height: 28,
    flexShrink: 0,
    padding: 3,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'flex-start',
    backgroundColor: '#c5c4bc',
  },

  booleanTrackChecked: {
    alignItems: 'flex-end',
    backgroundColor: '#ffdc3c',
  },

  booleanThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#ffffff',
  },

  booleanThumbChecked: {
    backgroundColor: '#191919',
  },
});
