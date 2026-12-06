import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { getAuthGeneration } from '../../../../shared/api/auth-token-storage';
import { ApiError, isAbortError } from '../../../../shared/api/http';
import { getSelf } from '../../../auth/api/auth.api';
import {
  createContractorVehicle,
  getContractorVehicle,
  getVehiclePhotoChanges,
  getVehiclePhotoChangeURL,
  getVehiclePhotos,
  getVehiclePhotoURL,
  getVehicleTypes,
  updateContractorVehicle,
  uploadVehiclePhoto,
} from '../api/contractor.api';
import { resumeVehiclePhotoUpload } from '../api/vehicle-photos.api';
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
  writeVehicleDraft,
  type DraftPhoto,
  type ServerVehicleDraft,
  type VehicleDraft,
} from './vehicle-drafts';
import {
  getVehiclePhotoIds,
  hasVehicleBeenApproved,
  sameServerDraft,
  sameVehicleForm,
  toVehicleForm,
  toVehiclePayload,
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

async function loadServerDraft(id: string, signal?: AbortSignal): Promise<ServerVehicleDraft> {
  const [vehicle, files] = await Promise.all([
    getContractorVehicle(id, signal),
    getVehiclePhotos(id, signal),
  ]);
  return { vehicle, photoIds: getVehiclePhotoIds(files) };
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

function draftConflict() {
  return new ApiError('Черновик изменился на сервере', 'VEHICLE_DRAFT_CONFLICT', 409);
}

function slotError(slot: VehiclePhotoSlot, cause: unknown): Error {
  const error = cause instanceof Error ? cause : new Error('Не удалось загрузить фото');
  return Object.assign(error, { photoSlot: slot });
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
  const [conflict, setConflict] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(form);
  const draftRef = useRef<VehicleDraft | null>(null);
  const serverRef = useRef<ServerVehicleDraft | undefined>(undefined);
  const generation = useRef(getAuthGeneration());

  const isCurrentSession = () => getAuthGeneration() === generation.current;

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
    const savedPhoto = await copyDraftPhoto(draft, photo);
    const current = draftRef.current ?? draft;
    const old = current.photos[slot];
    try {
      const updated = persist({ ...current, photos: { ...current.photos, [slot]: {
        ...savedPhoto, uploadId: old?.uploadId, replacesUpload: Boolean(old?.uploadId),
      } } });
      setPhotos(showPhotos(updated.server, updated));
    } catch (error) {
      removeDraftPhoto(current, savedPhoto);
      throw error;
    }
    if (old) removeDraftPhoto(current, old);
  }

  function saveLocally() {
    if (draftRef.current || !sameVehicleForm(latest.current, toVehicleForm(serverRef.current?.vehicle))) {
      persistForm();
      return;
    }
    setSaveError('');
  }

  function checkSession(signal: AbortSignal) {
    if (signal.aborted) {
      const error = new Error('Отправка отменена');
      error.name = 'AbortError';
      throw error;
    }
    if (!isCurrentSession()) {
      throw new ApiError('Войдите в свой аккаунт и откройте черновик снова', 'SESSION_CHANGED', 401);
    }
  }

  async function requireCurrentAccount(signal: AbortSignal) {
    checkSession(signal);
    const user = await getSelf(signal);
    checkSession(signal);
    if (user.id !== accountId || user.status !== 'active' || !user.roles.includes('contractor')) {
      throw new ApiError('Войдите в аккаунт, в котором создан черновик', 'SESSION_CHANGED', 403);
    }
  }

  async function syncDraft(signal: AbortSignal) {
    await requireCurrentAccount(signal);
    let draft = persistForm();
    if (draft.creationUnconfirmed) {
      throw new ApiError(
        'Сервер не подтвердил создание черновика. Проверьте раздел «Моя техника» перед повторным созданием.',
        'VEHICLE_CREATION_UNCONFIRMED', 409,
      );
    }
    let server = draft.server;

    function rejectConflict(): never {
      setConflict(true);
      throw draftConflict();
    }

    async function readExistingDraft(id: string) {
      try {
        const remote = await loadServerDraft(id, signal);
        checkSession(signal);
        return remote;
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) rejectConflict();
        throw error;
      }
    }

    if (server) {
      let expected = server;
      const current = await readExistingDraft(expected.vehicle.id);
      if (draft.publishAttempted && (
        current.vehicle.publication_status === 'pending_review' ||
        current.vehicle.publication_status === 'pending_verification' ||
        current.vehicle.publication_status === 'published'
      ) && sameVehicleForm(draft.form, toVehicleForm(current.vehicle))) {
        return { id: current.vehicle.id, payload: toVehiclePayload(draft.form), alreadyPublished: true };
      }
      if (draft.fieldUpdate && sameVehicleForm(draft.fieldUpdate, toVehicleForm(current.vehicle))) {
        expected = { ...expected, vehicle: current.vehicle };
      }
      // Only a slot with an upload started by this editor may have changed during an interrupted send.
      const withoutPendingUploads = { ...current.photoIds };
      for (const [slot, photo] of Object.entries(draft.photos)) {
        if (photo.uploadId) withoutPendingUploads[slot as VehiclePhotoSlot] = expected.photoIds[slot as VehiclePhotoSlot];
      }
      if (!sameServerDraft(expected, { ...current, photoIds: withoutPendingUploads }) ||
          current.vehicle.publication_status !== 'draft' || hasVehicleBeenApproved(current.vehicle)) {
        rejectConflict();
      }
      if (draft.fieldUpdate) draft = persist({ ...draft, server: expected, fieldUpdate: undefined });
      let recoveredUpload = false;
      for (const [slot, photo] of Object.entries(draft.photos)) {
        if (!photo.uploadId) continue;
        checkSession(signal);
        const key = slot as VehiclePhotoSlot;
        try {
          const attached = await resumeVehiclePhotoUpload(expected.vehicle.id, photo.uploadId, signal);
          const photoIds = attached ? getVehiclePhotoIds(await getVehiclePhotos(expected.vehicle.id, signal)) : null;
          const previous = draft.server ?? expected;
          const photoId = photoIds?.[key];
          if (attached && !photoId) throw new Error('Сервер ещё обрабатывает фотографию');
          if (attached) recoveredUpload = true;
          draft = persist({
            ...draft,
            server: { ...previous, photoIds: photoId ? { ...previous.photoIds, [key]: photoId } : previous.photoIds },
            photos: { ...draft.photos, [key]: {
              ...photo, uploaded: Boolean(attached) && !photo.replacesUpload, uploadId: undefined, replacesUpload: undefined,
            } },
          });
        } catch (error) {
          if (isAbortError(error)) throw error;
          throw slotError(key, error);
        }
      }
      server = recoveredUpload ? await readExistingDraft(expected.vehicle.id) : current;
      if (!sameServerDraft(draft.server ?? expected, server)) rejectConflict();
      if (!sameVehicleForm(draft.form, toVehicleForm(server.vehicle))) {
        checkSession(signal);
        draft = persist({ ...draft, fieldUpdate: draft.form });
        const saved = await updateContractorVehicle(server.vehicle.id, toVehiclePayload(draft.form), signal);
        checkSession(signal);
        server = { ...server, vehicle: saved };
      }
    } else {
      checkSession(signal);
      draft = persist({ ...draft, creationUnconfirmed: true });
      try {
        const saved = await createContractorVehicle(toVehiclePayload(draft.form), signal);
        if (!saved.id) throw new Error('Сервер не вернул идентификатор черновика');
        server = { vehicle: saved, photoIds: {} };
      } catch (error) {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
          persist({ ...draft, creationUnconfirmed: false });
        } else if (isCurrentSession()) {
          throw new ApiError(
            'Сервер не подтвердил создание черновика. Проверьте раздел «Моя техника».',
            'VEHICLE_CREATION_UNCONFIRMED', 409,
          );
        }
        throw error;
      }
    }

    draft = persist({ ...draft, server, creationUnconfirmed: false, fieldUpdate: undefined });
    serverRef.current = server;
    const id = server.vehicle.id;
    const slots = Object.keys(draft.photos) as VehiclePhotoSlot[];
    for (const slot of slots) {
      const photo = draft.photos[slot];
      if (!photo || photo.uploaded) continue;
      try {
        checkSession(signal);
        const file = openDraftPhoto(draft, photo);
        if (!file.exists) throw new Error('Фото отсутствует на устройстве. Добавьте его заново');
        await uploadVehiclePhoto(id, slot, { ...photo, uri: file.uri }, signal, (uploadId) => {
          draft = persist({ ...draft, photos: { ...draft.photos, [slot]: { ...photo, uploadId } } });
        });
        const files = await getVehiclePhotos(id, signal);
        const photoIds = getVehiclePhotoIds(files);
        if (!photoIds[slot]) throw new Error('Сервер ещё обрабатывает фотографию');
        server = { ...server, photoIds: { ...server.photoIds, [slot]: photoIds[slot] } };
        draft = persist({
          ...draft,
          server,
          photos: { ...draft.photos, [slot]: { ...photo, uploaded: true, uploadId: undefined } },
        });
        serverRef.current = server;
      } catch (error) {
        if (isAbortError(error)) throw error;
        throw slotError(slot, error);
      }
    }
    return { id, payload: toVehiclePayload(draft.form), alreadyPublished: false };
  }

  async function saveWebPhoto(slot: VehiclePhotoSlot, photo: VehiclePhotoFile, signal: AbortSignal) {
    const { id, alreadyPublished } = await syncDraft(signal);
    if (alreadyPublished) throw new Error('Техника уже отправлена на проверку');
    const upload = await uploadVehiclePhoto(id, slot, photo, signal);
    const current = draftRef.current;
    if (current?.server) {
      const files = await getVehiclePhotos(id, signal);
      const server = { ...current.server, photoIds: getVehiclePhotoIds(files) };
      persist({ ...current, server });
      serverRef.current = server;
    }
    setPhotos((previous) => ({ ...previous, [slot]: { id: upload.upload_id, localUri: photo.uri } }));
  }

  function saveAsNew() {
    const current = draftRef.current;
    if (!current) return;
    const photos = Object.fromEntries(Object.entries(current.photos).map(([slot, photo]) => [
      slot, { ...photo, uploaded: false, uploadId: undefined, replacesUpload: undefined } satisfies DraftPhoto,
    ]));
    const updated = persist({ ...current, server: undefined, creationUnconfirmed: false,
      publishAttempted: false, fieldUpdate: undefined, photos });
    serverRef.current = undefined;
    setVehicle(null);
    setPhotos(showPhotos(undefined, updated));
    setConflict(false);
  }

  function clearDraft() {
    const draft = draftRef.current;
    if (draft) completeVehicleDraft(draft);
    draftRef.current = null;
    setLocalDraft(null);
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
    vehicle, form, types, photos, replacement, localDraft, loading, loadError, saveError, conflict,
    getPreviewUrl, retry, changeForm, addDraftPhoto, saveWebPhoto, saveLocally,
    syncDraft, saveAsNew, allowNewServerDraft, markPublishing, clearDraft, requireCurrentAccount, checkSession,
    async refreshReplacement(id: string, localPreview?: LocalPhoto) {
      setReplacement(await loadPhotoReplacement(id, undefined, localPreview));
    },
  };
}
