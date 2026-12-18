import { ReportingApiError } from "@/features/reporting/types/reporting";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000/api"
).replace(/\/$/, "");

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
    response = await fetch(`${API_BASE_URL}${path}`, {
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
    throw new ReportingApiError(
      errorMessageForStatus(response.status),
      response.status,
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new ReportingApiError("The reporting service returned an unreadable response.");
  }
}
