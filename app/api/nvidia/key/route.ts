import { NextResponse } from 'next/server';

export async function GET() {
  const configured = Boolean(
    process.env.NVIDIA_API_KEY && process.env.NVIDIA_API_KEY.trim().length > 0
  );
  return NextResponse.json({ configured });
}
