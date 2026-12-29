/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { unstable_cache, revalidateTag } from 'next/cache';
import { mediaStages, withMediaLinks, withoutMediaLinks } from '@/lib/media';
import { PROFILE_ID, PROFILE_MEDIA_FIELDS } from '@/lib/media-sources';

async function getDb() {
  const client = await clientPromise;
  return client.db('portfolioData'); 
}

// Cached profile without the stored media bytes; saving below clears it.
const getProfile = unstable_cache(
  async () => {
    const db = await getDb();
    const [profile] = await db
      .collection('ai_profile')
      .aggregate([{ $match: { _id: PROFILE_ID as any } }, ...mediaStages(PROFILE_MEDIA_FIELDS)])
      .toArray();
    return profile ? withMediaLinks(profile, 'profile', PROFILE_ID, PROFILE_MEDIA_FIELDS) : null;
  },
  ['profile'],
  { tags: ['profile'], revalidate: 3600 }
);

export async function GET() {
  try {
    const profile = await getProfile();
    return NextResponse.json(profile ?? {}, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=60' },
    });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch profile' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const profileData = await request.json();
    const db = await getDb();
    
    await db.collection('ai_profile').updateOne(
      { _id: "main_ai_profile" as any },
      { $set: withoutMediaLinks(profileData, PROFILE_MEDIA_FIELDS) },
      { upsert: true }
    );
    revalidateTag('profile');
    
    return NextResponse.json({ message: 'Profile saved successfully' });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to save profile' }, { status: 500 });
  }
}