
"use client";

import { ReactNode } from "react";
import { usePathname } from "next/navigation";
import SidebarSIAP from "../components/SidebarSIAP";

export default function SiantarLayout({
  children,
}: {
  children: ReactNode;
}) {
  const pathname = usePathname();

  const hideSidebar = pathname === "/siantar/tiket";

  return (
    <div className="min-h-screen bg-slate-100">

      {!hideSidebar && <SidebarSIAP />}

      <main
        className={
          hideSidebar
            ? "min-h-screen"
          : "min-h-screen ml-0 pt-20 md:ml-72 md:pt-0"
        }
      >
        {children}
      </main>

    </div>
  );
}
