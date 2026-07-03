interface LlmEnvironmentConfig {
    /** Default model name (user preference, non-sensitive) */
    model: string;
}

interface Environment {
    production: boolean;
    apiUrl: string;
    authUrl: string;
    llm?: LlmEnvironmentConfig;
}

export const environment: Environment = {
    production: true,
    apiUrl: 'https://api.stassy.io/v1',
    authUrl: 'https://api.stassy.io/v1',
    llm: {
        model: 'mistral-large-latest',
    },
};
