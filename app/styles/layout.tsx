import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Handwriting Styles Library',
  description:
    'Preview 25 realistic handwriting styles across 23 notebook paper templates with live ink customization.',
};

export default function StylesLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
