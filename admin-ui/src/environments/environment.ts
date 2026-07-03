export interface Environment {
    production: boolean;
    apiUrl: string;
    authUrl: string;
}

export const environment: Environment = {
    production: false,
    apiUrl: '/v1',
    authUrl: '/v1',
};
