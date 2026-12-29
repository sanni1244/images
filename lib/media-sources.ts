export type MediaSource = { db: string; collection: string; fields: readonly string[]; fixedId?: string };

export const PROJECT_MEDIA_FIELDS = ["mediaUrl", "coverArtUrl"] as const;
export const PROFILE_MEDIA_FIELDS = ["portraitImage"] as const;
export const PROFILE_ID = "main_ai_profile";

export const MEDIA_SOURCES: Record<string, MediaSource> = {
  p: { db: "portfolioData", collection: "ai_projects", fields: PROJECT_MEDIA_FIELDS },
  profile: { db: "portfolioData", collection: "ai_profile", fields: PROFILE_MEDIA_FIELDS, fixedId: PROFILE_ID },
};
