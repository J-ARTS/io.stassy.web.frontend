export interface LlmEnvironmentConfig {
    /** Default model name (user preference, non-sensitive) */
    model: string;
}

export interface Environment {
    production: boolean;
    apiUrl: string;
    authUrl: string;
    llm?: LlmEnvironmentConfig;
}

export const environment: Environment = {
    production: false,
    apiUrl: '/v1',
    authUrl: '/v1',
    llm: {
        model: 'mistral-large-latest',
    },
};
