import { useEffect } from "react";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router";
import { ClerkProvider, SignIn, useAuth } from "@clerk/react";
import { Toaster } from "@/components/Toaster";
import { ToastLifecycle } from "@/components/toast-lifecycle";
import { CenteredPage } from "@/components/CenteredPage";
import { Loading } from "@/components/Loading";
import { SideNav } from "@/components/SideNav";
import { createWebTimezoneSync } from "./lib/timezone-sync";
import { TodoDataProvider } from "./lib/todo-data";
import { SettingsPage } from "./pages/SettingsPage";
import { HomePage } from "./pages/HomePage";
import { UpcomingPage } from "./pages/UpcomingPage";
import { MedicinesPage } from "./pages/MedicinesPage";
import { ProjectsPage } from "./pages/ProjectsPage";
import { ProjectDetailPage } from "./pages/ProjectDetailPage";
import { WaitingPage } from "./pages/WaitingPage";
import { ShoppingPage } from "./pages/ShoppingPage";

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
if (!PUBLISHABLE_KEY) throw new Error("VITE_CLERK_PUBLISHABLE_KEY is missing: start the app with `pnpm dev`, which loads it from ZeroVault");

function TodoShell() {
  const { isSignedIn, userId } = useAuth();
  useEffect(() => {
    if (!isSignedIn) return;
    let cancelled = false;
    void fetch("/api/user-settings").then(async (response) => {
      if (!response.ok) return;
      const settings = await response.json() as { timezone: string | null };
      if (!cancelled) await createWebTimezoneSync().onColdStart(settings.timezone);
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [isSignedIn, userId]);
  return <>
    <SideNav />
    <div className="pb-16 md:pb-0 md:pl-56"><Outlet /></div>
    <ToastLifecycle />
    <Toaster />
  </>;
}

function AccountArea() {
  const { isSignedIn } = useAuth();
  return isSignedIn ? <Outlet /> : <CenteredPage><SignIn forceRedirectUrl="/settings" /></CenteredPage>;
}

function AppRoutes() {
  const { isLoaded } = useAuth();
  if (!isLoaded) return <Loading />;
  return <TodoDataProvider><Routes>
    <Route element={<TodoShell />}>
      <Route index element={<Navigate to="/home" replace />} />
      <Route path="home" element={<HomePage />} />
      <Route path="upcoming" element={<UpcomingPage />} />
      <Route path="medicines" element={<MedicinesPage />} />
      <Route path="medicines/:id" element={<MedicinesPage />} />
      <Route path="projects" element={<ProjectsPage />} />
      <Route path="projects/:id" element={<ProjectDetailPage />} />
      <Route path="waiting" element={<WaitingPage />} />
      <Route path="shopping" element={<ShoppingPage />} />
      <Route path="sign-in/*" element={<CenteredPage><SignIn forceRedirectUrl="/home" /></CenteredPage>} />
      <Route element={<AccountArea />}>
        <Route path="settings" element={<SettingsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Route>
  </Routes></TodoDataProvider>;
}

export default function App() {
  return <ClerkProvider publishableKey={PUBLISHABLE_KEY}><BrowserRouter><AppRoutes /></BrowserRouter></ClerkProvider>;
}
