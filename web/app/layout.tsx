import "./globals.css";
import "./desk.css";
import "../components/tools.css";
export const metadata = {
  title: "FlowDesk AI • Destek merkezi",
  description: "Müşteri taleplerini kaynak destekli yanıtlarla yönetin.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
