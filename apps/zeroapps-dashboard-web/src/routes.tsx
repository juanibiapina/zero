import { Navigate, type RouteObject } from "react-router";
import {
  AppLayout,
  SignInPage,
  SignUpPage,
  type AccountNav,
  type NavItem,
} from "@zero/ui";
import { FolderOpen, Key, Shield } from "lucide-react";
import App from "./App";
import ProjectsPage from "./vault/pages/ProjectsPage";
import EnvironmentsPage from "./vault/pages/EnvironmentsPage";
import SecretsPage from "./vault/pages/SecretsPage";
import KeysPage from "./account/pages/KeysPage";

const brand = { name: "Zero", icon: Shield, to: "/vault/projects" };

const vaultNav: NavItem[] = [
  { to: "/vault/projects", label: "Projects", icon: FolderOpen },
];

/** Shown on every shell: keys belong to the organization, not to a Vault project. */
const accountNav: AccountNav = {
  items: [{ to: "/keys", label: "API keys", icon: Key }],
};

export const routes: RouteObject[] = [
  {
    path: "/",
    element: <App />,
    children: [
      { index: true, element: <Navigate to="/vault/projects" replace /> },
      {
        path: "vault",
        element: <AppLayout brand={brand} navItems={vaultNav} accountNav={accountNav} afterOrgUrl="/vault/projects" />,
        children: [
          { index: true, element: <Navigate to="projects" replace /> },
          { path: "projects", element: <ProjectsPage /> },
          { path: "projects/:project", element: <EnvironmentsPage /> },
          { path: "projects/:project/:env", element: <SecretsPage /> },
        ],
      },
      {
        path: "keys",
        element: <AppLayout brand={brand} navItems={vaultNav} accountNav={accountNav} afterOrgUrl="/keys" />,
        children: [{ index: true, element: <KeysPage /> }],
      },
      // Keys used to live in Vault. This sits at the root rather than inside
      // the Vault shell, which only renders its outlet once Clerk has loaded
      // an active organization: nested, the redirect would never mount for a
      // user without one.
      { path: "vault/keys", element: <Navigate to="/keys" replace /> },
      { path: "sign-in/*", element: <SignInPage fallbackRedirectUrl="/vault/projects" forceRedirectUrl={`${window.location.origin}/vault/projects`} /> },
      { path: "sign-up/*", element: <SignUpPage fallbackRedirectUrl="/vault/projects" forceRedirectUrl={`${window.location.origin}/vault/projects`} /> },
    ],
  },
];
