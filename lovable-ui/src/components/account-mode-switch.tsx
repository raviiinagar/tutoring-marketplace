import { BookOpenCheck, Check, GraduationCap } from "lucide-react";
import type { User } from "@/lib/api";
import { accountModeOf, useSwitchMode, type AccountMode } from "@/lib/account-mode";
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@/components/ui/dropdown-menu";

export type { AccountMode };

const modes = [
  {
    value: "student",
    label: "Student",
    hint: "Find Tutors, your enquiries and saved Tutors",
    icon: BookOpenCheck,
  },
  {
    value: "teacher",
    label: "Teacher",
    hint: "Your ads and enquiries from learners",
    icon: GraduationCap,
  },
] as const;

/**
 * "Use as: Student / Teacher" (owner, 28 Nov 2026; ADR0024). The checked side is the account's
 * saved mode, so it is the same on every page and after a reload. Choosing a side saves it and
 * opens its dashboard; switching never removes a role.
 */
function useSwitch(user: User, onDone?: () => void) {
  const { busy, error, switchMode } = useSwitchMode();
  const choose = async (mode: AccountMode) => {
    if (await switchMode(mode, user)) onDone?.();
  };
  return { busy, error, choose, current: accountModeOf(user) };
}

/** Desktop: radio items inside the account dropdown. */
export function AccountModeMenu({ user }: { user: User }) {
  const { busy, error, choose, current } = useSwitch(user);
  return (
    <>
      <DropdownMenuLabel className="px-3 pb-1 pt-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        Use as
      </DropdownMenuLabel>
      <DropdownMenuRadioGroup value={current}>
        {modes.map(({ value, label, hint, icon: Icon }) => (
          <DropdownMenuRadioItem
            key={value}
            value={value}
            disabled={busy}
            onSelect={() => void choose(value)}
            className="account-mode-item min-h-14 gap-3 rounded-xl py-2.5 pl-3 pr-3 [&>span:first-child]:hidden"
          >
            <span
              aria-hidden
              className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${current === value ? "bg-primary text-primary-foreground" : "bg-[#fff4cf] text-[#8a4b00]"}`}
            >
              <Icon className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-[15px] font-semibold">{label}</span>
              <span className="block text-xs text-muted-foreground">{hint}</span>
            </span>
            {current === value && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs text-destructive">
          {error}
        </p>
      )}
    </>
  );
}

/** Mobile: the same choice as two buttons in the mobile menu. */
export function AccountModeButtons({ user, onDone }: { user: User; onDone: () => void }) {
  const { busy, error, choose, current } = useSwitch(user, onDone);
  return (
    <div role="group" aria-labelledby="account-mode-title" className="grid gap-2 border-t pt-5">
      <p
        id="account-mode-title"
        className="text-xs font-bold uppercase tracking-wider text-muted-foreground"
      >
        Use as
      </p>
      {modes.map(({ value, label, hint, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={current === value}
          disabled={busy}
          onClick={() => void choose(value)}
          className={`flex min-h-14 items-center gap-3 rounded-xl px-3 py-2.5 text-left ${current === value ? "bg-[#fff1f0]" : "bg-transparent"}`}
        >
          <span
            aria-hidden
            className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${current === value ? "bg-primary text-primary-foreground" : "bg-[#fff4cf] text-[#8a4b00]"}`}
          >
            <Icon className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{label}</span>
            <span className="block text-xs font-normal text-muted-foreground">{hint}</span>
          </span>
          {current === value && <Check aria-hidden className="size-4 shrink-0 text-primary" />}
        </button>
      ))}
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
