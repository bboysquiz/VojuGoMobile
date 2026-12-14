import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { vehicleTypeLabels } from '../../model/vehicle';
import type {
  ContractorVehicle,
  ContractorVehicleFormValue,
  VehiclePhotoFile,
  VehiclePhotoSlot,
  VehicleType,
  VehicleTypeOption,
} from './contractor.types';
import { draftStorage } from './vehicle-draft-storage';
import { sameVehicleForm, toVehicleForm } from './vehicle-editor';

export type VehiclePhotoIds = Partial<Record<VehiclePhotoSlot, string>>;
export type ServerVehicleDraft = { vehicle: ContractorVehicle; photoIds: VehiclePhotoIds };

export type DraftPhoto = Pick<VehiclePhotoFile, 'type' | 'sizeBytes'> & {
  name: string;
  uploaded?: boolean;
  uploadId?: string;
  transferPending?: boolean;
  replacesUpload?: boolean;
};

export interface VehicleDraft {
  version: 1;
  id: string;
  accountId: string;
  updatedAt: number;
  form: ContractorVehicleFormValue;
  photos: Partial<Record<VehiclePhotoSlot, DraftPhoto>>;
  server?: ServerVehicleDraft;
  creationUnconfirmed?: boolean;
  savedOnServer?: boolean;
  publishAttempted?: boolean;
  fieldUpdate?: ContractorVehicleFormValue;
  conflict?: boolean;
}

type DraftChange = { accountId: string; id: string; source: 'local' | 'sync' };
const draftListeners = new Set<(change: DraftChange) => void>();

export function subscribeToVehicleDrafts(listener: (change: DraftChange) => void) {
  draftListeners.add(listener);
  return () => { draftListeners.delete(listener); };
}

export function notifyVehicleDraftChange({ accountId, id }: Pick<VehicleDraft, 'accountId' | 'id'>, source: DraftChange['source']) {
  for (const listener of draftListeners) listener({ accountId, id, source });
}

const vehicleTypesKey = 'vehicle-types:v1';
const draftPrefix = (accountId: string) => `vehicle-draft:${encodeURIComponent(accountId)}:`;
const draftKey = (accountId: string, id: string) => draftPrefix(accountId) + id;

export const offlineVehicleTypes: VehicleTypeOption[] = Object.entries(vehicleTypeLabels).map(
  ([value, label]) => ({ value: value as VehicleType, label }),
);

export function readVehicleTypes() {
  const raw = draftStorage.getItemSync(vehicleTypesKey);
  if (!raw) return offlineVehicleTypes;
  const value: VehicleTypeOption[] = JSON.parse(raw);
  return value.length ? value : offlineVehicleTypes;
}

export function cacheVehicleTypes(types: VehicleTypeOption[]) {
  if (types.length) draftStorage.setItemSync(vehicleTypesKey, JSON.stringify(types));
}

export function readVehicleDraft(accountId: string, id: string): VehicleDraft | null {
  const raw = draftStorage.getItemSync(draftKey(accountId, id));
  if (!raw) return null;
  const draft: VehicleDraft = JSON.parse(raw);
  if (draft.version !== 1 || draft.accountId !== accountId || draft.id !== id || draft.savedOnServer) return null;
  return draft;
}

export function listVehicleDrafts(accountId: string): VehicleDraft[] {
  const prefix = draftPrefix(accountId);
  return draftStorage.getAllKeysSync()
    .filter((key) => key.startsWith(prefix))
    .flatMap((key) => {
      try {
        const draft = readVehicleDraft(accountId, key.slice(prefix.length));
        return draft ? [draft] : [];
      } catch {
        return [];
      }
    })
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export function createVehicleDraft(accountId: string, form: ContractorVehicleFormValue, server?: ServerVehicleDraft): VehicleDraft {
  return { version: 1, id: randomUUID(), accountId, updatedAt: Date.now(), form, photos: {}, server };
}

export function isVehicleDraftSynced(draft: VehicleDraft) {
  return Boolean(draft.server && !draft.conflict && !draft.fieldUpdate &&
    sameVehicleForm(draft.form, toVehicleForm(draft.server.vehicle)) &&
    Object.values(draft.photos).every((photo) => photo.uploaded && !photo.uploadId));
}

export function writeVehicleDraft(draft: VehicleDraft, source: DraftChange['source'] = 'local') {
  draftStorage.setItemSync(draftKey(draft.accountId, draft.id), JSON.stringify(draft));
  notifyVehicleDraftChange(draft, source);
}

function photoDirectory({ accountId, id }: VehicleDraft) {
  return new Directory(Paths.document, 'vehicle-drafts', `user-${encodeURIComponent(accountId)}`, id);
}

export function openDraftPhoto(draft: VehicleDraft, photo: DraftPhoto) {
  return new File(photoDirectory(draft), photo.name);
}

export function getDraftPhotoSlots(draft: VehicleDraft): VehiclePhotoSlot[] {
  const slots = new Set(Object.keys(draft.server?.photoIds ?? {}) as VehiclePhotoSlot[]);
  if (Platform.OS === 'web') return [...slots];
  for (const [slot, photo] of Object.entries(draft.photos)) {
    if (openDraftPhoto(draft, photo).exists) slots.add(slot as VehiclePhotoSlot);
  }
  return [...slots];
}

export async function copyDraftPhoto(draft: VehicleDraft, photo: VehiclePhotoFile): Promise<DraftPhoto> {
  const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
  const extension = extensions[photo.type];
  if (!extension) throw new Error('Выберите фотографию в формате JPG, PNG или WebP');

  const directory = photoDirectory(draft);
  directory.create({ idempotent: true, intermediates: true });
  const name = `${randomUUID()}.${extension}`;
  await new File(photo.uri).copy(new File(directory, name));
  return { name, type: photo.type, sizeBytes: photo.sizeBytes };
}

export function removeDraftPhoto(draft: VehicleDraft, photo: DraftPhoto) {
  try {
    const file = openDraftPhoto(draft, photo);
    if (file.exists) file.delete();
  } catch {
    // A file cleanup failure must not undo the saved form.
  }
}

export function deleteVehicleDraft(draft: VehicleDraft) {
  draftStorage.removeItemSync(draftKey(draft.accountId, draft.id));
  notifyVehicleDraftChange(draft, 'local');
  if (!Object.keys(draft.photos).length) return;
  try {
    const directory = photoDirectory(draft);
    if (directory.exists) directory.delete();
  } catch {
    // The draft has already been removed from the list.
  }
}

export function completeVehicleDraft(draft: VehicleDraft) {
  try {
    deleteVehicleDraft(draft);
  } catch {
    writeVehicleDraft({ ...draft, savedOnServer: true });
  }
}
