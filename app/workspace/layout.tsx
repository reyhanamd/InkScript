import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Assignment Workspace',
  description:
    'Upload assignment questions, generate AI answers, customize realistic handwriting & paper textures, and export print-ready PDFs.',
};

export default function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
