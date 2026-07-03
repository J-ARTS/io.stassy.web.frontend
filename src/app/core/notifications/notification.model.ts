export interface AppNotification {
    id: string;
    type: 'rejection' | 'info';
    title: string;
    body: string;
    createdAt: string;
    read: boolean;
    data?: {
        translationId?: string;
        sourceText?: string;
        rejectionReason?: string;
        targetLang?: string;
    };
}
