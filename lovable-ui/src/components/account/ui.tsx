import { accountInitial } from "@/lib/account-photo";
import { AccountAvatar } from "@/components/account-avatar";
import { AdminShell } from "@/components/admin-shell";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  createContext,
  useContext,
  useEffect,
  useCallback,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import {
  ArrowUpRight,
  ChevronDown,
  CircleAlert,
  CircleHelp,
  Eye,
  EyeOff,
  Heart,
  LogOut,
  Menu,
  MessageSquarePlus,
  MessagesSquare,
  Search,
  Settings,
  X,
} from "lucide-react";
import { AnnouncementTicker } from "@/components/beta-announcements";
import { useBetaFeatures } from "@/lib/beta-features";
import { homepageSections, siteFeatures } from "@/lib/site-visibility";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { api, describeFailure, type Catalogue, type User } from "@/lib/api";
import { TeacherSearchBar } from "@/components/teacher-search-bar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { readAccountHint, type AccountHint } from "@/lib/account-hint";
import {
  accountModeOf,
  useModeSync,
  useSignOutEverywhere,
  useSwitchMode,
} from "@/lib/account-mode";
import { accountSessionKey } from "@/lib/session";
import { signInHere } from "@/lib/sign-in";
import { useTeachingPresence } from "@/lib/teaching-presence";
import { AccountModeButtons, AccountModeMenu } from "@/components/account-mode-switch";
import { WorkspaceNavigation } from "@/components/workspace-navigation";
import { TutorWorkspaceNavigation } from "@/components/tutor-workspace-navigation";
const AccountReady = createContext(false);

export function BrandWordmark({ className = "" }: { className?: string }) {
  return (
    <span className={`brand-wordmark ${className}`}>
      <span className="brand-tutor">Tutor</span>{" "}
      <span className="brand-marketplace">Marketplace</span>
      <span aria-hidden="true" className="brand-period">
        .
      </span>
    </span>
  );
}

function HeaderSearchDialog({
  onClose,
  returnFocus,
}: {
  onClose: () => void;
  returnFocus: () => void;
}) {
  const navigate = useNavigate();
  const [catalogue, setCatalogue] = useState<Catalogue>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const latest = useRef(0);
  const load = async () => {
    const attempt = ++latest.current;
    setLoading(true);
    setError(undefined);
    const result = await api.catalogue();
    if (attempt !== latest.current) return;
    if (result.ok) setCatalogue(result.data);
    else setError(describeFailure(result.error));
    setLoading(false);
  };
  useEffect(() => {
    void load();
    return () => {
      latest.current++;
    };
  }, []);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent
        className="header-search-dialog max-w-3xl rounded-2xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocus();
        }}
      >
        <DialogHeader>
          <DialogTitle>Find a teacher</DialogTitle>
          <DialogDescription>
            Choose your subject and class location, or learn online.
          </DialogDescription>
        </DialogHeader>
        {loading ? (
          <p role="status" className="py-6 text-sm text-muted-foreground">
            Loading subjects...
          </p>
        ) : error ? (
          <div role="alert" className="space-y-4">
            <p>{error}</p>
            <Button type="button" variant="outline" onClick={() => void load()}>
              Retry search options
            </Button>
          </div>
        ) : catalogue ? (
          <TeacherSearchBar
            catalogue={catalogue}
            onSearch={(filters) => {
              onClose();
              void navigate({ to: "/tutors", search: filters });
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export function SiteHeader({
  homepage = false,
  accountStyle = false,
}: {
  homepage?: boolean;
  accountStyle?: boolean;
}) {
  const [open, setOpen] = useState(false),
    [searchOpen, setSearchOpen] = useState(false),
    [scrolled, setScrolled] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null),
    searchButton = useRef<HTMLButtonElement | null>(null);
  const [mounted, setMounted] = useState(false);
  const [hint, setHint] = useState<AccountHint | null>(null);
  useEffect(() => {
    setMounted(true);
    setHint(readAccountHint());
  }, []);
  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 300);
    scroll();
    if (!homepage) return;
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [homepage]);
  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const resize = () => {
      if (window.innerWidth >= 1024) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        close();
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", escape);
    window.addEventListener("popstate", close);
    window.addEventListener("hashchange", close);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("keydown", escape);
      window.removeEventListener("popstate", close);
      window.removeEventListener("hashchange", close);
      window.removeEventListener("resize", resize);
    };
  }, [open]);
  const session = useQuery({
    queryKey: accountSessionKey,
    queryFn: api.me,
    enabled: mounted,
    retry: false,
    staleTime: 0,
  });
  const user = session.data?.ok ? session.data.data.user : null;
  const pending = !mounted || session.isPending;
  // ADR0024: while the session check loads, a signed-in browser draws from its hint, never from
  // the signed-out state.
  const mode = user ? accountModeOf(user) : pending ? hint?.mode : undefined;
  const teacherMode = mode === "teacher";
  const beta = useBetaFeatures();
  // Help explains the steps on the homepage; while those are hidden it opens Support instead.
  const helpHref = homepageSections.howItWorks ? "/#how-it-works" : "/support";
  // ADR0021 (owner's choice): "Become a Tutor" until the account has an ad online, then
  // "Teaching dashboard". Before publishing it opens /tutor, where a new Tutor chooses how
  // to create the ad and a started one continues it.
  // ADR0024: Teacher mode has no learner search or Saved Tutors; it shows the Tutor's ads instead.
  const showSearch = (!homepage || scrolled) && !teacherMode;
  // Each mode shows only its own links; teaching-only accounts have no learner pages.
  const learns = !user || user.roles.includes("LEARNER");
  const openSearch = (button: HTMLButtonElement) => {
    searchButton.current = button;
    setOpen(false);
    setSearchOpen(true);
  };
  const searchTrigger = (mobile: boolean) => (
    <button
      type="button"
      aria-label={
        mobile ? "Search for a teacher" : "What would you like to learn? Search for a teacher"
      }
      className={
        mobile
          ? "header-search-trigger header-search-mobile inline-flex size-10 items-center justify-center rounded-full lg:hidden"
          : "header-search-trigger hidden items-center gap-3 rounded-full lg:inline-flex"
      }
      disabled={!mounted}
      onClick={(event) => openSearch(event.currentTarget)}
    >
      {!mobile && <span className="header-search-label">What would you like to learn?</span>}
      <span className="header-search-icon">
        <Search aria-hidden className="size-5" />
      </span>
    </button>
  );
  return (
    <>
      <header className="site-header sticky top-0 z-20 border-b bg-background/95 backdrop-blur-xl">
        <div className="site-header-inner mx-auto flex max-w-[1500px] items-center justify-between gap-3 px-5 py-4 lg:px-8">
          <div className="header-brand-search flex min-w-0 items-center gap-6">
            <Link
              to="/"
              aria-label="Tutor Marketplace home"
              className="brand-link min-w-0 rounded-md"
            >
              <BrandWordmark />
            </Link>
            {showSearch && searchTrigger(false)}
          </div>
          <nav
            aria-label="Main navigation"
            className="hidden shrink-0 items-center gap-4 text-sm font-semibold lg:flex"
          >
            {beta.community && (
              <Link to="/community" className="header-beta-link">
                <MessagesSquare aria-hidden className="size-4" />
                Community
              </Link>
            )}
            {beta.feedback && (
              <Link to="/feedback" className="header-beta-link">
                <MessageSquarePlus aria-hidden className="size-4" />
                Feedback
              </Link>
            )}
            <a
              href={helpHref}
              className="header-help inline-flex size-11 items-center justify-center rounded-full"
              aria-label="Help"
            >
              <CircleHelp aria-hidden className="size-5" />
            </a>
            {pending ? null : user && teacherMode ? (
              <Link
                to="/tutor/listings"
                className="header-nav-pill inline-flex min-h-11 items-center rounded-full px-5"
              >
                My ads
              </Link>
            ) : accountStyle && user ? (
              learns && (
                <Link
                  to="/saved-tutors"
                  aria-label="Saved Tutors"
                  className="reference-header-icon"
                >
                  <Heart aria-hidden className="size-5" />
                </Link>
              )
            ) : (
              <BecomeTutorAction className="header-nav-pill inline-flex min-h-11 items-center rounded-full px-5" />
            )}
            {pending ? (
              hint ? (
                <span
                  role="status"
                  aria-label="Checking account"
                  className="header-nav-pill inline-flex h-11 items-center gap-2 rounded-full px-5"
                >
                  <Menu aria-hidden className="size-5" />
                  <span aria-hidden className="reference-account-initial">
                    {hint.initial}
                  </span>
                </span>
              ) : (
                <span role="status" className="text-sm text-muted-foreground">
                  Checking account...
                </span>
              )
            ) : user ? (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    className="header-nav-pill h-11 rounded-full border-0 px-5 shadow-none"
                    aria-label={`${accountInitial(user.display_name)} ${accountStyle ? "My account menu" : "My account"}`}
                  >
                    {accountStyle ? (
                      <>
                        <Menu aria-hidden className="size-5" />
                        <AccountAvatar
                          decorative
                          user={user}
                          className="reference-account-initial"
                        />
                      </>
                    ) : (
                      <>
                        <AccountAvatar
                          decorative
                          user={user}
                          className="size-8 rounded-full bg-muted"
                        />{" "}
                        My account
                        <ChevronDown aria-hidden className="size-4" />
                      </>
                    )}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent
                  align="end"
                  className="w-80 max-w-[calc(100vw-2rem)] rounded-2xl p-2"
                  onCloseAutoFocus={(event) => {
                    // Preserve the explicit destination after same-page start-teaching navigation.
                    if (document.activeElement?.closest("#roles")) event.preventDefault();
                  }}
                >
                  {/* Only the Student / Teacher switch (owner, 28 Nov 2026): each side's
                      dashboard navigation has the rest. */}
                  <AccountModeMenu user={user} />
                  <DropdownMenuSeparator className="my-2" />
                  <DropdownMenuItem asChild className="min-h-11 gap-3 rounded-xl px-3">
                    <Link to="/account/settings">
                      <Settings aria-hidden className="size-4" />
                      Account settings
                    </Link>
                  </DropdownMenuItem>
                  <SignOutAction menu />
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <Link
                to="/auth/signin"
                className="header-nav-pill inline-flex min-h-11 items-center rounded-full px-5"
              >
                Sign in
              </Link>
            )}
          </nav>
          <div className="header-mobile-actions flex shrink-0 items-center gap-1 lg:hidden">
            {showSearch && searchTrigger(true)}
            <Button
              ref={menuButton}
              disabled={!mounted}
              variant="ghost"
              size="icon"
              className="lg:hidden"
              aria-label={
                open
                  ? "Close menu"
                  : user
                    ? `${accountInitial(user.display_name)} Open menu`
                    : "Open menu"
              }
              aria-expanded={open}
              aria-controls={open ? "mobile-navigation" : undefined}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? (
                <X />
              ) : user ? (
                <AccountAvatar decorative user={user} className="reference-account-initial" />
              ) : pending && hint ? (
                <span aria-hidden className="reference-account-initial">
                  {hint.initial}
                </span>
              ) : (
                <Menu />
              )}
            </Button>
          </div>
        </div>
        {open && (
          <nav
            id="mobile-navigation"
            aria-label="Mobile navigation"
            className="header-mobile-menu absolute inset-x-0 top-full grid max-h-[calc(100dvh-80px)] gap-4 overflow-y-auto border-b bg-background px-5 py-6 shadow-sm lg:hidden"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest("a")) setOpen(false);
            }}
          >
            {!pending && !user && (
              <div className="header-mobile-auth grid gap-3 border-t pt-5">
                <Link
                  className="header-mobile-signin rounded-full bg-primary px-5 py-3 text-center font-semibold text-primary-foreground"
                  to="/auth/signin"
                >
                  Sign in
                </Link>
                <Link
                  className="rounded-full border px-5 py-3 text-center font-semibold"
                  to="/auth/signup"
                >
                  Create an account
                </Link>
              </div>
            )}
            {teacherMode ? (
              <Link to="/tutor/listings">My ads</Link>
            ) : (
              <Link to="/tutors">Find Tutors</Link>
            )}
            {homepageSections.subjectExplorer && !teacherMode && (
              <a href="/#subjects">Explore subjects</a>
            )}
            {beta.community && <Link to="/community">Community</Link>}
            {beta.feedback && <Link to="/feedback">Beta feedback</Link>}
            <a href={helpHref}>Help</a>
            {learns && !teacherMode && !pending && <BecomeTutorAction />}
            {pending ? (
              <span role="status">Checking account...</span>
            ) : user ? (
              <>
                <AccountModeButtons user={user} onDone={() => setOpen(false)} />
                <div className="grid gap-4 border-t pt-5">
                  <Link to="/account/settings">Account settings</Link>
                  <SignOutAction />
                </div>
              </>
            ) : (
              <>
                <Link to="/saved-tutors">Saved Tutors</Link>
              </>
            )}
          </nav>
        )}
      </header>
      <AnnouncementTicker />
      {searchOpen && (
        <HeaderSearchDialog
          onClose={() => setSearchOpen(false)}
          returnFocus={() => {
            if (searchButton.current?.isConnected) searchButton.current.focus();
          }}
        />
      )}
    </>
  );
}

/** The site footer, shared by every member and public page. */
export function SiteFooter() {
  return (
    <footer className="site-footer border-t bg-background">
      <div className="mx-auto flex max-w-[1184px] flex-wrap items-center justify-between gap-4 px-5 py-7 sm:px-6">
        <Link to="/" aria-label="Tutor Marketplace home" className="brand-link">
          <BrandWordmark className="brand-wordmark-footer" />
        </Link>
        <p className="text-xs text-muted-foreground">Made for curious minds across India.</p>
        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium"
        >
          <Link to="/tutors" className="inline-flex min-h-11 items-center">
            Find Tutors
          </Link>
          <BecomeTutorAction className="inline-flex min-h-11 items-center" label="Become a Tutor" />
          {siteFeatures.community && (
            <Link to="/community" className="inline-flex min-h-11 items-center">
              Community
            </Link>
          )}
          <Link to="/feedback" className="inline-flex min-h-11 items-center">
            Beta feedback
          </Link>
          <Link to="/support" className="inline-flex min-h-11 items-center">
            Help
          </Link>
        </nav>
      </div>
    </footer>
  );
}

/**
 * "Become a Tutor", the same everywhere (ADR0024): a visitor signs up to teach; a signed-in
 * account switches to Teacher mode. An account that chose Learn is not invited to teach
 * (owner, 21 Nov 2026). Once an ad is online it reads "Teaching dashboard".
 */
export function BecomeTutorAction({
  className,
  label,
  children,
}: {
  className?: string;
  label?: string;
  children?: ReactNode;
}) {
  const session = useQuery({
    queryKey: accountSessionKey,
    queryFn: api.me,
    enabled: false,
    retry: false,
  });
  const user = session.data?.ok ? session.data.data.user : null;
  const { summary, learnerOnly } = useTeachingPresence();
  if (learnerOnly) return null;
  const text =
    children ?? label ?? ((summary?.online ?? 0) > 0 ? "Teaching dashboard" : "Become a Tutor");
  if (!user)
    return (
      <Link to="/auth/signup" search={{ intent: "teach" }} className={className}>
        {text}
      </Link>
    );
  return (
    <SwitchToTeacher user={user} className={className}>
      {text}
    </SwitchToTeacher>
  );
}

function SwitchToTeacher({
  user,
  className,
  children,
}: {
  user: User;
  className?: string | undefined;
  children: ReactNode;
}) {
  const { busy, error, switchMode } = useSwitchMode();
  return (
    <>
      <button
        type="button"
        className={cn("text-left", className)}
        disabled={busy}
        onClick={() => void switchMode("teacher", user)}
      >
        {children}
      </button>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </>
  );
}

/** "Sign out" in the account menus: ends the session and opens the home page (ADR0024). */
function SignOutAction({ menu = false }: { menu?: boolean }) {
  const { busy, error, signOut } = useSignOutEverywhere();
  return (
    <>
      {menu ? (
        <DropdownMenuItem
          className="min-h-11 gap-3 rounded-xl px-3"
          disabled={busy}
          onSelect={() => void signOut()}
        >
          <LogOut aria-hidden className="size-4" />
          Sign out
        </DropdownMenuItem>
      ) : (
        <button type="button" className="text-left" disabled={busy} onClick={() => void signOut()}>
          Sign out
        </button>
      )}
      {error && (
        <p
          role="alert"
          className={menu ? "px-3 pb-2 text-xs text-destructive" : "text-xs text-destructive"}
        >
          {error}
        </p>
      )}
    </>
  );
}

/** The only thing a private page shows while the session check loads (ADR0024). */
function AccountLoader({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="grid min-h-screen place-items-center bg-background px-5">
      <p role="status" className="text-sm text-muted-foreground">
        {label}
      </p>
    </div>
  );
}

/** Sends a signed-out visitor on a private page to sign-in, then back to that page. */
function SignInRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    void navigate(signInHere());
  }, [navigate]);
  return <AccountLoader label="Redirecting to sign in…" />;
}

export function AuthShell({
  title,
  intro,
  children,
  footer,
  wide = false,
  dashboard = false,
  reference = false,
  fullWidth = false,
  teachingWorkspace = false,
  signInRequired = false,
  aside,
}: {
  title: string;
  intro?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  dashboard?: boolean;
  reference?: boolean;
  fullWidth?: boolean;
  teachingWorkspace?: boolean;
  /** A private page: a signed-out visitor is sent to sign-in. Staff pages always are. */
  signInRequired?: boolean;
  /** A panel beside the form (sign-in and sign-up); the form becomes the right column. */
  aside?: ReactNode;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  // Staff pages have no site header to load the session, so a guarded shell loads it itself.
  const guarded = signInRequired || (ready && window.location.pathname.startsWith("/staff"));
  const shellSession = useQuery({
    queryKey: accountSessionKey,
    queryFn: api.me,
    enabled: ready && guarded,
    retry: false,
  });
  const signedOut =
    guarded &&
    shellSession.data?.ok === false &&
    shellSession.data.error.kind === "http" &&
    shellSession.data.error.status === 401;
  const shellUser = shellSession.data?.ok ? shellSession.data.data.user : null;
  useModeSync(shellUser, ready ? window.location.pathname : undefined);
  // ADR0021: teaching-only accounts have no learner pages, so they keep the teaching bar.
  const teachingOnly =
    !!shellUser && shellUser.roles.includes("TUTOR") && !shellUser.roles.includes("LEARNER");
  const tutorWorkspace =
    teachingWorkspace ||
    (ready && teachingOnly && !window.location.pathname.startsWith("/auth/")) ||
    (ready &&
      (window.location.pathname === "/tutor" || window.location.pathname.startsWith("/tutor/")));
  // Every account page shares the full-width workspace bar under the header; only the
  // sign-in pages (/auth/...) keep the plain header.
  const accountPage = ready && !window.location.pathname.startsWith("/auth/");
  const referenceLayout = reference || tutorWorkspace;
  const workspaceBar = referenceLayout || accountPage;
  // ADR0024: a private page renders nothing of itself (no header, workspace navigation or
  // content) until the session check answers; a signed-out visitor goes to sign-in.
  if (guarded && (!ready || shellSession.data === undefined)) return <AccountLoader />;
  if (signedOut) return <SignInRedirect />;
  if (ready && window.location.pathname.startsWith("/staff"))
    return (
      <AccountReady.Provider value={ready}>
        <AdminShell title={title} intro={intro} footer={footer}>
          {children}
        </AdminShell>
      </AccountReady.Provider>
    );
  return (
    <AccountReady.Provider value={ready}>
      <div className={workspaceBar ? "reference-account min-h-screen" : "min-h-screen"}>
        {workspaceBar ? (
          <div className="reference-header-group">
            <SiteHeader accountStyle />
            <div className="reference-workspace-bar">
              <div className="mx-auto max-w-[1200px] px-5">
                {tutorWorkspace ? <TutorWorkspaceNavigation /> : <WorkspaceNavigation />}
              </div>
            </div>
          </div>
        ) : (
          <SiteHeader />
        )}
        {aside ? (
          <main
            id="main-content"
            tabIndex={-1}
            className="account-workspace auth-split mx-auto w-full max-w-[1180px] px-5 pb-16 pt-6 sm:pt-10 lg:pt-12"
          >
            <div className="grid items-stretch gap-6 lg:grid-cols-2 lg:gap-10">
              {aside}
              <div className="auth-card animate-rise account-content self-center">
                <h1 className="break-words font-display text-[32px] font-semibold leading-tight tracking-tight">
                  {title}
                </h1>
                {intro && <div className="mt-1.5 text-muted-foreground">{intro}</div>}
                <div className="mt-6">{children}</div>
                {footer && (
                  <div className="mt-6 border-t pt-5 text-center text-muted-foreground">
                    {footer}
                  </div>
                )}
              </div>
            </div>
          </main>
        ) : (
          <main
            id="main-content"
            tabIndex={-1}
            className={`account-workspace mx-auto w-full ${referenceLayout && fullWidth ? "max-w-none" : referenceLayout ? "max-w-[1240px]" : dashboard ? "max-w-6xl" : wide ? "max-w-4xl" : "max-w-2xl"} px-5 pb-16 pt-6 sm:pt-10`}
          >
            <div
              className={
                dashboard || referenceLayout
                  ? "animate-rise account-content"
                  : "card-surface animate-rise account-content"
              }
            >
              <h1
                className={reference ? "sr-only" : "break-words text-3xl font-semibold sm:text-4xl"}
              >
                {title}
              </h1>
              {intro && <div className="mt-3 text-muted-foreground">{intro}</div>}
              <div className={reference ? "" : "mt-8"}>{children}</div>
            </div>
            {footer && (
              <div className="mt-6 text-center text-sm text-muted-foreground">{footer}</div>
            )}
          </main>
        )}
        <SiteFooter />
      </div>
    </AccountReady.Provider>
  );
}

type FieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string | undefined;
  hint?: string | undefined;
  /** A small link beside the label, such as "Forgot password?". */
  action?: ReactNode;
};

export function Field({ label, error, hint, id, action, ...rest }: FieldProps) {
  const ready = useContext(AccountReady);
  const [visible, setVisible] = useState(false);
  const password = rest.type === "password";
  const auto = useId();
  const fid = id ?? auto;
  const errId = `${fid}-error`;
  const hintId = `${fid}-hint`;
  const describedBy =
    [hint ? hintId : null, error ? errId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={fid} className="block text-sm font-semibold">
          {label}
        </label>
        {action && <span className="text-sm font-semibold">{action}</span>}
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="relative">
        <input
          id={fid}
          className={password ? "input pr-24" : "input"}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          {...rest}
          type={password && visible ? "text" : rest.type}
          disabled={rest.disabled || !ready}
        />
        {password && (
          <button
            type="button"
            className="absolute inset-y-1 right-1 flex items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold text-muted-foreground hover:bg-secondary/70 hover:text-foreground focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50"
            aria-label={`${visible ? "Hide" : "Show"} ${label.toLowerCase()}`}
            aria-controls={fid}
            aria-pressed={visible}
            disabled={rest.disabled || !ready}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setVisible((value) => !value)}
          >
            {visible ? (
              <EyeOff aria-hidden className="size-4" />
            ) : (
              <Eye aria-hidden className="size-4" />
            )}
            <span aria-hidden>{visible ? "Hide" : "Show"}</span>
          </button>
        )}
      </div>
      {error && (
        <p
          id={errId}
          role="alert"
          className="flex items-start gap-1.5 text-sm font-medium text-destructive"
        >
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

export function SubmitButton({
  loading,
  children,
  loadingText,
  disabled = false,
  className,
}: {
  loading: boolean;
  children: ReactNode;
  loadingText: string;
  disabled?: boolean;
  className?: string;
}) {
  const ready = useContext(AccountReady);
  return (
    <Button
      type="submit"
      className={cn("min-h-12 w-full text-base font-semibold", className)}
      disabled={disabled || loading || !ready}
      aria-disabled={disabled || loading || !ready}
    >
      {loading && (
        <span
          aria-hidden
          className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent"
        />
      )}
      {loading ? loadingText : children}
    </Button>
  );
}

type Tone = "error" | "success" | "info";
const toneClass: Record<Tone, string> = {
  error: "border-destructive/40 bg-destructive-soft text-destructive",
  success: "border-success/30 bg-success-soft text-success",
  info: "border-coral/40 bg-coral-soft text-foreground",
};

/** Announces itself to assistive tech: errors assertively, others politely. */
export function Notice({ tone, children }: { tone: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-lg border px-4 py-3 text-sm leading-relaxed ${toneClass[tone]}`}
    >
      {children}
    </div>
  );
}

/** Wraps an async action so it can never run twice at once. */
export function useSingleFlight() {
  const busy = useRef(false);
  const [loading, setLoading] = useState(false);
  const run = useCallback(async (fn: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      await fn();
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);
  return { loading, run };
}
