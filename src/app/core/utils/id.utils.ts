let counter = 0;

export function generateTempId(prefix: string): string {
    return `temp-${prefix}-${Date.now()}-${++counter}`;
}
