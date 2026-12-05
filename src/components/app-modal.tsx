import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View,
  type ModalProps, type StyleProp, type ViewStyle,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

interface Props extends Omit<ModalProps, 'children' | 'transparent' | 'onRequestClose' | 'supportedOrientations'> {
  children: ReactNode;
  onRequestClose?: () => void;
  dismissOnBackdrop?: boolean;
  contentContainerStyle?: StyleProp<ViewStyle>;
  panelStyle?: StyleProp<ViewStyle>;
  placement?: 'center' | 'bottom';
}

export function AppModal({
  children, onRequestClose, dismissOnBackdrop = false, contentContainerStyle,
  panelStyle, placement = 'center', ...props
}: Props) {
  const bottom = placement === 'bottom';
  return (
    <Modal animationType="fade" {...props} transparent onRequestClose={onRequestClose}
      supportedOrientations={['portrait', 'landscape-left', 'landscape-right']}>
      <SafeAreaProvider style={styles.backdrop}>
        <KeyboardAvoidingView style={styles.safeArea} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <SafeAreaView style={styles.safeArea} edges={bottom ? ['top', 'left', 'right'] : undefined}>
            <View style={[styles.container, bottom && styles.bottomContainer]}>
              <Pressable style={StyleSheet.absoluteFill} accessible={false}
                onPress={dismissOnBackdrop ? onRequestClose : undefined} />
              <SafeAreaView edges={bottom ? ['bottom'] : []}
                style={[styles.panel, bottom && styles.bottomPanel, panelStyle]} accessibilityViewIsModal>
                <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
                  style={styles.scroll}
                  contentContainerStyle={[styles.content, contentContainerStyle]}>
                  {children}
                </ScrollView>
              </SafeAreaView>
            </View>
          </SafeAreaView>
        </KeyboardAvoidingView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)' },
  safeArea: { flex: 1 },
  container: { flex: 1, padding: 16, justifyContent: 'center', alignItems: 'center' },
  bottomContainer: { padding: 0, justifyContent: 'flex-end' },
  panel: { width: '100%', maxWidth: 560, maxHeight: '100%', backgroundColor: '#ffffff', borderRadius: 16, overflow: 'hidden' },
  bottomPanel: { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 },
  content: { padding: 24 },
  scroll: { flexGrow: 0 },
});
