export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        {/* Add global UI like a main navbar or footer here */}
        {children}
      </body>
    </html>
  );
}
