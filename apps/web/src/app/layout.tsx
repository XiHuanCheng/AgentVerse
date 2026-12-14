import type { Metadata } from "next";
import "./globals.css";
import "./data-tasks/agentverse/workbench.css";
import "./data-tasks/agentverse/resources.css";
import "@copilotkit/react-core/v2/styles.css";
import "./data-tasks/agentverse/chat-theme.css";

export const metadata: Metadata = {
  title: {
    default: "AgentVerse",
    template: "%s · AgentVerse",
  },
  description: "AgentVerse · Enterprise AI workspace",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
