import { ReportingApiError } from "@/features/reporting/types/reporting";

function errorMessageForStatus(status: number): string {
  if (status === 400 || status === 422) {
    return "The reporting request was not accepted. Check the selected period and date range.";
  }
  if (status === 401 || status === 403) {
    return "You do not have access to request reports. Check your sign-in and access settings.";
  }
  if (status === 404) {
    return "The reporting endpoint could not be found. Check the backend API configuration.";
  }
  if (status === 409) {
    return "A report request with these settings is already being handled. Check its status before retrying.";
  }
  if (status === 429) {
    return "Too many report requests were sent. Wait a moment, then try again.";
  }
  if (status >= 500) {
    return "The reporting service encountered an error. Please try again later.";
  }
  return `The reporting service returned an error (${status}).`;
}

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
      cache: "no-store",
    });
  } catch {
    throw new ReportingApiError(
      "Could not reach the reporting service. Check that the backend is running and try again.",
    );
  }

  if (!response.ok) {
    let serverMessage: string | null = null;
    try {
      const payload: unknown = await response.json();
      if (typeof payload === "object" && payload !== null && "error" in payload) {
        const error = payload.error;
        if (typeof error === "object" && error !== null && "message" in error) {
          const message = error.message;
          if (typeof message === "string" && message.trim() !== "") serverMessage = message;
        }
      }
    } catch {
      // Fall back to the status-specific message if the server body is absent
      // or not valid JSON.
    }
    throw new ReportingApiError(
      serverMessage ?? errorMessageForStatus(response.status),
      response.status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ReportingApiError("The reporting service returned an unreadable response.");
  }
}
