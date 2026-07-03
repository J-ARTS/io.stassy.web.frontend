// ============================================
// Auth Data Models
// ============================================

export interface User {
    id: string;
    name: string;
    email: string;
    initials: string;
    avatarUrl?: string;
    createdAt: string;
}

export interface AuthState {
    user: User | null;
    isAuthenticated: boolean;
    isLoading: boolean;
}

/** Login response — tokens are in httpOnly cookies, not in the body */
export interface LoginResponse {
    user: User;
    workspaces?: UserWorkspace[];
}

export interface UserWorkspace {
    id: string;
    name: string;
    slug: string;
    role: 'owner' | 'admin' | 'member';
}

/** Refresh response — tokens are in httpOnly cookies */
export interface RefreshResponse {
    refreshed: boolean;
}
