import { NextResponse } from 'next/server';
import { listSupportedModels } from '@/lib/nvidia-service';

export async function GET() {
  return NextResponse.json({ models: listSupportedModels() });
}
