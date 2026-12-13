import type { ReactNode } from "react";

/** The top of the page: the menu button on a narrow window, the title, its own buttons, the avatar. */
export function Header({
  menu,
  title,
  detail,
  children,
  account,
}: {
  menu: ReactNode;
  title: string;
  detail?: string;
  children?: ReactNode;
  account: ReactNode;
}) {
  return (
    <header className="flex h-11 flex-none items-center gap-2 border-b px-3">
      {menu}
      <h1 className="min-w-0 truncate text-sm font-semibold">{title}</h1>
      {detail && (
        <span className="hidden flex-none text-xs text-muted-foreground sm:inline">
          {detail}
        </span>
      )}
      <div className="ml-auto flex flex-none items-center gap-2">
        {children}
        {account}
      </div>
    </header>
  );
}
