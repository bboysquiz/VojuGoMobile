import { useEffect } from 'react';
import { AppState } from 'react-native';
import { getAuthGeneration } from '../../../../shared/api/auth-token-storage';
import { ApiError, isAbortError } from '../../../../shared/api/http';
import {
  isVehicleDraftBusy, requireVehicleDraftAccount, runVehicleDraftOperation, syncVehicleDraft,
} from './vehicle-draft-sync';
import {
  isVehicleDraftSynced, listVehicleDrafts, readVehicleDraft, subscribeToVehicleDrafts, type VehicleDraft,
} from './vehicle-drafts';

const SAVE_DELAY_MS = 750;
const RETRY_DELAY_MS = 2000;
const MAX_RETRY_DELAY_MS = 30000;
const SYNC_TIMEOUT_MS = 120000;

function needsSync(draft: VehicleDraft) {
  return !draft.creationUnconfirmed && !draft.conflict && !draft.publishAttempted && !isVehicleDraftSynced(draft);
}

function isTemporaryFailure(error: unknown) {
  return isAbortError(error) || error instanceof TypeError ||
    (error instanceof ApiError && (
      error.code === 'NETWORK_ERROR' || error.status === 408 || error.status === 429 || error.status >= 500 ||
      (error.status === 409 && 'photoSlot' in error)
    ));
}

export function useVehicleDraftSync(accountId: string | undefined, connected: boolean, onConnected: () => void) {
  useEffect(() => {
    if (!accountId || !connected) return;

    const generation = getAuthGeneration();
    const rejected = new Map<string, number>();
    let active = AppState.currentState === 'active' || AppState.currentState == null;
    let disposed = false;
    let running = false;
    let queued = false;
    let retryDelay = RETRY_DELAY_MS;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let request: AbortController | undefined;

    function schedule(delay: number) {
      if (disposed || !active) return;
      if (running) {
        queued = true;
        return;
      }
      clearTimeout(timer);
      timer = setTimeout(() => void synchronize(), delay);
    }

    async function synchronize() {
      if (!accountId || disposed || !active || getAuthGeneration() !== generation) return;
      running = true;
      queued = false;
      let shouldRetry = false;
      let retryAfter = 0;
      let verified = false;
      try {
        for (const draft of listVehicleDrafts(accountId)) {
          if (disposed || !active || getAuthGeneration() !== generation) break;
          if (!needsSync(draft) || rejected.get(draft.id) === draft.updatedAt) continue;
          if (isVehicleDraftBusy(draft.id)) {
            shouldRetry = true;
            continue;
          }

          const controller = new AbortController();
          request = controller;
          const timeout = setTimeout(() => controller.abort(), SYNC_TIMEOUT_MS);
          try {
            await runVehicleDraftOperation(draft, async () => {
              const current = readVehicleDraft(accountId, draft.id);
              if (!current || !needsSync(current)) return;
              if (!verified) {
                await requireVehicleDraftAccount(accountId, generation, controller.signal);
                verified = true;
                if (!disposed) onConnected();
              }
              await syncVehicleDraft(current, controller.signal, generation);
            });
          } catch (error) {
            if (disposed || getAuthGeneration() !== generation) break;
            if (isTemporaryFailure(error)) {
              shouldRetry = true;
              if (error instanceof ApiError && error.retryAfterSeconds !== undefined) {
                retryAfter = Math.max(retryAfter, error.retryAfterSeconds * 1000);
              }
            } else {
              rejected.set(draft.id, draft.updatedAt);
            }
            if (!verified) break;
          } finally {
            clearTimeout(timeout);
            request = undefined;
          }
        }
      } catch {
        // The next app activation or local change can retry reading the device storage.
      } finally {
        running = false;
        if (shouldRetry) {
          schedule(Math.max(retryDelay, retryAfter));
          retryDelay = Math.min(retryDelay * 2, MAX_RETRY_DELAY_MS);
        } else {
          retryDelay = RETRY_DELAY_MS;
          if (queued) schedule(SAVE_DELAY_MS);
        }
      }
    }

    const unsubscribe = subscribeToVehicleDrafts((change) => {
      if (change.accountId === accountId && change.source === 'local') {
        rejected.delete(change.id);
        schedule(SAVE_DELAY_MS);
      }
    });
    const subscription = AppState.addEventListener('change', (state) => {
      active = state === 'active';
      if (active) {
        rejected.clear();
        schedule(0);
      } else {
        clearTimeout(timer);
      }
    });
    schedule(0);
    return () => {
      disposed = true;
      clearTimeout(timer);
      request?.abort();
      unsubscribe();
      subscription.remove();
    };
  }, [accountId, connected, onConnected]);
}
