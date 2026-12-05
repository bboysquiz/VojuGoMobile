import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ModalProps,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

export type VehicleOption = { label: string; onPress: () => void };

export function VehicleOptionsSheet({
  title,
  options,
  onClose,
  visible = true,
  animationType = 'fade',
  onDismiss,
}: {
  title: string;
  options: VehicleOption[];
  onClose: () => void;
  visible?: boolean;
  animationType?: ModalProps['animationType'];
  onDismiss?: () => void;
}) {
  const android = Platform.OS === 'android';
  return (
    <Modal
      transparent
      visible={visible}
      animationType={animationType}
      onRequestClose={onClose}
      onDismiss={onDismiss}
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}
    >
      <SafeAreaProvider style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          accessible={false}
          disabled={!visible}
          onPress={onClose}
        />
        <SafeAreaView
          edges={['bottom', 'left', 'right']}
          style={[styles.sheet, android ? styles.android : styles.ios]}
        >
          {android && <View style={styles.handle} />}
          <View
            style={[styles.group, !android && styles.iosGroup]}
            accessibilityViewIsModal
          >
            <Text style={[styles.title, !android && styles.iosTitle]}>
              {title}
            </Text>
            <ScrollView
              style={styles.options}
              keyboardShouldPersistTaps="handled"
            >
              {options.map(({ label, onPress }) => (
                <Pressable
                  key={label}
                  accessibilityRole="button"
                  disabled={!visible}
                  style={[styles.option, !android && styles.iosOption]}
                  onPress={onPress}
                >
                  <Text style={[styles.optionText, !android && styles.iosText]}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
          {!android && (
            <Pressable
              accessibilityRole="button"
              disabled={!visible}
              onPress={onClose}
              style={styles.cancel}
            >
              <Text style={[styles.iosText, styles.cancelText]}>Отменить</Text>
            </Pressable>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '95%' },
  android: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 12,
    gap: 4,
  },
  ios: { paddingHorizontal: 8, gap: 8 },
  handle: {
    alignSelf: 'center',
    width: 32,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#c5c4bc',
  },
  group: { backgroundColor: '#ffffff', overflow: 'hidden', flexShrink: 1 },
  iosGroup: { borderRadius: 12 },
  title: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    color: '#808080',
    fontFamily: 'Roboto_400Regular',
    fontSize: 12,
    lineHeight: 16,
  },
  iosTitle: { textAlign: 'center', paddingHorizontal: 16 },
  options: { flexGrow: 0 },
  option: {
    minHeight: 56,
    justifyContent: 'center',
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: '#c5c4bc',
  },
  iosOption: { alignItems: 'center', paddingHorizontal: 16 },
  optionText: {
    color: '#191919',
    fontFamily: 'Roboto_400Regular',
    fontSize: 18,
    lineHeight: 24,
  },
  iosText: {
    color: '#3363bf',
    fontFamily: 'Roboto_400Regular',
    fontSize: 18,
    lineHeight: 24,
    textAlign: 'center',
  },
  cancel: {
    minHeight: 56,
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: '#ffffff',
  },
  cancelText: { fontFamily: 'Roboto_500Medium', fontSize: 16, lineHeight: 20 },
});
