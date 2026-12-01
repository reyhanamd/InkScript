import { NextRequest, NextResponse } from 'next/server';
import { getStoredNvidiaKey } from '@/lib/session-crypto';
import { testNvidiaConnection } from '@/lib/nvidia-service';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const modelId = typeof body?.model === 'string' ? body.model : '';
    const candidateKey =
      (typeof body?.apiKey === 'string' && body.apiKey.trim()) ||
      process.env.NVIDIA_API_KEY?.trim() ||
      (await getStoredNvidiaKey());

    if (!candidateKey) {
      return NextResponse.json(
        {
          ok: false,
          message:
            'No API key configured on the server. Add your key to the .env file.',
        },
        { status: 400 }
      );
    }

    const result = await testNvidiaConnection(candidateKey, modelId);
    const cleanMessage = result.message.replace(/\bNVIDIA\s*/gi, 'AI ').trim();
    return NextResponse.json(
      { ...result, message: cleanMessage },
      { status: result.ok ? 200 : 400 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, message: 'Failed to test connection.' },
      { status: 500 }
    );
  }
}
