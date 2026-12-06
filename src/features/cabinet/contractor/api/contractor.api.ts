import {
  ApiError,
  apiRequest,
} from '../../../../shared/api/http';

import {
  getVehicleTypeLabel,
  type ContractorCompletedOrder,
  type ContractorOrder,
  type ContractorOrderResponse,
  type ContractorRating,
  type ContractorResponseEntry,
  type ContractorVehicle,
  type CreateContractorVehicleRequest,
  type OrderCustomerContact,
  type VehicleType,
  type VehicleTypeOption,
  type VehiclePublishValidation,
} from '../model/contractor.types';

export {
  getVehiclePhotoChanges,
  getVehiclePhotoChangeURL,
  getVehiclePhotos,
  getVehiclePhotoURL,
  submitVehiclePhotoChanges,
  uploadVehiclePhoto,
  withdrawVehiclePhotoChanges,
} from './vehicle-photos.api';

interface VehicleTypeApiItem {
  id: string;
  name: string;
  description: string;
}

interface VehicleTypesApiResponse {
  items: VehicleTypeApiItem[];
}

interface OrderListResponse {
  items: ContractorOrder[];
  has_more: boolean;
  next_cursor?: string;
}

interface ResponseList {
  items: ContractorOrderResponse[];
}

interface CompletedOrderList {
  items: ContractorCompletedOrder[];
  has_more: boolean;
  next_cursor?: string;
}

export async function getVehicleTypes(signal?: AbortSignal): Promise<
  VehicleTypeOption[]
> {
  const response =
    await apiRequest<VehicleTypesApiResponse>(
      '/vehicle-types',
      {
        method: 'GET',
        signal,
      }
    );

  return response.items.map(({ id }) => ({
    value: id as VehicleType,
    label: getVehicleTypeLabel(id),
  }));
}

type VehicleResponse = Omit<ContractorVehicle, 'properties'> & {
  properties?: ContractorVehicle['properties'] | null;
};

function normalizeVehicle(vehicle: VehicleResponse): ContractorVehicle {
  return { ...vehicle, properties: vehicle.properties ?? {} };
}

function vehiclePath(vehicleId: string) {
  return `/vehicles/${encodeURIComponent(vehicleId)}`;
}

export async function getContractorVehicles(signal?: AbortSignal) {
  const vehicles = await apiRequest<VehicleResponse[]>('/vehicles', { method: 'GET', signal });
  return vehicles.map(normalizeVehicle);
}

export async function getContractorVehicle(vehicleId: string, signal?: AbortSignal) {
  return normalizeVehicle(await apiRequest<VehicleResponse>(vehiclePath(vehicleId), { method: 'GET', signal }));
}

export async function createContractorVehicle(
  payload: CreateContractorVehicleRequest,
  signal?: AbortSignal,
) {
  return normalizeVehicle(await apiRequest<VehicleResponse>('/vehicles', {
    method: 'POST', body: payload, signal, retryOnUnauthorized: false,
  }));
}

export async function updateContractorVehicle(
  vehicleId: string,
  payload: CreateContractorVehicleRequest,
  signal?: AbortSignal,
) {
  return normalizeVehicle(await apiRequest<VehicleResponse>(vehiclePath(vehicleId), {
    method: 'PUT', body: payload, signal,
  }));
}

export async function publishContractorVehicle(
  payload: CreateContractorVehicleRequest & { vehicle_id?: string },
  signal?: AbortSignal,
) {
  return normalizeVehicle(await apiRequest<VehicleResponse>('/vehicles/publish', {
    method: 'POST', body: payload, signal,
  }));
}

export function readVehiclePublishValidation(error: unknown): VehiclePublishValidation | null {
  if (!(error instanceof ApiError) || error.status !== 400 || !error.details || typeof error.details !== 'object') {
    return null;
  }
  const { vehicle_id, errors } = error.details as Partial<VehiclePublishValidation>;
  if (typeof vehicle_id !== 'string' || !Array.isArray(errors) ||
    !errors.every((entry) => entry && typeof entry.field === 'string' && typeof entry.message === 'string')) {
    return null;
  }
  return { vehicle_id, errors };
}

export async function unpublishContractorVehicle(vehicleId: string, signal?: AbortSignal) {
  return normalizeVehicle(await apiRequest<VehicleResponse>(`${vehiclePath(vehicleId)}/unpublish`, { method: 'POST', signal }));
}

export function deleteContractorVehicle(vehicleId: string, signal?: AbortSignal) {
  return apiRequest<void>(vehiclePath(vehicleId), { method: 'DELETE', signal });
}

export async function getAllAvailableOrders(
  equipmentTypes: readonly VehicleType[]
): Promise<ContractorOrder[]> {
  const orders: ContractorOrder[] = [];
  let cursor: string | undefined;

  do {
    const params =
      new URLSearchParams();

    params.set('limit', '100');

    if (equipmentTypes.length > 0) {
      params.set(
        'equipment_type',
        equipmentTypes.join(',')
      );
    }

    if (cursor) {
      params.set('cursor', cursor);
    }

    const page =
      await apiRequest<OrderListResponse>(
        `/orders?${params.toString()}`,
        {
          method: 'GET',
        }
      );

    orders.push(...page.items);

    if (!page.has_more) {
      cursor = undefined;
      continue;
    }

    if (!page.next_cursor) {
      throw new Error(
        'Сервер не вернул курсор следующей страницы заявок'
      );
    }

    cursor = page.next_cursor;
  } while (cursor);

  return orders;
}

export async function getContractorResponses() {
  const response =
    await apiRequest<ResponseList>(
      '/responses',
      {
        method: 'GET',
      }
    );

  return response.items;
}

export function getOrder(
  orderId: string
) {
  return apiRequest<ContractorOrder>(
    `/orders/${encodeURIComponent(
      orderId
    )}`,
    {
      method: 'GET',
    }
  );
}

export async function getContractorResponseEntries(
  responses: readonly ContractorOrderResponse[]
): Promise<ContractorResponseEntry[]> {
  const orderIds = [
    ...new Set(
      responses.map(
        ({ order_id }) => order_id
      )
    ),
  ];

  const orders = await Promise.all(
    orderIds.map(async (orderId) => {
      try {
        return await getOrder(orderId);
      } catch (error) {
        if (
          error instanceof ApiError &&
          error.status === 404
        ) {
          return null;
        }

        throw error;
      }
    })
  );

  const orderById = new Map(
    orders
      .filter(
        (
          order
        ): order is ContractorOrder =>
          order !== null
      )
      .map((order) => [
        order.id,
        order,
      ])
  );

  return responses.flatMap(
    (response) => {
      const order =
        orderById.get(
          response.order_id
        );

      return order
        ? [
            {
              order,
              response,
            },
          ]
        : [];
    }
  );
}

export function createOrderResponse(
  orderId: string,
  vehicleId: string
) {
  return apiRequest<ContractorOrderResponse>(
    `/orders/${encodeURIComponent(
      orderId
    )}/responses`,
    {
      method: 'POST',
      body: {
        vehicle_id: vehicleId,
      },
    }
  );
}

export function deleteOrderResponse(
  orderId: string,
  responseId: string
) {
  return apiRequest<void>(
    `/orders/${encodeURIComponent(
      orderId
    )}/responses/${encodeURIComponent(
      responseId
    )}`,
    {
      method: 'DELETE',
    }
  );
}

export function skipOrder(
  orderId: string
) {
  return apiRequest<void>(
    `/orders/${encodeURIComponent(
      orderId
    )}/skip`,
    {
      method: 'POST',
    }
  );
}

export function getOrderCustomerContact(
  orderId: string
) {
  return apiRequest<OrderCustomerContact>(
    `/orders/${encodeURIComponent(
      orderId
    )}/contacts`,
    {
      method: 'GET',
    }
  );
}

export function getContractorRating(
  contractorId: string
) {
  return apiRequest<ContractorRating>(
    `/contractors/${encodeURIComponent(
      contractorId
    )}/rating`,
    {
      method: 'GET',
    }
  );
}

export async function getContractorOrders(
  contractorId: string
): Promise<ContractorCompletedOrder[]> {
  const result:
    ContractorCompletedOrder[] = [];

  let cursor: string | undefined;

  do {
    const params =
      new URLSearchParams();

    params.set('limit', '100');

    if (cursor) {
      params.set('cursor', cursor);
    }

    const page =
      await apiRequest<CompletedOrderList>(
        `/contractors/${encodeURIComponent(
          contractorId
        )}/orders?${params.toString()}`,
        {
          method: 'GET',
        }
      );

    result.push(...page.items);

    cursor = page.has_more
      ? page.next_cursor
      : undefined;

    if (
      page.has_more &&
      !cursor
    ) {
      throw new Error(
        'Сервер не вернул cursor следующей страницы'
      );
    }
  } while (cursor);

  return result;
}

export function releaseOrderAssignment(
  orderId: string
) {
  return apiRequest<ContractorOrder>(
    `/orders/${encodeURIComponent(
      orderId
    )}/unassign`,
    {
      method: 'PATCH',
    }
  );
}
