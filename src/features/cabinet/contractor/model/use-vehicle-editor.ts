import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getAuthGeneration } from '../../../../shared/api/auth-token-storage';
import {
  getVehiclePhotoChanges,
  getVehiclePhotoChangeURL,
  getVehiclePhotos,
  getVehiclePhotoURL,
  getVehicleTypes,
  uploadVehiclePhoto,
} from '../api/contractor.api';
import type {
  ContractorVehicle,
  ContractorVehicleFormValue,
  VehiclePhotoChangeSet,
  VehiclePhotoFile,
  VehiclePhotoSlot,
  VehicleReplacementPhotoSlot,
  VehicleTypeOption,
} from './contractor.types';
import {
  cacheVehicleTypes,
  completeVehicleDraft,
  copyDraftPhoto,
  createVehicleDraft,
  listVehicleDrafts,
  offlineVehicleTypes,
  openDraftPhoto,
  readVehicleDraft,
  readVehicleTypes,
  removeDraftPhoto,
  subscribeToVehicleDrafts,
  writeVehicleDraft,
  type DraftPhoto,
  type ServerVehicleDraft,
  type VehicleDraft,
} from './vehicle-drafts';
import {
  checkVehicleDraftSession, isVehicleDraftBusy, loadServerDraft, requireVehicleDraftAccount,
  runVehicleDraftOperation, syncVehicleDraft,
} from './vehicle-draft-sync';
import {
  getVehiclePhotoIds,
  hasVehicleBeenApproved,
  sameVehicleForm,
  toVehicleForm,
  type VehiclePhotoAttachment,
} from './vehicle-editor';

type PhotoAttachments = Partial<Record<VehiclePhotoSlot, VehiclePhotoAttachment>>;
type LocalPhoto = { slot: VehiclePhotoSlot; attachment: VehiclePhotoAttachment };
type PhotoReplacement = {
  changes: VehiclePhotoChangeSet;
  photos: Partial<Record<VehicleReplacementPhotoSlot, VehiclePhotoAttachment>>;
};

async function loadPhotoReplacement(
  id: string,
  signal?: AbortSignal,
  localPreview?: LocalPhoto,
): Promise<PhotoReplacement> {
  const changes = await getVehiclePhotoChanges(id, signal);
  const entries = changes.candidates.map(({ slot, candidate_id }) => [
    slot,
    localPreview?.slot === slot ? localPreview.attachment : { id: candidate_id },
  ] as const);
  return { changes, photos: Object.fromEntries(entries) };
}

function showPhotos(server?: ServerVehicleDraft, draft?: VehicleDraft | null): PhotoAttachments {
  const photos: PhotoAttachments = {};
  for (const [slot, id] of Object.entries(server?.photoIds ?? {})) {
    photos[slot as VehiclePhotoSlot] = { id };
  }
  if (draft && Platform.OS !== 'web') {
    for (const [slot, photo] of Object.entries(draft.photos)) {
      const file = openDraftPhoto(draft, photo);
      if (file.exists) photos[slot as VehiclePhotoSlot] = { id: photo.name, localUri: file.uri };
    }
  }
  return photos;
}

export function useVehicleEditor(accountId: string, vehicleId?: string, draftId?: string) {
  const [vehicle, setVehicle] = useState<ContractorVehicle | null>(null);
  const [form, setForm] = useState(() => toVehicleForm());
  const [types, setTypes] = useState<VehicleTypeOption[]>(offlineVehicleTypes);
  const [photos, setPhotos] = useState<PhotoAttachments>({});
  const [replacement, setReplacement] = useState<PhotoReplacement | null>(null);
  const [localDraft, setLocalDraft] = useState<VehicleDraft | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(form);
  const draftRef = useRef<VehicleDraft | null>(null);
  const serverRef = useRef<ServerVehicleDraft | undefined>(undefined);
  const generation = useRef(getAuthGeneration());

  const getPreviewUrl = useCallback(async (slot: VehiclePhotoSlot, replacement: boolean, signal: AbortSignal) => {
    const id = serverRef.current?.vehicle.id;
    if (!id) throw new Error('Не удалось получить ссылку на фото');
    const { url } = replacement && slot !== 'sts_front' && slot !== 'sts_back'
      ? await getVehiclePhotoChangeURL(id, slot, signal)
      : await getVehiclePhotoURL(id, slot, signal);
    if (!url) throw new Error('Не удалось получить ссылку на фото');
    return url;
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    async function loadTypes() {
      try {
        const cached = readVehicleTypes();
        if (!signal.aborted) setTypes(cached);
      } catch {
        // The bundled types still allow entering a draft.
      }
      try {
        const loaded = await getVehicleTypes(signal);
        if (signal.aborted || !loaded.length) return;
        setTypes(loaded);
        cacheVehicleTypes(loaded);
      } catch {
        // A catalog request does not block the form.
      }
    }

    async function load() {
      try {
        const draft = draftId
          ? readVehicleDraft(accountId, draftId)
          : vehicleId
            ? listVehicleDrafts(accountId).find(({ server }) => server?.vehicle.id === vehicleId) ?? null
            : null;
        if (draftId && !draft) throw new Error('Черновик уже отправлен или удалён');
        const server = draft?.server ?? (vehicleId ? await loadServerDraft(vehicleId, signal) : undefined);
        const loadedReplacement = !draft && server && hasVehicleBeenApproved(server.vehicle)
          ? await loadPhotoReplacement(server.vehicle.id, signal)
          : null;
        if (signal.aborted) return;
        const loadedForm = draft?.form ?? toVehicleForm(server?.vehicle);
        latest.current = loadedForm;
        draftRef.current = draft;
        serverRef.current = server;
        setLocalDraft(draft);
        setSyncing(Boolean(draft && isVehicleDraftBusy(draft.id)));
        setVehicle(server?.vehicle ?? null);
        setForm(loadedForm);
        setPhotos(showPhotos(server, draft));
        setReplacement(loadedReplacement);
      } catch (error) {
        if (!signal.aborted) setLoadError(error instanceof Error ? error.message : 'Не удалось загрузить технику');
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void loadTypes();
    void load();
    return () => controller.abort();
  }, [accountId, attempt, draftId, vehicleId]);

  useEffect(() => subscribeToVehicleDrafts((change) => {
    if (change.source !== 'sync' || change.accountId !== accountId || change.id !== draftRef.current?.id) return;
    try {
      const current = readVehicleDraft(accountId, change.id);
      if (!current) return;
      draftRef.current = current;
      serverRef.current = current.server;
      setLocalDraft(current);
      setSyncing(isVehicleDraftBusy(current.id));
    } catch {
      setSaveError('Не удалось открыть черновик на устройстве');
    }
  }), [accountId]);

  function persist(draft: VehicleDraft) {
    const updated = { ...draft, updatedAt: Date.now() };
    try {
      writeVehicleDraft(updated);
    } catch (error) {
      setSaveError('Не удалось сохранить черновик на устройстве');
      throw error;
    }
    draftRef.current = updated;
    setLocalDraft(updated);
    setSaveError('');
    return updated;
  }

  function persistForm() {
    const draft = draftRef.current ?? createVehicleDraft(accountId, latest.current, serverRef.current);
    return persist({ ...draft, form: latest.current });
  }

  function changeForm(value: ContractorVehicleFormValue) {
    latest.current = value;
    setForm(value);
    try {
      persistForm();
    } catch {
      // The form stays editable while the local save error is shown.
    }
  }

  async function addDraftPhoto(slot: VehiclePhotoSlot, photo: VehiclePhotoFile) {
    const draft = persistForm();
    await runVehicleDraftOperation(draft, async () => {
      const savedPhoto = await copyDraftPhoto(draft, photo);
      const current = draftRef.current ?? draft;
      const old = current.photos[slot];
      try {
        const updated = persist({ ...current, photos: { ...current.photos, [slot]: {
          ...savedPhoto, uploadId: old?.uploadId, transferPending: old?.transferPending, replacesUpload: Boolean(old?.uploadId),
        } } });
        setPhotos(showPhotos(updated.server, updated));
      } catch (error) {
        removeDraftPhoto(current, savedPhoto);
        throw error;
      }
      if (old) removeDraftPhoto(current, old);
    });
  }

  function saveLocally() {
    if (draftRef.current || !sameVehicleForm(latest.current, toVehicleForm(serverRef.current?.vehicle))) {
      persistForm();
      return;
    }
    setSaveError('');
  }

  const checkSession = (signal: AbortSignal) => checkVehicleDraftSession(generation.current, signal);
  const requireCurrentAccount = (signal: AbortSignal) => requireVehicleDraftAccount(accountId, generation.current, signal);

  async function withSyncedDraft<T>(
    signal: AbortSignal,
    operation: (result: Awaited<ReturnType<typeof syncVehicleDraft>>) => Promise<T>,
  ) {
    checkSession(signal);
    const draft = persistForm();
    return runVehicleDraftOperation(draft, async () => {
      await requireCurrentAccount(signal);
      const current = persistForm();
      const result = await syncVehicleDraft(current, signal, generation.current);
      return operation(result);
    });
  }

  async function saveWebPhoto(slot: VehiclePhotoSlot, photo: VehiclePhotoFile, signal: AbortSignal) {
    await withSyncedDraft(signal, async ({ id, alreadyPublished }) => {
      if (alreadyPublished) throw new Error('Техника уже отправлена на проверку');
      checkSession(signal);
      const upload = await uploadVehiclePhoto(id, slot, photo, signal);
      const files = await getVehiclePhotos(id, signal);
      checkSession(signal);
      const current = draftRef.current;
      if (current?.server) {
        const server = { ...current.server, photoIds: getVehiclePhotoIds(files) };
        persist({ ...current, server });
        serverRef.current = server;
      }
      setPhotos((previous) => ({ ...previous, [slot]: { id: upload.upload_id, localUri: photo.uri } }));
    });
  }

  function saveAsNew() {
    const current = draftRef.current;
    if (!current) return;
    const photos = Object.fromEntries(Object.entries(current.photos).map(([slot, photo]) => [
      slot, { ...photo, uploaded: false, uploadId: undefined, transferPending: undefined, replacesUpload: undefined } satisfies DraftPhoto,
    ]));
    const updated = persist({ ...current, server: undefined, creationUnconfirmed: false,
      publishAttempted: false, fieldUpdate: undefined, conflict: false, photos });
    serverRef.current = undefined;
    setVehicle(null);
    setPhotos(showPhotos(undefined, updated));
  }

  function clearDraft() {
    const draft = draftRef.current;
    if (draft) completeVehicleDraft(draft);
    draftRef.current = null;
    setLocalDraft(null);
    setSyncing(false);
  }

  function markPublishing() {
    if (draftRef.current) persist({ ...draftRef.current, publishAttempted: true });
  }

  function allowNewServerDraft() {
    if (draftRef.current?.creationUnconfirmed) {
      persist({ ...draftRef.current, creationUnconfirmed: false });
    }
  }

  function retry() {
    setLoadError('');
    setLoading(true);
    setAttempt((current) => current + 1);
  }

  return {
    vehicle, form, types, photos, replacement, localDraft, loading, loadError, saveError,
    conflict: localDraft?.conflict === true,
    syncing,
    getPreviewUrl, retry, changeForm, addDraftPhoto, saveWebPhoto, saveLocally,
    withSyncedDraft, saveAsNew, allowNewServerDraft, markPublishing, clearDraft, requireCurrentAccount, checkSession,
    async refreshReplacement(id: string, localPreview?: LocalPhoto) {
      setReplacement(await loadPhotoReplacement(id, undefined, localPreview));
    },
  };
}
