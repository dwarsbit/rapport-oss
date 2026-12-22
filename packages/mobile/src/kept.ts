import type { Account } from "@scholarkit/editor/lib/account";
import type { PhoneProject } from "./PhoneApp";

/**
 * The account and its projects as the server last gave them, kept on the phone so the app opens
 * without a connection. Each app has its own storage, and signing out clears it.
 */
const ACCOUNT = "scholarkit.phone.account";
const PROJECTS = "scholarkit.phone.projects";

function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Without it, the app needs a connection to start.
  }
}

export const keptAccount = () => {
  const account = read<Account>(ACCOUNT);
  return typeof account?.id === "string" ? account : null;
};
export const keepAccount = (account: Account) => write(ACCOUNT, account);

export const keptProjects = () => {
  const projects = read<PhoneProject[]>(PROJECTS);
  return Array.isArray(projects) ? projects : null;
};
export const keepProjects = (projects: PhoneProject[]) => write(PROJECTS, projects);

/** The sign-in ended: the next account isn't shown this one's name or projects. */
export function forgetAccount() {
  try {
    localStorage.removeItem(ACCOUNT);
    localStorage.removeItem(PROJECTS);
  } catch {
    // Storage is off: nothing was kept there.
  }
}
