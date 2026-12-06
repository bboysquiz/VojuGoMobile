import { useLocalSearchParams } from 'expo-router';
import { VehicleEditorScreen } from '../../../../features/cabinet/contractor/components/VehicleEditorScreen';

export default function ContractorNewVehiclePage() {
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  return <VehicleEditorScreen key={draftId ?? 'new'} draftId={draftId} />;
}
