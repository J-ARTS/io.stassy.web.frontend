// ============================================================================
// User Model — Shared user interface for admin app
// ============================================================================

export interface User {
    id: string;
    name: string;
    email: string;
    initials: string;
    avatarUrl?: string;
    createdAt: string;
}
