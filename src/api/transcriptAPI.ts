import Auth from "@/utils/auth";
import { apiPrefix } from "@/utils/globalVariables";
import { TranscriptRecordInterface, TranscriptResponse } from "@/interfaces/UserDataInterface";

export async function fetchTranscript(
  userId: number
): Promise<TranscriptRecordInterface[]> {
  return (await fetchTranscriptDetails(userId)).transcript;
}

export async function fetchTranscriptDetails(
  userId: number,
  cmeYear?: number,
  signal?: AbortSignal
): Promise<TranscriptResponse> {
  const query = cmeYear === undefined ? "" : `?cmeYear=${encodeURIComponent(cmeYear)}`;
  const response = await fetch(
    `${apiPrefix}/users/${userId}/transcript${query}`,
    {
      signal,
      headers: {
        Authorization: `Bearer ${Auth.getToken()}`,
      },
    }
  );

  if (!response.ok) {
    throw new Error("Failed to fetch transcript.");
  }

  const data = await response.json();

  return data;
}
