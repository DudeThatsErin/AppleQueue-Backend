import './dashboard.css';

export const metadata = {
  title: 'Apple Queue dashboard',
  description: 'Add captures and inspect pending Apple Queue items.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
