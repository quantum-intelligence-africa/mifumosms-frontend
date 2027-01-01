import { Lock } from "lucide-react";
import { AuthPasswordField } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

export interface NewPassword { password: string; confirm: string }

/** Problems with a new password, by field; empty when it can be sent. The server checks again, also against common passwords. */
export function newPasswordErrors(value: NewPassword, tr: (en: string, sw: string) => string): Partial<NewPassword> {
  if (value.password.length < 8) return { password: tr("Use at least 8 characters.", "Tumia herufi 8 au zaidi.") };
  if (value.password !== value.confirm) return { confirm: tr("Passwords do not match.", "Nenosiri hazifanani.") };
  return {};
}

export function NewPasswordFields({ value, errors, onChange }: { value: NewPassword; errors: Partial<NewPassword>; onChange: (next: NewPassword) => void }) {
  const { tr } = useSiteLang();
  return (
    <div className="space-y-4">
      <AuthPasswordField
        id="newPassword" name="new-password" icon={Lock} label={tr("New password", "Nenosiri jipya")} autoComplete="new-password" autoFocus
        value={value.password} error={errors.password} hint={errors.password ? undefined : tr("At least 8 characters.", "Angalau herufi 8.")}
        onChange={(e) => onChange({ ...value, password: e.target.value })}
      />
      <AuthPasswordField
        id="confirmPassword" name="confirm-password" icon={Lock} label={tr("Repeat the new password", "Rudia nenosiri jipya")} autoComplete="new-password"
        value={value.confirm} error={errors.confirm} onChange={(e) => onChange({ ...value, confirm: e.target.value })}
      />
    </div>
  );
}
