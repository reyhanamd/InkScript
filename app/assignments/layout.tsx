import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Assignments',
  description: 'Review, duplicate, rename, and resume your saved handwritten assignments.',
};

export default function AssignmentsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
