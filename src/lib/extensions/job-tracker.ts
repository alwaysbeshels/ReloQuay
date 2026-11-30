/**
 * Boundary for a separate job-application tracker.
 *
 * ReloQuay does not store applications, interviews, or resumes.
 * A tracker integrates by reading relocation context over HTTP and
 * by depending on these types only — not on ReloQuay internals.
 *
 *   GET /api/v1/extension
 *   GET /api/v1/relocation-context?planId=<id>
 *
 * Version 1 is read-only. A later version can accept compensation
 * posted back onto a plan; do that in the tracker’s repository,
 * behind this same module, rather than by importing UI components.
 */

export const JOB_TRACKER_EXTENSION_VERSION = 1;

export type JobTrackerRelocationContext = {
  version: typeof JOB_TRACKER_EXTENSION_VERSION;
  planId: string;
  updatedAt: string;
  origin: {
    cityId: string;
    countryCode: string;
    divisionCode: string;
    currency: string;
    label: { en: string; fr: string };
  } | null;
  destination: {
    cityId: string;
    countryCode: string;
    divisionCode: string;
    currency: string;
    label: { en: string; fr: string };
  } | null;
  moveDate: string | null;
  /** Gross in the origin currency, after converting the typed salary. */
  grossAnnualOrigin: number | null;
  /** Currency of the amount the person typed. Null on plans saved before this field. */
  salaryCurrency: string | null;
  /** The typed annual gross, in salaryCurrency, before conversion. */
  salaryAnnual: number | null;
  grossAnnualDestination: number | null;
  destinationGrossIsConverted: boolean;
  takeHomeAnnualOrigin: number | null;
  takeHomeAnnualDestination: number | null;
  taxYear: number;
  filing: "single";
};

export type JobTrackerBridge = {
  /** The tracker calls this after it has read a context. ReloQuay does not invoke it. */
  onRelocationContext?(context: JobTrackerRelocationContext): Promise<void> | void;
};
