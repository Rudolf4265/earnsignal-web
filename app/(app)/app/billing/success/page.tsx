"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppGate } from "@/app/(app)/_components/app-gate-provider";
import { useEntitlementState } from "@/app/(app)/_components/use-entitlement-state";
import { SessionExpiredCallout } from "@/app/(app)/_components/gate-callouts";
import { clearCheckoutAttempt, fetchBillingStatus } from "@/src/lib/api/entitlements";
import { ErrorBanner } from "@/src/components/ui/error-banner";
import { isApiError } from "@/src/lib/api/client";

const REFRESH_ATTEMPTS = 4;
const RETRY_DELAY_MS = 1_250;
/** Where `/app` lands. Going there directly saves a second navigation. */
const WORKSPACE_PATH = "/app/data";
/** How long the client router gets to leave this page before the browser loads the workspace itself. */
const LEAVE_FALLBACK_MS = 3_000;

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function BillingSuccessPage() {
  const router = useRouter();
  const { state, requestId, actions } = useAppGate();
  const entitlementState = useEntitlementState();
  const [refreshConfirmedAccess, setRefreshConfirmedAccess] = useState(false);
  const accessConfirmed = entitlementState.accessGranted || refreshConfirmedAccess;
  const [isRefreshing, setIsRefreshing] = useState(true);
  const [attemptCount, setAttemptCount] = useState(0);
  const [billingStatusText, setBillingStatusText] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<{ message: string; requestId?: string } | null>(null);

  const refreshCheckoutState = useCallback(
    async (options?: { boundedRetries?: boolean }) => {
      const maxAttempts = options?.boundedRetries ? REFRESH_ATTEMPTS : 1;
      setIsRefreshing(true);
      setRefreshError(null);

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        setAttemptCount(attempt);

        const [entitlementsResult, billingStatusResult] = await Promise.allSettled([
          actions.refreshEntitlements({ forceRefresh: true }),
          fetchBillingStatus({ forceRefresh: true }),
        ]);

        if (billingStatusResult.status === "fulfilled") {
          const snapshot = billingStatusResult.value;
          setBillingStatusText(`Plan: ${snapshot.effectivePlanTier} - Status: ${snapshot.status}`);
        } else if (attempt === maxAttempts) {
          setRefreshError({
            message: billingStatusResult.reason instanceof Error ? billingStatusResult.reason.message : "Unable to refresh billing status.",
            requestId: isApiError(billingStatusResult.reason) ? billingStatusResult.reason.requestId : undefined,
          });
        }

        if (entitlementsResult.status === "fulfilled" && entitlementsResult.value?.accessGranted) {
          setRefreshConfirmedAccess(true);
          setIsRefreshing(false);
          return;
        }

        if (attempt < maxAttempts) {
          await wait(RETRY_DELAY_MS);
        }
      }

      setIsRefreshing(false);
    },
    [actions],
  );

  useEffect(() => {
    clearCheckoutAttempt();

    const refreshTimer = window.setTimeout(() => {
      void refreshCheckoutState({ boundedRetries: true });
    }, 0);

    return () => window.clearTimeout(refreshTimer);
  }, [refreshCheckoutState]);

  // The only way off this page. The client router keeps this page up until the next one is fetched and rendered,
  // which has no upper bound on a busy device or a stalled request, so the browser takes over if it is slow.
  useEffect(() => {
    if (!accessConfirmed) {
      return;
    }

    router.replace(WORKSPACE_PATH);
    const fallbackTimer = window.setTimeout(() => window.location.replace(WORKSPACE_PATH), LEAVE_FALLBACK_MS);

    return () => window.clearTimeout(fallbackTimer);
  }, [accessConfirmed, router]);

  if (state === "session_expired") {
    return <SessionExpiredCallout requestId={requestId} />;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4 rounded-xl border border-slate-200 bg-white p-6">
      <h1 className="text-2xl font-semibold text-slate-900">Checkout complete</h1>
      <p className="text-sm text-slate-700">Payment redirect succeeded. We are verifying billing and refreshing entitlements.</p>
      <p className="text-sm text-slate-600">
        {accessConfirmed
          ? "Entitlements are active. Redirecting you to the dashboard..."
          : "Activation can take a moment while webhook events finalize."}
      </p>
      {billingStatusText ? <p className="text-xs text-slate-600">{billingStatusText}</p> : null}
      <p className="text-xs text-slate-500">{`Refresh attempts: ${attemptCount}`}</p>

      {refreshError ? (
        <ErrorBanner
          title="Billing refresh delayed"
          message={refreshError.message}
          requestId={refreshError.requestId}
          onRetry={() => void refreshCheckoutState({ boundedRetries: true })}
        />
      ) : null}

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void refreshCheckoutState({ boundedRetries: true })}
          disabled={isRefreshing}
          className="inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100 disabled:opacity-50"
        >
          {isRefreshing ? "Refreshing..." : "Retry refresh"}
        </button>
        <Link href="/app/billing" className="inline-flex rounded-lg border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100">
          Back to billing
        </Link>
      </div>
    </div>
  );
}
