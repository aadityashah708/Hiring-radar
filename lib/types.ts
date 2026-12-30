export interface RawPost { source: string; postId: string; postUrl: string; author: string; text: string; postedAt: string | null }
export class SourceUnavailable extends Error {}
