/**
 * Generic API response envelope.
 * Backend responses may wrap data in this structure.
 */
export interface ApiResponse<T> {
    data: T;
    meta?: {
        page?: number;
        perPage?: number;
        total?: number;
    };
}

/**
 * Structured API error returned by the backend.
 */
export interface ApiError {
    code: string;
    message: string;
    details?: Record<string, string[]>;
    statusCode?: number;
}

/**
 * Discriminated union for service-layer results.
 * Allows callers to handle success/failure without exceptions.
 */
export type ServiceResult<T> =
    | { success: true; data: T }
    | { success: false; error: ApiError };
