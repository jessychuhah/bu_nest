import "./globals.css";

export const metadata = {
  title: "BU Nest | Find your student hostel",
  description:
    "Discover verified student hostels around Busitema University. Compare rooms, book for the semester, and connect with students.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
