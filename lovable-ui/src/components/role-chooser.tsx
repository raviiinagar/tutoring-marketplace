import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { BookOpen, GraduationCap } from "lucide-react";
import type { User } from "@/lib/api";
import { useTeachingPresence } from "@/lib/teaching-presence";
import { buttonVariants } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

type Choice = "LEARN" | "TEACH" | "BOTH";
// The roles contract still accepts both roles, and existing dual-role accounts keep them,
// but "Both" is no longer offered as a choice.
const roleSets: Record<Exclude<Choice, "BOTH">, User["roles"]> = {
  LEARN: ["LEARNER"],
  TEACH: ["TUTOR"],
};
const options = [
  { value: "LEARN", label: "Learn", hint: "Find Tutors and message them", icon: BookOpen },
  { value: "TEACH", label: "Teach", hint: "Publish your teaching ad", icon: GraduationCap },
] as const;

export function currentChoice(roles: User["roles"]): Choice {
  return roles.includes("TUTOR") ? (roles.includes("LEARNER") ? "BOTH" : "TEACH") : "LEARN";
}

/**
 * "I want to: Learn or Teach" (ADR0021, amended). New accounts answer it on their first visit to
 * My Account; afterwards it stays here to change at any time. An existing account that both
 * learns and teaches keeps its roles: nothing is selected or saved until it picks one.
 *
 * An account that teaches is asked before "Learn" removes its Tutor role, because without that
 * role its ads go offline. It can keep teaching while it learns (the Learner role is added, as
 * the account menu's Student switch does), or take its ads offline.
 */
export function RoleChooser({
  user,
  busy,
  onChoose,
}: {
  user: User;
  busy: boolean;
  onChoose: (roles: User["roles"]) => void;
}) {
  const first = user.roles_chosen === false;
  const choice = currentChoice(user.roles);
  const teaching = user.roles.includes("TUTOR");
  const { summary } = useTeachingPresence();
  const [confirmLearn, setConfirmLearn] = useState(false);
  const online = summary?.online ?? 0;
  const choose = (value: Exclude<Choice, "BOTH">) => {
    if (value === "LEARN" && teaching) setConfirmLearn(true);
    else onChoose(roleSets[value]);
  };
  const keepTeaching = () => {
    setConfirmLearn(false);
    // Already learning and teaching: nothing changes, so nothing is saved.
    if (!first && user.roles.includes("LEARNER")) return;
    onChoose(user.roles.includes("LEARNER") ? user.roles : [...user.roles, "LEARNER"]);
  };
  return (
    <section
      id="roles"
      aria-labelledby="roles-title"
      tabIndex={-1}
      className={`scroll-mt-28 rounded-lg p-6 sm:p-8 ${first ? "border-2 border-primary bg-[#fff7d6]" : "bg-white"}`}
    >
      <h2 id="roles-title" className="text-lg font-bold">
        {first ? "How will you use Tutor Marketplace?" : "I want to"}
      </h2>
      {first && (
        <p className="mt-1 text-sm text-muted-foreground">
          Choose one. You can change it here at any time.
        </p>
      )}
      {!first && choice === "BOTH" && (
        <p className="mt-1 text-sm text-muted-foreground" data-testid="roles-both-note">
          You currently learn and teach from this account. Choosing one changes it.
        </p>
      )}
      <fieldset className="mt-5" disabled={busy}>
        <legend className="sr-only">I want to</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {options.map(({ value, label, hint, icon: Icon }) => {
            const selected = !first && choice === value;
            return (
              <label
                key={value}
                className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-xl border-2 bg-white p-4 ${selected ? "border-primary" : "border-transparent outline outline-1 outline-border"}`}
              >
                <input
                  type="radio"
                  name="account-roles"
                  value={value}
                  className="size-5 accent-[#ff6268]"
                  checked={selected}
                  onChange={() => choose(value)}
                />
                <Icon aria-hidden className="size-5 shrink-0 text-primary" />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="block text-xs text-muted-foreground">{hint}</span>
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
      {!first && (
        <p className="mt-4 text-sm">
          {teaching ? (
            <Link to="/tutor" className="font-semibold underline underline-offset-4">
              Go to your teaching
            </Link>
          ) : (
            <Link to="/tutors" className="font-semibold underline underline-offset-4">
              Find a Tutor
            </Link>
          )}
        </p>
      )}
      <AlertDialog open={confirmLearn} onOpenChange={setConfirmLearn}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Keep teaching while you learn?</AlertDialogTitle>
            <AlertDialogDescription>
              {online > 0
                ? `You have ${online} ${online === 1 ? "ad" : "ads"} online. Choosing "Learn only" takes ${online === 1 ? "it" : "them"} out of search until you choose Teach again.`
                : 'Choosing "Learn only" hides your teaching ads from learners until you choose Teach again.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className={buttonVariants({ variant: "outline" })}
              onClick={() => onChoose(roleSets.LEARN)}
            >
              Learn only
            </AlertDialogAction>
            <AlertDialogAction onClick={keepTeaching}>Learn and keep teaching</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
