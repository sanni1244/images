import { NextResponse } from 'next/server';
import clientPromise from '@/lib/mongodb';
import { ObjectId } from 'mongodb';
import { unstable_cache, revalidateTag } from 'next/cache';
import { mediaStages, withMediaLinks, withoutMediaLinks } from '@/lib/media';
import { PROJECT_MEDIA_FIELDS } from '@/lib/media-sources';

async function getDb() {
  const client = await clientPromise;
  return client.db('portfolioData'); 
}

// Cached list without the stored media bytes; writes below clear it.
const getProjects = unstable_cache(
  async () => {
    const db = await getDb();
    const projects = await db
      .collection('ai_projects')
      .aggregate([...mediaStages(PROJECT_MEDIA_FIELDS)])
      .toArray();
    return projects.map((p) => {
      const id = p._id.toString();
      return withMediaLinks({ ...p, id, _id: undefined }, 'p', id, PROJECT_MEDIA_FIELDS);
    });
  },
  ['projects-list'],
  { tags: ['projects'], revalidate: 3600 }
);

export async function GET() {
  try {
    const formattedProjects = await getProjects();
    return NextResponse.json(formattedProjects, {
      headers: { 'Cache-Control': 'public, max-age=0, s-maxage=10, stale-while-revalidate=60' },
    });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to fetch projects' }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const newProject = await request.json();
    const db = await getDb();
    const result = await db.collection('ai_projects').insertOne(newProject);
    revalidateTag('projects');
    return NextResponse.json({ message: 'Project saved', project: { ...newProject, id: result.insertedId.toString() } });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to save project' }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { id, ...updateData } = await request.json();
    const db = await getDb();
    
    await db.collection('ai_projects').updateOne(
      { _id: new ObjectId(id) },
      { $set: withoutMediaLinks(updateData, PROJECT_MEDIA_FIELDS) }
    );
    revalidateTag('projects');
    
    return NextResponse.json({ message: 'Project updated', project: { id, ...updateData } });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to update project' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { id } = await request.json();
    const db = await getDb();
    await db.collection('ai_projects').deleteOne({ _id: new ObjectId(id) });
    revalidateTag('projects');
    return NextResponse.json({ message: 'Project deleted' });
  } catch (error) {
    return NextResponse.json({ error: 'Failed to delete project' }, { status: 500 });
  }
}