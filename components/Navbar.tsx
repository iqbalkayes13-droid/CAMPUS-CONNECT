import { getCurrentUser } from "@/lib/auth/session";
import NavbarClient, { type NavLinkItem } from "./NavbarClient";

export default async function Navbar() {
  const user = await getCurrentUser();

  const links: NavLinkItem[] = [
    { href: "/", label: "Home" },
    { href: "/events", label: "Events" },
  ];

  if (user) {
    links.push({ href: "/departments", label: "Departments" });
    if (user.role === "ORGANIZER" || user.role === "ADMIN") {
      links.push({ href: "/my-events", label: "My Events" });
    }
    if (user.role === "ADMIN") {
      links.push({ href: "/admin", label: "Admin" });
    }
    links.push({ href: "/profile", label: "Profile" });
  } else {
    links.push({ href: "/login", label: "Log in" });
    links.push({ href: "/signup", label: "Sign up" });
  }

  return <NavbarClient links={links} userLabel={user ? user.name : null} />;
}
