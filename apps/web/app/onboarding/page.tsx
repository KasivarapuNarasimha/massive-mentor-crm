"use client";

import { BusinessOnboardingWizard } from "@/components/onboarding/BusinessOnboardingWizard";

export default function OnboardingPage() {
  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-background flex items-center justify-center p-4 sm:p-6 md:p-10 safe-x safe-bottom">
      <BusinessOnboardingWizard />
    </div>
  );
}
