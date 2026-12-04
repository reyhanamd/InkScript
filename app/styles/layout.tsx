import type { Metadata } from 'next';
import { HANDWRITING_TEMPLATES, PAPER_TEMPLATES } from '@/lib/templates';

export const metadata: Metadata = {
  title: 'Handwriting Styles Library',
  description:
    `Preview ${HANDWRITING_TEMPLATES.length} realistic handwriting styles across ${PAPER_TEMPLATES.length} notebook paper templates with live ink customization.`,
};

export default function StylesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
