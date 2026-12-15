import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/app/api/auth/[...nextauth]/route';
import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

// The JWT already carries the user's id (see the jwt/session callbacks), so
// use it directly and skip a database round trip. Fall back to an email
// lookup only for sessions issued before the id was added to the token.
async function getUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const user = session?.user as { id?: string; email?: string | null } | undefined;
  if (!user) return null;
  if (user.id) return user.id;
  if (!user.email) return null;
  const dbUser = await prisma.user.findUnique({
    where: { email: user.email },
    select: { id: true },
  });
  return dbUser?.id ?? null;
}

export async function GET() {
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const savedTrials = await prisma.userSavedTrial.findMany({
    where: { userId },
    orderBy: { savedAt: 'desc' },
    select: { nctId: true, trialData: true, savedAt: true, notes: true },
  });
  return NextResponse.json(savedTrials);
}

export async function POST(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { nctId, trialData } = await request.json();
  if (!nctId || !trialData) {
    return NextResponse.json({ error: 'nctId and trialData are required' }, { status: 400 });
  }

  // upsert: saving the same trial twice must not fail on the unique constraint
  const saved = await prisma.userSavedTrial.upsert({
    where: { userId_nctId: { userId, nctId } },
    create: { userId, nctId, trialData, savedAt: new Date() },
    update: {},
  });
  return NextResponse.json(saved, { status: 201 });
}

export async function DELETE(request: NextRequest) {
  const userId = await getUserId();
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const nctId = new URL(request.url).searchParams.get('nctId');
  if (!nctId) {
    return NextResponse.json({ error: 'nctId is required' }, { status: 400 });
  }
  await prisma.userSavedTrial.deleteMany({ where: { userId, nctId } });
  return NextResponse.json({ success: true });
}
