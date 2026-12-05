import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';

export function SuccessToast({ message, top = 12 }: {
  message: string;
  top?: number;
}) {
  return (
    <View style={[styles.toast, { top }]}>
      <Image
        source={require('../../assets/cabinet/notification-success.svg')}
        style={styles.icon}
        accessible={false}
      />
      <Text accessibilityLiveRegion="polite" style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  toast: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 3,
    minHeight: 48,
    maxWidth: '90%',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: 12,
    backgroundColor: '#c9fae3',
    boxShadow: '0px 4px 16px rgba(0, 0, 0, 0.08)',
    pointerEvents: 'none',
  },
  icon: { width: 24, height: 24 },
  message: {
    color: '#1ab26a',
    fontFamily: 'Roboto_500Medium',
    fontSize: 14,
    lineHeight: 18,
    flexShrink: 1,
  },
});
